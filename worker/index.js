/* Steffy Party HQ — serveur Cloudflare (Worker + D1)
   Connexion Google, stockage des données, synchronisation, Gmail / Drive / Agenda, récap hebdo. */

const SCOPES = [
  'openid', 'email', 'profile',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file'
].join(' ');

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v INTEGER NOT NULL)`,
  `INSERT OR IGNORE INTO meta (k, v) VALUES ('seq', 0)`,
  `CREATE TABLE IF NOT EXISTS docs (path TEXT PRIMARY KEY, data TEXT, seq INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS docs_seq ON docs (seq)`,
  `CREATE TABLE IF NOT EXISTS users (uid TEXT PRIMARY KEY, email TEXT UNIQUE, name TEXT, picture TEXT, refresh TEXT, access TEXT, access_exp INTEGER, folder TEXT, created INTEGER, seen INTEGER)`,
  `CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, owner TEXT, name TEXT, mime TEXT, size INTEGER, created INTEGER)`,
  `CREATE TABLE IF NOT EXISTS gsync (ref TEXT NOT NULL, uid TEXT NOT NULL, gid TEXT NOT NULL, PRIMARY KEY (ref, uid))`
];
let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch(SCHEMA.map(s => env.DB.prepare(s)));
  schemaReady = true;
}

/* ---------- helpers ---------- */
const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
const err = (code, message, status = 400) => json({ error: { code, message } }, status);
const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uStr = s => b64u(enc.encode(s));
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const parseCookies = req => Object.fromEntries((req.headers.get('cookie') || '').split(/;\s*/).filter(Boolean).map(c => { const i = c.indexOf('='); return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))]; }));
const adminSet = env => new Set(String(env.ADMIN_EMAILS || '').toLowerCase().split(/[,;\s]+/).filter(Boolean));
const isAdminEmail = (env, email) => adminSet(env).has(String(email || '').toLowerCase());

async function hmacKey(env) { return crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET || 'change-me'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); }
async function sign(env, payload) { const p = b64uStr(JSON.stringify(payload)); const s = await crypto.subtle.sign('HMAC', await hmacKey(env), enc.encode(p)); return p + '.' + b64u(s); }
async function verify(env, token) {
  if (!token || !token.includes('.')) return null;
  const [p, s] = token.split('.');
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(env), unb64u(s), enc.encode(p));
  if (!ok) return null;
  const o = JSON.parse(new TextDecoder().decode(unb64u(p)));
  return o.exp && o.exp < Date.now() ? null : o;
}
async function aesKey(env) { const d = await crypto.subtle.digest('SHA-256', enc.encode('tok:' + (env.SESSION_SECRET || 'change-me'))); return crypto.subtle.importKey('raw', d, 'AES-GCM', false, ['encrypt', 'decrypt']); }
async function seal(env, text) { const iv = crypto.getRandomValues(new Uint8Array(12)); const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(env), enc.encode(text)); return b64u(iv) + '.' + b64u(c); }
async function unseal(env, s) { if (!s) return null; try { const [iv, c] = s.split('.'); const p = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(iv) }, await aesKey(env), unb64u(c)); return new TextDecoder().decode(p); } catch (e) { return null; } }

function cookie(name, value, maxAge) { return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`; }

/* ---------- sessions ---------- */
async function currentUser(req, env) {
  const s = await verify(env, parseCookies(req)['hq_sid']);
  if (!s || !s.uid) return null;
  const u = await env.DB.prepare('SELECT uid, email, name, picture FROM users WHERE uid = ?').bind(s.uid).first();
  if (!u) return null;
  u.admin = isAdminEmail(env, u.email);
  return u;
}

