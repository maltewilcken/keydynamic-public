/**
 * Keystatic adapter — the ONLY module that knows how Keystatic works.
 * Observes an editor iframe from the outside; never modifies Keystatic.
 *
 *   const kit = attachKeystatic(iframe, {
 *     onEntry(entry, path)          entry = { collection, slug, branch } | null
 *     onSave({ confirmed })         confirmed: true  = a save definitely happened (local mode)
 *                                   confirmed: false = maybe (GitHub mode: GraphQL is also used
 *                                                      for reads; verify with the repo HEAD)
 *     onDraft(entry, files, info)   files = what Keystatic would write for the unsaved entry:
 *                                   { [path]: string (text file) | Blob (binary, e.g. an uploaded
 *                                   image) }, or null when the draft is gone;
 *                                   info.reason = 'changed' | 'saved' | 'discarded'
 *     onStatus({ saves, drafts })   which signals currently work
 *     onTheme(scheme)               Keystatic's colour scheme: 'light' | 'dark' | 'auto' (= system);
 *                                   called once on attach and on every change
 *   }, { drafts: true });
 *   kit.detach()
 *
 * Verified against @keystatic/core 0.6.10. When upgrading Keystatic, run
 * `npm run test:e2e` — tests/keystatic.contract.spec.ts checks every signal.
 * Stability of what is used below:
 *   - entry URLs, API routes ........ public-facing, fairly stable
 *   - draft storage (IndexedDB) ..... internal, may change → drafts turn off, saves keep working
 */
export const KEYSTATIC = {
  /** /keystatic/collection/<c>/item/<slug>, GitHub mode: /keystatic/branch/<b>/collection/… */
  entryPath: /^\/keystatic(?:\/branch\/([^/]+))?\/collection\/([^/]+)\/item\/([^/]+)/,
  /** Local mode save request. */
  localSave: /\/api\/keystatic\/update(?:[?#]|$)/,
  /** GitHub mode: commits (and reads) go through GitHub's GraphQL API. */
  githubGraphql: 'https://api.github.com/graphql',
  /** Unsaved entries: idb-keyval store, key ["collection", <c>, <slug>], value { savedAt: Date, files: Map<path, Uint8Array> }. */
  draftDb: 'keystatic',
  draftStore: 'items',
  draftKey: (collection, slug) => ['collection', collection, slug],
  /** Theme menu choice: localStorage value 'light' | 'dark'; anything else = system. */
  themeStorageKey: 'keystatic-color-scheme',
};

// pollMs: entry + draft check interval (Keystatic writes the draft on every change).
const DEFAULTS = { drafts: true, pollMs: 150, saveDebounceMs: 100, savedWindowMs: 5000 };

export function attachKeystatic(iframe, handlers = {}, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const { onEntry = noop, onSave = noop, onDraft = noop, onStatus = noop, onTheme = noop } = handlers;
  const status = { saves: false, drafts: opts.drafts };
  let observer = null;
  let lastPath = null;
  let entry = null;
  let draftSig = null;      // serialized draft last reported ('' = none, null = unknown)
  let draftBusy = false;
  let lastConfirmedSave = 0;
  let saveTimer = null;
  let pendingConfirmed = false;

  const setStatus = (patch) => {
    const next = { ...status, ...patch };
    if (next.saves === status.saves && next.drafts === status.drafts) return;
    Object.assign(status, next);
    safeCall(onStatus, { ...status });
  };

  // ── save detection: PerformanceObserver on the editor window, re-attached per load ──
  function attachObserver() {
    try { observer?.disconnect(); } catch {}
    observer = null;
    try {
      const PO = iframe.contentWindow.PerformanceObserver;
      observer = new PO((list) => {
        for (const e of list.getEntries()) {
          if (KEYSTATIC.localSave.test(e.name)) reportSave(true);
          else if (e.name.split('?')[0] === KEYSTATIC.githubGraphql) reportSave(false);
        }
      });
      observer.observe({ type: 'resource' });
      setStatus({ saves: true });
    } catch (err) {
      console.warn('[keystatic-adapter] save detection unavailable', err);
      setStatus({ saves: false });
    }
  }

  function reportSave(confirmed) {
    if (confirmed) lastConfirmedSave = Date.now();
    pendingConfirmed ||= confirmed;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const c = pendingConfirmed;
      pendingConfirmed = false;
      safeCall(onSave, { confirmed: c });
    }, opts.saveDebounceMs);
  }

  // ── current entry: poll the iframe location (Keystatic navigates client-side) ──
  function pollEntry() {
    let path;
    try { path = iframe.contentWindow.location.pathname; } catch { return; }
    if (!path || path === lastPath) return;
    lastPath = path;
    const m = path.match(KEYSTATIC.entryPath);
    const next = m ? { branch: dec(m[1]) ?? null, collection: dec(m[2]), slug: dec(m[3]) } : null;
    if (!sameEntry(next, entry)) { entry = next; draftSig = null; }
    safeCall(onEntry, entry, path);
  }

  // ── drafts: Keystatic writes the unsaved entry to IndexedDB on every change ──
  async function pollDraft() {
    if (!status.drafts || !entry || draftBusy) return;
    const current = entry;
    draftBusy = true;
    try {
      const record = await readDraft(current.collection, current.slug);
      if (current !== entry) return;
      const sig = record ? signature(record) : '';
      if (sig === draftSig) return; // unchanged: skip decoding / copying (drafts can hold large images)
      const files = toFiles(record);
      const had = !!draftSig;
      draftSig = sig;
      if (files) safeCall(onDraft, current, files, { reason: 'changed' });
      else if (had) {
        const saved = Date.now() - lastConfirmedSave < opts.savedWindowMs;
        safeCall(onDraft, current, null, { reason: saved ? 'saved' : 'discarded' });
      }
    } catch (err) {
      console.warn('[keystatic-adapter] draft detection unavailable', err);
      setStatus({ drafts: false });
    } finally {
      draftBusy = false;
    }
  }

  // ── theme: Keystatic keeps it in localStorage (same origin as the studio) ──
  const readTheme = () => {
    let v = null;
    try { v = localStorage.getItem(KEYSTATIC.themeStorageKey); } catch {}
    return v === 'light' || v === 'dark' ? v : 'auto';
  };
  let theme = readTheme();
  // `storage` fires in this window when the editor iframe changes the value.
  const onStorage = (e) => {
    if (e.key !== KEYSTATIC.themeStorageKey && e.key !== null) return;
    const next = readTheme();
    if (next !== theme) { theme = next; safeCall(onTheme, theme); }
  };
  addEventListener('storage', onStorage);
  safeCall(onTheme, theme);

  const onLoad = () => attachObserver();
  iframe.addEventListener('load', onLoad);
  if (iframe.contentDocument?.readyState === 'complete') attachObserver();
  const timer = setInterval(() => { pollEntry(); pollDraft(); }, opts.pollMs);

  return {
    get entry() { return entry; },
    get status() { return { ...status }; },
    detach() {
      clearInterval(timer);
      clearTimeout(saveTimer);
      iframe.removeEventListener('load', onLoad);
      removeEventListener('storage', onStorage);
      try { observer?.disconnect(); } catch {}
    },
  };
}

