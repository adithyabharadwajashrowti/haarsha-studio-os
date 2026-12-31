// The dashboard and the chat app share one project chat (Harsha, 30 Dec): the studio, the client, contractors,
// consultants and vendors in one place, instead of WhatsApp. In the live app the project's "Project chat" tab is that
// chat; the demo keeps the earlier in-app version. Also here:
//   * people outside the studio: invite them (a one-time code for one email), see who is in, remove them
//   * drawings sent to the client app from the register, with proof of who opened which revision, and when
//     (advance copies are stamped "not for construction")
//   * @mention tickets and "OK to proceed?" approvals from the app, in the Action Centre
// Every rule (who may read, send, invite, decide) is checked by the database (0011, 0012); this file only shows it.
(function () {
  const esc = HA.esc, db = () => HA.db();
  const arr = v => Array.isArray(v) ? v : [];
  const objs = v => arr(v).filter(x => x && typeof x === 'object' && !Array.isArray(x));
  const txt = v => (v == null ? '' : String(v));
  const on = () => HA.mode === 'live' && !!(HA.sb && HA.member);
  const CH = HA.CH = { me: null, conv: {}, data: {}, err: {}, busy: {}, inbox: null, sub: null };
  const KIND = { studio: 'Studio', client: 'Client', contractor: 'Contractor', consultant: 'Consultant', vendor: 'Vendor' };
  const MSGCOLS = 'id, seq, sender_id, kind, body, mentions, attachment_id, meta, created_at, edited_at, deleted_at, reply_to';

  const rpc = async (fn, args) => { const { data, error } = await HA.sb.rpc(fn, args || {}); if (error) throw error; return data; };
  const q = async b => { const { data, error } = await b; if (error) throw error; return data || []; };
  const nice = e => { const m = txt(e && (e.message || e)); return /fetch|network|timeout|load failed/i.test(m) ? 'No connection right now. It will load when the connection is back.' : m.replace(/^.*?ERROR:\s*/, '').slice(0, 200) || 'Something went wrong'; };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));
  const when = t => { if (!t) return ''; const d = new Date(t); return isNaN(d) ? '' : d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  const ageDays = t => t ? Math.floor((Date.now() - new Date(t).getTime()) / 864e5) : 0;

  CH.profile = async () => { if (CH.me) return CH.me; const p = await rpc('chat_ensure_profile', {}); CH.me = p && p.id || null; return CH.me; };
  CH.convOf = async pid => { if (CH.conv[pid]) return CH.conv[pid]; await CH.profile(); const id = await rpc('chat_join_project', { p_pid: pid }); CH.conv[pid] = id; return id; };

  // everything the chat tab and the drawings card show for one project
  CH.load = async (pid, quiet) => {
    if (CH.busy[pid]) return; CH.busy[pid] = true;
    try {
      const c = await CH.convOf(pid);
      const [msgs, mem, tks, team, recs] = await Promise.all([
        q(HA.sb.from('chat_messages').select(MSGCOLS).eq('conversation_id', c).order('seq', { ascending: false }).limit(100)),
        q(HA.sb.from('chat_members').select('user_id, role, left_at').eq('conversation_id', c)),
        q(HA.sb.from('chat_tickets').select('id, message_id, assignee_id, status, created_at, seen_at, done_at').eq('conversation_id', c)),
        rpc('chat_team_profiles').catch(() => []), rpc('chat_drawing_receipts', { p_pid: pid }).catch(() => [])]);
      const ids = [...new Set([...mem.map(m => m.user_id), ...msgs.map(m => m.sender_id)])];
      const att = [...new Set(msgs.map(m => m.attachment_id).filter(Boolean))];
      const [people, files] = await Promise.all([ids.length ? q(HA.sb.from('chat_profiles').select('id, display_name, kind, company, deleted_at').in('id', ids)) : [],
        att.length ? q(HA.sb.from('chat_attachments').select('id, name, mime, bytes').in('id', att)) : []]);
      const prev = CH.data[pid] && JSON.stringify(CH.data[pid].raw);
      const raw = { msgs, mem, tks, team, recs, people, files };
      CH.data[pid] = { conv: c, raw, at: Date.now() }; delete CH.err[pid];
      if (!quiet || prev !== JSON.stringify(raw)) CH.repaint();
      CH.listen(pid, c);
    } catch (e) { CH.err[pid] = nice(e); CH.repaint(); }
    finally { CH.busy[pid] = false; }
  };
  // repaint only the parts on screen, and never under an open form
  CH.repaint = () => { if (HA.$('mf') || document.querySelector('.panel.open, #panel.open')) return; if (HA.$('chlive') || HA.$('chdraw')) HA.render(); };

  // the open chat refreshes itself: Realtime says "something changed", a slow poll covers a dropped connection
  CH.listen = (pid, c) => {
    if (CH.sub && CH.sub.c === c) return;
    if (CH.sub) { try { HA.sb.removeChannel(CH.sub.ch); } catch (e) { } CH.sub = null; }
    try {
      const ch = HA.sb.channel('conv:' + c, { config: { private: true } });
      const again = () => { clearTimeout(CH.sub && CH.sub.t); if (CH.sub) CH.sub.t = setTimeout(() => CH.load(pid, true), 300); };
      ch.on('broadcast', { event: 'insert' }, again).on('broadcast', { event: 'update' }, again).subscribe();
      CH.sub = { c, pid, ch };
    } catch (e) { }
  };
  setInterval(() => { const s = CH.sub; if (s && on() && document.visibilityState === 'visible' && (HA.$('chlive') || HA.$('chdraw'))) CH.load(s.pid, true); }, 30000);

  const view = pid => {
    const d = CH.data[pid]; if (!d) return null;
    const { msgs, mem, tks, team, recs, people, files } = d.raw;
    const P = Object.fromEntries(people.map(p => [p.id, p])), F = Object.fromEntries(files.map(f => [f.id, f]));
    const inChat = mem.filter(m => !m.left_at), mine = inChat.find(m => m.user_id === CH.me);
    return { ...d.raw, conv: d.conv, P, F, inChat, admin: mine?.role === 'admin', name: id => (P[id]?.deleted_at ? 'Deleted user' : P[id]?.display_name) || 'Someone',
      label: id => { const p = P[id]; if (!p) return ''; return p.kind === 'studio' ? '' : [KIND[p.kind] || p.kind, p.company].filter(Boolean).join(', '); },
      outside: inChat.filter(m => P[m.user_id] && P[m.user_id].kind !== 'studio'), teamIds: Object.fromEntries(arr(team).map(t => [t.team_id, t.id])), tks, recs };
  };

  // ============================================================== the project chat tab (live)
  const chat0 = HA.WS.chat;
  HA.WS.chat = p => {
    if (!on()) return chat0(p);
    if (CH.err[p.id] && !CH.data[p.id]) return `<div class="card" id="chlive"><h2>Project chat</h2><p>${esc(CH.err[p.id])}</p><button class="btn s" data-a="chreload" data-id="${esc(p.id)}">Try again</button></div>`;
    const v = view(p.id);
    if (!v) { CH.load(p.id); return `<div class="card" id="chlive"><h2>Project chat</h2><p class="note">Opening the project chat…</p></div>`; }
    const tkOf = id => v.tks.filter(t => t.message_id === id);
    const fileBtn = (m, label) => m.attachment_id && !m.deleted_at ? `<button class="btn s g" data-a="chfile" data-att="${esc(m.attachment_id)}">${esc(label || v.F[m.attachment_id]?.name || 'Open file')}</button>` : '';
    const body = m => {
      if (m.deleted_at) return '<div class="muted" style="font-style:italic">This message was deleted</div>';
      const meta = m.meta && typeof m.meta === 'object' ? m.meta : {};
      const t = m.body ? `<div style="white-space:pre-wrap;margin:4px 0">${esc(m.body)}</div>` : '';
      if (m.kind === 'drawing') return `<div style="margin:4px 0"><b style="font-weight:500">Drawing ${esc(meta.no || '')} ${esc(meta.rev || '')}</b> <small class="note">${esc(meta.purpose || '')}</small> ${fileBtn(m, 'Open')}</div>${t}`;
      if (m.kind === 'checkpoint') { const c = objs(db().sitechecks).find(x => x.id === meta.sitecheck_id); return `<div style="margin:4px 0">Site photo${c ? ` for ${esc(c.no)} check ${esc(c.k)}: ${esc(c.t)}` : ''} ${fileBtn(m, 'Open photo')}</div>${t}`; }
      if (m.kind === 'approval') {
        const st = meta.status || 'pending', me = meta.approver === CH.me;
        const btns = st === 'pending' && me ? ` <button class="btn s" data-a="chdec" data-id="${esc(m.id)}" data-v="approved" data-p="${esc(p.id)}">OK, proceed</button> <button class="btn s g" data-a="chdec" data-id="${esc(m.id)}" data-v="declined" data-p="${esc(p.id)}">Not yet</button>` : '';
        const s = st === 'pending' ? `<span class="pill w">Waiting for ${esc(v.name(meta.approver))}</span>` : `<span class="pill ${st === 'approved' ? 'ok' : ''}">${st === 'approved' ? 'Approved' : 'Not approved'}${meta.decided_at ? ' ' + esc(when(meta.decided_at)) : ''}</span>${meta.note ? ` <small>“${esc(meta.note)}”</small>` : ''}`;
        return `<div class="warnbox" style="margin:6px 0"><b style="font-weight:500">Asks for approval:</b> ${esc(m.body || '')}<div class="row" style="gap:6px;margin-top:6px">${s}${btns}</div></div>`;
      }
      if (['image', 'file', 'voice'].includes(m.kind)) return `${t}<div>${fileBtn(m, m.kind === 'image' ? 'Open photo' : m.kind === 'voice' ? 'Play voice note' : null)}</div>`;
      return t;
    };
    const row = m => {
      const tl = tkOf(m.id).map(t => { const lab = { open: 'Open', seen: 'Seen', done: 'Done' }[t.status] || t.status, mine = t.assignee_id === CH.me && t.status !== 'done';
        return `<span class="pill ${t.status === 'done' ? 'ok' : t.status === 'seen' ? '' : 'w'}">${esc(v.name(t.assignee_id))}: ${esc(lab)}</span>${mine ? `${t.status === 'open' ? ` <button class="btn s g" data-a="chtk" data-id="${esc(t.id)}" data-v="seen" data-p="${esc(p.id)}">Seen</button>` : ''} <button class="btn s" data-a="chtk" data-id="${esc(t.id)}" data-v="done" data-p="${esc(p.id)}">Done</button>` : ''}`; }).join(' ');
      const who = v.label(m.sender_id);
      return `<li style="display:block;padding:10px 0;border-bottom:1px solid var(--line)"><div class="row" style="justify-content:space-between"><span><b style="font-weight:500">${esc(m.sender_id === CH.me ? 'You' : v.name(m.sender_id))}</b>${who ? ` <small class="note">${esc(who)}</small>` : ''}</span><small class="muted">${esc(when(m.created_at))}${m.edited_at ? ' · edited' : ''}</small></div>${body(m)}${tl ? `<div class="row" style="gap:6px">${tl}</div>` : ''}</li>`;
    };
    const L = v.msgs.slice().sort((a, b) => a.seq - b.seq);
    const others = v.inChat.filter(m => m.user_id !== CH.me);
    const open = v.tks.filter(t => t.status !== 'done').length;
    const peopleCard = () => {
      const st = v.inChat.filter(m => v.P[m.user_id]?.kind === 'studio');
      const want = HA.people(p).map(id => v.teamIds[id]).filter(id => id && !v.inChat.some(m => m.user_id === id));
      const noProfile = HA.people(p).filter(id => !v.teamIds[id]).map(HA.first);
      const li = m => `<li><span>${esc(m.user_id === CH.me ? 'You' : v.name(m.user_id))}${v.label(m.user_id) ? ` <small class="note">${esc(v.label(m.user_id))}</small>` : ''}${m.role === 'admin' ? ' <small class="pill">admin</small>' : ''}</span>${v.admin && m.user_id !== CH.me ? `<button class="btn s g" data-a="chrm" data-id="${esc(m.user_id)}" data-p="${esc(p.id)}">Remove</button>` : ''}</li>`;
      return `<div class="card"><h2>People in this chat <small class="note">${v.inChat.length}</small></h2>
        <p class="note" style="margin-top:0">Clients, contractors, consultants and vendors use the Haarsha app on their phone. They see this chat and what is sent in it, nothing else from Studio OS.</p>
        <h3 class="note" style="margin:10px 0 4px">From outside the studio</h3><ul class="list">${v.outside.map(li).join('') || '<li class="empty">Nobody yet. Invite the client, the contractor or a consultant.</li>'}</ul>
        <h3 class="note" style="margin:10px 0 4px">Studio</h3><ul class="list">${st.map(li).join('')}</ul>
        ${v.admin ? `<div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn s" data-a="chinv" data-p="${esc(p.id)}">Invite someone from outside</button>${want.length ? `<button class="btn s g" data-a="chteam" data-p="${esc(p.id)}">Add the project team (${want.length})</button>` : ''}</div>` : '<p class="note">The project lead or the principal invites people.</p>'}
        ${noProfile.length ? `<p class="note">Not in the chat yet because they have not signed in since it started: ${esc(noProfile.join(', '))}. They join when they open this tab.</p>` : ''}</div>`;
    };
    return `<div class="grid g2" id="chlive" style="align-items:start"><div class="card"><h2>Project chat <small class="note">${open} open ticket${open === 1 ? '' : 's'}</small></h2>
      <p class="note" style="margin-top:0">One chat for the studio, the client and the site, in the dashboard and on the Haarsha app. Tag someone with @ and their name, or tick them below: they get a ticket that stays open until they mark it done.</p>
      ${CH.err[p.id] ? `<p class="note" style="color:var(--red)">${esc(CH.err[p.id])}</p>` : ''}
      <ul class="list" style="max-height:520px;overflow:auto">${L.map(row).join('') || '<li class="empty">No messages yet.</li>'}</ul>
      <div style="margin-top:12px"><textarea id="chmsg" rows="3" maxlength="4000" placeholder="Write a message. Tag people with @, for example @${esc(txt(v.name(others[0]?.user_id)).split(' ')[0] || 'Name')}" aria-label="Message" style="width:100%;border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:10px"></textarea>
      <div class="row" style="margin-top:6px;flex-wrap:wrap;gap:8px"><span class="note">Tag:</span>${others.map(m => `<label class="note" style="display:inline-flex;gap:4px;align-items:center"><input type="checkbox" class="chtag" value="${esc(m.user_id)}"> ${esc(txt(v.name(m.user_id)).split(' ')[0])}</label>`).join('') || '<span class="note">nobody else yet</span>'}
      <button class="btn s" data-a="chsend" data-p="${esc(p.id)}" style="margin-left:auto">Send</button></div></div></div>${peopleCard()}</div>`;
  };
  HA.people = HA.people || (p => [...new Set([...arr(p.team), HA.lead(p), p.deputy, p.principal, HA.P0()].filter(Boolean))].filter(id => db().team.some(m => m.id === id)));

  HA.A.chreload = el => { delete CH.err[el.dataset.id]; delete CH.conv[el.dataset.id]; CH.load(el.dataset.id); HA.render(); };
  // @Name in the text (longest names first, so "@Ravi Interiors" wins over "@Ravi") plus anyone ticked
  CH.mentions = (text, v) => {
    const t = txt(text).toLowerCase(), out = new Set();
    v.inChat.filter(m => m.user_id !== CH.me).map(m => [m.user_id, txt(v.name(m.user_id)).toLowerCase()]).filter(x => x[1]).sort((a, b) => b[1].length - a[1].length)
      .forEach(([id, n]) => { const first = n.split(' ')[0]; if (t.includes('@' + n) || (first.length > 2 && new RegExp('@' + first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(t))) out.add(id); });
    return [...out];
  };
  HA.A.chsend = async el => {
    const pid = el.dataset.p, v = view(pid), box = HA.$('chmsg'), body = txt(box?.value).trim().slice(0, 4000); if (!v || !body) return;
    const ids = [...new Set([...CH.mentions(body, v), ...[...document.querySelectorAll('.chtag:checked')].map(x => x.value)])].filter(id => v.inChat.some(m => m.user_id === id)).slice(0, 20);
    el.disabled = true;
    try {
      const { error } = await HA.sb.from('chat_messages').insert({ conversation_id: v.conv, sender_id: CH.me, client_id: uuid(), kind: 'text', body, mentions: ids });
      if (error) throw error;
      box.value = ''; HA.toast(ids.length ? `Sent. ${ids.length} ticket${ids.length > 1 ? 's' : ''} raised.` : 'Sent');
      if (ids.length) { HA.act('task', `${HA.first(db().me)} tagged ${ids.map(id => v.name(id)).join(', ')} in the project chat`, pid); HA.save(); }
      CH.load(pid);
    } catch (e) { HA.toast(nice(e)); } finally { el.disabled = false; }
  };
  HA.A.chtk = async el => { try { await rpc('chat_ticket_set', { p_ticket: el.dataset.id, p_status: el.dataset.v }); CH.load(el.dataset.p); CH.inboxLoad(); } catch (e) { HA.toast(nice(e)); } };
  HA.A.chdec = el => {
    const go = async note => { try { await rpc('chat_decide', { p_message: el.dataset.id, p_decision: el.dataset.v, p_note: note || null }); HA.toast(el.dataset.v === 'approved' ? 'Approved. They see it on their phone.' : 'Sent back'); CH.load(el.dataset.p); CH.inboxLoad(); } catch (e) { HA.toast(nice(e)); } };
    if (el.dataset.v === 'approved') return go();
    HA.form('Not yet', [{ k: 'note', l: 'What needs to change', t: 'textarea', req: 1, full: 1 }], {}, o => { go(txt(o.note).slice(0, 300)); });
  };
  HA.A.chfile = async el => {
    if (!on()) { HA.toast('Photos and files from the app open in the live app.'); return; }
    const w = window.open('about:blank', '_blank'); if (w) w.opener = null;
    try {
      const { data, error } = await HA.sb.functions.invoke('chat-file-link', { body: { attachment_id: el.dataset.att, download: true } });
      if (error) throw error; const u = HA.safeUrl(data && data.url); if (!u) throw new Error('This file is not available.');
      if (w) w.location = u; else location.href = u;
    } catch (e) { if (w) w.close(); HA.toast(nice(e)); }
  };
  HA.A.chrm = async el => {
    if (!el.dataset.sure) { el.dataset.sure = 1; el.textContent = 'Click again to remove'; return; }
    const v = view(el.dataset.p); if (!v) return;
    try { await rpc('chat_remove_member', { p_conv: v.conv, p_user: el.dataset.id }); HA.toast('Removed from the chat. Their earlier messages stay.'); CH.load(el.dataset.p); } catch (e) { HA.toast(nice(e)); }
  };
  HA.A.chteam = async el => {
    const p = HA.proj(el.dataset.p), v = view(el.dataset.p); if (!p || !v) return;
    const ids = HA.people(p).map(id => v.teamIds[id]).filter(id => id && !v.inChat.some(m => m.user_id === id));
    try { await rpc('chat_add_members', { p_conv: v.conv, p_users: ids }); HA.toast(`${ids.length} added`); CH.load(p.id); } catch (e) { HA.toast(nice(e)); }
  };
  HA.A.chinv = el => {
    const p = HA.proj(el.dataset.p), v = view(el.dataset.p), c = HA.contact(p?.client); if (!p || !v) return;
    HA.form('Invite to ' + p.name, [{ k: 'kind', l: 'They are the', t: 'select', o: [['client', 'Client'], ['contractor', 'Contractor'], ['consultant', 'Consultant'], ['vendor', 'Vendor']], def: v.outside.length ? 'contractor' : 'client', req: 1 },
      { k: 'email', l: 'Their email (the invite works only for this address)', t: 'email', req: 1, def: v.outside.length ? '' : c?.email || '' }, { k: 'company', l: 'Company (optional)', def: v.outside.length ? '' : '' }],
    {}, o => {
      (async () => {
        try {
          const code = await rpc('chat_create_invite', { p_conv: v.conv, p_kind: o.kind, p_email: o.email.toLowerCase(), p_company: txt(o.company).slice(0, 80), p_days: 7, p_uses: 1 });
          const S = db().settings || {}, msg = `${S.studio || 'Haarsha Architects'} has added you to the ${p.name} chat.\n\n1. Install the Haarsha app on your phone.\n2. Tap "I have an invite code" and enter: ${code}\n3. Use this email: ${o.email}\n\nThe code works once and for 7 days.`;
          HA.act('team', `Invited ${o.email} (${o.kind}) to the ${p.name} chat`, p.id); HA.save();
          await new Promise(r => setTimeout(r, 400));   // let the form's own close finish its step back in history first
          HA.openPanel(`<h2>Invite code for ${esc(o.email)}</h2><p style="font-size:28px;letter-spacing:4px;font-weight:600;margin:12px 0">${esc(code)}</p>
            <p class="note">Send it to them now. It works once, for 7 days, and only with ${esc(o.email)}. It is not shown again: if it is lost, make a new one.</p>
            <textarea id="chinvmsg" readonly style="width:100%;min-height:150px;font-size:13px">${esc(msg)}</textarea>
            <div class="row" style="gap:8px;margin-top:8px"><button class="btn" data-a="chinvcopy">Copy message</button><a class="btn g" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener noreferrer">Send on WhatsApp</a></div>`);
        } catch (e) { HA.toast(nice(e)); }
      })();
    }, { save: 'Make invite code', sub: 'They get a one-time code for their email. Public sign-up stays off: only people the studio invites can join.' });
  };
  HA.A.chinvcopy = () => HA.copy(HA.$('chinvmsg')?.value || '', 'Invite message');

  // ============================================================== drawings in the client app (proof of release)
  const MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', dwg: 'image/vnd.dwg', dxf: 'image/vnd.dxf' };
  const extOf = n => (/\.([a-z0-9]{1,5})$/i.exec(txt(n)) || [, ''])[1].toLowerCase();
  const dr0 = HA.WS.drawreg;
  HA.WS.drawreg = p => {
    const base = dr0(p); if (!on()) return base;
    const v = view(p.id);
    if (!v) { if (!CH.err[p.id]) CH.load(p.id); return `<div class="card" id="chdraw" style="margin-bottom:14px"><h2>Drawings in the client app</h2><p class="note">${esc(CH.err[p.id] || 'Loading…')}</p></div>` + base; }
    const D = db(), list = D.drawings.filter(d => d && d.pid === p.id && ['Issued', 'Approved'].includes(HA.dwState(d)));
    const outside = v.outside.map(m => m.user_id);
    const rows = list.map(d => {
      const sent = v.recs.filter(r => r.drawing_id === d.id && !r.deleted).sort((a, b) => txt(b.sent).localeCompare(txt(a.sent)));
      const last = sent[0], cur = last && last.rev === d.rev, adv = HA.isAdvance(d);
      const opened = last ? objs(last.opened) : [];
      const notYet = last ? v.outside.filter(m => !opened.some(o => o.name === v.P[m.user_id]?.display_name)).map(m => v.name(m.user_id) + (v.P[m.user_id]?.company ? ' (' + v.P[m.user_id].company + ')' : '')) : [];
      const st = !last ? '<span class="muted">Not sent</span>'
        : `Sent ${esc(last.rev)}${last.purpose ? ' ' + esc(last.purpose) : ''} on ${esc(when(last.sent))} by ${esc(last.by || '')}${opened.length ? `<div class="note">Opened by ${opened.map(o => `${esc(o.company || o.name)} ${esc(when(o.first))}`).join('; ')}</div>` : ''}${notYet.length ? `<div class="note" style="color:var(--red)">Not opened yet: ${esc(notYet.join(', '))}</div>` : ''}`;
      return `<tr><td>${esc(d.no)}</td><td>${esc(d.title)}<div class="note">${esc(d.rev)}${d.purpose ? ' · ' + esc(d.purpose) : ''}${adv ? ' · advance copy, stamped “not for construction”' : ''}</div></td><td>${st}</td><td>${HA.canTeam(p) ? `<button class="btn s${cur ? ' g' : ''}" data-a="dwchat" data-id="${esc(d.id)}">${cur ? 'Send again' : last ? 'Send ' + esc(d.rev) : 'Send to the chat'}</button>` : ''}</td></tr>`;
    }).join('');
    return `<div class="card" id="chdraw" style="margin-bottom:14px"><h2>Drawings in the client app <small class="note">${outside.length} ${outside.length === 1 ? 'person' : 'people'} from outside in the chat</small></h2>
      <p class="note" style="margin-top:0">Send an issued drawing to the project chat: the client and the site get it on their phone, and you see who opened which revision and when. That is the proof the drawing reached them. Anything not issued for construction goes as an advance copy, stamped “not for construction” on every page.</p>
      ${list.length ? `<div class="scroll"><table class="stack"><thead><tr><th>No.</th><th>Drawing</th><th>In the app</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="note">Drawings appear here once they are approved or issued.</p>'}</div>` + base;
  };
  HA.A.dwchat = el => {
    const D = db(), d = D.drawings.find(x => x.id === el.dataset.id), p = d && HA.proj(d.pid); if (!d || !p || !HA.canTeam(p)) return;
    const docs = D.docs.filter(x => x.pid === p.id && (x.file || HA.blobFiles?.[x.id]) && /\.(pdf|jpe?g|png|webp|dwg|dxf)$/i.test(x.name));
    const norm = v => txt(v).toUpperCase().replace(/[^A-Z0-9]/g, ''), key = norm(d.no);
    const guess = docs.find(x => x.name === d.file) || (key ? docs.find(x => norm(x.name).includes(key)) : null) || null;
    const adv = HA.isAdvance(d);
    HA.form(`Send ${d.no} ${d.rev} to the project chat`, [
      { k: 'doc', l: 'File from the project documents', t: 'select', o: docs.map(x => [x.id, `${x.name} (${x.rev})`]), blank: docs.length ? 'Choose a file' : 'No PDFs in this project’s documents', def: guess?.id || '' },
      { k: 'up', l: 'Or upload the file now', t: 'file' }, { k: 'note', l: 'Message with it (optional)', full: 1 }], {}, o => {
      const up = o.up && o.up[0], src = up ? null : D.docs.find(x => x.id === o.doc);
      if (!up && !src) { HA.$('ferr').textContent = 'Choose a file from the documents or upload one.'; return false; }
      if (up && up.size > 25 * 1048576) { HA.$('ferr').textContent = 'Files can be up to 25 MB in the chat.'; return false; }
      if (adv && /\.(dwg|dxf)$/i.test(up ? up.name : src.name)) { HA.$('ferr').textContent = 'An advance copy must be a PDF or an image so it can carry the “not for construction” stamp.'; return false; }
      CH.sendDrawing(p, d, up, src, txt(o.note).trim().slice(0, 4000));
    }, { save: adv ? 'Stamp and send' : 'Send', sub: adv ? `This drawing is ${HA.dwState(d) === 'Issued' ? 'issued ' + (d.purpose ? 'for ' + d.purpose : '') : 'not issued yet'}: it is sent as an advance copy, stamped “not for construction”. The stored file is not changed.` : 'Issued for construction: sent as it is.' });
  };
  CH.sendDrawing = async (p, d, up, src, note) => {
    HA.toast('Sending…');
    try {
      const c = await CH.convOf(p.id);
      let blob = up || HA.blobFiles?.[src.id] || await HA.docFiles.blob(src.file || src.revs?.[src.revs.length - 1]?.file), name = up ? up.name : src.name;
      const adv = HA.isAdvance(d);
      if (adv) { const s = await HA.advanceCopy(blob, name, { no: d.no, rev: d.rev, purpose: d.purpose }); blob = s.blob; name = s.name; }
      const ext = extOf(name), mime = MIME[ext]; if (!mime) throw new Error('Send a PDF, an image, or a DWG/DXF file.');
      if (blob.size > 25 * 1048576) throw new Error('The file is larger than 25 MB.');
      const id = uuid(), path = `conv/${c}/${id}.${ext}`;
      let r = await HA.sb.from('chat_attachments').insert({ id, conversation_id: c, uploader_id: CH.me, path, mime, bytes: blob.size, name: name.slice(0, 200) }); if (r.error) throw r.error;
      r = await HA.sb.storage.from('chat-media').upload(path, blob, { contentType: mime, upsert: false }); if (r.error) throw r.error;
      r = await HA.sb.from('chat_messages').insert({ conversation_id: c, sender_id: CH.me, client_id: uuid(), kind: 'drawing', body: note || null, attachment_id: id,
        meta: { drawing_id: d.id, no: txt(d.no).slice(0, 40), rev: txt(d.rev).slice(0, 10), purpose: adv ? (d.purpose && d.purpose !== 'GFC' ? d.purpose : 'ADVANCE') : 'GFC' } }); if (r.error) throw r.error;
      HA.act('drawing', `${d.no} ${d.rev} sent to the project chat${adv ? ' as an advance copy' : ''}`, p.id); HA.save();
      HA.toast('Sent. You will see here when they open it.'); CH.load(p.id);
    } catch (e) { HA.toast(nice(e)); }
  };

  // ============================================================== tickets and approvals in the Action Centre
  CH.inboxLoad = async () => {
    if (!on() || CH.inboxBusy) return; CH.inboxBusy = true;
    try {
      await CH.profile();
      const [convs, tks, apps] = await Promise.all([
        q(HA.sb.from('chat_conversations').select('id, project_id, title').eq('kind', 'project')),
        q(HA.sb.from('chat_tickets').select('id, message_id, conversation_id, assignee_id, status, created_at').neq('status', 'done').limit(300)),
        q(HA.sb.from('chat_messages').select('id, conversation_id, sender_id, body, created_at').eq('kind', 'approval').eq('meta->>approver', CH.me).eq('meta->>status', 'pending').limit(100))]);
      const mids = [...new Set(tks.map(t => t.message_id))], who = [...new Set([...tks.map(t => t.assignee_id), ...apps.map(a => a.sender_id)])];
      const [msgs, people] = await Promise.all([mids.length ? q(HA.sb.from('chat_messages').select('id, sender_id, body').in('id', mids)) : [], who.length ? q(HA.sb.from('chat_profiles').select('id, display_name, kind, team_id, company').in('id', who)) : []]);
      const prev = JSON.stringify(CH.inbox && CH.inbox.raw);
      const raw = { convs, tks, apps, msgs, people };
      CH.inbox = { raw, at: Date.now() };
      if (prev !== JSON.stringify(raw) && location.hash.replace('#', '') === 'actions' && !HA.$('mf')) HA.render();
    } catch (e) { } finally { CH.inboxBusy = false; }
  };
  setInterval(() => { if (on() && document.visibilityState === 'visible') CH.inboxLoad(); }, 120000);
  setTimeout(function first() { if (on()) CH.inboxLoad(); else setTimeout(first, 4000); }, 2500);

  const base = HA.actionItems;
  HA.actionItems = () => {
    const X = base(); if (!on() || !CH.inbox) return X;
    const D = db(), Rz = D.resolved || {}, A = D.assigned || {}, boss = HA.isBoss(), me = D.me;
    const add = o => { if (!boss && o.owner !== me) return; const r = HA.own(Rz, o.key); if (r && (r === 'done' || HA.days(r) > 0)) return; o.asg = HA.own(A, o.key); X.push(o); };
    const { convs, tks, apps, msgs, people } = CH.inbox.raw;
    const C = Object.fromEntries(convs.map(c => [c.id, c])), M = Object.fromEntries(msgs.map(m => [m.id, m])), P = Object.fromEntries(people.map(p => [p.id, p]));
    const nm = id => P[id] ? (P[id].company || P[id].display_name) : 'Someone';
    tks.forEach(t => {
      const c = C[t.conversation_id], p = c && HA.proj(c.project_id); if (!p || p.stage === 'Archived') return;
      const who = P[t.assignee_id], owner = who?.team_id || '', age = ageDays(t.created_at), m = M[t.message_id];
      const what = txt(m?.body).replace(/\s+/g, ' ').slice(0, 90) || 'A message in the project chat';
      const btn = [['pmgo', 'Open the project chat', 'chat']];
      if (t.assignee_id === CH.me) add({ key: `chtk:${t.id}`, cat: 'Team', pri: age >= 1 ? 2 : 3, pid: p.id, owner: me, what: `Tagged in the ${p.name} chat: ${what}`, why: `${nm(m?.sender_id)} tagged you. Mark it seen, then done, in the chat.`, who: HA.pname(me), action: 'Reply in the chat', urgency: age ? age + ' days' : 'Today', btns: btn });
      // unanswered: the project lead after 2 days, the principal after 3 (outside people's tickets go to the lead at once)
      const lead = HA.lead(p), outside = who && who.kind !== 'studio';
      if (t.status === 'open' && (outside ? age >= 1 : age >= 2) && lead && lead !== owner) add({ key: `chtk2:${t.id}`, cat: 'Team', pri: 2, pid: p.id, owner: lead, what: `${nm(t.assignee_id)} has not answered a ticket in the ${p.name} chat`, why: what, who: HA.pname(lead), action: 'Follow up', urgency: age + ' days', btns: btn });
      if (t.status === 'open' && age >= 3 && HA.P0() !== owner && HA.P0() !== lead) add({ key: `chtk3:${t.id}`, cat: 'Team', pri: 1, pid: p.id, owner: HA.P0(), what: `Ticket open for ${age} days in the ${p.name} chat`, why: `${nm(t.assignee_id)}: ${what}`, who: HA.pname(lead), action: 'Ask the lead', urgency: age + ' days', btns: btn });
    });
    apps.forEach(a => {
      const c = C[a.conversation_id], p = c && HA.proj(c.project_id), age = ageDays(a.created_at);
      add({ key: `chap:${a.id}`, cat: 'Approvals', pri: age >= 1 ? 1 : 2, pid: p?.id || '', owner: me, what: `${nm(a.sender_id)} asks: ${txt(a.body).replace(/\s+/g, ' ').slice(0, 90)}`, why: `Waiting for your “OK, proceed” in the ${c?.title || 'project'} chat. They are told on their phone as soon as you answer.`, who: HA.pname(me), action: 'Approve or send back', urgency: age ? age + ' days' : 'Today', btns: p ? [['pmgo', 'Open the project chat', 'chat']] : [] });
    });
    return X;
  };
})();
