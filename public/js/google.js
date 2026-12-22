/* Steffy Party HQ — Google Drive & Gmail via les connecteurs claude.ai de chaque personne */
'use strict';
const GD = 'Google Drive', GM = 'Gmail';
const G = { mcp: null, ready: false, schemas: {}, status: {}, cache: {} };
async function gInit() {
  try { G.mcp = await claude.use('mcp'); } catch (e) { G.mcp = null; }
  G.ready = true;
  if (G.mcp) { try { const r = await G.mcp.listTools(); (r.servers || []).forEach(s => G.status[s.server] = s.authStatus || 'unknown'); } catch (e) { } }
  scheduleRender();
}
const gAvail = () => !!G.mcp;
const gHas = s => gAvail() && G.status[s] !== undefined;
function gErr(e, server) {
  const c = e && e.code;
  const m = {
    needs_reauth: window.HQ_STANDALONE ? `Accès Google expiré : déconnecte-toi (menu de ton avatar) puis reconnecte-toi.` : `Reconnectez ${server} dans claude.ai → Paramètres → Connecteurs.`,
    server_not_connected: `${server} n’est pas connecté à votre compte. Ajoutez-le dans claude.ai → Paramètres → Connecteurs.`,
    selection_required: `Choisissez quel compte ${server} utiliser dans la fenêtre de claude.ai.`,
    not_in_manifest: `Vous avez refusé l’accès à ${server} pour cette application.`,
    approval_required: `Il faut autoriser ${server} : recliquez et acceptez la demande de claude.ai.`,
    blocked_by_policy: `${server} n’est pas disponible pour votre compte.`,
    response_too_large: `Trop de résultats : précisez la recherche.`,
    held_export: (e && e.message) || `Les connexions Google ne sont pas disponibles ici.`,
    not_granted: `Les connexions Google ne sont pas disponibles ici.`, capability_disabled: `Les connexions Google ne sont pas disponibles ici.`
  }[c];
  return m || `${server} ne répond pas pour l’instant. Réessayez dans un moment.`;
}
async function gSchema(server, tool) {
  const k = server + '/' + tool; if (k in G.schemas) return G.schemas[k];
  try { const d = await G.mcp.describeTool(server, tool); G.schemas[k] = d && d.inputSchema && d.inputSchema.properties ? d.inputSchema : null; } catch (e) { return null; }
  return G.schemas[k];
}
const SYNS = { query: ['query', 'q', 'search', 'searchQuery', 'search_query', 'text', 'term'], to: ['to', 'recipients', 'to_recipients', 'toRecipients'], bcc: ['bcc', 'bcc_recipients', 'bccRecipients'], subject: ['subject', 'title'], body: ['body', 'text', 'content', 'message', 'plain_body', 'plainBody', 'body_text'], limit: ['pageSize', 'page_size', 'max_results', 'maxResults', 'limit', 'max'] };
function gInput(schema, wants) {
  if (!schema) { const o = {}; for (const [k, v] of Object.entries(wants)) { if (k === 'limit') continue; o[k] = (k === 'to' || k === 'bcc') ? v : v; } return o; }
  const props = schema.properties || {}; const out = {};
  for (const [k, v] of Object.entries(wants)) {
    const name = (SYNS[k] || [k]).find(n => n in props); if (!name) continue;
    const t = props[name].type; out[name] = (t === 'array' && !Array.isArray(v)) ? String(v).split(/[,;]\s*/).filter(Boolean) : (t === 'string' && Array.isArray(v)) ? v.join(', ') : (t === 'integer' || t === 'number') ? +v : v;
  }
  return out;
}
async function gCall(server, tool, wants) {
  if (!G.mcp) throw { code: 'not_granted' };
  let sc = await gSchema(server, tool);
  const run = () => G.mcp.callTool(server, tool, gInput(sc, wants));
  let r;
  try { r = await run(); }
  catch (e) { if (e && e.retryable && e.code === 'upstream_error') { await new Promise(x => setTimeout(x, (e.retryAfterMs || 1500))); r = await run(); } else throw e; }
  G.status[server] = 'connected';
  if (!sc) { delete G.schemas[server + '/' + tool]; }
  return r.payload !== undefined ? r.payload : r;
}
/* Generic readers for connector payloads */
function gWalk(p, test, out = [], depth = 0) {
  if (!p || depth > 6) return out;
  if (Array.isArray(p)) { p.forEach(x => gWalk(x, test, out, depth + 1)); return out; }
  if (typeof p === 'object') { if (test(p)) { out.push(p); return out; } Object.values(p).forEach(v => gWalk(v, test, out, depth + 1)); }
  return out;
}
const pick = (o, ks) => { for (const k of ks) if (o[k] != null && o[k] !== '') return o[k]; return ''; };
function gFiles(payload) {
  return gWalk(payload, o => o.id && (o.name || o.title) && (o.mimeType || o.mime_type || o.webViewLink || o.url || o.modifiedTime || o.kind)).map(o => {
    const url = safeUrl(pick(o, ['webViewLink', 'url', 'link', 'alternateLink', 'viewUrl', 'web_view_link'])) || 'https://drive.google.com/open?id=' + encodeURIComponent(o.id);
    return { id: String(o.id), name: String(o.name || o.title), mime: String(pick(o, ['mimeType', 'mime_type'])), url, modified: pick(o, ['modifiedTime', 'modified_time', 'modifiedDate', 'updated']) };
  });
}
const mimeLabel = m => /folder/.test(m) ? 'Dossier' : /document/.test(m) ? 'Doc' : /spreadsheet/.test(m) ? 'Sheet' : /presentation/.test(m) ? 'Slides' : /pdf/.test(m) ? 'PDF' : /image/.test(m) ? 'Image' : /video/.test(m) ? 'Vidéo' : 'Fichier';
function gThreads(payload) {
  return gWalk(payload, o => (o.id || o.threadId || o.thread_id) && (o.subject || o.snippet || o.messages)).map(o => {
    const m0 = Array.isArray(o.messages) && o.messages.length ? o.messages[o.messages.length - 1] : {};
    const id = String(o.threadId || o.thread_id || o.id);
    const subject = pick(o, ['subject']) || pick(m0, ['subject']) || '(sans objet)';
    const from = pick(o, ['from', 'sender', 'lastSender']) || pick(m0, ['from', 'sender']);
    const date = pick(o, ['date', 'lastMessageDate', 'internalDate', 'timestamp']) || pick(m0, ['date', 'internalDate']);
    const snippet = pick(o, ['snippet', 'preview']) || pick(m0, ['snippet', 'preview']);
    const fromS = typeof from === 'object' ? (from.name || from.email || '') : String(from || '');
    let d = ''; if (date) { const t = /^\d+$/.test(String(date)) ? new Date(+date) : new Date(date); if (!isNaN(t)) d = fmt(t, { day: 'numeric', month: 'short' }); }
    return { id, subject: String(subject), from: fromS.replace(/<.*>/, '').trim(), date: d, snippet: String(snippet || ''), url: 'https://mail.google.com/mail/u/0/#all/' + encodeURIComponent(id) };
  });
}

