(function(){
  const M = window.__mock = { records: [], members: [], import_batches: [], session: null, rt: null, log: [], failNext: 0, files: {}, calls: [] };
  try { M.offline = !!localStorage.getItem('__mock_offline'); } catch (e) { }
  const persisted = localStorage.getItem('__mock'); if (persisted) Object.assign(M, JSON.parse(persisted));
  const persist = () => localStorage.setItem('__mock', JSON.stringify({ clock: M.clock, records: M.records, members: M.members, import_batches: M.import_batches, session: M.session, files: M.files, calls: M.calls }));
  M.persist = persist;
  function Q(table) {
    const st = { table, filters: [], op: 'select', rows: null, range: null };
    const run = async () => {
      let T = M[table] || [];
      if (M.offline) return { data: null, error: { message: 'Failed to fetch' } };
      if (M.expired) return { data: null, error: { code: 'PGRST301', message: 'JWT expired' } };
      if (M.expireOnce > 0 && st.op !== 'select') { M.expireOnce--; M.refreshed = 0; return { data: null, error: { code: 'PGRST301', message: 'JWT expired' } }; }
      if (st.op === 'select' && M.failSelect > 0) { M.failSelect--; return { data: null, error: { message: 'network down' } }; }
      const get = (r, k) => { const m = k.match(/^(\w+)->>(.+)$/); return m ? (r[m[1]] || {})[m[2]] : r[k]; };
      const match = r => st.filters.every(([k, op, v]) => op === 'eq' ? String(get(r, k)) === String(v) : op === 'neq' ? String(get(r, k)) !== String(v) : op === 'lte' ? String(get(r, k)) <= String(v) : v.map(String).includes(String(get(r, k))));
      const now = () => { M.clock = (M.clock || Date.parse('2026-12-24T10:00:00Z')) + 1000; return new Date(M.clock).toISOString(); };
      if (st.op === 'select') { let out = T.filter(match);
        if (/^chat_/.test(table) && st.ord) out = out.slice().sort((a, b) => (a[st.ord[0]] > b[st.ord[0]] ? 1 : a[st.ord[0]] < b[st.ord[0]] ? -1 : 0) * (st.ord[1] ? 1 : -1));
        if (/^chat_/.test(table) && st.lim) out = out.slice(0, st.lim); if (st.range) out = out.slice(st.range[0], st.range[1] + 1); if (st.single) return { data: out[0] || null, error: null }; return { data: JSON.parse(JSON.stringify(out)), error: null }; }
      if (M.failNext > 0) { M.failNext--; return { data: null, error: { message: 'network down' } }; }
      if (table === 'records' && (st.op === 'upsert' || st.op === 'delete') && M.deny && (st.rows || []).concat(st.op === 'delete' ? [{ collection: (st.filters.find(f => f[0] === 'collection') || [])[2] }] : []).some(r => M.deny.includes(r.collection))) return { data: null, error: { code: '42501', message: 'new row violates row-level security policy for table "records"' } };
      if (st.op === 'upsert') { st.rows.forEach(r => { const i = T.findIndex(x => x.collection === r.collection && x.id === r.id); r = Object.assign({}, r, { updated_at: now() }); if (i > -1) { if (!st.ignore) T[i] = r; } else T.push(r); }); M[table] = T; M.log.push(['upsert', st.rows.length, table]); persist(); return { data: null, error: null }; }
      if (st.op === 'insert') { for (const r of st.rows) { if (table === 'members' && T.some(x => x.email === r.email || x.team_id === r.team_id)) return { data: null, error: { message: 'duplicate key value violates unique constraint' } }; } st.rows.forEach(r => T.push(Object.assign({ created_at: now() }, r))); M[table] = T; M.log.push(['insert', st.rows.length, table]); persist(); return { data: null, error: null }; }
      if (st.op === 'update') { T.filter(match).forEach(r => Object.assign(r, st.patch, table === 'records' ? { updated_at: now() } : {})); M.log.push(['update', table]); persist(); return { data: null, error: null }; }
      if (st.op === 'delete') { M[table] = T.filter(r => !match(r)); M.log.push(['delete']); persist(); return { data: null, error: null }; }
    };
    const b = {
      select() { return b; }, order(k, o) { st.ord = [k, !(o && o.ascending === false)]; return b; }, range(a, z) { st.range = [a, z]; return b; },
      eq(k, v) { st.filters.push([k, 'eq', v]); return b; }, neq(k, v) { st.filters.push([k, 'neq', v]); return b; }, in(k, v) { st.filters.push([k, 'in', v]); return b; }, lte(k, v) { st.filters.push([k, 'lte', v]); return b; }, limit(n) { st.lim = n; return b; },
      insert(rows) { st.op = 'insert'; st.rows = [].concat(rows); return b; }, update(patch) { st.op = 'update'; st.patch = patch; return b; }, single() { st.single = true; return run(); },
      maybeSingle() { st.single = true; return run(); },
      upsert(rows, o) { st.op = 'upsert'; st.rows = [].concat(rows); st.ignore = !!(o && o.ignoreDuplicates); return run(); },
      delete() { st.op = 'delete'; return b; },
      then(ok, no) { return run().then(ok, no); }
    };
    return b;
  }
  window.supabase = { createClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: M.session } }),
      signInWithPassword: async ({ email, password }) => { if (password !== 'pw') return { data: {}, error: { message: 'Invalid login credentials' } }; M.session = { user: { id: 'x', email } }; persist(); return { data: { session: M.session }, error: null }; },
      signInWithOtp: async () => ({ error: null }), resetPasswordForEmail: async () => ({ error: null }), updateUser: async () => ({ data: {}, error: null }), onAuthStateChange: cb => { (M.authCbs = M.authCbs || []).push(cb); return { data: { subscription: { unsubscribe() { } } } }; }, refreshSession: async () => (M.refreshed = (M.refreshed || 0) + 1, M.expired) ? { error: { message: 'Invalid Refresh Token' } } : { data: {}, error: null }, signOut: async (o) => { M.signOuts = (M.signOuts || []).concat([(o && o.scope) || 'global']); if (M.offline && !(o && o.scope === 'local')) return { error: { message: 'Failed to fetch' } }; M.session = null; persist(); return { error: null }; }
    },
    from: t => Q(t),
    rpc: async (fn, args) => { (M.rpcLog = M.rpcLog || []).push([fn, args]); const h = M.rpcs && M.rpcs[fn]; if (!h) return { data: null, error: { message: 'function ' + fn + ' does not exist' } }; try { return { data: await h(args || {}), error: null }; } catch (e) { return { data: null, error: { message: String(e.message || e) } }; } },
    removeChannel: () => {},
    storage: { from: b => ({
      upload: async (path, blob, o) => { if (M.failNext > 0) { M.failNext--; return { error: { message: M.failMsg || 'network down' } }; } if (M.files[path] && !(o && o.upsert)) return { data: null, error: { statusCode: '409', message: 'The resource already exists' } }; M.uploads = (M.uploads || 0) + 1; M.files[path] = { size: blob.size, type: o && o.contentType }; persist(); return { data: { path }, error: null }; },
      remove: async (paths) => { (M.removed = M.removed || []).push(...paths); const keep = M.refuseRemove || []; const gone = paths.filter(x => !keep.includes(x)); gone.forEach(x => delete M.files[x]); persist(); return { data: gone.map(name => ({ name })), error: null }; },
      download: async (path) => (M.blobs && M.blobs[path]) ? { data: M.blobs[path], error: null } : { data: null, error: { message: 'not found' } },
      createSignedUrl: async (path) => M.files[path] ? { data: { signedUrl: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#8a8"/></svg>') }, error: null } : { data: null, error: { message: 'not found' } } }) },
    functions: { invoke: async (fn, o) => { M.calls.push([fn, o.body]); persist(); if (M.fns && M.fns[fn]) { try { return { data: await M.fns[fn](o.body), error: null }; } catch (e) { return { data: null, error: { message: String(e.message || e) } }; } } return { data: { job: M.calls.length }, error: null }; } },
    channel: (name) => { const c = { name, on: (a, b, cb) => { M.rt = cb; (M.chans = M.chans || []).push([name, a, b && b.event, cb]); return c; }, subscribe: () => c }; return c; }
  }) };
})();
