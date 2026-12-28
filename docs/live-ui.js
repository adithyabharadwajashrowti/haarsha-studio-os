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
    const since = st.cachedAt ? ' · data from ' + new Date(st.cachedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
    const M = HA.own({ saved: ['Saved', 'ok'], saving: ['Saving…', ''], offline: ['Offline · changes kept on this device' + since, 'off'], cached: ['Offline' + since, 'off'],
      signin: ['Sign in again to save', 'off'], reload: ['Access changed · reloading', 'off'] }, st.status) || ['', ''];
    el.textContent = M[0]; el.className = 'syncpill ' + M[1];
    el.title = st.status === 'saved' ? 'All changes are saved to the studio database.' : st.status === 'signin' ? 'Your sign-in has expired. Your changes are kept on this device; sign in again to send them.' : st.status === 'cached' || st.status === 'offline' ? 'No connection. You can keep working; changes are kept on this device and sent when the connection is back.' : '';
    if (st.status === 'signin') { el.setAttribute('role', 'button'); el.tabIndex = 0; el.onclick = () => HA.reSignIn?.(); el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') HA.reSignIn?.(); }; if (!st._told) { st._told = 1; HA.toast?.('Your sign-in has expired. Your changes are kept. Tap "Sign in again to save".'); } }
    else { el.setAttribute('role', 'status'); el.removeAttribute('tabindex'); el.onclick = null; el.onkeydown = null; }
  };
  document.addEventListener('ha:sync', e => paint(e.detail));
  if (HA.live) paint(HA.live);
})();
