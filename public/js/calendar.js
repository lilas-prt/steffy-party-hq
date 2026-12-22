/* Steffy Party HQ — calendrier : semaine, jour, mois, agenda, rendez-vous */
'use strict';
const HSTART = 7, HEND = 24, SLOT = 44; // px per hour

/* Week / day time grid. opts: {anchor:Date, days:7|1, scope, scrollKey} */
function timeGrid(opts) {
  const days = opts.days || 7; const first = days === 7 ? startOfWeek(opts.anchor) : new Date(opts.anchor.getFullYear(), opts.anchor.getMonth(), opts.anchor.getDate());
  const last = addDays(first, days); const items = calItems(first, new Date(+last - 1), opts.scope);
  const cols = []; for (let i = 0; i < days; i++) cols.push(addDays(first, i));
  const now = new Date();
  let html = `<div class="weekscroll" data-scroll="${opts.scrollKey || 'wk'}"><div class="week" style="grid-template-columns:52px repeat(${days},minmax(0,1fr))"><div class="dh" style="border-bottom:1px solid var(--line)"></div>`;
  html += cols.map(d => `<div class="dh ${sameDay(d, now) ? 'today' : ''}">${h(fmt(d, { weekday: 'short' }))}<b>${d.getDate()}</b></div>`).join('');
  html += `<div class="hr adl" style="transform:none;padding-top:6px;border-bottom:1px solid var(--line);font-size:10.5px">journée</div>`;
  html += cols.map((d, i) => { const ad = items.filter(it => it.allDay && it.s <= addDays(d, 1) && it.e >= d && (sameDay(it.s, d) || it.s < d)); return `<div class="allday">${ad.map(it => `<div class="chipev ${it.cls}" data-ci="${items.indexOf(it)}">${it.kind === 'task' ? '◇ ' : ''}${h(it.title)}</div>`).join('')}</div>`; }).join('');
  html += `<div>${Array.from({ length: HEND - HSTART }, (_, k) => `<div class="hr" style="height:${SLOT}px">${k ? pad(HSTART + k) + ':00' : ''}</div>`).join('')}</div>`;
  html += cols.map((d, i) => {
    const timed = items.filter(it => !it.allDay && sameDay(it.s, d));
    // simple overlap columns
    const lanes = []; timed.forEach(it => { let l = 0; while (lanes[l] && lanes[l] > it.s) l++; lanes[l] = it.e; it._l = l; }); const nl = Math.max(1, lanes.length);
    const evs = timed.map(it => { const top = Math.max(0, (it.s.getHours() + it.s.getMinutes() / 60 - HSTART) * SLOT); const end = sameDay(it.e, d) ? it.e.getHours() + it.e.getMinutes() / 60 : HEND; const hgt = Math.max(22, (end - HSTART) * SLOT - top - 2);
      const w = 100 / nl; return `<div class="ev ${it.cls}" data-ci="${items.indexOf(it)}" ${it.kind === 'entry' ? 'data-drag="1"' : ''} style="top:${top}px;height:${hgt}px;left:calc(${it._l * w}% + 3px);right:auto;width:calc(${w}% - 6px)"><b>${h(it.title)}</b><span>${hm(it.s)}${it.kind === 'entry' && it.ref.location ? ' · ' + h(it.ref.location) : ''}</span></div>`; }).join('');
    const nl2 = sameDay(d, now) && now.getHours() >= HSTART ? `<div class="nowline" style="top:${(now.getHours() + now.getMinutes() / 60 - HSTART) * SLOT}px"></div>` : '';
    return `<div class="col ${sameDay(d, now) ? 'today' : ''}" data-day="${ymd(d)}">${Array.from({ length: (HEND - HSTART) }, () => `<div class="slot"></div>`).join('')}${evs}${nl2}</div>`;
  }).join('');
  html += `</div></div>`;
  return { html, items, bind: root => bindTimeGrid(root, items) };
}
function bindTimeGrid(root, items) {
  $$('[data-ci]', root).forEach(el => { if (!el.dataset.drag) el.onclick = e => { e.stopPropagation(); openCalItem(items[+el.dataset.ci]); }; });
  $$('.col[data-day]', root).forEach(col => col.addEventListener('click', e => {
    if (e.target.closest('.ev')) return; const r = col.getBoundingClientRect(); const hr = HSTART + Math.floor(((e.clientY - r.top) / SLOT) * 2) / 2;
    const hh = Math.floor(hr), mm = hr % 1 ? 30 : 0; openEntry(null, { type: 'meeting', start: `${col.dataset.day}T${pad(hh)}:${pad(mm)}`, end: `${col.dataset.day}T${pad(Math.min(23, hh + 1))}:${pad(mm)}` });
  }));
  // drag to move entries
  $$('.ev[data-drag]', root).forEach(el => el.addEventListener('pointerdown', e => {
    if (e.button !== 0) return; const it = items[+el.dataset.ci]; const en = it.ref; if (!S.canWrite) { openEntry(en); return; }
    const sx = e.clientX, sy = e.clientY; let moved = false, tgtDay = null, dMin = 0; const cols = $$('.col[data-day]', root);
    el.setPointerCapture(e.pointerId);
    const mv = ev => { const dx = ev.clientX - sx, dy = ev.clientY - sy; if (!moved && Math.hypot(dx, dy) < 5) return; moved = true; el.classList.add('drag');
      dMin = Math.round((dy / SLOT) * 60 / 15) * 15; el.style.transform = `translateY(${dMin / 60 * SLOT}px)`;
      const c = cols.find(c => { const r = c.getBoundingClientRect(); return ev.clientX >= r.left && ev.clientX < r.right; }); tgtDay = c ? c.dataset.day : null;
      cols.forEach(x => x.style.outline = x.dataset.day === tgtDay && tgtDay !== ymd(it.s) ? '2px dashed var(--line2)' : ''); };
    const up = async () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); cols.forEach(x => x.style.outline = '');
      if (!moved) { openEntry(en); return; }
      const s = parseD(en.start), dur = (parseD(en.end) || new Date(+s + 3600e3)) - s;
      let ns = new Date(+s + dMin * 60000); if (tgtDay) { const t = parseD(tgtDay); ns = new Date(t.getFullYear(), t.getMonth(), t.getDate(), ns.getHours(), ns.getMinutes()); }
      const ne = new Date(+ns + dur);
      try { await patch('entries/' + en.id, { start: ymd(ns) + 'T' + hm(ns), end: ymd(ne) + 'T' + hm(ne) }); toast('Déplacé au ' + fmt(ns, { weekday: 'long', hour: '2-digit', minute: '2-digit' })); } catch (e) { scheduleRender(); } };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }));
  const sc = root.querySelector('.weekscroll'); if (sc && !sc.dataset.init && sc.scrollTop === 0) { sc.dataset.init = 1; sc.scrollTop = (8 - HSTART) * SLOT; }
}

