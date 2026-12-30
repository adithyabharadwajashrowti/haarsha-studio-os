// Record shape checks shared by the dashboard (live.js) and the inspector app (inspect.js).
// Gives a field of the wrong type a safe value (shapes.js lists the types each field legitimately holds), so one malformed
// record can't break a screen. The apps apply it to every record from the database before anything else sees it, so
// nothing is written back unless someone edits that record.
(function () {
  const HA = window.HA = window.HA || {};
  const TY = v => Array.isArray(v) ? 'a' : v === null || v === undefined ? 'z' : typeof v === 'object' ? 'o' : typeof v === 'string' ? 's' : typeof v === 'boolean' ? 'b' : typeof v === 'number' ? (isFinite(v) ? 'n' : 'x') : 'x';
  HA.recType = TY;
  const fixField = (v, f) => {
    const t = TY(v), ok = f.t;
    if (ok.includes(t)) {
      if (t === 'a') return f.e ? v.filter(x => TY(x) === 'o').map(x => fixObj(x, f.e)) : f.et ? v.filter(x => f.et.includes(TY(x)) || (f.et === 's' && TY(x) === 'n')).map(x => f.et === 's' ? String(x) : x) : v;
      if (t === 'o' && f.o) return fixObj(v, f.o);
      return v;
    }
    if (ok.includes('a')) return [];
    if (ok.includes('o')) return {};
    if (ok.includes('s')) return t === 'n' || t === 'b' ? String(v) : '';
    if (ok.includes('n')) return t === 's' && v.trim() !== '' && isFinite(+v) ? +v : t === 's' && v === '' ? '' : ok.includes('z') ? null : 0;
    if (ok.includes('b')) return !!v;
    if (ok.includes('z')) return null;
    return v;
  };
  const fixObj = (o, sh) => {
    const r = { ...o };
    for (const k in sh) {
      if (k in r) r[k] = fixField(r[k], sh[k]);
      else if (sh[k].req) r[k] = sh[k].t === 'a' ? [] : sh[k].t === 'o' ? {} : '';
    }
    return r;
  };
  // Roles from the practice manual that share an existing role's rights. The person keeps their real title everywhere
// it is shown; the database's my_role() returns the same tier (migration 0009), so app and rules always agree.
HA.TIER = { 'Associate Architect': 'Senior Architect', 'Project Coordinator': 'Senior Architect', 'Site Architect': 'Project Architect', Intern: 'Junior Architect',
  'BIM / CAD Team': 'Drafting Team', '3D Visualiser': 'Drafting Team' };
HA.tier = r => (typeof r === 'string' && Object.prototype.hasOwnProperty.call(HA.TIER, r)) ? HA.TIER[r] : r;
HA.recShape = (c, id, data) => {
    if (c === 'meta') {                      // studio settings: known fields checked; the two lookup lists keep plain values only
      if (TY(data) !== 'o') return null;
      if (id === 'settings') return HA.SHAPES?._settings ? fixObj(data, HA.SHAPES._settings) : data;
      const r = {}; for (const k in data) if (!(k in Object.prototype) && ['s', 'n', 'b'].includes(TY(data[k]))) r[k] = data[k];
      return r;
    }
    let d = data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { return null; } }
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;           // not a record: skipped
    const sh = HA.SHAPES && HA.SHAPES[c];
    d = sh ? fixObj(d, sh) : { ...d };
    if ('color' in d && !(typeof d.color === 'string' && /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(d.color.trim()))) delete d.color;
    d.id = String(id);                                                           // the row's id is the record's id
    return d;
  };
})();
