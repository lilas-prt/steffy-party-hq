/* Steffy Party HQ — couche de compatibilité : branche l'app sur son propre serveur Cloudflare
   (remplace les services de Claude : base de données, utilisateurs, fichiers, Gmail/Drive/Agenda). */
(function () {
  'use strict';
  window.HQ_STANDALONE = true;
  const H = (extra = {}) => Object.assign({ 'x-hq': '1' }, extra);
  async function api(path, opts = {}) {
    const isForm = opts.body instanceof FormData;
    const r = await fetch(path, Object.assign({ credentials: 'same-origin' }, opts, { headers: H(opts.body && !isForm ? { 'content-type': 'application/json' } : {}) }));
    if (r.status === 401 && path !== '/api/tool') { location.href = '/auth/login'; return new Promise(() => { }); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw (j.error || { code: 'unavailable', message: 'Serveur indisponible' });
    return j;
  }
  const clone = o => o == null ? o : JSON.parse(JSON.stringify(o));

  /* ---------- base de données : copie locale + synchronisation toutes les quelques secondes ---------- */
  const store = new Map(), pending = new Map(), listeners = new Set();
  let seq = 0, ready = false, pulling = null, timer = null;
  const parent = p => p.split('/').slice(0, -1).join('/');
  function snapDoc(path) { const d = store.get(path); return { id: path.split('/').pop(), exists: d !== undefined, data: () => clone(d), metadata: { fromCache: false, hasPendingWrites: pending.has(path) } }; }
  function runQ(q) {
    let docs = []; for (const k of store.keys()) if (parent(k) === q.path) docs.push(snapDoc(k));
    for (const [f, op, v] of q.filters) docs = docs.filter(d => { const x = (d.data() || {})[f];
      return op === '==' ? x === v : op === '!=' ? x !== v : op === '<' ? x < v : op === '<=' ? x <= v : op === '>' ? x > v : op === '>=' ? x >= v : op === 'in' ? (v || []).includes(x) : op === 'not-in' ? !(v || []).includes(x) : op === 'array-contains' ? (x || []).includes(v) : true; });
    if (q.order) { const [f, dir] = q.order; docs.sort((a, b) => { const x = (a.data() || {})[f], y = (b.data() || {})[f]; if (x === undefined) return 1; if (y === undefined) return -1; return (x > y ? 1 : x < y ? -1 : 0) * (dir === 'desc' ? -1 : 1); }); }
    else docs.sort((a, b) => a.id < b.id ? -1 : 1);
    if (q.lim) docs = docs.slice(0, q.lim);
    return { docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: { fromCache: false, hasPendingWrites: false } };
  }
  function notify() {
    if (!ready) return;
    for (const l of listeners) {
      const snap = l.kind === 'doc' ? snapDoc(l.path) : runQ(l.q);
      const sig = l.kind === 'doc' ? JSON.stringify(store.get(l.path) ?? null) : JSON.stringify(snap.docs.map(d => [d.id, store.get((l.q.path) + '/' + d.id)]));
      if (sig === l.sig) continue; l.sig = sig;
      try { l.cb(snap); } catch (e) { console.error(e); }
    }
  }
  async function pull() {
    if (pulling) return pulling;
    pulling = (async () => {
      try {
        let more = true;
        while (more) {
          const j = await api('/api/sync?since=' + seq);
          if (j.full) { for (const k of [...store.keys()]) if (!pending.has(k)) store.delete(k); }
          for (const d of j.docs) { if (pending.has(d.p)) continue; if (d.d === null) store.delete(d.p); else store.set(d.p, d.d); }
          seq = j.seq; more = j.more;
        }
        if (!ready) ready = true;
        setOnline(true);
        notify();
      } catch (e) { setOnline(false); throw e; }
      finally { pulling = null; }
    })();
    return pulling;
  }
  function setOnline(v) { if (window.S && S.online !== v) { S.online = v; window.renderStatus && renderStatus(); } }
  function loop() { clearTimeout(timer); timer = setTimeout(() => pull().catch(() => { }).finally(loop), document.hidden ? 30000 : 4000); }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pull().catch(() => { }); });
  window.addEventListener('focus', () => pull().catch(() => { }));

  async function write(op, path, data) {
    const before = store.get(path);
    if (op === 'set') store.set(path, clone(data));
    else if (op === 'update') { if (before === undefined) throw { code: 'invalid_argument', message: 'Document introuvable' }; store.set(path, merge(clone(before), clone(data))); }
    else store.delete(path);
    pending.set(path, (pending.get(path) || 0) + 1); notify();
    try {
      const r = await api('/api/write', { method: 'POST', body: JSON.stringify({ op, path, data }) });
      if (r.data) store.set(path, r.data); else store.delete(path);
    } catch (e) {
      if (before === undefined) store.delete(path); else store.set(path, before);
      throw e;
    } finally {
      const n = pending.get(path) - 1; if (n > 0) pending.set(path, n); else pending.delete(path);
      notify();
    }
  }
  function merge(a, b) { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) merge(a[k], b[k]); else a[k] = b[k]; } return a; }
  const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  function check(path, even) { const n = path.split('/').filter(Boolean).length; if (even ? n % 2 : !(n % 2)) throw new TypeError((even ? 'document' : 'collection') + ' path parity: ' + path); }
  function docRef(path) {
    check(path, true);
    return { id: path.split('/').pop(), path,
      get: async () => { await ensure(); return snapDoc(path); },
      set: d => write('set', path, d), update: d => write('update', path, d), delete: () => write('delete', path),
      onSnapshot(cb) { const l = { kind: 'doc', path, cb, sig: undefined }; listeners.add(l); ensure().then(notify).catch(() => { }); return () => listeners.delete(l); },
      collection: p => query(path + '/' + p), acquire: async () => ({ acquired: true }) };
  }
  function query(path, filters = [], order = null, lim = 0) {
    check(path, false); const q = { path, filters, order, lim };
    return { path,
      where: (f, op, v) => query(path, filters.concat([[f, op, v]]), order, lim), orderBy: (f, d) => query(path, filters, [f, d || 'asc'], lim), limit: k => query(path, filters, order, k),
      get: async () => { await ensure(); return runQ(q); },
      onSnapshot(cb) { const l = { kind: 'q', q, cb, sig: undefined }; listeners.add(l); ensure().then(notify).catch(() => { }); return () => listeners.delete(l); },
      doc: id => docRef(path + '/' + (id || nid())), add: async d => { const r = docRef(path + '/' + nid()); await r.set(d); return r; } };
  }
  let started = null;
  function ensure() { if (!started) started = pull().then(loop); return started; }
  const db = { doc: docRef, collection: p => query(p) };

  /* ---------- utilisateurs ---------- */
  let me = null, people = {}, peopleAt = 0;
  const initials = (name, color) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="${color}"/><text x="32" y="41" font-family="Arial" font-size="26" font-weight="700" fill="#fff" text-anchor="middle">${String(name || '?').split(/\s+/).map(w => w[0] || '').slice(0, 2).join('').toUpperCase().replace(/[<&]/g, '')}</text></svg>`);
  const colorOf = id => ['#e1251b', '#2140c4', '#121110', '#b02e78', '#1f7a49', '#a86200'][[...String(id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0) % 6];
  async function loadMe() { if (!me) me = await api('/api/me'); return me; }
  async function loadPeople(force) { if (force || Date.now() - peopleAt > 60000) { const j = await api('/api/people'); people = {}; j.people.forEach(p => people[p.uid] = p); peopleAt = Date.now(); } return people; }
  const prof = id => { const p = people[id] || {}; const c = colorOf(id); return { id, name: p.name || '', avatarUrl: p.picture || initials(p.name || '?', c), color: c, email: p.email || null, isMe: me && me.id === id, guest: false, roles: null }; };
  const user = {
    async me() { const m = await loadMe(); return { id: m.id, name: m.name, avatarUrl: m.avatar || initials(m.name, colorOf(m.id)), color: colorOf(m.id), email: m.email, isOwner: m.admin, canEdit: m.admin }; },
    async id() { return (await loadMe()).id; }, async isOwner() { return (await loadMe()).admin; }, async canEdit() { return (await loadMe()).admin; },
    async can() { return true; }, async name() { return (await loadMe()).name; }, async email() { return (await loadMe()).email; },
    async profiles(ids) { ids = Array.isArray(ids) ? ids : [ids]; if (ids.some(i => !people[i])) await loadPeople(true).catch(() => { }); else loadPeople().catch(() => { }); const o = {}; ids.forEach(i => o[i] = prof(i)); return o; },
    async search(q) { await loadPeople(); q = String(q || '').toLowerCase(); return Object.keys(people).filter(i => !q || (people[i].name || '').toLowerCase().includes(q) || (people[i].email || '').toLowerCase().includes(q)).slice(0, 8).map(prof); }
  };

  /* ---------- fichiers (stockés dans le Google Drive de la personne qui envoie) ---------- */
  const assets = { async upload(blob) { const f = new FormData(); f.append('file', blob, blob.name || 'fichier'); return api('/api/upload', { method: 'POST', body: f }); }, async list() { return { assets: [], usage: {} }; }, async delete() { } };
  const downloads = { async save({ filename, data }) { const b = data instanceof Blob ? data : new Blob([data]); const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); } };

  /* ---------- Gmail, Drive, Agenda : même interface que les connecteurs ---------- */
  const SCHEMAS = {
    search_threads: { query: { type: 'string' }, pageSize: { type: 'integer' } },
    create_draft: { to: { type: 'array' }, bcc: { type: 'array' }, subject: { type: 'string' }, body: { type: 'string' } },
    search_files: { query: { type: 'string' }, pageSize: { type: 'integer' } }, list_recent_files: { query: { type: 'string' }, pageSize: { type: 'integer' } },
    list_events: { calendarId: { type: 'string' }, timeMin: { type: 'string' }, timeMax: { type: 'string' } },
    create_event: { summary: { type: 'string' }, description: { type: 'string' }, location: { type: 'string' }, start: { type: 'object' }, end: { type: 'object' } }
  };
  const mcp = {
    async listTools() { return { servers: ['Gmail', 'Google Drive', 'Google Calendar'].map(s => ({ server: s, authStatus: 'connected', tools: [] })) }; },
    async describeTool(server, tool) { return { name: tool, description: '', inputSchema: { type: 'object', properties: SCHEMAS[tool] || {} } }; },
    async callTool(server, tool, input) {
      try { const r = await api('/api/tool', { method: 'POST', body: JSON.stringify({ server, tool, input }) }); return { content: [], payload: r.payload }; }
      catch (e) { throw { code: e.code || 'upstream_error', message: e.message || 'Erreur Google', server }; }
    },
    async invalidate() { }, watchTool() { return () => { }; }
  };

  window.claude = { use: async name => ({ db, user, assets, downloads, mcp }[name] || null) };
  window.hqLogout = () => { location.href = '/auth/logout'; };
  window.hqRefresh = () => pull().catch(() => { });
})();
