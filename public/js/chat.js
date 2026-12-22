/* Steffy Party HQ — messagerie interne : canaux, messages directs, discussions d'événement */
'use strict';
function visChannels() {
  return S.channels.filter(c => {
    if (c.kind === 'event') { const e = evById(c.eventId); return e && canSeeEvent(e); }
    if (c.kind === 'dm') return (c.members || []).includes(S.me.id);
    return !(c.members || []).length || c.members.includes(S.me.id);
  });
}
function chName(c) {
  if (!c) return 'Conversation';
  if (c.kind === 'event') { const e = evById(c.eventId); return e ? e.name : 'Événement'; }
  if (c.kind === 'dm') { const o = (c.members || []).filter(u => u !== S.me.id); return o.length ? o.map(pname).join(', ') : 'Notes perso'; }
  return c.name || 'Canal';
}
const mentionsIn = t => [...String(t || '').matchAll(/@\{([A-Za-z0-9_\-.:~+]+)\}/g)].map(m => m[1]);
const msgText = t => String(t || '').replace(/@\{([A-Za-z0-9_\-.:~+]+)\}/g, (m, u) => '@' + pname(u));
const renderMsgText = t => linkify(t).replace(/@\{([A-Za-z0-9_\-.:~+]+)\}/g, (m, u) => `<span class="mention">@${h(pname(u))}</span>`);

/* @-mention autocomplete for a textarea */
function mentionPicker(ta) {
  const map = {};
  ta.addEventListener('input', () => {
    const pos = ta.selectionStart, before = ta.value.slice(0, pos); const m = before.match(/(^|\s)@([^\s@]{0,20})$/);
    if (!m) { closeMenu(); return; }
    const q = norm(m[2]); const cands = members().filter(u => norm(pname(u)).includes(q)).slice(0, 8);
    if (!cands.length) { closeMenu(); return; }
    menu(ta, cands.map(u => ({ html: `${avatar(u)}${h(pname(u))}`, fn: () => {
      const name = pname(u); map[name] = u; const start = pos - m[2].length - 1;
      ta.value = ta.value.slice(0, start) + '@' + name + ' ' + ta.value.slice(pos); ta.focus(); const np = start + name.length + 2; ta.setSelectionRange(np, np);
    } })));
  });
  return { encode: text => { let t = text; Object.keys(map).sort((a, b) => b.length - a.length).forEach(n => { t = t.split('@' + n).join('@{' + map[n] + '}'); }); return t; } };
}

function subMsgs(cid) {
  if (S.msgSubs[cid]) return;
  S.msgSubs[cid] = true;
  S.db.collection(`channels/${cid}/msgs`).orderBy('at', 'desc').limit(300).onSnapshot(s => { S.msgs[cid] = rows(s).reverse(); msgCache = null; scheduleRender(); }, () => { S.msgs[cid] = S.msgs[cid] || []; scheduleRender(); });
}
let readT = {};
function markRead(c) {
  if (!c || !c.lastAt || (S.reads[c.id] || 0) >= c.lastAt || readT[c.id]) return;
  readT[c.id] = setTimeout(() => { readT[c.id] = 0; const r = Object.assign({}, S.reads, { [c.id]: c.lastAt }); S.reads = r; put(`data/users/${S.me.id}/reads`, r).catch(() => { }); }, 600);
}
async function ensureEventChannel(ev) {
  const id = 'ev' + ev.id; if (S.channels.find(c => c.id === id)) return id;
  try { await put('channels/' + id, { kind: 'event', eventId: ev.id, name: ev.name, members: [], createdBy: S.me.id, createdAt: Date.now() }); } catch (e) { }
  return id;
}

