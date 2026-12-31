# The rest of the 30 Dec meeting: the advance-copy stamp, renders at screen size, storage, the file clean-up, studio email,
# and the dashboard joined to the chat app (project chat, outside people, drawings with proof, app photos, approvals).
# Demo copy on :8765, live copy with the Supabase stand-in on :8766 (database rules are tested in db_chat_link.sh).
import asyncio, json, os, sys
from playwright.async_api import async_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
MOCK = open(os.path.join(HERE, 'mock_supabase.js')).read()
R = []
def check(n, c, info=''): c = bool(c); R.append(c); print(('PASS  ' if c else 'FAIL  ') + n + ('' if c else f'   {info}'))

ME, PA, RAVI, RAO = '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c2'
CONV = 'cccccccc-0000-0000-0000-000000000001'
# the stand-in's chat side: database functions and the file-link function, as the real ones answer
CHATMOCK = """(() => { const M = window.__mock; M.rpcs = {
  chat_ensure_profile: () => ({ id: '%(ME)s', kind: 'studio' }),
  chat_join_project: a => a.p_pid === 'p1' ? '%(CONV)s' : (() => { throw new Error('You are not on this project'); })(),
  chat_team_profiles: () => [{ team_id: 'tm-b', id: '%(ME)s', name: 'Harsha' }, { team_id: 'tm-pa', id: '%(PA)s', name: 'Priya' }],
  chat_drawing_receipts: () => (M.chat_receipts || []),
  chat_ticket_set: a => { const t = (M.chat_tickets || []).find(x => x.id === a.p_ticket); if (t) t.status = a.p_status; M.persist(); return null; },
  chat_decide: a => { const m = (M.chat_messages || []).find(x => x.id === a.p_message); m.meta = Object.assign({}, m.meta, { status: a.p_decision, note: a.p_note || '' }); M.persist(); return null; },
  chat_create_invite: a => { M.lastInvite = a; return 'K7QX2M9PLA'; },
  chat_add_members: a => { M.added = a; return a.p_users.length; },
  chat_remove_member: a => { M.removedMember = a; return null; },
  studio_storage_usage: () => ({ buckets: [{ bucket: 'studio-docs', files: 3, bytes: 3 * 1073741824 }], projects: [{ pid: 'p1', files: 3, bytes: 3 * 1073741824 }], chats: [] }) };
  M.fns = { 'chat-file-link': b => ({ url: 'https://ryfivuxwpicyznyfgjka.supabase.co/storage/v1/object/sign/chat-media/x?token=t' }),
            'send-mail': b => b.check ? { ready: !!M.mailReady, from: 'studio@haarshaarchitects.com' } : (M.mailFail ? (() => { throw new Error('The email service did not accept it.'); })() : { id: 'em_1' }) };
})();""" % dict(ME=ME, PA=PA, CONV=CONV)

