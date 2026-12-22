/* Steffy Party HQ — tâches : liste, kanban, calendrier, détail */
'use strict';
const TST = ['todo', 'doing', 'pending', 'done'];
function taskRow(t) {
  const late = t.due && t.due < today() && t.status !== 'done'; const ev = t.eventId && evById(t.eventId);
  const sub = (t.subtasks || []).length ? `<span class="small faint">${t.subtasks.filter(s => s.done).length}/${t.subtasks.length}</span>` : '';
  return `<div class="trow ${t.status === 'done' ? 'done' : ''}" data-t="${h(t.id)}" data-tp="${t._p ? 1 : ''}"><span class="chk ${t.status === 'done' ? 'on' : ''}" data-tick role="checkbox" aria-checked="${t.status === 'done'}" aria-label="Terminer">${t.status === 'done' ? ic('check') : ''}</span>
   <span class="prio" style="background:${(LBL.prio[t.priority] || LBL.prio.normal)[1]}" title="Priorité ${h((LBL.prio[t.priority] || LBL.prio.normal)[0])}"></span>
   <span class="tt">${h(t.title)}${ev ? ` <span class="faint small">· ${h(ev.name)}</span>` : ''}${t._p ? ` <span class="faint">${ic('lock')}</span>` : ''}</span>${sub}
   ${t.status !== 'done' && t.status !== 'todo' ? pill(LBL.tstatus, t.status) : ''}${avatars(t.assignees || [], 3)}<span class="due ${late ? 'late' : ''}">${t.due ? h(t.due === today() ? "Aujourd'hui" : fShort(t.due)) : ''}</span></div>`;
}
const findTask = (id, p) => (p ? S.ptasks : S.tasks).find(t => t.id === id);
function bindTaskRows(root) {
  $$('[data-t]', root).forEach(r => r.onclick = e => {
    const t = findTask(r.dataset.t, r.dataset.tp); if (!t) return;
    if (e.target.closest('[data-tick]')) { e.stopPropagation(); setTaskStatus(t, t.status === 'done' ? 'todo' : 'done'); return; }
    openTask(t);
  });
}
function setTaskStatus(t, st) { const d = { status: st, updatedAt: Date.now() }; if (st === 'done') { d.doneAt = Date.now(); d.doneBy = S.me.id; } return patch(taskPath(t), d).catch(() => { }); }
function canDeleteTask(t) { return t._p || isMgr() || t.createdBy === S.me.id; }

/* filters */
function filterTasks(list, f) {
  const td = today(), wk = ymd(addDays(startOfWeek(new Date()), 6));
  return list.filter(t => {
    if (f.who === 'me' && !((t.assignees || []).includes(S.me.id) || t._p)) return false;
    if (f.who === 'others' && (!(t.assignees || []).length || (t.assignees || []).includes(S.me.id) || t._p)) return false;
    if (f.who && !['all', 'me', 'others'].includes(f.who) && !(t.assignees || []).includes(f.who)) return false;
    if (f.due === 'late' && !(t.due && t.due < td && t.status !== 'done')) return false;
    if (f.due === 'today' && t.due !== td) return false;
    if (f.due === 'week' && !(t.due && t.due >= td && t.due <= wk)) return false;
    if (f.due === 'later' && !(t.due && t.due > wk)) return false;
    if (f.due === 'none' && t.due) return false;
    if (f.prio && f.prio !== 'all' && t.priority !== f.prio) return false;
    if (f.status && f.status !== 'all' && (f.status === 'open' ? t.status === 'done' : t.status !== f.status)) return false;
    if (f.ev && f.ev !== 'all' && (f.ev === 'none' ? t.eventId : t.eventId !== f.ev)) return false;
    if (f.q && !norm(t.title + ' ' + (t.desc || '')).includes(norm(f.q))) return false;
    return true;
  });
}
const prioRank = { urgent: 0, high: 1, normal: 2, low: 3 };
const sortTasks = l => l.sort((a, b) => (a.status === 'done') - (b.status === 'done') || (a.due || '9999').localeCompare(b.due || '9999') || (prioRank[a.priority] ?? 2) - (prioRank[b.priority] ?? 2));

