// Studio OS · from the meeting with Harsha (30 Dec 2026).
// Part 1: website enquiries with the clicks-only brief: brief on the lead, a reply or polite decline in one tap,
//         and where enquiries come from (area, ad tag, type) so ads can be aimed.
(function () {
  const esc = HA.esc, db = () => HA.db();
  const arr = v => Array.isArray(v) ? v : [];
  const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const txt = v => (v == null ? '' : String(v));

  // ============================================================== enquiries
  const MSG = {
    ack: 'Hello {name}, thank you for your enquiry with Haarsha Architects about your {what}. We have your details and will get back to you shortly.\n\nHaarsha Architects',
    decline: 'Hello {name}, thank you for considering Haarsha Architects for your {what}. Our studio is fully committed at the moment, so we will not be able to take this up just now. We wish you the very best with the project.\n\nHaarsha Architects'
  };
  HA.enqMsg = (kind, l, c) => {
    const S = obj(db().settings), b = obj(l.brief), what = txt(b.sector || l.title || 'project').toLowerCase().replace(/^residential$/, 'home');
    return txt(S['msg_' + kind] || MSG[kind]).replace(/\{name\}/g, txt(c?.name).split(' ')[0] || 'there').replace(/\{what\}/g, what + (b.sector && !/project|interiors/.test(what) ? ' project' : ''));
  };
  const waNum = p => { const d = txt(p).replace(/\D/g, ''); return d.length === 10 ? '91' + d : d; };
  HA.waLink = (phone, text) => `https://wa.me/${waNum(phone)}?text=${encodeURIComponent(text)}`;
  const area = b => b.region === 'In Bengaluru' ? `${b.zone || '?'} Bengaluru${b.setting === 'Outskirts or rural' ? ' (outskirts)' : ''}` : b.city ? `${b.city}${b.region === 'Outside Karnataka' ? ' (outside Karnataka)' : ''}` : '';
  HA.enqArea = l => area(obj(l.brief)) || txt(HA.contact(l.cid)?.loc).split(',')[0] || 'Not given';

  HA.leadExtra = (l, c) => {
    const b = obj(l.brief), has = Object.keys(b).length;
    const f = (k, v) => v ? `<div><span>${k}</span>${esc(v)}</div>` : '';
    const brief = has ? `<div class="sec"><h3>Brief from the enquiry form</h3><div class="facts">${f('Needs', b.need)}${f('Type', [b.sector, b.kind].filter(Boolean).join(', '))}${f('Plot', b.plot ? b.plot.replace('-', ' to ').replace('+', ' and above') + ' sq ft' : '')}${f(b.need === 'Interiors' ? 'Area' : 'Built-up', b.sqft ? Number(b.sqft).toLocaleString('en-IN') + ' sq ft' : '')}${f('Site', b.scale)}${f('Budget', b.budget_label)}${f('Where', area(b))}${f('Start', b.timeline)}${f('Came from', b.src ? 'Ad: ' + b.src : b.heard)}</div></div>` : '';
    const open = !['Project Confirmed', 'Not Proceeding'].includes(l.stage);
    const acts = c?.phone || c?.email ? `<div class="row sec">${open && c.phone ? `<a class="btn s" href="${esc(HA.waLink(c.phone, HA.enqMsg('ack', l, c)))}" target="_blank" rel="noopener" data-a="enqack" data-id="${esc(l.id)}">Reply on WhatsApp</a>` : ''}${open ? `<button class="btn s g" data-a="enqdecline" data-id="${esc(l.id)}">Not taking this up</button>` : ''}${l.declined ? `<span class="note">Declined ${HA.fd(l.declined)}${l.declinedVia ? ' by ' + esc(l.declinedVia) : ''}</span>` : ''}</div>` : '';
    return brief + acts;
  };
  HA.A.enqack = el => { const l = db().leads.find(x => x.id === el.dataset.id); if (!l) return; window.open(el.href, '_blank', 'noopener'); l.notes.unshift({ d: HA.today(), t: 'Replied on WhatsApp: we will get back shortly', by: db().me }); if (l.stage === 'New Inquiry') l.acked = HA.today(); HA.save(); return true; };
  HA.A.enqdecline = el => {
    const l = db().leads.find(x => x.id === el.dataset.id), c = HA.contact(l?.cid); if (!l || !c) return;
    HA.openPanel(`<p class="muted" style="margin:0">Not taking this up</p><h2>${esc(c.name)}</h2><p>This message goes to them from your phone or email. The lead then moves to Not proceeding, and the record stays.</p>
      <label style="display:grid;gap:4px;font-size:14px;color:var(--mute)">Message<textarea id="decmsg" rows="7" style="border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:10px">${esc(HA.enqMsg('decline', l, c))}</textarea></label>
      <div class="row sec">${c.phone ? `<button class="btn" data-a="enqdecsend" data-id="${esc(l.id)}" data-via="WhatsApp">Send on WhatsApp</button>` : ''}${c.email ? `<button class="btn g" data-a="enqdecsend" data-id="${esc(l.id)}" data-via="email">Send by email</button>` : ''}<button class="btn g" data-a="enqdecsend" data-id="${esc(l.id)}" data-via="">Decline without a message</button></div>`);
  };
  HA.A.enqdecsend = el => {
    const l = db().leads.find(x => x.id === el.dataset.id), c = HA.contact(l?.cid); if (!l || !c) return;
    const via = el.dataset.via, m = (HA.$('decmsg')?.value || '').slice(0, 1500);
    if (via === 'WhatsApp') window.open(HA.waLink(c.phone, m), '_blank', 'noopener');
    else if (via === 'email') location.href = `mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent('Your enquiry with Haarsha Architects')}&body=${encodeURIComponent(m)}`;
    l.declined = HA.today(); l.declinedVia = via;
    HA.moveLead(l.id, 'Not Proceeding');
    l.notes.unshift({ d: HA.today(), t: via ? `Declined by the studio, message sent by ${via}` : 'Declined by the studio (no message sent)', by: db().me });
    HA.save(); HA.close(true); HA.render(); HA.toast(via ? 'Declined. Check the message went out.' : 'Declined');
  };

  // where enquiries come from: area, ad tag and type, and how many became projects
  HA.crmExtra = D => {
    const L = arr(D.leads).filter(l => l && (l.web || Object.keys(obj(l.brief)).length));
    if (!L.length) return `<div class="card"><h2>Where enquiries come from</h2><p class="empty">Shows once enquiries arrive through the website form. Give each ad its own link, for example <code>…/contact/?src=ig-jpnagar-interiors</code>, to see which ads bring work.</p></div>`;
    const tally = key => { const m = {}; L.forEach(l => { const k = key(l) || 'Not given'; m[k] = m[k] || [0, 0, 0]; m[k][0]++; if (l.stage === 'Project Confirmed') m[k][1]++; if (l.stage === 'Not Proceeding') m[k][2]++; }); return Object.entries(m).sort((a, b) => b[1][0] - a[1][0]); };
    const block = (h, rows, note) => `<div class="card"><h2>${h}</h2>${HA.ch.bars(rows.slice(0, 12).map(([k, v]) => [k, v[0]]))}<p class="note">${rows.filter(([, v]) => v[1] || v[2]).slice(0, 8).map(([k, v]) => `${esc(k)}: ${v[1]} confirmed, ${v[2]} not proceeding`).join(' · ') || note}</p></div>`;
    return `<h2 style="margin:26px 0 12px">Where enquiries come from <small class="note">${L.length} through the website</small></h2><div class="grid g2">
      ${block('By area', tally(HA.enqArea), 'No confirmed projects from these yet.')}
      ${block('By ad or source', tally(l => obj(l.brief).src ? 'Ad: ' + obj(l.brief).src : obj(l.brief).heard || HA.contact(l.cid)?.source), 'Tag each ad\'s link with ?src= to compare ads.')}
      ${block('By type', tally(l => [obj(l.brief).sector, obj(l.brief).kind].filter(Boolean).join(', ')), '')}
      ${block('By budget', tally(l => obj(l.brief).budget_label), '')}</div>`;
  };
})();
