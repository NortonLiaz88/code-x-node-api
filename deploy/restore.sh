#!/usr/bin/env bash
# Restores a backup made by deploy/backup.sh into the running stack:
# Postgres, MongoDB and MinIO. Everything in them now is REPLACED.
#
#   deploy/restore.sh /var/backups/codex/2026-12-08T0315Z
#
# Asks before it starts; pass --yes to skip the question (scripts, tests).
# --project NAME restores into another compose project instead: with sudo, a
# COMPOSE_PROJECT_NAME of your shell never gets here. To try a backup without
# touching production, use deploy/rehearse-restore.sh.
# COMPOSE_FILE, here or in .env, picks the stack (default:
# docker-compose.prod.yml).
set -euo pipefail

cd "$(dirname "$0")/.."
# The files of this server are in COMPOSE_FILE, in .env; docker compose reads
# it by itself, and starts the same services again.
if [[ -z ${COMPOSE_FILE:-} ]] && ! grep -qs '^COMPOSE_FILE=' .env; then
  export COMPOSE_FILE=docker-compose.prod.yml
fi

yes=false
backup=
usage() {
  echo "usage: $0 [--yes] [--project NAME] <backup folder>" >&2
  echo "Only root can open the backups: run it with sudo." >&2
  exit 2
}
while (($#)); do
  case $1 in
    --yes) yes=true ;;
    --project)
      [[ -n ${2:-} ]] || usage
      export COMPOSE_PROJECT_NAME=$2
      shift
      ;;
    -*) usage ;;
    *) backup=$1 ;;
  esac
  shift
done
[[ -n $backup && -d $backup ]] || usage
backup=$(cd "$backup" && pwd)

log() { echo "$(date -u +%FT%TZ) restore: $*"; }
compose() { docker compose "$@"; }

log "checking $backup"
(cd "$backup" && sha256sum --quiet -c SHA256SUMS)

project=$(compose config --format json | python3 -c 'import json,sys;print(json.load(sys.stdin)["name"])')
minio_volume=$(docker volume ls -q \
  --filter "label=com.docker.compose.project=$project" \
  --filter "label=com.docker.compose.volume=minio-data")
[[ -n $minio_volume ]] || { log "no MinIO volume for $project"; exit 1; }

if ! $yes; then
  read -r -p "Replace ALL data in '$project' with $backup? Type the project name to go on: " answer
  [[ $answer == "$project" ]] || { echo "Stopped; nothing changed."; exit 1; }
fi

# Nothing should write while the data is swapped.
log "stopping the API and the tutor"
compose stop api tutor

log "postgres"
compose exec -T postgres pg_restore -U codex -d codex --clean --if-exists \
  --no-owner --single-transaction <"$backup/postgres.dump"

log "mongodb"
compose exec -T mongo mongorestore --quiet --archive --gzip --drop \
  <"$backup/mongo.archive.gz"

log "minio"
compose stop minio
docker run --rm -i -v "$minio_volume:/data" alpine:3.20 \
  sh -c 'find /data -mindepth 1 -delete && tar -xzf - -C /data' \
  <"$backup/minio.tar.gz"

log "starting the stack again"
compose up -d minio api tutor
log "done; check /health"
