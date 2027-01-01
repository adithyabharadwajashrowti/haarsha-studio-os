#!/bin/bash
# Builds the local Postgres copy (sbt7) that the database test suites run on, from nothing:
# starts Postgres 16 in /tmp/pgdata if it is not running, recreates sbt7, adds small stand-ins for the parts of
# Supabase the migrations use (auth, storage, realtime, vault, pg_net), applies every migration in supabase/migrations
# in order, then adds the test people and records (fixtures.sql). Nothing here touches the live project.
# Run as root from anywhere: bash tests/local_db/setup.sh      then: bash tests/run_all.sh db
set -u
here=$(cd "$(dirname "$0")" && pwd); root=$(cd "$here/../.." && pwd)
PG=/usr/lib/postgresql/16/bin; DATA=${PGDATA_DIR:-/tmp/pgdata}; DB=${SBDB:-sbt7}
psql_su() { su postgres -c "psql -q -v ON_ERROR_STOP=1 -d $DB"; }
if ! su postgres -c "psql -d postgres -Atc 'select 1'" >/dev/null 2>&1; then
  if [ ! -s "$DATA/PG_VERSION" ]; then
    mkdir -p "$DATA" && chown postgres "$DATA" && su postgres -c "$PG/initdb -D $DATA -A trust" >/dev/null || { echo "Could not create $DATA"; exit 1; }
  fi
  su postgres -c "$PG/pg_ctl -D $DATA -l /tmp/pg.log -w start" >/dev/null || { echo "Postgres did not start; see /tmp/pg.log"; exit 1; }
fi
su postgres -c "dropdb --if-exists $DB && createdb $DB" || exit 1
psql_su < "$here/supabase_stand_in.sql" 2>&1 | grep -v 'wal_level\|HINT' 
failed=0
for m in "$root"/supabase/migrations/*.sql; do
  # pg_net is not available outside Supabase; supabase_stand_in.sql provides net.http_post instead.
  out=$(grep -v -i 'create extension if not exists pg_net' "$m" | psql_su 2>&1 | grep -iE 'error|line [0-9]')
  if [ -n "$out" ]; then echo "$(basename "$m"): $out"; failed=1; fi
done
[ $failed = 0 ] || { echo "A migration did not apply; the copy is incomplete."; exit 1; }
psql_su < "$here/fixtures.sql" || exit 1
echo "Local copy $DB is ready: $(ls "$root"/supabase/migrations/*.sql | wc -l) migrations applied."
