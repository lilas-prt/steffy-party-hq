/* Steffy Party HQ — noyau : état, base temps réel, utilisateurs, rôles, UI partagée */
'use strict';
const APP_NAME = 'Steffy Party HQ';
const VIEWS = {};
const S = {
  db: null, user: null, assets: null, downloads: null,
  me: { id: null, name: '', avatar: '', color: '#888' }, isOwner: false, canEdit: false, canWrite: true,
  profiles: {}, roles: {}, pp: {},
  events: [], tasks: [], ptasks: [], entries: [], contacts: [], lists: [], channels: [], notifs: [], budgets: {},
  prefs: {}, reads: {}, loaded: {}, online: true, ui: { etab: 'overview', psec: 'logistics' },
  msgs: {}, msgSubs: {}, guests: {}, guestSubs: {}
};
const LBL = {
  estatus: { planning: ['Planification', 't-stone'], progress: ['En cours', 't-ochre'], confirmed: ['Confirmé', 't-sage'], done: ['Terminé', 't-slate'], cancelled: ['Annulé', 't-clay'] },
  tstatus: { todo: ['À faire', 't-stone'], doing: ['En cours', 't-ochre'], pending: ['En attente', 't-mauve'], done: ['Terminé', 't-sage'] },
  prio: { urgent: ['Urgente', 'var(--clay)'], high: ['Haute', 'var(--ochre)'], normal: ['Normale', 'var(--slate)'], low: ['Basse', 'var(--line2)'] },
  etype: { meeting: ['Réunion', 't-slate'], appt: ['Rendez-vous', 't-mauve'], deadline: ['Échéance', 't-clay'], reminder: ['Rappel', 't-ochre'], personal: ['Personnel', 't-stone'] },
  role: { admin: 'Administrateur', manager: 'Manager', member: 'Membre' },
  ccat: { supplier: 'Prestataires', client: 'Clients & marques', pr: 'Presse & invités' },
  ecat: ['Soirée de lancement', 'Release party', 'Pop-up', 'Dîner privé', 'Showroom', 'Activation de marque', 'Conférence de presse', 'Défilé', 'Shooting', 'Festival', 'Caritatif', 'Autre'],
  csub: {
    supplier: ['Photographe', 'Vidéaste', 'Traiteur', 'Barman', 'Lieu', 'Technique son & lumière', 'Décorateur', 'DJ', 'Artiste', 'Production', 'Fleuriste', 'Sécurité', 'Hôtesses', 'Ménage', 'Impression & stickers', 'Transport', 'Autre'],
    client: ['Marque', 'Agence', 'Partenaire', 'Média', 'Institution', 'Autre'],
    pr: ['Journaliste', 'Influenceur', 'Talent', 'VIP', 'Styliste', 'Artiste', 'Photographe', 'Autre']
  },
  rsvp: { invited: ['Invité', 't-stone'], pending: ['En attente', 't-ochre'], yes: ['Confirmé', 't-sage'], no: ['Décliné', 't-clay'], came: ['Présent', 't-slate'] },
  lstatus: { todo: ['À contacter', 't-stone'], quote: ['Devis demandé', 't-ochre'], ok: ['Confirmé', 't-sage'], no: ['Annulé', 't-clay'] }
};

