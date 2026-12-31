// Studio OS loader and live sync.
// DEMO mode (no Supabase config): loads the app with sample data saved in this browser.
// LIVE mode: signs the person in, loads the studio's records from Supabase, keeps them in sync
// (debounced upserts and deletes on every save, realtime updates from other people).
(function () {
  const CFG = window.HA_CONFIG || {};
  const LIVE = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
  const HA = (window.HA = window.HA || {});
  HA.mode = LIVE ? 'live' : 'demo';

  const BASE = ['data.js', 'site-data.js', 'data-extra.js', 'photos.js', 'shapes.js', 'records.js', 'net.js'];
  const APP = ['core.js', 'views1.js', 'views2.js', 'views3.js', 'views4.js', 'practice.js', 'importer.js', 'import-ui.js', 'practice2.js', 'meeting.js', 'consult-data.js', 'consultants.js', 'stamp.js', 'chatlink.js', 'housekeeping.js', 'ui.js', 'boot.js', 'theme.js', 'photo-ui.js', 'assistant.js', 'site.js', 'app.js', 'live-ui.js'];
  const SB_CDN = 'vendor/supabase-2.119.2.js';   // pinned and served from this site (checked against the npm registry's sha512), not a floating CDN version
  const META = ['resolved', 'assigned', 'settings'];   // non-array values shared by the studio
  const LOCAL = ['read'];                              // per-person values kept in this browser
  // a record the app does not know (made-up collection, reserved name, unsafe id) is left out instead of crashing every device
  const SAFE_ID = /^[A-Za-z0-9_.:=+\/@-]{1,200}$/;
  let KNOWN = null;
  const known = (c, id) => {
    if (!KNOWN) { const sk = HA.seed(); KNOWN = new Set(Object.keys(sk).filter(k => Array.isArray(sk[k]) && !LOCAL.includes(k)).concat(HA.EXTRA_COLS || [], ['meta', 'projfees'])); }
    if (!KNOWN.has(c) || !SAFE_ID.test(String(id)) || String(id) in Object.prototype) return false;   // e.g. "__proto__", "constructor"
    return c !== 'meta' || META.includes(String(id));
  };
  const shape = (c, id, data) => HA.recShape(c, id, data);   // records.js
  const TY = v => HA.recType(v);
  // a database row the app can use, or null when it must be left out (unknown, unsafe, corrupt, oversized)
  const intake = r => {
    if (!r || !r.collection || r.id == null || !known(r.collection, r.id)) return null;
    if (r.collection === 'meta') { const d = HA.recShape('meta', String(r.id), r.data); return d ? { ...r, id: String(r.id), data: d } : null; }
    let size = 0; try { size = JSON.stringify(r.data).length; } catch (e) { return null; }
    if (size > 1048576) return null;
    const d = shape(r.collection, r.id, r.data);
    return d ? { ...r, id: String(r.id), data: d } : null;
  };
  // project fees are stored apart from projects ("projfees"), so people without finance access never receive them
  const FIN = ['Principal Architect', 'Studio Administrator', 'Accounts Manager'];
  const finOK = () => FIN.includes(HA.tier(HA.member?.role));
  const pendingFee = {};
  const feeRow = {};   // the fee records as the server holds them, so other fields on them (such as an import's batch name) are kept

  const load = src => new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = src; s.async = false;
    s.onload = ok; s.onerror = () => no(new Error('Could not load ' + src));
    document.body.appendChild(s);
  });
  const loadAll = async list => { for (const s of list) await load(s); };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- sign-in screen ----------
  function gate(html) {
    let g = document.getElementById('gate');
    if (!g) { g = document.createElement('div'); g.id = 'gate'; document.body.appendChild(g); }
    const sp = document.getElementById('splash'); if (sp) sp.remove();
    g.innerHTML = `<figure class="gph"><img src="img/bv21.webp" srcset="img/bv21-s.webp 900w, img/bv21.webp 1800w" sizes="(max-width: 760px) 100vw, 55vw" alt="Brick Veil by Haarsha Architects"><figcaption>Brick Veil, HSR Layout · Photograph by Shamanth Patil</figcaption></figure><div class="gside"><div class="gbox"><div class="gmark">HAARSHA</div><div class="gsub">Studio OS</div>${html}</div><p class="gfoot">Haarsha Architects · Bengaluru</p></div>`;
    return g;
  }
  function message(text, isErr) {
    gate(`<p class="${isErr ? 'gerr' : 'gmsg'}">${esc(text)}</p><button class="gbtn" data-reload>Try again</button>`);
  }
  function loginScreen(sb) {
    return new Promise(resolve => {
      const g = gate(`
        <form id="gform" autocomplete="on">
          <label>Email<input id="gmail" type="email" required autocomplete="username" inputmode="email"></label>
          <label>Password<span class="gpw"><input id="gpass" type="password" autocomplete="current-password"><button type="button" id="gshow" aria-label="Show password" aria-pressed="false">Show</button></span></label>
          <button class="gbtn" type="submit" id="gsub">Sign in</button>
          <div class="glinks"><button class="glink" type="button" id="gotp">Email me a sign-in link</button><button class="glink" type="button" id="gforgot">Forgot password?</button></div>
          <p class="gnote" id="gnote" role="status"></p>
        </form>`);
      g.querySelector('#gshow').addEventListener('click', e => { const p = g.querySelector('#gpass'), on = p.type === 'password'; p.type = on ? 'text' : 'password'; e.target.textContent = on ? 'Hide' : 'Show'; e.target.setAttribute('aria-pressed', on); });
      g.querySelector('#gforgot').addEventListener('click', async () => {
        const email = g.querySelector('#gmail').value.trim();
        if (!email) { note('Enter your email first, then tap Forgot password.'); g.querySelector('#gmail').focus(); return; }
        note('Sending…');
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
        note(error ? error.message : 'Check your email for a link to set a new password.');
      });
      const note = t => { g.querySelector('#gnote').textContent = t; };
      g.querySelector('#gform').addEventListener('submit', async e => {
        e.preventDefault();
        const email = g.querySelector('#gmail').value.trim(), password = g.querySelector('#gpass').value;
        if (!password) { note('Enter your password, or use the sign-in link.'); return; }
        note('Signing in…'); const sub = g.querySelector('#gsub'); sub.disabled = true;
        const { data, error } = await sb.auth.signInWithPassword({ email, password });
        sub.disabled = false;
        if (error) { note(error.message === 'Invalid login credentials' ? 'Email or password is wrong.' : (HA.isNetErr ? HA.isNetErr(error) : /fetch|network/i.test(error.message)) ? 'No connection. Check the internet and try again.' : error.message); return; }
        resolve(data.session);
      });
      g.querySelector('#gotp').addEventListener('click', async () => {
        const email = g.querySelector('#gmail').value.trim();
        if (!email) { note('Enter your email first.'); return; }
        note('Sending…');
        const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } });
        note(error ? error.message : 'Check your email and open the link on this device.');
      });
      sb.auth.onAuthStateChange((ev, session) => { if (ev === 'SIGNED_IN' && session) resolve(session); });
    });
  }

  function newPassword(sb) {
    return new Promise(resolve => {
      const g = gate(`<form id="nform"><p class="gmsg" style="margin-top:0">Choose a new password.</p><label>New password<input id="np1" type="password" autocomplete="new-password" minlength="8" required></label><label>Type it again<input id="np2" type="password" autocomplete="new-password" required></label><button class="gbtn" type="submit">Save password</button><p class="gnote" id="nnote" role="status"></p></form>`);
      g.querySelector('#nform').addEventListener('submit', async e => {
        e.preventDefault(); const a = g.querySelector('#np1').value, b = g.querySelector('#np2').value, n = t => g.querySelector('#nnote').textContent = t;
        if (a.length < 8) return n('Use at least 8 characters.'); if (a !== b) return n('The two passwords are different.');
        n('Saving…'); const { error } = await sb.auth.updateUser({ password: a });
        if (error) return n(error.message);
        try { sessionStorage.removeItem('ha-recovery'); } catch (x) { } history.replaceState(null, '', location.pathname); resolve();
      });
    });
  }

  // ---------- data ----------
  async function fetchRecords(sb) {
    const rows = []; const page = 1000;
    for (let from = 0; ; from += page) {
      const { data, error } = await sb.from('records').select('collection,id,data').order('collection').order('id').range(from, from + page - 1);
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error('Unexpected reply from the database');
      rows.push(...data);
      if (data.length < page) break;
    }
    const ok = [];
    rows.forEach(r => { const x = intake(r); if (x) ok.push(x); else HA.diag?.('skipped a record', String(r && r.collection).slice(0, 20)); });
    return ok;
  }
  function buildDB(rows, member) {
    const sk = HA.seed();
    const DB = { v: 3, seq: 0, me: member.team_id, decisions: [] };
    Object.keys(sk).forEach(k => { if (Array.isArray(sk[k]) && !LOCAL.includes(k)) DB[k] = []; });
    (HA.EXTRA_COLS || []).forEach(k => { DB[k] = []; });
    DB.resolved = {}; DB.assigned = {}; DB.settings = sk.settings;
    const fees = {};
    rows.forEach(r => {
      if (!known(r.collection, r.id)) { HA.diag?.('ignored a record the app does not know', r.collection); return; }
      if (r.collection === 'meta') DB[r.id] = r.data;
      else if (r.collection === 'projfees') { fees[r.id] = r.data.fee; feeRow[r.id] = r.data; }
      else (DB[r.collection] = DB[r.collection] || []).push(r.collection === 'projects' ? { ...r.data } : r.data);   // a copy: the fee is added below, the server's version stays as it is
    });
    (DB.projects || []).forEach(p => { if (p.id in fees) p.fee = fees[p.id]; else if (!('fee' in p)) p.fee = 0; });
    if (!DB.templates.length) DB.templates = sk.templates;          // starter document templates
    if (!DB.team.some(t => t.id === member.team_id))                 // make sure the signed-in person exists
      DB.team.push({ id: member.team_id, name: member.name || member.email, role: member.role, email: member.email, color: '#7a6a55' });
    try { DB.read = JSON.parse(localStorage.getItem('ha-read-' + member.email) || '[]'); } catch (e) { DB.read = []; }
    return DB;
  }

  // ---------- sync engine ----------
  const K = (c, id) => c + '\u0001' + id;
  // ---------- combining two people's changes to the same record ----------
  // base = the version both started from, mine = this device, theirs = the database now.
  // Fields only one side changed take that side; lists of entries (payments, history, comments) keep both sides' additions;
  // a field both changed differently keeps this device's value and is reported (the other version stays in the audit log).
  const J = v => JSON.stringify(v);
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  function merge3(b, m, t, clash, path = '') {
    if (J(m) === J(t)) return m;
    if (J(m) === J(b)) return t;
    if (J(t) === J(b)) return m;
    if (Array.isArray(m) && Array.isArray(t)) return mergeList(Array.isArray(b) ? b : [], m, t, clash, path);
    if (isObj(m) && isObj(t)) {
      const base = isObj(b) ? b : {}, out = {};
      for (const k of new Set([...Object.keys(t), ...Object.keys(m)])) {
        const inM = k in m, inT = k in t, inB = k in base;
        if (!inM && inT) { if (inB && J(t[k]) === J(base[k])) continue; out[k] = t[k]; if (inB) clash.push(path + k); continue; }   // I removed it
        if (inM && !inT) { if (inB && J(m[k]) === J(base[k])) continue; out[k] = m[k]; continue; }                                 // they removed it
        out[k] = merge3(base[k], m[k], t[k], clash, path + k + '.');
      }
      return out;
    }
    clash.push(path.replace(/\.$/, '') || 'value');
    return m;
  }
  function mergeList(b, m, t, clash, path) {
    const byId = a => a.every(x => isObj(x) && x.id != null);
    if (byId(b) && byId(m) && byId(t)) {
      const B = new Map(b.map(x => [String(x.id), x])), M = new Map(m.map(x => [String(x.id), x])), T = new Map(t.map(x => [String(x.id), x])), out = [];
      for (const id of new Set([...T.keys(), ...M.keys()])) {
        const bx = B.get(id), mx = M.get(id), tx = T.get(id);
        if (!mx && tx) { if (bx && J(tx) === J(bx)) continue; out.push(tx); continue; }
        if (mx && !tx) { if (bx && J(mx) === J(bx)) continue; out.push(mx); continue; }
        out.push(bx ? merge3(bx, mx, tx, clash, path + id + '.') : J(mx) === J(tx) ? mx : merge3({}, mx, tx, clash, path + id + '.'));
      }
      return out;
    }
    const bs = new Set(b.map(J)), ms = new Set(m.map(J)), ts = new Set(t.map(J));
    const out = t.filter(x => !(bs.has(J(x)) && !ms.has(J(x))));
    m.forEach(x => { if (!bs.has(J(x)) && !ts.has(J(x))) out.push(x); });
    return out;
  }
  HA._merge3 = merge3;   // for tests
  function snapshot(DB) {
    const m = new Map();
    Object.keys(DB).forEach(c => {
      if (!Array.isArray(DB[c]) || LOCAL.includes(c)) return;
      DB[c].forEach(r => {
        if (!r || r.id == null) return;
        if (c === 'projects' && 'fee' in r) { const { fee, ...rest } = r; m.set(K(c, String(r.id)), JSON.stringify(rest)); if (finOK()) { const was = feeRow[r.id]; m.set(K('projfees', String(r.id)), JSON.stringify(was ? (was.fee === fee ? was : { ...was, fee }) : { id: r.id, fee })); } return; }
        m.set(K(c, String(r.id)), JSON.stringify(r));
      });
    });
    META.forEach(k => { if (DB[k] !== undefined) m.set(K('meta', k), JSON.stringify(DB[k])); });
    return m;
  }
  // ---------- unsent changes survive closing the app ----------
  const UNSENT = email => 'ha-unsent-' + email;
  function readUnsent(email) { try { return JSON.parse(localStorage.getItem(UNSENT(email)) || 'null'); } catch (e) { return null; } }
  // Re-applies changes that never reached the database to the freshly loaded rows.
  // Edits and new records are kept; a deletion is only repeated if nobody changed that record since.
  const mergedOnOpen = [];
  function applyUnsent(rows, email) {
    const u = readUnsent(email); if (!u) return 0;
    const idx = new Map(rows.map((r, i) => [K(r.collection, String(r.id)), i])); let n = 0;
    (u.up || []).forEach(x => { const k = K(x.c, x.id), i = idx.get(k);
      if (i != null && x.was !== undefined && J(rows[i].data) !== x.was) { const clash = []; rows[i] = { collection: x.c, id: x.id, data: merge3(JSON.parse(x.was), x.data, rows[i].data, clash), _unsent: 1 }; n++; if (clash.length) mergedOnOpen.push(x.c); return; }
      if (i != null) rows[i] = { collection: x.c, id: x.id, data: x.data, _unsent: 1 }; else { idx.set(k, rows.length); rows.push({ collection: x.c, id: x.id, data: x.data, _unsent: 1 }); } n++; });
    (u.del || []).forEach(x => { const i = idx.get(K(x.c, x.id)); if (i != null && JSON.stringify(rows[i].data) === x.was) { rows[i] = null; n++; } });
    for (let i = rows.length - 1; i >= 0; i--) if (!rows[i]) rows.splice(i, 1);
    return n;
  }
  // the last data this device saw, so the app can open without a connection. Cleared on sign-out.
  const CACHE = email => 'cache:' + email;
  let cacheT = null;
  function saveCache(member, rows) { clearTimeout(cacheT); cacheT = setTimeout(() => { Promise.resolve().then(() => HA.SI?.idb?.put(CACHE(member.email), { at: Date.now(), member, rows })).catch(e => HA.diag?.('cache', 'offline copy not saved: ' + (e && e.message || e))); }, 300); }
  async function readCache(email) { try { return await HA.SI?.idb?.get(CACHE(email)); } catch (e) { return null; } }
  function makeSync(sb, member, rows) {
    const last = new Map(rows.filter(r => known(r.collection, r.id)).map(r => [K(r.collection, String(r.id)), JSON.stringify(r.data)]));   // what the database holds (records the app shows)
    const keepUnsent = () => {
      try {
        const now = snapshot(HA.db()), up = [], del = [];
        now.forEach((v, k) => { if (last.get(k) !== v) { const [c, id] = k.split('\u0001'); up.push({ c, id, data: JSON.parse(v), was: last.get(k) }); } });
        last.forEach((v, k) => { if (!now.has(k)) { const [c, id] = k.split('\u0001'); del.push({ c, id, was: v }); } });
        if (up.length || del.length) localStorage.setItem(UNSENT(member.email), JSON.stringify({ at: Date.now(), up, del })); else localStorage.removeItem(UNSENT(member.email));
        keepUnsent.warned = false;
      } catch (e) {
        // usually the browser's storage is full: say so, because these changes now exist only in this open window
        HA.diag?.('sync', 'could not keep unsent changes: ' + (e && e.message || e));
        if (!keepUnsent.warned) { keepUnsent.warned = true; HA.toast?.("This device's storage is full, so unsent changes can't be kept if you close Studio OS. Stay on this screen until it shows Saved."); }
      }
    };
    let timer = null, busy = false, again = false, retry = null, renderPending = false, fails = 0;
    async function serverRows(list) {
      const by = {}, out = new Map();
      list.forEach(r => (by[r.collection] = by[r.collection] || []).push(String(r.id)));
      for (const [c, ids] of Object.entries(by)) for (let i = 0; i < ids.length; i += 150) {
        const { data, error } = await sb.from('records').select('collection,id,data').eq('collection', c).in('id', ids.slice(i, i + 150));
        if (error) throw error;
        (Array.isArray(data) ? data : []).forEach(r => { const x = intake(r); if (x) out.set(K(x.collection, x.id), x.data); });
      }
      return out;
    }
    // puts a record's database version (or a combined version) into what this device shows; undefined removes it
    function setLocal(c, id, data) {
      const DB = HA.db();
      if (!known(c, id)) return;
      if (c === 'meta') { if (data !== undefined) DB[id] = data; return; }
      if (c === 'projfees') { if (data !== undefined) feeRow[id] = data; const pr = (DB.projects || []).find(r => String(r.id) === String(id)); if (pr) pr.fee = data?.fee || 0; return; }
      const L = DB[c] = DB[c] || [], i = L.findIndex(r => String(r.id) === String(id));
      if (data === undefined) { if (i > -1) L.splice(i, 1); return; }
      const rec = c === 'projects' ? { ...data, fee: i > -1 ? L[i].fee : pendingFee[id] || 0 } : data;
      if (i > -1) L[i] = rec; else L.push(rec);
    }
    // what this device currently holds for a record, in the form it is sent to the database
    function localJSON(c, id) {
      const DB = HA.db();
      if (c === 'meta') return DB[id] === undefined ? undefined : J(DB[id]);
      const r = (DB[c] || []).find(x => String(x.id) === String(id)); if (!r) return undefined;
      if (c === 'projects' && 'fee' in r) { const { fee, ...rest } = r; return J(rest); }
      return J(r);
    }
    const authErr = e => e && (e.code === 'PGRST301' || e.code === 'PGRST302' || e.status === 401 || /jwt|token.*expired|invalid claim|not authenticated|JWSError/i.test(e.message || ''));
    const S = {
      status: 'saved', err: '', clashes: [],
      set(st, err) { S.status = st; S.err = err || ''; document.dispatchEvent(new CustomEvent('ha:sync', { detail: S })); },
      queue() {
        try { localStorage.setItem('ha-read-' + member.email, JSON.stringify(HA.db().read || [])); } catch (e) { }
        clearTimeout(timer); timer = setTimeout(S.flush, 400); S.set('saving');
      },
      async flush() {
        if (busy) { again = true; return; }
        busy = true; clearTimeout(retry);
        const now = snapshot(HA.db()), up = [], del = {};
        now.forEach((v, k) => { if (last.get(k) !== v) up.push(k); });
        last.forEach((v, k) => { if (!now.has(k)) { const [c, id] = k.split('\u0001'); (del[c] = del[c] || []).push(id); } });
        if (!up.length && !Object.keys(del).length && S.status === 'cached') { busy = false; return; }   // opened without a connection and nothing to send: still offline
        try {
          let merged = 0, refused = 0;
          for (let i = 0; i < up.length; i += 300) {
            const chunk = up.slice(i, i + 300).map(k => { const [c, id] = k.split('\u0001'); return { collection: c, id, data: JSON.parse(now.get(k)) }; });
            // what the database holds now: if someone else changed a record since this device last saw it, combine the two
            const srv = await serverRows(chunk);
            for (const r of chunk) {
              const k = K(r.collection, r.id), base = last.get(k), cur = srv.get(k);
              if (cur === undefined || J(cur) === base || base === undefined && cur === undefined) continue;
              const clash = [];
              r.data = merge3(base === undefined ? {} : JSON.parse(base), r.data, cur, clash);
              setLocal(r.collection, r.id, r.data); merged++;
              if (clash.length) S.clashes.push({ c: r.collection, id: r.id, fields: clash, at: Date.now() });
            }
            let { error } = await sb.from('records').upsert(chunk, { onConflict: 'collection,id' });
            if (error && denied(error)) {
              // find the records this role may not change, save the rest, and show the database's version of the refused ones again
              error = null;
              for (const r of chunk) {
                const { error: e1 } = await sb.from('records').upsert([r], { onConflict: 'collection,id' });
                if (!e1) { last.set(K(r.collection, r.id), J(r.data)); continue; }
                if (!denied(e1)) throw e1;
                refused++; const back = srv.get(K(r.collection, r.id));
                setLocal(r.collection, r.id, back);
                if (back === undefined) last.delete(K(r.collection, r.id)); else last.set(K(r.collection, r.id), J(back));
              }
            } else if (error) throw error;
            else chunk.forEach(r => last.set(K(r.collection, r.id), J(r.data)));
          }
          for (const c of Object.keys(del)) {
            const ids = del[c];
            for (let i = 0; i < ids.length; i += 200) {
              const part = ids.slice(i, i + 200);
              const { error } = await sb.from('records').delete().eq('collection', c).in('id', part);
              if (error && !denied(error)) throw error;
              if (error) { refused += part.length; const back = await serverRows(part.map(id => ({ collection: c, id }))); part.forEach(id => { const v = back.get(K(c, id)); if (v !== undefined) { setLocal(c, id, v); last.set(K(c, id), J(v)); } else last.delete(K(c, id)); }); continue; }
              part.forEach(id => last.delete(K(c, id)));
            }
          }
          S.set('saved'); try { localStorage.removeItem(UNSENT(member.email)); } catch (e) { }
          fails = 0; S.lastSaved = Date.now();
          if (S.needRecon) S.reconcile();
          if (refused) { HA.toast?.(`Not saved: your role cannot change ${refused === 1 ? 'that record' : refused + ' of those records'}. The saved version is shown again.`); S.rerender(); }
          else if (merged) { HA.toast?.(S.clashes.length ? 'Someone else changed the same record at the same time. Both sets of changes were combined; where you both changed the same detail, yours was kept.' : 'Combined with changes someone else made at the same time.'); S.rerender(); }
        } catch (e) {
          if (authErr(e)) {
            const { error: re } = await sb.auth.refreshSession().catch(x => ({ error: x }));
            if (!re) { retry = setTimeout(S.flush, 500); return; }
            keepUnsent(); S.set('signin', 'Your sign-in has expired.'); HA.diag?.('auth', 'session expired during save'); return;
          }
          S.set('offline', e.message || String(e)); keepUnsent(); S.needRecon = true; HA.diag?.('sync', e.message || e);
          retry = setTimeout(S.flush, Math.min(30000, 4000 * 2 ** Math.min(fails++, 3)));
        } finally {
          busy = false;
          if (again) { again = false; S.flush(); }
        }
      },
      // after the app was away (background, no signal): fetch what changed or was deleted meanwhile, and check access
      async reconcile() {
        if (S.reconciling) return; S.reconciling = true;
        try {
          const { data: m, error: me } = await sb.from('members').select('*').eq('email', member.email).maybeSingle();
          if (me) throw me;
          if (!m || m.active === false || m.role !== member.role) { keepUnsent(); S.set('reload', 'Your access changed.'); HA.toast?.('Your access to Studio OS has changed. Reloading…'); setTimeout(() => location.reload(), 1800); return; }
          const rows = await fetchRecords(sb), seen = new Set();
          S.batching = true;
          rows.forEach(r => { const k = K(r.collection, String(r.id)); seen.add(k); if (last.get(k) !== J(r.data)) S.apply({ eventType: 'UPDATE', new: r }); });
          [...last.keys()].forEach(k => { if (!seen.has(k)) { const [c, id] = k.split('\u0001'); S.apply({ eventType: 'DELETE', old: { collection: c, id } }); } });
          S.batching = false; S.rerender();
          saveCache(member, rows); S.lastSync = Date.now(); S.needRecon = false; S.cachedAt = null;
          if (S.status === 'cached') S.set('saved');
          if (S.status === 'offline') S.flush();
        } catch (e) {
          if (authErr(e)) { keepUnsent(); S.set('signin', 'Your sign-in has expired.'); }
        } finally { S.reconciling = false; S.batching = false; }
      },
      apply(p) {
        let row = (p.eventType === 'DELETE' ? p.old : p.new) || {};
        if (!row.collection || row.id == null || !known(row.collection, row.id)) return;
        if (p.eventType !== 'DELETE') { row = intake(row); if (!row) return; }
        const c = row.collection, id = String(row.id), k = K(c, id), DB = HA.db();
        if (p.eventType === 'DELETE') {
          if (!last.has(k)) return;
          const mine = localJSON(c, id), was = last.get(k);
          last.delete(k);
          if (mine !== undefined && mine !== was) { S.queue(); HA.toast?.('A record you were editing was deleted on another device. Your version was kept.'); return; }
          if (c === 'meta' || c === 'projfees') return;
          if (Array.isArray(DB[c])) { const i = DB[c].findIndex(r => String(r.id) === id); if (i > -1) DB[c].splice(i, 1); }
        } else {
          const s = JSON.stringify(row.data);
          if (last.get(k) === s) return;          // our own echo
          // this device has an unsent edit to the same record: combine instead of replacing it
          const base = last.get(k), mine = localJSON(c, id);
          if (base !== undefined && mine !== undefined && mine !== base && c !== 'projfees') {
            last.set(k, s);
            const clash = []; setLocal(c, id, merge3(JSON.parse(base), JSON.parse(mine), row.data, clash));
            if (clash.length) S.clashes.push({ c, id, fields: clash, at: Date.now() });
            S.queue(); if (!S.batching) S.rerender(); return;
          }
          last.set(k, s);
          if (c === 'meta') DB[id] = row.data;
          else if (c === 'projfees') { feeRow[id] = row.data; const pr = (DB.projects || []).find(r => String(r.id) === id); if (pr) pr.fee = row.data.fee; else { pendingFee[id] = row.data.fee; return; } }
          else {
            if (c === 'projects') { const was = (DB.projects || []).find(r => String(r.id) === id); row.data.fee = was && 'fee' in was ? was.fee : id in pendingFee ? pendingFee[id] : 0; }
            DB[c] = DB[c] || [];
            const i = DB[c].findIndex(r => String(r.id) === id);
            if (i > -1) DB[c][i] = row.data; else DB[c].push(row.data);
          }
        }
        if (!S.batching) S.rerender();
      },
      rerender() {
        const busyUI = () => document.getElementById('layer')?.innerHTML || document.activeElement?.matches?.('input,textarea,select');
        if (busyUI()) { if (!renderPending) { renderPending = true; const t = setInterval(() => { if (!busyUI()) { clearInterval(t); renderPending = false; HA.render?.(); } }, 1500); } return; }
        HA.render?.();
      }
    };
    const denied = e => e && (e.code === '42501' || /row-level security|permission denied/i.test(e.message || ''));
    addEventListener('online', () => { S.reconcile(); S.flush(); });
    let hiddenAt = 0;
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') hiddenAt = Date.now(); else if (hiddenAt && Date.now() - hiddenAt > 120000) S.reconcile(); });
    sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT' && !HA._leaving) { keepUnsent(); S.set('signin', 'You were signed out.'); } });
    addEventListener('beforeunload', e => { if (!HA._leaving && (S.status === 'saving' || S.status === 'offline')) { keepUnsent(); e.preventDefault(); e.returnValue = ''; } });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && S.status !== 'saved' && !HA._leaving) keepUnsent(); else if (document.visibilityState === 'visible' && S.status === 'offline') S.flush(); });
    sb.channel('records-sync').on('postgres_changes', { event: '*', schema: 'public', table: 'records' }, p => S.apply(p)).subscribe();
    return S;
  }

  // ---------- start ----------
  const RECOVERY = /type=(recovery|invite|signup)/.test(location.hash + location.search);   // read before Supabase tidies the address
  async function start() {
    await loadAll(BASE);
    if (!LIVE) { await loadAll(APP); return; }
    try {
      if (!window.supabase) await load(SB_CDN);
      const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, detectSessionInUrl: true }, global: { fetch: (a, b) => HA.netFetch(a, b) }, db: { retry: false } });   // net.js is the one place that retries
      HA.sb = sb;
      let { data: { session } } = await sb.auth.getSession();
      sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') try { sessionStorage.setItem('ha-recovery', 1); } catch (e) { } });
      let justReset = false;
      if (RECOVERY || session && sessionStorage.getItem('ha-recovery')) { try { sessionStorage.setItem('ha-recovery', 1); } catch (e) { } if (session) { await newPassword(sb); justReset = true; } }
      if (!session) session = await loginScreen(sb);
      gate('<p class="gmsg">Loading your studio…</p>');
      const email = (session.user.email || '').toLowerCase();
      let member, server, fromCache = null;
      try {
        const { data, error: mErr } = await sb.from('members').select('*').eq('email', email).maybeSingle();
        if (mErr) throw mErr;
        member = data;
        if (member && member.active !== false && member.role !== 'Site Inspector') server = await fetchRecords(sb);
      } catch (e) {
        // no connection: open with what this device saw last, if anything
        fromCache = await readCache(email);
        if (!fromCache || /jwt|expired|401/i.test(e.message || '')) throw e;
        member = fromCache.member; server = (Array.isArray(fromCache.rows) ? fromCache.rows : []).map(intake).filter(Boolean);   // an older copy is checked too
      }
      if ((!member || member.active === false) && justReset) {
        // a client, contractor or consultant who reset their chat-app password: the reset email opens this page
        await sb.auth.signOut().catch(() => { });
        gate(`<p class="gmsg">Your new password is saved.</p><p class="gnote">Open the Haarsha app on your phone and sign in with ${esc(email)} and the new password.</p>`);
        return;
      }
      if (!member || member.active === false) {
        gate(`<p class="gerr">You're signed in as ${esc(email)}, but this email isn't on the studio's team list yet. Ask Harsha or Adithya to add you.</p><button class="gbtn" id="gout">Sign out</button>`);
        document.getElementById('gout').onclick = async () => { await sb.auth.signOut(); location.reload(); };
        return;
      }
      HA.member = member;
      if (member.role === 'Site Inspector') { location.replace('inspect.html'); return; }
      const rows = server.slice();
      if (!fromCache) saveCache(member, server);
      const unsent = applyUnsent(rows, member.email);
      window.HA_PRELOAD = buildDB(rows, member);
      HA.live = makeSync(sb, member, server);
      try { navigator.storage?.persist?.(); } catch (e) { }
      // Sign out: send what can be sent, ask before anything unsent is thrown away, then clear this person's data from the
      // device (offline copy, unsent changes, queued files, form drafts, notification state, diagnostics). Other people's
      // queued files and the look-and-feel settings stay.
      HA.signOut = async () => {
        HA._leaving = true;
        try { await HA.live.flush(); for (let i = 0; i < 40 && HA.live.status === 'saving'; i++) await new Promise(r => setTimeout(r, 250)); } catch (e) { }
        const changes = HA.live.status === 'saved' ? 0 : 1, files = (HA.docFiles?.mine?.() || []).length;
        if ((changes || files) && !confirm(`${changes ? 'Some changes' : ''}${changes && files ? ' and ' : ''}${files ? files + ' file' + (files > 1 ? 's' : '') : ''} haven't reached Studio OS yet. Signing out deletes them from this device. Sign out anyway?`)) { HA._leaving = false; return; }
        const me = member.email;
        try { await HA.SI?.idb?.del(CACHE(me)); } catch (e) { HA.diag?.('signout', 'offline copy not cleared'); }
        try {
          const keep = (HA.docFiles?.q?.() || []).filter(i => i.by && i.by !== me), gone = (HA.docFiles?.q?.() || []).filter(i => !keep.includes(i));
          for (const it of gone) { try { await HA.SI?.idb?.del('doc:' + it.path); } catch (e) { } }
          if (keep.length) localStorage.setItem('ha-docq', JSON.stringify(keep)); else localStorage.removeItem('ha-docq');
          [UNSENT(me), 'ha-read-' + me, 'ha-diag'].forEach(k => localStorage.removeItem(k));
          Object.keys(localStorage).filter(k => k.startsWith('ha-draft:' + me + ':')).forEach(k => localStorage.removeItem(k));
          sessionStorage.removeItem('ha-recovery');
        } catch (e) { HA.diag?.('signout', 'local data not fully cleared: ' + (e && e.message || e)); }
        const { error } = await sb.auth.signOut().catch(e => ({ error: e }));
        if (error) await sb.auth.signOut({ scope: 'local' }).catch(() => { });   // no connection: still sign out on this device
        location.hash = ''; location.reload();
      };
      HA.reSignIn = async () => { HA._leaving = true; try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { } location.reload(); };
      document.getElementById('gate')?.remove();
      await loadAll(APP);
      HA.nid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      HA.live.queue();   // pushes starter templates or the signed-in person's team record if they were added
      if (fromCache) { HA.live.cachedAt = fromCache.at; HA.live.needRecon = true; HA.live.set('cached', 'No connection'); }
      if (mergedOnOpen.length) setTimeout(() => HA.toast?.('Some changes made without a connection were combined with newer changes from someone else.'), 3400);
      if (unsent) setTimeout(() => HA.toast?.(`${unsent} change${unsent > 1 ? 's' : ''} made without a connection ${unsent > 1 ? 'were' : 'was'} kept and ${unsent > 1 ? 'are' : 'is'} being saved now.`), 800);
    } catch (e) {
      console.error(e);
      message('Could not reach the studio database. Check your internet connection. (' + (e.message || e) + ')', true);
    }
  }
  start();
})();
