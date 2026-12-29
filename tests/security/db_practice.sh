#!/bin/bash
# Practice manual part 1 on the local copy (sbt7, 0008 + 0009 applied): new roles, project lead/deputy/cover, drawing release.
# Users (db_roles_helper.sh): 1 principal, 2 junior (tm-j), 6 senior, 9 drafting (tm-drf), 10 Associate, 11 Project Coordinator,
# 12 Site Architect (tm-sitea, the deputy), 13 BIM/CAD, 14 3D Visualiser, 15 Project Architect (tm-pa, the lead).
SBDB=sbt7; . "$(dirname "$0")/db_roles_helper.sh"
P=0; F=0; ok() { echo "PASS  $1"; P=$((P+1)); }; no() { echo "FAIL  $1   ($2)"; F=$((F+1)); }
q() { su postgres -c "psql -d sbt7 -Atq -v ON_ERROR_STOP=1" <<<"$1"; }
denied() { echo "$1" | grep -qiE "error|denied|violates|cannot|only|must|needs|not allowed"; }
TODAY=$(TZ=Asia/Kolkata date +%F); TOM=$(TZ=Asia/Kolkata date -d tomorrow +%F)
PRJ='{"id":"ppm","name":"PM test","stage":"Design Development","team":["tm-pa","tm-j","tm-drf","tm-sitea"],"projLead":"tm-pa","deputy":"tm-sitea","code":"HA-26-026","stages":[],"consultants":[]}'
setp() { q "delete from public.records where collection='projects' and id='ppm'; insert into public.records(collection,id,data) values ('projects','ppm','$1'::jsonb)"; }
setd() { q "delete from public.records where collection='drawings' and id='dpm'; insert into public.records(collection,id,data) values ('drawings','dpm','$1'::jsonb)"; }
dw() { echo "{\"id\":\"dpm\",\"pid\":\"ppm\",\"no\":\"A-105\",\"title\":\"Ground floor plan\",\"disc\":\"Architectural\",\"rev\":\"R03\",\"author\":\"tm-j\",$1}"; }
upd() { echo "update public.records set data = data || '$1'::jsonb where collection='drawings' and id='dpm' returning 'updated'"; }
setp "$PRJ"
q "insert into public.records(collection,id,data) values ('projects','pother','{\"id\":\"pother\",\"name\":\"Other\",\"team\":[\"tm-s\"],\"stages\":[],\"consultants\":[]}') on conflict do nothing"

# ---- roles
r=$(as 10 "select count(*) from public.records where collection='projects' and id='pother'"); [ "$(echo $r)" = 1 ] && ok "Associate Architect sees projects they are not on (Senior Architect rights)" || no "associate reads all" "$r"
r=$(as 11 "select count(*) from public.records where collection='invoices'"); r2=$(as 6 "select count(*) from public.records where collection='invoices'"); [ "$(echo $r)" = "$(echo $r2)" ] && ok "Project Coordinator has the same finance access as a Senior Architect (none)" || no "coord invoices" "$r vs $r2"
r=$(as 13 "select count(*) from public.records where collection='leads'"); r2=$(as 9 "select count(*) from public.records where collection='leads'"); [ "$(echo $r)" = "$(echo $r2)" ] && [ "$(echo $r)" = 0 ] && ok "BIM / CAD Team sees no sales pipeline, like the Drafting Team" || no "bim leads" "$r / $r2"
r=$(as 14 "select count(*) from public.records where collection='leads'"); [ "$(echo $r)" = 0 ] && ok "3D Visualiser sees no sales pipeline" || no "viz leads" "$r"
r=$(as 12 "insert into public.records(collection,id,data) values ('tasks','tpm1','{\"id\":\"tpm1\",\"pid\":\"ppm\",\"title\":\"x\"}') returning 'ok'"); echo "$r" | grep -q ok && ok "Site Architect on the project team can add its tasks (Project Architect rights)" || no "sitea task" "$r"
# (any design role can add a task to a project it isn't on today: an existing gap, reported separately; the Site Architect matches the Project Architect)
r=$(as 12 "insert into public.records(collection,id,data) values ('tasks','tpm2','{\"id\":\"tpm2\",\"pid\":\"pother\",\"title\":\"x\"}') returning 'ok'"); r2=$(as 15 "insert into public.records(collection,id,data) values ('tasks','tpm3','{\"id\":\"tpm3\",\"pid\":\"pother\",\"title\":\"x\"}') returning 'ok'"); [ "$(echo $r)" = "$(echo $r2)" ] && ok "…and has exactly the Project Architect's rights on other projects" || no "sitea vs pa" "$r / $r2"
r=$(as 1 "insert into public.members(email,team_id,name,role,active) values ('x@s.in','tm-x','X','Chief Wizard',true)"); denied "$r" && ok "an unknown role is refused" || no "bad role" "$r"
r=$(as 10 "update public.members set role='Studio Administrator' where email='drf@s.in' returning 'changed'"); ! echo "$r" | grep -q changed && ok "an Associate cannot grant the admin role" || no "assoc grants admin" "$r"
r=$(as 1 "update public.members set role='Associate Architect' where email='drf@s.in' returning 'ok'"); echo "$r" | grep -q ok && ok "the principal can give someone a new role" || no "boss new role" "$r"