/* ---------- utils ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const h = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const safeUrl = u => { u = String(u || '').trim(); if (!u) return ''; if (/^www\./i.test(u)) u = 'https://' + u; return /^https:\/\//i.test(u) ? u : (/^http:\/\//i.test(u) ? u.replace(/^http:/i, 'https:') : ''); };
const igUrl = v => { v = String(v || '').trim(); if (!v) return ''; if (/instagram\.com/i.test(v)) return safeUrl(v); return 'https://instagram.com/' + v.replace(/^@/, ''); };
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const parseD = s => { if (!s) return null; const [y, m, d] = s.slice(0, 10).split('-').map(Number); const t = s.length > 10 ? s.slice(11, 16).split(':').map(Number) : [0, 0]; return new Date(y, m - 1, d, t[0] || 0, t[1] || 0); };
const today = () => ymd(new Date());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfWeek = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const w = (x.getDay() + 6) % 7; return addDays(x, -w); };
const sameDay = (a, b) => a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const fmt = (d, o) => d ? new Intl.DateTimeFormat('fr-FR', o).format(d) : '';
const fDate = s => fmt(parseD(s), { day: 'numeric', month: 'short', year: 'numeric' });
const fDay = d => fmt(d, { weekday: 'long', day: 'numeric', month: 'long' });
const cap = s => { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); };
const fShort = s => fmt(parseD(s), { day: 'numeric', month: 'short' });
const ago = ts => { const s = (Date.now() - ts) / 1000; if (s < 60) return "à l'instant"; if (s < 3600) return Math.floor(s / 60) + ' min'; if (s < 86400) return Math.floor(s / 3600) + ' h'; if (s < 604800) return Math.floor(s / 86400) + ' j'; return fmt(new Date(ts), { day: 'numeric', month: 'short' }); };
const money = (n, cur = 'EUR') => { try { return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: cur || 'EUR', maximumFractionDigits: 0 }).format(+n || 0); } catch (e) { return (+n || 0) + ' ' + cur; } };
const debounce = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };
const pill = (map, k) => { const v = map[k] || ['—', 't-stone']; return `<span class="pill ${v[1]}">${h(v[0])}</span>`; };
const store = { get(k, d) { try { const v = localStorage.getItem('hq.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('hq.' + k, JSON.stringify(v)); } catch (e) { } } };
const linkify = s => h(s).replace(/(https?:\/\/[^\s<]+)/g, m => { const u = safeUrl(m.replace(/&amp;/g, '&')); return u ? `<a href="${h(u)}" target="_blank" rel="noopener">${m}</a>` : m; });

/* ---------- icons ---------- */
const IP = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  tasks: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7.5 10 2 2 4-4M7.5 16h9"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 20a6.5 6.5 0 0 0-2.5-5.1"/>',
  book: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3"/><path d="M9 8h7"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 20a1.9 1.9 0 0 0 3.4 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
  left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>', down: '<path d="m6 9 6 6 6-6"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  clip: '<path d="m21 11-8.6 8.6a5 5 0 0 1-7-7L14 4a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l8-8"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>', board: '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="13" rx="1"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>', download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  pin: '<path d="M12 21s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  phone: '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  insta: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/>',
  reply: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5A5.5 5.5 0 0 1 20 14.5V20"/>', at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
  send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>', hash: '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>', filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>', euro: '<path d="M17 6.5A7 7 0 1 0 17 17.5"/><path d="M4 10h9M4 14h9"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>', truck: '<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', ticket: '<path d="M3 8a2 2 0 0 0 0 4v4h18v-4a2 2 0 0 0 0-4V4H3z"/><path d="M14 4v16"/>',
  hand: '<path d="M7 11V6a2 2 0 0 1 4 0v5M11 10V4a2 2 0 0 1 4 0v6M15 10V6a2 2 0 0 1 4 0v7a8 8 0 0 1-8 8 7 7 0 0 1-6-3l-3-5a2 2 0 0 1 3-2l2 2"/>',
  cpu: '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 9h6v6H9zM9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>', eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', video: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="m16 10 6-3v10l-6-3"/>',
  out: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>'
};
const ic = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${IP[n] || ''}</svg>`;

/* ---------- people ---------- */
const P = uid => S.pp[uid] || (queueNames(uid), { name: '', avatar: '', color: '#999' });
const pname = uid => uid === S.me.id ? (S.me.name || 'Moi') : (P(uid).name || 'Membre');
const avatar = (uid, cls = '') => { const p = uid === S.me.id ? { avatar: S.me.avatar } : P(uid); return p.avatar ? `<img class="av ${cls}" src="${h(p.avatar)}" alt="" title="${h(pname(uid))}">` : `<span class="av ${cls}" title="${h(pname(uid))}"></span>`; };
const avatars = (ids, max = 4) => `<span class="avs">${(ids || []).slice(0, max).map(u => avatar(u)).join('')}${(ids || []).length > max ? `<span class="small muted" style="margin-left:4px">+${ids.length - max}</span>` : ''}</span>`;
let nameQ = new Set(), nameT;
function queueNames(uid) { if (!uid || !S.user) return; nameQ.add(uid); clearTimeout(nameT); nameT = setTimeout(flushNames, 30); }
async function flushNames() { const ids = [...nameQ]; nameQ.clear(); if (!ids.length || !S.user) return; let ch = false; try { const ps = await S.user.profiles(ids); for (const id of ids) { const p = ps[id]; if (!p) continue; const o = S.pp[id]; if (!o || o.name !== p.name || o.avatar !== p.avatarUrl) { S.pp[id] = { name: p.name || '', avatar: p.avatarUrl, color: p.color }; ch = true; } } } catch (e) { } if (ch) scheduleRender(); }
const members = () => Object.keys(S.profiles).filter(u => !S.profiles[u].removed);
const roleOf = uid => (S.roles[uid] && S.roles[uid].role) || (uid === S.me.id && S.canEdit ? 'admin' : 'member');
const myRole = () => roleOf(S.me.id);
const isMgr = () => ['admin', 'manager'].includes(myRole());
const canSeeEvent = e => isMgr() || (e.team || []).includes(S.me.id) || e.createdBy === S.me.id;
const visEvents = () => S.events.filter(canSeeEvent);
const evById = id => S.events.find(e => e.id === id);
const ctById = id => S.contacts.find(c => c.id === id);

/* ---------- db helpers ---------- */
const wq = {};
function put(path, data) { return queueW(path, () => S.db.doc(path).set(clean(data))); }
function patch(path, data) { return queueW(path, () => S.db.doc(path).update(clean(data))); }
function del(path) { return queueW(path, () => S.db.doc(path).delete()); }
function clean(o) { return JSON.parse(JSON.stringify(o, (k, v) => v === undefined ? null : v)); }
function queueW(path, fn) {
  if (!S.db) { toast('Base indisponible', 1); return Promise.reject(); }
  const p = (wq[path] || Promise.resolve()).catch(() => { }).then(() => fn().catch(e => {
    if (e && e.code === 'unavailable') return new Promise(r => setTimeout(r, 400 + Math.random() * 600)).then(fn);
    throw e;
  })).catch(e => { writeErr(e); throw e; });
  wq[path] = p; return p;
}
function writeErr(e) {
  const c = e && e.code;
  if (c === 'invalid_argument') toast("Action non autorisée avec votre niveau d'accès", 1);
  else if (c === 'quota_exceeded') toast('Capacité de la base atteinte : supprimez des éléments anciens', 1);
  else toast("Enregistrement impossible pour l'instant", 1);
}
const taskPath = t => t._p ? `data/users/${S.me.id}/${t.id}` : `tasks/${t.id}`;
function notify(to, kind, text, route) {
  const ids = [...new Set((to || []).filter(u => u && u !== S.me.id))];
  ids.forEach(u => { const id = nid(); put('notifs/' + id, { to: u, from: S.me.id, kind, text, route, at: Date.now(), read: false }).catch(() => { }); });
}

/* ---------- render scheduling with focus preservation ---------- */
let rq = false;
function scheduleRender() { if (rq) return; rq = true; requestAnimationFrame(() => { rq = false; renderAll(); }); }
function keep(container, fn) {
  const a = document.activeElement; let k = null, v, ss, se;
  if (a && container.contains(a) && a.dataset && a.dataset.k) { k = a.dataset.k; v = a.value; try { ss = a.selectionStart; se = a.selectionEnd; } catch (e) { } }
  const scr = {}; $$('[data-scroll]', container).forEach(el => scr[el.dataset.scroll] = el.scrollTop);
  const top = container.scrollTop;
  fn();
  container.scrollTop = top;
  $$('[data-scroll]', container).forEach(el => { if (scr[el.dataset.scroll] != null) el.scrollTop = scr[el.dataset.scroll]; });
  if (k) { const n = container.querySelector(`[data-k="${CSS.escape(k)}"]`); if (n) { if (n.value !== v && n.tagName !== 'SELECT') n.value = v; n.focus(); try { n.setSelectionRange(ss, se); } catch (e) { } } }
}

/* ---------- overlays ---------- */
function toast(msg, err) { const t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg; $('#toasts').appendChild(t); setTimeout(() => t.remove(), 3600); }
let openModals = [];
function modal({ title, body, foot = '', wide = false, onMount, onClose }) {
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true"><div class="modal-h"><h2>${h(title)}</h2><button class="btn ghost icon" data-x aria-label="Fermer">${ic('x')}</button></div><div class="modal-b">${body}</div>${foot ? `<div class="modal-f">${foot}</div>` : ''}</div>`;
  const close = () => { ov.remove(); openModals = openModals.filter(m => m !== ov); onClose && onClose(); };
  ov.addEventListener('mousedown', e => { if (e.target === ov) close(); });
  ov.querySelector('[data-x]').onclick = close;
  ov._close = close; document.body.appendChild(ov); openModals.push(ov);
  const m = ov.querySelector('.modal'); onMount && onMount(m, close);
  const f = m.querySelector('input:not([type=checkbox]):not([type=file]),textarea'); if (f && window.innerWidth > 860) f.focus();
  return { el: m, close };
}
function confirmBox(text, ok = 'Supprimer') {
  return new Promise(res => {
    modal({ title: 'Confirmer', body: `<p style="margin:0">${h(text)}</p>`, foot: `<button class="btn" data-n>Annuler</button><button class="btn pri" data-y>${h(ok)}</button>`,
      onMount: (m, close) => { m.querySelector('[data-n]').onclick = () => { close(); res(false); }; m.querySelector('[data-y]').onclick = () => { close(); res(true); }; }, onClose: () => res(false) });
  });
}
let menuEl = null;
function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
function menu(anchor, items, opts = {}) {
  closeMenu(); const m = document.createElement('div'); m.className = 'menu';
  m.innerHTML = items.map((it, i) => it === '-' ? '<div class="mi-sep"></div>' : `<button data-i="${i}" class="${it.danger ? 'danger' : ''}" style="${it.danger ? 'color:var(--clay)' : ''}">${it.icon ? ic(it.icon) : ''}${it.html || h(it.label)}${it.on ? `<span style="margin-left:auto">${ic('check')}</span>` : ''}</button>`).join('');
  document.body.appendChild(m); menuEl = m;
  const r = anchor.getBoundingClientRect(); const mw = m.offsetWidth, mh = m.offsetHeight;
  let x = opts.right ? r.right - mw : r.left, y = r.bottom + 4;
  if (x + mw > innerWidth - 8) x = innerWidth - mw - 8; if (x < 8) x = 8; if (y + mh > innerHeight - 8) y = Math.max(8, r.top - mh - 4);
  m.style.left = x + 'px'; m.style.top = y + 'px';
  m.onclick = e => { const b = e.target.closest('button[data-i]'); if (!b) return; const it = items[+b.dataset.i]; if (!opts.keep) closeMenu(); it.fn && it.fn(); };
  return m;
}
document.addEventListener('mousedown', e => { if (menuEl && !menuEl.contains(e.target)) closeMenu(); });

