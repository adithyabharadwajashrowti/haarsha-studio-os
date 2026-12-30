/* Studio OS: the studio workbook import, in the app.
   Same sheets, rules, record IDs and messages as tools/import_studio.py (checked against it record for record).
   Reads .xlsx with the browser's own zip decoder; nothing is sent anywhere until the admin presses Load. */
(() => {
  const STAGES = ['New Inquiry', 'Initial Consultation', 'Concept Development', 'Schematic Design', 'Design Development', 'Detailed Drawings',
    'Client Approval', 'Statutory Approvals', 'Tendering', 'Construction / Site Execution', 'Completed', 'On Hold'];
  const ROLES = ['Principal Architect', 'Studio Administrator', 'Associate Architect', 'Senior Architect', 'Project Architect', 'Project Coordinator',
    'Site Architect', 'Junior Architect', 'Intern', 'Interior Designer', 'Drafting Team', 'BIM / CAD Team', '3D Visualiser', 'Accounts Manager', 'Marketing Team', 'Site Inspector'];
  const CATS = ['Residential', 'Interior Design', 'Commercial', 'Institutional', 'Landscape', 'Hospitality', 'Healthcare'];
  const CONTACT_CATS = ['Existing Client', 'Prospective Client', 'Property Owner', 'Developer', 'Consultant', 'Contractor', 'Vendor', 'Supplier', 'Business Partner'];
  const TASK_STATUS = ['To do', 'In progress', 'In review', 'Done'];
  const PRI = ['Low', 'Medium', 'High', 'Urgent', 'Planned'];
  const TASK_CATS = ['Architectural Design', 'Concept Development', 'Drafting', '3D Visualization', 'Interior Design', 'Documentation', 'Client Coordination',
    'Site Supervision', 'Consultant Coordination', 'Administration'];
  const INCOME_CATS = ['Architectural Consultancy Fees', 'Design Development Fees', 'Interior Design Fees', 'Project Management Fees', 'Site Supervision Fees',
    'Visualization Fees', 'Other Professional Fees'];
  const EXP_CATS = ['Salaries', 'Software Subscriptions', 'Office Expenses', 'Travel', 'Site Visits', 'Consultants', 'Photography', 'Printing', 'Marketing',
    'Materials and Models', 'Other Operational Expenses'];
  const DISC = ['Architectural', 'Structural', 'Electrical', 'Plumbing', 'Automation', 'HVAC', 'Interior', 'Landscape'];
  const CH_STEPS = ['Logged', 'Client confirmed', 'Drawings revised', 'Verified at site'];
  const MODES = ['NEFT', 'RTGS', 'UPI', 'Cheque', 'Cash'];
  const DEFAULT_STAGES = STAGES.slice(0, -1);
  const COLORS = ['#9a5b3d', '#57735c', '#4f6f8c', '#b07a3a', '#6d5b8c', '#3f7f7a', '#7a6a55', '#a0506a', '#5c6670', '#8a6a45'];
  const FIRST_DATA_ROW = 4;
  const SHEETS = {
    'Team': ['ID', 'Name', 'Role', 'Email', 'WhatsApp number'],
    'Clients and contacts': ['ID', 'Name', 'Category', 'Phone', 'Email', 'Address', 'Looked after by', 'Notes'],
    'Projects': ['Project code', 'Project name', 'Category', 'Client ID', 'Current stage', 'Site address', 'Site area (sq ft)', 'Built-up area (sq ft)',
      'Project budget (₹)', 'Total fee (₹)', 'Start date', 'Target completion', 'Project lead', 'Other team members', 'Consultants', 'Priority', 'Description'],
    'Milestones': ['Project code', 'Milestone', 'Due date', 'Done?'],
    'Tasks': ['Project code', 'Task', 'Assigned to', 'Due date', 'Status', 'Priority', 'Type of work'],
    'Fee schedule': ['Project code', 'Stage name', 'Share of fee (%)', 'Amount (₹)', 'Claimable when project reaches', 'Invoice number'],
    'Invoices': ['Invoice number', 'Project code', 'Invoice date', 'Due date', 'Description', 'Amount before GST (₹)', 'GST %', 'Sent to client?', 'Fee category'],
    'Payments': ['Invoice number', 'Date received', 'Amount received (₹)', 'Mode'],
    'Expenses': ['Date', 'Category', 'Amount (₹)', 'Project code', 'Note'],
    'Drawings': ['Project code', 'Drawing number', 'Title', 'Discipline', 'Revision', 'Released on', 'Built at site on', 'Note'],
    'Site changes': ['Project code', 'Date', 'Raised by', 'What changed', 'Affects', 'Status', 'Drawings affected'],
    'WhatsApp groups': ['Project code', 'Group name'],
  };

  // ---------- reading .xlsx (a zip of XML files) ----------
  async function unzip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf), files = {};
    let e = buf.byteLength - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('This is not an Excel (.xlsx) file.');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
    const td = new TextDecoder();
    for (let i = 0; i < n; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('The workbook file is damaged.');
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true),
        xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const name = td.decode(u8.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + xl + cl;
      if (!/\.(xml|rels)$/.test(name)) continue;
      const lh = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), raw = u8.subarray(lh, lh + csize);
      if (method === 0) files[name] = td.decode(raw);
      else if (method === 8) files[name] = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    return files;
  }
  const xml = s => new DOMParser().parseFromString(s, 'application/xml');
  const txt = el => [...el.getElementsByTagName('t')].map(t => t.textContent).join('');
  const colIdx = ref => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  async function readXlsx(file) {
    const f = await unzip(await file.arrayBuffer());
    const wb = f['xl/workbook.xml'] && xml(f['xl/workbook.xml']);
    if (!wb) throw new Error('This is not an Excel (.xlsx) workbook.');
    const rels = {}; const rx = f['xl/_rels/workbook.xml.rels'] && xml(f['xl/_rels/workbook.xml.rels']);
    if (rx) for (const r of rx.getElementsByTagName('Relationship')) rels[r.getAttribute('Id')] = r.getAttribute('Target');
    const shared = f['xl/sharedStrings.xml'] ? [...xml(f['xl/sharedStrings.xml']).getElementsByTagName('si')].map(txt) : [];
    const out = {};
    for (const s of wb.getElementsByTagName('sheet')) {
      const rid = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      let target = rels[rid] || ''; target = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
      const doc = f[target] && xml(f[target]); if (!doc) continue;
      const rows = [];
      for (const r of doc.getElementsByTagName('row')) {
        const ri = +r.getAttribute('r') - 1, cells = [];
        for (const c of r.getElementsByTagName('c')) {
          const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent;
          let val = null;
          if (t === 's') val = v != null ? shared[+v] : null;
          else if (t === 'inlineStr') val = txt(c);
          else if (t === 'b') val = v === '1';
          else if (t === 'str' || t === 'e') val = v ?? null;
          else if (v != null && v !== '') val = Number(v);
          cells[colIdx(c.getAttribute('r'))] = val;
        }
        rows[ri] = cells;
      }
      out[s.getAttribute('name')] = rows;
    }
    return out;
  }

  // ---------- the same conversions as the Python importer ----------
  const slug = s => String(s ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const asText = v => v == null ? '' : typeof v === 'boolean' ? (v ? 'True' : 'False') : String(v).trim();
  const pad = n => String(n).padStart(2, '0'), iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const MONTH = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  function valid(y, m, d) { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; }
  function asDate(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'number' && v > 20000 && v < 80000) { const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5); return t.toISOString().slice(0, 10); }
    const s = String(v).trim(); let m;
    const ok = (y, mo, d) => valid(y, mo, d) ? iso(y, mo, d) : null;
    const tries = [
      () => (m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)) && ok(+m[1], +m[2], +m[3]),
      () => (m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/)) && ok(+m[3], +m[2], +m[1]),
      () => (m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/)) && ok((+m[3] < 69 ? 2000 : 1900) + +m[3], +m[2], +m[1]),
      () => (m = s.match(/^(\d{1,2})[- ]([A-Za-z]{3})[- ](\d{4})$/)) && MON.includes(m[2].toLowerCase()) && ok(+m[3], MON.indexOf(m[2].toLowerCase()) + 1, +m[1]),
      () => (m = s.match(/^(\d{1,2}) ([A-Za-z]+) (\d{4})$/)) && MONTH.includes(m[2].toLowerCase()) && ok(+m[3], MONTH.indexOf(m[2].toLowerCase()) + 1, +m[1]),
      () => (m = s.match(/^([A-Za-z]{3}) (\d{1,2}), (\d{4})$/)) && MON.includes(m[1].toLowerCase()) && ok(+m[3], MON.indexOf(m[1].toLowerCase()) + 1, +m[2]),
    ];
    for (const t of tries) { const r = t(); if (r) return r; }
    throw new Error(`"${s}" is not a date I can read`);
  }
  function asNum(v) {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return v;
    const s = String(v).trim().replace(/₹/g, '').replace(/Rs\./g, '').replace(/Rs/g, '').replace(/,/g, '').replace(/%/g, '').trim();
    const m = s.match(/^(-?[\d.]+)\s*(l|lakh|lakhs|lac|cr|crore|crores|k)?$/i);
    if (!m || isNaN(parseFloat(m[1])) || !/^-?\d*\.?\d*$/.test(m[1])) throw new Error(`"${v}" is not a number I can read`);
    const n = parseFloat(m[1]), u = (m[2] || '').toLowerCase();
    return n * (['l', 'lakh', 'lakhs', 'lac'].includes(u) ? 100000 : u.startsWith('cr') ? 10000000 : u === 'k' ? 1000 : 1);
  }
  function pick(v, options) {
    const s = asText(v); if (!s) return '';
    for (const o of options) if (o.toLowerCase() === s.toLowerCase()) return o;
    for (const o of options) if (o.toLowerCase().includes(s.toLowerCase())) return o;
    throw new Error(`"${s}" is not one of: ${options.join(', ')}`);
  }
  const yn = v => ['yes', 'y', 'true', '1', 'done', 'paid', 'sent'].includes(asText(v).toLowerCase());
  function ynStrict(v) {
    const s = asText(v).toLowerCase();
    if (['', 'no', 'n', 'false', '0', 'not done', 'pending', 'unpaid', 'draft', 'not sent'].includes(s)) return false;
    if (['yes', 'y', 'true', '1', 'done', 'paid', 'sent'].includes(s)) return true;
    throw new Error(`"${asText(v)}" should be Yes or No`);
  }
  function asAmount(v) { const n = asNum(v); if (n < 0) throw new Error('cannot be negative'); return n; }
  const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  // Python's round(): halves go to the even neighbour
  function pyRound(x, d = 0) {
    const f = 10 ** d, y = x * f, r = Math.round(y);
    return (Math.abs(y % 1) === 0.5 ? (r % 2 === 0 ? r : r - 1) : r) / f;
  }
  const commas = n => Math.round(n).toLocaleString('en-US');
  const g = n => String(Number(n.toPrecision(6)));
  async function sha1hex(s) { const h = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); }

  function tables(book, rep) {
    const out = {};
    for (const [name, cols] of Object.entries(SHEETS)) {
      const rows = book[name];
      if (!rows) { rep.warn(name, '-', 'sheet missing, skipped'); out[name] = []; continue; }
      const heads = (rows[0] || []).map(asText), idx = {};
      for (const h of cols) { const i = heads.indexOf(h); if (i >= 0) idx[h] = i; else rep.warn(name, 1, `column "${h}" not found`); }
      const list = [];
      for (let r = FIRST_DATA_ROW - 1; r < rows.length; r++) {
        const row = rows[r] || [], rec = {};
        for (const [h, i] of Object.entries(idx)) rec[h] = row[i] ?? null;
        if (Object.values(rec).every(v => v == null || v === '')) continue;
        rec._row = r + 1; list.push(rec);
      }
      out[name] = list;
    }
    return out;
  }

  async function build(data, today) {
    const rep = { errors: [], warnings: [], err(s, r, m) { this.errors.push(`${s}, row ${r}: ${m}`); }, warn(s, r, m) { this.warnings.push(`${s}, row ${r}: ${m}`); } };
    if (!data.__tables) data = tables(data, rep);
    const R = {}, firstRow = {};
    const put = (c, rec, sheet, row, what) => {   // two rows that come out as the same record: never drop one silently
      R[c] = R[c] || {}; const old = R[c][rec.id], k = c + '\u0001' + rec.id;
      if (sheet && old !== undefined) {
        if (JSON.stringify(old) === JSON.stringify(rec)) rep.warn(sheet, row, `same as row ${firstRow[k]}, loaded once`);
        else rep.err(sheet, row, `same ${what} as row ${firstRow[k]}: change one of them or remove the extra row`);
        return;
      }
      if (sheet) firstRow[k] = row;
      R[c][rec.id] = rec;
    };
    const oddDate = (sheet, row, label, d) => { if (d && !(+d.slice(0, 4) >= 1990 && +d.slice(0, 4) <= 2100)) rep.warn(sheet, row, `${label} ${d} looks wrong`); };
    const phoneChk = (sheet, row, label, v) => { if (v && v.replace(/\D/g, '').length < 10) rep.warn(sheet, row, `${label} "${v}" has fewer than 10 digits`); };
    const conv = (sheet, row, fn, value, label, required) => {
      let v; try { v = fn(value); } catch (e) { rep.err(sheet, row, `${label}: ${e.message}`); return null; }
      if (required && (v === '' || v == null || v === 0)) rep.err(sheet, row, `${label} is missing`);
      return v;
    };
    const P = o => v => pick(v, o);

    const team = {};
    (data['Team'] || []).forEach((r, i) => {
      const n = r._row, tid = asText(r['ID']) || 'tm-' + slug(r['Name']);
      const name = conv('Team', n, asText, r['Name'], 'Name', true), role = conv('Team', n, P(ROLES), r['Role'], 'Role', true);
      if (tid in team) rep.err('Team', n, `ID ${tid} is used twice`);
      team[tid] = { id: tid, name, role, email: asText(r['Email']).toLowerCase(), phone: asText(r['WhatsApp number']), color: COLORS[i % COLORS.length] };
      if (!team[tid].email) rep.warn('Team', n, `${name} has no email, so they cannot sign in yet`);
      else if (!EMAIL_RE.test(team[tid].email)) rep.err('Team', n, `Email "${team[tid].email}" does not look like an email address`);
      phoneChk('Team', n, 'WhatsApp number', team[tid].phone);
    });
    if (!Object.values(team).some(t => t.role === 'Principal Architect')) rep.err('Team', '-', 'nobody has the role Principal Architect');
    const principal = (Object.values(team).find(t => t.role === 'Principal Architect') || {}).id || '';
    Object.values(team).forEach(t => put('team', t));
    const tm = (sheet, n, v, label) => { v = asText(v); if (v && !(v in team)) { rep.err(sheet, n, `${label}: no team member with ID "${v}"`); return ''; } return v; };

    const contacts = {};
    for (const r of data['Clients and contacts'] || []) {
      const n = r._row, name = conv('Clients and contacts', n, asText, r['Name'], 'Name', true), cid = asText(r['ID']) || 'c-' + slug(name);
      if (cid in contacts) rep.err('Clients and contacts', n, `ID ${cid} is used twice`);
      contacts[cid] = { id: cid, name, cat: conv('Clients and contacts', n, P(CONTACT_CATS), r['Category'], 'Category') || 'Existing Client',
        email: asText(r['Email']), phone: asText(r['Phone']), addr: asText(r['Address']),
        owner: tm('Clients and contacts', n, r['Looked after by'], 'Looked after by') || principal,
        req: '', style: '', loc: '', budget: 0, ptype: '', source: 'Import', notes: asText(r['Notes']), follow: '', history: [], created: today };
      if (contacts[cid].email && !EMAIL_RE.test(contacts[cid].email)) rep.warn('Clients and contacts', n, `Email "${contacts[cid].email}" does not look like an email address`);
      phoneChk('Clients and contacts', n, 'Phone', contacts[cid].phone);
      put('contacts', contacts[cid]);
    }

    const projects = {};
    (data['Projects'] || []).forEach((r, i) => {
      const n = r._row, code = conv('Projects', n, asText, r['Project code'], 'Project code', true);
      if (!code) return;
      const pid = 'p-' + slug(code);
      if (pid in projects) rep.err('Projects', n, `project code ${code} is used twice`);
      let client = asText(r['Client ID']);
      if (client && !(client in contacts)) { rep.err('Projects', n, `Client ID "${client}" is not in the Clients sheet`); client = ''; }
      if (!client) rep.warn('Projects', n, 'no client linked');
      const lead = tm('Projects', n, r['Project lead'], 'Project lead');
      const others = asText(r['Other team members']).split(',').filter(x => x.trim()).map(x => tm('Projects', n, x, 'Other team members'));
      const stage = conv('Projects', n, P(STAGES), r['Current stage'], 'Current stage') || 'New Inquiry';
      const cat = conv('Projects', n, P(CATS), r['Category'], 'Category') || 'Residential';
      projects[pid] = { id: pid, code, name: conv('Projects', n, asText, r['Project name'], 'Project name', true), cat, client,
        stage, desc: asText(r['Description']), site: asText(r['Site address']),
        siteArea: conv('Projects', n, asAmount, r['Site area (sq ft)'], 'Site area') || 0,
        bua: conv('Projects', n, asAmount, r['Built-up area (sq ft)'], 'Built-up area') || 0,
        budget: conv('Projects', n, asAmount, r['Project budget (₹)'], 'Project budget') || 0,
        fee: conv('Projects', n, asAmount, r['Total fee (₹)'], 'Total fee') || 0,
        start: conv('Projects', n, asDate, r['Start date'], 'Start date') || '',
        end: conv('Projects', n, asDate, r['Target completion'], 'Target completion') || '',
        principal, team: [...new Set([lead, ...others])].filter(Boolean), projLead: lead || '',
        consultants: asText(r['Consultants']).split(',').map(x => x.trim()).filter(Boolean),
        priority: conv('Projects', n, P(PRI), r['Priority'], 'Priority') || 'Medium',
        stages: [...DEFAULT_STAGES], incomeCat: cat === 'Interior Design' ? 'Interior Design Fees' : 'Architectural Consultancy Fees',
        hue: (i * 37) % 360 };
      if (!projects[pid].fee) rep.warn('Projects', n, `${code} has no fee, so fee claimability cannot be worked out`);
      const st = projects[pid].start, en = projects[pid].end;
      oddDate('Projects', n, 'Start date', st); oddDate('Projects', n, 'Target completion', en);
      if (st && en && en < st) rep.warn('Projects', n, `Target completion ${en} is before the start date ${st}`);
      const { fee, ...rest } = projects[pid];
      put('projects', rest);
      put('projfees', { id: pid, fee });
    });
    const byCode = {}; Object.values(projects).forEach(p => { byCode[p.code.toLowerCase()] = p; });
    const proj = (sheet, n, v, required = true) => {
      const c = asText(v);
      if (!c) { if (required) rep.err(sheet, n, 'Project code is missing'); return null; }
      const p = byCode[c.toLowerCase()];
      if (!p) rep.err(sheet, n, `project code "${c}" is not in the Projects sheet`);
      return p || null;
    };

    for (const r of data['Milestones'] || []) {
      const n = r._row, p = proj('Milestones', n, r['Project code']); if (!p) continue;
      const name = conv('Milestones', n, asText, r['Milestone'], 'Milestone', true);
      const due = conv('Milestones', n, asDate, r['Due date'], 'Due date', true) || ''; oddDate('Milestones', n, 'Due date', due);
      put('milestones', { id: 'm-' + slug(p.code + '-' + name), pid: p.id, name, due, done: !!conv('Milestones', n, ynStrict, r['Done?'], 'Done?') }, 'Milestones', n, 'milestone name for this project');
    }

    for (const r of data['Tasks'] || []) {
      const n = r._row, p = proj('Tasks', n, r['Project code'], false);
      const title = conv('Tasks', n, asText, r['Task'], 'Task', true);
      const due = conv('Tasks', n, asDate, r['Due date'], 'Due date') || ''; oddDate('Tasks', n, 'Due date', due);
      put('tasks', { id: 't-' + slug((p ? p.code : 'studio') + '-' + title).slice(0, 60), title, desc: '', pid: p ? p.id : '', mid: '',
        who: tm('Tasks', n, r['Assigned to'], 'Assigned to'), pri: conv('Tasks', n, P(PRI), r['Priority'], 'Priority') || 'Medium',
        due: due || today,
        status: conv('Tasks', n, P(TASK_STATUS), r['Status'], 'Status') || 'To do',
        cat: conv('Tasks', n, P(TASK_CATS), r['Type of work'], 'Type of work') || 'Documentation',
        subs: [], comments: [], archived: false, created: today }, 'Tasks', n, 'task title for this project');
    }

    const invoices = {};
    for (const r of data['Invoices'] || []) {
      const n = r._row, no = conv('Invoices', n, asText, r['Invoice number'], 'Invoice number', true), p = proj('Invoices', n, r['Project code']);
      if (no && no.toLowerCase() in invoices) { rep.err('Invoices', n, `invoice number ${no} is used twice`); continue; }
      if (!no || !p) continue;
      const date = conv('Invoices', n, asDate, r['Invoice date'], 'Invoice date', true) || '';
      const due = conv('Invoices', n, asDate, r['Due date'], 'Due date') || date;
      oddDate('Invoices', n, 'Invoice date', date);
      if (date && due && due < date) rep.warn('Invoices', n, `Due date ${due} is before the invoice date ${date}`);
      const gst = conv('Invoices', n, asAmount, r['GST %'], 'GST %');
      if (![null, 0, 5, 12, 18].includes(gst) && asText(r['GST %']) !== '') rep.warn('Invoices', n, `GST is ${g(gst)}%, usually 0, 5, 12 or 18`);
      invoices[no.toLowerCase()] = { id: 'i-' + slug(no), no, cid: p.client, pid: p.id, date, due,
        items: [{ d: asText(r['Description']) || 'Professional fees', amt: conv('Invoices', n, asAmount, r['Amount before GST (₹)'], 'Amount', true) || 0 }],
        gst: gst != null && asText(r['GST %']) !== '' ? gst : 18,
        cat: conv('Invoices', n, P(INCOME_CATS), r['Fee category'], 'Fee category') || p.incomeCat,
        sent: asText(r['Sent to client?']) ? !!conv('Invoices', n, ynStrict, r['Sent to client?'], 'Sent to client?') : true, payments: [] };
    }
    for (const r of data['Payments'] || []) {
      const n = r._row, inv = invoices[asText(r['Invoice number']).toLowerCase()];
      if (!inv) { rep.err('Payments', n, `invoice "${r['Invoice number'] ?? 'None'}" is not in the Invoices sheet`); continue; }
      const d = conv('Payments', n, asDate, r['Date received'], 'Date received', true) || '';
      oddDate('Payments', n, 'Date received', d);
      if (d && inv.date && d < inv.date) rep.warn('Payments', n, `received on ${d}, before the invoice date ${inv.date}`);
      inv.payments.push({ d, amt: conv('Payments', n, asAmount, r['Amount received (₹)'], 'Amount', true) || 0,
        mode: conv('Payments', n, P(MODES), r['Mode'], 'Mode') || 'NEFT' });
    }
    for (const inv of Object.values(invoices)) {
      const total = pyRound(inv.items[0].amt * (1 + inv.gst / 100)), paid = inv.payments.reduce((s, x) => s + x.amt, 0);
      if (paid > total + 1) rep.warn('Payments', '-', `${inv.no}: payments (${commas(paid)}) are more than the invoice total (${commas(total)})`);
      put('invoices', inv);
    }

    const kByP = {};
    for (const r of data['Fee schedule'] || []) {
      const n = r._row, p = proj('Fee schedule', n, r['Project code']); if (!p) continue;
      const stage = conv('Fee schedule', n, asText, r['Stage name'], 'Stage name', true);
      let pct = conv('Fee schedule', n, asAmount, r['Share of fee (%)'], 'Share of fee', true) || 0;
      if (pct > 0 && pct <= 1) pct = pct * 100;
      const amt = conv('Fee schedule', n, asAmount, r['Amount (₹)'], 'Amount') || pyRound(p.fee * pct / 100);
      const trig = conv('Fee schedule', n, P(STAGES), r['Claimable when project reaches'], 'Claimable when', true) || '';
      const invno = asText(r['Invoice number']), inv = invno ? invoices[invno.toLowerCase()] : null;
      if (invno && !inv) rep.err('Fee schedule', n, `invoice "${invno}" is not in the Invoices sheet`);
      const k = kByP[p.id] || 0; kByP[p.id] = k + 1;
      put('feestages', { id: 'fs-' + slug(p.code + '-' + stage), pid: p.id, k, stage, pct: pyRound(pct, 2), amount: pyRound(amt), trigger: trig, inv: inv ? inv.id : '' }, 'Fee schedule', n, 'stage name for this project');
    }
    for (const pid of Object.keys(kByP)) {
      const tot = Object.values(R.feestages || {}).filter(f => f.pid === pid).reduce((s, f) => s + f.pct, 0);
      if (Math.abs(tot - 100) > 0.5) rep.warn('Fee schedule', '-', `${projects[pid].code}: stages add up to ${g(tot)}%, not 100%`);
    }

    for (const r of data['Expenses'] || []) {
      const n = r._row, p = proj('Expenses', n, r['Project code'], false);
      const date = conv('Expenses', n, asDate, r['Date'], 'Date', true) || ''; oddDate('Expenses', n, 'Date', date);
      const key = [date, asText(r['Category']), asText(r['Amount (₹)']), asText(r['Project code']), asText(r['Note'])].join('|');
      put('expenses', { id: `e-${date}-` + (await sha1hex(key)).slice(0, 8), date, cat: conv('Expenses', n, P(EXP_CATS), r['Category'], 'Category') || 'Other Operational Expenses',
        amt: conv('Expenses', n, asAmount, r['Amount (₹)'], 'Amount', true) || 0, pid: p ? p.id : '', note: asText(r['Note']) }, 'Expenses', n, 'details');
    }

    for (const r of data['Drawings'] || []) {
      const n = r._row, p = proj('Drawings', n, r['Project code']); if (!p) continue;
      const no = conv('Drawings', n, asText, r['Drawing number'], 'Drawing number', true);
      put('drawings', { id: 'dw-' + slug(p.code + '-' + no), pid: p.id, no, title: asText(r['Title']),
        disc: conv('Drawings', n, P(DISC), r['Discipline'], 'Discipline') || 'Architectural', rev: asText(r['Revision']) || 'R0',
        released: conv('Drawings', n, asDate, r['Released on'], 'Released on') || '', executed: conv('Drawings', n, asDate, r['Built at site on'], 'Built at site on') || '',
        note: asText(r['Note']) }, 'Drawings', n, 'drawing number for this project (one row per drawing, with its latest revision)');
    }

    for (const r of data['Site changes'] || []) {
      const n = r._row, p = proj('Site changes', n, r['Project code']); if (!p) continue;
      const desc = conv('Site changes', n, asText, r['What changed'], 'What changed', true), date = conv('Site changes', n, asDate, r['Date'], 'Date') || today;
      const step = conv('Site changes', n, P(CH_STEPS), r['Status'], 'Status') || 'Logged', si = CH_STEPS.indexOf(step);
      put('changes', { id: 'ch-' + slug(p.code + '-' + desc).slice(0, 60), pid: p.id, date, source: 'Import', raisedBy: asText(r['Raised by']), loggedBy: p.team[0] || principal,
        desc, affects: asText(r['Affects']).split(',').filter(x => x.trim() && DISC.some(d => d.toLowerCase().includes(x.trim().toLowerCase()))).map(x => pick(x, DISC)),
        step, confirmed: si >= 1 ? date : '', revised: si >= 2 ? date : '', verified: si >= 3 ? date : '',
        drawings: asText(r['Drawings affected']).split(',').map(x => x.trim()).filter(Boolean), cost: '' }, 'Site changes', n, 'description for this project');
    }

    for (const r of data['WhatsApp groups'] || []) {
      const n = r._row, p = proj('WhatsApp groups', n, r['Project code']);
      if (p) put('groups', { id: 'g-' + p.id, pid: p.id, name: asText(r['Group name']) || 'HA · ' + p.name, gid: '' }, 'WhatsApp groups', n, 'project (one group per project)');
    }

    const digits = v => (v || '').replace(/\D/g, '').slice(-10), seen = {};
    for (const c of Object.values(contacts)) {
      for (const k of [digits(c.phone).length >= 8 ? 'ph:' + digits(c.phone) : '', c.email ? 'em:' + c.email.toLowerCase() : ''].filter(Boolean)) {
        if (k in seen && seen[k] !== c.id) rep.warn('Clients and contacts', '-', `${c.name} (${c.id}) has the same ${k.startsWith('ph') ? 'phone' : 'email'} as ${contacts[seen[k]].name} (${seen[k]}): same person?`);
        if (!(k in seen)) seen[k] = c.id;
      }
    }
    const names = {};
    for (const p of Object.values(projects)) {
      const k = slug(p.name || '');
      if (k && k in names) rep.warn('Projects', '-', `${p.code} and ${names[k]} have the same name: "${p.name}"`);
      if (!(k in names)) names[k] = p.code;
    }
    const emails = {};
    for (const t of Object.values(team)) {
      if (t.email && t.email in emails) rep.err('Team', '-', `${t.email} is given for both ${emails[t.email]} and ${t.id}`);
      if (!(t.email in emails)) emails[t.email] = t.id;
    }
    return { R, team, errors: rep.errors, warnings: rep.warnings };
  }

  HA.importer = { readXlsx, build, tables, asDate, asNum, pick, pyRound, SHEETS };
})();