# ---- lead, deputy, cover
r=$(as 2 "update public.records set data = data || '{\"projLead\":\"tm-j\"}' where collection='projects' and id='ppm'"); denied "$r" && ok "a junior on the team cannot make themselves project lead" || no "jr lead" "$r"
r=$(as 15 "update public.records set data = data || '{\"deputy\":\"tm-drf\"}' where collection='projects' and id='ppm'"); denied "$r" && ok "the lead cannot change the deputy on their own (Associate or principal does)" || no "lead deputy" "$r"
r=$(as 10 "update public.records set data = data || '{\"deputy\":\"tm-drf\"}' where collection='projects' and id='ppm' returning 'ok'"); echo "$r" | grep -q ok && ok "an Associate can name the deputy" || no "assoc deputy" "$r"
r=$(as 1 "update public.records set data = data || '{\"deputy\":\"tm-pa\"}' where collection='projects' and id='ppm'"); denied "$r" && ok "lead and deputy can't be the same person, even for the principal" || no "same person" "$r"
COVER="{\"cover\":{\"acting\":\"tm-sitea\",\"reason\":\"Leave\",\"from\":\"$TODAY\",\"to\":\"$TOM\",\"items\":\"A105 R04 pending\",\"by\":\"tm-pa\",\"at\":\"${TODAY}T09:00\",\"accepted\":\"\",\"ended\":\"\"}}"
r=$(as 15 "update public.records set data = data || '$COVER' where collection='projects' and id='ppm' returning 'ok'"); echo "$r" | grep -q ok && ok "the project lead can arrange cover" || no "lead cover" "$r"
r=$(as 2 "update public.records set data = data || '$COVER' where collection='projects' and id='ppm'"); denied "$r" && ok "a junior on the team cannot arrange cover" || no "jr cover" "$r"
setp "$(echo "$PRJ" | sed 's/}$//'),$(echo "$COVER" | sed 's/^{//')"
ACC="update public.records set data = jsonb_set(data, '{cover,accepted}', '\"${TODAY}T10:00\"') where collection='projects' and id='ppm'"
r=$(as 2 "$ACC"); denied "$r" && ok "nobody else can accept a cover for the person asked" || no "jr accepts" "$r"
r=$(as 1 "$ACC"); denied "$r" && ok "…not even the principal" || no "boss accepts" "$r"
r=$(as 12 "$ACC returning 'ok'"); echo "$r" | grep -q ok && ok "the person asked to cover can accept it" || no "acting accepts" "$r"

