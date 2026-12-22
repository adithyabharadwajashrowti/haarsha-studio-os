// Studio OS as a phone and desktop app: registers the offline helper and offers "Install app".
(function () {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => { });
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone) { document.documentElement.classList.add('app'); return; }
  let ev = null;
  const seen = () => { try { return localStorage.getItem('ha-install-dismissed'); } catch (e) { return 1; } };
  const bar = html => {
    if (seen() || document.getElementById('installbar')) return;
    const b = document.createElement('div'); b.id = 'installbar'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Install the app');
    b.innerHTML = `<img src="icons/icon-192.png" alt="" width="36" height="36"><span>${html}</span><button id="ibok" hidden>Install</button><button id="ibx" aria-label="Not now">Not now</button>`;
    document.body.appendChild(b);
    document.getElementById('ibx').onclick = () => { try { localStorage.setItem('ha-install-dismissed', 1); } catch (e) { } b.remove(); };
    return b;
  };
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); ev = e;
    const b = bar('<b>Studio OS app</b> Install it on this phone or computer: opens from the home screen, full screen.'); if (!b) return;
    const ok = document.getElementById('ibok'); ok.hidden = false;
    ok.onclick = async () => { ev.prompt(); const r = await ev.userChoice; if (r.outcome === 'accepted') b.remove(); };
  });
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
  if (ios) setTimeout(() => bar('<b>Install Studio OS:</b> tap <b>Share</b> <span aria-hidden="true">⬆︎</span> then <b>Add to Home Screen</b>.'), 4000);
  window.HA_install = () => { if (ev) ev.prompt(); else if (ios) alert('Tap Share, then Add to Home Screen.'); else alert('Use your browser menu → Install app (or Add to Home screen).'); };
})();
