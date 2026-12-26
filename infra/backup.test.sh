#!/bin/sh
# Test of backup.sh with its own PostgreSQL inside the container, without touching any real database: pnpm backup:test
set -eu
export PGHOST=/tmp/src PGUSER=postgres PGDATABASE=taller BACKUP_PATH=/tmp/copias BACKUP_KEEP=3 BACKUP_HOUR=0
SCRIPT="sh $(dirname "$0")/backup.sh"
fail() { echo "FAILED: $1"; exit 1; }
sql() { psql -X -At -d "${2:-$PGDATABASE}" -c "$1"; }
files() { ls -1 "$BACKUP_PATH"/*.dump 2>/dev/null | wc -l; }

mkdir -p "$PGHOST" "$BACKUP_PATH" /tmp/bin
chown postgres "$PGHOST"
gosu postgres initdb -D /tmp/src/data -A trust >/dev/null 2>&1
gosu postgres pg_ctl -D /tmp/src/data -w -l /tmp/src/log -o "-c listen_addresses='' -c unix_socket_directories=/tmp/src" start >/dev/null
createdb taller
sql 'CREATE TABLE "Customer" (id int PRIMARY KEY, name text); INSERT INTO "Customer" SELECT g, $$Ñandú $$ || g FROM generate_series(1, 500) g;
  CREATE TABLE "BackupStatus" (id int PRIMARY KEY, "lastOkAt" timestamp(3), "lastSize" int, "lastErrorAt" timestamp(3), folder text, program text, button boolean)' >/dev/null

$SCRIPT now >/dev/null 2>&1 || fail "the normal backup"
[ "$(files)" = 1 ] || fail "the backup is not there"
[ "$(sql 'SELECT "lastOkAt" > now() AT TIME ZONE $$UTC$$ - interval $$1 minute$$ AND "lastSize" > 0 AND "lastErrorAt" IS NULL FROM "BackupStatus"')" = t ] || fail "the status was not published"

[ "$(sql 'SELECT folder IS NULL FROM "BackupStatus"')" = t ] || fail "does not say a folder has yet to be chosen"
BACKUP_DIR="D:/Copias d'en Muñoz" BACKUP_PROGRAM="C:/Users/Ana/ERP d'en Muñoz" BACKUP_BUTTON=1 $SCRIPT now >/dev/null 2>&1 || fail "the backup in another folder"
[ "$(sql 'SELECT folder FROM "BackupStatus"')" = "D:/Copias d'en Muñoz" ] || fail "does not say which folder was chosen"
[ "$(sql 'SELECT program, button FROM "BackupStatus"')" = "C:\Users\Ana\ERP d'en Muñoz|t" ] || fail "does not say where the program is"
BACKUP_PROGRAM=/srv/motorops $SCRIPT now >/dev/null 2>&1 || fail "the backup on Linux"
[ "$(sql 'SELECT program IS NULL AND NOT button FROM "BackupStatus"')" = t ] || fail "offers the Windows dialog on Linux"
ls -1 "$BACKUP_PATH"/*.dump | tail -n +2 | xargs -r rm

# (pg_dump lowercases patterns: hence *ustomer*.)
# A half-done backup or one with missing rows does not count as good, and does not take the previous one down with it.
real=$(command -v pg_dump)
printf '#!/bin/sh\n%s "$@"; for f; do :; done; truncate -s 900 "$3"\n' "$real" >/tmp/bin/pg_dump
chmod +x /tmp/bin/pg_dump
PATH="/tmp/bin:$PATH" $SCRIPT now >/dev/null 2>&1 && fail "took a truncated backup as good"
printf '#!/bin/sh\n%s --exclude-table-data=*ustomer* "$@"\n' "$real" >/tmp/bin/pg_dump
PATH="/tmp/bin:$PATH" $SCRIPT now >/tmp/out 2>&1 && fail "took a backup without rows as good"
grep -q 'table Customer does not match' /tmp/out || fail "does not say which table is missing"
[ "$(files)" = 1 ] || fail "a bad backup was left as good"
[ "$(sql 'SELECT "lastErrorAt" IS NOT NULL AND "lastOkAt" IS NOT NULL FROM "BackupStatus"')" = t ] || fail "the failure was not published"

# The last three good ones are kept.
for _ in 1 2 3 4; do sleep 1; $SCRIPT now >/dev/null 2>&1 || fail "repeating the backup"; done
[ "$(files)" = 3 ] || fail "does not delete the old ones"

# Restoring creates another database and does not touch the one in use.
sql 'DELETE FROM "Customer" WHERE id > 10' >/dev/null
$SCRIPT restore latest >/dev/null
restored=$(sql "SELECT datname FROM pg_database WHERE datname LIKE 'taller_restored_%'")
[ "$(sql 'SELECT count(*), max(name) FROM "Customer" WHERE id = 500' "$restored")" = '1|Ñandú 500' ] || fail "the restored database does not have the data"
[ "$(sql 'SELECT count(*) FROM "Customer"')" = 10 ] || fail "touched the database in use"
$SCRIPT restore missing.dump >/dev/null && fail "restores a file that does not exist"

# Running: it makes the day's if missing, and only one.
rm -f "$BACKUP_PATH"/*.dump
$SCRIPT >/dev/null 2>&1 & loop=$!
for _ in $(seq 30); do [ "$(files)" = 1 ] && break; sleep 1; done
[ "$(files)" = 1 ] || fail "does not make the missing backup on start"
kill "$loop"; wait "$loop" 2>/dev/null || true
$SCRIPT >/dev/null 2>&1 & loop=$!
sleep 6; [ "$(files)" = 1 ] || fail "repeats the day's backup"
kill "$loop"
echo "backup.sh: all good"
