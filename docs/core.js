// Core: store, helpers, calculations, shell, forms.
(function () {
  const KEY = 'haarsha-studio-os-v1';
  const $ = id => document.getElementById(id);
  HA.$ = $;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  HA.esc = esc;
  HA.col = (c, d = '#7a6a55') => (typeof c === 'string' && /^(#[0-9a-f]{3,8}|var\(--[a-z0-9-]+\)|[a-z]{3,20})$/i.test(c.trim()) ? c.trim() : d);   // a colour from a record, or the default

  // ---------- store ----------
  let DB = null;
  const hot = window.claude?.hot;
  if (hot?.data?.DB) DB = hot.data.DB;
  if (window.HA_PRELOAD) DB = window.HA_PRELOAD;   // live mode: records loaded from Supabase by live.js
  if (!DB) { try { const s = localStorage.getItem(KEY); if (s) DB = JSON.parse(s); } catch (e) { } }
  if (!DB || DB.v !== 3) DB = HA.seed();
  if (HA.addExtras) HA.addExtras(DB);               // collections added after the first demo (drawings, site changes…)
  DB.decisions = DB.decisions || [];
  HA.db = () => DB;
  HA.ui = (hot?.data?.ui) || { proj: { view: 'grid', f: 'all', cat: 'all', q: '' }, crm: { tab: 'pipeline', cat: 'all', q: '' }, tasks: { view: 'list', f: 'team', q: '', proj: 'all' }, cal: { view: 'month', anchor: '' }, fin: { tab: 'dash' }, docs: { cat: 'all', q: '', proj: 'all', tab: 'files' }, mkt: { tab: 'portfolio' }, rep: { type: 'Revenue', from: '', to: '', proj: 'all' }, team: { tab: 'people' }, ws: {} };
  hot?.snapshot?.(() => ({ DB, ui: HA.ui }));
  HA.save = () => { if (HA.mode === 'live') { HA.live?.queue(); return; } try { localStorage.setItem(KEY, JSON.stringify(DB)); } catch (e) { HA.diag?.('save', 'demo data not saved: ' + (e && e.message || e)); if (!HA._saveWarned) { HA._saveWarned = true; HA.toast?.("This browser's storage is full, so changes in this demo aren't being kept."); } } };
  HA.reset = () => { if (HA.mode === 'live') return; DB = HA.seed(); HA.save(); };
  HA.nid = p => p + (++DB.seq);

  // ---------- diagnostics: the last 50 problems, kept on this device only ----------
  // No record content, names, emails, phone numbers, tokens or file contents: just when, where and what kind of failure.
  const clean = m => String(m || '').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]').replace(/\+?\d[\d\s-]{7,}\d/g, '[number]').slice(0, 200);
  HA.VERSION = 'v18 (2027-01-01, chat-app password reset message)';
  // lookup tables are read with HA.own, so a value like "constructor" or "toString" from a record or the address bar
  // finds nothing instead of a built-in function
  HA.own = (o, k) => (o != null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k)) ? o[k] : undefined;
  HA.diag = (kind, msg) => { try { const L = JSON.parse(localStorage.getItem('ha-diag') || '[]'); L.push({ at: new Date().toISOString(), kind, msg: clean(msg), screen: location.hash.split('/')[0].slice(0, 30) }); localStorage.setItem('ha-diag', JSON.stringify(L.slice(-50))); } catch (e) { } };
  // ---------- error boundaries: a failure degrades one part of the screen, never the whole app ----------
  let failT = 0;
  const failNote = () => { const n = Date.now(); if (n - failT > 8000 && HA.toast) { failT = n; try { HA.toast("Part of this screen couldn't be shown. The rest of the app still works."); } catch (e) { } } };
  HA.fail = (where, err) => { HA.diag('fail', where + ': ' + (err && err.message || err)); failNote(); };
  HA.failBox = where => `<div class="okbox failbox" role="alert"><b>This part couldn't be shown.</b> Some of its information has a shape the app can't read. Everything else still works.<div class="row" style="margin-top:10px"><button class="btn s" data-reload>Reload</button><button class="btn s g" data-a="diagcopy">Copy diagnostics</button></div><small class="muted">${esc(String(where).slice(0, 40))}</small></div>`;
  HA.safe = (where, fn, fallback) => { try { return fn(); } catch (e) { HA.fail(where, e); return fallback !== undefined ? fallback : HA.failBox(where); } };
  addEventListener('error', e => { HA.diag('error', e.message + (e.filename ? ' @ ' + e.filename.split('/').pop() + ':' + e.lineno : '')); failNote(); });
  addEventListener('unhandledrejection', e => { HA.diag('promise', e.reason?.message || e.reason); failNote(); });
  HA.diagText = () => { let L = []; try { L = JSON.parse(localStorage.getItem('ha-diag') || '[]'); } catch (e) { }
    const ua = navigator.userAgent, plat = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'other';
    return [`Studio OS diagnostics · ${new Date().toISOString()}`, `App ${HA.VERSION || ''} · ${plat} · ${matchMedia('(display-mode: standalone)').matches ? 'installed app' : 'browser'} · ${innerWidth}×${innerHeight} · ${navigator.onLine ? 'online' : 'offline'} · sync ${HA.live?.status || HA.mode}`, ...L.map(x => `${x.at} ${x.kind} [${x.screen}] ${x.msg}`)].join('\n'); };

  // ---------- dates and money ----------
  // the studio works in Indian time: "today" and time stamps follow IST whatever the device's own time zone
  const istNow = () => new Date(Date.now() + 19800000).toISOString();
  HA.stamp = () => istNow().slice(0, 16);
  const today = () => { const [y, m, d] = istNow().slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
  HA.today = () => HA.iso(today());
  // a date from a record: 'YYYY-MM-DD…' text (or a Date). Anything else counts as no date instead of breaking the screen.
  const pd = s => { if (s instanceof Date) return isNaN(s) ? null : new Date(s); if (typeof s !== 'string' || !/^\d{4}-\d{1,2}/.test(s)) return null; const [a, b, c] = s.slice(0, 10).split('-').map(Number); const d = new Date(a, b - 1, c || 1); return isNaN(d) ? null : d; };
  HA.pd = pd;
  HA.days = s => { const d = pd(s); return d ? Math.round((d - today()) / 864e5) : 9999; };
  HA.fd = s => { const d = pd(s); return d ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—'; };
  HA.fdy = s => { const d = pd(s); return d ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; };
  HA.rel = s => { const d = HA.days(s); return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d === -1 ? 'Yesterday' : d < 0 ? Math.abs(d) + ' days ago' : 'In ' + d + ' days'; };
  // files that a browser would run as a page (HTML, SVG, XML, scripts) are stored as plain downloads
  const ACTIVE_EXT = /\.(x?html?|shtml|svgz?|xml|xslt?|[mc]?js|php|swf|hta)$/i;
  const OK_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/tiff', 'text/plain', 'text/csv',
    'application/zip', 'application/x-zip-compressed', 'application/vnd.rar', 'application/x-7z-compressed', 'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'image/vnd.dwg', 'image/vnd.dxf', 'application/acad',
    'application/x-dwg', 'application/dxf', 'video/mp4', 'video/quicktime', 'audio/mpeg', 'audio/mp4'];   // same list as the storage bucket (0008)
  HA.safeType = (t, name) => (ACTIVE_EXT.test(name || '') || !OK_TYPES.includes(String(t || '').toLowerCase()) ? 'application/octet-stream' : String(t).toLowerCase());
  HA.safePath = p => ACTIVE_EXT.test(p) ? p + '.txt' : p;   // stored name only; the download keeps the original file name
  // an address the app may open or load: https, blob, raster data images, in-app routes and relative paths; anything else becomes blank
  HA.safeUrl = u => { const s = String(u ?? '').trim(); return /^(https:\/\/|blob:|data:image\/(png|jpe?g|webp|gif);|#|\.?\/(?!\/)|[\w-]+(\/|\.(html|jpg|jpeg|png|webp|pdf)(\?|#|$)))/i.test(s) && !/^(javascript|vbscript|data:(?!image\/(png|jpe?g|webp|gif);))/i.test(s) ? s : ''; };
  HA.num = v => (typeof v === 'number' && isFinite(v) ? v.toLocaleString('en-IN') : esc(v));   // a figure for display: numbers formatted, anything else escaped
  HA.inr = n => '₹' + Math.round(n || 0).toLocaleString('en-IN');
  HA.cr = n => { n = n || 0; const a = Math.abs(n); return a >= 1e7 ? '₹' + (n / 1e7).toFixed(2).replace(/\.?0+$/, '') + ' Cr' : a >= 1e5 ? '₹' + (n / 1e5).toFixed(1).replace(/\.0$/, '') + ' L' : HA.inr(n); };

  // ---------- lookups ----------
  HA.person = id => DB.team.find(t => t.id === id);
  HA.pname = id => HA.person(id)?.name || 'Unassigned';
  HA.first = id => id ? (HA.person(id)?.name || '—').split(' ')[0] : '';
  HA.av = id => { const p = HA.person(id); if (!p) return ''; const ini = p.name.split(' ').map(w => w[0]).slice(0, 2).join(''); return `<span class="av" style="background:${HA.col(p.color)}" title="${esc(p.name)}">${esc(ini)}</span>`; };
  HA.avs = ids => `<span class="avs">${(ids || []).map(HA.av).join('')}</span>`;
  HA.contact = id => DB.contacts.find(c => c.id === id);
  HA.cname = id => HA.contact(id)?.name || '—';
  HA.proj = id => DB.projects.find(p => p.id === id);
  HA.prname = id => HA.proj(id)?.name || '';

  // ---------- calculations ----------
  HA.invT = inv => {
    const sub = (inv.items || []).reduce((a, i) => a + (+i.amt || 0), 0), tax = Math.round(sub * (+inv.gst || 0) / 100), total = sub + tax, paid = (inv.payments || []).reduce((a, p) => a + (+p.amt || 0), 0), due = Math.max(0, total - paid);
    let status = !inv.sent ? 'Draft' : paid >= total && total > 0 ? 'Paid' : HA.days(inv.due) < 0 ? 'Overdue' : paid > 0 ? 'Partially Paid' : 'Sent';
    return { sub, tax, total, paid, due, status, paidNet: total ? paid * sub / total : 0 };
  };
  HA.statusPill = s => `<span class="pill ${({ Paid: 'ok', Overdue: 'r', 'Partially Paid': 'w', Sent: 'b', Draft: '' })[s] || ''}">${esc(s)}</span>`;
  HA.projFin = p => {
    const invs = DB.invoices.filter(i => i.pid === p.id), T = invs.map(HA.invT);
    const invoiced = T.reduce((a, t, k) => a + (invs[k].sent ? t.sub : 0), 0), received = T.reduce((a, t) => a + t.paidNet, 0), outstanding = T.reduce((a, t, k) => a + (invs[k].sent ? t.due : 0), 0);
    const exp = DB.expenses.filter(e => e.pid === p.id), expenses = exp.reduce((a, e) => a + e.amt, 0), consult = exp.filter(e => e.cat === 'Consultants').reduce((a, e) => a + e.amt, 0);
    return { fee: p.fee || 0, invoiced, received, outstanding, expenses, consult, profit: received - expenses, toInvoice: Math.max(0, (p.fee || 0) - invoiced) };
  };
  HA.state = p => p.stage === 'Completed' ? 'Completed' : p.stage === 'On Hold' ? 'On Hold' : p.stage === 'Archived' ? 'Archived' : (['New Inquiry', 'Initial Consultation', 'Enquiry', 'Appointment'].includes(p.stage) || HA.days(p.start) > 0) ? 'Upcoming' : 'Active';
  HA.statePill = s => `<span class="pill ${({ Active: 'c', Upcoming: 'b', Completed: 'ok', 'On Hold': 'w', Archived: '' })[s]}">${s}</span>`;
  HA.progress = p => {
    if (p.stage === 'Completed') return 100;
    const t = DB.tasks.filter(x => x.pid === p.id && !x.archived);
    if (t.length) return Math.round(t.filter(x => x.status === 'Done').length / t.length * 100);
    const i = p.stages.indexOf(p.stage); return i < 0 ? 0 : Math.round(i / (p.stages.length - 1) * 100);
  };
  HA.overdue = t => t.status !== 'Done' && !t.archived && HA.days(t.due) < 0;
  HA.act = (type, t, pid) => { DB.activity.unshift({ id: HA.nid('ac'), d: HA.stamp(), type, t, pid: pid || '', by: DB.me }); };

  // ---------- roles ----------
  const ALL = ['overview', 'actions', 'crm', 'projects', 'calendar', 'tasks', 'marketing', 'finance', 'documents', 'reports', 'team', 'pcs', 'settings'];
  HA.PERM = {
    'Principal Architect': ALL, 'Studio Administrator': ALL,
    'Senior Architect': ['overview', 'actions', 'crm', 'projects', 'calendar', 'tasks', 'marketing', 'documents', 'reports', 'team'],
    'Project Architect': ['overview', 'crm', 'projects', 'calendar', 'tasks', 'documents', 'reports', 'team'],
    'Junior Architect': ['overview', 'projects', 'calendar', 'tasks', 'documents', 'team'],
    'Interior Designer': ['overview', 'crm', 'projects', 'calendar', 'tasks', 'documents', 'team'],
    'Drafting Team': ['overview', 'projects', 'calendar', 'tasks', 'documents', 'team'],
    'Accounts Manager': ['overview', 'crm', 'projects', 'finance', 'documents', 'reports', 'team'],
    'Marketing Team': ['overview', 'crm', 'projects', 'calendar', 'tasks', 'marketing', 'documents', 'team'],
    'Site Inspector': ['overview', 'projects']
  };
  HA.byRole = r => (DB.team.find(m => m.role === r) || {}).id || '';
  HA.P0 = () => HA.byRole('Principal Architect') || DB.team[0]?.id || '';          // the principal
  HA.ACC = () => HA.byRole('Accounts Manager') || HA.byRole('Studio Administrator') || HA.P0();
  HA.liveBoss = () => ['Principal Architect', 'Studio Administrator'].includes(HA.tier(HA.member?.role));
  HA.me = () => HA.person(DB.me) || DB.team[0];
  HA.can = m => (HA.own(HA.PERM, HA.tier(HA.me().role)) || ['overview', 'projects', 'calendar', 'tasks', 'documents', 'team']).includes(m);
  HA.isBoss = () => ['Principal Architect', 'Studio Administrator'].includes(HA.tier(HA.me().role));
  HA.canTeam = p => !p || HA.isBoss() || HA.tier(HA.me().role) === 'Senior Architect' || (p.team || []).includes(DB.me);   // same rule as the database
  HA.docVisible = d => d.access === 'Whole studio' || HA.isBoss() || (d.access === 'Project team' && (!d.pid || HA.proj(d.pid)?.team.includes(DB.me) || ['Senior Architect', 'Accounts Manager'].includes(HA.tier(HA.me().role))));

  // ---------- icons ----------
  const IP = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H10v6H4a1 1 0 0 1-1-1z"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M16 4a4 4 0 0 1 0 8M18 15c2.5.6 4 2.6 4 6"/>',
    proj: '<path d="M4 21V5l8-3v19M12 9l8 3v9M2 21h20M7 8h2M7 12h2M7 16h2M15 15h2M15 18h2"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    check: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>',
    mega: '<path d="M3 10v4h4l6 4V6L7 10zM17 8a5 5 0 0 1 0 8"/>',
    rupee: '<path d="M6 4h12M6 9h12M7 4c7 0 7 10 0 10H6l8 7"/>',
    file: '<path d="M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6"/>',
    chart: '<path d="M5 20V11M11 20V5M17 20v-7M2 20h20"/>',
    pc: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    team: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
    chev: '<path d="M15 6l-6 6 6 6"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'
  };
  HA.icon = n => `<span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IP[n] || ''}</svg></span>`;
  HA.paintIcons = (root) => (root || document).querySelectorAll('.ic[data-i]').forEach(el => { el.outerHTML = HA.icon(el.dataset.i); });

  // architectural sketch thumbnails, drawn per project
  HA.sketch = (p, h) => {
    const hue = p.hue || 30, bg = `hsl(${hue} 22% 90%)`, ink = '#2a2723';
    const fl = p.cat === 'Landscape' ? 0 : p.cat === 'Interior Design' ? -1 : Math.max(2, Math.min(6, Math.round((p.bua || 4000) / 2600)));
    let s = `<svg viewBox="0 0 320 ${h || 150}" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><rect width="320" height="${h || 150}" fill="${bg}"/><line x1="0" y1="${(h || 150) - 14}" x2="320" y2="${(h || 150) - 14}" stroke="${ink}" stroke-opacity=".35"/>`;
    const g = (h || 150) - 14;
    if (fl === 0) { for (let i = 0; i < 8; i++) s += `<circle cx="${30 + i * 38}" cy="${g - 26 - (i % 2) * 12}" r="${16 + (i % 3) * 5}" fill="hsl(${hue} 30% 70%)" fill-opacity=".5" stroke="${ink}" stroke-opacity=".5"/>`; }
    else if (fl === -1) { s += `<rect x="40" y="${g - 90}" width="240" height="90" fill="none" stroke="${ink}" stroke-opacity=".5"/><rect x="60" y="${g - 40}" width="80" height="40" fill="hsl(${hue} 35% 62%)" fill-opacity=".6"/><rect x="170" y="${g - 70}" width="14" height="70" fill="${ink}" fill-opacity=".5"/><rect x="200" y="${g - 70}" width="14" height="70" fill="${ink}" fill-opacity=".5"/><circle cx="160" cy="${g - 80}" r="6" fill="${ink}" fill-opacity=".6"/><line x1="160" y1="${g - 90}" x2="160" y2="${g - 86}" stroke="${ink}"/>`; }
    else { const w = 120 + (p.id.length * 23) % 70, x = 160 - w / 2, fh = Math.min(20, 100 / fl); for (let i = 0; i < fl; i++) { const off = i % 2 ? 8 : 0; s += `<rect x="${x + off}" y="${g - (i + 1) * fh}" width="${w - off * 2}" height="${fh}" fill="${i === fl - 1 ? `hsl(${hue} 40% 55%)` : 'none'}" fill-opacity=".35" stroke="${ink}" stroke-opacity=".7"/>`; for (let j = 0; j < 5; j++) s += `<rect x="${x + off + 10 + j * (w - off * 2 - 20) / 5}" y="${g - (i + 1) * fh + fh * .28}" width="${(w - off * 2 - 20) / 5 - 7}" height="${fh * .44}" fill="${ink}" fill-opacity=".18"/>`; } }
    return s + '</svg>';
  };

  // ---------- overlay: forms and drawers ----------
  const layer = () => $('layer');
  let lastFocus = null;
  // A panel adds one step to the browser history, so the phone's Back button (and the iPhone back swipe) closes it
  // instead of leaving the screen. A form with changes asks before they are thrown away.
  let panelHist = false, ignorePop = false;
  const formVals = f => JSON.stringify([...f.querySelectorAll('input,select,textarea')].map(e => e.type === 'file' ? e.files.length : e.type === 'checkbox' || e.type === 'radio' ? e.checked : e.value));
  HA.formDirty = () => { const f = $('mf'); return !!(f && f.dataset.init !== undefined && formVals(f) !== f.dataset.init); };
  const shut = () => { layer().innerHTML = ''; lastFocus?.focus?.(); };
  HA.close = force => {
    if (!layer().innerHTML) return true;
    if (force !== true && !HA._saving && HA.formDirty() && !confirm('Discard the changes in this form?')) return false;
    if (force !== true) HA.dropDraft?.();
    shut();
    if (panelHist) { panelHist = false; ignorePop = true; history.back(); }
    return true;
  };
  addEventListener('hashchange', () => { panelHist = false; });   // a link inside a panel moved on; its history step stays behind harmlessly
  addEventListener('popstate', () => {
    if (ignorePop) { ignorePop = false; return; }   // our own step back after closing
    if (!panelHist) return;
    panelHist = false;
    if (HA.formDirty() && !confirm('Discard the changes in this form?')) { history.pushState({ haPanel: 1 }, ''); panelHist = true; return; }
    HA.dropDraft?.(); shut();
  });
  document.addEventListener('focusin', e => { if (e.target.matches?.('input,textarea,select') && e.target.closest('#layer .mo') && matchMedia('(max-width: 760px)').matches) setTimeout(() => e.target.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 300); });
  HA.openPanel = (html, opt = {}) => {
    if (!panelHist && !layer().innerHTML) { try { history.pushState({ haPanel: 1 }, ''); panelHist = true; } catch (e) { } }
    lastFocus = document.activeElement;
    layer().innerHTML = `<div class="ov ${opt.drawer ? 'dr' : ''}" data-a="ovclose"><div class="mo ${opt.wide ? 'wide' : ''}" role="dialog" aria-modal="true"><button class="x" data-a="close" aria-label="Close">${HA.icon('x')}</button>${html}</div></div>`;
    const f = layer().querySelector('input,select,textarea,button:not(.x)'); (f || layer().querySelector('.x'))?.focus();
  };
  const opt = (o, v) => o.map(x => { const [val, lab] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(val)}"${String(v) === String(val) ? ' selected' : ''}>${esc(lab)}</option>`; }).join('');
  const field = (f, v) => {
    const id = 'f_' + f.k, req = f.req ? ' required' : '', lab = esc(f.l) + (f.req ? ' *' : '');
    v = v ?? f.def ?? '';
    let inp;
    if (f.t === 'select') inp = `<select id="${esc(id)}"${req}>${f.blank ? `<option value="">${esc(f.blank)}</option>` : ''}${opt(f.o, v)}</select>`;
    else if (f.t === 'textarea') inp = `<textarea id="${esc(id)}"${req}>${esc(v)}</textarea>`;
    else if (f.t === 'checks') return `<div class="full"><div style="font-size:14px;color:var(--mute);margin-bottom:6px">${lab}</div><div class="checks" id="${esc(id)}">${f.o.map(x => { const [val, l] = Array.isArray(x) ? x : [x, x]; return `<label><input type="checkbox" value="${esc(val)}"${(v || []).includes(val) ? ' checked' : ''}>${esc(l)}</label>`; }).join('')}</div></div>`;
    else if (f.t === 'file') inp = `<input id="${esc(id)}" type="file"${f.multi ? ' multiple' : ''}>`;
    else inp = `<input id="${esc(id)}" type="${f.t || 'text'}" value="${esc(v)}"${f.t === 'number' ? ' step="any" min="0"' : ''}${req}>`;
    return `<label class="${f.full || f.t === 'textarea' ? 'full' : ''}">${lab}${inp}</label>`;
  };
  // marks one field as the problem: red outline, a message under it, focus, and the summary line at the bottom
  HA.fieldErr = (el, msg) => {
    const f = $('mf'); f?.querySelectorAll('[aria-invalid]').forEach(x => x.removeAttribute('aria-invalid')); f?.querySelectorAll('.ferrf').forEach(x => x.remove());
    if (el) { el.setAttribute('aria-invalid', 'true'); const m = document.createElement('span'); m.className = 'ferrf'; m.id = el.id + '_err'; m.textContent = msg; el.setAttribute('aria-describedby', m.id); el.insertAdjacentElement('afterend', m); el.focus(); el.scrollIntoView?.({ block: 'center' }); el.addEventListener('input', () => { el.removeAttribute('aria-invalid'); m.remove(); }, { once: true }); }
    const sum = $('ferr'); if (sum) sum.textContent = msg;   // forms outside HA.form have no summary line
  };
  HA.form = (title, fields, data, onSave, o = {}) => {
    HA.openPanel(`<h2>${esc(title)}</h2>${o.sub ? `<p class="muted" style="margin:0">${o.sub}</p>` : ''}<form id="mf" novalidate><div class="fg">${fields.map(f => field(f, data?.[f.k])).join('')}</div><div class="ferr" id="ferr"></div><div class="row"><button class="btn" type="submit">${esc(o.save || 'Save')}</button><button class="btn g" type="button" data-a="close">Cancel</button>${o.del ? '<button class="btn d" type="button" id="mfdel" style="margin-left:auto">Delete</button>' : ''}</div></form>`, { wide: o.wide });
    const mf = $('mf'); mf.dataset.init = formVals(mf);
    // a draft of what was typed survives the app being closed; offered back the next time the same form opens
    const dkey = 'ha-draft:' + (HA.member?.email || 'demo') + ':' + title + ':' + (data?.id || 'new');
    HA.dropDraft = () => { try { localStorage.removeItem(dkey); } catch (e) { } };
    const keepDraft = () => { if (!$('mf')) return; try { if (HA.formDirty()) localStorage.setItem(dkey, JSON.stringify({ at: Date.now(), v: [...mf.querySelectorAll('[id^=f_]')].filter(e => e.type !== 'file').map(e => [e.id, e.type === 'checkbox' ? e.checked : e.value]) })); } catch (e) { } };
    let dt = null; mf.addEventListener('input', () => { clearTimeout(dt); dt = setTimeout(keepDraft, 500); });
    document.addEventListener('visibilitychange', function once() { if (!$('mf')) return document.removeEventListener('visibilitychange', once); if (document.visibilityState === 'hidden') keepDraft(); });
    try {
      const d = JSON.parse(localStorage.getItem(dkey) || 'null');
      if (d && Date.now() - d.at < 7 * 864e5) {
        const when = new Date(d.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        mf.insertAdjacentHTML('afterbegin', `<div class="draftbar" role="status">Unsaved changes from ${esc(when)} were kept. <button type="button" class="btn s" id="mfrestore">Restore them</button> <button type="button" class="btn s g" id="mfdiscard">Discard</button></div>`);
        $('mfrestore').onclick = () => { d.v.forEach(([id, v]) => { const e = $(id); if (!e) return; if (e.type === 'checkbox') e.checked = v; else e.value = v; }); mf.querySelector('.draftbar').remove(); };
        $('mfdiscard').onclick = () => { HA.dropDraft(); mf.querySelector('.draftbar').remove(); };
      }
    } catch (e) { }
    $('mf').addEventListener('submit', e => {
      e.preventDefault(); const out = {};
      for (const f of fields) {
        const el = $('f_' + f.k);
        if (f.t === 'checks') out[f.k] = [...el.querySelectorAll('input:checked')].map(x => x.value);
        else if (f.t === 'number') out[f.k] = el.value === '' ? 0 : +el.value;
        else if (f.t === 'file') out[f.k] = el.files;
        else out[f.k] = el.value.trim();
        if (f.req && (out[f.k] === '' || (f.t === 'file' && !out[f.k].length))) { HA.fieldErr(el, f.l + ' is required.'); return; }
        if (f.t === 'email' && out[f.k] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out[f.k])) { HA.fieldErr(el, 'That email address doesn\'t look right.'); return; }
      }
      HA._saving = true; let r; try { r = onSave(out); } catch (err) { HA.fail('save ' + title, err); $('ferr') && ($('ferr').textContent = "This couldn't be saved. Nothing was changed. Try again, or copy diagnostics from Settings."); return; } finally { HA._saving = false; } if (r === false) return;
      HA.dropDraft(); HA.save(); HA.close(true); HA.render();
      if (HA.mode === 'live' && (!navigator.onLine || ['offline', 'cached', 'signin'].includes(HA.live?.status))) HA.toast('Saved on this device. It will be sent to the studio database when the connection is back.');
    });
    if (o.del) $('mfdel').addEventListener('click', () => { if ($('mfdel').dataset.sure) { try { o.del(); } catch (err) { HA.fail('delete ' + title, err); return; } HA.dropDraft(); HA.save(); HA.close(true); HA.render(); } else { $('mfdel').dataset.sure = 1; $('mfdel').textContent = 'Click again to delete'; } });
  };
  HA.toast = t => { const el = $('toast'); el.textContent = t; el.style.display = 'block'; clearTimeout(HA._tt); HA._tt = setTimeout(() => el.style.display = 'none', 2600); };
  HA.copy = async (text, what) => { try { await navigator.clipboard.writeText(text); HA.toast(what + ' copied to clipboard'); } catch (e) { HA.openPanel(`<h2>Copy ${esc(what)}</h2><p class="muted">Your browser blocked the clipboard. Select all and copy:</p><textarea style="width:100%;min-height:240px;font-size:13px" readonly>${esc(text)}</textarea>`); } };
  // Text a spreadsheet could run as a formula gets a leading apostrophe, so a client name or website enquiry like
  // =HYPERLINK(...) stays text when the export is opened in Excel, Sheets or LibreOffice. That covers anything that starts,
  // after any spaces, with = + - @ (or their full-width forms), a tab or a carriage return. Plain numbers such as -5,
  // 1,20,000 or -12.5 are left alone so they still add up.
  const FORMULA = /^[\s\u00a0\u3000]*[=+\-@\uff1d\uff0b\uff0d\uff20]|^[\t\r]/, PLAIN_NUMBER = /^-?[\d,]+(\.\d+)?$/;
  HA.csvCell = c => { const isText = typeof c === 'string'; c = String(c ?? ''); if (isText && FORMULA.test(c) && !PLAIN_NUMBER.test(c)) c = "'" + c; return /[",\n\r\t]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; };
  HA.csv = rows => rows.map(r => r.map(HA.csvCell).join(',')).join('\n');

  // ---------- option lists ----------
  HA.oTeam = () => DB.team.map(t => [t.id, t.name]);
  HA.oProj = () => DB.projects.filter(p => p.stage !== 'Archived').map(p => [p.id, p.name]);
  HA.oClients = () => DB.contacts.filter(c => ['Prospective Client', 'Existing Client', 'Property Owner', 'Developer'].includes(c.cat)).map(c => [c.id, c.name]);
  HA.oContacts = () => DB.contacts.map(c => [c.id, c.name]);

  // ---------- shared create/edit forms ----------
  HA.F = {};
  HA.F.client = (c, after) => HA.form(c ? 'Edit contact' : 'Add client or contact', [
    { k: 'name', l: 'Name', req: 1 }, { k: 'cat', l: 'Category', t: 'select', o: HA.CONTACT_CATS, def: 'Prospective Client' },
    { k: 'email', l: 'Email', t: 'email' }, { k: 'phone', l: 'Phone', t: 'tel' }, { k: 'addr', l: 'Address', full: 1 },
    { k: 'owner', l: 'Assigned architect', t: 'select', o: HA.oTeam(), def: DB.me }, { k: 'ptype', l: 'Project type', t: 'select', o: HA.CATS, blank: '—' },
    { k: 'loc', l: 'Project location' }, { k: 'budget', l: 'Estimated budget (₹)', t: 'number' }, { k: 'style', l: 'Preferred architectural style' },
    { k: 'source', l: 'Inquiry source', t: 'select', o: ['Website', 'Instagram', 'LinkedIn', 'Referral', 'Repeat client', 'Walk-in', 'Publication feature', 'Other'], blank: '—' },
    { k: 'follow', l: 'Follow-up date', t: 'date' }, { k: 'req', l: 'Project requirements', t: 'textarea' }, { k: 'notes', l: 'Notes', t: 'textarea' }
  ], c, o => {
    if (c) Object.assign(c, o);
    else { const n = Object.assign({ id: HA.nid('c'), history: [{ d: HA.today(), t: 'Contact created', by: DB.me }], created: HA.today() }, o); DB.contacts.unshift(n); if (/Client|Owner|Developer/.test(n.cat)) HA.act('inquiry', 'New contact: ' + n.name, ''); after?.(n); }
  }, { del: c && HA.isBoss() ? () => { DB.contacts = DB.contacts.filter(x => x.id !== c.id); DB.leads = DB.leads.filter(l => l.cid !== c.id); } : null, wide: 1 });

  HA.F.project = (p, preset) => HA.form(p ? 'Edit project' : 'Create project', [
    { k: 'name', l: 'Project name', req: 1 }, { k: 'cat', l: 'Category', t: 'select', o: HA.CATS },
    { k: 'client', l: 'Client', t: 'select', o: HA.oClients(), blank: 'Choose client', req: 1 }, { k: 'stage', l: 'Current stage', t: 'select', o: [...(p?.stages || DB.settings.defaultStages), ...HA.EXTRA_STATUS], def: 'New Inquiry' },
    { k: 'site', l: 'Site location' }, { k: 'priority', l: 'Priority', t: 'select', o: HA.PRI, def: 'Medium' },
    { k: 'siteArea', l: 'Site area (sq ft)', t: 'number' }, { k: 'bua', l: 'Built-up area (sq ft)', t: 'number' },
    { k: 'budget', l: 'Project budget (₹)', t: 'number' }, { k: 'fee', l: 'Professional fee (₹)', t: 'number' },
    { k: 'start', l: 'Start date', t: 'date', def: HA.today() }, { k: 'end', l: 'Target completion', t: 'date' },
    { k: 'principal', l: 'Principal architect', t: 'select', o: HA.oTeam(), def: HA.P0() }, { k: 'incomeCat', l: 'Fee category', t: 'select', o: HA.INCOME_CATS },
    { k: 'team', l: 'Design team', t: 'checks', o: HA.oTeam() }, { k: 'consultants', l: 'Consultants (comma separated)', full: 1 },
    { k: 'desc', l: 'Description', t: 'textarea' }
  ].filter(f => (f.k !== 'fee' || HA.can('finance')) && (f.k !== 'team' || HA.canTeam(p))), p ? Object.assign({}, p, { consultants: p.consultants.join(', ') }) : Object.assign({}, preset), o => {
    o.consultants = o.consultants ? o.consultants.split(',').map(s => s.trim()).filter(Boolean) : [];
    if (p) { const was = p.stage; Object.assign(p, o); if (was !== p.stage) HA.act('stage', `${p.name} moved to ${p.stage}`, p.id); }
    else {
      const yr = String(new Date().getFullYear()).slice(2), n = DB.projects.filter(x => x.code.includes('-' + yr + '-')).length + 1;
      const np = Object.assign({ id: HA.nid('p'), code: `HA-${yr}-${String(n).padStart(3, '0')}`, stages: DB.settings.defaultStages.slice(), hue: Math.floor(Math.random() * 360) }, o);
      if (!np.end) { const d = HA.pd(np.start) || HA.pd(HA.today()); d.setMonth(d.getMonth() + 12); np.end = HA.iso(d); }
      DB.projects.unshift(np); HA.act('project', 'New project created: ' + np.name, np.id);
      const c = HA.contact(np.client); if (c && c.cat === 'Prospective Client') c.cat = 'Existing Client';
      c?.history.unshift({ d: HA.today(), t: 'Project created: ' + np.name, by: DB.me });
      preset?.lead && (HA_lead => { const l = DB.leads.find(x => x.id === preset.lead); if (l) l.pid = np.id; })();
      setTimeout(() => { location.hash = 'p-' + np.id; }, 0);
    }
  }, { wide: 1, del: p && HA.isBoss() ? () => { DB.projects = DB.projects.filter(x => x.id !== p.id); DB.tasks = DB.tasks.filter(t => t.pid !== p.id); DB.milestones = DB.milestones.filter(m => m.pid !== p.id); location.hash = 'projects'; } : null });

  HA.F.lead = (l) => HA.form(l ? 'Edit lead' : 'New lead', [
    { k: 'title', l: 'Lead title', req: 1 }, { k: 'cid', l: 'Contact', t: 'select', o: HA.oClients(), blank: 'Choose contact', req: 1 },
    { k: 'stage', l: 'Stage', t: 'select', o: HA.LEAD_STAGES, def: 'New Inquiry' }, { k: 'owner', l: 'Assigned to', t: 'select', o: HA.oTeam(), def: DB.me },
    { k: 'value', l: 'Expected fee (₹)', t: 'number' }
  ], l, o => { if (l) Object.assign(l, o); else { DB.leads.unshift(Object.assign({ id: HA.nid('l'), created: HA.today(), notes: [] }, o)); HA.act('inquiry', 'New lead: ' + o.title, ''); } }, { del: l && HA.isBoss() ? () => { DB.leads = DB.leads.filter(x => x.id !== l.id); } : null });

  HA.F.appt = (a, preset) => HA.form(a ? 'Edit appointment' : 'Schedule meeting', [
    { k: 'title', l: 'Title', req: 1 }, { k: 'type', l: 'Type', t: 'select', o: HA.APPT_TYPES },
    { k: 'date', l: 'Date', t: 'date', req: 1, def: HA.today() }, { k: 'time', l: 'Time', t: 'time', def: '11:00' },
    { k: 'dur', l: 'Duration (minutes)', t: 'number', def: 60 }, { k: 'loc', l: 'Location' },
    { k: 'pid', l: 'Project', t: 'select', o: HA.oProj(), blank: 'No project' }, { k: 'cid', l: 'Client', t: 'select', o: HA.oContacts(), blank: 'No client' },
    { k: 'remind', l: 'Reminder', t: 'select', o: ['None', '1 hour before', '1 day before', '2 days before'], def: '1 day before' }, { k: 'status', l: 'Status', t: 'select', o: ['Scheduled', 'Completed', 'Cancelled'], def: 'Scheduled' },
    { k: 'who', l: 'Team members', t: 'checks', o: HA.oTeam(), def: [DB.me] }, { k: 'notes', l: 'Notes', t: 'textarea' }
  ], a || preset, o => {
    if (a) { const moved = a.date !== o.date || a.time !== o.time, done = a.status !== 'Completed' && o.status === 'Completed'; Object.assign(a, o); if (moved) HA.act('meeting', `Rescheduled: ${a.title} to ${HA.fd(a.date)} ${a.time}`, a.pid); if (done) { a.attended = a.who.slice(); HA.act('meeting', 'Meeting completed: ' + a.title, a.pid); } }
    else { DB.appts.push(Object.assign({ id: HA.nid('a'), attended: [] }, o)); HA.act('meeting', `Scheduled: ${o.title} on ${HA.fd(o.date)}`, o.pid); if (o.type === 'Site Visit' && o.pid) DB.visits.push({ id: HA.nid('v'), pid: o.pid, date: o.date, who: o.who[0] || DB.me, purpose: o.title, notes: '', status: 'Planned' }); }
  }, { wide: 1, del: a ? () => { DB.appts = DB.appts.filter(x => x.id !== a.id); } : null });

  HA.F.task = (t, preset) => {
    const pid = t?.pid || preset?.pid || '';
    HA.form(t ? 'Edit task' : 'Create task', [
      { k: 'title', l: 'Task title', req: 1, full: 1 }, { k: 'pid', l: 'Project', t: 'select', o: HA.oProj(), blank: 'Studio task (no project)' },
      { k: 'mid', l: 'Related milestone', t: 'select', o: DB.milestones.filter(m => !pid || m.pid === pid).map(m => [m.id, HA.prname(m.pid) + ': ' + m.name]), blank: 'None' },
      { k: 'who', l: 'Assigned to', t: 'select', o: HA.oTeam(), blank: 'Unassigned', def: DB.me }, { k: 'cat', l: 'Category', t: 'select', o: HA.TASK_CATS },
      { k: 'pri', l: 'Priority', t: 'select', o: HA.TASK_PRI, def: 'Medium' }, { k: 'due', l: t?.origDue && t.origDue !== t.due ? `Due date (originally ${HA.fd(t.origDue)})` : 'Due date', t: 'date', def: HA.today() },
      { k: 'status', l: 'Status', t: 'select', o: HA.TASK_STATUS, def: 'To do' }, { k: 'reviewer', l: 'Reviewed by', t: 'select', o: HA.oTeam(), blank: 'No review needed' },
      { k: 'est', l: 'Estimated hours', t: 'number' }, { k: 'actual', l: 'Actual hours', t: 'number' },
      { k: 'dep', l: 'Waits for', t: 'select', o: DB.tasks.filter(x => x.id !== t?.id && !x.archived && x.status !== 'Done' && (!pid || x.pid === pid)).slice(0, 200).map(x => [x.id, x.title.slice(0, 70)]), blank: 'Nothing' },
      { k: 'delay', l: 'Reason the deadline moved (if it did)', full: 1 }, { k: 'desc', l: 'Description', t: 'textarea' }
    ], t || preset, o => {
      if (t && o.due !== t.due && !t.origDue) o.origDue = t.due;            // the original deadline stays visible
      if (t) { const was = t.status; Object.assign(t, o); if (was !== 'Done' && t.status === 'Done') HA.act('task', 'Task completed: ' + t.title, t.pid); }
      else { const nt = Object.assign({ id: HA.nid('t'), subs: [], comments: [], archived: false, created: HA.today(), origDue: o.due, by: DB.me }, o); DB.tasks.unshift(nt); HA.act('task', `Task assigned to ${HA.first(o.who) || 'nobody yet'}: ${o.title}`, o.pid); if (HA._pendingAssign) { DB.assigned[HA._pendingAssign] = { who: o.who, t: nt.id }; HA.logDecision?.(`Delegated to ${HA.first(o.who) || 'nobody yet'}: ${o.title}`); HA._pendingAssign = null; } }
    }, { wide: 1, del: t ? () => { DB.tasks = DB.tasks.filter(x => x.id !== t.id); } : null });
  };

  HA.F.milestone = (m, pid) => HA.form(m ? 'Edit milestone' : 'Add milestone', [
    { k: 'name', l: 'Milestone', req: 1 }, { k: 'due', l: 'Due date', t: 'date', req: 1, def: HA.today() }
  ], m, o => { if (m) Object.assign(m, o); else { DB.milestones.push(Object.assign({ id: HA.nid('m'), pid, done: false }, o)); HA.act('milestone', 'Milestone added: ' + o.name, pid); } }, { del: m ? () => { DB.milestones = DB.milestones.filter(x => x.id !== m.id); DB.tasks.forEach(t => { if (t.mid === m.id) t.mid = ''; }); } : null });

  HA.F.expense = (e, preset) => HA.form(e ? 'Edit expense' : 'Add expense', [
    { k: 'date', l: 'Date', t: 'date', req: 1, def: HA.today() }, { k: 'cat', l: 'Category', t: 'select', o: HA.EXP_CATS },
    { k: 'amt', l: 'Amount (₹)', t: 'number', req: 1 }, { k: 'pid', l: 'Project', t: 'select', o: HA.oProj(), blank: 'Studio overhead' },
    { k: 'note', l: 'Note', full: 1 }
  ], e || preset, o => { if (!(o.amt > 0)) { HA.$('ferr').textContent = 'Amount must be more than zero.'; return false; } if (e) Object.assign(e, o); else { DB.expenses.push(Object.assign({ id: HA.nid('e') }, o)); HA.act('expense', `Expense ${HA.inr(o.amt)}: ${o.cat}`, o.pid); } }, { del: e ? () => { DB.expenses = DB.expenses.filter(x => x.id !== e.id); } : null });

  HA.F.invoice = (inv, preset) => {
    const d = inv ? Object.assign({}, inv, { desc: inv.items[0]?.d, amt: inv.items[0]?.amt, sent: inv.sent ? 'Sent' : 'Draft' }) : Object.assign({ gst: DB.settings.gst, date: HA.today() }, preset);
    if (!inv && !d.due) { const x = HA.pd(d.date) || HA.pd(HA.today()); x.setDate(x.getDate() + 15); d.due = HA.iso(x); }
    HA.form(inv ? 'Edit invoice ' + inv.no : 'Generate invoice', [
      { k: 'pid', l: 'Project', t: 'select', o: HA.oProj(), blank: 'Choose project', req: 1 }, { k: 'cat', l: 'Income category', t: 'select', o: HA.INCOME_CATS },
      { k: 'date', l: 'Invoice date', t: 'date', req: 1 }, { k: 'due', l: 'Due date', t: 'date', req: 1 },
      { k: 'desc', l: 'Description', req: 1, full: 1 }, { k: 'amt', l: 'Amount before GST (₹)', t: 'number', req: 1 },
      { k: 'gst', l: 'GST %', t: 'select', o: [['0', 'No GST'], ['5', '5%'], ['12', '12%'], ['18', '18%']], def: String(DB.settings.gst) }, { k: 'sent', l: 'Status', t: 'select', o: ['Draft', 'Sent'], def: 'Draft' }
    ], d, o => {
      if (!(o.amt > 0)) { HA.$('ferr').textContent = 'Amount must be more than zero.'; return false; }
      const p = HA.proj(o.pid), rec = { pid: o.pid, cid: p.client, cat: o.cat, date: o.date, due: o.due, items: [{ d: o.desc, amt: o.amt }], gst: +o.gst, sent: o.sent === 'Sent' };
      if (inv) Object.assign(inv, rec);
      else { const n = DB.invoices.length + 101; const ni = Object.assign({ id: HA.nid('i'), no: DB.settings.prefix + o.date.slice(2, 4) + '-' + n, payments: [] }, rec); DB.invoices.push(ni); HA._onInvoice?.(ni); HA.act('invoice', `Invoice raised for ${p.name}: ${HA.inr(o.amt)} + GST`, o.pid); }
    }, { del: inv ? () => { DB.invoices = DB.invoices.filter(x => x.id !== inv.id); } : null });
  };
  HA.F.payment = inv => { const t = HA.invT(inv); HA.form('Record payment for ' + inv.no, [
    { k: 'amt', l: 'Amount received (₹)', t: 'number', req: 1, def: t.due }, { k: 'd', l: 'Date received', t: 'date', req: 1, def: HA.today() },
    { k: 'mode', l: 'Mode', t: 'select', o: ['NEFT', 'RTGS', 'UPI', 'Cheque', 'Cash'] }
  ], null, o => { if (!(o.amt > 0)) { HA.$('ferr').textContent = 'Amount must be more than zero.'; return false; } if (o.amt > t.due + 1) { HA.$('ferr').textContent = 'That is more than the ' + HA.inr(t.due) + ' still due.'; return false; } inv.payments.push(o); inv.sent = true; HA.act('payment', `Payment received: ${HA.inr(o.amt)} on ${inv.no} (${HA.prname(inv.pid)})`, inv.pid); }, { sub: `Balance due ${HA.inr(t.due)} of ${HA.inr(t.total)}` }); };

  // ---------- document files: private storage in the live app ----------
  // Each revision is its own file: docs/<document id>/<revision>-<name>. A file waits on this device (IndexedDB)
  // until it has reached storage, so a dropped connection or a closed tab does not lose it.
  HA.DOCMAX = 50 * 1048576;   // the free plan's limit per file
  HA.docFiles = {
    live: () => !!(HA.sb && HA.member),
    path: (id, rev, f) => HA.safePath(`docs/${id}/${rev}-${(String(f.name || '').normalize('NFKD').replace(/[^\w. -]+/g, '').replace(/\s+/g, '-').replace(/^\.+/, '').slice(-120)) || 'file'}`),
    q() { try { return JSON.parse(localStorage.getItem('ha-docq') || '[]'); } catch (e) { return []; } },
    setq(q) { try { localStorage.setItem('ha-docq', JSON.stringify(q)); } catch (e) { } },
    mine: () => HA.docFiles.q().filter(i => !i.by || i.by === HA.member?.email),
    state(path) { const x = HA.docFiles.q().find(i => i.path === path); return !x ? 'stored' : x.err ? 'failed' : 'waiting'; },
    err: path => (HA.docFiles.q().find(i => i.path === path) || {}).err || '',
    async add(path, file) {
      await HA.SI.idb.put('doc:' + path, file);
      const q = HA.docFiles.q(); if (!q.some(i => i.path === path)) q.push({ path, type: file.type || 'application/octet-stream', by: HA.member?.email || '' }); HA.docFiles.setq(q);
      HA.docFiles.kick();
    },
    async kick(force) {
      const F = HA.docFiles; if (!F.live() || !navigator.onLine) return; if (F.busy) { F.again = true; return; } F.busy = true; F.again = false; let changed = false;
      try {
        for (const it of F.q()) {
          if (it.by && it.by !== HA.member?.email) continue;   // queued by someone else on this device: only they send it
          if (it.err && !force) continue;
          const blob = await HA.SI.idb.get('doc:' + it.path);
          const done = () => { F.setq(F.q().filter(i => i.path !== it.path)); HA.SI.idb.del('doc:' + it.path); changed = true; };
          if (!blob) { F.setq(F.q().map(i => i.path === it.path ? Object.assign(i, { err: 'The file is no longer on this device. Upload it again.' }) : i)); changed = true; continue; }
          const { error } = await HA.sb.storage.from('studio-docs').upload(it.path, blob, { contentType: HA.safeType(it.type, it.path), upsert: false });
          if (!error || /exists|duplicate/i.test(error.message || '')) { done(); continue; }
          const msg = error.message || String(error), net = HA.isNetErr ? HA.isNetErr(error) : /fetch|network|timeout|load failed/i.test(msg);
          if (net) break;                                   // try again later, keep the order
          F.setq(F.q().map(i => i.path === it.path ? Object.assign(i, { err: /size|large/i.test(msg) ? 'Too large for storage (50 MB limit).' : msg }) : i)); changed = true;
        }
      } catch (e) { console.warn('doc upload', e); }
      F.busy = false; if (changed) HA.render?.(); if (F.again) F.kick();
    },
    // the file itself (this device's queued copy, or the stored one), for work done in the browser such as stamping
    async blob(path) {
      const local = await HA.SI.idb.get('doc:' + path).catch(() => null);
      if (local) return local;
      const { data, error } = await HA.sb.storage.from('studio-docs').download(path);
      if (error) throw error; return data;
    },
    async url(path, name) {
      const local = await HA.SI.idb.get('doc:' + path).catch(() => null);
      if (local) return URL.createObjectURL(local);
      const { data, error } = await HA.sb.storage.from('studio-docs').createSignedUrl(path, 600, name ? { download: name } : undefined);
      if (error) throw error; return data.signedUrl;
    }
  };
  setInterval(() => HA.docFiles.kick(), 20000); addEventListener('online', () => HA.docFiles.kick()); setTimeout(() => HA.docFiles.kick(), 3000);

  // ---------- renders at screen size ----------
  HA.RENDER_PX = 2000;
  HA.isRenderCat = c => /render|visuali/i.test(String(c || ''));
  HA.shrinkImage = async (file, px = HA.RENDER_PX, q = 0.85) => {
    const bmp = await createImageBitmap(file), k = Math.min(1, px / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', q));
    if (!b) throw new Error('could not shrink'); return k < 1 || b.size < file.size ? b : file;   // larger than 2000 px: always reduced
  };

  HA.F.doc = (preset) => HA.form('Upload document', [
    { k: 'files', l: 'Files (you can pick several)', t: 'file', req: 1, full: 1, multi: 1 }, { k: 'cat', l: 'Category', t: 'select', o: HA.DOC_CATS },
    { k: 'pid', l: 'Project', t: 'select', o: HA.oProj(), blank: 'No project' }, { k: 'cid', l: 'Client', t: 'select', o: HA.oContacts(), blank: 'No client' },
    { k: 'access', l: 'Who can see it', t: 'select', o: HA.ACCESS, def: 'Project team' }, { k: 'tags', l: 'Tags (comma separated)' }
  ], preset, o => {
    const empty = [...o.files].find(f => !f.size);
    if (empty) { HA.$('ferr').textContent = `${empty.name} is empty (0 bytes). Check the file and choose it again.`; return false; }
    const skp = [...o.files].find(f => /\.(skp|skb)$/i.test(f.name));   // SketchUp models stay where they are kept: the project has a link to them
    if (skp) { HA.$('ferr').textContent = `${skp.name} is a SketchUp model. Models are not uploaded: add a link to where it is kept (project, Drawing register, SketchUp link).`; return false; }
    const big = [...o.files].find(f => f.size > HA.DOCMAX);
    if (big) { HA.$('ferr').textContent = `${big.name} is ${(big.size / 1048576).toFixed(0)} MB. Files can be up to ${HA.DOCMAX / 1048576} MB; split the set or save it as a smaller PDF.`; return false; }
    const live = HA.docFiles.live();
    HA.blobFiles = HA.blobFiles || {};
    for (const f0 of o.files) {
      // renders and visualisations are kept at screen size (Harsha, 30 Dec): about 2000 px, a few hundred KB, not 20 MB
      const shrink = HA.isRenderCat(o.cat) && /^image\/(jpeg|png|webp)$/.test(f0.type) && f0.size > 700e3;
      const f = shrink ? new File([f0], f0.name.replace(/\.(png|webp|jpe?g)$/i, '') + '.jpg', { type: 'image/jpeg' }) : f0;
      const ex = DB.docs.find(d => d.name === f.name && d.pid === o.pid);
      const size = f.size > 1e6 ? (f.size / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(f.size / 1e3)) + ' KB';
      if (f.type.startsWith('image/') || f.type === 'application/pdf') { HA.blobs = HA.blobs || {}; HA.blobs[(ex?.id || '') + f.name] = URL.createObjectURL(f0); HA.blobFiles[(ex?.id || '') + f.name] = f0; }
      const put = (path, rec) => { if (!shrink) return HA.docFiles.add(path, f0); HA.shrinkImage(f0).then(b => { if (rec) { rec.size = b.size > 1e6 ? (b.size / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b.size / 1e3)) + ' KB'; rec.note = 'Reduced to ' + HA.RENDER_PX + ' px for storage'; } HA.docFiles.add(path, b); HA.save(); }).catch(() => HA.docFiles.add(path, f0)); };
      if (ex) { const r = 'R' + (ex.revs.length), file = live ? HA.docFiles.path(ex.id, r, f) : undefined; ex.revs.push({ rev: r, date: HA.today(), by: DB.me, note: 'New upload', file }); ex.rev = r; ex.date = HA.today(); ex.by = DB.me; ex.size = size; ex.mime = f.type; if (file) { ex.file = file; put(file, ex); } HA.act('drawing', `${ex.name} revised to ${r}`, ex.pid); }
      else { const d = { id: HA.nid('d'), name: f.name, cat: o.cat, pid: o.pid, cid: o.cid || (o.pid ? HA.proj(o.pid).client : ''), tags: o.tags ? o.tags.split(',').map(s => s.trim()).filter(Boolean) : [], rev: 'R0', by: DB.me, date: HA.today(), access: o.access, size, mime: f.type, revs: [{ rev: 'R0', date: HA.today(), by: DB.me, note: 'First issue' }] }; if (live) { d.file = d.revs[0].file = HA.docFiles.path(d.id, 'R0', f); put(d.file, d); } DB.docs.unshift(d); HA.act('drawing', 'Uploaded ' + d.name, d.pid); if (HA.blobs[f.name]) { HA.blobs[d.id] = HA.blobs[f.name]; HA.blobFiles[d.id] = HA.blobFiles[f.name]; } }
    }
  }, { sub: 'Uploading a file with the same name to the same project adds a new revision.' });

  HA.F.visit = (v, pid, rec) => HA.form(v ? 'Site visit' : rec ? 'Record site visit' : 'Plan site visit', [
    { k: 'pid', l: 'Project', t: 'select', o: HA.oProj(), blank: 'Choose project', req: 1, def: pid }, { k: 'date', l: 'Date', t: 'date', req: 1, def: HA.today() },
    { k: 'who', l: 'Visited by', t: 'select', o: HA.oTeam(), def: DB.me }, { k: 'status', l: 'Status', t: 'select', o: ['Planned', 'Completed'], def: rec ? 'Completed' : 'Planned' },
    { k: 'purpose', l: 'Purpose', req: 1, full: 1 }, { k: 'notes', l: 'Observations and instructions', t: 'textarea' }
  ], v, o => { const was = v?.status; if (v) Object.assign(v, o); else { v = Object.assign({ id: HA.nid('v') }, o); DB.visits.push(v); } if (o.status === 'Completed' && was !== 'Completed') HA.act('visit', `Site visit completed: ${o.purpose}`, o.pid); }, { del: v ? () => { DB.visits = DB.visits.filter(x => x.id !== v.id); } : null });

  HA.F.member = m => HA.form(m ? 'Edit team member' : 'Invite team member', [
    { k: 'name', l: 'Full name', req: 1 }, { k: 'email', l: 'Email', t: 'email', req: 1 }, { k: 'role', l: 'Role', t: 'select', o: HA.ROLES, def: 'Junior Architect' }
  ], m, o => { if (m) Object.assign(m, o); else { const cols = ['#7a5c8c', '#3d6f8c', '#8c6a3d', '#5c8c6a', '#8c3d5c']; DB.team.push(Object.assign({ id: HA.nid('u'), color: cols[DB.team.length % 5], invited: true }, o)); HA.act('team', `Invited ${o.name} as ${o.role}`, ''); } }, { sub: m ? '' : 'In the live app this sends an email invitation. In this demo the member is added straight away.' });

  // ---------- shell ----------
  HA.MODS = [['actions', 'Action Centre', 'bolt'], ['overview', 'Command centre', 'home'], ['crm', 'CRM and clients', 'users'], ['projects', 'Project tracker', 'proj'], ['calendar', 'Appointments', 'cal'], ['tasks', 'Tasks and to-do', 'check'], ['marketing', 'Marketing and portfolio', 'mega'], ['finance', 'Finance tracker', 'rupee'], ['documents', 'Documents and contracts', 'file'], ['reports', 'Reports and analytics', 'chart'], ['team', 'Team', 'team'], ['pcs', 'Office PCs', 'pc'], ['settings', 'Settings', 'gear']];
  HA.notifs = () => {
    const me = DB.me, boss = HA.isBoss(), N = [];
    DB.tasks.filter(t => HA.overdue(t) && (boss || t.who === me)).forEach(t => N.push({ k: 'to' + t.id, t: 'Overdue task: ' + t.title, s: HA.first(t.who) + ' · due ' + HA.fd(t.due), h: 'tasks', o: HA.days(t.due) }));
    if (HA.can('finance')) DB.invoices.forEach(i => { const x = HA.invT(i); if (x.status === 'Overdue') N.push({ k: 'io' + i.id, t: `Payment overdue: ${i.no}`, s: `${HA.prname(i.pid)} · ${HA.inr(x.due)}`, h: 'finance', o: HA.days(i.due) }); });
    DB.appts.filter(a => a.status === 'Scheduled' && HA.days(a.date) >= 0 && HA.days(a.date) <= 1 && (boss || a.who.includes(me))).forEach(a => N.push({ k: 'ap' + a.id + a.date, t: `${HA.rel(a.date)} ${a.time}: ${a.title}`, s: a.type + (a.loc ? ' · ' + a.loc : ''), h: 'calendar', o: 0 }));
    DB.contacts.filter(c => c.follow && HA.days(c.follow) <= 0 && (boss || c.owner === me)).forEach(c => N.push({ k: 'fu' + c.id + c.follow, t: 'Follow up: ' + c.name, s: HA.days(c.follow) === 0 ? 'Due today' : 'Was due ' + HA.fd(c.follow), h: 'crm', o: HA.days(c.follow) }));
    DB.leads.filter(l => l.stage === 'New Inquiry' && HA.days(l.created) >= -3).forEach(l => N.push({ k: 'nl' + l.id, t: 'New inquiry: ' + l.title, s: HA.cname(l.cid), h: 'crm', o: 1 }));
    return N.sort((a, b) => a.o - b.o);
  };
  HA.shell = () => {
    const cur = (location.hash.slice(1) || 'overview').replace(/^p-.*/, 'projects');
    const acN = HA.actionItems ? HA.actionItems().length : 0, acC = HA.actionItems ? HA.actionItems().filter(i => i.pri === 0).length : 0;
    $('nav').innerHTML = HA.MODS.filter(m => HA.can(m[0])).map(m => `<a href="#${esc(m[0])}" class="${cur === m[0] ? 'on' : ''} ${m[0] === 'actions' ? 'acnav' : ''}" title="${esc(m[1])}">${HA.icon(m[2])}<span class="lbl">${m[1]}</span>${m[0] === 'actions' && acN ? `<span class="nb ${acC ? 'crit' : ''}">${acN}</span>` : ''}</a>${m[0] === 'actions' ? '<div class="navsep"></div>' : ''}`).join('');
    const ab = $('acbtn'); if (ab) { ab.hidden = !HA.can('actions'); ab.innerHTML = `${HA.icon('bolt')}<span class="lbl">Action Centre</span><span class="nb ${acC ? 'crit' : ''}">${acN}</span>`; }
    const me = HA.me(); $('pbtn').textContent = String(me.name || '').split(' ').map(w => w[0] || '').slice(0, 2).join(''); $('pbtn').style.background = HA.col(me.color, 'var(--ink)');
    const n = HA.notifs().filter(x => !DB.read.includes(x.k)).length; $('nbadge').hidden = !n; $('nbadge').textContent = n;
    const qc = HA.QUICK.filter(q => !q[2] || HA.can(q[2]));
    $('qcmenu').innerHTML = qc.map(q => `<button data-q="${esc(q[0])}">${HA.icon('plus')}${q[1]}</button>`).join('');
  };
  HA.QUICK = [['approvals', 'Review pending approvals', 'actions'], ['task', 'Assign a task'], ['appt', 'Schedule a meeting'], ['visit', 'Record a site visit'], ['client', 'Add a client'], ['project', 'Create a project'], ['invoice', 'Create an invoice', 'finance'], ['doc', 'Upload a document'], ['lead', 'Log a new inquiry'], ['expense', 'Add an expense', 'finance']];
  HA.quick = k => ({ approvals: () => { HA.ui.act = { cat: 'Approvals' }; location.hash = 'actions'; if (location.hash === '#actions') HA.render(); }, visit: () => HA.F.visit(null, '', 1), client: () => HA.F.client(), project: () => HA.F.project(), lead: () => HA.F.lead(), appt: () => HA.F.appt(), task: () => HA.F.task(), expense: () => HA.F.expense(), invoice: () => HA.F.invoice(), doc: () => HA.F.doc() })[k]?.();
  HA.search = q => {
    q = q.toLowerCase().trim(); if (q.length < 2) return [];
    const R = [], hit = s => String(s || '').toLowerCase().includes(q);
    DB.projects.filter(p => hit(p.name) || hit(p.code) || hit(p.site)).forEach(p => R.push(['Project', p.name, p.code, '#p-' + p.id]));
    if (HA.can('crm')) DB.contacts.filter(c => hit(c.name) || hit(c.req) || hit(c.email)).forEach(c => R.push(['Contact', c.name, c.cat, '', 'contact:' + c.id]));
    DB.tasks.filter(t => hit(t.title)).forEach(t => R.push(['Task', t.title, HA.first(t.who), '', 'task:' + t.id]));
    DB.docs.filter(d => HA.docVisible(d) && (hit(d.name) || d.tags.some(hit))).forEach(d => R.push(['Document', d.name, d.rev, '', 'doc:' + d.id]));
    DB.appts.filter(a => hit(a.title)).forEach(a => R.push(['Meeting', a.title, HA.fd(a.date), '', 'appt:' + a.id]));
    if (HA.can('finance')) DB.invoices.filter(i => hit(i.no)).forEach(i => R.push(['Invoice', i.no, HA.prname(i.pid), '', 'inv:' + i.id]));
    return R.slice(0, 14);
  };
})();
