// Studio OS · from the meeting with Harsha (30 Dec 2026).
// Part 1: website enquiries with the clicks-only brief: brief on the lead, a reply or polite decline in one tap,
//         and where enquiries come from (area, ad tag, type) so ads can be aimed.
(function () {
  const esc = HA.esc, db = () => HA.db();
  const arr = v => Array.isArray(v) ? v : [];
  const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const txt = v => (v == null ? '' : String(v));

  // ============================================================== enquiries
  const MSG = {
    ack: 'Hello {name}, thank you for your enquiry with Haarsha Architects about your {what}. We have your details and will get back to you shortly.\n\nHaarsha Architects',
    decline: 'Hello {name}, thank you for considering Haarsha Architects for your {what}. Our studio is fully committed at the moment, so we will not be able to take this up just now. We wish you the very best with the project.\n\nHaarsha Architects'
  };
  HA.enqMsg = (kind, l, c) => {
    const S = obj(db().settings), b = obj(l.brief), what = txt(b.sector || l.title || 'project').toLowerCase().replace(/^residential$/, 'home');
    return txt(S['msg_' + kind] || MSG[kind]).replace(/\{name\}/g, txt(c?.name).split(' ')[0] || 'there').replace(/\{what\}/g, what + (b.sector && !/project|interiors/.test(what) ? ' project' : ''));
  };
  const waNum = p => { const d = txt(p).replace(/\D/g, ''); return d.length === 10 ? '91' + d : d; };
  HA.waLink = (phone, text) => `https://wa.me/${waNum(phone)}?text=${encodeURIComponent(text)}`;
  const area = b => b.region === 'In Bengaluru' ? `${b.zone || '?'} Bengaluru${b.setting === 'Outskirts or rural' ? ' (outskirts)' : ''}` : b.city ? `${b.city}${b.region === 'Outside Karnataka' ? ' (outside Karnataka)' : ''}` : '';
  HA.enqArea = l => area(obj(l.brief)) || txt(HA.contact(l.cid)?.loc).split(',')[0] || 'Not given';

  HA.leadExtra = (l, c) => {
    const b = obj(l.brief), has = Object.keys(b).length;
    const f = (k, v) => v ? `<div><span>${k}</span>${esc(v)}</div>` : '';
    const brief = has ? `<div class="sec"><h3>Brief from the enquiry form</h3><div class="facts">${f('Needs', b.need)}${f('Type', [b.sector, b.kind].filter(Boolean).join(', '))}${f('Plot', b.plot ? b.plot.replace('-', ' to ').replace('+', ' and above') + ' sq ft' : '')}${f(b.need === 'Interiors' ? 'Area' : 'Built-up', b.sqft ? Number(b.sqft).toLocaleString('en-IN') + ' sq ft' : '')}${f('Site', b.scale)}${f('Budget', b.budget_label)}${f('Where', area(b))}${f('Start', b.timeline)}${f('Came from', b.src ? 'Ad: ' + b.src : b.heard)}</div></div>` : '';
    const open = !['Project Confirmed', 'Not Proceeding'].includes(l.stage);
    const acts = c?.phone || c?.email ? `<div class="row sec">${open && c.phone ? `<a class="btn s" href="${esc(HA.waLink(c.phone, HA.enqMsg('ack', l, c)))}" target="_blank" rel="noopener" data-a="enqack" data-id="${esc(l.id)}">Reply on WhatsApp</a>` : ''}${open ? `<button class="btn s g" data-a="enqdecline" data-id="${esc(l.id)}">Not taking this up</button>` : ''}${l.declined ? `<span class="note">Declined ${HA.fd(l.declined)}${l.declinedVia ? ' by ' + esc(l.declinedVia) : ''}</span>` : ''}</div>` : '';
    return brief + acts;
  };
  HA.A.enqack = el => { const l = db().leads.find(x => x.id === el.dataset.id); if (!l) return; window.open(el.href, '_blank', 'noopener'); l.notes.unshift({ d: HA.today(), t: 'Replied on WhatsApp: we will get back shortly', by: db().me }); if (l.stage === 'New Inquiry') l.acked = HA.today(); HA.save(); return true; };
  HA.A.enqdecline = el => {
    const l = db().leads.find(x => x.id === el.dataset.id), c = HA.contact(l?.cid); if (!l || !c) return;
    HA.openPanel(`<p class="muted" style="margin:0">Not taking this up</p><h2>${esc(c.name)}</h2><p>This message goes to them from your phone or email. The lead then moves to Not proceeding, and the record stays.</p>
      <label style="display:grid;gap:4px;font-size:14px;color:var(--mute)">Message<textarea id="decmsg" rows="7" style="border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:10px">${esc(HA.enqMsg('decline', l, c))}</textarea></label>
      <div class="row sec">${c.phone ? `<button class="btn" data-a="enqdecsend" data-id="${esc(l.id)}" data-via="WhatsApp">Send on WhatsApp</button>` : ''}${c.email ? `<button class="btn g" data-a="enqdecsend" data-id="${esc(l.id)}" data-via="email">Send by email</button>` : ''}<button class="btn g" data-a="enqdecsend" data-id="${esc(l.id)}" data-via="">Decline without a message</button></div>`);
  };
  HA.A.enqdecsend = el => {
    const l = db().leads.find(x => x.id === el.dataset.id), c = HA.contact(l?.cid); if (!l || !c) return;
    const via = el.dataset.via, m = (HA.$('decmsg')?.value || '').slice(0, 1500);
    if (via === 'WhatsApp') window.open(HA.waLink(c.phone, m), '_blank', 'noopener');
    else if (via === 'email') location.href = `mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent('Your enquiry with Haarsha Architects')}&body=${encodeURIComponent(m)}`;
    l.declined = HA.today(); l.declinedVia = via;
    HA.moveLead(l.id, 'Not Proceeding');
    l.notes.unshift({ d: HA.today(), t: via ? `Declined by the studio, message sent by ${via}` : 'Declined by the studio (no message sent)', by: db().me });
    HA.save(); HA.close(true); HA.render(); HA.toast(via ? 'Declined. Check the message went out.' : 'Declined');
  };

  // where enquiries come from: area, ad tag and type, and how many became projects
  HA.crmExtra = D => {
    const L = arr(D.leads).filter(l => l && (l.web || Object.keys(obj(l.brief)).length));
    if (!L.length) return `<div class="card"><h2>Where enquiries come from</h2><p class="empty">Shows once enquiries arrive through the website form. Give each ad its own link, for example <code>…/contact/?src=ig-jpnagar-interiors</code>, to see which ads bring work.</p></div>`;
    const tally = key => { const m = {}; L.forEach(l => { const k = key(l) || 'Not given'; m[k] = m[k] || [0, 0, 0]; m[k][0]++; if (l.stage === 'Project Confirmed') m[k][1]++; if (l.stage === 'Not Proceeding') m[k][2]++; }); return Object.entries(m).sort((a, b) => b[1][0] - a[1][0]); };
    const block = (h, rows, note) => `<div class="card"><h2>${h}</h2>${HA.ch.bars(rows.slice(0, 12).map(([k, v]) => [k, v[0]]))}<p class="note">${rows.filter(([, v]) => v[1] || v[2]).slice(0, 8).map(([k, v]) => `${esc(k)}: ${v[1]} confirmed, ${v[2]} not proceeding`).join(' · ') || note}</p></div>`;
    return `<h2 style="margin:26px 0 12px">Where enquiries come from <small class="note">${L.length} through the website</small></h2><div class="grid g2">
      ${block('By area', tally(HA.enqArea), 'No confirmed projects from these yet.')}
      ${block('By ad or source', tally(l => obj(l.brief).src ? 'Ad: ' + obj(l.brief).src : obj(l.brief).heard || HA.contact(l.cid)?.source), 'Tag each ad\'s link with ?src= to compare ads.')}
      ${block('By type', tally(l => [obj(l.brief).sector, obj(l.brief).kind].filter(Boolean).join(', ')), '')}
      ${block('By budget', tally(l => obj(l.brief).budget_label), '')}</div>`;
  };
})();