/** Read the stored draft without ever creating Keystatic's database. */
function readDraft(collection, slug) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(KEYSTATIC.draftDb);
    req.onupgradeneeded = () => { try { req.transaction.abort(); } catch {} }; // DB doesn't exist yet
    req.onerror = () => resolve(null);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(KEYSTATIC.draftStore)) { db.close(); return resolve(null); }
      const get = db.transaction(KEYSTATIC.draftStore, 'readonly')
        .objectStore(KEYSTATIC.draftStore)
        .get(KEYSTATIC.draftKey(collection, slug));
      get.onsuccess = () => { db.close(); resolve(get.result ?? null); };
      get.onerror = () => { db.close(); reject(get.error); };
    };
  });
}

/** Draft record → { path: string | Blob } (UTF-8 text as string, anything else as Blob). */
function toFiles(record) {
  if (!record) return null;
  if (!(record.files instanceof Map)) throw new Error('unexpected draft format');
  const out = {};
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (const [path, contents] of record.files) {
    if (typeof contents === 'string') { out[path] = contents; continue; }
    try { out[path] = decoder.decode(contents); } catch { out[path] = new Blob([contents], { type: mimeOf(path) }); }
  }
  return out;
}

/**
 * Cheap change detector on the raw record: savedAt + paths + sizes. Keystatic
 * stamps savedAt on every change; sizes catch the rest.
 */
function signature(record) {
  if (!(record.files instanceof Map)) throw new Error('unexpected draft format');
  const parts = [String(record.savedAt?.getTime?.() ?? record.savedAt)];
  for (const [path, v] of record.files) parts.push(`${path}:${typeof v === 'string' ? v.length : v.byteLength}`);
  return parts.join('|');
}

const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml' };
const mimeOf = (path) => MIME[path.split('.').pop().toLowerCase()] ?? 'application/octet-stream';

const noop = () => {};
const dec = (s) => (s == null ? s : decodeURIComponent(s));
const sameEntry = (a, b) => a?.collection === b?.collection && a?.slug === b?.slug && a?.branch === b?.branch;
function safeCall(fn, ...args) {
  try {
    const r = fn(...args);
    if (r && typeof r.catch === 'function') r.catch((e) => console.warn('[keystatic-adapter] handler failed', e));
  } catch (e) { console.warn('[keystatic-adapter] handler failed', e); }
}
