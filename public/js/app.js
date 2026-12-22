/* Steffy Party HQ — démarrage, abonnements temps réel, navigation, coquille, notifications, recherche, équipe */
'use strict';

const NAV = [['home', 'Accueil', 'home'], ['calendar', 'Calendrier', 'cal'], ['events', 'Événements', 'star'], ['tasks', 'Tâches', 'tasks'], ['messages', 'Messages', 'chat'], ['contacts', 'Contacts', 'book'], ['team', 'Équipe', 'users']];
let route = { name: 'home', id: null };
let drawerFn = null;
let thrPrev = new Set(), thrNow = new Set();

function parseHash() {
  const raw = (location.hash || '').slice(1) || 'home';
  const m = raw.match(/^(event|chat|contact|member)-([A-Za-z0-9]+)$/);
  if (m) return { name: { event: 'event', chat: 'messages', contact: 'contacts', member: 'team' }[m[1]], id: m[2] };
  return { name: VIEWS[raw] ? raw : 'home', id: null };
}
function go(h) { if (location.hash.slice(1) === h) { route = parseHash(); renderAll(); } else location.hash = h; closeSide(); }
window.addEventListener('hashchange', () => { const prev = route.name; route = parseHash(); if (prev !== route.name || route.name === 'event') $('#view').scrollTop = 0; if (route.name === 'event' && prev !== 'event') S.ui.etab = 'overview'; renderAll(); });

/* ---------- boot ---------- */
async function boot() {
  $('#view').innerHTML = `<div class="loading"><div><div class="spin"></div>Connexion à l'espace de travail…</div></div>`;
  if (!window.claude || !window.claude.use) { noDb(); return; }
  const slow = setTimeout(() => { $('#view').innerHTML = `<div class="loading"><div><div class="spin"></div>Connexion plus longue que prévu…<br><span class="small">Vérifiez que vous êtes connecté·e à claude.ai.</span></div></div>`; }, 10000);
  const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
  clearTimeout(slow);
  if (!db) { noDb(); return; }
  S.db = db; S.user = user;
  claude.use('assets').then(a => { S.assets = a; }).catch(() => { });
  claude.use('downloads').then(d => { S.downloads = d; }).catch(() => { });
  claude.use('desktop').then(deskInit).catch(() => { });
  if (user) {
    const me = await user.me();
    S.me = { id: me.id, name: me.name, avatar: me.avatarUrl, color: me.color, email: me.email }; S.isOwner = me.isOwner; S.canEdit = me.canEdit;
    const cw = await user.can('data.write'); S.canWrite = cw !== false;
  }
  if (!S.me.id) { noDb('id'); return; }
  subscribe(); gInit();
  route = parseHash();
  renderAll();
  setInterval(tickReminders, 60000); setTimeout(tickReminders, 4000);
}
function noDb(why) {
  $('#view').innerHTML = `<div class="loading"><div style="max-width:420px"><h2 style="margin-bottom:8px">${h(APP_NAME)}</h2><p class="muted">${why === 'id' ? "Votre compte n'a pas d'identité sur cet espace. Demandez à l'administratrice de vous inviter." : "L'espace de travail a besoin de votre connexion claude.ai pour charger les données de l'équipe. Ouvrez ce lien depuis claude.ai."}</p></div></div>`;
}
function sub(key, ref, map) {
  const t = setTimeout(() => { if (!S.loaded[key]) { S.online = false; renderStatus(); } }, 10000);
  ref.onSnapshot(snap => {
    if (!snap.metadata.fromCache) { clearTimeout(t); S.loaded[key] = true; S.online = true; }
    map(snap); scheduleRender();
  }, err => { clearTimeout(t); S.loaded[key] = true; if (err && err.code === 'revoked') S.online = false; scheduleRender(); });
}
const rows = snap => snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
function subscribe() {
  const db = S.db, me = S.me.id;
  sub('events', db.collection('events'), s => { S.events = rows(s); });
  sub('tasks', db.collection('tasks'), s => { S.tasks = rows(s); });
  sub('entries', db.collection('entries'), s => { S.entries = rows(s); });
  sub('contacts', db.collection('contacts'), s => { S.contacts = rows(s); });
  sub('lists', db.collection('lists'), s => { S.lists = rows(s); });
  sub('channels', db.collection('channels'), s => { S.channels = rows(s); });
  sub('roles', db.collection('roles'), s => { S.roles = {}; s.docs.forEach(d => S.roles[d.id] = d.data()); if (!s.metadata.fromCache && S.canEdit && !S.roles[me]) put('roles/' + me, { role: 'admin', at: Date.now() }).catch(() => { }); });
  sub('profiles', db.collection('profiles'), s => {
    S.profiles = {}; s.docs.forEach(d => S.profiles[d.id] = d.data());
    Object.keys(S.profiles).forEach(queueNames);
    if (!s.metadata.fromCache && !S.profiles[me]) put('profiles/' + me, { joined: Date.now(), title: '' }).catch(() => { });
  });
  sub('notifs', db.collection('notifs').where('to', '==', me).orderBy('at', 'desc').limit(100), s => { S.notifs = rows(s); });
  sub('mine', db.collection('data/users/' + me), s => {
    S.ptasks = []; s.docs.forEach(d => { const v = d.data(); if (d.id === 'prefs') S.prefs = v; else if (d.id === 'reads') S.reads = v; else if (v.kind === 'task') S.ptasks.push(Object.assign({ id: d.id, _p: true }, v)); });
  });
  if (S.canEdit) sub('budgets', db.collection('budgets'), s => { S.budgets = {}; s.docs.forEach(d => S.budgets[d.id] = d.data()); });
}