/* ---------- UI blocks ---------- */
const gNotice = server => !gAvail() ? `<div class="empty">Les connexions Google ne sont disponibles que dans claude.ai, pour les membres de l’équipe.</div>` : '';
function threadRows(ts) {
  return ts.length ? ts.slice(0, 12).map(t => `<a class="trow" href="${h(t.url)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit">${ic('mail')}<span class="tt"><b>${h(t.subject)}</b><div class="small muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${h(t.from)}${t.from && t.snippet ? ' — ' : ''}${h(t.snippet)}</div></span><span class="due">${h(t.date)}</span></a>`).join('') : '<div class="empty">Aucun mail trouvé.</div>';
}
/* Gmail panel: query string, cache key, render into element */
function gmailPanel(el, key, query, title) {
  const c = G.cache[key];
  el.innerHTML = `<div class="card"><div class="card-h"><h3>${h(title)}</h3><span class="row">${c && c.items ? `<span class="small faint">${h(c.at ? 'mis à jour ' + ago(c.at) : '')}</span>` : ''}<button class="btn sm" data-gload>${ic('mail')}${c && c.items ? 'Actualiser' : 'Afficher les mails'}</button></span></div>
   ${gNotice(GM) || (c && c.loading ? '<div class="empty"><div class="spin"></div>Recherche dans Gmail…</div>' : c && c.err ? `<div class="empty">${h(c.err)}</div>` : c && c.items ? threadRows(c.items) : `<div class="empty">Recherche dans <b>votre</b> boîte Gmail : <code>${h(query)}</code></div>`)}</div>`;
  const b = el.querySelector('[data-gload]'); if (b) b.onclick = () => gmailLoad(key, query);
}
async function gmailLoad(key, query) {
  G.cache[key] = { loading: true }; scheduleRender();
  try { const p = await gCall(GM, 'search_threads', { query, limit: 15 }); G.cache[key] = { items: gThreads(p), at: Date.now() }; }
  catch (e) { G.cache[key] = { err: gErr(e, GM) }; }
  scheduleRender();
}
/* Draft composer */
function gmailDraft(pre = {}) {
  if (!gAvail()) { toast('Gmail n’est disponible que dans claude.ai', 1); return; }
  modal({ title: 'Brouillon Gmail', wide: true, body: `<label class="f">À<input class="in" id="dTo" value="${h(pre.to || '')}" placeholder="adresse@exemple.com, autre@exemple.com"></label>
    ${pre.bcc ? `<label class="f">Cci (${pre.bcc.split(',').length} destinataires)<input class="in" id="dBcc" value="${h(pre.bcc)}"></label>` : ''}
    <label class="f">Objet<input class="in" id="dSub" value="${h(pre.subject || '')}"></label>
    <label class="f">Message<textarea class="in" id="dBody" style="min-height:200px">${h(pre.body || '')}</textarea></label>
    <p class="small muted" style="margin:0">Le brouillon est créé dans votre Gmail. Vous le relisez et l’envoyez depuis Gmail.</p>`,
    foot: `<button class="btn" data-c>Annuler</button><button class="btn pri" data-s>${ic('mail')}Créer le brouillon</button>`,
    onMount: (m, close) => {
      m.querySelector('[data-c]').onclick = close;
      m.querySelector('[data-s]').onclick = async () => {
        const g = s => (m.querySelector(s) || {}).value || ''; const to = g('#dTo').trim(), bcc = g('#dBcc').trim();
        if (!to && !bcc) { toast('Ajoutez au moins un destinataire', 1); return; }
        const btn = m.querySelector('[data-s]'); btn.disabled = true; btn.textContent = 'Création…';
        try {
          const sc = await gSchema(GM, 'create_draft'); const hasBcc = sc && Object.keys(sc.properties || {}).some(k => SYNS.bcc.includes(k));
          const wants = { to: to || (hasBcc ? '' : bcc), subject: g('#dSub'), body: g('#dBody') }; if (bcc && hasBcc) wants.bcc = bcc;
          if (bcc && !hasBcc && to) wants.to = to + ', ' + bcc;
          await gCall(GM, 'create_draft', wants);
          close(); modal({ title: 'Brouillon créé', body: `<p style="margin:0">Le brouillon est dans votre Gmail.${bcc && !hasBcc ? ' Les destinataires groupés sont en « À » : passez-les en Cci avant d’envoyer.' : ''}</p>`, foot: `<a class="btn pri" href="https://mail.google.com/mail/u/0/#drafts" target="_blank" rel="noopener">${ic('out')}Ouvrir mes brouillons</a>` });
        } catch (e) { btn.disabled = false; btn.textContent = 'Réessayer'; toast(gErr(e, GM), 1); }
      };
    } });
}
/* Drive picker → returns chosen files */
function drivePicker(title, onPick) {
  if (!gAvail()) { toast('Google Drive n’est disponible que dans claude.ai', 1); return; }
  let files = null, err = '', loading = false, sel = new Map();
  modal({ title, wide: true, body: `<div class="row"><input class="in" id="dvQ" placeholder="Rechercher dans votre Drive (nom de fichier, mot-clé)" style="flex:1"><button class="btn" id="dvGo">${ic('search')}Chercher</button></div><div class="card" id="dvRes" style="max-height:50vh;overflow:auto"></div>`,
    foot: `<span class="small muted left" id="dvN"></span><button class="btn" data-c>Annuler</button><button class="btn pri" data-s>Ajouter</button>`,
    onMount: (m, close) => {
      const draw = () => {
        m.querySelector('#dvRes').innerHTML = loading ? '<div class="empty"><div class="spin"></div>Lecture de votre Drive…</div>' : err ? `<div class="empty">${h(err)}</div>` : !files ? '' : files.length ? files.map(f => `<div class="trow" data-f="${h(f.id)}"><span class="chk ${sel.has(f.id) ? 'on' : ''}">${sel.has(f.id) ? ic('check') : ''}</span><span class="tt"><b>${h(f.name)}</b> <span class="faint small">${h(mimeLabel(f.mime))}</span></span><a class="btn sm ghost icon" href="${h(f.url)}" target="_blank" rel="noopener" data-stop aria-label="Ouvrir">${ic('out')}</a></div>`).join('') : '<div class="empty">Aucun fichier.</div>';
        $$('[data-f]', m).forEach(r => r.onclick = e => { if (e.target.closest('[data-stop]')) return; const f = files.find(x => x.id === r.dataset.f); sel.has(f.id) ? sel.delete(f.id) : sel.set(f.id, f); draw(); });
        m.querySelector('#dvN').textContent = sel.size ? sel.size + ' sélectionné(s)' : '';
      };
      const load = async q => { loading = true; err = ''; draw();
        try { const p = q ? await gCall(GD, 'search_files', { query: q, limit: 30 }) : await gCall(GD, 'list_recent_files', { limit: 30 }); files = gFiles(p); }
        catch (e) { err = gErr(e, GD); files = null; }
        loading = false; draw(); };
      m.querySelector('#dvGo').onclick = () => load(m.querySelector('#dvQ').value.trim());
      m.querySelector('#dvQ').onkeydown = e => { if (e.key === 'Enter') load(e.target.value.trim()); };
      m.querySelector('[data-c]').onclick = close;
      m.querySelector('[data-s]').onclick = () => { if (!sel.size) { toast('Choisissez au moins un fichier', 1); return; } onPick([...sel.values()]); close(); };
      load('');
    } });
}
/* Search palette: Drive + Gmail live results */
async function gSearchExtra(q) {
  const out = [];
  if (!gAvail() || q.length < 3) return out;
  const jobs = [];
  if (G.status[GD] === 'connected') jobs.push(gCall(GD, 'search_files', { query: q, limit: 6 }).then(p => gFiles(p).slice(0, 6).forEach(f => out.push({ g: 'Google Drive', t: f.name, s: mimeLabel(f.mime), i: 'file', url: f.url }))).catch(() => { }));
  if (G.status[GM] === 'connected') jobs.push(gCall(GM, 'search_threads', { query: q, limit: 6 }).then(p => gThreads(p).slice(0, 6).forEach(t => out.push({ g: 'Gmail', t: t.subject, s: t.from, i: 'mail', url: t.url }))).catch(() => { }));
  await Promise.all(jobs); return out;
}
/* Status block for settings */
function gStatusHtml() {
  if (window.HQ_STANDALONE) return `<p class="small" style="margin:0">${ic('check')} Gmail, Drive et Google Agenda sont reliés à ton compte Google <b>${h(S.me.email || '')}</b>. Les fichiers envoyés dans l’app sont rangés dans ton Drive, dossier « Steffy Party HQ ».</p>`;
  if (!gAvail()) return `<p class="small muted" style="margin:0">Connexions Google indisponibles dans cette vue.</p>`;
  const row = s => { const st = G.status[s]; const l = st === 'connected' ? ['Connecté', 't-sage'] : st === 'needs_reauth' ? ['À reconnecter', 't-clay'] : st === undefined ? ['Non connecté', 't-stone'] : ['Autorisé à la première utilisation', 't-ochre']; return `<div class="row between" style="padding:6px 0"><span class="row">${ic(s === GM ? 'mail' : s === GC ? 'cal' : 'file')}<b>${s}</b></span><span class="pill ${l[1]}">${l[0]}</span></div>`; };
  return row(GM) + row(GD) + row(GC) + `<p class="small muted" style="margin:6px 0 0">Chaque membre utilise son propre compte : connectez Gmail, Google Drive et Google Calendar (avec votre adresse Steffy Party) dans claude.ai → Paramètres → Connecteurs.</p>`;
}

