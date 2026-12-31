// Settings for the principal (Harsha, 30 Dec): how much storage the studio uses and how far it goes; the clean-up of
// working files after a month while every record stays; and sending email from the studio's own address.
// The clean-up never runs by itself: it lists what would go, and removes files only when the principal confirms.
(function () {
  const esc = HA.esc, db = () => HA.db(), T = () => HA.today();
  const arr = v => Array.isArray(v) ? v : [];
  const objs = v => arr(v).filter(x => x && typeof x === 'object' && !Array.isArray(x));
  const txt = v => (v == null ? '' : String(v));
  const on = () => HA.mode === 'live' && !!(HA.sb && HA.member);
  const gb = b => b >= 1073741824 ? (b / 1073741824).toFixed(2) + ' GB' : b >= 1048576 ? (b / 1048576).toFixed(0) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
  const S = () => { const D = db(); D.settings = D.settings || {}; return D.settings; };

  // ============================================================== storage
  HA.PLANS = { free: ['Supabase Free', 1], pro: ['Supabase Pro', 100] };   // GB of file storage included
  HA.PER_PROJECT_GB = 4.5;                                                 // Harsha's estimate: 4-5 GB a project
  const sizeOf = s => { const m = /([\d.]+)\s*(KB|MB|GB)/i.exec(txt(s)); return m ? +m[1] * ({ KB: 1024, MB: 1048576, GB: 1073741824 })[m[2].toUpperCase()] : 0; };
  let usage = null, usageErr = '';
  const loadUsage = async () => { try { const { data, error } = await HA.sb.rpc('studio_storage_usage'); if (error) throw error; usage = data; usageErr = ''; } catch (e) { usageErr = txt(e.message || e); } const el = HA.$('hk_storage'); if (el) el.innerHTML = storageBody(); };
  const storageBody = () => {
    const plan = HA.PLANS[S().storagePlan] || HA.PLANS.free, cap = plan[1] * 1073741824;
    let total, rows;
    if (on()) {
      if (usageErr) return `<p class="note">${esc(usageErr)}</p>`;
      if (!usage) return '<p class="note">Loading…</p>';
      total = objs(usage.buckets).reduce((a, b) => a + (+b.bytes || 0), 0);
      const by = {}; objs(usage.projects).concat(objs(usage.chats)).forEach(x => { by[x.pid] = (by[x.pid] || 0) + (+x.bytes || 0); });
      rows = Object.entries(by).sort((a, b) => b[1] - a[1]);
    } else {
      const by = {}; db().docs.forEach(d => { by[d.pid || ''] = (by[d.pid || ''] || 0) + sizeOf(d.size); });
      rows = Object.entries(by).sort((a, b) => b[1] - a[1]); total = rows.reduce((a, r) => a + r[1], 0);
    }
    const pct = Math.round(total / cap * 100), active = db().projects.filter(p => p && !['Completed', 'Archived'].includes(p.stage)).length;
    const fits = Math.floor(plan[1] / HA.PER_PROJECT_GB);
    return `<p style="margin:0 0 6px"><b style="font-weight:500">${gb(total)}</b> of ${plan[1]} GB used on ${esc(plan[0])} (${pct}%)${on() ? '' : ' <small class="note">(estimate from this demo’s documents)</small>'}</p>
      <div style="height:8px;background:var(--line);border-radius:4px;overflow:hidden"><div style="height:100%;width:${Math.min(100, pct)}%;background:${pct >= 80 ? 'var(--red)' : 'var(--ink)'}"></div></div>
      <p class="note">At about ${HA.PER_PROJECT_GB} GB a project, ${esc(plan[0])} holds about ${fits} project${fits === 1 ? '' : 's'}; there are ${active} active now.${plan[1] < active * HA.PER_PROJECT_GB ? ' <b style="color:var(--red);font-weight:500">That is not enough: move to Supabase Pro (100 GB, then about ₹2 a GB a month).</b>' : ''} Renders are kept at ${HA.RENDER_PX} px and SketchUp models are not uploaded, which keeps this low.</p>
      ${rows.length ? `<table class="stack"><thead><tr><th>Project</th><th>Files</th></tr></thead><tbody>${rows.slice(0, 12).map(([pid, b]) => `<tr><td>${esc(pid ? HA.prname(pid) || pid : 'Not on a project')}</td><td>${gb(b)}</td></tr>`).join('')}</tbody></table>` : ''}`;
  };

  // ============================================================== clean-up of working files
  // DRAFT rules until Harsha answers question 10: older revisions go after the number of days set; whole files only from
  // the folders he ticks. Final drawings, handovers, contracts, approvals, minutes and accounts are never touched.
  HA.CLEAN_KEEP = /contract|invoice|bill|handover|approval|account|administration|mom|gfc|archive/i;
  HA.cleanRules = () => Object.assign({ days: 30, cats: [] }, S().cleanup || {});
  HA.cleanupList = (rules = HA.cleanRules()) => {
    const out = [], days = Math.max(7, +rules.days || 30), cats = arr(rules.cats);
    db().docs.forEach(d => {
      if (!d || HA.CLEAN_KEEP.test(txt(d.cat)) || arr(d.tags).some(t => /^keep$/i.test(t))) return;
      const R = objs(d.revs), last = R.length - 1;
      R.forEach((r, i) => {
        const path = r.file || (i === last ? d.file : ''); if (!path || r.removed) return;
        const age = -HA.days(txt(r.date) || txt(d.date)); if (!(age >= days)) return;
        if (i < last) out.push({ d, r, path, age, why: `Older revision (${R[last].rev} is current)` });
        else if (cats.includes(d.cat)) out.push({ d, r, path, age, why: `Working file in ${d.cat}` });
      });
    });
    return out.sort((a, b) => b.age - a.age);
  };
  const cleanBody = () => {
    const R = HA.cleanRules(), L = HA.cleanupList(R), cats = [...new Set(db().docs.map(d => d.cat).filter(c => c && !HA.CLEAN_KEEP.test(c)))].sort();
    return `<p class="note" style="margin-top:0">Working files are removed from storage after a month; the record of each document stays (name, revision, date, who uploaded it, and when it was removed). Final drawings, handovers, contracts, approvals, minutes and accounts are always kept. <b style="font-weight:500">Nothing is removed until you confirm it here.</b> <i>Draft rules until you decide what counts as a working file.</i></p>
      <div class="row" style="gap:10px;flex-wrap:wrap;align-items:center"><label class="note">Remove after <input id="hk_days" type="number" min="7" max="365" value="${esc(R.days)}" style="width:70px"> days</label><button class="btn s g" data-a="hkrules">Save rules</button></div>
      <div class="note" style="margin:8px 0">Also remove whole files (not only older revisions) from: ${cats.map(c => `<label style="display:inline-flex;gap:4px;margin-right:10px"><input type="checkbox" class="hk_cat" value="${esc(c)}"${R.cats.includes(c) ? ' checked' : ''}> ${esc(c)}</label>`).join('') || 'no other folders yet'}</div>
      <p style="margin:10px 0 6px"><b style="font-weight:500">${L.length} file${L.length === 1 ? '' : 's'}</b> would be removed now.</p>
      ${L.length ? `<div class="scroll" style="max-height:240px"><table class="stack"><thead><tr><th>Document</th><th>Revision</th><th>Why</th><th>Age</th></tr></thead><tbody>${L.slice(0, 50).map(x => `<tr><td>${esc(x.d.name)}<div class="note">${esc(HA.prname(x.d.pid) || '')}</div></td><td>${esc(x.r.rev)}</td><td>${esc(x.why)}</td><td>${x.age} days</td></tr>`).join('')}</tbody></table></div>
        <div class="row" style="gap:8px;margin-top:8px"><button class="btn s g" data-a="hkcsv">Download the list</button>${on() ? `<button class="btn s d" data-a="hkrun">Remove ${L.length} file${L.length === 1 ? '' : 's'}…</button>` : '<span class="note">Removing files works in the live app.</span>'}</div>` : ''}
      ${objs(S().cleanLog).length ? `<p class="note">Last clean-ups: ${objs(S().cleanLog).slice(-3).reverse().map(x => `${HA.fd(x.date)}, ${x.n} files (${gb(x.bytes || 0)}) by ${esc(HA.first(x.by))}`).join('; ')}</p>` : ''}`;
  };
  HA.A.hkrules = () => {
    const days = Math.min(365, Math.max(7, Math.round(+HA.$('hk_days')?.value || 30)));
    S().cleanup = { days, cats: [...document.querySelectorAll('.hk_cat:checked')].map(x => x.value) };
    HA.act('team', `File clean-up rules set: after ${days} days`, ''); HA.save(); HA.render(); HA.toast('Rules saved. Nothing has been removed.');
  };
  HA.A.hkcsv = () => {
    const q = v => '"' + txt(v).replace(/"/g, '""') + '"';
    const csv = ['Document,Project,Folder,Revision,Uploaded,Age (days),Why,Path'].concat(HA.cleanupList().map(x => [x.d.name, HA.prname(x.d.pid), x.d.cat, x.r.rev, x.r.date || x.d.date, x.age, x.why, x.path].map(q).join(','))).join('\n');
    const u = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), a = Object.assign(document.createElement('a'), { href: u, download: `clean-up list ${T()}.csv` });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  };
  HA.A.hkrun = () => {
    if (!HA.isBoss() || !on()) return;
    const L = HA.cleanupList();
    HA.form(`Remove ${L.length} files`, [{ k: 'ok', l: 'Type REMOVE to confirm', req: 1 }], {}, o => {
      if (o.ok !== 'REMOVE') { HA.$('ferr').textContent = 'Type REMOVE in capitals to confirm.'; return false; }
      (async () => {
        let n = 0, bytes = 0, failed = 0; const me = db().me;
        for (let i = 0; i < L.length; i += 100) {
          const part = L.slice(i, i + 100);
          const { data, error } = await HA.sb.storage.from('studio-docs').remove(part.map(x => x.path));
          if (error) { failed += part.length; continue; }
          const gone = new Set(arr(data).map(x => x.name));
          part.forEach(x => { if (!gone.has(x.path)) { failed++; return; }   // storage answers with what it really removed
            x.r.removed = T(); x.r.removedBy = me; bytes += sizeOf(x.d.size); n++;
            if (x.d.file === x.path) x.d.fileRemoved = T(); });
        }
        S().cleanLog = objs(S().cleanLog).concat({ date: T(), n, bytes, by: me }).slice(-24);
        HA.act('team', `File clean-up: ${n} files removed from storage, records kept`, ''); HA.save(); HA.render();
        HA.toast(failed ? `${n} removed, ${failed} could not be removed. Try again later.` : `${n} files removed. Every record is kept.`);
      })();
    }, { save: 'Remove files', sub: `The files leave storage for good (download the list first if you want a note of them). The records stay: name, revision, date and who uploaded each one.` });
  };
  // opening a removed file explains instead of failing
  const dfile0 = HA.A.dfile;
  HA.A.dfile = el => {
    const path = el.dataset.path; let hit = null;
    db().docs.some(d => objs(d.revs).some(r => { if (r.file === path && r.removed) { hit = r; return true; } return false; }));
    if (hit) { HA.toast(`This file was removed in the clean-up on ${HA.fd(hit.removed)}. The record is kept.`); return; }
    return dfile0(el);
  };

  // ============================================================== email from the studio's address
  // Off until the studio has an email service (an account in the studio's name; the key is a Supabase secret, never in
  // the app). When it is on, handover emails go from the studio's address and the app knows they were sent.
  HA.mailOn = () => on() && S().mail === true;
  HA.sendMail = async ({ to, subject, text, pid }) => {
    const { data, error } = await HA.sb.functions.invoke('send-mail', { body: { to, subject, text, pid: pid || '' } });
    if (error) { let m = error.message || 'not sent'; try { const j = await error.context?.json?.(); if (j?.error) m = j.error; } catch (e) { } throw new Error(m); }
    if (!data || !data.id) throw new Error('not sent'); return data;
  };
  HA.A.hkmail = async () => {
    if (!on()) { HA.toast('Studio email works in the live app.'); return; }
    if (S().mail === true) { S().mail = false; HA.save(); HA.render(); HA.toast('Studio email switched off. Handover emails open your mail app again.'); return; }
    try {
      const { data, error } = await HA.sb.functions.invoke('send-mail', { body: { check: true } });
      if (error || !data?.ready) throw new Error();
      S().mail = true; HA.act('team', 'Studio email switched on', ''); HA.save(); HA.render(); HA.toast(`Switched on: emails go from ${data.from}`);
    } catch (e) { HA.toast('The email service is not set up yet. See the handover notes: it needs an account in the studio’s name.'); }
  };

  const settings0 = HA.V.settings;
  HA.V.settings = () => {
    const html = settings0();
    if (!HA.isBoss()) return html;
    if (on() && !usage && !usageErr) setTimeout(loadUsage, 0);
    const plan = S().storagePlan || 'free';
    return html + `<div class="card" style="margin-top:18px"><h2>Storage</h2><div class="row" style="gap:8px;margin-bottom:8px"><span class="note">Plan:</span>${Object.entries(HA.PLANS).map(([k, v]) => `<button class="btn s${plan === k ? '' : ' g'}" data-a="hkplan" data-id="${k}">${esc(v[0])} (${v[1]} GB)</button>`).join('')}</div><div id="hk_storage">${storageBody()}</div></div>
      <div class="card" style="margin-top:18px"><h2>File clean-up</h2>${cleanBody()}</div>
      <div class="card" style="margin-top:18px"><h2>Studio email</h2><p class="note" style="margin-top:0">${HA.mailOn() ? 'On: handover emails go from the studio’s address, and Studio OS records that they were sent. If one fails, it shows in the Action Centre.' : 'Off: handover emails open your mail app with the drawing list. To send from the studio’s own address, the studio needs an email service account (for example Resend, free for up to 100 emails a day).'}</p><div class="row"><button class="btn s${HA.mailOn() ? ' g' : ''}" data-a="hkmail">${HA.mailOn() ? 'Switch off' : 'Switch on'}</button></div></div>`;
  };
  HA.A.hkplan = el => { S().storagePlan = HA.PLANS[el.dataset.id] ? el.dataset.id : 'free'; HA.save(); HA.render(); };

  // the clean-up is offered once a month when there is something to remove (never done without the principal)
  const base = HA.actionItems;
  HA.actionItems = () => {
    const X = base(), D = db(); if (!HA.isBoss()) return X;
    const L = HA.cleanupList(); if (L.length < 20) return X;
    const key = 'clean:' + T().slice(0, 7), r = HA.own(D.resolved || {}, key); if (r && (r === 'done' || HA.days(r) > 0)) return X;
    X.push({ key, cat: 'Team', pri: 3, pid: '', owner: HA.P0(), what: `${L.length} working files can be removed from storage`, why: 'Older revisions and working files past the clean-up age. The records stay. Review the list in Settings before removing anything.', who: HA.pname(HA.P0()), action: 'Review the clean-up', urgency: 'This month', btns: [] });
    return X;
  };
})();
