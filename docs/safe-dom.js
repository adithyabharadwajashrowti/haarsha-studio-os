// Small page behaviours that used to be inline handlers. With the Content Security Policy in index.html and
// inspect.html, inline scripts and on*="" attributes do not run, so anything injected into the page stays inert.
(function () {
  'use strict';
  // Do not run inside another site's frame (clickjacking). GitHub Pages cannot send X-Frame-Options or frame-ancestors.
  if (window.top !== window.self) {
    let same = false;
    try { same = window.top.location.origin === window.location.origin; } catch (e) { same = false; }
    if (!same) {
      document.documentElement.style.display = 'none';
      try { window.top.location = window.self.location.href; } catch (e) { /* the frame stays blank */ }
      return;
    }
  }
  // stacked tables on phones: label each cell with its column heading
  new MutationObserver(() => {
    for (const c of document.querySelectorAll('.stack td:not([data-l])')) {
      let i = 0, p = c; while ((p = p.previousElementSibling)) i += p.colSpan;
      c.dataset.l = c.closest('table')?.rows[0]?.cells[i]?.textContent || '';
    }
  }).observe(document, { childList: true, subtree: true });

  document.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('[data-reload], a.skip');
    if (!t) return;
    if (t.matches('[data-reload]')) { location.reload(); return; }
    e.preventDefault(); document.getElementById('main')?.focus();          // "Skip to content"
  });
  document.addEventListener('input', e => {                                 // before/after photo comparison slider
    const t = e.target; if (t.matches && t.matches('input[data-cmp]')) t.parentNode.style.setProperty('--x', (+t.value || 0) + '%');
  });
  document.addEventListener('focusin', e => { if (e.target.matches && e.target.matches('[data-selectall]')) e.target.select(); });
  document.addEventListener('loadedmetadata', e => {                       // evidence videos open at the moment that was flagged
    const v = e.target; if (v.tagName === 'VIDEO' && v.dataset.t0) { const t = Number(v.dataset.t0); if (isFinite(t) && t > 0) v.currentTime = t; }
  }, true);
})();
