// Modules added after the meeting with Harsha:
// drawing register (released vs executed at site), site changes, WhatsApp feed and open questions,
// stage-wise fee schedule and fee claimability, office PC usage reports, and new Action Centre alerts.
(function () {
  const db = HA.db, esc = HA.esc;
  const ph = HA.ph;
  const lead = p => (p ? HA.lead(p) : HA.P0());
  const chip = (t, c) => `<span class="pill ${c || ''}">${esc(t)}</span>`;
  const empty = t => `<p class="empty">${t}</p>`;
  const dtl = s => s ? HA.fd(s.slice(0, 10)) + (s.length > 10 ? ' ' + s.slice(11, 16) : '') : '';
  const hoursAgo = s => (Date.now() - new Date(s).getTime()) / 36e5;

  // ---------- fee claimability ----------
  const stageList = p => (p.stages && p.stages.length ? p.stages : HA.STAGES);
  HA.reached = (p, trig) => {
    if (p.stage === 'Completed') return true;
    const L = stageList(p), cur = L.indexOf(p.stage); let t = L.indexOf(trig);
    if (t < 0) t = HA.STAGES.indexOf(trig);
    return cur > -1 && t > -1 && cur >= t;
  };
  HA.feeStatus = fs => {
    if (fs.inv) {
      const i = db().invoices.find(x => x.id === fs.inv);
      if (i) { const t = HA.invT(i); return t.status === 'Paid' ? 'Received' : 'Invoiced'; }
    }
    const p = HA.proj(fs.pid); return p && HA.reached(p, fs.trigger) ? 'Claimable' : 'Not due';
  };
  const FCOL = { Received: 'var(--sage)', Invoiced: 'var(--sky)', Claimable: 'var(--amber)', 'Not due': 'var(--stone)' };
  const FPILL = { Received: 'ok', Invoiced: 'b', Claimable: 'w', 'Not due': '' };
  HA.claimOf = pid => {
    const S = db().feestages.filter(f => f.pid === pid).sort((a, b) => a.k - b.k), o = { Received: 0, Invoiced: 0, Claimable: 0, 'Not due': 0, total: 0, rows: S };
    S.forEach(f => { const s = HA.feeStatus(f); o[s] += f.amount; o.total += f.amount; });
    return o;
  };
  const stackBar = o => `<div class="mbar">${['Received', 'Invoiced', 'Claimable', 'Not due'].map(k => o.total ? `<i style="width:${o[k] / o.total * 100}%;background:${FCOL[k]}" title="${esc(k)}: ${esc(HA.inr(o[k]))}"></i>` : '').join('')}</div>`;
  const feeLegend = () => `<div class="lg" style="margin-top:8px">${['Received', 'Invoiced', 'Claimable', 'Not due'].map(k => `<span><i style="background:${FCOL[k]}"></i>${k === 'Claimable' ? 'Claimable now' : k === 'Invoiced' ? 'Invoiced, unpaid' : k}</span>`).join('')}</div>`;

  HA.V.claim = () => {
    const D = db(), P = D.projects.filter(p => p.fee && !['Archived'].includes(p.stage));
    const withS = P.filter(p => D.feestages.some(f => f.pid === p.id)), without = P.filter(p => !D.feestages.some(f => f.pid === p.id) && HA.state(p) !== 'Completed');
    const tot = { Received: 0, Invoiced: 0, Claimable: 0, 'Not due': 0 };
    const C = withS.map(p => { const o = HA.claimOf(p.id); Object.keys(tot).forEach(k => tot[k] += o[k]); return [p, o]; });
    const claimRows = [];
    C.forEach(([p, o]) => o.rows.forEach(f => { if (HA.feeStatus(f) === 'Claimable') claimRows.push([p, f]); }));
    return `<div class="kpis"><div class="kpi hl"><b>${HA.cr(tot.Claimable)}</b><span>Claimable now</span><span style="display:block;font-size:12px">stages reached, not yet invoiced</span></div><div class="kpi"><b>${HA.cr(tot.Invoiced)}</b><span>Invoiced, unpaid</span></div><div class="kpi"><b>${HA.cr(tot.Received)}</b><span>Received</span></div><div class="kpi"><b>${HA.cr(tot['Not due'])}</b><span>Not due yet</span></div></div>
    <div class="card" style="margin-bottom:18px"><h2>Bill these now</h2>${claimRows.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Project</th><th>Stage</th><th class="num">Share</th><th class="num">Amount</th><th></th></tr></thead><tbody>${claimRows.map(([p, f]) => `<tr><td><a href="#p-${esc(p.id)}">${esc(p.name)}</a></td><td>${esc(f.stage)}</td><td class="num">${esc(f.pct)}%</td><td class="num">${HA.inr(f.amount)}</td><td><button class="btn s" data-a="fsinvoice" data-id="${esc(f.id)}">Raise invoice</button></td></tr>`).join('')}</tbody></table></div>` : empty('Nothing to bill right now. Every stage that has been reached is already invoiced.')}</div>
    <div class="card"><h2>Fee position by project</h2>${C.length ? C.map(([p, o]) => `<div style="margin:12px 0"><div class="row" style="justify-content:space-between"><a href="#p-${esc(p.id)}" style="font-weight:500">${esc(p.name)}</a><span class="note">${o.Claimable ? `<b style="color:var(--amber)">${HA.cr(o.Claimable)} claimable</b> · ` : ''}${HA.cr(o.Received)} of ${HA.cr(o.total)} received</span></div>${stackBar(o)}</div>`).join('') + feeLegend() : empty('No fee schedules yet. Add one from a project\'s Fee schedule tab.')}
    ${without.length ? `<p class="note" style="margin-top:16px">No fee schedule yet: ${without.map(p => `<a href="#p-${esc(p.id)}" data-a="fsgo" data-id="${esc(p.id)}">${esc(p.name)}</a>`).join(', ')}.</p>` : ''}</div>`;
  };
  HA.A.fsgo = el => { HA.ui.ws[el.dataset.id] = 'fees'; };

  const feesTab = p => {
    const o = HA.claimOf(p.id);
    if (!o.rows.length) return `<div class="card"><h2>Fee schedule</h2><p>Split the ${p.fee ? HA.cr(p.fee) : ''} fee into stages. Each stage becomes <b>claimable</b> when the project reaches it, so you always know what you can bill.</p><div class="row"><button class="btn" data-a="fsstd" data-id="${esc(p.id)}">Use the standard schedule</button><button class="btn g" data-a="fsadd" data-id="${esc(p.id)}">Add stages one by one</button></div></div>`;
    const pctTot = o.rows.reduce((a, f) => a + +f.pct, 0);
    return `<div class="kpis"><div class="kpi hl"><b>${HA.cr(o.Claimable)}</b><span>Claimable now</span></div><div class="kpi"><b>${HA.cr(o.Invoiced)}</b><span>Invoiced, unpaid</span></div><div class="kpi"><b>${HA.cr(o.Received)}</b><span>Received</span></div><div class="kpi"><b>${HA.cr(o['Not due'])}</b><span>Not due yet</span></div></div>
    <div class="card" style="margin-bottom:18px">${stackBar(o)}${feeLegend()}</div>
    <div class="card"><h2>Fee schedule <button data-a="fsadd" data-id="${esc(p.id)}">+ Add stage</button></h2>${pctTot !== 100 ? `<p class="note" style="color:var(--amber)">Stages add up to ${pctTot}%, not 100%.</p>` : ''}
    <div class="scroll"><table class="stack"><thead><tr><th>Stage</th><th>Due when the project reaches</th><th class="num">Share</th><th class="num">Amount</th><th>Status</th><th></th></tr></thead><tbody>${o.rows.map(f => { const s = HA.feeStatus(f), inv = f.inv && db().invoices.find(i => i.id === f.inv); return `<tr><td><button class="lk" style="background:none;border:0;padding:0;text-align:left" data-a="fsedit" data-id="${esc(f.id)}">${esc(f.stage)}</button></td><td>${esc(f.trigger)}</td><td class="num">${esc(f.pct)}%</td><td class="num">${HA.inr(f.amount)}</td><td>${chip(s === 'Claimable' ? 'Claimable now' : s, FPILL[s])}${inv ? `<div class="note">${esc(inv.no)}</div>` : ''}</td><td>${s === 'Claimable' && HA.can('finance') ? `<button class="btn s" data-a="fsinvoice" data-id="${esc(f.id)}">Raise invoice</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div></div>`;
  };
  HA.A.fsstd = el => {
    const p = HA.proj(el.dataset.id), D = db();
    HA.FEE_STD.forEach(([stage, pct, trigger], k) => D.feestages.push({ id: HA.nid('fs'), pid: p.id, k, stage, pct, amount: Math.round((p.fee || 0) * pct / 100), trigger, inv: '' }));
    HA.act('invoice', 'Fee schedule set up for ' + p.name, p.id); HA.save(); HA.render(); HA.toast('Standard fee schedule added. Edit any stage to change it.');
  };
  const fsForm = (f, pid) => {
    const p = HA.proj(pid || f.pid), D = db();
    HA.form(f ? 'Edit fee stage' : 'Add fee stage', [
      { k: 'stage', l: 'Stage name', req: 1, full: 1 }, { k: 'pct', l: 'Share of fee (%)', t: 'number', req: 1 },
      { k: 'amount', l: 'Amount (₹), leave 0 to use the share', t: 'number' },
      { k: 'trigger', l: 'Becomes claimable when the project reaches', t: 'select', o: stageList(p), req: 1 },
      { k: 'inv', l: 'Linked invoice', t: 'select', o: D.invoices.filter(i => i.pid === p.id).map(i => [i.id, `${i.no} · ${i.items[0]?.d || ''} · ${HA.inr(i.items[0]?.amt || 0)}`]), blank: 'Not invoiced yet' }
    ], f || { k: D.feestages.filter(x => x.pid === p.id).length }, o => {
      if (!(o.pct > 0) || o.pct > 100) { HA.$('ferr').textContent = 'Share must be between 1 and 100%.'; return false; }
      const rec = { stage: o.stage, pct: o.pct, amount: o.amount > 0 ? o.amount : Math.round((p.fee || 0) * o.pct / 100), trigger: o.trigger, inv: o.inv };
      if (f) Object.assign(f, rec); else D.feestages.push(Object.assign({ id: HA.nid('fs'), pid: p.id, k: D.feestages.filter(x => x.pid === p.id).length }, rec));
    }, { del: f ? () => { D.feestages = D.feestages.filter(x => x.id !== f.id); } : null });
  };
  HA.A.fsadd = el => fsForm(null, el.dataset.id);
  HA.A.fsedit = el => fsForm(db().feestages.find(f => f.id === el.dataset.id));
  HA.A.fsinvoice = el => {
    const f = db().feestages.find(x => x.id === el.dataset.id), p = HA.proj(f.pid);
    HA._onInvoice = inv => { if (inv.pid === f.pid) { f.inv = inv.id; } HA._onInvoice = null; };
    HA.F.invoice(null, { pid: f.pid, desc: f.stage, amt: f.amount, cat: p.incomeCat });
  };

  // ---------- drawing register ----------
  const drawTab = p => {
    const D = db(), L = D.drawings.filter(d => d.pid === p.id), f = (HA.ui.dw = HA.ui.dw || {})[p.id] || 'all';
    const by = Object.create(null); L.forEach(d => { (by[d.disc] = by[d.disc] || []).push(d); });
    const rel = L.length, exe = L.filter(d => d.executed).length;
    const V = f === 'pending' ? L.filter(d => !d.executed) : L;
    const groups = HA.DISC.filter(k => by[k]).concat(Object.keys(by).filter(k => !HA.DISC.includes(k)));
    return `<div class="kpis"><div class="kpi"><b>${rel}</b><span>Drawings released</span></div><div class="kpi"><b>${exe}</b><span>Built at site</span></div><div class="kpi hl"><b>${rel - exe}</b><span>Released, not built yet</span></div></div>
    <div class="grid g2" style="margin-bottom:18px"><div class="card"><h2>Released vs built, by discipline</h2>${groups.length ? `<div class="bars">${groups.map(k => { const a = by[k].length, b = by[k].filter(d => d.executed).length; return `<div class="br"><span>${esc(k)}</span><div class="tr" style="position:relative"><i style="width:100%;background:var(--stone)"></i><i style="position:absolute;left:0;top:0;width:${b / a * 100}%;background:var(--sage)"></i></div><span>${b} of ${a}</span></div>`; }).join('')}</div><div class="lg" style="margin-top:8px"><span><i style="background:var(--sage)"></i>Built at site</span><span><i style="background:var(--stone)"></i>Released only</span></div>` : empty('No drawings yet.')}</div>
    <div class="card"><h2>What this tracks</h2><p class="note" style="margin-top:0">A drawing being released doesn't mean it's built. Mark each drawing as <b>built at site</b> after the site visit confirms it. The gap is what still needs attention on site.</p><div class="row"><button class="btn" data-a="dwadd" data-id="${esc(p.id)}">${HA.icon('plus')}Add drawing</button></div></div></div>
    <div class="card"><div class="row" style="justify-content:space-between;margin-bottom:6px"><h2 style="margin:0">Drawing register</h2><div class="seg mini" role="group"><button data-a="dwf" data-id="${esc(p.id)}" data-f="all" aria-pressed="${f === 'all'}">All</button><button data-a="dwf" data-id="${esc(p.id)}" data-f="pending" aria-pressed="${f === 'pending'}">Not built yet</button></div></div>
    ${V.length ? `<div class="scroll"><table class="stack"><thead><tr><th>No.</th><th>Title</th><th>Discipline</th><th>Rev</th><th>Released</th><th>At site</th></tr></thead><tbody>${V.sort((a, b) => (a.disc + a.no).localeCompare(b.disc + b.no)).map(d => `<tr><td>${esc(d.no)}</td><td><button class="lk" style="background:none;border:0;padding:0;text-align:left" data-a="dwedit" data-id="${esc(d.id)}">${esc(d.title)}</button>${d.note ? `<div class="note">${esc(d.note)}</div>` : ''}</td><td>${esc(d.disc)}</td><td>${esc(d.rev)}</td><td>${HA.fd(d.released)}</td><td>${d.executed ? `<span class="pill ok">Built ${HA.fd(d.executed)}</span> <button class="lk" style="background:none;border:0;font-size:12px" data-a="dwundo" data-id="${esc(d.id)}">undo</button>` : `<button class="btn s g" data-a="dwexec" data-id="${esc(d.id)}">Mark built</button>`}</td></tr>`).join('')}</tbody></table></div>` : empty(f === 'pending' ? 'Everything released is built at site.' : 'No drawings in the register yet. Add them here or import the drawing list from Excel.')}</div>`;
  };
  HA.A.dwf = el => { HA.ui.dw[el.dataset.id] = el.dataset.f; HA.render(); };
  HA.A.dwexec = el => { const d = db().drawings.find(x => x.id === el.dataset.id); d.executed = HA.today(); HA.act('drawing', `${d.no} ${d.title} built at site`, d.pid); HA.save(); HA.render(); HA.toast(d.no + ' marked as built at site'); };
  HA.A.dwundo = el => { const d = db().drawings.find(x => x.id === el.dataset.id); d.executed = ''; HA.save(); HA.render(); };
  const dwForm = (d, pid) => HA.form(d ? 'Edit drawing ' + d.no : 'Add drawing', [
    { k: 'no', l: 'Drawing number', req: 1 }, { k: 'title', l: 'Title', req: 1 }, { k: 'disc', l: 'Discipline', t: 'select', o: HA.DISC, req: 1 },
    { k: 'rev', l: 'Revision', def: 'R0' }, { k: 'released', l: 'Released on', t: 'date', def: HA.today() }, { k: 'executed', l: 'Built at site on (leave blank if not yet)', t: 'date' },
    { k: 'note', l: 'Note', full: 1 }
  ], d, o => { if (d) Object.assign(d, o); else { db().drawings.push(Object.assign({ id: HA.nid('dw'), pid }, o)); HA.act('drawing', `${o.no} ${o.title} released (${o.rev})`, pid); } },
  { del: d ? () => { db().drawings = db().drawings.filter(x => x.id !== d.id); } : null });
  HA.A.dwadd = el => dwForm(null, el.dataset.id);
  HA.A.dwedit = el => dwForm(db().drawings.find(x => x.id === el.dataset.id));

  // ---------- site changes ----------
  const stepIdx = c => HA.CH_STEPS.indexOf(c.step);
  const chCard = c => {
    const i = stepIdx(c), next = HA.CH_STEPS[i + 1];
    return `<div class="chg"><div class="row" style="justify-content:space-between;gap:8px"><span class="note">${HA.fd(c.date)} · ${esc(c.source)} · raised by ${esc(c.raisedBy)}</span>${i === 3 ? chip('Closed', 'ok') : chip(c.step, i === 0 ? 'w' : 'c')}</div>
    <h3><button class="lk" style="background:none;border:0;padding:0;text-align:left;font:inherit" data-a="chedit" data-id="${esc(c.id)}">${esc(c.desc)}</button></h3>
    <div class="steps">${HA.CH_STEPS.map((s, k) => `<div class="${k <= i ? 'on' : ''}"><i></i><span>${s}</span><small>${[c.date, c.confirmed, c.revised, c.verified][k] ? HA.fd([c.date, c.confirmed, c.revised, c.verified][k]) : ''}</small></div>`).join('')}</div>
    <div class="note">Affects: ${c.affects.map(a => esc(a)).join(', ') || '—'}${c.drawings?.length ? ' · Drawings: ' + c.drawings.map(esc).join(', ') : ''}${c.cost ? ' · ' + esc(c.cost) : ''} · Logged by ${esc(HA.pname(c.loggedBy))}</div>
    ${next ? `<div class="row" style="margin-top:8px"><button class="btn s" data-a="chadv" data-id="${esc(c.id)}">Mark: ${esc(next.toLowerCase())}</button></div>` : ''}</div>`;
  };
  const changesTab = p => {
    const L = db().changes.filter(c => c.pid === p.id).sort((a, b) => b.date.localeCompare(a.date)), open = L.filter(c => stepIdx(c) < 3);
    return `<div class="kpis"><div class="kpi hl"><b>${open.length}</b><span>Open changes</span></div><div class="kpi"><b>${open.filter(c => stepIdx(c) === 0).length}</b><span>Waiting for client confirmation</span></div><div class="kpi"><b>${open.filter(c => stepIdx(c) === 1).length}</b><span>Drawings to revise</span></div><div class="kpi"><b>${open.filter(c => stepIdx(c) === 2).length}</b><span>To verify at site</span></div></div>
    <div class="card"><h2>Site changes and add-ons <button data-a="chadd" data-id="${esc(p.id)}">+ Log a change</button></h2><p class="note" style="margin-top:0">Every change the client asks for at site is logged, confirmed by the client in writing, pushed to the affected drawings, and closed only when it's checked at site.</p>
    ${L.length ? L.map(chCard).join('') : empty('No site changes logged for this project.')}</div>`;
  };
  HA.A.chadv = el => {
    const c = db().changes.find(x => x.id === el.dataset.id), i = stepIdx(c), k = ['date', 'confirmed', 'revised', 'verified'][i + 1];
    c.step = HA.CH_STEPS[i + 1]; c[k] = HA.today();
    HA.act('drawing', `Site change ${c.step.toLowerCase()}: ${c.desc}`, c.pid); HA.save(); HA.render(); HA.toast('Site change: ' + c.step.toLowerCase());
  };
  const chForm = (c, pid) => HA.form(c ? 'Edit site change' : 'Log a site change', [
    { k: 'desc', l: 'What changed?', t: 'textarea', req: 1 }, { k: 'raisedBy', l: 'Raised by', req: 1 }, { k: 'source', l: 'Where', t: 'select', o: ['Site meeting', 'WhatsApp', 'Call', 'Email', 'Studio meeting'] },
    { k: 'date', l: 'Date', t: 'date', def: HA.today() }, { k: 'affects', l: 'Affects', t: 'checks', o: HA.DISC },
    { k: 'drawings', l: 'Drawings affected (numbers, comma separated)', full: 1 }, { k: 'cost', l: 'Cost impact', full: 1 },
    { k: 'step', l: 'Status', t: 'select', o: HA.CH_STEPS, def: 'Logged' }
  ], c ? Object.assign({}, c, { drawings: (c.drawings || []).join(', ') }) : null, o => {
    const rec = Object.assign({}, o, { drawings: o.drawings.split(',').map(s => s.trim()).filter(Boolean) });
    if (c) Object.assign(c, rec); else { db().changes.push(Object.assign({ id: HA.nid('ch'), pid, loggedBy: db().me, confirmed: '', revised: '', verified: '' }, rec)); HA.act('drawing', 'Site change logged: ' + o.desc, pid); }
  }, { del: c ? () => { db().changes = db().changes.filter(x => x.id !== c.id); } : null });
  HA.A.chadd = el => chForm(null, el.dataset.id);
  HA.A.chedit = el => chForm(db().changes.find(x => x.id === el.dataset.id));

  // ---------- WhatsApp feed and open questions ----------
  const TAGS = { question: ['Question', 'w'], answer: ['Answer', 'ok'], change: ['Site change', 'c'], task: ['Task', 'b'], update: ['Update', ''], approval: ['Needs Harsha', 'r'] };
  const KIND = { voice: '🎙', photo: '📷', text: '' };
  const waTab = p => {
    const D = db(), g = D.groups.find(x => x.pid === p.id), M = D.messages.filter(m => m.pid === p.id && m.kind !== 'chat').sort((a, b) => b.at.localeCompare(a.at));
    const Q = D.questions.filter(q => q.pid === p.id), open = Q.filter(q => !q.answered).sort((a, b) => a.at.localeCompare(b.at));
    return `<div class="grid g2" style="margin-bottom:18px"><div class="card"><h2>Project WhatsApp group <button data-a="grpedit" data-id="${esc(p.id)}">${g ? 'Edit' : 'Link group'}</button></h2>${g ? `<p style="margin:0 0 6px"><b style="font-weight:500">${esc(g.name)}</b></p>${g.gid ? chip('Connected', 'ok') : chip('Waiting to connect', 'w')}<p class="note">${g.gid ? 'Messages in this group are read and sorted into this project automatically.' : 'The group will start feeding this project once it is created from the studio WhatsApp number.'}</p>` : '<p class="note" style="margin:0">No group linked yet. Each project gets its own group from the studio number.</p>'}</div>
    <div class="card"><h2>Open questions <button data-a="qadd" data-id="${esc(p.id)}">+ Add</button></h2>${open.length ? `<ul class="list">${open.map(q => { const h = hoursAgo(q.at); return `<li style="display:block"><div>${esc(q.text)}</div><div class="row" style="justify-content:space-between;margin-top:4px"><span class="note">${esc(q.by)} · ${dtl(q.at)}${h > 24 ? ` · <b style="color:var(--red)">waiting ${h > 48 ? Math.floor(h / 24) + ' days' : Math.floor(h) + ' hours'}</b>` : ''}</span><button class="btn s" data-a="qanswer" data-id="${esc(q.id)}">Answer</button></div></li>`; }).join('')}</ul>` : empty('No open questions. Everything asked has been answered.')}
    ${Q.some(q => q.answered) ? `<details style="margin-top:10px"><summary class="note">Answered (${Q.filter(q => q.answered).length})</summary><ul class="list">${Q.filter(q => q.answered).map(q => `<li style="display:block"><div>${esc(q.text)}</div><div class="note">→ ${esc(q.answer)} · ${esc(HA.pname(q.answeredBy) || q.answeredBy)} · ${dtl(q.answered)}</div></li>`).join('')}</ul></details>` : ''}</div></div>
    <div class="card"><h2>Messages</h2>${M.length ? `<div class="wafeed">${M.map(m => `<div class="wam"><div class="row" style="justify-content:space-between;gap:8px"><b style="font-weight:500">${esc(m.from)}</b><span class="note">${dtl(m.at)}</span></div><div>${HA.own(KIND, m.kind) ? HA.own(KIND, m.kind) + ' ' : ''}${esc(m.text)}</div>${m.tag && HA.own(TAGS, m.tag) ? `<div style="margin-top:4px">${chip(HA.own(TAGS, m.tag)[0], HA.own(TAGS, m.tag)[1])}</div>` : ''}</div>`).join('')}</div>` : empty('No messages yet. Once the WhatsApp group is connected, messages appear here sorted into tasks, questions and site changes.')}</div>`;
  };
  HA.A.qanswer = el => { const q = db().questions.find(x => x.id === el.dataset.id); HA.form('Answer: ' + q.text, [{ k: 'answer', l: 'Answer', t: 'textarea', req: 1 }], null, o => { q.answer = o.answer; q.answered = HA.stamp(); q.answeredBy = db().me; HA.act('approval', 'Question answered: ' + q.text, q.pid); }, { sub: 'Asked by ' + esc(q.by) }); };
  HA.A.qadd = el => HA.form('Add an open question', [{ k: 'text', l: 'Question', t: 'textarea', req: 1 }, { k: 'by', l: 'Asked by', req: 1 }, { k: 'source', l: 'Where', t: 'select', o: ['WhatsApp', 'Site meeting', 'Call', 'Email'] }], null, o => { db().questions.push(Object.assign({ id: HA.nid('q'), pid: el.dataset.id, at: HA.stamp(), answered: '', answer: '', answeredBy: '' }, o)); });
  HA.A.grpedit = el => { const D = db(), p = HA.proj(el.dataset.id), g = D.groups.find(x => x.pid === p.id); HA.form('Project WhatsApp group', [{ k: 'name', l: 'Group name', req: 1, def: 'HA · ' + p.name }, { k: 'gid', l: 'WhatsApp group ID (filled in automatically when the group is created)' }], g, o => { if (g) Object.assign(g, o); else D.groups.push(Object.assign({ id: 'g-' + p.id, pid: p.id }, o)); }, { del: g ? () => { D.groups = D.groups.filter(x => x !== g); } : null }); };

  HA.WS = { drawreg: drawTab, changes: changesTab, wa: waTab, fees: feesTab };

  // ---------- office PC usage ----------
  const PCC = { Work: 'var(--sage)', WhatsApp: '#3E7B55', Social: 'var(--red)', Other: 'var(--sand)' };
  const sumApps = recs => { const c = { Work: 0, WhatsApp: 0, Social: 0, Other: 0 }, a = Object.create(null); recs.forEach(r => Object.entries(r.apps && typeof r.apps === 'object' ? r.apps : {}).forEach(([k, v]) => { v = Number(v); if (!Number.isFinite(v) || v < 0 || v > 1440) return; const cat = HA.pcCat(k); c[cat in c ? cat : 'Other'] += v; a[k] = (a[k] || 0) + v; })); return { c, a, tot: Object.values(c).reduce((x, y) => x + y, 0) }; };
  const h = m => (m / 60).toFixed(1) + ' h';
  const toMin = s => { const [a, b] = (s || '0:0').split(':').map(Number); return a * 60 + b; };
  const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.round(m % 60)).padStart(2, '0');
  const line = pts => {
    if (pts.length < 2) return empty('Not enough days yet.');
    const W = 760, H = 180, L = 34, B = 26, lo = 40, hi = 100, x = i => L + i * (W - L - 8) / (pts.length - 1), y = v => 8 + (hi - Math.max(lo, v)) / (hi - lo) * (H - B - 8);
    const d = pts.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join(' ');
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Share of PC time on work apps by day">${[50, 75, 100].map(v => `<line x1="${L}" x2="${W - 8}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--mute)">${v}%</text>`).join('')}<path d="${d}" fill="none" stroke="var(--sage)" stroke-width="2.2"/>${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p[1])}" r="3" fill="var(--sage)"><title>${p[0]}: ${p[1]}%</title></circle>`).join('')}${pts.map((p, i) => i % Math.ceil(pts.length / 8) === 0 || i === pts.length - 1 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="var(--mute)">${p[0]}</text>` : '').join('')}</svg>`;
  };
  HA.V.pcs = () => {
    const D = db(), u = HA.ui.pc = HA.ui.pc || { per: 'week', who: 'all' };
    const dates = [...new Set(D.pcusage.map(r => r.date))].sort();
    if (!dates.length) return ph('Office PCs', 'Daily, weekly and monthly reports of how each office PC is used.') + `<div class="card"><h2>No PC data yet</h2><p>Once the monitoring tool is installed on the office PCs, each person's daily app and website usage appears here: work apps, WhatsApp, Instagram and others, with login and logout times.</p><p class="note">Staff are told in writing that office PCs are monitored.</p></div>`;
    const last = dates[dates.length - 1], n = HA.own({ day: 1, week: 7, month: 30 }, u.per);
    const from = HA.iso(new Date((HA.pd(last) || HA.pd(HA.today())).getTime() - (n - 1) * 864e5));
    const R = D.pcusage.filter(r => r.date >= from && r.date <= last && (u.who === 'all' || r.who === u.who));
    const S = sumApps(R), people = [...new Set(R.map(r => r.who))];
    const per = people.map(w => { const rr = R.filter(r => r.who === w), s = sumApps(rr), days = rr.length; return { w, days, s, first: rr.reduce((a, r) => a + toMin(r.first), 0) / days, lastT: rr.reduce((a, r) => a + toMin(r.last), 0) / days }; }).sort((a, b) => (a.s.c.Work / a.s.tot) - (b.s.c.Work / b.s.tot));
    const workPct = S.tot ? Math.round(S.c.Work / S.tot * 100) : 0, days = new Set(R.map(r => r.date)).size || 1;
    const trend = dates.filter(d => d >= HA.iso(new Date((HA.pd(last) || HA.pd(HA.today())).getTime() - 29 * 864e5))).map(d => { const s = sumApps(D.pcusage.filter(r => r.date === d && (u.who === 'all' || r.who === u.who))); return [HA.fd(d), s.tot ? Math.round(s.c.Work / s.tot * 100) : 0]; });
    const label = HA.own({ day: HA.fdy(last), week: `${HA.fd(from)} to ${HA.fd(last)}`, month: `${HA.fd(from)} to ${HA.fd(last)}` }, u.per);
    return ph('Office PCs', 'How the studio\'s PCs are used: work apps, WhatsApp, social media, and login times.', `<button class="btn g" data-a="pccsv">Copy as CSV</button>`) +
    `<div class="tools"><div class="seg" role="group" aria-label="Period">${[['day', 'Day'], ['week', 'Week'], ['month', 'Month']].map(([k, l]) => `<button data-a="pcper" data-id="${esc(k)}" aria-pressed="${u.per === k}">${l}</button>`).join('')}</div><select id="pcwho" aria-label="Person"><option value="all">Whole team</option>${[...new Set(D.pcusage.map(r => r.who))].map(w => `<option value="${esc(w)}"${u.who === w ? ' selected' : ''}>${esc(HA.pname(w))}</option>`).join('')}</select><span class="note">${label}</span></div>
    <div class="kpis"><div class="kpi"><b>${workPct}%</b><span>Time on work apps</span></div><div class="kpi"><b>${h(S.tot / days / Math.max(1, u.who === 'all' ? people.length : 1))}</b><span>Active per person per day</span></div><div class="kpi hl"><b>${h(S.c.WhatsApp)}</b><span>WhatsApp, total</span></div><div class="kpi hl"><b>${h(S.c.Social)}</b><span>Instagram, YouTube and similar</span></div></div>
    <div class="grid g2" style="margin-bottom:18px"><div class="card"><h2>Where the time went</h2>${HA.ch.donut(Object.entries(S.c).filter(e => e[1] > 0).map(([k, v]) => [k === 'Social' ? 'Instagram, YouTube…' : k, Math.round(v / 60), HA.own(PCC, k)]), workPct + '%')}<p class="note">Numbers are hours; the centre shows the share on work apps.</p></div>
    <div class="card"><h2>Top apps and sites</h2>${HA.ch.bars(Object.entries(S.a).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [k, v, HA.own(PCC, HA.pcCat(k))]), h)}</div></div>
    ${u.who === 'all' ? `<div class="card" style="margin-bottom:18px"><h2>By person</h2><div class="pcrows">${per.map(x => `<div class="pcr"><span>${HA.av(x.w)} ${esc(HA.first(x.w))}</span><div class="mbar">${['Work', 'WhatsApp', 'Social', 'Other'].map(k => `<i style="width:${x.s.c[k] / x.s.tot * 100}%;background:${HA.own(PCC, k)}" title="${esc(k)}: ${esc(h(x.s.c[k]))}"></i>`).join('')}</div><span class="note">${Math.round(x.s.c.Work / x.s.tot * 100)}% work</span></div>`).join('')}</div><div class="lg" style="margin-top:10px">${Object.keys(PCC).map(k => `<span><i style="background:${HA.own(PCC, k)}"></i>${k === 'Social' ? 'Instagram, YouTube…' : k}</span>`).join('')}</div></div>` : ''}
    <div class="card" style="margin-bottom:18px"><h2>Time on work apps, day by day</h2>${line(trend)}</div>
    <div class="card scroll" style="padding:6px 12px"><table class="stack"><thead><tr><th>Person</th><th class="num">Days</th><th>Usual login</th><th>Usual logout</th><th class="num">Active / day</th><th class="num">Work</th><th class="num">WhatsApp</th><th class="num">Social</th></tr></thead><tbody>${per.map(x => `<tr><td>${esc(HA.pname(x.w))}</td><td class="num">${x.days}</td><td>${hm(x.first)}</td><td>${hm(x.lastT)}</td><td class="num">${h(x.s.tot / x.days)}</td><td class="num">${Math.round(x.s.c.Work / x.s.tot * 100)}%</td><td class="num">${h(x.s.c.WhatsApp)}</td><td class="num">${h(x.s.c.Social)}</td></tr>`).join('')}</tbody></table></div>
    <p class="note">${HA.mode === 'demo' ? 'Sample data. ' : ''}Staff are told in writing that office PCs are monitored.</p>`;
  };
  HA.A.pcper = el => { HA.ui.pc.per = el.dataset.id; HA.render(); };
  HA.A.pccsv = () => { const D = db(); HA.copy(HA.csv([['Date', 'Person', 'PC', 'Login', 'Logout', 'App', 'Category', 'Minutes']].concat(D.pcusage.flatMap(r => Object.entries(r.apps).map(([a, m]) => [r.date, HA.pname(r.who), r.pc, r.first, r.last, a, HA.pcCat(a), m])))), 'PC usage'); };
  document.addEventListener('change', e => { if (e.target.id === 'pcwho') { HA.ui.pc.who = e.target.value; HA.render(); } });

  // ---------- office PCs: the recording app on each PC ----------
  const NOTICE = `Notice to the studio team: use of office computers

From [date], the studio's office PCs run a small Studio OS app that records which programs are in use and for how long (for example AutoCAD, Excel or a web browser), a few known websites (for example Instagram, YouTube or WhatsApp Web), and the first and last activity each day.

It does not take screenshots, record keystrokes, read window titles, files, emails or messages, or record anything on personal phones.

Why: to understand how studio time is spent, plan workloads and keep office PCs for work.

Who sees it: only the principal architect and the studio administrator.

How long it is kept: [12 months], then deleted.

A small icon in the taskbar shows whenever the app is running. Questions: speak to [name].

I have read and understood this notice.
Name:                     Signature:                     Date:`;
  const seenLabel = d => {
    if (!d.lastSeen) return ['Waiting for first report', 'w'];
    const mins = (Date.now() - Date.parse(d.lastSeen.slice(0, 16) + ':00+05:30')) / 6e4;   // stored in Indian time
    if (mins < 20) return ['Reporting now', 'ok'];
    if (d.lastSeen.slice(0, 10) === HA.today()) return ['Reported today, ' + d.lastSeen.slice(11, 16), 'ok'];
    return ['Last report ' + HA.fd(d.lastSeen.slice(0, 10)), 'w'];
  };
  const usersText = u => Object.entries(u || {}).map(([w, t]) => `${w} = ${HA.pname(t) || t}`).join('\n');
  const parseUsers = txt => {
    const out = {}, bad = [];
    String(txt || '').split(/\n|,/).map(l => l.trim()).filter(Boolean).forEach(l => {
      const [w, p] = l.split(/=|:/).map(x => (x || '').trim());
      const m = db().team.find(t => t.id === p || t.name.toLowerCase() === (p || '').toLowerCase() || t.name.split(' ')[0].toLowerCase() === (p || '').toLowerCase());
      if (w && m) out[w.toLowerCase()] = m.id; else bad.push(l);
    });
    return { out, bad };
  };
  const newToken = () => { const b = new Uint8Array(24); crypto.getRandomValues(b); return 'sos_' + btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const sha256 = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const showToken = (d, tok) => HA.openPanel(`<h2>Device token for ${esc(d.name)}</h2>
    <p>Copy this now. For safety it is shown only once; if it's lost, make a new one.</p>
    <p><input readonly value="${esc(tok)}" style="width:100%;font-family:monospace;font-size:14px" data-selectall aria-label="Device token"></p>
    <div class="row"><button class="btn" data-a="pctokcopy" data-t="${esc(tok)}">Copy token</button><button class="btn g" data-a="close">Done</button></div>
    <h3 style="margin-top:20px">Install on ${esc(d.name)}</h3>
    <ol class="note" style="padding-left:18px;line-height:1.7"><li>Copy the <b>pc-agent</b> folder to the PC (USB or shared drive).</li><li>Double-click <b>install.cmd</b> and allow administrator access.</li><li>Paste this token when asked.</li><li>Sign out and back in. Within 5 minutes this PC shows as reporting here.</li></ol>`);
  HA.A.pctokcopy = el => HA.copy(el.dataset.t, 'Device token');
  const pcForm = d => HA.form(d ? 'Edit ' + d.name : 'Add an office PC', [
    { k: 'name', l: 'PC name', req: 1, def: 'PC-' + String(db().pcdevices.length + 1).padStart(2, '0') },
    { k: 'who', l: 'Used by', t: 'select', o: HA.oTeam(), blank: 'Shared PC: decide by Windows user' },
    { k: 'users', l: 'Shared PC only: Windows user name = person, one per line (e.g. ananya = Ananya)', t: 'textarea' }
  ], d ? Object.assign({}, d, { users: usersText(d.users) }) : null, o => {
    const u = parseUsers(o.users);
    if (u.bad.length) { HA.$('ferr').textContent = 'Could not match: ' + u.bad.join(', ') + '. Use a team member\'s first name.'; return false; }
    if (!o.who && !Object.keys(u.out).length) { HA.$('ferr').textContent = 'Choose who uses this PC, or list the Windows users.'; return false; }
    if (d) { Object.assign(d, { name: o.name, who: o.who, users: u.out }); return; }
    if (!(window.crypto && crypto.subtle)) { HA.$('ferr').textContent = 'This browser cannot create a secure token here. Open Studio OS over https.'; return false; }
    const tok = newToken(), rec = { id: HA.nid('dev'), name: o.name, who: o.who, users: u.out, tokenHash: '', active: true, created: HA.today(), lastSeen: '', lastUser: '', agent: '' };
    sha256(tok).then(h => { rec.tokenHash = h; db().pcdevices.push(rec); HA.act('team', 'Office PC added: ' + rec.name, ''); HA.save(); HA.render(); showToken(rec, tok); });
  }, { del: d ? () => { db().pcdevices = db().pcdevices.filter(x => x.id !== d.id); HA.toast(d.name + ' removed. Its token no longer works.'); } : null, save: d ? 'Save' : 'Add PC and create token' });
  HA.A.pcadd = () => pcForm(null);
  HA.A.pcedit = el => pcForm(db().pcdevices.find(x => x.id === el.dataset.id));
  HA.A.pcretoken = el => {
    const d = db().pcdevices.find(x => x.id === el.dataset.id), tok = newToken();
    if (!(window.crypto && crypto.subtle)) { HA.toast('Open Studio OS over https to create tokens.'); return; }
    sha256(tok).then(h => { d.tokenHash = h; HA.save(); HA.render(); showToken(d, tok); HA.toast('New token made. The old one stops working now.'); });
  };
  HA.A.pcnotice = () => HA.copy(NOTICE, 'Staff notice');
  const devicesCard = () => {
    const L = db().pcdevices || [];
    return `<div class="card" style="margin-top:18px"><h2>Office PCs <button data-a="pcadd">+ Add a PC</button></h2>
    <p class="note" style="margin-top:0">Each PC runs the Studio OS recording app and reports every 5 minutes. It records apps and a few known websites, never screenshots, keystrokes, window titles or messages.</p>
    ${L.length ? `<div class="scroll"><table class="stack"><thead><tr><th>PC</th><th>Used by</th><th>Status</th><th></th></tr></thead><tbody>${L.map(d => { const [t, c] = seenLabel(d); const ux = Object.keys(d.users || {}); return `<tr><td>${esc(d.name)}</td><td>${d.who ? esc(HA.pname(d.who)) : ''}${ux.length ? `<div class="note">${ux.length} Windows user${ux.length > 1 ? 's' : ''} mapped</div>` : ''}</td><td>${chip(t, c)}</td><td style="white-space:nowrap"><button class="btn s g" data-a="pcedit" data-id="${esc(d.id)}">Edit</button> <button class="btn s g" data-a="pcretoken" data-id="${esc(d.id)}">New token</button></td></tr>`; }).join('')}</tbody></table></div>` : empty('No PCs added yet. Add each office PC to get its install token.')}
    <div class="row" style="margin-top:12px"><button class="btn g" data-a="pcnotice">Copy the staff notice</button><span class="note">Share it with the team and get it signed before installing.</span></div></div>`;
  };
  const basePcs = HA.V.pcs;
  HA.V.pcs = () => basePcs() + devicesCard();

  // ---------- Action Centre: new alerts ----------
  const base = HA.actionItems;
  HA.CATS_A.splice(2, 0, 'Site and drawings');
  HA.actionItems = () => {
    const D = db(), I = base(), me = D.me, boss = HA.isBoss(), X = [];
    const add = o => { const r = D.resolved[o.key]; if (r && (r === 'done' || HA.days(r) > 0)) return; o.asg = D.assigned[o.key]; X.push(o); };
    D.questions.filter(q => !q.answered && hoursAgo(q.at) > 24).forEach(q => {
      const p = HA.proj(q.pid); if (p && ['On Hold', 'Archived', 'Completed'].includes(HA.state(p))) return;
      const hrs = hoursAgo(q.at), age = hrs > 48 ? Math.floor(hrs / 24) + ' days' : Math.floor(hrs) + ' hours';
      add({ key: 'q:' + q.id, cat: 'Client communication', pri: hrs > 72 ? 0 : 1, pid: q.pid, owner: lead(p), what: `${q.by.replace(/ \(.*\)/, '')}'s question has waited ${age}`, why: `“${q.text}” on ${p ? p.name : 'a project'}${q.source ? ' (' + q.source + ')' : ''}. Nobody has answered yet.`, who: `${HA.pname(lead(p))} should reply`, action: 'Answer it, or ask the right person to', urgency: `Asked ${dtl(q.at)}`, btns: [['qanswer', 'Answer', q.id], ['assign', 'Assign'], ['resolve', 'Mark resolved']] });
    });
    D.changes.forEach(c => {
      const i = stepIdx(c), p = HA.proj(c.pid); if (i >= 3 || !p) return;
      const since = [c.date, c.confirmed, c.revised][i], d = -HA.days(since);
      if (i === 0 && d >= 2) add({ key: 'chc:' + c.id, cat: 'Site and drawings', pri: d > 5 ? 0 : 1, pid: c.pid, owner: lead(p), what: `Client hasn't confirmed a site change for ${d} days`, why: `“${c.desc}” on ${p.name}, raised by ${c.raisedBy}. Without written confirmation it becomes "I told him" later.`, who: `Logged by ${HA.pname(c.loggedBy)}`, action: 'Get the client to confirm on WhatsApp', urgency: `Raised ${HA.fd(c.date)}`, btns: [['chadv', 'Client confirmed', c.id], ['assign', 'Assign']] });
      if (i === 1 && d >= 5) add({ key: 'chr:' + c.id, cat: 'Site and drawings', pri: d > 10 ? 0 : 1, pid: c.pid, owner: lead(p), what: `Drawings not revised ${d} days after a confirmed change`, why: `“${c.desc}” affects ${c.affects.join(', ').toLowerCase() || 'drawings'}${c.drawings?.length ? ' (' + c.drawings.join(', ') + ')' : ''}. Site may build from the old drawing.`, who: `${HA.pname(lead(p))} leads ${p.name}`, action: 'Revise and reissue the drawings', urgency: `Confirmed ${HA.fd(c.confirmed)}`, btns: [['chadv', 'Drawings revised', c.id], ['assign', 'Assign']] });
      if (i === 2 && d >= 7) add({ key: 'chv:' + c.id, cat: 'Site and drawings', pri: 2, pid: c.pid, owner: lead(p), what: `Site change not checked at site yet`, why: `“${c.desc}” was revised on ${HA.fd(c.revised)}. Close it at the next site visit.`, who: `${HA.pname(lead(p))} leads ${p.name}`, action: 'Verify at the next site visit', urgency: `Revised ${HA.fd(c.revised)}`, btns: [['chadv', 'Verified at site', c.id]] });
    });
    D.visits.filter(v => v.status !== 'Completed' && HA.days(v.date) < 0).forEach(v => {
      const p = HA.proj(v.pid); if (!p) return; add({ key: 'vl:' + v.id, cat: 'Site and drawings', pri: HA.days(v.date) < -2 ? 1 : 2, pid: v.pid, owner: v.who, what: `No report for the site visit on ${HA.fd(v.date)}`, why: `${v.purpose} at ${p ? p.name : 'site'}. Was it done? What was seen?`, who: `${HA.pname(v.who)} was going`, action: 'Record what happened at site', urgency: `${-HA.days(v.date)} day${HA.days(v.date) < -1 ? 's' : ''} ago`, btns: [['vlog', 'Record visit', v.id], ['assign', 'Assign']] });
    });
    if (HA.can('finance')) D.feestages.forEach(f => {
      if (HA.feeStatus(f) !== 'Claimable') return; const p = HA.proj(f.pid); if (!p) return;
      add({ key: 'fee:' + f.id, cat: 'Financial follow-ups', pri: f.amount >= 500000 ? 1 : 2, pid: f.pid, owner: HA.ACC(), what: `${HA.inr(f.amount)} can be billed on ${p.name}`, why: `“${f.stage}” (${f.pct}% of the fee) became claimable when the project reached ${f.trigger.toLowerCase()}. No invoice raised yet.`, who: `${HA.pname(HA.ACC())} raises invoices`, action: 'Raise the invoice', urgency: 'Ready to bill', btns: [['fsinvoice', 'Raise invoice', f.id], ['resolve', 'Not yet']] });
    });
    if (boss) (D.pcdevices || []).forEach(d => {
      if (!d.lastSeen || d.active === false) return;
      const days = -HA.days(d.lastSeen.slice(0, 10)); if (days < 2) return;
      add({ key: 'pcoff:' + d.id + ':' + d.lastSeen.slice(0, 10), cat: 'Team escalations', pri: 2, owner: HA.P0(), what: `${d.name} hasn't reported for ${days} days`, why: `The Studio OS app on ${d.name}${d.who ? ' (' + HA.pname(d.who) + ')' : ''} last reported on ${HA.fd(d.lastSeen.slice(0, 10))}. The PC may be off, or the app may have been closed or removed.`, who: d.who ? HA.pname(d.who) + ' uses it' : 'Shared PC', action: 'Check the PC', urgency: 'Since ' + HA.fd(d.lastSeen.slice(0, 10)), btns: [['resolve', 'Mark resolved']] });
    });
    const mine = boss ? X : X.filter(i => i.owner === me);
    return I.concat(mine).sort((a, b) => a.pri - b.pri || a.cat.localeCompare(b.cat));
  };
  HA.A.ac_qanswer = el => HA.A.qanswer(el);
  HA.A.ac_chadv = el => HA.A.chadv(el);
  HA.A.ac_fsinvoice = el => HA.A.fsinvoice(el);
  HA.A.ac_vlog = el => { const v = db().visits.find(x => x.id === el.dataset.id); HA.F.visit(v, v.pid, 1); };
})();
