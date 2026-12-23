/* Studio OS: Settings → Import the studio workbook (live app, principal or admin only).
   Check → preview → load → import log → undo. Never overwrites a record that is already in Studio OS. */
(() => {
  const esc = HA.esc;
  const LABEL = { team: 'Team', contacts: 'Clients and contacts', projects: 'Projects', projfees: 'Project fees', milestones: 'Milestones', tasks: 'Tasks',
    invoices: 'Invoices and payments', feestages: 'Fee stages', expenses: 'Expenses', drawings: 'Drawings', changes: 'Site changes', groups: 'WhatsApp groups' };
  const COLS = { team: ['name', 'role', 'email'], contacts: ['name', 'cat', 'phone', 'email'], projects: ['code', 'name', 'client', 'stage', 'team'],
    projfees: ['id', 'fee'], milestones: ['pid', 'name', 'due', 'done'], tasks: ['title', 'pid', 'who', 'due', 'status'], invoices: ['no', 'pid', 'date', 'gst', 'payments'],
    feestages: ['pid', 'stage', 'pct', 'amount', 'trigger'], expenses: ['date', 'cat', 'amt', 'pid'], drawings: ['pid', 'no', 'title', 'rev'],
    changes: ['pid', 'date', 'desc', 'step'], groups: ['pid', 'name'] };
  const HEAD = { name: 'Name', role: 'Role', email: 'Email', cat: 'Category', phone: 'Phone', code: 'Code', client: 'Client', stage: 'Stage', team: 'Team',
    id: 'Project', fee: 'Fee (₹)', pid: 'Project', due: 'Due', done: 'Done', title: 'Task', who: 'Assigned to', status: 'Status', no: 'Number', date: 'Date',
    gst: 'GST %', payments: 'Payments', pct: 'Share %', amount: 'Amount (₹)', trigger: 'Claimable at', amt: 'Amount (₹)', rev: 'Revision', desc: 'What changed' };
  const S = HA.imp = { file: null, res: null, busy: false };
  const fmt = v => Array.isArray(v) ? (v.length && typeof v[0] === 'object' ? `${v.length}` : v.join(', ')) : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v ?? '');
  const stamp = () => { const d = new Date(Date.now() + 5.5 * 3600e3).toISOString(); return d.slice(0, 10).replace(/-/g, '') + '-' + d.slice(11, 16).replace(':', ''); };
  const sb = () => HA.sb;
  const can = () => HA.mode === 'live' && HA.liveBoss?.();

  // which of these records are already in the database (the admin can see them all)
  async function present(rows) {
    const have = new Set(), by = {};
    rows.forEach(r => (by[r.collection] = by[r.collection] || []).push(r.id));
    for (const [c, ids] of Object.entries(by)) {
      for (let i = 0; i < ids.length; i += 150) {
        const { data, error } = await sb().from('records').select('collection,id').eq('collection', c).in('id', ids.slice(i, i + 150));
        if (error) throw new Error('Could not read what is already in Studio OS: ' + error.message);
        (data || []).forEach(r => have.add(r.collection + '/' + r.id));
      }
    }
    return have;
  }

  async function check() {
    const f = HA.$('imp_file')?.files?.[0];
    if (!f) { HA.fieldErr?.(HA.$('imp_file'), 'Choose the filled-in workbook first.'); return; }
    if (!/\.xlsx$/i.test(f.name)) { HA.fieldErr?.(HA.$('imp_file'), 'Choose an Excel workbook (.xlsx). Save older .xls files as .xlsx first.'); return; }
    S.busy = true; S.file = f.name; draw('Reading the workbook…');
    try {
      const book = await HA.importer.readXlsx(f);
      const out = await HA.importer.build(book, HA.today());
      const rows = [];
      for (const [c, recs] of Object.entries(out.R)) for (const [id, d] of Object.entries(recs)) rows.push({ collection: c, id, data: d });
      const have = await present(rows);
      const { data: mem, error } = await sb().from('members').select('email,team_id');
      if (error) throw new Error('Could not read the sign-in list: ' + error.message);
      const emails = new Set((mem || []).map(m => m.email)), tids = new Set((mem || []).map(m => m.team_id));
      const people = Object.values(out.team).filter(t => t.email);
      S.res = { ...out, rows, have, signNew: people.filter(t => !emails.has(t.email) && !tids.has(t.id)), signHave: people.filter(t => emails.has(t.email) || tids.has(t.id)) };
    } catch (e) { S.res = { fatal: e.message || String(e) }; }
    S.busy = false; draw();
  }

  async function load() {
    const R = S.res; if (!R || R.errors?.length || S.busy) return;
    const fresh = R.rows.filter(r => !R.have.has(r.collection + '/' + r.id));
    S.busy = true;
    const batch = 'imp-' + stamp() + '-' + Math.random().toString(36).slice(2, 5);
    let done = 0, signed = [], failed = '';
    try {
      for (let i = 0; i < fresh.length; i += 200) {
        draw(`Loading records… ${done} of ${fresh.length}`);
        const chunk = fresh.slice(i, i + 200).map(r => ({ collection: r.collection, id: r.id, data: { ...r.data, _import: batch } }));
        const { error } = await sb().from('records').upsert(chunk, { onConflict: 'collection,id', ignoreDuplicates: true });
        if (error) throw new Error(error.message);
        done += chunk.length;
      }
      for (const t of R.signNew) {
        draw(`Adding sign-ins… ${signed.length} of ${R.signNew.length}`);
        const { error } = await sb().from('members').insert({ email: t.email, team_id: t.id, name: t.name, role: t.role });
        if (error) throw new Error(`Sign-in for ${t.email}: ${error.message}`);
        signed.push(t.email);
      }
    } catch (e) { failed = e.message || String(e); }
    // the log entry is written last, so every record of this batch is older than it (that is how undo knows what was edited later)
    const counts = {}; fresh.slice(0, done).forEach(r => counts[r.collection] = (counts[r.collection] || 0) + 1);
    const { error: le } = await sb().from('import_batches').insert({ id: batch, source_file: S.file, run_by: HA.member.email, counts, members_added: signed,
      skipped: R.rows.filter(r => R.have.has(r.collection + '/' + r.id)).map(r => r.collection + '/' + r.id), warnings: R.warnings,
      status: failed ? 'partial' : 'loaded', note: failed ? `Stopped: ${failed}` : `${done} records loaded` });
    S.busy = false;
    S.done = { batch, done, signed, failed, logErr: le?.message || '' };
    draw();
  }

  // ---------- the panel ----------
  function draw(progress) {
    const R = S.res;
    let body;
    if (progress) body = `<p class="note" role="status" aria-live="polite">${esc(progress)}</p>`;
    else if (S.done) {
      const D = S.done;
      body = `<div class="${D.failed ? 'warnbox' : 'okbox'}" role="status" style="margin:0 0 12px">${D.failed
        ? `The import stopped after ${D.done} records: ${esc(D.failed)}. What was loaded is batch <b>${esc(D.batch)}</b> and can be undone from Settings.`
        : `Loaded ${D.done} records${D.signed.length ? ` and ${D.signed.length} sign-in${D.signed.length > 1 ? 's' : ''}` : ''} as batch <b>${esc(D.batch)}</b>.`}</div>
        ${D.logErr ? `<p class="note">The import log could not be written (${esc(D.logErr)}). Note the batch name above; it is on every imported record.</p>` : ''}
        ${D.signed.length ? `<p class="note">Next: invite each new person from Supabase (Authentication → Users → Invite user): ${D.signed.map(esc).join(', ')}.</p>` : ''}
        <div class="row"><button class="btn" data-a="impreload">Reload Studio OS to see it</button></div>`;
    } else if (!R) {
      body = `<p class="note" style="margin-top:0">Checks the workbook first and shows what would change. Nothing is written until you press Load. Records already in Studio OS are never changed.</p>
        <div class="fg" style="margin:0"><label class="full">Filled-in workbook (.xlsx)<input id="imp_file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label></div>
        <div class="row"><button class="btn" data-a="impcheck">Check the workbook</button><a class="btn g" href="files/Studio-OS-data-template.xlsx" download>Download the blank workbook</a></div>`;
    } else if (R.fatal) {
      body = `<div class="warnbox" role="alert" style="margin:0 0 12px">${esc(R.fatal)}</div><div class="row"><button class="btn g" data-a="impagain">Choose another file</button></div>`;
    } else {
      const kinds = Object.keys(R.R).filter(c => Object.keys(R.R[c]).length);
      const n = R.rows.length, old = R.rows.filter(r => R.have.has(r.collection + '/' + r.id)).length, fresh = n - old;
      const tableFor = c => { const recs = Object.values(R.R[c]), cols = COLS[c] || ['id']; return `<details class="impd"><summary>${esc(LABEL[c] || c)} · ${recs.length}</summary><div class="scroll"><table class="stack"><thead><tr>${cols.map(k => `<th>${esc(HEAD[k] || k)}</th>`).join('')}<th>Status</th></tr></thead><tbody>${recs.slice(0, 200).map(d => `<tr>${cols.map(k => `<td>${esc(fmt(d[k]))}</td>`).join('')}<td>${R.have.has(c + '/' + d.id) ? '<span class="pill b">Already there</span>' : '<span class="pill ok">New</span>'}</td></tr>`).join('')}</tbody></table>${recs.length > 200 ? `<p class="note">First 200 of ${recs.length} shown.</p>` : ''}</div></details>`; };
      body = `<p style="margin-top:0"><b>${esc(S.file)}</b>: ${n} records. ${fresh} new; ${old} already in Studio OS and left as they are.</p>
        ${R.errors.length ? `<div class="warnbox" role="alert" style="margin:0 0 12px"><b>${R.errors.length} problem${R.errors.length > 1 ? 's' : ''} to fix in the workbook.</b> Nothing can be loaded until they are fixed; then check the workbook again.<ul class="implist">${R.errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
        ${R.warnings.length ? `<div class="card" style="margin:0 0 12px;padding:12px 14px"><b>Worth checking (${R.warnings.length})</b><ul class="implist">${R.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}
        <div class="scroll"><table class="stack"><thead><tr><th>Kind</th><th class="num">In the workbook</th><th class="num">New</th><th class="num">Already there</th></tr></thead><tbody>${kinds.map(c => { const ids = Object.keys(R.R[c]), h = ids.filter(id => R.have.has(c + '/' + id)).length; return `<tr><td>${esc(LABEL[c] || c)}</td><td class="num">${ids.length}</td><td class="num">${ids.length - h}</td><td class="num">${h}</td></tr>`; }).join('')}</tbody></table></div>
        <p class="note"><b>Sign-ins:</b> ${R.signNew.length ? `${R.signNew.length} to add (${R.signNew.map(t => esc(t.email)).join(', ')})` : 'none to add'}${R.signHave.length ? `; ${R.signHave.length} already set up, left as they are` : ''}.</p>
        <h3 style="margin:16px 0 6px">Preview</h3>${kinds.map(tableFor).join('')}
        <div class="row" style="margin-top:14px">${R.errors.length ? '' : `<button class="btn" data-a="impload"${fresh || R.signNew.length ? '' : ' disabled'}>Load ${fresh} new record${fresh === 1 ? '' : 's'}${R.signNew.length ? ` and ${R.signNew.length} sign-in${R.signNew.length > 1 ? 's' : ''}` : ''}</button>`}<button class="btn g" data-a="impagain">Choose another file</button></div>`;
    }
    HA.openPanel(`<h2>Import the studio workbook</h2>${body}`, { wide: 1 });
  }

  // ---------- import history and undo ----------
  async function history() {
    const el = HA.$('imp_hist'); if (!el || !can()) return;
    const { data, error } = await sb().from('import_batches').select('*').order('created_at', { ascending: false });
    if (error) { el.innerHTML = `<p class="note">The import log could not be read: ${esc(error.message)}</p>`; return; }
    el.innerHTML = !data?.length ? '<p class="note">No imports yet.</p>' : `<ul class="list">${data.map(b => `<li><span><b style="font-weight:500">${esc(b.source_file)}</b> · ${esc(b.note || '')}<br><small>${esc(b.id)} · ${new Date(b.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} · ${esc(b.status)}</small></span>${b.status !== 'rolled back' ? `<button class="btn s g" data-a="impundo" data-id="${esc(b.id)}">Undo…</button>` : ''}</li>`).join('')}</ul>`;
  }
  async function undoPanel(id) {
    HA.openPanel('<h2>Undo import</h2><p class="note" role="status">Working out what can be removed…</p>');
    const { data: b, error } = await sb().from('import_batches').select('*').eq('id', id).maybeSingle();
    if (error || !b) { HA.openPanel(`<h2>Undo import</h2><div class="warnbox">${esc(error?.message || 'Import not found.')}</div>`); return; }
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const { data, error: e2 } = await sb().from('records').select('collection,id,updated_at').eq('data->>_import', id).range(from, from + 999);
      if (e2) { HA.openPanel(`<h2>Undo import</h2><div class="warnbox">${esc(e2.message)}</div>`); return; }
      rows.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    const cut = Date.parse(b.created_at), safe = rows.filter(r => Date.parse(r.updated_at) <= cut), kept = rows.filter(r => Date.parse(r.updated_at) > cut);
    S.undo = { id, safe };
    const by = L => Object.entries(L.reduce((a, r) => (a[r.collection] = (a[r.collection] || 0) + 1, a), {})).map(([c, k]) => `${esc(LABEL[c] || c)} ${k}`).join(', ');
    HA.openPanel(`<h2>Undo import</h2><p style="margin-top:0"><b>${esc(b.source_file)}</b> · ${esc(id)}</p>
      <p>${safe.length} record${safe.length === 1 ? '' : 's'} from this import nobody has changed since${safe.length ? `: ${by(safe)}` : ''}. These would be removed.</p>
      ${kept.length ? `<p>${kept.length} ha${kept.length === 1 ? 's' : 've'} been edited in Studio OS since (${by(kept)}). These are kept.</p>` : ''}
      ${(b.members_added || []).length ? `<p class="note">Sign-ins added by this import stay; remove them in Team if needed: ${b.members_added.map(esc).join(', ')}.</p>` : ''}
      <p class="note">Every removed record stays in the audit log, so it can be restored.</p>
      <div class="row"><button class="btn d" data-a="impundogo"${safe.length ? '' : ' disabled'}>Remove ${safe.length} record${safe.length === 1 ? '' : 's'}</button><button class="btn g" data-a="close">Keep everything</button></div>`);
  }
  async function undoGo() {
    const U = S.undo; if (!U || S.busy) return; S.busy = true;
    let gone = 0, err = '';
    const by = {}; U.safe.forEach(r => (by[r.collection] = by[r.collection] || []).push(r.id));
    try {
      for (const [c, ids] of Object.entries(by)) for (let i = 0; i < ids.length; i += 150) {
        const part = ids.slice(i, i + 150);
        const { error } = await sb().from('records').delete().eq('collection', c).in('id', part).eq('data->>_import', U.id);
        if (error) throw new Error(error.message);
        gone += part.length;
      }
    } catch (e) { err = e.message || String(e); }
    await sb().from('import_batches').update({ status: err ? 'partial' : 'rolled back', note: err ? `Undo stopped after ${gone} records: ${err}` : `Undone: ${gone} records removed` }).eq('id', U.id);
    S.busy = false;
    HA.openPanel(`<h2>Undo import</h2><div class="${err ? 'warnbox' : 'okbox'}" role="status">${err ? `Stopped after removing ${gone}: ${esc(err)}` : `Removed ${gone} records.`}</div><div class="row"><button class="btn" data-a="impreload">Reload Studio OS</button></div>`);
  }

  HA.A.impopen = () => { if (!can()) { HA.toast('Only the principal or admin can import the studio workbook'); return; } S.res = null; S.done = null; draw(); };
  HA.A.impagain = () => { S.res = null; S.done = null; draw(); };
  HA.A.impcheck = () => can() && check();
  HA.A.impload = () => can() && load();
  HA.A.impreload = () => location.reload();
  HA.A.impundo = el => can() && undoPanel(el.dataset.id);
  HA.A.impundogo = () => can() && undoGo();

  // a card in Settings for the principal and admin of the live app
  const base = HA.V.settings;
  HA.V.settings = () => {
    const html = base();
    if (!can()) return html;
    setTimeout(history, 0);
    const card = `<div class="card"><h2>Import the studio workbook</h2><p class="note" style="margin-top:0">Load the studio's team, clients, projects, fees, invoices, tasks and drawings from the Excel workbook. You see every problem and a preview first; records already in Studio OS are never changed, and an import can be undone.</p><div class="row"><button class="btn" data-a="impopen">Import a workbook…</button></div><h3 style="margin:16px 0 6px">Import log</h3><div id="imp_hist"><p class="note">Loading…</p></div></div>`;
    const i = html.lastIndexOf('</div>');
    return i > -1 ? html.slice(0, i) + card + html.slice(i) : html + card;
  };
})();