/* ---------- Google OAuth ---------- */
function origin(req) { return new URL(req.url).origin; } // l'adresse réellement utilisée (workers.dev ou domaine perso)
async function authLogin(req, env, forceConsent) {
  const state = crypto.randomUUID();
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.searchParams.set('client_id', env.GOOGLE_CLIENT_ID);
  u.searchParams.set('redirect_uri', origin(req, env) + '/auth/callback');
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', SCOPES);
  u.searchParams.set('access_type', 'offline');
  u.searchParams.set('include_granted_scopes', 'true');
  u.searchParams.set('state', state);
  u.searchParams.set('prompt', forceConsent ? 'consent' : 'select_account');
  if (env.ALLOWED_DOMAIN) u.searchParams.set('hd', env.ALLOWED_DOMAIN);
  return new Response(null, { status: 302, headers: { location: u.toString(), 'set-cookie': cookie('hq_state', state, 600) } });
}
async function authCallback(req, env) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code'), state = url.searchParams.get('state');
  if (url.searchParams.get('error')) return page('Connexion annulée', 'La connexion Google a été annulée. <a href="/auth/login">Réessayer</a>');
  if (!code || state !== parseCookies(req)['hq_state']) return page('Connexion impossible', 'La demande a expiré. <a href="/auth/login">Réessayer</a>');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: origin(req, env) + '/auth/callback', grant_type: 'authorization_code' }) });
  const t = await r.json();
  if (!r.ok || !t.id_token) return page('Connexion impossible', 'Google a refusé la connexion (' + esc(t.error_description || t.error || r.status) + '). Vérifiez l’ID client et le code secret dans Cloudflare.');
  const claims = JSON.parse(new TextDecoder().decode(unb64u(t.id_token.split('.')[1])));
  const email = String(claims.email || '').toLowerCase();
  if (!claims.email_verified) return page('Accès refusé', 'Adresse email non vérifiée.');
  if (env.ALLOWED_DOMAIN && !email.endsWith('@' + env.ALLOWED_DOMAIN.toLowerCase())) return page('Accès refusé', 'Steffy Party HQ est réservé aux adresses @' + esc(env.ALLOWED_DOMAIN) + '. <a href="/auth/login">Changer de compte</a>');
  const uid = 'g' + claims.sub;
  const now = Date.now();
  const existing = await env.DB.prepare('SELECT refresh FROM users WHERE uid = ?').bind(uid).first();
  const refresh = t.refresh_token ? await seal(env, t.refresh_token) : (existing && existing.refresh) || null;
  await env.DB.prepare(`INSERT INTO users (uid, email, name, picture, refresh, access, access_exp, created, seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(uid) DO UPDATE SET email = excluded.email, name = excluded.name, picture = excluded.picture, refresh = excluded.refresh, access = excluded.access, access_exp = excluded.access_exp, seen = excluded.seen`)
    .bind(uid, email, claims.name || email, claims.picture || '', refresh, await seal(env, t.access_token), now + (t.expires_in - 60) * 1000, now, now).run();
  if (!refresh) return authLogin(req, env, true); // il nous faut un accès permanent pour la synchro
  const sid = await sign(env, { uid, exp: now + 30 * 864e5 });
  return new Response(null, { status: 302, headers: [['location', '/'], ['set-cookie', cookie('hq_sid', sid, 30 * 86400)], ['set-cookie', cookie('hq_state', '', 0)]] });
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function page(title, body) {
  return new Response(`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
  <style>body{margin:0;font:16px/1.5 Archivo,system-ui,sans-serif;background:#f2ede3;color:#121110;display:grid;place-items:center;min-height:100vh}main{max-width:440px;padding:32px;text-align:center}h1{font:400 34px Anton,Impact,sans-serif;text-transform:uppercase;margin:0 0 10px}a{color:#e1251b}</style></head>
  <body><main><h1>${esc(title)}</h1><p>${body}</p></main></body></html>`, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

/* ---------- Google API calls with each user's own token ---------- */
async function accessToken(env, uid) {
  const u = await env.DB.prepare('SELECT refresh, access, access_exp FROM users WHERE uid = ?').bind(uid).first();
  if (!u || !u.refresh) throw gerr('needs_reauth', 'Reconnexion Google nécessaire');
  if (u.access && u.access_exp > Date.now()) { const a = await unseal(env, u.access); if (a) return a; }
  const rt = await unseal(env, u.refresh);
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: rt, grant_type: 'refresh_token' }) });
  const t = await r.json();
  if (!r.ok) { if (t.error === 'invalid_grant') await env.DB.prepare('UPDATE users SET refresh = NULL WHERE uid = ?').bind(uid).run(); throw gerr('needs_reauth', 'Reconnexion Google nécessaire'); }
  await env.DB.prepare('UPDATE users SET access = ?, access_exp = ? WHERE uid = ?').bind(await seal(env, t.access_token), Date.now() + (t.expires_in - 60) * 1000, uid).run();
  return t.access_token;
}
function gerr(code, message, status = 400) { const e = new Error(message); e.code = code; e.status = status; return e; }
async function g(env, uid, url, opts = {}) {
  const tok = await accessToken(env, uid);
  const r = await fetch(url, { ...opts, headers: { authorization: 'Bearer ' + tok, ...(opts.body && typeof opts.body === 'string' ? { 'content-type': 'application/json' } : {}), ...(opts.headers || {}) } });
  if (r.status === 401) throw gerr('needs_reauth', 'Reconnexion Google nécessaire');
  if (opts.raw) return r;
  const text = await r.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
  if (!r.ok) { const e = gerr(r.status === 403 ? 'blocked_by_policy' : r.status === 404 ? 'not_found' : r.status >= 500 ? 'server_unavailable' : 'tool_error', (data && data.error && data.error.message) || ('Erreur Google ' + r.status), r.status); e.gstatus = r.status; throw e; }
  return data;
}

