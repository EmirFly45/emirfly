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
const minS = s => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h} h ${pad(m)} min` : `${m} min ${pad(s % 60)} s`; };   // « 3 min 31 s » ou « 1 h 34 min »
const hTxt = t => { const x = String(t || '').trim(), m = x.match(/^(\d+):(\d{2})$/); return m ? (+m[1] ? `${+m[1]} h ${m[2]} min` : `${+m[2]} min`) : (x || '0 min'); };   // ancien format « 1:34 » = heures:minutes
function toast(t) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3200); }

// ---------- photos et vidéos : IndexedDB (trop gros pour le stockage simple)
const IDB = new Promise((ok, ko) => { const r = indexedDB.open('emirfly', 1); r.onupgradeneeded = () => r.result.createObjectStore('medias'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
const media = { put: async (k, blob) => { const db = await IDB; return new Promise((ok, ko) => { const t = db.transaction('medias', 'readwrite'); t.objectStore('medias').put(blob, k); t.oncomplete = ok; t.onerror = () => ko(t.error); }); },
  get: async k => { const db = await IDB; return new Promise(ok => { const r = db.transaction('medias').objectStore('medias').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); }); },
  del: async k => { const db = await IDB; return new Promise(ok => { const t = db.transaction('medias', 'readwrite'); t.objectStore('medias').delete(k); t.oncomplete = ok; t.onerror = ok; }); } };

// ---------- données
const VERSION_APP = 61;
const ETAT = "Vol d'État", etoile = v => v.type === ETAT ? '<span style="color:#E0A100" aria-label="Vol d’État">★</span> ' : '';   // version 51
if (document.querySelector('#ver')) document.querySelector('#ver').textContent = 'version ' + VERSION_APP;   // version visible en haut à droite
const NOUV0 = () => ({ drones: [], batteries: [], spots: [], photos_drones: [], reglages: [], etats: [], charges: [], modifs: [], mesures: [], terrain: [], zones: [], perdus: [] });
const D = { listesHangar: () => LS.get('listes', null), vols: () => LS.get('vols', []), entr: () => LS.get('entretiens', []), nouv: () => Object.assign(NOUV0(), LS.get('nouveaux', {})),
  listes: () => { const L = LS.get('listes', null), N = LS.get('nouveaux', { drones: [], batteries: [] }); if (!L && !N.drones.length && !N.batteries.length) return null;
    const B = L || { drones: [], batteries: [], spots: [], liste_crash: [] };
    const M = (N.modifs || []).filter(x => !x.envoye || x.date_iso > majListes()), app = (L_, g) => L_.map(x => { const m = M.filter(y => y.genre === g && y.id === x.id); return m.length ? Object.assign({}, x, ...m.map(y => y.champs), { modifie: m.some(y => !y.envoye) }) : x; });
    return Object.assign({}, B, { drones: app([...(B.drones || []), ...N.drones.filter(d => !d.envoye)], 'drone'), batteries: app([...(B.batteries || []), ...N.batteries.filter(b => !b.envoye)], 'batterie') }); } };
const enAttente = () => { const N = D.nouv(); return [...D.vols().filter(v => !v.envoye), ...D.entr().filter(e => !e.envoye), ...['drones', 'batteries', 'spots', 'photos_drones', 'reglages', 'etats', 'charges', 'modifs', 'mesures', 'terrain', 'zones', 'perdus'].flatMap(k => (N[k] || []).filter(x => !x.envoye)), ...LS.get('demandes_cam', []).filter(x => x.texte && !x.envoye)]; };
// version 17 : état d'un pack = celui du Hangar, sauf si tu l'as déclassé sur le téléphone depuis
const ETAT_TEL = { 'À surveiller': 'Suspect', 'Hors vol': 'Hors vol', 'Réformée': 'Réformée', 'En service': 'OK' };
const majListes = () => { const m = /(\d+)\/(\d+)\/(\d+) (\d+):(\d+)/.exec((D.listesHangar() || {}).maj || ''); return m ? new Date(+m[3], m[2] - 1, +m[1], +m[4], +m[5]).toISOString() : ''; };
// version 18 : statut de charge (vert chargée, bleu stockage, rouge déchargée) + cycles (+1 à chaque passage à « chargée »)
const CHG = { chargee: ['Chargée', '#2F9E44', '#EAF3DE', '#27500A'], stockage: ['Stockage', '#378ADD', '#E6F1FB', '#0C447C'], dechargee: ['Déchargée', '#E03131', '#FCEBEB', '#791F1F'] };
const chargeBat = b => {   // statut et cycles = Hangar + ce que tu as changé ici depuis la dernière mise à jour des listes
  const majL = majListes(), loc = D.nouv().charges.filter(x => x.battery_id === b.id && (!x.envoye || x.date_iso > majL)).sort((a, c) => Date.parse(a.date_iso) - Date.parse(c.date_iso));
  let statut = b.charge_statut || '', date = b.charge_date || '', cycles = +b.cycles || 0;
  for (const x of loc) { if (x.statut === 'chargee' && statut !== 'chargee') cycles++; statut = x.statut; date = x.date_iso; }
  return { statut, date, cycles, local: loc.some(x => !x.envoye) };
};
const depuis = iso => { if (!iso) return ''; const h = (Date.now() - new Date(iso).getTime()) / 36e5; return h < 1 ? 'moins d’1 h' : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} jours`; };
const pointCharge = (b, taille) => { const c = chargeBat(b), t = taille || 14; return c.statut && CHG[c.statut] ? `<span style="display:inline-block;width:${t}px;height:${t}px;border-radius:50%;background:${CHG[c.statut][1]};vertical-align:middle"></span>` : `<span style="display:inline-block;width:${t}px;height:${t}px;border-radius:50%;border:2px solid #B4B2A9;vertical-align:middle"></span>`; };
function changerCharge(b, statut, vol) { const N = D.nouv(); N.charges.push({ uid: uid(), battery_id: b.id, statut, date_iso: new Date().toISOString(), vol: !!vol, envoye: false }); LS.set('nouveaux', N); }
const etatBat = b => { const majL = majListes();
  const loc = D.nouv().etats.filter(x => x.battery_id === b.id && (!x.envoye || x.date_iso > majL)).slice(-1)[0];   // envoyé et listes rechargées depuis : c'est le Hangar qui fait foi
  const etat = loc ? ETAT_TEL[loc.etat] || loc.etat : (b.etat || 'OK'), gonf = loc ? (loc.raisons || []).includes('Gonflée') : /^Oui/.test(b.gonflement || '');
  const groupe = gonf || ['Réformée', 'Hors vol'].includes(etat) ? 'reforme' : ['Suspect', 'À mesurer'].includes(etat) ? 'surveiller' : 'service';
  return { etat, groupe, local: !!loc && !loc.envoye }; };
const spotsTout = () => [...(((D.listes() || {}).spots) || []), ...D.nouv().spots.filter(x => !x.envoye).map(x => Object.assign({ nouveau: true, nb_vols: 0, reglages: [] }, x))];
const camerasTout = () => ((D.listes() || {}).cameras) || [{ id: 'c1', nom: 'DJI Osmo Nano', drones: ['Mark5', 'Cinelog 35'] }, { id: 'c2', nom: 'GoPro 12', drones: ['BOB57'] }, { id: 'c3', nom: 'GoPro 8 Black', drones: [] }, { id: 'c4', nom: 'DJI O3', drones: ['BOB57', 'Mark5', 'Flywoo Explorer'] }, { id: 'c5', nom: 'DJI O4', drones: ['Cinelog 25'] }];
const drone = id => ((D.listes() || {}).drones || []).find(d => d.id === id) || {};
let S = { page: 'accueil' };
const RACINES = { accueil: 1, mesdrones: 1, mesbats: 1, mesvols: 1, zones: 1, plus: 1 };
const ONGLET_DE = { fiche: 'mesdrones', editdrone: 'mesdrones', fichebat: 'mesbats', declasser: 'mesbats', editbat: 'mesbats', dupbat: 'mesbats', seance: 'mesvols', editvol: 'mesvols', carnetpdf: 'mesvols', spots: 'zones', nspot: 'zones', fichespot: 'zones', perdu: 'zones', vol: 'accueil', camera: 'plus', demcams: 'plus', demcam: 'plus', synchro: 'plus', licences: 'plus', licence: 'plus', editlic: 'plus' };
function go(p, extra) { if (p !== 'fichebat') S.mesOk = null; if (p === 'zones' && S.page !== 'zones') S.zonesVisite = (S.zonesVisite || 0) + 1; Object.assign(S, extra || {}, { page: p }); if (RACINES[p]) S.onglet = p; rendu(); window.scrollTo(0, 0); }
document.querySelectorAll('#tabs [data-tab]').forEach(a => a.onclick = e => { e.preventDefault(); go(a.dataset.tab); });
$('#retour').onclick = e => { e.preventDefault(); go(S.page === 'ndrone' || S.page === 'nbat' ? (S.retourVers || 'vol') : S.page === 'seance' ? 'mesvols' : S.page === 'editvol' ? 'seance' : S.page === 'fiche' ? 'mesdrones' : S.page === 'nspot' || S.page === 'fichespot' || S.page === 'perdu' ? 'zones' : S.page === 'camera' ? (S.retourCam || 'accueil') : S.page === 'fichebat' ? 'mesbats' : S.page === 'declasser' || S.page === 'editbat' || S.page === 'dupbat' ? 'fichebat' : S.page === 'editdrone' ? 'fiche' : S.page === 'spots' ? 'zones' : S.page === 'demcam' ? 'demcams' : S.page === 'demcams' || S.page === 'licences' ? 'plus' : S.page === 'licence' ? 'licences' : S.page === 'editlic' ? (S.lic ? 'licence' : 'licences') : (S.onglet || 'accueil')); };

// version 26 : une image avec data-g="clé" est remplacée par sa grande photo (mémoire médias) dès qu'elle est affichée
const URLS_G = {};
async function grandes() { for (const im of document.querySelectorAll('img[data-g]')) { const k = im.dataset.g; if (!k || im.dataset.ok) continue; im.dataset.ok = '1';
  try { if (!URLS_G[k]) { const bl = await media.get(k); if (bl) URLS_G[k] = URL.createObjectURL(bl); } if (URLS_G[k]) im.src = URLS_G[k]; } catch (e) {} } }
new MutationObserver(() => grandes()).observe(document.getElementById('main'), { childList: true, subtree: true });
function rendu() {
  $('#retour').style.display = RACINES[S.page] ? 'none' : '';
  const ong = RACINES[S.page] ? S.page : (ONGLET_DE[S.page] || S.onglet || 'accueil');
  document.querySelectorAll('#tabs [data-tab]').forEach(a => a.classList.toggle('on', a.dataset.tab === ong));
  $('#titre').textContent = { accueil: 'Aujourd’hui', plus: 'Plus', vol: 'Nouveau vol', crash: 'Crash / dégâts', envoi: 'Envoyer au Hangar', synchro: 'Synchronisation', listes: 'Mes listes', ndrone: 'Nouveau drone', nbat: 'Nouvelle batterie', mesvols: 'Carnet', carnetpdf: 'Carnet de vol en PDF', zones: 'Zones et autorisations', perdu: 'Retrouver mon drone', seance: S.seance ? jourLong(S.seance) : 'Séance', mesdrones: 'Drones', fiche: (drone(S.ficheId).nom || 'Drone'), spots: 'Mes spots', nspot: 'Nouveau spot', fichespot: (S.spotNom || 'Spot'), camera: 'Réglages caméra', mesbats: 'Batteries', fichebat: 'Batterie', declasser: 'Elle n’est plus bonne', editbat: 'Modifier la batterie', editdrone: 'Modifier le drone', dupbat: 'Dupliquer la batterie', editvol: 'Modifier le vol', demcams: 'Mes demandes caméra', demcam: 'Demande caméra', licences: 'Mes licences', licence: ((licDe(S.lic) || {}).nom || 'Licence'), editlic: S.lic ? 'Modifier la licence' : 'Nouvelle licence' }[S.page] || 'EmirFly Hangar';
  ({ accueil: pAccueil, plus: pPlus, vol: pVol, crash: pCrash, envoi: pEnvoi, synchro: pSynchro, listes: pListes, ndrone: pNouveauDrone, nbat: pNouvelleBatterie, mesvols: pMesVols, seance: pSeance, carnetpdf: pCarnetPDF,
     mesdrones: pMesDrones, fiche: pFicheDrone, spots: pZones, zones: pZones, perdu: pPerdu, nspot: pNouveauSpot, fichespot: pFicheSpot, camera: pCamera, mesbats: pMesBats, fichebat: pFicheBat, declasser: pDeclasser, editbat: pEditBat, editdrone: pEditDrone, dupbat: pDupBat, editvol: pEditVol, demcams: pDemCams, demcam: pDemCam, licences: pLicences, licence: pLicence, editlic: pEditLic })[S.page]();
}

// ---------- météo (lue par le Hangar sur le site de l'IRM et des aéroports : le téléphone ne peut pas les lire lui-même)
const VENT_MAX = 25;   // km/h : au-delà, prudence avec les petits drones
const DIRS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
const dirTxt = d => { if (d == null) return ''; const x = DIRS[Math.round(d / 45) % 8]; return (x === 'est' || x === 'ouest' ? 'd’' : 'du ') + x; };
const degC = t => t == null ? '?' : `${String(Math.round(t * 10) / 10).replace('.', ',')} °C`;
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const catTag = c => c ? `<span class="tag ${c === 'VFR' ? 't-vfr' : 't-ifr'}">${esc(c)}</span>` : '';
// version 27 : icônes météo (Amir) d'après l'IRM (nuages) et le METAR (pluie, neige, orage, brouillard…)
function iconesMeteo(I, metars) {
  I = I || {}; const tx = (metars || []).filter(Boolean).map(x => (x.texte || '').toLowerCase()).join(' '), R = [];
  if (/orage/.test(tx)) R.push(['⛈️', 'orage']);
  if (/neige|grésil|granules/.test(tx)) R.push(['❄️', 'neige']);
  if (/grêle/.test(tx)) R.push(['🧊', 'grêle']);
  if (/pluie|averses|bruine/.test(tx)) R.push(['🌧️', /averses/.test(tx) ? 'averses' : /bruine/.test(tx) ? 'bruine' : 'pluie']);
  if (/brouillard|brume/.test(tx)) R.push(['🌫️', /brouillard/.test(tx) ? 'brouillard' : 'brume']);
  const raf = Math.max(I.rafales || 0, ...(metars || []).filter(Boolean).map(x => x.rafales_kmh || 0)), vent = Math.max(I.vent || 0, ...(metars || []).filter(Boolean).map(x => x.vent_kmh || 0));
  if (raf >= 25 || vent >= 20) R.push(['💨', 'vent fort']); else if (vent >= 10) R.push(['🌬️', 'vent']);
  if (!R.some(x => /pluie|averses|bruine|neige|orage|brouillard|brume/.test(x[1]))) {
    const n = I.nuages, cavok = /cavok|dégagé/.test(tx);
    R.unshift(cavok || n === 0 || n === 1 ? ['☀️', 'ensoleillé'] : n != null && n <= 4 ? ['⛅', 'quelques nuages'] : n != null ? ['☁️', 'couvert'] : ['🌤️', '']);
  }
  if (I.temp != null && I.temp <= 3) R.push(['🥶', 'froid']);
  return R;
}
// prévision (TAF) : une ligne par créneau, avec ses icônes (vent lu dans le texte de la ligne)
const iconesLigne = l => { const t = String(l || '').split(' · ').slice(1).join(' · ') || String(l || ''), v = /vent[^,]*?(\d+) km\/h/.exec(t), r = /rafales (\d+) km\/h/.exec(t);
  const autres = iconesMeteo({}, [{ texte: t, vent_kmh: v ? +v[1] : 0, rafales_kmh: r ? +r[1] : 0 }]).filter(x => !['ensoleillé', 'quelques nuages', 'couvert', ''].includes(x[1]));
  const ciel = /cavok|dégagé/i.test(t) ? ['☀️', 'ciel dégagé'] : /couvert|nuageux/i.test(t) ? ['☁️', 'nuageux'] : /épars|quelques/i.test(t) ? ['⛅', 'quelques nuages'] : null;
  return [...(ciel && !autres.some(x => /pluie|averses|bruine|neige|orage|brouillard|brume/.test(x[1])) ? [ciel] : []), ...autres]; };
// version 32 : traduction mot par mot des codes METAR / TAF (Amir)
const KT = n => Math.round(n * 1.852), PIEDS = n => (Math.round(n * 100 * 0.3048 / 10) * 10).toLocaleString('fr-BE');
const PH_C = { RA: 'pluie', DZ: 'bruine', SN: 'neige', SG: 'neige en grains', GR: 'grêle', GS: 'grésil', PL: 'granules de glace', BR: 'brume', FG: 'brouillard', HZ: 'brume sèche', FU: 'fumée', TS: 'orage', SH: 'averses', FZ: 'givrant', VC: 'à proximité', MI: 'mince', BC: 'bancs', BL: 'chasse', DR: 'chasse basse', SQ: 'grains', UP: 'précipitations' };
const NU_C = { FEW: 'quelques nuages (1–2/8)', SCT: 'nuages épars (3–4/8)', BKN: 'nuageux (5–7/8)', OVC: 'couvert (8/8)' };
function traduireCode(code) {
  const T = String(code || '').trim().split(/\s+/), out = [];
  for (const t of T) {
    let r = null, m;
    if (t === 'METAR' || t === 'SPECI') r = 'relevé météo d’aéroport';
    else if (t === 'TAF') r = 'prévision d’aéroport';
    else if (/^[A-Z]{4}$/.test(t) && !NU_C[t] && !['NSC', 'SKC', 'CLR', 'AUTO', 'NOSIG', 'TEMPO', 'BECMG', 'CAVOK', 'NCD'].includes(t)) r = `aéroport ${t === 'EBCI' ? 'de Charleroi' : t === 'EBBR' ? 'de Bruxelles' : t === 'EBLG' ? 'de Liège' : t === 'EBAW' ? 'd’Anvers' : t === 'EBOS' ? 'd’Ostende' : t}`;
    else if ((m = /^(\d{2})(\d{2})(\d{2})Z$/.exec(t))) r = `le ${+m[1]} à ${m[2]}:${m[3]} heure UTC (+1 h en hiver, +2 h en été en Belgique)`;
    else if ((m = /^(\d{2})(\d{2})\/(\d{2})(\d{2})$/.exec(t))) r = `valable du ${+m[1]} à ${m[2]} h au ${+m[3]} à ${m[4]} h (UTC)`;
    else if ((m = /^FM(\d{2})(\d{2})(\d{2})$/.exec(t))) r = `à partir du ${+m[1]} à ${m[2]}:${m[3]} UTC`;
    else if ((m = /^(VRB|\d{3})(\d{2,3})(G(\d{2,3}))?KT$/.exec(t))) r = `vent ${m[1] === 'VRB' ? 'de direction variable' : (dirTxt(+m[1]) || '')} ${KT(+m[2])} km/h${m[4] ? `, rafales ${KT(+m[4])} km/h` : ''}${+m[2] === 0 ? ' (calme)' : ''}`;
    else if ((m = /^(\d{3})V(\d{3})$/.exec(t))) r = `direction du vent qui varie entre ${m[1]}° et ${m[2]}°`;
    else if (t === 'CAVOK') r = 'tout est bon : visibilité 10 km ou plus, pas de nuages bas, pas de pluie';
    else if (t === '9999') r = 'visibilité de 10 km ou plus';
    else if ((m = /^(\d{4})$/.exec(t)) && +m[1] < 9999) r = `visibilité ${+m[1] >= 1000 ? (+m[1] / 1000).toString().replace('.', ',') + ' km' : +m[1] + ' m'}`;
    else if ((m = /^(FEW|SCT|BKN|OVC)(\d{3})(CB|TCU)?$/.exec(t))) r = `${NU_C[m[1]]} à ${PIEDS(+m[2])} m de hauteur${m[3] === 'CB' ? ', nuages d’orage (cumulonimbus)' : m[3] === 'TCU' ? ', gros cumulus' : ''}`;
    else if ((m = /^VV(\d{3})$/.exec(t))) r = `ciel invisible (brouillard), on voit jusqu’à ${PIEDS(+m[1])} m`;
    else if (t === 'NSC' || t === 'NCD' || t === 'SKC' || t === 'CLR') r = 'pas de nuages qui gênent';
    else if ((m = /^(M?\d{2})\/(M?\d{2})$/.exec(t))) { const c = x => +x.replace('M', '-'); r = `température ${c(m[1])} °C, point de rosée ${c(m[2])} °C${c(m[1]) - c(m[2]) <= 2 ? ' (air très humide : brouillard ou buée possible)' : ''}`; }
    else if ((m = /^Q(\d{4})$/.exec(t))) r = `pression ${+m[1]} hPa`;
    else if (t === 'NOSIG') r = 'pas de changement important prévu dans les 2 heures';
    else if (t === 'TEMPO') r = 'par moments (moins de la moitié du temps) :';
    else if (t === 'BECMG') r = 'devient progressivement :';
    else if ((m = /^PROB(\d{2})$/.exec(t))) r = `${m[1]} % de risque que :`;
    else if (t === 'AUTO') r = 'relevé automatique (sans observateur)';
    else if (t === 'RMK') r = 'remarques (codes techniques)';
    else if ((m = /^([+-]?)((?:VC|MI|BC|BL|DR|SH|TS|FZ)?)([A-Z]{2,6})$/.exec(t)) && (PH_C[m[3].slice(0, 2)] || PH_C[m[2]])) {
      const mots = []; for (let i = 0; i < m[3].length; i += 2) if (PH_C[m[3].slice(i, i + 2)]) mots.push(PH_C[m[3].slice(i, i + 2)]);
      r = `${m[2] ? PH_C[m[2]] + ' de ' : ''}${mots.join(' et ')}${m[1] === '-' ? ' faible' : m[1] === '+' ? ' forte' : ''}`; }
    out.push([t, r]);
  }
  return out;
}
const blocTraduction = code => code ? `<details style="margin-top:4px"><summary class="m" style="cursor:pointer;list-style:none;font-size:12px">${esc(code)} <b>· traduction ▸</b></summary><div style="font-size:13px;margin-top:4px">${traduireCode(code).map(([t, r]) => `<div style="display:flex;gap:8px;padding:2px 0;border-bottom:1px solid #EEF0F3"><code style="margin:0;min-width:88px;color:#1D2330;font-weight:600">${esc(t)}</code><span>${r ? esc(r) : '<span class="m">—</span>'}</span></div>`).join('')}</div></details>` : '';
// version 29 : une case par valeur, l'icône au-dessus (Amir)
const caseM = (ic, val, lib) => `<div title="${lib}" style="flex:1 1 0;min-width:0;text-align:center;background:#F4F5F7;border-radius:8px;padding:4px 2px"><div style="font-size:18px;line-height:1.15">${ic}</div><div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${val}</div></div>`;
const FLECHES = ['⬇️', '↙️', '⬅️', '↖️', '⬆️', '↗️', '➡️', '↘️'];   // d'où vient le vent -> vers où il souffle
const casesMeteo = (I, metars) => { const ciel = iconesMeteo(I, metars || []).filter(x => !/vent|froid/.test(x[1]) && x[1]);   // temps qu'il fait : soleil, nuages, pluie, neige, orage, brouillard
  return `<div class="row" style="gap:4px;margin-top:6px;flex-wrap:nowrap">${ciel.length ? caseM(ciel.map(x => x[0]).slice(0, 2).join(''), esc(({ 'ensoleillé': 'soleil', 'quelques nuages': 'nuages', 'couvert': 'couvert', 'brouillard': 'brouillard', 'brume': 'brume', 'averses': 'averses', 'bruine': 'bruine', 'pluie': 'pluie', 'neige': 'neige', 'orage': 'orage', 'grêle': 'grêle' })[ciel[0][1]] || ciel[0][1]), 'ciel') : ''}${caseM('🌡️', degC(I.temp), 'température')}${caseM('🌬️', `${I.vent ?? '?'} km/h`, 'vent')}${I.rafales != null ? caseM('💨', `${I.rafales} km/h`, 'rafales') : ''}${I.dir != null ? caseM(FLECHES[Math.round(I.dir / 45) % 8], esc(dirTxt(I.dir).replace(/^du |^d’/, '').replace('sud-ouest', 'SO').replace('sud-est', 'SE').replace('nord-ouest', 'NO').replace('nord-est', 'NE')), 'vent venant du ' + esc(dirTxt(I.dir))) : ''}</div>`; };
const blocPrevision = T => !T || !(T.lignes || []).length ? '' : `<details style="margin-top:6px"><summary style="cursor:pointer;list-style:none;padding:6px 10px;border:1px solid #DDE1E7;border-radius:8px;white-space:nowrap;overflow:hidden"><b>Prévision ${esc(T.nom || '')}</b> <span style="font-size:18px">${[...new Set(T.lignes.flatMap(l => iconesLigne(l).map(x => x[0])))].slice(0, 5).join('')}</span> <span class="m">▸</span></summary>${T.lignes.map(l => { const [h, ...r] = String(l).split(' · '), ic = iconesLigne(l);
  return `<div style="display:flex;gap:8px;align-items:flex-start;margin-top:6px;font-size:14px"><span style="font-size:20px;min-width:52px">${ic.map(x => `<span title="${esc(x[1])}">${x[0]}</span>`).join('') || '·'}</span><div><b>${esc(h)}</b><div>${esc(cap(r.join(' · ')))}</div></div></div>`; }).join('')}${T.brut ? `<div style="margin-top:8px">${blocTraduction(T.brut)}</div>` : ''}</details>`;
const ligneIcones = (I, metars, grand) => { const R = iconesMeteo(I, metars); return R.length ? `<div style="font-size:${grand ? 30 : 15}px;line-height:1.2;margin-top:${grand ? 6 : 2}px">${R.map(([e, t]) => `<span title="${esc(t)}" style="margin-right:${grand ? 8 : 3}px">${e}</span>`).join('')}${grand ? `<div class="m" style="font-size:13px">${esc(R.map(x => x[1]).filter(Boolean).join(' · '))}</div>` : ''}</div>` : ''; };
// version 25 : verdict bien visible (demande d'Amir) : rouge = pas bon pour voler, orange = prudence, vert = bon
const NIV = { rouge: ['#C92A2A', '#FCEBEB', '#791F1F', '⛔ Pas bon pour voler'], orange: ['#E8590C', '#FFF4E5', '#8A4B0B', '⚠ Prudence'], vert: ['#2F9E44', '#EAF3DE', '#27500A', '✓ Bon pour voler'] };
function verdictMeteo(I, metars) {
  I = I || {}; const R = [], O = [], MT = (metars || []).filter(Boolean);
  const vent = Math.max(I.vent || 0, ...MT.map(x => x.vent_kmh || 0)), raf = Math.max(I.rafales || 0, ...MT.map(x => x.rafales_kmh || 0));
  if (raf >= 40) R.push(`rafales ${raf} km/h`); else if (raf >= VENT_MAX) O.push(`rafales ${raf} km/h`);
  if (vent >= 30) R.push(`vent ${vent} km/h`); else if (vent >= 20) O.push(`vent ${vent} km/h`);
  const tx = MT.map(x => (x.texte || '').toLowerCase()).join(' ');
  for (const [mot, nom] of [['orage', 'orage'], ['grêle', 'grêle'], ['neige', 'neige'], ['brouillard', 'brouillard']]) if (tx.includes(mot)) R.push(nom);
  for (const mot of ['pluie', 'bruine', 'averses']) if (tx.includes(mot)) { const faible = new RegExp(mot + '[^,]*faible').test(tx); (faible ? O : R).push(mot + (faible ? ' faible' : '')); break; }
  if (MT.some(x => x.cat === 'IFR' || x.cat === 'LIFR')) R.push('nuages très bas ou mauvaise visibilité'); else if (MT.some(x => x.cat === 'MVFR')) O.push('nuages bas');
  if (I.temp != null && I.temp <= 3) O.push(`froid ${degC(I.temp)} : batteries moins fortes, garde-les au chaud`);
  return R.length ? { niv: 'rouge', raisons: [...R, ...O] } : O.length ? { niv: 'orange', raisons: O } : { niv: 'vert', raisons: [] };
}
const bandeauVerdict = v => { const [c, bg, tx, t] = NIV[v.niv]; return `<div style="margin-top:6px;padding:6px 10px;border-radius:8px;background:${bg};color:${tx};border:1.5px solid ${c};font-size:14px"><b>${t}</b>${v.raisons.length ? ` · ${esc(v.raisons.map(x => x.split(' :')[0]).join(', '))}` : ''}${v.source ? `<div style="font-size:12px;opacity:.85">${esc(v.source)}</div>` : ''}</div>`; };
// ---------- version 38 : météo heure par heure (Open-Meteo, lu par le téléphone lui-même ; position = la station IRM de la carte Météo, jamais la position du téléphone)
const STATIONS_IRM = { Gosselies: [50.4544, 4.4421], Uccle: [50.7969, 4.3579], Zaventem: [50.8964, 4.5268], Beauvechain: [50.7457, 4.7633], Ernage: [50.5819, 4.6892], 'Chièvres': [50.5722, 3.8314], Florennes: [50.2346, 4.6530], Bierset: [50.6453, 5.4587], Melle: [50.9803, 3.8160], Deurne: [51.1914, 4.4518], Zeebrugge: [51.3474, 3.2018], Middelkerke: [51.2003, 2.8873], Schaffen: [50.9970, 5.0620], Diepenbeek: [50.9155, 5.4503], 'Saint-Hubert': [50.0389, 5.4038], Dourbes: [50.0954, 4.5946], Spa: [50.4786, 5.9099], Elsenborn: [50.4824, 6.1813], Buzenol: [49.6204, 5.5872] };
const WMO = c => c == null ? ['·', ''] : c === 0 ? ['☀️', 'ciel dégagé'] : c <= 2 ? ['⛅', 'quelques nuages'] : c === 3 ? ['☁️', 'couvert'] : c <= 48 ? ['🌫️', 'brouillard'] : c <= 57 ? ['🌦️', 'bruine'] : c <= 67 ? ['🌧️', c <= 61 ? 'pluie faible' : 'pluie'] : c <= 77 ? ['❄️', 'neige'] : c <= 82 ? ['🌧️', 'averses'] : c <= 86 ? ['🌨️', 'averses de neige'] : ['⛈️', 'orage'];
function niveauHeure(h) {   // mêmes seuils que le verdict du jour : rouge = pas bon, orange = prudence
  const c = h.code ?? 0;
  if (h.raf >= 40 || h.vent >= 30 || c >= 95 || (c >= 63 && c <= 67) || (c >= 71 && c <= 77) || c >= 85 || c === 45 || c === 48 || c === 81 || c === 82) return 'rouge';
  if (h.raf >= 25 || h.vent >= 20 || (c >= 51 && c <= 61) || c === 80 || h.mm >= 0.2 || h.prob >= 60 || (h.temp != null && h.temp <= 3)) return 'orange';
  return 'vert'; }
