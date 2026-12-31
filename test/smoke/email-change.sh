#!/usr/bin/env bash
# Tries the rules of the email change on a real PostgreSQL, with the
# statements PrismaEmailChangeStore sends (src/email-change), written as SQL:
# the unit tests use a stand-in for the database, which can't show what
# happens when requests arrive together.
#
# It needs psql and a database with every migration applied, and nothing
# else in the two tables. It deletes the rows it creates.
#   PGHOST=... PGPORT=... PGUSER=... PGDATABASE=... bash test/smoke/email-change.sh
set -euo pipefail

fail() { echo "FAILED: $*" >&2; exit 1; }
same() { [[ $2 == "$3" ]] || fail "$1: expected '$2', got '$3'"; echo "ok: $1"; }
sql() { psql -v ON_ERROR_STOP=1 -qtA "$@"; }
# The status line of a statement ("UPDATE 1"), or the error.
status() { psql -v ON_ERROR_STOP=1 -c "$1" 2>&1 | tail -1 || true; }
refused() { if psql -v ON_ERROR_STOP=1 -q -c "$2" >/dev/null 2>&1; then fail "$1"; fi; echo "ok: $1"; }

tag=smoke-$$-$RANDOM
cleanup() {
  sql -c "DELETE FROM \"User\" WHERE \"username\" LIKE '$tag%';
          DELETE FROM \"EmailCodeSent\" WHERE \"addressHash\" LIKE '$tag%';" >/dev/null 2>&1 || true
}
trap cleanup EXIT

user() {
  sql -c "INSERT INTO \"User\" (email, password, username, \"updatedAt\")
          VALUES ('$1@$tag.example', 'x', '$tag-$1', now()) RETURNING id;"
}
ana=$(user ana); bia=$(user bia)

request() { # user, new email -> id
  sql -c "INSERT INTO \"EmailChange\" (\"userId\", \"newEmail\", \"codeHash\", \"expiresAt\")
          VALUES ($1, '$2', 'hash', now() + interval '15 minutes') RETURNING id;"
}
LIVE='"usedAt" IS NULL AND "endedAt" IS NULL'
# PrismaEmailChangeStore.countTry
try="UPDATE \"EmailChange\" SET \"attempts\" = \"attempts\" + 1
     WHERE \"id\" = %s AND $LIVE AND \"expiresAt\" > now() AND \"attempts\" < 5"

# --- one request of an account at a time -------------------------------
first=$(request "$ana" "nova@$tag.example")
refused "a second request can't be alive beside the first" \
  "INSERT INTO \"EmailChange\" (\"userId\", \"newEmail\", \"codeHash\", \"expiresAt\")
   VALUES ($ana, 'outra@$tag.example', 'hash', now() + interval '15 minutes')"
sql -c "UPDATE \"EmailChange\" SET \"endedAt\" = now() WHERE \"id\" = $first" >/dev/null
second=$(request "$ana" "nova@$tag.example")
same "a new request is saved once the earlier one ended" \
  1 "$(sql -c "SELECT count(*) FROM \"EmailChange\" WHERE \"userId\" = $ana AND $LIVE")"
other=$(request "$bia" "bia.nova@$tag.example")
echo "ok: another account has its own request"

# Two requests sent together (PrismaEmailChangeStore.open): each locks the
# account, ends what is alive and saves its own.
open() {
  sql <<SQL >/dev/null
BEGIN;
SELECT "id" FROM "User" WHERE "id" = $ana FOR NO KEY UPDATE;
SELECT pg_sleep(0.3);
UPDATE "EmailChange" SET "endedAt" = now() WHERE "userId" = $ana AND $LIVE;
INSERT INTO "EmailChange" ("userId", "newEmail", "codeHash", "expiresAt")
VALUES ($ana, '$1@$tag.example', 'hash', now() + interval '15 minutes');
COMMIT;
SQL
}
open junta1 & one=$!; open junta2 & two=$!
wait $one || fail "the first of two requests sent together"
wait $two || fail "the second of two requests sent together"
same "two requests sent together leave one alive" \
  1 "$(sql -c "SELECT count(*) FROM \"EmailChange\" WHERE \"userId\" = $ana AND $LIVE")"
live=$(sql -c "SELECT \"id\" FROM \"EmailChange\" WHERE \"userId\" = $ana AND $LIVE")

# --- 5 tries, also when 20 arrive together -----------------------------
out=$(mktemp -d)
for n in $(seq 20); do
  status "$(printf "$try" "$live")" > "$out/$n" &
done
wait
same "of 20 tries sent together, 5 are counted" \
  5 "$(cat "$out"/* | grep -c '^UPDATE 1$')"
same "the other 15 change nothing" \
  15 "$(cat "$out"/* | grep -c '^UPDATE 0$')"
rm -rf "$out"
same "the code has had 5 tries" \
  5 "$(sql -c "SELECT \"attempts\" FROM \"EmailChange\" WHERE \"id\" = $live")"
refused "the database itself refuses a sixth" \
  "UPDATE \"EmailChange\" SET \"attempts\" = 6 WHERE \"id\" = $live"