/* Pick people (multi) */
function pickPeople(anchor, selected, onChange, single) {
  let sel = new Set(selected || []);
  const draw = () => menu(anchor, members().map(u => ({ html: `${avatar(u)}<span>${h(pname(u))}</span><span class="faint small">${h(LBL.role[roleOf(u)])}</span>`, on: sel.has(u),
    fn: () => { if (single) { sel = new Set([u]); onChange([u]); closeMenu(); return; } sel.has(u) ? sel.delete(u) : sel.add(u); onChange([...sel]); draw(); } })).concat(members().length ? [] : [{ label: "Aucun membre pour l'instant" }]), { keep: true });
  draw();
}

/* Upload via assets */
async function uploadFiles(files) {
  if (!S.assets) { toast("L'envoi de fichiers n'est pas disponible avec votre accès", 1); return []; }
  const out = [];
  for (const f of files) {
    try { toast('Envoi : ' + f.name); const r = await S.assets.upload(f); out.push({ id: r.id, name: f.name, type: r.contentType || f.type, size: r.sizeBytes || f.size, at: Date.now(), by: S.me.id }); }
    catch (e) { toast('Échec de l’envoi : ' + f.name, 1); }
  }
  return out;
}
const mapsUrl = a => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(a || '');
const dirUrl = a => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(a || '');
const blobUrl = id => '/_blob/' + encodeURIComponent(id);
const fileChip = f => { const isImg = /^image\//.test(f.type || ''); return `<a class="att" href="${h(f.url ? safeUrl(f.url) : blobUrl(f.id))}" target="_blank" rel="noopener">${isImg && f.id ? `<img src="${h(blobUrl(f.id))}" alt="">` : ic(f.url ? 'link' : 'file')}${isImg && f.id ? '' : `<span>${h(f.name || f.url)}</span>`}</a>`; };
function pickFile(multiple, accept) { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.multiple = !!multiple; if (accept) i.accept = accept; i.onchange = () => res([...i.files]); i.click(); }); }