/* Reusable task board (used in Tâches and in event workspace) */
function taskBoard(el, key, base, opts = {}) {
  const f = S.ui[key] = S.ui[key] || { view: store.get(key + 'v', 'list'), who: opts.who || 'all', due: 'all', prio: 'all', status: 'open', ev: 'all', q: '' };
  const list = sortTasks(filterTasks(base, f));
  const sel = (k, opts2) => `<select class="in" data-f="${k}" style="width:auto;min-height:36px;padding:6px 10px">${opts2.map(([v, l]) => `<option value="${h(v)}" ${f[k] === v ? 'selected' : ''}>${h(l)}</option>`).join('')}</select>`;
  const done = base.filter(t => t.status === 'done').length;
  el.innerHTML = `<div class="toolbar"><div class="seg">${[['list', 'Liste', 'list'], ['board', 'Kanban', 'board'], ['cal', 'Calendrier', 'cal']].map(([k, l, i]) => `<button data-v="${k}" class="${f.view === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <input class="in" data-k="${key}q" placeholder="Filtrer…" value="${h(f.q)}" style="width:170px;min-height:36px">
    ${sel('who', [['all', 'Tout le monde'], ['me', 'Mes tâches'], ['others', 'Les autres']].concat(members().filter(u => u !== S.me.id).map(u => [u, pname(u)])))}
    ${sel('due', [['all', 'Toutes échéances'], ['late', 'En retard'], ['today', "Aujourd'hui"], ['week', 'Cette semaine'], ['later', 'Plus tard'], ['none', 'Sans date']])}
    ${sel('prio', [['all', 'Toutes priorités']].concat(Object.entries(LBL.prio).map(([k, [l]]) => [k, l])))}
    ${f.view !== 'board' ? sel('status', [['open', 'Non terminées'], ['all', 'Tous statuts']].concat(Object.entries(LBL.tstatus).map(([k, [l]]) => [k, l]))) : ''}
    ${opts.noEvent ? '' : sel('ev', [['all', 'Tous les événements'], ['none', 'Sans événement']].concat(visEvents().map(e => [e.id, e.name])))}
    <span class="grow"></span><span class="small muted">${done}/${base.length} terminées</span><button class="btn pri" data-new>${ic('plus')}Tâche</button></div><div data-body></div>`;
  const body = $('[data-body]', el);
  if (f.view === 'list') {
    const groups = [['late', 'En retard', l => l.filter(t => t.due && t.due < today() && t.status !== 'done')], ['today', "Aujourd'hui", l => l.filter(t => t.due === today() && t.status !== 'done')], ['next', 'À venir', l => l.filter(t => t.due && t.due > today() && t.status !== 'done')], ['nodate', 'Sans échéance', l => l.filter(t => !t.due && t.status !== 'done')], ['done', 'Terminées', l => l.filter(t => t.status === 'done')]];
    body.innerHTML = list.length ? groups.map(([k, l, fn]) => { const g = fn(list); return g.length ? `<div class="sect-t" style="margin:14px 2px 6px">${l} · ${g.length}</div><div class="card">${g.map(taskRow).join('')}</div>` : ''; }).join('') : `<div class="card"><div class="empty">Aucune tâche ne correspond à ces filtres.</div></div>`;
    bindTaskRows(body);
  } else if (f.view === 'board') {
    const bl = sortTasks(filterTasks(base, Object.assign({}, f, { status: 'all' })));
    body.innerHTML = `<div class="kanban">${TST.map(st => { const col = bl.filter(t => (t.status || 'todo') === st); return `<div class="kcol" data-col="${st}"><h3>${pill(LBL.tstatus, st)}<span class="faint small">${col.length}</span><span style="flex:1"></span><button class="btn sm ghost icon" data-addc="${st}" aria-label="Ajouter">${ic('plus')}</button></h3>
      ${col.map(t => { const late = t.due && t.due < today() && t.status !== 'done'; const ev = t.eventId && evById(t.eventId); return `<div class="kcard" draggable="true" data-kt="${h(t.id)}" data-tp="${t._p ? 1 : ''}"><div style="font-weight:500">${h(t.title)}</div>${ev && !opts.noEvent ? `<div class="small faint">${ic('star')} ${h(ev.name)}</div>` : ''}
      <div class="foot"><span class="prio" style="background:${(LBL.prio[t.priority] || LBL.prio.normal)[1]}"></span>${t.due ? `<span style="${late ? 'color:var(--clay);font-weight:550' : ''}">${ic('clock')} ${h(fShort(t.due))}</span>` : ''}${(t.subtasks || []).length ? `<span>${ic('check')} ${t.subtasks.filter(s => s.done).length}/${t.subtasks.length}</span>` : ''}${(t.comments || []).length ? `<span>${ic('chat')} ${t.comments.length}</span>` : ''}<span style="margin-left:auto">${avatars(t.assignees || [], 3)}</span></div></div>`; }).join('')}</div>`; }).join('')}</div>`;
    $$('[data-kt]', body).forEach(c => { c.onclick = () => { const t = findTask(c.dataset.kt, c.dataset.tp); t && openTask(t); }; c.ondragstart = e => { e.dataTransfer.setData('text/plain', c.dataset.kt + '|' + c.dataset.tp); e.dataTransfer.effectAllowed = 'move'; }; });
    $$('[data-col]', body).forEach(col => { col.ondragover = e => { e.preventDefault(); col.classList.add('over'); }; col.ondragleave = () => col.classList.remove('over');
      col.ondrop = e => { e.preventDefault(); col.classList.remove('over'); const [id, p] = e.dataTransfer.getData('text/plain').split('|'); const t = findTask(id, p); if (t && t.status !== col.dataset.col) setTaskStatus(t, col.dataset.col); }; });
    $$('[data-addc]', body).forEach(b => b.onclick = () => newTask(Object.assign({ status: b.dataset.addc }, opts.preset || {})));
  } else {
    S.ui[key + 'm'] = S.ui[key + 'm'] || new Date(); const a = S.ui[key + 'm'];
    const first = startOfWeek(new Date(a.getFullYear(), a.getMonth(), 1)); const cells = []; for (let i = 0; i < 42; i++) cells.push(addDays(first, i));
    body.innerHTML = `<div class="row" style="margin-bottom:10px"><button class="btn icon" data-m="-1">${ic('left')}</button><b style="min-width:150px;text-align:center">${h(cap(fmt(a, { month: 'long', year: 'numeric' })))}</b><button class="btn icon" data-m="1">${ic('right')}</button><span class="small muted">Cliquez un jour pour y créer une tâche.</span></div>
     <div class="card" style="overflow:hidden"><div class="month">${['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'].map(w => `<div class="wd">${w}</div>`).join('')}${cells.map(d => { const k = ymd(d); const ts = list.filter(t => t.due === k); return `<div class="dc ${d.getMonth() !== a.getMonth() ? 'out' : ''} ${k === today() ? 'today' : ''}" data-day="${k}"><span class="dn">${d.getDate()}</span>${ts.slice(0, 4).map(t => `<div class="chipev ${t.status === 'done' ? 't-sage' : k < today() ? 't-clay' : 't-ochre'}" data-t2="${h(t.id)}" data-tp="${t._p ? 1 : ''}">${h(t.title)}</div>`).join('')}${ts.length > 4 ? `<div class="more">+${ts.length - 4}</div>` : ''}</div>`; }).join('')}</div></div>`;
    $$('[data-m]', body).forEach(b => b.onclick = () => { S.ui[key + 'm'] = new Date(a.getFullYear(), a.getMonth() + +b.dataset.m, 1); renderAll(); });
    $$('[data-t2]', body).forEach(c => c.onclick = e => { e.stopPropagation(); const t = findTask(c.dataset.t2, c.dataset.tp); t && openTask(t); });
    $$('[data-day]', body).forEach(c => c.onclick = () => newTask(Object.assign({ due: c.dataset.day }, opts.preset || {})));
  }
  $$('[data-v]', el).forEach(b => b.onclick = () => { f.view = b.dataset.v; store.set(key + 'v', f.view); renderAll(); });
  $$('[data-f]', el).forEach(s => s.onchange = () => { f[s.dataset.f] = s.value; renderAll(); });
  const q = el.querySelector(`[data-k="${key}q"]`); q.oninput = debounce(() => { f.q = q.value; renderAll(); }, 150);
  el.querySelector('[data-new]').onclick = () => newTask(opts.preset || {});
}

VIEWS.tasks = (id, el) => {
  const mine = allTasks().filter(t => ((t.assignees || []).includes(S.me.id) || t._p) && t.status !== 'done');
  el.innerHTML = `<div class="wrap"><div class="page-h"><div><h1>Tâches</h1><p>${mine.length} tâche${mine.length > 1 ? 's' : ''} ouverte${mine.length > 1 ? 's' : ''} pour vous · ${S.tasks.filter(t => t.status !== 'done').length} pour l’équipe</p></div></div><div id="tb"></div></div>`;
  taskBoard($('#tb', el), 'tk', allTasks().filter(t => t._p || !t.eventId || canSeeEvent(evById(t.eventId) || {})));
};

/* New task */
function newTask(preset) {
  let as = preset.assignees || [S.me.id];
  modal({ title: 'Nouvelle tâche', body: `<input class="in" id="nT" placeholder="Que faut-il faire ?" style="font-size:17px;font-weight:550">
   <div class="grid2"><label class="f">Échéance<input type="date" class="in" id="nD" value="${h(preset.due || '')}"></label>
   <label class="f">Priorité<select class="in" id="nP">${Object.entries(LBL.prio).map(([k, [l]]) => `<option value="${k}" ${(preset.priority || 'normal') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
   <div class="grid2"><label class="f">Événement<select class="in" id="nE"><option value="">Aucun</option>${visEvents().map(e => `<option value="${h(e.id)}" ${preset.eventId === e.id ? 'selected' : ''}>${h(e.name)}</option>`).join('')}</select></label>
   <label class="f">Statut<select class="in" id="nS">${Object.entries(LBL.tstatus).map(([k, [l]]) => `<option value="${k}" ${(preset.status || 'todo') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
   <div class="f"><span class="small muted" style="font-weight:500">Assignée à</span><div class="row"><span id="nA"></span><button class="btn sm" id="nAb">${ic('plus')}Choisir</button></div></div>
   <label class="f">Description<textarea class="in" id="nDs" placeholder="Détails, liens, contexte…"></textarea></label>
   <label class="row small"><input type="checkbox" id="nPv"> Tâche personnelle (visible par vous seul·e)</label>`,
    foot: `<button class="btn" data-c>Annuler</button><button class="btn pri" data-s>Créer la tâche</button>`,
    onMount: (m, close) => {
      const dA = () => { m.querySelector('#nA').innerHTML = as.length ? avatars(as, 8) + ' <span class="small muted">' + h(as.map(pname).join(', ')) + '</span>' : '<span class="faint small">Personne</span>'; }; dA();
      m.querySelector('#nAb').onclick = e => pickPeople(e.currentTarget, as, v => { as = v; dA(); });
      m.querySelector('[data-c]').onclick = close;
      const go_ = async () => {
        const title = m.querySelector('#nT').value.trim(); if (!title) { toast('Donnez un titre à la tâche', 1); return; }
        const pv = m.querySelector('#nPv').checked; const id = 't' + nid();
        const t = { kind: 'task', title, due: m.querySelector('#nD').value, priority: m.querySelector('#nP').value, eventId: m.querySelector('#nE').value, status: m.querySelector('#nS').value, assignees: pv ? [S.me.id] : as, desc: m.querySelector('#nDs').value, subtasks: [], links: [], files: [], comments: [], createdBy: S.me.id, createdAt: Date.now(), updatedAt: Date.now() };
        try { await put(pv ? `data/users/${S.me.id}/${id}` : 'tasks/' + id, t); if (!pv) notify(t.assignees, 'assign', `vous a assigné : ${title}`, 'task:' + id); toast('Tâche créée'); close(); } catch (e) { }
      };
      m.querySelector('[data-s]').onclick = go_; m.querySelector('#nT').onkeydown = e => { if (e.key === 'Enter') go_(); };
    } });
}

/* Task detail drawer — live, every field saves on change */
function openTask(t0) {
  const id = t0.id, p = t0._p;
  openDrawer(function draw() {
    const t = findTask(id, p); const b = drawerBody();
    if (!t) { b.innerHTML = '<div class="empty">Cette tâche a été supprimée.</div>'; return; }
    const up = d => patch(taskPath(t), Object.assign(d, { updatedAt: Date.now() })).catch(() => { });
    const ev = t.eventId && evById(t.eventId);
    b.innerHTML = `<div class="row" style="flex-wrap:nowrap"><span class="chk ${t.status === 'done' ? 'on' : ''}" id="tDone" style="width:22px;height:22px">${t.status === 'done' ? ic('check') : ''}</span><input class="in" data-k="tt" id="tTitle" value="${h(t.title)}" style="font:600 19px var(--fd);border-color:transparent;padding-left:4px;flex:1;width:auto"></div>
     <div class="kv"><dt>Statut</dt><dd><select class="in" id="tSt" style="width:auto;min-height:32px;padding:4px 8px">${Object.entries(LBL.tstatus).map(([k, [l]]) => `<option value="${k}" ${t.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></dd>
     <dt>Priorité</dt><dd><select class="in" id="tPr" style="width:auto;min-height:32px;padding:4px 8px">${Object.entries(LBL.prio).map(([k, [l]]) => `<option value="${k}" ${(t.priority || 'normal') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></dd>
     <dt>Échéance</dt><dd><input type="date" class="in" id="tDue" value="${h(t.due || '')}" style="width:auto;min-height:32px;padding:4px 8px"></dd>
     ${p ? `<dt>Visibilité</dt><dd>${ic('lock')} Personnelle</dd>` : `<dt>Assignée à</dt><dd class="row">${avatars(t.assignees || [], 6)}<span class="small muted">${h((t.assignees || []).map(pname).join(', ') || 'Personne')}</span><button class="btn sm" id="tAs">Modifier</button></dd>`}
     <dt>Événement</dt><dd><select class="in" id="tEv" style="width:auto;max-width:100%;min-height:32px;padding:4px 8px"><option value="">Aucun</option>${visEvents().map(e => `<option value="${h(e.id)}" ${t.eventId === e.id ? 'selected' : ''}>${h(e.name)}</option>`).join('')}</select>${ev ? ` <a href="#event-${h(ev.id)}" class="small" data-go="event-${h(ev.id)}">Ouvrir</a>` : ''}</dd>
     <dt>Créée</dt><dd class="small muted">par ${h(pname(t.createdBy))}, ${h(ago(t.createdAt))}</dd></div>
     <div><div class="sect-t">Description</div><textarea class="in" data-k="tdesc" id="tDesc" placeholder="Ajoutez des détails…">${h(t.desc || '')}</textarea></div>
     <div><div class="sect-t">Sous-tâches & checklist <span class="faint">${(t.subtasks || []).filter(s => s.done).length}/${(t.subtasks || []).length}</span></div>
      ${(t.subtasks || []).map((s, i) => `<div class="sub-row"><span class="chk ${s.done ? 'on' : ''}" data-sub="${i}">${s.done ? ic('check') : ''}</span><span style="flex:1;${s.done ? 'text-decoration:line-through;color:var(--ink3)' : ''}">${h(s.t)}</span><button class="btn sm ghost icon" data-sdel="${i}" aria-label="Supprimer">${ic('x')}</button></div>`).join('')}
      <div class="row" style="margin-top:4px"><input class="in" data-k="tsub" id="tSub" placeholder="Ajouter un élément puis Entrée" style="flex:1"></div></div>
     <div><div class="sect-t">Liens & fichiers <span class="row"><button class="btn sm" id="tLink">${ic('link')}Lien</button>${S.assets ? `<button class="btn sm" id="tFile">${ic('clip')}Fichier</button>` : ''}</span></div>
      <div>${(t.links || []).map((l, i) => `<span class="att">${ic('link')}<a href="${h(safeUrl(l.url))}" target="_blank" rel="noopener">${h(l.label || l.url)}</a><button class="btn sm ghost icon" data-ldel="${i}" aria-label="Retirer">${ic('x')}</button></span>`).join('')}${(t.files || []).map((f, i) => `<span style="display:inline-flex;align-items:center">${fileChip(f)}<button class="btn sm ghost icon" data-fdel="${i}" aria-label="Retirer">${ic('x')}</button></span>`).join('')}${!(t.links || []).length && !(t.files || []).length ? '<span class="faint small">Aucun.</span>' : ''}</div></div>
     <div><div class="sect-t">Commentaires</div><div class="stack">${(t.comments || []).map(c => `<div class="comment">${avatar(c.uid)}<div class="bub"><b>${h(pname(c.uid))}</b> <span class="faint small">${h(ago(c.at))}</span><br>${renderMsgText(c.text)}</div></div>`).join('')}</div>
      <div class="row" style="margin-top:10px;align-items:flex-end"><textarea class="in" data-k="tcom" id="tCom" placeholder="Écrire un commentaire… (@ pour mentionner)" style="min-height:42px;flex:1"></textarea><button class="btn pri" id="tComB">Envoyer</button></div></div>
     ${canDeleteTask(t) ? `<div style="border-top:1px solid var(--line);padding-top:14px"><button class="btn danger" id="tDel">${ic('trash')}Supprimer la tâche</button></div>` : ''}`;
    const q = s => b.querySelector(s);
    q('#tDone').onclick = () => setTaskStatus(t, t.status === 'done' ? 'todo' : 'done');
    q('#tTitle').onchange = e => { const v = e.target.value.trim(); if (v && v !== t.title) up({ title: v }); };
    q('#tSt').onchange = e => setTaskStatus(t, e.target.value);
    q('#tPr').onchange = e => up({ priority: e.target.value });
    q('#tDue').onchange = e => up({ due: e.target.value });
    q('#tEv').onchange = e => up({ eventId: e.target.value });
    q('#tDesc').onchange = e => up({ desc: e.target.value });
    q('#tAs') && (q('#tAs').onclick = e => { const before = t.assignees || []; pickPeople(e.currentTarget, before, v => { up({ assignees: v }); notify(v.filter(x => !before.includes(x)), 'assign', `vous a assigné : ${t.title}`, 'task:' + t.id); }); });
    $$('[data-sub]', b).forEach(c => c.onclick = () => { const s = clean(t.subtasks); s[+c.dataset.sub].done = !s[+c.dataset.sub].done; up({ subtasks: s }); });
    $$('[data-sdel]', b).forEach(c => c.onclick = () => { const s = clean(t.subtasks); s.splice(+c.dataset.sdel, 1); up({ subtasks: s }); });
    q('#tSub').onkeydown = e => { if (e.key === 'Enter' && e.target.value.trim()) { const s = clean(t.subtasks || []); s.push({ t: e.target.value.trim(), done: false }); e.target.value = ''; up({ subtasks: s }); } };
    q('#tLink').onclick = () => linkPrompt(l => up({ links: clean(t.links || []).concat([l]) }));
    q('#tFile') && (q('#tFile').onclick = async () => { const fs = await uploadFiles(await pickFile(true)); if (fs.length) up({ files: clean(t.files || []).concat(fs) }); });
    $$('[data-ldel]', b).forEach(c => c.onclick = () => { const l = clean(t.links); l.splice(+c.dataset.ldel, 1); up({ links: l }); });
    $$('[data-fdel]', b).forEach(c => c.onclick = () => { const l = clean(t.files); l.splice(+c.dataset.fdel, 1); up({ files: l }); });
    const com = q('#tCom'); const mp = mentionPicker(com);
    q('#tComB').onclick = () => { const v = mp.encode(com.value.trim()); if (!v) return; com.value = ''; up({ comments: clean(t.comments || []).concat([{ uid: S.me.id, text: v, at: Date.now() }]) }); const ments = mentionsIn(v); notify(ments, 'mention', `vous a mentionné·e dans « ${t.title} »`, 'task:' + t.id); notify((t.assignees || []).filter(u => !ments.includes(u)), 'comment', `a commenté « ${t.title} »`, 'task:' + t.id); };
    q('#tDel') && (q('#tDel').onclick = async () => { if (await confirmBox('Supprimer définitivement cette tâche ?')) { del(taskPath(t)).then(() => { closeDrawer(); toast('Tâche supprimée'); }).catch(() => { }); } });
  }, `${ic('tasks')}<h3>Tâche</h3>`);
}
function linkPrompt(cb) {
  modal({ title: 'Ajouter un lien', body: `<label class="f">Adresse<input class="in" id="lU" placeholder="https://"></label><label class="f">Libellé (facultatif)<input class="in" id="lL"></label>`, foot: `<button class="btn" data-c>Annuler</button><button class="btn pri" data-s>Ajouter</button>`,
    onMount: (m, close) => { m.querySelector('[data-c]').onclick = close; m.querySelector('[data-s]').onclick = () => { const u = safeUrl(m.querySelector('#lU').value); if (!u) { toast('Adresse invalide (https://…)', 1); return; } cb({ url: u, label: m.querySelector('#lL').value.trim() }); close(); }; } });
}