// v39 (choix d'Amir) : prévisions pour SA position, arrondie à 0,01° (~1 km) ; sans position : la station IRM
function posMeteo() { if (S.metPos !== undefined || S.metPosEnCours || !navigator.geolocation) return; S.metPosEnCours = 1;
  navigator.geolocation.getCurrentPosition(p => { S.metPos = { lat: Math.round(p.coords.latitude * 100) / 100, lon: Math.round(p.coords.longitude * 100) / 100 }; S.metPosEnCours = 0; if (S.page === 'accueil') pAccueil(); },
    () => { S.metPos = null; S.metPosEnCours = 0; if (S.page === 'accueil') pAccueil(); }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 }); }
function prevHeures(station) {
  posMeteo();
  const P = LS.get('prev_h', null), st0 = STATIONS_IRM[station] ? station : 'Gosselies', MP = S.metPos;
  const st = MP ? `${MP.lat.toFixed(2)},${MP.lon.toFixed(2)}` : st0, [la, lo] = MP ? [MP.lat, MP.lon] : STATIONS_IRM[st0];
  if (S.metPosEnCours && !(P && Date.now() - P.t < 12 * 3600e3)) return null;
  if (P && P.station === st && Date.now() - P.t < 30 * 60e3) return P;
  if (!S.prevEnCours && !S.metPosEnCours && navigator.onLine !== false) { S.prevEnCours = 1;
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m&forecast_hours=24&timezone=Europe%2FBrussels&wind_speed_unit=kmh`)
      .then(r => r.json()).then(J => { const H = J.hourly; if (!H || !H.time) throw 0;
        LS.set('prev_h', { station: st, t: Date.now(), h: H.time.map((t, i) => ({ t, temp: H.temperature_2m[i], prob: H.precipitation_probability[i], mm: H.precipitation[i], code: H.weather_code[i], vent: Math.round(H.wind_speed_10m[i]), raf: Math.round(H.wind_gusts_10m[i]), dir: H.wind_direction_10m[i] })) });
        S.prevEnCours = 0; if (S.page === 'accueil') pAccueil(); })
      .catch(() => { S.prevEnCours = 0; }); }
  return P && Date.now() - P.t < 12 * 3600e3 ? P : null; }
const COUL_H = { vert: '#2F9E44', orange: '#E8590C', rouge: '#C92A2A' };
function blocHeures(station) {
  const P = prevHeures(station); if (!P) return `<div class="m" style="margin-top:8px">${S.prevEnCours ? 'Prévisions heure par heure : chargement…' : 'Prévisions heure par heure : il faut internet.'}</div>`;
  const maintenant = Date.now() - 3600e3, H = P.h.filter(h => new Date(h.t).getTime() > maintenant).slice(0, 24); if (!H.length) return '';
  const sel = Math.min(S.hSel || 0, H.length - 1), nomH = h => { const d = new Date(h.t); return d.getHours() === 0 ? ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'][d.getDay()] : pad(d.getHours()) + 'h'; };
  const W = 54, w = H.length * W - 4, hh = 122, bas = hh - 16, mx = Math.max(30, ...H.map(h => h.raf + 5)), y = v => 34 + (bas - 46) * (1 - Math.min(v, mx) / mx), x = i => i * W + 25;
  const ligne = k => H.map((h, i) => `${i ? 'L' : 'M'}${x(i)},${y(h[k])}`).join('');
  const pl = H.findIndex(h => h.prob >= 50 || h.mm >= 0.1 || (h.code >= 51 && h.code < 95) || h.code >= 95);
  const dans = pl < 0 ? null : Math.max(0, new Date(H[pl].t).getTime() - Date.now());
  window._HV = { H, w, bas, y, x, nomH, sel };
  const rmax = Math.max(...H.slice(0, 12).map(h => h.raf)), resume = `☂️ ${pl < 0 ? 'pas de pluie' : dans < 3600e3 ? 'pluie possible' : 'pluie vers ' + pad(new Date(H[pl].t).getHours()) + ' h'} · 💨 rafales max ${rmax} km/h (12 h)`;
  S.hBas = `    <div class="m" style="display:flex;gap:10px;flex-wrap:wrap;font-size:12px"><span><span style="display:inline-block;width:14px;border-top:2px solid #1D2330;vertical-align:middle"></span> vent km/h (noir)</span><span><span style="display:inline-block;width:14px;border-top:2px dashed #E8590C;vertical-align:middle"></span> rafales (orange)</span><span><span style="display:inline-block;width:14px;border-top:2px dashed #C92A2A;vertical-align:middle"></span> limite 25</span></div>
    <div class="m" style="font-size:12px">👆 Fais glisser le curseur bleu sur la courbe.</div>
    <div class="m" style="margin-top:6px">☂️ ${pl < 0 ? 'Pas de pluie prévue dans les 24 h' : dans < 3600e3 ? 'Pluie possible maintenant' : `Risque de pluie dans ${Math.floor(dans / 3600e3)} h ${pad(Math.round(dans % 3600e3 / 60e3))} (vers ${pad(new Date(H[pl].t).getHours())} h)`}</div>
    <div class="m" style="font-size:11px;margin-top:2px">Prévisions Open-Meteo (open-meteo.com) · ${/,/.test(P.station) ? 'pour ta position (à ~1 km près)' : 'près de la station IRM ' + esc(P.station) + ' (position du téléphone pas disponible)'}</div>`;   // v42 (Amir) : légende, pluie, source -> menu « Plus de météo »
  return `<div style="margin-top:10px"><div class="vol"><b style="font-size:14px">🕒 Heure par heure</b><span class="m" style="font-size:12px">← glisse →</span></div>
    <div id="hscr" style="overflow-x:auto;-webkit-overflow-scrolling:touch;padding:4px 0 6px"><div style="display:flex;gap:4px;width:max-content">${H.map((h, i) => { const ic = WMO(h.code), n = niveauHeure(h);
      return `<div data-hh="${i}" class="hcase" style="flex:0 0 50px;text-align:center;border-radius:10px;padding:4px 1px;border-top:4px solid ${COUL_H[n]}"><b style="display:block;font-size:13px">${nomH(h)}</b><div class="hp" style="font-size:11px;font-weight:600;min-height:15px">${h.prob >= 20 ? h.prob + '%' : ''}</div><div style="font-size:19px;line-height:1.25">${ic[0]}</div><div style="font-weight:600">${Math.round(h.temp)}°</div></div>`; }).join('')}</div>
    <svg id="hsvg" width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}" style="display:block;margin-top:4px;touch-action:none;user-select:none;-webkit-user-select:none"><rect x="0" y="18" width="${w}" height="${bas - 18}" rx="8" fill="#F7F8FA"/>
      <line x1="0" x2="${w}" y1="${y(25)}" y2="${y(25)}" stroke="#C92A2A" stroke-dasharray="4 4" stroke-width="1.2"/><text x="4" y="${y(25) - 3}" font-size="10" fill="#C92A2A">25</text>
      <path d="${ligne('raf')}" fill="none" stroke="#E8590C" stroke-width="2" stroke-dasharray="5 3"/><path d="${ligne('vent')}" fill="none" stroke="#1D2330" stroke-width="2.2"/>
      ${H.map((h, i) => `<circle cx="${x(i)}" cy="${y(h.raf)}" r="2.4" fill="#E8590C"/><text x="${x(i)}" y="${y(h.raf) - 6}" font-size="10.5" font-weight="600" text-anchor="middle" fill="#E8590C">${h.raf}</text><circle cx="${x(i)}" cy="${y(h.vent)}" r="2.6" fill="#1D2330"/><text x="${x(i)}" y="${y(h.vent) + 14}" font-size="10.5" font-weight="600" text-anchor="middle" fill="#1D2330">${h.vent}</text><text x="${x(i)}" y="${hh - 3}" font-size="10.5" text-anchor="middle" fill="#5F6472">${nomH(h)}</text>`).join('')}
      <line id="hcl" y1="18" y2="${bas}" stroke="#1C6FB8" stroke-width="2"/><circle id="hcc" r="5" fill="#fff" stroke="#1C6FB8" stroke-width="2.5"/><rect id="hcb" y="0" height="17" rx="8" fill="#1C6FB8"/><text id="hct" y="12" font-size="11" font-weight="600" text-anchor="middle" fill="#fff"></text></svg></div>
    <div id="hdet" hidden></div><div class="m" style="font-size:11px">Open-Meteo · ${/,/.test(P.station) ? 'ta position (~1 km)' : 'station IRM ' + esc(P.station)}</div></div>`;
}
function curseurHeure(i) {   // met à jour le curseur, la case allumée et le détail, sans redessiner la page
  const V = window._HV; if (!V || !$('#hsvg')) return; const h = V.H[i]; S.hSel = i;
  const cx = V.x(i), t = `${V.nomH(h)} · vent ${h.vent} · raf. ${h.raf}`, bw = t.length * 5.9 + 12, bx = Math.max(0, Math.min(V.w - bw, cx - bw / 2));
  $('#hcl').setAttribute('x1', cx); $('#hcl').setAttribute('x2', cx); $('#hcc').setAttribute('cx', cx); $('#hcc').setAttribute('cy', V.y(h.vent));
  $('#hcb').setAttribute('x', bx); $('#hcb').setAttribute('width', bw); $('#hct').setAttribute('x', bx + bw / 2); $('#hct').textContent = t;
  document.querySelectorAll('.hcase').forEach((c, k) => { const on = k === i; c.style.background = on ? '#1D2330' : '#F7F8FA'; c.style.color = on ? '#fff' : ''; c.querySelector('.hp').style.color = on ? '#9CC8F2' : '#1C6FB8'; });
  const ic = WMO(h.code), n = niveauHeure(h), d = new Date(h.t);
  $('#hdet').innerHTML = `<b>${d.getHours() === 0 ? '00h (' + V.nomH(h) + ')' : V.nomH(h)} · ${esc(ic[1])}</b>
    <div class="vol"><span class="m">Pluie</span><span>${h.prob ?? 0} % · ${String(h.mm ?? 0).replace('.', ',')} mm</span></div><div class="vol"><span class="m">Vent</span><span>${h.vent} km/h, rafales ${h.raf} km/h${h.dir != null ? ' · ' + esc(dirTxt(h.dir) || '') : ''}</span></div>
    <div class="vol"><span class="m">Pour voler</span><span style="color:${COUL_H[n]};font-weight:600">${n === 'vert' ? '✓ bon' : n === 'orange' ? '⚠ prudence' : '⛔ pas bon'}</span></div>`; }
function lierHeures() {
  const scr = $('#hscr'), V = window._HV; if (!scr || !V) return;
  if (S.hScroll != null) scr.scrollLeft = S.hScroll; scr.onscroll = () => { S.hScroll = scr.scrollLeft; };
  curseurHeure(V.sel);
  scr.querySelectorAll('[data-hh]').forEach(c => c.onclick = () => curseurHeure(+c.dataset.hh));
  const svg = $('#hsvg'), n = V.H.length, versI = e => { const r = svg.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.round((e.clientX - r.left - 25) / 54))); };
  let tire = false;
  svg.addEventListener('pointerdown', e => { tire = true; try { svg.setPointerCapture(e.pointerId); } catch (er) {} curseurHeure(versI(e)); });
  svg.addEventListener('pointermove', e => { if (tire) curseurHeure(versI(e)); });
  svg.addEventListener('pointerup', () => { tire = false; }); svg.addEventListener('pointercancel', () => { tire = false; });
}
function carteMeteo(M) {
  if (!M) return `<div class="cd"><b>Météo</b><div class="m">Pas encore de météo. Elle arrive avec tes listes : le Hangar la lit sur le site de l’IRM et des aéroports. Plus → Mettre à jour mes listes.</div></div>`;
  const I = M.irm || {}, age = (Date.now() / 1000 - (M.t || 0)) / 3600;
  // v44 : mesure IRM de plus de 3 h -> verdict d'après la prévision de l'heure actuelle (ligne du temps), source toujours dite
  let V = verdictMeteo(M.irm, M.metar); const P = age > 3 ? prevHeures(M.station) : null;
  const hNow = P ? P.h.find(h => new Date(h.t).getTime() > Date.now() - 3600e3) : null;
  if (hNow) { const n = niveauHeure(hNow), ic = WMO(hNow.code), R = [];
    if (hNow.raf >= 25) R.push(`rafales ${hNow.raf} km/h`); if (hNow.vent >= 20) R.push(`vent ${hNow.vent} km/h`);
    if (n !== 'vert' && /pluie|bruine|averses|neige|orage|brouillard/.test(ic[1])) R.push(ic[1]); if (n !== 'vert' && !R.length && hNow.prob >= 60) R.push(`pluie ${hNow.prob} %`);
    if (hNow.temp != null && hNow.temp <= 3) R.push(`froid ${degC(hNow.temp)}`);
    V = { niv: n, raisons: n === 'vert' ? [] : R, source: `d’après la prévision de ${pad(new Date(hNow.t).getHours())} h (vent ${hNow.vent} km/h, rafales ${hNow.raf} km/h) · mesure IRM trop ancienne` }; }
  else if (M.irm) V.source = `mesuré à ${M.station}${M.irm_heure ? ' à ' + M.irm_heure : ''}${age > 3 ? ` (il y a ${age < 48 ? Math.round(age) + ' h' : Math.round(age / 24) + ' jours'})` : ''}`;
  return `<div class="cd" style="border:2px solid ${NIV[V.niv][0]}"><div class="vol"><b>Météo</b><span class="m" style="font-size:12px">${M.irm ? `IRM ${esc(M.station)}${M.irm_heure ? ' · ' + esc(M.irm_heure) : ''}` : 'lue le ' + esc(M.maj || '?')}</span></div>
    ${age > 3 ? `<div class="alerte">Mesures IRM d’il y a ${age < 48 ? Math.round(age) + ' h' : Math.round(age / 24) + ' jours'}${hNow ? ' : le verdict utilise la prévision de l’heure.' : ' : regarde les prévisions avant de voler.'}</div>` : ''}
    ${M.irm ? casesMeteo(I, M.metar) : ''}
    ${bandeauVerdict(V)}
    ${blocHeures(M.station)}
    ${S.metOuvert ? `${(M.metar || []).map(x => `<div style="margin-top:12px"><div class="vol"><b>${esc(x.nom)} (${esc(x.icao)}) · ${x.km} km</b>${catTag(x.cat)}</div><div style="font-size:15px">${esc(cap(x.texte))}</div>${blocTraduction(x.brut)}</div>`).join('')}
      ${M.taf && M.taf.brut ? `<div class="m" style="margin-top:10px">Prévision (TAF) en code</div>${blocTraduction(M.taf.brut)}` : ''}
      <div class="m" style="margin-top:8px">METAR = relevé météo d’un aéroport, TAF = sa prévision. VFR = bonne visibilité, nuages hauts ; MVFR / IFR = nuages bas ou mauvaise visibilité.</div>` : ''}
    ${blocPrevision(M.taf)}
    <div class="row"><button class="bt s" id="metb" style="flex:1;padding:7px;font-size:14px;margin-top:6px">${S.metOuvert ? 'Moins ▴' : 'METAR ▾'}</button><a class="bt s" href="https://www.meteo.be/fr/belgique" target="_blank" rel="noopener" style="flex:1;padding:7px;font-size:14px;text-align:center;text-decoration:none;margin-top:6px">IRM ↗</a></div></div>`;
}
const tagsMeteo = M => !M ? '' : `${ligneIcones(M.irm, [M.metar], false)}<div style="margin-top:3px">${(v => v.niv === 'vert' ? '' : `<span class="tag" style="background:${NIV[v.niv][1]};color:${NIV[v.niv][2]};border:1px solid ${NIV[v.niv][0]};font-weight:600">${v.niv === 'rouge' ? '⛔' : '⚠'} ${esc(v.raisons[0].split(' :')[0])}</span>`)(verdictMeteo(M.irm, [M.metar]))}${M.irm ? `<span class="tag t-irm">IRM ${esc(M.station || '')} · ${degC(M.irm.temp)} · vent ${M.irm.vent ?? '?'} km/h${M.irm.rafales != null ? ', rafales ' + M.irm.rafales : ''}</span>` : ''}${M.metar ? `<span class="tag ${M.metar.cat === 'VFR' ? 't-vfr' : 't-ifr'}">${esc(M.metar.icao)} · vent ${M.metar.vent_kmh} km/h${M.metar.cat ? ' · ' + esc(M.metar.cat) : ''}</span>` : ''}</div>`;

// ---------- aujourd'hui
function pAccueil() {
  const L = D.listes(), LH = D.listesHangar() || {}, att = enAttente(), now = new Date(), auj = dateFr(now);
  const VJ = D.vols().filter(v => v.date === auj).sort((a, b) => (b.heure || '').localeCompare(a.heure || '') || (b.cree || '').localeCompare(a.cree || ''));   // version 31 : le plus récent en premier
  const B = ((L || {}).batteries || []).filter(b => !b.externe && etatBat(b).groupe !== 'reforme');
  const nb = k => B.filter(b => chargeBat(b).statut === k).length;
  const vieux = B.filter(b => { const c = chargeBat(b); return c.statut === 'chargee' && Date.now() - new Date(c.date) > 3 * 864e5; }).length;
  $('#main').innerHTML = `<div class="m" style="text-transform:uppercase;letter-spacing:.5px;margin:0 2px 6px">${esc(now.toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</div>
    ${synchroBandeau(false)}
    ${L ? '' : `<div class="cd"><b>Première fois ?</b><div class="m">Charge la liste de tes drones et batteries : le Hangar la dépose dans OneDrive (dossier « EmirFly Hangar », fichier « listes_telephone.json »).</div><button class="bt s" id="lst0">Charger mes listes</button></div>`}
    <button class="bt" id="nv" style="margin:6px 0 10px">+ Nouveau vol</button>
    ${(() => { const T = ((L || {}).drones || []).filter(d => !d.externe).map(d => [d, terrainDe(d).length]).filter(x => x[1]);
      return T.length ? `<div class="cd" style="background:#FFF4E5;border-color:#F5D9B8">🎯 <b>À faire / à tester</b><div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px">${T.map(([d, n]) => `<button class="chip" data-tdr="${d.id}">${esc(d.nom)} (${n})</button>`).join('')}</div></div>` : ''; })()}
    ${carteMeteo(LH.meteo)}
    ${B.length ? `<div class="cd" id="cbat" style="cursor:pointer"><div class="vol"><b>Mes batteries</b><span class="m">voir ›</span></div>
      <div class="row" style="justify-content:space-between;margin-top:8px;font-size:14px">${[['chargee', 'chargée'], ['dechargee', 'déchargée'], ['stockage', 'stockage']].map(([k, t]) => `<span><span class="dot" style="background:${CHG[k][1]}"></span>${nb(k)} ${t}${nb(k) > 1 && k !== 'stockage' ? 's' : ''}</span>`).join('')}</div>
      ${vieux ? `<div class="alerte">${vieux} chargée${vieux > 1 ? 's' : ''} depuis plus de 3 jours : à mettre en stockage</div>` : ''}</div>` : ''}
    <div class="row" style="margin-top:4px"><button class="bt s" id="cr" style="padding:10px;font-size:15px">🔧 J’ai crashé</button><button class="bt s" id="env2" style="padding:10px;font-size:15px">⇪ Envoyer au Hangar${att.length ? ` <b style="color:#C2410C">· ${att.length}</b>` : ''}</button></div>
    ${VJ.length ? `<div class="lbl">Mes vols d’aujourd’hui</div>${VJ.map(v => `<div class="cd vol"><div><b>${esc(drone(v.drone_id).nom || v.drone_nom)}</b> · ${esc(v.heure)} · ${minS(v.duree_s)}<div class="m">${v.batterie ? esc(v.batterie) : 'sans batterie'}${v.lieu ? ' · ' + esc(v.lieu) : ''}</div></div>${v.envoye ? '<span class="pill p-ok">envoyé</span>' : '<span class="pill p-w">⏳</span>'}</div>`).join('')}` : ''}
    ${!att.length && LS.get('dernier_envoi', '') ? `<div class="m" style="text-align:center;margin-top:12px">✓ Tout est envoyé au Hangar · dernier envoi ${esc(LS.get('dernier_envoi', ''))}</div>` : ''}`;
  $('#env2').onclick = () => go('envoi');
  $('#nv').onclick = () => go('vol', { brouillon: null });
  document.querySelectorAll('[data-tdr]').forEach(b => b.onclick = () => go('fiche', { ficheId: idDe(b.dataset.tdr), ongletF: 'terrain', ongletFid: idDe(b.dataset.tdr) }));
  $('#cr').onclick = () => go('crash', { crash: null });
  if ($('#cbat')) $('#cbat').onclick = () => go('mesbats');
  if ($('#metb')) $('#metb').onclick = () => { S.metOuvert = !S.metOuvert; pAccueil(); };
  lierHeures();
  if ($('#lst0')) $('#lst0').onclick = () => go('listes');
  if ($('#sybd')) $('#sybd').onclick = () => go('synchro');
}

// ---------- version 60 : mes licences (numéro + photo). Gardées dans le téléphone et, par le Wi-Fi de la maison, dans le Hangar. Jamais sur OneDrive ni sur GitHub.
const LIC = { tout: () => LS.get('licences', []), voir: () => LIC.tout().filter(x => !x.supprime), set: L => LS.set('licences', L) };
const licDe = id => LIC.voir().find(x => x.id === id);
const isoFr = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d.split('-').reverse().join('/') : '';
function licEtat(x) {
  if (!isoFr(x.expire)) return '<span class="pill p-w">Date de fin pas notée</span>';
  const n = new Date(), j = Math.round((Date.parse(x.expire + 'T00:00:00Z') - Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5);
  return j < 0 ? `<span class="pill p-b">Expirée depuis le ${isoFr(x.expire)}</span>` : j <= 90 ? `<span class="pill p-w">Expire dans ${j} jour${j > 1 ? 's' : ''} (${isoFr(x.expire)})</span>` : `<span class="pill p-ok">Valable jusqu’au ${isoFr(x.expire)}</span>`;
}
const licOubli = id => { const k = 'lic_' + id; if (URLS_G[k]) { URL.revokeObjectURL(URLS_G[k]); delete URLS_G[k]; } };
const dataUrl = b => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(r.error); r.readAsDataURL(b); });
async function licSynchro(base) {   // les changements du téléphone partent, ceux du Hangar arrivent
  const L = LIC.tout(), env = [], connues = {};
  for (const x of L) { if (!x.envoye) { const y = Object.assign({}, x), b = x.a_photo && !x.supprime ? await media.get('lic_' + x.id) : null; if (b) y.photo = await dataUrl(b); env.push(y); } if (!x.a_photo || await media.get('lic_' + x.id)) connues[x.id] = x.maj; }
  const denv = []; for (const d of DOC.tout()) if (!d.envoye) { const y = Object.assign({}, d), b = d.supprime ? null : await media.get('doc_' + d.id); if (b) y.data = await dataUrl(b); if (b || d.supprime) denv.push(y); }
  const r = await syFetch(`${base}/licences?c=${SY.get().code}`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ licences: env, connues, documents: denv }) }, 180000);
  if (!r.ok) return; const j = await r.json(); if (!j.ok) return;
  for (const s of j.licences) if (s.photo) { await media.put('lic_' + s.id, await (await fetch(s.photo)).blob()); licOubli(s.id); }
  const now = LIC.tout(), R = j.licences.map(s => { const loc = now.find(y => y.id === s.id), y = Object.assign({}, s, { envoye: true }); delete y.photo; return loc && (loc.maj || '') > (s.maj || '') ? loc : y; });   // changé pendant l'envoi : le téléphone gagne
  LIC.set([...R, ...now.filter(y => !j.licences.some(s => s.id === y.id))]);
  if (j.documents) await docSynchro(base, j.documents, j.docs_refuses || []);   // version 61 : un Hangar plus ancien n'en envoie pas
}
// version 61 : documents d'une licence (PDF ou image). Fichier original = « doc_<id> », pages en images = « docp_<id>_<n> » pour les lire sans réseau.
const DOC = { tout: () => LS.get('licdocs', []), de: l => DOC.tout().filter(d => d.licence === l && !d.supprime), set: D => LS.set('licdocs', D) };
const poidsTxt = n => n > 1e6 ? (n / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' Ko';
async function docSynchro(base, recus, refus) {
  const now = DOC.tout(), R = recus.map(s => { const l = now.find(y => y.id === s.id); return l && l.supprime && !s.supprime ? l : Object.assign({}, s, { envoye: true }); });
  DOC.set([...R, ...now.filter(y => !recus.some(s => s.id === y.id)).map(y => refus.includes(y.id) ? Object.assign({}, y, { refuse: true, envoye: true }) : y)]);
  const vivant = new Set(LIC.voir().map(x => x.id)), prendre = async (k, u) => { if (await media.get(k)) return; const r = await syFetch(`${base}/document?c=${SY.get().code}&${u}`, null, 60000); if (r.ok) await media.put(k, await r.blob()); };
  for (const d of R) {
    if (d.supprime || !vivant.has(d.licence)) { await media.del('doc_' + d.id); for (let n = 1; n <= (d.pages || 0); n++) await media.del(`docp_${d.id}_${n}`); continue; }
    await prendre('doc_' + d.id, 'id=' + d.id); for (let n = 1; n <= (d.pages || 0); n++) await prendre(`docp_${d.id}_${n}`, `id=${d.id}&p=${n}`);
  }
}
async function partager(files, titre) {   // feuille de partage iOS : Mail, WhatsApp, AirDrop, « Enregistrer dans Fichiers »
  try {
    if (navigator.canShare && navigator.canShare({ files })) return await navigator.share({ files, title: titre });
    for (const f of files) { const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
  } catch (e) { if (e.name !== 'AbortError') toast('Partage impossible'); }
}
const docFichier = async d => { const b = await media.get('doc_' + d.id); return b ? new File([b], d.fichier, { type: d.type }) : null; };
async function docsPartager(D, titre) { const F = (await Promise.all(D.map(docFichier))).filter(Boolean); if (F.length < D.length) toast('Pas encore tout sur le téléphone : synchronise avec le PC'); if (F.length) await partager(F, titre); }
async function docOuvrir(d) {
  const B = []; for (let n = 1; n <= (d.pages || 0); n++) { const b = await media.get(`docp_${d.id}_${n}`); if (b) B.push(b); }
  if (!B.length && /^image\//.test(d.type)) { const b = await media.get('doc_' + d.id); if (b) B.push(b); }
  if (!B.length) return toast('Aperçu disponible après la synchro avec le PC');
  const U = B.map(b => URL.createObjectURL(b)); licPlein(U, () => U.forEach(u => URL.revokeObjectURL(u)));
}
function pLicences() {
  const rg = x => !isoFr(x.expire) ? 1 : Date.parse(x.expire + 'T23:59:59') < Date.now() ? 2 : 0, L = LIC.voir().sort((a, b) => rg(a) - rg(b) || a.nom.localeCompare(b.nom));   // valables d'abord
  $('#main').innerHTML = (L.length ? L.map(x => `<div class="cd" data-lic="${esc(x.id)}" style="cursor:pointer"><div class="row" style="gap:12px">${x.a_photo ? `<img data-g="lic_${esc(x.id)}" alt="" style="width:84px;height:60px;object-fit:cover;border-radius:8px;border:1px solid var(--line);flex:none">` : '<span style="width:84px;height:60px;border-radius:8px;background:#EEF0F3;display:flex;align-items:center;justify-content:center;font-size:24px;flex:none">🪪</span>'}
      <div style="min-width:0"><b style="font-size:17px">${esc(x.nom)}</b><div class="m" style="overflow-wrap:anywhere">${esc(x.numero || 'numéro pas noté')}</div>${licEtat(x)}${DOC.de(x.id).length ? `<div class="m" style="margin-top:4px">📄 ${DOC.de(x.id).length} document${DOC.de(x.id).length > 1 ? 's' : ''}</div>` : ''}</div></div></div>`).join('') : '<div class="cd"><b>Pas encore de licence</b><div class="m">Synchronise avec le PC, ou ajoute-la ici avec une photo.</div></div>')
    + `<button class="bt" id="licn">+ Ajouter une licence</button><div class="m" style="text-align:center;margin-top:12px">🔒 Photos et documents gardés sur ton téléphone et ton PC, même sans réseau.</div>`;
  document.querySelectorAll('[data-lic]').forEach(c => c.onclick = () => go('licence', { lic: c.dataset.lic }));
  $('#licn').onclick = () => go('editlic', { lic: null, licPhoto: null });
}
function pLicence() {
  const x = licDe(S.lic); if (!x) return go('licences');
  const D = DOC.de(x.id), dDe = e => D.find(d => d.id === e);
  const lg = (k, v) => v ? `<div class="vol" style="padding:7px 0;border-top:1px solid #EEF0F3"><span class="m">${k}</span><b style="text-align:right;overflow-wrap:anywhere;min-width:0">${esc(v)}</b></div>` : '';
  $('#main').innerHTML = `${x.a_photo ? `<div class="cd" style="text-align:center"><img id="licph" data-g="lic_${esc(x.id)}" alt="Photo de la licence" style="width:100%;border-radius:8px;cursor:pointer"><div class="m" style="margin-top:6px">Touche la photo pour l’afficher en plein écran</div></div>` : '<div class="cd m">Pas encore de photo : touche « Modifier » pour l’ajouter.</div>'}
    <div class="cd"><div style="margin-bottom:8px">${licEtat(x)}</div>${lg('Numéro', x.numero)}${lg('Délivrée par', x.organisme)}${lg('Obtenue le', isoFr(x.obtenue))}${lg('Expire le', isoFr(x.expire))}${lg('Note', x.note)}</div>
    <div class="cd"><b>Documents</b>${D.map(d => `<div style="border-top:1px solid #EEF0F3;padding:10px 0"><div style="font-weight:600;overflow-wrap:anywhere">📄 ${esc(d.nom)}</div><div class="m">${d.pages ? d.pages + ' page' + (d.pages > 1 ? 's' : '') + ' · ' : ''}${poidsTxt(d.taille)}${d.refuse ? ' · fichier illisible sur le PC' : d.envoye ? '' : ' · pas encore sur le PC'}</div>
      <div class="row" style="gap:8px;margin-top:8px"><button class="bt s" style="margin:0;flex:1" data-dov="${esc(d.id)}">Ouvrir</button><button class="bt s" style="margin:0;flex:1.4" data-dsh="${esc(d.id)}">Partager</button><button class="bt s" style="margin:0;flex:none;width:48px;padding-left:0;padding-right:0" aria-label="Retirer ${esc(d.nom)}" data-dsu="${esc(d.id)}">🗑</button></div></div>`).join('') || '<div class="m">Pas encore de document.</div>'}
      ${D.length > 1 ? `<button class="bt s" id="dtout">Partager les ${D.length} documents</button>` : ''}
      <label class="bt s" style="display:block;text-align:center;cursor:pointer">+ Ajouter un document<input type="file" id="dadd" accept="application/pdf,image/*" multiple style="display:none"></label>
      ${D.length ? '<div class="m" style="margin-top:8px">Pour télécharger : Partager → « Enregistrer dans Fichiers ».</div>' : ''}</div>
    ${x.a_photo ? '<button class="bt s" id="licsh">Partager la photo</button>' : ''}<button class="bt s" id="liced">✎ Modifier</button>`;
  if ($('#licph')) $('#licph').onclick = () => licPlein($('#licph').src);
  if ($('#licsh')) $('#licsh').onclick = async () => { const b = await media.get('lic_' + x.id); if (!b) return toast('Photo introuvable'); await partager([new File([b], x.nom.replace(/[^\w-]+/g, '_') + '.jpg', { type: 'image/jpeg' })], x.nom); };
  document.querySelectorAll('[data-dov]').forEach(b => b.onclick = () => docOuvrir(dDe(b.dataset.dov)));
  document.querySelectorAll('[data-dsh]').forEach(b => b.onclick = () => docsPartager([dDe(b.dataset.dsh)], dDe(b.dataset.dsh).nom));
  document.querySelectorAll('[data-dsu]').forEach(b => b.onclick = async () => { const d = dDe(b.dataset.dsu); if (!confirm(`Retirer « ${d.nom} » du téléphone et du PC ?`)) return; DOC.set(DOC.tout().map(y => y.id === d.id ? Object.assign({}, y, { supprime: true, maj: new Date().toISOString(), envoye: false }) : y)); await media.del('doc_' + d.id); rendu(); });
  if ($('#dtout')) $('#dtout').onclick = () => docsPartager(D, x.nom);
  $('#dadd').onchange = async e => {
    for (const f of [...e.target.files]) {
      let b = f, ext = (f.name.match(/\.(pdf|jpe?g|png)$/i) || [''])[0].toLowerCase();
      if (!ext) { try { b = await (await fetch((await photoReduite(f)).grande)).blob(); ext = '.jpg'; } catch (er) { toast('Seulement un PDF ou une image'); continue; } }   // photo HEIC de l'iPhone -> JPG
      const nom = f.name.replace(/\.[^.]+$/, '') || 'Document', id = 't' + uid(); await media.put('doc_' + id, b);
      DOC.set([...DOC.tout(), { id, licence: x.id, nom, fichier: nom + ext, type: ext === '.pdf' ? 'application/pdf' : ext === '.png' ? 'image/png' : 'image/jpeg', taille: b.size, pages: 0, maj: new Date().toISOString(), envoye: false }]); toast('Document ajouté ✓');
    } rendu(); };
  $('#liced').onclick = () => go('editlic', { licPhoto: null });
}
function licPlein(src, fin) {   // une photo ou les pages d'un document
  const S0 = [].concat(src);
    // plein écran : toucher = zoom, ✕ = fermer
  const d = document.createElement('div'); d.setAttribute('role', 'dialog'); d.style.cssText = 'position:fixed;inset:0;z-index:20;background:#000;overflow:auto;-webkit-overflow-scrolling:touch;' + (S0.length > 1 ? '' : 'display:flex');
  const petit = S0.length > 1 ? 'display:block;width:100%;margin:0 0 8px' : 'margin:auto;max-width:100%;max-height:100%', grand = 'display:block;width:250%;max-width:none;margin:' + (S0.length > 1 ? '0 0 8px' : 'auto');
  d.innerHTML = S0.map((u, i) => `<img src="${u}" alt="${S0.length > 1 ? 'Page ' + (i + 1) : 'Licence en plein écran'}" style="${petit}">`).join('') + '<button aria-label="Fermer" style="position:fixed;right:14px;top:calc(env(safe-area-inset-top) + 12px);width:44px;height:44px;border-radius:50%;border:0;background:#fff;color:#1D2330;font-size:20px">✕</button>';
  const IM = [...d.querySelectorAll('img')]; let z = false; IM.forEach(im => im.onclick = () => { z = !z; IM.forEach(y => { y.style.cssText = z ? grand : petit; }); im.scrollIntoView({ block: 'start' }); });
  d.querySelector('button').onclick = () => { d.remove(); if (fin) fin(); }; document.body.appendChild(d);
}
function pEditLic() {
  const x = S.lic ? licDe(S.lic) : {}; if (!x) return go('licences');
  $('#main').innerHTML = `<div class="cd"><div class="lbl" style="margin-top:0">Nom</div><input id="ln" value="${esc(x.nom || '')}" placeholder="EU-STS-01"><div class="lbl">Numéro</div><input id="lu" value="${esc(x.numero || '')}" autocapitalize="off" autocorrect="off" spellcheck="false">
    <div class="lbl">Délivrée par</div><input id="lo" value="${esc(x.organisme || '')}"><div class="lbl">Obtenue le</div><input type="date" id="ld" value="${esc(x.obtenue || '')}"><div class="lbl">Expire le</div><input type="date" id="le" value="${esc(x.expire || '')}"><div class="lbl">Note</div><textarea id="lt">${esc(x.note || '')}</textarea></div>
    <div class="cd"><b>Photo</b><div class="ph" id="lapv">${x.a_photo ? `<img data-g="lic_${esc(x.id)}" alt="">` : ''}</div><input type="file" id="lf" accept="image/*" style="margin-top:8px"></div>
    <button class="bt" id="lok">Enregistrer</button>${S.lic ? '<button class="bt s" id="lsup" style="color:#C92A2A">Retirer cette licence</button>' : ''}`;
  $('#lf').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const r = await photoReduite(f); S.licPhoto = await (await fetch(r.grande)).blob(); $('#lapv').innerHTML = `<img src="${r.mini}" alt="">`; } catch (er) { toast('Cette image ne peut pas être lue'); } };
  $('#lok').onclick = async () => {
    const nom = $('#ln').value.trim(); if (!nom) return toast('Écris le nom de la licence');
    const id = S.lic || 'l' + uid(); if (S.licPhoto) { await media.put('lic_' + id, S.licPhoto); licOubli(id); }
    const n = { id, nom, numero: $('#lu').value.trim(), organisme: $('#lo').value.trim(), obtenue: $('#ld').value, expire: $('#le').value, note: $('#lt').value.trim(), a_photo: !!(S.licPhoto || x.a_photo), maj: new Date().toISOString(), envoye: false };
    LIC.set([...LIC.tout().filter(y => y.id !== id), n]); S.licPhoto = null; toast('Licence enregistrée ✓'); go('licence', { lic: id }); };
  if ($('#lsup')) $('#lsup').onclick = async () => { if (!confirm('Retirer cette licence du téléphone ?')) return; LIC.set(LIC.tout().map(y => y.id === x.id ? Object.assign({}, y, { supprime: true, maj: new Date().toISOString(), envoye: false }) : y)); await media.del('lic_' + x.id); licOubli(x.id); go('licences', { lic: null }); };
}

// ---------- plus
function pPlus() {
  const IT = [['🗺', 'Zones et mes spots', 'autorisé ou pas, ajouter un spot ici', 'zones'], ['📷', 'Réglages caméra', 'avis de Claude d’après la photo du spot', 'camera'], ['🕘', 'Mes demandes caméra', 'toutes tes demandes à Claude, avec la photo', 'demcams'], ['🔧', 'J’ai crashé', 'photos des dégâts, réparations', 'crash'],
    ['🪪', 'Mes licences', 'STS-01, STS-02… numéro et photo', 'licences'], ['🏠', 'Synchronisation', 'automatique par le Wi-Fi de la maison', 'synchro'], ['⇪', 'Envoyer au Hangar', 'fichier à mettre dans OneDrive', 'envoi'], ['↻', 'Mettre à jour mes listes', 'drones, batteries, séances, météo', 'listes'], ['🚁', 'Ajouter un drone', 'à moi, à un ami, à un client', 'ndrone'], ['🔋', 'Ajouter une batterie', 'à moi ou à un ami', 'nbat']];
  $('#main').innerHTML = IT.map(([i, t, s, p]) => `<div class="cd vol" data-pl="${p}" style="cursor:pointer"><div class="row" style="gap:12px"><span style="font-size:21px;width:28px;text-align:center">${i}</span><div><b>${t}</b><div class="m">${s}</div></div></div><span class="m">›</span></div>`).join('')
    + `<div class="m" style="text-align:center;margin-top:16px">EmirFly Hangar · app iPhone · version ${VERSION_APP}${(D.listesHangar() || {}).maj ? `<br>listes du Hangar : ${esc(D.listesHangar().maj)}` : ''}</div>`;
  document.querySelectorAll('[data-pl]').forEach(c => c.onclick = () => { const p = c.dataset.pl;
    if (p === 'camera') go('camera', { camT: null, retourCam: 'plus' }); else if (p === 'crash') go('crash', { crash: null });
    else if (p === 'ndrone') go('ndrone', { retourVers: 'plus', nd: null }); else if (p === 'nbat') go('nbat', { retourVers: 'plus', nb: null }); else go(p); });
}

// ---------- mes vols : temps de vol + séances (résumé du Hangar + vols du téléphone pas encore envoyés)
const hm = sec => { sec = Math.round(sec || 0); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60); return h ? `${h} h ${pad(m)} min` : `${m} min`; };
const JOURS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const jourDe = d => { const [j, m, a] = d.split('/').map(Number); return JOURS[new Date(a, m - 1, j).getDay()] || ''; };
const cleD = d => { const [j, m, a] = (d || '01/01/1900').split('/'); return a + m + j; };
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const jourLong = d => { const [j, m, a] = String(d || '').split('/').map(Number); if (!a) return d || ''; return `${d} ${jourDe(d)}.`; };   // version 28 : « 01/12/2026 Mar. » (Amir)
const COULEURS_DR = ['#E8590C', '#378ADD', '#2F9E44', '#9C36B5', '#C2255C', '#0B7285'];
const couleurDr = nom => { const L = (((D.listes() || {}).drones) || []).filter(d => !d.externe).map(d => d.nom), i = L.indexOf(nom); return i < 0 ? '#888780' : COULEURS_DR[i % COULEURS_DR.length]; };
const pasEncoreDansListes = v => !(v.pilote || '').trim() && (!v.envoye || (v.cree || '') > majListes());   // pas encore compté par le Hangar
function seancesTout() {   // séances du Hangar + vols encodés ici et pas encore envoyés (⏳)
  const L = D.listesHangar() || {}, S0 = JSON.parse(JSON.stringify(L.seances || [])), par = Object.fromEntries(S0.map(x => [x.date, x]));
  for (const v of D.vols().filter(pasEncoreDansListes)) {   // version 31 : aussi les vols envoyés mais pas encore dans les listes du Hangar
    const x = par[v.date] || (par[v.date] = { date: v.date, duree_s: 0, nb: 0, lieu: v.lieu || '', vols: [] });
    if (!S0.includes(x)) S0.push(x);
    x.vols.push({ drone: drone(v.drone_id).nom || v.drone_nom || '?', nom: v.envoye ? '📤 envoyé au Hangar' : '⏳ téléphone', heure: v.heure, duree_s: v.duree_s, batterie: v.batterie || '', lieu: v.lieu || '', attente: true, nb: 1,
      uid: v.uid, envoye: !!v.envoye, drone_id: v.drone_id, battery_id: v.battery_id, type: v.type || '', note: v.note || '', date: v.date });
    x.duree_s += v.duree_s || 0; x.nb += 1; if (!x.lieu && v.lieu) x.lieu = v.lieu;
  }
  return S0.sort((a, b) => cleD(b.date).localeCompare(cleD(a.date)));
}
function pMesVols() {
  const L = D.listesHangar() || {}, C = L.carnet || {}, att = D.vols().filter(pasEncoreDansListes);
  const plus = att.reduce((t, v) => t + (v.duree_s || 0), 0), now = new Date(), an = String(now.getFullYear()), mo = `${pad(now.getMonth() + 1)}/${an}`;
  const plusA = att.filter(v => (v.date || '').endsWith(an)).reduce((t, v) => t + v.duree_s, 0), plusM = att.filter(v => (v.date || '').endsWith(mo)).reduce((t, v) => t + v.duree_s, 0);
  const sec = (t, s_) => s_ != null ? s_ : (() => { const m = /(\d+)\s*h\s*(\d+)|(\d+):(\d+)|(\d+)\s*min/.exec(String(t || '')); return !m ? 0 : m[1] ? m[1] * 3600 + m[2] * 60 : m[3] ? m[3] * 3600 + m[4] * 60 : m[5] * 60; })();
  const memeMois = C.mois_nom === mo, memeAn = C.annee_nom === an;
  const SE = seancesTout();
  const agL = (Date.now() - new Date(majListes() || 0).getTime()) / 864e5;   // version 30 : rappel de mise a jour des listes (le telephone ne lit pas OneDrive tout seul)
  $('#main').innerHTML = `<div class="cd vol" id="majl" style="cursor:pointer;padding:8px 12px;${agL > 1 ? 'background:#FFF4E5;border-color:#F5D9B8' : ''}"><span style="font-size:14px">${L.maj ? `Listes du Hangar du <b>${esc(L.maj)}</b>` : 'Listes du Hangar pas encore chargées'}${agL > 1 ? ' · <b style="color:#8A4B0B">vieilles</b>' : ''}</span><span class="m">↻ Mettre à jour</span></div>
  <button class="bt s" id="cpdf" style="margin:0 0 10px">📄 Carnet de vol en PDF</button>
  <div class="row" style="gap:8px">${[['Total', hm((C.total_s || 0) + plus), `${(C.nb || 0) + att.length} vols`], [an, hm((memeAn ? sec(C.annee, C.annee_s) : 0) + plusA), `${(memeAn ? C.nb_annee || 0 : 0) + att.filter(v => (v.date || '').endsWith(an)).length} vols`],
      [['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'][now.getMonth()], hm((memeMois ? sec(C.mois, C.mois_s) : 0) + plusM), `${(memeMois ? C.nb_mois || 0 : 0) + att.filter(v => (v.date || '').endsWith(mo)).length} vols`]]
      .map(([t, v, n]) => `<div class="cd" style="flex:1;text-align:center;margin:0"><div class="m">${esc(t)}</div><b style="font-size:20px">${esc(v)}</b><div class="m">${esc(n.replace(/^([01]) vols$/, '$1 vol'))}</div></div>`).join('')}</div>
    <div class="m" style="margin:6px 2px 0">Total = ton carnet du pilote (carnet papier + Hangar)${att.length ? ` + ${att.length} vol(s) ⏳ pas encore envoyé(s)` : ''}. ${L.maj ? `Mis à jour le ${esc(L.maj)}.` : 'Charge tes listes pour voir ton total.'}</div>
    ${SE.map((x, i) => { const dr = [...new Set(x.vols.map(v => v.drone))], [, mm, aa] = x.date.split('/'), mois = `${MOIS[+mm - 1]} ${aa}`, prev = i ? SE[i - 1].date.split('/') : null;
      const titreMois = !prev || prev[1] !== mm || prev[2] !== aa ? `<div class="lbl" style="text-transform:uppercase;letter-spacing:.5px;margin-top:18px">${esc(mois)}</div>` : '';
      return `${titreMois}<div class="cd" data-se="${i}" style="cursor:pointer"><div class="vol"><b style="font-size:17px">${esc(jourLong(x.date))}</b><b>${esc(minS(x.duree_s))}</b></div>
        ${x.lieu ? `<div class="m">${esc(x.lieu)}</div>` : ''}${x.meteo ? (v => `<details class="metd" style="margin-top:4px"><summary class="m" style="cursor:pointer;list-style:none">Météo ${iconesMeteo(x.meteo.irm, [x.meteo.metar]).map(e => e[0]).join('')}${v.niv !== 'vert' ? ` <span style="display:inline-block;background:${NIV[v.niv][1]};color:${NIV[v.niv][2]};border:1px solid ${NIV[v.niv][0]};border-radius:6px;padding:1px 7px;font-size:12px;font-weight:600">${v.niv === 'rouge' ? '⛔' : '⚠'} ${esc(cap(v.raisons[0].split(' :')[0]))}${v.raisons.length > 1 ? ` +${v.raisons.length - 1}` : ''}</span>` : ''} ▸</summary>${tagsMeteo(x.meteo)}</details>`)(verdictMeteo(x.meteo.irm, [x.meteo.metar])) : ''}
        ${dr.map(d => { const V = x.vols.filter(v => v.drone === d), n = V.reduce((t, v) => t + (v.nb || 1), 0);
          return `<div class="bar" style="border-color:${couleurDr(d)}">${etoile(V.find(v => v.type === ETAT) || {})}<b>${esc(d)}</b> · ${n} vol${n > 1 ? 's' : ''} · ${esc(minS(V.reduce((t, v) => t + (v.duree_s || 0), 0)))}${V.some(v => v.crash) ? ' · 🔧' : ''}${V.some(v => v.attente) ? ' · ⏳' : ''}</div>`; }).join('')}</div>`; }).join('') || '<div class="m">Pas encore de séance. Charge tes listes depuis OneDrive (accueil → Mettre à jour mes listes).</div>'}`;
  $('#majl').onclick = () => go('listes'); $('#cpdf').onclick = () => go('carnetpdf');
  document.querySelectorAll('[data-se]').forEach(c => c.onclick = e => { if (e.target.closest('details')) return; S.seanceObj = SE[+c.dataset.se]; go('seance', { seance: SE[+c.dataset.se].date }); });
}
// version 52 (Amir) : carnet de vol officiel en PDF (heures GMT, vols du même drone à moins de 15 min fusionnés, sans note / pilote / batterie)
function lignesCarnetGMT() {
  const L = D.listesHangar() || {}, R = (L.carnet_gmt || []).slice();
  for (const v of D.vols().filter(pasEncoreDansListes)) {   // vols notés ici, pas encore dans le Hangar : heure du téléphone -> GMT
    const [j, m, a] = String(v.date || '').split('/').map(Number); if (!a || !v.duree_s) continue;
    const [hh, mi] = String(v.heure || '').split(':').map(Number), ok = !isNaN(hh) && !isNaN(mi);
    const u = new Date(a, m - 1, j, ok ? hh : 12, ok ? mi : 0);
    const iso = u.toISOString(), nom = drone(v.drone_id).nom || v.drone_nom || 'Drone non noté';
    R.push({ d: ok ? iso.slice(0, 10) : `${a}-${pad(m)}-${pad(j)}`, h: ok ? iso.slice(11, 16) : '', s: v.duree_s, dr: nom, dk: v.drone_id ? 'd' + v.drone_id : '', l: v.lieu || '',
      g: v.lat != null ? `${(+v.lat).toFixed(5)}, ${(+v.lon).toFixed(5)}` : '', t: v.type || '', n: 1 });
  }
  return R;
}
function pCarnetPDF() {
  const L = D.listesHangar() || {}, T = S.cpdf = S.cpdf || { per: 'tout', du: '', au: '', dr: '', etat: false }, R = lignesCarnetGMT(), an = String(new Date().getFullYear());
  const drs = [...new Set(R.map(x => x.dr))].sort();
  const choisis = () => { const lim = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
    return R.filter(x => (T.per === 'tout' || (T.per === 'an' && x.d.startsWith(an)) || (T.per === '12m' && x.d >= lim) || (T.per === 'dates' && (!T.du || x.d >= T.du) && (!T.au || x.d <= T.au)))
      && (!T.dr || x.dr === T.dr) && (!T.etat || x.t === ETAT)); };
  const tout = T.per === 'tout' && !T.dr && !T.etat, V = choisis(), J = CarnetPDF.regrouper(V), nb = J.reduce((t, j) => t + j.nb, 0), tot = J.reduce((t, j) => t + j.s, 0) + (tout ? L.papier_s || 0 : 0);
  const chip = (k, v, t) => `<button class="bt ${T[k] === v ? '' : 's'}" data-k="${k}" data-v="${esc(String(v))}" style="width:auto;display:inline-block;padding:8px 12px;margin:3px 4px 3px 0">${esc(t)}</button>`;
  $('#main').innerHTML = `${!R.length ? '<div class="cd" style="background:#FFF4E5">Charge d’abord tes listes du Hangar (Carnet → ↻ Mettre à jour).</div>' : ''}
    <div class="lbl">Période</div><div>${chip('per', 'tout', 'Tout')}${chip('per', 'an', an)}${chip('per', '12m', '12 derniers mois')}${chip('per', 'dates', 'Dates…')}</div>
    ${T.per === 'dates' ? `<div class="row" style="gap:8px"><label style="flex:1">Du <input type="date" id="du" value="${esc(T.du)}"></label><label style="flex:1">Au <input type="date" id="au" value="${esc(T.au)}"></label></div>` : ''}
    <div class="lbl">Drones</div><select id="dr"><option value="">Tous les drones</option>${drs.map(d => `<option ${d === T.dr ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>
    <div class="lbl">Vols</div><div>${chip('etat', false, 'Tous')}${chip('etat', true, '★ Vols d’État seulement')}</div>
    <div class="cd" style="margin-top:12px"><b>${nb} vol${nb > 1 ? 's' : ''} · ${esc(CarnetPDF.hmTxt(tot))}</b> sur ${J.length} jour${J.length > 1 ? 's' : ''}
      <div class="m">Heures en GMT · vols du même drone à moins de 15 min = un seul vol · sans notes, pilote ni batterie.${L.maj ? ` Listes du Hangar du ${esc(L.maj)}.` : ''}</div></div>
    <button class="bt" id="mk" ${V.length ? '' : 'disabled'}>📄 Créer le PDF</button>
    <div class="m" style="margin-top:6px">Puis Mail, WhatsApp, Enregistrer dans Fichiers ou Imprimer.</div>`;
  document.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const k = b.dataset.k; T[k] = k === 'etat' ? b.dataset.v === 'true' : b.dataset.v; pCarnetPDF(); });
  if ($('#du')) { $('#du').onchange = e => { T.du = e.target.value; pCarnetPDF(); }; $('#au').onchange = e => { T.au = e.target.value; pCarnetPDF(); }; }
  $('#dr').onchange = e => { T.dr = e.target.value; pCarnetPDF(); };
  $('#mk').onclick = async () => {
    const filtre = [T.per === 'an' ? `Année ${an}` : T.per === '12m' ? '12 derniers mois' : T.per === 'dates' ? `Du ${T.du || '…'} au ${T.au || '…'}` : '', T.dr ? `Drone : ${T.dr}` : '', T.etat ? 'Vols d’État seulement' : ''].filter(Boolean).join(' · ');
    const r = CarnetPDF.pdf(V, { pilote: L.pilote_nom || '', exporte: `Exporté le ${dateFr(new Date())}`, papier_s: tout ? L.papier_s || 0 : 0, filtre });
    const nom = CarnetPDF.nomFichier(), f = new File([r.octets], nom, { type: 'application/pdf' });
    try { if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: 'Carnet de vol' }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    const u = URL.createObjectURL(f), a = document.createElement('a'); a.href = u; a.download = nom; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  };
}
// version 48 (Amir) : ✎ Modifier ce vol depuis le carnet (vol du Hangar : envoyé au prochain envoi ; vol pas encore envoyé : changé ici)
const volModifie = v => D.nouv().modifs.some(m => m.genre === 'vol' && !m.envoye && ((v.id && m.id === v.id) || (v.uid && m.tel_uid === v.uid)));
function pSeance() {
  const x = S.seanceObj; if (!x) return go('mesvols');
  setTimeout(() => document.querySelectorAll('[data-ev]').forEach(b => b.onclick = () => { const k = b.dataset.ev, v = x.vols.find(y => (y.id ? 'h' + y.id : 'u' + y.uid) === k); if (v) go('editvol', { evol: v, ev: null }); }), 0);
  const dr = [...new Set(x.vols.map(v => v.drone))], packs = new Set(x.vols.map(v => v.batterie).filter(Boolean));
  $('#main').innerHTML = `<div class="cd"><div class="vol"><b>Total</b><b>${esc(minS(x.duree_s))}</b></div><div class="m">${x.nb} vol${x.nb > 1 ? 's' : ''} · ${dr.length} drone${dr.length > 1 ? 's' : ''}${packs.size ? ` · ${packs.size} pack${packs.size > 1 ? 's' : ''}` : ''}${x.lieu ? ' · ' + esc(x.lieu) : ''}</div></div>
    ${x.meteo ? `<div class="cd"><b>Météo de la séance</b>${ligneIcones(x.meteo.irm, [x.meteo.metar], true)}${bandeauVerdict(verdictMeteo(x.meteo.irm, [x.meteo.metar])).replace('Pas bon pour voler', 'Conditions difficiles').replace('Bon pour voler', 'Bonnes conditions')}${x.meteo.irm ? `<div style="margin-top:4px"><span class="tag t-irm">IRM · ${esc(x.meteo.station || '')}</span> ${degC(x.meteo.irm.temp)} · vent ${x.meteo.irm.vent ?? '?'} km/h${x.meteo.irm.rafales != null ? ', rafales ' + x.meteo.irm.rafales + ' km/h' : ''}${x.meteo.irm.dir != null ? ' · ' + dirTxt(x.meteo.irm.dir) : ''}</div>` : ''}
      ${x.meteo.metar ? `<div style="margin-top:6px"><span class="tag ${x.meteo.metar.cat === 'VFR' ? 't-vfr' : 't-ifr'}">${esc(x.meteo.metar.nom)} (${esc(x.meteo.metar.icao)})${x.meteo.metar.cat ? ' · ' + esc(x.meteo.metar.cat) : ''}</span> ${esc(cap(x.meteo.metar.texte))}${blocTraduction(x.meteo.metar.brut)}</div>` : ''}</div>` : ''}
    ${dr.map((d, k) => { const V = x.vols.filter(v => v.drone === d), col = couleurDr(d), dd = ((D.listes() || {}).drones || []).find(y => y.nom === d) || {};   // version 19 : nom du drone bien visible
      return `<div class="row" style="gap:10px;margin:18px 0 8px">${avatar(dd, '🚁').replace('margin:-4px 6px -4px -6px', 'margin:0').replace(/26px/g, '34px')}<div><div style="font-size:19px;font-weight:700">${esc(d)}</div><div class="m">${V.length} vol${V.length > 1 ? 's' : ''} · ${esc(minS(V.reduce((t, v) => t + (v.duree_s || 0), 0)))}</div></div></div>
      ${V.map(v => `<div class="cd" style="border-left:5px solid ${col}"><div class="vol"><span>${etoile(v)}${esc(v.heure)} · ${esc(v.nom)}${v.armements > 1 ? ` · <span class="m">${v.armements} armements, même batterie</span>` : ""}</span><b>${esc(minS(v.duree_s))}</b></div><div class="m">${esc(v.batterie || 'batterie non notée')}${v.crash ? ' · crash noté 🔧' : ''}${v.attente ? (v.envoye ? ' · envoyé, le Hangar ne l’a pas encore renvoyé' : ' · pas encore envoyé ⏳') : ''}</div>${v.id || v.uid ? `<button class="edit-top" style="margin-top:8px" data-ev="${esc(v.id ? 'h' + v.id : 'u' + v.uid)}">✎ Modifier ce vol${volModifie(v) ? ' ⏳' : ''}</button>` : ''}</div>`).join('')}`; }).join('')}`;
}

// ---------- listes (drones, batteries, spots) venues du Hangar
async function chargerListes(j) {   // version 58 : même chemin pour le fichier OneDrive et le Wi-Fi
  if (!j || j.format !== 'emirfly-listes') throw new Error('ce n’est pas le fichier listes_telephone.json');
  const GEN = { drones: 'd', batteries: 'b', spots: 's' };   // version 26 : grandes photos nettes -> mémoire médias
  for (const [k, g] of Object.entries(GEN)) for (const x of (j[k] || [])) { if (x.photo_g) { try { await media.put(`g_${g}_${x.id}`, await (await fetch(x.photo_g)).blob()); } catch (e) {} } delete x.photo_g; }
  for (const k in URLS_G) delete URLS_G[k];
  LS.set('listes', j);
}

// ---------- version 58 : synchro automatique par le Wi-Fi de la maison (le Hangar parle en HTTPS, certificat installé une fois sur l'iPhone)
const SY_PORT = 8797;
const SY = { get: () => LS.get('synchro', null), set: v => LS.set('synchro', v) };
let syEnCours = null, syEtat = { etat: '', quand: 0, msg: '' };
async function syFetch(url, opt, ms) { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { return await fetch(url, Object.assign({ signal: c.signal, cache: 'no-store' }, opt || {})); } finally { clearTimeout(t); } }
// v59 : le clavier à chiffres de l'iPhone donne une virgule, pas un point
const syAdresse = t => String(t || '').trim().replace(/^https?:\/\//i, '').split(/[:/]/)[0].replace(/[,;\s]+/g, '.');
function syAdresseOk(a) { if (/^[\d.]+$/.test(a)) { const p = a.split('.'); return p.length === 4 && p.every(x => /^\d{1,3}$/.test(x) && +x <= 255); } return /^[a-z0-9-]+(\.[a-z0-9-]+)*$/i.test(a); }
const SY_ADR_KO = 'Adresse du PC incomplète : il faut 4 nombres séparés par des points, comme dans le Hangar (ex. 192.168.1.20)';
async function syTrouver(C) {   // essaie l'adresse notée, puis le nom du PC (.local) si l'adresse a changé
  const H = [C.ip, C.hote ? C.hote + '.local' : null].filter(Boolean);
  let dernier = null;
  for (const h of H) { try { const r = await syFetch(`https://${h}:${SY_PORT}/ping?c=${C.code}`, null, 3000);
      if (r.status === 403) return { erreur: 'code' };
      if (r.ok) { const j = await r.json(); if (j.ip && j.ip !== C.ip) SY.set(Object.assign({}, C, { ip: j.ip, hote: j.nom || C.hote })); else if (j.nom && j.nom !== C.hote) SY.set(Object.assign({}, C, { hote: j.nom })); return { base: `https://${h}:${SY_PORT}`, nom: j.nom }; } }
    catch (e) { dernier = e; } }
  return { erreur: 'injoignable', detail: dernier ? String(dernier.message || dernier) : '' };
}
async function synchroWifi(manuel) {
  const C = SY.get(); if (!C || !C.ip || !C.code) return { etat: 'aucune' };
  if (syEnCours) return syEnCours;
  if (!syAdresseOk(C.ip)) { syEtat = { etat: 'adresse', quand: Date.now(), msg: SY_ADR_KO }; majBandeau(); return syEtat; }
  syEnCours = (async () => {
    syEtat = { etat: 'encours', quand: Date.now(), msg: 'Recherche du PC…' }; majBandeau();
    const T = await syTrouver(SY.get());
    if (T.erreur) { syEtat = { etat: T.erreur, quand: Date.now(), msg: T.erreur === 'code' ? 'Code refusé par le Hangar : retape le code' : 'PC pas joignable', detail: T.detail || '' }; majBandeau(); return syEtat; }
    let nv = 0, txt = [];
    const X = selEnvoi();
    if (enAttente().length) {
      syEtat = { etat: 'encours', quand: Date.now(), msg: 'Envoi de tes vols…' }; majBandeau();
      const { contenu, id, now } = await construireEnvoi(X);
      const r = await syFetch(`${T.base}/envoi?c=${SY.get().code}`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: contenu }, 180000);
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) { syEtat = { etat: 'injoignable', quand: Date.now(), msg: 'Envoi refusé par le Hangar' + (j.erreur ? ' : ' + j.erreur : '') }; majBandeau(); return syEtat; }
      await marquerEnvoye(X, id, now); nv = X.V.length; txt.push(nv ? `${nv} vol${nv > 1 ? 's' : ''} envoyé${nv > 1 ? 's' : ''}` : 'envoyé');
    }
    syEtat = { etat: 'encours', quand: Date.now(), msg: 'Mise à jour des listes…' }; majBandeau();
    const r2 = await syFetch(`${T.base}/listes?c=${SY.get().code}`, null, 90000);
    if (r2.ok) { await chargerListes(await r2.json()); txt.push('listes à jour'); }
    try { await licSynchro(T.base); } catch (e) {}   // version 60 : un Hangar plus ancien ne connaît pas encore les licences
    const C2 = SY.get(); C2.dernier = new Date().toISOString(); SY.set(C2);
    syEtat = { etat: 'ok', quand: Date.now(), msg: txt.join(', ') || 'à jour' };
    if (manuel) toast('Synchronisé avec le PC ✓');
    if (['accueil', 'plus', 'synchro', 'mesdrones', 'mesbats', 'mesvols', 'licences', 'licence'].includes(S.page)) rendu(); else majBandeau();
    return syEtat;
  })().catch(e => { syEtat = { etat: 'injoignable', quand: Date.now(), msg: 'PC pas joignable', detail: String(e.message || e) }; majBandeau(); return syEtat; }).finally(() => { syEnCours = null; });
  return syEnCours;
}
function synchroBandeau(court) {   // ligne en haut d'Aujourd'hui (et rappel dans « Envoyer au Hangar »)
  const C = SY.get(); if (!C) return court ? '' : `<div class="cd" id="sybd" style="cursor:pointer;padding:9px 12px"><span class="m">🏠 Synchro automatique par le Wi-Fi : pas encore réglée ›</span></div>`;
  const att = enAttente().length, e = syEtat.etat, d = C.dernier ? `${dateFr(new Date(C.dernier))} ${heureFr(new Date(C.dernier))}` : '';
  if (e === 'ok') return `<div class="cd" id="sybd" style="background:#E7F6EC;border-color:#B7E2C5;cursor:pointer"><b style="color:#1F7A44">🏠 Synchronisé avec le PC</b><div class="m" style="color:#2F5E40">Wi-Fi maison · à l’instant · ${esc(syEtat.msg)}</div></div>`;
  if (e === 'encours') return `<div class="cd" id="sybd" style="cursor:pointer"><b>🏠 ${esc(syEtat.msg)}</b></div>`;
  if (e === 'code') return `<div class="cd" id="sybd" style="background:#FCEBEB;border-color:#F3B9B9;cursor:pointer"><b style="color:#791F1F">Code de synchro refusé</b><div class="m">Retape le code affiché dans le Hangar (Plus → Synchronisation)</div></div>`;
  if (e === 'adresse') return `<div class="cd" id="sybd" style="background:#FCEBEB;border-color:#F3B9B9;cursor:pointer"><b style="color:#791F1F">Adresse du PC à corriger</b><div class="m">Il manque les points. Touche ici pour la retaper.</div></div>`;
  if (e === 'injoignable') return `<div class="cd" id="sybd" style="background:#FFF4E5;border-color:#F5CFA0;cursor:pointer"><b style="color:#8A4B0B">☁️ PC pas joignable${att ? ` · ${att} en attente` : ''}</b><div class="m" style="color:#6B4A1E">${att ? 'Ça partira tout seul au retour au Wi-Fi de la maison, ou maintenant par OneDrive (Envoyer au Hangar).' : 'Hors de la maison : rien à faire.'}${d ? ` Dernière synchro ${esc(d)}.` : ''}</div></div>`;
  return d ? `<div class="m" id="sybd" style="text-align:center;margin:0 0 8px;cursor:pointer">🏠 Dernière synchro avec le PC : ${esc(d)}</div>` : '';
}
function majBandeau() { const el = document.getElementById('sybd'); if (!el) return; const t = document.createElement('div'); t.innerHTML = synchroBandeau(S.page === 'envoi'); const n = t.firstElementChild; if (n) { el.replaceWith(n); n.onclick = () => go('synchro'); } }
function pSynchro() {
  const C = SY.get() || {}, d = C.dernier ? `${dateFr(new Date(C.dernier))} ${heureFr(new Date(C.dernier))}` : 'jamais';
  $('#main').innerHTML = `<div class="cd"><div class="vol"><b>🏠 Wi-Fi de la maison</b><span class="pill p-ok">automatique</span></div>
    <div class="m" style="margin-top:6px">Quand tu ouvres l’app à la maison (PC allumé, Hangar ouvert, même Wi-Fi) : tes vols partent au PC et les listes reviennent (drones, batteries, météo, carnet). Rien à choisir.</div>
    ${C.ip ? `<div style="margin-top:8px">PC couplé : <b>${esc(C.hote || C.ip)}</b> · dernière synchro ${esc(d)}</div>` : ''}
    ${syEtat.etat && syEtat.etat !== 'ok' && syEtat.etat !== 'encours' ? `<div class="alerte" style="margin-top:8px">${esc(syEtat.msg)}${syEtat.detail ? `<div class="m">${esc(syEtat.detail)}</div>` : ''}</div>` : ''}
    ${C.ip ? `<button class="bt" id="syn" style="margin-top:10px">↻ Synchroniser maintenant</button>` : ''}</div>
    <div class="cd"><b>${C.ip ? 'Recoupler' : 'Coupler avec le PC'}</b>
    <ol style="margin:6px 0 8px 18px;padding:0" class="m"><li>Sur le PC : Hangar → Plus → <b>📱 Téléphone</b>.</li><li>Une seule fois : scanne le QR code avec l’appareil photo, installe le certificat (la page explique les 2 réglages).</li><li>Tape ici l’adresse et le code affichés dans le Hangar.</li></ol>
    <div class="lbl">Adresse du PC</div><input id="syip" inputmode="decimal" autocomplete="off" placeholder="192.168.…" value="${esc(C.ip || '')}"><div class="m" style="margin-top:4px">Avec les points, comme dans le Hangar. Sur le clavier à chiffres, tape la virgule : elle devient un point.</div>
    <div class="lbl">Code</div><input id="sycode" inputmode="numeric" maxlength="6" placeholder="6 chiffres" value="${esc(C.code || '')}">
    <button class="bt" id="syok" style="margin-top:10px">Coupler et synchroniser</button>
    ${C.ip ? `<button class="bt s" id="syoff" style="margin-top:6px">Ne plus synchroniser par le Wi-Fi</button>` : ''}</div>
    <div class="cd"><div class="vol"><b>☁️ OneDrive (en déplacement)</b><span class="pill">à la main</span></div><div class="m" style="margin-top:6px">Comme avant, si tu veux envoyer sans attendre d’être rentré.</div>
    <div class="row" style="margin-top:8px"><button class="bt s" id="syenv">⇪ Envoyer au Hangar</button><button class="bt s" id="sylst">↻ Mettre à jour mes listes</button></div></div>
    <div class="cd"><b>Pas de doublons</b><div class="m">Un vol déjà envoyé (par OneDrive ou par le Wi-Fi) n’est jamais renvoyé, et le Hangar ne compte chaque vol qu’une fois.</div></div>`;
  if ($('#syn')) $('#syn').onclick = async () => { $('#syn').textContent = 'Synchronisation…'; $('#syn').disabled = true; await synchroWifi(true); pSynchro(); };
  $('#syip').oninput = e => { const v = e.target.value.replace(/[,;\s]/g, '.'); if (v !== e.target.value) e.target.value = v; };
  $('#syok').onclick = async () => { const ip = syAdresse($('#syip').value), code = $('#sycode').value.replace(/\D/g, '');
    if (!ip || code.length !== 6) { toast('Adresse et code à 6 chiffres'); return; }
    if (!syAdresseOk(ip)) { toast(SY_ADR_KO); return; }
    SY.set(Object.assign({}, SY.get() || {}, { ip, code })); $('#syok').textContent = 'Connexion…'; $('#syok').disabled = true;
    const r = await synchroWifi(true);
    if (r.etat === 'injoignable') toast('PC pas joignable : certificat installé et activé ? Hangar ouvert ? Même Wi-Fi ?');
    pSynchro(); };
  if ($('#syoff')) $('#syoff').onclick = () => { if (confirm('Arrêter la synchro par le Wi-Fi ? OneDrive continue de marcher.')) { LS.set('synchro', null); syEtat = { etat: '' }; pSynchro(); } };
  $('#syenv').onclick = () => go('envoi'); $('#sylst').onclick = () => go('listes');
}
// lancée toute seule à l'ouverture de l'app et quand elle revient au premier plan (au plus une fois par minute)
let syDernierEssai = 0;
function synchroAuto() { if (!SY.get() || Date.now() - syDernierEssai < 60000) return; syDernierEssai = Date.now(); synchroWifi(false); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') synchroAuto(); });

function pListes() {
  const L = D.listes();
  $('#main').innerHTML = `<div class="cd"><b>Charger les listes du Hangar</b><div class="m">Touche le bouton, puis choisis dans OneDrive : dossier « EmirFly Hangar » → « listes_telephone.json ». Le Hangar met ce fichier à jour à chaque démarrage.</div>
    <input type="file" id="f" accept=".json,application/json" style="margin-top:10px"></div>
    ${L ? `<div class="cd"><div class="m">Listes actuelles : ${esc(L.maj || '?')}</div><div>${(L.drones || []).length} drones · ${(L.batteries || []).length} batteries · ${(L.spots || []).length} spots</div></div>` : ''}`;
  $('#f').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const j = JSON.parse(await f.text()); await chargerListes(j); toast(`Listes chargées : ${(j.drones || []).length} drones, ${(j.batteries || []).length} batteries`); go('accueil'); }
    catch (err) { toast('Fichier illisible : ' + err.message); }
  };
}