/* ---------- shell ---------- */
function unreadChannels() { return visChannels().filter(c => c.lastAt && c.lastUid !== S.me.id && c.lastAt > (S.reads[c.id] || 0)).length; }
function notifCount() { return S.notifs.filter(n => !n.read && prefOn(n.kind)).length + reminders().filter(r => r.urgent).length; }
const prefOn = k => S.prefs[{ assign: 'assign', mention: 'mention', dm: 'dm', invite: 'meeting', comment: 'assign' }[k] || k] !== false;
function renderShell() {
  const un = unreadChannels(), nc = notifCount();
  const on = k => route.name === k || (k === 'events' && route.name === 'event');
  $('#side').innerHTML = `<a class="logo" href="#home" data-go="home"><img src="logo.svg" alt="Steffy's Party"><em>HQ</em></a>
   <nav class="topnav">${NAV.map(([k, l]) => `<button class="nav ${on(k) ? 'on' : ''}" data-go="${k}">${l}${k === 'messages' && un ? `<span class="badge">${un}</span>` : ''}</button>`).join('')}</nav>
   <div class="hacts"><button class="btn ghost icon" id="searchBtn" aria-label="Rechercher (⌘K)" title="Rechercher (⌘K)">${ic('search')}</button>
   <button class="btn ghost icon" id="bellBtn" aria-label="Notifications" style="position:relative">${ic('bell')}${nc ? `<span class="badge" style="position:absolute;top:0;right:-2px">${nc}</span>` : ''}</button>
   <button class="btn pri" id="newBtn">${ic('plus')}<span class="hide-s">Nouveau</span></button>
   <button class="mebtn" id="meBtn" aria-label="Mon compte">${avatar(S.me.id)}</button>
   <button class="btn ghost icon mobonly" id="sideBtn" aria-label="Menu">${ic('menu')}</button></div>`;
  $('#tabbar').innerHTML = [['home', 'Accueil', 'home'], ['calendar', 'Agenda', 'cal'], ['events', 'Events', 'star'], ['tasks', 'Tâches', 'tasks'], ['messages', 'Messages', 'chat']].map(([k, l, i]) => `<button class="${on(k) ? 'on' : ''}" data-go="${k}">${ic(i)}${l}${k === 'messages' && un ? `<span class="badge">${un}</span>` : ''}</button>`).join('');
  renderStatus();
  document.title = (un + nc ? `(${un + nc}) ` : '') + APP_NAME;
}
function renderStatus() {
  $('#status').innerHTML = `<span class="dot ${S.online ? '' : 'off'}"></span>${S.online ? 'Synchronisé en temps réel avec l’équipe' : 'Connexion lente — les données affichées peuvent être anciennes'}<span style="margin-left:auto">${members().length} membre${members().length > 1 ? 's' : ''}</span>`;
  $('#banner').innerHTML = S.canWrite ? '' : `<div class="banner">Accès en lecture seule : demandez un accès Contributeur pour modifier.</div>`;
}
function renderAll() {
  if (!S.db) return;
  renderShell();
  const v = VIEWS[route.name] || VIEWS.home;
  thrPrev = thrNow; thrNow = new Set();
  keep($('#view'), () => v(route.id, $('#view')));
  if (drawerFn) { const b = $('#drawer .drawer-b'); if (b) keep($('#drawer .drawer'), () => drawerFn()); }
}
function closeSide() { }
document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); go(g.dataset.go); return; }
  if (e.target.closest('#searchBtn')) openSearch();
  else if (e.target.closest('#newBtn')) quickNew(e.target.closest('#newBtn'));
  else if (e.target.closest('#bellBtn')) openNotifs();
  else if (e.target.closest('#meBtn')) menu(e.target.closest('#meBtn'), [{ html: `<span><b>${h(S.me.name || 'Moi')}</b><br><span class="small faint">${h(LBL.role[myRole()])}</span></span>` }, '-', { label: 'Paramètres & notifications', icon: 'settings', fn: openSettings }, { label: 'Mon profil', icon: 'users', fn: () => openMember(S.me.id) }].concat(window.HQ_STANDALONE ? ['-', { label: 'Se déconnecter', icon: 'out', fn: () => hqLogout() }] : []).concat(S.dstate === 'available' ? ['-', { label: 'Installer l’app sur mon ordi', icon: 'download', fn: deskInstall }] : S.dstate === 'installed' && S.desktop.install.open ? ['-', { label: 'Ouvrir l’app de bureau', icon: 'out', fn: () => S.desktop.install.open().catch(() => { }) }] : []), { right: true });
  else if (e.target.closest('#sideBtn')) menu(e.target.closest('#sideBtn'), NAV.map(([k, l, i]) => ({ label: l, icon: i, on: route.name === k, fn: () => go(k) })), { right: true });
});
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
  if (e.key === 'Escape') { if (menuEl) closeMenu(); else if (openModals.length) openModals[openModals.length - 1]._close(); else if (drawerFn) closeDrawer(); }
});


