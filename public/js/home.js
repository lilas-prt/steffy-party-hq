/* Steffy Party HQ — tableau de bord d'accueil */
'use strict';
VIEWS.home = (id, el) => {
  const u = S.ui; u.hv = u.hv || 'week'; u.ha = u.ha || new Date(); u.ht = u.ht || 'me'; u.mini = u.mini || new Date();
  const td = today(), wkEnd = ymd(addDays(startOfWeek(new Date()), 6)), wkStart = ymd(startOfWeek(new Date()));
  const shared = S.tasks.filter(t => !t.eventId || canSeeEvent(evById(t.eventId) || {}));
  const mine = shared.filter(t => (t.assignees || []).includes(S.me.id)).concat(S.ptasks);
  const open = mine.filter(t => t.status !== 'done');
  const late = open.filter(t => t.due && t.due < td), dueToday = open.filter(t => t.due === td), dueWeek = open.filter(t => t.due && t.due >= td && t.due <= wkEnd);
  const weekAll = mine.filter(t => t.due && t.due >= wkStart && t.due <= wkEnd); const weekDone = weekAll.filter(t => t.status === 'done').length;
  const hr = new Date().getHours(); const hello = hr < 5 ? 'Bonne nuit' : hr < 18 ? 'Bonjour' : 'Bonsoir';
  const up = visEvents().filter(e => e.status !== 'cancelled' && (!e.date || (e.endDate || e.date) >= td)).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  const tabs = { me: ['Mes tâches', open], others: ['Équipe', shared.filter(t => t.status !== 'done' && (t.assignees || []).length && !(t.assignees || []).includes(S.me.id))], late: ['En retard', shared.filter(t => t.status !== 'done' && t.due && t.due < td && ((t.assignees || []).includes(S.me.id) || isMgr())).concat(S.ptasks.filter(t => t.status !== 'done' && t.due && t.due < td))], today: ["Aujourd'hui", open.filter(t => t.due === td)], week: ['Semaine', dueWeek] };
  const tl = sortTasks(tabs[u.ht][1].slice()).slice(0, 9);
  const a = u.ha; const cal = u.hv === 'week' ? timeGrid({ anchor: a, days: 7, scope: 'mine', scrollKey: 'home' }) : monthGrid(a, 'mine');
  const wf = startOfWeek(a), wl = addDays(wf, 6);
  const calTitle = u.hv === 'week' ? `${fmt(wf, { day: 'numeric', month: 'short' })} – ${fmt(wl, { day: 'numeric', month: 'short' })}` : fmt(a, { month: 'long', year: 'numeric' });
  const unread = visChannels().filter(c => c.lastAt && c.lastUid !== S.me.id && c.lastAt > (S.reads[c.id] || 0)).sort((x, y) => y.lastAt - x.lastAt).slice(0, 4);
  const nextUp = calItems(new Date(), addDays(new Date(), 30), 'mine').filter(it => it.kind !== 'task').slice(0, 5);
  const nx = up[0];
  const line = [late.length ? `<b>${late.length} tâche${late.length > 1 ? 's' : ''} en retard</b>` : '', dueToday.length ? `${dueToday.length} à boucler aujourd’hui` : '', nx ? `prochain event : <b>${h(nx.name)}</b>${nx.date ? ' ' + h(nx.date === td ? "aujourd'hui" : fmt(parseD(nx.date), { weekday: 'long', day: 'numeric', month: 'long' })) : ''}` : ''].filter(Boolean).join(' · ') || 'Rien d’urgent. Belle journée.';
  el.innerHTML = `<section class="hero"><div class="in-w"><div><div class="date">${h(fDay(new Date()))}</div><h1>${hello}${S.me.name ? ' ' + h(S.me.name.split(' ')[0]) : ''}</h1><p>${cap(line)}</p></div><div style="display:flex;flex-direction:column;align-items:flex-end;gap:14px"><div class="tag-line">powered by women, made for all</div>${S.dstate === 'available' ? `<button class="btn" data-qa="install">${ic('download')}Installer l’app sur mon ordi</button>` : ''}</div></div></section>
  <div class="wrap">
  <div class="sec-t"><h2>Prochains événements</h2><a class="btn sm" href="#events">Tout voir</a></div>
  ${up.length ? `<div class="ecards">${up.slice(0, 4).map(eventCard).join('')}</div>` : `<div class="card"><div class="empty">Aucun événement à venir.${isMgr() ? ' <a href="#" data-qa="event">Créer un événement</a>' : ''}</div></div>`}
  <div class="home2"><div>
   <div class="sec-t"><h2>${h(cap(calTitle))}</h2><div class="row"><div class="seg"><button data-hv="week" class="${u.hv === 'week' ? 'on' : ''}">Semaine</button><button data-hv="month" class="${u.hv === 'month' ? 'on' : ''}">Mois</button></div><button class="btn icon sm" data-hn="-1" aria-label="Précédent">${ic('left')}</button><button class="btn sm" data-hn="0">Aujourd’hui</button><button class="btn icon sm" data-hn="1" aria-label="Suivant">${ic('right')}</button></div></div>
   <div class="card" style="overflow:hidden"><div id="hCal">${cal.html}</div></div>
   <p class="small muted" style="margin:8px 2px 0">Cliquez un créneau pour planifier, faites glisser un rendez-vous pour le déplacer.</p></div>
  <div>
   <div class="sec-t"><h2>À faire</h2><button class="btn sm" data-qa="task">${ic('plus')}Tâche</button></div>
   <div class="card"><div style="padding:10px 12px;border-bottom:1.5px solid var(--ink);overflow-x:auto"><div class="seg">${Object.entries(tabs).filter(([k]) => k !== 'today' && k !== 'week').map(([k, [l, arr]]) => `<button data-ht="${k}" class="${u.ht === k ? 'on' : ''}">${l} <span style="opacity:.6">${arr.length}</span></button>`).join('')}</div></div>
    ${tl.length ? tl.map(taskRow).join('') : '<div class="empty">Rien ici. Profitez-en.</div>'}${tabs[u.ht][1].length > 9 ? `<div style="padding:12px 16px"><a href="#tasks">Voir les ${tabs[u.ht][1].length} tâches</a></div>` : ''}</div>
   ${unread.length ? `<div class="sec-t"><h2>Messages</h2><a class="btn sm" href="#messages">Ouvrir</a></div><div class="card">${unread.map(c => `<div class="trow" data-go="chat-${h(c.id)}">${c.kind === 'dm' ? avatar(c.lastUid) : ic(c.kind === 'event' ? 'star' : 'hash')}<span class="tt"><b>${h(chName(c))}</b><div class="small muted" style="overflow:hidden;text-overflow:ellipsis">${h(pname(c.lastUid))} : ${h(c.lastText || '')}</div></span><span class="due">${h(ago(c.lastAt))}</span></div>`).join('')}</div>` : ''}
  </div></div></div>`;
  if (!['me', 'others', 'late'].includes(u.ht)) u.ht = 'me';
  cal.bind($('#hCal', el), d => { S.ui.ca = parseD(d); S.ui.cv = 'day'; go('calendar'); });
  bindTaskRows(el);
  $$('[data-hv]', el).forEach(b => b.onclick = () => { u.hv = b.dataset.hv; renderAll(); });
  $$('[data-ht]', el).forEach(b => b.onclick = () => { u.ht = b.dataset.ht; renderAll(); });
  $$('[data-hn]', el).forEach(b => b.onclick = () => { const n = +b.dataset.hn; u.ha = !n ? new Date() : u.hv === 'week' ? addDays(a, 7 * n) : new Date(a.getFullYear(), a.getMonth() + n, 1); renderAll(); });
  $$('[data-qa]', el).forEach(b => b.onclick = e => { e.preventDefault(); ({ event: () => openEventForm(), task: () => newTask({}), meet: () => openEntry(null, { type: 'meeting' }), contact: () => openContactForm(), msg: () => newDM(b), install: deskInstall })[b.dataset.qa](); });
};