# ---- drawing release
r=$(as 2 "insert into public.records(collection,id,data) values ('drawings','dpm2','$(dw '"status":"Issued","released":"2026-12-30","issuer":"tm-j"' | sed 's/dpm/dpm2/')')"); denied "$r" && ok "a new drawing cannot be created already issued" || no "insert issued" "$r"
r=$(as 2 "insert into public.records(collection,id,data) values ('drawings','dpm2','$(dw '"status":"In progress"' | sed 's/dpm/dpm2/')') returning 'ok'"); echo "$r" | grep -q ok && ok "a new drawing can be started (In progress)" || no "insert ip" "$r"
r=$(as 2 "insert into public.records(collection,id,data) values ('drawings','dpm3','{\"id\":\"dpm3\",\"pid\":\"ppm\",\"no\":\"A-1\",\"released\":\"2026-12-01\"}')"); denied "$r" && ok "…and not slipped in as an old issued drawing (no status, released date)" || no "insert legacy" "$r"
setd "$(dw '"status":"In progress"')"
r=$(as 2 "$(upd '{"status":"In review","checker":"tm-j","sentBy":"tm-j"}')"); denied "$r" && ok "send for check: the author can't be the checker" || no "self checker" "$r"
r=$(as 2 "$(upd '{"status":"In review","checker":"tm-drf","sentBy":"tm-drf"}')"); denied "$r" && ok "send for check: who sent it is recorded as themselves" || no "sentBy forged" "$r"
r=$(as 2 "$(upd '{"status":"Approved","checker":"tm-drf","checkedBy":"tm-drf"}')"); denied "$r" && ok "a drawing can't skip straight to approved" || no "skip review" "$r"
r=$(as 2 "$(upd '{"status":"In review","checker":"tm-drf","sentBy":"tm-j"}') "); echo "$r" | grep -q updated && ok "send for check with an independent checker works" || no "send ok" "$r"
setd "$(dw '"status":"In review","checker":"tm-drf","sentBy":"tm-j"')"
r=$(as 6 "$(upd '{"status":"Approved","checkedBy":"tm-s"}')"); denied "$r" && ok "approve: someone who isn't the named checker can't approve" || no "other approves" "$r"
r=$(as 9 "$(upd '{"status":"Approved","checkedBy":"tm-j"}')"); denied "$r" && ok "approve: the checker can't record someone else as the checker" || no "checker forges" "$r"
r=$(as 9 "$(upd '{"status":"Approved","checkedBy":"tm-drf","title":"Changed"}')"); denied "$r" && ok "approve: the drawing can't be changed in the same step" || no "approve+change" "$r"
r=$(as 9 "$(upd '{"title":"Changed while checking"}')"); denied "$r" && ok "while In review the drawing itself can't change" || no "edit in review" "$r"
setd "$(dw '"status":"In review","checker":"tm-drf","sentBy":"tm-drf","author":"tm-x"' | sed 's/"author":"tm-j",//')"
r=$(as 9 "$(upd '{"status":"Approved","checkedBy":"tm-drf"}')"); denied "$r" && ok "approve: whoever sent it can't approve it, even after relabelling the author" || no "relabel" "$r"
setd "$(dw '"status":"In review","checker":"tm-drf","sentBy":"tm-j"')"
r=$(as 9 "$(upd '{"status":"Approved","checkedBy":"tm-drf","checkedAt":"x"}') "); echo "$r" | grep -q updated && ok "approve: the named checker approves as themselves" || no "approve ok" "$r"
APPR="$(dw '"status":"Approved","checker":"tm-drf","sentBy":"tm-j","checkedBy":"tm-drf"')"
ISS='{"status":"Issued","purpose":"GFC","released":"2026-12-30","recipients":[{"name":"Civil contractor","ack":""}],"cleared":true,"issuer":"ME"}'
setd "$APPR"
r=$(as 2 "$(upd "${ISS/ME/tm-j}")"); denied "$r" && ok "issue: a junior on the team can't issue" || no "jr issues" "$r"
r=$(as 11 "$(upd "${ISS/ME/tm-coord}")"); denied "$r" && ok "issue: the Project Coordinator can't issue drawings" || no "coord issues" "$r"
r=$(as 15 "$(upd "${ISS/ME/tm-s}")"); denied "$r" && ok "issue: the issuer is recorded as the person issuing" || no "issuer forged" "$r"
r=$(as 15 "$(upd "$(echo "${ISS/ME/tm-pa}" | sed 's/"cleared":true/"cleared":false/')")"); denied "$r" && ok "issue: GFC without consultant clearance is refused" || no "gfc no clear" "$r"
r=$(as 15 "$(upd "$(echo "${ISS/ME/tm-pa}" | sed 's/"recipients":\[[^]]*\]/"recipients":[]/')")"); denied "$r" && ok "issue: no recipients is refused" || no "no recipients" "$r"
r=$(as 15 "$(upd "$(echo "${ISS/ME/tm-pa}" | sed 's/"purpose":"GFC"/"purpose":"XYZ"/')")"); denied "$r" && ok "issue: an unknown purpose is refused" || no "bad purpose" "$r"
r=$(as 15 "$(upd "${ISS/ME/tm-pa}") "); echo "$r" | grep -q updated && ok "issue: the project lead issues a checked drawing" || no "lead issues" "$r"
r=$(as 12 "$(upd "${ISS/ME/tm-sitea}") "); echo "$r" | grep -q updated && ok "issue: the acting lead (accepted cover, within dates) can issue" || no "acting issues" "$r"
r=$(as 10 "$(upd "${ISS/ME/tm-assoc}") "); echo "$r" | grep -q updated && ok "issue: an Associate can issue" || no "assoc issues" "$r"
setd "$(dw '"status":"In review","checker":"tm-drf","sentBy":"tm-j"')"
r=$(as 15 "$(upd "${ISS/ME/tm-pa}")"); denied "$r" && ok "issue: a drawing that hasn't passed its check can't be issued" || no "issue unchecked" "$r"
setd "$(dw '"status":"Issued","checker":"tm-drf","sentBy":"tm-j","checkedBy":"tm-drf","issuer":"tm-pa","purpose":"GFC","released":"2026-12-29","recipients":[{"name":"Civil","ack":""}]')"
r=$(as 15 "$(upd '{"title":"Edited after issue"}')"); denied "$r" && ok "after issue: the drawing can't be edited" || no "edit issued" "$r"
r=$(as 15 "$(upd '{"rev":"R04"}')"); denied "$r" && ok "after issue: the revision can't be renumbered" || no "renumber" "$r"
r=$(as 2 "$(upd '{"recipients":[{"name":"Civil","ack":"2026-12-30"}]}') "); echo "$r" | grep -q updated && ok "after issue: receipt can be recorded" || no "ack" "$r"
r=$(as 2 "$(upd '{"executed":"2026-12-30"}') "); echo "$r" | grep -q updated && ok "after issue: built at site can be recorded" || no "executed" "$r"
r=$(as 2 "$(upd '{"status":"In progress"}')"); denied "$r" && ok "after issue: it can't be moved back to In progress" || no "unissue" "$r"
r=$(as 15 "$(upd '{"status":"Superseded","supersededBy":"dpm9"}') "); echo "$r" | grep -q updated && ok "after issue: it can be marked superseded" || no "supersede" "$r"
r=$(as 6 "delete from public.records where collection='drawings' and id='dpm'"); r2=$(q "select count(*) from public.records where collection='drawings' and id='dpm'"); [ "$r2" = 1 ] && ok "an issued drawing can't be deleted by a Senior Architect" || no "delete issued" "$r"
r=$(as 1 "delete from public.records where collection='drawings' and id='dpm' returning 'ok'"); echo "$r" | grep -q ok && ok "…the principal can delete it" || no "boss delete" "$r"
setd '{"id":"dpm","pid":"ppm","no":"A-001","title":"Site plan","rev":"R02","released":"2026-10-01"}'
r=$(as 15 "$(upd '{"title":"Edited old drawing"}')"); denied "$r" && ok "a drawing issued before these checks is locked the same way" || no "legacy edit" "$r"
r=$(as anon "$(upd '{"title":"x"}')"); echo "$r" | grep -q updated && no "signed-out edit" "$r" || ok "signed out: no access to drawings"

