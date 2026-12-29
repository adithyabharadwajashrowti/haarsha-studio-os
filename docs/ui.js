// UI layer: architectural imagery and the redesigned command centre.
(function () {
  const esc = HA.esc, db = HA.db;

  // ---------- architectural elevations, drawn per project ----------
  const rng = seed => { let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };
  const tree = (x, g, s, c) => `<g opacity=".9"><line x1="${x}" y1="${g}" x2="${x}" y2="${g - 18 * s}" stroke="${c}" stroke-width="${1.4 * s}"/><circle cx="${x}" cy="${g - 26 * s}" r="${13 * s}" fill="${c}" fill-opacity=".22" stroke="${c}" stroke-opacity=".55"/><circle cx="${x - 7 * s}" cy="${g - 20 * s}" r="${8 * s}" fill="${c}" fill-opacity=".16"/></g>`;
  const person = (x, g, c) => `<g stroke="${c}" stroke-width="1.1" fill="none" opacity=".7"><circle cx="${x}" cy="${g - 15}" r="2.2" fill="${c}"/><path d="M${x} ${g - 12}v7M${x - 3} ${g - 9}h6M${x} ${g - 5}l-2.5 5M${x} ${g - 5}l2.5 5"/></g>`;
  HA.sketch = (p, h) => {
    h = h || 200; const W = 400, g = h - 24, r = rng(p.id + (p.name || '')), hue = p.hue ?? 30;
    const ink = '#2a2622', tone = r(), sky1 = tone > .5 ? '#f3efe8' : '#ece6dc', sky2 = tone > .5 ? '#e3dccf' : '#d9d0c1', conc = '#ddd5c8', acc = '#a8885f', glass = '#4f5357', uid = 'g' + p.id.replace(/\W/g, '') + h;
    let s = `<svg viewBox="0 0 ${W} ${h}" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs><linearGradient id="${esc(uid)}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky1}"/><stop offset="1" stop-color="${sky2}"/></linearGradient><pattern id="${esc(uid)}b" width="10" height="5" patternUnits="userSpaceOnUse"><path d="M0 4.5h10M5 0v4.5" stroke="${ink}" stroke-opacity=".16" stroke-width=".8"/></pattern></defs><rect width="${W}" height="${h}" fill="url(#${uid})"/>`;
    s += `<rect x="0" y="${g}" width="${W}" height="${h - g}" fill="#cdc4b5"/><line x1="0" y1="${g}" x2="${W}" y2="${g}" stroke="${ink}" stroke-opacity=".5"/>`;
    if (p.cat === 'Interior Design') {
      const bx = 70, by = 26, bw = 260, bh = g - 60;
      s += `<path d="M0 ${g} L${bx} ${by + bh} M${W} ${g} L${bx + bw} ${by + bh} M0 0 L${bx} ${by} M${W} 0 L${bx + bw} ${by}" stroke="${ink}" stroke-opacity=".35"/><rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="${conc}" stroke="${ink}" stroke-opacity=".45"/>`;
      s += `<rect x="${bx + 24}" y="${by + 18}" width="${bw * .34}" height="${bh * .62}" fill="${glass}" fill-opacity=".35" stroke="${ink}" stroke-opacity=".6"/><line x1="${bx + 24 + bw * .17}" y1="${by + 18}" x2="${bx + 24 + bw * .17}" y2="${by + 18 + bh * .62}" stroke="${ink}" stroke-opacity=".5"/>`;
      for (let i = 0; i < 5; i++) s += `<rect x="${bx + bw * .52 + i * 18}" y="${by + 8}" width="10" height="${bh - 8}" fill="${acc}" fill-opacity="${.25 + i * .05}"/>`;
      s += `<rect x="${bx + 40}" y="${by + bh - 26}" width="110" height="22" rx="4" fill="${ink}" fill-opacity=".72"/><rect x="${bx + 40}" y="${by + bh - 40}" width="110" height="16" rx="5" fill="${ink}" fill-opacity=".5"/><ellipse cx="${bx + 200}" cy="${by + bh - 8}" rx="34" ry="6" fill="${acc}" fill-opacity=".55"/>`;
      [bx + 90, bx + 160, bx + 210].forEach((x, i) => s += `<line x1="${x}" y1="0" x2="${x}" y2="${20 + i * 8}" stroke="${ink}" stroke-opacity=".5"/><path d="M${x - 9} ${26 + i * 8}h18l-4-8h-10z" fill="${ink}" fill-opacity=".75"/>`);
      return s + '</svg>';
    }
    if (p.cat === 'Landscape') {
      s += `<path d="M0 ${g - 18} C 90 ${g - 40}, 170 ${g - 4}, 260 ${g - 24} S 380 ${g - 30}, 400 ${g - 20} V ${g} H 0 Z" fill="#8d8d68" fill-opacity=".45"/><path d="M120 ${g} C 170 ${g - 14}, 230 ${g - 10}, 300 ${g}" stroke="${ink}" stroke-opacity=".3" fill="none" stroke-dasharray="4 4"/>`;
      for (let i = 0; i < 9; i++) s += tree(30 + i * 44 + r() * 14, g - 4 - r() * 14, .7 + r() * .7, '#6b6c4c');
      return s + person(250, g, ink) + '</svg>';
    }
    const fl = p.cat === 'Hospitality' ? 2 : p.cat === 'Commercial' ? 5 : p.cat === 'Institutional' ? 3 : Math.max(2, Math.min(5, Math.round((p.bua || 4000) / 2300)));
    const fh = Math.min(26, (g - 34) / (fl + .6)), w = p.cat === 'Hospitality' ? 300 : 150 + r() * 70, x0 = (W - w) / 2 + (r() - .5) * 30, brick = /brick/i.test(p.name) || (p.cat === 'Residential' && r() > .55);
    s += `<rect x="${x0 - 14}" y="${g - 2}" width="${w + 70}" height="6" fill="${ink}" fill-opacity=".12"/>`;
    for (let i = 0; i < fl; i++) {
      const top = i === fl - 1, off = (i % 2 && p.cat !== 'Commercial') ? 14 + r() * 10 : 0, x = x0 + off, ww = w - off * (top ? 2.2 : 1), y = g - (i + 1) * fh;
      s += `<rect x="${x}" y="${y}" width="${ww}" height="${fh}" fill="${top && !brick ? acc : conc}" fill-opacity="${top ? .5 : 1}" stroke="${ink}" stroke-opacity=".75"/>`;
      if (brick && !top) s += `<rect x="${x}" y="${y}" width="${ww * .45}" height="${fh}" fill="url(#${uid}b)"/><rect x="${x}" y="${y}" width="${ww * .45}" height="${fh}" fill="${acc}" fill-opacity=".28"/>`;
      const gx = brick && !top ? x + ww * .5 : x + 8, gw = brick && !top ? ww * .46 : ww - 16, n = Math.max(2, Math.round(gw / 26));
      s += `<rect x="${gx}" y="${y + fh * .18}" width="${gw}" height="${fh * .64}" fill="${glass}" fill-opacity="${p.cat === 'Commercial' ? .55 : .38}"/>`;
      for (let k = 1; k < n; k++) s += `<line x1="${gx + gw * k / n}" y1="${y + fh * .18}" x2="${gx + gw * k / n}" y2="${y + fh * .82}" stroke="${ink}" stroke-opacity=".45" stroke-width=".8"/>`;
      s += `<line x1="${x - 4}" y1="${y}" x2="${x + ww + 4}" y2="${y}" stroke="${ink}" stroke-width="1.6"/>`;
    }
    if (p.cat === 'Hospitality') s += `<path d="M${x0 - 10} ${g - fl * fh} L${x0 + w / 2} ${g - fl * fh - 26} L${x0 + w + 10} ${g - fl * fh}" fill="${acc}" fill-opacity=".45" stroke="${ink}" stroke-opacity=".7"/>`;
    s += tree(x0 - 34, g, .9 + r() * .4, '#6b6c4c') + tree(x0 + w + 40, g, .7 + r() * .5, '#6b6c4c') + person(x0 + w + 12, g, ink) + person(x0 - 12, g, ink);
    return s + '</svg>';
  };

  // ---------- command centre ----------
  const PRIL = ['Critical', 'High', 'Medium'];
  const agenda = HA.agenda = (range) => {
    const D = db(), me = HA.me(), boss = HA.isBoss(), upto = range === 'today' ? 0 : 6, inR = d => d && HA.days(d) >= 0 && HA.days(d) <= upto, R = [];
    D.appts.filter(a => a.status === 'Scheduled' && inR(a.date) && (boss || a.who.includes(me.id))).forEach(a => R.push({ d: a.date, t: a.time, k: a.type === 'Site Visit' ? 'Site visit' : /Review|Presentation/.test(a.type) ? 'Design review' : 'Meeting', title: a.title, sub: [a.pid && HA.prname(a.pid), a.loc].filter(Boolean).join(' · '), ref: 'appt:' + a.id }));
    D.visits.filter(v => v.status === 'Planned' && inR(v.date) && !D.appts.some(a => a.type === 'Site Visit' && a.pid === v.pid && a.date === v.date)).forEach(v => R.push({ d: v.date, t: '', k: 'Site visit', title: v.purpose, sub: HA.prname(v.pid) + ' · ' + HA.first(v.who), ref: 'proj:' + v.pid }));
    D.milestones.filter(m => !m.done && inR(m.due)).forEach(m => R.push({ d: m.due, t: '', k: 'Deadline', title: m.name, sub: HA.prname(m.pid), ref: 'proj:' + m.pid }));
    D.tasks.filter(t => t.status !== 'Done' && !t.archived && inR(t.due) && (boss ? ['High', 'Urgent'].includes(t.pri) : t.who === me.id)).forEach(t => R.push({ d: t.due, t: '', k: 'Deadline', title: t.title, sub: (HA.prname(t.pid) || 'Studio') + ' · ' + (HA.first(t.who) || 'Unassigned'), ref: 'task:' + t.id }));
    D.contacts.filter(c => c.follow && HA.days(c.follow) <= upto && HA.days(c.follow) >= (range === 'today' ? -99 : 0) && (boss || c.owner === me.id)).forEach(c => R.push({ d: HA.days(c.follow) < 0 ? HA.today() : c.follow, t: '', k: 'Follow-up', title: c.name, sub: (HA.days(c.follow) < 0 ? 'overdue · ' : '') + HA.first(c.owner), ref: 'contact:' + c.id }));
    if (boss) D.approvals.filter(a => a.status === 'Pending' && HA.days(a.due) <= upto).forEach(a => R.push({ d: HA.days(a.due) < 0 ? HA.today() : a.due, t: '', k: 'Approval', title: a.title, sub: 'from ' + HA.first(a.by) + (HA.days(a.due) < 0 ? ' · overdue' : ''), ref: 'act' }));
    return R.sort((a, b) => (a.d + (a.t || '99')).localeCompare(b.d + (b.t || '99')));
  };
  const KCOL = { Meeting: 'var(--sky)', 'Design review': 'var(--clay)', 'Site visit': 'var(--amber)', Deadline: 'var(--ink)', 'Follow-up': 'var(--sage)', Approval: 'var(--red)' };

  HA.V.overview = () => {
    const D = db(), me = HA.me(), boss = HA.isBoss(), fin = HA.can('finance');
    const act = D.projects.filter(p => HA.state(p) === 'Active'), H = act.map(p => [p, HA.health(p)]).sort((a, b) => b[1].lvl - a[1].lvl || a[0].name.localeCompare(b[0].name));
    const on = H.filter(h => h[1].lvl === 0).length, risk = H.filter(h => h[1].lvl === 1).length, del = H.filter(h => h[1].lvl === 2).length;
    const lateMs = D.milestones.filter(m => !m.done && HA.days(m.due) < 0 && ['Active', 'Upcoming'].includes(HA.state(HA.proj(m.pid) || {})));
    const waits = D.waits.filter(w => !w.resolved), oldest = waits.length ? Math.max(...waits.map(w => -HA.days(w.since))) : 0;
    const T = D.invoices.map(HA.invT), out = T.reduce((a, t, i) => a + (D.invoices[i].sent ? t.due : 0), 0), odI = T.filter(t => t.status === 'Overdue'), odAmt = odI.reduce((a, t) => a + t.due, 0);
    const meet7 = D.appts.filter(a => a.status === 'Scheduled' && HA.days(a.date) >= 0 && HA.days(a.date) <= 7);
    const I = HA.actionItems(), crit = I.filter(i => i.pri === 0).length, apprN = D.approvals.filter(a => a.status === 'Pending' && a.kind !== 'Escalation').length;
    const hr = new Date().getHours(), hi = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';

    const k = (v, l, sub, h, cls) => `<a class="k ${cls || ''}" href="#${esc(h)}"><span class="kl">${l}</span><b>${v}</b><small>${sub || '&nbsp;'}</small></a>`;
    const kpis = `<div class="kstrip">${k(act.length, 'Active projects', `${on} on track`, 'projects')}${k(risk + del, 'Attention or critical', del ? `${del} critical` : 'none critical', 'actions', risk + del ? 'bad' : '')}${k(lateMs.length, 'Overdue milestones', lateMs.length ? 'oldest ' + Math.max(...lateMs.map(m => -HA.days(m.due))) + ' days' : 'none', 'actions', lateMs.length ? 'bad' : '')}${k(D.leads.filter(l => l.stage === 'New Inquiry').length, 'New inquiries', 'not yet contacted', 'crm')}${k(waits.length, 'Awaiting clients', waits.length ? `oldest ${oldest} days` : '', 'actions', oldest > 5 ? 'warn' : '')}${fin ? k(HA.cr(out), 'Outstanding fees', odI.length ? `${HA.cr(odAmt)} overdue` : 'none overdue', 'finance', odI.length ? 'warn' : '') : ''}${k(meet7.length, 'Meetings, 7 days', meet7.filter(a => a.date === HA.today()).length + ' today', 'calendar')}</div>`;

    // attention: dark panel, the focal point of the page
    const top = I.slice(0, 3), more = I.slice(3, 7);
    const attn = `<section class="attn"><header><div><h2>${I.length ? `${top.length} decision${top.length > 1 ? 's' : ''} to make first` : 'Nothing needs you right now'}</h2><p>${I.length ? `${crit} critical · ${I.length} open in the Action Centre` : 'The Action Centre is clear.'}</p></div><a class="btn lt" href="#actions">${HA.icon('bolt')}Action Centre</a></header>
      ${top.map((it, n) => `<article class="ai p${it.pri}"><div class="ain">${n + 1}</div><div class="aib"><div class="aim"><span class="pp p${it.pri}">${HA.own(PRIL, it.pri)}</span><span>${esc(it.cat)}</span><span>·</span><span>${esc(it.urgency)}</span></div><h3>${esc(it.what)}</h3><p>${esc(it.why)}</p><div class="aiw"><span>${esc(it.who)}${it.asg ? ` · assigned to ${esc(HA.pname(it.asg.who))}` : ''}</span><span>Next: ${esc(it.action)}</span></div>
      <div class="aibtn">${it.btns.map(([a, l, id], j) => `<button class="btn s ${j ? 'ghost' : 'lt'}" data-a="ac_${esc(a)}" data-key="${esc(it.key)}" data-id="${esc(id || '')}" data-pid="${esc(it.pid || '')}">${a === 'assign' && it.asg ? 'Reassign' : esc(l)}</button>`).join('')}${it.pid ? `<a class="btn s ghost" href="#p-${esc(it.pid)}">Open project</a>` : ''}</div></div></article>`).join('')}
      ${more.length ? `<div class="amore">${more.map(it => `<a href="#actions"><span class="pp p${it.pri}">${HA.own(PRIL, it.pri)}</span><span class="t">${esc(it.what)}</span><span class="c">${esc(it.cat)}</span></a>`).join('')}${I.length > 7 ? `<a href="#actions" class="all">See all ${I.length} in the Action Centre →</a>` : ''}</div>` : ''}</section>`;

    // agenda
    const R = HA.ui.cc.range, A = agenda(R);
    const ag = `<section class="panel"><header><h2>${R === 'today' ? 'Today' : 'Next 7 days'}</h2><span class="seg mini"><button data-a="ccrange" data-id="today" aria-pressed="${R === 'today'}">Today</button><button data-a="ccrange" data-id="week" aria-pressed="${R === 'week'}">Week</button></span></header>
      ${A.length ? `<div class="agenda">${A.map((x, i) => `${R !== 'today' && (i === 0 || A[i - 1].d !== x.d) ? `<div class="agd">${HA.days(x.d) === 0 ? 'Today' : HA.days(x.d) === 1 ? 'Tomorrow' : (HA.pd(x.d)?.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' }) || '')}</div>` : ''}${x.ref === 'act' ? '<a href="#actions" class="agr">' : `<button class="agr" data-a="openref" data-ref="${esc(x.ref)}">`}<span class="agt">${x.t || '—'}</span><span class="agk" style="background:${HA.own(KCOL, x.k)}"></span><span class="agb"><b>${esc(x.title)}</b><small>${esc(x.k)}${x.sub ? ' · ' + esc(x.sub) : ''}</small></span>${x.ref === 'act' ? '</a>' : '</button>'}`).join('')}</div>` : '<p class="empty">Nothing scheduled.</p>'}
      <div class="lg" style="margin-top:12px">${Object.entries(KCOL).map(([k2, c]) => `<span><i style="background:${c}"></i>${k2}</span>`).join('')}</div></section>`;

    // project health
    const hcol = ['var(--sage)', 'var(--amber)', 'var(--red)'];
    const health = `<section class="panel"><header><h2>Project health</h2><a href="#projects">Project tracker</a></header>
      <div class="hbar">${[[on, 'On track', 0], [risk, 'At risk', 1], [del, 'Delayed', 2]].filter(x => x[0]).map(x => `<div style="flex:${x[0]};background:${hcol[x[2]]}"><b>${x[0]}</b> ${x[1]}</div>`).join('')}</div>
      <div class="hgrid">${H.map(([p, h]) => { const nm = D.milestones.filter(m => m.pid === p.id && !m.done).sort((a, b) => a.due.localeCompare(b.due))[0], pr = HA.progress(p), ld = HA.lead(p); return `<a class="hcard h${h.lvl}" href="#p-${esc(p.id)}"><div class="hth">${HA.sketch(p, 120)}</div><div class="hb"><div class="row" style="justify-content:space-between;gap:6px"><b>${esc(p.name)}</b>${HA.healthPill(p, h)}</div><div class="hs">${esc(p.stage)}</div><div class="prog"><i style="width:${pr}%"></i></div>
        <div class="hm"><span>${pr}%</span>${fin ? `<span class="pill ${h.fin.c}" title="${esc(h.fin.t)}">Fees ${h.fin.s.toLowerCase()}</span>` : ''}${h.appr.length ? `<span class="pill w">${h.appr.length} approval${h.appr.length > 1 ? 's' : ''}</span>` : ''}${HA.av(ld)}</div>
        ${h.lvl ? `<p class="hr">${esc(h.reasons[0])}${h.reasons.length > 1 ? ` <span>+${h.reasons.length - 1}</span>` : ''}</p>` : `<p class="hn">Next: ${nm ? esc(nm.name) + ' · ' + HA.fd(nm.due) : 'no milestone set'}</p>`}</div></a>`; }).join('')}</div></section>`;

    // finance
    let finS = '';
    if (fin) {
      const y = new Date(); y.setFullYear(y.getFullYear() - 1); const ys = HA.iso(y);
      const billed = D.invoices.filter(i => i.sent && i.date >= ys).reduce((a, i) => a + HA.invT(i).sub, 0);
      let coll = 0; D.invoices.forEach(i => { const t = HA.invT(i); (i.payments || []).forEach(p => { if (p.d >= ys) coll += p.amt * (t.total ? t.sub / t.total : 1); }); });
      const mon = HA.monthly().slice(-6), mx = Math.max(1, ...mon.map(m => Math.max(m[1], m[2])));
      const prof = D.projects.filter(p => HA.state(p) === 'Active' && p.fee).map(p => [p, HA.projFin(p)]).sort((a, b) => b[1].profit - a[1].profit), pm = Math.max(1, ...prof.map(x => Math.abs(x[1].profit)));
      finS = `<section class="panel"><header><h2>Finance</h2><a href="#finance">Finance tracker</a></header>
        <div class="fgrid"><div><span>Billed</span><b>${HA.cr(billed)}</b><small>12 months, excl. GST</small></div><div><span>Collected</span><b>${HA.cr(coll)}</b><small>${billed ? Math.round(coll / billed * 100) : 0}% of billed</small></div><div><span>Outstanding</span><b>${HA.cr(out)}</b><small>incl. GST</small></div><div class="${odI.length ? 'bad' : ''}"><span>Overdue</span><b>${HA.cr(odAmt)}</b><small>${odI.length} invoice${odI.length === 1 ? '' : 's'}</small></div></div>
        <div class="mini6">${mon.map(m => `<div title="${esc(m[0])}: in ${esc(HA.cr(m[1]))}, out ${esc(HA.cr(m[2]))}"><span class="pr"><i style="height:${m[1] / mx * 100}%"></i><i class="e" style="height:${m[2] / mx * 100}%"></i></span><small>${m[0]}</small></div>`).join('')}</div><div class="lg"><span><i style="background:var(--ink)"></i>Collected</span><span><i style="background:var(--sand)"></i>Spent</span></div>
        <h3 class="h3s">Net by active project</h3>${prof.map(([p, f]) => `<a class="nrow" href="#p-${esc(p.id)}"><span>${esc(p.name)}</span><span class="tr"><i style="width:${Math.abs(f.profit) / pm * 100}%;background:${f.profit < 0 ? 'var(--red)' : 'var(--sage)'}"></i></span><b>${HA.cr(f.profit)}</b></a>`).join('')}</section>`;
    }

    // team
    const team = `<section class="panel"><header><h2>Team</h2><a href="#team">Workload</a></header>${D.team.filter(m => m.id !== HA.P0()).map(m => { const T = D.tasks.filter(t => t.who === m.id && t.status !== 'Done' && !t.archived).sort((a, b) => a.due.localeCompare(b.due)), od = T.filter(HA.overdue).length, P = D.projects.filter(p => p.team.includes(m.id) && HA.state(p) === 'Active'), nx = T.find(t => HA.days(t.due) >= 0); return `<div class="tmr">${HA.av(m.id)}<div class="tmb"><div class="tmt"><b>${esc(m.name.split(' ')[0])}</b><span>${esc(m.role)}</span></div><div class="tml"><span class="seg6">${Array.from({ length: 6 }, (_, i) => `<i class="${i < od ? 'o' : i < T.length ? 'f' : ''}"></i>`).join('')}</span><small>${T.length} open${od ? ` · <em>${od} overdue</em>` : ''}</small></div><small class="tmn">${nx ? 'Next: ' + esc(nx.title) + ' · ' + HA.fd(nx.due) : P.length ? esc(P.map(p => p.name).join(', ')) : 'No open tasks'}</small></div></div>`; }).join('')}</section>`;

    const recent = `<section class="panel"><header><h2>Recent activity</h2></header>${HA.feed(D.activity.filter(a => fin || a.type !== 'payment').slice(0, 7))}</section>`;

    const summary = boss ? `${act.length} active projects: ${on} on track, ${risk} at risk${del ? `, <b class="red">${del} delayed</b>` : ''}. ${crit ? `<b class="red">${crit} critical</b> and ` : ''}${apprN} approval${apprN === 1 ? '' : 's'} waiting for you.` : `${I.length} items need you. ${D.tasks.filter(t => t.who === me.id && t.status !== 'Done' && !t.archived).length} open tasks.`;
    return `<div class="cch"><div><p class="date">${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p><h1>${hi}, ${esc(me.name.split(' ')[0])}</h1><p class="lede">${summary}</p></div><button class="btn" data-a="ccquick" aria-haspopup="true">${HA.icon('plus')}Quick actions</button></div>
      ${kpis}<div class="cc2"><div class="c-attn">${attn}</div><div class="c-ag">${ag}</div><div class="c-health">${health}</div><div class="c-fin">${finS || recent}</div><div class="c-team">${team}</div>${finS ? `<div class="c-rec">${recent}</div>` : ''}</div>`;
  };
})();
