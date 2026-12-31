// Consultant deliverables (Harsha Architects, 30 Dec 2026): 26 consultant packages, 230 deliverables, linked to 100
// architectural views by the studio's crosswalk (consult-data.js, generated from templates/consultants).
//   * each project ticks the packages that apply and names the firm, owner and reviewer for each
//   * every deliverable is tracked: due, received, revision, status (Planned, Received, In review, Revise, Accepted, N/A),
//     resubmission date, who accepted it and the transmittal
//   * a drawing knows its views; its release lists the consultant inputs still open for that purpose (for approval:
//     up to Design; for tender: up to Tender; for construction: up to Issue). The lead can release anyway with a
//     note, which is kept with the issue (Harsha, 1 Jan: warn, do not block)
//   * both files come back out in the studio's own format, with Applicable, Pending, Release reviewer and Evidence filled
(function () {
  const esc = HA.esc, db = () => HA.db(), T = () => HA.today();
  const arr = v => Array.isArray(v) ? v : [];
  const objs = v => arr(v).filter(x => x && typeof x === 'object' && !Array.isArray(x));
  const txt = v => (v == null ? '' : String(v));
  const DISC = Object.fromEntries((HA.CONS_DISC || []).map(x => [x.code, x]));
  const DEL = Object.fromEntries((HA.CONS_DEL || []).map(x => [x.id, x]));
  const VIEW = Object.fromEntries((HA.ARCH_VIEWS || []).map(x => [x.id, x]));
  const STAGES = ['Feasibility', 'Design', 'Tender', 'Issue', 'Site', 'Handover'];
  HA.CONS_STATUS = ['Planned', 'Received', 'In review', 'Revise', 'Accepted', 'N/A'];
  // which stages must be accepted before a drawing goes out for each purpose
  const NEED = { APP: 1, TEN: 2, GFC: 3, INF: -1 };
  // DRAFT starting set for a house or interiors job; the lead changes it per project
  HA.CONS_DEFAULT = ['SUR', 'GEO', 'LIA', 'STR', 'PHE', 'ELE', 'QST'];

  HA.consOn = p => !!(p && p.cons && p.cons.on === true);
  const discOn = p => new Set(arr(p?.cons?.disc).filter(c => DISC[c]));
  const rid = (pid, del) => `ct:${pid}:${del}`;
  const rows = () => { const D = db(); D.ctrack = D.ctrack || []; return D.ctrack; };
  HA.consRow = (pid, del) => rows().find(r => r && r.id === rid(pid, del)) || null;
  const statusOf = (pid, del) => (HA.consRow(pid, del) || {}).status || 'Planned';
  const firmOf = (p, del) => { const r = HA.consRow(p.id, del) || {}, f = (p.cons.firms || {})[DEL[del]?.d] || {}; return { firm: r.firm || f.firm || '', owner: r.owner || f.owner || '', reviewer: r.reviewer || f.reviewer || HA.lead(p) || '' }; };

  // the crosswalk views a drawing covers: named on the drawing, or every view of its number (A-005 → A-005.01 … .05)
  HA.dwViews = d => {
    const named = arr(d && d.views).filter(v => VIEW[v]); if (named.length) return named;
    const m = /^A-?(\d{3})(?:\.(\d{2}))?$/i.exec(txt(d && d.no).trim()); if (!m) return [];
    if (m[2]) return VIEW[`A-${m[1]}.${m[2]}`] ? [`A-${m[1]}.${m[2]}`] : [];
    return Object.keys(VIEW).filter(v => v.startsWith(`A-${m[1]}.`));
  };
  // applicable = linked to the drawing's views, in a package the project uses, not marked N/A
  HA.consApplicable = (p, d) => {
    const on = discOn(p), ids = new Set(); HA.dwViews(d).forEach(v => VIEW[v].dels.forEach(x => ids.add(x)));
    return [...ids].filter(x => DEL[x] && on.has(DEL[x].d) && statusOf(p.id, x) !== 'N/A').sort();
  };
  HA.consPending = (p, d, purpose) => {
    if (!HA.consOn(p)) return []; const lim = NEED[purpose || 'GFC'] ?? 3;
    return HA.consApplicable(p, d).filter(x => STAGES.indexOf(DEL[x].stage) <= lim && statusOf(p.id, x) !== 'Accepted')
      .map(x => ({ id: x, name: DEL[x].name, stage: DEL[x].stage, status: statusOf(p.id, x), firm: firmOf(p, x).firm }));
  };
  // drawing form: which views it covers (blank = all views of its number)
  HA.consField = (p, d) => HA.consOn(p) ? [{ k: 'views', l: 'Crosswalk views it covers, e.g. A-005.01, A-005.02 (blank: every view of its number)', full: 1, def: arr(d && d.views).join(', ') }] : [];
  HA.consViewsIn = o => {
    if (!('views' in o)) return true;
    const L = txt(o.views).split(/[\s,;]+/).map(s => s.trim().toUpperCase()).filter(Boolean);
    const bad = L.filter(v => !VIEW[v]);
    if (bad.length) { HA.fieldErr(document.getElementById('f_views'), `Not in the studio's crosswalk: ${bad.slice(0, 5).join(', ')}. Use view IDs such as A-005.02.`); return false; }
    o.views = [...new Set(L)].slice(0, 40); return true;
  };

  // ============================================================== the Consultants tab
  const pill = s => `<span class="pill ${({ Accepted: 'ok', 'N/A': '', Revise: 'w', 'In review': '', Received: '', Planned: 'w' })[s] || ''}">${esc(s)}</span>`;
  const late = r => r && ['Planned', 'Revise'].includes(r.status || 'Planned') && (r.status === 'Revise' ? r.resub : r.due) && HA.days(r.status === 'Revise' ? r.resub : r.due) < 0;
  HA.WS.cons = p => {
    const team = HA.canTeam(p);
    if (!HA.consOn(p)) return `<div class="card"><h2>Consultants</h2><p>Track what each consultant has to send for this project, against the studio's list of ${HA.CONS_SOURCE?.deliverables || 230} deliverables in ${HA.CONS_SOURCE?.disciplines || 26} packages, and see before each drawing goes out which inputs it still waits for.</p>
      ${team ? `<button class="btn" data-a="conson" data-id="${esc(p.id)}">Start the consultant tracker</button>` : '<p class="note">The project team starts it.</p>'}</div>`;
    const on = discOn(p), D = db(), u = (HA.ui.cons = HA.ui.cons || {}), f = u[p.id] = u[p.id] || { d: '', st: '', s: 'open' };
    const mine = (HA.CONS_DEL || []).filter(x => on.has(x.d));
    const rowOf = x => HA.consRow(p.id, x.id) || {};
    const counts = c => { const L = mine.filter(x => x.d === c), st = L.map(x => rowOf(x).status || 'Planned'); return { n: L.length, ok: st.filter(s => s === 'Accepted').length, na: st.filter(s => s === 'N/A').length, late: L.filter(x => late(Object.assign({ status: 'Planned' }, rowOf(x)))).length }; };
    const pk = [...on].map(c => { const k = counts(c), fm = (p.cons.firms || {})[c] || {};
      return `<tr><td><b style="font-weight:500">${esc(c)}</b> ${esc(DISC[c].name)}</td><td>${esc(fm.firm || '')}${fm.owner ? `<div class="note">${esc(fm.owner)}</div>` : ''}</td><td>${k.ok} of ${k.n - k.na} accepted${k.na ? ` <small class="note">(${k.na} not needed)</small>` : ''}${k.late ? ` <span class="pill w">${k.late} late</span>` : ''}</td><td>${team ? `<button class="btn s g" data-a="consfirm" data-id="${esc(p.id)}" data-c="${esc(c)}">Firm</button> <button class="btn s g" data-a="consfilter" data-id="${esc(p.id)}" data-c="${esc(c)}">Show</button>` : ''}</td></tr>`; }).join('');
    // the drawings still to go out, with what each waits for (start with the drawing due next)
    const dws = D.drawings.filter(d => d && d.pid === p.id && !['Issued', 'Superseded'].includes(HA.dwState(d)));
    const dwRows = dws.map(d => ({ d, open: HA.consPending(p, d, 'GFC'), views: HA.dwViews(d) })).sort((a, b) => a.open.length - b.open.length).slice(0, 20).map(({ d, open, views }) =>
      `<tr><td>${esc(d.no)} <small class="note">${esc(d.rev || '')}</small><div class="note">${esc(d.title)}</div></td><td>${views.length ? esc(views.length > 3 ? views.slice(0, 3).join(', ') + ` +${views.length - 3}` : views.join(', ')) : '<span class="muted">no crosswalk view: set it on the drawing</span>'}</td><td>${views.length ? (open.length ? `<b style="font-weight:500">${open.length}</b> open: ${open.slice(0, 5).map(x => `<span title="${esc(x.name + ' · ' + x.status)}">${esc(x.id)}</span>`).join(', ')}${open.length > 5 ? '…' : ''}` : '<span class="pill ok">ready for construction</span>') : ''}</td></tr>`).join('');
    // the tracker
    let L = mine.filter(x => (!f.d || x.d === f.d) && (!f.st || x.stage === f.st));
    if (f.s === 'open') L = L.filter(x => !['Accepted', 'N/A'].includes(rowOf(x).status));
    else if (f.s === 'late') L = L.filter(x => late(Object.assign({ status: 'Planned' }, rowOf(x))));
    else if (f.s) L = L.filter(x => (rowOf(x).status || 'Planned') === f.s);
    const shown = L.slice(0, f.all ? 400 : 60);
    const tr = shown.map(x => { const r = rowOf(x), fm = firmOf(p, x.id), st = r.status || 'Planned';
      const vw = (HA.ARCH_VIEWS || []).filter(v => v.dels.includes(x.id)).map(v => v.id);
      return `<tr><td><b style="font-weight:500">${esc(x.id)}</b><div class="note">${esc(x.stage)}</div></td><td>${esc(x.name)}<div class="note">${esc(vw.join(', '))}</div></td><td>${esc(fm.firm)}${fm.owner ? `<div class="note">${esc(fm.owner)}</div>` : ''}</td><td>${r.due ? HA.fd(r.due) : '<span class="muted">—</span>'}${late(Object.assign({ status: 'Planned' }, r)) ? ' <span class="pill w">late</span>' : ''}</td><td>${pill(st)}${r.rev ? ` <small>${esc(r.rev)}</small>` : ''}${st === 'Revise' && r.resub ? `<div class="note">again by ${HA.fd(r.resub)}</div>` : ''}${st === 'Accepted' && r.accBy ? `<div class="note">${esc(HA.first(r.accBy))}, ${HA.fd(r.accAt)}</div>` : ''}${r.comments ? `<div class="note">${esc(r.comments)}</div>` : ''}</td><td>${team ? `<button class="btn s g" data-a="consedit" data-id="${esc(p.id)}" data-del="${esc(x.id)}">Update</button>` : ''}</td></tr>`; }).join('');
    const sel = (k, o, lab) => `<select data-a2="consf" data-k="${k}" data-id="${esc(p.id)}" aria-label="${esc(lab)}" style="min-height:36px;border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:0 8px">${o.map(([v, l]) => `<option value="${esc(v)}"${f[k] === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    return `<div class="card" style="margin-bottom:14px"><h2>Consultants <small class="note">${on.size} package${on.size === 1 ? '' : 's'}, ${mine.length} deliverables</small></h2>
        <p class="note" style="margin-top:0">Start with the drawing due next: its consultant inputs are listed below, and its release shows any still open. The consultant keeps technical responsibility for their design; the studio checks the interfaces.</p>
        <div class="scroll"><table class="stack"><thead><tr><th>Package</th><th>Firm</th><th>Progress</th><th></th></tr></thead><tbody>${pk}</tbody></table></div>
        <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">${team ? `<button class="btn s g" data-a="conspk" data-id="${esc(p.id)}">Packages used</button>` : ''}<button class="btn s g" data-a="conscsv" data-id="${esc(p.id)}" data-k="tracker">Download the tracker</button><button class="btn s g" data-a="conscsv" data-id="${esc(p.id)}" data-k="crosswalk">Download the crosswalk</button></div></div>
      <div class="card" style="margin-bottom:14px"><h2>Drawings still to go out</h2>${dwRows ? `<div class="scroll"><table class="stack"><thead><tr><th>Drawing</th><th>Views</th><th>Consultant inputs for construction</th></tr></thead><tbody>${dwRows}</tbody></table></div>` : '<p class="note">No drawings in progress. Add them in the Drawing register.</p>'}</div>
      <div class="card"><h2>Deliverables</h2><div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:8px">
        ${sel('d', [['', 'All packages'], ...[...on].map(c => [c, c + ' ' + DISC[c].name])], 'Package')}${sel('st', [['', 'All stages'], ...STAGES.map(s => [s, s])], 'Stage')}${sel('s', [['open', 'Not accepted yet'], ['late', 'Late'], ['', 'Everything'], ...HA.CONS_STATUS.map(s => [s, s])], 'Status')}</div>
        ${tr ? `<div class="scroll"><table class="stack"><thead><tr><th>ID</th><th>Deliverable and views</th><th>Firm</th><th>Due</th><th>Status</th><th></th></tr></thead><tbody>${tr}</tbody></table></div>${L.length > shown.length ? `<button class="btn s g" data-a="consall" data-id="${esc(p.id)}">Show all ${L.length}</button>` : ''}` : '<p class="note">Nothing here with these filters.</p>'}</div>`;
  };
  document.addEventListener('change', e => { const t = e.target; if (t?.dataset?.a2 !== 'consf') return; const u = HA.ui.cons[t.dataset.id]; u[t.dataset.k] = t.value; u.all = false; HA.render(); });
  HA.A.consfilter = el => { const u = HA.ui.cons[el.dataset.id] = HA.ui.cons[el.dataset.id] || {}; Object.assign(u, { d: el.dataset.c, st: '', s: '' }); HA.render(); };
  HA.A.consall = el => { HA.ui.cons[el.dataset.id].all = true; HA.render(); };

  const pkForm = (p, first) => {
    const sug = new Set(arr(p.cons?.disc).length ? p.cons.disc : HA.CONS_DEFAULT);
    HA.form(first ? 'Start the consultant tracker' : 'Packages used on ' + p.name, [{ k: 'disc', l: 'Consultant packages this project needs (draft selection: change it as the appointments are made)', t: 'checks', o: (HA.CONS_DISC || []).map(x => [x.code, `${x.code} ${x.name}: ${x.use}`]) }],
      { disc: [...sug] }, o => {
        if (!arr(o.disc).length) { HA.fieldErr(document.getElementById('f_disc'), 'Tick at least one package.'); return false; }
        p.cons = Object.assign({ on: true, firms: {} }, p.cons || {}, { on: true, disc: o.disc.filter(c => DISC[c]) });
        HA.act('project', `Consultant tracker: ${p.cons.disc.length} packages (${p.cons.disc.join(', ')})`, p.id);
      }, { wide: 1, sub: 'One firm may cover several packages. Name one accountable lead per package (the Firm button).' });
  };
  HA.A.conson = el => { const p = HA.proj(el.dataset.id); if (p && HA.canTeam(p)) pkForm(p, true); };
  HA.A.conspk = el => { const p = HA.proj(el.dataset.id); if (p && HA.canTeam(p)) pkForm(p); };
  HA.A.consfirm = el => {
    const p = HA.proj(el.dataset.id), c = el.dataset.c; if (!p || !HA.canTeam(p) || !DISC[c]) return;
    const cur = (p.cons.firms || {})[c] || {};
    const known = [...new Set(objs(db().consults).filter(x => x.pid === p.id).map(x => txt(x.consultant)).filter(Boolean))];
    HA.form(`${c} ${DISC[c].name}`, [{ k: 'firm', l: 'Firm' + (known.length ? ` (on this project: ${known.join(', ')})` : ''), req: 1 }, { k: 'owner', l: 'Their accountable lead (name, phone or email)' },
      { k: 'reviewer', l: 'Reviewed in the studio by', t: 'select', o: HA.oTeam(), def: cur.reviewer || HA.lead(p) }],
    cur, o => { p.cons.firms = Object.assign({}, p.cons.firms || {}, { [c]: { firm: txt(o.firm).slice(0, 120), owner: txt(o.owner).slice(0, 160), reviewer: o.reviewer } }); HA.act('project', `${c} ${DISC[c].name}: ${o.firm}`, p.id); },
    { sub: `Inputs from the studio for this package: ${esc(DISC[c].inputs)}.` });
  };
  HA.A.consedit = el => {
    const p = HA.proj(el.dataset.id), x = DEL[el.dataset.del]; if (!p || !x || !HA.canTeam(p)) return;
    const D = db(), r0 = HA.consRow(p.id, x.id) || {}, fm = firmOf(p, x.id), me = D.me;
    const canAccept = HA.canIssue(p) || me === fm.reviewer || HA.isBoss();
    const vw = (HA.ARCH_VIEWS || []).filter(v => v.dels.includes(x.id)).map(v => v.id);
    HA.form(`${x.id} ${x.name}`, [
      { k: 'status', l: 'Status', t: 'select', o: HA.CONS_STATUS.filter(s => s !== 'Accepted' || canAccept || r0.status === 'Accepted'), req: 1 },
      { k: 'due', l: 'Due', t: 'date' }, { k: 'recv', l: 'Received', t: 'date' }, { k: 'rev', l: 'Their revision (e.g. R02)' },
      { k: 'resub', l: 'Resubmission due (when sent back to revise)', t: 'date' }, { k: 'comments', l: 'Comments, or why it is not needed', t: 'textarea', full: 1 },
      { k: 'inRev', l: 'Our input revision they worked from' }, { k: 'block', l: 'Block or level (if split)' },
      { k: 'transmittal', l: 'Transmittal reference' }, { k: 'evidence', l: 'Evidence link (https://…)', full: 1 },
      { k: 'firm', l: 'Firm (if not the package firm)', def: r0.firm || '' }, { k: 'owner', l: 'Their owner (if not the package lead)', def: r0.owner || '' }
    ], Object.assign({ status: 'Planned' }, r0), o => {
      const bad = (k, m) => { HA.fieldErr(document.getElementById('f_' + k), m); return false; };
      if (o.status === 'N/A' && txt(o.comments).trim().length < 4) return bad('comments', 'Say why this is not needed on this project.');
      if (o.status === 'Revise' && !o.resub) return bad('resub', 'Set when the corrected submission is due.');
      if (['Received', 'In review', 'Accepted'].includes(o.status) && !o.recv) return bad('recv', 'Enter the date it was received.');
      if (o.evidence && !/^https:\/\/[^\s<>"]+$/i.test(o.evidence)) return bad('evidence', 'Use a full https:// link.');
      if (o.status === 'Accepted' && !canAccept && r0.status !== 'Accepted') return bad('status', 'The package reviewer or the project lead accepts it.');
      const r = HA.consRow(p.id, x.id) || (() => { const n = { id: rid(p.id, x.id), pid: p.id, del: x.id, hist: [] }; rows().push(n); return n; })();
      const was = r.status || 'Planned';
      ['due', 'recv', 'rev', 'resub', 'inRev', 'block', 'transmittal', 'evidence', 'firm', 'owner'].forEach(k => { r[k] = txt(o[k]).slice(0, k === 'evidence' ? 500 : 160); });
      r.comments = txt(o.comments).slice(0, 1000); r.status = o.status;
      if (o.status === 'Accepted' && was !== 'Accepted') { r.accBy = me; r.accAt = T(); }
      if (o.status !== 'Accepted') { delete r.accBy; delete r.accAt; }
      if (was !== o.status) { r.hist = objs(r.hist).concat({ at: HA.stamp(), by: me, from: was, to: o.status }).slice(-30); HA.act('project', `${x.id} ${x.name}: ${was} → ${o.status}`, p.id); }
    }, { sub: `${esc(x.stage)} · ${esc(x.content)}<br><span class="note">Views: ${esc(vw.join(', '))}</span>` });
  };

  // ============================================================== downloads in the studio's own format
  const csv = rows => rows.map(r => r.map(v => { const s = txt(v); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? '"' + (/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');
  HA.consTrackerCsv = p => {
    const on = discOn(p);
    const H = ['ID', 'Consultant scope', 'Stage', 'Deliverable', 'Required content and review', 'Architectural view IDs', 'Package inputs', 'Applicability', 'Project', 'Block or level', 'In scope', 'Firm', 'Owner', 'Reviewer', 'Input revision', 'Due date', 'Received date', 'Revision', 'Status', 'Comments or exclusion reason', 'Resubmission due', 'Accepted by', 'Accepted date', 'Transmittal', 'Evidence link'];
    return csv([H].concat((HA.CONS_DEL || []).map(x => { const r = HA.consRow(p.id, x.id) || {}, fm = firmOf(p, x.id), dc = DISC[x.d], st = on.has(x.d) ? (r.status || 'Planned') : 'N/A';
      return [x.id, dc.name, x.stage, x.name, x.content, (HA.ARCH_VIEWS || []).filter(v => v.dels.includes(x.id)).map(v => v.id).join(', '), dc.inputs, dc.use, p.name, r.block, on.has(x.d) && st !== 'N/A' ? 'Yes' : 'No',
        fm.firm, fm.owner, fm.reviewer ? HA.pname(fm.reviewer) : '', r.inRev, r.due, r.recv, r.rev, st, on.has(x.d) ? r.comments : 'Package not used on this project', r.resub, r.accBy ? HA.pname(r.accBy) : '', r.accAt, r.transmittal, r.evidence]; })));
  };
  HA.consCrosswalkCsv = p => {
    const D = db(), on = discOn(p), dws = D.drawings.filter(d => d && d.pid === p.id);
    return csv([['View ID', 'Package', 'Sub-drawing', 'Supporting input', 'Consultant deliverable IDs', 'Applicable IDs', 'Pending IDs', 'Release reviewer', 'Evidence']].concat((HA.ARCH_VIEWS || []).map(v => {
      const app = v.dels.filter(x => on.has(DEL[x].d) && statusOf(p.id, x) !== 'N/A');
      const pend = app.filter(x => STAGES.indexOf(DEL[x].stage) <= 3 && statusOf(p.id, x) !== 'Accepted');
      const iss = dws.filter(d => HA.dwState(d) === 'Issued' && HA.dwViews(d).includes(v.id)).sort((a, b) => txt(b.released).localeCompare(txt(a.released)))[0];
      const ev = iss ? `${iss.no} ${iss.rev} issued ${iss.released}${iss.purpose ? ' for ' + iss.purpose : ''}${iss.consCheck && iss.consCheck.open.length ? `; released with ${iss.consCheck.open.length} open: ${iss.consCheck.note}` : '; consultant inputs accepted'}` : '';
      return [v.id, v.pkg, v.sub, v.input, v.dels.join(', '), app.join(', '), pend.join(', '), iss ? HA.pname(iss.issuer) : '', ev];
    })));
  };
  HA.A.conscsv = el => {
    const p = HA.proj(el.dataset.id); if (!p) return;
    const body = el.dataset.k === 'crosswalk' ? HA.consCrosswalkCsv(p) : HA.consTrackerCsv(p);
    const u = URL.createObjectURL(new Blob(['\ufeff' + body], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: u, download: `${(p.code || p.name).replace(/[^\w -]+/g, '')} ${el.dataset.k === 'crosswalk' ? 'architectural crosswalk' : 'consultant tracker'} ${T()}.csv` });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  };

  // ============================================================== reminders
  const base = HA.actionItems;
  HA.actionItems = () => {
    const X = base(), D = db(), Rz = D.resolved || {}, A = D.assigned || {}, boss = HA.isBoss(), me = D.me;
    const add = o => { if (!boss && o.owner !== me) return; const r = HA.own(Rz, o.key); if (r && (r === 'done' || HA.days(r) > 0)) return; o.asg = HA.own(A, o.key); X.push(o); };
    D.projects.forEach(p => {
      if (!HA.consOn(p) || p.stage === 'Archived') return;
      const on = discOn(p), lead = HA.lead(p), lateL = [], review = {};
      (HA.CONS_DEL || []).filter(x => on.has(x.d)).forEach(x => {
        const r = HA.consRow(p.id, x.id); if (!r) return;
        if (late(r)) lateL.push([x, r]);
        if (r.status === 'In review' && r.recv && -HA.days(r.recv) >= 7) { const who = firmOf(p, x.id).reviewer || lead; (review[who] = review[who] || []).push(x); }
      });
      if (lateL.length) add({ key: `conslate:${p.id}:${lateL.length}:${T()}`, cat: 'Site and drawings', pri: 2, pid: p.id, owner: lead, what: `${lateL.length} consultant submission${lateL.length > 1 ? 's are' : ' is'} late on ${p.name}`, why: lateL.slice(0, 4).map(([x, r]) => `${x.id} ${x.name} (${firmOf(p, x.id).firm || 'no firm named'}, due ${HA.fd(r.status === 'Revise' ? r.resub : r.due)})`).join('; '), who: HA.pname(lead), action: 'Chase the consultants', urgency: 'Late', btns: [['pmgo', 'Open the consultants', 'cons']] });
      Object.entries(review).forEach(([who, L]) => add({ key: `consrev:${p.id}:${who}:${L.length}`, cat: 'Site and drawings', pri: 3, pid: p.id, owner: who, what: `${L.length} consultant submission${L.length > 1 ? 's' : ''} waiting for your review on ${p.name}`, why: L.slice(0, 4).map(x => `${x.id} ${x.name}`).join('; ') + '. In review for a week or more.', who: HA.pname(who), action: 'Accept or send back to revise', urgency: '7+ days', btns: [['pmgo', 'Open the consultants', 'cons']] }));
    });
    return X;
  };
})();