/* Downloads */
async function saveFile(filename, data, mime) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'text/plain' });
  if (S.downloads) { try { await S.downloads.save({ filename, data: blob }); return true; } catch (e) { if (e && /cancel|declin|abort/i.test(e.code || e.message || '')) return false; } }
  if (typeof data === 'string') { try { await navigator.clipboard.writeText(data); toast('Téléchargement indisponible : contenu copié dans le presse-papiers'); return true; } catch (e) { } }
  toast('Téléchargement indisponible ici', 1); return false;
}
let XLSXp = null;
function loadXLSX() { if (window.XLSX) return Promise.resolve(window.XLSX); if (XLSXp) return XLSXp; XLSXp = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s.onload = () => res(window.XLSX); s.onerror = () => { XLSXp = null; rej(); }; document.head.appendChild(s); }); return XLSXp; }

/* ---------- calendar aggregation ---------- */
function calItems(from, to, scope) {
  const out = []; const mine = scope !== 'team';
  for (const en of S.entries) {
    if (mine && !((en.participants || []).includes(S.me.id) || en.createdBy === S.me.id)) continue;
    if (en.private && en.createdBy !== S.me.id && !(en.participants || []).includes(S.me.id)) continue;
    const s = parseD(en.start), e = parseD(en.end) || new Date(+s + 3600e3);
    if (!s || e < from || s > to) continue;
    out.push({ kind: 'entry', id: en.id, title: en.title, s, e, allDay: !!en.allDay, cls: (LBL.etype[en.type] || LBL.etype.meeting)[1], ref: en });
  }
  for (const ev of visEvents()) {
    if (!ev.date || ev.status === 'cancelled') continue;
    const s = parseD(ev.date + (ev.start ? 'T' + ev.start : '')), e0 = parseD((ev.endDate || ev.date) + (ev.end ? 'T' + ev.end : 'T23:59'));
    const e = e0 < s ? new Date(+s + 3 * 3600e3) : e0;
    if (e < from || s > to) continue;
    const multi = (ev.endDate && ev.endDate !== ev.date);
    out.push({ kind: 'event', id: ev.id, title: ev.name, s, e, allDay: !ev.start || multi, cls: 't-mauve', ref: ev });
  }
  for (const t of allTasks()) {
    if (!t.due || t.status === 'done') continue;
    if (mine && !(t.assignees || []).includes(S.me.id) && !t._p) continue;
    const s = parseD(t.due); if (s < from || s > to) continue;
    out.push({ kind: 'task', id: t.id, title: t.title, s, e: s, allDay: true, cls: t.due < today() ? 't-clay' : 't-ochre', ref: t });
  }
  if (typeof gcalItems === 'function') { gcalEnsure(from, to); out.push(...gcalItems(from, to)); }
  return out.sort((a, b) => a.s - b.s);
}
function openCalItem(it) { if (it.kind === 'gcal') openGcal(it.ref); else if (it.kind === 'entry') openEntry(it.ref); else if (it.kind === 'event') go('event-' + it.id); else openTask(it.ref); }
const allTasks = () => S.tasks.concat(S.ptasks);