def rec(c, i, d): return {'collection': c, 'id': i, 'data': dict(d, id=i)}
TEAM = [rec('team', 'tm-b', {'name': 'Harsha Prasad', 'role': 'Principal Architect', 'email': 'boss@s.in', 'color': '#333'}), rec('team', 'tm-pa', {'name': 'Priya Rao', 'role': 'Project Architect', 'email': 'pa@s.in', 'color': '#555'})]
PROJ = rec('projects', 'p1', {'name': 'Sandeep Reddy residence', 'code': 'HA-026', 'client': 'c1', 'stage': 'Construction', 'team': ['tm-pa'], 'projLead': 'tm-pa', 'principal': 'tm-b', 'site': 'JP Nagar'})
CONTACT = rec('contacts', 'c1', {'name': 'Sandeep Reddy', 'email': 'sandeep@example.com', 'phone': '9800000000', 'cat': 'Client'})
DW_GFC = rec('drawings', 'dw1', {'pid': 'p1', 'no': 'A101', 'title': 'Ground floor plan', 'disc': 'Architectural', 'rev': 'R02', 'status': 'Issued', 'purpose': 'GFC', 'released': '2026-12-20'})
DW_APP = rec('drawings', 'dw2', {'pid': 'p1', 'no': 'INT-07', 'title': 'Living room panelling', 'disc': 'Interior', 'rev': 'R01', 'status': 'Approved', 'purpose': 'APP'})
DOC = rec('docs', 'd1', {'name': 'INT-07 living panelling.pdf', 'cat': 'Interior Drawings', 'pid': 'p1', 'cid': 'c1', 'tags': [], 'rev': 'R0', 'by': 'tm-pa', 'date': '2026-12-28', 'access': 'Project team', 'size': '200 KB', 'mime': 'application/pdf', 'file': 'docs/d1/R0-INT-07.pdf', 'revs': [{'rev': 'R0', 'date': '2026-12-28', 'by': 'tm-pa', 'note': 'First issue', 'file': 'docs/d1/R0-INT-07.pdf'}]})
CHECK = rec('sitechecks', 'sc1', {'pid': 'p1', 'no': 'A101', 'title': 'Ground floor plan', 'rev': 'R02', 'kind': 'Site work', 'k': 1, 't': 'Work set out as per the drawing', 'status': 'Received', 'photos': [], 'sentAt': '2026-12-30T10:00', 'sentByName': 'Ravi Interiors (Ravi)', 'appPhotos': [{'msg': 'm9', 'att': 'att9', 'by': 'Ravi Interiors (Ravi)', 'at': '2026-12-30T10:00', 'note': 'set out done'}], 'released': '2026-12-20'})
MSGS = [{'id': 'm1', 'conversation_id': CONV, 'seq': 1, 'sender_id': PA, 'kind': 'text', 'body': 'Panelling drawings for approval', 'mentions': [], 'attachment_id': None, 'meta': {}, 'created_at': '2026-12-30T04:00:00Z'},
        {'id': 'm2', 'conversation_id': CONV, 'seq': 2, 'sender_id': RAVI, 'kind': 'approval', 'body': 'Start ceiling framing as per C-03 R2', 'mentions': [], 'attachment_id': None, 'meta': {'approver': ME, 'status': 'pending'}, 'created_at': '2026-12-29T05:00:00Z'},
        {'id': 'm3', 'conversation_id': CONV, 'seq': 3, 'sender_id': RAVI, 'kind': 'text', 'body': '@Harsha which tile in the foyer?', 'mentions': [ME], 'attachment_id': None, 'meta': {}, 'created_at': '2026-12-26T05:00:00Z'}]
LIVE = {'records': TEAM + [PROJ, CONTACT, DW_GFC, DW_APP, DOC, CHECK], 'members': [{'email': 'boss@s.in', 'team_id': 'tm-b', 'role': 'Principal Architect', 'name': 'Harsha Prasad', 'active': True}], 'import_batches': [],
        'session': {'user': {'id': ME, 'email': 'boss@s.in'}},
        'chat_messages': MSGS, 'chat_members': [{'conversation_id': CONV, 'user_id': u, 'role': r, 'left_at': None} for u, r in [(ME, 'admin'), (PA, 'admin'), (RAVI, 'member'), (RAO, 'member')]],
        'chat_tickets': [{'id': 'tk1', 'message_id': 'm3', 'conversation_id': CONV, 'assignee_id': ME, 'status': 'open', 'created_at': '2026-12-26T05:00:00Z'}],
        'chat_profiles': [{'id': ME, 'display_name': 'Harsha', 'kind': 'studio', 'company': '', 'team_id': 'tm-b'}, {'id': PA, 'display_name': 'Priya', 'kind': 'studio', 'company': '', 'team_id': 'tm-pa'},
                          {'id': RAVI, 'display_name': 'Ravi', 'kind': 'contractor', 'company': 'Ravi Interiors'}, {'id': RAO, 'display_name': 'Sandeep Reddy', 'kind': 'client', 'company': ''}],
        'chat_attachments': [], 'chat_conversations': [{'id': CONV, 'kind': 'project', 'project_id': 'p1', 'title': 'Sandeep Reddy residence'}],
        'chat_receipts': [{'msg': 'm8', 'drawing_id': 'dw1', 'no': 'A101', 'rev': 'R02', 'purpose': 'GFC', 'sent': '2026-12-21T05:00:00Z', 'by': 'Priya', 'deleted': False, 'opened': [{'name': 'Ravi', 'kind': 'contractor', 'company': 'Ravi Interiors', 'first': '2026-12-21T09:00:00Z', 'times': 3}]}]}

