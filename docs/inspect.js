// Studio OS Inspector: the phone app for the person visiting the site.
// Guides them room by room, opens the camera, checks each recording before accepting it, keeps everything on the
// phone until it is uploaded (works with a weak or no connection), and submits the inspection for AI analysis.
(function () {
  const CFG = window.HA_CONFIG || {}, LIVE = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
  const HA = window.HA = window.HA || {}; HA.mode = LIVE ? 'live' : 'demo';
  const $ = id => document.getElementById(id), app = () => $('app');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const own = (o, k) => (o != null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k)) ? o[k] : undefined;   // lookups by record values never reach built-ins
  const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not load ' + src)); document.body.appendChild(s); });
  const toast = t => { const el = $('itoast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2800); };
  const stamp = () => new Date(Date.now() + 19800000).toISOString().slice(0, 16);   // Indian time, whatever the phone's time zone
  // a record the app can't read (not an object, unsafe id, wrong field types) is checked or left out, never fatal (records.js)
  function clean(L) { return (Array.isArray(L) ? L : []).map(r => r && D[r.collection] && /^[A-Za-z0-9_.:=+\/@-]{1,200}$/.test(String(r.id)) && !(String(r.id) in Object.prototype) && HA.recShape ? { ...r, data: HA.recShape(r.collection, r.id, r.data) } : null).filter(r => r && r.data); }
  // an unexpected error never leaves a blank phone screen: recordings already taken stay queued on the phone
  let failT = 0;
  const recover = (kind, msg) => {
    try { const L = JSON.parse(localStorage.getItem('ha-diag') || '[]'); L.push({ at: new Date().toISOString(), kind, msg: String(msg || '').slice(0, 200), screen: 'inspector' }); localStorage.setItem('ha-diag', JSON.stringify(L.slice(-50))); } catch (e) { }
    const a = app(); if (!a) return;
    if (!a.innerHTML.trim() || a.querySelector('.ipad') === null && !a.querySelector('.icam')) {
      a.innerHTML = '<section class="ipad"><h1>Something went wrong</h1><p class="iinstr">Recordings you already took are saved on this phone and will still upload.</p><button class="ibtn" data-reload>Start again</button></section>';
    } else if (Date.now() - failT > 8000) { failT = Date.now(); try { toast('Something went wrong on this screen. Your recordings are safe on this phone.'); } catch (e) { } }
  };
  addEventListener('error', e => recover('error', e.message));
  addEventListener('unhandledrejection', e => recover('promise', e.reason && e.reason.message || e.reason));
  const fdate = s => s ? new Date(s.slice(0, 10) + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
  const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  let SI, sb = null, me = null, D = { siinsp: [], sirooms: [], sitasks: [], sifind: [], sidraw: [], sievid: [], team: [] };
  const S = { insp: null, cp: 0, inRoom: {} };

  // ---------- data: Supabase in LIVE mode, this browser's demo workspace in DEMO mode ----------
  const DEMO_KEY = 'haarsha-studio-os-v1';
  const Store = {
    async load() {
      if (!LIVE) {
        let DB = null; try { DB = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null'); } catch (e) { }
        if (!DB || DB.v !== 3) DB = HA.seed();
        HA.addExtras(DB); Store.db = DB; localStorage.setItem(DEMO_KEY, JSON.stringify(DB));
        Object.keys(D).forEach(k => D[k] = DB[k] || []);
        return;
      }
      const cols = Object.keys(D), rows = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from('records').select('collection,id,data').in('collection', cols).range(from, from + 999);
        if (error) throw error; rows.push(...data); if (data.length < 1000) break;
      }
      const ok = clean(rows);
      Object.keys(D).forEach(k => D[k] = []); ok.forEach(r => D[r.collection].push(r.data));
      try { await SI.idb.put('icache:' + me.email, { at: Date.now(), me, rows: ok }); } catch (e) { }   // so the app opens without a signal next time
      S.cachedAt = null;
    },
    // no signal: the last download on this phone, with anything recorded since that is still waiting to upload
    async loadCached(email) {
      const c = await SI.idb.get('icache:' + email).catch(() => null); if (!c) return null;
      Object.keys(D).forEach(k => D[k] = []); clean(Array.isArray(c.rows) ? c.rows : []).forEach(r => D[r.collection].push(r.data));
      const waiting = await SI.idb.outAll().catch(() => []);
      waiting.filter(i => i.type === 'rec' && (!i.by || i.by === email) && Array.isArray(own(D, i.col))).sort((a, b) => a.k.localeCompare(b.k)).forEach(i => { const L = D[i.col], j = L.findIndex(x => x.id === i.id); if (j > -1) L[j] = i.data; else L.push(i.data); });
      S.cachedAt = c.at; return c.me;
    },
    // saves one record. LIVE: through the outbox, so it survives a lost connection
    async save(col, rec) {
      const L = D[col], i = L.findIndex(x => x.id === rec.id); if (i > -1) L[i] = rec; else L.push(rec);
      if (!LIVE) { let DB; try { DB = JSON.parse(localStorage.getItem(DEMO_KEY)) || {}; } catch (e) { DB = {}; } const M = DB[col] = DB[col] || [], j = M.findIndex(x => x.id === rec.id); if (j > -1) M[j] = rec; else M.push(rec); localStorage.setItem(DEMO_KEY, JSON.stringify(DB)); return; }
      await Out.add({ type: 'rec', col, id: rec.id, data: JSON.parse(JSON.stringify(rec)) });
    },
    // keeps a captured file and returns the path to record. LIVE: private storage (uploaded from the outbox)
    async file(path, blob) {
      if (!LIVE) { const k = path.replace(/[^\w.-]/g, '_'); await SI.idb.put(k, blob); return 'idb:' + k; }
      await Out.add({ type: 'file', path, blob, ctype: (blob.type || 'application/octet-stream').split(';')[0] }); return path;
    }
  };

  // ---------- outbox: uploads and saves in order, retries until they go through ----------
  const Out = {
    busy: false,
    // every waiting item belongs to the person who recorded it: only they can send it, and signing out never deletes it
    mine: it => !it.by || (me && it.by === me.email),
    async add(item) { item.k = Date.now() + '-' + Math.random().toString(36).slice(2, 7); item.tries = 0; item.by = (me && me.email) || ''; await SI.idb.outAdd(item); Out.kick(); },
    async count() { try { return (await SI.idb.outAll()).filter(Out.mine).length; } catch (e) { return 0; } },
    async kick() {
      if (!LIVE) return; if (Out.busy) { Out.again = true; return; } Out.busy = true; Out.again = false; netShow();
      try {
        const L = (await SI.idb.outAll()).sort((a, b) => a.k.localeCompare(b.k));
        for (const it of L) {
          if (!navigator.onLine) break;
          if (!Out.mine(it)) continue;                      // someone else's recording: waits for them to sign in on this phone
          if (!it.by && me) { it.by = me.email; await SI.idb.outAdd(it); }   // from before items had an owner
          if (it.parked && !Out.force) continue;            // kept on the phone after repeated failures; retried on the next start
          let err = null;
          if (it.type === 'file') {
            if (!(it.blob instanceof Blob)) { it.parked = 'The recording is missing on this phone'; await SI.idb.outAdd(it); continue; }
            // never overwrite: if an earlier try reached storage but its reply was lost, "already exists" means it is there
            const { error } = await sb.storage.from('site-evidence').upload(it.path, it.blob, { contentType: it.ctype, upsert: false });
            err = error && !(String(error.statusCode || error.status || '') === '409' || /already exists|duplicate/i.test(error.message || '')) ? error : null;
          }
          else if (it.type === 'rec') { const { error } = await sb.from('records').upsert({ collection: it.col, id: it.id, data: it.data }, { onConflict: 'collection,id' }); err = error; }
          else if (it.type === 'call') { const { error } = await sb.functions.invoke(it.fn, { body: it.body }); err = error && !/non-2xx/.test(error.message || '') ? error : null; }
          if (err) { console.warn('outbox', err); if (/row-level|permission|not allowed|mime|size|large/i.test(err.message || '') || ++it.tries > 8) { toast('Could not upload yet: ' + err.message + '. It stays on this phone.'); it.parked = err.message || 'failed'; it.tries = 0; await SI.idb.outAdd(it); continue; } await SI.idb.outAdd(it); break; }
          await SI.idb.outDel(it.k);
        }
      } catch (e) { console.warn(e); }
      Out.busy = false; Out.force = false; netShow(); if (S.onOut) S.onOut(); if (Out.again && navigator.onLine) Out.kick();
    }
  };
  try { navigator.storage?.persist?.(); } catch (e) { }
  Out.force = true;   // on each start, try anything that was held back once more
  setInterval(() => Out.kick(), 15000); addEventListener('online', () => { Out.kick(); netShow(); }); addEventListener('offline', netShow);
  async function netShow() { const all = (await SI.idb.outAll().catch(() => [])).filter(Out.mine), n = all.length, p = all.filter(i => i.parked).length, el = $('inet'); if (!el) return; el.textContent = S.cachedAt ? `Offline copy from ${new Date(S.cachedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${n ? ' · ' + n + ' waiting' : ''}` : !navigator.onLine ? `Offline${n ? ' · ' + n + ' waiting' : ''}` : p ? `${p} not uploaded · kept on this phone` : n ? `Uploading ${n}…` : LIVE ? 'Saved' : 'Demo'; el.className = 'inet ' + (!navigator.onLine ? 'off' : n ? 'up' : ''); }

  // ---------- sign in (same Studio OS login) ----------
  const login = () => new Promise(resolve => {
    app().innerHTML = `<section class="ipad"><h1>Sign in</h1><p class="imuted">Use your Studio OS email and password.</p><form id="lf"><label>Email<input id="le" type="email" autocomplete="username" required></label><label>Password<input id="lp" type="password" autocomplete="current-password" required></label><button class="ibtn">Sign in</button><p id="ln" class="imuted" role="status"></p></form></section>`;
    $('lf').addEventListener('submit', async e => { e.preventDefault(); $('ln').textContent = 'Signing in…'; const { data, error } = await sb.auth.signInWithPassword({ email: $('le').value.trim(), password: $('lp').value }); if (error) { $('ln').textContent = error.message === 'Invalid login credentials' ? 'Email or password is wrong.' : error.message; return; } resolve(data.session); });
  });

  // ---------- screens ----------
  const room = id => D.sirooms.find(r => r.id === id), task = id => D.sitasks.find(t => t.id === id);
  const person = id => D.team.find(t => t.id === id);
  const CPs = () => S.insp.checkpoints || [];
  const nextCp = () => CPs().findIndex(c => !SI.cpDone(c) && !c.skipped);
  const list = () => {
    const mine = D.siinsp.filter(i => !LIVE ? true : i.inspector === me.team_id || ['Principal Architect', 'Studio Administrator', 'Senior Architect', 'Project Architect'].includes(HA.tier(me.role)));
    const open = mine.filter(i => !['Submitted', 'Analysing', 'Analysed', 'Reviewed'].includes(i.status)).sort((a, b) => a.date.localeCompare(b.date));
    const done = mine.filter(i => !open.includes(i)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    app().innerHTML = `<section class="ipad"><h1>Your inspections</h1>${!LIVE ? '<p class="idemo">Demo: this uses the demo workspace in this browser. Recordings stay on this device.</p>' : ''}
      ${open.length ? open.map(i => `<button class="icard" data-go="${esc(i.id)}"><b>${esc(i.projName)}</b><span>${fdate(i.date)} · ${(i.rooms || []).length} rooms · ${(i.checkpoints || []).length} checkpoints</span><span class="ist ${i.status === 'In progress' ? 'w' : ''}">${esc(i.status)}${!LIVE && i.inspector ? ' · ' + esc(person(i.inspector)?.name || '') : ''}</span></button>`).join('') : '<p class="imuted">No inspections assigned to you right now.</p>'}
      ${done.length ? `<h2>Recently submitted</h2>${done.map(i => `<div class="icard dim"><b>${esc(i.projName)}</b><span>${fdate(i.date)} · ${SI.completeness(i)}% evidence · ${esc(i.status)}</span></div>`).join('')}` : ''}
      ${LIVE ? '<button class="ilink" id="iout">Sign out</button>' : ''}</section>`;
    app().querySelectorAll('[data-go]').forEach(b => b.onclick = () => openInsp(b.dataset.go));
    $('iout') && ($('iout').onclick = async () => {
      const waiting = await Out.count();
      if (waiting && !confirm(`${waiting} recording${waiting > 1 ? 's have' : ' has'} not uploaded yet. They stay on this phone, kept for your account only, and upload the next time you sign in. Sign out?`)) return;
      // the copy of the inspections and the diagnostics go; waiting recordings stay (they belong to this account)
      try { await SI.idb.del('icache:' + me.email); } catch (e) { console.warn('cache not cleared', e); }
      try { localStorage.removeItem('ha-diag'); } catch (e) { }
      const { error } = await sb.auth.signOut().catch(e => ({ error: e }));
      if (error) await sb.auth.signOut({ scope: 'local' }).catch(() => { });   // offline: still sign out on this phone
      location.reload();
    });
  };
  const openInsp = id => { S.insp = D.siinsp.find(i => i.id === id); if (!S.insp) { toast('That inspection is not assigned to you'); return list(); } history.replaceState(null, '', '#i=' + id); brief(); };

  const brief = () => {
    const i = S.insp, C = CPs(), done = C.filter(SI.cpDone).length;
    const prev = D.sifind.filter(f => f.pid === i.pid && SI.openFinding(f) && (i.rooms || []).includes(f.room)).slice(0, 6);
    const floors = [...new Set((i.rooms || []).map(r => room(r)?.floor || ''))].filter(Boolean);
    app().innerHTML = `<section class="ipad"><button class="iback" id="bk">← All inspections</button><p class="ieye">Today's inspection</p><h1>${esc(i.projName)}</h1><p class="imuted">${esc(i.projSite || '')}</p>
      <dl class="ifacts"><div><dt>Date</dt><dd>${fdate(i.date)}</dd></div><div><dt>Inspector</dt><dd>${esc(person(i.inspector)?.name || 'You')}</dd></div><div><dt>Floors</dt><dd>${esc(floors.join(', ') || '—')}</dd></div><div><dt>Takes about</dt><dd>${SI.estMinutes(C)} minutes</dd></div></dl>
      <h2>Rooms to inspect</h2><ul class="ilist">${(i.rooms || []).map(r => `<li>${esc(room(r)?.name || 'Room')}<span>${C.filter(c => c.room === r).length} checkpoints</span></li>`).join('')}${C.some(c => !c.room) ? `<li>Materials on site<span>${C.filter(c => !c.room).length} checkpoint</span></li>` : ''}</ul>
      <p class="iprog"><b>${done}/${C.length}</b> checkpoints captured</p>
      ${prev.length ? `<h2>Issues from last time</h2><ul class="ilist">${prev.map(f => `<li>${esc(room(f.room)?.name || '')}: ${esc(task(f.task)?.name || '')}<span>${esc(f.obs)}</span></li>`).join('')}</ul>` : ''}
      ${i.notes ? `<p class="inote"><b>Note from the studio:</b> ${esc(i.notes)}</p>` : ''}
      <div class="ifoot"><button class="ibtn" id="go">${done ? 'Continue inspection' : 'Start inspection'}</button>${done || C.some(c => c.skipped) ? '<button class="ibtn g" id="sm">Review and submit</button>' : ''}</div></section>`;
    $('bk').onclick = () => { history.replaceState(null, '', '#'); list(); };
    $('go').onclick = async () => { if (i.status === 'Scheduled') { i.status = 'In progress'; i.started = stamp(); await Store.save('siinsp', i); } try { S.lock = await navigator.wakeLock?.request('screen'); } catch (e) { } step(); };
    $('sm') && ($('sm').onclick = summary);
  };

  // where to go next, then what to record there
  const step = () => {
    const k = nextCp(); if (k < 0) return summary();
    S.cp = k; const c = CPs()[k];
    if (c.room && !S.inRoom[c.room]) return navigate(c);
    checkpoint(c);
  };
  const plan = cur => {
    const R = (S.insp.rooms || []).map(room).filter(Boolean), floors = [...new Set(R.map(r => r.floor || 'Site'))];
    return floors.map(fl => `<div class="iplan">${floors.length > 1 ? `<h3>${esc(fl)}</h3>` : ''}<div>${R.filter(r => (r.floor || 'Site') === fl).map(r => { const C = CPs().filter(c => c.room === r.id), d = C.length && C.every(c => SI.cpDone(c) || c.skipped); return `<span class="${r.id === cur ? 'cur' : d ? 'done' : ''}">${d ? '✓ ' : ''}${esc(r.name)}</span>`; }).join('')}</div></div>`).join('');
  };
  const navigate = c => {
    const r = room(c.room);
    app().innerHTML = `<section class="ipad"><button class="iback" id="bk">← Overview</button>${progress()}<p class="ieye">Next room</p><h1>Go to the ${esc(r.name.toLowerCase())}</h1><p class="imuted">${esc(r.floor || '')}${r.zone ? ' · ' + esc(r.zone) : ''}</p>${plan(r.id)}<p class="imuted">Walk to the room shown in dark. Confirm when you are standing at its entrance.</p><div class="ifoot"><button class="ibtn" id="here">I'm in the ${esc(r.name.toLowerCase())}</button><button class="ibtn g" id="skipr">I can't get into this room</button></div></section>`;
    $('bk').onclick = brief;
    $('here').onclick = () => { S.inRoom[c.room] = stamp(); S.insp.roomTimes = Object.assign({}, S.insp.roomTimes, { [c.room]: S.inRoom[c.room] }); Store.save('siinsp', S.insp); checkpoint(c); };
    $('skipr').onclick = () => skipReason(async reason => { CPs().filter(x => x.room === c.room && !SI.cpDone(x)).forEach(x => x.skipped = reason); await Store.save('siinsp', S.insp); step(); });
  };
  const buzz = ms => { try { navigator.vibrate?.(ms || 12); } catch (e) { } };
  const progress = () => { const C = CPs(), d = C.filter(c => SI.cpDone(c) || c.skipped).length; return `<div class="ipbar" role="progressbar" aria-valuemin="0" aria-valuemax="${C.length}" aria-valuenow="${d}" aria-label="Checkpoints done"><i style="width:${C.length ? d / C.length * 100 : 0}%"></i></div>`; };
  const GUIDE = { pan: 'Turn slowly, left to right', up: 'Point the camera up', down: 'Point the camera at the floor', close: 'Move close to each point' };
  const checkpoint = c => {
    const C = CPs(), k = C.indexOf(c), T = (c.tasks || []).map(task).filter(Boolean);
    app().innerHTML = `<section class="ipad"><button class="iback" id="bk">← Overview</button>${progress()}<p class="ieye">Checkpoint ${k + 1} of ${C.length}${c.room ? ' · ' + esc(room(c.room)?.name || '') : ''}</p><h1>${esc(c.title)}</h1><p class="iinstr">${esc(c.instr)}</p>
      ${(c.ev || []).length && c.kind === 'photo' ? `<div class="ishots">${c.ev.map((id, n) => `<span><img data-ev="${esc(id)}" alt="Photo ${esc(n + 1)}"><button data-rm="${esc(id)}" aria-label="Remove photo ${esc(n + 1)}">×</button></span>`).join('')}</div>` : ''}
      <dl class="ifacts"><div><dt>Record</dt><dd>${c.kind === 'video' ? `A video of ${c.minS}–${c.maxS} seconds` : `${c.photos || 1} photo${(c.photos || 1) > 1 ? 's' : ''}`}</dd></div><div><dt>How</dt><dd>${esc(own(GUIDE, c.guide) || 'Hold steady')}</dd></div>${(c.ev || []).length ? `<div><dt>Captured</dt><dd>${c.ev.length}${c.kind === 'photo' ? ' of ' + (c.photos || 1) : ''}</dd></div>` : ''}</dl>
      ${T.length ? `<details class="iwhy"><summary>What the studio is checking</summary><ul>${T.map(t => `<li>${esc(t.name)}${t.criteria ? `: <span>${esc(t.criteria)}</span>` : ''}</li>`).join('')}</ul></details>` : ''}
      ${(c.rejected || []).length ? `<p class="iwarn">Last attempt was not accepted: ${esc(c.rejected[c.rejected.length - 1].reasons.join(' '))}</p>` : ''}
      <div class="ifoot"><button class="ibtn" id="cam">Open camera</button><button class="ibtn g" id="skip">I can't capture this</button></div></section>`;
    // a picture comes only from this phone (blob:) or from the studio's own storage over HTTPS; anything else is left blank
    const okSrc = u => typeof u === 'string' && (u.startsWith('blob:') || (u.startsWith('https://') && CFG.supabaseUrl && u.startsWith(String(CFG.supabaseUrl).replace(/\/$/, '') + '/'))) ? u : '';
    app().querySelectorAll('img[data-ev]').forEach(async im => {
      try {
        const e = D.sievid.find(x => x.id === im.dataset.ev); if (!e || typeof e.path !== 'string') return;
        let u = '';
        if (e.path.startsWith('idb:')) { const b = await SI.idb.get(e.path.slice(4)); if (b instanceof Blob) u = URL.createObjectURL(b); }
        else if (LIVE && navigator.onLine) u = (await sb.storage.from('site-evidence').createSignedUrl(e.path, 600)).data?.signedUrl || '';
        if (okSrc(u)) im.src = u;
      } catch (err) { console.warn('evidence preview', err); }
    });
    app().querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { const e = D.sievid.find(x => x.id === b.dataset.rm); c.ev = c.ev.filter(x => x !== b.dataset.rm); c.done = SI.cpDone(c); if (e) { e.discarded = true; await Store.save('sievid', e); } await Store.save('siinsp', S.insp); buzz(); toast('Photo removed'); checkpoint(c); });
    $('bk').onclick = brief; $('cam').onclick = () => camera(c); $('skip').onclick = () => skipReason(async reason => { c.skipped = reason; await Store.save('siinsp', S.insp); step(); });
  };
  const skipReason = done => {
    const o = ['Room is locked', 'Not safe to enter', 'Work has not started here', 'Area is blocked by material', 'Other'];
    app().insertAdjacentHTML('beforeend', `<div class="isheet" id="sh"><div><h2>Why can't you capture this?</h2>${o.map(x => `<button class="ibtn g" data-r="${esc(x)}">${esc(x)}</button>`).join('')}<input id="sho" placeholder="Other reason" hidden><button class="ilink" id="shx">Cancel</button></div></div>`);
    $('sh').onclick = e => { const b = e.target.closest('[data-r]'); if (b) { if (b.dataset.r === 'Other') { const i = $('sho'); if (i.hidden) { i.hidden = false; i.focus(); return; } if (!i.value.trim()) return; $('sh').remove(); return done(i.value.trim()); } $('sh').remove(); done(b.dataset.r); } if (e.target.id === 'shx') $('sh').remove(); };
  };

  // ---------- camera ----------
  const pickType = () => ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(t => window.MediaRecorder?.isTypeSupported?.(t)) || '';
  const camera = async c => {
    if (!navigator.mediaDevices?.getUserMedia) return fileFallback(c);
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }); }
    catch (e) { toast(e.name === 'NotAllowedError' ? 'Camera permission was refused. Allow the camera for this site in your browser settings.' : 'Camera not available: ' + e.message); return fileFallback(c); }
    const isVid = c.kind === 'video' && window.MediaRecorder;
    const need = c.kind === 'photo' ? (c.photos || 1) : 1, have = (c.ev || []).length;
    document.body.classList.add('incam');
    app().innerHTML = `<section class="icam"><video id="cv" autoplay playsinline muted></video><div class="iguide g-${c.guide || 'pan'}" aria-hidden="true"></div>
      <div class="itop"><b>${esc(c.title)}</b><span>${esc(own(GUIDE, c.guide) || '')}</span></div><div class="irec" id="rec" hidden aria-live="polite"><i></i><span id="recs">0:00</span></div>
      <div class="ihint" id="hint" aria-live="polite">Point the camera at the area</div>
      <div class="ibot">${isVid ? `<div class="itime"><i id="tbar"></i><span class="tmin" style="left:${c.minS / c.maxS * 100}%"></span></div><span id="tlbl">0 s · aim for ${c.minS}–${c.maxS} s</span>` : `<span id="tlbl">${have} of ${need} photos</span>`}
      <div class="irow"><button class="ibtn g s" id="cx">Cancel</button><button class="ishut ${isVid ? 'rec' : ''}" id="sh" aria-label="${esc(isVid ? 'Start recording' : 'Take photo')}"></button><button class="ibtn g s" id="cdone" ${c.kind === 'photo' && have >= need ? '' : 'hidden'}>Done</button></div><span class="ishl" id="shl">${isVid ? 'Tap to start recording' : 'Tap to take a photo'}</span></div></section>`;
    const v = $('cv'); v.srcObject = stream; await v.play().catch(() => { });
    const sm = document.createElement('canvas'); sm.width = 160; sm.height = 90; const sx = sm.getContext('2d', { willReadFrequently: true });
    let prev = null, last = null; const stats = [];
    const sample = () => { if (!v.videoWidth) return null; sx.drawImage(v, 0, 0, 160, 90); const s = SI.frameStats(sx, 160, 90, prev); prev = s.g; last = s; const [t, cls] = SI.liveHint(s); const h = $('hint'); if (h) { h.textContent = t; h.className = 'ihint ' + cls; } return s; };
    const live = setInterval(() => { const s = sample(); if (s && rec) stats.push({ lum: s.lum, sharp: s.sharp, motion: s.motion }); }, 400);
    const big = document.createElement('canvas');
    const grab = (w) => new Promise(ok => { const vw = v.videoWidth || 1280, vh = v.videoHeight || 720, sc = Math.min(1, w / Math.max(vw, vh)); big.width = Math.round(vw * sc); big.height = Math.round(vh * sc); big.getContext('2d').drawImage(v, 0, 0, big.width, big.height); big.toBlob(ok, 'image/jpeg', 0.85); });
    const stop = () => { clearInterval(live); clearInterval(tick); clearInterval(fr); stream.getTracks().forEach(t => t.stop()); document.body.classList.remove('incam'); };
    let rec = null, chunks = [], t0 = 0, tick = null, fr = null; const frames = [];
    $('cx').onclick = () => { if (rec) { rec.onstop = null; rec.stop(); } stop(); checkpoint(c); };
    $('cdone').onclick = () => { stop(); step(); };
    if (!isVid) {
      $('sh').onclick = async () => {
        const s = sample() || last || { lum: 128, sharp: 999, motion: 0 }; const blob = await grab(2048);
        $('sh').disabled = true; v.classList.add('flash'); setTimeout(() => v.classList.remove('flash'), 150);
        const q = SI.verdict(c, [{ lum: s.lum, sharp: s.sharp, motion: s.motion }], 0);
        if (!q.ok) { c.rejected = (c.rejected || []).concat([{ at: stamp(), reasons: q.reasons }]); await Store.save('siinsp', S.insp); $('hint').textContent = q.reasons.join(' ') + ' Take it again.'; $('hint').className = 'ihint bad'; $('sh').disabled = false; return; }
        if (!(await keep(c, 'photo', blob, [], 0, q))) { $('sh').disabled = false; return; }
        const n = c.ev.length; buzz(); $('tlbl').textContent = `${n} of ${need} photos`; $('sh').disabled = false;
        if (n >= need) { $('cdone').hidden = false; $('hint').textContent = 'Required photos captured. Take more if useful, or tap Done.'; $('hint').className = 'ihint ok'; }
      };
      return;
    }
    $('sh').onclick = () => {
      if (rec) { rec.stop(); return; }
      const type = pickType(); try { rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 2500000 } : undefined); } catch (e) { rec = new MediaRecorder(stream); }
      chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
      rec.onstop = async () => {
        buzz(20); const dur = (Date.now() - t0) / 1000; frames.push({ blob: await grab(1024), t: +dur.toFixed(1) }); stop();
        const blob = new Blob(chunks, { type: (rec.mimeType || type || 'video/webm').split(';')[0] });
        review(c, blob, frames, stats, dur);
      };
      rec.start(1000); t0 = Date.now(); buzz(20); $('sh').classList.add('on'); $('sh').setAttribute('aria-label', 'Stop recording'); $('cx').disabled = true; $('rec').hidden = false; $('shl').textContent = `Keep recording · at least ${c.minS} s`;
      tick = setInterval(() => { const s = (Date.now() - t0) / 1000, ok = s >= c.minS; $('tbar').style.width = Math.min(100, s / c.maxS * 100) + '%'; $('recs').textContent = Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); $('tlbl').textContent = `${Math.floor(s)} s of ${c.minS}–${c.maxS} s`; if (ok && !$('sh').classList.contains('enough')) { $('sh').classList.add('enough'); $('shl').textContent = 'Enough recorded · tap to stop'; buzz(); } if (s >= c.maxS) rec.state === 'recording' && rec.stop(); }, 200);
      const snap = async () => frames.push({ blob: await grab(1024), t: +((Date.now() - t0) / 1000).toFixed(1) });
      setTimeout(snap, 600); fr = setInterval(snap, Math.max(1500, c.maxS * 1000 / 6));
    };
  };
  // after a recording: show what was captured and whether it is good enough
  const review = (c, blob, frames, stats, dur) => {
    const q = SI.verdict(c, stats, dur), urls = frames.map(f => URL.createObjectURL(f.blob));
    app().innerHTML = `<section class="ipad"><p class="ieye">${esc(c.title)}</p><h1>${q.ok ? 'Recording accepted' : 'Please record again'}</h1>
      <div class="ifr">${urls.slice(0, 6).map((u, k) => `<img src="${esc(u)}" alt="Frame at ${esc(frames[k].t)} s">`).join('')}</div>
      <p class="imuted">${Math.round(dur)} seconds · light ${q.lum} · sharpness ${q.sharp}</p>
      ${q.ok ? '<p class="iok">Required evidence captured successfully.</p>' : `<ul class="iwarn">${q.reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>`}
      <div class="ifoot">${q.ok ? '<button class="ibtn" id="use">Use this and continue</button><button class="ibtn g" id="again">Record again</button>' : '<button class="ibtn" id="again">Record again</button><button class="ibtn g" id="skip">I can\'t get a better recording</button>'}</div></section>`;
    $('again').onclick = async () => { if (!q.ok) { c.rejected = (c.rejected || []).concat([{ at: stamp(), reasons: q.reasons }]); await Store.save('siinsp', S.insp); } camera(c); };
    $('use') && ($('use').onclick = async () => { $('use').disabled = true; $('use').textContent = 'Saving…'; if (!(await keep(c, 'video', blob, frames, dur, q))) return checkpoint(c); toast('Saved'); step(); });
    $('skip') && ($('skip').onclick = () => { c.rejected = (c.rejected || []).concat([{ at: stamp(), reasons: q.reasons }]); skipReason(async r => { c.skipped = 'Could not record well enough: ' + r; await Store.save('siinsp', S.insp); step(); }); });
  };
  // stores the file(s), the evidence record and the checkpoint progress
  const keep = async (...a) => {
    try { await keep1(...a); return true; }
    catch (e) {
      const full = e && (e.name === 'QuotaExceededError' || /quota|storage|space/i.test(e.message || ''));
      toast(full ? 'This phone is out of storage space, so the recording was not kept. Free some space (or upload what is waiting), then record again.' : 'Could not keep the recording: ' + (e.message || e) + '. Please record again.');
      return false;
    }
  };
  const keep1 = async (c, kind, blob, frames, dur, q) => {
    const i = S.insp, id = uid('ev'), ext = (blob.type.split('/')[1] || 'bin').replace('quicktime', 'mov').replace('jpeg', 'jpg'), base = `${i.pid}/${i.id}/${id}`;
    const path = await Store.file(`${base}.${ext}`, blob), F = [];
    for (let k = 0; k < frames.length; k++) F.push({ path: await Store.file(`${base}-f${k}.jpg`, frames[k].blob), t: frames[k].t });
    const e = { id, pid: i.pid, insp: i.id, cp: c.id, room: c.room, kind, path, frames: F, dur: +(dur || 0).toFixed(1), q: { ok: q.ok, reasons: q.reasons, lum: q.lum, sharp: q.sharp, dark: q.dark, blur: q.blur, shake: q.shake }, at: stamp(), by: i.inspector, size: blob.size, mime: blob.type };
    await Store.save('sievid', e);
    c.ev = (c.ev || []).concat([id]); c.done = SI.cpDone(c); c.skipped = '';
    await Store.save('siinsp', i);
  };
  // phones without live camera access in the browser: use the system camera
  const fileFallback = c => {
    app().innerHTML = `<section class="ipad"><p class="ieye">${esc(c.title)}</p><h1>Use your camera app</h1><p class="iinstr">${esc(c.instr)}</p><label class="ibtn" style="display:block;text-align:center">${c.kind === 'video' ? 'Record video' : 'Take photo'}<input type="file" id="ff" accept="${c.kind === 'video' ? 'video/*' : 'image/*'}" capture="environment" hidden></label><button class="ilink" id="bk">Back</button></section>`;
    $('bk').onclick = () => checkpoint(c);
    $('ff').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      app().innerHTML = '<section class="ipad"><p class="imuted">Checking the recording…</p></section>';
      const { frames, stats, dur } = c.kind === 'video' ? await framesFromFile(f, c) : await statsFromImage(f);
      if (c.kind === 'video') return review(c, f, frames, stats, dur);
      const q = SI.verdict(c, stats, 0); if (!q.ok) { toast(q.reasons.join(' ')); c.rejected = (c.rejected || []).concat([{ at: stamp(), reasons: q.reasons }]); return checkpoint(c); }
      if (!(await keep(c, 'photo', f, [], 0, q))) return checkpoint(c); toast('Saved'); SI.cpDone(c) ? step() : checkpoint(c);
    };
  };
  const statsFromImage = f => new Promise(ok => { const im = new Image(); im.onload = () => { const cv = document.createElement('canvas'); cv.width = 160; cv.height = 90; const x = cv.getContext('2d'); x.drawImage(im, 0, 0, 160, 90); const s = SI.frameStats(x, 160, 90); ok({ frames: [], stats: [{ lum: s.lum, sharp: s.sharp, motion: 0 }], dur: 0 }); }; im.onerror = () => ok({ frames: [], stats: [], dur: 0 }); im.src = URL.createObjectURL(f); });
  const framesFromFile = (f, c) => new Promise(ok => {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(f);
    v.onloadedmetadata = async () => {
      const dur = isFinite(v.duration) ? v.duration : 0, n = Math.max(3, Math.min(8, Math.round(dur / 2))), frames = [], stats = [];
      const cv = document.createElement('canvas'), sm = document.createElement('canvas'); sm.width = 160; sm.height = 90; const sx = sm.getContext('2d', { willReadFrequently: true }); let prev = null;
      for (let k = 0; k < n; k++) {
        const t = dur ? dur * (k + 0.5) / n : 0; await new Promise(r => { v.onseeked = r; v.currentTime = t; setTimeout(r, 1500); });
        const sc = Math.min(1, 1024 / Math.max(v.videoWidth, v.videoHeight)); cv.width = v.videoWidth * sc; cv.height = v.videoHeight * sc; cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
        frames.push({ blob: await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85)), t: +t.toFixed(1) });
        sx.drawImage(v, 0, 0, 160, 90); const s = SI.frameStats(sx, 160, 90, prev); prev = s.g; stats.push({ lum: s.lum, sharp: s.sharp, motion: 0 });
      }
      ok({ frames, stats, dur });
    };
    v.onerror = () => ok({ frames: [], stats: [], dur: 0 });
  });

  // ---------- summary and submit ----------
  const summary = async () => {
    const i = S.insp, C = CPs(), done = C.filter(SI.cpDone), miss = C.filter(c => !SI.cpDone(c) && !c.skipped), sk = C.filter(c => c.skipped), rej = C.reduce((a, c) => a + (c.rejected || []).length, 0);
    const pend = await Out.count();
    app().innerHTML = `<section class="ipad"><button class="iback" id="bk">← Overview</button><p class="ieye">${esc(i.projName)}</p><h1>Check before you submit</h1>
      <div class="imeter"><i style="width:${SI.completeness(i)}%"></i></div><p class="iprog"><b>${SI.completeness(i)}%</b> evidence complete · ${done.length} of ${C.length} checkpoints</p>
      ${miss.length ? `<h2>Still missing</h2><ul class="ilist">${miss.map(c => `<li><button class="ilink" data-cp="${esc(C.indexOf(c))}">${esc(c.title)}</button><span>${c.kind === 'photo' ? `${(c.ev || []).length} of ${c.photos} photos` : 'No accepted video yet'}</span></li>`).join('')}</ul>` : ''}
      ${sk.length ? `<h2>Could not capture</h2><ul class="ilist">${sk.map(c => `<li>${esc(c.title)}<span>${esc(c.skipped)}</span></li>`).join('')}</ul>` : ''}
      ${rej ? `<p class="imuted">${rej} recording${rej > 1 ? 's were' : ' was'} rejected for quality and retaken.</p>` : ''}
      <h2>Captured</h2><ul class="ilist">${done.map(c => `<li>✓ ${esc(c.title)}<span>${(c.ev || []).length} item${(c.ev || []).length > 1 ? 's' : ''}</span></li>`).join('') || '<li>Nothing yet</li>'}</ul>
      ${pend ? `<p class="iwarn">${pend} item${pend > 1 ? 's are' : ' is'} still uploading. You can submit now; they'll finish uploading when there's signal. Keep this page open until “Saved” shows at the top.</p>` : ''}
      <div class="ifoot"><button class="ibtn" id="sub" ${done.length ? '' : 'disabled'}>Submit inspection</button>${miss.length ? '<button class="ibtn g" id="cont">Capture the missing ones</button>' : ''}</div></section>`;
    $('bk').onclick = brief; $('cont') && ($('cont').onclick = step);
    app().querySelectorAll('[data-cp]').forEach(b => b.onclick = () => { const c = C[+b.dataset.cp]; c.skipped = ''; c.room && !S.inRoom[c.room] ? navigate(c) : checkpoint(c); });
    $('sub').onclick = async () => {
      $('sub').disabled = true; $('sub').textContent = 'Submitting…';
      miss.forEach(c => { if (!c.skipped) c.skipped = 'Not captured'; });
      i.status = 'Submitted'; i.submitted = stamp(); i.completeness = SI.completeness(i);
      await Store.save('siinsp', i);
      if (LIVE) await Out.add({ type: 'call', fn: 'site-analyze', body: { kind: 'inspection', id: i.id } });
      try { S.lock?.release(); } catch (e) { }
      submitted();
    };
    S.onOut = () => { if (document.querySelector('#sub') && !document.querySelector('#sub').disabled) summary(); };
  };
  const submitted = async () => {
    const n = await Out.count();
    const wait = LIVE && n;
    app().innerHTML = `<section class="ipad"><h1 id="subh">${wait ? 'Saved on this phone' : 'Inspection submitted'}</h1><p id="subp">${wait ? 'It is sent to the studio as soon as there is signal. Nothing is lost if the app closes: open it again with signal and it carries on.' : LIVE ? 'The studio has it. The AI compares your recordings with the drawings and the work plan, and an architect reviews every finding.' : 'Demo: open Studio OS on this device to see it under the project → Site Intelligence → Inspections.'}</p>${n ? `<p class="iwarn" id="upl">${n} item${n > 1 ? 's' : ''} still uploading. Keep this page open with signal until it says everything is uploaded.</p>` : '<p class="iok">Everything is uploaded.</p>'}<div class="ifoot"><button class="ibtn g" id="home">Back to my inspections</button></div></section>`;
    $('home').onclick = () => { history.replaceState(null, '', '#'); list(); };
    S.onOut = async () => { const m = await Out.count(), el = $('upl'); if (el) { if (m) el.textContent = `${m} still uploading…`; else { el.outerHTML = '<p class="iok">Everything is uploaded.</p>'; const h = $('subh'); if (h && h.textContent !== 'Inspection submitted') { h.textContent = 'Inspection submitted'; $('subp').textContent = 'The studio has it. The AI compares your recordings with the drawings and the work plan, and an architect reviews every finding.'; } } } };
  };

  // ---------- start ----------
  async function start() {
    try {
      if (!LIVE) await load('data.js'); await load('site-data.js'); SI = HA.SI;
      if (!LIVE) { await load('data-extra.js'); await Store.load(); me = { role: 'Principal Architect' }; }
      else {
        if (!window.supabase) await load('vendor/supabase-2.119.2.js');   // pinned copy served from this site
        sb = HA.sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true }, global: { fetch: (a, b) => HA.netFetch(a, b) }, db: { retry: false } });
        let { data: { session } } = await sb.auth.getSession(); if (!session) session = await login();
        const email = (session.user.email || '').toLowerCase();
        let { data: m, error: mErr } = await sb.from('members').select('*').eq('email', email).maybeSingle();
        if (mErr) {   // no signal (not "not on the team"): open with what this phone saw last
          const cm = await Store.loadCached(email);
          if (!cm) throw new Error('No signal, and this phone has not opened the inspector app before. Connect once to download your inspections.');
          me = cm; netShow(); const h = location.hash.match(/i=([\w-]+)/); h ? openInsp(h[1]) : list();
          addEventListener('online', async () => { try { await Store.load(); Out.kick(); netShow(); if (!S.insp) list(); } catch (e) { console.warn('reload after reconnect failed', e); netShow(); } }, { once: true });
          addEventListener('hashchange', () => { const h2 = location.hash.match(/i=([\w-]+)/); if (h2 && h2[1] !== S.insp?.id) openInsp(h2[1]); });
          return;
        }
        if (!m || m.active === false) { app().innerHTML = `<section class="ipad"><h1>Not on the team list</h1><p>${esc(session.user.email)} isn't set up in Studio OS yet. Ask the studio to add you.</p><button class="ibtn g" id="o">Sign out</button></section>`; $('o').onclick = async () => { await sb.auth.signOut(); location.reload(); }; return; }
        me = m; app().innerHTML = '<section class="ipad"><p class="imuted">Loading your inspections…</p></section>';
        await Store.load(); Out.kick();
      }
      netShow();
      if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => { });
      const m = location.hash.match(/i=([\w-]+)/); m ? openInsp(m[1]) : list();
      addEventListener('hashchange', () => { const h = location.hash.match(/i=([\w-]+)/); if (h && h[1] !== S.insp?.id) openInsp(h[1]); });
    } catch (e) { console.error(e); recover('load', e && e.message || e); app().innerHTML = `<section class="ipad"><h1>Couldn't load</h1><p>The inspections couldn't be opened right now.</p><p class="imuted">Check the signal and try again. Anything already recorded is kept on this phone.</p><button class="ibtn" data-reload>Try again</button></section>`; }
  }
  start();
})();
