#!/bin/bash
# usage: as <n|anon> "<sql>"   -- runs in a transaction that is always rolled back
as() { local who=$1; shift
  if [ "$who" = anon ]; then pre="set local role anon;"; else
  uid=$(printf '00000000-0000-0000-0000-%012d' "$who")
  email=$(su postgres -c "psql -d ${SBDB:-sbt} -Atc \"select email from auth.users where id = '$uid'\"");
  pre="set local role authenticated; select set_config('request.jwt.claim.sub','$uid',true); select set_config('request.jwt.claims','{\"email\":\"$email\",\"sub\":\"$uid\"}',true);"; fi
  su postgres -c "psql -d ${SBDB:-sbt} -Atq" <<SQL 2>&1 | grep -v '^$' | grep -v '^0000\|^{' | tr '\n' ' '
begin; $pre $*; rollback;
SQL
echo; }
