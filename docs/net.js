/* Studio OS network layer, shared by the dashboard and the inspector app.
   Every request to Supabase goes through HA.netFetch (it is passed to createClient as its fetch):
   - each attempt has a time limit, so a stalled connection can never leave the app "Saving…" forever;
   - only requests that are safe to repeat (GET/HEAD) are retried, with exponential backoff and jitter,
     on network errors, timeouts and 408/429/5xx replies. Writes are never repeated here: the sync layer
     keeps unsent changes and sends them again itself, so a write that timed out is not applied twice;
   - when the device reports it is offline, requests fail at once instead of waiting for a timeout. */
(function () {
  const HA = window.HA = window.HA || {};
  const LIMIT = { read: 20000, write: 30000, upload: 180000, fn: 90000 };
  const RETRY_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const limitFor = (method, url) => /\/storage\/v1\/object\//.test(url) && method !== 'GET' ? LIMIT.upload
    : /\/functions\/v1\//.test(url) ? LIMIT.fn : (method === 'GET' || method === 'HEAD') ? LIMIT.read : LIMIT.write;
  class NetError extends TypeError { constructor(msg, kind) { super(msg); this.name = 'NetError'; this.kind = kind; } }
  HA.NetError = NetError;

  async function once(input, init, ms) {
    const ctl = new AbortController(), outer = init && init.signal;
    let timedOut = false;
    const t = setTimeout(() => { timedOut = true; ctl.abort(); }, ms);
    const relay = () => ctl.abort();
    if (outer) { if (outer.aborted) ctl.abort(); else outer.addEventListener('abort', relay, { once: true }); }
    try { return await fetch(input, Object.assign({}, init, { signal: ctl.signal })); }
    catch (e) {
      if (timedOut) throw new NetError('The connection timed out. Check the signal and try again.', 'timeout');
      if (outer && outer.aborted) throw e;
      throw new NetError('No connection to Studio OS right now.', 'network');
    } finally { clearTimeout(t); if (outer) outer.removeEventListener('abort', relay); }
  }

  HA.netFetch = async function (input, init) {
    init = init || {};
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const method = String(init.method || (input && input.method) || 'GET').toUpperCase();
    const safe = method === 'GET' || method === 'HEAD';
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new NetError('This device is offline.', 'offline');
    const ms = limitFor(method, url), tries = safe ? 3 : 1;
    for (let k = 0; ; k++) {
      try {
        const r = await once(input, init, ms);
        if (safe && k < tries - 1 && RETRY_STATUS.has(r.status)) {
          const ra = Number(r.headers.get('retry-after'));
          await sleep(Number.isFinite(ra) && ra > 0 && ra <= 10 ? ra * 1000 : 400 * 2 ** k + Math.random() * 300);
          continue;
        }
        return r;
      } catch (e) {
        if (!(e instanceof NetError) || e.kind === 'offline' || k >= tries - 1) throw e;
        await sleep(400 * 2 ** k + Math.random() * 300);
      }
    }
  };
  HA.netLimits = LIMIT;
  // true for "no connection / timed out / offline", however the Supabase client wrapped it (try again later),
  // false for a real refusal from the server (show it)
  HA.isNetErr = e => {
    if (!e) return false;
    const inner = e.originalError || e.cause || e.context;
    if (e instanceof NetError || (inner && inner instanceof NetError) || e.name === 'NetError') return true;
    return /failed to fetch|network|timed? ?out|offline|no connection|load failed|fetcherror/i.test(String(e.message || e.name || e));
  };
})();
