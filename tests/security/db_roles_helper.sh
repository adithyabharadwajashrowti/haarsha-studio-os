#!/bin/bash
# usage: as <n|anon> "<sql>"   -- runs in a transaction that is always rolled back
as() { local who=$1; shift
  if [ "$who" = anon ]; then pre="set local role anon;"; else
  email=$(su postgres -c "psql -d ${SBDB:-sbt} -Atc \"select email from auth.users where id::text like '%$who'\""); 
  pre="set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000$who',true); select set_config('request.jwt.claims','{\"email\":\"$email\",\"sub\":\"00000000-0000-0000-0000-00000000000$who\"}',true);"; fi
  su postgres -c "psql -d ${SBDB:-sbt} -Atq" <<SQL 2>&1 | grep -v '^$' | grep -v '^0000\|^{' | tr '\n' ' '
begin; $pre $*; rollback;
SQL
echo; }