/* ---------- document store (same model as the app: collections / documents) ---------- */
const segs = p => String(p || '').split('/').filter(Boolean);
const validDocPath = p => { const s = segs(p); return s.length >= 2 && s.length % 2 === 0 && s.length <= 16 && s.every(x => /^[A-Za-z0-9_\-.~:@+]{1,200}$/.test(x) && x !== '.' && x !== '..'); };
function canRead(user, path) {
  const s = segs(path);
  if (s[0] === 'data' && s[1] === 'users') return s[2] === user.uid;
  if (s[0] === 'budgets') return user.admin;
  return true;
}
function canWrite(user, path) {
  const s = segs(path);
  if (s[0] === 'data') return s[1] === 'users' && s[2] === user.uid;
  if (s[0] === 'budgets' || s[0] === 'roles') return user.admin;
  if (s[0] === 'profiles') return s[1] === user.uid || user.admin;
  return true;
}
function deepMerge(a, b) {
  const out = Array.isArray(a) || typeof a !== 'object' || !a ? {} : { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k]) ? deepMerge(out[k], v) : v;
  return out;
}
async function nextSeq(env) { const r = await env.DB.prepare(`UPDATE meta SET v = v + 1 WHERE k = 'seq' RETURNING v`).first(); return r.v; }

async function apiSync(req, env, user) {
  const since = Math.max(0, parseInt(new URL(req.url).searchParams.get('since') || '0', 10) || 0);
  const q = since === 0
    ? env.DB.prepare('SELECT path, data, seq, deleted FROM docs WHERE deleted = 0 ORDER BY seq LIMIT 20000')
    : env.DB.prepare('SELECT path, data, seq, deleted FROM docs WHERE seq > ? ORDER BY seq LIMIT 5000').bind(since);
  const { results } = await q.all();
  const cur = await env.DB.prepare(`SELECT v FROM meta WHERE k = 'seq'`).first();
  let max = since;
  const docs = [];
  for (const r of results) { if (r.seq > max) max = r.seq; if (!canRead(user, r.path)) continue; docs.push({ p: r.path, d: r.deleted ? null : JSON.parse(r.data) }); }
  const more = results.length >= (since === 0 ? 20000 : 5000);
  return json({ seq: more ? max : Math.max(max, since === 0 ? cur.v : max), more, docs, full: since === 0 });
}
async function apiWrite(req, env, user, ctx) {
  const body = await req.json().catch(() => null);
  if (!body || !body.op || !validDocPath(body.path)) return err('invalid_argument', 'Chemin ou requête invalide');
  if (!canWrite(user, body.path)) return err('invalid_argument', 'Action non autorisée', 403);
  const path = body.path, now = Date.now();
  const prev = await env.DB.prepare('SELECT data, deleted FROM docs WHERE path = ?').bind(path).first();
  const before = prev && !prev.deleted ? JSON.parse(prev.data) : null;
  let after = null;
  if (body.op === 'set') { if (!body.data || typeof body.data !== 'object' || Array.isArray(body.data)) return err('invalid_argument', 'Document invalide'); after = body.data; }
  else if (body.op === 'update') { if (!before) return err('invalid_argument', 'Document introuvable'); after = deepMerge(before, body.data || {}); }
  else if (body.op !== 'delete') return err('invalid_argument', 'Opération inconnue');
  const txt = after ? JSON.stringify(after) : null;
  if (txt && txt.length > 900000) return err('invalid_argument', 'Document trop volumineux');
  const seq = await nextSeq(env);
  await env.DB.prepare(`INSERT INTO docs (path, data, seq, deleted, updated) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(path) DO UPDATE SET data = excluded.data, seq = excluded.seq, deleted = excluded.deleted, updated = excluded.updated`).bind(path, txt, seq, after ? 0 : 1, now).run();
  const s = segs(path);
  if (s.length === 2 && (s[0] === 'entries' || s[0] === 'events')) ctx.waitUntil(syncCalendar(env, s[0], s[1], after).catch(e => console.log('sync', e.message)));
  return json({ ok: true, seq, data: after });
}