/* Month grid */
function monthGrid(anchor, scope, mini) {
  const f = new Date(anchor.getFullYear(), anchor.getMonth(), 1), first = startOfWeek(f); const items = calItems(first, addDays(first, 42), scope);
  const cells = []; for (let i = 0; i < 42; i++) cells.push(addDays(first, i));
  const now = new Date(); const wd = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
  const html = `<div class="month ${mini ? 'mini' : ''}">${wd.map(w => `<div class="wd">${mini ? w[0].toUpperCase() : w}</div>`).join('')}${cells.map(d => {
    const de = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59); const its = items.filter(it => it.s <= de && it.e >= d);
    if (mini) return `<div class="dc ${d.getMonth() !== anchor.getMonth() ? 'out' : ''} ${sameDay(d, now) ? 'today' : ''}" data-d="${ymd(d)}"><span class="dn">${d.getDate()}</span><span class="dots">${its.slice(0, 3).map(it => `<i class="${it.cls}" style="background:currentColor"></i>`).join('')}</span></div>`;
    return `<div class="dc ${d.getMonth() !== anchor.getMonth() ? 'out' : ''} ${sameDay(d, now) ? 'today' : ''}" data-d="${ymd(d)}"><span class="dn">${d.getDate()}</span>${its.slice(0, 3).map(it => `<div class="chipev ${it.cls}" data-ci="${items.indexOf(it)}">${!it.allDay ? hm(it.s) + ' ' : ''}${h(it.title)}</div>`).join('')}${its.length > 3 ? `<div class="more">+${its.length - 3} autres</div>` : ''}</div>`;
  }).join('')}</div>`;
  return { html, bind: (root, onDay) => {
    $$('[data-ci]', root).forEach(el => el.onclick = e => { e.stopPropagation(); openCalItem(items[+el.dataset.ci]); });
    $$('.dc[data-d]', root).forEach(el => el.onclick = () => onDay(el.dataset.d));
  } };
}