async def demo(b):
    ctx = await b.new_context(accept_downloads=True); pg = await ctx.new_page(); E = pg.evaluate
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(300)
    await E("()=>{localStorage.clear();localStorage.setItem('ha-install-dismissed',1)}"); await pg.reload(); await pg.wait_for_timeout(1500)
    # ---- the stamp
    r = await E("""async () => { const L = await HA.stampLib(); const d = await L.PDFDocument.create(); d.addPage([842, 595]); d.addPage([595, 842]);
      const src = new Blob([await d.save()], { type: 'application/pdf' });
      const out = await HA.advanceCopy(src, 'A101 plan.pdf', { no: 'A101', rev: 'R01', purpose: 'APP' });
      const back = await L.PDFDocument.load(await out.blob.arrayBuffer());
      return { name: out.name, mime: out.mime, pages: back.getPageCount(), subj: back.getSubject(), bigger: out.blob.size > src.size, size0: back.getPage(0).getSize().width }; }""")
    check('advance copy of a PDF: every page kept, same sheet size, marked “not for construction”', r['pages'] == 2 and r['size0'] == 842 and r['subj'] == 'ADVANCE COPY - NOT FOR CONSTRUCTION' and r['bigger'], r)
    check('…saved under its own name, the original untouched', r['name'] == 'A101 plan (advance copy).pdf' and r['mime'] == 'application/pdf', r)
    r = await E("""async () => { const c = document.createElement('canvas'); c.width = 1200; c.height = 800; const g = c.getContext('2d'); g.fillStyle = '#2050a0'; g.fillRect(0, 0, 1200, 800);
      const src = await new Promise(ok => c.toBlob(ok, 'image/png')); const out = await HA.advanceCopy(src, 'site.png', { no: 'A1', rev: 'R0' });
      const bmp = await createImageBitmap(out.blob); const k = document.createElement('canvas'); k.width = bmp.width; k.height = bmp.height; const q = k.getContext('2d'); q.drawImage(bmp, 0, 0);
      const px = (x, y) => Array.from(q.getImageData(x, y, 1, 1).data); let red = 0;
      for (let i = 0; i <= 400; i++) { const x = 300 + i * 1.5, y = 600 - i; const p = px(x, y); if (p[0] > 80) red++; }   // along the diagonal the stamp runs on
      return { w: bmp.width, h: bmp.height, name: out.name, band: px(5, 795), corner: px(5, 5), red }; }""")
    check('an image drawing is stamped too: same size, a white band along the bottom, a red mark across it', r['w'] == 1200 and r['h'] == 800 and r['band'][0] > 200 and r['band'][2] > 200 and r['corner'][0] < 60 and r['red'] > 20, r)
    r = await E("HA.advanceCopy(new Blob(['x'], {type: 'image/vnd.dwg'}), 'A101.dwg', {}).then(() => 'ok', e => e.message)")
    check('a DWG cannot carry a stamp: refused with what to do instead', 'PDF' in r, r)
    r = await E("[HA.isAdvance({status:'Issued',purpose:'GFC',released:'2026-12-01'}), HA.isAdvance({status:'Issued',purpose:'APP'}), HA.isAdvance({status:'Approved',purpose:'GFC'}), HA.isAdvance({released:'2026-01-01'})]")
    check('only drawings issued for construction go without the stamp (older issues with no purpose count as GFC)', r == [False, True, True, False], r)
    # ---- renders at screen size
    r = await E("""async () => { const c = document.createElement('canvas'); c.width = 3000; c.height = 2000; const g = c.getContext('2d');
      const im = g.createImageData(3000, 2000); for (let i = 0; i < im.data.length; i += 4) { const v = (i * 2654435761) >>> 24; im.data[i] = v; im.data[i + 1] = (v * 7) & 255; im.data[i + 2] = (v * 13) & 255; im.data[i + 3] = 255; } g.putImageData(im, 0, 0);
      const f = new File([await new Promise(ok => c.toBlob(ok, 'image/png'))], 'render.png', { type: 'image/png' });
      const s = await HA.shrinkImage(f); const b = await createImageBitmap(s); return { w: b.width, h: b.height, type: s.type, before: f.size, after: s.size }; }""")
    check('a render is kept at 2000 px on its long side, as a smaller JPEG', r['w'] == 2000 and r['h'] == 1333 and r['type'] == 'image/jpeg' and r['after'] < r['before'], r)
    r = await E("""async () => { const c = document.createElement('canvas'); c.width = 4800; c.height = 3200; c.getContext('2d').fillRect(0, 0, 10, 10);
      const f = new File([await new Promise(ok => c.toBlob(ok, 'image/png'))], 'flat.png', { type: 'image/png' }); const s = await HA.shrinkImage(f); const b = await createImageBitmap(s); return b.width; }""")
    check('…even when the original is a small file, a sheet larger than 2000 px is reduced', r == 2000, r)
    check('render folders are recognised (old and practice-manual names)', await E("[HA.isRenderCat('3D Renders'), HA.isRenderCat('09 Visualisations'), HA.isRenderCat('Floor Plans')]") == [True, True, False])
    # ---- clean-up list (DRAFT rules)
    await E("""() => { const D = HA.db(); const old = '2026-10-01', mid = '2026-12-20';
      D.docs.push({ id: 'k1', name: 'Concept options.pdf', cat: 'Architectural Drawings', pid: D.projects[0].id, tags: [], rev: 'R2', by: D.me, date: mid, size: '4.0 MB', revs: [{ rev: 'R0', date: old, file: 'docs/k1/R0-a.pdf' }, { rev: 'R1', date: old, file: 'docs/k1/R1-a.pdf' }, { rev: 'R2', date: mid, file: 'docs/k1/R2-a.pdf' }], file: 'docs/k1/R2-a.pdf' });
      D.docs.push({ id: 'k2', name: 'Agreement.pdf', cat: 'Contracts', pid: D.projects[0].id, tags: [], rev: 'R1', by: D.me, date: old, size: '1 MB', revs: [{ rev: 'R0', date: old, file: 'docs/k2/R0.pdf' }, { rev: 'R1', date: old, file: 'docs/k2/R1.pdf' }] });
      D.docs.push({ id: 'k3', name: 'Render sketch.jpg', cat: '3D Renders', pid: D.projects[0].id, tags: [], rev: 'R0', by: D.me, date: old, size: '2 MB', revs: [{ rev: 'R0', date: old, file: 'docs/k3/R0.jpg' }], file: 'docs/k3/R0.jpg' });
      D.docs.push({ id: 'k4', name: 'Kept on purpose.pdf', cat: 'Architectural Drawings', pid: D.projects[0].id, tags: ['keep'], rev: 'R1', by: D.me, date: old, size: '1 MB', revs: [{ rev: 'R0', date: old, file: 'docs/k4/R0.pdf' }, { rev: 'R1', date: old, file: 'docs/k4/R1.pdf' }] });
      HA.save(); }""")
    L = await E("HA.cleanupList({ days: 30, cats: [] }).filter(x => /^k/.test(x.d.id)).map(x => x.path)")
    check('clean-up: older revisions past 30 days are listed; the current one is not', sorted(L) == ['docs/k1/R0-a.pdf', 'docs/k1/R1-a.pdf'], L)
    check('…contracts and anything tagged “keep” are never listed', not [x for x in L if 'k2' in x or 'k4' in x], L)
    L = await E("HA.cleanupList({ days: 30, cats: ['3D Renders'] }).filter(x => /^k/.test(x.d.id)).map(x => x.path)")
    check('…whole files only from the folders the principal ticks', 'docs/k3/R0.jpg' in L and len(L) == 3, L)
    check('…and never before 7 days, whatever is typed', await E("HA.cleanupList({ days: 1, cats: [] }).every(x => x.age >= 7)"))
    await E("location.hash = 'settings'"); await pg.wait_for_timeout(500)
    t = await pg.inner_text('body')
    check('Settings shows storage, the clean-up (draft rules, nothing removed without confirming) and studio email', 'Storage' in t and 'File clean-up' in t and 'Nothing is removed until you confirm' in t and 'Studio email' in t, t[-1500:])
    check('…the demo explains that removing works in the live app', 'Removing files works in the live app' in t)
    await pg.fill('#hk_days', '60'); await pg.click('[data-a="hkrules"]'); await pg.wait_for_timeout(300)
    check('the principal saves the clean-up rules', await E("HA.db().settings.cleanup.days") == 60)
    await E("() => { const r = HA.db().docs.find(d => d.id === 'k1').revs[0]; r.removed = '2026-12-31'; }")
    await E("() => { const b = document.createElement('button'); b.dataset.path = 'docs/k1/R0-a.pdf'; HA.A.dfile(b); }"); await pg.wait_for_timeout(200)
    check('opening a removed file says it was cleaned up and the record is kept', 'removed in the clean-up' in await pg.inner_text('#toast'))
    check('demo: no uncaught page errors', not errs, errs)
    await ctx.close()

