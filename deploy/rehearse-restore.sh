#!/usr/bin/env bash
# Tries a backup without touching production: restores it into databases made
# only for this, counts what came back beside what production has now, and
# takes them away.
#
#   sudo deploy/rehearse-restore.sh /var/backups/codex/2026-12-08T0315Z
#
# The project's name and file are written in every command below, so nothing
# in the shell, in .env or in sudo can point them at production.
set -euo pipefail

cd "$(dirname "$0")/.."
backup=${1:?usage: $0 <backup folder>}
backup=$(cd "$backup" && pwd)

if [[ -z ${COMPOSE_FILE:-} ]] && ! grep -qs '^COMPOSE_FILE=' .env; then
  export COMPOSE_FILE=docker-compose.prod.yml
fi
name=codex-restore-test
# The same databases as production; its API and tutor are stand-ins.
file=test/smoke/backup.compose.yml
# They last a few minutes and publish no port: production's are not needed.
own=(POSTGRES_PASSWORD=only-for-this MINIO_ACCESS_KEY=only-for-this MINIO_SECRET_KEY=only-for-this)
production() { docker compose "$@"; }
rehearsal() { env "${own[@]}" docker compose -p "$name" -f "$file" "$@"; }

counts() { # production or rehearsal
  "$1" exec -T postgres psql -U codex -d codex -qtAc 'SELECT count(*) FROM "User"'
  "$1" exec -T mongo mongosh --quiet codex --eval 'db.sessions.countDocuments()'
  "$1" exec -T mongo mongosh --quiet db --eval 'db.python.countDocuments()'
}

clean_up() { rehearsal down --volumes --timeout 1 >/dev/null 2>&1; }
trap clean_up EXIT
clean_up || true

rehearsal up -d --wait postgres mongo minio
env "${own[@]}" COMPOSE_FILE="$file" deploy/restore.sh --yes --project "$name" "$backup"
rehearsal up -d --wait postgres mongo minio

mapfile -t restored < <(counts rehearsal)
mapfile -t now < <(counts production)
[[ ${#restored[@]} == 3 && ${#now[@]} == 3 ]] || { echo "Could not count." >&2; exit 1; }
printf '\n%-14s %10s %12s\n' '' 'backup' 'production'
for i in 0 1 2; do
  labels=(accounts conversations lessons)
  printf '%-14s %10s %12s\n' "${labels[i]}" "${restored[i]}" "${now[i]}"
done
echo "They differ only by what changed since the backup."
