#!/usr/bin/env bash
# Start MmannXdream's memory database (PostgreSQL 16 on Supabase's port 54322), apply the migration,
# restore the latest backup into a fresh database, and print the session brief.
# Data lives in $MX_MEMORY_HOME (default ~/.mx-memory), never inside this folder.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DATA="${MX_MEMORY_HOME:-$HOME/.mx-memory}"; PORT="${MX_DB_PORT:-54322}"
export MX_DB_URL="${MX_DB_URL:-postgresql://postgres@127.0.0.1:$PORT/postgres}"
PG="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)"; PG="${PG:-$(dirname "$(command -v pg_ctl)")}"
as_pg() { if [ "$(id -u)" = 0 ]; then su postgres -c "$1"; else bash -c "$1"; fi; }
if ! pg_isready -q -h 127.0.0.1 -p $PORT; then
  if [ ! -d "$DATA/pgdata" ]; then
    mkdir -p "$DATA/sock"; [ "$(id -u)" = 0 ] && chown -R postgres:postgres "$DATA"
    as_pg "$PG/initdb -D $DATA/pgdata -U postgres --auth=trust -E UTF8 >/dev/null"; FRESH=1
  fi
  as_pg "$PG/pg_ctl -D $DATA/pgdata -o '-p $PORT -k $DATA/sock -c listen_addresses=127.0.0.1' -l $DATA/pg.log start" >/dev/null
  for i in $(seq 1 30); do pg_isready -q -h 127.0.0.1 -p $PORT && break; sleep 0.5; done
fi
for f in "$HERE"/supabase/migrations/*.sql; do psql -q -X -h 127.0.0.1 -p $PORT -U postgres -v ON_ERROR_STOP=1 -f "$f" 2>&1 | grep -v NOTICE || true; done
if [ -n "${FRESH:-}" ] && ls "$HERE"/backup/*.sql >/dev/null 2>&1; then python3 "$HERE/mem.py" import "$(ls -1 "$HERE"/backup/*.sql | tail -1)"; fi
python3 "$HERE/mem.py" brief
