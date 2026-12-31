// Collections added after the meeting with Harsha (20 Dec 2026):
// drawings (released vs executed at site), site changes, open questions, WhatsApp messages and groups,
// stage-wise fee schedules (fee claimability) and office PC usage.
// In DEMO mode these get sample records. In LIVE mode they start empty and fill from imports and WhatsApp.
window.HA = window.HA || {};
(function () {
  HA.EXTRA_COLS = ['drawings', 'changes', 'questions', 'messages', 'groups', 'feestages', 'pcusage', 'pcdevices', 'sirooms', 'sitasks', 'siinsp', 'sievid', 'sifind', 'sidraw', 'simat', 'moms', 'cdecisions', 'consults', 'materials', 'snags', 'timesheets', 'checklist', 'rates', 'sitechecks', 'ctrack'];
  HA.DISC = ['Architectural', 'Structural', 'Electrical', 'Plumbing', 'Automation', 'HVAC', 'Interior', 'Landscape'];
  HA.CH_STEPS = ['Logged', 'Client confirmed', 'Drawings revised', 'Verified at site'];
  HA.FEE_STD = [ // standard stage-wise schedule offered when a project has none
    ['Advance on appointment', 10, 'Initial Consultation'], ['Concept design', 15, 'Concept Development'], ['Schematic design', 15, 'Schematic Design'],
    ['Design development', 15, 'Design Development'], ['Working drawings', 20, 'Detailed Drawings'], ['Approvals and tender', 10, 'Statutory Approvals'],
    ['Site execution', 10, 'Construction / Site Execution'], ['Handover', 5, 'Completed']];
  // which category each PC app or site belongs to
  HA.PCCAT = { AutoCAD: 'Work', Revit: 'Work', SketchUp: 'Work', Lumion: 'Work', 'V-Ray': 'Work', Photoshop: 'Work', Excel: 'Work', Outlook: 'Work', 'Studio OS': 'Work', 'Google Drive': 'Work', Teams: 'Work',
    Word: 'Work', PowerPoint: 'Work', OneNote: 'Work', Zoom: 'Work', Acrobat: 'Work', Rhino: 'Work', '3ds Max': 'Work', Enscape: 'Work', Illustrator: 'Work', InDesign: 'Work', Tally: 'Work', AnyDesk: 'Work', 'File Explorer': 'Work', Gmail: 'Work', 'Google Maps': 'Work', 'Design reference': 'Work', 'AI assistant': 'Work', Banking: 'Work', Notepad: 'Work',
    'WhatsApp Web': 'WhatsApp', WhatsApp: 'WhatsApp', Telegram: 'WhatsApp', Instagram: 'Social', YouTube: 'Social', Facebook: 'Social', 'X (Twitter)': 'Social', Netflix: 'Social', Hotstar: 'Social', 'Prime Video': 'Social', Reddit: 'Social', Snapchat: 'Social', LinkedIn: 'Other', Pinterest: 'Other', Myntra: 'Other', VLC: 'Other', Windows: 'Other', Chrome: 'Other', Spotify: 'Other', Amazon: 'Other', Flipkart: 'Other' };
  HA.pcCat = app => (Object.prototype.hasOwnProperty.call(HA.PCCAT, app) && HA.PCCAT[app]) || 'Other';

  HA.extraSeed = function () {
    const T0 = HA.T0, iso = HA.iso;
    const D = o => iso(new Date(T0.getFullYear(), T0.getMonth(), T0.getDate() + o));
    const DT = (o, hm) => D(o) + 'T' + hm;
    let n = 0; const id = p => p + (++n);

    const drawings = [];
    const DW = (pid, no, title, disc, rev, rel, exe, note) => drawings.push({ id: id('dw'), pid, no, title, disc, rev, released: rel, executed: exe || '', note: note || '' });
    // JP Nagar Courtyard House (p2): on site, structure in progress
    DW('p2', 'A-101', 'Ground floor plan', 'Architectural', 'R3', D(-70), D(-40));
    DW('p2', 'A-102', 'First floor plan', 'Architectural', 'R2', D(-70), D(-12));
    DW('p2', 'A-103', 'Second floor plan', 'Architectural', 'R1', D(-30));
    DW('p2', 'A-301', 'Elevations', 'Architectural', 'R4', D(-30));
    DW('p2', 'A-501', 'Staircase details', 'Architectural', 'R0', D(-9), '', 'Granite cladding change pending (see site changes)');
    DW('p2', 'S-101', 'Foundation plan', 'Structural', 'R1', D(-150), D(-120));
    DW('p2', 'S-102', 'Ground floor slab', 'Structural', 'R1', D(-95), D(-60));
    DW('p2', 'S-201', 'First floor slab', 'Structural', 'R1', D(-50), D(-22));
    DW('p2', 'S-202', 'Second floor slab', 'Structural', 'R1', D(-7));
    DW('p2', 'E-101', 'Ground floor electrical layout', 'Electrical', 'R1', D(-45), D(-15));
    DW('p2', 'E-102', 'First floor electrical layout', 'Electrical', 'R0', D(-20));
    DW('p2', 'P-101', 'Drainage and water supply', 'Plumbing', 'R1', D(-60), D(-35));
    DW('p2', 'AU-101', 'Home automation, ground floor', 'Automation', 'R0', D(-14), '', 'Curtain motors to be added after client request');
    // Murthy Dental (p4): fit-out nearly done
    DW('p4', 'ID-101', 'Reception joinery', 'Interior', 'R2', D(-60), D(-20));
    DW('p4', 'ID-102', 'Operatory joinery', 'Interior', 'R1', D(-25), D(-6));
    DW('p4', 'ID-201', 'Reflected ceiling plan', 'Interior', 'R1', D(-50), D(-30));
    DW('p4', 'E-101', 'Lighting and power', 'Electrical', 'R2', D(-55), D(-28));
    DW('p4', 'E-102', 'Data and CCTV', 'Electrical', 'R1', D(-8), '', 'Two extra data points at reception');
    DW('p4', 'P-101', 'Dental chair water and suction', 'Plumbing', 'R1', D(-40), D(-18));
    // Sunrise (p5): approvals stage, nothing built yet
    DW('p5', 'A-001', 'Site plan, sanction set', 'Architectural', 'R5', D(-20));
    DW('p5', 'A-101', 'Typical floor plan', 'Architectural', 'R3', D(-20));
    DW('p5', 'A-201', 'Section A-A', 'Architectural', 'R2', D(-20));

    const changes = [
      { id: id('ch'), pid: 'p2', date: D(-9), source: 'Site meeting', raisedBy: 'Nikhil Rao (client)', loggedBy: 'u3', desc: 'Granite instead of kota stone on the main staircase.', affects: ['Architectural'], step: 'Client confirmed', confirmed: D(-7), revised: '', verified: '', drawings: ['A-501'], cost: 'Adds about ₹1.2 L (approval pending)' },
      { id: id('ch'), pid: 'p2', date: D(-3), source: 'Site meeting', raisedBy: 'Shreya Rao (client)', loggedBy: 'u3', desc: 'Motorised curtains in living and master bedroom, plus 4 extra light points in the living room.', affects: ['Electrical', 'Automation'], step: 'Logged', confirmed: '', revised: '', verified: '', drawings: ['E-101', 'AU-101'], cost: '' },
      { id: id('ch'), pid: 'p2', date: D(-34), source: 'WhatsApp', raisedBy: 'Nikhil Rao (client)', loggedBy: 'u5', desc: 'Kitchen window shifted 300 mm towards the utility.', affects: ['Architectural'], step: 'Verified at site', confirmed: D(-33), revised: D(-28), verified: D(-12), drawings: ['A-102'], cost: 'No cost' },
      { id: id('ch'), pid: 'p4', date: D(-10), source: 'Call', raisedBy: 'Dr. Anjali Murthy (client)', loggedBy: 'u4', desc: 'Two extra data points at reception for the billing counter.', affects: ['Electrical'], step: 'Drawings revised', confirmed: D(-9), revised: D(-8), verified: '', drawings: ['E-102'], cost: 'No cost' },
      { id: id('ch'), pid: 'p7', date: D(-2), source: 'Site meeting', raisedBy: 'Lakshmi Prasad (client)', loggedBy: 'u4', desc: 'Master wardrobe 2 inches deeper to fit long coats.', affects: ['Interior'], step: 'Logged', confirmed: '', revised: '', verified: '', drawings: [], cost: '' }
    ];

    const questions = [
      { id: id('q'), pid: 'p2', at: DT(-2, '19:12'), by: 'Nikhil Rao (client)', text: 'Can we use the same tile for the terrace and the pool deck?', source: 'WhatsApp', answered: '', answer: '', answeredBy: '' },
      { id: id('q'), pid: 'p2', at: DT(-5, '11:40'), by: 'BuildRight (contractor)', text: 'What is the clear opening size for the main door?', source: 'WhatsApp', answered: DT(-5, '13:05'), answer: '1200 x 2400 mm, as per A-101 R3.', answeredBy: 'u3' },
      { id: id('q'), pid: 'p4', at: DT(-1, '09:30'), by: 'Dr. Anjali Murthy (client)', text: 'When will the dental chairs arrive? We need to plan the inauguration.', source: 'WhatsApp', answered: '', answer: '', answeredBy: '' },
      { id: id('q'), pid: 'p3', at: DT(-6, '16:20'), by: 'Ananya Rao', text: 'Has the QS confirmed the area statement for the spa block?', source: 'WhatsApp', answered: DT(-4, '10:00'), answer: 'Yes, 4,350 sq ft confirmed.', answeredBy: 'u1' },
      { id: id('q'), pid: 'p5', at: DT(-4, '12:10'), by: 'Sunrise Developers (client)', text: 'Do we need a fresh fire NOC if the basement ramp moves?', source: 'WhatsApp', answered: '', answer: '', answeredBy: '' }
    ];

    const groups = [
      { id: 'g-p2', pid: 'p2', name: 'HA · JP Nagar Courtyard House', gid: '' },
      { id: 'g-p4', pid: 'p4', name: 'HA · Murthy Dental', gid: '' },
      { id: 'g-p3', pid: 'p3', name: 'HA · Kaveri Hills Retreat', gid: '' },
      { id: 'g-p5', pid: 'p5', name: 'HA · Sunrise Business Centre', gid: '' }
    ];
    const messages = [];
    const MSG = (pid, at, from, text, kind, tag, ref) => messages.push({ id: id('wa'), pid, at, from, text, kind: kind || 'text', tag: tag || '', ref: ref || '' });
    MSG('p2', DT(-5, '11:40'), 'BuildRight (contractor)', 'What is the clear opening size for the main door?', 'text', 'question', questions[1].id);
    MSG('p2', DT(-5, '13:05'), 'Vikram Shetty', '1200 x 2400 mm, as per A-101 R3.', 'text', 'answer', questions[1].id);
    MSG('p2', DT(-3, '17:25'), 'Vikram Shetty', 'Voice note (0:48): Shreya wants motorised curtains in living and master, and 4 more lights in living.', 'voice', 'change', changes[1].id);
    MSG('p2', DT(-2, '19:12'), 'Nikhil Rao (client)', 'Can we use the same tile for the terrace and the pool deck?', 'text', 'question', questions[0].id);
    MSG('p2', DT(-1, '10:02'), 'BuildRight (contractor)', 'Photo: 2nd floor slab shuttering complete.', 'photo', 'update', '');
    MSG('p2', DT(-1, '10:15'), 'Vikram Shetty', 'Will check reinforcement tomorrow 10 am before the pour.', 'text', 'task', '');
    MSG('p4', DT(-10, '15:00'), 'Meera Iyer', 'Dr. Anjali called: needs two extra data points at the billing counter.', 'text', 'change', changes[3].id);
    MSG('p4', DT(-1, '09:30'), 'Dr. Anjali Murthy (client)', 'When will the dental chairs arrive? We need to plan the inauguration.', 'text', 'question', questions[2].id);
    MSG('p4', DT(0, '08:45'), 'Meera Iyer', 'Photo: reception counter polished, snag list attached.', 'photo', 'update', '');

    const feestages = [];
    const FS = (pid, fee, rows) => rows.forEach(([stage, pct, trigger, inv], k) => feestages.push({ id: id('fs'), pid, k, stage, pct, amount: Math.round(fee * pct / 100), trigger, inv: inv || '' }));
    FS('p2', 2880000, [['Advance on appointment', 10, 'Initial Consultation', 'i1'], ['Concept and schematic design', 20, 'Schematic Design', 'i3'], ['Design development', 20, 'Design Development', 'i4'], ['Construction drawings, part 1', 15, 'Detailed Drawings', 'i5'], ['Construction drawings, part 2', 15, 'Detailed Drawings', 'i6'], ['Site execution', 10, 'Construction / Site Execution'], ['Handover', 10, 'Completed']]);
    FS('p3', 6720000, [['Advance on appointment', 20, 'Initial Consultation', 'i13'], ['Concept design', 15, 'Concept Development', 'i14'], ['Schematic design', 15, 'Schematic Design'], ['Design development', 20, 'Design Development'], ['Working drawings', 20, 'Detailed Drawings'], ['Site execution', 10, 'Construction / Site Execution']]);
    FS('p5', 4800000, [['Advance on appointment', 10, 'Initial Consultation', 'i2'], ['Concept design', 20, 'Concept Development', 'i7'], ['Schematic design', 15, 'Schematic Design', 'i8'], ['Approval drawings', 15, 'Statutory Approvals', 'i9'], ['Tender drawings', 20, 'Tendering'], ['Site execution', 20, 'Construction / Site Execution']]);
    FS('p4', 1440000, [['Design and BOQ', 30, 'Design Development', 'i10'], ['Interiors stage 2', 25, 'Detailed Drawings', 'i11'], ['Interiors stage 3', 25, 'Construction / Site Execution', 'i12'], ['Handover', 20, 'Completed']]);
    FS('p6', 2560000, [['Concept design', 20, 'Concept Development', 'i15'], ['Schematic design', 15, 'Schematic Design', 'i16'], ['Design development, part 1', 15, 'Design Development', 'i20'], ['Design development, part 2', 15, 'Design Development'], ['Working drawings', 25, 'Detailed Drawings'], ['Site execution', 10, 'Construction / Site Execution']]);

    // office PC usage: one record per person per working day (sample, generated)
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const people = ['u2', 'u3', 'u4', 'u5', 'u6', 'u7'];
    const profile = { u2: [['Revit', 170], ['AutoCAD', 80], ['Outlook', 40], ['Excel', 20], ['WhatsApp Web', 30], ['Instagram', 8], ['YouTube', 6], ['Chrome', 25]],
      u3: [['AutoCAD', 160], ['Outlook', 45], ['Excel', 30], ['Studio OS', 20], ['WhatsApp Web', 55], ['Instagram', 14], ['YouTube', 10], ['Chrome', 30]],
      u4: [['SketchUp', 150], ['Photoshop', 60], ['Lumion', 50], ['Outlook', 25], ['WhatsApp Web', 25], ['Instagram', 10], ['Chrome', 20]],
      u5: [['Lumion', 90], ['SketchUp', 80], ['AutoCAD', 40], ['WhatsApp Web', 85], ['Instagram', 60], ['YouTube', 35], ['Chrome', 30], ['Spotify', 10]],
      u6: [['AutoCAD', 230], ['Excel', 15], ['Outlook', 15], ['WhatsApp Web', 25], ['Instagram', 12], ['YouTube', 8], ['Chrome', 20]],
      u7: [['Excel', 170], ['Outlook', 60], ['Studio OS', 40], ['Chrome', 35], ['WhatsApp Web', 50], ['Instagram', 20], ['YouTube', 15], ['Flipkart', 10]] };
    const pcusage = [];
    for (let d = -34; d <= 0; d++) {
      const dt = new Date(T0.getFullYear(), T0.getMonth(), T0.getDate() + d); if (dt.getDay() === 0) continue;
      const sat = dt.getDay() === 6;
      people.forEach(u => {
        if (rnd() < 0.05) return; // leave
        const apps = {}; profile[u].forEach(([a, m]) => { const v = Math.round(m * (sat ? 0.6 : 1) * (0.75 + rnd() * 0.5)); if (v > 0) apps[a] = v; });
        const start = 9 * 60 + 20 + Math.round(rnd() * 40), active = Object.values(apps).reduce((x, y) => x + y, 0), end = start + active + 45 + Math.round(rnd() * 50);
        const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
        pcusage.push({ id: 'pc-' + u + '-' + iso(dt), date: iso(dt), who: u, pc: 'PC-' + u.slice(1).padStart(2, '0'), first: hm(start), last: hm(end), apps });
      });
    }
    const pcdevices = people.map((u, k) => ({ id: 'dev-' + u, name: 'PC-' + u.slice(1).padStart(2, '0'), who: u, users: {}, tokenHash: '', active: true, created: D(-40), lastSeen: k === 3 ? DT(-2, '18:40') : DT(0, '17:55'), lastUser: '', agent: 'pc-agent 1.0.0' }));
    return { drawings, changes, questions, messages, groups, feestages, pcusage, pcdevices };
  };

  // Adds any missing new collections to an existing database. Demo data in DEMO mode, empty in LIVE mode.
  HA.addExtras = function (DB) {
    // Site Intelligence collections (site-data.js): sample inspections in DEMO mode, empty in LIVE mode
    if (HA.SI && HA.SI.COLS.some(k => !Array.isArray(DB[k]))) {
      if (HA.mode === 'live') HA.SI.COLS.forEach(k => { if (!Array.isArray(DB[k])) DB[k] = []; });
      else HA.SI.demoSeed(DB);
    }
    let ex = null;
    HA.EXTRA_COLS.forEach(k => {
      if (Array.isArray(DB[k])) return;
      if (HA.mode === 'live') { DB[k] = []; return; }
      ex = ex || HA.extraSeed(); DB[k] = Array.isArray(ex[k]) ? ex[k] : [];
    });
    // practice manual, demo only: each sample project gets a lead and a deputy, and one project has drawings at
    // each release stage. Runs once (a demo where someone has already named a lead is left alone).
    if (HA.mode !== 'live' && Array.isArray(DB.projects) && !DB.projects.some(p => p.projLead)) {
      const P0 = (DB.team.find(t => t.role === 'Principal Architect') || {}).id;
      DB.projects.forEach(p => {
        const T = (Array.isArray(p.team) ? p.team : []).filter(x => x !== P0);
        if (T[0]) p.projLead = T[0];
        if (T[1]) p.deputy = T[1];
      });
      const p = DB.projects.find(x => x.id === 'p2');
      const d0 = new Date(); const day = n => { const d = new Date(d0); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
      if (p && Array.isArray(DB.drawings) && !DB.drawings.some(d => d.status)) {
        DB.drawings.push(
          { id: 'dw-pm1', pid: 'p2', no: 'A-013', title: 'Toilet details', disc: 'Architectural', rev: 'R00', author: 'u5', status: 'In progress', released: '', executed: '', recipients: [], note: '' },
          { id: 'dw-pm2', pid: 'p2', no: 'A-015', title: 'Door and window schedule', disc: 'Architectural', rev: 'R01', author: 'u5', checker: 'u3', sentBy: 'u5', status: 'In review', sentAt: day(-3) + 'T10:00', released: '', executed: '', recipients: [], note: '' },
          { id: 'dw-pm3', pid: 'p2', no: 'A-016', title: 'Flooring layout', disc: 'Architectural', rev: 'R02', author: 'u6', checker: 'u3', sentBy: 'u6', checkedBy: 'u3', checkedAt: day(-1) + 'T16:30', status: 'Approved', released: '', executed: '', recipients: [], note: '' });
      }
      // one of each register on the same project, so the demo shows them and their reminders
      const add = (k, r) => { if (Array.isArray(DB[k]) && !DB[k].length) DB[k].push(r); };
      if (p) {
        add('moms', { id: 'mo-pm1', pid: 'p2', date: day(-2), kind: 'Site meeting', attendees: 'Vikram, civil contractor, client', points: 'Window opening in bedroom 2 to be corrected, contractor, Friday\nTile sample to be approved, client, Monday', issued: '', created: day(-2), by: 'u3' });
        add('cdecisions', { id: 'de-pm1', pid: 'p2', what: 'Flooring tile for the living room', owner: 'Client', due: day(3), status: 'Pending', source: 'Site visit', drawing: 'A-016 R02', impact: 'Lead time 3 weeks', response: '', created: day(-4), by: 'u3' });
        add('consults', { id: 'co-pm1', pid: 'p2', consultant: 'Structural', item: 'Terrace parapet reinforcement', sentRev: 'A-008 R01', sent: day(-9), due: day(-2), status: 'Sent', next: 'Escalate', created: day(-9), by: 'u3' });
        add('materials', { id: 'ma-pm1', pid: 'p2', category: 'Flooring', spec: 'Vitrified tiles 600x600, matt', vendor: 'Tile House', qty: '180 sq m', rate: 85, lead: 21, needBy: day(24), selection: 'Complete', sample: 'Received', approval: 'Approved', procurement: 'Pending', created: day(-6), by: 'u4' });
        add('snags', { id: 'sn-pm1', pid: 'p2', kind: 'Snag', item: 'Bedroom 2 window opening 50 mm short', location: 'First floor', contractor: 'Civil', pri: 'Critical', due: day(-1), status: 'Open', created: day(-3), by: 'u3' });
      }
    }
  };
})();
