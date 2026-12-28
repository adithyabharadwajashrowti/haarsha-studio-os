// Site Intelligence: shared model, used by the Studio OS dashboard and by the inspector app (inspect.html).
// Workflow templates, task dependency logic, checkpoint generation, recording quality checks,
// on-device evidence storage (IndexedDB) and the demo data.
window.HA = window.HA || {};
(function () {
  const SI = HA.SI = {};
  SI.iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');   // local date, not UTC
  SI.stPhrase = s => ({ 'Verified complete': 'is verified complete', 'Appears complete': 'appears complete', 'Partially complete': 'is partly done', Incomplete: 'is incomplete', 'Potential defect': 'has a possible defect', 'Requires human verification': 'needs checking' })[s] || 'is ' + s.toLowerCase();
  SI.COLS = ['sirooms', 'sitasks', 'siinsp', 'sievid', 'sifind', 'sidraw', 'simat'];

  // ---------- statuses ----------
  // The seven finding classifications. "Verified complete" is only ever set by a person approving a finding.
  SI.ST = ['Verified complete', 'Appears complete', 'Partially complete', 'Incomplete', 'Not observed', 'Requires human verification', 'Potential defect'];
  SI.STPILL = { 'Verified complete': 'ok', 'Appears complete': 'c', 'Partially complete': 'w', Incomplete: 'r', 'Not observed': '', 'Requires human verification': 'b', 'Potential defect': 'r', 'Not inspected': '' };
  SI.STCOL = { 'Verified complete': '#5f7f63', 'Appears complete': '#8aa37f', 'Partially complete': '#c49a45', Incomplete: '#b5523b', 'Not observed': '#b9b2a6', 'Requires human verification': '#5a7fa0', 'Potential defect': '#8c2f2f', 'Not inspected': '#ddd6ca' };
  SI.DONE = ['Verified complete', 'Appears complete'];
  SI.KIND = { progress: 'Progress', defect: 'Potential defect', sequence: 'Out of sequence', material: 'Material', coverage: 'Coverage' };
  SI.CATS = ['Civil', 'Electrical', 'Plumbing', 'HVAC', 'Waterproofing', 'Ceiling', 'Walls', 'Painting', 'Flooring', 'Joinery', 'Lighting', 'Fixtures', 'Furniture', 'Finishing', 'Inspection'];
  // work that is hidden once the next layer goes on; never accepted as complete without pre-closure evidence
  SI.CONCEALED = ['Electrical', 'Plumbing', 'HVAC', 'Waterproofing'];

  // ---------- workflow templates ----------
  // [task, category, depends on (names in the same room), concealed?, completion criteria]
  const LIVING = [
    ['Civil modifications', 'Civil', [], 0, 'Walls and openings match the approved plan; debris cleared'],
    ['Electrical conduit installation', 'Electrical', ['Civil modifications'], 1, 'Conduits laid to every point on the electrical layout'],
    ['Electrical wiring', 'Electrical', ['Electrical conduit installation'], 1, 'Wires pulled to every point, ends capped'],
    ['Junction box installation', 'Electrical', ['Electrical conduit installation'], 1, 'Boxes fixed level at drawing heights'],
    ['Plumbing modifications', 'Plumbing', ['Civil modifications'], 1, 'Lines pressure-tested if applicable'],
    ['Wall plastering', 'Walls', ['Electrical wiring', 'Junction box installation'], 0, 'Even plaster, no cracks or hollows'],
    ['False ceiling framework', 'Ceiling', ['Electrical wiring'], 0, 'Framework level, hangers at spacing'],
    ['Electrical inspection (above ceiling)', 'Inspection', ['False ceiling framework', 'Electrical wiring'], 1, 'Photographed and checked before closure'],
    ['HVAC inspection (above ceiling)', 'Inspection', ['False ceiling framework'], 1, 'Ducts and drain lines photographed before closure'],
    ['False ceiling closure', 'Ceiling', ['Electrical inspection (above ceiling)', 'HVAC inspection (above ceiling)'], 0, 'Boards fixed, joints taped, cutouts as per lighting plan'],
    ['Wall putty', 'Walls', ['Wall plastering'], 0, 'Two coats, sanded smooth'],
    ['Painting', 'Painting', ['Wall putty', 'False ceiling closure'], 0, 'Final coat even, no patches'],
    ['Flooring', 'Flooring', ['Wall plastering'], 0, 'Tiles level, joints aligned and grouted'],
    ['Furniture installation', 'Furniture', ['Painting', 'Flooring'], 0, 'As per furniture layout'],
    ['Lighting installation', 'Lighting', ['False ceiling closure', 'Painting'], 0, 'All fixtures working'],
    ['Final finishing', 'Finishing', ['Furniture installation', 'Lighting installation'], 0, 'Snag list closed, cleaned']
  ];
  const BED = [
    ['Electrical work', 'Electrical', [], 1, 'Conduits, wiring and boxes to every point'],
    ['Ceiling work', 'Ceiling', ['Electrical work'], 0, 'Ceiling closed after services are recorded'],
    ['Wall finishing', 'Walls', ['Electrical work'], 0, 'Plaster, putty and paint complete'],
    ['Flooring', 'Flooring', ['Wall finishing'], 0, 'Level, aligned, grouted'],
    ['Wardrobe installation', 'Joinery', ['Flooring', 'Wall finishing'], 0, 'Carcass, shutters and hardware fitted'],
    ['Lighting installation', 'Lighting', ['Ceiling work'], 0, 'All fixtures working'],
    ['Final inspection', 'Inspection', ['Wardrobe installation', 'Lighting installation'], 0, 'Snag list closed']
  ];
  const KITCHEN = [
    ['Plumbing', 'Plumbing', [], 1, 'Supply and drain points as per layout, pressure-tested'],
    ['Electrical', 'Electrical', [], 1, 'Appliance points and circuits as per layout'],
    ['Waterproofing', 'Waterproofing', ['Plumbing'], 1, 'Membrane up the walls at the sink zone, ponding test done'],
    ['Cabinet framework', 'Joinery', ['Plumbing', 'Electrical', 'Waterproofing'], 0, 'Carcasses level and fixed'],
    ['Countertop', 'Joinery', ['Cabinet framework'], 0, 'Slab level, joints sealed'],
    ['Backsplash', 'Walls', ['Countertop'], 0, 'Tiles aligned, grouted'],
    ['Appliances', 'Fixtures', ['Countertop', 'Electrical'], 0, 'Installed and tested'],
    ['Final inspection', 'Inspection', ['Backsplash', 'Appliances'], 0, 'Snag list closed']
  ];
  const BATH = [
    ['Plumbing rough-in', 'Plumbing', [], 1, 'Concealed lines pressure-tested'],
    ['Electrical points', 'Electrical', [], 1, 'Geyser, exhaust and light points'],
    ['Waterproofing', 'Waterproofing', ['Plumbing rough-in'], 1, 'Membrane and 48-hour ponding test'],
    ['Wall and floor tiling', 'Flooring', ['Waterproofing'], 0, 'Slope to drain, joints aligned'],
    ['Sanitary fixtures', 'Fixtures', ['Wall and floor tiling'], 0, 'Fixed, sealed, no leaks'],
    ['Final inspection', 'Inspection', ['Sanitary fixtures'], 0, 'Snag list closed']
  ];
  const STRUCT = [
    ['Excavation and footings', 'Civil', [], 1, 'Footing sizes and depths as per structural drawing'],
    ['Columns and beams', 'Civil', ['Excavation and footings'], 0, 'Reinforcement checked before pour'],
    ['Slab', 'Civil', ['Columns and beams'], 0, 'Conduits and sleeves placed before pour'],
    ['Blockwork', 'Civil', ['Slab'], 0, 'Openings as per plan'],
    ['Electrical conduits in walls', 'Electrical', ['Blockwork'], 1, 'Chased and fixed before plaster'],
    ['Plumbing lines', 'Plumbing', ['Blockwork'], 1, 'Pressure-tested before plaster'],
    ['Plastering', 'Walls', ['Electrical conduits in walls', 'Plumbing lines'], 0, 'Even, cured'],
    ['Waterproofing (terrace and wet areas)', 'Waterproofing', ['Plastering'], 1, 'Ponding test done'],
    ['Flooring', 'Flooring', ['Plastering'], 0, 'Level, aligned'],
    ['Painting', 'Painting', ['Plastering'], 0, 'Final coat even']
  ];
  SI.TEMPLATES = {
    '3 BHK interior': [['Living room', 'Ground floor', LIVING], ['Master bedroom', 'Ground floor', BED], ['Bedroom 2', 'Ground floor', BED], ['Kitchen', 'Ground floor', KITCHEN], ['Common bathroom', 'Ground floor', BATH]],
    'Villa construction (per floor)': [['Ground floor', 'Ground floor', STRUCT], ['First floor', 'First floor', STRUCT]],
    'Clinic or office fit-out': [['Reception', 'Ground floor', LIVING], ['Cabins', 'Ground floor', BED], ['Pantry', 'Ground floor', KITCHEN], ['Washroom', 'Ground floor', BATH]]
  };
  SI.ROOM_PRESETS = { 'Living room': LIVING, Bedroom: BED, Kitchen: KITCHEN, Bathroom: BATH, 'Structure (per floor)': STRUCT, Empty: [] };

  // Builds rooms and tasks for a project from a list of [room, floor, tasks]. Returns { rooms, tasks }.
  SI.build = (pid, list, nid, start) => {
    const rooms = [], tasks = [];
    let day = 0;
    const iso = d => { const x = start ? new Date(start + 'T00:00') : new Date(); x.setDate(x.getDate() + d); return SI.iso(x); };
    list.forEach(([name, floor, T], ri) => {
      const r = { id: nid('sr'), pid, name, floor, zone: '', k: ri, items: [], notes: '' };
      rooms.push(r);
      const byName = {}; day = 0;
      T.forEach(([tn, cat, deps, conc, crit], k) => {
        const t = { id: nid('st'), pid, room: r.id, k, name: tn, cat, desc: '', contractor: '', who: '', start: iso(day), end: iso(day + 6), deps: deps.map(d => byName[d]).filter(Boolean), materials: '', qty: '', drawings: [], criteria: crit, evidence: SI.evidenceFor(cat, conc), concealed: !!conc };
        byName[tn] = t.id; tasks.push(t); day += 4;
      });
    });
    return { rooms, tasks };
  };
  SI.evidenceFor = (cat, conc) => conc ? 'Close-up photos of every point before it is covered (pre-closure evidence)' :
    ({ Flooring: 'Video across the floor from the entrance', Ceiling: 'Video of the whole ceiling including edges and cutouts', Walls: 'Video of each wall, left to right', Painting: 'Video of each wall in good light', Joinery: 'Video of the unit, close-up of hardware', Lighting: 'Photos with lights switched on', Inspection: 'Photos of the inspected items' })[cat] || 'Overview video of the room';

  // ---------- current state of a task ----------
  // The latest approved finding wins. Otherwise the latest AI finding, marked as not reviewed. Otherwise "Not inspected".
  SI.taskState = (D, t) => {
    const F = (D.sifind || []).filter(f => f.task === t.id && f.kind !== 'sequence').sort((a, b) => (b.at || '').localeCompare(a.at || ''));
    const ok = F.find(f => f.review?.state === 'approved' || f.review?.state === 'corrected');
    if (ok) return { s: ok.review.status || ok.status, by: 'human', f: ok, at: ok.review.at };
    const ai = F.find(f => f.review?.state !== 'rejected');
    if (ai) return { s: ai.status, by: 'ai', f: ai, at: ai.at };
    return { s: 'Not inspected', by: '', f: null };
  };
  SI.isDone = st => SI.DONE.includes(st.s);
  // Dependencies a task is waiting on (not verified or appearing complete yet)
  SI.blockers = (D, t) => (t.deps || []).map(id => (D.sitasks || []).find(x => x.id === id)).filter(Boolean).filter(d => !SI.isDone(SI.taskState(D, d)));
  // Tasks that look like they are progressing although something they depend on isn't done
  SI.outOfSequence = (D, pid) => (D.sitasks || []).filter(t => t.pid === pid).map(t => {
    const st = SI.taskState(D, t); if (!['Appears complete', 'Partially complete', 'Verified complete'].includes(st.s)) return null;
    const b = SI.blockers(D, t); return b.length ? { t, st, b } : null;
  }).filter(Boolean);
  // Is a room ready for a given task? Answers "is the master bedroom ready for painting?"
  SI.readyFor = (D, t) => { const b = SI.blockers(D, t); return { ready: !b.length, b }; };

  SI.roomState = (D, r) => {
    const T = (D.sitasks || []).filter(t => t.room === r.id), S = T.map(t => SI.taskState(D, t).s);
    const n = s => S.filter(x => x === s).length, done = S.filter(s => SI.DONE.includes(s)).length;
    const worst = n('Potential defect') ? 'Potential defect' : n('Incomplete') ? 'Incomplete' : n('Requires human verification') ? 'Requires human verification' : n('Partially complete') ? 'Partially complete' : done === T.length && T.length ? (S.every(s => s === 'Verified complete') ? 'Verified complete' : 'Appears complete') : S.some(s => s !== 'Not inspected') ? 'Partially complete' : 'Not inspected';
    return { T, S, done, total: T.length, pct: T.length ? Math.round(done / T.length * 100) : 0, worst };
  };

  // ---------- checkpoints: what the inspector records, generated from pending work ----------
  const CP = {
    overview: (r) => ({ kind: 'video', minS: 10, maxS: 15, title: `${r.name}: overview`, instr: `Stand at the entrance of the ${r.name.toLowerCase()}. Turn slowly from left to right so all four walls are in view.`, guide: 'pan' }),
    ceiling: (r) => ({ kind: 'video', minS: 8, maxS: 12, title: `${r.name}: ceiling`, instr: 'Point the camera up and capture the whole ceiling. Include the edges and the lighting cutouts.', guide: 'up' }),
    electrical: (r, n) => ({ kind: 'photo', photos: Math.max(2, Math.min(8, n || 3)), title: `${r.name}: electrical points`, instr: `Move close to each switch board and junction point. Take one clear photo per point${n ? ` (${n} on the drawing)` : ''}.`, guide: 'close' }),
    plumbing: (r) => ({ kind: 'photo', photos: 3, title: `${r.name}: plumbing and wet areas`, instr: 'Photograph the pipes, joints and outlets close up. Include the corners where walls meet the floor.', guide: 'close' }),
    preclose: (r, n, names) => ({ kind: 'photo', photos: 4, title: `${r.name}: services before closure`, instr: `Before anything is covered, photograph what is above the ceiling or inside the walls: ${names}. Hold steady for each photo.`, guide: 'up' }),
    floor: (r) => ({ kind: 'video', minS: 8, maxS: 12, title: `${r.name}: flooring`, instr: 'Hold the phone at chest height pointing down at the floor. Walk slowly from the entrance to the opposite wall.', guide: 'down' }),
    walls: (r) => ({ kind: 'video', minS: 10, maxS: 15, title: `${r.name}: walls`, instr: 'Face each wall in turn and move slowly from left to right. Keep the whole wall height in view.', guide: 'pan' }),
    joinery: (r) => ({ kind: 'video', minS: 8, maxS: 12, title: `${r.name}: joinery and fixtures`, instr: 'Record each cabinet or wardrobe from the front, then move close to the hinges and handles.', guide: 'pan' }),
    lighting: (r) => ({ kind: 'photo', photos: 2, title: `${r.name}: lighting`, instr: 'Switch the lights on. Photograph the ceiling lights and any wall lights.', guide: 'up' }),
    recheck: (r, f) => ({ kind: 'photo', photos: 2, title: `Re-check: ${f.taskName || r.name}`, instr: `Last time: “${f.obs}”. Go to the same spot and photograph it close up.`, guide: 'close', finding: f.id }),
    materials: () => ({ kind: 'photo', photos: 3, title: 'Materials on site', instr: 'Photograph the stored materials so the stack can be counted, and any delivery challan or invoice received since the last visit.', guide: 'close', materials: 1 })
  };
  SI.genCheckpoints = (D, pid, roomIds, opt = {}) => {
    const out = []; let n = 0;
    const add = (r, o, tasks) => out.push(Object.assign({ id: 'cp' + (++n), room: r ? r.id : '', tasks: tasks || [], done: false, ev: [], rejected: [], skipped: '' }, o));
    roomIds.map(id => (D.sirooms || []).find(r => r.id === id)).filter(Boolean).forEach(r => {
      const T = (D.sitasks || []).filter(t => t.room === r.id), pend = T.filter(t => !SI.isDone(SI.taskState(D, t)));
      // only work that can be happening now: nothing it depends on is still open, or it has already started
      const now = pend.filter(t => !SI.blockers(D, t).length || SI.taskState(D, t).s !== 'Not inspected');
      const has = c => now.filter(t => c.includes(t.cat));
      add(r, CP.overview(r), pend.map(t => t.id));
      const ceil = has(['Ceiling', 'HVAC', 'Lighting']); if (ceil.length) add(r, CP.ceiling(r), ceil.map(t => t.id));
      const el = has(['Electrical']); if (el.length) add(r, CP.electrical(r, (r.items || []).filter(i => /switch|socket|junction|board|outlet/i.test(i.label)).reduce((a, i) => a + (+i.count || 1), 0)), el.map(t => t.id));
      const pl = has(['Plumbing', 'Waterproofing']); if (pl.length) add(r, CP.plumbing(r), pl.map(t => t.id));
      // concealed work whose covering task is next: ask for pre-closure evidence
      const closing = pend.filter(t => !t.concealed && (t.deps || []).some(d => { const x = T.find(y => y.id === d); return x && x.concealed; }));
      const hidden = [...new Set(closing.flatMap(t => t.deps).map(d => T.find(y => y.id === d)).filter(x => x && x.concealed && !SI.isDone(SI.taskState(D, x))))];
      if (hidden.length) add(r, CP.preclose(r, 0, hidden.map(h => h.name.toLowerCase()).join(', ')), hidden.map(t => t.id));
      const fl = has(['Flooring']); if (fl.length) add(r, CP.floor(r), fl.map(t => t.id));
      const wl = has(['Walls', 'Painting']); if (wl.length) add(r, CP.walls(r), wl.map(t => t.id));
      const jn = has(['Joinery', 'Furniture', 'Fixtures']); if (jn.length) add(r, CP.joinery(r), jn.map(t => t.id));
      const lt = has(['Lighting']); if (lt.length && lt.some(t => !SI.blockers(D, t).length)) add(r, CP.lighting(r), lt.map(t => t.id));
      if (opt.recheck !== false) (D.sifind || []).filter(f => f.room === r.id && f.pid === pid && SI.openFinding(f) && f.kind !== 'coverage').slice(0, 2).forEach(f => { const t = T.find(x => x.id === f.task); add(r, CP.recheck(r, Object.assign({ taskName: t?.name }, f)), f.task ? [f.task] : []); });
    });
    if (opt.materials) add(null, CP.materials(), []);
    return out;
  };
  // A finding still needing attention on site
  SI.openFinding = f => f.review?.state !== 'rejected' && !f.closed && (['Potential defect', 'Incomplete', 'Requires human verification', 'Partially complete'].includes(f.review?.status || f.status));
  SI.cpDone = cp => cp.skipped ? false : cp.kind === 'photo' ? (cp.ev || []).length >= (cp.photos || 1) : (cp.ev || []).length > 0;
  SI.completeness = insp => { const C = insp.checkpoints || []; return C.length ? Math.round(C.filter(SI.cpDone).length / C.length * 100) : 0; };
  SI.estMinutes = C => Math.max(5, Math.round(C.reduce((a, c) => a + (c.kind === 'video' ? c.maxS : (c.photos || 1) * 8) + 40, 0) / 60));

  // ---------- recording quality ----------
  // Works on small greyscale frames: brightness (0-255), sharpness (variance of the Laplacian) and motion (mean frame difference).
  SI.Q = { dark: 45, bright: 235, blur: 55, motion: 38 };
  SI.frameStats = (ctx, w, h, prev) => {
    const d = ctx.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
    let sum = 0; for (let i = 0, j = 0; i < d.length; i += 4, j++) { const v = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; g[j] = v; sum += v; }
    const lum = sum / (w * h);
    let m = 0, m2 = 0, c = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, L = g[i - w] + g[i + w] + g[i - 1] + g[i + 1] - 4 * g[i]; m += L; m2 += L * L; c++; }
    const sharp = c ? m2 / c - (m / c) ** 2 : 0;
    let motion = 0; if (prev && prev.length === g.length) { let s = 0; for (let i = 0; i < g.length; i += 3) s += Math.abs(g[i] - prev[i]); motion = s / (g.length / 3); }
    return { lum, sharp, motion, g };
  };
  SI.liveHint = s => s.lum < SI.Q.dark ? ['Lighting is too low. Switch on lights or move toward a window.', 'bad'] : s.lum > SI.Q.bright ? ['Too bright. Avoid pointing at the window.', 'bad'] : s.motion > SI.Q.motion ? ['Move the camera more slowly.', 'warn'] : s.sharp < SI.Q.blur ? ['Hold the phone steady.', 'warn'] : ['Good. Keep going.', 'ok'];
  // Verdict for a finished capture. stats: per-frame stats; dur in seconds.
  SI.verdict = (cp, stats, dur) => {
    const R = [], n = stats.length || 1;
    const dark = stats.filter(s => s.lum < SI.Q.dark).length / n, blur = stats.filter(s => s.sharp < SI.Q.blur).length / n, shake = stats.filter(s => s.motion > SI.Q.motion).length / n;
    if (cp.kind === 'video' && dur < cp.minS) R.push(`Too short: ${Math.round(dur)} s recorded, at least ${cp.minS} s needed.`);
    if (dark > 0.4) R.push('Lighting is insufficient in most of the recording.');
    if (blur > 0.5) R.push(cp.kind === 'photo' ? 'The photo is blurry. Hold steady and tap again.' : 'Most of the recording is blurry. Hold the phone steady.');
    if (shake > 0.5) R.push('The camera moved too fast. Move more slowly.');
    return { ok: !R.length, reasons: R, dark: +dark.toFixed(2), blur: +blur.toFixed(2), shake: +shake.toFixed(2), lum: Math.round(stats.reduce((a, s) => a + s.lum, 0) / n), sharp: Math.round(stats.reduce((a, s) => a + s.sharp, 0) / n) };
  };

  // ---------- evidence on this device (IndexedDB) ----------
  // Used for demo evidence and as the offline outbox in the inspector app.
  const IDB = 'studio-os-site';
  const open = () => new Promise((ok, no) => { const r = indexedDB.open(IDB, 1); r.onupgradeneeded = () => { r.result.createObjectStore('blobs'); r.result.createObjectStore('outbox', { keyPath: 'k' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const tx = async (store, mode, fn) => { const db = await open(); return new Promise((ok, no) => { const t = db.transaction(store, mode), s = t.objectStore(store), r = fn(s); t.oncomplete = () => ok(r && 'result' in r ? r.result : undefined); t.onerror = () => no(t.error); }); };
  SI.idb = {
    put: (k, blob) => tx('blobs', 'readwrite', s => s.put(blob, k)),
    get: k => tx('blobs', 'readonly', s => s.get(k)),
    del: k => tx('blobs', 'readwrite', s => s.delete(k)),
    outAdd: item => tx('outbox', 'readwrite', s => s.put(item)),
    outAll: () => tx('outbox', 'readonly', s => s.getAll()),
    outDel: k => tx('outbox', 'readwrite', s => s.delete(k))
  };
  // Resolves an evidence path to something an <img> or <video> can show.
  // "data:" inline, "idb:" this device, "sample:" simulated demo picture, anything else a private file in Supabase Storage.
  const urlCache = {};
  SI.url = async path => {
    if (!path) return '';
    if (path.startsWith('data:')) return path;
    if (path.startsWith('sample:')) return SI.sampleImg(path.slice(7));
    if (urlCache[path] && urlCache[path].exp > Date.now()) return urlCache[path].u;
    if (path.startsWith('idb:')) { const b = await SI.idb.get(path.slice(4)); if (!b) return ''; const u = URL.createObjectURL(b); urlCache[path] = { u, exp: Infinity }; return u; }
    if (!HA.sb) return '';
    const { data, error } = await HA.sb.storage.from('site-evidence').createSignedUrl(path, 3600);
    if (error) return '';
    urlCache[path] = { u: data.signedUrl, exp: Date.now() + 50 * 60e3 };
    return data.signedUrl;
  };
  // Fills every <img data-sipath> / <video data-sipath> on the page with a viewable address.
  SI.hydrate = root => (root || document).querySelectorAll('[data-sipath]:not([data-sidone])').forEach(async el => {
    el.dataset.sidone = 1; const u = HA.safeUrl ? HA.safeUrl(await SI.url(el.dataset.sipath)) : ''; if (u) el.src = u; else el.closest('.sithumb')?.classList.add('missing');
  });

  // Simulated evidence for the demo: a labelled drawing, never presented as a real photo.
  SI.sampleImg = key => {
    const [scene, label] = key.split('|');
    const h = [...key].reduce((a, c) => a + c.charCodeAt(0), 0), hue = 30 + h % 20;
    const bg = `hsl(${hue} 14% 78%)`, ink = '#3a3530';
    const S = {
      wall: `<rect x="0" y="0" width="640" height="300" fill="hsl(${hue} 12% 86%)"/><rect x="0" y="300" width="640" height="180" fill="hsl(${hue} 10% 62%)"/><rect x="420" y="90" width="120" height="210" fill="hsl(${hue} 8% 70%)" stroke="${ink}" stroke-opacity=".3"/><rect x="90" y="140" width="26" height="40" rx="3" fill="#fff" stroke="${ink}" stroke-opacity=".5"/><rect x="300" y="150" width="26" height="40" rx="3" fill="#fff" stroke="${ink}" stroke-opacity=".5"/>`,
      ceiling: `<rect width="640" height="480" fill="hsl(${hue} 10% 82%)"/>${[0, 1, 2, 3, 4, 5].map(i => `<line x1="${60 + i * 100}" y1="0" x2="${60 + i * 100}" y2="480" stroke="#888" stroke-width="5"/>`).join('')}${[0, 1, 2, 3].map(i => `<line x1="0" y1="${60 + i * 120}" x2="640" y2="${60 + i * 120}" stroke="#999" stroke-width="3"/>`).join('')}<rect x="0" y="0" width="${200 + h % 200}" height="480" fill="#f3f1ec" fill-opacity=".92"/><path d="M380 120 C 420 200, 470 160, 520 260" stroke="#c0392b" stroke-width="4" fill="none"/><path d="M360 300 C 420 330, 480 300, 560 360" stroke="#d4a017" stroke-width="4" fill="none"/>`,
      electrical: `<rect width="640" height="480" fill="hsl(${hue} 12% 84%)"/><rect x="230" y="150" width="180" height="140" rx="6" fill="#f7f5f0" stroke="${ink}" stroke-opacity=".6" stroke-width="3"/><circle cx="290" cy="220" r="18" fill="#ddd" stroke="${ink}"/><circle cx="350" cy="220" r="18" fill="#ddd" stroke="${ink}"/><path d="M320 290 L320 480" stroke="#666" stroke-width="10"/><path d="M300 300 C 290 360, 250 380, 240 480" stroke="#c0392b" stroke-width="3" fill="none"/>`,
      floor: `<rect width="640" height="480" fill="hsl(${hue} 10% 70%)"/>${Array.from({ length: 8 }, (_, i) => `<path d="M${-200 + i * 120} 480 L${200 + i * 40} 120" stroke="#fff" stroke-opacity=".6" stroke-width="2"/>`).join('')}${Array.from({ length: 6 }, (_, i) => `<line x1="0" y1="${140 + i * i * 12}" x2="640" y2="${140 + i * i * 12}" stroke="#fff" stroke-opacity=".6" stroke-width="2"/>`).join('')}<rect x="0" y="0" width="640" height="120" fill="hsl(${hue} 12% 86%)"/><rect x="430" y="330" width="210" height="150" fill="hsl(${hue} 8% 52%)"/>`,
      kitchen: `<rect width="640" height="480" fill="hsl(${hue} 12% 86%)"/><rect x="40" y="250" width="560" height="200" fill="hsl(${hue} 18% 60%)" stroke="${ink}" stroke-opacity=".4"/><rect x="40" y="235" width="560" height="18" fill="#555"/>${[0, 1, 2, 3].map(i => `<rect x="${60 + i * 135}" y="270" width="120" height="160" fill="none" stroke="${ink}" stroke-opacity=".35"/>`).join('')}<rect x="40" y="60" width="560" height="110" fill="hsl(${hue} 18% 66%)" stroke="${ink}" stroke-opacity=".4"/>`,
      stock: `<rect width="640" height="480" fill="hsl(${hue} 10% 80%)"/>${Array.from({ length: 9 }, (_, i) => `<rect x="${80 + (i % 3) * 170}" y="${120 + Math.floor(i / 3) * 100}" width="150" height="86" fill="#e8e4dc" stroke="${ink}" stroke-opacity=".5"/>`).join('')}`
    };
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><rect width="640" height="480" fill="${bg}"/>${S[scene] || S.wall}<rect x="0" y="430" width="640" height="50" fill="#1c1b18" fill-opacity=".78"/><text x="16" y="461" font-family="Arial" font-size="16" fill="#fff">SAMPLE, SIMULATED · ${String(label || '').replace(/[<&]/g, '').slice(0, 52)}</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  };

  // ---------- demo data (DEMO mode only) ----------
  SI.demoSeed = DB => {
    const T0 = HA.T0 || new Date(), iso = d => { const x = new Date(T0); x.setDate(x.getDate() + d); return SI.iso(x); };
    let n = 0; const nid = p => p + 'd' + (++n);
    if (!DB.team.some(t => t.role === 'Site Inspector')) DB.team.push({ id: 'u10', name: 'Ravi Kumar', role: 'Site Inspector', email: 'ravi@studio.example', color: '#6b7a3d' });
    const pid = 'p2';
    const { rooms, tasks } = SI.build(pid, [['Living room', 'Ground floor', LIVING], ['Master bedroom', 'Ground floor', BED], ['Kitchen', 'Ground floor', KITCHEN]], nid, iso(-40));
    rooms[0].items = [{ type: 'Electrical', label: 'Switch boards', count: 4 }, { type: 'Electrical', label: 'Ceiling light points', count: 6 }, { type: 'HVAC', label: 'Split AC indoor unit', count: 1 }];
    rooms[1].items = [{ type: 'Electrical', label: 'Switch boards', count: 3 }, { type: 'Joinery', label: 'Wardrobe 2.4 m', count: 1 }];
    rooms[2].items = [{ type: 'Plumbing', label: 'Sink supply and drain', count: 1 }, { type: 'Electrical', label: 'Appliance sockets', count: 5 }];
    const T = name => tasks.find(t => t.name === name && t.room === rooms[0].id) , TB = name => tasks.find(t => t.name === name && t.room === rooms[1].id), TK = name => tasks.find(t => t.name === name && t.room === rooms[2].id);
    tasks.forEach(t => { t.contractor = { Electrical: 'Sri Lakshmi Electricals', Plumbing: 'AquaFix Plumbing', Ceiling: 'Gypline Interiors', Flooring: 'Stone Craft Flooring', Joinery: 'Woodline Carpentry', Inspection: 'Studio (Haarsha)' }[t.cat] || 'BuildRight Contractors'; t.who = 'u3'; });
    const evs = [], finds = [], insps = [];
    const mkInsp = (id, d, status, rooms_, cps) => { const i = { id, pid, date: iso(d), inspector: 'u10', projName: 'JP Nagar Courtyard House', projSite: 'JP Nagar 7th Phase', rooms: rooms_, checkpoints: cps, status, notes: '', created: iso(d - 2), by: 'u3', sample: true }; insps.push(i); return i; };
    const ev = (insp, cp, room, kind, scene, label, d, t) => { const e = { id: nid('ev'), pid, insp, cp, room, kind, path: 'sample:' + scene + '|' + label, frames: kind === 'video' ? [0, 1, 2].map(k => ({ path: 'sample:' + scene + '|' + label + ' ' + (k + 1), t: k * 4 })) : [], dur: kind === 'video' ? 12 : 0, q: { ok: true, reasons: [], lum: 140, sharp: 160 }, at: iso(d) + 'T10:' + String(10 + evs.length).padStart(2, '0'), by: 'u10', sample: true }; evs.push(e); return e; };
    const fd = (insp, d, room, task, status, kind, obs, exp, inf, conf, unc, action, evl, review) => finds.push({ id: nid('sf'), pid, insp, room, task: task?.id || '', status, kind, obs, exp, inference: inf, conf, uncertain: unc, action, evidence: evl, at: iso(d) + 'T16:00', ai: { status, model: 'sample' }, review: review || { state: 'pending' }, sample: true });
    // inspection 1, two weeks ago
    const i1 = mkInsp('si-d1', -14, 'Reviewed', [rooms[0].id, rooms[2].id], [
      { id: 'cp1', room: rooms[0].id, kind: 'video', minS: 10, maxS: 15, title: 'Living room: overview', instr: '', tasks: [], done: true, ev: [], rejected: [] },
      { id: 'cp2', room: rooms[0].id, kind: 'video', minS: 8, maxS: 12, title: 'Living room: ceiling', instr: '', tasks: [], done: true, ev: [], rejected: [] },
      { id: 'cp3', room: rooms[2].id, kind: 'photo', photos: 3, title: 'Kitchen: plumbing and wet areas', instr: '', tasks: [], done: true, ev: [], rejected: [] }]);
    const a1 = ev(i1.id, 'cp1', rooms[0].id, 'video', 'wall', 'Living room overview, 2 weeks ago', -14), a2 = ev(i1.id, 'cp2', rooms[0].id, 'video', 'ceiling', 'Living room ceiling, 2 weeks ago', -14), a3 = ev(i1.id, 'cp3', rooms[2].id, 'photo', 'kitchen', 'Kitchen plumbing, 2 weeks ago', -14);
    i1.checkpoints[0].ev = [a1.id]; i1.checkpoints[1].ev = [a2.id]; i1.checkpoints[2].ev = [a3.id, ev(i1.id, 'cp3', rooms[2].id, 'photo', 'kitchen', 'Kitchen drain, 2 weeks ago', -14).id, ev(i1.id, 'cp3', rooms[2].id, 'photo', 'kitchen', 'Kitchen supply, 2 weeks ago', -14).id];
    const appr = (d, st) => ({ state: 'approved', status: st, by: 'u3', at: iso(d) + 'T18:00', note: '' });
    fd(i1.id, -14, rooms[0].id, T('Civil modifications'), 'Appears complete', 'progress', 'Walls and the widened opening to the courtyard are built. No debris visible.', 'Walls and openings as per the approved plan.', 'Civil modifications appear complete.', 0.86, 'Opening width cannot be measured from video.', 'None', [{ ev: a1.id, t: 2 }], appr(-13, 'Verified complete'));
    fd(i1.id, -14, rooms[0].id, T('Electrical conduit installation'), 'Appears complete', 'progress', 'Conduits are visible along the walls and ceiling to all points seen.', 'Conduits to every point on the electrical layout.', 'Electrical conduits appear complete.', 0.78, 'Two points behind the stacked boards were not visible.', 'None', [{ ev: a1.id, t: 6 }, { ev: a2.id, t: 3 }], appr(-13, 'Verified complete'));
    fd(i1.id, -14, rooms[0].id, T('Electrical wiring'), 'Incomplete', 'progress', 'Conduits are visible but no wires are drawn through them yet.', 'Wires pulled to every point, ends capped.', 'Wiring has not started.', 0.8, '', 'Electrician to complete wiring before ceiling framework.', [{ ev: a2.id, t: 4 }], appr(-13, 'Incomplete'));
    fd(i1.id, -14, rooms[2].id, TK('Plumbing'), 'Partially complete', 'progress', 'Supply lines are laid. The drain line under the sink window is not connected.', 'Supply and drain points as per layout, pressure-tested.', 'Kitchen plumbing is partly done.', 0.74, 'Pressure test cannot be confirmed from photos.', 'Ask the plumber for the pressure test record.', [{ ev: a3.id, t: 0 }], appr(-13, 'Partially complete'));
    // inspection 2, last week (AI findings waiting for review)
    const i2 = mkInsp('si-d2', -6, 'Analysed', [rooms[0].id, rooms[1].id, rooms[2].id], [
      { id: 'cp1', room: rooms[0].id, kind: 'video', minS: 10, maxS: 15, title: 'Living room: overview', instr: '', tasks: [], done: true, ev: [], rejected: [] },
      { id: 'cp2', room: rooms[0].id, kind: 'video', minS: 8, maxS: 12, title: 'Living room: ceiling', instr: '', tasks: [], done: true, ev: [], rejected: [] },
      { id: 'cp3', room: rooms[0].id, kind: 'photo', photos: 4, title: 'Living room: electrical points', instr: '', tasks: [], done: true, ev: [], rejected: [] },
      { id: 'cp4', room: rooms[1].id, kind: 'video', minS: 10, maxS: 15, title: 'Master bedroom: overview', instr: '', tasks: [], done: true, ev: [], rejected: [] },
      { id: 'cp5', room: rooms[2].id, kind: 'video', minS: 8, maxS: 12, title: 'Kitchen: joinery and fixtures', instr: '', tasks: [], done: false, ev: [], rejected: [], skipped: 'Room locked by the contractor' },
      { id: 'cp6', room: '', kind: 'photo', photos: 3, title: 'Materials on site', instr: '', tasks: [], done: true, ev: [], rejected: [], materials: 1 }]);
    const b1 = ev(i2.id, 'cp1', rooms[0].id, 'video', 'wall', 'Living room overview, last week', -6), b2 = ev(i2.id, 'cp2', rooms[0].id, 'video', 'ceiling', 'Living room ceiling, last week', -6);
    const b3 = [1, 2, 3, 4].map(k => ev(i2.id, 'cp3', rooms[0].id, 'photo', 'electrical', 'Living room point ' + k + ', last week', -6));
    const b4 = ev(i2.id, 'cp4', rooms[1].id, 'video', 'floor', 'Master bedroom, last week', -6);
    const b5 = [1, 2, 3].map(k => ev(i2.id, 'cp6', '', 'photo', 'stock', 'Stored materials ' + k + ', last week', -6));
    i2.checkpoints[0].ev = [b1.id]; i2.checkpoints[1].ev = [b2.id]; i2.checkpoints[2].ev = b3.map(e => e.id); i2.checkpoints[3].ev = [b4.id]; i2.checkpoints[5].ev = b5.map(e => e.id);
    i2.checkpoints[0].rejected = [{ at: iso(-6) + 'T10:05', reasons: ['Most of the recording is blurry. Hold the phone steady.'] }];
    i2.summary = 'Electrical rough-in in the living room appears substantially complete. The false ceiling has started before the above-ceiling electrical and HVAC checks were recorded. Master bedroom flooring is mostly laid. The kitchen could not be inspected.';
    fd(i2.id, -6, rooms[0].id, T('Electrical wiring'), 'Appears complete', 'progress', 'Wiring is visible at all four photographed points and in the ceiling run.', 'Wires pulled to every point, ends capped.', 'Electrical rough-in appears substantially complete.', 0.72, 'Protective caps on two points could not be confirmed.', 'Confirm caps on points 2 and 4 at the next visit.', [{ ev: b3[0].id, t: 0 }, { ev: b3[1].id, t: 0 }, { ev: b2.id, t: 5 }]);
    fd(i2.id, -6, rooms[0].id, T('Junction box installation'), 'Requires human verification', 'progress', 'Junction boxes are present at three of four points. Point 4 shows an open chase without a box.', 'Boxes fixed level at drawing heights.', 'Junction boxes mostly installed; one point needs checking.', 0.61, 'Box heights cannot be measured from photos.', 'Site engineer to check point 4.', [{ ev: b3[3].id, t: 0 }]);
    fd(i2.id, -6, rooms[0].id, T('False ceiling framework'), 'Partially complete', 'progress', 'Ceiling framework is installed over about half the room. Gypsum boards are partly fixed near the entrance.', 'Framework level, hangers at spacing.', 'False ceiling installation is partially complete.', 0.75, '', 'Hold board fixing until the above-ceiling checks are recorded.', [{ ev: b2.id, t: 2 }, { ev: b2.id, t: 8 }]);
    fd(i2.id, -6, rooms[0].id, T('False ceiling closure'), 'Partially complete', 'sequence', 'Gypsum boards are being fixed, but there is no recorded electrical or HVAC inspection above the ceiling.', 'Electrical and HVAC above the ceiling are inspected and photographed before closure.', 'Ceiling closure has started out of sequence.', 0.83, '', 'Stop closure; photograph services above the remaining open sections and review before closing.', [{ ev: b2.id, t: 8 }]);
    fd(i2.id, -6, rooms[1].id, TB('Flooring'), 'Appears complete', 'progress', 'Most of the floor is tiled. One strip near the wardrobe wall is not laid.', 'Level, aligned, grouted.', 'Flooring appears substantially complete.', 0.7, 'Level cannot be measured from video.', 'Verify the strip near the wardrobe wall.', [{ ev: b4.id, t: 4 }]);
    fd(i2.id, -6, rooms[1].id, TB('Flooring'), 'Potential defect', 'defect', 'Tile joints near the door appear to drift by a few millimetres over 2 metres.', 'Joints aligned.', 'Possible alignment irregularity.', 0.55, 'Alignment from video is an estimate, not a measurement.', 'Check with a string line; re-lay if over tolerance.', [{ ev: b4.id, t: 8 }]);
    fd(i2.id, -6, rooms[2].id, null, 'Not observed', 'coverage', 'Kitchen joinery checkpoint was skipped: room locked by the contractor.', 'Cabinet framework and countertop progress.', 'Kitchen not inspected this week.', 1, '', 'Include the kitchen in the next inspection.', []);
    // next inspection, scheduled
    const next = mkInsp('si-d3', 1, 'Scheduled', [rooms[0].id, rooms[1].id, rooms[2].id], []);
    next.sample = false; next.notes = 'Focus on the ceiling and the kitchen.';
    const tmp = Object.assign({}, DB, { sirooms: rooms, sitasks: tasks, sifind: finds });
    next.checkpoints = SI.genCheckpoints(tmp, pid, next.rooms, { materials: 1 });
    const mats = [
      { id: nid('sm'), pid, name: 'Gypsum boards (12.5 mm)', unit: 'sheets', expected: 120, ordered: 120, delivered: 100, consumed: 65, remaining: 35, counted: null, supplier: 'Gyproc dealer, Jayanagar', date: iso(-10), store: 'Ground floor store', task: T('False ceiling closure').id, note: '20 sheets pending delivery', docs: [] },
      { id: nid('sm'), pid, name: 'Vitrified tiles 600×600', unit: 'boxes', expected: 80, ordered: 80, delivered: 72, consumed: 50, remaining: 22, counted: 14, supplier: 'Stone Craft Flooring', date: iso(-12), store: 'Courtyard', task: TB('Flooring').id, note: 'Inspector counted 14 boxes last week', docs: b5.map(e => e.id) },
      { id: nid('sm'), pid, name: 'FR LSH wire 2.5 sq mm', unit: 'coils', expected: 18, ordered: 18, delivered: 18, consumed: 16, remaining: 2, counted: null, supplier: 'Sri Lakshmi Electricals', date: iso(-20), store: 'Ground floor store', task: T('Electrical wiring').id, note: '', docs: [] }];
    const draws = [{ id: nid('sd'), pid, title: 'Ground floor electrical layout', disc: 'Electrical', floor: 'Ground floor', rev: 'R2', path: '', mime: '', rooms: rooms.map(r => r.id), at: iso(-35), by: 'u6', sample: true,
      extract: { state: 'approved', at: iso(-34), by: 'u3', model: 'sample', rooms: rooms.map(r => ({ name: r.name, floor: r.floor, items: r.items })), notes: 'Sample extraction for the demo.' } }];
    DB.sirooms = rooms; DB.sitasks = tasks; DB.siinsp = insps; DB.sievid = evs; DB.sifind = finds; DB.simat = mats; DB.sidraw = draws;
  };
})();