function quickNew(btn) {
  menu(btn, [
    { label: 'Nouvel événement', icon: 'star', fn: () => isMgr() ? openEventForm() : toast('Réservé aux managers et administrateurs', 1) },
    { label: 'Nouvelle tâche', icon: 'tasks', fn: () => newTask({}) },
    { label: 'Planifier une réunion', icon: 'cal', fn: () => openEntry(null, { type: 'meeting' }) },
    { label: 'Nouveau contact', icon: 'book', fn: () => openContactForm() },
    { label: 'Envoyer un message', icon: 'chat', fn: () => newDM() }
  ], { right: true });
}

/* ---------- drawer ---------- */
function openDrawer(fn, head) {
  closeDrawer(true); drawerFn = fn;
  $('#drawer').innerHTML = `<div class="drawer-ov"></div><aside class="drawer" role="dialog" aria-modal="true"><div class="drawer-h">${head || ''}<span style="flex:1"></span><button class="btn ghost icon" data-close aria-label="Fermer">${ic('x')}</button></div><div class="drawer-b"></div></aside>`;
  $('#drawer .drawer-ov').onclick = () => closeDrawer(); $('#drawer [data-close]').onclick = () => closeDrawer();
  fn();
}
function closeDrawer(silent) { drawerFn = null; $('#drawer').innerHTML = ''; }
const drawerBody = () => $('#drawer .drawer-b');