/* ---------- Google Agenda (connecteur Google Calendar de chaque personne) ---------- */
const GC = 'Google Calendar';
Object.assign(SYNS, { timeMin: ['timeMin', 'time_min', 'startTime', 'start_time', 'start', 'from', 'after'], timeMax: ['timeMax', 'time_max', 'endTime', 'end_time', 'end', 'to', 'before'], calendarId: ['calendarId', 'calendar_id', 'calendar'], summary: ['summary', 'title', 'name'], description: ['description', 'details', 'notes'], location: ['location', 'where'] });
G.gcal = { on: store.get('gcal', false), ranges: {}, events: [], err: '', loading: false };
const gcalOn = () => gAvail() && G.gcal.on;
const isoLocal = d => { const o = -d.getTimezoneOffset(), s = o >= 0 ? '+' : '-', a = Math.abs(o); return ymd(d) + 'T' + hm(d) + ':00' + s + pad(Math.floor(a / 60)) + ':' + pad(a % 60); };
function gcalParse(payload) {
  return gWalk(payload, o => (o.id || o.eventId) && (o.summary || o.title) !== undefined && (o.start || o.startTime || o.start_time)).map(o => {
    const st = o.start || o.startTime || o.start_time, en = o.end || o.endTime || o.end_time;
    const val = v => typeof v === 'object' && v ? (v.dateTime || v.date_time || v.date) : v;
    const sv = val(st), ev = val(en); const allDay = typeof st === 'object' && st && !st.dateTime && !!st.date || /^\d{4}-\d{2}-\d{2}$/.test(String(sv));
    const s = allDay ? parseD(String(sv)) : new Date(sv); let e = ev ? (allDay ? parseD(String(ev)) : new Date(ev)) : new Date(+s + 3600e3);
    if (allDay && e > s) e = new Date(+e - 60000);
    return { id: String(o.id || o.eventId), title: String(o.summary || o.title || '(sans titre)'), s, e, allDay, location: String(o.location || ''), url: safeUrl(o.htmlLink || o.html_link || o.url || '') || 'https://calendar.google.com/calendar/r' };
  }).filter(x => x.s && !isNaN(x.s));
}
async function gcalEnsure(from, to) {
  if (!gcalOn()) return;
  const k = ymd(from) + '_' + ymd(to); if (G.gcal.ranges[k]) return; G.gcal.ranges[k] = 'loading';
  try {
    const p = await gCall(GC, 'list_events', { calendarId: 'primary', timeMin: isoLocal(from), timeMax: isoLocal(to), limit: 250 });
    const got = gcalParse(p); const ids = new Set(got.map(x => x.id + x.s));
    G.gcal.events = G.gcal.events.filter(x => !ids.has(x.id + x.s) && (x.e < from || x.s > to)).concat(got);
    G.gcal.ranges[k] = 'ok'; G.gcal.err = '';
  } catch (e) { G.gcal.ranges[k] = 'err'; G.gcal.err = gErr(e, GC); toast(G.gcal.err, 1); }
  scheduleRender();
}
function gcalItems(from, to) {
  if (!gcalOn()) return [];
  return G.gcal.events.filter(x => x.e >= from && x.s <= to).map(x => ({ kind: 'gcal', id: x.id, title: x.title, s: x.s, e: x.e, allDay: x.allDay, cls: 't-stone', ref: x }));
}
function gcalToggle() { G.gcal.on = !G.gcal.on; store.set('gcal', G.gcal.on); if (!G.gcal.on) { G.gcal.events = []; G.gcal.ranges = {}; } scheduleRender(); }
function openGcal(x) {
  modal({ title: 'Google Agenda', body: `<h3>${h(x.title)}</h3><p class="muted" style="margin:0">${h(x.allDay ? fDay(x.s) : cap(fmt(x.s, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })) + ' – ' + hm(x.e))}${x.location ? '<br>' + h(x.location) : ''}</p>`, foot: `<a class="btn pri" href="${h(x.url)}" target="_blank" rel="noopener">${ic('out')}Ouvrir dans Google Agenda</a>` });
}
/* Lien universel « Ajouter à Google Agenda » (marche pour tout le monde, sans connecteur) */
function gcalTemplateUrl({ title, s, e, allDay, details, location }) {
  const z = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const dates = allDay ? ymd(s).replace(/-/g, '') + '/' + ymd(addDays(e || s, 1)).replace(/-/g, '') : z(s) + '/' + z(e || new Date(+s + 3600e3));
  const q = new URLSearchParams({ action: 'TEMPLATE', text: title || '', dates, details: details || '', location: location || '' });
  return 'https://calendar.google.com/calendar/render?' + q.toString();
}
/* Création directe via le connecteur */
async function gcalCreate({ title, s, e, allDay, details, location }) {
  const sc = await gSchema(GC, 'create_event'); const props = (sc && sc.properties) || {};
  const input = gInput(sc, { calendarId: 'primary', summary: title, description: details || '', location: location || '' });
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const setT = (keys, d) => { const k = keys.find(n => n in props) || (sc ? null : keys[0]); if (!k) return; const t = props[k] && props[k].type;
    input[k] = (t === 'object' || (!sc)) ? (allDay ? { date: ymd(d) } : { dateTime: isoLocal(d), timeZone: tz }) : (allDay ? ymd(d) : isoLocal(d)); };
  setT(['start', 'startTime', 'start_time'], s); setT(['end', 'endTime', 'end_time'], allDay ? addDays(e || s, 1) : (e || new Date(+s + 3600e3)));
  if ('timeZone' in props || 'time_zone' in props) input['timeZone' in props ? 'timeZone' : 'time_zone'] = tz;
  return G.mcp.callTool(GC, 'create_event', input);
}
async function addToGcal(ev, btn) {
  if (!gAvail()) return false;
  if (btn) { btn.disabled = true; btn.textContent = 'Ajout…'; }
  try { await gcalCreate(ev); toast('Ajouté à ton Google Agenda'); G.gcal.ranges = {}; scheduleRender(); return true; }
  catch (e) { toast(gErr(e, GC), 1); return false; }
  finally { if (btn) { btn.disabled = false; btn.textContent = 'Ajouter à mon Google Agenda'; } }
}
