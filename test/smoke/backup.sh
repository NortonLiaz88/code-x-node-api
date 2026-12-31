#!/usr/bin/env bash
# Takes a backup with deploy/backup.sh, loses the data, and brings it back
# with deploy/restore.sh, on the real databases of docker-compose.prod.yml.
# CI runs it (job "backup"). It needs Docker and removes what it creates.
#   bash test/smoke/backup.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

export COMPOSE_FILE=test/smoke/backup.compose.yml
# The production file asks for these; none of them is a real secret.
export API_DOMAIN=localhost ACME_EMAIL=nobody@example.com
export POSTGRES_PASSWORD=only-for-this-test
export MINIO_ACCESS_KEY=only-for-this-test MINIO_SECRET_KEY=only-for-this-test
export MINIO_BUCKET=codex

scratch=$(mktemp -d)
export BACKUP_DIR=$scratch/backups BACKUP_KEEP_DAYS=14
export BACKUP_RSYNC_TARGET=$scratch/off-site
# Not empty: backup.sh would then read the real monitor's address from .env.
export BACKUP_PING_URL=file:///dev/null
trap 'docker compose down --volumes --timeout 1 >/dev/null 2>&1; rm -rf "$scratch"' EXIT

fail() { echo "FAILED: $*" >&2; exit 1; }
same() { [[ $2 == "$3" ]] || fail "$1: expected '$2', got '$3'"; echo "ok: $1"; }

sql() { docker compose exec -T postgres psql -U codex -d codex -v ON_ERROR_STOP=1 -qtA; }
mongo() { docker compose exec -T mongo mongosh --quiet "$1" --eval "$2"; }
in_minio() {
  docker compose exec -T minio sh -c \
    'mc alias set here http://localhost:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null && '"$1"
}
students() { echo 'SELECT string_agg(username, $$,$$ ORDER BY username) FROM "User"' | sql; }
conversations() { mongo codex 'db.sessions.find({}, { _id: 0 }).sort({ text: 1 }).toArray().map((s) => s.text).join()'; }
lessons() { mongo db 'db.python.countDocuments()'; }
files() { in_minio 'mc ls --json here/codex' | python3 -c 'import json,sys; print(",".join(sorted(json.loads(l)["key"] for l in sys.stdin)))'; }

docker compose up -d --wait
# The tables of the real API, from its own migrations.
for migration in prisma/migrations/*/migration.sql; do sql <"$migration"; done

add_student() { echo "INSERT INTO \"User\" (email, password, username, \"updatedAt\") VALUES ('$1@example.com', 'x', '$1', now());" | sql; }
add_student before
mongo codex 'db.sessions.insertOne({ text: "Olá, Logi! O que é um laço?" })' >/dev/null
mongo db 'db.python.insertMany([{ question: "a" }, { question: "b" }])' >/dev/null
in_minio 'echo "a file" | mc pipe here/codex/before.txt' >/dev/null

echo '--- backup'
mkdir -p "$BACKUP_DIR/2020-01-01T0000Z" "$BACKUP_RSYNC_TARGET"
touch -d '20 days ago' "$BACKUP_DIR/2020-01-01T0000Z"
bash deploy/backup.sh
backup=$(ls -d "$BACKUP_DIR"/20*)
same 'one backup is left, and the old one is gone' 1 "$(wc -l <<<"$backup")"
same 'only its owner can open it' 700 "$(stat -c %a "$backup")"
same 'the off-site copy has the same files' "$(ls "$backup")" "$(ls "$BACKUP_RSYNC_TARGET/$(basename "$backup")")"

echo '--- the data is lost, and something new arrives'
echo 'DELETE FROM "User";' | sql
add_student after
mongo codex 'db.sessions.deleteMany({}); db.sessions.insertOne({ text: "depois" })' >/dev/null
mongo db 'db.python.drop()' >/dev/null
in_minio 'mc rm here/codex/before.txt && echo new | mc pipe here/codex/after.txt' >/dev/null

echo '--- a damaged backup changes nothing'
cp -r "$backup" "$scratch/damaged"
echo damaged >>"$scratch/damaged/postgres.dump"
if bash deploy/restore.sh --yes "$scratch/damaged"; then fail 'a damaged backup was restored'; fi
same 'the students are the ones of now' after "$(students)"

echo '--- the wrong name stops the restore'
if bash deploy/restore.sh "$backup" <<<'another-project'; then fail 'it went on without the name'; fi
same 'the students are still the ones of now' after "$(students)"
same 'so are the conversations' depois "$(conversations)"
same 'and the files' after.txt "$(files)"

echo '--- restore'
bash deploy/restore.sh --yes "$backup"
docker compose up -d --wait
same 'the student is back, and only that one' before "$(students)"
same 'the conversation is back' 'Olá, Logi! O que é um laço?' "$(conversations)"
same 'the lessons are back' 2 "$(lessons)"
same 'the file is back, and only that one' before.txt "$(files)"
same 'the file is the same' 'a file' "$(in_minio 'mc cat here/codex/before.txt')"
same 'the API is running again' running "$(docker compose ps --format '{{.State}}' api)"
echo 'Backup and restore work.'
