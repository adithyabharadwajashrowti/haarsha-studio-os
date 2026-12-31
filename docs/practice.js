// Studio OS · practice manual, part 1: project lead and deputy with cover, and the drawing release checks.
// The same rules are enforced by the database (supabase/migrations/0009_practice_manual.sql); this file is the
// screens, buttons and messages for them.
(function () {
  const esc = HA.esc, db = () => HA.db();
  const T = () => HA.today();
  const title = () => HA.me()?.role || '';              // real title (Associate Architect, Site Architect…)
  const tier = () => HA.tier(title());                    // rights it carries
  const personOK = id => !!(id && HA.person(id));

  // ============================================================== project lead, deputy and cover
  // who may name the lead and deputy: the principal or admin, an Associate or a Senior Architect
  HA.canLeads = () => HA.isBoss() || ['Associate Architect', 'Senior Architect'].includes(title());
  // who may arrange or end a cover: the same people, or the project's own lead
  HA.canCover = p => HA.canLeads() || (p && db().me === p.projLead);
  const nobodyElse = (p, id) => (p.team || []).filter(x => x !== id);

  // a cover record that isn't a plain object (a corrupt or hand-edited record) counts as no cover
  const cov = p => (p && p.cover && typeof p.cover === 'object' && !Array.isArray(p.cover)) ? p.cover : null;
  HA.leadCard = p => {
    const c = HA.coverOf(p), pc = cov(p), pending = pc && !pc.ended && !pc.accepted;
    const who = id => id ? `${HA.av(id)} ${esc(HA.pname(id))}` : '<span class="muted">Not named</span>';
    const warn = [];
    if (!p.projLead) warn.push('No project lead is named.');
    if (!p.deputy) warn.push('No deputy is named, so nobody can cover this project.');
    if (p.projLead && p.deputy === p.projLead) warn.push('The lead and the deputy are the same person.');
    const hist = Array.isArray(p.handovers) ? p.handovers.slice(-3).reverse() : [];
    return `<div class="card"><h2>Lead and cover ${HA.canLeads() ? `<button data-a="pmlead" data-id="${esc(p.id)}">Change</button>` : ''}</h2>
      <ul class="list"><li><span>${who(p.projLead)}</span><small>Project lead</small></li><li><span>${who(p.deputy)}</span><small>Deputy</small></li>
      ${c ? `<li><span>${who(c.acting)}</span><small>Acting lead${c.to ? ' until ' + esc(HA.fd(c.to)) : ''}${c.accepted ? '' : ' · not yet accepted'}</small></li>` : ''}</ul>
      ${warn.length ? `<p class="note" role="status" style="color:var(--clay,#a8553a)">${warn.map(esc).join(' ')}</p>` : ''}
      ${pc && !pc.ended ? `<div class="note"><b>Cover:</b> ${esc(String(pc.reason || 'Cover'))} · from ${esc(HA.fd(pc.from))}${pc.to ? ' to ' + esc(HA.fd(pc.to)) : ''}${pc.items ? `<br><b>Open items:</b> ${esc(String(pc.items))}` : ''}${pc.risks ? `<br><b>Risks:</b> ${esc(String(pc.risks))}` : ''}</div>` : ''}
      <div class="row" style="margin-top:8px">
        ${!pc || pc.ended ? (HA.canCover(p) && p.deputy ? `<button class="btn s" data-a="pmcover" data-id="${esc(p.id)}">Arrange cover</button>` : '') : ''}
        ${pending && db().me === pc.acting ? `<button class="btn s" data-a="pmaccept" data-id="${esc(p.id)}">Accept cover</button>` : ''}
        ${pc && !pc.ended && HA.canCover(p) ? `<button class="btn s g" data-a="pmend" data-id="${esc(p.id)}">End cover</button>` : ''}
      </div>
      ${hist.length ? `<details style="margin-top:8px"><summary class="note">Earlier covers</summary><ul class="list">${hist.filter(h => h && typeof h === 'object').map(h => `<li><span>${esc(HA.pname(h.acting))}</span><small>${esc(HA.fd(h.from))} to ${esc(HA.fd(h.endedOn || h.to))} · ${esc(h.reason || '')}</small></li>`).join('')}</ul></details>` : ''}
    </div>`;
  };

  HA.A.pmlead = el => {
    const p = HA.proj(el.dataset.id); if (!p || !HA.canLeads()) return;
    HA.form('Lead and deputy for ' + p.name, [
      { k: 'projLead', l: 'Project lead', t: 'select', o: HA.oTeam(), blank: 'Choose', req: 1 },
      { k: 'deputy', l: 'Deputy (can open the same files and cover the lead)', t: 'select', o: HA.oTeam(), blank: 'Choose', req: 1 }
    ], p, o => {
      if (o.deputy === o.projLead) { HA.fieldErr(document.getElementById('f_deputy'), 'The deputy must be a different person from the lead.'); return false; }
      if (!personOK(o.projLead) || !personOK(o.deputy)) return false;
      p.projLead = o.projLead; p.deputy = o.deputy;
      p.team = Array.isArray(p.team) ? p.team : [];
      [o.projLead, o.deputy].forEach(id => { if (!p.team.includes(id)) p.team.push(id); });   // both need the project's files
      HA.act('team', `${HA.pname(o.projLead)} leads ${p.name}; ${HA.pname(o.deputy)} is deputy`, p.id);
    });
  };

  HA.A.pmcover = el => {
    const p = HA.proj(el.dataset.id); if (!p || !HA.canCover(p)) return;
    HA.form('Arrange cover for ' + p.name, [
      { k: 'acting', l: 'Acting lead', t: 'select', o: HA.oTeam().filter(([id]) => id !== p.projLead), def: p.deputy, req: 1 },
      { k: 'reason', l: 'Reason', t: 'select', o: ['Leave', 'Reassignment', 'Unplanned absence'], req: 1 },
      { k: 'from', l: 'From', t: 'date', def: T(), req: 1 }, { k: 'to', l: 'Until (leave blank if not known)', t: 'date' },
      { k: 'items', l: 'Open items: current drawings, pending decisions, deadlines, client commitments, site holds', t: 'textarea', req: 1 },
      { k: 'risks', l: 'Unresolved risks and limits of the cover', t: 'textarea' }
    ], null, o => {
      if (o.acting === p.projLead) { HA.fieldErr(document.getElementById('f_acting'), 'Choose someone other than the lead.'); return false; }
      if (o.to && o.to < o.from) { HA.fieldErr(document.getElementById('f_to'), 'The end date is before the start date.'); return false; }
      p.cover = { acting: o.acting, reason: o.reason, from: o.from, to: o.to, items: o.items, risks: o.risks, by: db().me, at: HA.stamp(), accepted: '', ended: '' };
      p.team = Array.isArray(p.team) ? p.team : []; if (!p.team.includes(o.acting)) p.team.push(o.acting);
      HA.act('team', `${HA.pname(o.acting)} asked to cover ${p.name} (${o.reason.toLowerCase()})`, p.id);
    }, { sub: 'The acting lead accepts the cover in Studio OS. Until then the project shows as not covered.' });
  };

  HA.A.pmaccept = el => {
    const p = HA.proj(el.dataset.id); if (!p || !cov(p) || p.cover.ended || db().me !== p.cover.acting) return;
    p.cover.accepted = HA.stamp(); HA.act('team', `${HA.pname(db().me)} accepted cover of ${p.name}`, p.id);
    HA.save(); HA.render(); HA.toast('Cover accepted. You are now the acting lead for ' + p.name + '.');
  };

  HA.A.pmend = el => {
    const p = HA.proj(el.dataset.id); if (!p || !cov(p) || p.cover.ended || !HA.canCover(p)) return;
    const c = Object.assign({}, p.cover, { ended: HA.stamp(), endedOn: T(), endedBy: db().me });
    p.handovers = (Array.isArray(p.handovers) ? p.handovers : []).concat([c]).slice(-20);
    p.cover = Object.assign({}, p.cover, { ended: c.ended, endedOn: c.endedOn, endedBy: c.endedBy });
    HA.act('team', `Cover of ${p.name} by ${HA.pname(c.acting)} ended`, p.id); HA.save(); HA.render(); HA.toast('Cover ended. Open items return to the project lead.');
  };

  // ============================================================== drawing release
  const STATES = ['In progress', 'In review', 'Approved', 'Issued', 'Superseded'];
  HA.DW_PURPOSE = [['GFC', 'Good for construction (GFC)'], ['APP', 'For approval (APP)'], ['TEN', 'For tender (TEN)'], ['INF', 'For information (INF)']];
  const DISC3 = { Architectural: 'ARC', Structural: 'STR', Electrical: 'ELE', Plumbing: 'PHE', Automation: 'AUT', HVAC: 'HVC', Interior: 'INT', Landscape: 'LAN' };
  // records from before the release checks: released ones count as issued, the rest as in progress
  HA.dwState = d => STATES.includes(d.status) ? d.status : (d.released ? 'Issued' : 'In progress');
  const legacy = d => !STATES.includes(d.status) && !!d.released;
  HA.canIssue = p => HA.isBoss() || ['Associate Architect', 'Senior Architect'].includes(title()) || (p && (db().me === p.projLead || db().me === (HA.coverOf(p) || {}).acting));
  const revNo = r => { const m = /(\d+)\s*$/.exec(String(r || '')); return m ? +m[1] : 0; };
  const revStr = n => 'R' + String(n).padStart(2, '0');
  // the practice manual's file name: HA-026-ARC-A105-R03-GFC-20270115.pdf
  HA.dwFile = (d, p, purpose, date) => {
    const num = (/(\d+)\s*$/.exec(String(p?.code || '')) || [, '0'])[1].padStart(3, '0').slice(-3);
    const no = String(d.no || '').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'X';
    return `HA-${num}-${HA.own(DISC3, d.disc) || 'GEN'}-${no}-${revStr(revNo(d.rev))}-${purpose || d.purpose || 'INF'}-${String(date || d.released || T()).replace(/-/g, '')}.pdf`;
  };
  HA.dwFileOK = name => /^HA-\d{3}-[A-Z]{3}-[A-Z0-9]{1,12}-R\d{2}-(GFC|APP|TEN|INF)-\d{8}\.pdf$/.test(String(name || ''));
  const recips = d => Array.isArray(d.recipients) ? d.recipients.filter(r => r && typeof r === 'object' && r.name) : [];
  const findDw = id => db().drawings.find(x => x.id === id);

  const pill = s => `<span class="pill ${({ 'In progress': '', 'In review': 'w', Approved: 'ok', Issued: 'ok', Superseded: '' })[s] || ''}">${esc(s)}</span>`;
  const dwActions = (d, p) => {
    const s = HA.dwState(d), me = db().me, B = [];
    if (s === 'In progress' && HA.canTeam(p)) B.push(['dwsend', 'Send for check']);
    if (s === 'In review') { if (me === d.checker && me !== d.author && me !== d.sentBy) B.push(['dwapprove', 'Approve check'], ['dwreturn', 'Return to author']); }
    if (s === 'Approved' && HA.canIssue(p)) B.push(['dwissue', 'Issue']);
    if (s === 'Approved' && HA.canTeam(p)) B.push(['dwreturn', 'Return to author']);
    if (s === 'Issued' && HA.canTeam(p)) B.push(['dwnewrev', 'New revision']);
    return B.map(([a, l]) => `<button class="btn s${a === 'dwreturn' ? ' g' : ''}" data-a="${a}" data-id="${esc(d.id)}">${l}</button>`).join(' ');
  };
  const whoLine = d => {
    const s = HA.dwState(d);
    if (legacy(d)) return '<small class="muted">Issued before release checks</small>';
    const bits = [];
    if (d.author) bits.push('By ' + esc(HA.first(d.author)));
    if (d.checker) bits.push((s === 'In review' ? 'checking: ' : 'checked by ') + esc(HA.first(d.checker)));
    if (d.issuer) bits.push('issued by ' + esc(HA.first(d.issuer)));
    const back = Array.isArray(d.returns) && d.returns.length && s === 'In progress' ? `<div class="note">Returned: ${esc(d.returns[d.returns.length - 1].defect || '')}</div>` : '';
    return `<small class="muted">${bits.join(' · ')}</small>${back}`;
  };
  const ackCell = d => {
    const R = recips(d); if (!R.length) return HA.dwState(d) === 'Issued' && !legacy(d) ? '<span class="muted">—</span>' : '';
    return R.map((r, i) => r.ack ? `<span class="pill ok" title="Received ${esc(HA.fd(r.ack))}">${esc(r.name)} ✓</span>` : `<button class="btn s g" data-a="dwack" data-id="${esc(d.id)}" data-i="${i}" title="Mark as received">${esc(r.name)}: not yet</button>`).join(' ');
  };

  const drawTab = p => {
    const D = db(), all = D.drawings.filter(d => d.pid === p.id), u = (HA.ui.dw2 = HA.ui.dw2 || Object.create(null)), f = HA.own(u, p.id) || 'current';
    const issued = all.filter(d => HA.dwState(d) === 'Issued'), built = issued.filter(d => d.executed).length;
    const review = all.filter(d => HA.dwState(d) === 'In review').length, approved = all.filter(d => HA.dwState(d) === 'Approved').length;
    const noAck = issued.filter(d => recips(d).some(r => !r.ack)).length;
    const V = f === 'pending' ? issued.filter(d => !d.executed) : f === 'work' ? all.filter(d => ['In progress', 'In review', 'Approved'].includes(HA.dwState(d)))
      : f === 'all' ? all : all.filter(d => HA.dwState(d) !== 'Superseded');
    const seg = (k, l) => `<button data-a="dw2f" data-id="${esc(p.id)}" data-f="${k}" aria-pressed="${f === k}">${l}</button>`;
    return `<div class="kpis"><div class="kpi"><b>${issued.length}</b><span>Current issues</span></div><div class="kpi"><b>${review + approved}</b><span>Checking or ready to issue</span></div><div class="kpi${noAck ? ' hl' : ''}"><b>${noAck}</b><span>Issued, receipt not confirmed</span></div><div class="kpi"><b>${issued.length - built}</b><span>Issued, not built yet</span></div></div>
    <div class="card"><div class="row" style="justify-content:space-between;margin-bottom:6px"><h2 style="margin:0">Drawing register</h2><div class="row"><div class="seg mini" role="group">${seg('current', 'Current')}${seg('work', 'In progress')}${seg('pending', 'Not built yet')}${seg('all', 'All, with superseded')}</div><button class="btn s" data-a="dwadd" data-id="${esc(p.id)}">${HA.icon('plus')}Add drawing</button></div></div>
    <p class="note" style="margin-top:0">Each drawing is checked by someone other than its author before it can be issued. Only the project lead, the acting lead, an Associate or the principal issues it. A change after issue is a new revision; the old one is kept as superseded.</p>
    ${V.length ? `<div class="scroll"><table class="stack"><thead><tr><th>No.</th><th>Title</th><th>Rev</th><th>Status</th><th>Issued</th><th>Received by</th><th>At site</th><th></th></tr></thead><tbody>${V.sort((a, b) => (a.disc + a.no).localeCompare(b.disc + b.no) || revNo(b.rev) - revNo(a.rev)).map(d => {
      const s = HA.dwState(d);
      return `<tr${s === 'Superseded' ? ' style="opacity:.6"' : ''}><td>${esc(d.no)}<div class="note">${esc(d.disc)}</div></td><td><button class="lk" style="background:none;border:0;padding:0;text-align:left" data-a="dwedit" data-id="${esc(d.id)}">${esc(d.title)}</button>${whoLine(d)}${d.file ? `<div class="note">${esc(d.file)}</div>` : ''}${d.note ? `<div class="note">${esc(d.note)}</div>` : ''}</td><td>${esc(d.rev)}</td><td>${pill(s)}${d.purpose ? ` <small>${esc(d.purpose)}</small>` : ''}</td><td>${HA.fd(d.released)}</td><td>${ackCell(d)}</td><td>${s === 'Issued' ? (d.executed ? `<span class="pill ok">Built ${HA.fd(d.executed)}</span> <button class="lk" style="background:none;border:0;font-size:12px" data-a="dwundo" data-id="${esc(d.id)}">undo</button>` : `<button class="btn s g" data-a="dwexec" data-id="${esc(d.id)}">Mark built</button>`) : ''}</td><td>${dwActions(d, p)}</td></tr>`;
    }).join('')}</tbody></table></div>` : `<p class="empty">${f === 'work' ? 'Nothing is being prepared or checked.' : 'No drawings yet.'}</p>`}</div>`;
  };
  HA.WS.drawreg = drawTab;
  HA.A.dw2f = el => { (HA.ui.dw2 = HA.ui.dw2 || Object.create(null))[el.dataset.id] = el.dataset.f; HA.render(); };

  // add or edit: content can change only before issue; an issued revision keeps everything but its note
  const dwForm = (d, pid) => {
    const p = HA.proj(d ? d.pid : pid); if (!p) return;
    const locked = d && ['Issued', 'Superseded', 'Approved', 'In review'].includes(HA.dwState(d));
    const F = locked ? [{ k: 'note', l: 'Note', full: 1 }] : [
      { k: 'no', l: 'Drawing number (for example A-105)', req: 1 }, { k: 'title', l: 'Title', req: 1 }, { k: 'disc', l: 'Discipline', t: 'select', o: HA.DISC, req: 1 },
      { k: 'rev', l: 'Revision', def: 'R00' }, { k: 'author', l: 'Prepared by', t: 'select', o: HA.oTeam(), def: db().me, req: 1 }, ...(HA.pkgField ? HA.pkgField(p) : []), ...(HA.consField ? HA.consField(p, d) : []), { k: 'note', l: 'Note', full: 1 }];
    HA.form(d ? 'Drawing ' + d.no + ' ' + (d.rev || '') : 'Add drawing', F, d, o => {
      if (HA.consViewsIn) { const v = HA.consViewsIn(o); if (v === false) return false; }   // crosswalk views typed: checked against the studio's list
      if (d) { Object.assign(d, o); return; }
      db().drawings.push(Object.assign({ id: HA.nid('dw'), pid: p.id, status: 'In progress', released: '', executed: '', recipients: [] }, o));
      HA.act('drawing', `${o.no} ${o.title} started (${o.rev})`, p.id);
    }, {
      sub: locked ? (HA.dwState(d) === 'Issued' || HA.dwState(d) === 'Superseded' ? 'This revision has been issued, so only its note can change. Use "New revision" for any change to the drawing.' : 'This drawing is being checked. Return it to its author to change it.') : '',
      del: d && (!['Issued', 'Superseded'].includes(HA.dwState(d)) || HA.isBoss()) ? () => { db().drawings = db().drawings.filter(x => x.id !== d.id); } : null
    });
  };
  HA.A.dwadd = el => dwForm(null, el.dataset.id);
  HA.A.dwedit = el => { const d = findDw(el.dataset.id); if (d) dwForm(d); };

  HA.A.dwsend = el => {
    const d = findDw(el.dataset.id), p = d && HA.proj(d.pid); if (!d || !p || HA.dwState(d) !== 'In progress') return;
    const author = d.author || db().me;
    HA.form('Send ' + d.no + ' ' + (d.rev || '') + ' for checking', [
      { k: 'author', l: 'Prepared by', t: 'select', o: HA.oTeam(), def: author, req: 1 },
      { k: 'checker', l: 'Checker (someone who did not prepare it)', t: 'select', o: HA.oTeam(), blank: 'Choose', req: 1 }
    ], { author, checker: d.checker && d.checker !== author ? d.checker : '' }, o => {
      if (o.checker === o.author || o.checker === db().me) { HA.fieldErr(document.getElementById('f_checker'), 'The checker must be someone other than the author and you. In a small team, ask a colleague or arrange an outside review.'); return false; }
      Object.assign(d, { author: o.author, checker: o.checker, status: 'In review', sentAt: HA.stamp(), sentBy: db().me, checkedBy: '', checkedAt: '' });
      HA.act('drawing', `${d.no} ${d.rev} sent to ${HA.pname(o.checker)} for checking`, d.pid);
    });
  };
  HA.A.dwapprove = el => {
    const d = findDw(el.dataset.id); if (!d || HA.dwState(d) !== 'In review' || db().me !== d.checker) return;
    if (d.author === db().me || d.sentBy === db().me) { HA.toast("You prepared or sent this drawing, so you can't check it."); return; }
    HA.form('Approve the check of ' + d.no + ' ' + (d.rev || ''), [
      { k: 'ok', l: 'Confirm', t: 'checks', o: [['brief', 'Checked against the approved brief, standards and the current revisions'], ['comments', 'Earlier comments are closed']], req: 1 },
      { k: 'checkNote', l: 'Check note (optional)', full: 1 }
    ], null, o => {
      if ((o.ok || []).length < 2) { HA.fieldErr(document.getElementById('f_ok'), 'Tick both to approve. Otherwise return it to the author.'); return false; }
      Object.assign(d, { status: 'Approved', checkedBy: db().me, checkedAt: HA.stamp(), checkNote: o.checkNote || '' });
      HA.act('drawing', `${d.no} ${d.rev} checked by ${HA.pname(db().me)}`, d.pid);
    });
  };
  HA.A.dwreturn = el => {
    const d = findDw(el.dataset.id); if (!d || !['In review', 'Approved'].includes(HA.dwState(d))) return;
    HA.form('Return ' + d.no + ' ' + (d.rev || '') + ' to its author', [{ k: 'defect', l: 'What needs correcting', t: 'textarea', req: 1 }, { k: 'due', l: 'Corrected by', t: 'date' }], null, o => {
      d.returns = (Array.isArray(d.returns) ? d.returns : []).concat([{ by: db().me, at: HA.stamp(), defect: o.defect, due: o.due }]).slice(-20);
      Object.assign(d, { status: 'In progress', checkedBy: '', checkedAt: '' });
      HA.act('drawing', `${d.no} ${d.rev} returned to ${HA.pname(d.author)}: ${o.defect}`, d.pid);
    });
  };
  HA.A.dwissue = el => {
    const d = findDw(el.dataset.id), p = d && HA.proj(d.pid); if (!d || !p || HA.dwState(d) !== 'Approved') return;
    if (!HA.canIssue(p)) { HA.toast('Only the project lead, the acting lead, an Associate or the principal can issue drawings.'); return; }
    if (!d.checker || d.checker === d.author || d.checkedBy !== d.checker) { HA.toast('This drawing needs an independent check before it can be issued.'); return; }
    const prev = db().drawings.filter(x => x.pid === d.pid && x.no === d.no && x.id !== d.id && HA.dwState(x) === 'Issued');
    const tracked = !!(HA.consOn && HA.consOn(p)), openFor = pur => (tracked ? HA.consPending(p, d, pur) : []);
    const open0 = openFor(d.purpose || 'GFC');
    HA.form('Issue ' + d.no + ' ' + (d.rev || ''), [
      { k: 'purpose', l: 'Issued for', t: 'select', o: HA.DW_PURPOSE, def: d.purpose || 'GFC', req: 1 },
      { k: 'released', l: 'Issue date', t: 'date', def: T(), req: 1 },
      { k: 'recipients', l: 'Recipients (comma separated: contractor, consultant, client…)', req: 1, full: 1 },
      ...(tracked ? [{ k: 'consnote', l: 'Consultant inputs still open: if you release now, say why (recorded with the issue)', t: 'textarea', full: 1 }]
        : [{ k: 'cleared', l: 'Consultants', t: 'checks', o: [['yes', 'Consultant inputs are cleared for this issue (needed for GFC)']] }]),
      { k: 'file', l: 'File name', full: 1 }
    ], { purpose: d.purpose || 'GFC', recipients: recips(prev[0] || {}).map(r => r.name).join(', '), file: '' }, o => {
      const names = o.recipients.split(',').map(s => s.trim()).filter(Boolean).slice(0, 30);
      if (!names.length) { HA.fieldErr(document.getElementById('f_recipients'), 'Add at least one recipient.'); return false; }
      const open = openFor(o.purpose), note = String(o.consnote || '').trim().slice(0, 500);
      if (tracked && open.length && o.purpose !== 'INF' && note.length < 10) { HA.fieldErr(document.getElementById('f_consnote'), `${open.length} consultant input${open.length > 1 ? 's are' : ' is'} not accepted yet (${open.slice(0, 6).map(x => x.id).join(', ')}${open.length > 6 ? '…' : ''}). Say why it can go now, or wait for them.`); return false; }
      if (!tracked && o.purpose === 'GFC' && !(o.cleared || []).length) { HA.fieldErr(document.getElementById('f_cleared'), 'A Good for construction issue needs consultant inputs cleared.'); return false; }
      const file = o.file || HA.dwFile(d, p, o.purpose, o.released);
      if (!HA.dwFileOK(file)) { HA.fieldErr(document.getElementById('f_file'), 'Use the studio file name, for example ' + HA.dwFile(d, p, o.purpose, o.released) + '. Leave it blank to use that.'); return false; }
      Object.assign(d, { status: 'Issued', purpose: o.purpose, released: o.released, issuer: db().me, issuedAt: HA.stamp(), cleared: tracked ? !open.length : !!(o.cleared || []).length, file,
        ...(tracked ? { consCheck: { at: HA.stamp(), by: db().me, purpose: o.purpose, open: open.map(x => x.id), note: open.length ? note : '' } } : {}),
        recipients: names.map(n => ({ name: n.slice(0, 80), ack: '' })) });
      prev.forEach(x => { x.status = 'Superseded'; x.supersededBy = d.id; });
      HA.act('drawing', `${d.no} ${d.rev} issued (${o.purpose}) to ${names.join(', ')}${prev.length ? '; ' + prev.map(x => x.rev).join(', ') + ' superseded' : ''}`, d.pid);
    }, { sub: `Checked by ${esc(HA.pname(d.checker))}. Leave the file name blank to use ${esc(HA.dwFile(d, p, d.purpose || 'GFC', T()))}.`
      + (tracked ? (open0.length ? `<br><b style="color:var(--red);font-weight:500">${open0.length} consultant input${open0.length > 1 ? 's' : ''} not accepted yet</b> for ${esc(d.purpose || 'GFC')}: ${open0.slice(0, 8).map(x => esc(x.id + ' ' + x.name + ' (' + x.status + ')')).join('; ')}${open0.length > 8 ? '…' : ''}` : '<br>Every consultant input for this drawing is accepted or not needed.') : '') });
  };
  HA.A.dwack = el => {
    const d = findDw(el.dataset.id), R = d && recips(d), i = +el.dataset.i; if (!d || !R || !R[i] || HA.dwState(d) !== 'Issued') return;
    R[i].ack = T(); d.recipients = R; HA.act('drawing', `${R[i].name} confirmed receipt of ${d.no} ${d.rev}`, d.pid); HA.save(); HA.render();
  };
  HA.A.dwnewrev = el => {
    const d = findDw(el.dataset.id); if (!d || HA.dwState(d) !== 'Issued') return;
    const n = db().drawings.filter(x => x.pid === d.pid && x.no === d.no).reduce((m, x) => Math.max(m, revNo(x.rev)), revNo(d.rev)) + 1;
    const nd = { id: HA.nid('dw'), pid: d.pid, no: d.no, title: d.title, disc: d.disc, rev: revStr(n), author: db().me, status: 'In progress', released: '', executed: '', recipients: [], supersedes: d.id, note: '', ...(d.pkg ? { pkg: d.pkg } : {}), ...(Array.isArray(d.views) ? { views: d.views.slice() } : {}) };
    db().drawings.push(nd); HA.act('drawing', `${d.no} ${nd.rev} started from ${d.rev}`, d.pid); HA.save(); HA.render();
    HA.toast(`${d.no} ${nd.rev} started. ${d.rev} stays the current issue until ${nd.rev} is checked and issued.`);
  };
  // "built at site" only for a current issue
  const exec0 = HA.A.dwexec; HA.A.dwexec = el => { const d = findDw(el.dataset.id); if (!d || HA.dwState(d) !== 'Issued') return; exec0(el); };

  // ============================================================== Action Centre
  // opens the project on the tab the item is about
  HA.A.ac_pmgo = el => { const pid = el.dataset.pid, tab = el.dataset.id; if (!HA.proj(pid)) return; HA.ui.ws = HA.ui.ws || {}; HA.ui.ws[pid] = ['team', 'drawreg', 'registers', 'fees', 'chat', 'call', 'checks', 'cons'].includes(tab) ? tab : 'overview'; if (location.hash !== '#p-' + pid) location.hash = 'p-' + pid; else HA.render(); };
  const base = HA.actionItems;
  HA.actionItems = () => {
    const X = base(), D = db(), R = D.resolved || {}, A = D.assigned || {};
    // like every other rule: the principal and admin see all items, everyone else only their own
    const boss = HA.isBoss(), me = D.me;
    const add = o => { if (!boss && o.owner !== me) return; const r = HA.own(R, o.key); if (r && (r === 'done' || HA.days(r) > 0)) return; o.asg = HA.own(A, o.key); X.push(o); };
    const assoc = HA.byRole('Associate Architect') || HA.P0();
    D.projects.filter(p => !['Completed', 'On Hold', 'On hold', 'Not Proceeding'].includes(p.stage)).forEach(p => {
      if (!p.projLead || !p.deputy || p.deputy === p.projLead) add({ key: 'cov:' + p.id, cat: 'Team escalations', pri: 2, pid: p.id, owner: assoc,
        what: !p.projLead ? 'No project lead named' : !p.deputy ? 'No deputy named' : 'Lead and deputy are the same person', why: 'Every project needs a lead and a different deputy who can open the same files, so work continues during leave.',
        who: 'Associate Architect', action: 'Name the lead and deputy', urgency: 'Set before the next absence', btns: [['pmgo', 'Open the team tab', 'team']] });
      const c = cov(p);
      if (c && !c.ended && !c.accepted && c.at && HA.days(String(c.at).slice(0, 10)) <= -1) add({ key: 'cova:' + p.id + ':' + c.at, cat: 'Team escalations', pri: 1, pid: p.id, owner: c.acting,
        what: `Cover of ${p.name} not accepted yet`, why: `${HA.pname(c.by)} asked ${HA.pname(c.acting)} to cover from ${HA.fd(c.from)}. Until it is accepted the project has no acting lead.`,
        who: HA.pname(c.acting), action: 'Accept the cover, or ask for someone else', urgency: 'Waiting since ' + HA.fd(String(c.at).slice(0, 10)), btns: [['pmgo', 'Open the team tab', 'team']] });
      if (c && !c.ended && c.to && HA.days(c.to) < 0) add({ key: 'cove:' + p.id + ':' + c.to, cat: 'Team escalations', pri: 2, pid: p.id, owner: p.projLead || assoc,
        what: `Cover of ${p.name} ended on ${HA.fd(c.to)} but was not handed back`, why: 'Transfer open items and decisions back to the lead, then end the cover.',
        who: HA.pname(p.projLead), action: 'Hand back and end the cover', urgency: 'Past ' + HA.fd(c.to), btns: [['pmgo', 'Open the team tab', 'team']] });
    });
    D.drawings.forEach(d => {
      const p = HA.proj(d.pid); if (!p) return; const s = HA.dwState(d);
      if (s === 'In review' && d.sentAt && HA.days(String(d.sentAt).slice(0, 10)) <= -2) add({ key: 'dwc:' + d.id + ':' + d.sentAt, cat: 'Site and drawings', pri: 1, pid: d.pid, owner: d.checker,
        what: `${d.no} ${d.rev} waiting to be checked`, why: `Sent to ${HA.pname(d.checker)} on ${HA.fd(String(d.sentAt).slice(0, 10))}.`, who: HA.pname(d.checker), action: 'Check it, or return it to the author', urgency: 'Waiting ' + -HA.days(String(d.sentAt).slice(0, 10)) + ' days', btns: [['pmgo', 'Open the drawing register', 'drawreg']] });
      if (s === 'Issued' && !legacy(d) && d.released && HA.days(d.released) <= -2) recips(d).forEach((r, i) => { if (!r.ack) add({ key: 'dwr:' + d.id + ':' + i, cat: 'Site and drawings', pri: d.purpose === 'GFC' ? 1 : 2, pid: d.pid, owner: HA.lead(p),
        what: `${r.name} hasn't confirmed receipt of ${d.no} ${d.rev}`, why: `Issued ${HA.fd(d.released)} for ${d.purpose || 'information'}. Confirm the site has it and that the old copy is withdrawn.`, who: HA.pname(HA.lead(p)), action: 'Confirm receipt', urgency: 'Issued ' + HA.fd(d.released), btns: [['pmgo', 'Open the drawing register', 'drawreg']] }); });
    });
    return X;
  };
})();