// ---------- nouveau vol
const RESSENTIS = ['Bien', 'Propwash', 'Oscillations', 'Moteurs chauds', 'Vibrations'];
// version 29 : ressenti par axe (Amir) + où exactement
const AXES_R = ['Roll', 'Pitch', 'Yaw', 'Gaz'], NIV_R = ['Trop mou', 'Bien', 'Trop vif'], OU_R = ['au centre du manche', 'manche à fond', 'au départ du mouvement', 'à l’arrêt (rebond)'];
function brouillon() {
  if (!S.brouillon) { const maintenant = new Date(), dern = LS.get('dernier_choix', {});
    S.brouillon = LS.get('brouillon', null) || { uid: uid(), drone_id: dern.drone_id || null, battery_id: null, date: dateFr(maintenant), heure: heureFr(maintenant), duree_s: 0, heure_tapee: false,
      lat: null, lon: null, precision_m: null, lieu: '', type: dern.type || 'Loisir', pilote: '', ressenti: [], ressenti_axes: {}, ressenti_ou: [], ressenti_texte: '', note: '' }; }
  return S.brouillon;
}
function sauveBrouillon() { LS.set('brouillon', S.brouillon); }
function pVol() {
  const B = brouillon(), L = D.listes() || { drones: [], batteries: [], spots: [] };
  // version 21 : packs liés au drone en premier, puis même nombre de cellules, puis le reste (replié) ; recherche par n°
  const okVol = (L.batteries || []).filter(b => etatBat(b).groupe !== 'reforme').sort((a, c) => String(a.numero).localeCompare(String(c.numero), 'fr', { numeric: true }));
  const dV = drone(B.drone_id), sDr = ((String(dV.cellules || '').match(/(\d+)\s*S/i) || [])[1] || ''), sB = b => ((String(b.cellules || '').match(/(\d+)\s*S/i) || [])[1] || '');
  const lies = B.drone_id ? okVol.filter(b => (b.drones || []).includes(B.drone_id)) : [];
  const memeS = B.drone_id && sDr ? okVol.filter(b => !lies.includes(b) && sB(b) === sDr) : [];
  const autres = B.drone_id ? okVol.filter(b => !lies.includes(b) && !memeS.includes(b)) : okVol;
  const q = (S.batCherche || '').trim(), trouves = q ? okVol.filter(b => String(b.numero) === q || String(b.numero).includes(q) || batNom(b).toLowerCase().includes(q.toLowerCase())) : [];
  const puce = b => `<button class="chip ${B.battery_id === b.id ? 'on' : ''}" data-ba="${b.id}" style="text-align:left">${pointCharge(b, 10)} ${esc(batNom(b))}${etatBat(b).groupe === 'surveiller' ? ' ⚠' : ''}</button>`;
  $('#main').innerHTML = `
    <div class="lbl">Drone</div><div class="chips">${(L.drones || []).map(d => `<button class="chip ${B.drone_id === d.id ? 'on' : ''}" data-dr="${d.id}">${avatar(d, '🚁')}${esc(d.nom)}${d.externe ? ' 👤' : ''}${d.nouveau ? ' ✚' : ''}</button>`).join('')}<button class="chip" id="ndr" style="border-style:dashed;color:var(--or)">+ Autre drone</button></div>${rappelTerrain(B.drone_id)}
    <div class="lbl">Batterie${B.drone_id && dV.nom ? ` · packs du ${esc(dV.nom)}` : ''}</div>
    ${B.drone_id ? (lies.length ? `<div class="chips">${lies.map(puce).join('')}</div>` : `<div class="m">Aucun pack lié au ${esc(dV.nom || 'drone')} pour l’instant : cherche son n° ci-dessous ou ajoute-le.</div>`) : ''}
    ${memeS.length ? `<div class="m" style="margin:8px 0 4px">Autres packs ${sDr}S</div><div class="chips">${memeS.map(puce).join('')}</div>` : ''}
    <div class="row" style="margin-top:8px"><input id="bq" inputmode="numeric" placeholder="Chercher un n° (ex. 43)" value="${esc(q)}"><button class="chip" id="bqok">Chercher</button></div>
    ${q ? (trouves.length ? `<div class="chips" style="margin-top:6px">${trouves.map(puce).join('')}</div>` : `<div class="m" style="margin-top:6px">Aucun pack n° ${esc(q)}.</div><button class="chip" id="bqadd" style="margin-top:6px;border-style:dashed;color:var(--or)">+ Ajouter le n° ${esc(q)}${dV.nom ? ' au ' + esc(dV.nom) : ''}</button>`) : ''}
    ${autres.length ? `<details style="margin-top:8px" ${B.drone_id ? '' : 'open'}><summary class="m" style="cursor:pointer">${B.drone_id ? 'Tous mes autres packs' : 'Mes packs'} (${autres.length})</summary><div class="chips" style="margin-top:6px">${autres.map(puce).join('')}</div></details>` : ''}
    <div class="chips" style="margin-top:8px"><button class="chip ${B.battery_id === null ? 'on' : ''}" data-ba="">aucune</button><button class="chip" id="nba" style="border-style:dashed;color:var(--or)">+ Batterie</button></div>
    <div class="lbl">Temps de vol (lu sur la radio ou l’OSD)</div><div class="cd"><div class="row" style="justify-content:center;gap:10px">
      <select id="mn" class="roue">${Array.from({ length: 60 }, (_, i) => `<option value="${i}" ${Math.floor((B.duree_s || 0) / 60) === i ? 'selected' : ''}>${i}</option>`).join('')}</select><b style="font-size:18px">min</b>
      <select id="sc" class="roue">${Array.from({ length: 60 }, (_, i) => `<option value="${i}" ${(B.duree_s || 0) % 60 === i ? 'selected' : ''}>${pad(i)}</option>`).join('')}</select><b style="font-size:18px">s</b></div>
      <div class="m" style="margin-top:6px;text-align:center">Touche un chiffre : la roulette de l’iPhone s’ouvre. Exemple : 03:31 → 3 min 31 s</div></div>
    <div class="lbl">Décollage (position du téléphone)</div><div class="cd"><div id="pos">${posTexte(B)}</div><button class="chip" id="gps" style="margin-top:8px">📍 Prendre la position</button>
      <input id="lieu" placeholder="Nom du lieu (facultatif)" value="${esc(B.lieu)}" style="margin-top:8px">${(() => { const x = B.lieu && spotsTout().find(y => y.nom.toLowerCase() === B.lieu.toLowerCase()); if (!x) return ''; const z = zoneDe(x);
        return `<div class="m" style="margin-top:6px">Zone : ${pillZone(z)}${z && z.statut === 'non' ? ' <b style="color:#C92A2A">spot noté interdit</b>' : z && joursDepuis(z.date) > 30 ? ' à revérifier' : !z ? ' (onglet Zones)' : ''}</div>`; })()}</div>
    <div class="lbl">Date et heure</div><div class="row"><input id="dt" value="${esc(B.date)}"><input id="hr" value="${esc(B.heure)}"></div>
    <div class="lbl">Type</div><div class="chips">${['Loisir', 'Vol test', 'Mission pro', 'Formation', ETAT].map(t => `<button class="chip ${B.type === t ? 'on' : ''}" data-ty="${t}">${t}</button>`).join('')}</div>
    <div class="lbl">Pilote</div><input id="pi" placeholder="vide = moi" value="${esc(B.pilote)}">
    <div class="lbl">Ressenti général</div><div class="chips">${RESSENTIS.map(r => `<button class="chip ${B.ressenti.includes(r) ? 'on' : ''}" data-rs="${r}">${r}</button>`).join('')}</div>
    <div class="lbl">Par axe <span class="m">(touche seulement ce qui ne va pas)</span></div>
    <div style="display:grid;grid-template-columns:52px 1fr 1fr 1fr;gap:6px;align-items:center">${AXES_R.map(a => `<b style="font-size:14px">${a}</b>${NIV_R.map(n => { const on = (B.ressenti_axes || {})[a] === n, c = n === 'Bien' ? ['#EAF3DE', '#27500A', '#3B6D11'] : n === 'Trop mou' ? ['#E6F1FB', '#0C447C', '#185FA5'] : ['#FCEBEB', '#791F1F', '#A32D2D'];
      return `<button class="chip" data-rax="${a}" data-rn="${n}" style="padding:7px 2px;font-size:13px;text-align:center;${on ? `background:${c[0]};color:${c[1]};border-color:${c[2]};font-weight:600` : ''}">${n}</button>`; }).join('')}`).join('')}</div>
    ${Object.values(B.ressenti_axes || {}).some(n => n !== 'Bien') ? `<div class="lbl">Où exactement ? <span class="m">(facultatif)</span></div><div class="chips">${OU_R.map(o => `<button class="chip ${(B.ressenti_ou || []).includes(o) ? 'on' : ''}" data-rou="${o}" style="font-size:14px">${o}</button>`).join('')}</div>` : ''}
    <textarea id="rt" placeholder="Ton ressenti avec tes mots (facultatif)" style="margin-top:8px">${esc(B.ressenti_texte)}</textarea>
    <div class="lbl">Note</div><textarea id="no" placeholder="facultatif">${esc(B.note)}</textarea>
    <button class="bt" id="ok">Enregistrer le vol</button><button class="bt s" id="crv">🔧 J’ai crashé pendant ce vol…</button><button class="bt s" id="an">Annuler ce vol</button>`;
  const lit = () => { B.lieu = $('#lieu').value.trim(); B.date = $('#dt').value.trim(); const h = $('#hr').value.trim(); if (h !== B.heure) B.heure_tapee = true; B.heure = h;
    B.pilote = $('#pi').value.trim(); B.ressenti_texte = $('#rt').value.trim(); B.note = $('#no').value.trim(); B.duree_s = Math.max(0, (parseInt($('#mn').value, 10) || 0) * 60 + Math.min(59, parseInt($('#sc').value, 10) || 0)); sauveBrouillon(); };
  document.querySelectorAll('[data-dr]').forEach(b => b.onclick = () => { lit(); B.drone_id = idDe(b.dataset.dr); B.battery_id = null; sauveBrouillon(); pVol(); });
  if ($('#rapt')) $('#rapt').onclick = () => { lit(); sauveBrouillon(); go('fiche', { ficheId: B.drone_id, ongletF: 'terrain', ongletFid: B.drone_id }); };
  document.querySelectorAll('[data-ba]').forEach(b => b.onclick = () => { lit(); B.battery_id = b.dataset.ba ? idDe(b.dataset.ba) : null; sauveBrouillon();
    const x = B.battery_id ? bat(B.battery_id) : null;   // pack pas encore lié à ce drone : proposer de le lier
    if (x && x.id && B.drone_id && dV.nom && !(x.drones || []).includes(B.drone_id) && confirm(`${batNom(x)} n’est pas lié au ${dV.nom}. Le lier aussi ? (OK = oui, Annuler = juste ce vol)`))
      enregistrerModif('batterie', x, { drones: [...(x.drones || []), B.drone_id], drones_noms: [...(x.drones_noms || []), dV.nom] });
    S.batCherche = ''; pVol(); });
  const cherche = () => { lit(); S.batCherche = $('#bq').value.trim(); pVol(); };
  $('#bqok').onclick = cherche; $('#bq').onkeydown = e => { if (e.key === 'Enter') cherche(); };
  if ($('#bqadd')) $('#bqadd').onclick = () => { lit(); S.nb = { numero: q, capacite: '', cellules: sDr ? sDr + 'S' : '6S', a_moi: true, proprietaire: '', drones: B.drone_id ? [B.drone_id] : [] }; S.batCherche = ''; go('nbat', { retourVers: 'vol' }); };
  $('#ndr').onclick = () => { lit(); go('ndrone', { retourVers: 'vol' }); };
  $('#nba').onclick = () => { lit(); go('nbat', { retourVers: 'vol' }); };
  document.querySelectorAll('[data-ty]').forEach(b => b.onclick = () => { lit(); B.type = b.dataset.ty; sauveBrouillon(); pVol(); });
  document.querySelectorAll('[data-rax]').forEach(b => b.onclick = () => { lit(); const A_ = B.ressenti_axes = B.ressenti_axes || {}, a = b.dataset.rax, n = b.dataset.rn; if (A_[a] === n) delete A_[a]; else A_[a] = n; sauveBrouillon(); pVol(); });
  document.querySelectorAll('[data-rou]').forEach(b => b.onclick = () => { lit(); const L = B.ressenti_ou = B.ressenti_ou || [], o = b.dataset.rou; B.ressenti_ou = L.includes(o) ? L.filter(x => x !== o) : [...L, o]; sauveBrouillon(); pVol(); });
  document.querySelectorAll('[data-rs]').forEach(b => b.onclick = () => { lit(); B.ressenti = B.ressenti.includes(b.dataset.rs) ? B.ressenti.filter(x => x !== b.dataset.rs) : [...B.ressenti, b.dataset.rs]; sauveBrouillon(); pVol(); });

  $('#gps').onclick = () => { lit(); prendrePosition(B); };
  if (B.lat == null && !S.gpsDemande) { S.gpsDemande = 1; prendrePosition(B); }
  $('#ok').onclick = () => { lit();
    if (!B.drone_id) return toast('Choisis le drone');
    if (!B.duree_s) return toast('Indique le temps de vol (minutes et secondes)');
    if (!B.heure_tapee) { const dep = new Date(Date.now() - B.duree_s * 1000 - 60000); B.heure = heureFr(dep); B.date = dateFr(dep); }   // heure de décollage ≈ maintenant − temps de vol (pour retrouver le log blackbox du même vol)
    const d = drone(B.drone_id), b = ((D.listes() || {}).batteries || []).find(x => x.id === B.battery_id);
    const V = D.vols(); V.push(Object.assign({}, B, { drone_nom: d.nom || '', batterie: b ? batNom(b) : '', cree: new Date().toISOString(), envoye: false })); LS.set('vols', V);
    if (b && b.id) changerCharge(b, 'dechargee', true);   // après le vol, le pack est déchargé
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
// version 34 : nom du pack en gras + numéro bien visible (pastille foncée), comme dans le Hangar
const batNomSans = b => { const nm = [b.marque, b.modele].filter(Boolean).join(' ').replace(/\s*\b\d+\s*S\b/gi, '').replace(/\s*\b\d{3,5}\s*mAh\b/gi, '').replace(/\s*\b\d+(?:[.,]\d+)?\s*V\b/gi, '').replace(/\s{2,}/g, ' ').trim();
  return [nm, b.capacite ? `${b.capacite} mAh` : 'capacité ?', b.cellules || ''].filter(Boolean).join(' · '); };
const batTitre = (b, grand) => `<span class="nomb"${grand ? ' style="font-size:19px"' : ''}>${esc(batNomSans(b))}</span>${b.numero ? `<span class="numb">n° ${esc(b.numero)}</span>` : ''}`;
const batNom = b => {   // « Tattu R-Line · 1400 mAh · 6S · n° 53 » (pas deux fois « 6S », capacité toujours affichée)
  const nm = [b.marque, b.modele].filter(Boolean).join(' ').replace(/\s*\b\d+\s*S\b/gi, '').replace(/\s*\b\d{3,5}\s*mAh\b/gi, '').replace(/\s*\b\d+(?:[.,]\d+)?\s*V\b/gi, '').replace(/\s{2,}/g, ' ').trim();
  return [nm, b.capacite ? `${b.capacite} mAh` : 'capacité ?', b.cellules || '', b.numero ? `n° ${b.numero}` : ''].filter(Boolean).join(' · ');
};
const avatar = (x, emoji) => x && x.photo ? `<img src="${x.photo}" alt="" style="width:26px;height:26px;border-radius:50%;object-fit:cover;vertical-align:middle;margin:-4px 6px -4px -6px">` : `<span style="display:inline-block;width:26px;height:26px;line-height:26px;text-align:center;border-radius:50%;background:#EEF0F3;margin:-4px 6px -4px -6px">${emoji}</span>`;
async function photoReduite(file) {   // photo prise avec l'iPhone -> JPEG 1600 px (assez pour que l'IA lise l'etiquette)
  const img = await createImageBitmap(file); const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return { grande: c.toDataURL('image/jpeg', 0.88), mini: (() => { const m = document.createElement('canvas'), t = 192, sd = Math.min(c.width, c.height); m.width = m.height = t;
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
  const T = S.nd = S.nd || { nom: '', a_moi: true, client: false, proprietaire: '', categorie: '5"', rencontre: '', note: '' };
  $('#main').innerHTML = `${champPhoto(T, 'Photo du drone (sert d’icône)')}<div class="lbl">Nom</div><input id="nm" placeholder="ex. Nazgul 5 de Karim" value="${esc(T.nom)}">
    <div class="lbl">À qui ?</div><div class="chips"><button class="chip ${T.a_moi ? 'on' : ''}" data-am="1">À moi</button><button class="chip ${!T.a_moi && !T.client ? 'on' : ''}" data-am="0">Un ami</button><button class="chip ${T.client ? 'on' : ''}" data-am="c">Un client</button></div>
    ${T.a_moi ? '' : `<div class="lbl">Propriétaire</div><input id="pr" placeholder="${T.client ? 'Nom du client' : 'Prénom de ton ami'}" value="${esc(T.proprietaire)}">
      <div class="lbl">Rencontré où</div><div class="row"><input id="rc" placeholder="spot ou lieu" value="${esc(T.rencontre)}"><button class="chip" id="rcg" style="white-space:nowrap">📍 Ici</button></div>`}
    <div class="lbl">Catégorie</div><div class="chips">${CATS.map(c => `<button class="chip ${T.categorie === c ? 'on' : ''}" data-ca="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div class="lbl">Note (facultatif)</div><textarea id="nt" placeholder="ex. DJI O4, 6S, hélices 5.1">${esc(T.note)}</textarea>
    <div class="m" style="margin-top:10px">${T.a_moi ? 'Il entrera dans ta flotte au prochain envoi au Hangar.' : 'Il ira dans « Drones des autres » : hors de ta flotte et de ton carnet.'}</div>
    <button class="bt" id="ok">Ajouter</button>`;
  const lit = () => { T.nom = $('#nm').value.trim(); if ($('#pr')) T.proprietaire = $('#pr').value.trim(); if ($('#rc')) T.rencontre = $('#rc').value.trim(); T.note = $('#nt').value.trim(); };
  document.querySelectorAll('[data-am]').forEach(b => b.onclick = () => { lit(); T.a_moi = b.dataset.am === '1'; T.client = b.dataset.am === 'c'; pNouveauDrone(); });
  if ($('#rcg')) $('#rcg').onclick = () => { lit(); ouLocaliser(p => { const sp = spotProche(p.lat, p.lon); T.rencontre = sp ? sp.nom : `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`; pNouveauDrone(); }); };
  document.querySelectorAll('[data-ca]').forEach(b => b.onclick = () => { lit(); T.categorie = b.dataset.ca; pNouveauDrone(); });
  lierPhoto(T, () => { lit(); pNouveauDrone(); }, false);
  $('#ok').onclick = () => { lit(); if (!T.nom) return toast('Donne un nom au drone');
    if ((D.listes() || { drones: [] }).drones.some(d => d.nom.toLowerCase() === T.nom.toLowerCase())) return toast('Ce drone existe déjà');
    const N = D.nouv(), d = { id: 'n_' + uid(), nom: T.nom, categorie: T.categorie, externe: !T.a_moi, client: !!T.client, rencontre: T.a_moi ? '' : T.rencontre, note: T.note, proprietaire: T.a_moi ? '' : T.proprietaire, nouveau: true, envoye: false, photo: T.mini || null, photo_cles: (T.photos || []).map(x => x.cle) };
    N.drones.push(d); LS.set('nouveaux', N); S.nd = null;
    if (S.retourVers === 'vol' && S.brouillon) { S.brouillon.drone_id = d.id; S.brouillon.battery_id = null; sauveBrouillon(); }
    toast(`${d.nom} ajouté`); go(S.retourVers || 'vol'); };
}
function pNouvelleBatterie() {
  const L = D.listes() || { drones: [] }, B0 = S.brouillon || {};
  const T = S.nb = S.nb || { numero: '', capacite: '', cellules: '', a_moi: true, proprietaire: '', drones: B0.drone_id ? [B0.drone_id] : [] };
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

// ---------- 2.40 : mes drones, fiche drone, mes spots, réglages caméra
function ouLocaliser(ok) {
  if (!navigator.geolocation) return toast('Localisation indisponible sur ce téléphone');
  toast('Recherche de la position…');
  navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lon: p.coords.longitude, precision: p.coords.accuracy }),
    err => toast('Position impossible : autorise la localisation (Réglages → Confidentialité → Service de localisation)'), { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
}
// version 33 : onglet « Terrain » de chaque drone (à faire avant de partir + à tester en vol), envoyé par le Hangar
const terrainCoche = (did, id) => (D.nouv().terrain || []).some(x => x.drone_id === did && x.item === id);
const terrainDe = d => (d && d.terrain || []).filter(x => !terrainCoche(d.id, x.id));
const badgeTerrain = d => { const n = terrainDe(d).length; return n ? ` <span class="pill p-w">🎯 ${n}</span>` : ''; };
function vueTerrain(d) {
  const T = d.terrain || [], av = T.filter(x => x.quand !== 'vol'), vo = T.filter(x => x.quand === 'vol');
  const TY = x => { const t = `${x.titre || ''} ${x.chemin || ''}`;   // version 49 (Amir) : une carte par tâche, bord de couleur selon le type, explication repliée
    if (/batter|IR|pack|chargeur|cellule/i.test(t) && x.categorie !== 'Betaflight') return ['🔋', 'Batterie', '#E8890C'];
    return ({ 'Betaflight': ['⚙', 'Réglage', '#1C7ED6'], 'Radio': ['📻', 'Radio', '#7C3AED'], 'Mécanique': ['🔧', 'Mécanique', '#8A4B0B'], 'Prochain vol': ['🛫', 'Vol test', '#2F9E44'], 'Contrôle': ['🔍', 'Contrôle', '#5F6472'] })[x.categorie] || ['•', x.categorie || 'À faire', '#98A2B3']; };
  const SRC = s_ => /claude/i.test(s_ || '') ? '✦ Claude' : /moi/i.test(s_ || '') ? '👤 ajouté par toi' : s_ ? '🖥 ' + s_ : '';
  const it = x => { const ok = terrainCoche(d.id, x.id), ty = TY(x);
    return `<div class="cd" data-tf="${esc(x.id)}" style="cursor:pointer;border-left:5px solid ${ty[2]};${ok ? 'opacity:.55;' : ''}">
      <div class="row" style="gap:10px;align-items:flex-start"><span style="font-size:22px;line-height:1">${ok ? '☑' : '☐'}</span><div style="flex:1"><div style="font-size:16.5px;font-weight:700;line-height:1.3;${ok ? 'text-decoration:line-through' : ''}">${esc(x.titre)}</div>
      ${x.pourquoi ? `<details class="exd" style="margin-top:3px"><summary style="color:#1C6FB8;font-weight:600;font-size:13.5px">▸ Explication</summary><div style="font-size:14px;margin-top:3px"><b>Pourquoi :</b> ${esc(x.pourquoi)}</div></details>` : ''}
      ${x.chemin ? `<div class="m" style="color:#C2410C;margin-top:3px">➜ ${esc(x.chemin)}</div>` : ''}<div class="m" style="margin-top:3px">${ty[0]} ${esc(ty[1])}${SRC(x.source) ? ' · ' + esc(SRC(x.source)) : ''}${ok ? ' · fait ⏳ part au prochain envoi' : ''}</div></div></div></div>`; };
  return `${!T.length ? '<div class="cd"><b>Rien à faire ni à tester pour ce drone.</b><div class="m">La liste vient de « À faire » du Hangar et de ta dernière blackbox (mets tes listes à jour après un import).</div></div>' : ''}
    ${av.length ? `<div class="lbl">🔧 Avant de partir (${av.filter(x => !terrainCoche(d.id, x.id)).length})</div>${av.map(it).join('')}` : ''}
    ${vo.length ? `<div class="lbl">🎯 À tester en vol (${vo.filter(x => !terrainCoche(d.id, x.id)).length})</div>${vo.map(it).join('')}` : ''}
    ${T.length ? '<div class="m" style="margin:8px 2px">Touche une ligne pour la cocher (re-touche pour annuler). Au prochain envoi, le Hangar la passe en « Fait ».</div>' : ''}`;
}
function lierTerrain(d, refaire) {
  document.querySelectorAll('[data-tf]').forEach(c => c.onclick = e => { if (e.target.closest('details')) return;
    const id = c.dataset.tf, x = (d.terrain || []).find(y => String(y.id) === id); if (!x) return;
    const N = D.nouv(); N.terrain = N.terrain || [];
    const k = N.terrain.findIndex(y => y.drone_id === d.id && y.item === id);
    if (k >= 0) { if (N.terrain[k].envoye) { toast('Déjà envoyé au Hangar'); return; } N.terrain.splice(k, 1); toast('Annulé'); }
    else { N.terrain.push({ uid: 'tf_' + uid(), drone_id: d.id, item: id, titre: x.titre, date_iso: new Date().toISOString(), envoye: false }); toast('Fait ✓'); }
    LS.set('nouveaux', N); refaire(); });
}
const rappelTerrain = did => { const d = did ? drone(did) : null, n = d ? terrainDe(d).filter(x => x.quand === 'vol').length : 0;
  return n ? `<div class="cd" id="rapt" style="background:#FFF4E5;border-color:#F5D9B8;cursor:pointer">🎯 <b>${n} test${n > 1 ? 's' : ''} prévu${n > 1 ? 's' : ''} pour ce drone</b> <span class="m">voir ›</span></div>` : ''; };

function pMesDrones() {
  const L = D.listes() || { drones: [] }, moi = L.drones.filter(d => !d.externe), autres = L.drones.filter(d => d.externe);
  const ligne = d => `<div class="cd vol" data-fi="${d.id}" style="cursor:pointer"><div class="row" style="gap:10px">${avatar(d, '🚁').replace('margin:-4px 6px -4px -6px', 'margin:0').replace(/26px/g, '44px')}
    <div><b>${esc(d.nom)}</b>${badgeTerrain(d)}${d.nouveau ? ' <span class="pill p-w">⏳ pas encore envoyé</span>' : ''}<div class="m">${d.externe ? esc((d.client ? 'client' : 'ami') + (d.proprietaire ? ' · ' + d.proprietaire : '')) : esc([d.categorie, hTxt(d.temps)].filter(Boolean).join(' · '))}</div></div></div><span class="m">›</span></div>`;
  $('#main').innerHTML = `${moi.map(ligne).join('') || '<div class="m">Charge tes listes (accueil → Mettre à jour mes listes).</div>'}
    ${autres.length ? `<div class="lbl">Drones des autres (amis, clients)</div>${autres.map(ligne).join('')}` : ''}
    <button class="bt" id="adr">+ Ajouter un drone</button>`;
  document.querySelectorAll('[data-fi]').forEach(c => c.onclick = () => go('fiche', { ficheId: idDe(c.dataset.fi) }));
  $('#adr').onclick = () => go('ndrone', { retourVers: 'mesdrones', nd: null });
}
// ---------- version 57 : rates de chaque drone (valeurs, courbe, historique), envoyés par le Hangar 3.32
function courbeRates(R, i, w, h) {   // 3.32 : vitesse de rotation selon la position du manche
  const C = R.axes[i].courbe || []; if (C.length < 2) return '<div class="m">Courbe pas calculée pour ce type de rates.</div>';
  const mx = Math.max(200, Math.ceil(Math.max(...C) / 200) * 200), X = k => 46 + k / (C.length - 1) * (w - 70), Y = y => h - 26 - y / mx * (h - 40), pas = mx > 1000 ? 400 : 200; let s = '';
  for (let y = 0; y <= mx; y += pas) s += `<path d="M46 ${Y(y)}H${w - 24}" stroke="#E3E6EA"/><text x="40" y="${Y(y) + 4}" text-anchor="end" font-size="12" fill="#5B6472">${y}</text>`;
  for (const p of [0, 50, 100]) s += `<text x="${X(p / 100 * (C.length - 1))}" y="${h - 6}" text-anchor="middle" font-size="12" fill="#5B6472">${p} %</text>`;
  return `<svg viewBox="0 0 ${w} ${h}" style="display:block;width:100%" role="img" aria-label="Courbe ${esc(R.axes[i].nom)} : ${R.axes[i].max} °/s manche à fond">${s}<path d="${C.map((y, k) => (k ? 'L' : 'M') + X(k).toFixed(1) + ' ' + Y(y).toFixed(1)).join('')}" fill="none" stroke="#E8590C" stroke-width="3.5" stroke-linejoin="round"/></svg><div class="m" style="font-size:12px;text-align:center">Position du manche → vitesse en °/s</div>`;
}
function histRates(L) {
  return L.map(h => `<div style="border-left:4px solid ${h.profil ? '#C9CED6' : '#E8590C'};padding:2px 0 2px 12px;margin:10px 0"><b>${esc(h.date)}</b> <span class="m">${esc(h.quand)}</span>${h.profil ? '<div class="m">Changement de Rate Profile probable, pas un réglage modifié</div>' : ''}
    ${h.ch.map(c => `<div${c.eff ? ' class="m"' : ''} style="font-size:14px">${c.eff ? '→ ' : ''}${esc(c.n)} : ${esc(c.a)} → <b style="color:#B4470A">${esc(c.b)}</b></div>`).join('')}</div>`).join('');
}
function vueRates(d) {
  const D_ = d.rates; if (!D_) return `<div class="cd"><b>Pas encore de rates pour ce drone</b><div class="m" style="margin-top:6px">${'rates' in d ? 'Branche-le au PC (Hangar → USB → Tout faire) ou importe un vol, puis mets tes listes à jour.' : 'Ouvre le Hangar 3.32 sur le PC, puis ici : Plus → Mettre à jour mes listes.'}</div></div>`;
  const R = D_.actuel, H = D_.hist || [], ax = S.axeR || 0, nb = D_.nb_hist || H.length;
  const cases = L => `<div style="display:grid;grid-template-columns:repeat(${L.length},minmax(0,1fr));gap:6px;margin-top:8px">${L.map(([n, v]) => `<div style="background:#F1F3F5;border-radius:10px;padding:8px"><div class="m" style="font-size:12px">${esc(n)}</div><b style="font-size:18px">${esc(v)}</b></div>`).join('')}</div>`;
  return `<div class="m" style="margin-bottom:8px">${R.profil ? `Rate Profile ${R.profil} · ` : ''}${esc(R.type)} · lu : ${esc(R.source)} du ${esc(R.date)}</div>
    <div class="cd"><div class="chips">${R.axes.map((a, i) => `<button class="chip ${i === ax ? 'on' : ''}" data-rtx="${i}">${a.nom}</button>`).join('')}</div>${courbeRates(R, ax, 330, 190)}</div>
    ${R.axes.map(a => `<div class="cd"><div class="row"><b style="font-size:17px">${a.nom}</b><span class="m">${a.max == null ? '' : 'à fond ' + a.max + ' °/s'}</span></div>${cases(a.v.map((v, j) => [R.noms[j].replace(' Sensitivity', ''), v]))}</div>`).join('')}
    <div class="cd"><b style="font-size:17px">Gaz</b>${cases([['Throttle MID', R.mid], ['Throttle EXPO', R.expo]])}</div>
    <div class="cd"><b>Historique des changements (${nb})</b>${H.length ? histRates(H.slice(0, 3)) : `<div class="m">Aucun changement vu depuis le ${esc(D_.debut)}.</div>`}
      ${H.length > 3 ? `<details><summary style="padding:10px 0">Changements plus anciens (${H.length - 3})</summary>${histRates(H.slice(3))}</details>` : ''}</div>
    <div class="m">Pour les changer : Betaflight → PID Tuning → Rateprofile Settings.</div>`;
}
function pFicheDrone() {
  const d = drone(S.ficheId); if (!d.nom) return go('mesdrones');
  const N = D.nouv(), att = N.photos_drones.filter(x => x.drone_id === d.id && !x.envoye).slice(-1)[0];
  const ph = att ? att.mini : d.photo, cams = camerasTout().filter(c => (c.drones || []).includes(d.nom));
  const champ = (t, v) => v ? `<div class="m">${t}</div><div style="margin-bottom:6px">${esc(v)}</div>` : '';
  const nT = terrainDe(d).length; if (S.ongletF == null || S.ongletFid !== d.id) { S.ongletF = nT && !d.externe ? 'terrain' : 'infos'; S.ongletFid = d.id; }
  const aR = d.rates || (!d.externe && !/DJI/i.test(d.fc || '')); if (S.ongletF === 'rates' && !aR) S.ongletF = 'infos';
  const onglets = d.externe && !aR ? '' : `<div class="row" style="margin:0 0 10px;border:1px solid #C9CED6;border-radius:12px;overflow:hidden">
    <button class="ong" data-og="infos" style="flex:1;padding:10px 0;border:0;${S.ongletF === 'infos' ? 'background:#E8590C;color:#fff;font-weight:700' : 'background:#fff'}">Infos</button>
    ${aR ? `<button class="ong" data-og="rates" style="flex:1;padding:10px 0;border:0;${S.ongletF === 'rates' ? 'background:#E8590C;color:#fff;font-weight:700' : 'background:#fff'}">Rates</button>` : ''}
    ${d.externe ? '' : `<button class="ong" data-og="terrain" style="flex:1.4;padding:10px 0;border:0;${S.ongletF === 'terrain' ? 'background:#E8590C;color:#fff;font-weight:700' : 'background:#fff'}">🎯 Terrain${nT ? ' (' + nT + ')' : ''}</button>`}</div>`;
  if (S.ongletF === 'rates') {
    $('#main').innerHTML = onglets + vueRates(d);
    document.querySelectorAll('[data-og]').forEach(b => b.onclick = () => { S.ongletF = b.dataset.og; pFicheDrone(); });
    document.querySelectorAll('[data-rtx]').forEach(b => b.onclick = () => { S.axeR = +b.dataset.rtx; const y = scrollY; pFicheDrone(); scrollTo(0, y); }); return;
  }
  if (S.ongletF === 'terrain' && !d.externe) {
    $('#main').innerHTML = onglets + vueTerrain(d);
    document.querySelectorAll('[data-og]').forEach(b => b.onclick = () => { S.ongletF = b.dataset.og; pFicheDrone(); });
    lierTerrain(d, pFicheDrone); return;
  }
  $('#main').innerHTML = onglets + `<button class="bt s" id="edit" style="margin:0 0 10px">✎ Modifier ce drone${d.modifie ? ' ⏳' : ''}</button><div class="cd" style="text-align:center">${ph ? `<img src="${ph}" data-g="${att ? att.cle : (d.photo_cles || [])[0] || 'g_d_' + d.id}" style="width:100%;max-height:300px;object-fit:cover;border-radius:12px">` : '<div class="m" style="padding:40px 0">Pas encore de photo</div>'}
      ${att ? '<div class="m" style="margin-top:6px">Nouvelle photo ⏳ : partira au prochain envoi au Hangar.</div>' : ''}
      <label class="bt s" style="text-align:center">📷 ${ph ? 'Changer la photo' : 'Ajouter une photo'}<input type="file" id="pho" accept="image/*" style="display:none"></label></div>
    <div class="cd">${champ('Catégorie', d.categorie)}${d.externe ? champ(d.client ? 'Client' : 'Propriétaire', d.proprietaire) + champ('Rencontré', d.rencontre) : ''}${champ('Contrôleur de vol', [d.fc, d.betaflight ? 'Betaflight ' + d.betaflight : ''].filter(Boolean).join(' · '))}
      ${champ('Batterie', [d.cellules, d.packs ? 'packs ' + d.packs : ''].filter(Boolean).join(' · '))}${champ('Vidéo', d.video)}${champ('Caméras', cams.map(c => c.nom).join(', '))}${champ('Radio', d.radio)}${champ('Moteurs', d.moteurs)}${champ('Hélices', d.helices)}${champ('Notes', d.notes || d.note)}
      ${!d.externe ? `<div class="m">${esc(hTxt(d.temps))} · ${d.nb_vols || 0} vols${d.dernier ? ' · dernier ' + esc(d.dernier) : ''}</div>` : ''}
      <div class="m" style="margin-top:8px">Les caractéristiques se modifient dans le Hangar (Mes drones).</div></div>
    ${!d.externe ? '<button class="bt s" id="cam">📷 Réglages caméra pour ce drone</button>' : ''}`;
  $('#pho').onchange = async e => { const f = e.target.files[0]; if (!f) return; const r = await photoReduite(f), k = 'p_' + uid(); await media.put(k, await (await fetch(r.grande)).blob());
    const N2 = D.nouv(); for (const x of N2.photos_drones.filter(x => x.drone_id === d.id && !x.envoye)) await media.del(x.cle);
    N2.photos_drones = N2.photos_drones.filter(x => !(x.drone_id === d.id && !x.envoye)); N2.photos_drones.push({ id: 'pd_' + uid(), drone_id: d.id, cle: k, mini: r.mini, envoye: false });
    if (String(d.id).startsWith('n_')) { const nd = N2.drones.find(x => x.id === d.id); if (nd) { nd.photo = r.mini; nd.photo_cles = [k]; N2.photos_drones.pop(); } }
    LS.set('nouveaux', N2); toast('Photo enregistrée'); pFicheDrone(); };
  if ($('#cam')) $('#cam').onclick = () => go('camera', { camT: null, camDrone: d.id, retourCam: 'fiche' });
  $('#edit').onclick = () => go('editdrone', { ed: null });
  document.querySelectorAll('[data-og]').forEach(b => b.onclick = () => { S.ongletF = b.dataset.og; pFicheDrone(); });
}
// ---------- version 35 : onglet « Zones et autorisations » (statut noté par Amir après avoir regardé la carte ; aucune lecture automatique des sites)
const ZONE = { ok: ['🟢', 'Autorisée', 'p-ok', '#2B8A3E'], cond: ['🟠', 'Avec conditions', 'p-w', '#C2410C'], non: ['🔴', 'Interdite', 'p-b', '#C92A2A'] };
const LIENS_ZONE = { dg: 'https://map.droneguide.be', fly: 'https://fly.skeydrone.tech/fly-app/index.html#/operations', plan: 'https://planner.skeydrone.tech/planner-app/#/operations/uav', notam: 'https://ops.skeyes.be' };
const cleSpot = x => x.id != null ? 's' + x.id : 'u' + (x.uid || x.nom);
const zoneDe = x => {   // le dernier statut : celui noté ici (pas encore revenu du Hangar) ou celui du Hangar
  const majL = majListes(), loc = D.nouv().zones.filter(z => z.cle === cleSpot(x) && (!z.envoye || z.date_iso > majL)).slice(-1)[0];
  if (loc) return { statut: loc.statut, note: loc.note, date: loc.date_iso, local: !loc.envoye, hist: x.zone_hist || [] };
  return x.zone_statut ? { statut: x.zone_statut, note: x.zone_note || '', date: x.zone_date || '', hist: x.zone_hist || [] } : null; };
const joursDepuis = iso => iso ? Math.floor((Date.now() - new Date(iso)) / 864e5) : null;
const pillZone = (z, court) => { if (!z || !ZONE[z.statut]) return '<span class="pill" style="background:#EEF0F3;color:#5F6472">⚪ pas vérifié</span>';
  const v = joursDepuis(z.date) > 30, Z = ZONE[z.statut]; return `<span class="pill ${Z[2]}">${Z[0]}${court ? '' : ' ' + Z[1]}${v ? ' ⏰' : ''}</span>`; };
const distM = (a, lat, lon) => Math.hypot((a.lat - lat) * 111000, (a.lon - lon) * 111000 * Math.cos(lat * Math.PI / 180));
const spotLePlusProche = pos => { if (!pos) return null; let best = null; for (const x of spotsTout()) { if (x.lat == null) continue; const d = distM(x, pos.lat, pos.lon); if (!best || d < best.d) best = { x, d }; } return best && best.d < 5000 ? best : null; };
const boutonsZone = (x, peu, ici) => `<div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:10px">
  <a class="bt" style="margin:0;padding:10px 6px;font-size:14px;text-align:center;text-decoration:none" href="${LIENS_ZONE.dg}" target="_blank" rel="noopener" data-cpz="${!ici && x && x.lat != null ? `${(+x.lat).toFixed(5)}, ${(+x.lon).toFixed(5)}` : ''}">🗺 Carte Droneguide<div style="font-size:11px;font-weight:400;opacity:.85">${ici ? 'ta position sur la carte' : x && x.lat != null ? 'copie les coordonnées' : 'carte des zones'}</div></a>
  ${peu ? '' : `<a class="bt s" style="margin:0;padding:10px 6px;font-size:14px;text-align:center;text-decoration:none" href="${LIENS_ZONE.fly}" target="_blank" rel="noopener">✈️ SkeyDrone Fly<div class="m" style="font-size:11px">le jour du vol</div></a>
  <a class="bt s" style="margin:0;padding:10px 6px;font-size:14px;text-align:center;text-decoration:none" href="${LIENS_ZONE.plan}" target="_blank" rel="noopener">📋 SkeyDrone Planner<div class="m" style="font-size:11px">préparer une opération</div></a>`}
  <a class="bt s" style="margin:0;padding:10px 6px;font-size:14px;text-align:center;text-decoration:none" href="${LIENS_ZONE.notam}" target="_blank" rel="noopener">⚠️ NOTAM<div class="m" style="font-size:11px">zones temporaires</div></a>
  ${peu ? `<a class="bt s" style="margin:0;padding:10px 6px;font-size:14px;text-align:center;text-decoration:none" href="${LIENS_ZONE.fly}" target="_blank" rel="noopener">✈️ SkeyDrone Fly<div class="m" style="font-size:11px">le jour du vol</div></a>` : ''}</div>`;
function lierBoutonsZone() { document.querySelectorAll('[data-cpz]').forEach(a => a.addEventListener('click', () => { const t = a.dataset.cpz; if (!t) return;   // copie pendant le toucher (sinon iOS refuse), le lien s'ouvre quand même
  try { navigator.clipboard.writeText(t).then(() => toast('Coordonnées copiées : colle-les dans « Recherche » de la carte'), () => {}); } catch (e) {} })); }
const posZones = force => { if ((S.zonePos !== undefined && !force) || S.zonePosEnCours) return; S.zonePosEnCours = 1;   // v37 : position fraîche (avec précision) à chaque ouverture de l'onglet
  const fin = p => { S.zonePos = p; S.zonePosEnCours = 0; if (S.page === 'zones' || S.page === 'perdu') rendu(); };
  if (!navigator.geolocation) return fin(null);
  navigator.geolocation.getCurrentPosition(p => fin({ lat: p.coords.latitude, lon: p.coords.longitude, precision: p.coords.accuracy, t: Date.now() }), () => fin(null), { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }); };
function pZones() {
  if (S.page === 'zones' && S.zonesVu !== S.zonesVisite) { S.zonesVu = S.zonesVisite; posZones(true); } else posZones();
  const SP = spotsTout().map(x => ({ x, z: zoneDe(x) })), pr = spotLePlusProche(S.zonePos);
  const ligne = ({ x, z }) => `<div class="vol" data-zs="${esc(cleSpot(x))}" style="cursor:pointer;padding:9px 0;border-top:1px solid var(--line)"><div class="row" style="gap:10px;min-width:0"><span class="dot" style="background:${z && ZONE[z.statut] ? ZONE[z.statut][3] : '#C9CED6'};width:11px;height:11px;border-radius:50%;display:inline-block;flex:none"></span>
    <div style="min-width:0"><b>${esc(x.nom)}</b>${x.nouveau ? ' <span class="pill p-w">⏳</span>' : ''}<div class="m">${z ? `${z.note ? esc(z.note) + ' · ' : ''}vérifié il y a ${joursDepuis(z.date)} j` : (x.nb_vols ? `${x.nb_vols} vol${x.nb_vols > 1 ? 's' : ''}` : 'pas encore de vol')}</div></div></div>${pillZone(z, true)}</div>`;
  const grp = k => SP.filter(o => k === 'aucun' ? !o.z || !ZONE[o.z.statut] : o.z && o.z.statut === k);
  const vieux = SP.filter(o => o.z && ZONE[o.z.statut] && joursDepuis(o.z.date) > 30);
  const liste = L => `<div class="cd" style="padding-top:2px;padding-bottom:2px">${L.map(ligne).join('').replace('border-top:1px solid var(--line)', 'border-top:0')}</div>`;
  $('#main').innerHTML = `${pr ? (({ x }) => { const z = zoneDe(x); return `<div class="cd"><div class="m">Spot le plus proche (${pr.d < 1000 ? Math.round(pr.d) + ' m' : (pr.d / 1000).toFixed(1).replace('.', ',') + ' km'})</div>
      <div class="vol" style="margin-top:3px"><b style="font-size:17px">${esc(x.nom)}</b>${pillZone(z)}</div>${z ? `<div class="m">Vérifié le ${esc(new Date(z.date).toLocaleDateString('fr-BE'))} (il y a ${joursDepuis(z.date)} jours)${z.note ? ' · « ' + esc(z.note) + ' »' : ''}</div>` : '<div class="m">Pas encore vérifié : touche la carte Droneguide puis note ce qu’elle dit.</div>'}
      ${boutonsZone(x, false, true)}<button class="bt s" data-zs="${esc(cleSpot(x))}" style="margin-top:8px">Noter ce que dit la carte ›</button></div>`; })(pr)
    : `<div class="cd"><b>Zones et autorisations</b><div class="m">${S.zonePos === undefined ? 'Recherche de ta position…' : 'Aucun de tes spots à moins de 5 km.'}</div>${boutonsZone(null, false, true)}</div>`}
    <div class="row" style="gap:8px;margin:0 0 10px"><button class="bt s" id="ici" style="flex:1;margin:0;padding:11px 6px;font-size:15px">➕ Faire un spot ici</button><button class="bt s" id="zcopie" style="flex:1;margin:0;padding:8px 6px;font-size:15px">📋 Copier ma position<div class="m" style="font-size:11px;font-family:ui-monospace,Menlo,monospace">${S.zonePos ? `${S.zonePos.lat.toFixed(5)}, ${S.zonePos.lon.toFixed(5)}` : 'position…'}</div></button></div>
    <div class="cd" style="background:#FFF4E5;border-color:#F5C99B"><b>🔎 Retrouver mon drone</b><div class="m">Tape les coordonnées GPS affichées sur ton OSD (DVR ou dernière image des lunettes).</div><button class="bt" id="zperdu" style="margin-top:8px;padding:11px">Retrouver mon drone ›</button></div>
    ${vieux.length ? `<div class="alerte">⏰ ${vieux.map(o => esc(o.x.nom)).join(', ')} : vérifié il y a plus de 30 jours → revérifie sur la carte.</div>` : ''}
    <div class="lbl">Mes spots</div>${grp('ok').length + grp('cond').length ? liste([...grp('ok'), ...grp('cond')]) : '<div class="m" style="margin:0 2px 10px">Aucun spot vérifié pour l’instant.</div>'}
    ${grp('non').length ? `<details class="cd"><summary style="cursor:pointer;font-weight:600">🔴 Interdits (${grp('non').length})</summary>${grp('non').map(ligne).join('')}</details>` : ''}
    ${grp('aucun').length ? `<details class="cd"><summary style="cursor:pointer;font-weight:600">⚪ Pas encore vérifiés (${grp('aucun').length})</summary>${grp('aucun').map(ligne).join('')}</details>` : ''}
    <div class="m" style="margin-top:10px">La carte Droneguide ne montre pas les zones temporaires : regarde aussi les NOTAM le jour du vol. Le statut, c’est toi qui le notes ; l’app ne lit pas la carte.</div>`;
  lierBoutonsZone();
  $('#ici').onclick = () => { const P = S.zonePos; go('nspot', { nsp: P ? { uid: uid(), nom: '', lat: P.lat, lon: P.lon, precision: P.precision, note: '', photos: [] } : null }); };
  $('#zcopie').onclick = () => { const P = S.zonePos; if (!P) { posZones(true); return toast('Position pas encore trouvée : réessaie dans un instant'); }
    const t = `${P.lat.toFixed(5)}, ${P.lon.toFixed(5)}`; try { navigator.clipboard.writeText(t).then(() => toast('Position copiée : ' + t), () => toast(t)); } catch (e) { toast(t); } };
  $('#zperdu').onclick = () => go('perdu');
  if ($('#zref')) $('#zref').onclick = e => { e.preventDefault(); posZones(true); pZones(); };
  if ($('#zspot')) $('#zspot').onclick = () => { const P = S.zonePos; go('nspot', { nsp: { uid: uid(), nom: '', lat: P.lat, lon: P.lon, precision: P.precision, note: '', photos: [] } }); };
  document.querySelectorAll('[data-zs]').forEach(c => c.onclick = () => { const x = spotsTout().find(y => cleSpot(y) === c.dataset.zs); if (!x) return; S.spotObj = x; go('fichespot', { spotNom: x.nom }); });
}
// ---------- v47 : retrouver un drone perdu avec les coordonnées GPS lues sur l'OSD
function lireCoord(t) {   // « 50.73812 4.62744 », « N50.73812 E4.62744 », « 50,73812 ; 4,62744 », 2 lignes, « 50.73812, 4.62744 »
  t = String(t || '').toUpperCase().replace(/(\d),(\d)/g, '$1.$2');
  const R = [...t.matchAll(/([NSEW])?\s*(-?\d{1,3}\.\d+)\s*°?\s*([NSEW](?!\s*-?\d))?/g)].map(m => { let v = parseFloat(m[2]); const l = m[1] || m[3]; if (l === 'S' || l === 'W') v = -Math.abs(v); return { v, l }; });
  if (R.length < 2) return null;
  let a = R[0], b = R[1]; if ((a.l === 'E' || a.l === 'W') && (b.l === 'N' || b.l === 'S')) [a, b] = [b, a];
  if (Math.abs(a.v) > 90 || Math.abs(b.v) > 180) return null;
  return { lat: a.v, lon: b.v }; }
const DIR8 = ['le nord', 'le nord-est', 'l’est', 'le sud-est', 'le sud', 'le sud-ouest', 'l’ouest', 'le nord-ouest'];
function distCap(a, b) {   // distance (m) et cap (°, 0 = nord) de a vers b
  const R = 6371000, r = Math.PI / 180, f1 = a.lat * r, f2 = b.lat * r, df = (b.lat - a.lat) * r, dl = (b.lon - a.lon) * r;
  const h = Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2, d = 2 * R * Math.asin(Math.sqrt(h));
  const cap = (Math.atan2(Math.sin(dl) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl)) / r + 360) % 360;
  return { d, cap }; }
function pPerdu() {
  posZones();
  const T = S.perdu = S.perdu || { drone_id: (LS.get('dernier_choix', {}) || {}).drone_id || null, texte: '' };
  const DR = ((D.listes() || {}).drones || []).filter(d => !d.externe), c = lireCoord(T.texte), P = S.zonePos;
  const H = (D.nouv().perdus || []).slice().reverse().slice(0, 10);
  const res = c && P ? distCap(P, c) : null;
  $('#main').innerHTML = `<div class="cd"><b>Quel drone ?</b><div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px">${DR.map(d => `<button class="chip ${T.drone_id === d.id ? 'on' : ''}" data-pdr="${esc(String(d.id))}">${esc(d.nom)}</button>`).join('')}</div>
      <div style="margin-top:10px"><b>Coordonnées de l’OSD</b></div><textarea id="pco" rows="2" placeholder="ex. 50.73812 4.62744" style="font-family:ui-monospace,Menlo,monospace;margin-top:6px">${esc(T.texte)}</textarea>
      <div class="m" style="margin-top:4px">Tape ou colle comme sur l’OSD : « 50.73812 4.62744 », « N50.73812 E4.62744 », ou sur 2 lignes. Le point et la virgule marchent.</div>
      ${T.texte && !c ? '<div class="alerte">Je ne lis pas ces coordonnées : il faut 2 nombres à virgule (latitude puis longitude).</div>' : ''}</div>
    ${c ? `<div class="cd" style="background:#E8F1FB;border-color:#B9D3EE">${res ? `<div class="row" style="gap:14px;align-items:center"><div style="width:68px;height:68px;border-radius:50%;background:#fff;border:2px solid #1C6FB8;display:flex;align-items:center;justify-content:center;font-size:32px;color:#1C6FB8;flex:none"><span style="display:inline-block;transform:rotate(${Math.round(res.cap)}deg)">↑</span></div>
        <div><div style="font-size:28px;font-weight:700;color:#1C6FB8">${res.d < 1000 ? Math.round(res.d) + ' m' : (res.d / 1000).toFixed(2).replace('.', ',') + ' km'}</div><div>vers <b>${DIR8[Math.round(res.cap / 45) % 8]}</b> de toi (${Math.round(res.cap)}°)</div><div class="m">depuis ta position (± ${Math.round(P.precision || 0)} m) · flèche = direction par rapport au nord</div></div></div>`
        : `<div class="m">${S.zonePosEnCours ? 'Recherche de ta position…' : 'Ta position n’est pas disponible : la distance ne peut pas être calculée, mais l’itinéraire marche.'}</div>`}
      <div class="m" style="margin-top:6px;font-family:ui-monospace,Menlo,monospace">Drone : ${c.lat.toFixed(5)}, ${c.lon.toFixed(5)}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:10px">
        <a class="bt" style="margin:0;padding:10px 6px;font-size:14px;text-align:center;text-decoration:none" href="https://maps.apple.com/?daddr=${c.lat},${c.lon}&dirflg=w" target="_blank" rel="noopener">🧭 Itinéraire Plans<div style="font-size:11px;font-weight:400;opacity:.85">à pied jusqu’au drone</div></a>
        <a class="bt s" style="margin:0;padding:10px 6px;font-size:14px;text-align:center;text-decoration:none" href="https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lon}" target="_blank" rel="noopener">Google Maps<div class="m" style="font-size:11px">vue satellite</div></a>
        <button class="bt s" id="pcp" style="margin:0;padding:10px 6px;font-size:14px">📋 Copier<div class="m" style="font-size:11px">pour un ami</div></button>
        <button class="bt s" id="prc" style="margin:0;padding:10px 6px;font-size:14px">↻ Recalculer<div class="m" style="font-size:11px">en marchant</div></button></div>
      <button class="bt ok" id="pok" style="margin-top:10px">Noter cette position</button></div>` : ''}
    ${H.length ? `<details class="cd"><summary style="cursor:pointer;font-weight:600">Dernières positions notées (${H.length})</summary>${H.map(h => `<div class="vol" style="margin-top:6px"><div><b>${esc(h.drone_nom || '?')}</b> · ${esc(new Date(h.date_iso).toLocaleString('fr-BE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}<div class="m" style="font-family:ui-monospace,Menlo,monospace">${h.lat.toFixed(5)}, ${h.lon.toFixed(5)}${h.envoye ? '' : ' · ⏳'}</div></div><a class="lien" href="#" data-preu="${esc(h.uid)}">Reprendre</a></div>`).join('')}</details>` : ''}`;
  const lit = () => { T.texte = $('#pco').value; };
  $('#pco').oninput = () => { lit(); clearTimeout(S.pT); S.pT = setTimeout(() => { const pos = $('#pco').selectionStart; pPerdu(); const e = $('#pco'); e.focus(); try { e.setSelectionRange(pos, pos); } catch (x) {} }, 700); };
  document.querySelectorAll('[data-pdr]').forEach(b => b.onclick = () => { lit(); T.drone_id = idDe(b.dataset.pdr); pPerdu(); });
  if ($('#pcp')) $('#pcp').onclick = () => { const t = `${c.lat.toFixed(5)}, ${c.lon.toFixed(5)}`; try { navigator.clipboard.writeText(t).then(() => toast('Coordonnées du drone copiées'), () => toast(t)); } catch (e) { toast(t); } };
  if ($('#prc')) $('#prc').onclick = () => { lit(); posZones(true); toast('Position mise à jour…'); };
  if ($('#pok')) $('#pok').onclick = () => { lit(); const N = D.nouv(), d = DR.find(x => x.id === T.drone_id);
    N.perdus.push({ uid: uid(), drone_id: T.drone_id, drone_nom: d ? d.nom : '', lat: c.lat, lon: c.lon, texte: T.texte, date_iso: new Date().toISOString(), envoye: false });
    LS.set('nouveaux', N); toast('Position notée' + (d ? ' pour ' + d.nom : '') + ' : elle partira au Hangar'); pPerdu(); };
  document.querySelectorAll('[data-preu]').forEach(a => a.onclick = e => { e.preventDefault(); const h = (D.nouv().perdus || []).find(x => x.uid === a.dataset.preu); if (h) { T.texte = `${h.lat.toFixed(5)} ${h.lon.toFixed(5)}`; T.drone_id = h.drone_id; pPerdu(); } });
}
function blocZoneSpot(x) {
  const z = zoneDe(x), T = S.zEdit && S.zEdit.cle === cleSpot(x) ? S.zEdit : (S.zEdit = { cle: cleSpot(x), statut: z ? z.statut : '', note: z ? z.note : '' });
  const H = [...(z && z.local ? [{ statut: z.statut, note: z.note, date: z.date }] : []), ...(z ? z.hist || [] : [])];
  return `<div class="lbl">Zones et autorisations</div><div class="cd">${x.lat != null ? `<div class="vol"><span style="font:13px ui-monospace,Menlo,monospace;color:var(--mut)">${(+x.lat).toFixed(5)}, ${(+x.lon).toFixed(5)}</span><a class="lien" href="#" id="zcp">⧉ Copier</a></div>` : ''}
    ${boutonsZone(x)}
    <div class="lbl" style="margin-top:14px">Ce que dit la carte</div><div class="row" style="gap:6px;flex-wrap:wrap">${Object.entries(ZONE).map(([k, Z]) => `<button class="chip ${T.statut === k ? 'on' : ''}" data-zst="${k}">${Z[0]} ${Z[1]}</button>`).join('')}</div>
    <input id="znote" placeholder="ex. CTR Charleroi : demande SkeyDrone, max 45 m" value="${esc(T.note || '')}" style="margin-top:8px">
    ${z ? `<div class="m" style="margin-top:6px">Noté le ${esc(new Date(z.date).toLocaleDateString('fr-BE'))}${joursDepuis(z.date) > 30 ? ' · ⏰ à revérifier' : ''}${z.local ? ' · ⏳ pas encore envoyé au Hangar' : ''}</div>` : ''}
    <button class="bt" id="zok">${z && T.statut === z.statut && (T.note || '') === (z.note || '') ? '✓ Je viens de revérifier' : 'Enregistrer'}</button></div>
    ${H.length ? `<details class="cd"><summary style="cursor:pointer;font-weight:600">Historique des vérifications (${H.length})</summary>${H.map(h => `<div class="m" style="margin-top:6px">${esc(new Date(h.date).toLocaleDateString('fr-BE'))} · ${ZONE[h.statut] ? ZONE[h.statut][0] + ' ' + ZONE[h.statut][1] : esc(h.statut)}${h.note ? ' · ' + esc(h.note) : ''}</div>`).join('')}</details>` : ''}`;
}
function lierZoneSpot(x) {
  lierBoutonsZone();
  if ($('#zcp')) $('#zcp').onclick = e => { e.preventDefault(); try { navigator.clipboard.writeText(`${(+x.lat).toFixed(5)}, ${(+x.lon).toFixed(5)}`).then(() => toast('Coordonnées copiées'), () => {}); } catch (er) {} };
  document.querySelectorAll('[data-zst]').forEach(b => b.onclick = () => { S.zEdit.note = $('#znote').value.trim(); S.zEdit.statut = b.dataset.zst; pFicheSpot(); });
  $('#zok').onclick = () => { const T = S.zEdit; T.note = $('#znote').value.trim(); if (!ZONE[T.statut]) return toast('Choisis d’abord ce que dit la carte : 🟢, 🟠 ou 🔴');
    const N = D.nouv(); N.zones.push({ uid: uid(), cle: cleSpot(x), spot_id: x.id != null ? x.id : null, spot_uid: x.uid || null, nom: x.nom, statut: T.statut, note: T.note, date_iso: new Date().toISOString(), envoye: false });
    LS.set('nouveaux', N); toast(`${x.nom} : ${ZONE[T.statut][1].toLowerCase()} (noté)`); pFicheSpot(); };
}
function pSpots() {
  const SP = spotsTout();
  $('#main').innerHTML = `<button class="bt" id="ici">📍 Ajouter ce spot ici</button>
    <div class="lbl">Mes spots (${SP.length})</div>${SP.map((x, i) => `<div class="cd vol" data-sp="${i}" style="cursor:pointer"><div class="row" style="gap:10px">${x.photo ? `<img src="${x.photo}" style="width:44px;height:44px;border-radius:10px;object-fit:cover">` : '<span style="width:44px;height:44px;border-radius:10px;background:#EEF0F3;display:inline-flex;align-items:center;justify-content:center">📍</span>'}
      <div><b>${esc(x.nom)}</b>${x.nouveau ? ' <span class="pill p-w">⏳</span>' : ''}<div class="m">${x.nb_vols ? `${x.nb_vols} vol${x.nb_vols > 1 ? 's' : ''}${x.dernier ? ' · dernier ' + esc(x.dernier.slice(0, 5)) : ''}` : 'pas encore de vol'}${(x.reglages || []).length ? ' · 📷 réglages gardés' : ''}</div></div></div><span class="m">›</span></div>`).join('') || '<div class="m">Pas encore de spot.</div>'}`;
  $('#ici').onclick = () => go('nspot', { nsp: null });
  document.querySelectorAll('[data-sp]').forEach(c => c.onclick = () => { const x = SP[+c.dataset.sp]; S.spotObj = x; go('fichespot', { spotNom: x.nom }); });
}
function pNouveauSpot() {
  const T = S.nsp = S.nsp || { uid: uid(), nom: '', lat: null, lon: null, precision: null, note: '', photos: [] };
  $('#main').innerHTML = `<div class="lbl">Position</div><div class="cd" id="pos">${T.lat != null ? `<b>📍 ${T.lat.toFixed(5)}, ${T.lon.toFixed(5)}</b> <span class="m">(± ${Math.round(T.precision || 0)} m)</span>` : '<span class="m">Recherche de la position…</span>'}<button class="chip" id="gps" style="margin-top:8px;display:block">📍 Reprendre la position</button></div>
    <div class="lbl">Nom du spot</div><input id="nm" placeholder="ex. Carrière de Quenast" value="${esc(T.nom)}">
    ${champPhoto(T, 'Photo du spot (facultatif)')}
    <div class="lbl">Note (facultatif)</div><textarea id="nt" placeholder="ex. parking côté nord, pas d’arbres, attention ligne électrique">${esc(T.note)}</textarea>
    <button class="bt" id="ok">Enregistrer le spot</button><div class="m" style="margin-top:8px">Il partira au Hangar au prochain envoi, puis sera proposé dans « Lieu » du carnet.</div>`;
  const lit = () => { T.nom = $('#nm').value.trim(); T.note = $('#nt').value.trim(); };
  const pos = () => ouLocaliser(p => { T.lat = p.lat; T.lon = p.lon; T.precision = p.precision; lit(); pNouveauSpot(); });
  $('#gps').onclick = () => { lit(); pos(); };
  if (T.lat == null && !T.demande) { T.demande = 1; pos(); }
  lierPhoto(T, () => { lit(); pNouveauSpot(); }, false);
  $('#ok').onclick = () => { lit(); if (!T.nom) return toast('Donne un nom au spot'); if (T.lat == null) return toast('Attends la position (ou touche « Reprendre la position »)');
    if (spotsTout().some(x => x.nom.toLowerCase() === T.nom.toLowerCase())) return toast('Ce spot existe déjà');
    const N = D.nouv(); N.spots.push({ uid: T.uid, nom: T.nom, lat: T.lat, lon: T.lon, note: T.note, date: dateFr(new Date()), photo: T.mini || null, photo_cles: (T.photos || []).map(x => x.cle), envoye: false });
    LS.set('nouveaux', N); S.nsp = null; toast(`${T.nom} ajouté`); go('zones'); };
}
function pFicheSpot() {
  const x = S.spotObj; if (!x) return go('spots');
  const loc = D.nouv().reglages.filter(r => r.spot === x.nom), R = [...loc.map(r => Object.assign({ attente: !r.envoye }, r)), ...(x.reglages || [])];
  $('#main').innerHTML = `${x.photo ? `<img src="${x.photo}" data-g="${(x.photo_cles || [])[0] || x.photo_cle || 'g_s_' + x.id}" style="width:100%;max-height:260px;object-fit:cover;border-radius:12px">` : ''}
    <div class="cd">${x.lat != null ? `<div>📍 ${(+x.lat).toFixed(5)}, ${(+x.lon).toFixed(5)}</div>` : ''}<div class="m">${x.nb_vols ? `${x.nb_vols} vol${x.nb_vols > 1 ? 's' : ''}${x.dernier ? ' · dernier ' + esc(x.dernier) : ''}` : 'pas encore de vol'}</div>${x.note ? `<div style="margin-top:6px">${esc(x.note)}</div>` : ''}</div>
    ${blocZoneSpot(x)}
    <button class="bt" id="cam">📷 Réglages caméra sur ce spot</button>
    <div class="lbl">Réglages caméra gardés</div>${R.map(r => `<div class="cd"><b>${esc([r.camera || r.camera_nom, r.drone || r.drone_nom].filter(Boolean).join(' · '))}</b> <span class="m">${esc(r.date || '')}${r.style ? ' · ' + esc(r.style) : ''}${r.attente ? ' · ⏳' : ''}</span><div style="white-space:pre-wrap;margin-top:4px;font-size:14px">${esc(r.texte || '')}</div></div>`).join('') || '<div class="m">Rien encore : demande l’avis de Claude, puis colle sa réponse.</div>'}`;
  $('#cam').onclick = () => go('camera', { camT: { spot: x.nom }, retourCam: 'fichespot' });
  lierZoneSpot(x);
}
// 2.43 : FPV ou Mavic, types de vol propres à chacun, « Autre… » = drone / caméra d'un autre (champs libres)
// version 49 (Amir) : Où (Dehors / Dedans) + Allure (Lent / Moyen / Agressif) + UN style, avec une ligne d'explication
const STYLES_FPV = [['🎬', 'Cinématique', 'plans fluides, paysage, lieu, bâtiment'], ['🚗', 'Suivi d’un sujet', 'voiture, vélo, moto, ski, bateau, personne'], ['🎯', 'Proxy', 'près des obstacles, gaps, arbres, bando'], ['🤸', 'Freestyle', 'flips, rolls, power loops, figures'],
  ['🏡', 'Visite / one-shot', 'immobilier, magasin, intérieur sans coupe'], ['⛰', 'Long range / montagne', 'loin, plongées sur relief'], ['🏁', 'Racing / vitesse', 'course, portes, très rapide'], ['🎉', 'Événement', 'mariage, fête, groupe de personnes']];
const OU_CAM = ['Dehors', 'Dedans'], ALLURES = ['Lent', 'Moyen', 'Agressif'];
const TYPES = { FPV: STYLES_FPV.map(x => x[1]),
  Mavic: ['Plans ciné lents', 'Orbite / suivi (ActiveTrack)', 'Vue du dessus', 'Hyperlapse / timelapse', 'Photo / panorama', 'Vertical réseaux'] };
// version 16 : la lumière est lue par Claude sur la photo ; « But de la vidéo » = choix (plusieurs possibles) + texte libre
const BUTS = { 'Où' : ['Reel Insta / TikTok (9:16)', 'YouTube (16:9)', 'Vidéo pour un client', 'Souvenir / perso'],
  'Style' : ['One shot sans coupe', 'Montage avec musique', 'Ambiance cinéma', 'Action / dynamique'],
  'Couleur' : ['Je monte en Log (étalonnage)', 'Sans montage (couleur directe)'] };
const CONSEILS = { FPV: 'résolution et format, images/s, obturateur, filtre ND, ISO max, profil couleur, EV, balance des blancs fixe, stabilisation (ou OFF + Gyroflow), netteté et bruit, puis 1 ou 2 pièges du spot',
  Mavic: 'mode vidéo (4K 30/60, 4K 100 ralenti, vertical), profil couleur (D-Log M, HLG ou Normal), obturateur et filtre ND, ISO, EV, balance des blancs, mode de vol (Ciné / Normal / Sport), vitesse de la nacelle, mode automatique utile (ActiveTrack, MasterShots, Hyperlapse), réglages photo (RAW, 48 MP, bracketing), puis les pièges (vent, 120 m, contre-jour)' };
const estMavic = d => /mavic|mini\s*\d|dji\s*(mini|air|avata)/i.test(d.nom || '');
// version 27 : plusieurs drones dans une seule demande, position du spot, historique des demandes (avec la photo)
const DEMS = { get: () => LS.get('demandes_cam', []), set: L => LS.set('demandes_cam', L) };
const posRapide = () => new Promise(ok => { if (!navigator.geolocation) return ok(null);
  navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lon: p.coords.longitude }), () => ok(null), { enableHighAccuracy: true, timeout: 8000, maximumAge: 120000 }); });
const camDefaut = d => { if (estMavic(d)) return 'Mini 4 Pro (intégrée)'; const C = camerasTout(); const c = C.find(c => (c.drones || []).includes(d.nom) && !/O3|O4/.test(c.nom)) || C.find(c => (c.drones || []).includes(d.nom)); return c ? c.nom : ''; };
const lienCarte = (lat, lon) => `<div class="row" style="margin-top:6px"><a class="bt s" style="flex:1;padding:9px;font-size:14px;text-align:center;text-decoration:none;margin:0" href="https://maps.apple.com/?q=${lat},${lon}" target="_blank" rel="noopener">Ouvrir dans Plans ↗</a><a class="bt s" style="flex:1;padding:9px;font-size:14px;text-align:center;text-decoration:none;margin:0" href="https://www.google.com/maps?q=${lat},${lon}" target="_blank" rel="noopener">Google Maps ↗</a></div>`;
function pCamera() {
  const L = D.listes() || { drones: [] }, dj = LS.get('dernier_choix', {});
  const T = S.camT = Object.assign({ uid: uid(), drs: (dj.drones || (dj.drone_id ? [dj.drone_id] : [])).slice(), cams: {}, drone_libre: '', cam_libre: '', cam_infos: '', styles: {}, buts: [], but_texte: '', spot: '', photos: [], texte: '' }, S.camT || {});
  if (!T.photos) T.photos = [];
  if (S.camDrone) { T.drs = [S.camDrone]; S.camDrone = null; }   // venu de la fiche d'un drone
  const mes = (L.drones || []).filter(x => !x.externe);
  T.drs = T.drs.filter(id => id === 'autre' || mes.some(x => x.id === id));
  const choisis = T.drs.map(id => id === 'autre' ? { id: 'autre', nom: T.drone_libre || 'Autre drone' } : drone(id));
  for (const d of choisis) if (!T.cams[d.id]) T.cams[d.id] = d.id === 'autre' ? 'autre' : camDefaut(d);
  const aFPV = choisis.some(d => d.id === 'autre' || !estMavic(d)), aMav = choisis.some(d => d.id !== 'autre' && estMavic(d));
  if (aFPV && !TYPES.FPV.includes(T.styles.FPV)) T.styles.FPV = TYPES.FPV[0];
  if (!OU_CAM.includes(T.ou)) T.ou = 'Dehors'; if (!ALLURES.includes(T.allure)) T.allure = 'Lent';
  if (aMav && !TYPES.Mavic.includes(T.styles.Mavic)) T.styles.Mavic = TYPES.Mavic[0];
  const SP = spotsTout(), ch = (k, v, on, lib) => `<button class="chip ${on ? 'on' : ''}" data-${k}="${esc(v)}">${on && k === 'dr' ? '✓ ' : ''}${esc(lib || v)}</button>`, nbD = DEMS.get().length, att = DEMS.get().filter(x => !x.texte).length;
  $('#main').innerHTML = `${nbD ? `<div class="cd vol" id="hist" style="cursor:pointer"><span>🕘 Mes demandes caméra (${nbD})${att ? ` · <span class="pill p-w">${att} réponse${att > 1 ? 's' : ''} à coller</span>` : ''}</span><span class="m">›</span></div>` : ''}
    ${champPhoto(T, 'Photo du spot (Claude règle les caméras d’après elle)')}
    <div class="lbl">Spot</div><div class="row"><input id="sp" placeholder="nom du spot" value="${esc(T.spot)}" list="spl"><button class="chip" id="spg" style="white-space:nowrap">📍 Ici</button></div><datalist id="spl">${SP.map(x => `<option value="${esc(x.nom)}">`).join('')}</datalist>
    ${T.lat != null ? `<div class="m" style="margin-top:4px">📍 ${T.lat.toFixed(5)}, ${T.lon.toFixed(5)}</div>` : '<div class="m" style="margin-top:4px">La position est prise toute seule quand tu demandes à Claude.</div>'}
    <div class="lbl">Drones que tu vas utiliser <span class="m">(touche tous ceux qui vont)</span></div><div class="chips">${mes.map(x => ch('dr', x.id, T.drs.includes(x.id), x.nom)).join('')}${ch('dr', 'autre', T.drs.includes('autre'), 'Autre…')}</div>
    ${T.drs.includes('autre') ? `<input id="drl" placeholder="Nom du drone (ex. Nazgul de Karim)" value="${esc(T.drone_libre)}" style="margin-top:8px">` : ''}
    ${choisis.length ? `<div class="lbl">Caméra de chaque drone</div>${choisis.map(d => { const mav = d.id !== 'autre' && estMavic(d), cams = camerasTout();
      return `<div class="bar" style="border-color:${couleurDr(d.nom)};margin-bottom:8px"><b>${esc(d.nom)}</b>${mav ? '<div class="m">caméra intégrée</div>' : `<div class="chips" style="margin-top:4px">${cams.map(c => `<button class="chip ${T.cams[d.id] === c.nom ? 'on' : ''}" data-cmd="${esc(d.id)}" data-cmv="${esc(c.nom)}" style="padding:5px 10px;font-size:14px">${esc(c.nom)}</button>`).join('')}<button class="chip ${T.cams[d.id] === 'autre' ? 'on' : ''}" data-cmd="${esc(d.id)}" data-cmv="autre" style="padding:5px 10px;font-size:14px">Autre…</button></div>`}</div>`; }).join('')}
      ${Object.values(T.cams).includes('autre') ? `<input id="cml" placeholder="Autre caméra : modèle (ex. Insta360 Go 3S)" value="${esc(T.cam_libre)}"><input id="cmi" placeholder="Ce que tu sais : ND, profil… (facultatif)" value="${esc(T.cam_infos)}" style="margin-top:8px">` : ''}` : ''}
    <div class="lbl">Où</div><div class="seg">${OU_CAM.map(x => `<button class="${T.ou === x ? 'on' : ''}" data-ou="${x}">${x === 'Dehors' ? '🌳' : '🏠'} ${x}</button>`).join('')}</div>
    <div class="lbl">Allure</div><div class="seg">${ALLURES.map(x => `<button class="${T.allure === x ? 'on' : ''}" data-al="${x}">${({ Lent: '🐢', Moyen: '🚶', Agressif: '⚡' })[x]} ${x}</button>`).join('')}</div>
    ${aFPV ? (() => { const b = x => `<button class="sty ${T.styles.FPV === x[1] ? 'on' : ''}" data-sf="${esc(x[1])}"><span class="e">${x[0]}</span><span><b>${esc(x[1])}</b><span class="d">${esc(x[2])}</span></span></button>`, aut = STYLES_FPV.slice(4).some(x => x[1] === T.styles.FPV);
      return `<div class="lbl">Style FPV <span class="m">(un seul)</span></div>${STYLES_FPV.slice(0, 4).map(b).join('')}<details ${aut ? 'open' : ''}><summary class="m" style="margin:4px 0 6px">▸ Autres styles</summary>${STYLES_FPV.slice(4).map(b).join('')}</details>`; })() : ''}
    <div class="cd" style="background:#FFF4EC;border:1px solid #F6C9A8;margin-top:8px;font-size:14px">Ce que Claude lira : <b>${esc([T.ou, T.allure, aFPV ? T.styles.FPV : '', aMav ? T.styles.Mavic : ''].filter(Boolean).join(' · ').toLowerCase())}</b></div>
    ${aMav ? `<div class="lbl">Type de vol Mavic</div><div class="chips">${TYPES.Mavic.map(x => ch('sm', x, T.styles.Mavic === x)).join('')}</div>` : ''}
    <div class="lbl">But de la vidéo <span class="m">(touche tout ce qui va)</span></div>${Object.entries(BUTS).map(([g, L_]) => `<div class="m" style="margin:6px 0 4px">${g}</div><div class="chips">${L_.map(x => ch('bu', x, (T.buts || []).includes(x))).join('')}</div>`).join('')}
    <textarea id="bt" placeholder="Autre chose à dire (facultatif) : ex. ambiance sombre, je veux suivre la voiture, éviter le flou…" style="margin-top:8px">${esc(T.but_texte || '')}</textarea>
    <div class="m" style="margin-top:6px">La lumière (soleil, nuages, contre-jour) : Claude la lit lui-même sur la photo, l’heure (${heureFr(new Date())}) et la position.</div>
    <button class="bt" id="ask">✦ Demander à Claude${choisis.length > 1 ? ` (${choisis.length} drones)` : ''}</button>
    <div class="m" style="margin-top:8px">La fenêtre de partage de l’iPhone s’ouvre : choisis <b>Claude</b> (fais glisser la rangée d’applis, ou « Plus »). La photo part ; la question est copiée : dans Claude, appui long puis <b>Coller</b>. La demande est gardée dans « Mes demandes caméra ».</div>`;
  const lit = () => { T.spot = $('#sp').value.trim(); T.but_texte = $('#bt').value.trim(); if ($('#drl')) T.drone_libre = $('#drl').value.trim(); if ($('#cml')) T.cam_libre = $('#cml').value.trim(); if ($('#cmi')) T.cam_infos = $('#cmi').value.trim(); };
  lierPhoto(T, () => { lit(); pCamera(); }, false);
  if ($('#hist')) $('#hist').onclick = () => { lit(); go('demcams'); };
  $('#spg').onclick = () => { lit(); ouLocaliser(p => { const sp = spotProche(p.lat, p.lon); T.spot = sp ? sp.nom : T.spot; T.lat = p.lat; T.lon = p.lon; pCamera(); }); };
  document.querySelectorAll('[data-dr]').forEach(b => b.onclick = () => { lit(); const id = b.dataset.dr === 'autre' ? 'autre' : idDe(b.dataset.dr); T.drs = T.drs.includes(id) ? T.drs.filter(x => x !== id) : [...T.drs, id]; pCamera(); });
  document.querySelectorAll('[data-cmd]').forEach(b => b.onclick = () => { lit(); const k = b.dataset.cmd === 'autre' ? 'autre' : idDe(b.dataset.cmd); T.cams[k] = b.dataset.cmv; pCamera(); });
  document.querySelectorAll('[data-sf]').forEach(b => b.onclick = () => { lit(); T.styles.FPV = b.dataset.sf; pCamera(); });
  document.querySelectorAll('[data-ou]').forEach(b => b.onclick = () => { lit(); T.ou = b.dataset.ou; pCamera(); });
  document.querySelectorAll('[data-al]').forEach(b => b.onclick = () => { lit(); T.allure = b.dataset.al; pCamera(); });
  document.querySelectorAll('[data-sm]').forEach(b => b.onclick = () => { lit(); T.styles.Mavic = b.dataset.sm; pCamera(); });
  document.querySelectorAll('[data-bu]').forEach(b => b.onclick = () => { lit(); const v = b.dataset.bu, B = T.buts || [];
    const grp = Object.values(BUTS).find(L_ => L_.includes(v)), unique = grp === BUTS['Couleur'];   // Log ou couleur directe : un seul des deux
    T.buts = B.includes(v) ? B.filter(x => x !== v) : [...B.filter(x => !(unique && grp.includes(x))), v]; pCamera(); });
  $('#ask').onclick = async () => { lit();
    if (!choisis.length) return toast('Touche au moins un drone');
    if (T.drs.includes('autre') && !T.drone_libre) return toast('Écris le nom de l’autre drone');
    const sansCam = choisis.find(d => !(d.id !== 'autre' && estMavic(d)) && !T.cams[d.id]); if (sansCam) return toast(`Choisis la caméra du ${sansCam.nom}`);
    if (Object.values(T.cams).includes('autre') && !T.cam_libre) return toast('Écris le modèle de l’autre caméra');
    $('#ask').textContent = 'Position…';
    if (T.lat == null) { const p = await posRapide(); if (p) { T.lat = p.lat; T.lon = p.lon; if (!T.spot) { const sp = spotProche(p.lat, p.lon); if (sp) T.spot = sp.nom; } } }
    const cams = camerasTout(), DR = choisis.map(d => { const mav = d.id !== 'autre' && estMavic(d), cn = mav ? 'Mini 4 Pro (intégrée)' : T.cams[d.id] === 'autre' ? T.cam_libre : T.cams[d.id], c = cams.find(x => x.nom === cn) || {};
      const infos = T.cams[d.id] === 'autre' ? T.cam_infos : [c.formats && 'formats ' + c.formats, c.profil && 'profil ' + c.profil, c.filtres && 'filtres ' + c.filtres].filter(Boolean).join(', ');
      return { id: d.id === 'autre' ? null : d.id, nom: d.nom, genre: mav ? 'Mavic' : 'FPV', camera: cn, cam_autre: T.cams[d.id] === 'autre', autre: d.id === 'autre', infos }; });
    const now = new Date(), pos = T.lat != null ? ` (position ${T.lat.toFixed(5)}, ${T.lon.toFixed(5)})` : '';
    T.question = `Réglages caméra pour un spot${T.spot ? ' : ' + T.spot : ''}${pos}, le ${dateFr(now)} à ${heureFr(now)}. Photo du spot jointe.\n`
      + `Matériel :\n${DR.map(x => `- ${x.nom}${x.autre ? ' (pas à moi)' : ''} : ${x.genre === 'Mavic' ? 'drone stabilisé, caméra intégrée' : 'FPV, caméra ' + x.camera + (x.cam_autre ? ' (pas à moi)' : '')}${x.infos ? ' (' + x.infos + ')' : ''}`).join('\n')}\n`
      + `Où : ${T.ou === 'Dedans' ? 'dedans (intérieur)' : 'dehors (extérieur)'}. Allure : ${T.allure.toLowerCase()}.\n`
      + `${aFPV ? `Style FPV : ${T.styles.FPV.toLowerCase()} (${(STYLES_FPV.find(x => x[1] === T.styles.FPV) || [, , ''])[2]}).\n` : ''}${aMav ? `Type de vol Mavic : ${T.styles.Mavic.toLowerCase()}.\n` : ''}`
      + `${(T.buts || []).length ? 'But de la vidéo : ' + T.buts.join(', ').toLowerCase() + '.\n' : ''}${T.but_texte ? 'Précisions : ' + T.but_texte + '\n' : ''}`
      + `Lis la lumière sur la photo, l'heure et la position (soleil, contre-jour). Fais une partie par drone et caméra, avec : ${[...new Set(DR.map(x => x.genre))].map(g => `${g} → ${CONSEILS[g]}`).join(' ; ')}. Réponds en français simple.`;
    LS.set('dernier_choix', { drones: T.drs.filter(x => x !== 'autre') });
    const dem = { uid: T.uid, iso: now.toISOString(), date: dateFr(now), heure: heureFr(now), spot: T.spot, lat: T.lat ?? null, lon: T.lon ?? null, drones: DR, styles: Object.assign({}, aFPV ? { FPV: T.styles.FPV } : {}, aMav ? { Mavic: T.styles.Mavic } : {}), ou: T.ou, allure: T.allure,
      buts: T.buts || [], but_texte: T.but_texte, question: T.question, photo_cle: T.photos[0] ? T.photos[0].cle : null, mini: T.photos[0] ? T.photos[0].mini : null, texte: '', envoye: false };
    DEMS.set([dem, ...DEMS.get().filter(x => x.uid !== dem.uid)]);   // gardée tout de suite, même sans réponse
    let fichier = null; if (dem.photo_cle) { const bl = await media.get(dem.photo_cle); if (bl) fichier = new File([bl], 'spot.jpg', { type: 'image/jpeg' }); }
    try { await navigator.clipboard.writeText(T.question); } catch (e) {}
    try {
      if (fichier && navigator.canShare && navigator.canShare({ files: [fichier], text: T.question })) await navigator.share({ files: [fichier], text: T.question });
      else if (navigator.share) await navigator.share({ text: T.question });
      else toast('Question copiée : colle-la dans l’app Claude avec la photo');
    } catch (err) { if (err.name !== 'AbortError') toast('Question copiée : colle-la dans l’app Claude avec la photo'); }
    S.camT = null; go('demcam', { demUid: dem.uid }); };
}
function pDemCams() {
  const L = DEMS.get();
  $('#main').innerHTML = (L.length ? L.map(x => `<div class="cd" data-dc="${x.uid}" style="cursor:pointer;display:flex;gap:10px">${x.mini ? `<img src="${x.mini}" style="width:56px;height:56px;border-radius:10px;object-fit:cover;flex:0 0 auto">` : '<span class="av" style="border-radius:10px;width:56px;height:56px">📷</span>'}
      <div style="min-width:0"><b>${esc(x.spot || 'Spot sans nom')}</b><div class="m">${esc(jourLong(x.date))} · ${esc(x.heure)}</div><div style="font-size:14px">${esc(x.drones.map(d => d.nom).join(' · '))}</div>
      ${x.texte ? '<span class="pill p-ok">✓ réponse gardée</span>' : '<span class="pill p-w">⏳ réponse à coller</span>'}</div></div>`).join('')
    : '<div class="m">Pas encore de demande. Plus → Réglages caméra.</div>') + '<button class="bt" id="nd">+ Nouvelle demande</button>';
  document.querySelectorAll('[data-dc]').forEach(c => c.onclick = () => go('demcam', { demUid: c.dataset.dc }));
  $('#nd').onclick = () => go('camera', { camT: null, retourCam: 'demcams' });
}
function pDemCam() {
  const x = DEMS.get().find(y => y.uid === S.demUid); if (!x) return go('demcams');
  $('#main').innerHTML = `<div class="cd"><b style="font-size:18px">${esc(x.spot || 'Spot sans nom')}</b><div class="m">${esc(jourLong(x.date))} · ${esc(x.heure)}${Object.values(x.styles || {}).length ? ' · ' + esc(Object.values(x.styles).join(' + ')) : ''}</div>
      ${x.mini ? `<img src="${x.mini}" data-g="${esc(x.photo_cle || '')}" style="width:100%;max-height:300px;object-fit:cover;border-radius:12px;margin-top:8px">` : ''}
      ${x.lat != null ? `<div class="m" style="margin-top:6px">📍 ${x.lat.toFixed(5)}, ${x.lon.toFixed(5)}</div>${lienCarte(x.lat, x.lon)}` : '<div class="m" style="margin-top:6px">Position pas prise.</div>'}
      <div style="margin-top:8px">${x.drones.map(d => `<div class="bar" style="border-color:${couleurDr(d.nom)}"><b>${esc(d.nom)}</b> · ${esc(d.genre === 'Mavic' ? 'caméra intégrée' : d.camera)}</div>`).join('')}</div>
      ${(x.buts || []).length || x.but_texte ? `<div class="m" style="margin-top:6px">${esc([...(x.buts || []), x.but_texte].filter(Boolean).join(' · '))}</div>` : ''}</div>
    <button class="bt s" id="cpq">⧉ Recopier la question${x.photo_cle ? ' et repartager la photo' : ''}</button>
    <div class="lbl">Réponse de Claude</div><textarea id="rp" style="min-height:200px" placeholder="Colle ici la réponse de Claude (appui long dans Claude → Copier, puis ici → Coller)">${esc(x.texte || '')}</textarea>
    <button class="bt" id="ok">${x.texte ? 'Enregistrer la réponse' : 'Garder la réponse'}</button>
    ${x.envoye ? '<div class="m" style="margin-top:6px">✓ Envoyée au Hangar.</div>' : x.texte ? '<div class="m" style="margin-top:6px">⏳ Partira au Hangar au prochain envoi (rangée sur chaque drone et sur le spot).</div>' : ''}
    <button class="bt s" id="sup" style="color:#C92A2A">Supprimer cette demande</button>`;
  $('#cpq').onclick = async () => { try { await navigator.clipboard.writeText(x.question); } catch (e) {}
    let f = null; if (x.photo_cle) { const bl = await media.get(x.photo_cle); if (bl) f = new File([bl], 'spot.jpg', { type: 'image/jpeg' }); }
    try { if (f && navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], text: x.question }); else toast('Question copiée'); } catch (e) { if (e.name !== 'AbortError') toast('Question copiée'); } };
  $('#ok').onclick = () => { const t = $('#rp').value.trim(); if (!t) return toast('Colle la réponse de Claude');
    DEMS.set(DEMS.get().map(y => y.uid === x.uid ? Object.assign(y, { texte: t, envoye: false }) : y)); toast('Réponse gardée'); pDemCam(); };
  $('#sup').onclick = () => { if ($('#sup').dataset.sur) { if (x.photo_cle) media.del(x.photo_cle); DEMS.set(DEMS.get().filter(y => y.uid !== x.uid)); toast('Demande supprimée'); go('demcams'); }
    else { $('#sup').dataset.sur = '1'; $('#sup').textContent = 'Toucher encore pour supprimer (photo comprise)'; } };
}
function pCameraReponse() { go('demcams'); }   // ancien écran (versions < 27)

// ---------- version 17 : mes batteries (liste, fiche, déclasser sur le terrain)
const bat = id => (((D.listes() || {}).batteries) || []).find(b => b.id === id) || {};
const PILL_B = { service: 'p-ok', surveiller: 'p-w', reforme: 'p-w' };
function pMesBats() {
  const L = ((D.listes() || {}).batteries || []).filter(b => !b.externe);
  const ligne = b => { const e = etatBat(b), c = chargeBat(b), vieux = c.statut === 'chargee' && Date.now() - new Date(c.date) > 3 * 864e5;
    return `<div class="cd vol" data-fb="${b.id}" style="cursor:pointer;${e.groupe === 'reforme' ? 'opacity:.6' : ''}"><div class="row" style="gap:10px;align-items:flex-start">
    <a data-cs="${b.id}" style="padding:6px;margin:-4px 0 0 -6px" aria-label="Changer le statut de charge">${pointCharge(b, 18)}</a>
    ${b.photo ? `<img class="av" src="${b.photo}" alt="">` : ''}<div><div>${batTitre(b)}</div><div class="m">${c.statut ? `${CHG[c.statut][0]} depuis ${depuis(c.date)}` : 'charge ?'} · ${c.cycles} cycle${c.cycles > 1 ? 's' : ''}${c.local ? ' ⏳' : ''}${e.groupe !== 'service' ? ` · <span class="pill ${PILL_B[e.groupe]}">${esc(e.etat)}</span>` : ''}</div>
    ${vieux ? '<div class="m" style="color:#C2410C;font-weight:600">Chargée depuis plus de 3 jours : mets-la en stockage</div>' : ''}</div></div><span class="m">›</span></div>`; };
  const G = g => L.filter(b => etatBat(b).groupe === g);
  // version 27 : rangées par statut de charge (Amir) : chargées d'abord, puis déchargées, stockage, sans statut ; défectueuses à part
  const OK = G('service'), parSt = k => OK.filter(b => (chargeBat(b).statut || '') === k), REF = G('reforme').filter(b => /Réform|gonfl/i.test(etatBat(b).etat || '')), DEF = [...G('surveiller'), ...G('reforme').filter(b => !REF.includes(b))];
  const pli = (txt, col, L_, aide) => L_.length ? `<details style="margin-top:14px"><summary class="lbl" style="cursor:pointer;font-size:15px;color:${col}"><b>${txt}</b> <span class="m">(${L_.length}${aide ? ' · ' + aide : ''}) · touche pour ouvrir</span></summary>${L_.map(ligne).join('')}</details>` : '';
  const titre = (txt, col, n) => `<div class="lbl" style="font-size:15px;color:#1D2330;margin-top:18px"><span class="dot" style="background:${col}"></span><b>${txt}</b> <span class="m">(${n})</span></div>`;
  $('#main').innerHTML = `${[['chargee', 'Chargées'], ['dechargee', 'Déchargées'], ['stockage', 'Stockage']].map(([k, t]) => parSt(k).length ? titre(t, CHG[k][1], parSt(k).length) + parSt(k).map(ligne).join('') : '').join('')}
    ${pli('○ Statut pas encore noté', '#1D2330', parSt(''), '')}
    ${pli('⚠ Défectueuses', '#A32D2D', DEF, 'jamais proposées pour un vol')}
    ${pli('Réformées', '#5F6472', REF, 'gonflées, recyclées')}
    ${L.length ? '' : '<div class="m">Charge tes listes (accueil → Mettre à jour mes listes).</div>'}
    <button class="bt" id="ab">+ Ajouter une batterie</button>`;
  document.querySelectorAll('[data-fb]').forEach(c => c.onclick = () => go('fichebat', { batId: idDe(c.dataset.fb) }));
  document.querySelectorAll('[data-cs]').forEach(a => a.onclick = ev => { ev.stopPropagation(); const b = bat(idDe(a.dataset.cs)), z = a.closest('.cd');
    z.insertAdjacentHTML('afterend', `<div class="cd" id="chz"><div class="m" style="margin-bottom:6px">${esc(batNom(b))}</div><div class="row" style="gap:6px">${Object.entries(CHG).map(([k, [t, c, bg, tx]]) => `<button class="chip" data-ch="${k}" style="flex:1;background:${bg};color:${tx};border:${chargeBat(b).statut === k ? '2px solid ' + c : '1px solid #DDE1E7'}">● ${t}</button>`).join('')}</div></div>`);
    document.querySelectorAll('#chz [data-ch]').forEach(x => x.onclick = () => { const av = chargeBat(b); changerCharge(b, x.dataset.ch); const ap = chargeBat(b); toast(ap.cycles > av.cycles ? `Chargée : cycle ${ap.cycles}` : CHG[x.dataset.ch][0]); pMesBats(); }); });
  $('#ab').onclick = () => go('nbat', { retourVers: 'mesbats', nb: null });
}
function pFicheBat() {
  const b = bat(S.batId); if (!b.id) return go('mesbats');
  const e = etatBat(b), f2 = n => n == null ? '' : Number(n).toFixed(2).replace('.', ',');
  const champ = (t, v) => v ? `<div class="m">${t}</div><div style="margin-bottom:6px">${esc(v)}</div>` : '';
  const hist = D.nouv().etats.filter(x => x.battery_id === b.id);
  const irD = (() => { const x = (b.mesures || [])[0]; const v = ((x || {}).ir || []).map(num).filter(y => !isNaN(y) && y > 0); return v.length ? Math.round(v.reduce((a, y) => a + y, 0) / v.length) : null; })();
  $('#main').innerHTML = `<div class="cd"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px"><div>${batTitre(b, true)}</div><button class="edit-top" id="edit">✎ Modifier${b.modifie ? ' ⏳' : ''}</button></div><div style="margin-top:8px"><span class="pill ${PILL_B[e.groupe]}">${esc(e.etat)}</span>${e.local ? ' <span class="m">⏳ changé sur le téléphone, pas encore envoyé</span>' : ''}</div>
      <div class="row" style="gap:8px;margin-top:10px;text-align:center">
        <div style="flex:1;background:#F4F5F7;border-radius:10px;padding:8px"><b style="font-size:18px">${b.creux != null ? f2(b.creux) + ' V' : '—'}</b><div class="m">dernier creux / cellule</div></div>
        <div style="flex:1;background:#F4F5F7;border-radius:10px;padding:8px"><b style="font-size:18px">${irD != null ? irD + ' mΩ' : '—'}</b><div class="m">IR (dernière mesure)</div></div>
        <div style="flex:1;background:#F4F5F7;border-radius:10px;padding:8px"><b style="font-size:18px">${b.nb_vols || 0}</b><div class="m">vols</div></div></div></div>
    <details class="cd" id="binfo"><summary style="cursor:pointer"><b>▸ Infos du pack et photo</b></summary>
      <div id="bph" style="margin-top:10px;cursor:pointer">${b.photo ? `<img src="${b.photo}" data-g="${(b.photo_cles || [])[0] || 'g_b_' + b.id}" style="width:100%;max-height:300px;object-fit:cover;border-radius:12px"><div class="m" style="text-align:center">Touche la photo pour la changer</div>` : '<div style="border:1px dashed #C9CED6;border-radius:12px;padding:18px;text-align:center;color:#5F6472">📷 Ajouter une photo de l’étiquette</div>'}</div>
      <div class="row" style="margin-top:10px"><button class="bt s" id="dup" style="margin:0">⧉ Dupliquer</button></div>
      <div style="margin-top:10px">${champ('Marque et modèle', [b.marque, b.modele].filter(Boolean).join(' '))}${champ('Capacité', b.capacite ? b.capacite + ' mAh' : 'à remplir')}${champ('Cellules', [b.cellules, b.chimie].filter(Boolean).join(' · '))}
      ${champ('Décharge', b.decharge_c)}${champ('Prise', b.prise)}${champ('Achetée le', b.date_achat)}${champ('Drones', (b.drones_noms || []).join(', '))}
      ${champ('Vols', b.nb_vols ? `${b.nb_vols} vol${b.nb_vols > 1 ? 's' : ''}${b.dernier ? ' · dernier ' + b.dernier : ''}${b.creux != null ? ' · creux ' + f2(b.creux) + ' V/cellule' : ''}` : 'pas encore de vol')}
      ${b.notes ? `<div class="m">Notes</div><div style="white-space:pre-wrap;font-size:14px">${esc(b.notes)}</div>` : ''}
      ${hist.length ? `<div class="m">Sur le téléphone</div>${hist.map(x => `<div style="font-size:14px">${esc(x.date)} · ${esc(x.etat)}${(x.raisons || []).length ? ' : ' + esc(x.raisons.join(', ')) : ''}${x.note ? ' · ' + esc(x.note) : ''}${x.envoye ? '' : ' ⏳'}</div>`).join('')}` : ''}</div>
      ${e.groupe === 'service' ? '<button class="bt" id="decl" style="background:#C92A2A">⚠ Elle n’est plus bonne…</button>' : '<button class="bt s" id="decl">⚠ Changer l’état…</button><button class="bt ok" id="remet">✓ Remettre en service</button>'}</details>
    ${(() => { const c = chargeBat(b), H = [...D.nouv().charges.filter(x => x.battery_id === b.id && (!x.envoye || x.date_iso > majListes())).map(x => Object.assign({ ici: !x.envoye }, x)), ...(b.charges || [])].sort((a, d) => (Date.parse(d.date_iso) || 0) - (Date.parse(a.date_iso) || 0)).slice(0, 6);
      return `<div class="cd"><div class="m">Statut de charge</div><div class="row" style="gap:6px;margin-top:6px">${Object.entries(CHG).map(([k, [t, col, bg, tx]]) => `<button class="chip" data-ch="${k}" style="flex:1;padding:12px 4px;background:${bg};color:${tx};font-weight:600;border:${c.statut === k ? '2px solid ' + col : '1px solid #DDE1E7'}">● ${t}</button>`).join('')}</div>
        <div class="m" style="margin-top:6px">${c.statut ? CHG[c.statut][0] + ' depuis ' + depuis(c.date) : 'Pas encore indiqué'}${c.statut === 'chargee' && Date.now() - new Date(c.date) > 3 * 864e5 ? ' · <b style="color:#C2410C">mets-la en stockage</b>' : ''}</div>
        <div style="margin-top:8px"><b style="font-size:20px">${c.cycles} cycle${c.cycles > 1 ? 's' : ''}</b> <span class="m">(+1 à chaque passage à « Chargée »)</span></div>
        ${H.length ? `<div class="m" style="margin-top:6px">${H.map(x => { const d = new Date(x.date_iso); return `${d.toLocaleDateString('fr-BE')} ${d.toTimeString().slice(0, 5)} · ${CHG[x.statut] ? CHG[x.statut][0].toLowerCase() : x.statut}${x.vol || /vol/.test(x.source || '') ? ' (après vol)' : ''}${x.cycle ? ' (+1 cycle)' : ''}${x.ici ? ' ⏳' : ''}`; }).join('<br>')}</div>` : ''}</div>`; })()}
    <details class="cd" id="bmes" ${S.mesOk === b.id ? 'open' : ''}><summary style="cursor:pointer"><b>▸ Mesures au chargeur</b> <span class="m">${(b.mesures || []).length ? 'dernière le ' + esc(b.mesures[0].date) : 'aucune'}</span></summary>${blocMesures(b)}</details>`;
  lierMesures(b);
  $('#bph').onclick = () => go('editbat', { ed: null });
  $('#decl').onclick = () => go('declasser', { decl: null });
  $('#edit').onclick = () => go('editbat', { ed: null });
  $('#dup').onclick = () => go('dupbat', { dupn: '' });
  document.querySelectorAll('[data-ch]').forEach(x => x.onclick = () => { const av = chargeBat(b); changerCharge(b, x.dataset.ch); const ap = chargeBat(b); toast(ap.cycles > av.cycles ? `Chargée : cycle ${ap.cycles}` : CHG[x.dataset.ch][0]); pFicheBat(); });
  if ($('#remet')) $('#remet').onclick = () => { const N = D.nouv(); N.etats.push({ uid: uid(), battery_id: b.id, etat: 'En service', raisons: [], note: '', date: dateFr(new Date()), date_iso: new Date().toISOString(), envoye: false }); LS.set('nouveaux', N); toast('Remise en service'); pFicheBat(); };
}
const RAISONS = ['Chute de tension', 'Gonflée', 'Chauffe', 'Moins d’autonomie', 'Choc / crash', 'Cellule déséquilibrée'];
// version 25 : mesures au chargeur (IR = résistance interne de chaque cellule, tension au repos, mAh remis par le chargeur)
const nbCell = b => parseInt(String(b.cellules || '').replace(/\D/g, '')) || 0;
const num = v => parseFloat(String(v).replace(',', '.'));
function blocMesures(b) {
  const n = nbCell(b) || 6, MS = [...D.nouv().mesures.filter(x => x.battery_id === b.id && !x.envoye).map(x => Object.assign({ ici: true }, x)), ...(b.mesures || [])].slice(0, 3);
  const champs = (k, ph) => `<div class="row" style="flex-wrap:wrap;gap:6px">${Array.from({ length: n }, (_, i) => `<input data-${k}="${i}" inputmode="decimal" placeholder="C${i + 1}${ph}" style="width:calc(33.3% - 4px);padding:9px 8px">`).join('')}</div>`;
  return `<div class="cd" style="margin-top:12px" id="mesz"><b>Mesures au chargeur</b>${S.mesOk === b.id ? '<div style="margin-top:6px;padding:9px 11px;border-radius:10px;background:#EAF3DE;color:#27500A;border:1px solid #3B6D11"><b>✓ Mesure enregistrée</b> · elle partira au Hangar au prochain envoi (⏳). Le formulaire est vidé pour une prochaine mesure.</div>' : ''}
    ${MS.length ? MS.map(x => { const ir = (x.ir || []).map(num).filter(v => !isNaN(v)), med = ir.length ? [...ir].sort((a, c) => a - c)[Math.floor(ir.length / 2)] : 0;
      return `<div style="font-size:14px;margin-top:6px;border-top:1px solid #EEF0F3;padding-top:6px">${x.ici ? `<a data-msx="${esc(x.uid)}" style="float:right;color:#A32D2D;padding:0 4px;cursor:pointer" title="Retirer cette mesure (pas encore envoyée)">✕</a>` : ''}<b>${esc(x.date)}</b>${x.ici ? ' ⏳' : ''}${ir.length ? ` · IR ${ir.map(v => v > med * 1.5 && v - med > 3 ? `<b style="color:#C92A2A">${String(v).replace('.', ',')}</b>` : String(v).replace('.', ',')).join(' / ')} mΩ` : ''}${x.mah ? ` · ${esc(x.mah)} mAh` : ''}${(x.repos || []).length ? ` · repos ${(x.repos || []).join(' / ')} V` : ''}${x.notes ? `<div class="m">${esc(x.notes)}</div>` : ''}</div>`; }).join('')
      : '<div class="m">Pas encore de mesure.</div>'}
    <div class="lbl">IR de chaque cellule (mΩ)${nbCell(b) ? '' : ' · nombre de cellules inconnu : remplis celles que tu as'}</div>${champs('ir', '')}
    <div class="lbl">Tension au repos de chaque cellule (V) · facultatif</div>${champs('rv', '')}
    <div class="lbl">mAh remis par le chargeur · facultatif</div><input id="mah" inputmode="numeric" placeholder="ex. 1012">
    <div class="lbl">Note · facultatif</div><input id="mno" placeholder="ex. après 3 vols, chargeur ISDT">
    <button class="bt" id="msv">Enregistrer la mesure</button>
    <div class="m" style="margin-top:6px">IR = résistance interne. Une cellule à plus de 1,5 à 2 fois les autres est faible. Écart de tension au repos : moins de 0,02 V = sain, plus de 0,05 V = faible.</div></div>`;
}
function lierMesures(b) {
  const lis = k => [...document.querySelectorAll(`[data-${k}]`)].map(i => i.value.trim()).filter(Boolean);
  $('#msv').onclick = () => { const ir = lis('ir'), rv = lis('rv'), mah = $('#mah').value.trim(), notes = $('#mno').value.trim();
    if (!ir.length && !rv.length && !mah) return toast(S.mesOk === b.id ? 'Ta mesure est déjà enregistrée (voir en haut ✓)' : 'Remplis au moins une valeur');
    const N = D.nouv(), cle = JSON.stringify([ir, rv, mah]);
    if (N.mesures.some(x => x.battery_id === b.id && !x.envoye && x.date === dateFr(new Date()) && JSON.stringify([x.ir, x.repos, x.mah]) === cle)) { S.mesOk = b.id; toast('Cette mesure est déjà enregistrée'); return pFicheBat(); }
    N.mesures.push({ uid: uid(), battery_id: b.id, date: dateFr(new Date()), date_iso: new Date().toISOString(), ir, repos: rv, mah, notes, envoye: false }); LS.set('nouveaux', N);
    const v = ir.map(num).filter(x => !isNaN(x)), med = v.length ? [...v].sort((a, c) => a - c)[Math.floor(v.length / 2)] : 0, fai = v.map((x, i) => x > med * 1.5 && x - med > 3 ? i + 1 : 0).filter(Boolean);
    const r = rv.map(num).filter(x => !isNaN(x)), ec = r.length > 1 ? Math.max(...r) - Math.min(...r) : 0;
    toast(fai.length ? `Mesure gardée · cellule ${fai.join(', ')} : IR bien plus haute que les autres, à surveiller` : ec > 0.05 ? `Mesure gardée · écart au repos ${ec.toFixed(2).replace('.', ',')} V : cellule faible ?` : 'Mesure gardée ⏳ (envoyée au prochain envoi)');
    S.mesOk = b.id; pFicheBat(); setTimeout(() => { const z = $('#mesz'); if (z) z.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 50); };
  document.querySelectorAll('[data-msx]').forEach(a => a.onclick = () => { const N = D.nouv(); N.mesures = N.mesures.filter(x => !(x.uid === a.dataset.msx && !x.envoye)); LS.set('nouveaux', N); S.mesOk = null; toast('Mesure retirée'); pFicheBat(); });
}
function pDeclasser() {
  const b = bat(S.batId); if (!b.id) return go('mesbats');
  const T = S.decl = S.decl || { etat: 'À surveiller', raisons: [], note: '' };
  $('#main').innerHTML = `<div class="cd"><b>${esc(batNom(b))}</b></div>
    <div class="lbl">Nouvel état</div><div class="chips">${['À surveiller', 'Hors vol', 'Réformée'].map(x => `<button class="chip ${T.etat === x ? 'on' : ''}" data-et="${x}">${x}</button>`).join('')}</div>
    <div class="m" style="margin-top:6px">À surveiller = encore proposée pour voler (avec ⚠) · Hors vol / Réformée = plus proposée.</div>
    <div class="lbl">Pourquoi (touche tout ce qui va)</div><div class="chips">${RAISONS.map(x => `<button class="chip ${T.raisons.includes(x) ? 'on' : ''}" data-ra="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    ${T.raisons.includes('Gonflée') ? '<div class="cd" style="background:#FFF4E5;margin-top:8px"><b>Gonflée = réforme.</b> Ne la recharge plus, stocke-la dans un sac ignifugé, puis recyclage (Bebat).</div>' : ''}
    <div class="lbl">Note (facultatif)</div><textarea id="no" placeholder="ex. coupe à 3,3 V après 2 min, cellule 4 à 3,6 V">${esc(T.note)}</textarea>
    <button class="bt" id="ok">Enregistrer</button><div class="m" style="margin-top:8px">Effet tout de suite sur le téléphone ; part au Hangar au prochain envoi (noté avec la date dans les notes du pack).</div>`;
  const lit = () => { T.note = $('#no').value.trim(); };
  document.querySelectorAll('[data-et]').forEach(x => x.onclick = () => { lit(); T.etat = x.dataset.et; pDeclasser(); });
  document.querySelectorAll('[data-ra]').forEach(x => x.onclick = () => { lit(); const r = x.dataset.ra; T.raisons = T.raisons.includes(r) ? T.raisons.filter(y => y !== r) : [...T.raisons, r]; if (r === 'Gonflée' && T.raisons.includes(r)) T.etat = 'Réformée'; pDeclasser(); });
  $('#ok').onclick = () => { lit(); const N = D.nouv(); N.etats.push({ uid: uid(), battery_id: b.id, etat: T.etat, raisons: T.raisons, note: T.note, date: dateFr(new Date()), date_iso: new Date().toISOString(), envoye: false });
    LS.set('nouveaux', N); S.decl = null; toast(`${batNom(b)} : ${T.etat}`); go('fichebat'); };
}

function pEditVol() {
  const v = S.evol; if (!v) return go('mesvols');
  const L = D.listes() || {}, DR = (L.drones || []).filter(d => !d.externe || d.id === v.drone_id), BA = (L.batteries || []).filter(b => !b.reformee || b.id === v.battery_id);
  const T = S.ev = S.ev || { date: v.date || '', heure: v.heure || '', drone_id: v.drone_id || '', battery_id: v.battery_id || '', min: Math.floor((v.duree_s || 0) / 60), sec: Math.round((v.duree_s || 0) % 60), lieu: v.lieu || '', type: v.type || 'Loisir', note: v.note || '' };
  const log = v.source === 'blackbox', opt = (L_, cur, lab) => L_.map(o => `<option value="${o.id}" ${String(o.id) === String(cur) ? 'selected' : ''}>${esc(lab(o))}</option>`).join('');
  const lieux = [...new Set([v.lieu, ...spotsTout().map(x => x.nom)].filter(Boolean))];
  $('#main').innerHTML = `<div class="cd"><b>${esc(v.drone)} · ${esc(v.nom || '')}</b><div class="m">${esc(v.date || '')} ${esc(v.heure || '')}</div></div>
    <div class="row" style="gap:8px"><div style="flex:1"><div class="lbl">Date</div><input id="e_date" value="${esc(T.date)}" placeholder="jj/mm/aaaa"></div><div style="flex:1"><div class="lbl">Heure du décollage</div><input id="e_heure" value="${esc(T.heure)}" placeholder="14:30"></div></div>
    <div class="lbl">Drone</div><select id="e_dr">${opt(DR, T.drone_id, d => d.nom)}</select>
    <div class="lbl">Batterie</div><select id="e_bat"><option value="">— pas notée —</option>${opt(BA, T.battery_id, b => batNom(b))}</select>
    ${log ? `<div class="m" style="margin-top:8px">Durée : ${esc(minS(v.duree_s))} (lue dans le log blackbox, elle ne se change pas)</div>` : `<div class="row" style="gap:8px"><div style="flex:1"><div class="lbl">Minutes</div><input id="e_min" inputmode="numeric" value="${T.min}"></div><div style="flex:1"><div class="lbl">Secondes</div><input id="e_sec" inputmode="numeric" value="${T.sec}"></div></div>`}
    <div class="lbl">Lieu</div><input id="e_lieu" list="e_lieux" value="${esc(T.lieu)}" placeholder="ex. Club Icare"><datalist id="e_lieux">${lieux.map(l => `<option value="${esc(l)}">`).join('')}</datalist>
    <div class="lbl">Type</div><select id="e_type">${['Loisir', 'Vol test', 'Entraînement', 'Pro', 'Tournage', ETAT].concat(T.type && !['Loisir', 'Vol test', 'Entraînement', 'Pro', 'Tournage', ETAT].includes(T.type) ? [T.type] : []).map(t => `<option ${t === T.type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
    <div class="lbl">Note</div><textarea id="e_note">${esc(T.note)}</textarea>
    <button class="bt" id="ok">Enregistrer</button><button class="bt s" id="an">Annuler</button><button class="bt s" id="sup" style="color:#C92A2A;border-color:#F1C0C0">🗑 Supprimer ce vol</button>
    <div class="m" style="margin-top:8px">${v.uid && !v.envoye ? 'Vol pas encore envoyé : changé tout de suite sur le téléphone.' : 'Vol déjà dans le Hangar : la modification part au prochain « Envoyer au Hangar » (⏳).'}</div>`;
  const lit = () => { T.date = $('#e_date').value.trim(); T.heure = $('#e_heure').value.trim(); T.drone_id = $('#e_dr').value; T.battery_id = $('#e_bat').value; if (!log) { T.min = $('#e_min').value; T.sec = $('#e_sec').value; }
    T.lieu = $('#e_lieu').value.trim(); T.type = $('#e_type').value; T.note = $('#e_note').value.trim(); };
  const idv = x => x === '' || x == null ? null : (/^\d+$/.test(String(x)) ? +x : x);
  $('#an').onclick = () => { S.ev = null; go('seance'); };
  $('#ok').onclick = () => { lit();
    if (T.date && !/^\d{2}\/\d{2}\/\d{4}$/.test(T.date)) return toast('Date : jj/mm/aaaa, ex. 04/12/2026');
    if (T.heure && !/^\d{1,2}:\d{2}$/.test(T.heure)) return toast('Heure : hh:mm, ex. 14:30');
    const dur = log ? v.duree_s : (parseInt(T.min) || 0) * 60 + (parseInt(T.sec) || 0);
    const nv = { date: T.date, heure: T.heure, drone_id: idv(T.drone_id), battery_id: idv(T.battery_id), duree_s: dur, lieu: T.lieu, type: T.type, note: T.note };
    const ch = {}; for (const [k, x_] of Object.entries(nv)) if (String(x_ ?? '') !== String(v[k] ?? '')) ch[k] = x_;
    if (!Object.keys(ch).length) { S.ev = null; return go('seance'); }
    if (v.uid) { const V = D.vols(), y = V.find(z => z.uid === v.uid); if (y) { Object.assign(y, ch); if (ch.drone_id) y.drone_nom = drone(ch.drone_id).nom || y.drone_nom; if ('battery_id' in ch) y.batterie = ch.battery_id ? batNom(bat(ch.battery_id)) : ''; LS.set('vols', V); }
      if (v.envoye) { const N = D.nouv(); N.modifs = N.modifs.filter(m => !(m.genre === 'vol' && m.tel_uid === v.uid && !m.envoye)); N.modifs.push({ uid: uid(), genre: 'vol', id: null, tel_uid: v.uid, champs: ch, date_iso: new Date().toISOString(), envoye: false }); LS.set('nouveaux', N); } }   // version 50 : déjà envoyé -> le Hangar le retrouve par son uid
    else { const N = D.nouv(); N.modifs = N.modifs.filter(m => !(m.genre === 'vol' && m.id === v.id && !m.envoye)); N.modifs.push({ uid: uid(), genre: 'vol', id: v.id, champs: ch, date_iso: new Date().toISOString(), envoye: false }); LS.set('nouveaux', N); }
    Object.assign(v, ch); if (ch.drone_id) v.drone = drone(ch.drone_id).nom || v.drone; if ('battery_id' in ch) v.batterie = ch.battery_id ? batNom(bat(ch.battery_id)) : '';
    S.ev = null; toast(v.uid && !v.envoye ? 'Vol modifié' : 'Vol modifié : envoyé au Hangar au prochain envoi'); go('seance'); };
  $('#sup').onclick = () => { if (!confirm('Supprimer ce vol de ton carnet ? (le fichier de log, s’il existe, n’est jamais effacé)')) return;
    if (v.uid) { LS.set('vols', D.vols().filter(z => z.uid !== v.uid));
      if (v.envoye) { const N = D.nouv(); N.modifs.push({ uid: uid(), genre: 'vol', id: null, tel_uid: v.uid, champs: { supprimer: true }, date_iso: new Date().toISOString(), envoye: false }); LS.set('nouveaux', N); } }
    else { const N = D.nouv(); N.modifs = N.modifs.filter(m => !(m.genre === 'vol' && m.id === v.id && !m.envoye)); N.modifs.push({ uid: uid(), genre: 'vol', id: v.id, champs: { supprimer: true }, date_iso: new Date().toISOString(), envoye: false }); LS.set('nouveaux', N); }
    S.seanceObj.vols = S.seanceObj.vols.filter(z => z !== v); S.ev = null; toast(v.uid ? 'Vol supprimé' : 'Suppression envoyée au Hangar au prochain envoi'); go('seance'); };
}
// ---------- version 20 : ✎ Modifier une batterie ou un drone (envoyé au Hangar au prochain envoi)
function enregistrerModif(genre, x, champs) {
  const N = D.nouv(), nouveau = String(x.id).startsWith('n_');
  if (nouveau) { const L = genre === 'batterie' ? N.batteries : N.drones, y = L.find(z => z.id === x.id); if (y) { const pc = champs.photo_cles; delete champs.photo_cles; Object.assign(y, champs); if (pc) y.photo_cles = [...(y.photo_cles || []), ...pc]; } }   // pas encore au Hangar : on corrige directement
  else N.modifs.push({ uid: uid(), genre, id: x.id, champs, date_iso: new Date().toISOString(), envoye: false });
  LS.set('nouveaux', N);
}
function formChamps(T, champs) {
  return champs.map(([k, t, ph, mode]) => `<div class="lbl">${t}</div><input data-k="${k}" ${mode ? `inputmode="${mode}"` : ''} placeholder="${esc(ph || '')}" value="${esc(T[k] ?? '')}">`).join('');
}
function pEditBat() {
  const b = bat(S.batId); if (!b.id) return go('mesbats');
  const L = D.listes() || { drones: [] }, T = S.ed = S.ed || { marque: b.marque || '', modele: b.modele || '', capacite: b.capacite || '', cellules: b.cellules || '', decharge_c: b.decharge_c || '', prise: b.prise || '',
    numero: b.numero || '', date_achat: b.date_achat || '', cycles_avant: '', notes: b.notes || '', drones: (b.drones || []).slice(), photos: [] };
  $('#main').innerHTML = `<div class="cd"><b>${esc(batNom(b))}</b></div>
    ${b.photo ? `<div class="m" style="margin-top:8px">Photo actuelle</div><img src="${b.photo}" style="width:96px;height:96px;object-fit:cover;border-radius:12px">` : ''}
    ${champPhoto(T, b.photo ? 'Nouvelles photos de l’étiquette (facultatif)' : 'Photos de l’étiquette (une ou plusieurs)', true)}
    ${formChamps(T, [['marque', 'Marque', 'ex. Tattu'], ['modele', 'Modèle', 'ex. R-Line V5.0'], ['capacite', 'Capacité (mAh)', 'ex. 1200', 'numeric']])}
    <div class="lbl">Cellules</div><div class="chips">${['1S', '2S', '3S', '4S', '6S'].map(c => `<button class="chip ${T.cellules === c ? 'on' : ''}" data-ce="${c}">${c}</button>`).join('')}</div>
    ${formChamps(T, [['decharge_c', 'Décharge', 'ex. 150C'], ['prise', 'Prise', 'ex. XT60'], ['numero', 'Numéro écrit sur le pack', 'ex. 53'], ['date_achat', 'Date d’achat', 'ex. 12/2023'], ['cycles_avant', 'Cycles d’avant l’app (si tu les connais)', 'ex. 30', 'numeric']])}
    <div class="lbl">Drones avec lesquels tu la fais voler</div><div class="chips">${(L.drones || []).filter(d => !d.externe).map(d => `<button class="chip ${T.drones.includes(d.id) ? 'on' : ''}" data-bd="${d.id}">${esc(d.nom)}</button>`).join('')}</div>
    <div class="lbl">Notes</div><textarea id="nt">${esc(T.notes)}</textarea>
    <button class="bt" id="ok">Enregistrer</button><div class="m" style="margin-top:8px">Effet tout de suite sur le téléphone ; envoyé au Hangar au prochain envoi (⏳).</div>`;
  const lit = () => { document.querySelectorAll('[data-k]').forEach(i => T[i.dataset.k] = i.value.trim()); T.notes = $('#nt').value.trim(); };
  lierPhoto(T, () => { lit(); pEditBat(); }, true);   // version 23 : appareil photo ou photothèque
  document.querySelectorAll('[data-ce]').forEach(x => x.onclick = () => { lit(); T.cellules = x.dataset.ce; pEditBat(); });
  document.querySelectorAll('[data-bd]').forEach(x => x.onclick = () => { lit(); const id = idDe(x.dataset.bd); T.drones = T.drones.includes(id) ? T.drones.filter(y => y !== id) : [...T.drones, id]; pEditBat(); });
  $('#ok').onclick = () => { lit(); if (T.capacite && !/^\d{2,5}$/.test(T.capacite.replace(/\s|mah/gi, ''))) return toast('Capacité : un nombre en mAh, ex. 1200');
    const ch = {}; ['marque', 'modele', 'capacite', 'cellules', 'decharge_c', 'prise', 'numero', 'date_achat', 'notes'].forEach(k => { const v = k === 'capacite' ? T.capacite.replace(/\s|mah/gi, '') : T[k]; if ((b[k] || '') !== v) ch[k] = v; });
    if (T.cycles_avant !== '') { ch.cycles_avant = T.cycles_avant.replace(/\D/g, ''); ch.cycles = (+b.cycles || 0) - (+b.cycles_avant_hangar || 0) + (+ch.cycles_avant || 0); }
    if (JSON.stringify((b.drones || []).slice().sort()) !== JSON.stringify(T.drones.slice().sort())) { ch.drones = T.drones; ch.drones_noms = T.drones.map(i => (drone(i) || {}).nom || ''); }
    if ((T.photos || []).length) { ch.photo = T.photos[0].mini; ch.photo_cles = T.photos.map(x => x.cle); }   // photos envoyées au Hangar (l'IA y lit l'étiquette)
    if (!Object.keys(ch).length) return go('fichebat');
    enregistrerModif('batterie', b, ch); S.ed = null; toast(ch.photo_cles ? 'Batterie modifiée, photos gardées' : 'Batterie modifiée'); go('fichebat'); };
}
// version 24 : dupliquer un pack (plusieurs identiques) : tout est copié sauf cycles, statut, mesures, vols, notes
const numerosDe = t => { const out = []; for (const x of String(t || '').matchAll(/(\d+)\s*[-–à]\s*(\d+)|(\w+)/g)) { if (x[1]) { const a = +x[1], z = +x[2]; if (z - a >= 0 && z - a <= 50) for (let i = a; i <= z; i++) out.push(String(i)); } else if (x[3]) out.push(x[3]); } return [...new Set(out)]; };
function pDupBat() {
  const b = bat(S.batId); if (!b.id) return go('mesbats');
  $('#main').innerHTML = `<div class="cd"><b>${esc(batNom(b))}</b></div>
    <div class="lbl">Numéros des nouveaux packs</div><input id="dn" inputmode="numeric" placeholder="ex. 45, 46, 47 ou 45-47" value="${esc(S.dupn || '')}">
    <div class="cd" style="margin-top:10px"><div class="m">Copié</div><div style="font-size:14px">marque, modèle, capacité, cellules, LiPo/LiHV, décharge, prise, date d’achat, drones liés, photo</div>
      <div class="m" style="margin-top:6px">Pas copié (propre à chaque pack)</div><div style="font-size:14px">cycles, statut de charge, mesures au chargeur, vols, notes</div></div>
    <button class="bt" id="ok">Créer les packs</button><div class="m" style="margin-top:8px">Envoyés au Hangar au prochain envoi.</div>`;
  $('#ok').onclick = () => { const L = numerosDe($('#dn').value); if (!L.length) return toast('Tape au moins un numéro');
    const pris = new Set(((D.listes() || {}).batteries || []).filter(x => !x.externe).map(x => String(x.numero)));
    const ok = L.filter(n => !pris.has(n)), non = L.filter(n => pris.has(n));
    if (!ok.length) return toast(`Déjà pris : n° ${non.join(', ')}`);
    const N = D.nouv();
    for (const n of ok) N.batteries.push({ id: 'n_' + uid(), copie_de: b.id, numero: n, marque: b.marque || '', modele: b.modele || '', capacite: b.capacite || '', cellules: b.cellules || '', chimie: b.chimie || '',
      decharge_c: b.decharge_c || '', prise: b.prise || '', date_achat: b.date_achat || '', externe: false, proprietaire: '', drones: (b.drones || []).slice(), drones_noms: (b.drones_noms || []).slice(),
      nouveau: true, envoye: false, photo: b.photo || null, photo_cles: String(b.id).startsWith('n_') ? (b.photo_cles || []) : [] });
    LS.set('nouveaux', N); toast(`${ok.length} pack(s) créé(s) : n° ${ok.join(', ')}${non.length ? ' · déjà pris : ' + non.join(', ') : ''}`); go('mesbats'); };
}
function pEditDrone() {
  const d = drone(S.ficheId); if (!d.nom) return go('mesdrones');
  const C = ['nom', 'categorie', 'fc', 'betaflight', 'cellules', 'moteurs', 'helices', 'video', 'radio', 'notes'];
  const T = S.ed = S.ed || Object.fromEntries(C.map(k => [k, d[k] || (k === 'notes' ? d.note || '' : '')]));
  $('#main').innerHTML = `${formChamps(T, [['nom', 'Nom'], ['categorie', 'Catégorie', 'ex. 5" freestyle'], ['fc', 'Contrôleur de vol', 'ex. GEPRC F722 BT HD'], ['betaflight', 'Version de Betaflight', 'ex. 4.3.1'],
      ['cellules', 'Batterie (S)', 'ex. 6S'], ['moteurs', 'Moteurs', 'ex. 2207 1950KV'], ['helices', 'Hélices', 'ex. 5.1"'], ['video', 'Vidéo', 'ex. DJI O3 + Osmo Nano'], ['radio', 'Radio', 'ex. Crossfire (XF Nano)']])}
    <div class="lbl">Notes</div><textarea id="nt">${esc(T.notes)}</textarea>
    <button class="bt" id="ok">Enregistrer</button><div class="m" style="margin-top:8px">Effet tout de suite sur le téléphone ; envoyé au Hangar au prochain envoi (⏳).</div>`;
  $('#ok').onclick = () => { document.querySelectorAll('[data-k]').forEach(i => T[i.dataset.k] = i.value.trim()); T.notes = $('#nt').value.trim();
    if (!T.nom) return toast('Le drone doit avoir un nom');
    if (T.nom.toLowerCase() !== d.nom.toLowerCase() && ((D.listes() || {}).drones || []).some(x => x.nom.toLowerCase() === T.nom.toLowerCase())) return toast('Un autre drone a déjà ce nom');
    const ch = {}; C.forEach(k => { if ((d[k] || '') !== T[k]) ch[k] = T[k]; });
    if (!Object.keys(ch).length) return go('fiche');
    enregistrerModif('drone', d, ch); S.ed = null; toast('Drone modifié'); go('fiche'); };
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
// version 58 : l'envoi est construit une seule fois, pour OneDrive (fichier) et pour le Wi-Fi de la maison
function selEnvoi() {
  const V = D.vols().filter(v => !v.envoye), E = D.entr().filter(e => !e.envoye), N = D.nouv(), ND = N.drones.filter(x => !x.envoye), NB = N.batteries.filter(x => !x.envoye);
  const NS = N.spots.filter(x => !x.envoye), PD = N.photos_drones.filter(x => !x.envoye), RC = N.reglages.filter(x => !x.envoye), EB = N.etats.filter(x => !x.envoye), CH = N.charges.filter(x => !x.envoye), MO = N.modifs.filter(x => !x.envoye), MS = N.mesures.filter(x => !x.envoye), TF = (N.terrain || []).filter(x => !x.envoye), ZN = (N.zones || []).filter(x => !x.envoye), PE = (N.perdus || []).filter(x => !x.envoye), DC = DEMS.get().filter(x => x.texte && !x.envoye);
  return { V, E, N, ND, NB, NS, PD, RC, EB, CH, MO, MS, TF, ZN, PE, DC };
}
async function construireEnvoi(X) {
  const { V, E, ND, NB, NS, PD, RC, EB, CH, MO, MS, TF, ZN, PE, DC } = X;
  const ent = [];
  for (const e of E) { const M = []; for (const m of e.medias) { const b = await media.get(m.cle); if (b) M.push({ nom: m.nom, type: m.type, data: await enBase64(b) }); }
    ent.push(Object.assign({}, e, { medias: M })); }
  const now = new Date(), id = 'env_' + now.toISOString().replace(/[-:T]/g, '').slice(0, 14) + '_' + uid().slice(-4);
  const avecPhoto = async L => { const out = []; for (const x of L) { const y = Object.assign({}, x), P = [];
    for (const k of (x.photo_cles || (x.photo_cle ? [x.photo_cle] : []))) { const bl = await media.get(k); if (bl) P.push({ nom: 'photo.jpg', type: 'image/jpeg', data: await enBase64(bl) }); }
    y.photo = P[0] || null; y.photos = P; out.push(y); } return out; };
  const avecCle = async L => { const out = []; for (const x of L) { const y = Object.assign({}, x); delete y.mini; const bl = x.cle ? await media.get(x.cle) : null; y.photo = bl ? { nom: 'photo.jpg', type: 'image/jpeg', data: await enBase64(bl) } : null; out.push(y); } return out; };
  const contenu = JSON.stringify({ format: 'emirfly-telephone', version: 2, envoi_id: id, cree: now.toISOString(), nouveaux_drones: await avecPhoto(ND), nouvelles_batteries: await avecPhoto(NB), vols: V, entretiens: ent,
    nouveaux_spots: await avecPhoto(NS), photos_drones: await avecCle(PD), positions_drone: PE.map(x => ({ uid: x.uid, drone_id: x.drone_id, drone_nom: x.drone_nom, lat: x.lat, lon: x.lon, texte: x.texte, date_iso: x.date_iso })), zones_spots: ZN.map(x => ({ uid: x.uid, spot_id: x.spot_id, spot_uid: x.spot_uid, nom: x.nom, statut: x.statut, note: x.note, date_iso: x.date_iso })), terrain_faits: TF.map(x => ({ drone_id: x.drone_id, id: x.item, titre: x.titre, date_iso: x.date_iso })), reglages_camera: [...await avecPhoto(RC), ...await avecPhoto(DC.map(x => ({ uid: x.uid, multi: true, drones: x.drones, spot: x.spot, lat: x.lat, lon: x.lon, date: x.date, heure: x.heure, style: Object.values(x.styles || {}).join(' + '), lumiere: `${x.heure} · ${[...(x.buts || []), x.but_texte].filter(Boolean).join(', ')}`, texte: x.texte, question: x.question, photo_cles: x.photo_cle ? [x.photo_cle] : [] })))], etats_batteries: EB, charges_batteries: CH, mesures_batteries: MS, modifications: await avecPhoto(MO.map(x => Object.assign({}, x, { photo_cles: (x.champs || {}).photo_cles || [] }))) });
  const nom = `emirfly_${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}.json`;
  return { contenu, nom, id, now };
}
async function marquerEnvoye(X, id, now) {
  const { V, E, ND, NB, NS, PD, RC, EB, CH, MO, MS, TF, ZN, PE, DC } = X;
  LS.set('vols', D.vols().map(v => V.find(x => x.uid === v.uid) ? Object.assign(v, { envoye: true, envoi: id }) : v));
  LS.set('entretiens', D.entr().map(e => E.find(x => x.uid === e.uid) ? Object.assign(e, { envoye: true, envoi: id }) : e));
  const N2 = D.nouv(); N2.drones.forEach(x => { if (ND.find(y => y.id === x.id)) x.envoye = true; }); N2.batteries.forEach(x => { if (NB.find(y => y.id === x.id)) x.envoye = true; });
  N2.spots.forEach(x => { if (NS.find(y => y.uid === x.uid)) x.envoye = true; }); N2.reglages.forEach(x => { if (RC.find(y => y.uid === x.uid)) x.envoye = true; }); N2.etats.forEach(x => { if (EB.find(y => y.uid === x.uid)) x.envoye = true; }); N2.charges.forEach(x => { if (CH.find(y => y.uid === x.uid)) x.envoye = true; }); N2.modifs.forEach(x => { if (MO.find(y => y.uid === x.uid)) x.envoye = true; }); N2.mesures.forEach(x => { if (MS.find(y => y.uid === x.uid)) x.envoye = true; }); DEMS.set(DEMS.get().map(x => DC.find(y => y.uid === x.uid) ? Object.assign(x, { envoye: true }) : x));
  N2.charges = N2.charges.filter(x => !x.envoye || Date.now() - new Date(x.date_iso) < 30 * 864e5);
  for (const x of N2.photos_drones) if (PD.find(y => y.id === x.id)) { x.envoye = true; await media.del(x.cle); }
  N2.photos_drones = N2.photos_drones.filter(x => !x.envoye);
  (N2.terrain || []).forEach(x => { if (TF.find(y => y.uid === x.uid)) x.envoye = true; });
  (N2.zones || []).forEach(x => { if (ZN.find(y => y.uid === x.uid)) x.envoye = true; });
  (N2.perdus || []).forEach(x => { if (PE.find(y => y.uid === x.uid)) x.envoye = true; });
  N2.zones = (N2.zones || []).filter(x => !x.envoye || Date.now() - new Date(x.date_iso) < 60 * 864e5);
  N2.terrain = (N2.terrain || []).filter(x => !x.envoye || Date.now() - new Date(x.date_iso) < 30 * 864e5); LS.set('nouveaux', N2);
  for (const e of E) for (const m of e.medias) await media.del(m.cle);   // les photos sont maintenant au Hangar : on libère le téléphone
  LS.set('dernier_envoi', `${dateFr(now)} ${heureFr(now)}`);
  const lim = Date.now() - 30 * 864e5;   // on garde 30 jours d'historique dans le téléphone
  LS.set('vols', D.vols().filter(v => !v.envoye || new Date(v.cree).getTime() > lim)); LS.set('entretiens', D.entr().filter(e => !e.envoye || new Date(e.cree).getTime() > lim));
}
async function pEnvoi() {
  const X = selEnvoi(), { V, E, N, ND, NB, NS, PD, RC, EB, CH, MO, MS, TF, ZN, PE, DC } = X;
  const tailleMo = E.reduce((t, e) => t + e.medias.reduce((a, m) => a + (m.taille || 0), 0), 0) / 1e6 * 1.37;
  $('#main').innerHTML = `<div class="cd"><b>${V.length} vol(s) · ${E.length} crash / entretien${ND.length ? ` · ${ND.length} nouveau(x) drone(s)` : ''}${NB.length ? ` · ${NB.length} nouvelle(s) batterie(s)` : ''}${NS.length ? ` · ${NS.length} spot(s)` : ''}${PD.length ? ` · ${PD.length} photo(s) de drone` : ''}${RC.length ? ` · ${RC.length} réglage(s) caméra` : ''}${EB.length ? ` · ${EB.length} batterie(s) déclassée(s)` : ''}${CH.length ? ` · ${CH.length} statut(s) de charge` : ''}${MO.length ? ` · ${MO.length} modification(s)` : ''}${MS.length ? ` · ${MS.length} mesure(s) au chargeur` : ''}${ZN.length ? ` · ${ZN.length} zone(s) vérifiée(s)` : ''}${PE.length ? ` · ${PE.length} position(s) de drone` : ''}${DC.length ? ` · ${DC.length} réponse(s) de Claude (caméra)` : ''}</b><div class="m">Fichier d’environ ${Math.max(0.1, tailleMo).toFixed(1).replace('.', ',')} Mo${tailleMo > 80 ? ' : vidéos lourdes, préfère le Wi-Fi' : ''}</div></div>
    ${synchroBandeau(true)}<div class="cd"><b>Comment faire</b><ol style="margin:6px 0 0 18px;padding:0"><li>Touche « Créer le fichier ».</li><li>Choisis <b>« Enregistrer dans Fichiers »</b>.</li><li>Va dans <b>OneDrive → EmirFly Hangar → Téléphone</b>, puis « Enregistrer ».</li></ol>
      <div class="m" style="margin-top:6px">Le Hangar du PC l’importera tout seul au démarrage (vols, crashs, photos).</div></div>
    <button class="bt" id="go">Créer le fichier</button><div id="apres"></div>`;
  $('#go').onclick = async () => {
    $('#go').textContent = 'Préparation…'; $('#go').disabled = true;
    const { contenu, nom, id, now } = await construireEnvoi(X);
    const fichier = new File([contenu], nom, { type: 'application/json' });
    let partage = false;
    try { if (navigator.canShare && navigator.canShare({ files: [fichier] })) { await navigator.share({ files: [fichier], title: 'EmirFly Hangar' }); partage = true; } } catch (err) { if (err.name === 'AbortError') { $('#go').textContent = 'Créer le fichier'; $('#go').disabled = false; return; } }
    if (!partage) { const a = document.createElement('a'); a.href = URL.createObjectURL(fichier); a.download = nom; a.click(); }
    $('#go').style.display = 'none';
    $('#apres').innerHTML = `<div class="cd"><b>Le fichier « ${esc(nom)} » est-il bien enregistré dans OneDrive ?</b></div><button class="bt ok" id="oui">Oui, c’est envoyé ✓</button><button class="bt s" id="non">Non, recommencer</button>`;
    $('#oui').onclick = async () => { await marquerEnvoye(X, id, now); toast('Envoyé au Hangar ✓'); go('accueil'); };
    $('#non').onclick = () => pEnvoi();
  };
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
rendu();
setTimeout(synchroAuto, 800);   // version 58