# ---- registers, timesheets and cost rates (0009 section 4)
setp "$PRJ"
for c in moms cdecisions consults materials snags checklist; do
  r=$(as 2 "insert into public.records(collection,id,data) values ('$c','r-$c','{\"id\":\"r-$c\",\"pid\":\"ppm\"}') returning 'ok'"); echo "$r" | grep -q ok || no "register $c accepted" "$r"
done; ok "the six registers are accepted as known collections for a team member"
q "insert into public.records(collection,id,data) values ('rates','rate-tm-j','{\"id\":\"rate-tm-j\",\"who\":\"tm-j\",\"perHour\":900}') on conflict do nothing"
r=$(as 2 "select count(*) from public.records where collection='rates'"); [ "$(echo $r)" = 0 ] && ok "hourly cost rates are hidden from a junior" || no "jr reads rates" "$r"
r=$(as 10 "select count(*) from public.records where collection='rates'"); [ "$(echo $r)" = 0 ] && ok "…and from an Associate" || no "assoc reads rates" "$r"
r=$(as 3 "select count(*) from public.records where collection='rates'"); [ "$(echo $r)" = 1 ] && ok "accounts can read hourly cost rates" || no "acc reads rates" "$r"
r=$(as 3 "update public.records set data = data || '{\"perHour\":1}' where collection='rates' returning 'changed'"); ! echo "$r" | grep -q changed && ok "…but only the principal or admin can change them" || no "acc writes rates" "$r"
r=$(as 1 "update public.records set data = data || '{\"perHour\":950}' where collection='rates' returning 'changed'"); echo "$r" | grep -q changed && ok "the principal can set a rate" || no "boss writes rates" "$r"
r=$(as 2 "insert into public.records(collection,id,data) values ('timesheets','ts1','{\"id\":\"ts1\",\"pid\":\"ppm\",\"who\":\"tm-j\",\"hours\":6}') returning 'ok'"); echo "$r" | grep -q ok && ok "a person records their own hours" || no "own hours" "$r"
r=$(as 2 "insert into public.records(collection,id,data) values ('timesheets','ts2','{\"id\":\"ts2\",\"pid\":\"ppm\",\"who\":\"tm-drf\",\"hours\":12}')"); denied "$r" && ok "…but not someone else's" || no "others hours" "$r"
q "insert into public.records(collection,id,data) values ('timesheets','ts3','{\"id\":\"ts3\",\"pid\":\"ppm\",\"who\":\"tm-drf\",\"hours\":4}') on conflict do nothing"
r=$(as 2 "update public.records set data = data || '{\"who\":\"tm-j\",\"hours\":40}' where collection='timesheets' and id='ts3'"); denied "$r" && ok "…and can't take over or change another person's time entry" || no "steal entry" "$r"
r=$(as 2 "insert into public.records(collection,id,data) values ('unknowns','u1','{\"id\":\"u1\"}')"); denied "$r" && ok "an unknown collection is still refused" || no "unknown col" "$r"
q "delete from public.records where id in ('ppm','pother','dpm','dpm2','dpm3','tpm1','tpm2','rate-tm-j','ts3','r-moms','r-cdecisions','r-consults','r-materials','r-snags','r-checklist')"
echo "$P passed, $F failed"; [ $F = 0 ]
