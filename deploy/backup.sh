#!/usr/bin/env bash
# Nightly backup of the CodeX stack: Postgres (accounts, progress), MongoDB
# (lessons and tutor conversations) and MinIO (uploaded files).
#
# Writes one folder per run, named by date and time, under BACKUP_DIR, keeps
# BACKUP_KEEP_DAYS of them, copies them off the server with rsync when
# BACKUP_RSYNC_TARGET is set, and pings BACKUP_PING_URL when everything
# worked, so a monitor can alert when a night is missed.
#
# Run from cron on the server (README, "Backups"):
#   15 3 * * * /home/codex/code-x-node-api/deploy/backup.sh >> /var/log/codex-backup.log 2>&1
#
# Settings come from the environment or from the API's .env:
#   BACKUP_DIR           where backups go (default: /var/backups/codex)
#   BACKUP_KEEP_DAYS     how many days to keep, here and off-site (default: 14)
#   BACKUP_RSYNC_TARGET  off-site copy, e.g. u123@u123.your-storagebox.de:codex
#   BACKUP_RSYNC_PORT    SSH port for the copy (default: 22; Storage Box: 23)
#   BACKUP_PING_URL      URL to ping after a good backup (e.g. healthchecks.io)
#   COMPOSE_FILE         compose file of the stack (default: docker-compose.prod.yml)
set -euo pipefail
umask 077

cd "$(dirname "$0")/.."

# Read BACKUP_* from .env without running it as a script.
if [[ -f .env ]]; then
  while IFS='=' read -r key value; do
    [[ $key =~ ^BACKUP_[A-Z_]+$ && -z ${!key:-} ]] && export "$key=${value%$'\r'}"
  done < <(grep -E '^BACKUP_[A-Z_]+=' .env || true)
fi

BACKUP_DIR=${BACKUP_DIR:-/var/backups/codex}
BACKUP_KEEP_DAYS=${BACKUP_KEEP_DAYS:-14}
BACKUP_RSYNC_PORT=${BACKUP_RSYNC_PORT:-22}
export COMPOSE_FILE=${COMPOSE_FILE:-docker-compose.prod.yml}

log() { echo "$(date -u +%FT%TZ) backup: $*"; }
compose() { docker compose "$@"; }

project=$(compose config --format json | python3 -c 'import json,sys;print(json.load(sys.stdin)["name"])')
minio_volume=$(docker volume ls -q \
  --filter "label=com.docker.compose.project=$project" \
  --filter "label=com.docker.compose.volume=minio-data")
[[ -n $minio_volume ]] || { log "no MinIO volume for $project"; exit 1; }

name=$(date -u +%Y-%m-%dT%H%MZ)
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
# Work in a hidden folder and rename it at the end, so a half-written
# backup never looks like a finished one.
work="$BACKUP_DIR/.$name.partial"
rm -rf "$work"
mkdir -m 700 "$work"
trap 'rm -rf "$work"' EXIT

log "postgres"
compose exec -T postgres pg_dump -U codex -d codex -Fc >"$work/postgres.dump"

log "mongodb"
compose exec -T mongo mongodump --quiet --archive --gzip >"$work/mongo.archive.gz"

log "minio ($minio_volume)"
docker run --rm -v "$minio_volume:/data:ro" alpine:3.20 \
  tar -czf - -C /data . >"$work/minio.tar.gz"

(cd "$work" && sha256sum postgres.dump mongo.archive.gz minio.tar.gz >SHA256SUMS)
mv "$work" "$BACKUP_DIR/$name"
trap - EXIT
log "saved $BACKUP_DIR/$name ($(du -sh "$BACKUP_DIR/$name" | cut -f1))"

# Keep the last BACKUP_KEEP_DAYS days.
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20*' \
  -mtime +"$((BACKUP_KEEP_DAYS - 1))" -print -exec rm -rf {} + |
  sed 's/^/  removed /'

if [[ -n ${BACKUP_RSYNC_TARGET:-} ]]; then
  log "copying off-site to $BACKUP_RSYNC_TARGET"
  # Mirrors the folder, so off-site keeps the same days as here.
  rsync -a --delete --exclude '.*.partial' \
    -e "ssh -p $BACKUP_RSYNC_PORT -o BatchMode=yes" \
    "$BACKUP_DIR/" "$BACKUP_RSYNC_TARGET/"
fi

if [[ -n ${BACKUP_PING_URL:-} ]]; then
  curl -fsS -m 10 --retry 3 "$BACKUP_PING_URL" >/dev/null || log "ping failed"
fi
log "done"
