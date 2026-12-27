// App shell for phones and the installed app: bottom tab bar, "New" sheet, full-width search,
// gentle page transitions, and a few comforts (scroll to top on re-tap, safe areas, haptic tick).
(function () {
  const $ = id => document.getElementById(id), esc = HA.esc;
  const TABS = [['overview', 'Home', 'home'], ['actions', 'Actions', 'bolt'], ['new', 'New', 'plus'], ['projects', 'Projects', 'proj'], ['more', 'More', 'menu']];
  const bar = document.createElement('nav');
  bar.id = 'tabbar'; bar.setAttribute('aria-label', 'Main');
  document.body.appendChild(bar);
  const tick = () => { try { navigator.vibrate?.(8); } catch (e) { } };

  const paint = () => {
    const cur = (location.hash.slice(1) || 'overview').replace(/^p-.*/, 'projects');
    const n = HA.actionItems ? HA.actionItems().length : 0, crit = HA.actionItems ? HA.actionItems().filter(i => i.pri === 0).length : 0;
    bar.innerHTML = TABS.filter(t => t[0] === 'new' || t[0] === 'more' || HA.can(t[0])).map(([k, l, i]) => k === 'new'
      ? `<button class="tbnew" data-tb="new" aria-label="Create something new">${HA.icon(i)}</button>`
      : `<${k === 'more' ? 'button' : 'a href="#' + k + '"'} data-tb="${esc(k)}" class="${cur === k || (k === 'more' && !['overview', 'actions', 'projects'].includes(cur)) ? 'on' : ''}"${cur === k ? ' aria-current="page"' : ''}>${HA.icon(i)}<span>${l}</span>${k === 'actions' && n ? `<b class="${crit ? 'crit' : ''}">${n > 99 ? '99+' : n}</b>` : ''}</${k === 'more' ? 'button' : 'a'}>`).join('');
  };
  const baseShell = HA.shell;
  HA.shell = () => { baseShell(); paint(); };

  // "New" as a bottom sheet with the same quick actions as the desktop menu
  const sheet = () => {
    const Q = HA.QUICK.filter(q => !q[2] || HA.can(q[2]));
    HA.openPanel(`<h2>Create</h2><div class="qsheet">${Q.map(q => `<button data-q="${esc(q[0])}">${HA.icon(q[0] === 'approvals' ? 'bolt' : 'plus')}<span>${esc(q[1])}</span></button>`).join('')}${HA.can('projects') ? `<a href="inspect.html">${HA.icon('cal')}<span>Start a site inspection</span></a>` : ''}</div>`, { sheet: 1 });
    document.querySelector('#layer .mo')?.classList.add('sheet');
  };
  bar.addEventListener('click', e => {
    const b = e.target.closest('[data-tb]'); if (!b) return;
    const k = b.dataset.tb; tick();
    if (k === 'new') { e.preventDefault(); sheet(); return; }
    if (k === 'more') { e.preventDefault(); setTimeout(() => $('side').classList.add('open'), 0); return; }   // after the shell's "tap outside closes the menu" handler
    if (location.hash === '#' + k) { e.preventDefault(); scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
  });
  // quick actions from the sheet: close the sheet first, then open the form
  document.addEventListener('click', e => { const q = e.target.closest('#layer .qsheet [data-q]'); if (q) { e.stopPropagation(); HA.close(); setTimeout(() => HA.quick(q.dataset.q), 30); } }, true);

  // pop-ups slide up from the bottom on phones
  const baseOpen = HA.openPanel;
  HA.openPanel = (html, opt = {}) => { baseOpen(html, opt); const m = document.querySelector('#layer .mo'); if (m && !opt.drawer) m.classList.add('sheet'); };

  // search: on phones the icon opens a full-width field
  const s = document.querySelector('.topbar .search');
  s?.addEventListener('click', () => { if (innerWidth <= 760) { s.classList.add('open'); $('gsearch').focus(); } });
  $('gsearch')?.addEventListener('blur', () => setTimeout(() => { if (!$('gsearch').value) s.classList.remove('open'); }, 150));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') s?.classList.remove('open'); });

  // page transition
  addEventListener('hashchange', () => { const m = $('main'); m.classList.remove('enter'); void m.offsetWidth; m.classList.add('enter'); });

  // shorter demo notice on phones
  const db = $('demobar'); if (db) { const sp = db.querySelector('span'); if (sp) sp.dataset.short = 'Demo workspace with sample data.'; }

  // appearance: follows the phone unless chosen
  const setTheme = t => { const r = document.documentElement; if (t === 'auto') delete r.dataset.theme; else r.dataset.theme = t; try { localStorage.setItem('ha-theme', t); } catch (e) { }
    const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches); document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#141311' : '#1c1b18'); };
  try { setTheme(localStorage.getItem('ha-theme') || 'auto'); } catch (e) { }
  HA.A.theme = el => { setTheme(el.dataset.id); el.closest('.seg')?.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === el)); };

  paint();
})();