/* ---------- reminders & notifications ---------- */
function reminders() {
  const now = Date.now(), out = [], lead = (S.prefs.lead || 24) * 3600e3;
  if (S.prefs.meeting !== false) for (const en of S.entries) {
    if (!en.reminder || !((en.participants || []).includes(S.me.id) || en.createdBy === S.me.id)) continue;
    const s = parseD(en.start); if (!s) continue;
    if (now >= +s - en.reminder * 60000 && now < +s) out.push({ key: 'e' + en.id + en.start, urgent: true, icon: 'cal', text: `${en.title} — ${fmt(s, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`, sub: 'Rendez-vous à venir', open: () => openEntry(en) });
  }
  if (S.prefs.deadline !== false) for (const t of allTasks()) {
    if (t.status === 'done' || !t.due || !((t.assignees || []).includes(S.me.id) || t._p)) continue;
    const d = parseD(t.due); const end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59);
    if (t.due < today()) out.push({ key: 'o' + t.id, urgent: true, icon: 'clock', text: t.title, sub: 'En retard depuis le ' + fShort(t.due), late: true, open: () => openTask(t) });
    else if (+end - now <= lead) out.push({ key: 't' + t.id + t.due, urgent: true, icon: 'clock', text: t.title, sub: 'Échéance ' + (t.due === today() ? "aujourd'hui" : fShort(t.due)), open: () => openTask(t) });
  }
  return out;
}
const seenRem = new Set();
function tickReminders() { for (const r of reminders()) if (!seenRem.has(r.key)) { seenRem.add(r.key); if (!r.late) { toast('Rappel : ' + r.text); deskNotify('Rappel : ' + r.text); } } scheduleRender(); }
let notifOpen = false;
function openNotifs() {
  notifOpen = true;
  openDrawer(function draw() {
    const rem = reminders(); const ns = S.notifs.filter(n => prefOn(n.kind));
    drawerBody().innerHTML = `<div><div class="sect-t">Rappels</div>${rem.length ? rem.map((r, i) => `<div class="notif" data-r="${i}">${ic(r.icon)}<div><div style="font-weight:550">${h(r.text)}</div><div class="when" style="${r.late ? 'color:var(--clay)' : ''}">${h(r.sub)}</div></div></div>`).join('') : '<div class="empty">Aucun rappel en cours.</div>'}</div>
      <div><div class="sect-t">Notifications <span class="row"><button class="btn sm ghost" id="nAll">Tout marquer lu</button><button class="btn sm ghost" id="nClr">Effacer</button></span></div>
      ${ns.length ? ns.map(n => `<div class="notif ${n.read ? '' : 'unread'}" data-n="${h(n.id)}">${avatar(n.from)}<div><div><b>${h(pname(n.from))}</b> ${h(n.text)}</div><div class="when">${h(ago(n.at))}</div></div></div>`).join('') : '<div class="empty">Rien de nouveau.</div>'}</div>`;
    $$('[data-r]', drawerBody()).forEach(el => el.onclick = () => { const r = rem[+el.dataset.r]; closeDrawer(); r.open(); });
    $$('[data-n]', drawerBody()).forEach(el => el.onclick = () => { const n = S.notifs.find(x => x.id === el.dataset.n); if (!n) return; if (!n.read) patch('notifs/' + n.id, { read: true }).catch(() => { }); closeDrawer(); if (n.route) { if (n.route.startsWith('task:')) { const t = allTasks().find(x => x.id === n.route.slice(5)); t ? openTask(t) : toast('Tâche introuvable', 1); } else if (n.route.startsWith('entry:')) { const en = S.entries.find(x => x.id === n.route.slice(6)); en && openEntry(en); } else go(n.route); } });
    $('#nAll').onclick = () => S.notifs.filter(n => !n.read).forEach(n => patch('notifs/' + n.id, { read: true }).catch(() => { }));
    $('#nClr').onclick = async () => { if (await confirmBox('Effacer toutes vos notifications ?', 'Effacer')) S.notifs.forEach(n => del('notifs/' + n.id).catch(() => { })); };
  }, `${ic('bell')}<h3>Notifications</h3>`);
}

