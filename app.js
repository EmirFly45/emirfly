// EmirFly Hangar · app iPhone : encoder les vols et les crashs au terrain, sans PC.
// Tout est gardé dans le téléphone ; « Envoyer au Hangar » crée un fichier à enregistrer dans OneDrive (dossier « EmirFly Hangar »),
// le Hangar du PC l'importe tout seul. Les listes (drones, batteries, spots) viennent du fichier listes_telephone.json déposé par le Hangar.
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LS = { get: (k, d) => { try { const v = localStorage.getItem('ef_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set: (k, v) => { try { localStorage.setItem('ef_' + k, JSON.stringify(v)); } catch (e) { toast('Mémoire du téléphone pleine : envoie tes vols au Hangar'); } } };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const dateFr = d => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`, heureFr = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const minS = s => { s = Math.round(s || 0); return `${Math.floor(s / 60)} min ${pad(s % 60)} s`; };
function toast(t) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3200); }

// ---------- photos et vidéos : IndexedDB (trop gros pour le stockage simple)
const IDB = new Promise((ok, ko) => { const r = indexedDB.open('emirfly', 1); r.onupgradeneeded = () => r.result.createObjectStore('medias'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
const media = { put: async (k, blob) => { const db = await IDB; return new Promise((ok, ko) => { const t = db.transaction('medias', 'readwrite'); t.objectStore('medias').put(blob, k); t.oncomplete = ok; t.onerror = () => ko(t.error); }); },
  get: async k => { const db = await IDB; return new Promise(ok => { const r = db.transaction('medias').objectStore('medias').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); }); },
  del: async k => { const db = await IDB; return new Promise(ok => { const t = db.transaction('medias', 'readwrite'); t.objectStore('medias').delete(k); t.oncomplete = ok; t.onerror = ok; }); } };

// ---------- données
const D = { listesHangar: () => LS.get('listes', null), vols: () => LS.get('vols', []), entr: () => LS.get('entretiens', []), nouv: () => LS.get('nouveaux', { drones: [], batteries: [] }),
  listes: () => { const L = LS.get('listes', null), N = LS.get('nouveaux', { drones: [], batteries: [] }); if (!L && !N.drones.length && !N.batteries.length) return null;
    const B = L || { drones: [], batteries: [], spots: [], liste_crash: [] };
    return Object.assign({}, B, { drones: [...(B.drones || []), ...N.drones.filter(d => !d.envoye)], batteries: [...(B.batteries || []), ...N.batteries.filter(b => !b.envoye)] }); } };
const enAttente = () => [...D.vols().filter(v => !v.envoye), ...D.entr().filter(e => !e.envoye), ...D.nouv().drones.filter(x => !x.envoye), ...D.nouv().batteries.filter(x => !x.envoye)];
const drone = id => ((D.listes() || {}).drones || []).find(d => d.id === id) || {};
let S = { page: 'accueil' };
function go(p, extra) { Object.assign(S, extra || {}, { page: p }); rendu(); window.scrollTo(0, 0); }
$('#retour').onclick = e => { e.preventDefault(); go(S.page === 'ndrone' || S.page === 'nbat' ? (S.retourVers || 'vol') : S.page === 'seance' ? 'mesvols' : 'accueil'); };

function rendu() {
  $('#retour').style.display = S.page === 'accueil' ? 'none' : '';
  $('#titre').textContent = { accueil: 'EmirFly Hangar', vol: 'Nouveau vol', crash: 'Crash / dégâts', envoi: 'Envoyer au Hangar', listes: 'Mes listes', ndrone: 'Nouveau drone', nbat: 'Nouvelle batterie', mesvols: 'Mes vols', seance: 'Séance du ' + (S.seance || '') }[S.page] || 'EmirFly Hangar';
  ({ accueil: pAccueil, vol: pVol, crash: pCrash, envoi: pEnvoi, listes: pListes, ndrone: pNouveauDrone, nbat: pNouvelleBatterie, mesvols: pMesVols, seance: pSeance })[S.page]();
}

// ---------- accueil
function pAccueil() {
  const L = D.listes(), att = enAttente(), auj = dateFr(new Date());
  const VJ = D.vols().filter(v => v.date === auj);
  $('#main').innerHTML = `
    ${att.length ? `<div class="cd" style="background:#FFF4E5"><b>⏳ ${att.length} élément(s) pas encore envoyé(s) au Hangar</b><button class="bt" id="env">Envoyer au Hangar</button></div>`
      : `<div class="cd" style="background:#EEF8F1"><b>✓ Tout est envoyé au Hangar</b>${LS.get('dernier_envoi', '') ? `<div class="m">Dernier envoi : ${esc(LS.get('dernier_envoi', ''))}</div>` : ''}</div>`}
    ${L ? `<div class="lbl">Mes drones <span class="m">· listes du ${esc(L.maj || '?')}</span></div>${(L.drones || []).map(d => `<div class="cd vol"><div><b>${esc(d.nom)}</b><div class="m">⏱ ${esc(d.temps || '0 min')} · ${d.nb_vols || 0} vols${d.dernier ? ' · dernier ' + esc(d.dernier) : ''}</div></div></div>`).join('')}`
      : `<div class="cd"><b>Première fois ?</b><div class="m">Charge la liste de tes drones et batteries : le Hangar la dépose dans OneDrive (dossier « EmirFly Hangar », fichier « listes_telephone.json »).</div><button class="bt s" id="lst0">Charger mes listes</button></div>`}
    <button class="bt" id="nv">+ Nouveau vol</button>
    <button class="bt s" id="cr">🔧 J’ai crashé…</button>
    <button class="bt s" id="mv">⏱ Mes vols et mes séances</button>
    <div class="row" style="gap:8px"><button class="bt s" id="abat">🔋 Ajouter une batterie</button><button class="bt s" id="adr">🚁 Ajouter un drone</button></div>
    ${VJ.length ? `<div class="lbl">Aujourd’hui</div>${VJ.map(v => `<div class="cd vol"><div><b>${esc(drone(v.drone_id).nom || v.drone_nom)}</b> · ${esc(v.heure)} · ${minS(v.duree_s)}<div class="m">${v.batterie ? esc(v.batterie) : 'sans batterie'}${v.lieu ? ' · ' + esc(v.lieu) : ''}</div></div>${v.envoye ? '<span class="pill p-ok">envoyé</span>' : '<span class="pill p-w">⏳</span>'}</div>`).join('')}` : ''}
    <button class="bt s" id="lst">Mettre à jour mes listes</button>`;
  if ($('#env')) $('#env').onclick = () => go('envoi');
  $('#nv').onclick = () => go('vol', { brouillon: null });
  $('#cr').onclick = () => go('crash', { crash: null });
  $('#mv').onclick = () => go('mesvols');
  $('#abat').onclick = () => go('nbat', { retourVers: 'accueil' }); $('#adr').onclick = () => go('ndrone', { retourVers: 'accueil' });
  ($('#lst') || {}).onclick = () => go('listes'); if ($('#lst0')) $('#lst0').onclick = () => go('listes');
}

// ---------- mes vols : temps de vol + séances (résumé du Hangar + vols du téléphone pas encore envoyés)
const hm = sec => { sec = Math.round(sec || 0); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60); return h ? `${h} h ${pad(m)} min` : `${m} min`; };
const JOURS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const jourDe = d => { const [j, m, a] = d.split('/').map(Number); return JOURS[new Date(a, m - 1, j).getDay()] || ''; };
const cleD = d => { const [j, m, a] = (d || '01/01/1900').split('/'); return a + m + j; };
function seancesTout() {   // séances du Hangar + vols encodés ici et pas encore envoyés (⏳)
  const L = D.listesHangar() || {}, S0 = JSON.parse(JSON.stringify(L.seances || [])), par = Object.fromEntries(S0.map(x => [x.date, x]));
  for (const v of D.vols().filter(v => !v.envoye && !(v.pilote || '').trim())) {
    const x = par[v.date] || (par[v.date] = { date: v.date, duree_s: 0, nb: 0, lieu: v.lieu || '', vols: [] });
    if (!S0.includes(x)) S0.push(x);
    x.vols.push({ drone: drone(v.drone_id).nom || v.drone_nom || '?', nom: '⏳ téléphone', heure: v.heure, duree_s: v.duree_s, batterie: v.batterie || '', lieu: v.lieu || '', attente: true, nb: 1 });
    x.duree_s += v.duree_s || 0; x.nb += 1; if (!x.lieu && v.lieu) x.lieu = v.lieu;
  }
  return S0.sort((a, b) => cleD(b.date).localeCompare(cleD(a.date)));
}
function pMesVols() {
  const L = D.listesHangar() || {}, C = L.carnet || {}, att = D.vols().filter(v => !v.envoye && !(v.pilote || '').trim());
  const plus = att.reduce((t, v) => t + (v.duree_s || 0), 0), now = new Date(), an = String(now.getFullYear()), mo = `${pad(now.getMonth() + 1)}/${an}`;
  const plusA = att.filter(v => (v.date || '').endsWith(an)).reduce((t, v) => t + v.duree_s, 0), plusM = att.filter(v => (v.date || '').endsWith(mo)).reduce((t, v) => t + v.duree_s, 0);
  const sec = (t, s_) => s_ != null ? s_ : (() => { const m = /(\d+)\s*h\s*(\d+)|(\d+):(\d+)|(\d+)\s*min/.exec(String(t || '')); return !m ? 0 : m[1] ? m[1] * 3600 + m[2] * 60 : m[3] ? m[3] * 3600 + m[4] * 60 : m[5] * 60; })();
  const memeMois = C.mois_nom === mo, memeAn = C.annee_nom === an;
  const SE = seancesTout();
  $('#main').innerHTML = `<div class="row" style="gap:8px">${[['Total', hm((C.total_s || 0) + plus), `${(C.nb || 0) + att.length} vols`], [an, hm((memeAn ? sec(C.annee, C.annee_s) : 0) + plusA), `${(memeAn ? C.nb_annee || 0 : 0) + att.filter(v => (v.date || '').endsWith(an)).length} vols`],
      [['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'][now.getMonth()], hm((memeMois ? sec(C.mois, C.mois_s) : 0) + plusM), `${(memeMois ? C.nb_mois || 0 : 0) + att.filter(v => (v.date || '').endsWith(mo)).length} vols`]]
      .map(([t, v, n]) => `<div class="cd" style="flex:1;text-align:center;margin:0"><div class="m">${esc(t)}</div><b style="font-size:20px">${esc(v)}</b><div class="m">${esc(n.replace(/^([01]) vols$/, '$1 vol'))}</div></div>`).join('')}</div>
    <div class="m" style="margin:6px 2px 0">Total = ton carnet du pilote (carnet papier + Hangar)${att.length ? ` + ${att.length} vol(s) ⏳ pas encore envoyé(s)` : ''}. ${L.maj ? `Mis à jour le ${esc(L.maj)}.` : 'Charge tes listes pour voir ton total.'}</div>
    <div class="lbl">Séances</div>
    ${SE.map((x, i) => { const dr = [...new Set(x.vols.map(v => v.drone))], nbParDrone = dr.map(d => `${d}${dr.length > 1 ? ' ' + x.vols.filter(v => v.drone === d).length : ''}`);
      return `<div class="cd" data-se="${i}" style="cursor:pointer"><div class="vol"><b>${esc(jourDe(x.date))} ${esc(x.date.slice(0, 5))}${x.date.slice(6) !== an ? '/' + esc(x.date.slice(8)) : ''}</b><b>${esc(minS(x.duree_s))}</b></div>
        <div class="m">${esc(nbParDrone.join(' · '))} · ${x.nb} vol${x.nb > 1 ? 's' : ''}${x.lieu ? ' · ' + esc(x.lieu) : ''}${x.vols.some(v => v.attente) ? ' · ⏳' : ''}</div></div>`; }).join('') || '<div class="m">Pas encore de séance. Charge tes listes depuis OneDrive (accueil → Mettre à jour mes listes).</div>'}`;
  document.querySelectorAll('[data-se]').forEach(c => c.onclick = () => { S.seanceObj = SE[+c.dataset.se]; go('seance', { seance: SE[+c.dataset.se].date }); });
}
function pSeance() {
  const x = S.seanceObj; if (!x) return go('mesvols');
  const dr = [...new Set(x.vols.map(v => v.drone))], packs = new Set(x.vols.map(v => v.batterie).filter(Boolean));
  $('#main').innerHTML = `<div class="cd"><div class="vol"><b>Total</b><b>${esc(minS(x.duree_s))}</b></div><div class="m">${x.nb} vol${x.nb > 1 ? 's' : ''} · ${dr.length} drone${dr.length > 1 ? 's' : ''}${packs.size ? ` · ${packs.size} pack${packs.size > 1 ? 's' : ''}` : ''}${x.lieu ? ' · ' + esc(x.lieu) : ''}</div></div>
    ${dr.map(d => { const V = x.vols.filter(v => v.drone === d); return `<div class="lbl">${esc(d)} · ${V.length} vol${V.length > 1 ? 's' : ''} · ${esc(minS(V.reduce((t, v) => t + (v.duree_s || 0), 0)))}</div>
      ${V.map(v => `<div class="cd"><div class="vol"><span>${esc(v.heure)} · ${esc(v.nom)}</span><b>${esc(minS(v.duree_s))}</b></div><div class="m">${esc(v.batterie || 'batterie non notée')}${v.crash ? ' · crash noté 🔧' : ''}${v.attente ? ' · pas encore envoyé ⏳' : ''}</div></div>`).join('')}`; }).join('')}`;
}

// ---------- listes (drones, batteries, spots) venues du Hangar
function pListes() {
  const L = D.listes();
  $('#main').innerHTML = `<div class="cd"><b>Charger les listes du Hangar</b><div class="m">Touche le bouton, puis choisis dans OneDrive : dossier « EmirFly Hangar » → « listes_telephone.json ». Le Hangar met ce fichier à jour à chaque démarrage.</div>
    <input type="file" id="f" accept=".json,application/json" style="margin-top:10px"></div>
    ${L ? `<div class="cd"><div class="m">Listes actuelles : ${esc(L.maj || '?')}</div><div>${(L.drones || []).length} drones · ${(L.batteries || []).length} batteries · ${(L.spots || []).length} spots</div></div>` : ''}`;
  $('#f').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const j = JSON.parse(await f.text()); if (j.format !== 'emirfly-listes') throw new Error('ce n’est pas le fichier listes_telephone.json');
      LS.set('listes', j); toast(`Listes chargées : ${(j.drones || []).length} drones, ${(j.batteries || []).length} batteries`); go('accueil'); }
    catch (err) { toast('Fichier illisible : ' + err.message); }
  };
}

// ---------- nouveau vol
const RESSENTIS = ['Bien', 'Trop vif', 'Trop mou', 'Propwash', 'Oscillations', 'Moteurs chauds', 'Vibrations'];
function brouillon() {
  if (!S.brouillon) { const maintenant = new Date(), dern = LS.get('dernier_choix', {});
    S.brouillon = LS.get('brouillon', null) || { uid: uid(), drone_id: dern.drone_id || null, battery_id: null, date: dateFr(maintenant), heure: heureFr(maintenant), duree_s: 0, heure_tapee: false,
      lat: null, lon: null, precision_m: null, lieu: '', type: dern.type || 'Loisir', pilote: '', ressenti: [], ressenti_texte: '', note: '' }; }
  return S.brouillon;
}
function sauveBrouillon() { LS.set('brouillon', S.brouillon); }
function pVol() {
  const B = brouillon(), L = D.listes() || { drones: [], batteries: [], spots: [] };
  const bats = (L.batteries || []).filter(b => !B.drone_id || !(b.drones || []).length || (b.drones || []).includes(B.drone_id));
  const autres = (L.batteries || []).filter(b => !bats.includes(b));
  $('#main').innerHTML = `
    <div class="lbl">Drone</div><div class="chips">${(L.drones || []).map(d => `<button class="chip ${B.drone_id === d.id ? 'on' : ''}" data-dr="${d.id}">${avatar(d, '🚁')}${esc(d.nom)}${d.externe ? ' 👤' : ''}${d.nouveau ? ' ✚' : ''}</button>`).join('')}<button class="chip" id="ndr" style="border-style:dashed;color:var(--or)">+ Autre drone</button></div>
    <div class="lbl">Batterie</div><div class="chips">${bats.map(b => `<button class="chip ${B.battery_id === b.id ? 'on' : ''}" data-ba="${b.id}" style="text-align:left">${avatar(b, '🔋')}${esc(batNom(b))}</button>`).join('')}
      ${autres.length ? `<button class="chip" id="autres">Autres…</button>` : ''}<button class="chip ${B.battery_id === null ? 'on' : ''}" data-ba="">aucune</button><button class="chip" id="nba" style="border-style:dashed;color:var(--or)">+ Batterie</button></div>
    <div id="autresL" class="chips" style="display:none;margin-top:8px">${autres.map(b => `<button class="chip ${B.battery_id === b.id ? 'on' : ''}" data-ba="${b.id}" style="text-align:left">${avatar(b, '🔋')}${esc(batNom(b))}</button>`).join('')}</div>
    <div class="lbl">Temps de vol (lu sur la radio ou l’OSD)</div><div class="cd"><div class="row" style="justify-content:center;gap:10px">
      <select id="mn" class="roue">${Array.from({ length: 60 }, (_, i) => `<option value="${i}" ${Math.floor((B.duree_s || 0) / 60) === i ? 'selected' : ''}>${i}</option>`).join('')}</select><b style="font-size:18px">min</b>
      <select id="sc" class="roue">${Array.from({ length: 60 }, (_, i) => `<option value="${i}" ${(B.duree_s || 0) % 60 === i ? 'selected' : ''}>${pad(i)}</option>`).join('')}</select><b style="font-size:18px">s</b></div>
      <div class="m" style="margin-top:6px;text-align:center">Touche un chiffre : la roulette de l’iPhone s’ouvre. Exemple : 03:31 → 3 min 31 s</div></div>
    <div class="lbl">Décollage (position du téléphone)</div><div class="cd"><div id="pos">${posTexte(B)}</div><button class="chip" id="gps" style="margin-top:8px">📍 Prendre la position</button>
      <input id="lieu" placeholder="Nom du lieu (facultatif)" value="${esc(B.lieu)}" style="margin-top:8px"></div>
    <div class="lbl">Date et heure</div><div class="row"><input id="dt" value="${esc(B.date)}"><input id="hr" value="${esc(B.heure)}"></div>
    <div class="lbl">Type</div><div class="chips">${['Loisir', 'Vol test', 'Mission pro', 'Formation'].map(t => `<button class="chip ${B.type === t ? 'on' : ''}" data-ty="${t}">${t}</button>`).join('')}</div>
    <div class="lbl">Pilote</div><input id="pi" placeholder="vide = moi" value="${esc(B.pilote)}">
    <div class="lbl">Ressenti</div><div class="chips">${RESSENTIS.map(r => `<button class="chip ${B.ressenti.includes(r) ? 'on' : ''}" data-rs="${r}">${r}</button>`).join('')}</div>
    <textarea id="rt" placeholder="Ton ressenti avec tes mots (facultatif)" style="margin-top:8px">${esc(B.ressenti_texte)}</textarea>
    <div class="lbl">Note</div><textarea id="no" placeholder="facultatif">${esc(B.note)}</textarea>
    <button class="bt" id="ok">Enregistrer le vol</button><button class="bt s" id="crv">🔧 J’ai crashé pendant ce vol…</button><button class="bt s" id="an">Annuler ce vol</button>`;
  const lit = () => { B.lieu = $('#lieu').value.trim(); B.date = $('#dt').value.trim(); const h = $('#hr').value.trim(); if (h !== B.heure) B.heure_tapee = true; B.heure = h;
    B.pilote = $('#pi').value.trim(); B.ressenti_texte = $('#rt').value.trim(); B.note = $('#no').value.trim(); B.duree_s = Math.max(0, (parseInt($('#mn').value, 10) || 0) * 60 + Math.min(59, parseInt($('#sc').value, 10) || 0)); sauveBrouillon(); };
  document.querySelectorAll('[data-dr]').forEach(b => b.onclick = () => { lit(); B.drone_id = idDe(b.dataset.dr); B.battery_id = null; sauveBrouillon(); pVol(); });
  document.querySelectorAll('[data-ba]').forEach(b => b.onclick = () => { lit(); B.battery_id = b.dataset.ba ? idDe(b.dataset.ba) : null; sauveBrouillon(); pVol(); });
  $('#ndr').onclick = () => { lit(); go('ndrone', { retourVers: 'vol' }); };
  $('#nba').onclick = () => { lit(); go('nbat', { retourVers: 'vol' }); };
  document.querySelectorAll('[data-ty]').forEach(b => b.onclick = () => { lit(); B.type = b.dataset.ty; sauveBrouillon(); pVol(); });
  document.querySelectorAll('[data-rs]').forEach(b => b.onclick = () => { lit(); B.ressenti = B.ressenti.includes(b.dataset.rs) ? B.ressenti.filter(x => x !== b.dataset.rs) : [...B.ressenti, b.dataset.rs]; sauveBrouillon(); pVol(); });
  if ($('#autres')) $('#autres').onclick = () => { $('#autresL').style.display = 'flex'; };
  $('#gps').onclick = () => { lit(); prendrePosition(B); };
  if (B.lat == null && !S.gpsDemande) { S.gpsDemande = 1; prendrePosition(B); }
  $('#ok').onclick = () => { lit();
    if (!B.drone_id) return toast('Choisis le drone');
    if (!B.duree_s) return toast('Indique le temps de vol (minutes et secondes)');
    if (!B.heure_tapee) { const dep = new Date(Date.now() - B.duree_s * 1000 - 60000); B.heure = heureFr(dep); B.date = dateFr(dep); }   // heure de décollage ≈ maintenant − temps de vol (pour retrouver le log blackbox du même vol)
    const d = drone(B.drone_id), b = ((D.listes() || {}).batteries || []).find(x => x.id === B.battery_id);
    const V = D.vols(); V.push(Object.assign({}, B, { drone_nom: d.nom || '', batterie: b ? batNom(b) : '', cree: new Date().toISOString(), envoye: false })); LS.set('vols', V);
    LS.set('dernier_choix', { drone_id: B.drone_id, type: B.type }); LS.set('brouillon', null); S.brouillon = null; S.gpsDemande = 0;
    toast('Vol enregistré dans le téléphone'); go('accueil'); };
  $('#crv').onclick = () => { lit(); go('crash', { crash: null, crashDrone: B.drone_id, crashVol: B.uid }); };
  $('#an').onclick = () => { if (!confirm('Annuler ce vol ? Il ne sera pas enregistré.')) return; LS.set('brouillon', null); S.brouillon = null; go('accueil'); };
}
function lireTemps(t) {   // « 3:31 », « 3.31 », « 3,31 », « 3 31 » = 3 min 31 s ; « 4 » = 4 min ; « 3,5 » = 3 min 50 s comme sur la radio
  t = String(t || '').trim(); if (!t) return 0;
  const m = /^(\d{1,3})\s*[:.,h' ]\s*(\d{1,2})$/.exec(t); if (m) return (+m[1]) * 60 + Math.min(59, +m[2] * (m[2].length === 1 ? 10 : 1));
  const n = parseFloat(t.replace(',', '.')); return n > 0 ? Math.round(n * 60) : 0;
}
function posTexte(B) { return B.lat != null ? `<b>📍 ${B.lat.toFixed(5)}, ${B.lon.toFixed(5)}</b> <span class="m">(± ${Math.round(B.precision_m || 0)} m)</span>` : '<span class="m">Position pas encore prise.</span>'; }
function spotProche(lat, lon) {
  let best = null; for (const s of ((D.listes() || {}).spots || [])) { if (s.lat == null) continue; const d = Math.hypot((s.lat - lat) * 111000, (s.lon - lon) * 111000 * Math.cos(lat * Math.PI / 180)); if (d < 600 && (!best || d < best.d)) best = { nom: s.nom, d }; }
  return best;
}
function prendrePosition(B) {
  if (!navigator.geolocation) return toast('Localisation indisponible sur ce téléphone');
  const e = $('#pos'); if (e) e.innerHTML = '<span class="m">Recherche de la position…</span>';
  navigator.geolocation.getCurrentPosition(p => { B.lat = p.coords.latitude; B.lon = p.coords.longitude; B.precision_m = p.coords.accuracy;
    const sp = spotProche(B.lat, B.lon); if (sp && !B.lieu) { B.lieu = sp.nom; if ($('#lieu')) $('#lieu').value = sp.nom; }
    sauveBrouillon(); const x = $('#pos'); if (x) x.innerHTML = posTexte(B); },
    err => { const x = $('#pos'); if (x) x.innerHTML = `<span class="m">Position impossible (${esc(err.message)}). Autorise la localisation pour cette app dans Réglages → Confidentialité → Service de localisation.</span>`; },
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
}

// ---------- nouveau drone / nouvelle batterie (créés au Hangar au prochain envoi ; id provisoire « n_… »)
const batNom = b => {   // « Tattu R-Line · 1400 mAh · 6S · n° 53 » (pas deux fois « 6S », capacité toujours affichée)
  const nm = [b.marque, b.modele].filter(Boolean).join(' ').replace(/\s*\b\d+\s*S\b/gi, '').replace(/\s*\b\d{3,5}\s*mAh\b/gi, '').replace(/\s{2,}/g, ' ').trim();
  return [nm, b.capacite ? `${b.capacite} mAh` : 'capacité ?', b.cellules || '', b.numero ? `n° ${b.numero}` : ''].filter(Boolean).join(' · ');
};
const avatar = (x, emoji) => x && x.photo ? `<img src="${x.photo}" alt="" style="width:26px;height:26px;border-radius:50%;object-fit:cover;vertical-align:middle;margin:-4px 6px -4px -6px">` : `<span style="display:inline-block;width:26px;height:26px;line-height:26px;text-align:center;border-radius:50%;background:#EEF0F3;margin:-4px 6px -4px -6px">${emoji}</span>`;
async function photoReduite(file) {   // photo prise avec l'iPhone -> JPEG 1600 px (assez pour que l'IA lise l'etiquette)
  const img = await createImageBitmap(file); const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return { grande: c.toDataURL('image/jpeg', 0.88), mini: (() => { const m = document.createElement('canvas'), t = 96, sd = Math.min(c.width, c.height); m.width = m.height = t;
    m.getContext('2d').drawImage(c, (c.width - sd) / 2, (c.height - sd) / 2, sd, sd, 0, 0, t, t); return m.toDataURL('image/jpeg', 0.8); })() };
}
const idDe = x => /^-?\d+$/.test(String(x)) ? +x : String(x);
const CATS = ['5"', 'Cinewhoop', 'Long range', 'Tinywhoop', '7"', 'Autre'];
function champPhoto(T, titre, plusieurs) {   // photothèque, appareil photo ou fichiers (pas de « capture » : l'iPhone propose les trois)
  const P = T.photos || [];
  return `<div class="lbl">${titre}</div><div class="cd"><div class="ph">${P.map((x, i) => `<div style="position:relative"><img src="${x.mini}" style="width:72px;height:72px;border-radius:12px;object-fit:cover">
      <a data-phx="${i}" style="position:absolute;top:-6px;right:-6px;background:#1D2330;color:#fff;border-radius:50%;width:22px;height:22px;text-align:center;line-height:22px;font-size:13px">×</a>${i === 0 ? '<div class="m" style="text-align:center">icône</div>' : ''}</div>`).join('')}</div>
    <label class="bt s" style="text-align:center;margin-top:${P.length ? 8 : 0}px">📷 ${P.length ? (plusieurs ? 'Ajouter une autre photo' : 'Changer la photo') : 'Ajouter une photo'}<input type="file" id="pho" accept="image/*" ${plusieurs ? 'multiple' : ''} style="display:none"></label>
    <div class="m" style="margin-top:6px">L’iPhone propose : Photothèque, Prendre une photo ou Choisir un fichier.</div></div>`;
}
function lierPhoto(T, apres, plusieurs) {
  const i = $('#pho'); if (!i) return;
  i.onchange = async e => { T.photos = T.photos || [];
    if (!plusieurs) { for (const x of T.photos) await media.del(x.cle); T.photos = []; }
    for (const f of e.target.files) { const r = await photoReduite(f), k = 'p_' + uid(); await media.put(k, await (await fetch(r.grande)).blob()); T.photos.push({ cle: k, mini: r.mini }); }
    T.mini = T.photos[0] ? T.photos[0].mini : null; apres(); };
  document.querySelectorAll('[data-phx]').forEach(x => x.onclick = async ev => { ev.preventDefault(); const j = +x.dataset.phx; await media.del(T.photos[j].cle); T.photos.splice(j, 1); T.mini = T.photos[0] ? T.photos[0].mini : null; apres(); });
}
function pNouveauDrone() {
  const T = S.nd = S.nd || { nom: '', a_moi: true, proprietaire: '', categorie: '5"' };
  $('#main').innerHTML = `${champPhoto(T, 'Photo du drone (sert d’icône)')}<div class="lbl">Nom</div><input id="nm" placeholder="ex. Nazgul 5 de Karim" value="${esc(T.nom)}">
    <div class="lbl">À qui ?</div><div class="chips"><button class="chip ${T.a_moi ? 'on' : ''}" data-am="1">À moi</button><button class="chip ${T.a_moi ? '' : 'on'}" data-am="0">À un ami</button></div>
    ${T.a_moi ? '' : `<div class="lbl">Propriétaire</div><input id="pr" placeholder="Prénom de ton ami" value="${esc(T.proprietaire)}">`}
    <div class="lbl">Catégorie</div><div class="chips">${CATS.map(c => `<button class="chip ${T.categorie === c ? 'on' : ''}" data-ca="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div class="m" style="margin-top:10px">${T.a_moi ? 'Il entrera dans ta flotte au prochain envoi au Hangar.' : 'Il ira dans « Drones des autres » : hors de ta flotte et de ton carnet.'}</div>
    <button class="bt" id="ok">Ajouter</button>`;
  const lit = () => { T.nom = $('#nm').value.trim(); if ($('#pr')) T.proprietaire = $('#pr').value.trim(); };
  document.querySelectorAll('[data-am]').forEach(b => b.onclick = () => { lit(); T.a_moi = b.dataset.am === '1'; pNouveauDrone(); });
  document.querySelectorAll('[data-ca]').forEach(b => b.onclick = () => { lit(); T.categorie = b.dataset.ca; pNouveauDrone(); });
  lierPhoto(T, () => { lit(); pNouveauDrone(); }, false);
  $('#ok').onclick = () => { lit(); if (!T.nom) return toast('Donne un nom au drone');
    if ((D.listes() || { drones: [] }).drones.some(d => d.nom.toLowerCase() === T.nom.toLowerCase())) return toast('Ce drone existe déjà');
    const N = D.nouv(), d = { id: 'n_' + uid(), nom: T.nom, categorie: T.categorie, externe: !T.a_moi, proprietaire: T.a_moi ? '' : T.proprietaire, nouveau: true, envoye: false, photo: T.mini || null, photo_cles: (T.photos || []).map(x => x.cle) };
    N.drones.push(d); LS.set('nouveaux', N); S.nd = null;
    if (S.retourVers === 'vol' && S.brouillon) { S.brouillon.drone_id = d.id; S.brouillon.battery_id = null; sauveBrouillon(); }
    toast(`${d.nom} ajouté`); go(S.retourVers || 'vol'); };
}
function pNouvelleBatterie() {
  const L = D.listes() || { drones: [] }, B0 = S.brouillon || {};
  const T = S.nb = S.nb || { numero: '', capacite: '', cellules: '6S', a_moi: true, proprietaire: '', drones: B0.drone_id ? [B0.drone_id] : [] };
  $('#main').innerHTML = `${champPhoto(T, 'Photos de l’étiquette (une ou plusieurs : l’IA du PC lira marque, mAh, S, C, poids)', true)}
    <div class="m" style="margin:-4px 2px 6px">Les cases ci-dessous sont facultatives : à l’arrivée au PC, l’IA remplit ce qui manque, puis tu vérifies dans le Hangar (page Batterie).</div>
    <div class="lbl">Nom (marque et modèle)</div><input id="no2" placeholder="ex. Tattu R-Line V5.0 (facultatif si photo)" value="${esc(T.nom || '')}">
    <div class="lbl">Numéro (écrit sur le pack)</div><input id="nu" placeholder="ex. 61" value="${esc(T.numero)}">
    <div class="lbl">Capacité (mAh)</div><input id="ca" inputmode="numeric" placeholder="ex. 1300" value="${esc(T.capacite)}">
    <div class="lbl">Date d’achat</div><input id="da" type="date" value="${esc(T.date_achat || '')}">
    <div class="lbl">Cellules</div><div class="chips">${['1S', '2S', '3S', '4S', '6S'].map(c => `<button class="chip ${T.cellules === c ? 'on' : ''}" data-ce="${c}">${c}</button>`).join('')}</div>
    <div class="lbl">À qui ?</div><div class="chips"><button class="chip ${T.a_moi ? 'on' : ''}" data-am="1">À moi</button><button class="chip ${T.a_moi ? '' : 'on'}" data-am="0">À un ami</button></div>
    ${T.a_moi ? `<div class="lbl">Pour le drone</div><div class="chips">${(L.drones || []).filter(d => !d.externe).map(d => `<button class="chip ${T.drones.includes(d.id) ? 'on' : ''}" data-bd="${d.id}">${esc(d.nom)}</button>`).join('')}</div>`
      : `<div class="lbl">Propriétaire</div><input id="pr" placeholder="Prénom de ton ami" value="${esc(T.proprietaire)}">`}
    <div class="m" style="margin-top:10px">${T.a_moi ? 'Elle entrera dans ton inventaire au prochain envoi au Hangar.' : 'Elle ira dans « batteries des autres » : hors de ton inventaire.'}</div>
    <button class="bt" id="ok">Ajouter</button>`;
  const lit = () => { T.nom = $('#no2').value.trim(); T.numero = $('#nu').value.trim(); T.capacite = $('#ca').value.trim(); T.date_achat = $('#da').value; if ($('#pr')) T.proprietaire = $('#pr').value.trim(); };
  lierPhoto(T, () => { lit(); pNouvelleBatterie(); }, true);
  document.querySelectorAll('[data-ce]').forEach(b => b.onclick = () => { lit(); T.cellules = b.dataset.ce; pNouvelleBatterie(); });
  document.querySelectorAll('[data-am]').forEach(b => b.onclick = () => { lit(); T.a_moi = b.dataset.am === '1'; pNouvelleBatterie(); });
  document.querySelectorAll('[data-bd]').forEach(b => b.onclick = () => { lit(); const id = idDe(b.dataset.bd); T.drones = T.drones.includes(id) ? T.drones.filter(x => x !== id) : [...T.drones, id]; pNouvelleBatterie(); });
  $('#ok').onclick = () => { lit(); if (!T.numero && !T.capacite && !(T.photos || []).length) return toast('Indique le numéro, la capacité ou ajoute une photo de l’étiquette');
    const N = D.nouv(), b = { id: 'n_' + uid(), numero: T.numero || `${T.capacite} ${T.cellules}`.trim(), marque: T.nom || '', modele: '', capacite: T.capacite, cellules: T.cellules, date_achat: T.date_achat ? T.date_achat.split('-').reverse().join('/') : '', externe: !T.a_moi,
      proprietaire: T.a_moi ? '' : T.proprietaire, drones: T.a_moi ? T.drones : [], nouveau: true, envoye: false, photo: T.mini || null, photo_cles: (T.photos || []).map(x => x.cle) };
    N.batteries.push(b); LS.set('nouveaux', N); S.nb = null;
    if (S.retourVers === 'vol' && S.brouillon) { S.brouillon.battery_id = b.id; sauveBrouillon(); }
    toast(`${batNom(b)} ajoutée`); go(S.retourVers || 'vol'); };
}

// ---------- crash / dégâts
function pCrash() {
  const L = D.listes() || { drones: [] };
  if (!S.crash) S.crash = { uid: uid(), drone_id: S.crashDrone || (LS.get('dernier_choix', {}).drone_id) || null, vol_uid: S.crashVol || null, date: dateFr(new Date()), genre: 'crash', titre: '', texte: '',
    items: (L.liste_crash || []).map(t => ({ texte: t, fait: false })), medias: [] };
  const C = S.crash;
  $('#main').innerHTML = `
    <div class="lbl">Drone</div><div class="chips">${(L.drones || []).map(d => `<button class="chip ${C.drone_id === d.id ? 'on' : ''}" data-dr="${d.id}">${esc(d.nom)}</button>`).join('')}</div>
    <div class="lbl">Ce qui s’est passé</div><input id="ti" placeholder="ex. arbre, chute de 4 m" value="${esc(C.titre)}">
    <div class="lbl">Dégâts vus</div><textarea id="tx" placeholder="facultatif">${esc(C.texte)}</textarea>
    <div class="lbl">Photos et vidéos des dégâts</div><div class="cd"><div class="ph" id="ph"></div>
      <label class="bt s" style="text-align:center">📷 Ajouter des photos / vidéos<input type="file" id="fm" accept="image/*,video/*" multiple style="display:none"></label>
      <div class="m" style="margin-top:6px">L’IA du PC les analysera et complétera la liste des réparations.</div></div>
    <div class="lbl">Réparations à faire</div><div class="cd">${C.items.map((it, i) => `<label class="it"><input type="checkbox" data-it="${i}" ${it.fait ? 'checked' : ''}><span>${esc(it.texte)}</span></label>`).join('') || '<div class="m">Liste de contrôle disponible après « Mettre à jour mes listes ».</div>'}
      <input id="aj" placeholder="Ajouter une réparation puis ↵" style="margin-top:8px"></div>
    <button class="bt" id="ok">Enregistrer</button>`;
  const lit = () => { C.titre = $('#ti').value.trim(); C.texte = $('#tx').value.trim(); };
  (async () => { const z = $('#ph'); for (const m of C.medias) { const b = await media.get(m.cle); if (!b) continue; const u = URL.createObjectURL(b); z.insertAdjacentHTML('beforeend', m.type.startsWith('video') ? `<video src="${u}" muted></video>` : `<img src="${u}">`); } })();
  document.querySelectorAll('[data-dr]').forEach(b => b.onclick = () => { lit(); C.drone_id = idDe(b.dataset.dr); pCrash(); });
  document.querySelectorAll('[data-it]').forEach(c => c.onchange = () => { C.items[+c.dataset.it].fait = c.checked; });
  $('#aj').onkeydown = e => { if (e.key !== 'Enter' || !e.target.value.trim()) return; lit(); C.items.push({ texte: e.target.value.trim(), fait: false, moi: true }); pCrash(); };
  $('#fm').onchange = async e => { lit(); for (const f of e.target.files) { const k = 'm_' + uid(); await media.put(k, f); C.medias.push({ cle: k, nom: f.name || (k + (f.type.startsWith('video') ? '.mov' : '.jpg')), type: f.type || 'image/jpeg', taille: f.size }); }
    toast(`${e.target.files.length} fichier(s) ajouté(s)`); pCrash(); };
  $('#ok').onclick = () => { lit(); if (!C.drone_id) return toast('Choisis le drone');
    const E = D.entr(); E.push(Object.assign({}, C, { drone_nom: drone(C.drone_id).nom || '', cree: new Date().toISOString(), envoye: false })); LS.set('entretiens', E);
    S.crash = null; toast('Crash enregistré dans le téléphone'); go('accueil'); };
}

// ---------- envoi au Hangar (fichier à enregistrer dans OneDrive)
const enBase64 = blob => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.readAsDataURL(blob); });
async function pEnvoi() {
  const V = D.vols().filter(v => !v.envoye), E = D.entr().filter(e => !e.envoye), N = D.nouv(), ND = N.drones.filter(x => !x.envoye), NB = N.batteries.filter(x => !x.envoye);
  const tailleMo = E.reduce((t, e) => t + e.medias.reduce((a, m) => a + (m.taille || 0), 0), 0) / 1e6 * 1.37;
  $('#main').innerHTML = `<div class="cd"><b>${V.length} vol(s) · ${E.length} crash / entretien${ND.length ? ` · ${ND.length} nouveau(x) drone(s)` : ''}${NB.length ? ` · ${NB.length} nouvelle(s) batterie(s)` : ''}</b><div class="m">Fichier d’environ ${Math.max(0.1, tailleMo).toFixed(1).replace('.', ',')} Mo${tailleMo > 80 ? ' : vidéos lourdes, préfère le Wi-Fi' : ''}</div></div>
    <div class="cd"><b>Comment faire</b><ol style="margin:6px 0 0 18px;padding:0"><li>Touche « Créer le fichier ».</li><li>Choisis <b>« Enregistrer dans Fichiers »</b>.</li><li>Va dans <b>OneDrive → EmirFly Hangar → Téléphone</b>, puis « Enregistrer ».</li></ol>
      <div class="m" style="margin-top:6px">Le Hangar du PC l’importera tout seul au démarrage (vols, crashs, photos).</div></div>
    <button class="bt" id="go">Créer le fichier</button><div id="apres"></div>`;
  $('#go').onclick = async () => {
    $('#go').textContent = 'Préparation…'; $('#go').disabled = true;
    const ent = [];
    for (const e of E) { const M = []; for (const m of e.medias) { const b = await media.get(m.cle); if (b) M.push({ nom: m.nom, type: m.type, data: await enBase64(b) }); }
      ent.push(Object.assign({}, e, { medias: M })); }
    const now = new Date(), id = 'env_' + now.toISOString().replace(/[-:T]/g, '').slice(0, 14) + '_' + uid().slice(-4);
    const avecPhoto = async L => { const out = []; for (const x of L) { const y = Object.assign({}, x), P = [];
      for (const k of (x.photo_cles || (x.photo_cle ? [x.photo_cle] : []))) { const bl = await media.get(k); if (bl) P.push({ nom: 'photo.jpg', type: 'image/jpeg', data: await enBase64(bl) }); }
      y.photo = P[0] || null; y.photos = P; out.push(y); } return out; };
    const contenu = JSON.stringify({ format: 'emirfly-telephone', version: 1, envoi_id: id, cree: now.toISOString(), nouveaux_drones: await avecPhoto(ND), nouvelles_batteries: await avecPhoto(NB), vols: V, entretiens: ent });
    const nom = `emirfly_${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}.json`;
    const fichier = new File([contenu], nom, { type: 'application/json' });
    let partage = false;
    try { if (navigator.canShare && navigator.canShare({ files: [fichier] })) { await navigator.share({ files: [fichier], title: 'EmirFly Hangar' }); partage = true; } } catch (err) { if (err.name === 'AbortError') { $('#go').textContent = 'Créer le fichier'; $('#go').disabled = false; return; } }
    if (!partage) { const a = document.createElement('a'); a.href = URL.createObjectURL(fichier); a.download = nom; a.click(); }
    $('#go').style.display = 'none';
    $('#apres').innerHTML = `<div class="cd"><b>Le fichier « ${esc(nom)} » est-il bien enregistré dans OneDrive ?</b></div><button class="bt ok" id="oui">Oui, c’est envoyé ✓</button><button class="bt s" id="non">Non, recommencer</button>`;
    $('#oui').onclick = async () => {
      LS.set('vols', D.vols().map(v => V.find(x => x.uid === v.uid) ? Object.assign(v, { envoye: true, envoi: id }) : v));
      LS.set('entretiens', D.entr().map(e => E.find(x => x.uid === e.uid) ? Object.assign(e, { envoye: true, envoi: id }) : e));
      const N2 = D.nouv(); N2.drones.forEach(x => { if (ND.find(y => y.id === x.id)) x.envoye = true; }); N2.batteries.forEach(x => { if (NB.find(y => y.id === x.id)) x.envoye = true; }); LS.set('nouveaux', N2);
      for (const e of E) for (const m of e.medias) await media.del(m.cle);   // les photos sont maintenant au Hangar : on libère le téléphone
      LS.set('dernier_envoi', `${dateFr(now)} ${heureFr(now)}`);
      const lim = Date.now() - 30 * 864e5;   // on garde 30 jours d'historique dans le téléphone
      LS.set('vols', D.vols().filter(v => !v.envoye || new Date(v.cree).getTime() > lim)); LS.set('entretiens', D.entr().filter(e => !e.envoye || new Date(e.cree).getTime() > lim));
      toast('Envoyé au Hangar ✓'); go('accueil'); };
    $('#non').onclick = () => pEnvoi();
  };
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
rendu();