/* ---------- automatic Google Calendar sync (app → each participant's agenda) ---------- */
async function gid(ref) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(ref))); return 'sphq' + [...h.slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join(''); }
function tzOff(env) { return env.TIMEZONE || 'Europe/Paris'; }
function eventBody(env, kind, d, base) {
  const tz = tzOff(env);
  if (kind === 'entries') {
    const allDay = !!d.allDay; const day = String(d.start || '').slice(0, 10); const endDay = String(d.end || d.start || '').slice(0, 10);
    const nextDay = dt => { const x = new Date(dt + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
    return { summary: d.title || 'Rendez-vous', description: [(d.desc || ''), d.link ? 'Visio : ' + d.link : '', base + '/#calendar'].filter(Boolean).join('\n\n'), location: d.location || '',
      start: allDay ? { date: day } : { dateTime: (d.start || '') + ':00', timeZone: tz }, end: allDay ? { date: nextDay(endDay) } : { dateTime: (d.end || d.start || '') + ':00', timeZone: tz },
      extendedProperties: { private: { sphq: '1' } }, reminders: d.reminder ? { useDefault: false, overrides: [{ method: 'popup', minutes: Math.min(40320, +d.reminder) }] } : { useDefault: true } };
  }
  const nextDay = dt => { const x = new Date(dt + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
  const timed = !!d.start && (!d.endDate || d.endDate === d.date);
  let endT = d.end || d.start; if (timed && endT <= d.start) endT = null;
  return { summary: '★ ' + (d.name || 'Événement'), description: [d.description || '', [d.venue, d.address].filter(Boolean).join(', '), base + '/#event-' + (d.__id || '')].filter(Boolean).join('\n\n'), location: [d.venue, d.address].filter(Boolean).join(', '),
    start: timed ? { dateTime: `${d.date}T${d.start}:00`, timeZone: tz } : { date: d.date }, end: timed ? (endT ? { dateTime: `${d.date}T${endT}:00`, timeZone: tz } : { dateTime: `${d.date}T23:59:00`, timeZone: tz }) : { date: nextDay(d.endDate || d.date) },
    extendedProperties: { private: { sphq: '1' } } };
}
async function syncCalendar(env, kind, id, d) {
  const ref = kind + '/' + id; const base = env.PUBLIC_URL ? env.PUBLIC_URL.replace(/\/$/, '') : '';
  let want = [];
  if (d) {
    if (kind === 'entries') want = [...new Set((d.participants || []).concat(d.createdBy ? [d.createdBy] : []))];
    else if (d.date && d.status !== 'cancelled') want = [...new Set(d.team || [])];
  }
  const { results: had } = await env.DB.prepare('SELECT uid, gid FROM gsync WHERE ref = ?').bind(ref).all();
  const eid = await gid(ref);
  for (const h of had) if (!want.includes(h.uid)) {
    await g(env, h.uid, `https://www.googleapis.com/calendar/v3/calendars/primary/events/${h.gid}`, { method: 'DELETE', raw: true }).catch(() => { });
    await env.DB.prepare('DELETE FROM gsync WHERE ref = ? AND uid = ?').bind(ref, h.uid).run();
  }
  if (!d) return;
  const prefs = {};
  for (const uid of want) {
    const p = await env.DB.prepare('SELECT data FROM docs WHERE path = ? AND deleted = 0').bind(`data/users/${uid}/prefs`).first();
    prefs[uid] = p ? JSON.parse(p.data) : {};
    if (prefs[uid].gcalSync === false) continue;
    const body = JSON.stringify(eventBody(env, kind, Object.assign({ __id: id }, d), base));
    try {
      await g(env, uid, `https://www.googleapis.com/calendar/v3/calendars/primary/events/${eid}`, { method: 'PUT', body });
    } catch (e) {
      if (e.gstatus === 404) { try { await g(env, uid, 'https://www.googleapis.com/calendar/v3/calendars/primary/events', { method: 'POST', body: JSON.stringify(Object.assign(JSON.parse(body), { id: eid })) }); } catch (e2) { if (e2.gstatus === 409) continue; throw e2; } }
      else if (e.code === 'needs_reauth') continue; else throw e;
    }
    await env.DB.prepare('INSERT OR REPLACE INTO gsync (ref, uid, gid) VALUES (?, ?, ?)').bind(ref, uid, eid).run();
  }
}

/* ---------- Gmail / Drive / Agenda for the page (same tool names as before) ---------- */
const hdr = (m, n) => ((m.payload && m.payload.headers) || []).find(x => x.name.toLowerCase() === n.toLowerCase())?.value || '';
const mime64 = s => '=?UTF-8?B?' + btoa(String.fromCharCode(...enc.encode(s))) + '?=';
async function tool(env, user, server, name, input) {
  input = input || {};
  const lim = Math.min(50, Math.max(1, +(input.pageSize || input.limit || 15)));
  if (server === 'Gmail' && name === 'search_threads') {
    const r = await g(env, user.uid, `https://gmail.googleapis.com/gmail/v1/users/me/threads?maxResults=${Math.min(lim, 15)}&q=${encodeURIComponent(input.query || '')}`);
    const threads = [];
    for (const t of (r.threads || []).slice(0, 15)) {
      const th = await g(env, user.uid, `https://gmail.googleapis.com/gmail/v1/users/me/threads/${t.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`).catch(() => null);
      const last = th && th.messages && th.messages[th.messages.length - 1];
      threads.push({ id: t.id, subject: last ? hdr(th.messages[0], 'Subject') : '', from: last ? hdr(last, 'From') : '', date: last ? +last.internalDate : '', snippet: (last && last.snippet) || t.snippet || '' });
    }
    return { threads };
  }
  if (server === 'Gmail' && name === 'create_draft') {
    const list = v => (Array.isArray(v) ? v : String(v || '').split(/[,;]/)).map(x => x.trim()).filter(Boolean);
    const lines = [`From: ${user.email}`, list(input.to).length ? `To: ${list(input.to).join(', ')}` : '', list(input.bcc).length ? `Bcc: ${list(input.bcc).join(', ')}` : '', `Subject: ${mime64(input.subject || '')}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', btoa(String.fromCharCode(...enc.encode(input.body || '')))].filter((l, i) => l !== '' || i > 3);
    const raw = b64uStr(lines.join('\r\n'));
    const r = await g(env, user.uid, 'https://gmail.googleapis.com/gmail/v1/users/me/drafts', { method: 'POST', body: JSON.stringify({ message: { raw } }) });
    return { id: r.id };
  }
  if (server === 'Google Drive' && (name === 'search_files' || name === 'list_recent_files')) {
    const q = String(input.query || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const filter = name === 'search_files' && q ? `(name contains '${q}' or fullText contains '${q}') and trashed = false` : 'trashed = false';
    const r = await g(env, user.uid, `https://www.googleapis.com/drive/v3/files?pageSize=${lim}&q=${encodeURIComponent(filter)}&orderBy=${name === 'search_files' && q ? '' : 'viewedByMeTime desc'}&fields=files(id,name,mimeType,webViewLink,modifiedTime)&supportsAllDrives=true&includeItemsFromAllDrives=true`.replace('&orderBy=&', '&'));
    return { files: r.files || [] };
  }
  if (server === 'Google Calendar' && name === 'list_events') {
    const u = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
    u.searchParams.set('singleEvents', 'true'); u.searchParams.set('orderBy', 'startTime'); u.searchParams.set('maxResults', '250');
    if (input.timeMin) u.searchParams.set('timeMin', input.timeMin); if (input.timeMax) u.searchParams.set('timeMax', input.timeMax);
    const r = await g(env, user.uid, u.toString());
    return { events: (r.items || []).filter(e => e.status !== 'cancelled' && !String(e.id).startsWith('sphq')) };
  }
  if (server === 'Google Calendar' && name === 'create_event') {
    const body = { summary: input.summary, description: input.description || '', location: input.location || '', start: input.start, end: input.end };
    const r = await g(env, user.uid, 'https://www.googleapis.com/calendar/v3/calendars/primary/events', { method: 'POST', body: JSON.stringify(body) });
    return { id: r.id, htmlLink: r.htmlLink };
  }
  throw gerr('not_in_manifest', 'Outil inconnu');
}

/* ---------- files: uploaded into the uploader's Google Drive, served to the team ---------- */
async function driveFolder(env, uid) {
  const u = await env.DB.prepare('SELECT folder FROM users WHERE uid = ?').bind(uid).first();
  if (u && u.folder) return u.folder;
  const f = await g(env, uid, 'https://www.googleapis.com/drive/v3/files?fields=id', { method: 'POST', body: JSON.stringify({ name: 'Steffy Party HQ', mimeType: 'application/vnd.google-apps.folder' }) });
  await env.DB.prepare('UPDATE users SET folder = ? WHERE uid = ?').bind(f.id, uid).run();
  return f.id;
}
async function apiUpload(req, env, user) {
  const form = await req.formData(); const file = form.get('file');
  if (!file || typeof file === 'string') return err('invalid_argument', 'Fichier manquant');
  if (file.size > 50 * 1024 * 1024) return err('invalid_argument', 'Fichier trop lourd (50 Mo max) : mettez-le sur Drive et ajoutez le lien');
  const folder = await driveFolder(env, user.uid);
  const boundary = 'sphq' + crypto.randomUUID();
  const meta = JSON.stringify({ name: file.name || 'fichier', parents: [folder] });
  const head = enc.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${file.type || 'application/octet-stream'}\r\n\r\n`);
  const tail = enc.encode(`\r\n--${boundary}--`);
  const body = new Blob([head, await file.arrayBuffer(), tail]);
  const r = await g(env, user.uid, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink,mimeType,size', { method: 'POST', body, headers: { 'content-type': `multipart/related; boundary=${boundary}` } });
  if (env.ALLOWED_DOMAIN) await g(env, user.uid, `https://www.googleapis.com/drive/v3/files/${r.id}/permissions?sendNotificationEmail=false`, { method: 'POST', body: JSON.stringify({ type: 'domain', role: 'reader', domain: env.ALLOWED_DOMAIN }) }).catch(() => { });
  await env.DB.prepare('INSERT OR REPLACE INTO files (id, owner, name, mime, size, created) VALUES (?, ?, ?, ?, ?, ?)').bind(r.id, user.uid, file.name || '', r.mimeType || file.type || '', file.size, Date.now()).run();
  return json({ id: r.id, url: '/_blob/' + r.id, sizeBytes: file.size, contentType: r.mimeType || file.type, webViewLink: r.webViewLink });
}
async function blob(req, env, id) {
  const f = await env.DB.prepare('SELECT owner, mime, name FROM files WHERE id = ?').bind(id).first();
  if (!f) return new Response('Introuvable', { status: 404 });
  const r = await g(env, f.owner, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, { raw: true }).catch(() => null);
  if (!r || !r.ok) return new Response('Fichier indisponible', { status: 404 });
  const inline = /^(image|video|audio)\//.test(f.mime) || f.mime === 'application/pdf';
  return new Response(r.body, { headers: { 'content-type': f.mime || 'application/octet-stream', 'cache-control': 'private, max-age=86400', 'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name || 'fichier')}` } });
}

/* ---------- weekly recap e-mail (cron, Monday morning) ---------- */
async function weeklyRecap(env) {
  await ensureSchema(env);
  const { results: users } = await env.DB.prepare('SELECT uid, email, name FROM users WHERE refresh IS NOT NULL').all();
  const all = async col => (await env.DB.prepare('SELECT path, data FROM docs WHERE deleted = 0 AND path LIKE ?').bind(col + '/%').all()).results.filter(r => segs(r.path).length === 2).map(r => Object.assign({ id: segs(r.path)[1] }, JSON.parse(r.data)));
  const [tasks, entries, events] = [await all('tasks'), await all('entries'), await all('events')];
  const now = new Date(); const d0 = now.toISOString().slice(0, 10); const d7 = new Date(+now + 7 * 864e5).toISOString().slice(0, 10); const d21 = new Date(+now + 21 * 864e5).toISOString().slice(0, 10);
  const base = env.PUBLIC_URL ? env.PUBLIC_URL.replace(/\/$/, '') : '';
  const fd = s => new Date(s.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  for (const u of users) {
    const pr = await env.DB.prepare('SELECT data FROM docs WHERE path = ? AND deleted = 0').bind(`data/users/${u.uid}/prefs`).first();
    if (pr && JSON.parse(pr.data).weekly === false) continue;
    const ptasks = (await env.DB.prepare('SELECT data FROM docs WHERE deleted = 0 AND path LIKE ?').bind(`data/users/${u.uid}/t%`).all()).results.map(r => JSON.parse(r.data));
    const mine = tasks.filter(t => (t.assignees || []).includes(u.uid)).concat(ptasks).filter(t => t.status !== 'done');
    const late = mine.filter(t => t.due && t.due < d0), week = mine.filter(t => t.due && t.due >= d0 && t.due <= d7);
    const ents = entries.filter(e => ((e.participants || []).includes(u.uid) || e.createdBy === u.uid) && String(e.start).slice(0, 10) >= d0 && String(e.start).slice(0, 10) <= d7).sort((a, b) => String(a.start).localeCompare(b.start));
    const evs = events.filter(e => (e.team || []).includes(u.uid) && e.date >= d0 && e.date <= d21 && e.status !== 'cancelled').sort((a, b) => a.date.localeCompare(b.date));
    if (!late.length && !week.length && !ents.length && !evs.length) continue;
    const li = arr => arr.map(x => `<li style="margin:4px 0">${x}</li>`).join('');
    const sec = (t, arr) => arr.length ? `<h3 style="font:700 15px Arial;margin:22px 0 6px;text-transform:uppercase;letter-spacing:.04em">${t}</h3><ul style="padding-left:18px;margin:0">${li(arr)}</ul>` : '';
    const html = `<div style="font:15px/1.5 Arial,sans-serif;color:#121110;max-width:560px">
      <div style="background:#e1251b;color:#fff;padding:18px 22px;font:700 20px Arial">Steffy Party HQ · ta semaine</div><div style="padding:6px 22px 22px">
      <p>Bonjour ${esc((u.name || '').split(' ')[0])},</p>
      ${sec('En retard', late.map(t => `<b style="color:#d0261c">${esc(t.title)}</b> — prévu le ${fd(t.due)}`))}
      ${sec('Tâches de la semaine', week.map(t => `${esc(t.title)} — ${fd(t.due)}`))}
      ${sec('Rendez-vous', ents.map(e => `${fd(e.start)}${e.allDay ? '' : ' à ' + String(e.start).slice(11, 16)} — ${esc(e.title)}`))}
      ${sec('Événements à venir', evs.map(e => `${fd(e.date)} — <b>${esc(e.name)}</b>${e.venue ? ' · ' + esc(e.venue) : ''}`))}
      <p style="margin-top:24px"><a href="${base}/" style="background:#121110;color:#fff;padding:10px 16px;border-radius:5px;text-decoration:none">Ouvrir Steffy Party HQ</a></p>
      <p style="color:#776f62;font-size:12px">Pour ne plus recevoir ce récap : Paramètres de l’app → Récap hebdomadaire.</p></div></div>`;
    const raw = b64uStr([`From: ${u.email}`, `To: ${u.email}`, `Subject: ${mime64('Ta semaine chez Steffy Party')}`, 'MIME-Version: 1.0', 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', btoa(String.fromCharCode(...enc.encode(html)))].join('\r\n'));
    await g(env, u.uid, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST', body: JSON.stringify({ raw }) }).catch(e => console.log('recap', u.email, e.message));
  }
}

/* ---------- router ---------- */
export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url); const p = url.pathname;
    try {
      if (p.startsWith('/auth/') || p.startsWith('/api/') || p.startsWith('/_blob/')) {
        if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.SESSION_SECRET) return page('Configuration incomplète', 'Il manque GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET ou SESSION_SECRET dans les variables du projet Cloudflare.');
        await ensureSchema(env);
      }
      if (p === '/auth/login') return authLogin(req, env, url.searchParams.get('consent') === '1');
      if (p === '/auth/callback') return authCallback(req, env);
      if (p === '/auth/logout') return new Response(null, { status: 302, headers: { location: '/auth/bye', 'set-cookie': cookie('hq_sid', '', 0) } });
      if (p === '/auth/bye') return page('À bientôt', 'Vous êtes déconnecté·e. <a href="/auth/login">Se reconnecter</a>');
      if (p.startsWith('/api/') || p.startsWith('/_blob/')) {
        const user = await currentUser(req, env);
        if (!user) return p.startsWith('/_blob/') ? new Response('Connexion requise', { status: 401 }) : err('unauthenticated', 'Connexion requise', 401);
        if (p.startsWith('/_blob/')) return blob(req, env, decodeURIComponent(p.slice(7)));
        if (req.method !== 'GET' && req.headers.get('x-hq') !== '1') return err('invalid_argument', 'Requête refusée', 403);
        if (p === '/api/me') { await env.DB.prepare('UPDATE users SET seen = ? WHERE uid = ?').bind(Date.now(), user.uid).run(); return json({ id: user.uid, email: user.email, name: user.name, avatar: user.picture, admin: user.admin, domain: env.ALLOWED_DOMAIN || '' }); }
        if (p === '/api/people') { const { results } = await env.DB.prepare('SELECT uid, name, picture, email FROM users').all(); return json({ people: results }); }
        if (p === '/api/sync') return apiSync(req, env, user);
        if (p === '/api/write' && req.method === 'POST') return apiWrite(req, env, user, ctx);
        if (p === '/api/upload' && req.method === 'POST') return apiUpload(req, env, user);
        if (p === '/api/tool' && req.method === 'POST') {
          const b = await req.json();
          try { return json({ payload: await tool(env, user, b.server, b.tool, b.input) }); }
          catch (e) { return err(e.code || 'tool_error', e.message, e.code === 'needs_reauth' ? 401 : 400); }
        }
        if (p === '/api/resync-calendar' && req.method === 'POST' && user.admin) {
          for (const kind of ['entries', 'events']) { const { results } = await env.DB.prepare('SELECT path, data FROM docs WHERE deleted = 0 AND path LIKE ?').bind(kind + '/%').all(); for (const r of results) if (segs(r.path).length === 2) ctx.waitUntil(syncCalendar(env, kind, segs(r.path)[1], JSON.parse(r.data)).catch(() => { })); }
          return json({ ok: true });
        }
        if (p === '/api/import' && req.method === 'POST' && user.admin) {
          const b = await req.json(); let n = 0;
          for (const d0 of (b.docs || [])) { if (!d0 || !validDocPath(d0.path) || !d0.data || /^(roles|profiles)\//.test(d0.path)) continue;
            const d = b.mapFrom ? JSON.parse(JSON.stringify(d0).split(b.mapFrom).join(user.uid)) : d0; const seq = await nextSeq(env); await env.DB.prepare('INSERT OR REPLACE INTO docs (path, data, seq, deleted, updated) VALUES (?, ?, ?, 0, ?)').bind(d.path, JSON.stringify(d.data), seq, Date.now()).run(); n++; }
          return json({ imported: n });
        }
        return err('not_found', 'Inconnu', 404);
      }
      return env.ASSETS.fetch(req);
    } catch (e) {
      console.log('error', e && e.stack || e);
      if (p.startsWith('/api/')) return err(e.code || 'unavailable', e.message || 'Erreur serveur', e.status && e.status < 600 ? e.status : 500);
      return page('Erreur', 'Une erreur est survenue. Réessayez dans un instant.');
    }
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(weeklyRecap(env)); }
};