async def live(b):
    ctx = await b.new_context(); await ctx.add_init_script(MOCK); await ctx.add_init_script(CHATMOCK); pg = await ctx.new_page(); E = pg.evaluate
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    popups = []; ctx.on('page', lambda p: popups.append(p))
    await pg.goto('http://localhost:8766/index.html'); await pg.wait_for_timeout(300)
    await E("s=>{localStorage.clear();localStorage.setItem('ha-install-dismissed',1);localStorage.setItem('__mock',JSON.stringify(s))}", LIVE); await pg.reload(); await pg.wait_for_timeout(2500)
    # the stand-in persists only some tables: put the chat tables in after load
    await E("s => { for (const k of ['chat_messages','chat_members','chat_tickets','chat_profiles','chat_attachments','chat_conversations','chat_receipts']) __mock[k] = s[k]; }", LIVE)
    check('live app signed in as the principal', await E("HA.mode") == 'live' and await E("HA.db().me") == 'tm-b', await E("HA.mode"))
    # ---- the project chat tab is the shared chat
    await E("() => { HA.ui.ws = HA.ui.ws || {}; HA.ui.ws.p1 = 'chat'; location.hash = 'p-p1'; HA.render(); }"); await pg.wait_for_timeout(1200)
    t = await pg.inner_text('#chlive')
    check('project chat: messages from the studio and the site, with who they are', 'Panelling drawings for approval' in t and 'Ravi' in t and 'Contractor, Ravi Interiors' in t, t[:600])
    check('…people from outside the studio are listed apart, with the client', 'From outside the studio' in t and 'Sandeep Reddy' in t)
    check('…the joined chat is the project’s own (made or found by the database)', ['chat_join_project', {'p_pid': 'p1'}] in await E("__mock.rpcLog"))
    check('…an approval asked of the principal has the two buttons', await pg.locator('[data-a="chdec"][data-v="approved"]').count() == 1)
    check('…a ticket for the principal shows Seen and Done', await pg.locator('[data-a="chtk"]').count() == 2)
    await pg.fill('#chmsg', '@Ravi please send the foyer tile sample. @Priya FYI'); await pg.click('[data-a="chsend"]'); await pg.wait_for_timeout(800)
    sent = await E("__mock.chat_messages.filter(m => m.body && m.body.includes('foyer tile sample'))")
    check('sending: one message, from me, to this chat, with a client id', len(sent) == 1 and sent[0]['sender_id'] == ME and sent[0]['conversation_id'] == CONV and len(sent[0].get('client_id', '')) == 36, sent)
    check('…@Name tags the right people (studio and outside), so each gets a ticket', sorted(sent[0]['mentions']) == sorted([RAVI, PA]), sent[0]['mentions'] if sent else '')
    await pg.click('[data-a="chdec"][data-v="approved"]'); await pg.wait_for_timeout(600)
    check('“OK, proceed” records the decision in the database', ['chat_decide', {'p_message': 'm2', 'p_decision': 'approved', 'p_note': None}] in await E("__mock.rpcLog"))
    await pg.click('[data-a="chtk"][data-v="done"]'); await pg.wait_for_timeout(600)
    check('Done on a ticket closes it', await E("__mock.chat_tickets[0].status") == 'done')
    # ---- inviting someone from outside
    await pg.click('[data-a="chinv"]'); await pg.wait_for_timeout(300)
    await pg.select_option('#f_kind', 'consultant'); await pg.fill('#f_email', 'Structural@Example.COM'); await pg.fill('#f_company', 'SK Structures')
    await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(1300)
    inv = await E("__mock.lastInvite")
    check('invite: a one-time code for that email only, tied to this project chat', inv and inv['p_email'] == 'structural@example.com' and inv['p_conv'] == CONV and inv['p_kind'] == 'consultant' and inv['p_uses'] == 1, inv)
    t = await pg.inner_text('body')
    check('…the code is shown once with a ready message (copy or WhatsApp)', 'K7QX2M9PLA' in t and 'Send on WhatsApp' in t and 'not shown again' in t)
    await E("HA.close(true)"); await pg.wait_for_timeout(300)
    check('…closing it returns to the project (not the home screen)', await E("location.hash") == '#p-p1')
    # ---- drawings to the client app, with proof
    await E("() => { HA.ui.ws.p1 = 'drawreg'; HA.render(); }"); await pg.wait_for_timeout(1200)
    t = await pg.inner_text('#chdraw')
    check('drawing register: each issued drawing shows who in the app opened which revision', 'Sent R02 GFC' in t and 'Opened by Ravi Interiors' in t, t[:700])
    check('…and who has not opened it yet', 'Not opened yet: Sandeep Reddy' in t, t[:700])
    check('…a drawing not issued for construction is marked as an advance copy', 'advance copy, stamped' in t)
    # send the approved (not GFC) drawing: it must be stamped
    await E("""async () => { const L = await HA.stampLib(); const d = await L.PDFDocument.create(); d.addPage([842, 595]); __mock.blobs = { 'docs/d1/R0-INT-07.pdf': new Blob([await d.save()], { type: 'application/pdf' }) }; }""")
    await pg.click('[data-a="dwchat"][data-id="dw2"]'); await pg.wait_for_timeout(300)
    check('…the right file is suggested from the project documents', await E("HA.$('f_doc').value") == 'd1')
    await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(2500)
    att = await E("__mock.chat_attachments"); msg = await E("__mock.chat_messages.filter(m => m.kind === 'drawing')"); up = await E("Object.keys(__mock.files).filter(k => k.startsWith('conv/'))")
    check('sending a drawing: the file goes to the chat’s private storage under its own record', len(att) == 1 and att[0]['path'] == f"conv/{CONV}/{att[0]['id']}.pdf" and up == [att[0]['path']], [att, up])
    check('…as a stamped advance copy (the stored original is not changed)', att and att[0]['name'] == 'INT-07 living panelling (advance copy).pdf', att)
    check('…the message names the drawing and revision, as an advance copy', msg and msg[0]['meta'] == {'drawing_id': 'dw2', 'no': 'INT-07', 'rev': 'R01', 'purpose': 'APP'} and msg[0]['attachment_id'] == att[0]['id'], msg)
    # ---- photos from the app on the checkpoint
    await E("() => { HA.ui.ws.p1 = 'checks'; HA.render(); }"); await pg.wait_for_timeout(500)
    btn = pg.locator('[data-a="chfile"][data-att="att9"]')
    check('site checkpoints: a photo sent from the app shows on its check, with who sent it', await btn.count() == 1 and 'Ravi Interiors' in await btn.inner_text(), await pg.inner_text('body'))
    check('…and the check reads “photo received” from the contractor', 'Ravi Interiors (Ravi)' in await pg.inner_text('body'))
    await btn.click(); await pg.wait_for_timeout(800)
    check('…opening it asks the file-link function (which records who opened it)', ['chat-file-link', {'attachment_id': 'att9', 'download': True}] in await E("__mock.calls"))
    # ---- Action Centre: approvals and unanswered tickets from the chat
    await E("""() => { __mock.chat_messages.push({ id: 'm5', conversation_id: '%s', seq: 9, sender_id: '%s', kind: 'approval', body: 'OK to pour the terrace slab tomorrow?', mentions: [], attachment_id: null, meta: { approver: '%s', status: 'pending' }, created_at: '2026-12-30T05:00:00Z' });
       __mock.chat_tickets.push({ id: 'tk2', message_id: 'm1', conversation_id: '%s', assignee_id: '%s', status: 'open', created_at: '2026-12-25T05:00:00Z' }); }""" % (CONV, RAVI, ME, CONV, RAVI))
    await E("HA.CH.inboxLoad()"); await pg.wait_for_timeout(800)
    items = await E("HA.actionItems().filter(i => /^ch/.test(i.key)).map(i => [i.key.split(':')[0], i.owner, i.what])")
    check('Action Centre: an approval asked of the principal from the app', any(k == 'chap' and 'terrace slab' in w for k, o, w in items), items)
    check('…a contractor’s unanswered ticket goes to the project lead', any(k == 'chtk2' and o == 'tm-pa' for k, o, w in items), items)
    check('…and after three days to the principal', any(k == 'chtk3' and o == 'tm-b' for k, o, w in items), items)
    # ---- storage and clean-up in the live app
    await E("location.hash = 'settings'"); await pg.wait_for_timeout(1200)
    t = await pg.inner_text('body')
    check('storage: what is used against the plan, per project, and how many projects fit', '3.00 GB of 1 GB used' in t and 'not enough' in t and 'Sandeep Reddy residence' in t, t[-1800:])
    await E("""() => { const D = HA.db(); D.docs.push({ id: 'k1', name: 'Concept.pdf', cat: 'Architectural Drawings', pid: 'p1', tags: [], rev: 'R1', by: 'tm-b', date: '2026-12-20', size: '3.0 MB', revs: [{ rev: 'R0', date: '2026-10-01', file: 'docs/k1/R0.pdf' }, { rev: 'R1', date: '2026-12-20', file: 'docs/k1/R1.pdf' }], file: 'docs/k1/R1.pdf' });
       D.docs.push({ id: 'k5', name: 'Old sketch.pdf', cat: 'Architectural Drawings', pid: 'p1', tags: [], rev: 'R1', by: 'tm-b', date: '2026-12-20', size: '1.0 MB', revs: [{ rev: 'R0', date: '2026-10-01', file: 'docs/k5/R0.pdf' }, { rev: 'R1', date: '2026-12-20', file: 'docs/k5/R1.pdf' }], file: 'docs/k5/R1.pdf' });
       __mock.refuseRemove = ['docs/k5/R0.pdf']; HA.render(); }"""); await pg.wait_for_timeout(300)
    await pg.click('[data-a="hkrun"]'); await pg.wait_for_timeout(300); await pg.fill('#f_ok', 'remove'); await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(300)
    check('clean-up: nothing happens until REMOVE is typed exactly', not await E("__mock.removed || []") and 'REMOVE' in await pg.inner_text('#ferr'))
    await pg.fill('#f_ok', 'REMOVE'); await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(1200)
    k1, k5 = await E("[HA.db().docs.find(d => d.id === 'k1').revs[0], HA.db().docs.find(d => d.id === 'k5').revs[0]]")
    check('…removed files are marked on their record (which stays), the current revision untouched', k1.get('removed') and k1.get('removedBy') == 'tm-b' and await E("!HA.db().docs.find(d => d.id === 'k1').revs[1].removed"), k1)
    check('…a file storage did not remove is not marked removed', not k5.get('removed'), k5)
    check('…the clean-up is logged', await E("HA.db().settings.cleanLog.slice(-1)[0].n") == 1)
    # ---- studio email
    await pg.click('[data-a="hkmail"]'); await pg.wait_for_timeout(600)
    check('studio email cannot be switched on before the email service is set up', await E("HA.db().settings.mail") is not True and 'not set up yet' in await pg.inner_text('#toast'))
    await E("__mock.mailReady = true"); await pg.click('[data-a="hkmail"]'); await pg.wait_for_timeout(600)
    check('…once it is, the principal switches it on', await E("HA.mailOn()") is True)
    # a handover by email now goes from the studio's address
    await E("""() => { const p = HA.proj('p1'); p.pkgs = [{ id: 'k1', name: 'Package 1', nos: ['A101'] }]; HA.save(); }""")
    await E("() => { const b = document.createElement('button'); b.dataset.id = 'p1'; b.dataset.k = '0'; HA.A.pkghand(b); }"); await pg.wait_for_timeout(300)
    if await pg.locator('#mf').count():
        await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(1200)
    hm = await E("HA.proj('p1').pkgs[0].hmail || null")
    mails = await E("__mock.calls.filter(c => c[0] === 'send-mail' && !c[1].check)")
    check('handover by email: sent from the studio’s address to the client, and recorded as sent', hm and hm.get('state') == 'sent' and mails and mails[-1][1]['to'] == 'sandeep@example.com' and 'A101' in mails[-1][1]['text'], [hm, mails])
    check('…the handover record itself is not touched afterwards (it is locked once made)', 'mail' not in (await E("HA.proj('p1').pkgs[0].handover || {}")))
    # ---- a render uploaded in the live app is stored at screen size
    import tempfile
    from PIL import Image
    im = Image.effect_noise((3200, 2400), 90).convert('RGB'); fn = os.path.join(tempfile.mkdtemp(), 'Living render.png'); im.save(fn)
    await E("HA.F.doc({ pid: 'p1', cat: '3D Renders' })"); await pg.wait_for_timeout(300)
    await pg.set_input_files('#f_files', fn); await pg.select_option('#f_cat', '3D Renders'); await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(3000)
    up = await E("(async () => { const d = HA.db().docs.find(x => x.name === 'Living render.jpg'); if (!d) return null; const b = await HA.SI.idb.get('doc:' + d.file).catch(() => null) ; const f = __mock.files[d.file]; return { file: d.file, note: d.note || '', stored: f ? f.size : (b ? b.size : -1), type: f ? f.type : (b ? b.type : '') }; })()")
    check('a render uploaded in the live app is stored as a JPEG of a few hundred KB, not the full file', up and up['file'].endswith('.jpg') and 0 < up['stored'] < os.path.getsize(fn) / 4 and up['type'] == 'image/jpeg', [up, os.path.getsize(fn)])
    check('…and its record says it was reduced', up and '2000 px' in up['note'], up)
    check('live: no uncaught page errors', not errs, errs)
    await ctx.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        await demo(b); await live(b)
        await b.close()
if __name__ == "__main__": asyncio.run(main()); print(f'{sum(R)} passed, {len(R)-sum(R)} failed'); sys.exit(0 if all(R) else 1)
