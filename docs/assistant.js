// "Ask Studio OS": answers questions from the studio's own records. Rule-based, no AI service.
(function () {
  const esc = HA.esc, $ = HA.$, db = HA.db;
  const norm = s => ' ' + s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9₹ ]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  const has = (q, ...w) => w.some(x => q.includes(x));
  const go = (h, t) => `<a href="#${esc(h)}" class="ask-l">${esc(t)}</a>`;
  const ref = (r, t) => `<button class="ask-l" data-a="openref" data-ref="${esc(r)}">${esc(t)}</button>`;
  const STOP = new Set(['the', 'and', 'house', 'residence', 'block', 'centre', 'center', 'project', 'business', 'apartment', 'interiors', 'gardens', 'courtyard', 'hills', 'diagnostics', 'library']);
  const PAL = { clinic: 'p4', dental: 'p4', dentist: 'p4', hospital: 'p4', resort: 'p3', retreat: 'p3', spa: 'p3', hotel: 'p3', kanakapura: 'p3', school: 'p6', library: 'p6', trust: 'p6', office: 'p5', commercial: 'p5', mall: 'p5', villa: 'p2', pool: 'p2', apartment: 'p7', flat: 'p7', indiranagar: 'p7', garden: 'p8', landscape: 'p8', whitefield: 'p8', cafe: 'p9', coffee: 'p9', sadashivanagar: 'p10', attavar: 'p11', luxe: 'p12', boutique: 'p12', brick: 'p1', hsr: 'p1' };
  const findAlias = q => { for (const k in PAL) if (q.includes(' ' + k + ' ') || q.includes(' ' + k + 's ')) return HA.proj(PAL[k]); return null; };
  const findProject = q => { let best = null, sc = 0; db().projects.forEach(p => { const toks = norm(p.name).trim().split(' ').filter(t => t.length > 2 && !STOP.has(t)); let s = toks.filter(t => q.includes(' ' + t + ' ') || q.includes(' ' + t + 's ')).length * 2 + (q.includes(p.code.toLowerCase()) ? 5 : 0); if (q.includes(norm(p.name).trim())) s += 4; if (s > sc) { sc = s; best = p; } }); return sc >= 2 ? best : null; };
  const findPerson = q => db().team.find(m => { const f = m.name.split(' ')[0].toLowerCase(); return q.includes(' ' + f + ' ') || q.includes(' ' + f + 's '); });
  const findContact = q => db().contacts.find(c => norm(c.name).trim().split(' ').filter(t => t.length > 3 && !['and', 'client', 'private', 'retail', 'fashion', 'family'].includes(t)).some(t => q.includes(' ' + t + ' ')));
  const li = a => `<ul class="ask-ul">${a.map(x => `<li>${x}</li>`).join('')}</ul>`;
  const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  const A = {
    hello: () => { const me = HA.me(), I = HA.actionItems(); return `Hello ${esc(me.name.split(' ')[0])}. ${I.length ? `There ${I.length === 1 ? 'is' : 'are'} ${pl(I.length, 'item')} waiting for you, ${I.filter(i => i.pri === 0).length} of them critical.` : 'Nothing is waiting on you.'} Ask me about any project, client, payment, meeting or person in the studio.`; },
    about: () => `<b>Haarsha Architects</b> is a Bengaluru design studio founded in 2017 by <b>Harsha Ravindra Prasad</b>. He studied architecture at BMS School of Architecture (2010), interned with Pragrup, and practised with Kabir Hira and Peddle Thorp Nadig before starting the firm. The team of about 15 young architects and designers has worked on 40+ projects across residential, interiors, commercial, institutional, landscape, hospitality and healthcare.${li([go('p-p1', 'Brick Veil') + ' · residential, HSR Layout', go('p-p11', 'Attavar Residence') + ' · residential, Banashankari', go('p-p12', 'Studio Luxe') + ' · fashion retail interior'])}<span class="ask-src">From haarshaarchitects.com</span>`,
    brief: () => {
      const D = db(), act = D.projects.filter(p => HA.state(p) === 'Active').map(p => [p, HA.health(p)]), I = HA.actionItems();
      const T = D.invoices.map(HA.invT), out = T.reduce((a, t, i) => a + (D.invoices[i].sent ? t.due : 0), 0), od = T.filter(t => t.status === 'Overdue');
      const today = HA.agenda('today');
      return `Here's the studio right now:${li([
        `${pl(act.length, 'active project')}: ${act.filter(x => x[1].lvl === 0).length} on track, ${act.filter(x => x[1].lvl === 1).length} at risk, ${act.filter(x => x[1].lvl === 2).length} delayed`,
        `${pl(I.length, 'item')} in the ${go('actions', 'Action Centre')}, ${I.filter(i => i.pri === 0).length} critical; ${pl(D.approvals.filter(a => a.status === 'Pending' && a.kind !== 'Escalation').length, 'approval')} waiting for you`,
        HA.can('finance') ? `${HA.cr(out)} in fees outstanding, ${HA.cr(od.reduce((a, t) => a + t.due, 0))} of it overdue across ${pl(od.length, 'invoice')}` : '',
        `${pl(today.length, 'thing')} on today's schedule`].filter(Boolean))}Ask "what needs my attention?" for the top three.`;
    },
    attention: () => { const I = HA.actionItems().slice(0, 3); return I.length ? `The three things to settle first:<ol class="ask-ol">${I.map(i => `<li><b>${esc(i.what)}</b><br><span>${esc(i.why)}</span><br><em>Next: ${esc(i.action)}</em>${i.pid ? ' · ' + go('p-' + i.pid, 'open project') : ''}</li>`).join('')}</ol>${go('actions', 'Open the Action Centre')} to approve, delegate or resolve them.` : 'Nothing needs you right now. The Action Centre is clear.'; },
    approvals: () => { const L = db().approvals.filter(a => a.status === 'Pending'); return L.length ? `${pl(L.length, 'decision')} ${L.length === 1 ? 'is' : 'are'} waiting for you:${li(L.map(a => `<b>${esc(a.title)}</b> · from ${esc(HA.first(a.by))}, ${HA.days(a.due) < 0 ? 'overdue' : 'due ' + HA.rel(a.due).toLowerCase()}`))}${go('actions', 'Approve or reject them in the Action Centre')}.` : 'No approvals are waiting.'; },
    project: p => {
      const h = HA.health(p), pr = HA.progress(p), f = HA.projFin(p), nm = db().milestones.filter(m => m.pid === p.id && !m.done).sort((a, b) => a.due.localeCompare(b.due))[0];
      const lines = [`Stage: ${esc(p.stage)} · ${pr}% done`, h.lvl >= 0 ? `Health: <b>${h.s}</b>` : `Status: ${esc(HA.state(p))}`, nm ? `Next milestone: ${esc(nm.name)}, ${HA.days(nm.due) < 0 ? `<b>${-HA.days(nm.due)} days late</b>` : HA.fdy(nm.due)}` : '', `Lead: ${esc(HA.pname(HA.lead(p)))} · client ${esc(HA.cname(p.client))}`];
      if (HA.can('finance') && p.fee && !p.real) lines.push(`Fee ${HA.cr(f.fee)}: ${HA.cr(f.received)} received, ${HA.cr(f.outstanding)} outstanding`);
      return `<b>${esc(p.name)}</b> (${esc(p.cat)}${p.site ? ', ' + esc(p.site) : ''})${li(lines.filter(Boolean))}${p.real ? 'Published portfolio project.<br>' : ''}${h.reasons.length ? `Why: ${h.reasons.slice(0, 3).map(esc).join('; ')}.<br>` : ''}${go('p-' + p.id, 'Open ' + p.name)}${HA.photos && HA.photos(p.id).length ? ' · ' + `<button class="ask-l" data-a="lightbox" data-id="${esc(p.id)}" data-i="0">see the photographs</button>` : ''}`;
    },
    person: m => { const D = db(), T = D.tasks.filter(t => t.who === m.id && t.status !== 'Done' && !t.archived).sort((a, b) => a.due.localeCompare(b.due)), od = T.filter(HA.overdue), P = D.projects.filter(p => p.team.includes(m.id) && HA.state(p) === 'Active'), A2 = D.appts.filter(a => a.status === 'Scheduled' && a.who.includes(m.id) && HA.days(a.date) >= 0 && HA.days(a.date) <= 7);
      return `<b>${esc(m.name)}</b>, ${esc(m.role)}${li([`Active projects: ${P.length ? P.map(p => go('p-' + p.id, p.name)).join(', ') : 'none'}`, `${pl(T.length, 'open task')}${od.length ? `, <b>${od.length} overdue</b>` : ''}`, T[0] ? `Next up: ${ref('task:' + T[0].id, T[0].title)} (${HA.fd(T[0].due)})` : '', A2.length ? `${pl(A2.length, 'meeting')} this week, next: ${esc(A2.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0].title)}` : ''].filter(Boolean))}`; },
    contact: c => { const D = db(), P = D.projects.filter(p => p.client === c.id), L = D.leads.filter(l => l.cid === c.id), last = c.history.slice().sort((x, y) => y.d.localeCompare(x.d))[0];
      return `<b>${esc(c.name)}</b> · ${esc(c.cat)}${li([P.length ? `Projects: ${P.map(p => go('p-' + p.id, p.name) + ' (' + esc(p.stage) + ')').join(', ')}` : '', L.length ? `Leads: ${L.map(l => esc(l.title) + ' · ' + esc(l.stage)).join(', ')}` : '', c.follow ? `Follow-up ${HA.days(c.follow) < 0 ? '<b>overdue since ' + HA.fd(c.follow) + '</b>' : HA.rel(c.follow).toLowerCase()}` : '', last ? `Last contact: ${esc(last.t)} (${HA.fd(last.d)})` : '', `Owner: ${esc(HA.pname(c.owner))}`, c.phone ? `Phone: ${esc(c.phone)}` : ''].filter(Boolean))}${ref('contact:' + c.id, 'Open client profile')}`; },
    risk: () => { const L = db().projects.filter(p => HA.state(p) === 'Active').map(p => [p, HA.health(p)]).filter(x => x[1].lvl > 0).sort((a, b) => b[1].lvl - a[1].lvl); return L.length ? `${pl(L.length, 'project')} need${L.length === 1 ? 's' : ''} watching:${li(L.map(([p, h]) => `${go('p-' + p.id, p.name)} · <b>${h.s}</b>: ${esc(h.reasons[0])}`))}` : 'Every active project is on track.'; },
    projects: () => { const L = db().projects.filter(p => HA.state(p) === 'Active'); return `${pl(L.length, 'active project')}:${li(L.map(p => `${go('p-' + p.id, p.name)} · ${esc(p.stage)}, ${HA.progress(p)}%, ${HA.health(p).s.toLowerCase()}`))}Plus ${db().projects.filter(p => HA.state(p) === 'Upcoming').length} upcoming and ${db().projects.filter(p => p.stage === 'Completed').length} completed. ${go('projects', 'See all in the project tracker')}.`; },
    owed: () => { if (!HA.can('finance')) return 'Finance details are not available for your role.'; const L = db().invoices.map(i => [i, HA.invT(i)]).filter(x => x[0].sent && x[1].due > 0).sort((a, b) => a[0].due.localeCompare(b[0].due)); const od = L.filter(x => x[1].status === 'Overdue');
      return L.length ? `${HA.cr(L.reduce((a, x) => a + x[1].due, 0))} is outstanding across ${pl(L.length, 'invoice')}${od.length ? `, ${HA.cr(od.reduce((a, x) => a + x[1].due, 0))} of it overdue` : ''}:${li(L.map(([i, t]) => `${ref('inv:' + i.id, i.no)} · ${esc(HA.cname(i.cid))} · ${HA.inr(t.due)} ${t.status === 'Overdue' ? `<b>overdue ${-HA.days(i.due)} days</b>` : 'due ' + HA.fd(i.due)}`))}` : 'Nothing is outstanding. Every invoice is paid.'; },
    money: () => { if (!HA.can('finance')) return 'Finance details are not available for your role.'; const D = db(), mon = HA.monthly(), inc = mon.reduce((a, m) => a + m[1], 0), exp = mon.reduce((a, m) => a + m[2], 0), thisM = mon[mon.length - 1];
      const best = D.projects.filter(p => p.fee && HA.state(p) === 'Active').map(p => [p, HA.projFin(p).profit]).sort((a, b) => b[1] - a[1]);
      return `Last 12 months, excluding GST:${li([`Fees collected: <b>${HA.cr(inc)}</b>`, `Studio spend: ${HA.cr(exp)}`, `Net: <b>${HA.cr(inc - exp)}</b>`, `This month so far: ${HA.cr(thisM[1])} collected`, best[0] ? `Strongest active project: ${go('p-' + best[0][0].id, best[0][0].name)} (${HA.cr(best[0][1])} net)` : ''].filter(Boolean))}${go('finance', 'Open the finance tracker')}.`; },
    schedule: when => { const L = when === 'tomorrow' ? HA.agenda('week').filter(x => HA.days(x.d) === 1) : HA.agenda(when === 'week' ? 'week' : 'today'); const label = when === 'tomorrow' ? 'Tomorrow' : when === 'week' ? 'The next 7 days' : 'Today';
      return L.length ? `${label}:${li(L.slice(0, 10).map(x => `${when === 'week' ? HA.fd(x.d) + ' ' : ''}${x.t ? '<b>' + x.t + '</b> ' : ''}${x.ref === 'act' ? go('actions', x.title) : ref(x.ref, x.title)} · ${esc(x.k)}${x.sub ? ', ' + esc(x.sub) : ''}`))}${L.length > 10 ? `and ${L.length - 10} more in the ${go('calendar', 'calendar')}.` : ''}` : `${label} is clear.`; },
    team: () => { const D = db(); const R = D.team.filter(m => m.id !== HA.P0()).map(m => { const T = D.tasks.filter(t => t.who === m.id && t.status !== 'Done' && !t.archived); return [m, T.length, T.filter(HA.overdue).length]; }).sort((a, b) => b[1] - a[1]);
      return `Team workload, busiest first:${li(R.map(([m, n, o]) => `<b>${esc(m.name.split(' ')[0])}</b> (${esc(m.role)}) · ${pl(n, 'open task')}${o ? `, <b>${o} overdue</b>` : ''}`))}${D.tasks.filter(t => !t.who && t.status !== 'Done').length ? `${pl(D.tasks.filter(t => !t.who && t.status !== 'Done').length, 'task')} ${D.tasks.filter(t => !t.who && t.status !== 'Done').length === 1 ? 'has' : 'have'} nobody assigned. ` : ''}${go('team', 'Open the team view')}.`; },
    clients: () => { const D = db(), W = D.waits.filter(w => !w.resolved), F = D.contacts.filter(c => c.follow && HA.days(c.follow) <= 2);
      return `${W.length ? `Waiting on clients:${li(W.map(w => `${esc(HA.cname(w.cid))} · ${esc(w.what.toLowerCase())} for ${go('p-' + w.pid, HA.prname(w.pid))}, <b>${-HA.days(w.since)} days</b>`))}` : 'No project is waiting on a client. '}${F.length ? `Follow-ups due:${li(F.map(c => `${ref('contact:' + c.id, c.name)} · ${HA.days(c.follow) < 0 ? '<b>overdue</b>' : HA.rel(c.follow).toLowerCase()}, ${esc(HA.first(c.owner))}`))}` : ''}`; },
    leads: () => { const L = db().leads.filter(l => !['Project Confirmed', 'Not Proceeding'].includes(l.stage)); return `${pl(L.length, 'open lead')} worth about ${HA.cr(L.reduce((a, l) => a + l.value, 0))} in fees:${li(L.map(l => `<b>${esc(l.title)}</b> · ${esc(HA.cname(l.cid))} · ${esc(l.stage)} · ${HA.cr(l.value)}`))}${go('crm', 'Open the pipeline')}.`; },
    tasks: () => { const L = db().tasks.filter(HA.overdue).sort((a, b) => a.due.localeCompare(b.due)); return L.length ? `${pl(L.length, 'task')} overdue:${li(L.map(t => `${ref('task:' + t.id, t.title)} · ${esc(HA.first(t.who) || 'Unassigned')}, ${-HA.days(t.due)} days late${t.pid ? ' · ' + esc(HA.prname(t.pid)) : ''}`))}` : 'No overdue tasks.'; },
    help: q => { const R = HA.search(q.trim()).slice(0, 6); return `${R.length ? `I couldn't tell exactly what you meant, but these match:${li(R.map(r => r[3] ? `<a href="${esc(HA.safeUrl(r[3]) || '#')}" class="ask-l">${esc(r[1])}</a> · ${r[0]}` : `<button class="ask-l" data-sr="${esc(r[4])}">${esc(r[1])}</button> · ${r[0]}`))}` : `I couldn't find that in the studio records.`} I can answer about projects, clients, payments, the schedule, the team, approvals and the studio itself. Try one of the suggestions.`; }
  };

  // ---------- understanding: many ways of asking the same thing ----------
  const INT = {
    hello: ['hi', 'hello', 'hey', 'namaste', 'namaskara', 'good morning', 'good afternoon', 'good evening', 'yo', 'hola', 'hii', 'helo'],
    about: ['study', 'studied', 'education', 'college', 'qualification', 'degree', 'did harsha', 'about the studio', 'about harsha', 'who is harsha', 'about the firm', 'about the company', 'about us', 'founder', 'who started', 'who runs', 'tell me about haarsha', 'history', 'background', 'experience', 'where did he study', 'what does the firm do', 'what kind of work', 'how old is the studio', 'when was it started', 'how many people work', 'team size', 'what do we do'],
    brief: ['brief', 'summary', 'summarise', 'summarize', 'overview', 'whats happening', 'what is happening', 'how is the studio', 'how are things', 'how are we doing', 'how is everything', 'hows business', 'how is business', 'quick update', 'catch me up', 'update me', 'whats new', 'whats going on', 'what is going on', 'status', 'big picture', 'in short', 'tldr', 'one minute', 'give me the picture', 'where do we stand', 'how is it going', 'hows it going', 'anything new', 'report'],
    attention: ['attention', 'priorit', 'urgent', 'important', 'focus', 'critical', 'top 3', 'top three', 'what should i', 'first thing', 'anything i should know', 'what do i need to', 'what needs me', 'needs me', 'my plate', 'to do for me', 'what is pending on me', 'pending on me', 'what must i', 'fire', 'emergency', 'most pressing', 'what matters', 'what to do now', 'where should i start', 'whats on my plate', 'i am short on time', 'short of time', 'in a hurry', 'quickly tell'],
    approvals: ['waiting for my', 'for my ok', 'my ok', 'my okay', 'approv', 'sign off', 'signoff', 'sign-off', 'decision', 'decide', 'waiting on me', 'waiting for me', 'need my ok', 'need my okay', 'my go ahead', 'go-ahead', 'green light', 'my yes', 'permission', 'sanction from me', 'pending my', 'awaiting my', 'my nod'],
    risk: ['delay', 'at risk', 'risk', 'behind', 'late project', 'running late', 'problem', 'trouble', 'slipping', 'stuck', 'falling behind', 'off track', 'not on track', 'issues', 'issue', 'worried', 'concern', 'bad shape', 'going wrong', 'red flag', 'struggling', 'which projects are late', 'any project late', 'anything late', 'whats late', 'health'],
    owed: ['owe', 'overdue pay', 'unpaid', 'outstanding', 'pending pay', 'dues', 'due amount', 'receivable', 'invoice', 'collect', 'hasnt paid', 'havent paid', 'not paid', 'yet to pay', 'pending amount', 'balance amount', 'money pending', 'money stuck', 'pending money', 'payment pending', 'payments pending', 'chase payment', 'bills', 'billing', 'who should pay', 'money to come', 'money coming', 'to receive', 'credit'],
    money: ['revenue', 'income', 'earn', 'money', 'profit', 'cash', 'expense', 'spend', 'spent', 'finance', 'financial', 'billed', 'fees', 'fee', 'turnover', 'making money', 'losing money', 'how much did we make', 'bank', 'salary', 'salaries', 'costs', 'cost', 'margin', 'books', 'accounts', 'numbers', 'p and l', 'pnl', 'business doing'],
    tomorrow: ['tomorrow', 'tmrw', 'tmr', 'next day', 'nalla', 'naale'],
    week: ['this week', 'next week', 'week', 'upcoming', 'next few days', 'coming days', 'next 7 days', 'weekly'],
    today: ['today', 'schedule', 'meeting', 'meetings', 'calendar', 'agenda', 'site visit', 'appointment', 'my day', 'plan for the day', 'plans today', 'whats on', 'what is on', 'am i free', 'free today', 'busy today', 'tonight', 'this evening', 'this morning', 'later today', 'diary', 'who am i meeting', 'any calls'],
    team: ['team', 'workload', 'busy', 'overload', 'overworked', 'too much work', 'who is working', 'staff', 'people', 'unassigned', 'employees', 'architects', 'who is free', 'free bandwidth', 'bandwidth', 'capacity', 'who can take', 'who has time', 'everyone doing', 'whos doing what', 'who is doing what', 'my team', 'juniors'],
    clients: ['waiting', 'follow up', 'follow-up', 'followup', 'respond', 'reply', 'replied', 'client', 'clients', 'customer', 'customers', 'call back', 'callback', 'not responded', 'no response', 'havent heard', 'chase', 'ping'],
    leads: ['lead', 'inquir', 'enquir', 'pipeline', 'new business', 'prospect', 'new work', 'new projects coming', 'new clients', 'new customers', 'interested', 'deals', 'deal', 'opportunit', 'potential', 'sales', 'proposal', 'quotes', 'quotation'],
    tasks: ['task', 'to do', 'todo', 'overdue', 'missed', 'deadline', 'not done', 'pending work', 'pending tasks', 'unfinished', 'incomplete', 'slacking', 'who missed'],
    projects: ['project', 'projects', 'active', 'how many', 'portfolio', 'ongoing', 'running', 'current work', 'what are we working on', 'jobs', 'sites', 'what we have', 'list']
  };
  // typo tolerance
  const lev = (s, t) => { if (Math.abs(s.length - t.length) > 2) return 9; const d = Array.from({ length: s.length + 1 }, (_, i) => [i]); for (let j = 1; j <= t.length; j++) d[0][j] = j; for (let i = 1; i <= s.length; i++) for (let j = 1; j <= t.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1)); return d[s.length][t.length]; };
  let VOCAB = null;
  const vocab = () => { if (VOCAB) return VOCAB; const V = new Set(); Object.values(INT).flat().forEach(p => p.split(' ').forEach(w => w.length > 3 && V.add(w))); const D = db(); D.projects.forEach(p => norm(p.name).trim().split(' ').forEach(w => w.length > 3 && V.add(w))); D.team.forEach(m => V.add(m.name.split(' ')[0].toLowerCase())); D.contacts.forEach(c => norm(c.name).trim().split(' ').forEach(w => w.length > 3 && V.add(w))); ['harsha', 'haarsha', 'studio', 'money', 'payment', 'tomorrow', 'today', 'attention', 'approval', 'delayed', 'project'].forEach(w => V.add(w)); return (VOCAB = [...V]); };
  const fix = q => ' ' + q.trim().split(' ').map(w => { if (w.length < 4 || /\d/.test(w)) return w; const V = vocab(); if (V.includes(w)) return w; let best = w, bd = w.length >= 7 ? 2 : 1; for (const v of V) { const d = lev(w, v); if (d <= bd && d < 3) { bd = d - 0.01; best = v; } } return best; }).join(' ') + ' ';
  const score = (q, list) => list.reduce((s, ph) => s + (q.includes(' ' + ph) ? ph.split(' ').length + (ph.length > 6 ? 0.5 : 0) : 0), 0);

  const answer = raw => {
    const q = fix(norm(raw));
    if (q.trim().length < 2) return A.hello();
    const S = {}; for (const k in INT) S[k] = score(q, INT[k]); S.projects *= 0.5;
    if (/^ (hi+|hello|hey|namaste|namaskara|yo|hola|helo|good (morning|afternoon|evening))( there| harsha)?[ !]*$/.test(q)) return A.hello();
    const site = HA.siteAsk ? HA.siteAsk(raw) : null; if (site) return site;
    if (S.about >= 1 && S.about >= S.brief) return A.about();
    // named things win: a project, a person in the team, a client
    const p = findProject(q) || (S.leads < 1 && S.risk < 1 ? findAlias(q) : null); if (p && S.brief < 2) return A.project(p);
    const m = findPerson(q); if (m && !/ client/.test(q)) return A.person(m);
    const c = findContact(q); if (c && S.leads < 2) return A.contact(c);
    // schedule words that name a day
    const sched = S.today + S.week + S.tomorrow;
    if (S.tomorrow && sched >= Math.max(S.owed, S.tasks)) return A.schedule('tomorrow');
    const order = ['attention', 'approvals', 'brief', 'risk', 'owed', 'money', 'week', 'today', 'team', 'clients', 'leads', 'tasks', 'projects'];
    let best = null, bs = 0; order.forEach(k => { if (S[k] > bs) { bs = S[k]; best = k; } });
    if (best === 'money' && S.owed > 0 && /(pend|due|owe|paid|pay|collect|receiv|balance|stuck)/.test(q)) best = 'owed';
    if ((best === 'today' || best === 'week') && S.week > S.today) best = 'week';
    if (!best) return A.help(raw);
    if (best === 'week') return A.schedule('week');
    if (best === 'today') return A.schedule('today');
    return A[best]();
  };

  const SUGG = ['What needs my attention?', 'Brief me on the studio', 'Which projects are at risk?', 'Who owes us money?', "What's on today?", 'How is Sunrise Business Centre?', 'What is Karthik working on?', 'Tell me about the studio'];
  const log = [];
  const ui = () => {
    document.body.insertAdjacentHTML('beforeend', `<button id="askfab" aria-label="Ask Studio OS" aria-expanded="false"><span class="dot"></span>Ask</button>
      <section id="ask" hidden role="dialog" aria-label="Ask Studio OS"><header><div><span class="eyebrow">Ask Studio OS</span><b>Ask me anything</b></div><div class="askhb"><button id="askvoice" aria-pressed="false" aria-label="Read answers aloud" title="Read answers aloud">🔈 Voice off</button><button id="askx" aria-label="Close">✕</button></div></header>
      <div id="asklog" aria-live="polite"></div><div id="asksug"></div>
      <form id="askf"><button type="button" id="askmic" aria-label="Ask by voice" title="Ask by voice">🎙</button><input id="askq" autocomplete="off" placeholder="Ask about a project, client, payment or person" aria-label="Your question"><button class="btn s" type="submit">Ask</button></form></section>`);
    const open = v => { if (!v) try { speechSynthesis.cancel(); } catch (e) { } $('ask').hidden = !v; $('askfab').setAttribute('aria-expanded', v); if (v) { if (!log.length) say('bot', A.hello()); $('askq').focus(); } };
    $('askfab').addEventListener('click', () => open($('ask').hidden));
    $('askx').addEventListener('click', () => open(false));
    $('askf').addEventListener('submit', e => { e.preventDefault(); const v = $('askq').value.trim(); if (!v) return; $('askq').value = ''; ask(v); });
    $('asksug').innerHTML = SUGG.map(s => `<button data-sg>${esc(s)}</button>`).join('');
    $('asksug').addEventListener('click', e => { const b = e.target.closest('[data-sg]'); if (b) ask(b.textContent); });
    $('ask').addEventListener('click', e => { if (e.target.closest('a.ask-l') && innerWidth < 700) open(false); const sr = e.target.closest('[data-sr]'); if (sr) { const [k, id] = sr.dataset.sr.split(':'); HA.A[{ contact: 'contact', task: 'task', doc: 'doc', appt: 'appt', inv: 'inv' }[k]]?.({ dataset: { id } }); } });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('ask').hidden && !$('layer').innerHTML) open(false); });
  };
  const say = (who, html) => { log.push([who, html]); const el = document.createElement('div'); el.className = 'am ' + who; el.innerHTML = html + (who === 'bot' && HA.tts ? '<button class="asklisten" type="button">▶ Listen</button>' : ''); if (who === 'bot' && HA.tts) { el.querySelector('.asklisten').addEventListener('click', () => HA.speak(el)); if (HA.voiceOn) HA.speak(el); } $('asklog').appendChild(el); $('asklog').scrollTop = $('asklog').scrollHeight; };
  const ask = q => { say('me', esc(q)); const t = document.createElement('div'); t.className = 'am bot typing'; t.innerHTML = '<i></i><i></i><i></i>'; $('asklog').appendChild(t); $('asklog').scrollTop = $('asklog').scrollHeight;
    setTimeout(() => { t.remove(); let h; try { h = answer(q); } catch (e) { h = 'Something went wrong reading the records for that question. Try rephrasing it.'; } say('bot', h); }, 380); };
  // ---------- voice: read answers aloud, ask by microphone ----------
  HA.tts = 'speechSynthesis' in window;
  HA.voiceOn = false;
  const spoken = el => { const c = el.cloneNode(true); c.querySelectorAll('.asklisten,.ask-src').forEach(x => x.remove()); c.querySelectorAll('li').forEach(x => x.append('. ')); let t = c.textContent;
    t = t.replace(/₹\s?([\d.,]+)\s?Cr/g, '$1 crore rupees').replace(/₹\s?([\d.,]+)\s?L\b/g, '$1 lakh rupees').replace(/₹\s?([\d,]+)/g, (m, n) => n + ' rupees').replace(/·/g, ', ').replace(/HA\/(\d+)-(\d+)/g, 'invoice $2').replace(/\s+/g, ' ').trim();
    return t.length > 700 ? t.slice(0, 700).replace(/[^.]*$/, '') + ' The rest is on screen.' : t; };
  let voice = null;
  const pickVoice = () => { const V = speechSynthesis.getVoices(); voice = V.find(v => /en-IN/i.test(v.lang)) || V.find(v => /en-GB/i.test(v.lang)) || V.find(v => /^en/i.test(v.lang)) || null; };
  if (HA.tts) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  HA.speak = el => { if (!HA.tts) return; try { speechSynthesis.cancel(); document.querySelectorAll('.am.speaking').forEach(x => x.classList.remove('speaking')); const u = new SpeechSynthesisUtterance(spoken(el)); if (voice) u.voice = voice; u.lang = voice?.lang || 'en-IN'; u.rate = 1.02; u.onend = u.onerror = () => el.classList.remove('speaking'); el.classList.add('speaking'); speechSynthesis.speak(u); } catch (e) { } };
  const initVoice = () => {
    const vb = $('askvoice'); if (!HA.tts) vb.hidden = true;
    vb.addEventListener('click', () => { HA.voiceOn = !HA.voiceOn; vb.setAttribute('aria-pressed', HA.voiceOn); vb.textContent = HA.voiceOn ? '🔊 Voice on' : '🔈 Voice off'; if (!HA.voiceOn) try { speechSynthesis.cancel(); } catch (e) { } else { const last = [...document.querySelectorAll('#asklog .am.bot')].pop(); if (last) HA.speak(last); } });
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition, mic = $('askmic');
    if (!SR) { mic.hidden = true; return; }
    let rec = null;
    mic.addEventListener('click', () => {
      if (rec) { rec.stop(); return; }
      try { speechSynthesis.cancel(); } catch (e) { }
      rec = new SR(); rec.lang = 'en-IN'; rec.interimResults = true; rec.maxAlternatives = 1;
      mic.classList.add('on'); $('askq').placeholder = 'Listening… ask your question';
      rec.onresult = e => { const r = [...e.results].map(x => x[0].transcript).join(''); $('askq').value = r; if (e.results[e.results.length - 1].isFinal) { HA.voiceOn = true; vb.setAttribute('aria-pressed', true); vb.textContent = '🔊 Voice on'; $('askf').requestSubmit(); } };
      rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') say('bot', 'The microphone is blocked in this window. Open the GitHub link in Chrome and allow the microphone, or type your question.'); };
      rec.onend = () => { rec = null; mic.classList.remove('on'); $('askq').placeholder = 'Ask about a project, client, payment or person'; };
      try { rec.start(); } catch (e) { rec = null; mic.classList.remove('on'); }
    });
  };
  HA.ask = answer;
  ui();
  initVoice();
})();
