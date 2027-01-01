#!/usr/bin/env bash
# Nightly backup of the CodeX stack: Postgres (accounts, progress), MongoDB
# (lessons and tutor conversations) and MinIO (uploaded files).
#
# Writes one folder per run, named by date and time, under BACKUP_DIR, keeps
# BACKUP_KEEP_DAYS of them, makes an encrypted second copy with rsync when
# BACKUP_RSYNC_TARGET is set, and pings BACKUP_PING_URL when everything
# worked, so a monitor can alert when a night is missed.
#
# deploy/install-timers.sh runs it every night (README, "Backups").
#
# Settings come from the environment or from the API's .env:
#   BACKUP_DIR           where backups go (default: /var/backups/codex)
#   BACKUP_KEEP_DAYS     days to keep, in both places, 1 to 13 (default: 12). The
#                        privacy policy says 14, and a day passes between runs
#   BACKUP_RSYNC_TARGET  second copy: a folder on another disk, such as
#                        /media/disk/codex, or an SSH host, user@host:codex
#   BACKUP_AGE_RECIPIENT the public key that encrypts the second copy (age1...).
#                        The secret key stays off this machine
#   BACKUP_RSYNC_PORT    SSH port for that host (default: 22)
#   BACKUP_PING_URL      URL to ping after a good backup (e.g. healthchecks.io)
#   COMPOSE_FILE         compose files of the stack (default: docker-compose.prod.yml)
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
BACKUP_KEEP_DAYS=${BACKUP_KEEP_DAYS:-12}
[[ $BACKUP_KEEP_DAYS =~ ^([1-9]|1[0-3])$ ]] || {
  echo "BACKUP_KEEP_DAYS must be from 1 to 13: the privacy policy says 14 days" >&2
  exit 2
}
BACKUP_RSYNC_PORT=${BACKUP_RSYNC_PORT:-22}
# The files of this server are in COMPOSE_FILE, in .env; docker compose reads
# it by itself, and starts the same services again.
if [[ -z ${COMPOSE_FILE:-} ]] && ! grep -qs '^COMPOSE_FILE=' .env; then
  export COMPOSE_FILE=docker-compose.prod.yml
fi

log() { echo "$(date -u +%FT%TZ) backup: $*"; }
compose() { docker compose "$@"; }

# An encrypted file goes when its backup goes, also on a night with no copy.
prune_encrypted() {
  local file
  for file in "$BACKUP_DIR"/.encrypted/*.tar.age; do
    [[ -d $BACKUP_DIR/$(basename "$file" .tar.age) ]] || rm -f "$file"
  done
}

# One encrypted file for each backup, mirrored to BACKUP_RSYNC_TARGET, so the
# copy keeps the same days as here. It runs after ||, where set -e is off:
# each step says what to do when it fails.
second_copy() {
  local encrypted=$BACKUP_DIR/.encrypted folder name
  local stamp='20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9][0-9][0-9]Z'
  [[ ${BACKUP_AGE_RECIPIENT:-} == age1* ]] || {
    log "BACKUP_AGE_RECIPIENT has no public key, and nothing leaves here without encryption"
    return 1
  }
  command -v age >/dev/null || { log "install age first"; return 1; }
  mkdir -p "$encrypted" || return 1
  for folder in "$BACKUP_DIR"/20*/; do
    name=$(basename "$folder")
    [[ ! -e $encrypted/$name.tar.age ]] || continue
    tar -cf - -C "$BACKUP_DIR" "$name" |
      age -r "$BACKUP_AGE_RECIPIENT" >"$encrypted/.partial" || return 1
    mv "$encrypted/.partial" "$encrypted/$name.tar.age" || return 1
  done
  # What is excluded is also safe from --delete: other files in that folder
  # are never touched. The second name is what rsync leaves when it is cut
  # short. No owners or modes, which an NTFS disk refuses.
  rsync -rt --delete --include "/$stamp*" --include "/.$stamp.tar.age.*" --exclude '/*' \
    -e "ssh -p $BACKUP_RSYNC_PORT -o BatchMode=yes" \
    "$encrypted/" "$BACKUP_RSYNC_TARGET/"
}

# The old ones go first, also on a night when the new one fails. The newest
# stays whatever its age: without it, a fault that nobody fixes would end with
# no backup at all.
if [[ -d $BACKUP_DIR ]]; then
  find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20*' | sort | head -n -1 |
    while read -r old; do
      find "$old" -maxdepth 0 -mtime +"$((BACKUP_KEEP_DAYS - 1))" -print -exec rm -rf {} + |
        sed 's/^/  removed /'
    done
  prune_encrypted
fi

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

# The one that was the newest until now, if it is too old.
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20*' \
  -mtime +"$((BACKUP_KEEP_DAYS - 1))" -print -exec rm -rf {} + |
  sed 's/^/  removed /'
prune_encrypted

if [[ -n ${BACKUP_RSYNC_TARGET:-} ]]; then
  log "encrypting and copying to $BACKUP_RSYNC_TARGET"
  # When it fails, 3 tells systemd not to start over: the backup itself is
  # done.
  second_copy || {
    log "the second copy failed; the backup is here"
    exit 3
  }
fi

if [[ -n ${BACKUP_PING_URL:-} ]]; then
  curl -fsS -m 10 --retry 3 "$BACKUP_PING_URL" >/dev/null || log "ping failed"
fi
log "done"
