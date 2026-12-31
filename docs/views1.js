// Views: charts, Overview, CRM, Project tracker and project workspace, shared drawers.
(function () {
  const esc = HA.esc, db = HA.db;
  HA.V = {}; HA.A = {};
  const ph = (t, sub, right = '') => `<div class="ph"><div><h1>${t}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="row">${right}</div></div>`;
  HA.ph = ph;
  const PAL = ['var(--ink)', 'var(--clay)', 'var(--sage)', 'var(--sand)', 'var(--sky)', 'var(--amber)', '#8a7f72', '#6d5b8c'];
  HA.PAL = PAL;

  // ---------- charts ----------
  HA.ch = {
    bars: (rows, f = x => x, max) => { const m = max || Math.max(1, ...rows.map(r => r[1])); return rows.length ? `<div class="bars">${rows.map((r, i) => `<div class="br"><span>${esc(r[0])}</span><div class="tr"><i style="width:${r[1] / m * 100}%;background:${HA.col(r[2], PAL[0])}"></i></div><span>${f(r[1])}</span></div>`).join('')}</div>` : '<p class="empty">No data yet.</p>'; },
    cols: (rows, f = x => x, two) => { const m = Math.max(1, ...rows.map(r => Math.max(r[1], two ? r[2] : 0))); return `<div class="cols">${rows.map(r => `<div class="c" title="${esc(r[0])}: ${esc(f(r[1]))}${esc(two ? ' / ' + f(r[2]) : '')}">${two ? `<div class="pair"><i style="height:${r[1] / m * 100}%"></i><i class="e" style="height:${r[2] / m * 100}%"></i></div>` : `<i style="height:${r[1] / m * 100}%"></i>`}<small>${esc(r[0])}</small></div>`).join('')}</div>`; },
    donut: (rows, center) => { const tot = rows.reduce((a, r) => a + r[1], 0) || 1; let acc = 0; const seg = rows.map((r, i) => { const a = acc / tot * 360, b = (acc += r[1]) / tot * 360; return `${r[2] || PAL[i]} ${a}deg ${b}deg`; }).join(','); return `<div class="donut"><div class="d" style="background:conic-gradient(${seg || 'var(--stone) 0 360deg'})"><b>${center ?? tot}</b></div><div class="legend">${rows.map((r, i) => `<div><i style="background:${HA.col(r[2], PAL[i])}"></i>${esc(r[0])} · ${r[1]}</div>`).join('')}</div></div>`; }
  };
  HA.months = n => { const out = [], t = new Date(); for (let i = n - 1; i >= 0; i--) { const d = new Date(t.getFullYear(), t.getMonth() - i, 1); out.push([d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), d.toLocaleDateString('en-IN', { month: 'short' })]); } return out; };
  HA.monthly = () => { const D = db(); return HA.months(12).map(([k, l]) => { let inc = 0; D.invoices.forEach(i => { const t = HA.invT(i); (i.payments || []).forEach(p => { if (p.d.startsWith(k)) inc += p.amt * (t.total ? t.sub / t.total : 1); }); }); const exp = D.expenses.filter(e => e.date.startsWith(k)).reduce((a, e) => a + e.amt, 0); return [l, Math.round(inc), exp, k]; }); };

  // ---------- Overview ----------
  HA.V.overview = () => {
    const D = db(), P = D.projects, st = P.map(HA.state), me = HA.me();
    const cnt = s => st.filter(x => x === s).length;
    const activeClients = new Set(P.filter(p => HA.state(p) === 'Active').map(p => p.client)).size;
    const newInq = D.leads.filter(l => l.stage === 'New Inquiry').length;
    const meet = D.appts.filter(a => a.status === 'Scheduled' && HA.days(a.date) >= 0 && HA.days(a.date) <= 14).length;
    const pend = D.tasks.filter(t => t.status !== 'Done' && !t.archived).length, od = D.tasks.filter(HA.overdue).length;
    const T = D.invoices.map(HA.invT), out = T.reduce((a, t, i) => a + (D.invoices[i].sent ? t.due : 0), 0), rev = T.reduce((a, t) => a + t.paidNet, 0);
    const fin = HA.can('finance');
    const k = (v, l, h, hl, sub) => `<a class="kpi ${hl ? 'hl' : ''}" href="#${esc(h)}"><b>${v}</b><span>${l}</span>${sub ? `<span style="display:block;font-size:12px">${sub}</span>` : ''}</a>`;
    const hr = new Date().getHours(), hi = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    const byCat = HA.CATS.map((c, i) => [c, P.filter(p => p.cat === c).length]).filter(r => r[1]);
    const stRows = ['Active', 'Upcoming', 'Completed', 'On Hold'].map((s, i) => [s, cnt(s), ['var(--clay)', 'var(--sky)', 'var(--sage)', 'var(--amber)'][i]]);
    const mon = HA.monthly();
    const years = [...new Set(P.filter(p => p.stage === 'Completed').map(p => p.end.slice(0, 4)))].sort();
    const outBy = Object.create(null); D.invoices.forEach((inv, i) => { if (inv.sent && T[i].due > 0) outBy[inv.cid] = (outBy[inv.cid] || 0) + T[i].due; });
    const wl = D.team.map(m => [m.name.split(' ')[0], D.tasks.filter(t => t.who === m.id && t.status !== 'Done' && !t.archived).length, m.color && HA.col(m.color)]).filter(r => r[1]).sort((a, b) => b[1] - a[1]);
    const up = [];
    D.appts.filter(a => a.status === 'Scheduled' && HA.days(a.date) >= 0 && HA.days(a.date) <= 14).forEach(a => up.push([a.date, a.time, a.type, a.title + (a.pid ? ' · ' + HA.prname(a.pid) : ''), 'appt:' + a.id]));
    D.milestones.filter(m => !m.done && HA.days(m.due) >= 0 && HA.days(m.due) <= 21).forEach(m => up.push([m.due, '', 'Milestone', m.name + ' · ' + HA.prname(m.pid), 'proj:' + m.pid]));
    if (fin) D.invoices.forEach((inv, i) => { if (inv.sent && T[i].due > 0 && HA.days(inv.due) >= 0 && HA.days(inv.due) <= 21) up.push([inv.due, '', 'Payment due', inv.no + ' · ' + HA.inr(T[i].due), 'inv:' + inv.id]); });
    D.tasks.filter(t => t.status !== 'Done' && !t.archived && HA.days(t.due) >= 0 && HA.days(t.due) <= 3 && /Drafting|Documentation/.test(t.cat)).forEach(t => up.push([t.due, '', 'Drawing submission', t.title, 'task:' + t.id]));
    up.sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1]));
    const dl = []; D.tasks.filter(t => t.status !== 'Done' && !t.archived && HA.days(t.due) <= 7).forEach(t => dl.push([t.due, t.title, HA.first(t.who), 'task:' + t.id, t.pri])); D.milestones.filter(m => !m.done && HA.days(m.due) <= 14 && HA.days(m.due) >= -7).forEach(m => dl.push([m.due, m.name + ' (milestone)', HA.prname(m.pid), 'proj:' + m.pid]));
    dl.sort((a, b) => a[0].localeCompare(b[0]));
    const qa = [['client', 'Add client'], ['project', 'Create project'], ['appt', 'Schedule meeting'], ['task', 'Create task'], ['expense', 'Add expense', 'finance'], ['invoice', 'Generate invoice', 'finance'], ['doc', 'Upload document']].filter(q => !q[2] || HA.can(q[2]));
    return ph(`${hi}, ${esc(me.name.split(' ')[0])}`, `${cnt('Active')} active projects, ${meet} meetings in the next two weeks${od ? `, <b style="color:var(--red);font-weight:500">${od} overdue tasks</b>` : ''}.`) +
      `<div class="card" style="margin-bottom:18px"><div class="qa">${qa.map(q => `<button data-q="${esc(q[0])}">${HA.icon('plus')}${q[1]}</button>`).join('')}</div></div>
      <div class="kpis">${k(P.length, 'Total projects', 'projects')}${k(cnt('Active'), 'Active projects', 'projects', 1)}${k(cnt('Completed'), 'Completed', 'projects')}${k(cnt('Upcoming'), 'Upcoming', 'projects')}${k(activeClients, 'Active clients', 'crm')}
      ${k(newInq, 'New inquiries', 'crm')}${k(meet, 'Upcoming meetings', 'calendar', 0, 'next 14 days')}${k(pend, 'Pending tasks', 'tasks', 0, od + ' overdue')}${fin ? k(HA.cr(out), 'Outstanding payments', 'finance', 1, 'incl. GST') + k(HA.cr(rev), 'Project revenue received', 'finance', 0, 'fees, excl. GST') : ''}</div>
      <div class="grid g2">
      <div class="card"><h2>Projects by category <a href="#projects">Tracker</a></h2>${HA.ch.bars(byCat)}</div>
      <div class="card"><h2>Project status</h2>${HA.ch.donut(stRows, P.length)}</div>
      ${fin ? `<div class="card"><h2>Monthly revenue <a href="#finance">Finance</a></h2>${HA.ch.cols(mon.map(m => [m[0], m[1]]), HA.cr)}<p class="note">Fees received per month, excluding GST. Last 12 months.</p></div>` : ''}
      <div class="card"><h2>Projects completed by year</h2>${HA.ch.cols(years.map(y => [y, P.filter(p => p.stage === 'Completed' && p.end.startsWith(y)).length]))}<p class="note">From projects marked Completed.</p></div>
      ${fin ? `<div class="card"><h2>Outstanding payments by client</h2>${HA.ch.bars(Object.entries(outBy).sort((a, b) => b[1] - a[1]).map(([c, v]) => [HA.cname(c), v, 'var(--clay)']), HA.cr)}</div>` : ''}
      <div class="card"><h2>Team workload <a href="#team">Team</a></h2>${HA.ch.bars(wl)}<p class="note">Open tasks per person.</p></div>
      <div class="card"><h2>Upcoming deadlines <a href="#tasks">Tasks</a></h2><ul class="list">${dl.slice(0, 8).map(r => `<li><button class="lk" data-a="openref" data-ref="${esc(r[3])}">${esc(r[1])} <small>· ${esc(r[2])}</small></button><small style="color:${HA.days(r[0]) < 0 ? 'var(--red)' : ''}">${HA.rel(r[0])}</small></li>`).join('') || '<li class="empty">Nothing due.</li>'}</ul></div>
      <div class="card"><h2>Upcoming <a href="#calendar">Calendar</a></h2><ul class="list">${up.slice(0, 9).map(u => `<li><button class="lk" data-a="openref" data-ref="${esc(u[4])}">${esc(u[3])} <small>· ${esc(u[2])}</small></button><small>${HA.fd(u[0])}${u[1] ? ' ' + u[1] : ''}</small></li>`).join('') || '<li class="empty">Nothing scheduled.</li>'}</ul></div>
      <div class="card"><h2>Recent activity</h2>${HA.feed(D.activity.filter(a => fin || a.type !== 'payment').slice(0, 9))}</div>
      </div>`;
  };
  const ACOL = { inquiry: 'var(--sky)', project: 'var(--ink)', approval: 'var(--sage)', drawing: 'var(--sand)', visit: 'var(--amber)', payment: 'var(--sage)', task: 'var(--clay)', meeting: 'var(--sky)', stage: 'var(--ink)' };
  HA.feed = list => list.length ? `<div class="feed">${list.map(a => `<div class="it"><i class="dot" style="background:${HA.own(ACOL, a.type) || 'var(--sand)'}"></i><div>${esc(a.t)}<div class="note">${esc(HA.pname(a.by))}${a.pid ? ' · <a href="#p-' + a.pid + '">' + esc(HA.prname(a.pid)) + '</a>' : ''}</div></div><small>${HA.rel(a.d.slice(0, 10))}</small></div>`).join('')}</div>` : '<p class="empty">No activity yet.</p>';

  // ---------- CRM ----------
  HA.V.crm = () => {
    const D = db(), u = HA.ui.crm;
    const tabs = [['pipeline', 'Lead pipeline'], ['contacts', 'All contacts'], ['conv', 'Conversion']];
    let body = '';
    if (u.tab === 'pipeline') {
      body = `<div class="kan">${HA.LEAD_STAGES.map(s => { const L = D.leads.filter(l => l.stage === s); return `<div class="kcol" data-drop="lead:${esc(s)}"><h3>${esc(s)} <small>${L.length}${L.length ? ' · ' + HA.cr(L.reduce((a, l) => a + l.value, 0)) : ''}</small></h3>${L.map(l => `<div class="kc" draggable="true" data-drag="lead:${esc(l.id)}" data-a="lead" data-id="${esc(l.id)}" tabindex="0"><b>${esc(l.title)}</b><span class="muted">${esc(HA.cname(l.cid))}</span><div class="row"><span>${HA.cr(l.value)}</span>${HA.av(l.owner)}</div>${HA.contact(l.cid)?.follow && l.stage !== 'Not Proceeding' && l.stage !== 'Project Confirmed' ? `<small style="color:${HA.days(HA.contact(l.cid).follow) <= 0 ? 'var(--red)' : ''}">Follow up ${HA.rel(HA.contact(l.cid).follow).toLowerCase()}</small>` : ''}</div>`).join('')}</div>`; }).join('')}</div><p class="note">Drag a card to another column, or open it to change its stage.</p>`;
    } else if (u.tab === 'contacts') {
      const q = u.q.toLowerCase(), C = D.contacts.filter(c => (u.cat === 'all' || c.cat === u.cat) && (!q || [c.name, c.email, c.loc, c.req].join(' ').toLowerCase().includes(q)));
      body = `<div class="tools"><input type="search" id="crmq" placeholder="Search contacts" value="${esc(u.q)}" aria-label="Search contacts"><select id="crmcat" aria-label="Category"><option value="all">All categories</option>${HA.CONTACT_CATS.map(c => `<option${u.cat === c ? ' selected' : ''}>${c}</option>`).join('')}</select></div>
      <div class="card scroll" style="padding:6px 12px"><table class="stack"><thead><tr><th>Name</th><th>Category</th><th>Assigned</th><th>Location</th><th class="num">Budget</th><th>Follow-up</th><th class="num">Projects</th></tr></thead><tbody>${C.map(c => `<tr class="click" data-a="contact" data-id="${esc(c.id)}" tabindex="0"><td><b style="font-weight:500">${esc(c.name)}</b>${c.email ? `<div class="note">${esc(c.email)}</div>` : ''}</td><td>${esc(c.cat)}</td><td>${HA.av(c.owner)}</td><td>${esc(c.loc)}</td><td class="num">${c.budget ? HA.cr(c.budget) : ''}</td><td style="color:${c.follow && HA.days(c.follow) <= 0 ? 'var(--red)' : ''}">${c.follow ? HA.fd(c.follow) : ''}</td><td class="num">${D.projects.filter(p => p.client === c.id).length || ''}</td></tr>`).join('')}</tbody></table>${C.length ? '' : '<p class="empty">No contacts match.</p>'}</div>`;
    } else {
      const L = D.leads, won = L.filter(l => l.stage === 'Project Confirmed'), lost = L.filter(l => l.stage === 'Not Proceeding'), open = L.filter(l => !['Project Confirmed', 'Not Proceeding'].includes(l.stage));
      const rate = won.length + lost.length ? Math.round(won.length / (won.length + lost.length) * 100) : 0;
      const src = {}; L.forEach(l => { const s = HA.contact(l.cid)?.source || 'Unknown'; src[s] = src[s] || [0, 0]; src[s][0]++; if (l.stage === 'Project Confirmed') src[s][1]++; });
      body = `<div class="kpis"><div class="kpi"><b>${L.length}</b><span>Leads in total</span></div><div class="kpi"><b>${open.length}</b><span>Open leads</span></div><div class="kpi hl"><b>${rate}%</b><span>Win rate</span><span style="display:block;font-size:12px">confirmed of closed leads</span></div><div class="kpi"><b>${HA.cr(open.reduce((a, l) => a + l.value, 0))}</b><span>Open pipeline value</span></div></div>
      <div class="grid g2"><div class="card"><h2>Leads by stage</h2>${HA.ch.bars(HA.LEAD_STAGES.map(s => [s, L.filter(l => l.stage === s).length]))}</div><div class="card"><h2>Leads by source</h2>${HA.ch.bars(Object.entries(src).sort((a, b) => b[1][0] - a[1][0]).map(([s, v]) => [s, v[0]]))}<p class="note">${Object.entries(src).filter(([, v]) => v[1]).map(([s, v]) => `${esc(s)}: ${v[1]} confirmed`).join(' · ') || 'No confirmed leads yet.'}</p></div></div>${HA.crmExtra ? HA.crmExtra(D) : ''}`;
    }
    return ph('CRM and clients', `${D.contacts.length} contacts · ${D.leads.filter(l => !['Project Confirmed', 'Not Proceeding'].includes(l.stage)).length} open leads`, `<button class="btn g" data-q="lead">${HA.icon('plus')}New lead</button><button class="btn" data-q="client">${HA.icon('plus')}Add client</button>`) +
      `<div class="tabs" role="tablist">${tabs.map(t => `<button role="tab" aria-selected="${u.tab === t[0]}" data-a="crmtab" data-id="${esc(t[0])}">${t[1]}</button>`).join('')}</div>${body}`;
  };
  HA.A.crmtab = el => { HA.ui.crm.tab = el.dataset.id; HA.render(); };
  HA.moveLead = (id, stage) => {
    const D = db(), l = D.leads.find(x => x.id === id); if (!l || l.stage === stage) return;
    l.stage = stage; l.notes.unshift({ d: HA.today(), t: 'Moved to ' + stage, by: D.me }); HA.contact(l.cid)?.history.unshift({ d: HA.today(), t: `Lead "${l.title}" moved to ${stage}`, by: D.me });
    HA.act('inquiry', `Lead ${l.title} moved to ${stage}`, l.pid);
    HA.save(); HA.render();
    if (stage === 'Project Confirmed' && !l.pid) HA.openPanel(`<h2>Project confirmed</h2><p>Create the project for <b style="font-weight:500">${esc(l.title)}</b> now? It gets its own workspace and is linked to ${esc(HA.cname(l.cid))}.</p><div class="row"><button class="btn" data-a="leadproj" data-id="${esc(l.id)}">Create project</button><button class="btn g" data-a="close">Later</button></div>`);
  };
  HA.A.leadproj = el => { const l = db().leads.find(x => x.id === el.dataset.id), c = HA.contact(l.cid); HA.F.project(null, { name: l.title, client: l.cid, cat: HA.CATS.includes(c?.ptype) ? c.ptype : 'Residential', fee: l.value, budget: c?.budget || 0, site: c?.loc || '', stage: 'Concept Development', lead: l.id, desc: c?.req || '' }); };
  HA.A.lead = el => {
    const D = db(), l = D.leads.find(x => x.id === el.dataset.id), c = HA.contact(l.cid);
    HA.openPanel(`<p class="muted" style="margin:0">Lead</p><h2>${esc(l.title)}</h2><div class="facts" style="margin:14px 0"><div><span>Contact</span><button class="lk" style="background:none;border:0;padding:0;text-decoration:underline" data-a="contact" data-id="${esc(c.id)}">${esc(c.name)}</button></div><div><span>Expected fee</span>${HA.cr(l.value)}</div><div><span>Assigned</span>${esc(HA.pname(l.owner))}</div><div><span>Created</span>${HA.fd(l.created)}</div><div><span>Source</span>${esc(c.source || '—')}</div><div><span>Follow-up</span>${c.follow ? HA.fdy(c.follow) : '—'}</div></div>
    <label style="display:grid;gap:4px;font-size:14px;color:var(--mute)">Stage<select id="lstage" style="min-height:42px;border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:0 10px" data-id="${esc(l.id)}">${HA.LEAD_STAGES.map(s => `<option${s === l.stage ? ' selected' : ''}>${s}</option>`).join('')}</select></label>
    ${HA.leadExtra ? HA.leadExtra(l, c) : ''}
    ${c.req ? `<div class="sec"><h3>Requirements</h3><p style="margin:0">${esc(c.req)}</p></div>` : ''}
    <div class="sec"><h3>Consultation notes</h3><div class="row"><input id="lnote" placeholder="Add a note" style="flex:1;min-height:42px;border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:0 10px" aria-label="New note"><button class="btn s" data-a="leadnote" data-id="${esc(l.id)}">Add</button></div><ul class="list" style="margin-top:8px">${l.notes.map(n => `<li><span>${esc(n.t)}</span><small>${HA.fd(n.d)} · ${esc(HA.first(n.by))}</small></li>`).join('') || '<li class="empty">No notes yet.</li>'}</ul></div>
    <div class="row sec">${l.pid ? `<a class="btn" href="#p-${esc(l.pid)}" data-a="close">Open project</a>` : `<button class="btn" data-a="leadproj" data-id="${esc(l.id)}">Create project</button>`}<button class="btn g" data-a="leadappt" data-id="${esc(l.id)}">Schedule follow-up meeting</button><button class="btn g" data-a="editlead" data-id="${esc(l.id)}">Edit</button></div>`, { drawer: 1 });
  };
  HA.A.leadnote = el => { const l = db().leads.find(x => x.id === el.dataset.id), v = HA.$('lnote').value.trim(); if (!v) return; l.notes.unshift({ d: HA.today(), t: v, by: db().me }); HA.contact(l.cid)?.history.unshift({ d: HA.today(), t: 'Note: ' + v, by: db().me }); HA.save(); HA.A.lead(el); };
  HA.A.leadappt = el => { const l = db().leads.find(x => x.id === el.dataset.id); HA.F.appt(null, { title: 'Follow-up: ' + l.title, type: 'Initial Client Consultation', cid: l.cid, pid: l.pid || '', who: [l.owner] }); };
  HA.A.editlead = el => HA.F.lead(db().leads.find(x => x.id === el.dataset.id));

  HA.A.contact = el => {
    const D = db(), c = HA.contact(el.dataset.id); if (!c) return;
    const P = D.projects.filter(p => p.client === c.id), docs = D.docs.filter(d => d.cid === c.id && HA.docVisible(d)), L = D.leads.filter(l => l.cid === c.id), A = D.appts.filter(a => a.cid === c.id).sort((a, b) => b.date.localeCompare(a.date));
    const f = (l, v) => v ? `<div><span>${l}</span>${v}</div>` : '';
    HA.openPanel(`<p class="muted" style="margin:0">${esc(c.cat)}</p><h2>${esc(c.name)}</h2>
    <div class="facts" style="margin:14px 0">${f('Email', esc(c.email))}${f('Phone', esc(c.phone))}${f('Address', esc(c.addr))}${f('Assigned architect', esc(HA.pname(c.owner)))}${f('Project type', esc(c.ptype))}${f('Location', esc(c.loc))}${f('Estimated budget', c.budget ? HA.cr(c.budget) : '')}${f('Preferred style', esc(c.style))}${f('Inquiry source', esc(c.source))}${f('Follow-up', c.follow ? `<span style="color:${HA.days(c.follow) <= 0 ? 'var(--red)' : ''}">${HA.fdy(c.follow)}</span>` : '')}</div>
    ${c.req ? `<div class="sec"><h3>Project requirements</h3><p style="margin:0">${esc(c.req)}</p></div>` : ''}${c.notes ? `<div class="sec"><h3>Notes</h3><p style="margin:0">${esc(c.notes)}</p></div>` : ''}
    <div class="row sec"><button class="btn" data-a="cproj" data-id="${esc(c.id)}">Create project</button><button class="btn g" data-a="cappt" data-id="${esc(c.id)}">Schedule meeting</button><button class="btn g" data-a="editcontact" data-id="${esc(c.id)}">Edit</button></div>
    <div class="sec"><h3>Associated projects</h3><ul class="list">${P.map(p => `<li><a href="#p-${esc(p.id)}" data-a="close">${esc(p.name)}</a><small>${esc(p.stage)}</small></li>`).join('') || '<li class="empty">None yet.</li>'}</ul></div>
    ${L.length ? `<div class="sec"><h3>Leads</h3><ul class="list">${L.map(l => `<li><button class="lk" data-a="lead" data-id="${esc(l.id)}">${esc(l.title)}</button><small>${esc(l.stage)}</small></li>`).join('')}</ul></div>` : ''}
    <div class="sec"><h3>Communication history</h3><div class="row"><select id="htype" aria-label="Interaction type" style="min-height:42px;border:1px solid var(--line);border-radius:8px;background:var(--bg)"><option>Call</option><option>Meeting</option><option>Email</option><option>WhatsApp</option><option>Note</option></select><input id="htext" placeholder="What was discussed" style="flex:1;min-height:42px;border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:0 10px" aria-label="Interaction details"><button class="btn s" data-a="hadd" data-id="${esc(c.id)}">Log</button></div>
    <div class="row" style="margin-top:8px"><label class="note" for="hfollow">Next follow-up</label><input type="date" id="hfollow" value="${esc(c.follow)}" style="min-height:38px;border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:0 8px"><button class="btn s g" data-a="hfollow" data-id="${esc(c.id)}">Set</button></div>
    <ul class="list" style="margin-top:8px">${[...c.history, ...A.map(a => ({ d: a.date, t: `${a.status === 'Completed' ? 'Met' : 'Meeting booked'}: ${a.title}`, by: a.who[0] }))].sort((a, b) => b.d.localeCompare(a.d)).map(h => `<li><span>${esc(h.t)}</span><small>${HA.fd(h.d)} · ${esc(HA.first(h.by))}</small></li>`).join('') || '<li class="empty">No interactions logged.</li>'}</ul></div>
    <div class="sec"><h3>Documents</h3><ul class="list">${docs.map(d => `<li><button class="lk" data-a="doc" data-id="${esc(d.id)}">${esc(d.name)}</button><small>${esc(d.rev)}</small></li>`).join('') || '<li class="empty">No documents.</li>'}</ul></div>`, { drawer: 1 });
  };
  HA.A.hadd = el => { const c = HA.contact(el.dataset.id), v = HA.$('htext').value.trim(); if (!v) return; c.history.unshift({ d: HA.today(), t: HA.$('htype').value + ': ' + v, by: db().me }); HA.save(); HA.A.contact(el); };
  HA.A.hfollow = el => { const c = HA.contact(el.dataset.id); c.follow = HA.$('hfollow').value; HA.save(); HA.render(); HA.A.contact(el); HA.toast('Follow-up set'); };
  HA.A.cproj = el => { const c = HA.contact(el.dataset.id); HA.F.project(null, { client: c.id, cat: HA.CATS.includes(c.ptype) ? c.ptype : 'Residential', site: c.loc, budget: c.budget, desc: c.req, team: [c.owner] }); };
  HA.A.cappt = el => HA.F.appt(null, { cid: el.dataset.id, title: 'Meeting with ' + HA.cname(el.dataset.id), type: 'Design Discussion', who: [db().me] });
  HA.A.editcontact = el => HA.F.client(HA.contact(el.dataset.id));

  // ---------- Project tracker ----------
  const card = p => { const pr = HA.progress(p), s = HA.state(p), ci = p.stages.indexOf(p.stage); return `<a class="pc" href="#p-${esc(p.id)}"><div class="th">${HA.sketch(p, 210)}<div class="tags"><span class="pill">${esc(p.cat)}</span>${HA.healthPill(p) || HA.statePill(s)}</div></div><div class="bd"><span class="code">${esc(p.code)}${p.real ? ' · Published' : ''}</span><h3 title="${esc(p.name)}">${esc(p.name)}</h3><div class="m">${esc(HA.cname(p.client))}${p.site ? ' · ' + esc(p.site) : ''}</div><div class="stg6" style="--n:${p.stages.length}" title="${esc(p.stage)}">${p.stages.map((x, i) => `<i class="${p.stage === 'Completed' || i < ci ? 'd' : i === ci ? 'c' : ''}"></i>`).join('')}</div><div class="foot"><span>${esc(p.stage)}${s === 'Completed' ? '' : ' · ' + pr + '%'}</span>${HA.avs(p.team.slice(0, 3))}</div></div></a>`; };
  HA.V.projects = () => {
    const D = db(), u = HA.ui.proj, q = u.q.toLowerCase();
    const P = D.projects.filter(p => (u.f === 'all' ? p.stage !== 'Archived' : HA.state(p) === u.f) && (u.cat === 'all' || p.cat === u.cat) && (!q || [p.name, p.code, p.site, HA.cname(p.client)].join(' ').toLowerCase().includes(q)));
    const views = [['grid', 'Portfolio'], ['table', 'Table'], ['kanban', 'Kanban'], ['timeline', 'Timeline'], ['calendar', 'Calendar']];
    const fl = [['all', 'All'], ['Active', 'Active'], ['Upcoming', 'Upcoming'], ['Completed', 'Completed'], ['On Hold', 'On hold'], ['Archived', 'Archived']];
    let body = '';
    if (!P.length) body = db().projects.length ? '<p class="empty">No projects match these filters.</p>' : `<div class="card siempty"><h2>No projects yet</h2><p>Projects appear here once the studio's project list is loaded, or as you create them. Each project then gets its own tasks, milestones, fees, drawings, site changes and site inspections.</p><div class="row"><button class="btn" data-a="newproj">${HA.icon('plus')}Create the first project</button></div></div>`;
    else if (u.view === 'grid') body = `<div class="pgrid pg2">${P.map((p, i) => HA.pcard ? HA.pcard(p, i) : card(p)).join('')}</div>`;
    else if (u.view === 'table') body = `<div class="card scroll" style="padding:6px 12px"><table class="stack"><thead><tr><th>ID</th><th>Project</th><th>Category</th><th>Client</th><th>Stage</th><th>Health</th><th class="num">Progress</th>${HA.can('finance') ? '<th class="num">Fee</th>' : ''}<th>Target</th><th>Priority</th></tr></thead><tbody>${P.map(p => `<tr class="click" data-a="goproj" data-id="${esc(p.id)}" tabindex="0"><td>${esc(p.code)}</td><td><b style="font-weight:500">${esc(p.name)}</b></td><td>${esc(p.cat)}</td><td>${esc(HA.cname(p.client))}</td><td>${esc(p.stage)}</td><td>${HA.healthPill(p)}</td><td class="num">${HA.progress(p)}%</td>${HA.can('finance') ? `<td class="num">${HA.cr(p.fee)}</td>` : ''}<td>${HA.fdy(p.end)}</td><td><span class="pill ${p.priority === 'Urgent' ? 'r' : p.priority === 'High' ? 'w' : ''}">${esc(p.priority)}</span></td></tr>`).join('')}</tbody></table></div>`;
    else if (u.view === 'kanban') { const cols = [...D.settings.defaultStages, 'On Hold']; body = `<div class="kan">${cols.map(s => { const L = P.filter(p => p.stage === s); return `<div class="kcol" data-drop="proj:${esc(s)}"><h3>${esc(s)} <small>${L.length}</small></h3>${L.map(p => `<div class="kc" draggable="true" data-drag="proj:${esc(p.id)}" data-a="goproj" data-id="${esc(p.id)}" tabindex="0"><b>${esc(p.name)}</b><span class="muted">${esc(HA.cname(p.client))}</span><div class="prog"><i style="width:${HA.progress(p)}%"></i></div><div class="row"><small>${esc(p.cat)}</small>${HA.avs(p.team.slice(0, 3))}</div></div>`).join('')}</div>`; }).join('')}</div><p class="note">Drag a project to another column to change its stage.</p>`; }
    else if (u.view === 'timeline') {
      const t = new Date(), a = new Date(t.getFullYear(), t.getMonth() - 6, 1), b = new Date(t.getFullYear(), t.getMonth() + 19, 1), span = b - a, pos = s => Math.max(0, Math.min(100, (HA.pd(s) - a) / span * 100));
      const mons = []; for (let d = new Date(a); d < b; d.setMonth(d.getMonth() + 1)) mons.push(new Date(d));
      const rows = P.filter(p => HA.pd(p.end) > a && HA.pd(p.start) < b).sort((x, y) => x.start.localeCompare(y.start));
      body = `<div class="gantt scroll"><div style="min-width:760px"><div class="gh"><div style="padding:6px 14px">Project</div><div class="gm" style="grid-template-columns:repeat(${mons.length},1fr)">${mons.map(m => `<span>${m.getMonth() % 3 === 0 ? m.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }) : ''}</span>`).join('')}</div></div>
      ${rows.map(p => { const l = pos(p.start), r = pos(p.end); return `<a class="gr" href="#p-${esc(p.id)}"><div class="n">${esc(p.name)}<div class="note">${esc(p.stage)}</div></div><div class="gt"><div class="b" style="left:${l}%;width:${Math.max(1, r - l)}%"><i style="width:${HA.progress(p)}%;${HA.state(p) === 'On Hold' ? 'background:var(--amber)' : ''}"></i></div>${D.milestones.filter(m => m.pid === p.id && !m.done).map(m => `<div class="ms" style="left:${pos(m.due)}%" title="${esc(m.name)} · ${esc(HA.fd(m.due))}"></div>`).join('')}<div class="now" style="left:${pos(HA.today())}%"></div></div></a>`; }).join('')}</div></div><div class="lg" style="margin-top:10px"><span><i style="background:var(--clay)"></i>Progress</span><span>◇ Open milestone</span><span><i style="background:var(--clay);width:2px"></i>Today</span></div>`;
    } else {
      const ev = []; P.forEach(p => { D.milestones.filter(m => m.pid === p.id).forEach(m => ev.push({ date: m.due, label: '◇ ' + m.name + ' · ' + p.name, ref: 'proj:' + p.id, done: m.done })); ev.push({ date: p.end, label: 'Target: ' + p.name, ref: 'proj:' + p.id }); if (HA.days(p.start) > -40) ev.push({ date: p.start, label: 'Start: ' + p.name, ref: 'proj:' + p.id }); });
      body = HA.monthGrid(ev, 'projcal');
    }
    return ph('Project tracker', `${P.length} of ${D.projects.length} projects`, `<button class="btn" data-q="project">${HA.icon('plus')}Create project</button>`) +
      `<div class="tools"><div class="seg" role="group" aria-label="View">${views.map(v => `<button data-a="pview" data-id="${esc(v[0])}" aria-pressed="${u.view === v[0]}">${v[1]}</button>`).join('')}</div>
      <div class="seg" role="group" aria-label="Status">${fl.map(v => `<button data-a="pfilter" data-id="${esc(v[0])}" aria-pressed="${u.f === v[0]}">${v[1]}</button>`).join('')}</div>
      <select id="pcat" aria-label="Category"><option value="all">All categories</option>${HA.CATS.map(c => `<option${u.cat === c ? ' selected' : ''}>${c}</option>`).join('')}</select><input type="search" id="pq" placeholder="Search projects" value="${esc(u.q)}" aria-label="Search projects"></div>${body}`;
  };
  HA.A.pview = el => { HA.ui.proj.view = el.dataset.id; HA.render(); };
  HA.A.pfilter = el => { HA.ui.proj.f = el.dataset.id; HA.render(); };
  HA.A.goproj = el => { location.hash = 'p-' + el.dataset.id; };
  HA.moveProj = (id, stage) => { const p = HA.proj(id); if (!p || p.stage === stage) return; if (!p.stages.includes(stage) && !HA.EXTRA_STATUS.includes(stage)) { HA.toast(`${p.name} does not use the ${stage} stage`); return; } p.stage = stage; HA.act('stage', `${p.name} moved to ${stage}`, p.id); HA.save(); HA.render(); };

  // month grid shared by calendar and project calendar
  HA.monthGrid = (events, key) => {
    const a = HA.ui.cal.anchor ? HA.pd(HA.ui.cal.anchor) : new Date(); const first = new Date(a.getFullYear(), a.getMonth(), 1), start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
    const days = []; for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); days.push(d); }
    const td = HA.today();
    return `<div class="row" style="justify-content:space-between;margin-bottom:10px"><h2 style="font-size:20px">${first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</h2><div class="row"><button class="btn g s" data-a="calnav" data-id="-1" aria-label="Previous month">‹</button><button class="btn g s" data-a="calnav" data-id="0">Today</button><button class="btn g s" data-a="calnav" data-id="1" aria-label="Next month">›</button></div></div>
    <div class="cal">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<div class="dh">${d}</div>`).join('')}${days.map(d => { const k = HA.iso(d), E = events.filter(e => e.date === k); return `<div class="day ${d.getMonth() !== first.getMonth() ? 'out' : ''} ${k === td ? 'today' : ''}" ${key === 'appts' ? `data-a="newappt" data-id="${esc(k)}" data-n="${esc(E.length)}"` : ''}><span class="dn">${d.getDate()}</span>${E.slice(0, 4).map(e => `<button class="ev ${e.done ? 'done' : ''}" style="${e.color ? 'border-left-color:' + e.color : ''}" data-a="openref" data-ref="${esc(e.ref)}" title="${esc(e.label)}">${esc(e.label)}</button>`).join('')}${E.length > 4 ? `<span class="note">+${E.length - 4} more</span>` : ''}</div>`; }).join('')}</div>`;
  };
  HA.A.calnav = el => { const v = +el.dataset.id, a = HA.ui.cal.anchor ? HA.pd(HA.ui.cal.anchor) : new Date(); if (!v) HA.ui.cal.anchor = ''; else { const step = HA.ui.cal.view === 'week' && location.hash === '#calendar' ? 7 : HA.ui.cal.view === 'day' && location.hash === '#calendar' ? 1 : 0; if (step) { a.setDate(a.getDate() + v * step); } else { a.setDate(1); a.setMonth(a.getMonth() + v); } HA.ui.cal.anchor = HA.iso(a); } HA.render(); };

  // ---------- project workspace ----------
  const WTABS = [['overview', 'Overview'], ['call', 'Client call'], ['client', 'Client'], ['design', 'Design development'], ['tasks', 'Tasks'], ['milestones', 'Milestones'], ['team', 'Team'], ['appts', 'Appointments'], ['visits', 'Site visits'], ['site', 'Site Intelligence'], ['checks', 'Site checkpoints'], ['changes', 'Site changes'], ['drawreg', 'Drawing register'], ['cons', 'Consultants'], ['registers', 'Registers'], ['chat', 'Project chat'], ['wa', 'WhatsApp'], ['docs', 'Documents'], ['fees', 'Fee schedule', 'finance'], ['finance', 'Financials', 'finance'], ['activity', 'Activity']];
  HA.V.project = id => {
    const D = db(), p = HA.proj(id); if (!p) return ph('Project not found', '<a href="#projects">Back to the tracker</a>');
    const tab = HA.ui.ws[id] || 'overview', c = HA.contact(p.client), pr = HA.progress(p), fin = HA.projFin(p);
    const T = D.tasks.filter(t => t.pid === id && !t.archived), M = D.milestones.filter(m => m.pid === id).sort((a, b) => a.due.localeCompare(b.due));
    const ci = p.stages.indexOf(p.stage);
    const st = `<div class="stepper">${p.stages.map((s, i) => `<div class="${p.stage === 'Completed' || i < ci ? 'd' : i === ci ? 'c' : ''}">${esc(s)}</div>`).join('')}</div>`;
    let body = '';
    const taskRow = t => `<div class="chk ${t.status === 'Done' ? 'done' : ''}"><input type="checkbox" data-a="tdone" data-id="${esc(t.id)}" ${t.status === 'Done' ? 'checked' : ''} aria-label="Mark ${esc(t.title)} done"><span style="flex:1"><button class="lk" style="background:none;border:0;padding:0;text-align:left" data-a="task" data-id="${esc(t.id)}">${esc(t.title)}</button><span class="note"> · ${esc(t.cat)}</span></span>${HA.av(t.who)}<small style="color:${HA.overdue(t) ? 'var(--red)' : 'var(--mute)'};min-width:64px;text-align:right">${HA.fd(t.due)}</small></div>`;
    if (tab === 'overview') {
      const nextM = M.filter(m => !m.done)[0];
      body = `<div class="grid g2"><div><h3 style="font-size:16px;margin-bottom:6px">About the project</h3><p style="margin-top:0;font-size:17px;line-height:1.6">${esc(p.desc) || '<span class="muted">No description yet.</span>'}</p>${p.real && HA.mode !== 'live' ? '<p class="note">Published portfolio project. Description, site and areas from haarshaarchitects.com; fees and team here are demo values.</p>' : ''}${D.activity.some(a => a.pid === id) ? `<div class="card" style="margin-top:22px"><h2>Recent activity</h2>${HA.feed(D.activity.filter(a => a.pid === id).slice(0, 5))}</div>` : ''}</div>
      <div class="grid" style="gap:14px"><div class="facts"><div><span>Project ID</span>${esc(p.code)}</div><div><span>Category</span>${esc(p.cat)}</div><div><span>Client</span>${esc(c?.name)}</div><div><span>Site</span>${esc(p.site) || '—'}</div><div><span>Site area</span>${p.siteArea ? HA.num(p.siteArea) + ' sq ft' : '—'}</div><div><span>Built-up area</span>${p.bua ? HA.num(p.bua) + ' sq ft' : '—'}</div>${HA.can('finance') ? `<div><span>Project budget</span>${p.budget ? HA.cr(p.budget) : '—'}</div><div><span>Professional fee</span>${HA.cr(p.fee)}</div>` : ''}<div><span>Start</span>${HA.fdy(p.start)}</div><div><span>Target completion</span>${HA.fdy(p.end)}</div><div><span>Principal</span>${esc(HA.pname(p.principal))}</div><div><span>Priority</span>${esc(p.priority)}</div></div>
      ${(() => { const h = HA.health(p); return h.lvl < 0 && !h.reasons.length ? '' : `<div class="card hbox h${h.lvl}"><h2>Health: ${h.s} ${h.appr.length ? `<a href="#actions">${h.appr.length} approval${h.appr.length > 1 ? 's' : ''} waiting</a>` : ''}</h2>${h.reasons.length ? `<ul class="list">${h.reasons.map(r => `<li><span>${esc(r)}</span></li>`).join('')}</ul>` : '<p class="note" style="margin:0">No late milestones, no overdue fees, nothing waiting on you or the client.</p>'}</div>`; })()}<div class="card"><h2>Progress ${pr}%</h2><div class="prog" style="height:10px"><i style="width:${pr}%"></i></div><p class="note" style="margin-bottom:0">${T.length ? `${T.filter(t => t.status === 'Done').length} of ${T.length} tasks done. Completing tasks moves this bar.` : 'No tasks yet, so progress follows the stage.'}</p>${nextM ? `<p style="margin:10px 0 0">Next milestone: <b style="font-weight:500">${esc(nextM.name)}</b> · ${HA.fd(nextM.due)}</p>` : ''}</div>
      <div class="row"><button class="btn" data-a="wtask" data-id="${esc(id)}">${HA.icon('plus')}Task</button><button class="btn g" data-a="wappt" data-id="${esc(id)}">Meeting</button><button class="btn g" data-a="wvisit" data-id="${esc(id)}">Site visit</button><button class="btn g" data-a="wdoc" data-id="${esc(id)}">Upload</button></div></div></div>
      `;
      body += HA.gallery ? HA.gallery(p) : '';
    } else if (tab === 'client') {
      body = c ? `<div class="grid g2"><div class="card"><h2>${esc(c.name)} <button data-a="contact" data-id="${esc(c.id)}">Full profile</button></h2><div class="facts"><div><span>Category</span>${esc(c.cat)}</div><div><span>Email</span>${esc(c.email) || '—'}</div><div><span>Phone</span>${esc(c.phone) || '—'}</div><div><span>Address</span>${esc(c.addr) || '—'}</div><div><span>Preferred style</span>${esc(c.style) || '—'}</div><div><span>Assigned architect</span>${esc(HA.pname(c.owner))}</div></div>${c.req ? `<p>${esc(c.req)}</p>` : ''}</div>
      <div class="card"><h2>Communication history</h2><ul class="list">${c.history.slice(0, 10).map(h => `<li><span>${esc(h.t)}</span><small>${HA.fd(h.d)}</small></li>`).join('') || '<li class="empty">None logged.</li>'}</ul></div></div>` : '<p class="empty">No client linked.</p>';
    } else if (tab === 'design') {
      const dd = D.docs.filter(d => d.pid === id && /Plans|Elevations|Sections|Renders|Architectural|Interior|Structural/.test(d.cat) && HA.docVisible(d));
      body = `<div class="grid g2"><div class="card"><h2>Stages <button data-a="stagesedit" data-id="${esc(id)}">Customise stages</button></h2><ul class="list">${p.stages.map((s, i) => `<li><span>${p.stage === 'Completed' || i < ci ? '✓ ' : i === ci ? '● ' : '○ '}${esc(s)}</span>${i !== ci ? `<button class="btn s g" data-a="setstage" data-id="${esc(id)}" data-s="${esc(s)}">Set current</button>` : '<small>Current</small>'}</li>`).join('')}</ul>
      <div class="row" style="margin-top:12px"><button class="btn" data-a="approve" data-id="${esc(id)}">Record client approval</button><button class="btn g" data-a="setstage" data-id="${esc(id)}" data-s="On Hold">Put on hold</button></div><p class="note">Recording an approval logs it and moves the project to the next stage.</p></div>
      <div class="card"><h2>Design deliverables</h2><ul class="list">${dd.map(d => `<li><button class="lk" data-a="doc" data-id="${esc(d.id)}">${esc(d.name)}</button><small>${esc(d.cat)} · ${esc(d.rev)}</small></li>`).join('') || '<li class="empty">No drawings yet.</li>'}</ul><h2 style="margin-top:18px">Approvals</h2><ul class="list">${D.activity.filter(a => a.pid === id && a.type === 'approval').map(a => `<li><span>${esc(a.t)}</span><small>${HA.fd(a.d.slice(0, 10))}</small></li>`).join('') || '<li class="empty">None recorded.</li>'}</ul></div></div>`;
    } else if (tab === 'tasks') {
      body = `<div class="card"><h2>Tasks <button data-a="wtask" data-id="${esc(id)}">+ Add task</button></h2>${T.length ? ['To do', 'In progress', 'In review', 'Done'].map(s => { const L = T.filter(t => t.status === s); return L.length ? `<h3 style="font-size:14px;color:var(--mute);margin:12px 0 4px">${s} · ${L.length}</h3>${L.map(taskRow).join('')}` : ''; }).join('') : '<p class="empty">No tasks yet.</p>'}</div>`;
    } else if (tab === 'milestones') {
      body = `<div class="card"><h2>Milestones <button data-a="wms" data-id="${esc(id)}">+ Add milestone</button></h2>${M.map(m => { const mt = T.filter(t => t.mid === m.id), dn = mt.filter(t => t.status === 'Done').length; return `<div class="chk ${m.done ? 'done' : ''}" style="align-items:flex-start"><input type="checkbox" data-a="msdone" data-id="${esc(m.id)}" ${m.done ? 'checked' : ''} aria-label="Mark milestone done"><div style="flex:1"><span><button class="lk" style="background:none;border:0;padding:0" data-a="editms" data-id="${esc(m.id)}">${esc(m.name)}</button></span><div class="note">${mt.length ? `${dn} of ${mt.length} tasks done` : 'No tasks linked'} · <button class="lk" style="background:none;border:0;padding:0;color:var(--clay)" data-a="mstask" data-id="${esc(m.id)}">assign a task</button></div>${mt.length ? `<div class="prog" style="margin-top:6px;max-width:300px"><i style="width:${dn / mt.length * 100}%"></i></div>` : ''}</div><small style="color:${!m.done && HA.days(m.due) < 0 ? 'var(--red)' : 'var(--mute)'}">${HA.fdy(m.due)}</small></div>`; }).join('') || '<p class="empty">No milestones yet.</p>'}</div>`;
    } else if (tab === 'team') {
      body = `${HA.leadCard ? `<div style="margin-bottom:18px">${HA.safe('lead card', () => HA.leadCard(p), '')}</div>` : ''}<div class="grid g2"><div class="card"><h2>Design team <button data-a="editproj" data-id="${esc(id)}">Edit team</button></h2><ul class="list"><li><span>${HA.av(p.principal)} ${esc(HA.pname(p.principal))}</span><small>Principal architect</small></li>${p.team.filter(x => x !== p.principal).map(m => `<li><span>${HA.av(m)} ${esc(HA.pname(m))}</span><small>${esc(HA.person(m)?.role)} · ${T.filter(t => t.who === m && t.status !== 'Done').length} open tasks</small></li>`).join('')}</ul></div>
      <div class="card"><h2>Consultants</h2><ul class="list">${p.consultants.map(x => `<li><span>${esc(x)}</span></li>`).join('') || '<li class="empty">None added.</li>'}</ul></div></div>`;
    } else if (tab === 'appts') {
      const A = D.appts.filter(a => a.pid === id).sort((a, b) => b.date.localeCompare(a.date));
      body = `<div class="card"><h2>Appointments <button data-a="wappt" data-id="${esc(id)}">+ Schedule</button></h2><ul class="list">${A.map(a => `<li><button class="lk" data-a="appt" data-id="${esc(a.id)}">${esc(a.title)} <small>· ${esc(a.type)}</small></button><small>${HA.fdy(a.date)} ${esc(a.time)} · ${esc(a.status)}</small></li>`).join('') || '<li class="empty">No appointments.</li>'}</ul></div>`;
    } else if (tab === 'visits') {
      const V = D.visits.filter(v => v.pid === id).sort((a, b) => b.date.localeCompare(a.date));
      body = `<div class="card"><h2>Site visits <button data-a="wvisit" data-id="${esc(id)}">+ Plan visit</button></h2><ul class="list">${V.map(v => `<li style="display:grid;grid-template-columns:1fr auto;gap:6px 12px"><span><button class="lk" data-a="visit" data-id="${esc(v.id)}">${esc(v.purpose)}</button><div class="note">${esc(HA.pname(v.who))}${v.notes ? ' · ' + esc(v.notes) : ''}</div></span><span style="text-align:right"><small>${HA.fdy(v.date)}</small><br>${v.status === 'Completed' ? '<span class="pill ok">Completed</span>' : `<button class="btn s g" data-a="visitdone" data-id="${esc(v.id)}">Mark completed</button>`}</span></li>`).join('') || '<li class="empty">No site visits.</li>'}</ul><p class="note">Completing a visit adds it to the project activity.</p></div>`;
    } else if (tab === 'docs') {
      body = HA.docTable(D.docs.filter(d => d.pid === id), `<button class="btn" data-a="wdoc" data-id="${esc(id)}">${HA.icon('plus')}Upload</button>`);
    } else if (tab === 'finance' && HA.can('finance')) {
      const invs = D.invoices.filter(i => i.pid === id), ex = D.expenses.filter(e => e.pid === id).sort((a, b) => b.date.localeCompare(a.date));
      body = `<div class="kpis"><div class="kpi"><b>${HA.cr(fin.fee)}</b><span>Agreed fee</span></div><div class="kpi"><b>${HA.cr(fin.invoiced)}</b><span>Invoiced</span><span style="display:block;font-size:12px">excl. GST</span></div><div class="kpi"><b>${HA.cr(fin.received)}</b><span>Received</span><span style="display:block;font-size:12px">excl. GST</span></div><div class="kpi hl"><b>${HA.cr(fin.outstanding)}</b><span>Outstanding</span><span style="display:block;font-size:12px">incl. GST</span></div><div class="kpi"><b>${HA.cr(fin.expenses)}</b><span>Project expenses</span><span style="display:block;font-size:12px">${HA.cr(fin.consult)} consultants</span></div><div class="kpi ${fin.profit < 0 ? 'hl' : ''}"><b>${HA.cr(fin.profit)}</b><span>Net so far</span><span style="display:block;font-size:12px">received minus expenses</span></div></div>
      <div class="card" style="margin-bottom:18px"><div class="mbar"><i style="width:${fin.fee ? fin.received / fin.fee * 100 : 0}%;background:var(--sage)"></i><i style="width:${fin.fee ? Math.max(0, fin.invoiced - fin.received) / fin.fee * 100 : 0}%;background:var(--clay)"></i></div><div class="lg" style="margin-top:8px"><span><i style="background:var(--sage)"></i>Received</span><span><i style="background:var(--clay)"></i>Invoiced, unpaid</span><span><i style="background:var(--stone)"></i>Still to invoice ${HA.cr(fin.toInvoice)}</span></div></div>
      <div class="grid g2"><div class="card"><h2>Payment milestones <button data-a="winv" data-id="${esc(id)}">+ Invoice</button></h2>${HA.invTable(invs)}</div><div class="card"><h2>Expenses <button data-a="wexp" data-id="${esc(id)}">+ Expense</button></h2><ul class="list">${ex.map(e => `<li><button class="lk" data-a="exp" data-id="${esc(e.id)}">${esc(e.cat)}<small> · ${esc(e.note)}</small></button><small>${HA.inr(e.amt)} · ${HA.fd(e.date)}</small></li>`).join('') || '<li class="empty">No expenses.</li>'}</ul></div></div>`;
    } else if (HA.WS && HA.own(HA.WS, tab) && (tab !== 'fees' || HA.can('finance'))) {
      body = HA.safe('project tab ' + tab, () => HA.own(HA.WS, tab)(p));
    } else {
      body = `<div class="card">${HA.feed(D.activity.filter(a => a.pid === id))}</div>`;
    }
    return `<a href="#projects" class="note" style="text-decoration:none">← Project tracker</a><div class="whero"><div><p class="note" style="margin:0">${esc(p.code)} · ${esc(p.cat)}${p.real ? ' · Published portfolio' : HA.mode === 'live' ? '' : ' · Demo record'}</p><h1>${esc(p.name)}</h1><div class="row">${HA.statePill(HA.state(p))}${HA.healthPill(p)}<span class="muted">${esc(c?.name || '')}${p.site ? ' · ' + esc(p.site) : ''}</span></div><div class="row" style="margin-top:16px"><button class="btn g" data-a="editproj" data-id="${esc(id)}">Edit project</button><button class="btn g" data-a="wtask" data-id="${esc(id)}">${HA.icon('plus')}Task</button></div></div><div class="img">${HA.photos && HA.photos(p.id).length ? HA.img(HA.photos(p.id)[0].f, p.name, 1) + `<button class="hgal" data-a="lightbox" data-id="${esc(p.id)}" data-i="0">View ${HA.photos(p.id).length} photographs</button>` : HA.sketch(p, 200)}</div></div>${st}
    <div class="tabs scroll" role="tablist" style="flex-wrap:nowrap">${WTABS.filter(t => !t[2] || HA.can(t[2])).map(t => `<button role="tab" aria-selected="${tab === t[0]}" data-a="wtab" data-id="${esc(t[0])}" data-p="${esc(id)}">${t[1]}</button>`).join('')}</div>${body}`;
  };
  HA.A.newproj = () => HA.F.project();
  HA.A.wtab = el => { HA.ui.ws[el.dataset.p] = el.dataset.id; HA.render(); };
  HA.A.editproj = el => HA.F.project(HA.proj(el.dataset.id));
  HA.A.wtask = el => HA.F.task(null, { pid: el.dataset.id, who: HA.proj(el.dataset.id).team[0] || db().me });
  HA.A.wappt = el => { const p = HA.proj(el.dataset.id); HA.F.appt(null, { pid: p.id, cid: p.client, title: '', type: 'Design Discussion', who: p.team.slice(0, 2), loc: p.site }); };
  HA.A.wvisit = el => HA.F.visit(null, el.dataset.id);
  HA.A.wdoc = el => HA.F.doc({ pid: el.dataset.id });
  HA.A.wms = el => HA.F.milestone(null, el.dataset.id);
  HA.A.editms = el => HA.F.milestone(db().milestones.find(m => m.id === el.dataset.id));
  HA.A.mstask = el => { const m = db().milestones.find(x => x.id === el.dataset.id); HA.F.task(null, { pid: m.pid, mid: m.id, due: m.due, who: HA.proj(m.pid).team[0] }); };
  HA.A.msdone = el => { const m = db().milestones.find(x => x.id === el.dataset.id); m.done = el.checked; if (m.done) HA.act('milestone', 'Milestone reached: ' + m.name, m.pid); HA.save(); HA.render(); };
  HA.A.winv = el => HA.F.invoice(null, { pid: el.dataset.id, cat: HA.proj(el.dataset.id).incomeCat });
  HA.A.wexp = el => HA.F.expense(null, { pid: el.dataset.id });
  HA.A.visit = el => HA.F.visit(db().visits.find(v => v.id === el.dataset.id));
  HA.A.visitdone = el => { const v = db().visits.find(x => x.id === el.dataset.id); v.status = 'Completed'; HA.act('visit', 'Site visit completed: ' + v.purpose, v.pid); HA.save(); HA.render(); HA.toast('Site visit marked completed'); };
  HA.A.setstage = el => HA.moveProj(el.dataset.id, el.dataset.s);
  HA.A.approve = el => { const p = HA.proj(el.dataset.id), i = p.stages.indexOf(p.stage); HA.act('approval', `${HA.cname(p.client)} approved ${p.stage.toLowerCase()} for ${p.name}`, p.id); HA.contact(p.client)?.history.unshift({ d: HA.today(), t: 'Approved: ' + p.stage, by: db().me }); if (i >= 0 && i < p.stages.length - 1) p.stage = p.stages[i + 1]; HA.save(); HA.render(); HA.toast('Approval recorded. Now at ' + p.stage); };
  HA.A.stagesedit = el => { const p = HA.proj(el.dataset.id); HA.form('Stages for ' + p.name, [{ k: 'stages', l: 'Stages this project goes through', t: 'checks', o: db().settings.defaultStages }], { stages: p.stages }, o => { if (o.stages.length < 2) { HA.$('ferr').textContent = 'Pick at least two stages.'; return false; } p.stages = db().settings.defaultStages.filter(s => o.stages.includes(s)); if (!p.stages.includes(p.stage) && !HA.EXTRA_STATUS.includes(p.stage)) p.stage = p.stages[0]; }); };
  HA.A.tdone = el => { const t = db().tasks.find(x => x.id === el.dataset.id); const was = t.status; t.status = el.checked ? 'Done' : 'To do'; if (was !== 'Done' && t.status === 'Done') HA.act('task', 'Task completed: ' + t.title, t.pid); HA.save(); HA.render(); };

  // ---------- shared drawers ----------
  HA.A.task = el => {
    const D = db(), t = D.tasks.find(x => x.id === el.dataset.id); if (!t) return;
    HA.openPanel(`<p class="muted" style="margin:0">${esc(t.cat)}${t.pid ? ' · <a href="#p-' + t.pid + '" data-a="close">' + esc(HA.prname(t.pid)) + '</a>' : ' · Studio task'}</p><h2>${esc(t.title)}</h2>
    <div class="facts" style="margin:14px 0"><div><span>Assigned</span>${esc(HA.pname(t.who))}</div><div><span>Due</span><span style="color:${HA.overdue(t) ? 'var(--red)' : ''}">${HA.fdy(t.due)}</span></div><div><span>Priority</span>${esc(HA.priLabel(t.pri))}</div><div><span>Milestone</span>${esc(D.milestones.find(m => m.id === t.mid)?.name || '—')}</div></div>
    <div class="seg" role="group" aria-label="Status">${HA.TASK_STATUS.map(s => `<button data-a="tstat" data-id="${esc(t.id)}" data-s="${esc(s)}" aria-pressed="${t.status === s}">${s}</button>`).join('')}</div>
    ${t.desc ? `<p>${esc(t.desc)}</p>` : ''}
    <div class="sec"><h3>Subtasks</h3>${t.subs.map((s, i) => `<label class="chk ${s.done ? 'done' : ''}"><input type="checkbox" data-a="tsub" data-id="${esc(t.id)}" data-i="${esc(i)}" ${s.done ? 'checked' : ''}><span>${esc(s.t)}</span></label>`).join('')}<div class="row" style="margin-top:6px"><input id="tsubn" placeholder="Add a subtask" style="flex:1;min-height:40px;border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:0 10px" aria-label="New subtask"><button class="btn s" data-a="tsubadd" data-id="${esc(t.id)}">Add</button></div></div>
    <div class="sec"><h3>Comments</h3><ul class="list">${t.comments.map(c => `<li><span>${esc(c.t)}</span><small>${esc(HA.first(c.by))} · ${HA.fd(c.d)}</small></li>`).join('') || '<li class="empty">No comments.</li>'}</ul><div class="row" style="margin-top:6px"><input id="tcom" placeholder="Write a comment" style="flex:1;min-height:40px;border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:0 10px" aria-label="New comment"><button class="btn s" data-a="tcomadd" data-id="${esc(t.id)}">Post</button></div></div>
    <div class="row sec"><button class="btn g" data-a="edittask" data-id="${esc(t.id)}">Edit</button><button class="btn g" data-a="tarch" data-id="${esc(t.id)}">${t.archived ? 'Restore' : 'Archive'}</button></div>`, { drawer: 1 });
  };
  HA.A.tstat = el => { const t = db().tasks.find(x => x.id === el.dataset.id), was = t.status; t.status = el.dataset.s; if (was !== 'Done' && t.status === 'Done') HA.act('task', 'Task completed: ' + t.title, t.pid); HA.save(); HA.render(); HA.A.task(el); };
  HA.A.tsub = el => { const t = db().tasks.find(x => x.id === el.dataset.id); t.subs[+el.dataset.i].done = el.checked; HA.save(); HA.A.task(el); };
  HA.A.tsubadd = el => { const t = db().tasks.find(x => x.id === el.dataset.id), v = HA.$('tsubn').value.trim(); if (!v) return; t.subs.push({ t: v, done: false }); HA.save(); HA.A.task(el); };
  HA.A.tcomadd = el => { const t = db().tasks.find(x => x.id === el.dataset.id), v = HA.$('tcom').value.trim(); if (!v) return; t.comments.push({ by: db().me, t: v, d: HA.today() }); HA.save(); HA.A.task(el); };
  HA.A.edittask = el => HA.F.task(db().tasks.find(x => x.id === el.dataset.id));
  HA.A.tarch = el => { const t = db().tasks.find(x => x.id === el.dataset.id); t.archived = !t.archived; HA.save(); HA.close(); HA.render(); };

  HA.A.appt = el => {
    const D = db(), a = D.appts.find(x => x.id === el.dataset.id); if (!a) return;
    HA.openPanel(`<p class="muted" style="margin:0">${esc(a.type)}</p><h2>${esc(a.title)}</h2><div class="facts" style="margin:14px 0"><div><span>When</span>${HA.fdy(a.date)} · ${esc(a.time)} (${esc(a.dur)} min)</div><div><span>Where</span>${esc(a.loc) || '—'}</div><div><span>Project</span>${a.pid ? `<a href="#p-${esc(a.pid)}" data-a="close">${esc(HA.prname(a.pid))}</a>` : '—'}</div><div><span>Client</span>${a.cid ? esc(HA.cname(a.cid)) : '—'}</div><div><span>Reminder</span>${esc(a.remind)}</div><div><span>Status</span>${esc(a.status)}</div></div>
    ${a.notes ? `<p>${esc(a.notes)}</p>` : ''}<div class="sec"><h3>Attendance</h3>${a.who.map(w => `<label class="chk"><input type="checkbox" data-a="attend" data-id="${esc(a.id)}" data-u="${esc(w)}" ${a.attended.includes(w) ? 'checked' : ''}><span>${esc(HA.pname(w))}</span></label>`).join('')}</div>
    <div class="row sec">${a.status === 'Scheduled' ? `<button class="btn" data-a="apptdone" data-id="${esc(a.id)}">Mark completed</button>` : ''}<button class="btn g" data-a="editappt" data-id="${esc(a.id)}">Edit or reschedule</button></div>`, { drawer: 1 });
  };
  HA.A.attend = el => { const a = db().appts.find(x => x.id === el.dataset.id); a.attended = el.checked ? [...new Set([...a.attended, el.dataset.u])] : a.attended.filter(x => x !== el.dataset.u); HA.save(); };
  HA.A.apptdone = el => { const a = db().appts.find(x => x.id === el.dataset.id); a.status = 'Completed'; if (!a.attended.length) a.attended = a.who.slice(); HA.act('meeting', 'Meeting completed: ' + a.title, a.pid); if (a.cid) HA.contact(a.cid)?.history.unshift({ d: a.date, t: 'Met: ' + a.title, by: db().me }); if (a.type === 'Site Visit') { const v = db().visits.find(v => v.pid === a.pid && v.date === a.date && v.status === 'Planned'); if (v) { v.status = 'Completed'; HA.act('visit', 'Site visit completed: ' + v.purpose, v.pid); } } HA.save(); HA.render(); HA.A.appt(el); };
  HA.A.editappt = el => HA.F.appt(db().appts.find(x => x.id === el.dataset.id));
  HA.A.newappt = el => {
    if (!el.dataset.id) return;
    // on a phone the month view shows appointments as thin bars: a tap on a day that has some opens that day's list instead of a new appointment
    if (+el.dataset.n && matchMedia('(max-width:760px)').matches && location.hash === '#calendar') { HA.ui.cal.view = 'day'; HA.ui.cal.anchor = el.dataset.id; HA.render(); return; }
    HA.F.appt(null, { date: el.dataset.id, who: [db().me] });
  };
  HA.A.openref = el => {
    const [k, id] = el.dataset.ref.split(':');
    if (k === 'proj') { HA.close(); location.hash = 'p-' + id; }
    else HA.A[{ appt: 'appt', task: 'task', inv: 'inv', contact: 'contact', doc: 'doc', ct: 'ctedit' }[k]]?.({ dataset: { id } });
  };
})();
