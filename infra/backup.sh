#!/bin/sh
# Database backups (docs/adr/0023). Without arguments it keeps running: one backup a day from BACKUP_HOUR and,
# if the machine was off at that time, as soon as it is turned on; the first one, on installing it. Also: `now` (one now) and `restore <file|latest>`
# (into a NEW database; it never touches the one in use). The connection goes in the PG* variables.
set -eu
umask 077
DIR=${BACKUP_PATH:-/backups}
KEEP=${BACKUP_KEEP:-30}
HOUR=${BACKUP_HOUR:-3}
ERROR="$DIR/.last-error"

log() { echo "[backup] $(date '+%F %T') $*"; }
copies() { ls -1 "$DIR/$PGDATABASE"-[0-9]*.dump 2>/dev/null || true; }

# Rows of each table. It receives the connection as psql options.
counts() {
  psql -X -At -v ON_ERROR_STOP=1 "$@" -c "SELECT table_name, (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM public.%I', table_name), false, true, '')))[1]::text
    FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name"
}

# $1 restored, $2 before and $3 after the backup: with the application running, each table must fall between the two.
same_rows() {
  awk -F'|' '
    FNR == 1 { file++ }
    file == 1 { restored[$1] = $2; next }
    file == 2 { before[$1] = $2; next }
    { n++; b = before[$1]; lo = b < $2 + 0 ? b + 0 : $2 + 0; hi = b > $2 + 0 ? b + 0 : $2 + 0
      if (!($1 in restored) || restored[$1] + 0 < lo || restored[$1] + 0 > hi) { print "table " $1 " does not match"; bad = 1 } }
    END { if (!n) { print "there are no tables"; bad = 1 } exit bad }' "$1" "$2" "$3"
}

# Restores $1 in a temporary PostgreSQL in this container, without a network, and compares the rows with $2 and $3.
verify() (
  tmp=$(mktemp -d)
  chown postgres "$tmp"
  trap 'gosu postgres pg_ctl -D "$tmp/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
  gosu postgres initdb -D "$tmp/data" -U postgres -A trust -E UTF8 >/dev/null &&
    gosu postgres pg_ctl -D "$tmp/data" -w -l "$tmp/log" -o "-c listen_addresses='' -c unix_socket_directories='$tmp' -c fsync=off" start >/dev/null &&
    pg_restore -h "$tmp" -U postgres -d postgres --no-owner --no-acl --exit-on-error "$1" &&
    counts -h "$tmp" -U postgres -d postgres >"$tmp/restored" &&
    same_rows "$tmp/restored" "$2" "$3"
)

backup() (
  work=$(mktemp -d)
  partial="$DIR/.$PGDATABASE.partial"
  trap 'rm -rf "$work" "$partial"' EXIT
  # No `set -e` in here (it is called from an `if`): each step is chained.
  counts >"$work/before" &&
    pg_dump -Fc -f "$partial" &&
    counts >"$work/after" &&
    verify "$partial" "$work/before" "$work/after" &&
    file="$DIR/$PGDATABASE-$(date +%Y%m%d-%H%M%S).dump" &&
    mv "$partial" "$file" &&
    log "backup checked: $(basename "$file"), $(wc -c <"$file") bytes" || return 1
  # By number and not by date: if backups fail, the good ones are not gradually deleted.
  copies | sort -r | tail -n +$((KEEP + 1)) | while read -r old; do rm -f "$old"; done
)

run() {
  # One at a time: the automatic one and one requested by hand do not overlap.
  exec 9>"$DIR/.lock"
  flock 9
  if backup; then rm -f "$ERROR"; ok=0; else log "THE BACKUP FAILED"; touch "$ERROR"; ok=1; fi
  flock -u 9
  publish
  return $ok
}

# Leaves the status in the database so that it shows in Settings. If the table does not exist yet or the database does not answer, next time.
publish() {
  last=$(copies | sort | tail -n 1)
  ok_at=NULL size=NULL error_at=NULL
  [ -n "$last" ] && ok_at="to_timestamp($(stat -c %Y "$last")) AT TIME ZONE 'UTC'" size=$(stat -c %s "$last")
  [ -f "$ERROR" ] && error_at="to_timestamp($(stat -c %Y "$ERROR")) AT TIME ZONE 'UTC'"
  # Only Windows has the folder dialog, and the file that opens it.
  case "${BACKUP_PROGRAM:-}" in [A-Za-z]:*) program=$BACKUP_PROGRAM ;; *) program= ;; esac
  # The folders go through the input and as psql variables, which quote them.
  psql -X -q -v folder="${BACKUP_DIR:-}" -v program="$program" -v button="${BACKUP_BUTTON:-}" >/dev/null 2>&1 <<SQL || true
INSERT INTO "BackupStatus" (id, "lastOkAt", "lastSize", "lastErrorAt", folder, program, button) VALUES (1, $ok_at, $size, $error_at, nullif(:'folder', ''), nullif(replace(:'program', '/', '\'), ''), :'button' = '1')
    ON CONFLICT (id) DO UPDATE SET "lastOkAt" = excluded."lastOkAt", "lastSize" = excluded."lastSize", "lastErrorAt" = excluded."lastErrorAt", folder = excluded.folder, program = excluded.program, button = excluded.button;
SQL
}

due() {
  # Just installed: the first one, without waiting for the time.
  [ -n "$(copies)" ] || [ -f "$ERROR" ] || return 0
  [ "$(date +%-H)" -ge "$HOUR" ] || return 1
  [ -z "$(ls "$DIR/$PGDATABASE-$(date +%Y%m%d)"-*.dump 2>/dev/null)" ] || return 1
  # After a failure, it is retried every hour.
  [ -z "$(find "$ERROR" -mmin -60 2>/dev/null)" ]
}

restore() {
  file=${1:-}
  [ "$file" = latest ] && file=$(basename "$(copies | sort | tail -n 1)")
  if [ -z "$file" ] || [ ! -f "$DIR/$(basename "$file")" ]; then
    echo "Say which backup to restore (or latest):"
    copies | sort | xargs -r -n 1 basename
    return 1
  fi
  target="${PGDATABASE}_restored_$(date +%Y%m%d%H%M%S)"
  createdb "$target"
  pg_restore -d "$target" --no-owner --no-acl --exit-on-error "$DIR/$(basename "$file")"
  echo "Restored into a new database: $target. The one in use ($PGDATABASE) is unchanged."
  echo "To use it, change the database name in .env, in POSTGRES_DB and DATABASE_URL, and run: pnpm app:up"
}

mkdir -p "$DIR"
case "${1:-loop}" in
  now) run ;;
  restore) restore "${2:-}" ;;
  loop)
    trap 'exit 0' TERM INT
    log "one backup a day from $HOUR:00; $KEEP are kept"
    while true; do
      if due; then run || true; else publish; fi
      sleep 300 &
      wait $!
    done
    ;;
  *) echo "usage: backup.sh [now | restore <file|latest>]"; exit 2 ;;
esac