/* Agenda list (upcoming) */
function agendaList(from, days, scope) {
  const items = calItems(from, addDays(from, days), scope); if (!items.length) return { html: '<div class="empty">Rien de prévu sur cette période.</div>', bind: () => { } };
  let last = ''; const html = items.map((it, i) => { const k = ymd(it.s); const head = k !== last ? `<div class="day-sep" style="text-align:left;padding:0 18px;margin-top:14px">${h(cap(fDay(it.s)))}</div>` : ''; last = k;
    return head + `<div class="trow" data-ci="${i}"><span class="pill ${it.cls} nodot">${it.kind === 'event' ? 'Événement' : it.kind === 'task' ? 'Échéance' : h((LBL.etype[it.ref.type] || LBL.etype.meeting)[0])}</span><span class="tt">${h(it.title)}</span><span class="due">${it.allDay ? 'journée' : hm(it.s) + '–' + hm(it.e)}</span></div>`; }).join('');
  return { html, bind: root => $$('[data-ci]', root).forEach(el => el.onclick = () => openCalItem(items[+el.dataset.ci])) };
}

/* Calendar view */
VIEWS.calendar = (id, el) => {
  const u = S.ui; u.cv = u.cv || store.get('cv', 'week'); u.ca = u.ca || new Date(); u.cs = u.cs || 'mine';
  const a = u.ca; let title = '';
  if (u.cv === 'month') title = fmt(a, { month: 'long', year: 'numeric' });
  else if (u.cv === 'day') title = fDay(a);
  else if (u.cv === 'week') { const f = startOfWeek(a), l = addDays(f, 6); title = `${fmt(f, { day: 'numeric', month: 'short' })} – ${fmt(l, { day: 'numeric', month: 'short', year: 'numeric' })}`; }
  else title = 'À venir — 60 prochains jours';
  const body = u.cv === 'month' ? monthGrid(a, u.cs) : u.cv === 'agenda' ? agendaList(new Date(), 60, u.cs) : timeGrid({ anchor: a, days: u.cv === 'day' ? 1 : 7, scope: u.cs, scrollKey: 'cal' });
  el.innerHTML = `<div class="wrap"><div class="page-h"><div><h1>${h(cap(title))}</h1><p>Réunions, rendez-vous, échéances et événements de l’agence.</p></div>
   <div class="row"><button class="btn pri" id="cNew">${ic('plus')}Nouveau rendez-vous</button></div></div>
   <div class="toolbar"><div class="seg">${[['day', 'Jour'], ['week', 'Semaine'], ['month', 'Mois'], ['agenda', 'À venir']].map(([k, l]) => `<button data-cv="${k}" class="${u.cv === k ? 'on' : ''}">${l}</button>`).join('')}</div>
   ${u.cv !== 'agenda' ? `<div class="row"><button class="btn icon" data-nav="-1" aria-label="Précédent">${ic('left')}</button><button class="btn" data-nav="0">Aujourd’hui</button><button class="btn icon" data-nav="1" aria-label="Suivant">${ic('right')}</button></div>` : ''}
   <span class="grow"></span>${gAvail() ? `<button class="btn ${gcalOn() ? 'pri' : ''}" id="gcT">${ic('cal')}${gcalOn() ? 'Google Agenda affiché' : 'Afficher mon Google Agenda'}</button>` : ''}<div class="seg"><button data-cs="mine" class="${u.cs === 'mine' ? 'on' : ''}">Mon agenda</button><button data-cs="team" class="${u.cs === 'team' ? 'on' : ''}">Toute l’équipe</button></div></div>
   <div class="card" id="calBody" style="overflow:hidden">${body.html}</div>
   <div class="row small muted" style="margin-top:10px;gap:14px">${Object.values(LBL.etype).map(([l, c]) => `<span class="pill ${c}">${l}</span>`).join('')}<span class="pill t-mauve">Événement</span><span class="pill t-ochre">Échéance de tâche</span>${gcalOn() ? '<span class="pill t-stone">Mon Google Agenda</span>' : ''}</div></div>`;
  body.bind($('#calBody', el), d => { u.ca = parseD(d); u.cv = 'day'; renderAll(); });
  $$('[data-cv]', el).forEach(b => b.onclick = () => { u.cv = b.dataset.cv; store.set('cv', u.cv); renderAll(); });
  $$('[data-cs]', el).forEach(b => b.onclick = () => { u.cs = b.dataset.cs; renderAll(); });
  $$('[data-nav]', el).forEach(b => b.onclick = () => { const n = +b.dataset.nav; if (!n) u.ca = new Date(); else if (u.cv === 'month') u.ca = new Date(a.getFullYear(), a.getMonth() + n, 1); else u.ca = addDays(a, n * (u.cv === 'day' ? 1 : 7)); renderAll(); });
  $('#cNew', el).onclick = () => openEntry(null, { type: 'meeting' });
  const gt = $('#gcT', el); gt && (gt.onclick = gcalToggle);
};

