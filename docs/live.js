// Studio OS loader and live sync.
// DEMO mode (no Supabase config): loads the app with sample data saved in this browser.
// LIVE mode: signs the person in, loads the studio's records from Supabase, keeps them in sync
// (debounced upserts and deletes on every save, realtime updates from other people).
(function () {
  const CFG = window.HA_CONFIG || {};
  const LIVE = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
  const HA = (window.HA = window.HA || {});
  HA.mode = LIVE ? 'live' : 'demo';

  const BASE = ['data.js', 'site-data.js', 'data-extra.js', 'photos.js'];
  const APP = ['core.js', 'views1.js', 'views2.js', 'views3.js', 'views4.js', 'importer.js', 'import-ui.js', 'ui.js', 'boot.js', 'theme.js', 'photo-ui.js', 'assistant.js', 'site.js', 'app.js', 'live-ui.js'];
  const SB_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
  const META = ['resolved', 'assigned', 'settings'];   // non-array values shared by the studio
  const LOCAL = ['read'];                              // per-person values kept in this browser
  // project fees are stored apart from projects ("projfees"), so people without finance access never receive them
  const FIN = ['Principal Architect', 'Studio Administrator', 'Accounts Manager'];
  const finOK = () => FIN.includes(HA.member?.role);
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
    gate(`<p class="${isErr ? 'gerr' : 'gmsg'}">${esc(text)}</p><button class="gbtn" onclick="location.reload()">Try again</button>`);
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
        if (error) { note(error.message === 'Invalid login credentials' ? 'Email or password is wrong.' : /fetch|network/i.test(error.message) ? 'No connection. Check the internet and try again.' : error.message); return; }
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
      rows.push(...data);
      if (data.length < page) break;
    }
    return rows;
  }
  function buildDB(rows, member) {
    const sk = HA.seed();
    const DB = { v: 3, seq: 0, me: member.team_id, decisions: [] };
    Object.keys(sk).forEach(k => { if (Array.isArray(sk[k]) && !LOCAL.includes(k)) DB[k] = []; });
    (HA.EXTRA_COLS || []).forEach(k => { DB[k] = []; });
    DB.resolved = {}; DB.assigned = {}; DB.settings = sk.settings;
    const fees = {};
    rows.forEach(r => {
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
  function applyUnsent(rows, email) {
    const u = readUnsent(email); if (!u) return 0;
    const idx = new Map(rows.map((r, i) => [K(r.collection, String(r.id)), i])); let n = 0;
    (u.up || []).forEach(x => { const k = K(x.c, x.id), i = idx.get(k); if (i != null) rows[i] = { collection: x.c, id: x.id, data: x.data, _unsent: 1 }; else { idx.set(k, rows.length); rows.push({ collection: x.c, id: x.id, data: x.data, _unsent: 1 }); } n++; });
    (u.del || []).forEach(x => { const i = idx.get(K(x.c, x.id)); if (i != null && JSON.stringify(rows[i].data) === x.was) { rows[i] = null; n++; } });
    for (let i = rows.length - 1; i >= 0; i--) if (!rows[i]) rows.splice(i, 1);
    return n;
  }
  function makeSync(sb, member, rows) {
    const last = new Map(rows.map(r => [K(r.collection, String(r.id)), JSON.stringify(r.data)]));   // what the database holds
    const keepUnsent = () => {
      try {
        const now = snapshot(HA.db()), up = [], del = [];
        now.forEach((v, k) => { if (last.get(k) !== v) { const [c, id] = k.split('\u0001'); up.push({ c, id, data: JSON.parse(v) }); } });
        last.forEach((v, k) => { if (!now.has(k)) { const [c, id] = k.split('\u0001'); del.push({ c, id, was: v }); } });
        if (up.length || del.length) localStorage.setItem(UNSENT(member.email), JSON.stringify({ at: Date.now(), up, del })); else localStorage.removeItem(UNSENT(member.email));
      } catch (e) { }
    };
    let timer = null, busy = false, again = false, retry = null, renderPending = false, fails = 0;
    const S = {
      status: 'saved', err: '',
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
        try {
          for (let i = 0; i < up.length; i += 500) {
            const chunk = up.slice(i, i + 500).map(k => { const [c, id] = k.split('\u0001'); return { collection: c, id, data: JSON.parse(now.get(k)) }; });
            const { error } = await sb.from('records').upsert(chunk, { onConflict: 'collection,id' });
            if (error) { if (denied(error)) { chunk.forEach(r => last.set(K(r.collection, r.id), JSON.stringify(r.data))); HA.toast?.('Not saved: your role cannot change this.'); continue; } throw error; }
            chunk.forEach(r => last.set(K(r.collection, r.id), JSON.stringify(r.data)));
          }
          for (const c of Object.keys(del)) {
            const ids = del[c];
            for (let i = 0; i < ids.length; i += 200) {
              const part = ids.slice(i, i + 200);
              const { error } = await sb.from('records').delete().eq('collection', c).in('id', part);
              if (error && !denied(error)) throw error;
              part.forEach(id => last.delete(K(c, id)));
            }
          }
          S.set('saved'); try { localStorage.removeItem(UNSENT(member.email)); } catch (e) { }
          fails = 0;
        } catch (e) {
          S.set('offline', e.message || String(e)); keepUnsent();
          retry = setTimeout(S.flush, Math.min(30000, 4000 * 2 ** Math.min(fails++, 3)));
        } finally {
          busy = false;
          if (again) { again = false; S.flush(); }
        }
      },
      apply(p) {
        const row = (p.eventType === 'DELETE' ? p.old : p.new) || {};
        if (!row.collection || row.id == null) return;
        const c = row.collection, id = String(row.id), k = K(c, id), DB = HA.db();
        if (p.eventType === 'DELETE') {
          if (!last.has(k)) return;
          last.delete(k);
          if (c === 'meta' || c === 'projfees') return;
          if (Array.isArray(DB[c])) { const i = DB[c].findIndex(r => String(r.id) === id); if (i > -1) DB[c].splice(i, 1); }
        } else {
          const s = JSON.stringify(row.data);
          if (last.get(k) === s) return;          // our own echo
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
        S.rerender();
      },
      rerender() {
        const busyUI = () => document.getElementById('layer')?.innerHTML || document.activeElement?.matches?.('input,textarea,select');
        if (busyUI()) { if (!renderPending) { renderPending = true; const t = setInterval(() => { if (!busyUI()) { clearInterval(t); renderPending = false; HA.render?.(); } }, 1500); } return; }
        HA.render?.();
      }
    };
    const denied = e => e && (e.code === '42501' || /row-level security|permission denied/i.test(e.message || ''));
    addEventListener('online', () => S.flush());
    addEventListener('beforeunload', e => { if (S.status === 'saving' || S.status === 'offline') { keepUnsent(); e.preventDefault(); e.returnValue = ''; } });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && S.status !== 'saved') keepUnsent(); else if (document.visibilityState === 'visible' && S.status === 'offline') S.flush(); });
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
      const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, detectSessionInUrl: true } });
      HA.sb = sb;
      let { data: { session } } = await sb.auth.getSession();
      sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') try { sessionStorage.setItem('ha-recovery', 1); } catch (e) { } });
      if (RECOVERY || session && sessionStorage.getItem('ha-recovery')) { try { sessionStorage.setItem('ha-recovery', 1); } catch (e) { } if (session) await newPassword(sb); }
      if (!session) session = await loginScreen(sb);
      gate('<p class="gmsg">Loading your studio…</p>');
      const email = (session.user.email || '').toLowerCase();
      const { data: member, error: mErr } = await sb.from('members').select('*').eq('email', email).maybeSingle();
      if (mErr) throw mErr;
      if (!member || member.active === false) {
        gate(`<p class="gerr">You're signed in as ${esc(email)}, but this email isn't on the studio's team list yet. Ask Harsha or Adithya to add you.</p><button class="gbtn" id="gout">Sign out</button>`);
        document.getElementById('gout').onclick = async () => { await sb.auth.signOut(); location.reload(); };
        return;
      }
      HA.member = member;
      if (member.role === 'Site Inspector') { location.replace('inspect.html'); return; }
      const server = await fetchRecords(sb), rows = server.slice();
      const unsent = applyUnsent(rows, member.email);
      window.HA_PRELOAD = buildDB(rows, member);
      HA.live = makeSync(sb, member, server);
      HA.signOut = async () => { await HA.live.flush(); await sb.auth.signOut(); location.hash = ''; location.reload(); };
      document.getElementById('gate')?.remove();
      await loadAll(APP);
      HA.nid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      HA.live.queue();   // pushes starter templates or the signed-in person's team record if they were added
      if (unsent) setTimeout(() => HA.toast?.(`${unsent} change${unsent > 1 ? 's' : ''} made without a connection ${unsent > 1 ? 'were' : 'was'} kept and ${unsent > 1 ? 'are' : 'is'} being saved now.`), 800);
    } catch (e) {
      console.error(e);
      message('Could not reach the studio database. Check your internet connection. (' + (e.message || e) + ')', true);
    }
  }
  start();
})();
