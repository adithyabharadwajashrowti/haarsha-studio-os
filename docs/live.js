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
  const APP = ['core.js', 'views1.js', 'views2.js', 'views3.js', 'views4.js', 'ui.js', 'boot.js', 'theme.js', 'photo-ui.js', 'assistant.js', 'site.js', 'app.js', 'live-ui.js'];
  const SB_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
  const META = ['resolved', 'assigned', 'settings'];   // non-array values shared by the studio
  const LOCAL = ['read'];                              // per-person values kept in this browser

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
    g.innerHTML = `<div class="gbox"><div class="gmark">HAARSHA</div><div class="gsub">Studio OS</div>${html}</div>`;
    return g;
  }
  function message(text, isErr) {
    gate(`<p class="${isErr ? 'gerr' : 'gmsg'}">${esc(text)}</p><button class="gbtn" onclick="location.reload()">Try again</button>`);
  }
  function loginScreen(sb) {
    return new Promise(resolve => {
      const g = gate(`
        <form id="gform" autocomplete="on">
          <label>Email<input id="gmail" type="email" required autocomplete="username"></label>
          <label>Password<input id="gpass" type="password" autocomplete="current-password"></label>
          <button class="gbtn" type="submit">Sign in</button>
          <button class="glink" type="button" id="gotp">Email me a sign-in link instead</button>
          <p class="gnote" id="gnote" role="status"></p>
        </form>`);
      const note = t => { g.querySelector('#gnote').textContent = t; };
      g.querySelector('#gform').addEventListener('submit', async e => {
        e.preventDefault();
        const email = g.querySelector('#gmail').value.trim(), password = g.querySelector('#gpass').value;
        if (!password) { note('Enter your password, or use the sign-in link.'); return; }
        note('Signing in…');
        const { data, error } = await sb.auth.signInWithPassword({ email, password });
        if (error) { note(error.message === 'Invalid login credentials' ? 'Email or password is wrong.' : error.message); return; }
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
    rows.forEach(r => {
      if (r.collection === 'meta') DB[r.id] = r.data;
      else (DB[r.collection] = DB[r.collection] || []).push(r.data);
    });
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
      DB[c].forEach(r => { if (r && r.id != null) m.set(K(c, String(r.id)), JSON.stringify(r)); });
    });
    META.forEach(k => { if (DB[k] !== undefined) m.set(K('meta', k), JSON.stringify(DB[k])); });
    return m;
  }
  function makeSync(sb, member, rows) {
    const last = new Map(rows.map(r => [K(r.collection, String(r.id)), JSON.stringify(r.data)]));
    let timer = null, busy = false, again = false, retry = null, renderPending = false;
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
          S.set('saved');
        } catch (e) {
          S.set('offline', e.message || String(e));
          retry = setTimeout(S.flush, 10000);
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
          if (c === 'meta') return;
          if (Array.isArray(DB[c])) { const i = DB[c].findIndex(r => String(r.id) === id); if (i > -1) DB[c].splice(i, 1); }
        } else {
          const s = JSON.stringify(row.data);
          if (last.get(k) === s) return;          // our own echo
          last.set(k, s);
          if (c === 'meta') DB[id] = row.data;
          else {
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
    addEventListener('beforeunload', e => { if (S.status === 'saving' || S.status === 'offline') { e.preventDefault(); e.returnValue = ''; } });
    sb.channel('records-sync').on('postgres_changes', { event: '*', schema: 'public', table: 'records' }, p => S.apply(p)).subscribe();
    return S;
  }

  // ---------- start ----------
  async function start() {
    await loadAll(BASE);
    if (!LIVE) { await loadAll(APP); return; }
    try {
      if (!window.supabase) await load(SB_CDN);
      const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, detectSessionInUrl: true } });
      HA.sb = sb;
      let { data: { session } } = await sb.auth.getSession();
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
      const rows = await fetchRecords(sb);
      window.HA_PRELOAD = buildDB(rows, member);
      HA.live = makeSync(sb, member, rows);
      HA.signOut = async () => { await HA.live.flush(); await sb.auth.signOut(); location.hash = ''; location.reload(); };
      document.getElementById('gate')?.remove();
      await loadAll(APP);
      HA.nid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      HA.live.queue();   // pushes starter templates or the signed-in person's team record if they were added
    } catch (e) {
      console.error(e);
      message('Could not reach the studio database. Check your internet connection. (' + (e.message || e) + ')', true);
    }
  }
  start();
})();
