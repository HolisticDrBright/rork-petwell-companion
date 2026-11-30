#!/usr/bin/env bash
# Apply every migration to a throwaway local Postgres and run the SQL checks
# in supabase/tests/. Nothing here touches a Supabase project.
#
#   ./scripts/run-sql-checks.sh                 # every check
#   ./scripts/run-sql-checks.sh medical-id      # checks whose file name matches
#
# Needs the Postgres 14+ server binaries (initdb, pg_ctl) on this machine. On
# Debian/Ubuntu they live in /usr/lib/postgresql/<version>/bin. Postgres will
# not run as root, so when invoked as root the script uses the `postgres`
# user.
#
# Each check file is written to roll its own fixtures back, and each runs with
# ON_ERROR_STOP, so one failing assertion fails the run.
#
# What this does not prove: behaviour that depends on Supabase services
# themselves (Auth, Storage, Realtime, pg_cron). supabase/tests/local/
# supabase-shim.sql stands in for those just far enough to load the schema.
set -euo pipefail

cd "$(dirname "$0")/.."
FILTER="${1:-}"

BIN="${PG_BIN:-}"
if [ -z "$BIN" ]; then
  if command -v initdb >/dev/null 2>&1; then
    BIN="$(dirname "$(command -v initdb)")"
  else
    BIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
  fi
fi
if [ -z "$BIN" ] || [ ! -x "$BIN/initdb" ]; then
  echo "Postgres server binaries not found. Set PG_BIN to the directory holding initdb." >&2
  exit 2
fi

PORT="${PG_PORT:-54329}"
RUNAS=()
if [ "$(id -u)" -eq 0 ]; then
  id postgres >/dev/null 2>&1 || { echo "Running as root needs a 'postgres' user to own the database." >&2; exit 2; }
  RUNAS=(runuser -u postgres --)
  WORK="$(runuser -u postgres -- mktemp -d /var/tmp/petwell-sqlcheck.XXXXXX)"
else
  WORK="$(mktemp -d "${TMPDIR:-/var/tmp}/petwell-sqlcheck.XXXXXX")"
fi
DATA="$WORK/data"
SOCK="$WORK"

cleanup() {
  "${RUNAS[@]}" "$BIN/pg_ctl" -D "$DATA" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

"${RUNAS[@]}" "$BIN/initdb" -D "$DATA" -U postgres -A trust --locale=C --encoding=UTF8 >/dev/null
"${RUNAS[@]}" "$BIN/pg_ctl" -D "$DATA" -w -l "$WORK/server.log" \
  -o "-p $PORT -c listen_addresses='' -c unix_socket_directories='$SOCK' -c fsync=off -c wal_level=logical" start >/dev/null

run_sql() { psql -X -q -v ON_ERROR_STOP=1 -h "$SOCK" -p "$PORT" -U postgres -d postgres "$@"; }

run_sql -f supabase/tests/local/supabase-shim.sql >/dev/null

applied=0
# Numbered files first, then timestamped ones: the order they were written in.
for file in $(ls supabase/migrations/*.sql | sort -V); do
  if ! run_sql -f "$file" >"$WORK/migrate.log" 2>&1; then
    echo "FAIL applying $file"
    tail -15 "$WORK/migrate.log"
    exit 1
  fi
  applied=$((applied + 1))
done
echo "Applied $applied migrations to a throwaway database."

failed=0
ran=0
for check in supabase/tests/*.sql; do
  name="$(basename "$check" .sql)"
  if [ -n "$FILTER" ] && [[ "$name" != *"$FILTER"* ]]; then continue; fi
  ran=$((ran + 1))
  if run_sql -f "$check" >"$WORK/check.log" 2>&1; then
    echo "PASS $name"
  else
    echo "FAIL $name"
    grep -E 'ERROR|DETAIL|CONTEXT|HINT' "$WORK/check.log" | head -8
    failed=1
  fi
done

if [ "$ran" -eq 0 ]; then echo "No check matched '$FILTER'."; exit 2; fi
exit "$failed"