// Part 2: deliverables in packages, package-based fees, package handover with a permanent record, hours budget,
// SketchUp link instead of uploads.
(function () {
  const esc = HA.esc, db = () => HA.db(), T = () => HA.today();
  const arr = v => Array.isArray(v) ? v : [];
  const objs = v => arr(v).filter(x => x && typeof x === 'object' && !Array.isArray(x));
  const txt = v => (v == null ? '' : String(v));

  // ---- deliverable templates (DRAFT until Harsha sends the studio's list). Row: [package, discipline, no, title, from type]
  const R = (pkg, disc, no, title, t = 1) => ({ pkg, disc, no, title, t });
  HA.PKG_TPL = {
    'Residential architecture': {
      types: [[1, 'Type 1: up to 4,000 sq ft'], [2, 'Type 2: 4,000 to 7,000 sq ft'], [3, 'Type 3: 7,000 to 12,000 sq ft'], [4, 'Type 4: over 12,000 sq ft']],
      typeOf: p => { const a = +p.bua || 0; return a > 12000 ? 4 : a > 7000 ? 3 : a > 4000 ? 2 : 1; },
      pkgs: [['Package 1: Foundation and structure', ['Automation vendor (if any)', 'Plumbing and sanitary fixtures', 'Electrical points agreed']],
        ['Package 2: Superstructure and services', ['Windows and glazing vendor', 'HVAC system (if any)', 'Lift (if any)']],
        ['Package 3: Finishes', ['Flooring and tiles', 'Kitchen and wardrobe vendor', 'Paint and external finish']],
        ['Package 4: External works and handover', ['Landscape scope', 'Gate and compound wall']]],
      rows: [R(0, 'Architectural', 'A-101', 'Centre line and setting out'), R(0, 'Architectural', 'A-102', 'Excavation and footing layout'), R(0, 'Structural', 'S-101', 'Footing and column layout'),
        R(0, 'Structural', 'S-102', 'Plinth beam layout'), R(0, 'Plumbing', 'P-101', 'Underground drainage, sump and septic'), R(0, 'Electrical', 'E-101', 'Earthing and conduit sleeves', 2), R(0, 'Automation', 'AU-101', 'Automation conduit layout', 3),
        R(1, 'Architectural', 'A-201', 'Ground floor plan'), R(1, 'Architectural', 'A-202', 'First floor plan'), R(1, 'Architectural', 'A-203', 'Second floor plan', 2), R(1, 'Architectural', 'A-204', 'Terrace plan'),
        R(1, 'Architectural', 'A-205', 'Sections'), R(1, 'Architectural', 'A-206', 'Elevations'), R(1, 'Architectural', 'A-207', 'Door and window schedule'), R(1, 'Structural', 'S-201', 'Slab and beam layouts'),
        R(1, 'Electrical', 'E-201', 'Electrical layout'), R(1, 'Plumbing', 'P-201', 'Plumbing and drainage layout'), R(1, 'HVAC', 'H-201', 'HVAC layout', 3), R(1, 'Automation', 'AU-201', 'Automation layout', 3),
        R(1, 'Architectural', 'A-208', 'Staircase details', 2), R(1, 'Architectural', 'A-209', 'Lift and shaft details', 4),
        R(2, 'Interior', 'I-301', 'Flooring layout'), R(2, 'Architectural', 'A-301', 'Toilet details'), R(2, 'Interior', 'I-302', 'Kitchen layout and elevations'), R(2, 'Interior', 'I-303', 'Wardrobe details', 2),
        R(2, 'Interior', 'I-304', 'False ceiling layout', 2), R(2, 'Electrical', 'E-301', 'Lighting layout'), R(2, 'Architectural', 'A-302', 'Railing and grill details'), R(2, 'Interior', 'I-305', 'Feature walls', 3), R(2, 'Interior', 'I-306', 'Home theatre', 4),
        R(3, 'Landscape', 'L-401', 'Landscape layout', 2), R(3, 'Architectural', 'A-401', 'Compound wall and gate'), R(3, 'Architectural', 'A-402', 'External finishes'), R(3, 'Architectural', 'A-403', 'As-built drawing set')]
    },
    'Residential interiors': {
      types: [[1, 'Apartment'], [2, 'Independent house'], [3, 'Large house (over 6,000 sq ft)']],
      typeOf: p => (+p.bua || 0) > 6000 ? 3 : 2,
      pkgs: [['Package 1: Layout and services', ['Furniture layout approved', 'Appliances and fixtures list']], ['Package 2: Joinery', ['Kitchen and wardrobe vendor', 'Laminates and finishes']],
        ['Package 3: Finishes and loose furniture', ['Lighting fixtures', 'Loose furniture and furnishing']]],
      rows: [R(0, 'Interior', 'I-101', 'Furniture layout'), R(0, 'Electrical', 'E-101', 'Electrical and data points'), R(0, 'Plumbing', 'P-101', 'Plumbing points'), R(0, 'Interior', 'I-102', 'False ceiling layout'),
        R(1, 'Interior', 'I-201', 'Kitchen details'), R(1, 'Interior', 'I-202', 'Wardrobe details'), R(1, 'Interior', 'I-203', 'TV and storage units'), R(1, 'Interior', 'I-204', 'Pooja unit', 2), R(1, 'Interior', 'I-205', 'Bar and home theatre', 3),
        R(2, 'Interior', 'I-301', 'Flooring and wall finishes'), R(2, 'Electrical', 'E-301', 'Lighting layout'), R(2, 'Interior', 'I-302', 'Loose furniture and furnishing schedule')]
    },
    'Commercial interiors': {
      types: [[1, 'Small (up to 3,000 sq ft)'], [2, 'Medium (3,000 to 10,000 sq ft)'], [3, 'Large (over 10,000 sq ft)']],
      typeOf: p => { const a = +p.bua || 0; return a > 10000 ? 3 : a > 3000 ? 2 : 1; },
      pkgs: [['Package 1: Layout and services', ['Furniture and workstation vendor', 'IT and data requirements']], ['Package 2: Fit-out details', ['Partition and glazing vendor', 'HVAC system']],
        ['Package 3: Finishes and branding', ['Finishes and branding approved']]],
      rows: [R(0, 'Interior', 'I-101', 'Space plan and furniture layout'), R(0, 'Electrical', 'E-101', 'Power, data and lighting points'), R(0, 'HVAC', 'H-101', 'HVAC layout', 2),
        R(1, 'Interior', 'I-201', 'Partition and ceiling details'), R(1, 'Interior', 'I-202', 'Reception and joinery details'), R(1, 'Interior', 'I-203', 'Meeting rooms and pantry', 2),
        R(2, 'Interior', 'I-301', 'Flooring and wall finishes'), R(2, 'Interior', 'I-302', 'Signage and branding', 2), R(2, 'Architectural', 'A-301', 'As-built drawing set', 3)]
    }
  };
  const tplFor = p => /interior/i.test(p.cat) ? (/commercial|office|retail/i.test(txt(p.desc) + txt(p.name)) ? 'Commercial interiors' : 'Residential interiors')
    : p.cat === 'Commercial' ? 'Commercial interiors' : 'Residential architecture';

  const pk = p => objs(p.pkgs);
  const curDw = p => db().drawings.filter(d => d && d.pid === p.id && HA.dwState(d) !== 'Superseded');
  const revCount = (p, no) => db().drawings.filter(d => d && d.pid === p.id && d.no === no).length - 1;
  const lastIssue = L => L.map(d => txt(d.released)).filter(Boolean).sort().pop() || '';
  HA.pkgState = (p, k) => {
    const nos = arr(k.nos), L = curDw(p).filter(d => d.pkg === k.id || nos.includes(d.no)), done = L.filter(d => HA.dwState(d) === 'Issued');
    const complete = L.length > 0 && done.length === L.length;
    return { L, done, complete, since: complete ? lastIssue(done) : '', handed: k.handover?.date || '', needsOpen: objs(k.needs).filter(n => !n.done) };
  };
  HA.pkgField = p => p && pk(p).length ? [{ k: 'pkg', l: 'Package', t: 'select', o: pk(p).map(k => [k.id, k.name]), blank: 'No package' }] : [];
  const hoursUsed = p => objs(db().timesheets).filter(t => t.pid === p.id).reduce((a, t) => a + (+t.hours || 0), 0);
  const canSetup = p => HA.isBoss() || HA.canLeads?.() || HA.lead(p) === db().me;

  // ---- the card above the drawing register
  const pkgCard = p => {
    const P = pk(p), fin = HA.can('finance'), used = hoursUsed(p), hb = +p.hoursBudget || 0;
    const hours = hb ? `<div class="note">Hours on this project: <b>${used}</b> of ${hb} planned${used > hb ? ' <span class="pill" style="background:var(--red);color:#fff">over budget</span>' : used >= hb * 0.8 ? ' <span class="pill w">80% used</span>' : ''}</div>` : '';
    const skp = p.skpLink ? `<a href="${esc(HA.safeUrl(p.skpLink) || '#')}" target="_blank" rel="noopener">Open the SketchUp model</a>` : '<span class="muted">No SketchUp link yet</span>';
    const tools = `<div class="row" style="margin-top:8px">${skp}${HA.canTeam(p) ? ` <button class="btn s g" data-a="pkgskp" data-id="${esc(p.id)}">${p.skpLink ? 'Change' : 'Add'} SketchUp link</button>` : ''}${canSetup(p) && P.length ? ` <button class="btn s g" data-a="pkgsetup" data-id="${esc(p.id)}">Hours and settings</button>` : ''}</div>`;
    if (!P.length) return `<div class="card"><h2>Deliverables and packages</h2><p>List every drawing this project will deliver, grouped into packages. Each package is handed to the client as one set, and its fee becomes due when it is handed over. A new person on the project can see what has gone, what is next and why.</p>${canSetup(p) ? `<button class="btn" data-a="pkgsetup" data-id="${esc(p.id)}">Set up deliverables</button>` : '<p class="note">The project lead or the principal sets this up.</p>'}${hours}${tools}</div>`;
    const fees = fin ? objs(db().feestages).filter(f => f.pid === p.id) : [];
    const rows = P.map((k, i) => {
      const s = HA.pkgState(p, k), fee = fees.find(f => f.pkg === k.id), pct = s.L.length ? Math.round(s.done.length / s.L.length * 100) : 0;
      const status = s.handed ? `<span class="pill ok">Handed over ${HA.fd(s.handed)}</span>` : s.complete ? '<span class="pill w">Complete: hand over</span>' : s.done.length ? '<span class="pill">In progress</span>' : '<span class="pill">Not started</span>';
      const needs = objs(k.needs).map((n, j) => `<label class="note" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-a="pkgneed" data-id="${esc(p.id)}" data-k="${i}" data-j="${j}"${n.done ? ' checked' : ''}${HA.canTeam(p) ? '' : ' disabled'}> ${esc(n.t)}${n.done ? ` <small>(${HA.fd(n.done)})</small>` : ''}</label>`).join('');
      const acts = [s.complete && !s.handed && HA.canIssue(p) ? `<button class="btn s" data-a="pkghand" data-id="${esc(p.id)}" data-k="${i}">Hand over to client</button>` : '',
        s.handed ? `<button class="btn s g" data-a="pkgsheet" data-id="${esc(p.id)}" data-k="${i}">Handover sheet</button>` : '',
        `<button class="btn s g" data-a="pkglist" data-id="${esc(p.id)}" data-k="${i}">Drawings</button>`].join(' ');
      return `<tr><td><b style="font-weight:500">${esc(k.name)}</b>${needs ? `<div style="margin-top:4px"><small class="muted">Client decides first:</small>${needs}</div>` : ''}</td><td>${s.done.length} of ${s.L.length} issued<div class="prog" style="margin-top:4px"><i style="width:${pct}%"></i></div></td>${fin ? `<td class="num">${fee ? HA.cr(fee.amount) + `<div class="note">${fee.inv ? 'Invoiced' : s.handed ? '<b>Ready to invoice</b>' : 'Due on handover'}</div>` : '<span class="muted">—</span>'}</td>` : ''}<td>${status}</td><td>${acts}</td></tr>`;
    }).join('');
    return `<div class="card"><h2>Deliverables and packages <small class="note">${esc(p.tplName || '')}</small></h2>${hours}
      <div class="scroll"><table class="stack"><thead><tr><th>Package</th><th>Drawings</th>${fin ? '<th class="num">Fee</th>' : ''}<th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="note">Only final drawings are recorded here. A package is complete when every drawing in it is issued; it is then handed to the client as one set, and the record of what went, when and to whom is kept for good.</p>${tools}</div>`;
  };
  const dr0 = HA.WS.drawreg;
  HA.WS.drawreg = p => pkgCard(p) + dr0(p);

  // ---- set up: template by project type, planned drawings, hours budget, fee split
  HA.A.pkgsetup = el => {
    const p = HA.proj(el.dataset.id); if (!p || !canSetup(p)) return;
    const first = !pk(p).length, tn = p.tplName || tplFor(p), tpl = HA.PKG_TPL[tn], fin = HA.can('finance');
    const F = first ? [{ k: 'tpl', l: 'Deliverables list', t: 'select', o: Object.keys(HA.PKG_TPL), def: tn, req: 1 },
      { k: 'type', l: 'Size of project', t: 'select', o: [1, 2, 3, 4].map(n => [String(n), 'Type ' + n]), def: String(tpl.typeOf(p)), req: 1 }] : [];
    F.push({ k: 'hoursBudget', l: 'Hours planned for drawings (the studio aims for about 300)', t: 'number', def: p.hoursBudget || 300 });
    if (first && fin) F.push({ k: 'onb', l: 'Fee collected at onboarding (%)', t: 'number', def: 65 }, { k: 'mkfee', l: 'Fee schedule', t: 'checks', o: ['Create the fee schedule: onboarding, then one stage per package'] });
    HA.form(first ? 'Set up deliverables' : 'Hours and settings', F, {}, o => {
      p.hoursBudget = Math.max(0, Math.min(5000, +o.hoursBudget || 0));
      if (!first) return;
      const t = HA.PKG_TPL[o.tpl] || tpl, ty = +o.type || 1;
      p.tplName = o.tpl; p.tplType = ty;
      p.pkgs = t.pkgs.map(([name, needs], i) => ({ id: 'pk' + (i + 1), name, needs: needs.map(x => ({ t: x, done: '' })) }));
      const have = new Set(db().drawings.filter(d => d.pid === p.id).map(d => d.no));
      let n = 0;
      t.rows.filter(r => r.t <= ty).forEach(r => {
        if (have.has(r.no)) { const k = p.pkgs[r.pkg]; k.nos = arr(k.nos).concat(r.no); return; }   // already in the register (issued or not): counted in its package by number
        db().drawings.push({ id: HA.nid('dw'), pid: p.id, no: r.no, title: r.title, disc: r.disc, rev: 'R00', author: '', status: 'In progress', released: '', executed: '', recipients: [], note: '', planned: true, pkg: 'pk' + (r.pkg + 1) }); n++;
      });
      if (fin && arr(o.mkfee).length) {
        const D = db(), onb = Math.max(0, Math.min(100, +o.onb || 65)), each = (100 - onb) / p.pkgs.length, fee = +p.fee || 0, k0 = D.feestages.filter(f => f.pid === p.id).length;
        D.feestages.push({ id: HA.nid('fs'), pid: p.id, k: k0, stage: 'Onboarding', pct: onb, amount: Math.round(fee * onb / 100), trigger: 'At onboarding', inv: '' });
        p.pkgs.forEach((k, i) => D.feestages.push({ id: HA.nid('fs'), pid: p.id, k: k0 + i + 1, stage: k.name, pct: Math.round(each * 100) / 100, amount: Math.round(fee * each / 100), trigger: 'When the package is handed over', inv: '', pkg: k.id }));
      }
      HA.act('drawing', `Deliverables set up: ${p.pkgs.length} packages, ${n} drawings (${o.tpl}, type ${ty})`, p.id);
    }, { sub: first ? 'The list starts from the studio template for this kind of project. Remove what this project does not need and add what it does; drawings already in the register are kept and placed in their package.' : '' });
  };
  HA.A.pkgneed = el => {
    const p = HA.proj(el.dataset.id), k = pk(p)[+el.dataset.k], n = k && objs(k.needs)[+el.dataset.j]; if (!n) return;
    n.done = el.checked ? T() : ''; HA.act('drawing', `${k.name}: "${n.t}" ${el.checked ? 'decided by the client' : 'reopened'}`, p.id); HA.save(); HA.render();
  };
  HA.A.pkgskp = el => {
    const p = HA.proj(el.dataset.id); if (!p) return;
    HA.form('SketchUp link', [{ k: 'skpLink', l: 'Link to the SketchUp model (Google Drive, OneDrive, Dropbox…)', full: 1 }], { skpLink: p.skpLink || '' }, o => {
      const u = txt(o.skpLink).trim(); if (u && !/^https:\/\//i.test(u)) { HA.fieldErr(document.getElementById('f_skpLink'), 'Use a link starting with https://'); return false; }
      p.skpLink = u.slice(0, 500);
    }, { sub: 'SketchUp models are not uploaded to Studio OS: they are large and their revisions are not needed here. The final drawings are.' });
  };
  HA.A.pkglist = el => {
    const p = HA.proj(el.dataset.id), k = pk(p)[+el.dataset.k]; if (!k) return;
    const s = HA.pkgState(p, k);
    HA.openPanel(`<p class="muted" style="margin:0">${esc(p.name)}</p><h2>${esc(k.name)}</h2><p class="note">${s.done.length} of ${s.L.length} drawings issued. Revisions count every issue after the first.</p>
      <table class="stack"><thead><tr><th>No.</th><th>Drawing</th><th>Rev</th><th>Revisions</th><th>Status</th><th>Issued</th></tr></thead><tbody>${s.L.sort((a, b) => a.no.localeCompare(b.no)).map(d => `<tr><td>${esc(d.no)}</td><td>${esc(d.title)}<div class="note">${esc(d.disc)}</div></td><td>${esc(d.rev)}</td><td>${Math.max(0, revCount(p, d.no))}</td><td>${d.planned && !d.author ? 'To do' : esc(HA.dwState(d))}</td><td>${HA.fd(d.released)}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No drawings in this package yet.</td></tr>'}</tbody></table>`, { drawer: 1, wide: 1 });
  };

  // ---- handover: the client gets the package as one set; the record (what, when, to whom, how) is kept for good
  HA.A.pkghand = el => {
    const p = HA.proj(el.dataset.id), k = pk(p)[+el.dataset.k]; if (!k || !HA.canIssue(p)) return;
    const s = HA.pkgState(p, k), c = HA.contact(p.client);
    if (!s.complete) { HA.toast('Every drawing in the package must be issued first'); return; }
    HA.form('Hand over ' + k.name, [{ k: 'to', l: 'To', def: [c?.name, c?.email].filter(Boolean).join(', '), req: 1, full: 1 }, { k: 'via', l: 'Sent by', t: 'select', o: ['Email', 'WhatsApp', 'By hand', 'Courier'], def: 'Email', req: 1 },
      { k: 'date', l: 'Date', t: 'date', def: T(), req: 1 }, { k: 'note', l: 'Note', full: 1 }], {}, o => {
      k.handover = { date: o.date, by: db().me, to: txt(o.to).slice(0, 200), via: o.via, note: txt(o.note).slice(0, 500), at: HA.stamp(),
        list: s.done.map(d => ({ no: d.no, title: d.title, rev: d.rev, disc: d.disc, purpose: d.purpose || '', issued: d.released || '' })) };
      HA.act('drawing', `${k.name} handed over to ${k.handover.to} by ${o.via} (${s.done.length} drawings)`, p.id);
      const subj = `${p.name}: ${k.name}`, to = (/[^\s,<>]+@[^\s,<>]+\.[^\s,<>]+/.exec(txt(o.to)) || [c?.email || ''])[0];
      if (o.via === 'Email' && to && HA.mailOn?.()) {
        // from the studio's own address: Studio OS knows it went (or shows in the Action Centre that it did not).
        // Kept next to the handover, not in it: the handover itself is locked once recorded.
        k.hmail = { state: 'sending', to };
        HA.sendMail({ to, subject: subj, text: sheetText(p, k), pid: p.id }).then(r => { k.hmail = { state: 'sent', to, at: HA.stamp(), id: txt(r.id).slice(0, 80) }; HA.toast('Handover email sent from the studio’s address'); })
          .catch(e => { k.hmail = { state: 'failed', to, at: HA.stamp(), err: txt(e.message).slice(0, 200) }; HA.toast('The handover email was not sent: ' + txt(e.message)); })
          .finally(() => { HA.save(); HA.render(); });
      } else if (o.via === 'Email' && to) setTimeout(() => { location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(sheetText(p, k))}`; }, 50);
    }, { sub: `${s.done.length} drawings. A handover sheet listing every drawing, revision and issue date is kept on the project. For email, your mail app opens with the list: attach the PDF set before sending.` });
  };
  const sheetText = (p, k) => `Dear ${txt(HA.contact(p.client)?.name).split(' ')[0] || 'Sir/Madam'},\n\nPlease find ${k.name} for ${p.name}, issued as one complete set:\n\n` +
    objs(k.handover?.list).map(d => `${d.no}  ${d.title}  ${d.rev}  (${d.purpose || 'issued'} ${d.issued})`).join('\n') + `\n\nThese drawings complete this package under our agreement. Please confirm receipt.\n\nHaarsha Architects`;
  HA.A.pkgsheet = el => {
    const p = HA.proj(el.dataset.id), k = pk(p)[+el.dataset.k], h = k?.handover; if (!h) return;
    const S = db().settings || {}, c = HA.contact(p.client);
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(p.name)}: ${esc(k.name)}</title><style>body{font:14px/1.5 system-ui,sans-serif;color:#111;margin:40px;max-width:820px}h1{font-size:20px;margin:0 0 4px}table{border-collapse:collapse;width:100%;margin:16px 0}th,td{border:1px solid #bbb;padding:6px 8px;text-align:left;font-size:13px}th{background:#f2f2f2}.m{color:#555}.sig{display:flex;gap:40px;margin-top:48px}.sig div{flex:1;border-top:1px solid #111;padding-top:6px}@media print{body{margin:14mm}.np{display:none}}</style></head><body>
      <p class="np m">To keep a PDF copy: print this page and choose "Save as PDF".</p>
      <p class="m">${esc(S.studio || 'Haarsha Architects')}${S.addr ? ' · ' + esc(S.addr) : ''}</p><h1>Drawing handover: ${esc(k.name)}</h1>
      <p>Project: <b>${esc(p.name)}</b> (${esc(p.code || '')})<br>Client: ${esc(c?.name || '')}<br>Handed over: ${esc(HA.fd(h.date))} by ${esc(h.via)} to ${esc(h.to)}<br>Issued by: ${esc(HA.pname(h.by))}</p>
      <table><thead><tr><th>No.</th><th>Drawing</th><th>Discipline</th><th>Revision</th><th>Issued for</th><th>Issue date</th></tr></thead><tbody>${objs(h.list).map(d => `<tr><td>${esc(d.no)}</td><td>${esc(d.title)}</td><td>${esc(d.disc)}</td><td>${esc(d.rev)}</td><td>${esc(d.purpose)}</td><td>${esc(HA.fd(d.issued))}</td></tr>`).join('')}</tbody></table>
      <p>These ${objs(h.list).length} drawings are issued as the complete ${esc(k.name)} deliverable for this project.${objs(k.needs).length ? ' They rely on these client decisions: ' + objs(k.needs).map(n => esc(n.t) + (n.done ? ' (' + esc(HA.fd(n.done)) + ')' : ' (not recorded)')).join('; ') + '.' : ''}</p>${h.note ? `<p>${esc(h.note)}</p>` : ''}
      <div class="sig"><div>For ${esc(S.studio || 'Haarsha Architects')}</div><div>Received by the client</div></div><p class="m" style="margin-top:30px">Recorded in Studio OS ${esc(h.at || '')}.</p></body></html>`;
    const u = URL.createObjectURL(new Blob([html], { type: 'text/html' })); window.open(u, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(u), 60000);
  };

  // ---- reminders: package complete but not handed over (lead, then the principal); package fee to invoice; hours
  const base = HA.actionItems;
  HA.actionItems = () => {
    const X = base(), D = db(), Rz = D.resolved || {}, A = D.assigned || {}, boss = HA.isBoss(), me = D.me;
    const add = o => { if (!boss && o.owner !== me) return; const r = HA.own(Rz, o.key); if (r && (r === 'done' || HA.days(r) > 0)) return; o.asg = HA.own(A, o.key); X.push(o); };
    const fin = objs(D.feestages);
    D.projects.forEach(p => {
      if (!p || p.stage === 'Archived') return;
      pk(p).forEach(k => {
        const s = HA.pkgState(p, k), lead = HA.lead(p);
        if (s.complete && !s.handed) {
          const age = s.since ? -HA.days(s.since) : 0;
          add({ key: `pkgh:${p.id}:${k.id}`, cat: 'Site and drawings', pri: 2, pid: p.id, owner: lead, what: `${k.name} is complete: hand it over to the client`, why: `All ${s.L.length} drawings are issued${s.since ? ' (last on ' + HA.fd(s.since) + ')' : ''}. Send the set to the client so the handover is on record.`, who: HA.pname(lead), action: 'Hand over the package', urgency: age ? age + ' days' : 'Today', btns: [['pmgo', 'Open the drawing register', 'drawreg']] });
          if (age >= 3 && lead !== HA.P0()) add({ key: `pkgh2:${p.id}:${k.id}`, cat: 'Site and drawings', pri: 1, pid: p.id, owner: HA.P0(), what: `${k.name} has not been handed over to the client`, why: `Complete for ${age} days. The final copies have not been sent to the client yet.`, who: HA.pname(lead), action: 'Ask the lead to hand it over', urgency: age + ' days', btns: [['pmgo', 'Open the drawing register', 'drawreg']] });
        }
        const hm = k.handover && k.hmail;
        if (hm && hm.state === 'failed') add({ key: `pkgm:${p.id}:${k.id}:${txt(hm.at)}`, cat: 'Site and drawings', pri: 1, pid: p.id, owner: lead, what: `The ${k.name} handover email did not reach ${hm.to}`, why: `${hm.err || 'The email service refused it.'} The handover is recorded, but the client has not been sent the set.`, who: HA.pname(lead), action: 'Send it again or by WhatsApp', urgency: 'Now', btns: [['pmgo', 'Open the drawing register', 'drawreg']] });
        const f = fin.find(x => x.pid === p.id && x.pkg === k.id);
        if (s.handed && f && !f.inv) { const acc = HA.byRole?.('Accounts Manager') || HA.P0(); add({ key: `pkgf:${p.id}:${k.id}`, cat: 'Finance', pri: 2, pid: p.id, owner: acc, what: `Invoice the ${k.name} fee`, why: `${k.name} was handed over on ${HA.fd(s.handed)}. Its fee (${HA.cr(f.amount)}) is now due.`, who: HA.pname(acc), action: 'Raise the invoice', urgency: 'Handed over ' + HA.fd(s.handed), btns: [['pmgo', 'Open the project', 'fees']] }); }
      });
      const hb = +p.hoursBudget || 0, u = hb ? hoursUsed(p) : 0;
      if (hb && u >= hb) add({ key: `hrs100:${p.id}:${hb}`, cat: 'Team', pri: 2, pid: p.id, owner: HA.P0(), what: `${p.name} is over its hours budget`, why: `${u} hours recorded against ${hb} planned. Consider adding a second person to finish, or review the scope.`, who: HA.pname(HA.lead(p)), action: 'Review the hours', urgency: Math.round(u / hb * 100) + '%', btns: [['pmgo', 'Open the registers', 'registers']] });
      else if (hb && u >= hb * 0.8) add({ key: `hrs80:${p.id}:${hb}`, cat: 'Team', pri: 3, pid: p.id, owner: HA.lead(p), what: `${p.name} has used ${Math.round(u / hb * 100)}% of its hours`, why: `${u} of ${hb} planned hours recorded.`, who: HA.pname(HA.lead(p)), action: 'Plan the remaining work', urgency: Math.round(u / hb * 100) + '%', btns: [['pmgo', 'Open the registers', 'registers']] });
    });
    return X;
  };
})();

// Part 3: project chat where tagging someone (@Name) gives them a ticket; the one-screen "Client call" view for
// answering a client from anywhere; the client document checklist; what others approved, for the principal.
(function () {
  const esc = HA.esc, db = () => HA.db(), T = () => HA.today();
  const arr = v => Array.isArray(v) ? v : [];
  const objs = v => arr(v).filter(x => x && typeof x === 'object' && !Array.isArray(x));
  const txt = v => (v == null ? '' : String(v));
  const tomorrow = () => { const d = HA.pd(T()); d.setDate(d.getDate() + 1); return HA.iso(d); };
  const people = p => [...new Set([...arr(p.team), HA.lead(p), p.deputy, p.principal, HA.P0()].filter(Boolean))].filter(id => db().team.some(m => m.id === id));

  // ============================================================== project chat and tickets
  const TSTATE = { 'To do': 'Open', 'In progress': 'Seen', Done: 'Done' };
  HA.chatMentions = (text, p) => {        // @First or @First Last, matched to the team (longest name first)
    const T0 = db().team.slice().sort((a, b) => b.name.length - a.name.length), low = ' ' + text.toLowerCase(), found = [];
    T0.forEach(m => { const full = m.name.toLowerCase(), first = full.split(' ')[0]; if (low.includes('@' + full) || new RegExp('@' + first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![a-z])').test(low)) found.push(m.id); });
    return [...new Set(found)];
  };
  HA.WS.chat = p => {
    const D = db(), me = D.me, M = objs(D.messages).filter(m => m.pid === p.id && m.kind === 'chat').sort((a, b) => txt(a.at).localeCompare(txt(b.at))).slice(-200);
    const tk = id => D.tasks.find(t => t.id === id);
    const row = m => {
      const tickets = arr(m.tickets).map(tk).filter(Boolean);
      const tl = tickets.map(t => { const s = TSTATE[t.status] || t.status, mine = t.who === me && t.status !== 'Done';
        return `<span class="pill ${s === 'Done' ? 'ok' : s === 'Seen' ? '' : 'w'}">${esc(HA.first(t.who))}: ${esc(s)}</span>${mine ? ` ${t.status === 'To do' ? `<button class="btn s g" data-a="tkseen" data-id="${esc(t.id)}">Seen</button>` : ''}<button class="btn s" data-a="tkdone" data-id="${esc(t.id)}">Done</button>` : ''}`; }).join(' ');
      return `<li style="display:block;padding:10px 0;border-bottom:1px solid var(--line)"><div class="row" style="justify-content:space-between"><b style="font-weight:500">${esc(HA.pname(m.from))}</b><small class="muted">${esc(txt(m.at).replace('T', ' '))}</small></div><div style="white-space:pre-wrap;margin:4px 0">${esc(m.text)}</div>${tl ? `<div class="row" style="gap:6px">${tl}</div>` : ''}</li>`;
    };
    const open = D.tasks.filter(t => t.pid === p.id && t.ticket && t.status !== 'Done' && !t.archived);
    return `<div class="card"><h2>Project chat <small class="note">${open.length} open ticket${open.length === 1 ? '' : 's'}</small></h2>
      <p class="note" style="margin-top:0">Coordinate the project here instead of WhatsApp. Tag someone with @ and their name, or tick them below: they get a ticket that stays open until they mark it done, and an unanswered ticket moves up to the project lead and then the principal.</p>
      <ul class="list" style="max-height:480px;overflow:auto">${M.map(row).join('') || '<li class="empty">No messages yet.</li>'}</ul>
      <div style="margin-top:12px"><textarea id="chatmsg" rows="3" maxlength="2000" placeholder="Write a message. Tag people with @, for example @${esc(HA.first(HA.lead(p)) || 'Name')}" aria-label="Message" style="width:100%;border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:10px"></textarea>
      <div class="row" style="margin-top:6px;flex-wrap:wrap;gap:8px"><span class="note">Tag:</span>${people(p).filter(id => id !== me).map(id => `<label class="note" style="display:inline-flex;gap:4px;align-items:center"><input type="checkbox" class="chattag" value="${esc(id)}"> ${esc(HA.first(id))}</label>`).join('')}
      <button class="btn s" data-a="chatsend" data-id="${esc(p.id)}" style="margin-left:auto">Send</button></div></div></div>`;
  };
  HA.A.chatsend = el => {
    const p = HA.proj(el.dataset.id), box = HA.$('chatmsg'), text = txt(box?.value).trim().slice(0, 2000); if (!p || !text) return;
    const D = db(), me = D.me, ids = [...new Set([...HA.chatMentions(text, p), ...[...document.querySelectorAll('.chattag:checked')].map(x => x.value)])].filter(id => id !== me && D.team.some(m => m.id === id));
    const mid = HA.nid('msg'), tickets = ids.map(who => {
      const t = { id: HA.nid('t'), title: `${HA.first(me)}: ${text.replace(/\s+/g, ' ').slice(0, 70)}${text.length > 70 ? '…' : ''}`, desc: text, pid: p.id, mid: '', who, pri: 'High', due: tomorrow(), origDue: tomorrow(),
        status: 'To do', cat: 'Coordination', subs: [], comments: [], archived: false, created: T(), by: me, ticket: mid };
      D.tasks.unshift(t); return t.id;
    });
    D.messages.push({ id: mid, pid: p.id, at: HA.stamp(), from: me, text, kind: 'chat', tag: ids.length ? 'ticket' : '', ref: '', mentions: ids, tickets });
    if (ids.length) HA.act('task', `${HA.first(me)} tagged ${ids.map(HA.first).join(', ')} in the project chat`, p.id);
    HA.save(); HA.render(); HA.toast(ids.length ? `Sent. ${ids.length} ticket${ids.length > 1 ? 's' : ''} raised.` : 'Sent');
  };
  const tkSet = (el, status) => { const t = db().tasks.find(x => x.id === el.dataset.id); if (!t || t.who !== db().me) return; t.status = status; if (status === 'Done') t.doneAt = HA.stamp(); else t.seenAt = HA.stamp(); HA.save(); HA.render(); };
  HA.A.tkseen = el => tkSet(el, 'In progress');
  HA.A.tkdone = el => tkSet(el, 'Done');
  const notifs0 = HA.notifs;
  HA.notifs = () => {
    const N = notifs0(), me = db().me;
    db().tasks.filter(t => t.ticket && t.who === me && t.status === 'To do').forEach(t => N.unshift({ k: 'tk' + t.id, t: 'Tagged: ' + t.title, s: HA.prname(t.pid) + ' · project chat', h: 'p-' + t.pid, o: -1 }));
    return N;
  };

  // ============================================================== client documents checklist (DRAFT list until Harsha's docket)
  HA.CDOC_TPL = ['Sale deed or title document', 'Khata certificate and extract', 'Latest property tax receipt', 'Encumbrance certificate', 'Survey sketch or plot measurements',
    'Approved layout or sanctioned plan (if any)', 'Soil test report', 'Electricity and water connection details', 'Society or association NOC (apartments)', 'Client contact and billing details'];
  const cdocs = p => objs(p.cdocs);
  HA.A.cdocsetup = el => { const p = HA.proj(el.dataset.id); if (!p || cdocs(p).length) return; p.cdocs = HA.CDOC_TPL.map(t => ({ t, got: '' })); HA.act('project', 'Client document checklist started', p.id); HA.save(); HA.render(); };
  HA.A.cdoc = el => { const p = HA.proj(el.dataset.id), d = cdocs(p)[+el.dataset.k]; if (!d) return; d.got = el.checked ? T() : ''; d.by = db().me; HA.save(); HA.render(); };
  HA.A.cdocadd = el => { const p = HA.proj(el.dataset.id), v = txt(HA.$('cdocnew')?.value).trim().slice(0, 120); if (!p || !v) return; p.cdocs = cdocs(p).concat([{ t: v, got: '' }]); HA.save(); HA.render(); };

  // ============================================================== client call: answer a client in a minute, from anywhere
  HA.WS.call = p => {
    const D = db(), c = HA.contact(p.client), fin = HA.can('finance'), team = HA.canTeam(p);
    const P = objs(p.pkgs), handed = P.filter(k => k.handover), issued = D.drawings.filter(d => d && d.pid === p.id && HA.dwState(d) === 'Issued').sort((a, b) => txt(b.released).localeCompare(txt(a.released)));
    const li = (a, b, warn) => `<li><span>${a}</span><small${warn ? ' style="color:var(--red)"' : ''}>${b}</small></li>`;
    const since = d => d ? (HA.days(d) < 0 ? -HA.days(d) + ' days' : 'today') : '';
    // delivered
    const dl = handed.map(k => li(`<b style="font-weight:500">${esc(k.name)}</b> handed over by ${esc(k.handover.via)} to ${esc(k.handover.to)}`, HA.fd(k.handover.date)))
      .concat(issued.slice(0, 8).map(d => li(`${esc(d.no)} ${esc(d.title)} <small>${esc(d.rev)}${d.purpose ? ' · ' + esc(d.purpose) : ''}</small>`, `issued ${HA.fd(d.released)}${objs(d.recipients).some(r => !r.ack) ? ' · receipt not confirmed' : ''}`)));
    // waiting on the client
    const wc = [];
    P.forEach(k => objs(k.needs).filter(n => !n.done).forEach(n => wc.push(li(`Decide: ${esc(n.t)} <small>(before ${esc(k.name)})</small>`, ''))));
    objs(D.cdecisions).filter(x => x.pid === p.id && x.owner === 'Client' && (!x.status || x.status === 'Pending')).forEach(x => wc.push(li(`Decision: ${esc(x.what)}`, x.due ? 'needed by ' + HA.fd(x.due) : '', x.due && HA.days(x.due) < 0)));
    cdocs(p).filter(d => !d.got).forEach(d => wc.push(li(`Document: ${esc(d.t)}`, 'not received')));
    objs(D.waits).filter(w => w.pid === p.id && !w.resolved).forEach(w => wc.push(li(esc(w.what), 'since ' + HA.fd(w.since), HA.days(w.since) < -7)));
    if (fin) D.invoices.filter(i => i.pid === p.id).forEach(i => { const x = HA.invT(i); if (x.due > 0) wc.push(li(`Payment: invoice ${esc(i.no)} ${HA.inr(x.due)}`, x.status === 'Overdue' ? 'overdue since ' + HA.fd(i.due) : 'due ' + HA.fd(i.due), x.status === 'Overdue')); });
    // waiting on us
    const open = D.tasks.filter(t => t.pid === p.id && t.status !== 'Done' && !t.archived).sort((a, b) => txt(a.due).localeCompare(txt(b.due)));
    const wu = open.slice(0, 12).map(t => li(`${esc(t.title)} <small>${esc(HA.first(t.who))}${t.ticket ? ' · ticket' : ''}</small>`, t.due ? (HA.days(t.due) < 0 ? 'overdue ' + -HA.days(t.due) + ' days' : 'due ' + HA.fd(t.due)) : '', t.due && HA.days(t.due) < 0));
    const next = P.find(k => !HA.pkgState(p, k).complete);
    if (next) { const s = HA.pkgState(p, next), left = s.L.filter(d => HA.dwState(d) !== 'Issued'); if (left.length) wu.unshift(li(`<b style="font-weight:500">${esc(next.name)}</b>: ${left.length} drawing${left.length > 1 ? 's' : ''} still to issue <small>(${left.slice(0, 4).map(d => esc(d.no)).join(', ')}${left.length > 4 ? '…' : ''})</small>`, `${s.done.length} of ${s.L.length} done`)); }
    // conversation log
    const H = objs(c?.history).slice(0, 12);
    const chk = cdocs(p).length ? `<ul class="list">${cdocs(p).map((d, k) => `<li><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-a="cdoc" data-id="${esc(p.id)}" data-k="${k}"${d.got ? ' checked' : ''}${team ? '' : ' disabled'}> ${esc(d.t)}</label><small>${d.got ? 'received ' + HA.fd(d.got) : ''}</small></li>`).join('')}</ul>${team ? `<div class="row" style="margin-top:6px"><input id="cdocnew" placeholder="Add a document" aria-label="Add a document" style="flex:1;min-height:38px;border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:0 10px"><button class="btn s g" data-a="cdocadd" data-id="${esc(p.id)}">Add</button></div>` : ''}`
      : `<p class="note">Track the documents the client has to give the studio.</p>${team ? `<button class="btn s" data-a="cdocsetup" data-id="${esc(p.id)}">Start the checklist</button>` : ''}`;
    return `<div class="card" style="margin-bottom:14px"><div class="row" style="justify-content:space-between;flex-wrap:wrap"><div><h2 style="margin:0">${esc(c?.name || 'Client')}</h2><div class="note">${c?.phone ? `<a href="tel:${esc(txt(c.phone).replace(/[^\d+]/g, ''))}">${esc(c.phone)}</a>` : ''}${c?.email ? ' · ' + esc(c.email) : ''} · Lead: ${esc(HA.pname(HA.lead(p)))}${H[0] ? ' · last contact ' + HA.fd(H[0].d) : ''}</div></div>${c ? `<button class="btn s" data-a="callnote" data-id="${esc(p.id)}">Add call note</button>` : ''}</div></div>
      <div class="grid g2">
      <div class="card"><h2>Delivered to the client</h2><ul class="list">${dl.join('') || '<li class="empty">Nothing issued yet.</li>'}</ul></div>
      <div class="card"><h2>Waiting on the client <small class="note">${wc.length}</small></h2><ul class="list">${wc.join('') || '<li class="empty">Nothing pending from the client.</li>'}</ul></div>
      <div class="card"><h2>Waiting on us <small class="note">${open.length} open</small></h2><ul class="list">${wu.join('') || '<li class="empty">Nothing open.</li>'}</ul></div>
      <div class="card"><h2>Conversations</h2><ul class="list">${H.map(h => li(esc(h.t), `${HA.fd(h.d)} · ${esc(HA.first(h.by))}`)).join('') || '<li class="empty">No calls or meetings logged.</li>'}</ul></div>
      <div class="card"><h2>Client documents</h2>${chk}</div></div>`;
  };
  HA.A.callnote = el => {
    const p = HA.proj(el.dataset.id), c = HA.contact(p?.client); if (!c) return;
    HA.form('Call note: ' + c.name, [{ k: 'type', l: 'Type', t: 'select', o: ['Call', 'Meeting', 'WhatsApp', 'Site visit', 'Email'], def: 'Call', req: 1 }, { k: 'what', l: 'What was said or agreed', t: 'textarea', req: 1, full: 1 }], {}, o => {
      const t = `${o.type} (${p.name}): ${txt(o.what).trim().slice(0, 1000)}`;
      c.history = objs(c.history); c.history.unshift({ d: T(), t, by: db().me });
      HA.act('meeting', `${o.type} with ${c.name} logged`, p.id);
    });
  };

  // ============================================================== approved by others: the principal reviews the week
  const actions1 = HA.V.actions;
  HA.V.actions = () => {
    const html = actions1(); if (!HA.isBoss()) return html;
    const D = db(), me = D.me, wk = d => d && HA.days(txt(d).slice(0, 10)) >= -7;
    const R = [];
    D.drawings.forEach(d => {
      if (!d || !d.pid) return;
      if (d.checkedBy && d.checkedBy !== me && wk(d.checkedAt)) R.push([txt(d.checkedAt), `${HA.first(d.checkedBy)} approved the check of ${d.no} ${d.rev}`, d.pid]);
      if (d.issuer && d.issuer !== me && wk(d.issuedAt || d.released)) R.push([txt(d.issuedAt || d.released), `${HA.first(d.issuer)} issued ${d.no} ${d.rev}${d.purpose ? ' (' + d.purpose + ')' : ''}`, d.pid]);
    });
    D.projects.forEach(p => objs(p?.pkgs).forEach(k => { const h = k.handover; if (h && h.by !== me && wk(h.date)) R.push([txt(h.at || h.date), `${HA.first(h.by)} handed over ${k.name}`, p.id]); }));
    if (!R.length) return html;
    R.sort((a, b) => b[0].localeCompare(a[0]));
    const card = `<div class="card" style="margin-bottom:18px"><h2>Approved by others this week <small class="note">${R.length}</small></h2><p class="note" style="margin-top:0">Checks, issues and handovers signed off by the team. Open anything that looks wrong.</p><ul class="list">${R.slice(0, 20).map(r => `<li><a href="#p-${esc(r[2])}">${esc(r[1])}</a><small>${esc(HA.prname(r[2]))} · ${esc(r[0].slice(0, 10) ? HA.fd(r[0].slice(0, 10)) : '')}</small></li>`).join('')}</ul></div>`;
    const m = /^<div class="ph">[\s\S]*?<div class="row">[\s\S]*?<\/div><\/div>/.exec(html);
    return m ? m[0] + card + html.slice(m[0].length) : card + html;
  };
})();

// Part 4: site checkpoints. When a drawing is released for construction, the checks for that work on site are set from a
// template (DRAFT lists until Harsha sends the studio's own). Whoever is on site sends a photo for each; the studio sees from
// anywhere what has come in and what has not, approves it or sends it back. A new revision carries the open checks over.
(function () {
  const esc = HA.esc, db = () => HA.db(), T = () => HA.today();
  const arr = v => Array.isArray(v) ? v : [];
  const objs = v => arr(v).filter(x => x && typeof x === 'object' && !Array.isArray(x));
  const txt = v => (v == null ? '' : String(v));
  HA.SITECHK_TPL = [
    [/panel/i, 'Wall panelling', ['Wall surface ready, level and dry', 'Battens or framing laid out as per the drawing, levels checked', 'Electrical cut-outs and conduits done before the panels go up', 'Panels fixed, joints aligned', 'Edge trims, skirting and finish', 'Final photo, area cleaned']],
    [/ceiling/i, 'False ceiling', ['Ceiling layout marked as per the drawing', 'Grid or framing fixed, levels checked', 'Lights, AC and fire points located before boarding', 'Boards fixed, joints taped', 'Finish and cut-outs', 'Final photo, lights on']],
    [/floor|tile/i, 'Flooring', ['Base screed level and cured', 'Material checked against the approved sample', 'Layout and starting line as per the drawing', 'Laying in progress: levels and joints', 'Skirting and edges', 'Final photo, cleaned and protected']],
    [/kitchen|wardrobe|joinery|unit|storage|tv/i, 'Joinery', ['Site measurements checked against the drawing', 'Carcass installed, level and plumb', 'Shutters and hardware fixed', 'Countertop or finishing panels', 'Final photo, open and closed']],
    [/electric|lighting|data/i, 'Electrical', ['Conduits laid before plastering', 'Point positions and heights checked against the drawing', 'Boxes fixed and level', 'Wiring done, before closing', 'Switches and fixtures fitted']],
    [/plumb|drain|toilet|sanitary|sump|septic/i, 'Plumbing', ['Pipes laid as per the drawing, before closing', 'Pressure test done', 'Slopes and outlets checked', 'Fixtures fitted']],
    [/waterproof|terrace/i, 'Waterproofing', ['Surface prepared and cleaned', 'Waterproofing coats applied', 'Ponding test done (48 hours)', 'Protection layer laid']],
    [/footing|column|beam|slab|structur|excavation|plinth/i, 'Structure', ['Setting out checked against the drawing', 'Reinforcement before concreting', 'Shuttering and levels before concreting', 'Concreting done, curing started']],
    [/./, 'Site work', ['Work set out as per the drawing', 'Work in progress', 'Work complete, final photo']]
  ];
  const tplOf = d => HA.SITECHK_TPL.find(([re]) => re.test(`${d.title} ${d.disc}`));
  const chk = () => objs(db().sitechecks);
  const live = d => d && HA.dwState(d) === 'Issued' && (d.purpose === 'GFC' || !d.purpose);   // older issues have no purpose recorded: treated as for construction
  HA.canChkReview = p => HA.canIssue(p) || db().me === p.deputy;

  // set the checks for every drawing released for construction; carry open checks over to a new revision
  HA.chkSync = p => {
    if (!HA.canTeam(p)) return 0;
    const D = db(); D.sitechecks = D.sitechecks || [];
    let n = 0;
    D.drawings.filter(d => d && d.pid === p.id && live(d)).forEach(d => {
      const C = chk().filter(c => c.pid === p.id && c.no === d.no);
      if (!C.length) {
        const [, kind, L] = tplOf(d);
        L.forEach((t, k) => D.sitechecks.push({ id: HA.nid('sc'), pid: p.id, no: d.no, title: d.title, rev: d.rev, kind, k: k + 1, t, status: 'Waiting', photos: [], created: T(), released: d.released || T() }));
        n += L.length; HA.act('drawing', `Site checkpoints set for ${d.no} ${d.rev} (${kind}, ${L.length} checks)`, p.id);
      } else if (C.some(c => c.rev !== d.rev)) {
        let moved = 0;
        C.filter(c => c.rev !== d.rev && (c.status === 'Waiting' || c.status === 'Redo')).forEach(c => { c.rev = d.rev; c.revNote = `Updated for ${d.rev}`; moved++; });
        C.filter(c => c.rev !== d.rev && !c.revisedTo).forEach(c => { c.revisedTo = d.rev; });
        if (moved || C.some(c => c.revisedTo === d.rev)) { n++; HA.act('drawing', `${d.no} revised to ${d.rev}: open site checkpoints carried over`, p.id); }
      }
    });
    if (n) HA.save();
    return n;
  };

  const ST = { Waiting: ['Waiting', 'w'], Received: ['Photo received', ''], Approved: ['Approved', 'ok'], Redo: ['Sent back', 'w'] };
  HA.WS.checks = p => {
    HA.chkSync(p);
    const D = db(), all = chk().filter(c => c.pid === p.id), rev = HA.canChkReview(p), team = HA.canTeam(p);
    if (!all.length) return `<div class="card"><h2>Site checkpoints</h2><p>When a drawing is issued for construction (GFC), the checks for that work on site appear here: what has to be photographed, and in what order. Whoever is on site sends a photo for each, and you can see from anywhere what has come in and what has not.</p><p class="note">No drawings have been issued for construction on this project yet.</p></div>`;
    const by = {}; all.forEach(c => (by[c.no] = by[c.no] || []).push(c));
    const nos = Object.keys(by).sort();
    const tot = all.length, got = all.filter(c => c.status !== 'Waiting' && c.status !== 'Redo').length, ok = all.filter(c => c.status === 'Approved').length;
    const cards = nos.map(no => {
      const L = by[no].sort((a, b) => a.k - b.k), f = L[0], recv = L.filter(c => c.status === 'Received' || c.status === 'Approved').length;
      const revised = L.filter(c => c.revisedTo && c.rev !== c.revisedTo && c.status === 'Approved');
      const rows = L.map(c => {
        const [lab, cls] = ST[c.status] || [c.status, ''];
        const ph = arr(c.photos).map((id, i) => { const d = D.docs.find(x => x.id === id); const fp = d?.file || d?.revs?.[0]?.file; return d ? `<button class="btn s g" data-a="${fp ? 'dfile' : 'chkph'}" data-path="${esc(fp || '')}" data-dl="${esc(d.name)}" data-id="${esc(d.id)}">Photo ${i + 1}</button>` : ''; }).join(' ')
          // photos sent from the Haarsha app by the contractor or the site (they mark the check received by themselves)
          + objs(c.appPhotos).map(a => ` <button class="btn s g" data-a="chfile" data-att="${esc(a.att || '')}" title="${esc(txt(a.note))}">From ${esc(txt(a.by).split(' (')[0].slice(0, 30))}, ${esc(HA.fd(txt(a.at).slice(0, 10)))}</button>`).join('');
        const acts = [team && c.status !== 'Approved' ? `<label class="btn s${c.status === 'Waiting' || c.status === 'Redo' ? '' : ' g'}" style="cursor:pointer">Add photo<input type="file" accept="image/*,video/mp4,video/quicktime" capture="environment" multiple hidden data-chk="${esc(c.id)}"></label>` : '',
          rev && c.status === 'Received' ? `<button class="btn s" data-a="chkok" data-id="${esc(c.id)}">Approve</button> <button class="btn s g" data-a="chkredo" data-id="${esc(c.id)}">Send back</button>` : '',
          rev && c.status === 'Approved' && c.revisedTo && c.rev !== c.revisedTo ? `<button class="btn s g" data-a="chkreopen" data-id="${esc(c.id)}">Check again for ${esc(c.revisedTo)}</button>` : ''].filter(Boolean).join(' ');
        return `<tr><td>${c.k}</td><td>${esc(c.t)}${c.note ? `<div class="note">${esc(c.note)}</div>` : ''}${c.revNote ? `<div class="note">${esc(c.revNote)}</div>` : ''}</td><td><span class="pill ${cls}">${esc(lab)}</span>${c.sentAt ? `<div class="note">${esc(c.sentBy ? HA.first(c.sentBy) : txt(c.sentByName) || 'App')}, ${HA.fd(c.sentAt.slice(0, 10))}</div>` : ''}${c.revAt ? `<div class="note">${c.status === 'Approved' ? 'Approved' : 'Reviewed'} by ${esc(HA.first(c.revBy))}</div>` : ''}</td><td>${ph}</td><td>${acts}</td></tr>`;
      }).join('');
      return `<div class="card" style="margin-bottom:14px"><div class="row" style="justify-content:space-between;flex-wrap:wrap"><h2 style="margin:0">${esc(no)} ${esc(f.title)} <small class="note">${esc(f.kind)} · ${esc(L[L.length - 1].rev)}</small></h2><span class="note"><b>${recv} of ${L.length}</b> received${rev ? ` · <button class="btn s g" data-a="chkedit" data-id="${esc(p.id)}" data-no="${esc(no)}">Edit checks</button>` : ''}</span></div>
        ${revised.length ? `<p class="note" style="color:var(--red)">Revised to ${esc(revised[0].revisedTo)} after ${revised.length} check${revised.length > 1 ? 's were' : ' was'} approved. Check whether any must be done again.</p>` : ''}
        <div class="scroll"><table class="stack"><thead><tr><th>#</th><th>Checkpoint</th><th>Status</th><th>Photos</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
    }).join('');
    return `<div class="card" style="margin-bottom:14px"><h2>Site checkpoints <small class="note">${got} of ${tot} received · ${ok} approved</small></h2><p class="note" style="margin-top:0">Set when each drawing is issued for construction. Whoever is on site sends a photo for each check; ${rev ? 'you approve it or send it back' : 'the project lead approves it'}. Photos are kept in the project's documents.</p></div>${cards}`;
  };

  // photos: kept as project documents (so the storage rules and the record apply), then the check is marked received
  document.addEventListener('change', async e => {
    const inp = e.target; if (!inp?.dataset?.chk) return;
    const c = chk().find(x => x.id === inp.dataset.chk), p = c && HA.proj(c.pid); if (!c || !p || !HA.canTeam(p)) return;
    const F = [...inp.files].filter(f => /^image\/|^video\/(mp4|quicktime)$/.test(f.type)).slice(0, 6);
    if (!F.length) { HA.toast('Choose a photo or a video'); return; }
    if (F.some(f => f.size > HA.DOCMAX)) { HA.toast('That file is too large'); return; }
    const D = db(), live = HA.docFiles?.live?.();
    for (const f of F) {
      const nm = `${c.no} check ${c.k}${F.length > 1 ? '-' + (F.indexOf(f) + 1) : ''}.${(f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg'}`;
      const d = { id: HA.nid('d'), name: nm, cat: 'Site Reports', pid: p.id, cid: p.client || '', tags: ['site checkpoint', c.no], rev: 'R0', by: D.me, date: T(), access: 'Project team', size: f.size, mime: f.type,
        revs: [{ rev: 'R0', date: T(), by: D.me, note: `${c.no} ${c.rev}, check ${c.k}: ${c.t}` }] };
      d.file = d.revs[0].file = HA.docFiles.path(d.id, 'R0', { name: nm });
      await HA.docFiles.add(d.file, f);
      D.docs.unshift(d); c.photos = arr(c.photos).concat(d.id);
    }
    c.status = 'Received'; c.sentBy = D.me; c.sentAt = HA.stamp(); delete c.revBy; delete c.revAt;
    HA.act('drawing', `Site photo for ${c.no} check ${c.k}: ${c.t}`, p.id);
    HA.save(); HA.render(); HA.toast(live ? 'Photo saved. It uploads in the background.' : 'Photo saved');
  });
  HA.A.chkph = () => HA.toast('This photo is not on this device yet.');
  const review = (el, status, note) => { const c = chk().find(x => x.id === el.dataset.id), p = c && HA.proj(c.pid); if (!p || !HA.canChkReview(p)) return; c.status = status; c.revBy = db().me; c.revAt = HA.stamp(); c.note = note || ''; HA.act('drawing', `${c.no} check ${c.k} ${status === 'Approved' ? 'approved' : 'sent back'}`, p.id); HA.save(); HA.render(); };
  HA.A.chkok = el => review(el, 'Approved');
  HA.A.chkredo = el => HA.form('Send back', [{ k: 'note', l: 'What needs to be done again', t: 'textarea', req: 1, full: 1 }], {}, o => { review(el, 'Redo', txt(o.note).trim().slice(0, 500)); });
  HA.A.chkreopen = el => { const c = chk().find(x => x.id === el.dataset.id), p = c && HA.proj(c.pid); if (!p || !HA.canChkReview(p)) return; c.status = 'Waiting'; c.rev = c.revisedTo; c.revNote = 'Check again for ' + c.revisedTo; HA.save(); HA.render(); };
  HA.A.chkedit = el => {
    const p = HA.proj(el.dataset.id), no = el.dataset.no; if (!p || !HA.canChkReview(p)) return;
    const L = chk().filter(c => c.pid === p.id && c.no === no).sort((a, b) => a.k - b.k);
    HA.form('Checks for ' + no, [{ k: 'list', l: 'One check per line, in order. Checks that already have photos are kept.', t: 'textarea', full: 1 }], { list: L.map(c => c.t).join('\n') }, o => {
      const want = txt(o.list).split('\n').map(s => s.trim().slice(0, 200)).filter(Boolean).slice(0, 30); if (!want.length) return false;
      const D = db(), f = L[0];
      D.sitechecks = D.sitechecks.filter(c => !(c.pid === p.id && c.no === no && !want.includes(c.t) && !arr(c.photos).length));
      want.forEach((t, i) => { const c = D.sitechecks.find(x => x.pid === p.id && x.no === no && x.t === t); if (c) c.k = i + 1; else D.sitechecks.push({ id: HA.nid('sc'), pid: p.id, no, title: f.title, rev: f.rev, kind: f.kind, k: i + 1, t, status: 'Waiting', photos: [], created: T(), released: f.released }); });
      HA.act('drawing', `Site checkpoints for ${no} edited`, p.id);
    });
  };

  // reminders: nothing received two weeks after release (whoever leads site coordination), photos waiting for review (the lead)
  const base = HA.actionItems;
  HA.actionItems = () => {
    const X = base(), D = db(), Rz = D.resolved || {}, A = D.assigned || {}, boss = HA.isBoss(), me = D.me;
    const add = o => { if (!boss && o.owner !== me) return; const r = HA.own(Rz, o.key); if (r && (r === 'done' || HA.days(r) > 0)) return; o.asg = HA.own(A, o.key); X.push(o); };
    const by = {}; chk().forEach(c => { (by[c.pid + '|' + c.no] = by[c.pid + '|' + c.no] || []).push(c); });
    Object.values(by).forEach(L => {
      const p = HA.proj(L[0].pid); if (!p || p.stage === 'Archived') return;
      const lead = HA.lead(p), wait = L.filter(c => c.status === 'Waiting' || c.status === 'Redo'), rec = L.filter(c => c.status === 'Received');
      const age = L[0].released ? -HA.days(L[0].released) : 0;
      if (wait.length === L.length && age >= 14) add({ key: `chkw:${p.id}:${L[0].no}`, cat: 'Site and drawings', pri: 3, pid: p.id, owner: lead, what: `No site photos yet for ${L[0].no} ${L[0].title}`, why: `Issued for construction ${age} days ago. None of its ${L.length} checkpoints have a photo.`, who: HA.pname(lead), action: 'Ask the site for the photos', urgency: age + ' days', btns: [['pmgo', 'Open the checkpoints', 'checks']] });
      if (rec.length) { const old = rec.reduce((m, c) => Math.max(m, -HA.days(txt(c.sentAt).slice(0, 10))), 0);
        add({ key: `chkr:${p.id}:${L[0].no}:${rec.length}`, cat: 'Site and drawings', pri: old >= 2 ? 2 : 3, pid: p.id, owner: lead, what: `${rec.length} site photo${rec.length > 1 ? 's' : ''} to review for ${L[0].no}`, why: rec.map(c => `Check ${c.k}: ${c.t}`).slice(0, 3).join('; '), who: HA.pname(lead), action: 'Approve or send back', urgency: old ? old + ' days' : 'Today', btns: [['pmgo', 'Open the checkpoints', 'checks']] }); }
    });
    return X;
  };
})();
