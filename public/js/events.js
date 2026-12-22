/* Steffy Party HQ — événements : liste, espace dédié, production, invités, budget, documents */
'use strict';
const initials = s => String(s || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
const coverTint = e => { let n = 0; for (const ch of String(e.id || e.name || '')) n = (n * 31 + ch.charCodeAt(0)) >>> 0; return 'c' + (n % 4); };
const coverHtml = (e, withPill) => `<div class="cover ${e.cover ? '' : coverTint(e)}">${e.cover ? `<img src="${h(blobUrl(e.cover))}" alt="" loading="lazy">` : `<div class="ph">${h(initials(e.name))}</div>`}${withPill ? pill(LBL.estatus, e.status) : ''}</div>`;
const evWhen = e => { if (!e.date) return 'Date à définir'; let s = fmt(parseD(e.date), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); if (e.endDate && e.endDate !== e.date) s += ' → ' + fShort(e.endDate); if (e.start) s += ' · ' + e.start + (e.end ? '–' + e.end : ''); return s; };
const canEditEvent = e => isMgr() || (e.team || []).includes(S.me.id);
const clientLabel = e => { const c = e.clientId && ctById(e.clientId); return c ? c.name : (e.clientName || ''); };
function eventCard(e) {
  return `<div class="card ecard" data-go="event-${h(e.id)}">${coverHtml(e, true)}<div class="meta"><h3>${h(e.name)}</h3><span class="muted">${ic('cal')}${h(evWhen(e))}</span>${e.venue ? `<span class="muted">${ic('pin')}${h(e.venue)}</span>` : ''}<div class="row" style="justify-content:space-between;margin-top:4px"><span class="small faint">${h([e.category, clientLabel(e)].filter(Boolean).join(' · '))}</span>${avatars(e.team || [], 4)}</div></div></div>`;
}

VIEWS.events = (id, el) => {
  const f = S.ui.ef = S.ui.ef || { v: store.get('ev', 'cards'), st: 'all', per: 'upcoming', cat: 'all', q: '' };
  let list = visEvents().filter(e => (f.st === 'all' || e.status === f.st) && (f.cat === 'all' || e.category === f.cat) && (!f.q || norm([e.name, e.venue, clientLabel(e), e.category, e.address].join(' ')).includes(norm(f.q))));
  const td = today();
  if (f.per === 'upcoming') list = list.filter(e => !e.date || (e.endDate || e.date) >= td).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  else if (f.per === 'past') list = list.filter(e => e.date && (e.endDate || e.date) < td).sort((a, b) => b.date.localeCompare(a.date));
  else list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const cats = [...new Set(S.events.map(e => e.category).filter(Boolean))];
  el.innerHTML = `<div class="wrap"><div class="page-h"><div><h1>Événements</h1><p>${visEvents().filter(e => e.status !== 'done' && e.status !== 'cancelled').length} en préparation · ${visEvents().length} au total${isMgr() ? '' : ' (ceux auxquels vous êtes assigné·e)'}</p></div>${isMgr() ? `<button class="btn pri" id="evNew">${ic('plus')}Nouvel événement</button>` : ''}</div>
  <div class="toolbar"><div class="seg"><button data-v="cards" class="${f.v === 'cards' ? 'on' : ''}">Cartes</button><button data-v="table" class="${f.v === 'table' ? 'on' : ''}">Tableau</button></div>
   <div class="seg">${[['upcoming', 'À venir'], ['past', 'Passés'], ['all', 'Tous']].map(([k, l]) => `<button data-per="${k}" class="${f.per === k ? 'on' : ''}">${l}</button>`).join('')}</div>
   <select class="in" data-f="st" style="width:auto;min-height:36px;padding:6px 10px"><option value="all">Tous statuts</option>${Object.entries(LBL.estatus).map(([k, [l]]) => `<option value="${k}" ${f.st === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
   <select class="in" data-f="cat" style="width:auto;min-height:36px;padding:6px 10px"><option value="all">Toutes catégories</option>${cats.map(c => `<option ${f.cat === c ? 'selected' : ''}>${h(c)}</option>`).join('')}</select>
   <input class="in grow" data-k="evq" placeholder="Rechercher un événement, un lieu, un client…" value="${h(f.q)}" style="min-height:36px;max-width:340px"></div>
  ${!list.length ? `<div class="card"><div class="empty">${visEvents().length ? 'Aucun événement ne correspond.' : 'Aucun événement pour l’instant.' + (isMgr() ? ' Créez le premier avec « Nouvel événement ».' : '')}</div></div>` :
    f.v === 'cards' ? `<div class="ecards">${list.map(eventCard).join('')}</div>` :
      `<div class="card tblwrap"><table class="tbl stackm"><thead><tr><th>Événement</th><th>Date</th><th>Lieu</th><th>Client</th><th>Statut</th><th>Tâches</th><th>Équipe</th></tr></thead><tbody>${list.map(e => { const ts = S.tasks.filter(t => t.eventId === e.id); return `<tr class="click" data-go="event-${h(e.id)}"><td><b style="font-weight:550">${h(e.name)}</b><div class="small faint">${h(e.category || '')}</div></td><td class="nowrap">${h(e.date ? fDate(e.date) : '—')}</td><td>${h(e.venue || '—')}</td><td>${h(clientLabel(e) || '—')}</td><td>${pill(LBL.estatus, e.status)}</td><td class="nowrap">${ts.filter(t => t.status === 'done').length}/${ts.length}</td><td>${avatars(e.team || [], 4)}</td></tr>`; }).join('')}</tbody></table></div>`}</div>`;
  $$('[data-v]', el).forEach(b => b.onclick = () => { f.v = b.dataset.v; store.set('ev', f.v); renderAll(); });
  $$('[data-per]', el).forEach(b => b.onclick = () => { f.per = b.dataset.per; renderAll(); });
  $$('[data-f]', el).forEach(s => s.onchange = () => { f[s.dataset.f] = s.value; renderAll(); });
  const q = el.querySelector('[data-k=evq]'); q.oninput = debounce(() => { f.q = q.value; renderAll(); }, 150);
  const nb = $('#evNew', el); nb && (nb.onclick = () => openEventForm());
};

/* Create / edit event */
function openEventForm(ev) {
  const isNew = !ev; const d = Object.assign({ name: '', category: '', status: 'planning', date: '', endDate: '', start: '', end: '', venue: '', address: '', city: '', clientId: '', clientName: '', description: '', objectives: '', team: [S.me.id], cover: '' }, ev || {});
  let team = [...(d.team || [])], cover = d.cover;
  const clients = S.contacts.filter(c => c.cat === 'client').sort((a, b) => a.name.localeCompare(b.name));
  const cats = [...new Set(LBL.ecat.concat(S.events.map(x => x.category).filter(Boolean)))];
  modal({ title: isNew ? 'Nouvel événement' : 'Modifier l’événement', wide: true, body: `
   <div class="grid2"><label class="f">Nom de l’événement<input class="in" id="fN" value="${h(d.name)}" placeholder="ex. Release party Salomon"></label>
   <div class="f"><label class="f" for="fCs">Catégorie</label><select class="in" id="fCs"><option value="">— Choisir —</option>${cats.map(c => `<option ${d.category === c ? 'selected' : ''}>${h(c)}</option>`).join('')}<option value="__new">+ Nouvelle catégorie…</option></select><input class="in" id="fC" value="" placeholder="Nom de la nouvelle catégorie" style="display:none;margin-top:6px"></div></div>
   <div class="grid3"><label class="f">Date de début<input type="date" class="in" id="fD" value="${h(d.date)}"></label><label class="f">Date de fin<input type="date" class="in" id="fDe" value="${h(d.endDate)}"></label><label class="f">Statut<select class="in" id="fS">${Object.entries(LBL.estatus).map(([k, [l]]) => `<option value="${k}" ${d.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
   <div class="grid3"><label class="f">Heure de début<input type="time" class="in" id="fT1" value="${h(d.start)}"></label><label class="f">Heure de fin<input type="time" class="in" id="fT2" value="${h(d.end)}"></label><label class="f">Ville<input class="in" id="fCi" value="${h(d.city)}"></label></div>
   <div class="grid2"><label class="f">Lieu<input class="in" id="fV" value="${h(d.venue)}" placeholder="Nom du lieu"></label><label class="f">Adresse complète<input class="in" id="fA" value="${h(d.address)}" placeholder="Numéro, rue, code postal, ville"><a id="fAm" class="small" target="_blank" rel="noopener" href="#" style="display:none">${ic('pin')} Vérifier l’adresse sur Google Maps</a></label></div>
   <div class="grid2"><label class="f">Client / marque (base contacts)<select class="in" id="fCl"><option value="">— Saisie libre —</option>${clients.map(c => `<option value="${h(c.id)}" ${d.clientId === c.id ? 'selected' : ''}>${h(c.name)}${c.company && c.company !== c.name ? ' · ' + h(c.company) : ''}</option>`).join('')}</select></label>
   <label class="f">ou nom du client<input class="in" id="fCn" value="${h(d.clientName)}" placeholder="Si absent de la base"></label></div>
   <label class="f">Description<textarea class="in" id="fDs">${h(d.description)}</textarea></label>
   <label class="f">Objectifs<textarea class="in" id="fO" placeholder="Retombées presse visées, nombre d’invités, KPI…">${h(d.objectives)}</textarea></label>
   <div class="grid2"><div class="f"><span class="small muted" style="font-weight:500">Équipe assignée</span><div class="row"><span id="fTm"></span><button class="btn sm" id="fTmb">Choisir</button></div></div>
   <div class="f"><span class="small muted" style="font-weight:500">Image de couverture</span><div class="row"><span id="fCv"></span>${S.assets ? `<button class="btn sm" id="fCvb">${ic('upload')}Importer</button>` : '<span class="small faint">Envoi réservé aux contributeurs</span>'}</div></div></div>`,
    foot: `<button class="btn" data-c>Annuler</button><button class="btn pri" data-s>${isNew ? 'Créer l’événement' : 'Enregistrer'}</button>`,
    onMount: (m, close) => {
      const cs = m.querySelector('#fCs'), ci = m.querySelector('#fC'); cs.onchange = () => { ci.style.display = cs.value === '__new' ? '' : 'none'; if (cs.value === '__new') ci.focus(); };
      const ad = m.querySelector('#fA'), am = m.querySelector('#fAm'); const syncMap = () => { const v = ad.value.trim() || m.querySelector('#fV').value.trim(); am.style.display = v ? '' : 'none'; am.href = mapsUrl([m.querySelector('#fV').value.trim(), ad.value.trim()].filter(Boolean).join(', ')); }; ad.oninput = syncMap; m.querySelector('#fV').oninput = syncMap; syncMap();
      const dt = () => m.querySelector('#fTm').innerHTML = team.length ? avatars(team, 8) : '<span class="small faint">Personne</span>'; dt();
      const dc = () => m.querySelector('#fCv').innerHTML = cover ? `<img src="${h(blobUrl(cover))}" alt="" style="height:40px;border-radius:6px">` : '<span class="small faint">Aucune</span>'; dc();
      m.querySelector('#fTmb').onclick = e => pickPeople(e.currentTarget, team, v => { team = v; dt(); });
      const cb = m.querySelector('#fCvb'); cb && (cb.onclick = async () => { const fs = await uploadFiles(await pickFile(false, 'image/*')); if (fs[0]) { cover = fs[0].id; dc(); } });
      m.querySelector('[data-c]').onclick = close;
      m.querySelector('[data-s]').onclick = async () => {
        const g = s => m.querySelector(s).value.trim(); const name = g('#fN'); if (!name) { toast('Le nom est obligatoire', 1); return; }
        if (g('#fDe') && g('#fD') && g('#fDe') < g('#fD')) { toast('La date de fin est avant la date de début', 1); m.querySelector('#fDe').focus(); return; }
        const data = Object.assign({}, ev || {}, { name, category: cs.value === '__new' ? g('#fC') : cs.value, status: g('#fS'), date: g('#fD'), endDate: g('#fDe'), start: g('#fT1'), end: g('#fT2'), city: g('#fCi'), venue: g('#fV'), address: g('#fA'), clientId: g('#fCl'), clientName: g('#fCn'), description: m.querySelector('#fDs').value, objectives: m.querySelector('#fO').value, team, cover, updatedAt: Date.now() });
        delete data.id; if (isNew) Object.assign(data, { createdBy: S.me.id, createdAt: Date.now(), vendors: [], talent: [], sponsors: [], pr: [], runorder: [], tech: [], docs: [], logistics: {} });
        const id = isNew ? 'e' + nid() : ev.id;
        try { await put('events/' + id, data); const added = team.filter(u => !(ev && (ev.team || []).includes(u))); notify(added, 'assign', `vous a ajouté·e à l’équipe de « ${name} »`, 'event-' + id);
          if (isNew) { ensureEventChannel(Object.assign({ id }, data)); go('event-' + id); } toast(isNew ? 'Événement créé' : 'Événement mis à jour'); close(); } catch (e) { }
      };
    } });
}

/* ---------- Event workspace ---------- */
const ETABS = [['overview', 'Vue d’ensemble'], ['briefs', 'Briefs'], ['tasks', 'Tâches'], ['production', 'Production'], ['guests', 'Invités & RSVP'], ['budget', 'Budget'], ['chat', 'Discussion'], ['mail', 'Mails'], ['docs', 'Documents']];
const PSECS = [['logistics', 'Lieu & logistique', 'pin'], ['vendors', 'Prestataires', 'truck'], ['talent', 'Artistes, DJ & talents', 'music'], ['pr', 'RP & invitations', 'mic'], ['sponsors', 'Sponsors & partenariats', 'hand'], ['runorder', 'Planning & conducteur', 'clock'], ['tech', 'Fiche technique', 'cpu']];
VIEWS.event = (id, el) => {
  const e = evById(id);
  if (!e) { el.innerHTML = `<div class="wrap"><div class="card"><div class="empty">${S.loaded.events ? 'Événement introuvable ou supprimé.' : 'Chargement…'}<br><br><a class="btn" href="#events">Retour aux événements</a></div></div></div>`; return; }
  if (!canSeeEvent(e)) { el.innerHTML = `<div class="wrap"><div class="card"><div class="empty">Vous n’êtes pas assigné·e à cet événement.</div></div></div>`; return; }
  const tabs = ETABS.filter(([k]) => k !== 'budget' || S.canEdit); let tab = S.ui.etab; if (!tabs.find(t => t[0] === tab)) tab = 'overview';
  const ts = S.tasks.filter(t => t.eventId === e.id); const dn = ts.filter(t => t.status === 'done').length;
  const ch = S.channels.find(c => c.id === 'ev' + e.id); const un = ch && ch.lastAt && ch.lastUid !== S.me.id && ch.lastAt > (S.reads[ch.id] || 0);
  const compact = tab !== 'overview';
  el.innerHTML = `<div class="wrap"><div class="card ehero ${compact ? 'compact' : ''}">${compact ? '' : coverHtml(e)}<div class="info"><div class="row between"><span class="row">${pill(LBL.estatus, e.status)}${e.category ? `<span class="tag">${h(e.category)}</span>` : ''}</span>
    ${e.date && !window.HQ_STANDALONE ? `<span class="row"><a class="btn sm" target="_blank" rel="noopener" href="${h(gcalTemplateUrl(evGcal(e)))}">${ic('cal')}Google Agenda</a></span>` : ''}${canEditEvent(e) ? `<span class="row"><button class="btn sm" id="eEdit">${ic('edit')}Modifier</button>${isMgr() ? `<button class="btn sm ghost icon" id="eMore" aria-label="Plus">${ic('more')}</button>` : ''}</span>` : ''}</div>
    <div class="row" style="flex-wrap:nowrap;gap:14px">${compact ? `<div class="erow" style="padding:0;border:0;cursor:default"><div class="th">${e.cover ? `<img src="${h(blobUrl(e.cover))}" alt="">` : h(initials(e.name))}</div></div>` : ''}<div><h1>${h(e.name)}</h1>${compact ? `<div class="muted small" style="margin-top:4px">${h(evWhen(e))}${e.venue ? ' · ' + h(e.venue) : ''}</div>` : ''}</div></div>
    ${compact ? '' : `<dl class="kv"><dt>Quand</dt><dd>${h(evWhen(e))}</dd><dt>Lieu</dt><dd>${h(e.venue || '—')}${e.address ? `<br><span class="small muted">${h(e.address)}</span><br><span class="row" style="margin-top:6px"><a class="btn sm" href="${h(mapsUrl([e.venue, e.address].filter(Boolean).join(', ')))}" target="_blank" rel="noopener">${ic('pin')}Google Maps</a><a class="btn sm" href="${h(dirUrl([e.venue, e.address].filter(Boolean).join(', ')))}" target="_blank" rel="noopener">${ic('truck')}Itinéraire</a></span>` : ''}</dd>
    <dt>Client</dt><dd>${e.clientId && ctById(e.clientId) ? `<a href="#" data-ct="${h(e.clientId)}">${h(clientLabel(e))}</a>` : h(clientLabel(e) || '—')}</dd>
    <dt>Équipe</dt><dd class="row">${avatars(e.team || [], 8)}<span class="small muted">${h((e.team || []).map(pname).join(', ') || '—')}</span></dd>
    <dt>Avancement</dt><dd><div class="row"><div class="prog" style="flex:1"><i style="width:${ts.length ? dn / ts.length * 100 : 0}%"></i></div><span class="small muted">${dn}/${ts.length} tâches</span></div></dd></dl>`}</div></div>
   <div class="etabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}${k === 'chat' && un ? ' <span class="badge">•</span>' : ''}${k === 'tasks' ? ` <span class="faint">${ts.length - dn}</span>` : ''}</button>`).join('')}</div><div id="etab"></div></div>`;
  $$('[data-tab]', el).forEach(b => b.onclick = () => { S.ui.etab = b.dataset.tab; renderAll(); });
  const ed = $('#eEdit', el); ed && (ed.onclick = () => openEventForm(e));
  const mo = $('#eMore', el); mo && (mo.onclick = () => menu(mo, [
    { label: 'Dupliquer', icon: 'copy', fn: () => dupEvent(e) },
    ...Object.entries(LBL.estatus).map(([k, [l]]) => ({ label: 'Statut : ' + l, on: e.status === k, fn: () => patch('events/' + e.id, { status: k }).catch(() => { }) })),
    '-', { label: 'Supprimer l’événement', icon: 'trash', danger: true, fn: async () => { if (await confirmBox(`Supprimer « ${e.name} » ? Les tâches liées seront conservées mais détachées.`)) { await del('events/' + e.id).catch(() => { }); ts.forEach(t => patch('tasks/' + t.id, { eventId: '' }).catch(() => { })); go('events'); toast('Événement supprimé'); } } }], { right: true }));
  $$('[data-ct]', el).forEach(a => a.onclick = ev => { ev.preventDefault(); openContact(a.dataset.ct); });
  const box = $('#etab', el);
  ({ overview: evOverview, briefs: evBriefs, tasks: (b, e) => taskBoard(b, 'et' + e.id, S.tasks.filter(t => t.eventId === e.id), { noEvent: true, preset: { eventId: e.id } }), production: evProduction, guests: evGuests, budget: evBudget, chat: evChat, mail: evMail, docs: evDocs })[tab](box, e);
};
async function dupEvent(e) {
  const id = 'e' + nid(); const d = clean(e); delete d.id; Object.assign(d, { name: e.name + ' (copie)', status: 'planning', createdBy: S.me.id, createdAt: Date.now(), docs: [] });
  try { await put('events/' + id, d); ensureEventChannel(Object.assign({ id }, d)); go('event-' + id); toast('Événement dupliqué'); } catch (x) { }
}

function evOverview(b, e) {
  const ts = S.tasks.filter(t => t.eventId === e.id && t.status !== 'done').sort((a, b) => (a.due || '9').localeCompare(b.due || '9')).slice(0, 6);
  const ents = S.entries.filter(x => x.eventId === e.id && parseD(x.end || x.start) >= new Date()).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 5);
  const g = S.guests[e.id]; subGuests(e.id);
  const ro = (e.runorder || []).slice().sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const vend = (e.vendors || []); const vok = vend.filter(v => v.status === 'ok').length;
  b.innerHTML = `<div class="dash"><div class="stack" style="gap:20px">
   <div class="card"><div class="card-h"><h3>Description & objectifs</h3></div><div class="card-b"><p style="margin:0 0 10px;white-space:pre-wrap">${linkify(e.description || 'Pas encore de description.')}</p>${e.objectives ? `<div class="sect-t">Objectifs</div><p style="margin:0;white-space:pre-wrap">${linkify(e.objectives)}</p>` : ''}</div></div>
   <div class="card"><div class="card-h"><h3>Prochaines tâches</h3><button class="btn sm" data-tab2="tasks">Tout voir</button></div>${ts.length ? ts.map(taskRow).join('') : '<div class="empty">Aucune tâche ouverte.</div>'}</div>
   <div class="card"><div class="card-h"><h3>Conducteur</h3><button class="btn sm" data-sec="runorder">Modifier</button></div>${ro.length ? ro.map(r => `<div class="trow" style="cursor:default"><b class="nowrap" style="width:52px;font-variant-numeric:tabular-nums">${h(r.time || '—')}</b><span class="tt">${h(r.item || '')}</span>${r.owner ? avatar(r.owner) : ''}</div>`).join('') : '<div class="empty">Le déroulé n’est pas encore construit.</div>'}</div></div>
   <div class="dash-side">
   <div class="card"><div class="card-h"><h3>En chiffres</h3></div><div class="card-b grid2">
    <div><div class="stat n" style="padding:0;font:600 24px var(--fd)">${g ? g.filter(x => x.rsvp === 'yes' || x.rsvp === 'came').length : '…'}</div><div class="small muted">invités confirmés / ${g ? g.length : '…'}</div></div>
    <div><div style="font:600 24px var(--fd)">${vok}/${vend.length}</div><div class="small muted">prestataires confirmés</div></div>
    <div><div style="font:600 24px var(--fd)">${(e.talent || []).length}</div><div class="small muted">artistes & talents</div></div>
    <div><div style="font:600 24px var(--fd)">${(e.sponsors || []).filter(s => s.status === 'ok').length}</div><div class="small muted">sponsors confirmés</div></div></div></div>
   <div class="card"><div class="card-h"><h3>Rendez-vous liés</h3><button class="btn sm" id="ovEnt">${ic('plus')}</button></div>${ents.length ? ents.map(x => `<div class="trow" data-en="${h(x.id)}">${pill(LBL.etype, x.type)}<span class="tt">${h(x.title)}</span><span class="due">${h(fmt(parseD(x.start), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</span></div>`).join('') : '<div class="empty">Aucun rendez-vous lié.</div>'}</div>
   <div class="card"><div class="card-h"><h3>Lieu</h3><button class="btn sm" data-sec="logistics">Logistique</button></div><div class="card-b small"><b>${h(e.venue || 'Lieu à définir')}</b><br><span class="muted">${h(e.address || '')}</span>${(e.logistics || {}).capacity ? `<br>Capacité : ${h(e.logistics.capacity)}` : ''}</div></div></div></div>`;
  bindTaskRows(b);
  $$('[data-tab2]', b).forEach(x => x.onclick = () => { S.ui.etab = x.dataset.tab2; renderAll(); });
  $$('[data-sec]', b).forEach(x => x.onclick = () => { S.ui.etab = 'production'; S.ui.psec = x.dataset.sec; renderAll(); });
  $$('[data-en]', b).forEach(x => x.onclick = () => openEntry(S.entries.find(y => y.id === x.dataset.en)));
  $('#ovEnt', b).onclick = () => openEntry(null, { type: 'meeting', eventId: e.id, participants: [...new Set([S.me.id].concat(e.team || []))] });
}

/* ---------- Production ---------- */
const COLS = {
  vendors: [{ k: 'contact', l: 'Prestataire', t: 'contact', cat: 'supplier' }, { k: 'role', l: 'Mission', t: 'text' }, { k: 'status', l: 'Statut', t: 'status', map: 'lstatus' }, { k: 'note', l: 'Notes', t: 'text' }],
  talent: [{ k: 'contact', l: 'Artiste / talent', t: 'contact', cat: 'supplier,pr' }, { k: 'role', l: 'Rôle (DJ set, live…)', t: 'text' }, { k: 'slot', l: 'Créneau', t: 'text', w: 110 }, { k: 'status', l: 'Statut', t: 'status', map: 'lstatus' }, { k: 'rider', l: 'Rider / besoins', t: 'text' }],
  pr: [{ k: 'label', l: 'Action', t: 'text' }, { k: 'contact', l: 'Contact', t: 'contact', cat: 'pr,client' }, { k: 'channel', l: 'Canal', t: 'select', opts: ['Email', 'Instagram', 'Téléphone', 'Communiqué', 'Save the date', 'Invitation', 'Autre'] }, { k: 'date', l: 'Date', t: 'date', w: 140 }, { k: 'status', l: 'Statut', t: 'select', opts: ['À faire', 'Envoyé', 'Relancé', 'Confirmé', 'Publié'] }],
  sponsors: [{ k: 'contact', l: 'Marque partenaire', t: 'contact', cat: 'client' }, { k: 'deal', l: 'Contrepartie', t: 'text' }, { k: 'deliverables', l: 'Livrables', t: 'text' }, { k: 'status', l: 'Statut', t: 'status', map: 'lstatus' }],
  runorder: [{ k: 'time', l: 'Heure', t: 'time', w: 110 }, { k: 'end', l: 'Fin', t: 'time', w: 110 }, { k: 'item', l: 'Séquence', t: 'text' }, { k: 'where', l: 'Espace', t: 'text', w: 130 }, { k: 'owner', l: 'Responsable', t: 'person' }, { k: 'note', l: 'Notes', t: 'text' }],
  tech: [{ k: 'item', l: 'Matériel / besoin', t: 'text' }, { k: 'qty', l: 'Qté', t: 'text', w: 70 }, { k: 'provider', l: 'Fournisseur', t: 'contact', cat: 'supplier' }, { k: 'status', l: 'Statut', t: 'status', map: 'lstatus' }, { k: 'note', l: 'Notes', t: 'text' }]
};
function evProduction(b, e) {
  const sec = S.ui.psec || 'logistics';
  b.innerHTML = `<div class="prod"><div class="subnav">${PSECS.map(([k, l, i]) => `<button class="nav ${sec === k ? 'on' : ''}" data-ps="${k}">${ic(i)}${l}${k !== 'logistics' ? `<span class="faint small" style="margin-left:auto">${(e[k] || []).length || ''}</span>` : ''}</button>`).join('')}</div><div id="psec"></div></div>`;
  $$('[data-ps]', b).forEach(x => x.onclick = () => { S.ui.psec = x.dataset.ps; renderAll(); });
  const box = $('#psec', b);
  if (sec === 'logistics') evLogistics(box, e); else listEditor(box, e, sec);
}
function evLogistics(b, e) {
  const L = e.logistics || {}; const ro = !canEditEvent(e);
  const F = [['capacity', 'Capacité', 'ex. 250 debout'], ['access', 'Accès & horaires lieu', 'Badge, code, interphone…'], ['loadin', 'Montage', 'ex. J-1 14h–22h'], ['loadout', 'Démontage', 'ex. J+1 avant 10h'], ['venueContact', 'Contact sur place', 'Régisseur du lieu, téléphone'], ['parking', 'Livraisons & parking', ''], ['security', 'Sécurité & accueil', 'Agents, vestiaire, hôtesses'], ['insurance', 'Autorisations & assurances', 'Déclarations, licence, SACEM…']];
  b.innerHTML = `<div class="card"><div class="card-h"><h3>Lieu & logistique</h3><span class="small faint">Enregistrement automatique</span></div><div class="card-b stack">
   ${e.address ? `<div class="row"><a class="btn sm" href="${h(mapsUrl([e.venue, e.address].filter(Boolean).join(', ')))}" target="_blank" rel="noopener">${ic('pin')}Ouvrir dans Google Maps</a><a class="btn sm" href="${h(dirUrl([e.venue, e.address].filter(Boolean).join(', ')))}" target="_blank" rel="noopener">${ic('truck')}Itinéraire</a></div>` : ''}
   <div class="grid2"><label class="f">Lieu<input class="in" data-ev="venue" data-k="lv" value="${h(e.venue || '')}" ${ro ? 'disabled' : ''}></label><label class="f">Adresse<input class="in" data-ev="address" data-k="la" value="${h(e.address || '')}" ${ro ? 'disabled' : ''}></label></div>
   <div class="grid2">${F.map(([k, l, p]) => `<label class="f">${l}<input class="in" data-lg="${k}" data-k="lg${k}" value="${h(L[k] || '')}" placeholder="${h(p)}" ${ro ? 'disabled' : ''}></label>`).join('')}</div>
   <label class="f">Notes logistiques<textarea class="in" data-lg="notes" data-k="lgnotes" ${ro ? 'disabled' : ''}>${h(L.notes || '')}</textarea></label></div></div>`;
  $$('[data-ev]', b).forEach(i => i.onchange = () => patch('events/' + e.id, { [i.dataset.ev]: i.value.trim() }).catch(() => { }));
  $$('[data-lg]', b).forEach(i => i.onchange = () => patch('events/' + e.id, { logistics: { [i.dataset.lg]: i.value } }).catch(() => { }));
}
function listEditor(b, e, field) {
  const cols = COLS[field]; const rowsArr = e[field] || []; const ro = !canEditEvent(e); const title = PSECS.find(p => p[0] === field)[1];
  const save = arr => patch('events/' + e.id, { [field]: arr }).catch(() => { });
  const ctCol = cols.find(c => c.t === 'contact');
  const cell = (r, i, c) => {
    const v = r[c.k] || ''; const dis = ro ? 'disabled' : '';
    if (c.t === 'contact') { const ct = r.contactId && ctById(r.contactId); return ct ? `<span class="row" style="flex-wrap:nowrap"><a href="#" data-oc="${h(ct.id)}" style="font-weight:550">${h(ct.name)}</a>${ct.sub ? `<span class="faint small">${h(ct.sub)}</span>` : ''}${ct.email ? `<a class="btn sm ghost icon" href="mailto:${h(ct.email)}" title="${h(ct.email)}">${ic('mail')}</a>` : ''}</span>` : `<input class="cell-in" data-c="${i}:${c.k}" data-k="${field}${i}${c.k}" value="${h(r.name || '')}" placeholder="Nom" ${dis}>`; }
    if (c.t === 'status') return `<select class="cell-in" data-c="${i}:${c.k}" ${dis}>${Object.entries(LBL[c.map]).map(([k, [l]]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    if (c.t === 'select') return `<select class="cell-in" data-c="${i}:${c.k}" ${dis}><option value=""></option>${c.opts.map(o => `<option ${v === o ? 'selected' : ''}>${h(o)}</option>`).join('')}</select>`;
    if (c.t === 'person') return `<select class="cell-in" data-c="${i}:${c.k}" ${dis}><option value="">—</option>${members().map(u => `<option value="${h(u)}" ${v === u ? 'selected' : ''}>${h(pname(u))}</option>`).join('')}</select>`;
    return `<input class="cell-in" type="${c.t === 'time' ? 'time' : c.t === 'date' ? 'date' : 'text'}" data-c="${i}:${c.k}" data-k="${field}${i}${c.k}" value="${h(v)}" ${dis}>`;
  };
  const order = field === 'runorder' ? rowsArr.map((r, i) => [r, i]).sort((a, b) => (a[0].time || '99').localeCompare(b[0].time || '99')) : rowsArr.map((r, i) => [r, i]);
  b.innerHTML = `<div class="card"><div class="card-h"><h3>${h(title)}</h3>${ro ? '' : `<span class="row">${ctCol ? `<button class="btn sm" id="leDb">${ic('book')}Depuis les contacts</button>` : ''}<button class="btn sm pri" id="leAdd">${ic('plus')}Ajouter une ligne</button></span>`}</div>
   ${rowsArr.length ? `<div class="tblwrap"><table class="tbl stackm"><thead><tr>${cols.map(c => `<th style="${c.w ? 'width:' + c.w + 'px' : ''}">${h(c.l)}</th>`).join('')}<th style="width:44px"></th></tr></thead><tbody>${order.map(([r, i]) => `<tr>${cols.map(c => `<td data-l="${h(c.l)}">${cell(r, i, c)}</td>`).join('')}<td>${ro ? '' : `<button class="btn sm ghost icon" data-rm="${i}" aria-label="Supprimer la ligne">${ic('trash')}</button>`}</td></tr>`).join('')}</tbody></table></div>` : `<div class="empty">Rien pour l’instant.${ctCol && !ro ? ' Ajoutez une ligne ou choisissez directement dans la base de contacts.' : ''}</div>`}</div>
   ${field === 'runorder' && rowsArr.length ? `<div class="row" style="margin-top:10px"><button class="btn sm" id="roCopy">${ic('copy')}Copier le conducteur</button></div>` : ''}`;
  $$('[data-c]', b).forEach(inp => inp.onchange = () => { const [i, k] = inp.dataset.c.split(':'); const arr = clean(e[field] || []); if (!arr[+i]) return; arr[+i][k === 'contact' ? 'name' : k] = inp.value; save(arr); });
  $$('[data-rm]', b).forEach(x => x.onclick = async () => { const arr = clean(e[field] || []); arr.splice(+x.dataset.rm, 1); save(arr); });
  $$('[data-oc]', b).forEach(a => a.onclick = ev => { ev.preventDefault(); openContact(a.dataset.oc); });
  const add = $('#leAdd', b); add && (add.onclick = () => { const r = { id: nid() }; cols.forEach(c => { if (c.t === 'status') r[c.k] = 'todo'; }); save(clean(e[field] || []).concat([r])); });
  const db_ = $('#leDb', b); db_ && (db_.onclick = () => pickContacts({ cats: ctCol.cat.split(','), title: 'Ajouter depuis les contacts', exclude: rowsArr.map(r => r.contactId).filter(Boolean) }, ids => { const arr = clean(e[field] || []); ids.forEach(cid => { const r = { id: nid(), contactId: cid }; cols.forEach(c => { if (c.t === 'status') r[c.k] = 'todo'; }); arr.push(r); }); save(arr); toast(ids.length + ' ajouté(s)'); }));
  const rc = $('#roCopy', b); rc && (rc.onclick = () => { const txt = order.map(([r]) => `${r.time || ''}${r.end ? '–' + r.end : ''}  ${r.item || ''}${r.where ? ' (' + r.where + ')' : ''}${r.owner ? ' — ' + pname(r.owner) : ''}`).join('\n'); navigator.clipboard.writeText(e.name + '\n' + txt).then(() => toast('Conducteur copié'), () => toast('Copie refusée', 1)); });
}

/* ---------- Guests ---------- */
function subGuests(eid) {
  if (S.guestSubs[eid]) return; S.guestSubs[eid] = true;
  S.db.collection(`events/${eid}/guests`).onSnapshot(s => { S.guests[eid] = rows(s); scheduleRender(); }, () => { S.guests[eid] = S.guests[eid] || []; scheduleRender(); });
}
const guestName = g => { const c = g.contactId && ctById(g.contactId); return c ? c.name : (g.name || 'Invité'); };
function evGuests(b, e) {
  subGuests(e.id); const all = S.guests[e.id]; const f = S.ui.gf = S.ui.gf || { q: '', list: 'all', rsvp: 'all' }; const ro = !canEditEvent(e);
  if (!all) { b.innerHTML = '<div class="loading"><div class="spin"></div></div>'; return; }
  const lists = [...new Set(['VIP', 'Presse', 'Influence', 'Partenaires', 'Liste A', 'Liste B'].concat(all.map(g => g.list).filter(Boolean)))];
  const gl = all.filter(g => (f.list === 'all' || g.list === f.list) && (f.rsvp === 'all' || g.rsvp === f.rsvp) && (!f.q || norm(guestName(g) + ' ' + ((ctById(g.contactId) || {}).company || '') + ' ' + (g.note || '')).includes(norm(f.q)))).sort((a, b) => guestName(a).localeCompare(guestName(b)));
  const cnt = k => all.filter(g => g.rsvp === k).length; const heads = all.reduce((n, g) => n + (g.rsvp === 'yes' || g.rsvp === 'came' ? 1 + (+g.plus || 0) : 0), 0);
  b.innerHTML = `<div class="stats">${[['Invités', all.length], ['Confirmés', cnt('yes') + cnt('came')], ['En attente', cnt('pending') + cnt('invited')], ['Personnes attendues (+1 inclus)', heads]].map(([l, n]) => `<div class="card stat"><div class="n">${n}</div><div class="l">${l}</div></div>`).join('')}</div>
   <div class="toolbar"><input class="in" data-k="gq" placeholder="Rechercher un invité" value="${h(f.q)}" style="max-width:240px;min-height:36px">
   <select class="in" data-gf="list" style="width:auto;min-height:36px;padding:6px 10px"><option value="all">Toutes les listes</option>${lists.map(l => `<option ${f.list === l ? 'selected' : ''}>${h(l)}</option>`).join('')}</select>
   <select class="in" data-gf="rsvp" style="width:auto;min-height:36px;padding:6px 10px"><option value="all">Tous RSVP</option>${Object.entries(LBL.rsvp).map(([k, [l]]) => `<option value="${k}" ${f.rsvp === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
   <span class="grow"></span><button class="btn" id="gExp">${ic('download')}Exporter</button>${ro ? '' : `<button class="btn" id="gNew">${ic('plus')}Nouvel invité</button><button class="btn pri" id="gDb">${ic('book')}Ajouter depuis la base RP</button>`}</div>
   <div class="card tblwrap">${gl.length ? `<table class="tbl stackm"><thead><tr><th>Nom</th><th>Société / média</th><th>Liste</th><th>RSVP</th><th class="num">+1</th><th>Notes</th><th></th></tr></thead><tbody>${gl.map(g => { const c = ctById(g.contactId) || {}; return `<tr><td data-l="Nom">${c.id ? `<a href="#" data-oc="${h(c.id)}" style="font-weight:550">${h(c.name)}</a>` : `<b style="font-weight:550">${h(g.name || '')}</b>`}${c.instagram ? ` <a href="${h(igUrl(c.instagram))}" target="_blank" rel="noopener" class="faint">${ic('insta')}</a>` : ''}<div class="small faint">${h([c.sub, c.city].filter(Boolean).join(' · '))}</div></td>
     <td data-l="Société">${h(c.company || g.company || '—')}</td>
     <td data-l="Liste"><input class="cell-in" list="gLists" data-g="${h(g.id)}:list" data-k="gl${h(g.id)}" value="${h(g.list || '')}" ${ro ? 'disabled' : ''} style="max-width:130px"></td>
     <td data-l="RSVP"><select class="cell-in" data-g="${h(g.id)}:rsvp" ${ro ? 'disabled' : ''}>${Object.entries(LBL.rsvp).map(([k, [l]]) => `<option value="${k}" ${g.rsvp === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
     <td data-l="+1" class="num"><input class="cell-in" type="number" min="0" max="9" data-g="${h(g.id)}:plus" data-k="gp${h(g.id)}" value="${h(g.plus || 0)}" style="width:56px;text-align:right" ${ro ? 'disabled' : ''}></td>
     <td data-l="Notes"><input class="cell-in" data-g="${h(g.id)}:note" data-k="gn${h(g.id)}" value="${h(g.note || '')}" ${ro ? 'disabled' : ''}></td>
     <td>${ro ? '' : `<button class="btn sm ghost icon" data-grm="${h(g.id)}" aria-label="Retirer">${ic('trash')}</button>`}</td></tr>`; }).join('')}</tbody></table><datalist id="gLists">${lists.map(l => `<option value="${h(l)}">`).join('')}</datalist>` : `<div class="empty">${all.length ? 'Aucun invité ne correspond.' : 'La liste d’invités est vide. Ajoutez des contacts de la base RP sans ressaisir leurs informations.'}</div>`}</div>`;
  const gq = b.querySelector('[data-k=gq]'); gq.oninput = debounce(() => { f.q = gq.value; renderAll(); }, 150);
  $$('[data-gf]', b).forEach(s => s.onchange = () => { f[s.dataset.gf] = s.value; renderAll(); });
  $$('[data-g]', b).forEach(i => i.onchange = () => { const [gid, k] = i.dataset.g.split(':'); patch(`events/${e.id}/guests/${gid}`, { [k]: k === 'plus' ? Math.max(0, +i.value || 0) : i.value, updatedAt: Date.now() }).catch(() => { }); });
  $$('[data-grm]', b).forEach(x => x.onclick = async () => { if (await confirmBox('Retirer cet invité de la liste ?', 'Retirer')) del(`events/${e.id}/guests/${x.dataset.grm}`).catch(() => { }); });
  $$('[data-oc]', b).forEach(a => a.onclick = ev => { ev.preventDefault(); openContact(a.dataset.oc); });
  const gdb = $('#gDb', b); gdb && (gdb.onclick = () => pickContacts({ cats: ['pr', 'client', 'supplier'], defCat: 'pr', title: 'Ajouter des invités', exclude: all.map(g => g.contactId).filter(Boolean), withList: lists }, (ids, list) => addGuests(e, ids, list)));
  const gn = $('#gNew', b); gn && (gn.onclick = () => openContactForm({ cat: 'pr' }, c => addGuests(e, [c.id], '')));
  $('#gExp', b).onclick = () => { const rows_ = [['Nom', 'Société', 'Catégorie', 'Ville', 'Email', 'Téléphone', 'Instagram', 'Liste', 'RSVP', '+1', 'Notes']].concat(gl.map(g => { const c = ctById(g.contactId) || {}; return [guestName(g), c.company || '', c.sub || '', c.city || '', c.email || '', c.phone || '', c.instagram || '', g.list || '', LBL.rsvp[g.rsvp] ? LBL.rsvp[g.rsvp][0] : '', g.plus || 0, g.note || '']; })); saveFile(`invites-${slug(e.name)}.csv`, toCSV(rows_), 'text/csv'); };
}
async function addGuests(e, ids, list) {
  const ex = new Set((S.guests[e.id] || []).map(g => g.contactId)); let n = 0;
  for (const cid of ids) { if (ex.has(cid)) continue; await put(`events/${e.id}/guests/g${nid()}`, { contactId: cid, list: list || '', rsvp: 'invited', plus: 0, note: '', addedBy: S.me.id, at: Date.now() }).catch(() => { }); n++; }
  toast(n + ' invité(s) ajouté(s)' + (ids.length - n ? ` · ${ids.length - n} déjà présent(s)` : ''));
}
const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'export';

/* ---------- Budget (administrateurs uniquement — protégé par la base) ---------- */
function evBudget(b, e) {
  const B = S.budgets[e.id] || { currency: 'EUR', clientBudget: 0, lines: [] }; const cur = B.currency || 'EUR';
  const save = d => put('budgets/' + e.id, Object.assign({}, clean(B), d, { updatedAt: Date.now(), updatedBy: S.me.id })).catch(() => { });
  const L = B.lines || []; const sp = L.reduce((n, l) => n + (+l.planned || 0), 0), sa = L.reduce((n, l) => n + (+l.actual || 0), 0), paid = L.filter(l => l.paid).reduce((n, l) => n + (+l.actual || +l.planned || 0), 0);
  const cats = ['Lieu', 'Traiteur & bar', 'Technique', 'Artistes & DJ', 'Décoration', 'Production', 'RP & invitations', 'Staff', 'Transport', 'Impression', 'Divers'];
  b.innerHTML = `<div class="row small muted" style="margin-bottom:12px">${ic('lock')} Visible uniquement par les administratrices (accès Éditeur). Les autres membres ne voient pas cet onglet.</div>
   <div class="bsum">${[['Budget client', money(B.clientBudget, cur), ''], ['Dépenses prévues / réelles', `${money(sp, cur)} / ${money(sa, cur)}`, ''], ['Marge estimée', money((+B.clientBudget || 0) - Math.max(sp, sa), cur), (+B.clientBudget || 0) - Math.max(sp, sa) < 0 ? 'color:var(--clay)' : 'color:var(--sage)']].map(([l, v, s]) => `<div class="card stat"><div class="l">${l}</div><div class="n money" style="font-size:22px;${s}">${v}</div></div>`).join('')}</div>
   <div class="card"><div class="card-h"><div class="row"><h3>Lignes de dépenses</h3><span class="small muted">payé : ${money(paid, cur)}</span></div><div class="row"><label class="row small">Budget client <input class="in" type="number" data-k="bcb" id="bCB" value="${h(B.clientBudget || '')}" style="width:130px;min-height:32px"></label><select class="in" id="bCur" style="width:auto;min-height:32px;padding:4px 8px">${['EUR', 'USD', 'GBP', 'CHF', 'AUD', 'CAD'].map(c => `<option ${cur === c ? 'selected' : ''}>${c}</option>`).join('')}</select><button class="btn sm pri" id="bAdd">${ic('plus')}Ligne</button></div></div>
   ${L.length ? `<div class="tblwrap"><table class="tbl stackm"><thead><tr><th>Poste</th><th>Libellé</th><th>Fournisseur</th><th class="num">Prévu</th><th class="num">Réel</th><th>Payé</th><th></th></tr></thead><tbody>${L.map((l, i) => `<tr>
    <td data-l="Poste"><select class="cell-in" data-b="${i}:cat"><option value=""></option>${cats.map(c => `<option ${l.cat === c ? 'selected' : ''}>${c}</option>`).join('')}</select></td>
    <td data-l="Libellé"><input class="cell-in" data-b="${i}:label" data-k="bl${i}" value="${h(l.label || '')}"></td>
    <td data-l="Fournisseur"><input class="cell-in" data-b="${i}:supplier" data-k="bs${i}" value="${h(l.supplier || '')}" list="bSup"></td>
    <td data-l="Prévu" class="num"><input class="cell-in" type="number" step="any" data-b="${i}:planned" data-k="bp${i}" value="${h(l.planned ?? '')}" style="text-align:right;width:110px"></td>
    <td data-l="Réel" class="num"><input class="cell-in" type="number" step="any" data-b="${i}:actual" data-k="ba${i}" value="${h(l.actual ?? '')}" style="text-align:right;width:110px"></td>
    <td data-l="Payé"><input type="checkbox" data-bp="${i}" ${l.paid ? 'checked' : ''} style="width:18px;height:18px"></td><td><button class="btn sm ghost icon" data-brm="${i}" aria-label="Supprimer">${ic('trash')}</button></td></tr>`).join('')}</tbody></table></div><datalist id="bSup">${S.contacts.filter(c => c.cat === 'supplier').map(c => `<option value="${h(c.name)}">`).join('')}</datalist>` : '<div class="empty">Aucune ligne de dépense.</div>'}</div>`;
  $('#bAdd', b).onclick = () => save({ lines: clean(L).concat([{ id: nid(), cat: '', label: '', planned: '', actual: '', paid: false }]) });
  $('#bCur', b).onchange = ev => save({ currency: ev.target.value });
  $('#bCB', b).onchange = ev => save({ clientBudget: +ev.target.value || 0 });
  $$('[data-b]', b).forEach(i => i.onchange = () => { const [ix, k] = i.dataset.b.split(':'); const ls = clean(L); ls[+ix][k] = ['planned', 'actual'].includes(k) ? (i.value === '' ? '' : +i.value) : i.value; save({ lines: ls }); });
  $$('[data-bp]', b).forEach(i => i.onchange = () => { const ls = clean(L); ls[+i.dataset.bp].paid = i.checked; save({ lines: ls }); });
  $$('[data-brm]', b).forEach(x => x.onclick = () => { const ls = clean(L); ls.splice(+x.dataset.brm, 1); save({ lines: ls }); });
}

/* ---------- Discussion ---------- */
function evChat(b, e) {
  const cid = 'ev' + e.id;
  if (!S.channels.find(c => c.id === cid)) { b.innerHTML = '<div class="loading"><div class="spin"></div>Préparation de la discussion…</div>'; if (S.loaded.channels) ensureEventChannel(e); return; }
  b.innerHTML = `<div class="card chat inevent"><div class="thread" id="evThr"></div></div>`;
  chatThread($('#evThr', b), cid, { inEvent: true });
}

/* ---------- Documents ---------- */
function evDocs(b, e) {
  const docs = (e.docs || []).slice().sort((a, b) => (b.at || 0) - (a.at || 0)); const ro = !canEditEvent(e);
  const tf = S.tasks.filter(t => t.eventId === e.id).flatMap(t => (t.files || []).map(f => Object.assign({ task: t }, f)));
  const kinds = ['Contrat', 'Devis', 'Brief', 'Moodboard', 'Plan', 'Fiche technique', 'Référence', 'Autre'];
  b.innerHTML = `<div class="card"><div class="card-h"><h3>Documents, contrats & références</h3>${ro ? '' : `<span class="row"><button class="btn sm" id="dLink">${ic('link')}Lien</button>${gAvail() ? `<button class="btn sm" id="dDrive">${ic('file')}Depuis Google Drive</button>` : ''}${S.assets ? `<button class="btn sm pri" id="dUp">${ic('upload')}Importer des fichiers</button>` : ''}</span>`}</div>
   ${docs.length ? `<div class="tblwrap"><table class="tbl stackm"><thead><tr><th>Document</th><th>Type</th><th>Ajouté par</th><th>Date</th><th></th></tr></thead><tbody>${docs.map((d, i) => `<tr><td data-l="Document">${fileChip(d)}</td><td data-l="Type"><select class="cell-in" data-dk="${h(d.did)}" ${ro ? 'disabled' : ''}><option value=""></option>${kinds.map(k => `<option ${d.kind === k ? 'selected' : ''}>${k}</option>`).join('')}</select></td><td data-l="Par">${avatar(d.by)} <span class="small">${h(pname(d.by))}</span></td><td data-l="Date" class="small muted nowrap">${h(d.at ? fmt(new Date(d.at), { day: 'numeric', month: 'short', year: 'numeric' }) : '')}</td><td>${ro ? '' : `<button class="btn sm ghost icon" data-drm="${h(d.did)}" aria-label="Retirer">${ic('trash')}</button>`}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Aucun document. Importez contrats, devis, briefs, plans ou références visuelles.</div>'}</div>
   ${tf.length ? `<div class="card" style="margin-top:16px"><div class="card-h"><h3>Pièces jointes des tâches</h3></div><div class="card-b">${tf.map(f => `<div class="row" style="margin-bottom:6px">${fileChip(f)}<span class="small faint">dans « ${h(f.task.title)} »</span></div>`).join('')}</div></div>` : ''}`;
  const saveDocs = arr => patch('events/' + e.id, { docs: arr }).catch(() => { });
  const up = $('#dUp', b); up && (up.onclick = async () => { const fs = await uploadFiles(await pickFile(true)); if (fs.length) saveDocs(clean(e.docs || []).concat(fs.map(f => Object.assign({ did: nid() }, f)))); });
  const dv = $('#dDrive', b); dv && (dv.onclick = () => drivePicker('Ajouter depuis Google Drive', fs => { saveDocs(clean(e.docs || []).concat(fs.map(f => ({ did: nid(), url: f.url, name: f.name, drive: true, kind: '', at: Date.now(), by: S.me.id })))); toast(fs.length + ' fichier(s) Drive ajouté(s)'); }));
  const lk = $('#dLink', b); lk && (lk.onclick = () => linkPrompt(l => saveDocs(clean(e.docs || []).concat([{ did: nid(), url: l.url, name: l.label || l.url, at: Date.now(), by: S.me.id }]))));
  $$('[data-dk]', b).forEach(s => s.onchange = () => saveDocs(clean(e.docs || []).map(d => d.did === s.dataset.dk ? Object.assign(d, { kind: s.value }) : d)));
  $$('[data-drm]', b).forEach(x => x.onclick = async () => { if (await confirmBox('Retirer ce document de l’événement ?', 'Retirer')) saveDocs(clean(e.docs || []).filter(d => d.did !== x.dataset.drm)); });
}

/* ---------- Mails (Gmail de la personne connectée) ---------- */
function evMail(b, e) {
  const cl = clientLabel(e); const terms = [e.name, cl].filter(Boolean).map(t => '"' + String(t).replace(/"/g, '') + '"');
  const q = S.ui['mq' + e.id] || terms.join(' OR ');
  b.innerHTML = `<div class="toolbar"><input class="in" data-k="mq${h(e.id)}" value="${h(q)}" style="flex:1;min-height:36px"><button class="btn" id="mqGo">${ic('search')}Chercher</button><button class="btn pri" id="mqNew">${ic('mail')}Nouveau brouillon</button></div><div id="mqRes"></div>
   <p class="small muted">Chacun voit ici les mails de <b>sa propre</b> boîte Gmail. Rien n’est partagé avec l’équipe.</p>`;
  gmailPanel($('#mqRes', b), 'ev' + e.id + '|' + q, q, 'Mails liés à l’événement');
  const inp = b.querySelector('[data-k^=mq]');
  $('#mqGo', b).onclick = () => { S.ui['mq' + e.id] = inp.value.trim(); renderAll(); gmailLoad('ev' + e.id + '|' + inp.value.trim(), inp.value.trim()); };
  inp.onkeydown = ev => { if (ev.key === 'Enter') $('#mqGo', b).click(); };
  $('#mqNew', b).onclick = () => { const c = e.clientId && ctById(e.clientId); gmailDraft({ to: c && c.email || '', subject: e.name }); };
}

const evGcal = e => { const allDay = !e.start; const s = parseD(e.date + (e.start ? 'T' + e.start : '')); let en = parseD((e.endDate || e.date) + (e.end ? 'T' + e.end : '')); if (!allDay && en <= s) en = new Date(+s + 3 * 3600e3); return { title: e.name, s, e: allDay ? parseD(e.endDate || e.date) : en, allDay, details: (e.description || '') + '\n\nSteffy Party HQ', location: [e.venue, e.address].filter(Boolean).join(', ') }; };

/* ---------- Briefs : brief client + brief créatif ---------- */
const BRIEF_C = [['context', 'Contexte & marque', 'Qui est le client, actualité, pourquoi cet événement maintenant', 1], ['goals', 'Objectifs', 'Notoriété, lancement produit, ventes, contenus, presse…', 1], ['audience', 'Cible & invités', 'Profil des invités, nombre, VIP attendus', 1], ['messages', 'Messages clés', 'Ce que les invités et la presse doivent retenir', 1], ['deliverables', 'Livrables attendus', 'Contenus photo/vidéo, RP, activations, goodies…', 1], ['constraints', 'Contraintes', 'Charte, mentions obligatoires, sécurité, horaires, lieu imposé', 1], ['kpis', 'Indicateurs de réussite', 'Retombées, reach, présence, ventes', 0], ['deadlines', 'Dates clés côté client', 'Validation du concept, BAT, livraison', 0], ['contact', 'Interlocuteur·rice client', 'Nom, rôle, email, téléphone', 0]];
const BRIEF_K = [['concept', 'Concept & idée forte', 'L’idée en une phrase, puis le développement', 1], ['story', 'Expérience invité', 'Parcours de l’arrivée au départ, temps forts', 1], ['da', 'Direction artistique', 'Ambiance, univers, références visuelles', 1], ['scenography', 'Scénographie & déco', 'Espaces, mobilier, signalétique, lumière', 1], ['music', 'Musique & programmation', 'DJ, live, playlist, intensité selon l’horaire', 1], ['fnb', 'Food & drinks', 'Cocktail signature, service, traiteur', 0], ['dresscode', 'Dress code & staff', 'Tenues équipe, hôtesses, invités', 0], ['content', 'Contenus & activations', 'Photocall, shooting, social media, influence', 1], ['palette', 'Palette & typographies', 'Couleurs (#hex), polices, matières', 0]];
const BRIEF_ST = { draft: ['Brouillon', 't-stone'], sent: ['Envoyé au client', 't-ochre'], changes: ['Retours à intégrer', 't-clay'], ok: ['Validé', 't-sage'] };
function evBriefs(b, e) {
  const sub = S.ui.bsub || 'client'; const key = sub === 'client' ? 'briefClient' : 'briefCreative'; const B = e[key] || {}; const ro = !canEditEvent(e);
  const F = sub === 'client' ? BRIEF_C : BRIEF_K;
  const filled = F.filter(([k]) => (B[k] || '').trim()).length;
  b.innerHTML = `<div class="toolbar"><div class="seg"><button data-bs="client" class="${sub === 'client' ? 'on' : ''}">Brief client</button><button data-bs="creative" class="${sub === 'creative' ? 'on' : ''}">Brief créatif</button></div>
   <span class="small muted">${filled}/${F.length} rubriques remplies · enregistrement automatique</span><span class="grow"></span>
   <select class="in" id="bSt" style="width:auto;min-height:36px;padding:6px 10px" ${ro ? 'disabled' : ''}>${Object.entries(BRIEF_ST).map(([k, [l]]) => `<option value="${k}" ${(B.status || 'draft') === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
   <button class="btn" id="bCopy">${ic('copy')}Copier le brief</button></div>
   <div class="home2" style="align-items:start"><div class="card"><div class="card-h"><h3>${sub === 'client' ? 'Ce que le client demande' : 'Notre réponse créative'}</h3>${pill(BRIEF_ST, B.status || 'draft')}</div><div class="card-b stack">
   ${F.map(([k, l, ph, big]) => `<label class="f">${l}${big ? `<textarea class="in" data-bf="${k}" data-k="b${sub}${k}" placeholder="${h(ph)}" ${ro ? 'disabled' : ''}>${h(B[k] || '')}</textarea>` : `<input class="in" data-bf="${k}" data-k="b${sub}${k}" value="${h(B[k] || '')}" placeholder="${h(ph)}" ${ro ? 'disabled' : ''}>`}</label>`).join('')}</div></div>
   <div class="stack" style="gap:16px">
    <div class="card"><div class="card-h"><h3>${sub === 'client' ? 'Documents du client' : 'Moodboard & références'}</h3>${ro ? '' : `<span class="row">${gAvail() ? `<button class="btn sm" id="bDrive">${ic('file')}Drive</button>` : ''}<button class="btn sm" id="bLink">${ic('link')}Lien</button>${S.assets ? `<button class="btn sm pri" id="bUp">${ic('upload')}${sub === 'client' ? 'Fichier' : 'Images'}</button>` : ''}</span>`}</div>
     <div class="card-b">${(B.files || []).length ? `<div class="${sub === 'creative' ? 'mood' : ''}">${B.files.map((f, i) => `<span style="display:inline-flex;align-items:center">${fileChip(f)}${ro ? '' : `<button class="btn sm ghost icon" data-bx="${i}" aria-label="Retirer">${ic('x')}</button>`}</span>`).join('')}</div>` : `<div class="empty" style="padding:14px 0">${sub === 'client' ? 'Brief PDF, présentation, charte graphique…' : 'Images d’inspiration, liens Pinterest, Instagram…'}</div>`}</div></div>
    <div class="card"><div class="card-h"><h3>Validation</h3></div><div class="card-b stack small">
     <label class="f">Validé par<input class="in" data-bf="validatedBy" data-k="b${sub}vb" value="${h(B.validatedBy || '')}" placeholder="Nom côté client" ${ro ? 'disabled' : ''}></label>
     <label class="f">Retours / commentaires<textarea class="in" data-bf="feedback" data-k="b${sub}fb" placeholder="Retours du client, modifications demandées" ${ro ? 'disabled' : ''}>${h(B.feedback || '')}</textarea></label>
     ${B.updatedAt ? `<span class="faint">Modifié par ${h(pname(B.updatedBy))}, ${h(ago(B.updatedAt))}</span>` : ''}</div></div></div></div>`;
  const save = d => patch('events/' + e.id, { [key]: Object.assign(d, { updatedAt: Date.now(), updatedBy: S.me.id }) }).catch(() => { });
  $$('[data-bs]', b).forEach(x => x.onclick = () => { S.ui.bsub = x.dataset.bs; renderAll(); });
  $$('[data-bf]', b).forEach(i => i.onchange = () => save({ [i.dataset.bf]: i.value }));
  $('#bSt', b).onchange = ev => save({ status: ev.target.value });
  const files = () => clean(B.files || []);
  const up = $('#bUp', b); up && (up.onclick = async () => { const fs = await uploadFiles(await pickFile(true, sub === 'creative' ? 'image/*,application/pdf' : '')); if (fs.length) save({ files: files().concat(fs) }); });
  const lk = $('#bLink', b); lk && (lk.onclick = () => linkPrompt(l => save({ files: files().concat([{ url: l.url, name: l.label || l.url, at: Date.now(), by: S.me.id }]) })));
  const dv = $('#bDrive', b); dv && (dv.onclick = () => drivePicker('Ajouter depuis Google Drive', fs => save({ files: files().concat(fs.map(f => ({ url: f.url, name: f.name, drive: true, at: Date.now(), by: S.me.id }))) })));
  $$('[data-bx]', b).forEach(x => x.onclick = () => { const l = files(); l.splice(+x.dataset.bx, 1); save({ files: l }); });
  $('#bCopy', b).onclick = () => { const txt = `${sub === 'client' ? 'BRIEF CLIENT' : 'BRIEF CRÉATIF'} — ${e.name}\n${evWhen(e)}${e.venue ? ' · ' + e.venue : ''}\n\n` + F.filter(([k]) => (B[k] || '').trim()).map(([k, l]) => `${l.toUpperCase()}\n${B[k].trim()}`).join('\n\n') + ((B.files || []).length ? '\n\nRÉFÉRENCES\n' + B.files.map(f => f.url || f.name).join('\n') : '');
    navigator.clipboard.writeText(txt).then(() => toast('Brief copié : colle-le dans un mail ou un doc'), () => toast('Copie refusée', 1)); };
}