/* Entry (meeting, appointment, deadline, reminder) */
function openEntry(en, preset = {}) {
  const isNew = !en; const now = new Date(); now.setMinutes(now.getMinutes() < 30 ? 30 : 60, 0, 0);
  const d = Object.assign({ title: '', type: 'meeting', start: ymd(now) + 'T' + hm(now), end: ymd(new Date(+now + 3600e3)) + 'T' + hm(new Date(+now + 3600e3)), allDay: false, location: '', link: '', desc: '', participants: [S.me.id], eventId: '', reminder: 30, private: false }, en || {}, isNew ? preset : {});
  const mine = isNew || d.createdBy === S.me.id || isMgr() || (d.participants || []).includes(S.me.id);
  let parts = [...(d.participants || [])];
  const evOpts = visEvents().sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(e => `<option value="${h(e.id)}" ${d.eventId === e.id ? 'selected' : ''}>${h(e.name)}</option>`).join('');
  modal({ title: isNew ? 'Nouveau rendez-vous' : 'Rendez-vous', body: `
    <input class="in" id="eT" placeholder="Titre" value="${h(d.title)}" style="font-size:17px;font-weight:550">
    <div class="grid2"><label class="f">Type<select class="in" id="eTy">${Object.entries(LBL.etype).map(([k, [l]]) => `<option value="${k}" ${d.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f">Événement lié<select class="in" id="eEv"><option value="">Aucun</option>${evOpts}</select></label></div>
    <div class="grid3"><label class="f">Date<input type="date" class="in" id="eD" value="${h(d.start.slice(0, 10))}"></label><label class="f">Début<input type="time" class="in" id="eS" value="${h(d.start.slice(11, 16))}"></label><label class="f">Fin<input type="time" class="in" id="eE" value="${h((d.end || '').slice(11, 16))}"></label></div>
    <label class="row small"><input type="checkbox" id="eAD" ${d.allDay ? 'checked' : ''}> Toute la journée</label>
    <div class="grid2"><label class="f">Lieu<input class="in" id="eL" value="${h(d.location)}" placeholder="Adresse ou salle"></label><label class="f">Lien de visio<input class="in" id="eLk" value="${h(d.link)}" placeholder="https://"></label></div>
    <label class="f">Description<textarea class="in" id="eDs">${h(d.desc)}</textarea></label>
    <div class="grid2"><div class="f"><span class="small muted" style="font-weight:500">Participants</span><div class="row"><span id="eP"></span><button class="btn sm" id="ePb">${ic('plus')}Ajouter</button></div></div>
    <label class="f">Rappel<select class="in" id="eR">${[[0, 'Aucun'], [10, '10 min avant'], [30, '30 min avant'], [60, '1 h avant'], [180, '3 h avant'], [1440, '1 jour avant']].map(([v, l]) => `<option value="${v}" ${+d.reminder === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <label class="row small"><input type="checkbox" id="ePr" ${d.private ? 'checked' : ''}> Privé (visible uniquement par les participants)</label>
    ${window.HQ_STANDALONE ? `<p class="small muted" style="margin:0">${ic('cal')} Synchronisé automatiquement avec le Google Agenda de chaque participant.${!isNew && d.location ? ` <a target="_blank" rel="noopener" href="${h(mapsUrl(d.location))}">Voir le lieu sur Maps</a>` : ''}</p>` : !isNew ? `<div class="row">${gAvail() ? `<button class="btn" id="eG">${ic('cal')}Ajouter à mon Google Agenda</button>` : ''}<a class="btn" target="_blank" rel="noopener" href="${h(gcalTemplateUrl({ title: d.title, s: parseD(d.start), e: parseD(d.end), allDay: d.allDay, details: d.desc, location: d.location || d.link }))}">${ic('out')}${gAvail() ? 'Ouvrir dans Google Agenda' : 'Ajouter à Google Agenda'}</a>${d.location ? `<a class="btn" target="_blank" rel="noopener" href="${h(mapsUrl(d.location))}">${ic('pin')}Maps</a>` : ''}</div>` : (gAvail() ? `<label class="row small"><input type="checkbox" id="eGc"> Ajouter aussi à mon Google Agenda</label>` : '')}
    ${!isNew && d.link && safeUrl(d.link) ? `<a class="btn" href="${h(safeUrl(d.link))}" target="_blank" rel="noopener">${ic('video')}Rejoindre la visio</a>` : ''}`,
    foot: `${!isNew && mine ? `<button class="btn danger left" data-del>${ic('trash')}Supprimer</button>` : ''}<button class="btn" data-c>Annuler</button>${mine ? `<button class="btn pri" data-s>${isNew ? 'Créer' : 'Enregistrer'}</button>` : ''}`,
    onMount: (m, close) => {
      const drawP = () => { m.querySelector('#eP').innerHTML = parts.length ? avatars(parts, 8) : '<span class="faint small">Personne</span>'; };
      drawP(); m.querySelector('#ePb').onclick = e => { e.preventDefault(); pickPeople(e.currentTarget, parts, v => { parts = v; drawP(); }); };
      const ad = m.querySelector('#eAD'); const syncAD = () => { m.querySelector('#eS').disabled = m.querySelector('#eE').disabled = ad.checked; }; ad.onchange = syncAD; syncAD();
      m.querySelector('[data-c]').onclick = close;
      const eg = m.querySelector('#eG'); eg && (eg.onclick = e => addToGcal({ title: d.title, s: parseD(d.start), e: parseD(d.end), allDay: d.allDay, details: d.desc + (d.link ? '\n' + d.link : ''), location: d.location }, e.currentTarget));
      const del_ = m.querySelector('[data-del]'); del_ && (del_.onclick = async () => { if (await confirmBox('Supprimer ce rendez-vous ?')) { del('entries/' + en.id).then(() => { toast('Rendez-vous supprimé'); close(); }).catch(() => { }); } });
      const sv = m.querySelector('[data-s]'); sv && (sv.onclick = async () => {
        const g = s => m.querySelector(s).value.trim(); const title = g('#eT'); if (!title) { m.querySelector('#eT').focus(); toast('Ajoutez un titre', 1); return; }
        const day = g('#eD') || today(); const allDay = ad.checked; let s = allDay ? '00:00' : (g('#eS') || '09:00'), e = allDay ? '23:59' : (g('#eE') || s); if (e < s) e = s;
        const data = Object.assign({}, en || {}, { title, type: g('#eTy'), eventId: g('#eEv'), start: day + 'T' + s, end: day + 'T' + e, allDay, location: g('#eL'), link: g('#eLk'), desc: m.querySelector('#eDs').value, participants: parts, reminder: +g('#eR'), private: m.querySelector('#ePr').checked, updatedAt: Date.now() });
        delete data.id; if (isNew) { data.createdBy = S.me.id; data.createdAt = Date.now(); }
        const id = isNew ? nid() : en.id;
        const gc = m.querySelector('#eGc'); if (gc && gc.checked) addToGcal({ title, s: parseD(data.start), e: parseD(data.end), allDay, details: data.desc + (data.link ? '\n' + data.link : ''), location: data.location });
        try { await put('entries/' + id, data); const added = parts.filter(p => !(en && (en.participants || []).includes(p))); notify(added, 'invite', `vous invite : ${title} (${fmt(parseD(data.start), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })})`, 'entry:' + id); toast(isNew ? 'Rendez-vous créé' : 'Enregistré'); close(); } catch (e) { }
      });
    } });
}
