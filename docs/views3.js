// Principal's command centre: project health, Action Centre, new overview.
(function () {
  const esc = HA.esc, db = HA.db, ph = HA.ph;

  // ---------- project health ----------
  HA.health = p => {
    const D = db(), st = HA.state(p), reasons = [];
    const invs = D.invoices.filter(i => i.pid === p.id && i.sent).map(i => [i, HA.invT(i)]);
    const od = invs.filter(([, t]) => t.status === 'Overdue'), odAmt = od.reduce((a, [, t]) => a + t.due, 0), odDays = od.length ? Math.max(...od.map(([i]) => -HA.days(i.due))) : 0;
    const outAmt = invs.reduce((a, [, t]) => a + t.due, 0);
    const fin = od.length ? { s: 'Overdue', c: 'r', t: `${HA.cr(odAmt)} overdue ${odDays} days` } : outAmt ? { s: 'Billed', c: 'b', t: `${HA.cr(outAmt)} invoiced, not yet due` } : { s: 'Healthy', c: 'ok', t: 'Nothing outstanding' };
    const appr = D.approvals.filter(a => a.pid === p.id && a.status === 'Pending');
    if (st === 'Completed' || st === 'Archived') return { s: 'Completed', lvl: -1, reasons, fin, appr };
    if (st === 'On Hold') { D.waits.filter(w => w.pid === p.id && !w.resolved).forEach(w => reasons.push(`On hold: waiting ${-HA.days(w.since)} days for ${w.what.toLowerCase()}`)); return { s: 'On hold', lvl: -1, reasons, fin, appr }; }
    let lvl = 0;
    D.milestones.filter(m => m.pid === p.id && !m.done && HA.days(m.due) < 0).forEach(m => { const d = -HA.days(m.due); reasons.push(`Milestone “${m.name}” is ${d} day${d > 1 ? 's' : ''} late`); lvl = Math.max(lvl, d > 7 ? 2 : 1); });
    if (HA.days(p.end) < 0) { reasons.push(`Past its target date of ${HA.fdy(p.end)}`); lvl = 2; }
    const ot = D.tasks.filter(t => t.pid === p.id && HA.overdue(t));
    if (ot.length) { reasons.push(`${ot.length} overdue task${ot.length > 1 ? 's' : ''}: ${ot.slice(0, 2).map(t => t.title).join('; ')}`); if (ot.length >= 2) lvl = Math.max(lvl, 1); }
    appr.forEach(a => { const d = -HA.days(a.created); reasons.push(`Waiting ${d} day${d === 1 ? '' : 's'} for your approval: ${a.title}`); if (d > 3) lvl = Math.max(lvl, 1); });
    D.waits.filter(w => w.pid === p.id && !w.resolved).forEach(w => { const d = -HA.days(w.since); reasons.push(`Waiting ${d} days for the client: ${w.what.toLowerCase()}`); if (d > 5) lvl = Math.max(lvl, 1); });
    if (od.length) { reasons.push(`Fees overdue: ${HA.cr(odAmt)} for ${odDays} days`); if (odDays > 45) lvl = Math.max(lvl, 1); }
    // the manual's names: Attention (a deadline near or a decision pending) and Critical (overdue or site affected);
    // "Awaiting approval" when the only thing holding it up is a reply from the client, a consultant or an authority
    const waitingOnly = lvl === 1 && reasons.length && reasons.every(r => /^Waiting /.test(r));
    return { s: waitingOnly ? 'Awaiting approval' : ['On track', 'Attention', 'Critical'][lvl], lvl, reasons, fin, appr };
  };
  HA.healthPill = (p, h) => { h = h || HA.health(p); return h.lvl < 0 ? '' : `<span class="pill ${['ok', 'w', 'r'][h.lvl]}" data-h="${esc(h.lvl)}" title="${esc(h.reasons.join(' · ') || 'No issues')}">${h.s}</span>`; };
  // Cover from the practice manual: while a cover is running (between its dates and not ended), the acting person leads
  HA.coverOf = p => { const c = p && p.cover; if (!c || typeof c !== 'object' || !c.acting || c.ended) return null; const t = HA.today(); return (c.from && t < c.from) || (c.to && t > c.to) ? null : c; };
  // who answers for the project: acting cover, then the named project lead, then the first team member who isn't the principal
  HA.lead = p => p ? ((HA.coverOf(p) || {}).acting || p.projLead || (Array.isArray(p.team) ? p.team : []).find(x => x !== HA.P0()) || p.principal || '') : '';

  // ---------- action items ----------
  const PRI = ['Critical', 'High', 'Medium'];
  HA.actionItems = () => {
    const D = db(), I = [], me = D.me, boss = HA.isBoss();
    const add = o => { const r = D.resolved[o.key]; if (r && (r === 'done' || HA.days(r) > 0)) return; o.asg = D.assigned[o.key]; I.push(o); };
    D.approvals.filter(a => a.status === 'Pending').forEach(a => {
      const esc8 = a.kind === 'Escalation', d = HA.days(a.due);
      add({ key: 'ap:' + a.id, cat: esc8 ? 'Team escalations' : 'Approvals', pri: d <= 0 ? 0 : d <= 1 ? 1 : 2, pid: a.pid, owner: HA.P0(),
        what: esc8 ? `${HA.first(a.by)} escalated: ${a.title}` : `${HA.first(a.by)} needs your ${a.kind.toLowerCase()}: ${a.title}`,
        why: a.detail, who: `Raised by ${HA.pname(a.by)} · your decision`, action: esc8 ? 'Move some of the work to someone else' : 'Approve or reject',
        urgency: d < 0 ? `Was due ${HA.fd(a.due)}` : d === 0 ? 'Due today' : `Due ${HA.rel(a.due).toLowerCase()}`,
        btns: esc8 ? [['reassign', 'Reassign work', a.id], ['resolve', 'Mark resolved']] : [['approve', 'Approve', a.id], ['reject', 'Reject', a.id]] });
    });
    D.projects.filter(p => HA.state(p) === 'Active').forEach(p => {
      const h = HA.health(p); if (h.lvl < 1) return; const ld = HA.lead(p);
      add({ key: 'risk:' + p.id + ':' + h.lvl, cat: 'Project risks', pri: h.lvl === 2 ? 0 : 1, pid: p.id, owner: ld, what: `${p.name}: ${h.s.toLowerCase()}`, why: h.reasons.slice(0, 3).join('. ') + '.', who: `${HA.pname(ld)} leads the project`, action: h.lvl === 2 ? `Agree a recovery plan with ${HA.first(ld)}` : `Check in with ${HA.first(ld)}`, urgency: h.lvl === 2 ? 'Behind schedule now' : 'Could slip this month', btns: [['assign', 'Assign follow-up'], ['resolve', 'Acknowledge for a week']] });
    });
    D.waits.filter(w => !w.resolved && -HA.days(w.since) > 5 && HA.state(HA.proj(w.pid) || {}) !== 'On Hold').forEach(w => {
      const p = HA.proj(w.pid); if (!p) return;   // its project was deleted
      const ld = HA.lead(p), d = -HA.days(w.since);
      add({ key: 'wait:' + w.id, cat: 'Client communication', pri: d > 10 ? 1 : 2, pid: w.pid, owner: ld, what: `${HA.cname(w.cid)} hasn't replied for ${d} days`, why: `${w.what} for ${p.name}. The team can't move to the next step without it.`, who: `${HA.pname(ld)} owns the conversation`, action: 'Chase the client, or call them yourself', urgency: `Waiting since ${HA.fd(w.since)}`, btns: [['responded', 'Client responded', w.id], ['assign', 'Assign chase']] });
    });
    D.contacts.filter(c => c.follow && HA.days(c.follow) <= 0).forEach(c => {
      const d = -HA.days(c.follow), l = D.leads.find(x => x.cid === c.id && !['Project Confirmed', 'Not Proceeding'].includes(x.stage));
      add({ key: 'fu:' + c.id + ':' + c.follow, cat: 'Client communication', pri: d > 2 ? 1 : 2, pid: l?.pid || '', cid: c.id, owner: c.owner, what: d ? `Follow-up with ${c.name} is ${d} day${d > 1 ? 's' : ''} late` : `Follow up with ${c.name} today`, why: l ? `${l.title} is at “${l.stage}”, worth about ${HA.cr(l.value)} in fees.` : (c.req || 'Scheduled follow-up.'), who: `${HA.pname(c.owner)} owns the relationship`, action: 'Call or message, then log it', urgency: d ? 'Overdue' : 'Today', btns: [['contact', 'Open client', c.id], ['assign', 'Assign']] });
    });
    if (HA.can('finance')) D.invoices.forEach(i => { const t = HA.invT(i); if (t.status !== 'Overdue') return; const d = -HA.days(i.due);
      add({ key: 'inv:' + i.id, cat: 'Financial follow-ups', pri: d > 45 ? 0 : 1, pid: i.pid, owner: HA.ACC(), what: `${HA.inr(t.due)} unpaid for ${d} days`, why: `${i.no} to ${HA.cname(i.cid)} for ${HA.prname(i.pid)} (${i.items[0]?.d}). It is ${d > 45 ? 'now a cash-flow problem' : 'past its due date'}.`, who: `${HA.pname(HA.ACC())} (accounts) follows up`, action: d > 45 ? 'Call the client yourself' : 'Send a payment reminder', urgency: `Due ${HA.fdy(i.due)}`, btns: [['pay', 'Record payment', i.id], ['assign', 'Assign reminder']] }); });
    D.tasks.filter(t => !t.who && t.status !== 'Done' && !t.archived).forEach(t => add({ key: 'un:' + t.id, cat: 'Team escalations', pri: HA.days(t.due) <= 3 ? 1 : 2, pid: t.pid, owner: HA.P0(), what: `Nobody is assigned to “${t.title}”`, why: `${HA.prname(t.pid) || 'Studio task'}, due ${HA.rel(t.due).toLowerCase()}.`, who: 'Unassigned', action: 'Pick someone', urgency: `Due ${HA.fd(t.due)}`, btns: [['assigntask', 'Assign', t.id]] }));
    D.tasks.filter(t => t.who && HA.overdue(t) && (t.pri === 'Urgent' || t.pri === 'High')).forEach(t => add({ key: 'miss:' + t.id, cat: 'Important deadlines', pri: t.pri === 'Urgent' ? 0 : 1, pid: t.pid, owner: t.who, what: `Missed deadline: ${t.title}`, why: `${HA.priLabel(t.pri)}, ${-HA.days(t.due)} day${-HA.days(t.due) > 1 ? 's' : ''} late${t.pid ? ' on ' + HA.prname(t.pid) : ''}.`, who: HA.pname(t.who), action: 'Set a new date or reassign', urgency: 'Overdue', btns: [['task', 'Open task', t.id], ['assigntask', 'Reassign', t.id]] }));
    D.milestones.filter(m => !m.done && HA.days(m.due) >= 0 && HA.days(m.due) <= 3).forEach(m => { const p = HA.proj(m.pid); if (!p) return; add({ key: 'ms:' + m.id, cat: 'Important deadlines', pri: 2, pid: m.pid, owner: HA.lead(p), what: `${m.name} is due ${HA.rel(m.due).toLowerCase()}`, why: `Milestone on ${p.name}. ${(() => { const T = D.tasks.filter(t => t.mid === m.id); return T.length ? `${T.filter(t => t.status === 'Done').length} of ${T.length} linked tasks done.` : 'No tasks linked.'; })()}`, who: HA.pname(HA.lead(p)), action: 'Confirm it will land', urgency: HA.fdy(m.due), btns: [['resolve', 'Confirmed']] }); });
    const out = boss ? I : I.filter(i => i.owner === me);
    return out.sort((a, b) => a.pri - b.pri || a.cat.localeCompare(b.cat));
  };
  HA.CATS_A = ['Approvals', 'Project risks', 'Client communication', 'Financial follow-ups', 'Team escalations', 'Important deadlines'];
  const priPill = n => `<span class="pill ${['r', 'w', ''][n]}">${HA.own(PRI, n)}</span>`;
  HA.itemCard = (it, compact) => `<div class="aitem p${it.pri}"><div class="row" style="justify-content:space-between;gap:8px">${priPill(it.pri)}<span class="note">${esc(it.cat)} · ${esc(it.urgency)}</span></div>
    <h3>${esc(it.what)}</h3><p class="why">${esc(it.why)}</p>
    <div class="meta"><span><b>Who:</b> ${esc(it.who)}${it.asg ? ` · assigned to ${esc(HA.pname(it.asg.who))}` : ''}</span><span><b>Next step:</b> ${esc(it.action)}</span></div>
    <div class="row">${it.btns.map(([a, l, id], k) => `<button class="btn s ${k ? 'g' : ''}" data-a="ac_${esc(a)}" data-key="${esc(it.key)}" data-id="${esc(id || '')}" data-pid="${esc(it.pid || '')}">${a === 'assign' && it.asg ? 'Reassign' : esc(l)}</button>`).join('')}${it.pid ? `<a class="btn s g" href="#p-${esc(it.pid)}">Open project</a>` : ''}${!it.btns.some(b => b[0] === 'resolve') ? `<button class="btn s g" data-a="ac_resolve" data-key="${esc(it.key)}">Mark resolved</button>` : ''}</div></div>`;

  // actions
  const itemByKey = k => HA.actionItems().find(i => i.key === k);
  HA.A.ac_approve = el => { const a = db().approvals.find(x => x.id === el.dataset.id); a.status = 'Approved'; a.decided = HA.today(); HA.act('approval', `Approved: ${a.title}`, a.pid); HA.logDecision('Approved: ' + a.title); HA.save(); HA.render(); HA.toast('Approved and logged' + (a.pid ? ' on ' + HA.prname(a.pid) : '')); };
  HA.A.ac_reject = el => { const a = db().approvals.find(x => x.id === el.dataset.id); HA.form('Reject: ' + a.title, [{ k: 'note', l: `What should ${HA.first(a.by)} change?`, t: 'textarea', req: 1 }], null, o => { a.status = 'Rejected'; a.note = o.note; a.decided = HA.today(); HA.act('approval', `Sent back: ${a.title} (${o.note})`, a.pid); HA.logDecision(`Sent back: ${a.title} (${o.note})`); }, { save: 'Reject and send back' }); };
  HA.A.ac_resolve = el => { const k = el.dataset.key, it = itemByKey(k); db().resolved[k] = k.startsWith('risk:') ? HA.iso(new Date(Date.now() + 7 * 864e5)) : 'done'; if (k.startsWith('ap:')) { const a = db().approvals.find(x => 'ap:' + x.id === k); if (a) { a.status = 'Resolved'; a.decided = HA.today(); } } HA.act('resolved', 'Resolved: ' + (it?.what || ''), it?.pid); HA.logDecision((k.startsWith('risk:') ? 'Acknowledged for a week: ' : 'Resolved: ') + (it?.what || ''), k); HA.save(); HA.render(); HA.toast(k.startsWith('risk:') ? 'Hidden for a week, unless it gets worse' : 'Marked resolved'); };
  HA.A.ac_assign = el => { const it = itemByKey(el.dataset.key); if (!it) return; HA._pendingAssign = it.key; HA.F.task(null, { title: 'Follow up: ' + it.what, pid: it.pid || '', who: it.owner === HA.P0() ? '' : it.owner, pri: HA.own(PRI, it.pri) === 'Critical' ? 'Urgent' : 'High', due: HA.iso(new Date(Date.now() + 2 * 864e5)), cat: it.cat === 'Financial follow-ups' ? 'Administration' : 'Client Coordination', desc: it.what + '. ' + it.why }); };
  HA.A.ac_assigntask = el => { const t = db().tasks.find(x => x.id === el.dataset.id); HA.form('Assign: ' + t.title, [{ k: 'who', l: 'Assign to', t: 'select', o: db().team.map(m => [m.id, `${m.name} · ${db().tasks.filter(x => x.who === m.id && x.status !== 'Done' && !x.archived).length} open tasks`]), req: 1, blank: 'Choose person' }, { k: 'due', l: 'Due date', t: 'date', def: HA.days(t.due) < 0 ? HA.today() : t.due }], { who: t.who }, o => { const was = t.who; t.who = o.who; t.due = o.due; HA.act('task', `${was ? 'Reassigned' : 'Assigned'} “${t.title}” to ${HA.first(o.who)}`, t.pid); HA.logDecision(`${was ? 'Reassigned' : 'Assigned'} “${t.title}” to ${HA.first(o.who)}`); }); };
  HA.A.ac_reassign = el => { const a = db().approvals.find(x => x.id === el.dataset.id), from = (a.title.match(/^(\w+)/) || [])[1], fu = db().team.find(m => m.name.startsWith(from))?.id; const T = db().tasks.filter(t => t.who === fu && t.status !== 'Done' && !t.archived);
    HA.form('Reassign work from ' + (from || 'teammate'), [{ k: 'tid', l: 'Task to move', t: 'select', o: T.map(t => [t.id, `${t.title} · ${HA.prname(t.pid) || 'Studio'} · due ${HA.fd(t.due)}`]), req: 1 }, { k: 'who', l: 'Give it to', t: 'select', o: db().team.filter(m => m.id !== fu).map(m => [m.id, `${m.name} · ${db().tasks.filter(x => x.who === m.id && x.status !== 'Done' && !x.archived).length} open tasks`]), req: 1 }], { who: db().team.filter(m => m.id !== fu && m.id !== HA.P0() && /Architect|Drafting|Interior/.test(m.role)).map(m => [m.id, db().tasks.filter(x => x.who === m.id && x.status !== 'Done' && !x.archived).length]).sort((a, b) => a[1] - b[1])[0]?.[0] }, o => { const t = db().tasks.find(x => x.id === o.tid); t.who = o.who; a.status = 'Resolved'; a.decided = HA.today(); HA.act('team', `Moved “${t.title}” from ${from} to ${HA.first(o.who)}`, t.pid); HA.logDecision(`Moved “${t.title}” from ${from} to ${HA.first(o.who)}`); }, { save: 'Reassign and resolve' }); };
  HA.A.ac_responded = el => { const w = db().waits.find(x => x.id === el.dataset.id); w.resolved = true; HA.contact(w.cid)?.history.unshift({ d: HA.today(), t: 'Client responded: ' + w.what, by: db().me }); HA.act('approval', `${HA.cname(w.cid)} responded: ${w.what}`, w.pid); HA.logDecision(`${HA.cname(w.cid)} responded: ${w.what}`); HA.save(); HA.render(); HA.toast('Logged. The project is no longer waiting on the client'); };
  HA.A.ac_pay = el => HA.F.payment(db().invoices.find(i => i.id === el.dataset.id));
  HA.A.ac_contact = el => HA.A.contact(el);
  HA.A.ac_task = el => HA.A.task(el);
  HA.A.undo = el => { const k = el.dataset.key; delete db().resolved[k]; if (k.startsWith('ap:')) { const a = db().approvals.find(x => 'ap:' + x.id === k); if (a) a.status = 'Pending'; } HA.logDecision('Reopened an item'); HA.save(); HA.render(); };

  // ---------- Action Centre: the decision queue ----------
  HA.V.actions = () => {
    const D = db(), I = HA.actionItems(), u = HA.ui.act = HA.ui.act || { cat: 'All' }, L = I.filter(i => u.cat === 'All' || i.cat === u.cat);
    const log = (D.decisions || []).slice().reverse(), week = log.filter(x => HA.days(x.d) >= -7).length;
    const n = p => I.filter(i => i.pri === p).length, apprN = I.filter(i => i.cat === 'Approvals').length;
    const GR = [[0, 'Do now', 'Critical: costing money, time or a client relationship today'], [1, 'This week', 'High: will become critical if left'], [2, 'Keep an eye on', 'Medium: worth a look when you have a minute']];
    return `<div class="ph"><div><h1>Action Centre</h1><p class="lede">${I.length ? `${I.length} things need ${HA.isBoss() ? 'your decision or a nudge' : 'you'}. Start at the top.` : 'You are clear. Nothing is waiting on you.'}</p></div><div class="row"><button class="btn g" data-q="task">${HA.icon('plus')}Assign a task</button></div></div>
      <div class="pulses acs">${[[n(0), 'Do now', 'bad'], [n(1), 'This week', 'warn'], [n(2), 'Keep an eye on', ''], [apprN, 'Approvals waiting', apprN ? 'warn' : ''], [week, 'Decided this week', 'good']].map(([v, l, c]) => `<div class="pulse ${c}"><b>${v}</b><span>${l}</span></div>`).join('')}</div>
      <div class="tools"><div class="seg chips" role="group" aria-label="Category">${['All', ...HA.CATS_A].map(c => { const k = c === 'All' ? I.length : I.filter(i => i.cat === c).length; return `<button data-a="acat" data-id="${esc(c)}" aria-pressed="${u.cat === c}">${c} <span class="note">${k}</span></button>`; }).join('')}</div></div>
      ${L.length ? GR.map(([p, t, sub]) => { const G = L.filter(i => i.pri === p); return G.length ? `<section class="agroup"><h2>${t} <span class="note">${G.length} · ${sub}</span></h2><div class="alist">${G.map(i => HA.itemCard(i)).join('')}</div></section>` : ''; }).join('') : '<div class="card"><p class="empty" style="margin:0">Nothing in this category.</p></div>'}
      <section class="card" style="margin-top:22px"><h2>Decision log <span class="note">${log.length} recorded</span></h2>${log.length ? `<ul class="list">${log.slice(0, 12).map(x => `<li><span>${esc(x.t)}</span><span class="row" style="gap:8px;flex:none"><small>${HA.fd(x.d)}</small>${x.key && D.resolved[x.key] ? `<button class="btn s g" data-a="undo" data-key="${esc(x.key)}">Undo</button>` : ''}</span></li>`).join('')}</ul>` : '<p class="empty">Every approval, rejection, reassignment and resolution you make here is recorded, so the team can see what you decided and when.</p>'}</section>`;
  };
  HA.A.acat = el => { HA.ui.act.cat = el.dataset.id; HA.render(); };
  HA.logDecision = (t, key) => { const D = db(); D.decisions = D.decisions || []; D.decisions.push({ d: HA.today(), t, key: key || '' }); };

  // ---------- Command centre ----------
  HA.ui.cc = HA.ui.cc || { range: 'today' };
  HA.V.overview = () => {
    const D = db(), me = HA.me(), boss = HA.isBoss(), fin = HA.can('finance');
    const act = D.projects.filter(p => HA.state(p) === 'Active'), H = act.map(p => [p, HA.health(p)]).sort((a, b) => b[1].lvl - a[1].lvl || a[0].name.localeCompare(b[0].name));
    const on = H.filter(h => h[1].lvl === 0).length, risk = H.filter(h => h[1].lvl === 1).length, del = H.filter(h => h[1].lvl === 2).length;
    const lateMs = D.milestones.filter(m => !m.done && HA.days(m.due) < 0 && ['Active', 'Upcoming'].includes(HA.state(HA.proj(m.pid) || {})));
    const waits = D.waits.filter(w => !w.resolved), oldest = waits.length ? Math.max(...waits.map(w => -HA.days(w.since))) : 0;
    const T = D.invoices.map(HA.invT), out = T.reduce((a, t, i) => a + (D.invoices[i].sent ? t.due : 0), 0), odI = T.filter(t => t.status === 'Overdue'), odAmt = odI.reduce((a, t) => a + t.due, 0);
    const meet7 = D.appts.filter(a => a.status === 'Scheduled' && HA.days(a.date) >= 0 && HA.days(a.date) <= 7);
    const I = HA.actionItems(), crit = I.filter(i => i.pri === 0).length, apprN = D.approvals.filter(a => a.status === 'Pending' && a.kind !== 'Escalation').length;
    const hr = new Date().getHours(), hi = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    const tile = (v, l, sub, h, cls) => `<a class="pulse ${cls || ''}" href="#${esc(h)}"><b>${v}</b><span>${l}</span>${sub ? `<small>${sub}</small>` : ''}</a>`;
    const pulse = `<div class="pulses">${tile(act.length, 'Active projects', `${on} on track`, 'projects')}${tile(risk + del, 'Projects at risk', del ? `${del} delayed` : 'none delayed', 'actions', risk + del ? 'bad' : '')}${tile(lateMs.length, 'Overdue milestones', lateMs.length ? 'oldest ' + Math.max(...lateMs.map(m => -HA.days(m.due))) + ' days' : 'none', 'actions', lateMs.length ? 'bad' : '')}${tile(D.leads.filter(l => l.stage === 'New Inquiry').length, 'New inquiries', 'not yet contacted', 'crm')}${tile(waits.length, 'Pending client responses', waits.length ? `oldest ${oldest} days` : '', 'actions', oldest > 5 ? 'warn' : '')}${fin ? tile(HA.cr(out), 'Outstanding fees', odI.length ? `${HA.cr(odAmt)} overdue` : 'none overdue', 'finance', odI.length ? 'warn' : '') : ''}${tile(meet7.length, 'Meetings this week', meet7.filter(a => a.date === HA.today()).length + ' today', 'calendar')}</div>`;

    // needs attention
    const top = I.slice(0, 3), rest = I.length - 3;
    const attn = `<section class="card"><h2>Needs your attention <a href="#actions">Open Action Centre · ${I.length}</a></h2>${top.length ? `<div class="alist">${top.map(i => HA.itemCard(i)).join('')}</div>${rest > 0 ? `<div class="morelist">${I.slice(3, 7).map(i => `<a href="#actions" class="mrow">${priPill(i.pri)}<span>${esc(i.what)}</span><small>${esc(i.cat)}</small></a>`).join('')}${rest > 4 ? `<a href="#actions" class="mrow"><span class="note">+ ${rest - 4} more in the Action Centre</span></a>` : ''}</div>` : ''}` : '<p class="empty">Nothing needs you right now.</p>'}</section>`;

    // project intelligence
    const intel = `<section class="card"><h2>Active projects <a href="#projects">Project tracker</a></h2><div class="scroll"><table class="stack intel"><thead><tr><th>Project</th><th>Progress</th><th>Schedule</th>${fin ? '<th>Fees</th>' : ''}<th class="num">Approvals</th><th>Lead</th><th>Next milestone</th></tr></thead><tbody>${H.map(([p, h]) => { const nm = D.milestones.filter(m => m.pid === p.id && !m.done).sort((a, b) => a.due.localeCompare(b.due))[0]; const ld = HA.lead(p); return `<tr class="click hl${h.lvl}" data-a="goproj" data-id="${esc(p.id)}" tabindex="0"><td><b style="font-weight:500">${esc(p.name)}</b><div class="note">${esc(p.stage)}</div>${h.lvl ? `<div class="reason">${esc(h.reasons[0])}${h.reasons.length > 1 ? ` <span class="note">+${h.reasons.length - 1} more</span>` : ''}</div>` : ''}</td><td style="min-width:90px"><div class="prog"><i style="width:${HA.progress(p)}%"></i></div><span class="note">${HA.progress(p)}%</span></td><td>${HA.healthPill(p, h)}</td>${fin ? `<td><span class="pill ${h.fin.c}" title="${esc(h.fin.t)}">${h.fin.s}</span></td>` : ''}<td class="num">${h.appr.length || '<span class="muted">—</span>'}</td><td>${HA.av(ld)}</td><td>${nm ? `${esc(nm.name)}<div class="note" style="color:${HA.days(nm.due) < 0 ? 'var(--red)' : ''}">${HA.days(nm.due) < 0 ? -HA.days(nm.due) + ' days late' : HA.fd(nm.due)}</div>` : '<span class="muted">None set</span>'}</td></tr>`; }).join('')}</tbody></table></div><p class="note">Schedule health weighs late milestones, overdue tasks, approvals waiting on you, client delays and fees overdue more than 45 days. Hover a status for the reasons.</p></section>`;

    // today
    const R = HA.ui.cc.range, upto = R === 'today' ? 0 : 6, inR = d => d && HA.days(d) >= 0 && HA.days(d) <= upto;
    const grp = [];
    const mt = D.appts.filter(a => a.status === 'Scheduled' && inR(a.date) && a.type !== 'Site Visit' && !/Review|Presentation/.test(a.type)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const rv = D.appts.filter(a => a.status === 'Scheduled' && inR(a.date) && /Review|Presentation/.test(a.type)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const sv = D.visits.filter(v => v.status === 'Planned' && inR(v.date));
    const dl = [...D.tasks.filter(t => t.status !== 'Done' && !t.archived && inR(t.due) && (boss ? ['High', 'Urgent'].includes(t.pri) : t.who === me.id)).map(t => ['task:' + t.id, t.title, `${HA.first(t.who) || 'Unassigned'} · ${HA.fd(t.due)}`]), ...D.milestones.filter(m => !m.done && inR(m.due)).map(m => ['proj:' + m.pid, '◇ ' + m.name, `${HA.prname(m.pid)} · ${HA.fd(m.due)}`])];
    const fu = D.contacts.filter(c => c.follow && HA.days(c.follow) <= upto && (boss || c.owner === me.id)).map(c => ['contact:' + c.id, c.name, HA.days(c.follow) < 0 ? 'overdue since ' + HA.fd(c.follow) : HA.fd(c.follow) + ' · ' + HA.first(c.owner)]);
    const ap = D.approvals.filter(a => a.status === 'Pending' && HA.days(a.due) <= upto);
    grp.push(['Meetings', mt.map(a => ['appt:' + a.id, a.title, `${R === 'today' ? '' : HA.fd(a.date) + ' '}${esc(a.time)} · ${a.type}`])]);
    grp.push(['Design reviews', rv.map(a => ['appt:' + a.id, a.title, `${R === 'today' ? '' : HA.fd(a.date) + ' '}${a.time}${a.pid ? ' · ' + HA.prname(a.pid) : ''}`])]);
    grp.push(['Site visits', sv.map(v => ['proj:' + v.pid, v.purpose, `${HA.prname(v.pid)} · ${HA.first(v.who)}${R === 'today' ? '' : ' · ' + HA.fd(v.date)}`])]);
    grp.push(['Deadlines', dl]);
    grp.push(['Client follow-ups', fu]);
    if (boss) grp.push(['Approvals due', ap.map(a => ['act:', a.title, HA.days(a.due) < 0 ? 'overdue' : HA.fd(a.due)])]);
    const today = `<section class="card"><h2>${R === 'today' ? 'Today' : 'Next 7 days'} <span class="seg mini"><button data-a="ccrange" data-id="today" aria-pressed="${R === 'today'}">Today</button><button data-a="ccrange" data-id="week" aria-pressed="${R === 'week'}">Week</button></span></h2>${grp.filter(g => g[1].length).map(g => `<div class="tg"><h4>${g[0]} <span class="note">${g[1].length}</span></h4>${g[1].slice(0, 5).map(x => x[0] === 'act:' ? `<a class="trow" href="#actions"><span>${esc(x[1])}</span><small>${esc(x[2])}</small></a>` : `<button class="trow" data-a="openref" data-ref="${esc(x[0])}"><span>${esc(x[1])}</span><small>${esc(x[2])}</small></button>`).join('')}${g[1].length > 5 ? `<span class="note">+${g[1].length - 5} more</span>` : ''}</div>`).join('') || '<p class="empty">Nothing scheduled.</p>'}</section>`;

    // finance
    let finS = '';
    if (fin) {
      const y = new Date(); y.setFullYear(y.getFullYear() - 1); const ys = HA.iso(y);
      const billed = D.invoices.filter(i => i.sent && i.date >= ys).reduce((a, i) => a + HA.invT(i).sub, 0);
      let coll = 0; D.invoices.forEach(i => { const t = HA.invT(i); (i.payments || []).forEach(p => { if (p.d >= ys) coll += p.amt * (t.total ? t.sub / t.total : 1); }); });
      const prof = D.projects.filter(p => HA.state(p) === 'Active' && p.fee).map(p => [p.name, HA.projFin(p).profit]).sort((a, b) => b[1] - a[1]);
      const mx = Math.max(1, ...prof.map(p => Math.abs(p[1])));
      finS = `<section class="card"><h2>Money <a href="#finance">Finance</a></h2><div class="fsnap"><div><span>Fees billed</span><b>${HA.cr(billed)}</b><small>last 12 months, excl. GST</small></div><div><span>Fees collected</span><b>${HA.cr(coll)}</b><small>last 12 months, excl. GST</small></div><div><span>Outstanding</span><b>${HA.cr(out)}</b><small>incl. GST</small></div><div class="${odI.length ? 'bad' : ''}"><span>Overdue invoices</span><b>${odI.length}</b><small>${HA.cr(odAmt)}</small></div></div>
      <h4 class="sub">Net per active project <span class="note">received minus project expenses</span></h4><div class="bars">${prof.map(p => `<div class="br"><span>${esc(p[0])}</span><div class="tr"><i style="width:${Math.abs(p[1]) / mx * 100}%;background:${p[1] < 0 ? 'var(--red)' : 'var(--sage)'}"></i></div><span>${HA.cr(p[1])}</span></div>`).join('')}</div></section>`;
    }

    // team
    const team = `<section class="card"><h2>Team <a href="#team">Workload</a></h2>${D.team.filter(m => m.id !== HA.P0()).map(m => { const T = D.tasks.filter(t => t.who === m.id && t.status !== 'Done' && !t.archived).sort((a, b) => a.due.localeCompare(b.due)), od = T.filter(HA.overdue).length, P = D.projects.filter(p => p.team.includes(m.id) && HA.state(p) === 'Active'), nx = T.find(t => HA.days(t.due) >= 0); return `<div class="tm"><div class="row" style="gap:10px;flex-wrap:nowrap">${HA.av(m.id)}<div style="flex:1;min-width:0"><div class="row" style="justify-content:space-between"><b style="font-weight:500">${esc(m.name.split(' ')[0])}</b><span class="note">${T.length} open${od ? ` · <span style="color:var(--red)">${od} overdue</span>` : ''}</span></div><div class="prog" style="margin:4px 0"><i style="width:${Math.min(100, T.length / 6 * 100)}%;background:${T.length >= 6 ? 'var(--red)' : T.length >= 4 ? 'var(--amber)' : 'var(--sage)'}"></i></div><div class="note">${P.length ? esc(P.map(p => p.name.split(' ').slice(0, 2).join(' ')).join(', ')) : esc(m.role)}${nx ? ` · next: ${esc(nx.title)} (${HA.fd(nx.due)})` : ''}</div></div></div></div>`; }).join('')}</section>`;

    const summary = boss ? `${act.length} active projects: ${on} on track, ${risk} at risk${del ? `, <b class="red">${del} delayed</b>` : ''}. ${crit ? `<b class="red">${crit} critical</b> and ` : ''}${apprN} approval${apprN === 1 ? '' : 's'} waiting for you.` : `${I.length} items need you. ${D.tasks.filter(t => t.who === me.id && t.status !== 'Done' && !t.archived).length} open tasks.`;
    return `<div class="ph"><div><h1>${hi}, ${esc(me.name.split(' ')[0])}</h1><p class="lede">${summary}</p></div><div class="row"><span class="note">${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</span><div class="qc"><button class="btn" data-a="ccquick" aria-haspopup="true">${HA.icon('bolt')}Quick actions</button></div></div></div>
      ${pulse}<div class="cc"><div class="ccl">${attn}${intel}</div><div class="ccr">${today}${finS}${team}</div></div>`;
  };
  HA.A.ccrange = el => { HA.ui.cc.range = el.dataset.id; HA.render(); };
  HA.A.ccquick = el => { const m = HA.$('qcmenu'); HA.$('qcbtn').click(); m.style.position = 'fixed'; const r = el.getBoundingClientRect(); m.style.top = (r.bottom + 6) + 'px'; m.style.right = (innerWidth - r.right) + 'px'; };
})();