/* Thread panel (used in Messages and in event workspace) */
const chatState = {};
function chatThread(el, cid, opts = {}) {
  const c = S.channels.find(x => x.id === cid); subMsgs(cid);
  const st = chatState[cid] = chatState[cid] || { reply: null, edit: null, files: [] };
  thrNow.add(cid); if (!thrPrev.has(cid)) st.lastLen = null;
  const ms = S.msgs[cid];
  let html = '';
  if (!ms) html = '<div class="loading"><div class="spin"></div></div>';
  else if (!ms.length) html = `<div class="empty" style="margin:auto">Aucun message pour l’instant. Lancez la discussion${c && c.kind === 'event' ? ' de l’équipe sur cet événement' : ''}.</div>`;
  else { let lastDay = '', lastU = '', lastAt = 0; html = ms.map(m => { const d = new Date(m.at); const dk = ymd(d); let o = ''; if (dk !== lastDay) { o += `<div class="day-sep">${h(cap(fDay(d)))}</div>`; lastDay = dk; lastU = ''; }
      const grouped = lastU === m.uid && m.at - lastAt < 300000 && !m.replyTo; lastU = m.uid; lastAt = m.at; const mine = m.uid === S.me.id; const mentioned = mentionsIn(m.text).includes(S.me.id);
      o += `<div class="msg" id="m-${h(m.id)}" style="${mentioned ? 'background:var(--slate-bg)' : ''}${grouped ? ';padding-top:1px' : ''}">${grouped ? '<span style="width:26px;flex:none"></span>' : avatar(m.uid)}<div class="body">${grouped ? '' : `<div><span class="who">${h(pname(m.uid))}</span><span class="when">${hm(d)}${m.edited ? ' · modifié' : ''}</span></div>`}
       ${m.replyTo ? `<div class="quote" data-jump="${h(m.replyTo.id)}">${ic('reply')} ${h(pname(m.replyTo.uid))} : ${h(msgText(m.replyTo.text).slice(0, 120))}</div>` : ''}<div class="txt">${renderMsgText(m.text)}</div>${(m.files || []).length ? `<div>${m.files.map(fileChip).join('')}</div>` : ''}</div>
       <div class="acts"><button class="btn sm ghost icon" data-rep="${h(m.id)}" title="Répondre" aria-label="Répondre">${ic('reply')}</button>${mine ? `<button class="btn sm ghost icon" data-ed="${h(m.id)}" title="Modifier" aria-label="Modifier">${ic('edit')}</button>` : ''}${mine || S.canEdit ? `<button class="btn sm ghost icon" data-dl="${h(m.id)}" title="Supprimer" aria-label="Supprimer">${ic('trash')}</button>` : ''}</div></div>`; return o; }).join(''); }
  const evLink = c && c.kind === 'event' && !opts.inEvent ? `<a class="btn sm" data-go="event-${h(c.eventId)}">${ic('star')}Ouvrir l’événement</a>` : '';
  el.innerHTML = `${opts.noHead ? '' : `<div class="thread-h">${opts.back ? `<button class="btn ghost icon mobonly" data-back aria-label="Retour">${ic('left')}</button>` : ''}${c && c.kind === 'dm' ? avatars((c.members || []).filter(u => u !== S.me.id), 3) : ic(c && c.kind === 'event' ? 'star' : 'hash')}<h3 style="flex:1">${h(chName(c))}</h3>${c && c.kind === 'group' && (c.members || []).length ? avatars(c.members, 5) : ''}${evLink}${c && c.kind === 'group' && (c.createdBy === S.me.id || isMgr()) ? `<button class="btn sm ghost icon" data-chm aria-label="Options">${ic('more')}</button>` : ''}</div>`}
   <div class="msgs" data-scroll="msgs-${h(cid)}">${html}</div>
   <div class="composer">${st.reply ? `<div class="replying">${ic('reply')} Réponse à ${h(pname(st.reply.uid))} : ${h(msgText(st.reply.text).slice(0, 80))}<button class="btn sm ghost icon" data-cr style="margin-left:auto" aria-label="Annuler">${ic('x')}</button></div>` : ''}
   ${st.edit ? `<div class="replying">${ic('edit')} Modification du message<button class="btn sm ghost icon" data-ce style="margin-left:auto" aria-label="Annuler">${ic('x')}</button></div>` : ''}
   ${st.files.length ? `<div>${st.files.map(fileChip).join('')}</div>` : ''}
   <div class="box">${S.assets ? `<button class="btn icon" data-att aria-label="Joindre un fichier">${ic('clip')}</button>` : ''}<textarea class="in" data-k="comp-${h(cid)}" placeholder="Message${c ? ' — ' + h(chName(c)) : ''} · @ pour mentionner · Entrée pour envoyer" rows="1" ${S.canWrite ? '' : 'disabled'}></textarea><button class="btn pri icon" data-send aria-label="Envoyer">${ic('send')}</button></div></div>`;
  const box = el.querySelector('.msgs'); const ta = el.querySelector('textarea');
  if (ms && st.lastLen !== ms.length) { const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 200 || st.lastLen == null; st.lastLen = ms.length; if (nearBottom) requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; }); }
  if (S.ui.jump) { const j = S.ui.jump; requestAnimationFrame(() => { const n = document.getElementById('m-' + j); if (n) { n.scrollIntoView({ block: 'center' }); n.style.outline = '2px solid var(--ochre)'; S.ui.jump = null; } }); }
  if (st.edit && !ta.value) ta.value = msgText(st.edit.text);
  const mp = mentionPicker(ta);
  const send = async () => {
    const raw = ta.value.trim(); if (!raw && !st.files.length) return; if (!c) { toast('Conversation introuvable', 1); return; }
    const text = mp.encode(raw); ta.value = '';
    if (st.edit) { const m = st.edit; st.edit = null; patch(`channels/${cid}/msgs/${m.id}`, { text, edited: true }).catch(() => { }); renderAll(); return; }
    const msg = { uid: S.me.id, text, at: Date.now(), files: st.files, replyTo: st.reply ? { id: st.reply.id, uid: st.reply.uid, text: st.reply.text.slice(0, 200) } : null };
    st.reply = null; st.files = [];
    try { await put(`channels/${cid}/msgs/${nid()}`, msg); patch('channels/' + cid, { lastAt: msg.at, lastUid: S.me.id, lastText: msgText(text).slice(0, 140) || 'Fichier' }).catch(() => { });
      const ments = mentionsIn(text); notify(ments, 'mention', `vous a mentionné·e dans ${c.kind === 'dm' ? 'un message' : '« ' + chName(c) + ' »'} : ${msgText(text).slice(0, 80)}`, 'chat-' + cid);
      if (c.kind === 'dm') notify((c.members || []).filter(u => !ments.includes(u)), 'dm', `vous a écrit : ${msgText(text).slice(0, 80)}`, 'chat-' + cid);
    } catch (e) { ta.value = raw; }
    renderAll();
  };
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !menuEl) { e.preventDefault(); send(); } };
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; });
  el.querySelector('[data-send]').onclick = send;
  const att = el.querySelector('[data-att]'); att && (att.onclick = async () => { const fs = await uploadFiles(await pickFile(true)); st.files = st.files.concat(fs); renderAll(); });
  const cr = el.querySelector('[data-cr]'); cr && (cr.onclick = () => { st.reply = null; renderAll(); });
  const ce = el.querySelector('[data-ce]'); ce && (ce.onclick = () => { st.edit = null; ta.value = ''; renderAll(); });
  const bk = el.querySelector('[data-back]'); bk && (bk.onclick = () => go('messages'));
  const chm = el.querySelector('[data-chm]'); chm && (chm.onclick = () => menu(chm, [{ label: 'Gérer les membres', icon: 'users', fn: () => pickPeople(chm, c.members || [], v => patch('channels/' + cid, { members: v.includes(S.me.id) ? v : v.concat([S.me.id]) }).catch(() => { })) }, { label: 'Renommer', icon: 'edit', fn: () => channelForm(c) }, '-', { label: 'Supprimer le canal', icon: 'trash', danger: true, fn: async () => { if (await confirmBox('Supprimer ce canal ? Les messages ne seront plus accessibles.')) { del('channels/' + cid).then(() => go('messages')).catch(() => { }); } } }], { right: true }));
  $$('[data-rep]', el).forEach(b => b.onclick = () => { st.reply = ms.find(m => m.id === b.dataset.rep); renderAll(); setTimeout(() => el.querySelector('textarea').focus(), 30); });
  $$('[data-ed]', el).forEach(b => b.onclick = () => { st.edit = ms.find(m => m.id === b.dataset.ed); st.reply = null; ta.value = ''; renderAll(); setTimeout(() => el.querySelector('textarea').focus(), 30); });
  $$('[data-dl]', el).forEach(b => b.onclick = async () => { if (await confirmBox('Supprimer ce message ?')) del(`channels/${cid}/msgs/${b.dataset.dl}`).catch(() => { }); });
  $$('[data-jump]', el).forEach(q => q.onclick = () => { const n = document.getElementById('m-' + q.dataset.jump); n && n.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
  markRead(c);
}

VIEWS.messages = (cid, el) => {
  const chs = visChannels().sort((a, b) => (b.lastAt || b.createdAt || 0) - (a.lastAt || a.createdAt || 0));
  const q = S.ui.chq || '';
  const f = q ? chs.filter(c => norm(chName(c)).includes(norm(q))) : chs;
  const row = c => { const un = c.lastAt && c.lastUid !== S.me.id && c.lastAt > (S.reads[c.id] || 0); return `<div class="ch ${c.id === cid ? 'on' : ''} ${un ? 'unread' : ''}" data-go="chat-${h(c.id)}">${c.kind === 'dm' ? avatar((c.members || []).find(u => u !== S.me.id) || S.me.id) : ic(c.kind === 'event' ? 'star' : 'hash')}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${h(chName(c))}</span>${un ? '<span class="udot"></span>' : ''}</div>`; };
  const sec = (t, l, add) => `<div class="sect-t" style="margin:14px 6px 4px">${t}${add ? `<button class="btn sm ghost icon" ${add} aria-label="Ajouter">${ic('plus')}</button>` : ''}</div>${l.map(row).join('') || '<div class="small faint" style="padding:2px 9px">—</div>'}`;
  el.innerHTML = `<div class="wrap"><div class="card chat ${cid ? '' : 'list'}">
   <div class="chlist"><input class="in" data-k="chq" placeholder="Filtrer les conversations" value="${h(q)}" style="min-height:34px"><button class="btn sm" id="msgSearch" style="width:100%;margin-top:8px">${ic('search')}Chercher dans les messages</button>
    ${sec('Canaux', f.filter(c => c.kind === 'group'), 'data-newch')}${sec('Événements', f.filter(c => c.kind === 'event'))}${sec('Messages directs', f.filter(c => c.kind === 'dm'), 'data-newdm')}</div>
   <div class="thread" id="thr">${cid ? '' : `<div class="empty" style="margin:auto">Choisissez une conversation ou créez-en une.<div class="row" style="justify-content:center;margin-top:12px"><button class="btn" data-newch>${ic('hash')}Nouveau canal</button><button class="btn" data-newdm>${ic('chat')}Message direct</button></div></div>`}</div></div></div>`;
  if (cid) { if (S.channels.find(c => c.id === cid)) chatThread($('#thr', el), cid, { back: true }); else $('#thr', el).innerHTML = '<div class="empty" style="margin:auto">Conversation introuvable ou supprimée.</div>'; }
  const qi = el.querySelector('[data-k=chq]'); qi.oninput = debounce(() => { S.ui.chq = qi.value; renderAll(); }, 120);
  $$('[data-newch]', el).forEach(b => b.onclick = () => channelForm());
  $$('[data-newdm]', el).forEach(b => b.onclick = () => newDM(b));
  $('#msgSearch', el).onclick = () => openSearch('');
};
function newDM(anchor) {
  const others = members().filter(u => u !== S.me.id);
  if (!others.length) { toast('Aucun autre membre pour l’instant', 1); return; }
  const a = anchor || $('#newBtn');
  pickPeople(a, [], v => openDM(v[0]), true);
}
async function openDM(u) {
  const ex = S.channels.find(c => c.kind === 'dm' && (c.members || []).length === 2 && c.members.includes(u) && c.members.includes(S.me.id));
  if (ex) { go('chat-' + ex.id); return; }
  const id = 'dm' + nid();
  try { await put('channels/' + id, { kind: 'dm', members: [S.me.id, u], createdBy: S.me.id, createdAt: Date.now() }); go('chat-' + id); } catch (e) { }
}
function channelForm(c) {
  let mem = c ? [...(c.members || [])] : [];
  modal({ title: c ? 'Modifier le canal' : 'Nouveau canal', body: `<label class="f">Nom<input class="in" id="chN" value="${h(c ? c.name : '')}" placeholder="ex. production, rp, général"></label>
    <div class="f"><span class="small muted" style="font-weight:500">Membres</span><div class="row"><span id="chM"></span><button class="btn sm" id="chMb">Choisir</button></div><span class="small faint">Sans membre choisi, le canal est ouvert à toute l’équipe.</span></div>`,
    foot: `<button class="btn" data-c>Annuler</button><button class="btn pri" data-s>${c ? 'Enregistrer' : 'Créer'}</button>`,
    onMount: (m, close) => {
      const dm = () => m.querySelector('#chM').innerHTML = mem.length ? avatars(mem, 8) : '<span class="small faint">Toute l’équipe</span>'; dm();
      m.querySelector('#chMb').onclick = e => pickPeople(e.currentTarget, mem, v => { mem = v; dm(); });
      m.querySelector('[data-c]').onclick = close;
      m.querySelector('[data-s]').onclick = async () => { const n = m.querySelector('#chN').value.trim().replace(/^#/, ''); if (!n) { toast('Donnez un nom au canal', 1); return; }
        if (mem.length && !mem.includes(S.me.id)) mem.push(S.me.id);
        const id = c ? c.id : 'ch' + nid();
        try { if (c) await patch('channels/' + id, { name: n, members: mem }); else await put('channels/' + id, { kind: 'group', name: n, members: mem, createdBy: S.me.id, createdAt: Date.now() }); close(); go('chat-' + id); } catch (e) { } };
    } });
}