# --- a code that is too old, used or ended gets no try ------------------
sql -c "UPDATE \"EmailChange\" SET \"expiresAt\" = now() - interval '1 second' WHERE \"id\" = $other" >/dev/null
same "a code that is too old gets no try" "UPDATE 0" "$(status "$(printf "$try" "$other")")"
sql -c "UPDATE \"EmailChange\" SET \"expiresAt\" = now() + interval '15 minutes', \"endedAt\" = now() WHERE \"id\" = $other" >/dev/null
same "an ended code gets no try" "UPDATE 0" "$(status "$(printf "$try" "$other")")"
sql -c "UPDATE \"EmailChange\" SET \"endedAt\" = NULL, \"usedAt\" = now() WHERE \"id\" = $other" >/dev/null
same "a used code gets no try" "UPDATE 0" "$(status "$(printf "$try" "$other")")"
sql -c "DELETE FROM \"EmailChange\" WHERE \"userId\" IN ($ana, $bia)" >/dev/null

# --- the code is used once, and with the email (store.confirm) ----------
code=$(request "$ana" "nova@$tag.example")
sql -c "INSERT INTO \"PasswordReset\" (\"userId\", \"tokenHash\", \"expiresAt\")
        VALUES ($ana, '$tag-link', now() + interval '30 minutes')" >/dev/null
confirm() { # request, user, new email
  psql -v ON_ERROR_STOP=1 -qtA <<SQL 2>&1 || true
BEGIN;
SELECT "id" AS account FROM "User" WHERE "id" = $2 FOR NO KEY UPDATE \\gset
UPDATE "EmailChange" SET "usedAt" = now()
 WHERE "id" = $1 AND "userId" = $2 AND $LIVE AND "expiresAt" > now() RETURNING 1 AS used \\gset
SELECT pg_sleep(0.3);
\\if :{?used}
  \\echo used
  UPDATE "User" SET "email" = '$3', "tokenVersion" = "tokenVersion" + 1, "keptSessionId" = 'this-phone'
   WHERE "id" = $2;
  DELETE FROM "PasswordReset" WHERE "userId" = $2 AND "usedAt" IS NULL;
\\endif
COMMIT;
SQL
}
out=$(mktemp -d)
confirm "$code" "$ana" "nova@$tag.example" > "$out/1" & one=$!
confirm "$code" "$ana" "nova@$tag.example" > "$out/2" & two=$!
wait $one $two
same "the same code sent twice together is used once" \
  1 "$(cat "$out"/* | grep -c '^used$')"
rm -rf "$out"
same "the email changed, once, and the session that typed the code is kept" \
  "nova@$tag.example|1|this-phone" \
  "$(sql -c "SELECT \"email\", \"tokenVersion\", \"keptSessionId\" FROM \"User\" WHERE \"id\" = $ana")"
same "the reset link that went to the old address is gone" \
  0 "$(sql -c "SELECT count(*) FROM \"PasswordReset\" WHERE \"userId\" = $ana")"

# Someone has the email by then: the database's own index stops the change
# and the transaction undoes the use of the code.
taken=$(request "$bia" "nova@$tag.example")
answer=$(confirm "$taken" "$bia" "nova@$tag.example")
[[ $answer == *"User_email_key"* ]] || fail "an email someone has: expected the unique index, got '$answer'"
echo "ok: an email someone else has is refused by the database"
same "and nothing of that change stays" \
  "bia@$tag.example|0|t" \
  "$(sql -c "SELECT u.\"email\", u.\"tokenVersion\", e.\"usedAt\" IS NULL FROM \"User\" u JOIN \"EmailChange\" e ON e.\"userId\" = u.\"id\" WHERE u.\"id\" = $bia")"

# --- deleting the account --------------------------------------------------
sql -c "INSERT INTO \"EmailCodeSent\" (\"addressHash\") VALUES ('$tag-address')" >/dev/null
sql -c "DELETE FROM \"User\" WHERE \"id\" = $bia" >/dev/null
same "the requests go with the account" \
  0 "$(sql -c "SELECT count(*) FROM \"EmailChange\" WHERE \"userId\" = $bia")"
same "the count of codes sent to a mailbox has no account, and stays for its day" \
  1 "$(sql -c "SELECT count(*) FROM \"EmailCodeSent\" WHERE \"addressHash\" = '$tag-address'")"

# PrismaEmailChangeStore.forget
sql -c "UPDATE \"EmailCodeSent\" SET \"createdAt\" = now() - interval '25 hours' WHERE \"addressHash\" = '$tag-address';
        UPDATE \"EmailChange\" SET \"createdAt\" = now() - interval '25 hours' WHERE \"userId\" = $ana;
        DELETE FROM \"EmailChange\" WHERE \"createdAt\" < now() - interval '24 hours';
        DELETE FROM \"EmailCodeSent\" WHERE \"createdAt\" < now() - interval '24 hours';" >/dev/null
same "after a day neither is kept" \
  "0|0" "$(sql -c "SELECT (SELECT count(*) FROM \"EmailChange\" WHERE \"userId\" = $ana), (SELECT count(*) FROM \"EmailCodeSent\" WHERE \"addressHash\" = '$tag-address')")"

echo "All email change checks passed."
