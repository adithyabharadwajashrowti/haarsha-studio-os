// Editorial theme layer: navigation, page chrome, motion, charts, dashboard and portfolio.
(function () {
  const $ = HA.$, esc = HA.esc, db = HA.db;
  const EB = { actions: 'Decide', overview: 'Studio', crm: 'Relationships', projects: 'Portfolio', calendar: 'Schedule', tasks: 'Work in progress', marketing: 'Brand and portfolio', finance: 'Business', documents: 'Records', reports: 'Insight', team: 'People', pcs: 'People', settings: 'Workspace' };
  const GROUPS = { overview: 'Command', crm: 'Studio', marketing: 'Business', team: 'People' };

  // ---------- navigation ----------
  const baseShell = HA.shell;
  HA.shell = () => {
    baseShell();
    const nav = $('nav');
    nav.querySelectorAll('a').forEach(a => { const k = a.getAttribute('href').slice(1); if (GROUPS[k] && HA.can(k)) a.insertAdjacentHTML('beforebegin', `<div class="navgrp">${GROUPS[k]}</div>`); });
    const me = HA.me(), ini = me.name.split(' ').map(w => w[0]).slice(0, 2).join('');
    $('sideme').innerHTML = `<span class="av" style="background:${HA.col(me.color)}">${esc(ini)}</span><div><b>${esc(me.name)}</b><small>${esc(me.role)}</small></div>`;
  };
  document.addEventListener('click', e => { if (e.target.closest('#sideme')) { e.stopPropagation(); $('pbtn').click(); const m = $('pmenu'), r = $('sideme').getBoundingClientRect(); m.style.position = 'fixed'; m.style.left = (r.left) + 'px'; m.style.right = 'auto'; m.style.top = 'auto'; m.style.bottom = (innerHeight - r.top + 8) + 'px'; } }, true);
  document.addEventListener('click', e => { if (e.target.closest('#pbtn') && e.isTrusted) { const m = $('pmenu'); m.style.position = ''; m.style.left = ''; m.style.right = ''; m.style.top = ''; m.style.bottom = ''; } }, true);

  // ---------- page chrome and motion ----------
  const baseRender = HA.render;
  let entering = true;
  HA.render = () => {
    baseRender();
    const h = location.hash.slice(1) || 'overview', mod = h.startsWith('p-') ? 'projects' : h, main = $('main');
    const head = main.querySelector('.ph > div:first-child');
    if (head && !head.querySelector('.eyebrow')) head.insertAdjacentHTML('afterbegin', `<span class="eyebrow">${esc(HA.own(EB, mod) || '')}</span>`);
    const NAMES = { actions: 'Action Centre', overview: 'Command centre', crm: 'CRM', projects: 'Projects', calendar: 'Calendar', tasks: 'Tasks', marketing: 'Marketing', finance: 'Finance', documents: 'Documents', reports: 'Reports', team: 'Team', settings: 'Settings' };
    document.title = (h.startsWith('p-') ? (HA.prname(h.slice(2)) || 'Project') : HA.own(NAMES, mod) || 'Studio OS') + ' · Haarsha Studio OS';
    if (entering) { main.classList.remove('enter'); void main.offsetWidth; main.classList.add('enter'); entering = false; }
  };
  addEventListener('hashchange', () => { entering = true; const lb = $('loadbar'); lb.classList.remove('go'); void lb.offsetWidth; lb.classList.add('go'); }, true);
  HA.toast = t => { const el = $('toast'); el.innerHTML = `<span style="color:#c4a074">✓</span><span>${esc(t)}</span>`; el.style.display = 'flex'; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; clearTimeout(HA._tt); HA._tt = setTimeout(() => el.style.display = 'none', 2800); };

  // ---------- charts with tooltips ----------
  const PAL = HA.PAL;
  HA.ch.bars = (rows, f = x => x, max) => { const m = max || Math.max(1, ...rows.map(r => r[1])); return rows.length ? `<div class="bars">${rows.map(r => `<div class="br" data-tip="${esc(r[0])}: ${esc(f(r[1]))}"><span>${esc(r[0])}</span><div class="tr"><i style="width:${r[1] / m * 100}%;background:${HA.col(r[2], 'var(--ink)')}"></i></div><span>${f(r[1])}</span></div>`).join('')}</div>` : '<p class="empty">No data yet.</p>'; };
  HA.ch.cols = (rows, f = x => x, two) => { const m = Math.max(1, ...rows.map(r => Math.max(r[1], two ? r[2] : 0))); return `<div class="cols">${rows.map(r => `<div class="c" data-tip="${esc(r[0])}: ${esc(f(r[1]))}${esc(two ? ' in · ' + esc(f(r[2])) + ' out' : '')}">${two ? `<div class="pair"><i style="height:${r[1] / m * 100}%"></i><i class="e" style="height:${r[2] / m * 100}%"></i></div>` : `<i style="height:${r[1] / m * 100}%"></i>`}<small>${esc(r[0])}</small></div>`).join('')}</div>`; };
  const nice = v => { const p = Math.pow(10, Math.floor(Math.log10(v || 1))); return Math.ceil(v / p) * p; };
  HA.chart2 = (rows, f) => { if (!rows.some(r => r[1] || r[2])) return '<p class="empty" style="padding:40px 0;text-align:center">No fees received or expenses recorded in the last 12 months yet.</p>'; const m = nice(Math.max(1, ...rows.map(r => Math.max(r[1], r[2])))); return `<div class="chart" style="--n:${rows.length}"><div class="yax"><span>${f(m)}</span><span>${f(m / 2)}</span><span>0</span></div><div class="plot">${rows.map(r => `<div class="col" data-tip="${esc(r[0])} · in ${esc(f(r[1]))} · out ${esc(f(r[2]))}"><i style="height:${r[1] / m * 100}%"></i><i class="e" style="height:${r[2] / m * 100}%"></i></div>`).join('')}</div><div class="xax">${rows.map(r => `<span>${esc(r[0])}</span>`).join('')}</div></div>`; };

  // ---------- portfolio cards ----------
  HA.pcard = (p, i) => {
    const big = i % 5 === 0, h = HA.health(p), pr = HA.progress(p), s = HA.state(p);
    const pill = h.lvl >= 0 ? `<span class="pill ${['ok', 'w', 'r'][h.lvl]}">${h.s}</span>` : `<span class="pill">${s}</span>`;
    return `<a class="pc2 ${big ? 'big' : ''}" href="#p-${esc(p.id)}"><div class="im">${HA.sketch(p, 300)}</div><div class="sh"></div><div class="tp"><span class="eyebrow">${esc(p.cat)}</span>${pill}</div>
      <div class="bt"><span class="eyebrow">${esc(p.code)}${p.real ? ' · Published work' : ''}</span><h3 title="${esc(p.name)}">${esc(p.name)}</h3><div class="lo">${esc(HA.cname(p.client))}${p.site ? ' · ' + esc(p.site) : ''}</div>
      <div class="ft"><span>${esc(p.stage)}</span><span>${s === 'Completed' ? (HA.pd(p.end)?.getFullYear() || 'Completed') : pr + '%'}</span></div><div class="pb"><i style="width:${pr}%"></i></div></div></a>`;
  };

  // ---------- dashboard ----------
  HA.ui.cc = HA.ui.cc || { range: 'today' };
  const KC = { Meeting: 'var(--sky)', 'Design review': 'var(--clay)', 'Site visit': 'var(--amber)', Deadline: 'var(--ink)', 'Follow-up': 'var(--sage)', Approval: 'var(--red)' };
  const PRIL = ['Critical', 'High', 'Medium'];
  const clock = () => new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
  setInterval(() => { const c = $('clock'); if (c) c.textContent = clock(); }, 20000);

  HA.V.overview = () => {
    const D = db(), me = HA.me(), boss = HA.isBoss(), fin = HA.can('finance');
    const act = D.projects.filter(p => HA.state(p) === 'Active'), H = act.map(p => [p, HA.health(p)]).sort((a, b) => b[1].lvl - a[1].lvl || a[0].name.localeCompare(b[0].name));
    const on = H.filter(h => h[1].lvl === 0).length, risk = H.filter(h => h[1].lvl === 1).length, del = H.filter(h => h[1].lvl === 2).length;
    const waits = D.waits.filter(w => !w.resolved), oldest = waits.length ? Math.max(...waits.map(w => -HA.days(w.since))) : 0;
    const T = D.invoices.map(HA.invT), out = T.reduce((a, t, i) => a + (D.invoices[i].sent ? t.due : 0), 0), odAmt = T.filter(t => t.status === 'Overdue').reduce((a, t) => a + t.due, 0);
    const meet7 = D.appts.filter(a => a.status === 'Scheduled' && HA.days(a.date) >= 0 && HA.days(a.date) <= 7);
    const I = HA.actionItems(), crit = I.filter(i => i.pri === 0).length, apprN = D.approvals.filter(a => a.status === 'Pending' && a.kind !== 'Escalation').length;
    const hr = new Date().getHours(), hi = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    const now = new Date();

    const stat = (v, l, sub, h, bad) => `<a href="#${esc(h)}"><span class="lbl-u">${l}</span><b class="${bad ? 'bad' : ''}">${v}</b><small>${sub}</small></a>`;
    const status = boss ? `<b>${act.length} projects</b> are active: ${on} on track, ${risk} at risk${del ? ` and <span class="red">${del} delayed</span>` : ''}. ${crit ? `<b>${crit} critical items</b> and ` : ''}${apprN} approval${apprN === 1 ? '' : 's'} are waiting for you.` : `<b>${I.length} items</b> need you today, with ${D.tasks.filter(t => t.who === me.id && t.status !== 'Done' && !t.archived).length} open tasks.`;
    const hero = `<section class="hero">${HA.img ? `<div class="hphoto">${HA.img('bv21', 'Brick Veil, Haarsha Architects', 1)}<span class="hcred">Brick Veil · Photograph by Shamanth Patil</span></div>` : ''}<div class="htop"><div><span class="eyebrow">Studio status · <b>${now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</b> · <span id="clock">${clock()}</span> IST</span>
      <h1>${hi},<br><em>${esc(me.name.split(' ')[0])}.</em></h1><p class="status">${status}</p></div><button class="btn lt" data-a="ccquick" aria-haspopup="true">${HA.icon('plus')}Quick actions</button></div>
      <div class="hstats">${stat(act.length, 'Active projects', `${on} on track`, 'projects')}${stat(risk + del, 'Attention or critical', del ? `${del} critical` : 'none critical', 'actions', risk + del)}${stat(I.length, 'Decisions waiting', `${crit} critical`, 'actions', crit)}${fin ? stat(HA.cr(out), 'Fees outstanding', `${HA.cr(odAmt)} overdue`, 'finance', odAmt) : ''}${stat(meet7.length, 'Meetings', `${meet7.filter(a => a.date === HA.today()).length} today · next 7 days`, 'calendar')}${stat(waits.length, 'Awaiting clients', waits.length ? `oldest ${oldest} days` : 'none', 'actions')}</div></section>`;

    // attention
    const top = I.slice(0, 3), more = I.slice(3, 7);
    const attn = `<section class="s-attn"><div class="shead"><div><span class="eyebrow">Requires your decision</span><h2>${top.length ? (top.length === 3 ? 'Three things to settle first' : top.length === 2 ? 'Two things to settle first' : 'One thing to settle first') : 'Nothing is waiting on you'}</h2></div><a href="#actions">Action Centre · ${I.length}</a></div>
      <div class="att">${top.map((it, n) => `<article class="p${it.pri}"><div class="n">${n + 1}</div><div><div class="meta"><span class="pri">${HA.own(PRIL, it.pri)}</span><span>${esc(it.cat)}</span><span>${esc(it.urgency)}</span></div><h3>${esc(it.what)}</h3><p>${esc(it.why)}</p><div class="who"><b>${esc(it.who)}</b>${it.asg ? ` · assigned to ${esc(HA.pname(it.asg.who))}` : ''} · next: ${esc(it.action.toLowerCase())}</div>
      <div class="acts">${it.btns.map(([a, l, id], j) => `<button class="${j ? 'tl' : 'btn s'}" data-a="ac_${esc(a)}" data-key="${esc(it.key)}" data-id="${esc(id || '')}" data-pid="${esc(it.pid || '')}">${a === 'assign' && it.asg ? 'Reassign' : esc(l)}</button>`).join('')}${it.pid ? `<a class="tl" href="#p-${esc(it.pid)}" style="display:inline-flex;align-items:center">Open project</a>` : ''}</div></div></article>`).join('') || '<p class="empty">The Action Centre is clear.</p>'}</div>
      ${more.length ? `<div class="attmore">${more.map(it => `<a href="#actions"><span class="pri p${it.pri}">${HA.own(PRIL, it.pri)}</span><span>${esc(it.what)}</span><small>${esc(it.cat)}</small></a>`).join('')}</div>` : ''}</section>`;

    // featured project
    const FP = [...D.projects.filter(p => HA.photos && HA.photos(p.id).length), ...act.slice().sort((a, b) => (b.fee || 0) - (a.fee || 0))], fi = ((HA.ui.cc.feat || 0) % Math.max(1, FP.length) + FP.length) % Math.max(1, FP.length), fp = HA.own(FP, fi);
    let feat = '';
    if (fp) { const h = HA.health(fp), pr = HA.progress(fp), nm = D.milestones.filter(m => m.pid === fp.id && !m.done).sort((a, b) => a.due.localeCompare(b.due))[0];
      const ph = HA.photos ? HA.photos(fp.id) : [];
      feat = `<section class="s-feat"><div class="feat ${ph.length ? 'hasph' : ''}"><div class="fimg">${ph.length ? HA.img(ph[0].f, fp.name, 1) : HA.sketch(fp, 330)}</div><div class="fshade"></div><div class="ftop"><span class="eyebrow">${ph.length ? 'From the portfolio' : 'Featured project'}</span><div class="fnav"><button data-a="featnav" data-id="-1" aria-label="Previous project">‹</button><button data-a="featnav" data-id="1" aria-label="Next project">›</button></div></div>
      <div class="fbody"><span class="eyebrow">${esc(fp.cat)} · ${esc(fp.code)}</span><h3>${esc(fp.name)}</h3><div class="floc">${ph.length ? esc(fp.site) : esc(HA.cname(fp.client)) + (fp.site ? ' · ' + esc(fp.site) : '')}</div>
      ${ph.length ? '' : `<div class="fprog"><i style="width:${pr}%"></i></div>`}<div class="fmeta">${ph.length ? `<div><span class="lbl-u">Completed</span><b>${HA.pd(fp.end)?.getFullYear() || '—'}</b></div><div><span class="lbl-u">Built area</span><b>${fp.bua ? HA.num(fp.bua) + ' sq ft' : '—'}</b></div><div><span class="lbl-u">Photographs</span><b>${ph.length}</b></div>` : `<div><span class="lbl-u">Stage</span><b>${esc(fp.stage)}</b></div><div><span class="lbl-u">Health</span><b>${h.s} · ${pr}%</b></div><div><span class="lbl-u">Next milestone</span><b>${nm ? esc(nm.name) + ', ' + HA.fd(nm.due) : '—'}</b></div>`}</div>
      <a class="fcta" href="#p-${esc(fp.id)}">Open case study</a><div class="fdots">${FP.map((x, k) => `<i class="${k === fi ? 'on' : ''}"></i>`).join('')}</div></div></div></section>`; }

    // projects
    const proj = `<section class="s-proj"><div class="shead"><div><span class="eyebrow">Work in progress</span><h2>Active projects</h2></div><a href="#projects">Project tracker</a></div>
      <div class="plist"><div class="prow hd"><span></span><span>Project</span><span>Stage</span><span>Progress</span><span>Next milestone</span><span></span></div>${H.map(([p, h]) => { const nm = D.milestones.filter(m => m.pid === p.id && !m.done).sort((a, b) => a.due.localeCompare(b.due))[0], pr = HA.progress(p); return `<a class="prow" href="#p-${esc(p.id)}" data-tip="${esc(h.s)}${esc(h.reasons.length ? ': ' + esc(h.reasons[0]) : '')}"><i class="dot h${h.lvl}"></i><span class="nm">${esc(p.name)}<small class="${h.lvl ? 'r' + h.lvl : ''}">${h.lvl ? esc(h.reasons[0]) : esc(HA.cname(p.client))}</small></span><span class="st">${esc(p.stage)}</span><span class="pg"><span class="prog"><i style="width:${pr}%"></i></span>${pr}%</span><span class="ms">${nm ? esc(nm.name) + `<small class="${HA.days(nm.due) < 0 ? 'late' : ''}">${HA.days(nm.due) < 0 ? -HA.days(nm.due) + ' days late' : HA.fdy(nm.due)}</small>` : '<small>No milestone set</small>'}</span>${HA.av(HA.lead(p))}</a>`; }).join('')}</div></section>`;

    // schedule
    const R = HA.ui.cc.range, A = HA.agenda(R);
    const sched = `<section class="s-sched"><div class="shead"><div><span class="eyebrow">Schedule</span><h2>${R === 'today' ? 'Today' : 'This week'}</h2></div><span class="seg mini"><button data-a="ccrange" data-id="today" aria-pressed="${R === 'today'}">Today</button><button data-a="ccrange" data-id="week" aria-pressed="${R === 'week'}">Week</button></span></div>
      <div class="sched">${A.map((x, i) => `${R !== 'today' && (i === 0 || A[i - 1].d !== x.d) ? `<div class="sday">${HA.days(x.d) === 0 ? 'Today' : HA.days(x.d) === 1 ? 'Tomorrow' : (HA.pd(x.d)?.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' }) || '')}</div>` : ''}${x.ref === 'act' ? '<a class="sitem" href="#actions">' : `<button class="sitem" data-a="openref" data-ref="${esc(x.ref)}">`}<span class="t ${x.t ? '' : 'na'}">${esc(x.t || 'Due')}</span><span><b>${esc(x.title)}</b><small><i class="kd" style="background:${HA.own(KC, x.k)}"></i>${esc(x.k)}${x.sub ? ' · ' + esc(x.sub) : ''}</small></span>${x.ref === 'act' ? '</a>' : '</button>'}`).join('') || '<p class="empty">A clear day.</p>'}</div></section>`;

    // finance
    let finS = '';
    if (fin) {
      const y = new Date(); y.setFullYear(y.getFullYear() - 1); const ys = HA.iso(y);
      const billed = D.invoices.filter(i => i.sent && i.date >= ys).reduce((a, i) => a + HA.invT(i).sub, 0);
      let coll = 0; D.invoices.forEach(i => { const t = HA.invT(i); (i.payments || []).forEach(p => { if (p.d >= ys) coll += p.amt * (t.total ? t.sub / t.total : 1); }); });
      const mon = HA.monthly(), prof = act.filter(p => p.fee).map(p => [p, HA.projFin(p)]).sort((a, b) => b[1].profit - a[1].profit), pm = Math.max(1, ...prof.map(x => Math.abs(x[1].profit)));
      finS = `<section class="s-fin"><div class="shead"><div><span class="eyebrow">Finance · last 12 months</span><h2>Fees and cash</h2></div><a href="#finance">Finance tracker</a></div>
        <div class="fbig"><div><span class="lbl-u">Billed</span><b>${HA.cr(billed)}</b><small>excl. GST</small></div><div><span class="lbl-u">Collected</span><b>${HA.cr(coll)}</b><small>${billed ? Math.round(coll / billed * 100) : 0}% of billed</small></div><div><span class="lbl-u">Outstanding</span><b>${HA.cr(out)}</b><small>incl. GST</small></div><div class="${odAmt ? 'bad' : ''}"><span class="lbl-u">Overdue</span><b>${HA.cr(odAmt)}</b><small>${T.filter(t => t.status === 'Overdue').length} invoices</small></div></div>
        ${HA.chart2(mon.map(m => [m[0], m[1], m[2]]), HA.cr)}<div class="legend2"><span><i style="background:var(--ink)"></i>Fees collected</span><span><i style="background:var(--sand)"></i>Studio spend</span></div>
        <div class="netl"><span class="eyebrow" style="margin-bottom:8px">Net by active project · received minus project costs</span>${prof.map(([p, f]) => `<a class="netr" href="#p-${esc(p.id)}"><span>${esc(p.name)}</span><span class="b"><i style="width:${Math.abs(f.profit) / pm * 100}%;${f.profit < 0 ? 'background:var(--red)' : ''}"></i></span><b>${HA.cr(f.profit)}</b></a>`).join('')}</div></section>`;
    }

    const actv = `<section class="s-act" ${fin ? '' : 'style="grid-column:span 6"'}><div class="shead"><div><span class="eyebrow">Recent activity</span><h2>In the studio</h2></div></div><div class="actl">${D.activity.filter(a => fin || a.type !== 'payment').slice(0, 6).map(a => `<div class="acti"><i></i><div><p>${esc(a.t)}</p><small>${esc(HA.first(a.by))} · ${HA.rel(a.d.slice(0, 10))}</small></div></div>`).join('')}</div></section>`;
    const team = `<section class="s-team" ${fin ? '' : 'style="grid-column:span 6"'}><div class="shead"><div><span class="eyebrow">Team</span><h2>Workload</h2></div><a href="#team">All</a></div><div class="tml2">${D.team.filter(m => m.id !== HA.P0()).map(m => { const Tk = D.tasks.filter(t => t.who === m.id && t.status !== 'Done' && !t.archived), od = Tk.filter(HA.overdue).length; return `<div class="tmi" data-tip="${esc(m.role)}${esc(Tk[0] ? ' · next: ' + esc(Tk.sort((a, b) => a.due.localeCompare(b.due))[0].title) : '')}">${HA.av(m.id)}<div><div class="r"><span>${esc(m.name.split(' ')[0])}</span><small>${Tk.length}${od ? ` · <span style="color:var(--red)">${od} late</span>` : ''}</small></div><div class="bar">${Array.from({ length: 6 }, (_, i) => `<i class="${i < od ? 'o' : i < Tk.length ? 'f' : ''}"></i>`).join('')}</div></div></div>`; }).join('')}</div></section>`;

    return hero + `<div class="dgrid">${attn}${feat}${proj}${sched}${finS}${actv}${team}</div>`;
  };
  HA.A.featnav = el => { HA.ui.cc.feat = (HA.ui.cc.feat || 0) + (+el.dataset.id); HA.render(); };

  try { if (localStorage.getItem('ha-demobar') === 'hide') $('demobar').hidden = true; } catch (e) { }
  $('demox').addEventListener('click', () => { $('demobar').hidden = true; try { localStorage.setItem('ha-demobar', 'hide'); } catch (e) { } });
  HA.render();
  const sp = $('splash'); if (sp) setTimeout(() => { sp.classList.add('out'); setTimeout(() => sp.remove(), 700); }, 450);
})();
