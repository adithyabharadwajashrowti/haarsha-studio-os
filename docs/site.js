// Site Intelligence module inside Studio OS projects.
// Lives as a tab on every project (same project ids, same people, same database): rooms and workflows, guided
// inspections, AI findings with human review, evidence, before-and-after, drawings, materials and reports.
// Feeds the Action Centre, notifications, the project overview and the assistant.
(function () {
  const db = HA.db, esc = HA.esc, SI = HA.SI;
  const PM = ['Principal Architect', 'Studio Administrator', 'Senior Architect', 'Project Architect'];
  const DESIGN = PM.concat(['Junior Architect', 'Interior Designer', 'Drafting Team']);
  const canRun = () => PM.includes(HA.tier(HA.me().role));
  const canDraw = () => DESIGN.includes(HA.tier(HA.me().role));
  const live = () => HA.mode === 'live';
  const ui = pid => { HA.ui.si = HA.ui.si || {}; return HA.ui.si[pid] = HA.ui.si[pid] || { sub: 'ov', rv: 'pending', st: 'all', room: 'all', insp: 'all', evRoom: 'all', ba: '' }; };
  const P = pid => ({ rooms: db().sirooms.filter(r => r.pid === pid).sort((a, b) => (a.floor || '').localeCompare(b.floor || '') || a.k - b.k), tasks: db().sitasks.filter(t => t.pid === pid), insps: db().siinsp.filter(i => i.pid === pid).sort((a, b) => b.date.localeCompare(a.date)), evs: db().sievid.filter(e => e.pid === pid && !e.discarded), finds: db().sifind.filter(f => f.pid === pid), draws: db().sidraw.filter(d => d.pid === pid), mats: db().simat.filter(m => m.pid === pid) });
  const room = id => db().sirooms.find(r => r.id === id);
  const task = id => db().sitasks.find(t => t.id === id);
  const insp = id => db().siinsp.find(i => i.id === id);
  const evid = id => db().sievid.find(e => e.id === id);
  const find = id => db().sifind.find(f => f.id === id);
  const rname = id => room(id)?.name || 'Whole site';
  const pill = s => `<span class="pill ${SI.STPILL[s] || ''}" data-s="${esc(s)}">${esc(s)}</span>`;
  const now = () => { const d = new Date(); return SI.iso(d) + 'T' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const empty = t => `<p class="empty">${t}</p>`;
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const nid = p => HA.nid(p);
  const isSample = x => !!x?.sample;
  const DONE_INSP = ['Submitted', 'Analysing', 'Analysed', 'Reviewed'];
  const lastDone = pid => P(pid).insps.find(i => DONE_INSP.includes(i.status));
  const nextInsp = pid => P(pid).insps.filter(i => !DONE_INSP.includes(i.status)).sort((a, b) => a.date.localeCompare(b.date))[0];
  const reviewState = f => f.review?.state || 'pending';
  const effStatus = f => (reviewState(f) === 'approved' || reviewState(f) === 'corrected') ? (f.review.status || f.status) : f.status;

  // evidence thumbnails: images are filled in after render (signed links for private files)
  const frameAt = (e, t) => { if (!e) return ''; if (e.kind === 'photo' || !e.frames?.length) return e.thumb || e.path; let best = e.frames[0]; e.frames.forEach(f => { if (Math.abs(f.t - (t || 0)) < Math.abs(best.t - (t || 0))) best = f; }); return best.path; };
  const thumb = (id, t, big) => { const e = evid(id); if (!e) return ''; return `<button class="sithumb ${big ? 'big' : ''}" data-a="siev" data-id="${esc(e.id)}" data-t="${esc(t || 0)}" title="${esc(rname(e.room))} · ${esc(HA.fd(e.at))}"><img data-sipath="${esc(frameAt(e, t))}" alt="${esc(rname(e.room))} evidence">${e.kind === 'video' ? `<span class="sit">▶ ${Math.round(t || 0)}s</span>` : ''}${e.q && e.q.ok === false ? '<span class="sibad">Low quality</span>' : ''}</button>`; };
  new MutationObserver(m => { if (m.some(x => x.addedNodes.length)) SI.hydrate(); }).observe(document.body, { childList: true, subtree: true });

  // ---------- the project tab ----------
  const SUBS = [['ov', 'Overview'], ['rooms', 'Rooms'], ['work', 'Workflow'], ['insp', 'Inspections'], ['find', 'AI findings'], ['ev', 'Evidence'], ['draw', 'Drawings'], ['mat', 'Materials'], ['rep', 'Reports']];
  const siteTab = p => {
    const u = ui(p.id), X = P(p.id);
    const pend = X.finds.filter(f => reviewState(f) === 'pending').length;
    const nav = `<div class="sinav" role="tablist" aria-label="Site Intelligence">${SUBS.map(([k, l]) => `<button role="tab" aria-selected="${u.sub === k}" data-a="sisub" data-p="${esc(p.id)}" data-id="${esc(k)}">${l}${k === 'find' && pend ? ` <span class="nb">${pend}</span>` : ''}</button>`).join('')}</div>`;
    const sample = [...X.insps, ...X.evs, ...X.finds].some(isSample) ? `<p class="sisample">Sample data: the past inspections, evidence pictures and AI findings on this project are simulated for the demo. Everything else on this tab works for real.</p>` : '';
    const body = HA.own({ ov: ovTab, rooms: roomsTab, work: workTab, insp: inspTab, find: findTab, ev: evTab, draw: drawTab, mat: matTab, rep: repTab }, u.sub) || ovTab;
    return `<div class="si">${nav}${sample}${body(p, X, u)}</div>`;
  };
  HA.A.sisub = el => { ui(el.dataset.p).sub = el.dataset.id; HA.render(); };
  const go = (pid, sub, patch) => { Object.assign(ui(pid), { sub }, patch || {}); HA.ui.ws[pid] = 'site'; if (location.hash !== '#p-' + pid) location.hash = 'p-' + pid; else HA.render(); };

  const setupCard = p => `<div class="card siempty"><h2>Set up Site Intelligence for ${esc(p.name)}</h2><p>Add the rooms or zones and the order work happens in each one. Inspections, recording instructions and AI checks are all built from this.</p>${canRun() ? `<div class="row"><button class="btn" data-a="sitpl" data-id="${esc(p.id)}">Start from a template</button><button class="btn g" data-a="siroom" data-p="${esc(p.id)}">Add a room</button><button class="btn g" data-a="sisub" data-p="${esc(p.id)}" data-id="draw">Upload drawings first</button></div>` : '<p class="note">A project architect or the principal sets this up.</p>'}</div>`;

  // ---------- overview ----------
  const ovTab = (p, X) => {
    if (!X.rooms.length) return setupCard(p);
    const D = db(), L = lastDone(p.id), N = nextInsp(p.id), states = X.tasks.map(t => SI.taskState(D, t));
    const cnt = s => states.filter(x => x.s === s).length, done = states.filter(SI.isDone).length;
    const issues = X.finds.filter(f => SI.openFinding(f)), pend = X.finds.filter(f => reviewState(f) === 'pending'), seq = SI.outOfSequence(D, p.id);
    const order = SI.ST.concat(['Not inspected']);
    const kpi = (b, l, s, hl) => `<div class="kpi ${hl ? 'hl' : ''}"><b>${b}</b><span>${l}</span>${s ? `<span style="display:block;font-size:12px">${s}</span>` : ''}</div>`;
    return `<div class="kpis">${kpi(L ? HA.fd(L.date) : '—', 'Last inspection', L ? HA.rel(L.date) + ' · ' + esc(HA.first(L.inspector)) : 'None yet')}${kpi(N ? HA.fd(N.date) : '—', 'Next inspection', N ? `${esc(N.status)} · ${HA.rel(N.date)}` : canRun() ? `<button class="lk" data-a="sisched" data-id="${esc(p.id)}">Schedule one</button>` : '', N && HA.days(N.date) < 0)}${kpi(L ? `${(L.checkpoints || []).filter(SI.cpDone).length}/${(L.checkpoints || []).length}` : '—', 'Checkpoints captured', L ? `${SI.completeness(L)}% evidence complete` : '')}${kpi(`${done}/${X.tasks.length}`, 'Tasks done', `${cnt('Verified complete')} verified by a person`)}${kpi(issues.length, 'Open issues', `${issues.filter(f => effStatus(f) === 'Potential defect').length} potential defects`, issues.length)}${kpi(pend.length, 'Findings to review', pend.length ? `<button class="lk" data-a="sigo" data-p="${esc(p.id)}" data-id="find">Review now</button>` : 'All reviewed', pend.length)}</div>
    <div class="card"><h2>Work verification <span class="note" style="font-weight:400">${X.tasks.length} tasks across ${X.rooms.length} rooms</span></h2><div class="mbar">${order.map(s => cnt(s) ? `<i style="width:${cnt(s) / X.tasks.length * 100}%;background:${SI.STCOL[s]}" title="${esc(s)}: ${esc(cnt(s))}"></i>` : '').join('')}</div><div class="lg" style="margin-top:8px">${order.filter(cnt).map(s => `<span><i style="background:${SI.STCOL[s]}"></i>${s} ${cnt(s)}</span>`).join('')}</div></div>
    ${seq.length ? `<div class="card siwarn"><h2>Work happening out of sequence</h2><ul class="list">${seq.map(o => `<li><span><b style="font-weight:500">${esc(o.t.name)}</b> in ${esc(rname(o.t.room))} ${esc(SI.stPhrase(o.st.s))}, but ${o.b.map(b => `“${esc(b.name)}”`).join(' and ')} ${o.b.length > 1 ? 'are' : 'is'} not done or recorded yet.</span></li>`).join('')}</ul></div>` : ''}
    <div class="grid g2"><div class="card"><h2>Rooms <button data-a="sigo" data-p="${esc(p.id)}" data-id="rooms">Floor plan</button></h2>${roomGrid(p, X, true)}</div>
    <div class="card"><h2>Needs attention <button data-a="sigo" data-p="${esc(p.id)}" data-id="find">All findings</button></h2>${issues.length || pend.length ? `<ul class="list">${[...new Set([...issues, ...pend])].slice(0, 6).map(f => `<li><span>${pill(effStatus(f))} ${esc(task(f.task)?.name || SI.KIND[f.kind] || 'Finding')}<div class="note">${esc(rname(f.room))} · ${esc(f.obs)}</div></span><small>${reviewState(f) === 'pending' ? 'AI, not reviewed' : 'Reviewed'}</small></li>`).join('')}</ul>` : empty('Nothing open. New findings appear here after each inspection.')}</div></div>`;
  };
  HA.A.sigo = el => go(el.dataset.p, el.dataset.id);

  // floor plan: rooms grouped by floor, coloured by their state
  const roomGrid = (p, X, compact) => {
    const D = db(), floors = [...new Set(X.rooms.map(r => r.floor || 'Site'))];
    return floors.map(fl => `<div class="sifloor">${floors.length > 1 || !compact ? `<h3>${esc(fl)}</h3>` : ''}<div class="siplan">${X.rooms.filter(r => (r.floor || 'Site') === fl).map(r => { const s = SI.roomState(D, r); return `<button class="siroom" data-a="siroomv" data-id="${esc(r.id)}" style="--c:${SI.STCOL[s.worst]}"><b>${esc(r.name)}</b><span class="siprog"><i style="width:${s.pct}%"></i></span><small>${s.done}/${s.total} done · ${esc(s.worst)}</small>${compact ? '' : `<span class="sidots">${s.T.map(t => { const st = SI.taskState(D, t).s; return `<i style="background:${SI.STCOL[st]}" title="${esc(t.name)}: ${esc(st)}"></i>`; }).join('')}</span>`}</button>`; }).join('')}</div></div>`).join('');
  };

  // ---------- rooms ----------
  const roomsTab = (p, X) => {
    if (!X.rooms.length) return setupCard(p);
    return `<div class="card"><h2>Floor plan ${canRun() ? `<button data-a="siroom" data-p="${esc(p.id)}">+ Room</button>` : ''}</h2><p class="note" style="margin-top:0">Schematic plan: each box is a room or zone, coloured by its least finished work. Select a room for its drawings, expected work, inspections and evidence.</p>${roomGrid(p, X)}<div class="lg" style="margin-top:12px">${SI.ST.concat(['Not inspected']).map(s => `<span><i style="background:${SI.STCOL[s]}"></i>${s}</span>`).join('')}</div></div>`;
  };
  HA.A.siroomv = el => {
    const D = db(), r = room(el.dataset.id); if (!r) return;
    const X = P(r.pid), s = SI.roomState(D, r);
    const I = X.insps.filter(i => (i.rooms || []).includes(r.id) && DONE_INSP.includes(i.status));
    const E = X.evs.filter(e => e.room === r.id).sort((a, b) => (b.at || '').localeCompare(a.at || '')).slice(0, 8);
    const F = X.finds.filter(f => f.room === r.id).sort((a, b) => (b.at || '').localeCompare(a.at || ''));
    const Dr = X.draws.filter(d => (d.rooms || []).includes(r.id));
    HA.openPanel(`<p class="muted" style="margin:0">${esc(r.floor || '')}${r.zone ? ' · ' + esc(r.zone) : ''}</p><h2>${esc(r.name)}</h2>
      <div class="row">${pill(s.worst)}<span class="note">${s.done} of ${s.total} tasks done</span>${canRun() ? `<button class="btn s g" data-a="siroom" data-id="${esc(r.id)}" data-p="${esc(r.pid)}">Edit room</button><button class="btn s g" data-a="sitask" data-p="${esc(r.pid)}" data-room="${esc(r.id)}">+ Task</button>` : ''}</div>
      <div class="sec"><h3>Expected work and status</h3><ul class="list">${s.T.sort((a, b) => a.k - b.k).map(t => { const st = SI.taskState(D, t), b = SI.blockers(D, t); return `<li><span>${canRun() ? `<button class="lk" data-a="sitask" data-id="${esc(t.id)}">${esc(t.name)}</button>` : esc(t.name)}${t.concealed ? ' <span class="note" title="Hidden once covered">· concealed</span>' : ''}${b.length && !SI.isDone(st) ? `<div class="note">Waiting on ${b.map(x => esc(x.name)).join(', ')}</div>` : ''}</span><span>${pill(st.s)}${st.by === 'ai' ? '<small class="note"> AI</small>' : ''}</span></li>`; }).join('') || '<li class="empty">No tasks yet.</li>'}</ul></div>
      ${r.items?.length ? `<div class="sec"><h3>From the drawings</h3><ul class="list">${r.items.map(i => `<li><span>${esc(i.label)}</span><small>${esc(i.type)}${i.count ? ' · ' + esc(i.count) : ''}</small></li>`).join('')}</ul></div>` : ''}
      <div class="sec"><h3>Drawings</h3>${Dr.length ? `<ul class="list">${Dr.map(d => `<li><span>${esc(d.title)}</span><small>${esc(d.disc)} · ${esc(d.rev || '')}</small></li>`).join('')}</ul>` : '<p class="note">No drawings tagged to this room.</p>'}</div>
      <div class="sec"><h3>Latest evidence</h3>${E.length ? `<div class="sigal">${E.map(e => thumb(e.id, e.frames?.[0]?.t)).join('')}</div>` : '<p class="note">Nothing captured yet.</p>'}</div>
      <div class="sec"><h3>Findings</h3>${F.length ? `<ul class="list">${F.slice(0, 8).map(f => `<li><span>${pill(effStatus(f))} ${esc(task(f.task)?.name || SI.KIND[f.kind])}<div class="note">${esc(f.obs)}</div></span><small>${HA.fd((f.at || '').slice(0, 10))}</small></li>`).join('')}</ul>` : '<p class="note">No findings yet.</p>'}</div>
      <div class="sec"><h3>Inspections</h3>${I.length ? `<ul class="list">${I.map(i => `<li><button class="lk" data-a="siinspv" data-id="${esc(i.id)}">${HA.fdy(i.date)}</button><small>${esc(HA.pname(i.inspector))} · ${esc(i.status)}</small></li>`).join('')}</ul>` : '<p class="note">Not inspected yet.</p>'}</div>`, { drawer: 1 });
  };

  // ---------- workflow ----------
  const workTab = (p, X) => {
    if (!X.rooms.length) return setupCard(p);
    const D = db(), seq = SI.outOfSequence(D, p.id);
    return `<div class="row" style="margin-bottom:14px">${canRun() ? `<button class="btn" data-a="sitask" data-p="${esc(p.id)}">${HA.icon('plus')}Task</button><button class="btn g" data-a="siroom" data-p="${esc(p.id)}">Add room</button><button class="btn g" data-a="sitpl" data-id="${esc(p.id)}">Add rooms from a template</button>` : ''}<span class="note">Order and dependencies decide what the inspector is asked to record and how findings are judged.</span></div>
    ${seq.length ? `<div class="card siwarn" style="margin-bottom:16px"><h2>Out of sequence</h2><ul class="list">${seq.map(o => `<li><span>${esc(rname(o.t.room))}: <b style="font-weight:500">${esc(o.t.name)}</b> ${esc(SI.stPhrase(o.st.s))} before ${o.b.map(b => esc(b.name)).join(', ')}.</span></li>`).join('')}</ul></div>` : ''}
    ${X.rooms.map(r => { const T = X.tasks.filter(t => t.room === r.id).sort((a, b) => a.k - b.k); return `<div class="card" style="margin-bottom:16px"><h2>${esc(r.name)} <span class="note" style="font-weight:400">${esc(r.floor || '')}</span>${canRun() ? `<button data-a="sitask" data-p="${esc(p.id)}" data-room="${esc(r.id)}">+ Task</button>` : ''}</h2><div class="scroll"><table class="tbl stack"><thead><tr><th>#</th><th>Task</th><th>Contractor</th><th>Dates</th><th>Depends on</th><th>Status</th></tr></thead><tbody>${T.map((t, k) => { const st = SI.taskState(D, t); return `<tr><td>${k + 1}</td><td>${canRun() ? `<button class="lk" data-a="sitask" data-id="${esc(t.id)}">${esc(t.name)}</button>` : esc(t.name)}<div class="note">${esc(t.cat)}${t.concealed ? ' · concealed work' : ''}</div></td><td>${esc(t.contractor || '—')}</td><td>${HA.fd(t.start)} – ${HA.fd(t.end)}${!SI.isDone(st) && t.end && HA.days(t.end) < 0 ? '<div class="note" style="color:var(--red)">Past due</div>' : ''}</td><td class="note">${(t.deps || []).map(d => esc(task(d)?.name || '')).join(', ') || '—'}</td><td>${pill(st.s)}${st.by === 'ai' ? '<div class="note">AI, not reviewed</div>' : st.by === 'human' ? `<div class="note">Reviewed ${HA.fd((st.at || '').slice(0, 10))}</div>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="6" class="empty">No tasks in this room.</td></tr>'}</tbody></table></div></div>`; }).join('')}`;
  };

  HA.A.sitpl = el => {
    const p = HA.proj(el.dataset.id);
    HA.form('Add rooms from a template', [
      { k: 'tpl', l: 'Template', t: 'select', o: Object.keys(SI.TEMPLATES) },
      { k: 'start', l: 'Work starts on', t: 'date', def: p.start || HA.today() }
    ], null, o => {
      const { rooms, tasks } = SI.build(p.id, SI.TEMPLATES[o.tpl], nid, o.start);
      const D = db(), k0 = D.sirooms.filter(r => r.pid === p.id).length; rooms.forEach((r, i) => r.k = k0 + i);
      D.sirooms.push(...rooms); D.sitasks.push(...tasks);
      HA.act('site', `Site workflow set up for ${p.name}: ${rooms.length} rooms, ${tasks.length} tasks (${o.tpl})`, p.id);
      ui(p.id).sub = 'work';
    }, { sub: 'Creates rooms and a standard task order you can then edit: rename, remove, add tasks, set contractors and dates.' });
  };
  HA.A.siroom = el => {
    const r = el.dataset.id ? room(el.dataset.id) : null, pid = r?.pid || el.dataset.p;
    HA.form(r ? 'Edit room' : 'Add room or zone', [
      { k: 'name', l: 'Name', req: 1 }, { k: 'floor', l: 'Floor', def: 'Ground floor' }, { k: 'zone', l: 'Zone (optional)' },
      ...(!r ? [{ k: 'preset', l: 'Starting tasks', t: 'select', o: Object.keys(SI.ROOM_PRESETS), def: 'Empty' }] : []),
      { k: 'items', l: 'Items from the drawings, one per line (e.g. “Electrical: switch boards x4”)', t: 'textarea' }, { k: 'notes', l: 'Notes', t: 'textarea' }
    ], r ? Object.assign({}, r, { items: (r.items || []).map(i => `${i.type}: ${i.label}${i.count ? ' x' + i.count : ''}`).join('\n') }) : null, o => {
      const items = o.items.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = l.match(/^([^:]+):\s*(.*?)(?:\s*x\s*(\d+))?$/i); return m ? { type: m[1].trim(), label: m[2].trim(), count: +m[3] || 0 } : { type: 'Other', label: l, count: 0 }; });
      if (r) { Object.assign(r, { name: o.name, floor: o.floor, zone: o.zone, items, notes: o.notes }); return; }
      const D = db(), nr = { id: nid('sr'), pid, name: o.name, floor: o.floor, zone: o.zone, k: D.sirooms.filter(x => x.pid === pid).length, items, notes: o.notes };
      D.sirooms.push(nr);
      if (o.preset !== 'Empty') { const b = SI.build(pid, [[o.name, o.floor, SI.ROOM_PRESETS[o.preset]]], nid); b.tasks.forEach(t => t.room = nr.id); D.sitasks.push(...b.tasks); }
    }, { del: r && canRun() ? () => { const D = db(); D.sirooms = D.sirooms.filter(x => x.id !== r.id); D.sitasks = D.sitasks.filter(t => t.room !== r.id); } : null, wide: 1 });
  };
  HA.A.sitask = el => {
    const t = el.dataset.id ? task(el.dataset.id) : null, pid = t?.pid || el.dataset.p, D = db();
    const R = D.sirooms.filter(r => r.pid === pid), others = D.sitasks.filter(x => x.pid === pid && x.id !== t?.id);
    HA.form(t ? 'Edit task' : 'Add task', [
      { k: 'name', l: 'Task', req: 1 }, { k: 'room', l: 'Room or zone', t: 'select', o: R.map(r => [r.id, r.name]), req: 1, def: el.dataset.room },
      { k: 'cat', l: 'Work category', t: 'select', o: SI.CATS }, { k: 'concealed', l: 'Hidden once covered?', t: 'select', o: [['', 'No'], ['1', 'Yes: needs pre-closure evidence']] },
      { k: 'contractor', l: 'Responsible contractor' }, { k: 'who', l: 'Studio person responsible', t: 'select', o: HA.oTeam(), blank: '—' },
      { k: 'start', l: 'Expected start', t: 'date' }, { k: 'end', l: 'Expected completion', t: 'date' },
      { k: 'deps', l: 'Must be done first', t: 'checks', o: others.map(x => [x.id, `${rname(x.room)}: ${x.name}`]) },
      { k: 'materials', l: 'Required materials' }, { k: 'qty', l: 'Expected quantities' },
      { k: 'drawings', l: 'Reference drawings', t: 'checks', o: D.sidraw.filter(d => d.pid === pid).map(d => [d.id, d.title]) },
      { k: 'criteria', l: 'Completion criteria', t: 'textarea' }, { k: 'evidence', l: 'Evidence the inspector must capture', t: 'textarea' }, { k: 'desc', l: 'Description', t: 'textarea' }
    ], t ? Object.assign({}, t, { concealed: t.concealed ? '1' : '' }) : { room: el.dataset.room, cat: 'Civil' }, o => {
      o.concealed = !!o.concealed; if (!o.evidence) o.evidence = SI.evidenceFor(o.cat, o.concealed);
      if (t) { Object.assign(t, o); return; }
      D.sitasks.push(Object.assign({ id: nid('st'), pid, k: D.sitasks.filter(x => x.room === o.room).length }, o));
    }, { wide: 1, del: t ? () => { D.sitasks = D.sitasks.filter(x => x.id !== t.id); D.sitasks.forEach(x => { x.deps = (x.deps || []).filter(d => d !== t.id); }); } : null });
  };

  // ---------- inspections ----------
  const statusPill = s => `<span class="pill ${({ Scheduled: 'b', 'In progress': 'w', Submitted: 'c', Analysing: 'c', Analysed: 'w', Reviewed: 'ok' })[s] || ''}">${esc(s)}</span>`;
  const inspTab = (p, X) => {
    if (!X.rooms.length) return setupCard(p);
    return `<div class="card"><h2>Inspections ${canRun() ? `<button data-a="sisched" data-id="${esc(p.id)}">+ Schedule inspection</button>` : ''}</h2>${X.insps.length ? `<div class="scroll"><table class="tbl stack"><thead><tr><th>Date</th><th>Inspector</th><th>Rooms</th><th>Checkpoints</th><th>Evidence</th><th>Status</th></tr></thead><tbody>${X.insps.map(i => { const C = i.checkpoints || []; return `<tr><td><button class="lk" data-a="siinspv" data-id="${esc(i.id)}">${HA.fdy(i.date)}</button>${isSample(i) ? '<div class="note">Sample</div>' : ''}</td><td>${HA.av(i.inspector)} ${esc(HA.first(i.inspector))}</td><td class="note">${(i.rooms || []).map(x => esc(rname(x))).join(', ')}</td><td>${C.filter(SI.cpDone).length}/${C.length}</td><td><div class="prog" style="max-width:120px"><i style="width:${SI.completeness(i)}%"></i></div></td><td>${statusPill(i.status)}${i.aiError ? '<div class="note" style="color:var(--red)">AI analysis failed</div>' : ''}</td></tr>`; }).join('')}</tbody></table></div>` : empty('No inspections yet. Schedule one and send the link to whoever visits the site.')}</div>
    <p class="note">The inspector opens the link on their phone. The app tells them where to go, what to record and whether the recording is good enough. When they submit, the AI compares the evidence with this project's workflow and drawings.</p>`;
  };
  HA.A.sisched = el => {
    const p = HA.proj(el.dataset.id), D = db(), R = D.sirooms.filter(r => r.pid === p.id);
    const insps = D.team.filter(t => t.role === 'Site Inspector').concat(D.team.filter(t => t.role !== 'Site Inspector'));
    HA.form('Schedule inspection', [
      { k: 'date', l: 'Date', t: 'date', req: 1, def: (() => { const d = HA.pd(HA.today()); d.setDate(d.getDate() + 1); return HA.iso(d); })() },   // tomorrow in Indian time
      { k: 'inspector', l: 'Inspector', t: 'select', o: insps.map(t => [t.id, `${t.name} (${t.role})`]), req: 1 },
      { k: 'rooms', l: 'Rooms to inspect', t: 'checks', o: R.map(r => [r.id, r.name]), def: R.map(r => r.id) },
      { k: 'recheck', l: 'Re-check open issues', t: 'select', o: [['1', 'Yes'], ['', 'No']], def: '1' },
      { k: 'mats', l: 'Photograph materials and challans', t: 'select', o: [['1', 'Yes'], ['', 'No']], def: D.simat.some(m => m.pid === p.id) ? '1' : '' },
      { k: 'notes', l: 'Note for the inspector', t: 'textarea' }
    ], null, o => {
      if (!o.rooms.length) { HA.$('ferr').textContent = 'Pick at least one room.'; return false; }
      const i = { id: nid('si'), pid: p.id, date: o.date, inspector: o.inspector, projName: p.name, projSite: p.site || '', rooms: o.rooms, notes: o.notes, status: 'Scheduled', created: HA.today(), by: D.me };
      i.checkpoints = SI.genCheckpoints(D, p.id, o.rooms, { recheck: !!o.recheck, materials: !!o.mats });
      D.siinsp.push(i); HA.act('site', `Site inspection scheduled for ${HA.fd(o.date)} with ${HA.first(o.inspector)} (${i.checkpoints.length} checkpoints)`, p.id);
      setTimeout(() => invite(i), 50);
    }, { wide: 1, sub: 'Checkpoints are generated from the work still pending in each room, open issues from earlier inspections and the drawings.' });
  };
  const link = i => new URL('inspect.html', location.href.split('#')[0]).href + '#i=' + i.id;
  const invite = i => {
    const u = link(i), msg = `Site inspection for ${i.projName} on ${HA.fd(i.date)}${i.projSite ? ' at ' + i.projSite : ''}. Open this link on your phone and follow the steps: ${u}`;
    HA.openPanel(`<h2>Send the inspection to ${esc(HA.first(i.inspector))}</h2><p>${(i.checkpoints || []).length} checkpoints, about ${SI.estMinutes(i.checkpoints || [])} minutes on site. They sign in with their Studio OS login.</p><p><input readonly value="${esc(u)}" style="width:100%" aria-label="Inspection link"></p><div class="row"><button class="btn" data-a="sicopy" data-t="${esc(msg)}">Copy message</button><a class="btn g" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">Share on WhatsApp</a><a class="btn g" href="${esc(u)}" target="_blank" rel="noopener">Open the inspector app</a></div>${HA.mode !== 'live' ? '<p class="note">Demo: the inspector app opens with this browser\'s demo data, so you can try the whole flow on this device.</p>' : ''}`);
  };
  HA.A.sicopy = el => HA.copy(el.dataset.t, 'Message');
  HA.A.siinvite = el => invite(insp(el.dataset.id));

  HA.A.siinspv = el => {
    const i = insp(el.dataset.id); if (!i) return;
    const C = i.checkpoints || [], F = db().sifind.filter(f => f.insp === i.id), pend = F.filter(f => reviewState(f) === 'pending');
    const done = DONE_INSP.includes(i.status);
    HA.openPanel(`<p class="muted" style="margin:0">${esc(i.projName || HA.prname(i.pid))}${isSample(i) ? ' · Sample inspection' : ''}</p><h2>Inspection ${HA.fdy(i.date)}</h2>
      <div class="facts" style="margin:12px 0"><div><span>Inspector</span>${esc(HA.pname(i.inspector))}</div><div><span>Status</span>${esc(i.status)}</div><div><span>Rooms</span>${(i.rooms || []).map(x => esc(rname(x))).join(', ')}</div><div><span>Evidence</span>${SI.completeness(i)}% complete</div>${i.submitted ? `<div><span>Submitted</span>${HA.fd(i.submitted.slice(0, 10))} ${i.submitted.slice(11, 16)}</div>` : ''}${i.notes ? `<div><span>Note</span>${esc(i.notes)}</div>` : ''}</div>
      ${i.summary ? `<div class="card sisum"><h3>AI summary</h3><p>${esc(i.summary)}</p><p class="note">An AI reading of the evidence, not a verification. Each finding below needs a person's review.</p></div>` : ''}
      <div class="row">${done ? `<button class="btn" data-a="sireport" data-id="${esc(i.id)}">Open report</button>` : `<button class="btn" data-a="siinvite" data-id="${esc(i.id)}">Send link to inspector</button>`}${F.length ? `<button class="btn g" data-a="sifindsof" data-id="${esc(i.id)}">${F.length} findings${pend.length ? `, ${pend.length} to review` : ''}</button>` : ''}${aiButton(i)}${canRun() && !done ? `<button class="btn g" data-a="siregen" data-id="${esc(i.id)}">Rebuild checkpoints</button><button class="btn g" data-a="siedit" data-id="${esc(i.id)}">Edit</button>` : ''}${canRun() && i.status === 'Analysed' && !pend.length ? `<button class="btn g" data-a="sireviewed" data-id="${esc(i.id)}">Mark reviewed</button>` : ''}</div>
      ${i.aiError ? `<p class="ferr">AI analysis failed: ${esc(i.aiError)}</p>` : ''}<p class="note" id="sijob"></p>
      <div class="sec"><h3>Checkpoints</h3>${C.map(c => `<div class="sicp ${SI.cpDone(c) ? 'ok' : c.skipped ? 'skip' : ''}"><div class="row" style="justify-content:space-between"><b style="font-weight:500">${esc(c.title)}</b><span class="note">${c.kind === 'video' ? `Video ${esc(c.minS)}–${esc(c.maxS)} s` : `${esc(c.photos || 1)} photo${(c.photos || 1) > 1 ? 's' : ''}`} · ${SI.cpDone(c) ? 'Captured' : c.skipped ? 'Skipped' : 'Missing'}</span></div>${c.instr ? `<div class="note">${esc(c.instr)}</div>` : ''}${c.skipped ? `<div class="note" style="color:var(--amber)">Skipped: ${esc(c.skipped)}</div>` : ''}${(c.rejected || []).length ? `<div class="note" style="color:var(--red)">${c.rejected.length} recording${c.rejected.length > 1 ? 's' : ''} rejected: ${esc(c.rejected.map(x => x.reasons.join(' ')).join(' / '))}</div>` : ''}${(c.ev || []).length ? `<div class="sigal">${c.ev.map(id => thumb(id, evid(id)?.frames?.[0]?.t)).join('')}</div>` : ''}</div>`).join('') || empty('No checkpoints.')}</div>`, { drawer: 1, wide: 1 });
    if (i._job) pollJob(i._job, i.id);
  };
  const aiButton = i => {
    if (!canRun() || !['Submitted', 'Analysed', 'Reviewed', 'Analysing'].includes(i.status)) return '';
    if (!live()) return `<span class="note">AI analysis runs on the live system.</span>`;
    return `<button class="btn g" data-a="sianalyse" data-id="${esc(i.id)}">${i.status === 'Submitted' && !i.aiError ? 'Run AI analysis' : 'Run AI analysis again'}</button>`;
  };
  HA.A.sifindsof = el => { const i = insp(el.dataset.id); HA.close(); go(i.pid, 'find', { insp: i.id, rv: 'all' }); };
  HA.A.sireviewed = el => { const i = insp(el.dataset.id); i.status = 'Reviewed'; i.reviewedBy = db().me; HA.act('site', `Inspection of ${HA.fd(i.date)} reviewed`, i.pid); HA.save(); HA.close(); HA.render(); HA.toast('Inspection marked reviewed'); };
  HA.A.siregen = el => { const i = insp(el.dataset.id); i.checkpoints = SI.genCheckpoints(db(), i.pid, i.rooms, { recheck: true, materials: (i.checkpoints || []).some(c => c.materials) }); HA.save(); HA.A.siinspv(el); HA.toast(`${i.checkpoints.length} checkpoints rebuilt from current work`); };
  HA.A.siedit = el => {
    const i = insp(el.dataset.id), D = db();
    HA.form('Edit inspection', [{ k: 'date', l: 'Date', t: 'date', req: 1 }, { k: 'inspector', l: 'Inspector', t: 'select', o: HA.oTeam() }, { k: 'notes', l: 'Note for the inspector', t: 'textarea' }], i, o => { Object.assign(i, o); },
      { del: () => { D.siinsp = D.siinsp.filter(x => x.id !== i.id); } });
  };

  // AI analysis: calls the site-analyze edge function, which writes findings back into the records
  HA.A.sianalyse = async el => {
    const i = insp(el.dataset.id); if (!HA.sb || !i) return;
    el.disabled = true; el.textContent = 'Starting…';
    const { data, error } = await HA.sb.functions.invoke('site-analyze', { body: { kind: 'inspection', id: i.id } });
    if (error || !data?.job) { el.disabled = false; el.textContent = 'Run AI analysis'; HA.toast('Could not start the analysis: ' + (data?.error || error?.message || 'unknown error')); return; }
    i._job = data.job; HA.toast('AI analysis started. Findings appear here when it finishes.'); pollJob(data.job, i.id);
  };
  const pollJob = (job, inspId) => {
    // one request at a time (a slow reply never overlaps the next), a failed check is skipped rather than ending the wait
    let n = 0, t = null; const clearInterval = () => { clearTimeout(t); t = null; };
    const tick = async () => {
      if (++n > 90) return;
      let data = null, error = null;
      try { ({ data, error } = await HA.sb.from('si_jobs').select('status,error').eq('id', job).maybeSingle()); } catch (e) { error = e; }
      t = setTimeout(tick, error ? 8000 : 4000);
      if (error) return;
      const el = HA.$('sijob'); if (el) el.textContent = data ? HA.own({ queued: 'AI analysis queued…', running: 'AI is reading the evidence…', done: 'AI analysis finished.', failed: 'AI analysis failed: ' + String(data.error || '').slice(0, 200) }, data.status) || '' : '';
      if (!data || data.status === 'done' || data.status === 'failed') { clearInterval(t); const i = insp(inspId); if (i) delete i._job; if (data?.status === 'done') HA.toast('AI findings are ready to review'); if (data?.status === 'failed') HA.toast('AI analysis failed: ' + (data.error || '')); }
    };
    t = setTimeout(tick, 4000);
  };

  // ---------- findings ----------
  const findTab = (p, X, u) => {
    let F = X.finds.slice().sort((a, b) => (b.at || '').localeCompare(a.at || '') || (a.status === 'Potential defect' ? -1 : 1));
    if (u.rv !== 'all') F = F.filter(f => reviewState(f) === u.rv);
    if (u.st !== 'all') F = F.filter(f => effStatus(f) === u.st);
    if (u.room !== 'all') F = F.filter(f => f.room === u.room);
    if (u.insp !== 'all') F = F.filter(f => f.insp === u.insp);
    const sel = (k, opts, v) => `<select data-sif="${esc(k)}" data-p="${esc(p.id)}" aria-label="Filter">${opts.map(([a, b]) => `<option value="${esc(a)}"${a === v ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
    return `<div class="row sifilters">${sel('rv', [['pending', 'Awaiting review'], ['approved', 'Approved'], ['corrected', 'Corrected'], ['rejected', 'Rejected'], ['all', 'All findings']], u.rv)}${sel('st', [['all', 'Any status'], ...SI.ST.map(s => [s, s])], u.st)}${sel('room', [['all', 'All rooms'], ...X.rooms.map(r => [r.id, r.name])], u.room)}${sel('insp', [['all', 'All inspections'], ...X.insps.filter(i => DONE_INSP.includes(i.status)).map(i => [i.id, HA.fdy(i.date)])], u.insp)}</div>
    <p class="note">Each finding separates what was <b>observed</b> in the footage from what the AI <b>infers</b>. Nothing counts as <b>verified</b> until a person approves it.</p>
    ${F.map(fcard).join('') || empty(u.rv === 'pending' ? 'Nothing waiting for review.' : 'No findings match.')}`;
  };
  document.addEventListener('change', e => { const s = e.target.closest('[data-sif]'); if (s) { ui(s.dataset.p)[s.dataset.sif] = s.value; HA.render(); } });
  // the reason a finding needs attention, in one sentence
  const whyFlag = (f, t) => {
    const st = effStatus(f);
    if (f.kind === 'sequence') return 'Work appears to have started before an earlier step in the workflow was recorded.';
    if (f.kind === 'coverage' || st === 'Not observed') return 'It was not visible in any recording, so its progress is unknown. It is not counted as incomplete.';
    if (st === 'Potential defect') return 'Something visible may be wrong. A visual estimate, not a measurement: check it on site.';
    if (st === 'Requires human verification') return /concealed/i.test(f.uncertain || '') || t?.concealed ? 'This work is hidden once covered, so it needs close-up photos or a person to confirm it.' : f.conf != null && f.conf < 0.5 ? `The AI is not confident (${Math.round(f.conf * 100)}%), so a person needs to look.` : 'The evidence does not settle it either way.';
    if (st === 'Incomplete' || st === 'Partially complete') return `Expected work is not finished yet${t?.end && HA.days(t.end) < 0 ? `, and it was planned to finish by ${HA.fd(t.end)}` : ''}.`;
    if (st === 'Appears complete') return 'It looks done. It only counts as verified once a person approves it.';
    if (st === 'Verified complete') return 'A person reviewed the evidence and approved it.';
    return 'From the latest inspection.';
  };
  const fcard = f => {
    const t = task(f.task), rs = reviewState(f), st = effStatus(f), by = f.review?.by;
    const ev = (f.evidence || []).filter(x => evid(x.ev));
    const act = f.actionTask ? db().tasks.find(x => x.id === f.actionTask) : null;
    return `<div class="card sifind ${rs}"><div class="row" style="justify-content:space-between;gap:8px"><div class="row" style="gap:6px">${pill(st)}${f.kind && f.kind !== 'progress' && SI.KIND[f.kind] !== st ? `<span class="pill">${esc(SI.KIND[f.kind])}</span>` : ''}${f.conf != null ? `<span class="note">${Math.round(f.conf * 100)}% confidence</span>` : ''}</div><span class="note">${esc(rname(f.room))} · ${HA.fd((f.at || '').slice(0, 10))}${isSample(f) ? ' · sample' : ''}</span></div>
      <h3>${esc(t?.name || SI.KIND[f.kind] || 'Finding')}</h3>
      <div class="sigrid"><div class="why"><span>Why it's here</span>${esc(whyFlag(f, t))}</div><div><span>Observed</span>${esc(f.obs)}</div><div><span>Expected</span>${esc(f.exp || t?.criteria || '—')}</div><div><span>AI conclusion</span>${esc(f.inference || '—')}</div>${f.uncertain ? `<div><span>Couldn't confirm</span>${esc(f.uncertain)}</div>` : ''}${f.action ? `<div><span>Next action</span>${esc(f.action)}</div>` : ''}</div>
      ${ev.length ? `<div class="sigal">${ev.map(x => thumb(x.ev, x.t)).join('')}</div>` : f.kind !== 'coverage' ? '<p class="note">No evidence attached, so this cannot be approved as complete.</p>' : ''}
      <div class="sirev">${rs === 'pending' ? (canRun() ? `<button class="btn s" data-a="siappr" data-id="${esc(f.id)}">${f.status === 'Appears complete' ? 'Approve as verified complete' : 'Approve'}</button><button class="btn s g" data-a="sicorr" data-id="${esc(f.id)}">Correct</button><button class="btn s g" data-a="sirej" data-id="${esc(f.id)}">Reject</button>` : '<span class="note">Waiting for review by a project architect or the principal.</span>') : `<span class="note">${rs === 'rejected' ? 'Rejected' : rs === 'corrected' ? `Corrected from “${esc(f.ai?.status || f.status)}”` : 'Approved'} by ${esc(HA.pname(by))} on ${HA.fd((f.review.at || '').slice(0, 10))}${f.review.note ? ': ' + esc(f.review.note) : ''}</span>${canRun() ? `<button class="btn s g" data-a="siundo" data-id="${esc(f.id)}">Reopen</button>` : ''}`}
      ${canRun() && rs !== 'rejected' && SI.openFinding(f) ? (act ? `<span class="note">Corrective action: <button class="lk" data-a="task" data-id="${esc(act.id)}">${esc(act.title)}</button> · ${esc(act.status)}</span>` : `<button class="btn s g" data-a="siaction" data-id="${esc(f.id)}">Assign corrective action</button>`) : ''}${SI.openFinding(f) && canRun() && rs !== 'pending' ? `<button class="btn s g" data-a="siclose" data-id="${esc(f.id)}">Mark resolved</button>` : ''}</div></div>`;
  };
  const review = (f, state, status, note) => {
    const me = db().me, prev = f.review || { state: 'pending' };
    f.history = f.history || []; f.history.push({ at: now(), by: me, from: prev.state + (prev.status ? ':' + prev.status : ''), to: state + (status ? ':' + status : ''), note: note || '' });
    f.review = { state, status: status || '', by: me, at: now(), note: note || '' };
    if (!f.ai) f.ai = { status: f.status };
    HA.act('site', `Finding ${state}: ${task(f.task)?.name || SI.KIND[f.kind]} (${status || f.status})`, f.pid);
    HA.save(); HA.render();
  };
  HA.A.siappr = el => {
    const f = find(el.dataset.id), t = task(f.task);
    let s = f.status === 'Appears complete' ? 'Verified complete' : f.status;
    if (s === 'Verified complete' && t?.concealed) {
      const pre = (f.evidence || []).some(x => { const e = evid(x.ev), i = e && insp(e.insp), c = i?.checkpoints?.find(c => c.id === e.cp); return c && /before closure|electrical points|plumbing/i.test(c.title); });
      if (!pre && !el.dataset.sure) { el.dataset.sure = 1; el.textContent = 'Concealed work without close-up evidence. Click again to verify anyway'; return; }
    }
    if (s === 'Verified complete' && !(f.evidence || []).length) { HA.toast('Attach evidence before verifying. Use Correct to record your own judgement.'); return; }
    review(f, 'approved', s); HA.toast(s === 'Verified complete' ? 'Verified complete' : 'Finding approved');
  };
  HA.A.sicorr = el => { const f = find(el.dataset.id); HA.form('Correct the finding', [{ k: 'status', l: 'Correct status', t: 'select', o: SI.ST, def: f.status }, { k: 'note', l: 'What you saw or know (kept in the audit trail)', t: 'textarea', req: 1 }], null, o => { review(f, 'corrected', o.status, o.note); }); };
  HA.A.sirej = el => { const f = find(el.dataset.id); HA.form('Reject the finding', [{ k: 'note', l: 'Why it is wrong', t: 'textarea', req: 1 }], null, o => { review(f, 'rejected', '', o.note); }); };
  HA.A.siundo = el => { const f = find(el.dataset.id); review(f, 'pending', '', 'Reopened'); };
  HA.A.siclose = el => { const f = find(el.dataset.id); f.closed = { by: db().me, at: now() }; f.history = (f.history || []).concat([{ at: now(), by: db().me, from: 'open', to: 'resolved', note: '' }]); HA.save(); HA.render(); HA.toast('Marked resolved'); };
  HA.A.siaction = el => {
    const f = find(el.dataset.id), t = task(f.task), p = HA.proj(f.pid), D = db();
    HA.F.task(null, { pid: f.pid, title: `Fix at site: ${t ? t.name + ' (' + rname(f.room) + ')' : rname(f.room)}`, cat: 'Site Supervision', pri: effStatus(f) === 'Potential defect' ? 'High' : 'Medium', who: t?.who || HA.lead(p), due: (() => { const d = HA.pd(HA.today()); d.setDate(d.getDate() + 3); return HA.iso(d); })(), desc: `${f.obs}\n\nAction: ${f.action || ''}${t?.contractor ? '\nContractor: ' + t.contractor : ''}\nFrom the site inspection of ${HA.fd((f.at || '').slice(0, 10))}.` });
    const before = D.tasks.length;
    const chk = setInterval(() => { if (!HA.$('mf')) { clearInterval(chk); if (D.tasks.length > before) { f.actionTask = D.tasks[0].id; HA.save(); HA.render(); } } }, 300);
  };

  // ---------- evidence and before/after ----------
  const evTab = (p, X, u) => {
    let E = X.evs.slice().sort((a, b) => (b.at || '').localeCompare(a.at || ''));
    if (u.evRoom !== 'all') E = E.filter(e => e.room === u.evRoom);
    const groups = Object.create(null); E.forEach(e => (groups[(e.at || '').slice(0, 10)] = groups[(e.at || '').slice(0, 10)] || []).push(e));
    return `${beforeAfter(p, X, u)}<div class="card"><h2>Evidence gallery <select data-sif="evRoom" data-p="${esc(p.id)}" aria-label="Room" style="font-size:14px">${[['all', 'All rooms'], ...X.rooms.map(r => [r.id, r.name])].map(([a, b]) => `<option value="${esc(a)}"${a === u.evRoom ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select></h2>${Object.keys(groups).length ? Object.entries(groups).map(([d, L]) => `<h3 class="sih">${HA.fdy(d)} <span class="note">${L.length} items</span></h3><div class="sigal">${L.map(e => thumb(e.id, e.frames?.[0]?.t)).join('')}</div>`).join('') : empty('Photos and videos from inspections appear here, tagged by room, checkpoint and task.')}</div>`;
  };
  // the same checkpoint in a room, compared across the two latest inspections that captured it
  const beforeAfter = (p, X, u) => {
    const key = e => { const i = insp(e.insp), c = i?.checkpoints?.find(c => c.id === e.cp); return e.room + '|' + (c ? c.title.replace(/^[^:]*:\s*/, '') : e.kind); };
    const by = Object.create(null); X.evs.forEach(e => { if (!e.room) return; (by[key(e)] = by[key(e)] || []).push(e); });
    const pairs = Object.entries(by).map(([k, L]) => { const ins = [...new Set(L.map(e => e.insp))].map(insp).filter(Boolean).sort((a, b) => b.date.localeCompare(a.date)); return ins.length > 1 ? [k, ins[0], ins[1], L] : null; }).filter(Boolean);
    if (!pairs.length) return `<div class="card" style="margin-bottom:16px"><h2>Before and after</h2>${empty('Needs two inspections that captured the same spot.')}</div>`;
    const cur = pairs.find(x => x[0] === u.ba) || pairs[0], [k, now_, prev, L] = cur;
    const a = L.find(e => e.insp === prev.id), b = L.find(e => e.insp === now_.id), rid = k.split('|')[0];
    const T = X.tasks.filter(t => t.room === rid), fAt = (ins, t) => db().sifind.filter(f => f.insp === ins.id && f.task === t.id && f.kind !== 'sequence' && reviewState(f) !== 'rejected')[0];
    const rows = T.map(t => [t, fAt(prev, t), fAt(now_, t)]).filter(r => r[1] || r[2]);
    return `<div class="card" style="margin-bottom:16px"><h2>Before and after <select data-sif="ba" data-p="${esc(p.id)}" aria-label="Spot to compare" style="font-size:14px">${pairs.map(([kk]) => `<option value="${esc(kk)}"${kk === cur[0] ? ' selected' : ''}>${esc(rname(kk.split('|')[0]) + ': ' + kk.split('|')[1])}</option>`).join('')}</select></h2>
      <div class="siba" style="--x:50%"><img data-sipath="${esc(frameAt(b, b.frames?.[1]?.t))}" alt="Now, ${esc(HA.fd(now_.date))}"><img class="top" data-sipath="${esc(frameAt(a, a.frames?.[1]?.t))}" alt="Before, ${esc(HA.fd(prev.date))}"><span class="l">${HA.fd(prev.date)}</span><span class="r">${HA.fd(now_.date)}</span><input type="range" min="0" max="100" value="50" aria-label="Drag to compare" data-cmp></div>
      <div class="row" style="margin-top:10px"><span class="note">Side by side:</span>${thumb(a.id, a.frames?.[1]?.t)}${thumb(b.id, b.frames?.[1]?.t)}</div>
      ${rows.length ? `<div class="scroll"><table class="tbl stack" style="margin-top:12px"><thead><tr><th>Task</th><th>${HA.fd(prev.date)}</th><th>${HA.fd(now_.date)}</th><th>Change</th></tr></thead><tbody>${rows.map(([t, x, y]) => { const s1 = x ? effStatus(x) : '', s2 = y ? effStatus(y) : '', rank = s => ['Incomplete', 'Not observed', 'Requires human verification', 'Potential defect', 'Partially complete', 'Appears complete', 'Verified complete'].indexOf(s); return `<tr><td>${esc(t.name)}</td><td>${s1 ? pill(s1) : '<span class="note">Not checked</span>'}</td><td>${s2 ? pill(s2) : '<span class="note">Not re-checked</span>'}</td><td class="note">${!s2 ? 'No new reading' : !s1 ? 'First reading' : s1 === s2 ? 'No change' : rank(s2) > rank(s1) ? 'New progress' : 'Needs a look'}</td></tr>`; }).join('')}</tbody></table></div>` : ''}</div>`;
  };
  HA.A.siev = el => {
    const e = evid(el.dataset.id); if (!e) return;
    const i = insp(e.insp), c = i?.checkpoints?.find(c => c.id === e.cp), t0 = +el.dataset.t || 0;
    const tasks = (c?.tasks || []).map(task).filter(Boolean);
    HA.openPanel(`<p class="muted" style="margin:0">${esc(rname(e.room))} · ${HA.fdy((e.at || '').slice(0, 10))} ${(e.at || '').slice(11, 16)}${isSample(e) ? ' · Sample evidence (simulated)' : ''}</p><h2>${esc(c?.title || (e.kind === 'video' ? 'Video' : 'Photo'))}</h2>
      ${e.kind === 'video' && !e.path.startsWith('sample:') ? `<video controls playsinline data-sipath="${esc(e.path)}" style="width:100%;border-radius:10px;background:#000" data-t0="${Number(t0) || 0}"></video>` : `<img data-sipath="${esc(frameAt(e, t0))}" alt="Evidence" style="width:100%;border-radius:10px">`}
      ${e.frames?.length ? `<div class="sec"><h3>Frames used for analysis</h3><div class="sigal">${e.frames.map(f => `<a class="sithumb" href="#" data-a="siev" data-id="${esc(e.id)}" data-t="${esc(f.t)}"><img data-sipath="${esc(f.path)}" alt="Frame at ${esc(f.t)} s"><span class="sit">${Math.round(f.t)}s</span></a>`).join('')}</div></div>` : ''}
      <div class="facts" style="margin-top:12px"><div><span>Inspector</span>${esc(HA.pname(e.by))}</div><div><span>Inspection</span>${i ? HA.fdy(i.date) : '—'}</div>${e.dur ? `<div><span>Length</span>${Math.round(e.dur)} s</div>` : ''}<div><span>Recording quality</span>${e.q ? (e.q.ok ? 'Passed' : 'Below standard: ' + esc((e.q.reasons || []).join(' '))) : '—'}${e.q?.lum ? ` <span class="note">(light ${esc(e.q.lum)}, sharpness ${esc(e.q.sharp)})</span>` : ''}</div>${tasks.length ? `<div><span>Tasks</span>${tasks.map(t => esc(t.name)).join(', ')}</div>` : ''}</div>
      <p class="note">Recording quality is a technical check of light, sharpness and steadiness. It says nothing about the work itself.</p>
      ${e.ocr ? `<div class="sec"><h3>Read from the document</h3><p class="note">${esc(e.ocr.doc_type || '')} ${esc(e.ocr.supplier || '')} ${esc(e.ocr.number || '')} ${esc(e.ocr.date || '')}</p><ul class="list">${(e.ocr.lines || []).map(l => `<li><span>${esc(l.material)}</span><small>${l.qty} ${esc(l.unit || '')}</small></li>`).join('')}</ul></div>` : ''}
      ${live() && canRun() && c?.materials ? `<div class="row"><button class="btn s g" data-a="siocr" data-id="${esc(e.id)}">Read this challan or invoice with AI</button></div>` : ''}`, { drawer: 1 });
  };
  HA.A.siocr = async el => {
    el.disabled = true; el.textContent = 'Reading…';
    const { data, error } = await HA.sb.functions.invoke('site-analyze', { body: { kind: 'document', id: el.dataset.id } });
    HA.toast(error || !data?.job ? 'Could not start: ' + (data?.error || error?.message) : 'Reading the document. Results appear on this evidence and under Materials.');
  };

  // ---------- drawings ----------
  const drawTab = (p, X) => `<div class="card"><h2>Drawings for site checks ${canDraw() ? `<button data-a="sidrawup" data-id="${esc(p.id)}">+ Upload drawing</button>` : ''}</h2><p class="note" style="margin-top:0">Upload floor plans, electrical, plumbing, HVAC and interior layouts. The AI lists what each room should contain; a person checks and approves that list before it becomes the baseline for inspections.</p>
    ${X.draws.length ? `<div class="scroll"><table class="tbl stack"><thead><tr><th>Drawing</th><th>Discipline</th><th>Rooms</th><th>Contents</th><th></th></tr></thead><tbody>${X.draws.map(d => { const ex = d.extract; return `<tr><td>${esc(d.title)}<div class="note">${esc(d.floor || '')} · ${esc(d.rev || 'R0')} · ${HA.fd(d.at)}${isSample(d) ? ' · sample' : ''}</div></td><td>${esc(d.disc)}</td><td class="note">${(d.rooms || []).map(x => esc(rname(x))).join(', ') || '—'}</td><td>${!ex ? '<span class="note">Not read yet</span>' : ex.state === 'approved' ? `<span class="pill ok">Approved baseline</span><div class="note">${ex.rooms.reduce((a, r) => a + r.items.length, 0)} items in ${ex.rooms.length} rooms</div>` : ex.state === 'failed' ? `<span class="pill r">Reading failed</span><div class="note">${esc(ex.error || '')}</div>` : '<span class="pill w">Draft: needs review</span>'}</td><td class="row" style="gap:6px">${d.path ? `<button class="btn s g" data-a="sidrawopen" data-id="${esc(d.id)}">Open</button>` : ''}${canRun() && ex && ex.state !== 'failed' ? `<button class="btn s ${ex.state === 'draft' ? '' : 'g'}" data-a="sidrawrev" data-id="${esc(d.id)}">${ex.state === 'draft' ? 'Review' : 'Edit'}</button>` : ''}${canRun() && !ex ? `<button class="btn s g" data-a="sidrawrev" data-id="${esc(d.id)}">Enter contents</button>` : ''}${canRun() && live() && d.path ? `<button class="btn s g" data-a="sidrawai" data-id="${esc(d.id)}">${ex ? 'Read again with AI' : 'Read with AI'}</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>` : empty('No drawings yet.')}${!live() ? '<p class="note">Demo: files stay in this browser. Reading drawings with AI runs on the live system.</p>' : ''}</div>`;
  HA.A.sidrawup = el => {
    const p = HA.proj(el.dataset.id), R = db().sirooms.filter(r => r.pid === p.id);
    HA.form('Upload drawing', [{ k: 'file', l: 'File (PDF or image)', t: 'file', req: 1, full: 1 }, { k: 'title', l: 'Title', req: 1 }, { k: 'disc', l: 'Discipline', t: 'select', o: ['Architectural', 'Floor plan', 'Electrical', 'Plumbing', 'HVAC', 'Structural', 'Interior', 'Elevation', 'BOQ', 'Specification', 'Schedule', 'Other'] }, { k: 'floor', l: 'Floor', def: 'Ground floor' }, { k: 'rev', l: 'Revision', def: 'R0' }, { k: 'rooms', l: 'Rooms it covers', t: 'checks', o: R.map(r => [r.id, r.name]) }], null, o => {
      const f = o.file[0]; if (!f) return false;
      if (f.size > 250e6) { HA.$('ferr').textContent = 'That file is over 250 MB.'; return false; }
      const d = { id: nid('sd'), pid: p.id, title: o.title, disc: o.disc, floor: o.floor, rev: o.rev, rooms: o.rooms, mime: f.type, name: f.name, size: f.size, at: HA.today(), by: db().me, path: '' };
      db().sidraw.push(d); HA.act('drawing', 'Drawing uploaded for site checks: ' + o.title, p.id);
      store(d, f, `${p.id}/drawings/${d.id}-${f.name.replace(/[^\w.-]+/g, '_')}`);
    });
  };
  // saves a file: private Supabase storage in live mode, this browser in demo mode
  const store = async (rec, file, path) => {
    if (!live()) { await SI.idb.put(rec.id, file); rec.path = 'idb:' + rec.id; HA.save(); HA.render(); return; }
    HA.toast('Uploading ' + file.name + '…');
    const { error } = await HA.sb.storage.from('site-evidence').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: true });
    if (error) { HA.toast('Upload failed: ' + error.message); rec.uploadError = error.message; } else { rec.path = path; HA.toast('Uploaded'); }
    HA.save(); HA.render();
  };
  HA.A.sidrawopen = async el => { const d = db().sidraw.find(x => x.id === el.dataset.id); const u = HA.safeUrl(await SI.url(d.path)); if (u) window.open(u, '_blank', 'noopener'); else HA.toast('File not available on this device.'); };
  HA.A.sidrawai = async el => {
    const d = db().sidraw.find(x => x.id === el.dataset.id); el.disabled = true; el.textContent = 'Reading…';
    const { data, error } = await HA.sb.functions.invoke('site-analyze', { body: { kind: 'drawing', id: d.id } });
    HA.toast(error || !data?.job ? 'Could not start: ' + (data?.error || error?.message) : 'Reading the drawing. The draft appears here for review in a minute or two.');
  };
  HA.A.sidrawrev = el => {
    const d = db().sidraw.find(x => x.id === el.dataset.id), ex = d.extract || { state: 'draft', rooms: (d.rooms || []).map(id => ({ name: rname(id), floor: room(id)?.floor || d.floor, items: [] })) };
    const lines = ex.rooms.flatMap(r => (r.items.length ? r.items : [{ type: '', label: '', count: '' }]).map(i => [r.name, r.floor || d.floor || '', i.type, i.label, i.count]));
    HA.openPanel(`<h2>Contents of ${esc(d.title)}</h2><p class="note" style="margin-top:0">${ex.model && ex.model !== 'sample' && ex.state === 'draft' ? 'Read by AI. Check every line against the drawing, correct or delete rows, then approve. ' : ''}Approved lines become each room's expected items, which decide how many close-up photos the inspector is asked for.</p>${ex.notes ? `<p class="note">${esc(ex.notes)}</p>` : ''}
      <div class="scroll"><table class="tbl siedit" id="sixt"><thead><tr><th>Room</th><th>Floor</th><th>Type</th><th>Item</th><th>Count</th><th></th></tr></thead><tbody>${lines.map(row).join('')}</tbody></table></div>
      <div class="row" style="margin-top:10px"><button class="btn s g" data-a="sixtadd">+ Row</button></div>
      <div class="row sec"><button class="btn" data-a="sixtok" data-id="${esc(d.id)}">Approve as baseline</button><button class="btn g" data-a="close">Cancel</button></div>`, { wide: 1 });
  };
  const row = r => `<tr>${r.map((v, k) => `<td><input value="${esc(v ?? '')}" ${k === 4 ? 'type="number" min="0" style="width:70px"' : ''} aria-label="${esc(['Room', 'Floor', 'Type', 'Item', 'Count'][k])}"></td>`).join('')}<td><button class="btn s g" data-a="sixtdel" aria-label="Delete row">×</button></td></tr>`;
  HA.A.sixtadd = () => HA.$('sixt').tBodies[0].insertAdjacentHTML('beforeend', row(['', '', '', '', '']));
  HA.A.sixtdel = el => el.closest('tr').remove();
  HA.A.sixtok = el => {
    const D = db(), d = D.sidraw.find(x => x.id === el.dataset.id), R = {};
    [...HA.$('sixt').tBodies[0].rows].forEach(tr => { const [rn, fl, ty, lb, ct] = [...tr.querySelectorAll('input')].map(i => i.value.trim()); if (!rn) return; (R[rn] = R[rn] || { name: rn, floor: fl, items: [] }); if (lb) R[rn].items.push({ type: ty || 'Other', label: lb, count: +ct || 0 }); });
    const rooms = Object.values(R); if (!rooms.length) { HA.toast('Add at least one room'); return; }
    d.extract = Object.assign(d.extract || {}, { state: 'approved', by: D.me, at: now(), rooms });
    d.rooms = [];
    rooms.forEach((x, k) => {
      let r = D.sirooms.find(y => y.pid === d.pid && y.name.toLowerCase() === x.name.toLowerCase());
      if (!r) { r = { id: nid('sr'), pid: d.pid, name: x.name, floor: x.floor || d.floor, zone: '', k: D.sirooms.filter(y => y.pid === d.pid).length + k, items: [], notes: '' }; D.sirooms.push(r); }
      const keep = (r.items || []).filter(i => i.src !== d.id); r.items = keep.concat(x.items.map(i => Object.assign({ src: d.id }, i))); d.rooms.push(r.id);
    });
    HA.act('drawing', `Drawing contents approved: ${d.title}`, d.pid); HA.save(); HA.close(); HA.render(); HA.toast('Approved. Room items updated.');
  };

  // ---------- materials ----------
  const matFlags = m => {
    const F = [], rec = (+m.delivered || 0) - (+m.consumed || 0);
    if ((+m.ordered || 0) < (+m.expected || 0)) F.push(['w', `Ordered ${m.ordered} against ${m.expected} needed`]);
    if ((+m.delivered || 0) < (+m.ordered || 0)) F.push([HA.days(m.date) < -7 ? 'w' : '', `${m.ordered - m.delivered} ${m.unit} pending delivery`]);
    if (m.remaining != null && m.remaining !== '' && +m.remaining !== rec) F.push(['r', `Records don't add up: delivered minus used is ${rec}, recorded remaining is ${m.remaining}`]);
    if (m.counted != null && m.counted !== '' && +m.counted < (m.remaining !== '' && m.remaining != null ? +m.remaining : rec)) F.push(['r', `Site count ${m.counted} is lower than records (${m.remaining ?? rec}). Verify.`]);
    return F;
  };
  HA.SI.matFlags = matFlags;
  const matTab = (p, X) => {
    const docs = X.evs.filter(e => { const i = insp(e.insp), c = i?.checkpoints?.find(c => c.id === e.cp); return c?.materials; });
    return `<div class="card"><h2>Materials ${canRun() ? `<button data-a="simat" data-p="${esc(p.id)}">+ Material</button>` : ''}</h2><p class="note" style="margin-top:0">Quantities come from orders, delivery challans and usage records. Site photos are used to spot differences, never to claim an exact count.</p>
      ${X.mats.length ? `<div class="scroll"><table class="tbl stack"><thead><tr><th>Material</th><th>Needed</th><th>Ordered</th><th>Delivered</th><th>Used</th><th>Remaining</th><th>Counted at site</th><th>Flags</th></tr></thead><tbody>${X.mats.map(m => { const F = matFlags(m); return `<tr><td>${canRun() ? `<button class="lk" data-a="simat" data-id="${esc(m.id)}">${esc(m.name)}</button>` : esc(m.name)}<div class="note">${esc(m.supplier || '')}${m.store ? ' · ' + esc(m.store) : ''}${m.task ? ' · ' + esc(task(m.task)?.name || '') : ''}</div></td><td>${esc(m.expected ?? '—')} ${esc(m.unit)}</td><td>${esc(m.ordered ?? '—')}</td><td>${esc(m.delivered ?? '—')}${m.date ? `<div class="note">${HA.fd(m.date)}</div>` : ''}</td><td>${esc(m.consumed ?? '—')}</td><td>${esc(m.remaining ?? '—')}</td><td>${esc(m.counted ?? '—')}</td><td>${F.map(([c, t]) => `<div class="pill ${c}" style="margin:2px 0;white-space:normal">${esc(t)}</div>`).join('') || '<span class="note">None</span>'}</td></tr>`; }).join('')}</tbody></table></div>` : empty('No materials tracked yet.')}</div>
      ${docs.length ? `<div class="card" style="margin-top:16px"><h2>Material photos, challans and invoices from site</h2><div class="sigal">${docs.map(e => thumb(e.id)).join('')}</div>${live() ? '<p class="note">Open a photo of a challan or invoice and choose “Read with AI” to pull out the items and quantities.</p>' : ''}</div>` : ''}`;
  };
  HA.A.simat = el => {
    const m = el.dataset.id ? db().simat.find(x => x.id === el.dataset.id) : null, pid = m?.pid || el.dataset.p;
    HA.form(m ? 'Edit material' : 'Add material', [{ k: 'name', l: 'Material', req: 1 }, { k: 'unit', l: 'Unit', def: 'nos' }, { k: 'expected', l: 'Needed (BOQ)', t: 'number' }, { k: 'ordered', l: 'Ordered', t: 'number' }, { k: 'delivered', l: 'Delivered', t: 'number' }, { k: 'consumed', l: 'Used (recorded)', t: 'number' }, { k: 'remaining', l: 'Remaining (recorded)', t: 'number' }, { k: 'counted', l: 'Counted at site (last inspection)', t: 'number' }, { k: 'supplier', l: 'Supplier' }, { k: 'date', l: 'Last delivery', t: 'date' }, { k: 'store', l: 'Stored at' }, { k: 'task', l: 'For task', t: 'select', o: db().sitasks.filter(t => t.pid === pid).map(t => [t.id, rname(t.room) + ': ' + t.name]), blank: '—' }, { k: 'note', l: 'Note', t: 'textarea' }], m, o => {
      if (m) Object.assign(m, o); else db().simat.push(Object.assign({ id: nid('sm'), pid, docs: [] }, o));
    }, { wide: 1, del: m ? () => { const D = db(); D.simat = D.simat.filter(x => x.id !== m.id); } : null });
  };

  // ---------- reports ----------
  const repTab = (p, X) => {
    const done = X.insps.filter(i => DONE_INSP.includes(i.status));
    return `<div class="card"><h2>Reports</h2><div class="row" style="margin-bottom:10px"><button class="btn" data-a="siweekly" data-id="${esc(p.id)}">Weekly progress report</button><span class="note">Opens a printable report. Use your browser's Print → Save as PDF.</span></div>
      ${done.length ? `<ul class="list">${done.map(i => `<li><span>Inspection report · ${HA.fdy(i.date)}<div class="note">${esc(HA.pname(i.inspector))} · ${(i.rooms || []).map(x => esc(rname(x))).join(', ')}${isSample(i) ? ' · sample' : ''}</div></span><button class="btn s g" data-a="sireport" data-id="${esc(i.id)}">Open report</button></li>`).join('')}</ul>` : empty('Reports appear after the first inspection is submitted.')}</div>`;
  };
  // Builds a self-contained printable report in a new window, with evidence pictures and every section the brief asks for.
  const report = async (p, insps, title) => {
    const w = window.open('', '_blank'); if (!w) { HA.toast('Allow pop-ups to open the report'); return; }
    w.document.write('<p style="font-family:sans-serif;padding:30px">Preparing the report…</p>');
    const D = db(), ids = insps.map(i => i.id), F = D.sifind.filter(f => ids.includes(f.insp) && reviewState(f) !== 'rejected');
    const E = D.sievid.filter(e => ids.includes(e.insp) && !e.discarded), rooms = [...new Set(insps.flatMap(i => i.rooms || []))];
    const allRooms = D.sirooms.filter(r => r.pid === p.id), notIns = allRooms.filter(r => !rooms.includes(r.id));
    const C = insps.flatMap(i => i.checkpoints || []);
    const src = {}; for (const e of E) for (const path of [frameAt(e, e.frames?.[1]?.t)].concat((F.flatMap(f => f.evidence || []).filter(x => x.ev === e.id).map(x => frameAt(e, x.t))))) if (path && !src[path]) src[path] = await SI.url(path);
    const img = (ev, t) => { const e = E.find(x => x.id === ev); if (!e) return ''; const pth = frameAt(e, t); return HA.safeUrl(src[pth]) ? `<figure><img src="${esc(HA.safeUrl(src[pth]))}"><figcaption>${esc(rname(e.room))}${e.kind === 'video' ? ' · ' + Math.round(t || 0) + ' s' : ''}</figcaption></figure>` : ''; };
    const grp = s => F.filter(f => effStatus(f) === s);
    const sec = (n, h, body) => `<section><h2>${n}. ${h}</h2>${body}</section>`;
    const fl = (L, none) => L.length ? L.map(f => { const t = task(f.task); return `<div class="f"><div class="fh"><b>${esc(t?.name || SI.KIND[f.kind])}</b> · ${esc(rname(f.room))} <span class="tag" data-s="${esc(effStatus(f))}">${esc(effStatus(f))}</span> <span class="tag">${f.conf != null ? Math.round(f.conf * 100) + '% confidence' : ''}</span> <span class="tag ${reviewState(f)}">${reviewState(f) === 'pending' ? 'AI, not reviewed' : reviewState(f) === 'corrected' ? 'Corrected by ' + esc(HA.first(f.review.by)) : 'Approved by ' + esc(HA.first(f.review.by))}</span></div><p><i>Observed:</i> ${esc(f.obs)}<br><i>Expected:</i> ${esc(f.exp || t?.criteria || '')}<br><i>Conclusion:</i> ${esc(f.inference || '')}${f.uncertain ? `<br><i>Not certain:</i> ${esc(f.uncertain)}` : ''}${f.action ? `<br><i>Action:</i> ${esc(f.action)}` : ''}${t?.contractor ? `<br><i>Contractor:</i> ${esc(t.contractor)}` : ''}</p><div class="imgs">${(f.evidence || []).slice(0, 3).map(x => img(x.ev, x.t)).join('')}</div></div>`; }).join('') : `<p class="muted">${none}</p>`;
    const mats = D.simat.filter(m => m.pid === p.id).map(m => [m, matFlags(m)]).filter(x => x[1].some(f => f[0]));
    const baRows = allRooms.flatMap(r => D.sitasks.filter(t => t.room === r.id).map(t => { const L = D.sifind.filter(f => f.task === t.id && f.kind !== 'sequence' && reviewState(f) !== 'rejected').sort((a, b) => (a.at || '').localeCompare(b.at || '')); return L.length > 1 && ids.includes(L[L.length - 1].insp) ? [t, L[L.length - 2], L[L.length - 1]] : null; })).filter(Boolean);
    const anySample = insps.some(isSample);
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:14px/1.5 Georgia,serif;color:#222;max-width:900px;margin:30px auto;padding:0 24px}h1{font-weight:400;font-size:28px;margin:0}h2{font:600 15px Arial,sans-serif;margin:28px 0 8px;padding-top:10px;border-top:1px solid #ccc}.muted{color:#777}.f{border:1px solid #ddd;border-radius:6px;padding:10px 12px;margin:8px 0;page-break-inside:avoid}.fh{font-family:Arial,sans-serif;font-size:13px}.tag{display:inline-block;background:#f1ede6;border-radius:10px;padding:1px 8px;font-size:11px;margin-left:4px}.tag.pending{background:#fff3cd}.imgs{display:flex;gap:8px;flex-wrap:wrap}figure{margin:0;width:200px}figure img{width:200px;height:140px;object-fit:cover;border-radius:4px}figcaption{font:11px Arial;color:#666}table{border-collapse:collapse;width:100%;font:13px Arial}td,th{border-bottom:1px solid #e5e5e5;padding:5px 6px;text-align:left}.kv{display:grid;grid-template-columns:180px 1fr;gap:4px 12px;font-family:Arial;font-size:13px}.bar{position:sticky;top:0;background:#fff;padding:8px 0;border-bottom:1px solid #eee}.exec{display:grid;grid-template-columns:repeat(5,1fr);border:1px solid #ddd;border-radius:6px;margin:18px 0 10px;font-family:Arial}.exec div{padding:12px 14px;border-left:1px solid #eee}.exec div:first-child{border-left:0}.exec b{display:block;font:400 28px Georgia,serif}.exec span{display:block;font-size:12px;font-weight:600;margin-top:2px}.exec small{color:#777;font-size:11px}.lede{font-size:16px;line-height:1.55;margin:12px 0}.legend{font-family:Arial;font-size:11px;color:#666}.tag[data-s]::before{font-weight:700;margin-right:4px}.tag[data-s="Verified complete"]::before{content:"✓✓"}.tag[data-s="Appears complete"]::before{content:"✓"}.tag[data-s="Partially complete"]::before{content:"◐"}.tag[data-s="Incomplete"]::before{content:"○"}.tag[data-s="Not observed"]::before{content:"–"}.tag[data-s="Requires human verification"]::before{content:"?"}.tag[data-s="Potential defect"]::before{content:"!";color:#9b4434}.tag[data-s="Potential defect"]{background:#f7e3de}@media(max-width:700px){.exec{grid-template-columns:1fr 1fr}}@page{margin:16mm}.warn{background:#fff3cd;padding:8px 12px;border-radius:6px;font-family:Arial;font-size:13px}@media print{.bar{display:none}body{margin:0}}</style></head><body>
      <div class="bar"><button id="siprint">Print or save as PDF</button></div>
      <p class="muted" style="font-family:Arial;font-size:12px;letter-spacing:.05em">HAARSHA ARCHITECTS · SITE INTELLIGENCE</p><h1>${esc(title)}</h1>
      ${anySample ? '<p class="warn">This report includes sample inspections with simulated evidence from the demo.</p>' : ''}
      <p class="warn" style="background:#eef3f7">Findings marked “AI, not reviewed” are readings of photos and video, not verifications. Visual estimates are not engineering measurements or safety certifications.</p>
      <div class="exec">${[['Evidence captured', (C.length ? Math.round(C.filter(SI.cpDone).length / C.length * 100) : 0) + '%', C.filter(SI.cpDone).length + ' of ' + C.length + ' checkpoints'], ['Complete', grp('Verified complete').length + grp('Appears complete').length, grp('Verified complete').length + ' verified by a person'], ['Partly done', grp('Partially complete').length, 'in progress'], ['Incomplete', grp('Incomplete').length, grp('Not observed').length + ' not seen'], ['Needs checking', grp('Potential defect').length + grp('Requires human verification').length, (n => n === 1 ? '1 possible defect' : n + ' possible defects')(grp('Potential defect').length)]].map(([l, n, d]) => `<div><b>${n}</b><span>${l}</span><small>${d}</small></div>`).join('')}</div>
      ${insps.map(i => i.summary).filter(Boolean).length ? `<p class="lede">${insps.map(i => esc(i.summary)).filter(Boolean).join(' ')}</p>` : ''}
      <p class="legend">${['Verified complete', 'Appears complete', 'Partially complete', 'Incomplete', 'Not observed', 'Requires human verification', 'Potential defect'].map(x => `<span class="tag" data-s="${esc(x)}">${x}</span>`).join(' ')}</p>
      ${sec(1, 'Project information', `<div class="kv"><span>Project</span><span>${esc(p.name)} (${esc(p.code)})</span><span>Client</span><span>${esc(HA.cname(p.client))}</span><span>Site</span><span>${esc(p.site || '—')}</span><span>Stage</span><span>${esc(p.stage)}</span></div>`)}
      ${sec(2, 'Inspection date', insps.map(i => HA.fdy(i.date) + (i.submitted ? ` (submitted ${esc(String(i.submitted).slice(11, 16))})` : '')).join(', '))}
      ${sec(3, 'Inspector', [...new Set(insps.map(i => HA.pname(i.inspector)))].map(esc).join(', '))}
      ${sec(4, 'Areas inspected', rooms.map(x => esc(rname(x))).join(', ') || '—')}
      ${sec(5, 'Areas not inspected', (notIns.map(r => r.name).concat(C.filter(c => c.skipped).map(c => `${c.title} (skipped: ${c.skipped})`))).map(esc).join('<br>') || 'None')}
      ${sec(6, 'Evidence collected', `${E.filter(e => e.kind === 'video').length} videos, ${E.filter(e => e.kind === 'photo').length} photos. ${C.filter(SI.cpDone).length} of ${C.length} checkpoints captured (${C.length ? Math.round(C.filter(SI.cpDone).length / C.length * 100) : 0}%). ${(n => n === 1 ? '1 recording was' : n + ' recordings were')(C.reduce((a, c) => a + (c.rejected || []).length, 0))} rejected for quality and retaken.`)}
      ${sec(7, 'Tasks complete', fl(grp('Verified complete').concat(grp('Appears complete')), 'None in this inspection.'))}
      ${sec(8, 'Tasks partially complete', fl(grp('Partially complete'), 'None.'))}
      ${sec(9, 'Incomplete tasks', fl(grp('Incomplete').concat(grp('Not observed')), 'None.'))}
      ${sec(10, 'Potential defects and items needing verification', fl(grp('Potential defect').concat(grp('Requires human verification')), 'None found.'))}
      ${sec(11, 'Material discrepancies', mats.length ? `<table><tr><th>Material</th><th>Issue</th></tr>${mats.map(([m, Fl]) => `<tr><td>${esc(m.name)}</td><td>${Fl.filter(f => f[0]).map(f => esc(f[1])).join('<br>')}</td></tr>`).join('')}</table>` : '<p class="muted">None flagged.</p>')}
      ${sec(12, 'Before and after', baRows.length ? `<table><tr><th>Task</th><th>Before</th><th>Now</th></tr>${baRows.map(([t, a, b]) => `<tr><td>${esc(rname(t.room))}: ${esc(t.name)}</td><td>${esc(effStatus(a))} (${HA.fd((a.at || '').slice(0, 10))})</td><td>${esc(effStatus(b))}</td></tr>`).join('')}</table>` : '<p class="muted">No earlier inspection of the same work.</p>')}
      ${sec(13, 'Confidence levels', `<p>Average AI confidence ${F.filter(f => f.conf != null).length ? Math.round(F.filter(f => f.conf != null).reduce((a, f) => a + f.conf, 0) / F.filter(f => f.conf != null).length * 100) : '—'}%. ${F.filter(f => f.conf != null && f.conf < 0.65).length} findings below 65% are listed for human review.</p>`)}
      ${sec(14, 'Recommended actions', F.filter(f => f.action && f.action !== 'None').length ? `<ol>${F.filter(f => f.action && f.action !== 'None').map(f => `<li>${esc(f.action)} <span class="muted">(${esc(rname(f.room))})</span></li>`).join('')}</ol>` : '<p class="muted">None.</p>')}
      ${sec(15, 'Responsible contractors', (() => { const m = Object.create(null); F.filter(SI.openFinding).forEach(f => { const c = task(f.task)?.contractor; if (c) (m[c] = m[c] || []).push(task(f.task).name); }); return Object.keys(m).length ? `<table>${Object.entries(m).map(([c, L]) => `<tr><td>${esc(c)}</td><td>${[...new Set(L)].map(esc).join(', ')}</td></tr>`).join('')}</table>` : '<p class="muted">No open items.</p>'; })())}
      ${sec(16, 'Reinspection required', (() => { const L = C.filter(c => !SI.cpDone(c)).map(c => c.title + (c.skipped ? ` (${c.skipped})` : '')).concat(F.filter(f => SI.openFinding(f)).map(f => `${rname(f.room)}: ${task(f.task)?.name || SI.KIND[f.kind]}`)); return L.length ? `<ul>${[...new Set(L)].map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">Nothing.</p>'; })())}
      <p class="muted" style="margin-top:30px;font-size:12px">Generated by Studio OS on ${new Date().toLocaleString('en-IN')}.</p></body></html>`;
    w.document.open(); w.document.write(html); w.document.close();
    w.document.getElementById('siprint')?.addEventListener('click', () => w.print());   // no inline handler: the page policy blocks those
  };
  HA.A.sireport = el => { const i = insp(el.dataset.id); report(HA.proj(i.pid), [i], `Site inspection report · ${HA.proj(i.pid).name} · ${HA.fdy(i.date)}`); };
  HA.A.siweekly = el => { const p = HA.proj(el.dataset.id), I = P(p.id).insps.filter(i => DONE_INSP.includes(i.status) && HA.days(i.date) >= -7); if (!I.length) { HA.toast('No inspections in the last 7 days'); return; } report(p, I, `Weekly site progress · ${p.name} · week to ${HA.fdy(HA.today())}`); };

  HA.WS = HA.WS || {}; HA.WS.site = siteTab;
  HA.A.installapp = () => window.HA_install ? window.HA_install() : HA.toast('Use your browser menu → Install app');

  // ---------- project overview: site summary card ----------
  const baseGal = HA.gallery;
  HA.gallery = p => {
    const X = P(p.id), L = lastDone(p.id), N = nextInsp(p.id), D = db();
    const card = X.rooms.length ? (() => { const st = X.tasks.map(t => SI.taskState(D, t)), done = st.filter(SI.isDone).length, open = X.finds.filter(SI.openFinding).length; return `<div class="card sisumm" style="margin-top:22px"><h2>Site Intelligence <button data-a="sigo" data-p="${esc(p.id)}" data-id="ov">Open</button></h2><div class="row" style="gap:22px"><span><b>${pct(done, X.tasks.length)}%</b> <span class="note">of site work done (${done}/${X.tasks.length})</span></span><span><b>${open}</b> <span class="note">open issues</span></span><span class="note">Last inspection ${L ? HA.fd(L.date) : 'none'}${N ? ` · next ${HA.fd(N.date)}` : ''}</span></div></div>`; })() : '';
    return card + (baseGal ? baseGal(p) : '');
  };

  // ---------- Action Centre ----------
  const baseItems = HA.actionItems;
  if (!HA.CATS_A.includes('Site inspections')) HA.CATS_A.splice(3, 0, 'Site inspections');
  HA.actionItems = () => {
    const I = baseItems(), D = db(), me = D.me, boss = HA.isBoss(), X = [];
    const add = o => { const r = D.resolved[o.key]; if (r && (r === 'done' || HA.days(r) > 0)) return; o.asg = D.assigned[o.key]; o.cat = 'Site inspections'; X.push(o); };
    D.projects.filter(p => !['Archived', 'Completed'].includes(p.stage)).forEach(p => {
      const ld = HA.lead(p), XX = P(p.id); if (!XX.rooms.length && !XX.insps.length) return;
      XX.insps.forEach(i => {
        const pend = XX.finds.filter(f => f.insp === i.id && reviewState(f) === 'pending');
        if (pend.length) { const def = pend.filter(f => f.status === 'Potential defect').length; add({ key: 'sirev:' + i.id + ':' + pend.length, pri: def ? 1 : 2, pid: p.id, owner: ld, what: `${pend.length} AI finding${pend.length > 1 ? 's' : ''} to review from the ${HA.fd(i.date)} inspection`, why: `${p.name}: ${def ? def + ' possible defect' + (def > 1 ? 's' : '') + ', ' : ''}${pend.filter(f => f.kind === 'sequence').length ? 'work out of sequence, ' : ''}${pend.length} item${pend.length > 1 ? 's' : ''} only an AI has looked at.`, who: `${HA.pname(ld)} reviews`, action: 'Approve, correct or reject each finding', urgency: HA.rel(i.date), btns: [['sigo', 'Review findings', 'find'], ['assign', 'Delegate']] }); }
        if (!DONE_INSP.includes(i.status) && HA.days(i.date) < 0) add({ key: 'silate:' + i.id + ':' + i.date, pri: 1, pid: p.id, owner: ld, what: `Site inspection on ${HA.fd(i.date)} not submitted`, why: `${p.name}: ${HA.pname(i.inspector)} was due to inspect ${(i.rooms || []).length} room${(i.rooms || []).length > 1 ? 's' : ''}. ${SI.completeness(i)}% of the evidence is in.`, who: `${HA.pname(i.inspector)} · ${HA.pname(ld)} follows up`, action: 'Call the inspector or reschedule', urgency: 'Was due ' + HA.fd(i.date), btns: [['siopen', 'Open inspection', i.id], ['assign', 'Assign follow-up']] });
        const miss = (i.checkpoints || []).filter(c => !SI.cpDone(c));
        if (DONE_INSP.includes(i.status) && i.status !== 'Reviewed' && miss.length && HA.days(i.date) >= -14) add({ key: 'simiss:' + i.id, pri: 2, pid: p.id, owner: ld, what: `Reinspection needed: ${miss.length} checkpoint${miss.length > 1 ? 's' : ''} missing`, why: `${p.name}, ${HA.fd(i.date)}: ${miss.map(c => c.title + (c.skipped ? ` (${c.skipped})` : '')).slice(0, 3).join('; ')}.`, who: HA.pname(ld), action: 'Include these in the next inspection', urgency: HA.rel(i.date), btns: [['sisched2', 'Schedule inspection', p.id], ['resolve', 'Dismiss']] });
        if (i.aiError) add({ key: 'siai:' + i.id + ':' + i.aiError.slice(0, 20), pri: 1, pid: p.id, owner: ld, what: `AI analysis failed for the ${HA.fd(i.date)} inspection`, why: i.aiError, who: HA.pname(ld), action: 'Run the analysis again', urgency: 'Now', btns: [['siopen', 'Open inspection', i.id]] });
      });
      XX.finds.filter(f => reviewState(f) !== 'pending' && effStatus(f) === 'Potential defect' && SI.openFinding(f) && !f.actionTask).forEach(f => add({ key: 'sidef:' + f.id, pri: 0, pid: p.id, owner: ld, what: `Defect without a corrective action: ${task(f.task)?.name || rname(f.room)}`, why: `${p.name}, ${rname(f.room)}: ${f.obs}`, who: `${task(f.task)?.contractor || 'Contractor'} · ${HA.pname(ld)} assigns`, action: f.action || 'Assign a corrective action', urgency: 'Found ' + HA.fd((f.at || '').slice(0, 10)), btns: [['siact', 'Assign action', f.id], ['resolve', 'Mark resolved']] }));
      SI.outOfSequence(D, p.id).forEach(o => add({ key: 'siseq:' + o.t.id + ':' + o.st.s, pri: 1, pid: p.id, owner: ld, what: `${o.t.name} started before ${o.b[0].name}`, why: `${p.name}, ${rname(o.t.room)}: ${o.t.name} ${SI.stPhrase(o.st.s)} but ${o.b.map(b => b.name).join(' and ')} ${o.b.length > 1 ? 'are' : 'is'} not done or recorded.`, who: `${o.t.contractor || 'Contractor'} · ${HA.pname(ld)}`, action: 'Check at site and record the missing step', urgency: 'Now', btns: [['sigo', 'Open workflow', 'work'], ['resolve', 'Accept']] }));
      if (HA.can('projects')) XX.mats.forEach(m => matFlags(m).filter(f => f[0] === 'r').forEach((f, k) => add({ key: 'simat:' + m.id + ':' + k + ':' + (m.counted ?? '') + (m.remaining ?? ''), pri: 2, pid: p.id, owner: ld, what: `Material discrepancy: ${m.name}`, why: `${p.name}: ${f[1]}.`, who: `${m.supplier || 'Supplier'} · ${HA.pname(ld)}`, action: 'Recount at site or correct the records', urgency: m.date ? 'Last delivery ' + HA.fd(m.date) : '', btns: [['sigo', 'Open materials', 'mat'], ['resolve', 'Mark checked']] })));
    });
    const mine = boss ? X : X.filter(i => i.owner === me);
    return I.concat(mine).sort((a, b) => a.pri - b.pri || a.cat.localeCompare(b.cat));
  };
  HA.A.ac_sigo = el => go(el.dataset.pid, el.dataset.id);
  HA.A.ac_siopen = el => { const i = insp(el.dataset.id); go(i.pid, 'insp'); setTimeout(() => HA.A.siinspv({ dataset: { id: i.id } }), 60); };
  HA.A.ac_siact = el => { const f = find(el.dataset.id); go(f.pid, 'find', { rv: 'all' }); setTimeout(() => HA.A.siaction({ dataset: { id: f.id } }), 60); };
  HA.A.ac_sisched2 = el => { go(el.dataset.id, 'insp'); setTimeout(() => HA.A.sisched({ dataset: { id: el.dataset.id } }), 60); };

  // notifications: submitted inspections and inspections assigned to me
  const baseN = HA.notifs;
  HA.notifs = () => {
    const N = baseN(), D = db(), me = D.me;
    D.siinsp.forEach(i => {
      const p = HA.proj(i.pid); if (!p) return;
      if (i.inspector === me && !DONE_INSP.includes(i.status) && HA.days(i.date) <= 1 && HA.days(i.date) >= -1) N.push({ k: 'sia' + i.id, t: `Site inspection assigned: ${p.name}`, s: `${HA.rel(i.date)} · ${(i.checkpoints || []).length} checkpoints`, h: 'p-' + p.id, o: 0 });
      if (i.submitted && HA.days(i.submitted.slice(0, 10)) >= -2 && (HA.isBoss() || HA.lead(p) === me)) N.push({ k: 'sis' + i.id, t: `Inspection submitted: ${p.name}`, s: `${HA.pname(i.inspector)} · ${SI.completeness(i)}% evidence`, h: 'p-' + p.id, o: 0 });
    });
    return N;
  };

  // ---------- assistant: site questions answered from the records ----------
  HA.siteAsk = (raw) => {
    const q = ' ' + String(raw).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
    const D = db(), withSite = D.projects.filter(p => D.sirooms.some(r => r.pid === p.id));
    if (!withSite.length || / site visits? | meeting| appointment/.test(q)) return null;
    const siteWord = / (site|sites|inspect\w*|ready for|defects?|completed since|since last inspection|before and after) /.test(q);
    const roomWord = D.sirooms.some(r => r.name.length > 4 && q.includes(' ' + r.name.toLowerCase() + ' '));
    const catWord = / (electrical|plumbing|ceiling|flooring|painting|waterproofing|hvac|wiring) /.test(q) && / (pending|remaining|left|show|incomplete|done|ready|status) /.test(q);
    if (!(siteWord || roomWord || catWord)) return null;
    const lastI = x => (D.siinsp.filter(i => i.pid === x.id && DONE_INSP.includes(i.status)).map(i => i.date).sort().pop() || '');
    const byRoom = withSite.filter(x => D.sirooms.some(r => r.pid === x.id && q.includes(' ' + r.name.toLowerCase().replace(/ room$/, ''))));
    const here = withSite.find(x => location.hash === '#p-' + x.id);
    const p = withSite.find(x => q.includes(' ' + x.name.toLowerCase().split(' ')[0] + ' ') || q.includes(x.name.toLowerCase())) || (withSite.length === 1 ? withSite[0] : null) || (byRoom.length === 1 ? byRoom[0] : null) || here || withSite.slice().sort((a, b) => lastI(b).localeCompare(lastI(a)))[0];
    if (!p) return `Site Intelligence is set up on ${withSite.map(x => `<a class="ask-l" href="#p-${esc(x.id)}">${esc(x.name)}</a>`).join(', ')}. Which project do you mean?`;
    const X = P(p.id), st = t => SI.taskState(D, t), link = `<a class="ask-l" href="#p-${esc(p.id)}">${esc(p.name)}</a>`, src = '<span class="ask-src">From the inspection records and reviewed findings.</span>';
    const R = X.rooms.find(r => q.includes(' ' + r.name.toLowerCase().replace(/ room$/, '')) ), L = X.insps.filter(i => DONE_INSP.includes(i.status));
    const li = a => `<ul class="ask-ul">${a.map(x => `<li>${x}</li>`).join('')}</ul>`;
    const m = q.match(/ready for ([a-z ]+?)( | \?)?$/) || q.match(/ready for ([a-z]+)/);
    if (m) {
      const want = m[1].trim(), w0 = want.split(' ')[0].replace(/ing$/, ''), inRoom = X.tasks.filter(t => !R || t.room === R.id);
      let T = inRoom.filter(t => t.name.toLowerCase().includes(w0) || t.cat.toLowerCase().includes(w0));
      if (!T.length && /paint|putty|finish/.test(want)) T = inRoom.filter(t => t.cat === 'Walls' || t.cat === 'Painting');
      if (!T.length) return `I couldn't find a “${esc(want)}” task${R ? ' in the ' + esc(R.name.toLowerCase()) : ''} on ${link}.`;
      return T.map(t => { const r = SI.readyFor(D, t); return `<b>${esc(rname(t.room))}</b>: ${r.ready ? `ready for ${esc(t.name.toLowerCase())}. Everything it depends on is done or appears done.` : `not ready for ${esc(t.name.toLowerCase())}. Still waiting on ${r.b.map(b => `${esc(b.name)} (${esc(st(b).s.toLowerCase())})`).join(', ')}.`}`; }).join('<br>') + src;
    }
    if (/ (since last|completed since|what changed|compare|new progress) /.test(q)) {
      if (L.length < 2) return `${link} has ${L.length} submitted inspection${L.length === 1 ? '' : 's'}, so there's nothing to compare yet.`;
      const [a, b] = [L[1], L[0]], ch = X.tasks.map(t => { const fa = D.sifind.filter(f => f.insp === a.id && f.task === t.id && reviewState(f) !== 'rejected' && f.kind !== 'sequence')[0], fb = D.sifind.filter(f => f.insp === b.id && f.task === t.id && reviewState(f) !== 'rejected' && f.kind !== 'sequence')[0]; return fb && (!fa || effStatus(fa) !== effStatus(fb)) ? `${esc(rname(t.room))}: <b>${esc(t.name)}</b> ${fa ? esc(effStatus(fa).toLowerCase()) + ' → ' : ''}${esc(effStatus(fb).toLowerCase())}` : null; }).filter(Boolean);
      return `Between ${HA.fd(a.date)} and ${HA.fd(b.date)} on ${link}:${ch.length ? li(ch) : ' no change recorded in the findings.'}${src}`;
    }
    if (/ (not been inspected|not inspected|havent been|haven't been|uninspected|missed|which areas) /.test(q)) {
      const recent = new Set(L.filter(i => HA.days(i.date) >= -14).flatMap(i => i.rooms || [])), skipped = L[0] ? (L[0].checkpoints || []).filter(c => !SI.cpDone(c)) : [];
      const notR = X.rooms.filter(r => !recent.has(r.id)), notT = X.tasks.filter(t => st(t).s === 'Not inspected');
      return `On ${link}: ${notR.length ? `rooms not inspected in the last two weeks: ${notR.map(r => esc(r.name)).join(', ')}.` : 'every room was inspected in the last two weeks.'} ${skipped.length ? `The last inspection missed ${skipped.map(c => esc(c.title) + (c.skipped ? ' (' + esc(c.skipped) + ')' : '')).join(', ')}.` : ''} ${notT.length} task${notT.length === 1 ? ' has' : 's have'} no finding at all yet.${src}`;
    }
    const cat = SI.CATS.find(c => q.includes(' ' + c.toLowerCase()));
    if (cat && / (pending|remaining|left|incomplete|show|all|what) /.test(q)) {
      const T = X.tasks.filter(t => t.cat === cat && !SI.isDone(st(t)));
      return T.length ? `Pending ${cat.toLowerCase()} work on ${link}:${li(T.map(t => `${esc(rname(t.room))}: <b>${esc(t.name)}</b> · ${esc(st(t).s.toLowerCase())}${t.contractor ? ' · ' + esc(t.contractor) : ''}`))}${src}` : `All ${cat.toLowerCase()} work on ${link} is done or appears done.${src}`;
    }
    if (/ (incomplete|remain|remaining|left|pending) /.test(q)) { const T = X.tasks.filter(t => !SI.isDone(st(t))); return `${T.length} of ${X.tasks.length} tasks on ${link} are not done yet${T.length ? ':' + li(T.slice(0, 10).map(t => `${esc(rname(t.room))}: ${esc(t.name)} · ${esc(st(t).s.toLowerCase())}`)) + (T.length > 10 ? `<p>…and ${T.length - 10} more on the Workflow tab.</p>` : '') : '.'}${src}`; }
    if (/ (issue|issues|attention|defect|problem|urgent|immediate) /.test(q)) { const F = X.finds.filter(SI.openFinding); return F.length ? `Open site issues on ${link}:${li(F.slice(0, 8).map(f => `${esc(effStatus(f))}: ${esc(task(f.task)?.name || SI.KIND[f.kind])} in ${esc(rname(f.room))}${reviewState(f) === 'pending' ? ' <i>(AI, not reviewed)</i>' : ''}`))}${src}` : `No open site issues on ${link}.${src}`; }
    if (/ (schedule|on track|progressing|behind|late|delay) /.test(q)) { const late = X.tasks.filter(t => !SI.isDone(st(t)) && t.end && HA.days(t.end) < 0); return `${link}: ${late.length ? `${late.length} task${late.length > 1 ? 's are' : ' is'} past the planned completion date:${li(late.slice(0, 8).map(t => `${esc(rname(t.room))}: ${esc(t.name)}, planned ${HA.fd(t.end)} · ${esc(st(t).s.toLowerCase())}`))}` : 'no site task is past its planned date.'}${src}`; }
    if (/ (report|weekly) /.test(q)) return `Open ${link} → Site Intelligence → Reports for the weekly progress report and each inspection report. They print to PDF.`;
    const done = X.tasks.filter(t => SI.isDone(st(t))).length, open = X.finds.filter(SI.openFinding), last = L[0];
    return `<b>${esc(p.name)}</b>: ${done} of ${X.tasks.length} site tasks are done or appear done across ${X.rooms.length} rooms. ${last ? `Last inspection ${HA.fd(last.date)} by ${esc(HA.first(last.inspector))}${last.summary ? ': ' + esc(last.summary) : '.'}` : 'No inspection yet.'} ${open.length ? `${open.length} open issue${open.length > 1 ? 's' : ''}.` : ''} ${link}${src}`;
  };
})();
