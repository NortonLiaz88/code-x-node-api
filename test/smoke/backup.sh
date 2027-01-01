#!/usr/bin/env bash
# Takes a backup with deploy/backup.sh, loses the data, and brings it back
# with deploy/restore.sh, on the real databases of docker-compose.prod.yml.
# CI runs it (job "backup"). It needs Docker and age, and removes what it
# creates.
#   bash test/smoke/backup.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

export COMPOSE_FILE=test/smoke/backup.compose.yml
# The production file asks for these; none of them is a real secret.
export POSTGRES_PASSWORD=only-for-this-test
export MINIO_ACCESS_KEY=only-for-this-test MINIO_SECRET_KEY=only-for-this-test
export MINIO_BUCKET=codex

scratch=$(mktemp -d)
export BACKUP_DIR=$scratch/backups BACKUP_KEEP_DAYS=12
export BACKUP_RSYNC_TARGET=$scratch/off-site
age-keygen -o "$scratch/key" 2>/dev/null
BACKUP_AGE_RECIPIENT=$(age-keygen -y "$scratch/key")
export BACKUP_AGE_RECIPIENT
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
# The second disk has other things, and a copy whose backup is gone.
mkdir "$BACKUP_RSYNC_TARGET/2019 photos"
echo mine | tee "$BACKUP_RSYNC_TARGET/2019 photos/a.jpg" >"$BACKUP_RSYNC_TARGET/2020.txt"
touch "$BACKUP_RSYNC_TARGET/2020-01-01T0000Z.tar.age" "$BACKUP_RSYNC_TARGET/.2020-01-01T0000Z.tar.age.aB3xYz"
bash deploy/backup.sh
backup=$(ls -d "$BACKUP_DIR"/20*)
same 'one backup is left, and the old one is gone' 1 "$(wc -l <<<"$backup")"
same 'only its owner can open it' 700 "$(stat -c %a "$backup")"
name=$(basename "$backup")
same 'the second copy is one file, and the old one is gone' "$name.tar.age" "$(cd "$BACKUP_RSYNC_TARGET" && ls -A | grep -v '^20[12][09][ .]')"
same 'the other files of that disk are still there' 'mine mine' "$(cat "$BACKUP_RSYNC_TARGET/2019 photos/a.jpg" "$BACKUP_RSYNC_TARGET/2020.txt" | xargs)"
same 'it is encrypted' age-encryption.org/v1 "$(head -n 1 "$BACKUP_RSYNC_TARGET/$name.tar.age")"
age-keygen -o "$scratch/other-key" 2>/dev/null
if age -d -i "$scratch/other-key" "$BACKUP_RSYNC_TARGET/$name.tar.age" >/dev/null 2>&1; then fail 'another key opens it'; fi
mkdir "$scratch/opened"
age -d -i - "$BACKUP_RSYNC_TARGET/$name.tar.age" <"$scratch/key" | tar -xf - -C "$scratch/opened"
diff -r "$backup" "$scratch/opened/$name" || fail 'the second copy is not the same'
echo 'ok: the secret key opens it, and it is the same backup'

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

echo '--- restore, from the second copy'
bash deploy/restore.sh --yes "$scratch/opened/$name"
docker compose up -d --wait
same 'the student is back, and only that one' before "$(students)"
same 'the conversation is back' 'Olá, Logi! O que é um laço?' "$(conversations)"
same 'the lessons are back' 2 "$(lessons)"
same 'the file is back, and only that one' before.txt "$(files)"
same 'the file is the same' 'a file' "$(in_minio 'mc cat here/codex/before.txt')"
same 'the API is running again' running "$(docker compose ps --format '{{.State}}' api)"

echo '--- a rehearsal leaves production alone'
add_student later
table=$(bash deploy/rehearse-restore.sh "$backup")
echo "$table"
same 'it counts the backup beside production' 'accounts 1 2' "$(grep accounts <<<"$table" | xargs)"
same 'the lessons too' 'lessons 2 2' "$(grep lessons <<<"$table" | xargs)"
same 'production still has both students' before,later "$(students)"
same 'nothing of the rehearsal is left' '' "$(docker volume ls -q --filter label=com.docker.compose.project=codex-restore-test)"

echo '--- old backups go, also when the new one fails, but never the last'
mv "$backup" "$BACKUP_DIR/2020-01-02T0000Z"
mkdir "$BACKUP_DIR/2020-01-01T0000Z"
touch -d '13 days ago' "$BACKUP_DIR"/2020-*
docker compose stop postgres >/dev/null 2>&1
if bash deploy/backup.sh; then fail 'a backup without its database'; fi
same 'the newest is left, whatever its age' 2020-01-02T0000Z "$(ls "$BACKUP_DIR")"
same 'no encrypted file outlives its backup' '' "$(ls "$BACKUP_DIR/.encrypted")"
docker compose start postgres >/dev/null 2>&1 && docker compose up -d --wait
if BACKUP_KEEP_DAYS=14 bash deploy/backup.sh; then fail 'it keeps them for longer than promised'; fi

echo '--- a second disk that is away does not stop the backup'
code=0
BACKUP_RSYNC_TARGET=$scratch/no-disk/backups/codex bash deploy/backup.sh || code=$?
same 'it says so' 3 "$code"
same 'the new backup is here' 1 "$(ls "$BACKUP_DIR" | grep -vc 2020)"
same 'and the old one is gone' 0 "$(ls "$BACKUP_DIR" | grep -c 2020)"
echo '--- without a key nothing leaves the server'
code=0
BACKUP_AGE_RECIPIENT='' BACKUP_RSYNC_TARGET=$scratch/plain bash deploy/backup.sh || code=$?
same 'it says so too' 3 "$code"
[[ ! -e $scratch/plain ]] || fail 'it copied without encryption'
echo 'Backup and restore work.'
