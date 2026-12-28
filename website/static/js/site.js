// Haarsha Architects website: menu, project register preview, work filters, lightbox, enquiry form.
(function () {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const fine = matchMedia('(pointer: fine)').matches;

  // menu
  const menu = $('#menu'), nav = $('#nav');
  if (menu) menu.addEventListener('click', () => { const o = nav.classList.toggle('open'); menu.setAttribute('aria-expanded', o); menu.textContent = o ? 'Close' : 'Menu'; });

  // register: photo follows the pointer on desktop
  $$('.reg').forEach(reg => {
    const prev = $('.regprev', reg); if (!prev || !fine) return;
    const im = $('img', prev);
    $$('.reglist a', reg).forEach(a => {
      a.addEventListener('mouseenter', () => { if (!a.dataset.img) return; im.src = a.dataset.img; prev.classList.add('on'); });
      a.addEventListener('mouseleave', () => prev.classList.remove('on'));
      a.addEventListener('mousemove', ev => { const x = Math.min(ev.clientX + 24, innerWidth - 320), y = Math.min(ev.clientY - 110, innerHeight - 250); prev.style.transform = `translate(${x}px, ${Math.max(10, y)}px)`; });
    });
  });

  // work: filter by type and switch view, remembered in the address
  const wgrid = $('#wgrid');
  if (wgrid) {
    const q = new URLSearchParams(location.search);
    let f = q.get('type') || 'all', v = q.get('view') || 'grid';
    const apply = () => {
      $$('[data-f]').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === f));
      $$('[data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v));
      let shown = 0;
      $$('#wgrid .card, #wlist li').forEach(el => { const ok = f === 'all' || el.dataset.cat === f; el.hidden = !ok; if (ok && el.matches('.card')) shown++; });
      $('#wgrid').hidden = v !== 'grid'; $('#wlist').hidden = v !== 'list'; $('#wempty').hidden = shown > 0;
      const u = new URL(location); f === 'all' ? u.searchParams.delete('type') : u.searchParams.set('type', f); v === 'grid' ? u.searchParams.delete('view') : u.searchParams.set('view', v); history.replaceState(null, '', u);
    };
    $$('[data-f]').forEach(b => b.addEventListener('click', () => { f = b.dataset.f; apply(); }));
    $$('[data-v]').forEach(b => b.addEventListener('click', () => { v = b.dataset.v; apply(); }));
    if (![...$$('[data-f]')].some(b => b.dataset.f === f)) f = 'all';
    apply();
  }

  // lightbox
  const lb = $('#lb'), galData = $('#gal');
  if (lb && galData) {
    const G = JSON.parse(galData.textContent); let i = 0, last = null;
    const show = k => { i = (k + G.length) % G.length; $('img', lb).src = G[i].src; $('img', lb).alt = G[i].alt; $('figcaption', lb).textContent = `${G[i].alt} (${i + 1} of ${G.length})`; };
    const open = k => { last = document.activeElement; show(k); lb.hidden = false; document.body.style.overflow = 'hidden'; $('.lbx', lb).focus(); };
    const close = () => { lb.hidden = true; document.body.style.overflow = ''; last && last.focus(); };
    $$('.gbtn').forEach(b => b.addEventListener('click', () => open(+b.dataset.i)));
    lb.addEventListener('click', ev => { const a = ev.target.closest('[data-lb]')?.dataset.lb; if (a === 'close' || ev.target === lb) close(); else if (a === 'prev') show(i - 1); else if (a === 'next') show(i + 1); });
    addEventListener('keydown', ev => { if (lb.hidden) return; if (ev.key === 'Escape') close(); if (ev.key === 'ArrowLeft') show(i - 1); if (ev.key === 'ArrowRight') show(i + 1); if (ev.key === 'Tab') { const B = $$('button', lb); const k = B.indexOf(document.activeElement); if (ev.shiftKey && k <= 0) { ev.preventDefault(); B[B.length - 1].focus(); } else if (!ev.shiftKey && k === B.length - 1) { ev.preventDefault(); B[0].focus(); } } });
    let sx = null; lb.addEventListener('touchstart', ev => { sx = ev.touches[0].clientX; }, { passive: true });
    lb.addEventListener('touchend', ev => { if (sx === null) return; const d = ev.changedTouches[0].clientX - sx; if (Math.abs(d) > 50) show(i + (d < 0 ? 1 : -1)); sx = null; });
  }

  // enquiry form
  const form = $('#enq');
  if (form) {
    const cfg = JSON.parse($('#enqcfg').textContent);
    const s1 = $('[data-step="1"]', form), s2 = $('[data-step="2"]', form), done = $('.done', form), steps = $$('.steps li', form);
    const val = n => (form.elements[n]?.value || '').trim();
    const err = (n, msg) => { const p = $(`.err[data-for="${n}"]`, form); if (p) p.textContent = msg || ''; };
    const q = new URLSearchParams(location.search), pre = q.get('type'), ref = q.get('ref');
    if (pre) { const r = $$('input[name=type]', form).find(x => x.value === pre); if (r) r.checked = true; }
    if (ref && form.elements.message && !form.elements.message.value) form.elements.message.value = `I saw ${ref} on your website. `;
    const branch = () => { const t = ($('input[name=type]:checked', form) || {}).value || ''; const interior = /interiors|office|retail|clinic/i.test(t); $('[data-show=size]', form).hidden = interior; $('[data-show=property]', form).hidden = !interior; };
    $$('input[name=type]', form).forEach(r => r.addEventListener('change', () => { err('type'); branch(); }));
    branch();
    const go = n => { s1.hidden = n !== 1; s2.hidden = n !== 2; steps.forEach((li, k) => li.toggleAttribute('aria-current', k === n - 1)); if (n === 2) steps[1].setAttribute('aria-current', 'step'); else steps[0].setAttribute('aria-current', 'step'); form.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); (n === 1 ? $('input[name=type]', form) : form.elements.name).focus({ preventScroll: true }); };
    $('[data-next]', form).addEventListener('click', () => { if (!$('input[name=type]:checked', form)) { err('type', 'Choose what you are planning.'); $('input[name=type]', form).focus(); return; } go(2); });
    $('[data-back]', form).addEventListener('click', () => go(1));
    $$('input, select, textarea', form).forEach(el => el.addEventListener('input', () => { el.classList.remove('bad'); $('.formerr', form).textContent = ''; }));

    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const fe = $('.formerr', form), bad = [];
      if (val('name').length < 2) bad.push(['name', 'your name']);
      if (val('phone').replace(/\D/g, '').length < 10) bad.push(['phone', 'a phone number with at least 10 digits']);
      if (val('email') && !/^\S+@\S+\.\S+$/.test(val('email'))) bad.push(['email', 'a valid email, or leave it empty']);
      if (!form.elements.consent.checked) bad.push(['consent', 'your agreement to be contacted']);
      if (bad.length) { bad.forEach(([n]) => form.elements[n].classList.add('bad')); fe.textContent = 'Please add ' + bad.map(b => b[1]).join(', ') + '.'; form.elements[bad[0][0]].focus(); return; }
      if (val('website')) return; // spam trap
      const E = { name: val('name'), phone: val('phone'), email: val('email'), project_type: ($('input[name=type]:checked', form) || {}).value || '', location: val('location'),
        size: val('size') || val('property'), timeline: val('timeline'), budget: val('budget'), message: val('message'), source: val('source'), page: location.pathname + location.search, consent: true };
      const btn = $('button[type=submit]', form); btn.disabled = true; btn.textContent = 'Sending…';
      let saved = false;
      if (cfg.supabaseUrl && cfg.supabaseAnonKey) {
        try {
          const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);   // a stalled connection falls back to WhatsApp/email
          const r = await fetch(cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/enquiries', { signal: ctl.signal, method: 'POST', headers: { apikey: cfg.supabaseAnonKey, Authorization: 'Bearer ' + cfg.supabaseAnonKey, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(E) });
          clearTimeout(t); saved = r.ok;
        } catch (e) { saved = false; }
      }
      const summary = [`New project enquiry from the website`, `Name: ${E.name}`, `Phone: ${E.phone}`, E.email && `Email: ${E.email}`, `Project: ${E.project_type}`, E.location && `Location: ${E.location}`, E.size && `Size or property: ${E.size}`, E.timeline && `Start: ${E.timeline}`, E.budget && `Budget: ${E.budget}`, E.message && `Notes: ${E.message}`].filter(Boolean).join('\n');
      const wa = `https://wa.me/${cfg.whatsapp}?text=${encodeURIComponent(summary)}`;
      const mail = `mailto:${cfg.email}?subject=${encodeURIComponent('Project enquiry: ' + E.project_type)}&body=${encodeURIComponent(summary)}`;
      s2.hidden = true; $('.steps', form).hidden = true; done.hidden = false;
      $('.donemsg', done).innerHTML = saved
        ? `We have your enquiry, ${escapeHtml(E.name.split(' ')[0])}. Harsha or a project architect will call or WhatsApp you on ${escapeHtml(E.phone)} within two working days.`
        : `Your enquiry is ready. Tap below to send it to us on WhatsApp, the fastest way to reach the studio, or <a href="${mail}">send it by email</a> instead.</p><p class="actions"><a class="btn" href="${wa}" target="_blank" rel="noopener">Send on WhatsApp</a>`;
      done.focus();
      btn.disabled = false; btn.textContent = 'Send enquiry';
    });
  }
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
})();
