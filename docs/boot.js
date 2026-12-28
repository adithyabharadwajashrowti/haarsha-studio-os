// Router, rendering and event wiring.
(function () {
  const $ = HA.$, esc = HA.esc;
  HA.render = () => {
    const h = location.hash.slice(1) || 'overview', mod = h.startsWith('p-') ? 'projects' : h;
    HA.safe('shell', () => HA.shell(), '');
    if (!HA.MODS.some(m => m[0] === mod)) { location.hash = 'overview'; return; }
    if (!HA.can(mod)) { $('main').innerHTML = HA.ph('Not available for your role', `${esc(HA.me().role)}s don't have access to this module. Switch role from your profile menu.`); return; }
    const sy = scrollY;
    $('main').innerHTML = HA.safe('screen ' + mod, () => h.startsWith('p-') ? HA.V.project(h.slice(2)) : HA.V[mod]());
    if (HA._keepScroll) scrollTo(0, sy); HA._keepScroll = true;
  };
  addEventListener('hashchange', () => { HA._keepScroll = false; ['qcmenu','npanel','pmenu','sres'].forEach(i => $(i).hidden = true); $('side').classList.remove('open'); HA.close(); HA.render(); scrollTo(0, 0); $('main').focus({ preventScroll: true }); });

  const hideMenus = except => ['qcmenu', 'npanel', 'pmenu', 'sres'].forEach(id => { if (id !== except) $(id).hidden = true; });
  const notifPanel = () => { const N = HA.notifs(), D = HA.db(); $('npanel').innerHTML = `<div class="row" style="justify-content:space-between;padding:6px 12px"><b style="font-weight:500">Notifications</b>${N.length ? '<button class="btn s g" data-a="readall" style="width:auto">Mark all read</button>' : ''}</div>${N.map(n => `<a class="ni ${D.read.includes(n.k) ? '' : 'unread'}" href="#${esc(n.h)}" data-nk="${esc(n.k)}">${esc(n.t)}<small>${esc(n.s)}</small></a>`).join('') || '<p class="muted" style="padding:12px">You are all caught up.</p>'}`; };
  const profMenu = () => { const me = HA.me(), D = HA.db(); $('pmenu').innerHTML = `<div class="mh"><b style="font-weight:500;color:var(--ink);font-size:15px">${esc(me.name)}</b><br>${esc(me.role)}</div><hr><a href="#settings">Workspace settings</a><a href="#team">Team</a>${matchMedia('(display-mode: standalone)').matches || navigator.standalone ? '' : '<button data-a="installapp">Install the app on this device</button>'}<a href="inspect.html">Site inspection app</a><div class="mh" style="margin-top:6px">Appearance</div><div class="seg mini" role="group" aria-label="Appearance" style="margin:0 10px 8px">${['auto', 'light', 'dark'].map(t => `<button data-a="theme" data-id="${esc(t)}" aria-pressed="${(document.documentElement.dataset.theme || 'auto') === t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>${HA.mode === 'live' && !HA.liveBoss() ? '' : `<hr><div class="mh">${HA.mode === 'live' ? 'Preview the app as' : 'View the app as'}</div>${D.team.map(m => `<button data-a="viewas" data-id="${esc(m.id)}">${HA.av(m.id)}<span>${esc(m.name.split(' ')[0])} · ${esc(m.role)}</span></button>`).join('')}`}${HA.mode === 'live' ? '<hr><button data-a="signout">Sign out</button>' : ''}`; };

  document.addEventListener('click', e => {
    const t = e.target;
    if (t.closest('#qcbtn')) { const m = $('qcmenu'); hideMenus('qcmenu'); m.hidden = !m.hidden; $('qcbtn').setAttribute('aria-expanded', !m.hidden); return; }
    if (t.closest('#nbtn')) { const m = $('npanel'); hideMenus('npanel'); notifPanel(); m.hidden = !m.hidden; return; }
    if (t.closest('#pbtn')) { const m = $('pmenu'); hideMenus('pmenu'); profMenu(); m.hidden = !m.hidden; return; }
    if (t.closest('#collapse')) { $('shell').classList.toggle('mini'); try { localStorage.setItem('ha-mini', $('shell').classList.contains('mini') ? 1 : ''); } catch (x) { } return; }
    if (t.closest('#mobnav')) { $('side').classList.toggle('open'); return; }
    const nk = t.closest('[data-nk]'); if (nk) { const D = HA.db(); if (!D.read.includes(nk.dataset.nk)) D.read.push(nk.dataset.nk); HA.save(); hideMenus(); HA.shell(); return; }
    const q = t.closest('[data-q]'); if (q) { hideMenus(); HA.quick(q.dataset.q); return; }
    const sr = t.closest('[data-sr]'); if (sr) { hideMenus(); $('gsearch').value = ''; const [k, id] = sr.dataset.sr.split(':'); HA.safe('open ' + k, () => HA.own(HA.A, { contact: 'contact', task: 'task', doc: 'doc', appt: 'appt', inv: 'inv' }[k])?.({ dataset: { id } }), null); return; }
    if (!t.closest('.qc') && !t.closest('.search')) hideMenus();
    if (t.matches('.ov[data-a="ovclose"]')) { HA.close(); return; }
    if (t.closest('.side') && t.closest('a')) $('side').classList.remove('open');
    if (!t.closest('#side') && $('side').classList.contains('open') && !t.closest('#mobnav')) $('side').classList.remove('open');
    const a = t.closest('[data-a]'); if (!a) return;
    const name = a.dataset.a;
    if (name === 'close') { if (a.tagName !== 'A') e.preventDefault(); HA.close(); return; }
    if (name === 'readall') { const D = HA.db(); HA.notifs().forEach(n => { if (!D.read.includes(n.k)) D.read.push(n.k); }); HA.save(); notifPanel(); HA.shell(); return; }
    if (name === 'ovclose') return;
    if (a.type === 'checkbox') { HA.safe('action ' + name, () => HA.own(HA.A, name)?.(a), null); return; }
    if (HA.own(HA.A, name)) { e.preventDefault(); HA.safe('action ' + name, () => HA.own(HA.A, name)(a), null); }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if ($('layer').innerHTML) HA.close(); hideMenus(); $('side').classList.remove('open'); }
    if (e.key === 'Enter' && e.target.matches('[tabindex="0"][data-a]')) { e.preventDefault(); HA.safe('action ' + e.target.dataset.a, () => HA.own(HA.A, e.target.dataset.a)?.(e.target), null); }
    if (e.key === '/' && !e.target.matches('input,textarea,select')) { e.preventDefault(); $('gsearch').focus(); }
    if (e.key === 'Enter' && e.target.id === 'gsearch') { const f = $('sres').querySelector('a,button'); f?.click(); }
  });
  // global search
  $('gsearch').addEventListener('input', e => {
    const R = HA.search(e.target.value), box = $('sres');
    if (e.target.value.trim().length < 2) { box.hidden = true; return; }
    hideMenus('sres');
    box.innerHTML = R.length ? R.map(r => r[3] ? `<a href="${esc(HA.safeUrl(r[3]) || '#')}" data-a="close">${esc(r[1])}<small>${r[0]} · ${esc(r[2])}</small></a>` : `<button data-sr="${esc(r[4])}">${esc(r[1])}<small>${r[0]} · ${esc(r[2])}</small></button>`).join('') : '<p class="muted" style="padding:10px;margin:0">No matches.</p>';
    box.hidden = false;
  });
  // filters and inputs inside views
  const keepFocus = (id, fn) => { const el = $(id), pos = el.selectionStart; fn(el.value); HA.render(); const n = $(id); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (x) { } } };
  document.addEventListener('input', e => {
    const id = e.target.id, u = HA.ui;
    if (id === 'pq') keepFocus(id, v => u.proj.q = v);
    else if (id === 'crmq') keepFocus(id, v => u.crm.q = v);
    else if (id === 'tq') keepFocus(id, v => u.tasks.q = v);
    else if (id === 'dq') keepFocus(id, v => u.docs.q = v);
  });
  document.addEventListener('change', e => {
    const t = e.target, id = t.id, u = HA.ui, D = HA.db();
    if (id === 'pcat') { u.proj.cat = t.value; HA.render(); }
    else if (id === 'crmcat') { u.crm.cat = t.value; HA.render(); }
    else if (id === 'tproj') { u.tasks.proj = t.value; HA.render(); }
    else if (id === 'dproj') { u.docs.proj = t.value; HA.render(); }
    else if (id === 'rtype') { u.rep.type = t.value; HA.render(); }
    else if (id === 'rfrom') { u.rep.from = t.value; HA.render(); }
    else if (id === 'rto') { u.rep.to = t.value; HA.render(); }
    else if (id === 'rproj') { u.rep.proj = t.value; HA.render(); }
    else if (id === 'lstage') { HA.moveLead(t.dataset.id, t.value); if (t.value !== 'Project Confirmed' || D.leads.find(l => l.id === t.dataset.id).pid) HA.A.lead({ dataset: { id: t.dataset.id } }); }
    else if (id === 'dacc') { const d = D.docs.find(x => x.id === t.dataset.id); d.access = t.value; HA.save(); HA.render(); HA.toast('Access updated'); }
    else if (id === 'tplp') HA.A.tpl({ dataset: { id: t.dataset.id, p: t.value } });
    else if (id === 's_me') HA.A.viewas({ dataset: { id: t.value } });
  });
  // drag and drop for kanban boards
  let drag = null;
  document.addEventListener('dragstart', e => { const c = e.target.closest?.('[data-drag]'); if (!c) return; drag = c.dataset.drag; c.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', drag); } catch (x) { } });
  document.addEventListener('dragend', e => { e.target.closest?.('[data-drag]')?.classList.remove('dragging'); document.querySelectorAll('.kcol.over').forEach(x => x.classList.remove('over')); });
  document.addEventListener('dragover', e => { const z = e.target.closest?.('[data-drop]'); if (z && drag && z.dataset.drop.split(':')[0] === drag.split(':')[0]) { e.preventDefault(); z.classList.add('over'); } });
  document.addEventListener('dragleave', e => { e.target.closest?.('[data-drop]')?.classList.remove('over'); });
  document.addEventListener('drop', e => {
    const z = e.target.closest?.('[data-drop]'); if (!z || !drag) return; e.preventDefault(); z.classList.remove('over');
    const [k, id] = drag.split(':'), to = z.dataset.drop.slice(z.dataset.drop.indexOf(':') + 1); drag = null;
    if (k === 'lead') HA.moveLead(id, to); else if (k === 'proj') HA.moveProj(id, to); else if (k === 'task') HA.moveTask(id, to);
    else if (k === 'idea') { const i = HA.db().ideas.find(x => x.id === id); i.col = to; HA.save(); HA.render(); }
  });
  try { if (localStorage.getItem('ha-mini')) $('shell').classList.add('mini'); } catch (x) { }
  HA.paintIcons();
  HA._keepScroll = false;
  HA.render();
  addEventListener('claude:export', e => e.detail.setRows('#main', HA.db().projects.map(p => ({ 'Project ID': p.code, Project: p.name, Category: p.cat, Client: HA.cname(p.client), Stage: p.stage, Status: HA.state(p), 'Progress %': HA.progress(p), Start: p.start, Target: p.end, 'Demo record': p.real ? 'no (published project)' : 'yes' }))));
})();
