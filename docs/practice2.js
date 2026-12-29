// Studio OS · practice manual, part 2: the registers (minutes, client decisions, consultants, materials and
// procurement, snagging and handover, timesheets, the stage checklist), the escalation ladder and reminders,
// practice manual mode (stages, filing folders, fee split), monthly performance and pilot measures, morning review.
(function () {
  const esc = HA.esc, db = () => HA.db(), T = () => HA.today();
  const arr = v => Array.isArray(v) ? v : [];
  const objs = v => arr(v).filter(x => x && typeof x === 'object' && !Array.isArray(x));   // records only: a corrupt entry is skipped
  const txt = v => (v == null ? '' : String(v));
  const day = v => /^\d{4}-\d{2}-\d{2}/.test(txt(v)) ? txt(v).slice(0, 10) : '';
  const ago = v => day(v) ? -HA.days(day(v)) : 0;            // days since a date (0 if none)
  const title = () => HA.me()?.role || '';
  const coord = p => HA.byRole('Project Coordinator') || HA.lead(p) || HA.P0();
  const assoc = () => HA.byRole('Associate Architect') || HA.P0();

  // ============================================================== practice manual mode
  HA.MANUAL_STAGES = ['Enquiry', 'Appointment', 'Site and brief', 'Concept', 'Client approval', 'Design development', 'Coordination',
    'Drawings and costs', 'Tender', 'Execution', 'Handover', 'Completed'];
  // what each existing stage becomes when a project switches to the manual's stages
  const STAGE_MAP = { 'New Inquiry': 'Enquiry', 'Initial Consultation': 'Appointment', 'Brief Received': 'Site and brief', 'Concept Development': 'Concept',
    'Schematic Design': 'Concept', 'Client Approval': 'Client approval', 'Design Development': 'Design development', 'Detailed Drawings': 'Drawings and costs',
    'Statutory Approvals': 'Coordination', 'Tendering': 'Tender', 'Construction / Site Execution': 'Execution', 'Completed': 'Completed' };
  // the manual's consultancy fee milestones (page 14), tied to the stage that makes each one due
  HA.FEE_MANUAL = [['Appointment and advance', 10, 'Appointment'], ['Concept design approval', 15, 'Client approval'], ['Design development', 15, 'Design development'],
    ['Approval drawings', 10, 'Coordination'], ['Working drawings', 25, 'Drawings and costs'], ['Interior and detailed coordination', 10, 'Tender'],
    ['Site supervision', 10, 'Execution'], ['Handover and closure', 5, 'Completed']];
  HA.FOLDERS = ['00 Administration', '01 Client inputs', '02 Site information', '03 Concept design', '04 Design development', '05 Statutory approvals',
    '06 Consultants', '07 Working drawings', '08 Interiors', '09 Visualisations', '10 BOQ and tender', '11 GFC drawings', '12 Site reports',
    '13 MOM and approvals', '14 Materials', '15 Accounts', '16 Handover', '17 Archive'];
  const OLD_CATS = HA.DOC_CATS.slice();
  HA.manualOn = () => !!(db().settings && db().settings.manual === true);
  const usesManual = p => arr(p?.stages).includes('Drawings and costs');
  // documents are filed in the manual's numbered folders (older categories stay listed while a document uses them)
  const applyFolders = () => {
    const used = new Set(objs(db().docs).map(d => d && d.cat));
    HA.DOC_CATS = HA.manualOn() ? HA.FOLDERS.concat(OLD_CATS.filter(c => used.has(c))) : OLD_CATS.slice();
  };
  // the fee schedule offered to a project follows its stages
  const FEE_OLD = HA.FEE_STD;
  const fsstd0 = HA.A.fsstd;
  HA.A.fsstd = el => { const p = HA.proj(el.dataset.id); HA.FEE_STD = usesManual(p) ? HA.FEE_MANUAL : FEE_OLD; try { fsstd0(el); } finally { HA.FEE_STD = FEE_OLD; } };

  HA.A.pmmode = () => {
    if (!HA.isBoss()) return;
    const S = db().settings, on = !HA.manualOn();
    S.manual = on;
    if (on) { if (!S.oldStages) S.oldStages = arr(S.defaultStages).slice(); S.defaultStages = HA.MANUAL_STAGES.slice(); }
    else if (arr(S.oldStages).length) { S.defaultStages = S.oldStages.slice(); delete S.oldStages; }
    applyFolders(); HA.act('settings', on ? 'Practice manual mode switched on' : 'Practice manual mode switched off');
    HA.save(); HA.render(); HA.toast(on ? 'New projects now use the practice manual\'s 12 stages, fee split and numbered folders.' : 'Practice manual mode is off for new projects.');
  };
  // move one project onto the manual's stages (its fee stages follow)
  HA.A.pmstages = el => {
    const p = HA.proj(el.dataset.id); if (!p || usesManual(p) || !HA.canTeam(p)) return;
    const was = p.stage;
    p.stages = HA.MANUAL_STAGES.slice();
    p.stage = HA.own(STAGE_MAP, was) || (['On Hold', 'Archived'].includes(was) ? was : 'Enquiry');
    arr(db().feestages).filter(f => f.pid === p.id).forEach(f => { f.trigger = HA.own(STAGE_MAP, f.trigger) || f.trigger; });
    HA.act('stage', `${p.name} moved to the practice manual's stages (${was} → ${p.stage})`, p.id); HA.save(); HA.render();
    HA.toast(`${p.name} now uses the manual's stages. "${was}" became "${p.stage}".`);
  };
  const settings0 = HA.V.settings;
  HA.V.settings = () => {
    const html = settings0();
    if (!HA.isBoss()) return html;
    const off = db().projects.filter(p => !usesManual(p) && !['Completed', 'Archived'].includes(p.stage));
    return html + `<div class="card" style="margin-top:18px"><h2>Practice manual</h2>
      <p class="note" style="margin-top:0">Run new projects the way the practice manual describes: its 12 stages (Enquiry to Closure), its consultancy fee split (10, 15, 15, 10, 25, 10, 10 and 5%) and its numbered project folders (00 Administration to 17 Archive). Existing projects keep their stages until you move them.</p>
      <div class="row"><button class="btn${HA.manualOn() ? ' g' : ''}" data-a="pmmode">${HA.manualOn() ? 'Switch practice manual mode off' : 'Switch practice manual mode on'}</button></div>
      ${off.length ? `<p class="note">${off.length} live project${off.length > 1 ? 's use' : ' uses'} the earlier stages. Open a project's Registers tab to move it.</p>` : ''}</div>
      <div class="card" style="margin-top:18px"><h2>Hourly cost rates <button data-a="pmrates">Edit</button></h2><p class="note" style="margin-top:0">Used for the "Hours and cost" report against each project's fee. Only the principal, admin and accounts can see them.</p>
      <p class="note">${objs(db().rates).filter(r => r && +r.perHour > 0).length} of ${db().team.length} people have a rate.</p></div>`;
  };
  HA.A.pmrates = () => {
    if (!HA.isBoss()) return;
    const D = db(); D.rates = objs(D.rates);
    HA.form('Hourly cost rates (₹ per hour)', D.team.map(m => ({ k: 'r_' + m.id, l: `${m.name} (${m.role})`, t: 'number' })),
      Object.fromEntries(D.team.map(m => ['r_' + m.id, rateOf(m.id) || ''])), o => {
        for (const m of D.team) {
          const v = +o['r_' + m.id] || 0; if (v < 0 || v > 100000) { HA.fieldErr(document.getElementById('f_r_' + m.id), 'Enter a rate between 0 and 1,00,000.'); return false; }
          const r = D.rates.find(x => x.who === m.id);
          if (r) r.perHour = v; else if (v) D.rates.push({ id: 'rate-' + m.id, who: m.id, perHour: v });
        }
        HA.act('settings', 'Hourly cost rates updated');
      });
  };

  // ============================================================== register engine
  const REG = {};
  const opt = (k, l, o, x) => Object.assign({ k, l, t: 'select', o }, x || {});
  const CONS = ['Structural', 'Electrical', 'Public health engineering', 'HVAC', 'Fire', 'Landscape', 'Façade', 'Lighting', 'Quantity surveyor', 'Liaison', 'Acoustics', 'Kitchen'];
  REG.moms = { label: 'Minutes of meetings', one: 'minutes', title: r => `${txt(r.kind) || 'Meeting'} · ${HA.fd(day(r.date))}`,
    fields: () => [{ k: 'date', l: 'Meeting date', t: 'date', def: T(), req: 1 }, opt('kind', 'Meeting', ['Client meeting', 'Consultant coordination', 'Site meeting', 'Design review', 'Internal']),
      { k: 'attendees', l: 'Attended by', full: 1 }, { k: 'points', l: 'Decisions and actions (one per line: what, owner, due date)', t: 'textarea', req: 1 },
      { k: 'issued', l: 'Minutes issued on (leave blank until sent)', t: 'date' }],
    cols: [['Meeting', r => esc(txt(r.kind))], ['Date', r => HA.fd(day(r.date))], ['Issued', r => day(r.issued) ? HA.fd(day(r.issued)) + (HA.days(day(r.issued)) - HA.days(day(r.date)) > 1 ? ' <span class="pill w">late</span>' : '') : '<span class="pill w">Not issued</span>']] };
  REG.cdecisions = { label: 'Client decisions', one: 'decision', title: r => txt(r.what),
    fields: () => [{ k: 'what', l: 'Decision needed', req: 1, full: 1 }, opt('owner', 'Who decides', ['Client', 'Architect', 'Consultant', 'Principal']),
      { k: 'due', l: 'Needed by', t: 'date' }, opt('status', 'Status', ['Pending', 'Approved', 'Revision', 'Rejected']),
      opt('source', 'Asked by', ['Meeting', 'Call', 'Email', 'WhatsApp', 'Site visit']), { k: 'drawing', l: 'Drawing and revision affected (for example A105 R03)' },
      { k: 'impact', l: 'Cost and time impact', full: 1 }, { k: 'response', l: 'Written response or approval (as received)', t: 'textarea' }],
    cols: [['Decision', r => esc(txt(r.what))], ['Who', r => esc(txt(r.owner))], ['Needed by', r => HA.fd(day(r.due))], ['Status', r => `<span class="pill ${r.status === 'Approved' ? 'ok' : r.status === 'Pending' ? 'w' : ''}">${esc(txt(r.status) || 'Pending')}</span>`]] };
  REG.consults = { label: 'Consultants', one: 'consultant item', title: r => `${txt(r.consultant)}: ${txt(r.item)}`,
    fields: () => [opt('consultant', 'Consultant', CONS, { req: 1 }), { k: 'item', l: 'Deliverable (for example column layout)', req: 1 },
      { k: 'sentRev', l: 'Architectural revision sent (for example A105 R03)' }, { k: 'sent', l: 'Sent on', t: 'date', def: T() }, { k: 'due', l: 'Due', t: 'date', req: 1 },
      opt('status', 'Status', ['Sent', 'Awaiting input', 'Received', 'Under review', 'Approved']), { k: 'next', l: 'Next action', full: 1 }],
    cols: [['Consultant', r => esc(txt(r.consultant))], ['Deliverable', r => esc(txt(r.item))], ['Due', r => HA.fd(day(r.due))],
      ['Status', r => { const late = ['Sent', 'Awaiting input'].includes(r.status) && day(r.due) && HA.days(day(r.due)) < 0; return `<span class="pill ${late ? 'r' : r.status === 'Approved' ? 'ok' : ''}">${late ? 'Overdue' : esc(txt(r.status) || 'Sent')}</span>`; }]] };
  REG.materials = { label: 'Materials and procurement', one: 'material', title: r => `${txt(r.category)}${r.spec ? ': ' + txt(r.spec) : ''}`,
    fields: () => [{ k: 'category', l: 'Category (for example flooring)', req: 1 }, { k: 'spec', l: 'Selection and specification', full: 1 }, { k: 'vendor', l: 'Vendor' },
      { k: 'qty', l: 'Quantity' }, { k: 'rate', l: 'Approved rate (₹)', t: 'number' }, { k: 'lead', l: 'Lead time (days)', t: 'number' }, { k: 'needBy', l: 'Needed on site by', t: 'date' },
      opt('selection', 'Selection', ['Pending', 'In progress', 'Complete']), opt('sample', 'Sample', ['Pending', 'Received']), opt('approval', 'Approval', ['Pending', 'Approved', 'Rejected']),
      opt('procurement', 'Procurement', ['Pending', 'Ordered', 'Delivered', 'Installed']), { k: 'delivered', l: 'Delivered on', t: 'date' }, { k: 'installed', l: 'Installed on', t: 'date' }],
    cols: [['Material', r => esc(txt(r.category)) + (r.spec ? `<div class="note">${esc(txt(r.spec))}</div>` : '')], ['Selection', r => esc(txt(r.selection) || 'Pending')], ['Sample', r => esc(txt(r.sample) || 'Pending')],
      ['Approval', r => esc(txt(r.approval) || 'Pending')], ['Procurement', r => esc(txt(r.procurement) || 'Pending')], ['Needed by', r => HA.fd(day(r.needBy))]] };
  REG.snags = { label: 'Snagging and handover', one: 'item', title: r => txt(r.item),
    fields: () => [opt('kind', 'Type', ['Snag', 'As-built drawings', 'Operation manuals', 'Client acceptance'], { req: 1 }), { k: 'item', l: 'Item', req: 1, full: 1 },
      { k: 'location', l: 'Location' }, { k: 'contractor', l: 'Contractor' }, opt('pri', 'Priority', ['Critical', 'High', 'Medium']), { k: 'due', l: 'Rectify by', t: 'date' },
      opt('status', 'Status', ['Open', 'Fixed', 'Verified', 'Not applicable'])],
    cols: [['Item', r => esc(txt(r.item)) + `<div class="note">${esc(txt(r.kind))}${r.location ? ' · ' + esc(txt(r.location)) : ''}</div>`], ['Contractor', r => esc(txt(r.contractor))], ['Rectify by', r => HA.fd(day(r.due))],
      ['Status', r => `<span class="pill ${r.status === 'Verified' ? 'ok' : r.status === 'Open' ? 'w' : ''}">${esc(txt(r.status) || 'Open')}</span>`]] };
  REG.timesheets = { label: 'Timesheets', one: 'time entry', title: r => `${HA.pname(r.who)} · ${HA.fd(day(r.date))}`, own: true,
    fields: p => [{ k: 'date', l: 'Date', t: 'date', def: T(), req: 1 }, { k: 'hours', l: 'Hours', t: 'number', req: 1 },
      opt('stage', 'Stage', arr(p.stages)), opt('task', 'Task', db().tasks.filter(t => t.pid === p.id && !t.archived).slice(0, 200).map(t => [t.id, txt(t.title).slice(0, 70)]), { blank: 'None' }), { k: 'note', l: 'Note', full: 1 }],
    cols: [['Person', r => esc(HA.pname(r.who))], ['Date', r => HA.fd(day(r.date))], ['Hours', r => esc(txt(+r.hours || 0))], ['Stage', r => esc(txt(r.stage))]] };
  REG.checklist = { label: 'Stage checklist', one: 'check', title: r => txt(r.item),
    fields: () => [{ k: 'stage', l: 'Stage gate', req: 1 }, { k: 'item', l: 'Check', req: 1, full: 1 }, opt('owner', 'Owner', HA.oTeam(), { blank: 'Choose' }),
      { k: 'due', l: 'Due', t: 'date' }, opt('reviewer', 'Reviewer', HA.oTeam(), { blank: 'None' }), opt('status', 'Status', ['Open', 'Done', 'Not applicable']),
      { k: 'reason', l: 'Reason (needed when it does not apply)', full: 1 }, { k: 'evidence', l: 'Evidence (document, drawing or note)', full: 1 }],
    cols: [['Gate', r => esc(txt(r.stage))], ['Check', r => esc(txt(r.item)) + (r.status === 'Not applicable' && r.reason ? `<div class="note">Not applicable: ${esc(txt(r.reason))}</div>` : '')],
      ['Owner', r => esc(HA.pname(r.owner) || '—')], ['Due', r => HA.fd(day(r.due))], ['Status', r => `<span class="pill ${r.status === 'Done' ? 'ok' : r.status === 'Not applicable' ? '' : 'w'}">${esc(txt(r.status) || 'Open')}</span>`]] };
  const RKEYS = Object.keys(REG);
  RKEYS.forEach(k => { if (!Array.isArray(db()[k])) db()[k] = []; });

  // the stage checklist the manual asks to copy at appointment (pages 3 and 9): [gate, check, who usually owns it]
  HA.CHECK_TPL = [
    ['Appointment', 'Signed scope and appointment agreement filed', 'Studio Administrator'], ['Appointment', 'Start conditions agreed', 'Principal Architect'],
    ['Appointment', 'Project lead and deputy named', 'Associate Architect'], ['Appointment', 'Fee milestones agreed against the signed appointment', 'Accounts Manager'],
    ['Appointment', 'Advance payment confirmed', 'Accounts Manager'], ['Appointment', 'Project code created and site documents collected', 'Project Coordinator'],
    ['Appointment', 'Project team allocated', 'Associate Architect'], ['Appointment', 'Requirements documented, schedule prepared, kick-off held', 'Project Architect'],
    ['Feasibility', 'Measurements, topographical survey and site photographs verified', 'Project Architect'], ['Feasibility', 'Soil investigation coordinated', 'Project Coordinator'],
    ['Feasibility', 'Orientation, climate, access and surroundings studied', 'Project Architect'], ['Feasibility', 'Regulations, setbacks, permissible development, area statement and parking checked', 'Project Architect'],
    ['Feasibility', 'Preliminary cost estimate and site analysis report accepted', 'Project Architect'],
    ['Concept', 'Brief confirmed: requirements, space programme, references, mood boards', 'Project Architect'], ['Concept', 'Options: zoning, circulation, plans, massing, elevations, 3D, area statement', 'Project Architect'],
    ['Concept', 'Internal review held', 'Principal Architect'], ['Concept', 'Written client approval of the selected option', 'Project Architect'],
    ['Design freeze', 'Plans, sections, elevations, grid, stairs, lifts, shafts, toilets and kitchens finalised', 'Project Architect'], ['Design freeze', 'Façade materials and landscape plans', 'Project Architect'],
    ['Design freeze', 'Services interfaces coordinated with consultants', 'Project Coordinator'], ['Design freeze', 'Client sign-off and baseline revision recorded', 'Project Architect'],
    ['Tender', 'Coordinated tender set, quantities, clarifications and exclusions', 'Project Architect'], ['Tender', 'Bids compared and contractor appointment recorded by the client', 'Project Architect'],
    ['Construction issue', 'Drawings checked, comments closed, consultant clearances, issue register updated', 'Project Architect'], ['Construction issue', 'Site receipt confirmed and superseded copies withdrawn', 'Site Architect'],
    ['Site work', 'Inspection records with photos against the current issue', 'Site Architect'], ['Site work', 'Queries resolved and corrections verified', 'Site Architect'],
    ['Handover', 'Snags closed and verified', 'Project Architect'], ['Handover', 'As-built set and manuals delivered', 'Project Architect'],
    ['Handover', 'Client acceptance and fee reconciliation', 'Accounts Manager'], ['Handover', 'Project archived', 'Project Coordinator']];
  HA.A.pmchkcopy = el => {
    const p = HA.proj(el.dataset.id); if (!p || !HA.canTeam(p) || db().checklist.some(c => c.pid === p.id)) return;
    // the owner is someone on the project with that title, else the studio's person with it, else the project lead
    const who = role => role === 'Project Architect' ? HA.lead(p) : (arr(p.team).find(id => HA.person(id)?.role === role) || HA.byRole(role) || HA.lead(p));
    HA.CHECK_TPL.forEach(([stage, item, role], k) => db().checklist.push({ id: HA.nid('ck'), pid: p.id, k, stage, item, owner: who(role), due: '', reviewer: '', status: 'Open', reason: '', evidence: '' }));
    HA.act('task', 'Stage checklist copied for ' + p.name, p.id); HA.save(); HA.render(); HA.toast('Checklist copied. Mark anything outside the scope "Not applicable" with a reason, and set due dates.');
  };

  const regForm = (key, p, r) => {
    const R = REG[key], me = db().me;
    if (R.own && r && r.who !== me && !HA.isBoss()) { HA.toast('You can only change your own hours.'); return; }
    HA.form(r ? 'Edit ' + R.one : 'Add ' + R.one, R.fields(p), r, o => {
      if (key === 'checklist' && o.status === 'Not applicable' && !o.reason) { HA.fieldErr(document.getElementById('f_reason'), 'Say why this check does not apply.'); return false; }
      if (key === 'timesheets' && !(o.hours > 0 && o.hours <= 24)) { HA.fieldErr(document.getElementById('f_hours'), 'Hours must be between 0 and 24.'); return false; }
      if (key === 'snags' && r && o.status === 'Verified' && r.status !== 'Verified') { o.verifiedBy = me; o.verifiedOn = T(); }
      if (key === 'cdecisions' && r && o.status === 'Approved' && r.status !== 'Approved') o.decidedOn = T();
      if (r) { Object.assign(r, o); return; }
      const rec = Object.assign({ id: HA.nid(key.slice(0, 2)), pid: p.id, created: T(), by: me }, o);
      if (R.own) rec.who = me;
      db()[key].push(rec); HA.act('task', `${R.label}: ${R.title(rec)} added`, p.id);
    }, { del: r && (!R.own || r.who === me || HA.isBoss()) ? () => { db()[key] = db()[key].filter(x => x.id !== r.id); } : null });
  };
  HA.A.pmregadd = el => { const p = HA.proj(el.dataset.id); if (p && HA.canTeam(p) && HA.own(REG, el.dataset.k)) regForm(el.dataset.k, p, null); };
  HA.A.pmregedit = el => { const k = el.dataset.k; if (!HA.own(REG, k)) return; const r = objs(db()[k]).find(x => x.id === el.dataset.id); const p = r && HA.proj(r.pid); if (p && HA.canTeam(p)) regForm(k, p, r); };
  HA.A.pmregtab = el => { (HA.ui.reg = HA.ui.reg || Object.create(null))[el.dataset.id] = el.dataset.k; HA.render(); };

  const regTab = p => {
    const k = (HA.ui.reg && HA.own(HA.ui.reg, p.id)) || 'moms', R = HA.own(REG, k) || REG.moms, key = HA.own(REG, k) ? k : 'moms';
    const L = objs(db()[key]).filter(r => r.pid === p.id);
    const seg = RKEYS.map(x => `<button data-a="pmregtab" data-id="${esc(p.id)}" data-k="${x}" aria-pressed="${x === key}">${esc(REG[x].label)}</button>`).join('');
    let extra = '';
    if (key === 'checklist' && !L.length) extra = `<p class="note">Copy the practice manual's stage checklist (${HA.CHECK_TPL.length} checks across 8 gates), then mark anything outside the scope "Not applicable" with a reason.</p><button class="btn s" data-a="pmchkcopy" data-id="${esc(p.id)}">Copy the standard checklist</button>`;
    if (key === 'timesheets') { const h = L.reduce((a, r) => a + (+r.hours || 0), 0), byS = Object.create(null); L.forEach(r => { const s = txt(r.stage) || 'No stage'; byS[s] = (byS[s] || 0) + (+r.hours || 0); });
      extra = `<p class="note">${h} hours recorded${Object.keys(byS).length ? ': ' + Object.entries(byS).map(([s, n]) => `${esc(s)} ${n}`).join(' · ') : ''}. Each person records their own hours.</p>`; }
    if (key === 'snags') { const open = L.filter(r => r.kind === 'Snag' && !['Verified', 'Not applicable'].includes(r.status)).length, need = ['As-built drawings', 'Operation manuals', 'Client acceptance'].filter(x => !L.some(r => r.kind === x && r.status === 'Verified'));
      extra = `<p class="note">${open} open snag${open === 1 ? '' : 's'}. ${need.length ? 'Still needed for handover: ' + need.join(', ') + '.' : 'Handover documents complete.'}</p>`; }
    if (key === 'checklist' && L.length) { const done = L.filter(r => ['Done', 'Not applicable'].includes(r.status)).length, noOwner = L.filter(r => r.status === 'Open' && !r.owner).length;
      extra = `<p class="note">${done} of ${L.length} checks closed${noOwner ? ` · <b>${noOwner} without an owner</b>` : ''}.</p>`; }
    const can = HA.canTeam(p);
    return `${usesManual(p) ? '' : `<div class="card" style="margin-bottom:18px"><p class="note" style="margin:0">This project uses the earlier stages. ${can ? `<button class="btn s g" data-a="pmstages" data-id="${esc(p.id)}">Move it to the practice manual's stages</button>` : ''}</p></div>`}
    <div class="card"><div class="row" style="justify-content:space-between;margin-bottom:6px"><div class="seg mini scroll" role="group" aria-label="Register">${seg}</div>${can ? `<button class="btn s" data-a="pmregadd" data-id="${esc(p.id)}" data-k="${key}">${HA.icon('plus')}Add ${esc(R.one)}</button>` : ''}</div>${extra}
    ${L.length ? `<div class="scroll"><table class="stack"><thead><tr>${R.cols.map(c => `<th>${esc(c[0])}</th>`).join('')}</tr></thead><tbody>${L.sort((a, b) => txt(a.k ?? '').localeCompare(txt(b.k ?? ''), undefined, { numeric: true }) || txt(b.date || b.due).localeCompare(txt(a.date || a.due))).map(r => `<tr>${R.cols.map((c, i) => `<td>${i === 0 ? `<button class="lk" style="background:none;border:0;padding:0;text-align:left" data-a="pmregedit" data-k="${key}" data-id="${esc(r.id)}">${HA.safe('register cell', () => c[1](r), '')}</button>` : HA.safe('register cell', () => c[1](r), '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : key === 'checklist' ? '' : `<p class="empty">Nothing recorded yet.</p>`}</div>`;
  };
  HA.WS.registers = regTab;

  // ============================================================== escalation ladder and other reminders (pages 16-17)
  const base = HA.actionItems;
  HA.actionItems = () => {
    const X = base(), D = db(), R = D.resolved || {}, A = D.assigned || {}, boss = HA.isBoss(), me = D.me;
    const add = o => { if (!boss && o.owner !== me) return; const r = HA.own(R, o.key); if (r && (r === 'done' || HA.days(r) > 0)) return; o.asg = HA.own(A, o.key); X.push(o); };
    const go = (tab) => [['pmgo', tab === 'registers' ? 'Open the registers' : 'Open the project', tab]];
    D.tasks.forEach(t => {
      if (!t || t.status === 'Done' || t.archived || !t.who || !day(t.due)) return;
      const d = HA.days(day(t.due)), p = t.pid && HA.proj(t.pid), lead = p ? HA.lead(p) : HA.P0();
      // reminders to the person doing the work (they see them; the principal's list isn't filled with them)
      if (t.who === me && (d === 1 || d === 2)) add({ key: 'tl48:' + t.id + ':' + t.due, cat: 'Important deadlines', pri: 2, pid: t.pid, owner: t.who, what: `Due in ${d} day${d > 1 ? 's' : ''}: ${t.title}`, why: `${HA.priLabel(t.pri)}${p ? ' · ' + p.name : ''}.`, who: HA.pname(t.who), action: 'Finish it, or ask for help now', urgency: 'Due ' + HA.fd(day(t.due)) });
      if (t.who === me && d === 0) add({ key: 'tl0:' + t.id + ':' + t.due, cat: 'Important deadlines', pri: 1, pid: t.pid, owner: t.who, what: `Due today: ${t.title}`, why: `${HA.priLabel(t.pri)}${p ? ' · ' + p.name : ''}.`, who: HA.pname(t.who), action: 'Finish it today or agree a new date', urgency: 'Due today' });
      if (d >= 0) return;
      const late = -d;
      // 1 day late: the Project Architect; 3 days: the Associate; 5 days: the Associate reviews recovery (manual edition 02)
      const lvl = t.pri === 'Urgent' ? 1 : late >= 5 ? 5 : late >= 3 ? 3 : 1;
      const owner = lvl === 1 ? lead : assoc();
      add({ key: `esc${lvl}:${t.id}:${t.due}`, cat: 'Team escalations', pri: lvl >= 3 || t.pri === 'Urgent' ? 0 : 1, pid: t.pid, owner,
        what: `${late} day${late > 1 ? 's' : ''} overdue: ${t.title}`, why: `${HA.pname(t.who)} · ${HA.priLabel(t.pri)}${t.origDue && t.origDue !== t.due ? ` · originally due ${HA.fd(day(t.origDue))}` : ''}${t.delay ? ` · reason: ${t.delay}` : ''}.`,
        who: lvl === 1 ? 'Project lead' : 'Associate Architect', action: lvl === 5 ? 'Review the recovery plan. Refer only reserved matters to the principal.' : lvl === 3 ? 'Agree a recovery date or move the work' : 'Check with the person and set the next step',
        urgency: `Was due ${HA.fd(day(t.due))}`, btns: [['task', 'Open the task', t.id]] });
    });
    D.tasks.forEach(t => {   // a deadline that moved without a reason, and work waiting on an overdue task
      if (!t || t.status === 'Done' || t.archived) return;
      if (day(t.origDue) && day(t.due) > day(t.origDue) && !txt(t.delay).trim()) add({ key: 'tlr:' + t.id + ':' + t.due, cat: 'Important deadlines', pri: 2, pid: t.pid, owner: t.who || HA.P0(),
        what: `Deadline moved without a reason: ${t.title}`, why: `Originally due ${HA.fd(day(t.origDue))}, now ${HA.fd(day(t.due))}. The manual keeps the original date visible and the reason recorded.`, who: HA.pname(t.who), action: 'Add the reason in the task', urgency: 'Moved' });
      const dep = t.dep && D.tasks.find(x => x.id === t.dep);
      if (dep && dep.status !== 'Done' && HA.overdue(dep)) { const p = t.pid && HA.proj(t.pid); add({ key: 'blk:' + t.id + ':' + dep.id, cat: 'Team escalations', pri: 1, pid: t.pid, owner: p ? HA.lead(p) : HA.P0(),
        what: `Blocked: ${t.title}`, why: `It waits for “${dep.title}” (${HA.pname(dep.who)}), which is overdue since ${HA.fd(day(dep.due))}.`, who: 'Project lead', action: 'Decide who resolves it and when; keep other work moving', urgency: 'Blocked now' }); }
    });
    const proj = id => HA.proj(id);
    objs(D.moms).forEach(m => { const p = m && proj(m.pid); if (!p || day(m.issued) || ago(m.date) < 1) return; add({ key: 'mom:' + m.id, cat: 'Client communication', pri: ago(m.date) > 2 ? 1 : 2, pid: m.pid, owner: coord(p),
      what: `Minutes not issued: ${txt(m.kind) || 'meeting'} on ${HA.fd(day(m.date))}`, why: 'Minutes go out within 24 hours, with an owner and a due date for each decision.', who: HA.pname(coord(p)), action: 'Issue the minutes', urgency: `${ago(m.date)} days since the meeting`, btns: go('registers') }); });
    objs(D.cdecisions).forEach(x => { const p = x && proj(x.pid); if (!p || (x.status && x.status !== 'Pending')) return; const since = ago(x.created);
      if (x.owner === 'Client' && since >= 3) add({ key: 'dec:' + x.id + ':' + Math.floor(since / 3), cat: 'Client communication', pri: day(x.due) && HA.days(day(x.due)) < 0 ? 0 : 1, pid: x.pid, owner: HA.lead(p),
        what: `Client decision pending ${since} days: ${txt(x.what)}`, why: `${day(x.due) ? 'Needed by ' + HA.fd(day(x.due)) + '. ' : ''}${x.drawing ? 'Affects ' + txt(x.drawing) + '. ' : ''}Follow up with the client and record the written answer.`, who: HA.pname(HA.lead(p)), action: 'Follow up with the client', urgency: `Asked ${HA.fd(day(x.created))}`, btns: go('registers') });
      else if (day(x.due) && HA.days(day(x.due)) < 0) add({ key: 'decd:' + x.id, cat: 'Approvals', pri: 1, pid: x.pid, owner: x.owner === 'Principal' ? HA.P0() : HA.lead(p), what: `Decision overdue: ${txt(x.what)}`, why: `${txt(x.owner) || 'Someone'} was to decide by ${HA.fd(day(x.due))}.`, who: txt(x.owner), action: 'Decide, or set a new date', urgency: 'Overdue', btns: go('registers') }); });
    objs(D.consults).forEach(c => { const p = c && proj(c.pid); if (!p || !['Sent', 'Awaiting input', undefined, ''].includes(c.status) || !day(c.due) || HA.days(day(c.due)) >= 0) return;
      add({ key: 'con:' + c.id + ':' + c.due, cat: 'Team escalations', pri: 1, pid: c.pid, owner: coord(p), what: `${txt(c.consultant)} late: ${txt(c.item)}`, why: `Was due ${HA.fd(day(c.due))}${c.sentRev ? ' against ' + txt(c.sentRev) : ''}. Ask for a revised date.`, who: HA.pname(coord(p)), action: 'Request a revised date from the consultant', urgency: `${-HA.days(day(c.due))} days late`, btns: go('registers') }); });
    objs(D.materials).forEach(m => { const p = m && proj(m.pid); if (!p || !day(m.needBy) || ['Ordered', 'Delivered', 'Installed'].includes(m.procurement)) return; const left = HA.days(day(m.needBy)) - (+m.lead || 0);
      if (left <= 7) add({ key: 'mat:' + m.id + ':' + m.needBy, cat: 'Site and drawings', pri: left < 0 ? 0 : 1, pid: m.pid, owner: m.approval === 'Approved' ? coord(p) : HA.lead(p), what: `${left < 0 ? 'Order late' : 'Order soon'}: ${txt(m.category)}`, why: `Needed on site by ${HA.fd(day(m.needBy))} with ${+m.lead || 0} days lead time. ${m.approval === 'Approved' ? 'Approved, not yet ordered.' : 'Not yet approved.'}`, who: 'Procurement', action: m.approval === 'Approved' ? 'Place the order' : 'Get the material approved', urgency: left < 0 ? `${-left} days behind` : `${left} days to order`, btns: go('registers') }); });
    objs(D.snags).forEach(s => { const p = s && proj(s.pid); if (!p || s.status !== 'Open' && s.status || !day(s.due) || HA.days(day(s.due)) >= 0) return;
      add({ key: 'sng:' + s.id + ':' + s.due, cat: 'Site and drawings', pri: s.pri === 'Critical' ? 0 : 1, pid: s.pid, owner: HA.lead(p), what: `Snag not rectified: ${txt(s.item)}`, why: `${txt(s.contractor) || 'Contractor'} was to fix it by ${HA.fd(day(s.due))}${s.location ? ' (' + txt(s.location) + ')' : ''}.`, who: txt(s.contractor), action: 'Chase the contractor and re-inspect', urgency: 'Overdue', btns: go('registers') }); });
    objs(D.checklist).forEach(c => { const p = c && proj(c.pid); if (!p || c.status !== 'Open' && c.status) return;
      if (!c.owner) add({ key: 'cko:' + c.pid, cat: 'Team escalations', pri: 2, pid: c.pid, owner: HA.lead(p), what: `Checklist items without an owner on ${p.name}`, why: 'The manual releases no unassigned work: give each check an owner and a date.', who: 'Project lead', action: 'Assign owners', urgency: 'Before work starts', btns: go('registers') });
      else if (day(c.due) && HA.days(day(c.due)) < 0) add({ key: 'ckd:' + c.id, cat: 'Important deadlines', pri: 1, pid: c.pid, owner: c.owner, what: `Stage check overdue: ${txt(c.item)}`, why: `${txt(c.stage)} gate on ${p.name}, due ${HA.fd(day(c.due))}.`, who: HA.pname(c.owner), action: 'Complete it or mark it not applicable with a reason', urgency: 'Overdue', btns: go('registers') }); });
    // a milestone done: check whether a fee stage can now be billed (accounts)
    if (HA.can('finance')) objs(D.feestages).forEach(f => { if (!f || f.inv) return; const p = proj(f.pid); if (!p || HA.feeStatus(f) !== 'Claimable') return;
      add({ key: 'bill:' + f.id, cat: 'Financial follow-ups', pri: 2, pid: f.pid, owner: HA.ACC(), what: `Billing check: ${txt(f.stage)} on ${p.name}`, why: 'The project has reached this stage. Check the deliverable against the signed appointment before invoicing.', who: HA.pname(HA.ACC()), action: 'Check and raise the invoice', urgency: 'Due now', btns: [['fsinvoice', 'Raise invoice', f.id]] }); });
    return X.sort((a, b) => a.pri - b.pri || a.cat.localeCompare(b.cat));
  };

  // ============================================================== reports: monthly performance, pilot measures, hours
  const pct = (n, d) => d ? Math.round(n / d * 100) + '%' : 'no data';
  const inRange = (v, from, to) => { const x = day(v); return x && x >= from && x <= to; };
  HA.REPORTS.push('Monthly performance', 'Practice independence', 'Timesheet hours', 'Hours and cost');
  HA.FIN_R.push('Hours and cost');   // uses the hourly cost rates: finance roles only
  const rateOf = who => +((objs(db().rates).find(r => r && r.who === who) || {}).perHour) || 0;
  const report0 = HA.report;
  HA.report = (type, from, to, proj) => {
    const D = db(), pf = x => !proj || proj === 'all' || x.pid === proj;
    if (type === 'Monthly performance') {
      const dw = objs(D.drawings).filter(d => pf(d) && HA.dwState(d) === 'Issued' && inRange(d.released, from, to));
      const tasks = objs(D.tasks).filter(t => pf(t) && inRange(t.due, from, to)), tDone = tasks.filter(t => t.status === 'Done');
      const moms = objs(D.moms).filter(m => pf(m) && inRange(m.date, from, to)), momOK = moms.filter(m => day(m.issued) && HA.days(day(m.issued)) - HA.days(day(m.date)) <= 1);
      const vis = objs(D.visits).filter(v => pf(v) && v.status === 'Done' && inRange(v.date, from, to));
      const cons = objs(D.consults).filter(c => pf(c) && inRange(c.due, from, to)), consOK = cons.filter(c => ['Received', 'Under review', 'Approved'].includes(c.status));
      const inv = HA.can('finance') ? objs(D.invoices).filter(i => pf(i) && i.sent && inRange(i.due, from, to)) : [], paid = inv.filter(i => HA.invT(i).status === 'Paid');
      const fr = objs(D.projects).filter(p => pf({ pid: p.id }) && usesManual(p) && p.stages.indexOf(p.stage) >= p.stages.indexOf('Design development'));
      const frOK = fr.filter(p => objs(D.cdecisions).some(x => x.pid === p.id && x.status === 'Approved') || objs(D.checklist).some(c => c.pid === p.id && /client sign-off/i.test(c.item) && c.status === 'Done'));
      const hrs = objs(D.timesheets).filter(t => pf(t) && inRange(t.date, from, to)).reduce((a, t) => a + (+t.hours || 0), 0);
      const rows = [
        ['Drawings issued with an independent check', '100%', pct(dw.filter(d => d.status && d.checker && d.checker !== d.author && d.checkedBy === d.checker).length, dw.filter(d => d.status).length), dw.filter(d => d.status).length],
        ['Tasks completed (due in range)', 'At least 90%', pct(tDone.length, tasks.length), tasks.length],
        ['Minutes issued within 24 hours', '100%', pct(momOK.length, moms.length), moms.length],
        ['Site visits completed', 'Reports within 24 hours', vis.length ? vis.length + ' visits' : 'no data', vis.length],
        ['Consultant submissions on time', 'At least 90%', pct(consOK.length, cons.length), cons.length],
        ['Collections against invoices due', 'At least 95%', HA.can('finance') ? pct(paid.length, inv.length) : 'finance only', inv.length],
        ['Written approval before design freeze', '100%', pct(frOK.length, fr.length), fr.length],
        ['Hours recorded in timesheets', '70-80% productive', hrs ? hrs + ' hours' : 'no data', hrs]];
      return { cols: ['Measure', 'Target', 'This period', 'Counted'], rows, chart: 3 };
    }
    if (type === 'Practice independence') {
      const live = objs(D.projects).filter(p => HA.state(p) === 'Active');
      const covered = live.filter(p => p.projLead && p.deputy && p.deputy !== p.projLead);
      const rel = objs(D.drawings).filter(d => HA.dwState(d) === 'Issued' && d.status && inRange(d.released, from, to));
      const relOK = rel.filter(d => d.checker && d.checker !== d.author && d.checkedBy === d.checker && arr(d.recipients).length);
      const open = objs(D.tasks).filter(t => t.status !== 'Done' && !t.archived), loose = open.filter(t => !t.who || !day(t.due));
      return { cols: ['Measure', 'Pilot aim', 'Now', 'Counted'], chart: 3, rows: [
        ['Cover readiness: live projects with a named lead and a different deputy', '100%', pct(covered.length, live.length), live.length],
        ['Issue quality: releases with complete approval evidence', '100%', pct(relOK.length, rel.length), rel.length],
        ['Unassigned work: open tasks without an owner or date', 'Zero', String(loose.length), loose.length],
        ['Routine autonomy: routine decisions made without the principal', 'At least 90%', 'needs decisions classed as routine or reserved', 0]] };
    }
    if (type === 'Timesheet hours') {
      const L = objs(D.timesheets).filter(t => t && pf(t) && inRange(t.date, from, to)), by = Object.create(null);
      L.forEach(t => { const k = HA.pname(t.who) || 'Unknown'; by[k] = (by[k] || 0) + (+t.hours || 0); });
      return { cols: ['Person', 'Hours'], rows: Object.entries(by).sort((a, b) => b[1] - a[1]), chart: 1 };
    }
    if (type === 'Hours and cost') {
      if (!HA.can('finance')) return { cols: ['Project'], rows: [], chart: 0 };
      const L = objs(D.timesheets).filter(t => t && pf(t) && inRange(t.date, from, to)), by = Object.create(null);
      L.forEach(t => { const k = t.pid; by[k] = by[k] || [0, 0]; by[k][0] += +t.hours || 0; by[k][1] += (+t.hours || 0) * rateOf(t.who); });
      return { cols: ['Project', 'Hours', 'Staff cost (₹)', 'Fee (₹)', 'Fee left after staff cost (₹)'], money: true, chart: 2,
        rows: Object.entries(by).map(([pid, [h, c]]) => { const p = HA.proj(pid); return [p ? p.name : 'Studio', h, Math.round(c), p?.fee || 0, Math.round((p?.fee || 0) - c)]; }) };
    }
    return report0(type, from, to, proj);
  };

  // ============================================================== morning review (page 8) at the top of the Action Centre
  const actions0 = HA.V.actions;
  HA.V.actions = () => {
    const html = actions0(), I = HA.actionItems();
    const n = c => I.filter(i => c.includes(i.cat)).length;
    const card = `<div class="card" style="margin-bottom:18px"><h2>Morning review</h2><p class="note" style="margin-top:0">First 15 minutes: what did you finish yesterday, what will you complete today, whose input do you need, and which decision needs management?</p>
      <div class="kpis"><div class="kpi"><b>${n(['Team escalations', 'Important deadlines', 'Site and drawings'])}</b><span>Delivery: overdue work, site issues, consultant inputs</span></div><div class="kpi"><b>${n(['Approvals', 'Project risks'])}</b><span>Design and approvals</span></div><div class="kpi"><b>${n(['Client communication'])}</b><span>Clients and minutes</span></div>${HA.can('finance') ? `<div class="kpi"><b>${n(['Financial follow-ups'])}</b><span>Commercial: fees and billing</span></div>` : ''}</div></div>`;
    const m = /^<div class="ph">[\s\S]*?<div class="row">[\s\S]*?<\/div><\/div>/.exec(html);   // after the page header
    return m ? m[0] + card + html.slice(m[0].length) : card + html;
  };

  applyFolders();
})();