/* ---------- settings ---------- */
function openSettings() {
  const p = Object.assign({ assign: true, mention: true, dm: true, deadline: true, meeting: true, weekly: true, gcalSync: true, lead: 24 }, S.prefs);
  const prof = S.profiles[S.me.id] || {};
  const tg = (k, l, d) => `<label class="row" style="justify-content:space-between;padding:6px 0"><span><b style="font-weight:550">${l}</b><br><span class="small muted">${d}</span></span><input type="checkbox" data-p="${k}" ${p[k] !== false ? 'checked' : ''} style="width:18px;height:18px"></label>`;
  modal({ title: 'Paramètres', body: `<label class="f">Mon poste dans l’agence<input class="in" id="sTitle" value="${h(prof.title || '')}" placeholder="ex. Cheffe de projet événementiel"></label>
    <div><div class="sect-t">Notifications dans l’application</div>${tg('assign', 'Tâches assignées', 'Quand on vous assigne une tâche ou commente la vôtre')}${tg('mention', 'Mentions', 'Quand on vous mentionne avec @ dans une discussion')}${tg('dm', 'Messages directs', 'Nouveaux messages privés')}${tg('meeting', 'Rendez-vous et invitations', 'Invitations et rappels avant vos réunions')}${tg('deadline', 'Échéances', 'Rappels avant les dates limites et tâches en retard')}</div>${window.HQ_STANDALONE ? `<div><div class="sect-t">Google</div>${tg('weekly', 'Récap hebdomadaire par mail', 'Chaque lundi matin : tâches, rendez-vous et événements de la semaine')}${tg('gcalSync', 'Synchroniser mon Google Agenda', 'Les rendez-vous et événements où je participe apparaissent dans mon Google Agenda')}</div>` : ''}
    <label class="f">Prévenir des échéances<select class="in" id="sLead">${[[4, '4 heures avant'], [24, '1 jour avant'], [48, '2 jours avant'], [72, '3 jours avant'], [168, '1 semaine avant']].map(([v, l]) => `<option value="${v}" ${+p.lead === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <div><div class="sect-t">Gmail, Drive & Google Agenda</div>${gStatusHtml()}</div>
    <div><div class="sect-t">App sur l’ordinateur</div>${deskHtml()}</div>
    ${window.HQ_STANDALONE && S.canEdit ? `<div><div class="sect-t">Reprendre les données de l’ancienne version</div><div class="row"><button class="btn sm" data-imp>${ic('upload')}Importer le fichier d’export (.json)</button></div></div>` : ''}
    <p class="small muted" style="margin:0">Votre rôle : <b>${h(LBL.role[myRole()])}</b>. Seules les administratrices modifient les rôles.</p>`,
    foot: `<button class="btn" data-c>Annuler</button><button class="btn pri" data-s>Enregistrer</button>`,
    onMount: (m, close) => {
      m.querySelector('[data-c]').onclick = close;
      const im = m.querySelector('[data-imp]'); im && (im.onclick = async () => { const [f] = await pickFile(false, '.json,application/json'); if (!f) return; try { const j = JSON.parse(await f.text()); const r = await fetch('/api/import', { method: 'POST', headers: { 'x-hq': '1', 'content-type': 'application/json' }, body: JSON.stringify(j) }); const o = await r.json(); if (!r.ok) throw o; toast(o.imported + ' éléments importés'); window.hqRefresh && hqRefresh(); } catch (e) { toast('Import impossible : fichier invalide', 1); } });
      const di = m.querySelector('[data-dinst]'); di && (di.onclick = () => { close(); deskInstall(); });
      const dn = m.querySelector('[data-dnotif]'); dn && (dn.onclick = async () => { try { const r = await S.desktop.permissions.request(['notifications']); toast(r.notifications === 'granted' ? 'Notifications activées' : 'Notifications non autorisées', r.notifications !== 'granted'); } catch (e) { toast('Impossible d’activer les notifications ici', 1); } });
      m.querySelector('[data-s]').onclick = async () => {
        const np = { lead: +m.querySelector('#sLead').value }; $$('[data-p]', m).forEach(c => np[c.dataset.p] = c.checked);
        try { await put(`data/users/${S.me.id}/prefs`, np); const t = m.querySelector('#sTitle').value.trim(); if (t !== (prof.title || '')) await patch('profiles/' + S.me.id, { title: t }); toast('Paramètres enregistrés'); close(); } catch (e) { }
      };
    } });
}

/* ---------- global search ---------- */
let msgCache = null, msgCacheAt = 0;
async function loadAllMsgs() {
  if (msgCache && Date.now() - msgCacheAt < 60000) return msgCache;
  const out = [];
  await Promise.all(visChannels().map(async c => { try { const s = await S.db.collection(`channels/${c.id}/msgs`).orderBy('at', 'desc').limit(400).get(); s.docs.forEach(d => out.push(Object.assign({ id: d.id, cid: c.id }, d.data()))); } catch (e) { } }));
  msgCache = out; msgCacheAt = Date.now(); return out;
}
function openSearch(initial = '') {
  if ($('.pal')) return;
  const ov = document.createElement('div'); ov.className = 'ov'; ov.style.paddingTop = '10vh';
  ov.innerHTML = `<div class="pal" role="dialog" aria-label="Recherche"><input placeholder="Rechercher événements, tâches, contacts, messages, documents…" value="${h(initial)}"><div class="res"></div></div>`;
  document.body.appendChild(ov); const inp = ov.querySelector('input'), res = ov.querySelector('.res'); inp.focus();
  const close = () => { ov.remove(); openModals = openModals.filter(x => x !== ov); }; ov._close = close; openModals.push(ov);
  ov.addEventListener('mousedown', e => { if (e.target === ov) close(); });
  let hits = [], hl = 0, msgs = null, gx = [], gq = '';
  const gRun = debounce(async q => { const r = await gSearchExtra(q); if (norm(inp.value) === q) { gx = r; gq = q; run(true); } }, 450);
  loadAllMsgs().then(m => { msgs = m; run(); });
  function run(fromG) {
    const q = norm(inp.value); hits = [];
    if (!fromG && q !== gq) { gx = []; if (q.length >= 3) gRun(q); }
    if (!q) { res.innerHTML = '<div class="empty">Tapez pour chercher partout. Astuce : ⌘K / Ctrl+K depuis n’importe quelle page.</div>'; return; }
    const m = (...f) => f.some(x => norm(x).includes(q));
    const G = (g, arr) => arr.slice(0, 6).forEach(x => hits.push(Object.assign({ g }, x)));
    G('Événements', visEvents().filter(e => m(e.name, e.venue, e.address, e.category, e.clientName, e.description)).map(e => ({ t: e.name, s: [fDate(e.date), e.venue].filter(Boolean).join(' · '), i: 'star', fn: () => go('event-' + e.id) })));
    G('Tâches', allTasks().filter(t => m(t.title, t.desc)).map(t => ({ t: t.title, s: (LBL.tstatus[t.status] || [''])[0] + (t.due ? ' · ' + fShort(t.due) : ''), i: 'tasks', fn: () => openTask(t) })));
    G('Équipe', members().filter(u => m(pname(u), (S.profiles[u] || {}).title)).map(u => ({ t: pname(u), s: LBL.role[roleOf(u)], av: u, fn: () => openMember(u) })));
    for (const cat of ['client', 'supplier', 'pr']) G(LBL.ccat[cat], S.contacts.filter(c => c.cat === cat && m(c.name, c.company, c.city, c.sub, c.email, (c.tags || []).join(' '), c.notes)).map(c => ({ t: c.name, s: [c.company, c.sub, c.city].filter(Boolean).join(' · '), i: 'book', fn: () => openContact(c.id) })));
    G('Calendrier', S.entries.filter(en => m(en.title, en.location, en.desc)).map(en => ({ t: en.title, s: fDate(en.start), i: 'cal', fn: () => openEntry(en) })));
    const docs = [];
    visEvents().forEach(e => (e.docs || []).forEach(d => docs.push({ d, src: e.name, fn: () => { S.ui.etab = 'docs'; go('event-' + e.id); } })));
    allTasks().forEach(t => (t.files || []).forEach(d => docs.push({ d, src: t.title, fn: () => openTask(t) })));
    (msgs || []).forEach(x => (x.files || []).forEach(d => docs.push({ d, src: 'Messages', fn: () => go('chat-' + x.cid) })));
    G('Documents', docs.filter(x => m(x.d.name, x.d.url)).map(x => ({ t: x.d.name || x.d.url, s: x.src, i: 'file', fn: x.fn })));
    if (msgs) G('Messages', msgs.filter(x => m(msgText(x.text))).sort((a, b) => b.at - a.at).map(x => { const c = S.channels.find(c => c.id === x.cid); return { t: msgText(x.text).slice(0, 90), s: chName(c) + ' · ' + ago(x.at), av: x.uid, fn: () => { S.ui.jump = x.id; go('chat-' + x.cid); } }; }));
    if (q === gq) gx.forEach(x => hits.push(x));
    if (!fromG) hl = 0; draw();
  }
  function draw() {
    if (!hits.length) { res.innerHTML = `<div class="empty">Aucun résultat${msgs ? '' : ' (messages en cours de chargement…)'}.</div>`; return; }
    let g = ''; res.innerHTML = hits.map((x, i) => { const head = x.g !== g ? `<div class="grp">${h(x.g)}</div>` : ''; g = x.g; const inner = `${x.av ? avatar(x.av) : ic(x.i)}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${h(x.t)}</span><span class="s">${h(x.s || '')}</span>`; return head + (x.url ? `<a class="hit ${i === hl ? 'hl' : ''}" data-i="${i}" href="${h(x.url)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit">${inner}${ic('out')}</a>` : `<div class="hit ${i === hl ? 'hl' : ''}" data-i="${i}">${inner}</div>`); }).join('');
    $$('.hit', res).forEach(el => el.onclick = () => { const x = hits[+el.dataset.i]; close(); x.fn && x.fn(); });
    const cur = res.querySelector('.hit.hl'); cur && cur.scrollIntoView({ block: 'nearest' });
  }
  inp.oninput = debounce(() => run(), 80);
  inp.onkeydown = e => { if (e.key === 'ArrowDown') { hl = Math.min(hits.length - 1, hl + 1); draw(); e.preventDefault(); } else if (e.key === 'ArrowUp') { hl = Math.max(0, hl - 1); draw(); e.preventDefault(); } else if (e.key === 'Enter' && hits[hl]) { const x = hits[hl]; if (x.url) { const a = res.querySelector('.hit.hl'); a && a.click(); return; } close(); x.fn(); } };
  run();
}

/* ---------- team ---------- */
VIEWS.team = (id, el) => {
  if (id && !drawerFn) setTimeout(() => openMember(id), 0);
  const ms = members();
  const open = u => allTasks().filter(t => (t.assignees || []).includes(u) && t.status !== 'done' && !t._p);
  el.innerHTML = `<div class="wrap"><div class="page-h"><div><h1>Équipe</h1><p>${ms.length} membre${ms.length > 1 ? 's' : ''}. Chaque personne apparaît ici dès sa première ouverture de l’espace.</p></div></div>
  <div class="card tblwrap"><table class="tbl stackm"><thead><tr><th>Membre</th><th>Poste</th><th>Rôle</th><th class="num">Tâches ouvertes</th><th class="num">En retard</th><th>Événements</th></tr></thead><tbody>
  ${ms.map(u => { const o = open(u); const late = o.filter(t => t.due && t.due < today()).length; const evs = S.events.filter(e => (e.team || []).includes(u) && e.status !== 'done' && e.status !== 'cancelled').length;
    return `<tr class="click" data-m="${h(u)}"><td><span class="row">${avatar(u)}<b style="font-weight:550">${h(pname(u))}</b>${u === S.me.id ? '<span class="tag">vous</span>' : ''}</span></td><td class="muted">${h((S.profiles[u] || {}).title || '—')}</td>
    <td>${S.canEdit && u !== S.me.id ? `<select class="in" data-role="${h(u)}" style="min-height:32px;padding:4px 8px;width:auto">${Object.entries(LBL.role).map(([k, l]) => `<option value="${k}" ${roleOf(u) === k ? 'selected' : ''}>${l}</option>`).join('')}</select>` : `<span class="pill ${roleOf(u) === 'admin' ? 't-slate' : roleOf(u) === 'manager' ? 't-mauve' : 't-stone'}">${h(LBL.role[roleOf(u)])}</span>`}</td>
    <td class="num">${o.length}</td><td class="num" style="${late ? 'color:var(--clay);font-weight:600' : ''}">${late}</td><td class="muted">${evs}</td></tr>`; }).join('')}
  </tbody></table></div>
  <div class="card pad" style="margin-top:18px"><h3 style="margin-bottom:8px">Niveaux d’accès</h3><div class="grid3 small muted">
  <div><b style="color:var(--ink)">Administrateur</b><br>Accès complet : budgets, rôles, suppression. Pour ce niveau, partagez aussi l’espace en tant qu’Éditeur sur claude.ai.</div>
  <div><b style="color:var(--ink)">Manager</b><br>Crée et gère tous les événements, assigne les tâches de l’équipe, gère la base de contacts.</div>
  <div><b style="color:var(--ink)">Membre</b><br>Voit les événements auxquels il ou elle est assigné·e et contribue aux espaces partagés.</div></div>
  <p class="small muted" style="margin:12px 0 0">${window.HQ_STANDALONE ? 'Pour ajouter quelqu’un : envoyez-lui le lien de l’app. Toute personne avec une adresse de l’équipe peut se connecter avec son compte Google.' : 'Pour ajouter quelqu’un : partagez ce lien depuis le menu Partager de claude.ai (niveau Contributeur au minimum).'}</p></div></div>`;
  $$('[data-m]', el).forEach(r => r.onclick = e => { if (e.target.closest('select')) return; openMember(r.dataset.m); });
  $$('[data-role]', el).forEach(s => s.onchange = () => put('roles/' + s.dataset.role, { role: s.value, at: Date.now(), by: S.me.id }).then(() => toast('Rôle mis à jour')).catch(() => { }));
};
function openMember(u) {
  openDrawer(function draw() {
    const ts = allTasks().filter(t => (t.assignees || []).includes(u) && t.status !== 'done' && !t._p).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));
    const from = new Date(); const ents = S.entries.filter(en => ((en.participants || []).includes(u) || en.createdBy === u) && parseD(en.end || en.start) >= from && !en.private).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 8);
    const evs = S.events.filter(e => (e.team || []).includes(u) && canSeeEvent(e));
    drawerBody().innerHTML = `<div class="cprof">${avatar(u, 'xl')}<div><h2>${h(pname(u))}</h2><div class="muted">${h((S.profiles[u] || {}).title || 'Poste non renseigné')}</div><div style="margin-top:6px"><span class="pill t-slate">${h(LBL.role[roleOf(u)])}</span></div></div></div>
     ${u !== S.me.id ? `<div class="row"><button class="btn" id="dmB">${ic('chat')}Message direct</button><button class="btn" id="tkB">${ic('plus')}Assigner une tâche</button><button class="btn" id="mtB">${ic('cal')}Planifier une réunion</button></div>` : ''}
     <div><div class="sect-t">Tâches ouvertes (${ts.length})</div><div class="card">${ts.length ? ts.map(taskRow).join('') : '<div class="empty">Aucune tâche ouverte.</div>'}</div></div>
     <div><div class="sect-t">Agenda à venir</div><div class="card">${ents.length ? ents.map(en => `<div class="trow" data-en="${h(en.id)}">${pill(LBL.etype, en.type)}<span class="tt">${h(en.title)}</span><span class="due">${h(fmt(parseD(en.start), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</span></div>`).join('') : '<div class="empty">Rien de prévu.</div>'}</div></div>
     <div><div class="sect-t">Événements</div><div class="card">${evs.length ? evs.map(e => `<div class="trow" data-go="event-${h(e.id)}">${ic('star')}<span class="tt">${h(e.name)}</span><span class="due">${h(fShort(e.date))}</span></div>`).join('') : '<div class="empty">Aucun événement.</div>'}</div></div>`;
    bindTaskRows(drawerBody());
    $$('[data-en]', drawerBody()).forEach(r => r.onclick = () => openEntry(S.entries.find(x => x.id === r.dataset.en)));
    const b = id => drawerBody().querySelector(id);
    b('#dmB') && (b('#dmB').onclick = () => { closeDrawer(); openDM(u); });
    b('#tkB') && (b('#tkB').onclick = () => newTask({ assignees: [u] }));
    b('#mtB') && (b('#mtB').onclick = () => openEntry(null, { type: 'meeting', participants: [S.me.id, u] }));
  }, `${ic('users')}<h3>Profil</h3>`);
}

/* ---------- App de bureau (via l'app Claude) ---------- */
async function deskInit(d) {
  S.desktop = d || null; if (!d) return;
  try { S.dstate = d.app ? 'inside' : await d.install.state(); } catch (e) { S.dstate = 'unavailable'; }
  if (d.app && d.app.dock) {
    const img = new Image(); img.src = 'logo.svg';
    img.onload = () => { try { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
      x.fillStyle = '#e1251b'; x.beginPath(); x.roundRect ? x.roundRect(0, 0, 256, 256, 56) : x.rect(0, 0, 256, 256); x.fill();
      const w = 212, hh = w * 750 / 1976.7; x.drawImage(img, 22, (256 - hh) / 2 - 8, w, hh);
      x.fillStyle = '#fff'; x.font = '700 34px Archivo, Arial, sans-serif'; x.textAlign = 'center'; x.fillText('HQ', 128, 214);
      d.app.dock.setIcon(c.toDataURL('image/png')).catch(() => { }); } catch (e) { } };
  }
  scheduleRender();
}
async function deskInstall() {
  if (!S.desktop) return;
  try { const r = await S.desktop.install.request(); if (r === 'installed') { S.dstate = 'installed'; toast('App installée : retrouve « Steffy Party HQ » dans tes applications'); } else if (r === 'failed') toast('L’installation a échoué, réessaie depuis l’app Claude', 1); }
  catch (e) { toast('Installation possible seulement depuis l’app Claude pour ordinateur', 1); }
}
async function deskNotify(text) {
  const n = S.desktop && S.desktop.notification; if (!n) return;
  try { if ((await S.desktop.permissions.state('notifications')) === 'granted') await n.show({ body: text.slice(0, 300) }); } catch (e) { }
}
function deskHtml() {
  if (window.HQ_STANDALONE) return `<p class="small muted" style="margin:0"><b>Chrome / Edge :</b> icône « Installer » à droite de la barre d’adresse. <b>Safari (Mac) :</b> Fichier → Ajouter au Dock. <b>iPhone :</b> Partager → Sur l’écran d’accueil. <b>Android :</b> menu ⋮ → Installer l’application.</p>`;
  if (S.dstate === 'inside') return `<div class="row between"><span class="small">Tu es dans l’app de bureau.</span>${S.desktop.notification ? `<button class="btn sm" data-dnotif>${ic('bell')}Activer les notifications</button>` : ''}</div>`;
  if (S.dstate === 'available') return `<div class="row between"><span class="small muted">Installe Steffy Party HQ comme une vraie app, avec son icône et sa fenêtre.</span><button class="btn sm pri" data-dinst>${ic('download')}Installer sur mon ordi</button></div>`;
  if (S.dstate === 'installed') return `<p class="small muted" style="margin:0">L’app est installée sur cet ordinateur.</p>`;
  return `<p class="small muted" style="margin:0">Pour l’installer, ouvre ce lien dans l’app Claude pour Mac ou Windows (claude.ai/download), puis Paramètres → « Installer sur mon ordi ».</p>`;
}
