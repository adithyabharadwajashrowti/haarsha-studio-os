// Live-mode extras: sync status, sign out, and hiding demo-only bits.
(function () {
  const $ = HA.$;
  HA.A.signout = () => HA.signOut ? HA.signOut() : null;
  if (HA.mode !== 'live') return;
  const bar = $('demobar'); if (bar) bar.remove();
  const tb = document.querySelector('.tbtns');
  if (tb && !$('syncpill')) { const s = document.createElement('span'); s.id = 'syncpill'; s.className = 'syncpill'; s.setAttribute('role', 'status'); tb.prepend(s); }
  const paint = st => {
    const el = $('syncpill'); if (!el) return;
    const M = { saved: ['Saved', 'ok'], saving: ['Saving…', ''], offline: ['Offline · will retry', 'off'] }[st.status] || ['', ''];
    el.textContent = M[0]; el.className = 'syncpill ' + M[1]; el.title = st.err || 'All changes are saved to the studio database.';
  };
  document.addEventListener('ha:sync', e => paint(e.detail));
  if (HA.live) paint(HA.live);
})();
