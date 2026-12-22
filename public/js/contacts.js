/* Steffy Party HQ — base de contacts / CRM : prestataires, clients & marques, presse & invités */
'use strict';
const CF = [['name', 'Nom complet'], ['company', 'Société / organisation'], ['sub', 'Catégorie'], ['city', 'Ville'], ['country', 'Pays'], ['email', 'Email'], ['phone', 'Téléphone'], ['instagram', 'Instagram'], ['socials', 'Autres réseaux'], ['website', 'Site web'], ['notes', 'Notes']];
const digits = s => String(s || '').replace(/\D/g, '').replace(/^33/, '0').slice(-9);
function findDups(c, exceptId) {
  const em = norm(c.email), ph = digits(c.phone), nm = norm(c.name), co = norm(c.company), ig = norm(String(c.instagram || '').replace(/^@|.*instagram\.com\//g, '').replace(/\/$/, ''));
  return S.contacts.filter(x => x.id !== exceptId && ((em && norm(x.email) === em) || (ph && ph.length >= 8 && digits(x.phone) === ph) || (ig && norm(String(x.instagram || '').replace(/^@|.*instagram\.com\//g, '').replace(/\/$/, '')) === ig) || (nm && norm(x.name) === nm && (!co || !norm(x.company) || norm(x.company) === co))));
}
function toCSV(rows) { return '﻿' + rows.map(r => r.map(v => { v = String(v ?? ''); return /[",;\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(';')).join('\r\n'); }
function parseCSV(txt) {
  txt = txt.replace(/^﻿/, ''); const first = txt.split(/\r?\n/)[0] || ''; const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : (first.includes('\t') ? '\t' : ',');
  const out = []; let row = [], cur = '', q = false;
  for (let i = 0; i < txt.length; i++) { const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { row.push(cur); cur = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; row.push(cur); out.push(row); row = []; cur = ''; } else cur += ch; }
  if (cur || row.length) { row.push(cur); out.push(row); }
  return out.filter(r => r.some(c => String(c).trim()));
}

VIEWS.contacts = (id, el) => {
  if (id && !drawerFn) setTimeout(() => openContact(id), 0);
  const f = S.ui.cf = S.ui.cf || { cat: 'supplier', q: '', city: '', country: '', sub: '', tag: '', list: '', sort: 'name', dir: 1, sel: new Set() };
  let list = S.contacts.filter(c => (f.cat === 'all' || c.cat === f.cat) && (!f.city || c.city === f.city) && (!f.country || c.country === f.country) && (!f.sub || c.sub === f.sub) && (!f.tag || (c.tags || []).includes(f.tag)) && (!f.list || ((S.lists.find(l => l.id === f.list) || {}).ids || []).includes(c.id)));
  if (f.q) { const q = norm(f.q); list = list.filter(c => norm([c.name, c.company, c.city, c.country, c.sub, c.email, c.instagram, c.notes, (c.tags || []).join(' ')].join(' ')).includes(q)); }
  list.sort((a, b) => String(a[f.sort] || '~').localeCompare(String(b[f.sort] || '~'), 'fr') * f.dir);
  const base = S.contacts.filter(c => f.cat === 'all' || c.cat === f.cat);
  const uniq = k => [...new Set(base.map(c => c[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  const tags = [...new Set(base.flatMap(c => c.tags || []))].sort();
  const subs = [...new Set((LBL.csub[f.cat] || []).concat(uniq('sub')))];
  const sel = (k, opts, l) => `<select class="in" data-cf="${k}" style="width:auto;min-height:36px;padding:6px 10px;max-width:180px"><option value="">${l}</option>${opts.map(o => Array.isArray(o) ? `<option value="${h(o[0])}" ${f[k] === o[0] ? 'selected' : ''}>${h(o[1])}</option>` : `<option ${f[k] === o ? 'selected' : ''}>${h(o)}</option>`).join('')}</select>`;
  f.sel = new Set([...f.sel].filter(x => S.contacts.find(c => c.id === x)));
  const th = (k, l) => `<th class="sort" data-sort="${k}">${l}${f.sort === k ? (f.dir > 0 ? ' ↑' : ' ↓') : ''}</th>`;
  el.innerHTML = `<div class="wrap"><div class="page-h"><div><h1>Contacts</h1><p>${S.contacts.length} contacts · prestataires, clients et presse au même endroit.</p></div>
   <div class="row"><button class="btn" id="cImp">${ic('upload')}Importer</button><button class="btn" id="cExp">${ic('download')}Exporter</button><button class="btn pri" id="cNew">${ic('plus')}Nouveau contact</button></div></div>
   <div class="ctabs seg">${[['supplier', LBL.ccat.supplier], ['client', LBL.ccat.client], ['pr', LBL.ccat.pr], ['all', 'Tous']].map(([k, l]) => `<button data-cat="${k}" class="${f.cat === k ? 'on' : ''}">${l} <span class="faint">${k === 'all' ? S.contacts.length : S.contacts.filter(c => c.cat === k).length}</span></button>`).join('')}</div>
   <div class="toolbar"><input class="in" data-k="cq" placeholder="Nom, société, mot-clé…" value="${h(f.q)}" style="max-width:260px;min-height:36px">
    ${sel('sub', subs, 'Toutes catégories')}${sel('city', uniq('city'), 'Toutes villes')}${sel('country', uniq('country'), 'Tous pays')}${tags.length ? sel('tag', tags, 'Tous tags') : ''}${sel('list', S.lists.map(l => [l.id, l.name]), 'Toutes listes')}
    <button class="btn ghost" id="cLists">${ic('list')}Gérer les listes</button><span class="grow"></span><span class="small muted">${list.length} résultat${list.length > 1 ? 's' : ''}</span></div>
   ${f.sel.size ? `<div class="card pad row" style="margin-bottom:12px;padding:10px 14px"><b>${f.sel.size} sélectionné${f.sel.size > 1 ? 's' : ''}</b><button class="btn sm" id="sList">${ic('list')}Ajouter à une liste</button><button class="btn sm" id="sEv">${ic('star')}Ajouter à un événement</button><button class="btn sm" id="sMail">${ic('mail')}Emails groupés</button><button class="btn sm" id="sExp">${ic('download')}Exporter</button>${isMgr() ? `<button class="btn sm danger" id="sDel">${ic('trash')}Supprimer</button>` : ''}<button class="btn sm ghost" id="sClr">Désélectionner</button></div>` : ''}
   <div class="card tblwrap">${list.length ? `<table class="tbl stackm"><thead><tr><th style="width:40px"><span class="chk ${f.sel.size && list.every(c => f.sel.has(c.id)) ? 'on' : ''}" id="selAll">${f.sel.size && list.every(c => f.sel.has(c.id)) ? ic('check') : ''}</span></th>${th('name', 'Nom')}${th('company', 'Société')}${th('sub', 'Catégorie')}${th('city', 'Ville')}${th('country', 'Pays')}<th>Contact</th><th>Tags</th></tr></thead><tbody>
    ${list.slice(0, 500).map(c => `<tr class="click" data-c="${h(c.id)}"><td><span class="chk ${f.sel.has(c.id) ? 'on' : ''}" data-sel="${h(c.id)}">${f.sel.has(c.id) ? ic('check') : ''}</span></td><td data-l="Nom"><b style="font-weight:550">${h(c.name)}</b>${f.cat === 'all' ? ` <span class="faint small">· ${h(LBL.ccat[c.cat] || '')}</span>` : ''}</td><td data-l="Société">${h(c.company || '—')}</td><td data-l="Catégorie">${c.sub ? `<span class="tag">${h(c.sub)}</span>` : '—'}</td><td data-l="Ville">${h(c.city || '—')}</td><td data-l="Pays">${h(c.country || '—')}</td>
     <td data-l="Contact" class="nowrap">${c.email ? `<a class="btn sm ghost icon" href="mailto:${h(c.email)}" title="${h(c.email)}" data-stop>${ic('mail')}</a>` : ''}${c.phone ? `<a class="btn sm ghost icon" href="tel:${h(c.phone.replace(/\s/g, ''))}" title="${h(c.phone)}" data-stop>${ic('phone')}</a>` : ''}${c.instagram ? `<a class="btn sm ghost icon" href="${h(igUrl(c.instagram))}" target="_blank" rel="noopener" title="Instagram" data-stop>${ic('insta')}</a>` : ''}${safeUrl(c.website) ? `<a class="btn sm ghost icon" href="${h(safeUrl(c.website))}" target="_blank" rel="noopener" title="Site" data-stop>${ic('globe')}</a>` : ''}</td>
     <td data-l="Tags">${(c.tags || []).slice(0, 3).map(t => `<span class="tag">${h(t)}</span>`).join(' ')}</td></tr>`).join('')}</tbody></table>${list.length > 500 ? '<div class="empty">500 premiers résultats affichés — affinez la recherche.</div>' : ''}` : `<div class="empty">${S.contacts.length ? 'Aucun contact ne correspond.' : 'La base est vide. Ajoutez un contact ou importez un fichier CSV / Excel.'}</div>`}</div></div>`;
  $$('[data-cat]', el).forEach(b => b.onclick = () => { f.cat = b.dataset.cat; f.sub = ''; f.city = ''; f.country = ''; f.tag = ''; renderAll(); });
  $$('[data-cf]', el).forEach(s => s.onchange = () => { f[s.dataset.cf] = s.value; renderAll(); });
  const q = el.querySelector('[data-k=cq]'); q.oninput = debounce(() => { f.q = q.value; renderAll(); }, 150);
  $$('[data-sort]', el).forEach(t => t.onclick = () => { if (f.sort === t.dataset.sort) f.dir *= -1; else { f.sort = t.dataset.sort; f.dir = 1; } renderAll(); });
  $$('tr[data-c]', el).forEach(r => r.onclick = e => { if (e.target.closest('[data-stop]')) return; const s = e.target.closest('[data-sel]'); if (s) { f.sel.has(s.dataset.sel) ? f.sel.delete(s.dataset.sel) : f.sel.add(s.dataset.sel); renderAll(); return; } openContact(r.dataset.c); });
  const sa = $('#selAll', el); sa && (sa.onclick = () => { const all = list.every(c => f.sel.has(c.id)); list.forEach(c => all ? f.sel.delete(c.id) : f.sel.add(c.id)); renderAll(); });
  $('#cNew', el).onclick = () => openContactForm({ cat: f.cat === 'all' ? 'supplier' : f.cat });
  $('#cImp', el).onclick = () => importContacts(f.cat === 'all' ? 'supplier' : f.cat);
  $('#cExp', el).onclick = e => menu(e.currentTarget, [{ label: `CSV (${list.length} contacts filtrés)`, fn: () => exportContacts(list, 'csv') }, { label: `Excel (${list.length} contacts filtrés)`, fn: () => exportContacts(list, 'xlsx') }], { right: true });
  $('#cLists', el).onclick = () => manageLists();
  const S_ = () => S.contacts.filter(c => f.sel.has(c.id));
  const b = s => $(s, el);
  b('#sClr') && (b('#sClr').onclick = () => { f.sel.clear(); renderAll(); });
  b('#sExp') && (b('#sExp').onclick = e => menu(e.currentTarget, [{ label: 'CSV', fn: () => exportContacts(S_(), 'csv') }, { label: 'Excel', fn: () => exportContacts(S_(), 'xlsx') }]));
  b('#sMail') && (b('#sMail').onclick = () => groupMail(S_()));
  b('#sList') && (b('#sList').onclick = e => menu(e.currentTarget, S.lists.map(l => ({ label: l.name, fn: () => patch('lists/' + l.id, { ids: [...new Set((l.ids || []).concat([...f.sel]))] }).then(() => toast('Ajouté à « ' + l.name + ' »')).catch(() => { }) })).concat(['-', { label: 'Nouvelle liste…', icon: 'plus', fn: () => newList([...f.sel]) }])));
  b('#sEv') && (b('#sEv').onclick = e => menu(e.currentTarget, visEvents().filter(x => x.status !== 'cancelled' && canEditEvent(x)).map(x => ({ label: x.name, fn: () => addToEvent(x, S_()) }))));
  b('#sDel') && (b('#sDel').onclick = async () => { if (await confirmBox(`Supprimer ${f.sel.size} contact(s) de la base ?`)) { for (const id of f.sel) await del('contacts/' + id).catch(() => { }); f.sel.clear(); toast('Contacts supprimés'); } });
};
function addToEvent(e, cs) {
  const pr = cs.filter(c => c.cat !== 'supplier'), sup = cs.filter(c => c.cat === 'supplier');
  if (pr.length) { subGuests(e.id); addGuests(e, pr.map(c => c.id), ''); }
  if (sup.length) { const ex = new Set((e.vendors || []).map(v => v.contactId)); const arr = clean(e.vendors || []).concat(sup.filter(c => !ex.has(c.id)).map(c => ({ id: nid(), contactId: c.id, status: 'todo', role: c.sub || '' }))); patch('events/' + e.id, { vendors: arr }).then(() => toast(sup.length + ' prestataire(s) ajouté(s) à « ' + e.name + ' »')).catch(() => { }); }
}
function groupMail(cs) {
  const em = cs.map(c => c.email).filter(Boolean); if (!em.length) { toast('Aucun email dans la sélection', 1); return; }
  modal({ title: 'Email groupé', body: `<p class="muted" style="margin:0">${em.length} adresse${em.length > 1 ? 's' : ''}${cs.length - em.length ? ` · ${cs.length - em.length} contact(s) sans email` : ''}. Les destinataires sont mis en copie cachée.</p><textarea class="in" readonly style="min-height:110px">${h(em.join(', '))}</textarea>`,
    foot: `<button class="btn" data-cp>${ic('copy')}Copier les adresses</button><a class="btn" href="mailto:?bcc=${encodeURIComponent(em.join(','))}">${ic('mail')}Ouvrir ma messagerie</a>${gAvail() ? `<button class="btn pri" data-gd>${ic('mail')}Brouillon Gmail en Cci</button>` : ''}`,
    onMount: (m, close) => { const gd = m.querySelector('[data-gd]'); gd && (gd.onclick = () => { close(); gmailDraft({ bcc: em.join(', ') }); }); m.querySelector('[data-cp]').onclick = () => navigator.clipboard.writeText(em.join(', ')).then(() => toast('Adresses copiées'), () => toast('Copie refusée', 1)); } });
}
function exportContacts(list, kind) {
  const head = ['Catégorie principale'].concat(CF.map(x => x[1])).concat(['Tags']);
  const data = list.map(c => [LBL.ccat[c.cat] || ''].concat(CF.map(([k]) => c[k] || '')).concat([(c.tags || []).join(', ')]));
  if (kind === 'csv') { saveFile(`contacts-${today()}.csv`, toCSV([head].concat(data)), 'text/csv'); return; }
  loadXLSX().then(X => { const ws = X.utils.aoa_to_sheet([head].concat(data)); const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Contacts'); const buf = X.write(wb, { type: 'array', bookType: 'xlsx' }); saveFile(`contacts-${today()}.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); }).catch(() => toast('Module Excel indisponible — export CSV proposé', 1) || exportContacts(list, 'csv'));
}

/* Import CSV / Excel with column mapping and duplicate check */
const SYN = { name: ['nom complet', 'nom', 'name', 'full name', 'contact', 'prenom nom'], first: ['prenom', 'first name', 'firstname'], last: ['nom de famille', 'last name', 'lastname', 'surname'], company: ['societe', 'entreprise', 'company', 'organisation', 'organization', 'marque', 'brand', 'media', 'agence'], sub: ['categorie', 'category', 'type', 'metier', 'role', 'service'], city: ['ville', 'city'], country: ['pays', 'country'], email: ['email', 'e-mail', 'mail', 'courriel', 'adresse email'], phone: ['telephone', 'tel', 'phone', 'mobile', 'portable'], instagram: ['instagram', 'insta', 'ig'], socials: ['reseaux', 'autres reseaux', 'tiktok', 'linkedin', 'social'], website: ['site', 'site web', 'website', 'url', 'web'], notes: ['notes', 'note', 'commentaire', 'comments'], tags: ['tags', 'etiquettes', 'labels'], cat: ['categorie principale', 'base'] };
async function importContacts(defCat) {
  const [file] = await pickFile(false, '.csv,.tsv,.txt,.xlsx,.xls'); if (!file) return;
  let rows_;
  try {
    if (/\.xlsx?$/i.test(file.name)) { const X = await loadXLSX(); const wb = X.read(await file.arrayBuffer(), { type: 'array' }); rows_ = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' }).filter(r => r.some(c => String(c).trim())); }
    else rows_ = parseCSV(await file.text());
  } catch (e) { toast('Lecture du fichier impossible' + (/\.xlsx?$/i.test(file.name) ? ' (module Excel indisponible : exportez en CSV)' : ''), 1); return; }
  if (!rows_ || rows_.length < 2) { toast('Fichier vide ou sans en-tête', 1); return; }
  const head = rows_[0].map(x => String(x)); const map = {};
  head.forEach((hd, i) => { const n = norm(hd); for (const [k, syn] of Object.entries(SYN)) if (map[k] == null && syn.includes(n)) { map[k] = i; break; } });
  const FIELDS = [['name', 'Nom complet'], ['first', 'Prénom'], ['last', 'Nom de famille'], ['company', 'Société'], ['sub', 'Catégorie'], ['city', 'Ville'], ['country', 'Pays'], ['email', 'Email'], ['phone', 'Téléphone'], ['instagram', 'Instagram'], ['socials', 'Autres réseaux'], ['website', 'Site web'], ['notes', 'Notes'], ['tags', 'Tags']];
  modal({ title: `Importer ${rows_.length - 1} lignes`, wide: true, body: `<div class="grid2"><label class="f">Ajouter dans<select class="in" id="iCat">${Object.entries(LBL.ccat).map(([k, l]) => `<option value="${k}" ${defCat === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label class="f">Tag à ajouter (facultatif)<input class="in" id="iTag" placeholder="ex. import-dec-2026"></label></div>
    <div class="sect-t">Correspondance des colonnes</div><div class="grid3">${FIELDS.map(([k, l]) => `<label class="f">${l}<select class="in" data-map="${k}"><option value="">— ignorer —</option>${head.map((hd, i) => `<option value="${i}" ${map[k] === i ? 'selected' : ''}>${h(hd || 'Colonne ' + (i + 1))}</option>`).join('')}</select></label>`).join('')}</div>
    <div id="iPrev" class="small muted"></div>`,
    foot: `<button class="btn" data-c>Annuler</button><button class="btn pri" data-s>Importer</button>`,
    onMount: (m, close) => {
      const build = () => { const mp = {}; $$('[data-map]', m).forEach(s => { if (s.value !== '') mp[s.dataset.map] = +s.value; }); const tag = m.querySelector('#iTag').value.trim(); const cat = m.querySelector('#iCat').value;
        const out = [], seen = []; let dup = 0, empty = 0;
        rows_.slice(1).forEach(r => { const g = k => mp[k] != null ? String(r[mp[k]] ?? '').trim() : ''; let name = g('name') || [g('first'), g('last')].filter(Boolean).join(' ') || g('company'); if (!name) { empty++; return; }
          const c = { cat, name, company: g('company'), sub: g('sub'), city: g('city'), country: g('country'), email: g('email'), phone: g('phone'), instagram: g('instagram'), socials: g('socials'), website: g('website'), notes: g('notes'), tags: g('tags').split(/[,;|]/).map(x => x.trim()).filter(Boolean).concat(tag ? [tag] : []) };
          if (findDups(c).length || seen.some(s => (c.email && norm(s.email) === norm(c.email)) || norm(s.name) === norm(c.name) && norm(s.company) === norm(c.company))) { dup++; return; }
          seen.push(c); out.push(c); });
        return { out, dup, empty }; };
      const prev = () => { const r = build(); m.querySelector('#iPrev').innerHTML = `<b style="color:var(--ink)">${r.out.length} nouveau(x) contact(s)</b> · ${r.dup} doublon(s) ignoré(s) · ${r.empty} ligne(s) sans nom${r.out[0] ? `<br>Exemple : ${h(r.out[0].name)}${r.out[0].company ? ' — ' + h(r.out[0].company) : ''}${r.out[0].email ? ' — ' + h(r.out[0].email) : ''}` : ''}`; };
      m.addEventListener('change', prev); m.querySelector('#iTag').oninput = prev; prev();
      m.querySelector('[data-c]').onclick = close;
      m.querySelector('[data-s]').onclick = async () => { const r = build(); if (!r.out.length) { toast('Aucun nouveau contact à importer', 1); return; } const btn = m.querySelector('[data-s]'); btn.disabled = true; let n = 0;
        for (const c of r.out) { btn.textContent = `Import… ${n}/${r.out.length}`; try { await put('contacts/c' + nid(), Object.assign(c, { createdBy: S.me.id, createdAt: Date.now(), log: [] })); n++; } catch (e) { break; } }
        toast(`${n} contact(s) importé(s)${r.dup ? ', ' + r.dup + ' doublon(s) ignoré(s)' : ''}`); close(); };
    } });
}

/* Create / edit contact */
function openContactForm(c0 = {}, cb) {
  const isNew = !c0.id; const c = Object.assign({ cat: 'supplier', name: '', company: '', sub: '', city: '', country: 'France', email: '', phone: '', instagram: '', socials: '', website: '', notes: '', tags: [] }, c0);
  let tags = [...(c.tags || [])];
  modal({ title: isNew ? 'Nouveau contact' : 'Modifier le contact', wide: true, body: `<div class="grid3"><label class="f">Base<select class="in" id="kCat">${Object.entries(LBL.ccat).map(([k, l]) => `<option value="${k}" ${c.cat === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f">Nom complet *<input class="in" id="k_name" value="${h(c.name)}"></label><label class="f">Société / organisation<input class="in" id="k_company" value="${h(c.company)}"></label></div>
    <div class="grid3"><label class="f">Catégorie<input class="in" id="k_sub" list="kSubs" value="${h(c.sub)}" placeholder="Photographe, DJ, Journaliste…"><datalist id="kSubs"></datalist></label><label class="f">Ville<input class="in" id="k_city" value="${h(c.city)}"></label><label class="f">Pays<input class="in" id="k_country" value="${h(c.country)}"></label></div>
    <div class="grid3"><label class="f">Email<input class="in" type="email" id="k_email" value="${h(c.email)}"></label><label class="f">Téléphone<input class="in" type="tel" id="k_phone" value="${h(c.phone)}"></label><label class="f">Instagram<input class="in" id="k_instagram" value="${h(c.instagram)}" placeholder="@compte"></label></div>
    <div class="grid2"><label class="f">Site web<input class="in" id="k_website" value="${h(c.website)}" placeholder="https://"></label><label class="f">Autres réseaux<input class="in" id="k_socials" value="${h(c.socials)}" placeholder="TikTok, LinkedIn… (liens séparés par des espaces)"></label></div>
    <div class="f"><span class="small muted" style="font-weight:500">Tags</span><div class="row" id="kTags"></div><input class="in" id="kTagIn" placeholder="Ajouter un tag puis Entrée" list="kTagL"><datalist id="kTagL">${[...new Set(S.contacts.flatMap(x => x.tags || []))].map(t => `<option value="${h(t)}">`).join('')}</datalist></div>
    <label class="f">Notes<textarea class="in" id="k_notes">${h(c.notes)}</textarea></label><div id="kDup"></div>`,
    foot: `<button class="btn" data-c>Annuler</button><button class="btn pri" data-s>${isNew ? 'Créer' : 'Enregistrer'}</button>`,
    onMount: (m, close) => {
      const subs = () => { m.querySelector('#kSubs').innerHTML = (LBL.csub[m.querySelector('#kCat').value] || []).map(s => `<option value="${h(s)}">`).join(''); }; subs(); m.querySelector('#kCat').onchange = subs;
      const dt = () => { m.querySelector('#kTags').innerHTML = tags.map((t, i) => `<span class="tag">${h(t)}<button data-tr="${i}" aria-label="Retirer">${ic('x')}</button></span>`).join(''); $$('[data-tr]', m).forEach(b => b.onclick = () => { tags.splice(+b.dataset.tr, 1); dt(); }); }; dt();
      m.querySelector('#kTagIn').onkeydown = e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); const v = e.target.value.trim(); if (v && !tags.includes(v)) tags.push(v); e.target.value = ''; dt(); } };
      const read = () => { const o = { cat: m.querySelector('#kCat').value, tags }; ['name', 'company', 'sub', 'city', 'country', 'email', 'phone', 'instagram', 'socials', 'website', 'notes'].forEach(k => o[k] = m.querySelector('#k_' + k).value.trim()); return o; };
      let forced = false;
      const chk = () => { const d = findDups(read(), c.id); m.querySelector('#kDup').innerHTML = d.length ? `<div class="dup">Doublon possible : ${d.slice(0, 3).map(x => `<a href="#" data-od="${h(x.id)}">${h(x.name)}${x.company ? ' (' + h(x.company) + ')' : ''}</a>`).join(', ')} — même nom, email, téléphone ou Instagram.</div>` : ''; $$('[data-od]', m).forEach(a => a.onclick = e => { e.preventDefault(); close(); openContact(a.dataset.od); }); return d; };
      ['#k_name', '#k_email', '#k_phone', '#k_instagram', '#k_company'].forEach(s => m.querySelector(s).addEventListener('change', chk)); chk();
      m.querySelector('[data-c]').onclick = close;
      m.querySelector('[data-s]').onclick = async () => {
        const o = read(); if (!o.name) { toast('Le nom est obligatoire', 1); return; }
        const pend = m.querySelector('#kTagIn').value.trim(); if (pend && !o.tags.includes(pend)) o.tags.push(pend);
        if (chk().length && !forced) { forced = true; m.querySelector('[data-s]').textContent = 'Enregistrer quand même'; return; }
        const id = isNew ? 'c' + nid() : c.id; const data = Object.assign({}, c, o, { updatedAt: Date.now() }); delete data.id; if (isNew) Object.assign(data, { createdBy: S.me.id, createdAt: Date.now(), log: [] });
        try { await put('contacts/' + id, data); toast(isNew ? 'Contact créé' : 'Contact enregistré'); close(); cb && cb(Object.assign({ id }, data)); } catch (e) { }
      };
    } });
}

/* Contact profile drawer */
function openContact(id) {
  openDrawer(function draw() {
    const c = ctById(id); const b = drawerBody();
    if (!c) { b.innerHTML = `<div class="empty">${S.loaded.contacts ? 'Contact introuvable ou supprimé.' : 'Chargement…'}</div>`; return; }
    const evs = S.events.filter(e => canSeeEvent(e) && (e.clientId === c.id || ['vendors', 'talent', 'sponsors', 'pr', 'tech'].some(k => (e[k] || []).some(r => r.contactId === c.id || r.provider === c.id)) || (S.guests[e.id] || []).some(g => g.contactId === c.id)));
    const inLists = S.lists.filter(l => (l.ids || []).includes(c.id)); const dups = findDups(c, c.id);
    const socials = String(c.socials || '').split(/\s+/).map(safeUrl).filter(Boolean);
    b.innerHTML = `<div class="cprof"><span class="av xl" style="display:grid;place-items:center;font:600 20px var(--fd);color:var(--ink2)">${h(initials(c.name))}</span><div><h2>${h(c.name)}</h2><div class="muted">${h([c.company, c.sub].filter(Boolean).join(' · ') || '—')}</div><div class="row" style="margin-top:6px"><span class="pill t-slate nodot">${h(LBL.ccat[c.cat] || '')}</span>${(c.tags || []).map(t => `<span class="tag">${h(t)}</span>`).join('')}</div></div></div>
     ${dups.length ? `<div class="dup">Doublon possible avec ${dups.map(x => `<a href="#" data-od="${h(x.id)}">${h(x.name)}</a>`).join(', ')}.${isMgr() ? ` <a href="#" id="kMerge">Fusionner dans cette fiche</a>` : ''}</div>` : ''}
     <div class="row"><button class="btn" id="kEdit">${ic('edit')}Modifier</button>${c.email ? `<a class="btn" href="mailto:${h(c.email)}">${ic('mail')}Écrire</a>` : ''}${gAvail() ? `<button class="btn" id="kDraft">${ic('mail')}Brouillon Gmail</button>` : ''}<button class="btn" id="kList">${ic('list')}Listes</button><button class="btn" id="kEv">${ic('star')}Ajouter à un événement</button>${isMgr() ? `<button class="btn ghost danger icon" id="kDel" aria-label="Supprimer">${ic('trash')}</button>` : ''}</div>
     <div class="card card-b"><div class="links">
      ${c.email ? `<a href="mailto:${h(c.email)}">${ic('mail')}${h(c.email)}</a>` : ''}${c.phone ? `<a href="tel:${h(c.phone.replace(/\s/g, ''))}">${ic('phone')}${h(c.phone)}</a>` : ''}
      ${c.instagram ? `<a href="${h(igUrl(c.instagram))}" target="_blank" rel="noopener">${ic('insta')}${h(c.instagram)}</a>` : ''}${safeUrl(c.website) ? `<a href="${h(safeUrl(c.website))}" target="_blank" rel="noopener">${ic('globe')}${h(c.website)}</a>` : ''}
      ${socials.map(u => `<a href="${h(u)}" target="_blank" rel="noopener">${ic('link')}${h(u.replace(/^https:\/\/(www\.)?/, ''))}</a>`).join('')}
      ${c.city || c.country ? `<span class="row muted">${ic('pin')}${h([c.city, c.country].filter(Boolean).join(', '))}</span>` : ''}
      ${!c.email && !c.phone && !c.instagram && !c.website ? '<span class="faint">Aucune coordonnée.</span>' : ''}</div></div>
     ${c.notes ? `<div><div class="sect-t">Notes</div><p style="margin:0;white-space:pre-wrap">${linkify(c.notes)}</p></div>` : ''}
     <div><div class="sect-t">Listes</div>${inLists.length ? inLists.map(l => `<span class="tag">${h(l.name)}</span>`).join(' ') : '<span class="faint small">Dans aucune liste.</span>'}</div>
     <div><div class="sect-t">Événements liés</div>${evs.length ? `<div class="card">${evs.map(e => `<div class="trow" data-go="event-${h(e.id)}">${ic('star')}<span class="tt">${h(e.name)}</span><span class="due">${h(e.date ? fShort(e.date) : '')}</span></div>`).join('')}</div>` : '<span class="faint small">Aucun.</span>'}</div>
     ${gAvail() ? '<div id="kGmail"></div>' : ''}
     <div><div class="sect-t">Historique & notes d’équipe</div><div class="stack">${(c.log || []).slice().reverse().map(n => `<div class="comment">${avatar(n.uid)}<div class="bub"><b>${h(pname(n.uid))}</b> <span class="faint small">${h(ago(n.at))}</span><br>${linkify(n.text)}</div></div>`).join('')}</div>
      <div class="row" style="margin-top:8px;align-items:flex-end"><textarea class="in" data-k="klog" id="kLog" placeholder="Ajouter une note (échange, tarif annoncé, disponibilité…)" style="min-height:42px;flex:1"></textarea><button class="btn pri" id="kLogB">Ajouter</button></div></div>
     <p class="small faint">Créé ${c.createdAt ? 'par ' + h(pname(c.createdBy)) + ', ' + h(ago(c.createdAt)) : ''}.</p>`;
    const q = s => b.querySelector(s);
    q('#kEdit').onclick = () => openContactForm(c);
    const gq = c.email ? `from:${c.email} OR to:${c.email}` : '"' + c.name.replace(/"/g, '') + '"';
    q('#kGmail') && gmailPanel(q('#kGmail'), 'ct' + c.id, gq, 'Derniers échanges Gmail');
    q('#kDraft') && (q('#kDraft').onclick = () => gmailDraft({ to: c.email || '' }));
    q('#kLogB').onclick = () => { const v = q('#kLog').value.trim(); if (!v) return; q('#kLog').value = ''; patch('contacts/' + c.id, { log: clean(c.log || []).concat([{ uid: S.me.id, text: v, at: Date.now() }]) }).catch(() => { }); };
    q('#kList').onclick = e => menu(e.currentTarget, S.lists.map(l => ({ label: l.name, on: (l.ids || []).includes(c.id), fn: () => { const has = (l.ids || []).includes(c.id); patch('lists/' + l.id, { ids: has ? l.ids.filter(x => x !== c.id) : (l.ids || []).concat([c.id]) }).catch(() => { }); } })).concat(['-', { label: 'Nouvelle liste…', icon: 'plus', fn: () => newList([c.id]) }]));
    q('#kEv').onclick = e => menu(e.currentTarget, visEvents().filter(x => x.status !== 'cancelled' && canEditEvent(x)).map(x => ({ label: x.name, fn: () => addToEvent(x, [c]) })).concat(visEvents().length ? [] : [{ label: 'Aucun événement disponible' }]));
    q('#kDel') && (q('#kDel').onclick = async () => { if (await confirmBox(`Supprimer ${c.name} de la base ?`)) { del('contacts/' + c.id).then(() => { closeDrawer(); toast('Contact supprimé'); }).catch(() => { }); } });
    $$('[data-od]', b).forEach(a => a.onclick = e => { e.preventDefault(); openContact(a.dataset.od); });
    q('#kMerge') && (q('#kMerge').onclick = async e => { e.preventDefault(); if (!(await confirmBox(`Fusionner ${dups.length} doublon(s) dans cette fiche ? Les champs vides seront complétés et les doublons supprimés.`, 'Fusionner'))) return;
      const m = clean(c); delete m.id; dups.forEach(d => { CF.forEach(([k]) => { if (!m[k] && d[k]) m[k] = d[k]; }); m.tags = [...new Set((m.tags || []).concat(d.tags || []))]; m.log = (m.log || []).concat(d.log || []); });
      await put('contacts/' + c.id, m).catch(() => { }); for (const d of dups) { S.lists.filter(l => (l.ids || []).includes(d.id)).forEach(l => patch('lists/' + l.id, { ids: [...new Set(l.ids.map(x => x === d.id ? c.id : x))] }).catch(() => { })); await del('contacts/' + d.id).catch(() => { }); } toast('Fiches fusionnées'); });
  }, `${ic('book')}<h3>Contact</h3>`);
}

/* Lists */
function newList(ids) {
  modal({ title: 'Nouvelle liste', body: `<label class="f">Nom de la liste<input class="in" id="lN" placeholder="ex. DJ Paris prioritaires, Presse mode, VIP Londres"></label>`, foot: `<button class="btn" data-c>Annuler</button><button class="btn pri" data-s>Créer</button>`,
    onMount: (m, close) => { m.querySelector('[data-c]').onclick = close; m.querySelector('[data-s]').onclick = async () => { const n = m.querySelector('#lN').value.trim(); if (!n) return; try { await put('lists/l' + nid(), { name: n, ids: ids || [], createdBy: S.me.id, createdAt: Date.now() }); toast('Liste créée'); close(); } catch (e) { } }; } });
}
function manageLists() {
  modal({ title: 'Listes personnalisées', body: `<div id="lsBody"></div>`, foot: `<button class="btn pri" data-n>${ic('plus')}Nouvelle liste</button>`,
    onMount: (m, close) => {
      const draw = () => { m.querySelector('#lsBody').innerHTML = S.lists.length ? `<div class="card">${S.lists.map(l => `<div class="trow" style="cursor:default"><span class="tt"><b style="font-weight:550">${h(l.name)}</b> <span class="faint small">${(l.ids || []).length} contact(s)</span></span><button class="btn sm" data-sh="${h(l.id)}">Afficher</button><button class="btn sm ghost icon" data-ld="${h(l.id)}" aria-label="Supprimer">${ic('trash')}</button></div>`).join('')}</div>` : '<div class="empty">Aucune liste. Sélectionnez des contacts dans le tableau ou créez une liste vide.</div>';
        $$('[data-sh]', m).forEach(b => b.onclick = () => { S.ui.cf.list = b.dataset.sh; S.ui.cf.cat = 'all'; close(); renderAll(); });
        $$('[data-ld]', m).forEach(b => b.onclick = async () => { if (await confirmBox('Supprimer cette liste ? Les contacts restent dans la base.')) { await del('lists/' + b.dataset.ld).catch(() => { }); setTimeout(draw, 300); } }); };
      draw(); m.querySelector('[data-n]').onclick = () => { close(); newList([]); };
    } });
}

/* Contact picker (multi) used by events */
function pickContacts(o, cb) {
  let q = '', cat = o.defCat || o.cats[0], city = '', tag = '', lst = ''; const sel = new Set(); const ex = new Set(o.exclude || []);
  modal({ title: o.title, wide: true, body: `<div class="toolbar" style="margin:0"><div class="seg" id="pcCat">${o.cats.map(k => `<button data-pc="${k}">${h(LBL.ccat[k])}</button>`).join('')}</div><input class="in" id="pcQ" placeholder="Rechercher…" style="max-width:220px;min-height:36px"><select class="in" id="pcCity" style="width:auto;min-height:36px;padding:6px 10px"></select><select class="in" id="pcList" style="width:auto;min-height:36px;padding:6px 10px"><option value="">Toutes listes</option>${S.lists.map(l => `<option value="${h(l.id)}">${h(l.name)}</option>`).join('')}</select></div>
    <div class="card" style="max-height:46vh;overflow:auto" id="pcRes"></div>${o.withList ? `<label class="f">Ajouter dans la liste d’invités<input class="in" id="pcGL" list="pcGLs" placeholder="ex. VIP, Presse (facultatif)"><datalist id="pcGLs">${o.withList.map(l => `<option value="${h(l)}">`).join('')}</datalist></label>` : ''}`,
    foot: `<span class="small muted left" id="pcN"></span><button class="btn" data-c>Annuler</button><button class="btn pri" data-s>Ajouter</button>`,
    onMount: (m, close) => {
      const draw = () => {
        $$('[data-pc]', m).forEach(b => b.classList.toggle('on', b.dataset.pc === cat));
        const base = S.contacts.filter(c => c.cat === cat); const cities = [...new Set(base.map(c => c.city).filter(Boolean))].sort();
        m.querySelector('#pcCity').innerHTML = `<option value="">Toutes villes</option>${cities.map(c => `<option ${city === c ? 'selected' : ''}>${h(c)}</option>`).join('')}`;
        const L = lst ? ((S.lists.find(l => l.id === lst) || {}).ids || []) : null;
        const list = base.filter(c => (!city || c.city === city) && (!L || L.includes(c.id)) && (!q || norm([c.name, c.company, c.sub, c.city, (c.tags || []).join(' ')].join(' ')).includes(norm(q)))).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
        m.querySelector('#pcRes').innerHTML = list.length ? list.slice(0, 300).map(c => `<div class="trow" data-pk="${h(c.id)}" style="${ex.has(c.id) ? 'opacity:.45' : ''}"><span class="chk ${sel.has(c.id) || ex.has(c.id) ? 'on' : ''}">${sel.has(c.id) || ex.has(c.id) ? ic('check') : ''}</span><span class="tt"><b style="font-weight:550">${h(c.name)}</b> <span class="faint small">${h([c.company, c.sub, c.city].filter(Boolean).join(' · '))}</span></span>${ex.has(c.id) ? '<span class="small faint">déjà ajouté</span>' : ''}</div>`).join('') : `<div class="empty">Aucun contact.${base.length ? '' : ' Ajoutez-en depuis la page Contacts.'}</div>`;
        $$('[data-pk]', m).forEach(r => r.onclick = () => { const id = r.dataset.pk; if (ex.has(id)) return; sel.has(id) ? sel.delete(id) : sel.add(id); draw(); });
        m.querySelector('#pcN').textContent = sel.size + ' sélectionné(s)';
      };
      $$('[data-pc]', m).forEach(b => b.onclick = () => { cat = b.dataset.pc; city = ''; draw(); });
      m.querySelector('#pcQ').oninput = e => { q = e.target.value; draw(); };
      m.querySelector('#pcCity').onchange = e => { city = e.target.value; draw(); };
      m.querySelector('#pcList').onchange = e => { lst = e.target.value; draw(); };
      m.querySelector('[data-c]').onclick = close;
      m.querySelector('[data-s]').onclick = () => { if (!sel.size) { toast('Sélectionnez au moins un contact', 1); return; } cb([...sel], o.withList ? m.querySelector('#pcGL').value.trim() : ''); close(); };
      draw();
    } });
}
