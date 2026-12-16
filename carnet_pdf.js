// EmirFly : carnet de vol officiel en PDF (meme fichier dans le Hangar PC et dans l'app iPhone).
// Heures en GMT, vols du meme drone espaces de moins de 15 min fusionnes, un bloc par journee,
// date a gauche (une seule fois par jour), sans note, sans pilote, sans batterie.
// Entree : lignes {d:'AAAA-MM-JJ' (GMT), h:'HH:MM' (GMT) ou '', s:secondes, dr:nom du drone, dk:cle du drone ou '', l:lieu, g:'lat, lon', t:type, n:nb de vols}
(function (G) {
  const W = {"a": [278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, 350, 556, 350, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 350, 611, 350, 350, 222, 222, 333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 350, 500, 667, 278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834, 611, 667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278, 556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500], "b": [278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584, 350, 556, 350, 278, 556, 500, 1000, 556, 556, 333, 1000, 667, 333, 1000, 350, 611, 350, 350, 278, 278, 500, 500, 350, 556, 1000, 333, 1000, 556, 333, 944, 350, 500, 667, 278, 333, 556, 556, 556, 556, 280, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 611, 556, 278, 333, 333, 365, 556, 834, 834, 834, 611, 722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278, 611, 611, 611, 611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556], "ext": {"\u20ac": 128, "\u201a": 130, "\u0192": 131, "\u201e": 132, "\u2026": 133, "\u2020": 134, "\u2021": 135, "\u02c6": 136, "\u2030": 137, "\u0160": 138, "\u2039": 139, "\u0152": 140, "\u017d": 142, "\u2018": 145, "\u2019": 146, "\u201c": 147, "\u201d": 148, "\u2022": 149, "\u2013": 150, "\u2014": 151, "\u02dc": 152, "\u2122": 153, "\u0161": 154, "\u203a": 155, "\u0153": 156, "\u017e": 158, "\u0178": 159}};
  const ETAT = "Vol d'État", FUSION_S = 15 * 60;
  const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const p2 = n => String(n).padStart(2, '0');
  const hmTxt = s => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return h ? `${h} h ${p2(m)} min` : m ? (x ? `${m} min ${p2(x)} s` : `${m} min`) : `${x} s`; };
  const dFr = d => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  const minutes = h => h ? +h.slice(0, 2) * 60 + +h.slice(3, 5) : null;
  const hTxt = m => `${p2(Math.floor(m / 60) % 24)}:${p2(Math.round(m) % 60)}`;

  // ---------- regle des 15 minutes + regroupement par jour
  function regrouper(V) {
    const R = V.filter(v => v && v.d && v.s > 0).map(v => Object.assign({}, v, { t0: v.h ? Date.UTC(+v.d.slice(0, 4), +v.d.slice(5, 7) - 1, +v.d.slice(8, 10)) / 1000 + minutes(v.h) * 60 : null }));
    R.sort((a, b) => (a.d + (a.h || '99:99')).localeCompare(b.d + (b.h || '99:99')));
    const out = [], dernier = {};
    for (const v of R) {
      const g = v.dk && v.t0 != null ? dernier[v.dk] : null;
      if (g && v.t0 - g.fin < FUSION_S && v.t0 >= g.t0 && (v.t === ETAT) === (g.t === ETAT)) {   // meme drone, moins de 15 min apres la fin du vol d'avant : meme vol (un vol d'Etat n'est jamais fusionne avec un autre type)
        g.fin = Math.max(g.fin, v.t0 + v.s); g.s += v.s; g.nf += 1;
        if (!g.l && v.l) g.l = v.l; if (!g.g && v.g) g.g = v.g;
        continue;
      }
      const x = Object.assign({}, v, { nf: 1, fin: v.t0 != null ? v.t0 + v.s : null });
      out.push(x); if (v.dk && v.t0 != null) dernier[v.dk] = x;
    }
    const jours = [];
    for (const x of out) { let j = jours[jours.length - 1]; if (!j || j.d !== x.d) jours.push(j = { d: x.d, V: [] }); j.V.push(x); }
    for (const j of jours) { j.s = j.V.reduce((t, x) => t + x.s, 0); j.nb = j.V.reduce((t, x) => t + (x.nf > 1 ? 1 : (x.n || 1)), 0); }
    return jours;
  }

  // ---------- petit moteur PDF (Helvetica, WinAnsi)
  const ENC = c => { const k = c.charCodeAt(0); if (k < 256 && !(k >= 0x80 && k < 0xA0)) return k; if (W.ext[c] != null) return W.ext[c];
    const r = { '→': '-', '★': '*', '≥': '>=', '≤': '<=', ' ': ' ', ' ': ' ', '‑': '-' }[c]; return r ? r.charCodeAt(0) : 63; };
  const larg = (s, gras, t) => { let w = 0; for (const c of String(s)) { const k = ENC(c); w += (gras ? W.b : W.a)[k] || 556; } return w * t / 1000; };
  const echap = s => { let o = ''; for (const c of String(s)) { const k = ENC(c); o += k === 40 || k === 41 || k === 92 ? '\\' + String.fromCharCode(k) : k < 128 ? String.fromCharCode(k) : '\\' + k.toString(8).padStart(3, '0'); } return o; };
  function couper(s, w, gras, t, maxL) {   // retour a la ligne par mots, coupe avec « ... » au-dela de maxL lignes
    const mots = String(s || '').split(/\s+/).filter(Boolean), L = []; let cur = '';
    for (const m of mots) { const e = cur ? cur + ' ' + m : m; if (larg(e, gras, t) <= w || !cur) cur = e; else { L.push(cur); cur = m; } }
    if (cur) L.push(cur);
    for (let i = 0; i < L.length; i++) while (larg(L[i], gras, t) > w && L[i].length > 1) L[i] = L[i].slice(0, -1);
    if (L.length > maxL) { L.length = maxL; let z = L[maxL - 1]; while (z && larg(z + '...', gras, t) > w) z = z.slice(0, -1); L[maxL - 1] = z + '...'; }
    return L;
  }

  function pdf(V, o) {
    o = o || {};
    const mm = 72 / 25.4, PW = 297 * mm, PH = 210 * mm, M = 12 * mm, BAS = PH - 14 * mm;
    const C = [['Date', 36], ['Heure (GMT)', 36], ['Drone', 44], ['Lieu', 58], ['Décollage (GPS)', 38], ['Durée', 30], ['Type', 31]].map(([n, w]) => [n, w * mm]);
    const pages = []; let ops = [], y = 0;
    const col = (r, g, b) => `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)}`;
    const Y = v => (PH - v).toFixed(2);
    const rect = (x, yy, w, h, c) => ops.push(`${col(...c)} rg ${x.toFixed(2)} ${Y(yy + h)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
    const ligne = (x1, y1, x2, y2, c, e) => ops.push(`${col(...c)} RG ${e} w ${x1.toFixed(2)} ${Y(y1)} m ${x2.toFixed(2)} ${Y(y2)} l S`);
    const txt = (x, yy, s, t, gras, c) => ops.push(`BT /${gras ? 'F2' : 'F1'} ${t} Tf ${col(...(c || [29, 35, 48]))} rg ${x.toFixed(2)} ${Y(yy)} Td (${echap(s)}) Tj ET`);
    const etoile = (cx, cy, r) => { const P = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; P.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]); }
      ops.push(`${col(212, 160, 23)} rg ` + P.map((p, i) => `${p[0].toFixed(2)} ${Y(p[1])} ${i ? 'l' : 'm'}`).join(' ') + ' h f'); };
    const nouvellePage = () => { if (ops.length) pages.push(ops); ops = [];
      rect(0, 0, PW, 15 * mm, [29, 35, 48]);
      if (0) ops.push(`${col(232, 89, 12)} rg ` + Array.from({ length: 36 }, (_, i) => { const a = i / 36 * 2 * Math.PI; return `${(M + 4 * mm + 3.6 * mm * Math.cos(a)).toFixed(2)} ${Y(7.5 * mm + 3.6 * mm * Math.sin(a))} ${i ? 'l' : 'm'}`; }).join(' ') + ' h f');
      const nomP = o.pilote || ''; txt(M, 9.6 * mm, nomP, 13, true, [255, 255, 255]);
      txt(M + (nomP ? larg(nomP, true, 13) + 6 * mm : 0), 9.6 * mm, 'Carnet de vol du pilote', 10, false, [203, 210, 220]);
      const d = o.exporte || ''; txt(PW - M - larg(d, false, 9), 9.6 * mm, d, 9, false, [203, 210, 220]);
      y = 22 * mm; };
    const entete = () => { let x = M; rect(M, y, PW - 2 * M, 7 * mm, [29, 35, 48]);
      for (const [n, w] of C) { txt(x + 2 * mm, y + 4.8 * mm, n, 8.5, true, [255, 255, 255]); x += w; } y += 7 * mm; };

    const J = regrouper(V).reverse();   // 3.29 (Amir) : les jours les plus recents en premier (dans un jour : ordre de l'heure)
    const groupes = J.flatMap(j => j.V), nbVols = J.reduce((t, j) => t + j.nb, 0), tot = J.reduce((t, j) => t + j.s, 0) + (o.papier_s || 0);
    const et = groupes.filter(x => x.t === ETAT), nbF = groupes.filter(x => x.nf > 1).length;

    // ---- page 1 : titre + chiffres cles
    nouvellePage();
    txt(M, y + 5 * mm, `Carnet de vol${o.pilote ? ' · ' + o.pilote : ''}`, 17, true); y += 10 * mm;
    const badge = 'Toutes les heures sont en GMT (UTC)'; rect(M, y, larg(badge, true, 9) + 8 * mm, 6 * mm, [231, 240, 251]);
    txt(M + 4 * mm, y + 4.2 * mm, badge, 9, true, [28, 95, 168]); y += 9 * mm;
    if (o.filtre) { txt(M, y + 3.5 * mm, o.filtre, 9, false, [91, 100, 114]); y += 6 * mm; }
    const per = J.length ? `${dFr(J[J.length - 1].d)} - ${dFr(J[0].d)}` : '-';
    const cles = [['TEMPS DE VOL TOTAL', hmTxt(tot)], ['VOLS', String(nbVols)], ["VOLS D'ÉTAT", et.length ? `${et.length} · ${hmTxt(et.reduce((t, x) => t + x.s, 0))}` : '0'], ['PÉRIODE', per]];
    const cw = (PW - 2 * M - 3 * 4 * mm) / 4;
    cles.forEach(([k, v], i) => { const x = M + i * (cw + 4 * mm);
      rect(x, y, cw, 15 * mm, [244, 245, 247]); txt(x + 3 * mm, y + 5 * mm, k, 7.5, true, [91, 100, 114]);
      if (i === 2) etoile(x + 3 * mm + larg(k, true, 7.5) + 3 * mm, y + 3.9 * mm, 2.2 * mm);
      txt(x + 3 * mm, y + 11.5 * mm, v, 13, true); });
    y += 19 * mm;
    const expl = [`Vols d'un même drone séparés de moins de 15 minutes : comptés comme un seul vol (début du premier, fin du dernier, durées additionnées)${nbF ? ` (${nbF} regroupement${nbF > 1 ? "s" : ""} dans ce carnet)` : ''}.`];
    if (o.papier_s) expl.push(`Dont report du carnet papier : ${hmTxt(o.papier_s)}.`);
    for (const e of expl) { txt(M, y + 3 * mm, e, 8.5, false, [91, 100, 114]); y += 5 * mm; }
    y += 3 * mm; entete();

    // ---- un bloc par journee (jamais coupe entre deux pages s'il tient sur une page)
    const T = 8.5, LH = 3.9 * mm, PAD = 1.6 * mm;
    for (const j of J) {
      const R = j.V.map(x => {
        const cel = [null,
          [x.h ? `${x.h} - ${hTxt(minutes(x.h) + Math.round((x.fin - x.t0) / 60))} GMT` : ''],
          couper(x.dr || 'Drone non noté', C[2][1] - 4 * mm, false, T, 2), couper(x.l || '-', C[3][1] - 4 * mm, false, T, 2),
          [x.g || '-'], x.nf > 1 ? [hmTxt(x.s), `${x.nf} vols fusionnés`] : [hmTxt(x.s)], couper(x.t || '', C[6][1] - (x.t === ETAT ? 8 : 4) * mm, false, T, 2)];
        return { x, cel, h: Math.max(...cel.slice(1).map(c => c.length)) * LH + 2 * PAD };
      });
      R[0].h = Math.max(R[0].h, 3 * LH + 2 * PAD);
      const hb = R.reduce((t, r) => t + r.h, 0) + 3 * mm;
      if (y + hb > BAS && hb < BAS - 30 * mm) { nouvellePage(); entete(); }
      const x0 = M, w0 = PW - 2 * M; let y0 = y;
      R.forEach((r, k) => {
        if (y + r.h > BAS) { nouvellePage(); entete(); }
        let x = x0;
        if (k === 0 || y < y0) {   // date a gauche, une seule fois (repetee seulement si la journee change de page)
          rect(x0, y, C[0][1], r.h, [244, 245, 247]);
          const dj = new Date(Date.UTC(+j.d.slice(0, 4), +j.d.slice(5, 7) - 1, +j.d.slice(8, 10)));
          txt(x0 + 2 * mm, y + PAD + 3 * mm, dFr(j.d), 9.5, true);
          txt(x0 + 2 * mm, y + PAD + 3 * mm + LH, JOURS[dj.getUTCDay()] + (k ? ' (suite)' : ''), 8, false, [91, 100, 114]);
          if (k === 0) txt(x0 + 2 * mm, y + PAD + 3 * mm + 2 * LH, `${j.nb} vol${j.nb > 1 ? 's' : ''} · ${hmTxt(j.s)}`, 8, false, [91, 100, 114]);
        } else rect(x0, y, C[0][1], r.h, [244, 245, 247]);
        x += C[0][1];
        r.cel.slice(1).forEach((L, i) => { const ci = i + 1, w = C[ci][1];
          let xt = x + 2 * mm;
          if (ci === 6 && r.x.t === ETAT) { etoile(xt + 1.6 * mm, y + PAD + 1.9 * mm, 1.8 * mm); xt += 4.5 * mm; }
          L.forEach((s, li) => txt(xt, y + PAD + 3 * mm + li * LH, s, li && ci === 5 ? 7.5 : T, ci === 1 && li === 0, li && ci === 5 ? [28, 95, 168] : null));
          x += w; });
        if (k) ligne(x0 + C[0][1], y, x0 + w0, y, [229, 231, 235], 0.4);
        y0 = y; y += r.h;
      });
      ligne(x0, y, x0 + w0, y, [201, 206, 214], 1.2); y += 3 * mm;   // separation nette entre les journees
    }
    if (!J.length) { txt(M, y + 6 * mm, 'Aucun vol pour ces choix.', 11, false); }
    pages.push(ops);

    // ---- assemblage du fichier
    const N = pages.length, objs = [];
    objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    const kids = [];
    pages.forEach((P, i) => {
      const pied = `${o.pilote ? o.pilote + ' · ' : ''}carnet de vol · page ${i + 1} / ${N}`;
      P.push(`BT /F1 8 Tf ${col(136, 135, 128)} rg ${(PW / 2 - larg(pied, false, 8) / 2).toFixed(2)} ${(7 * mm).toFixed(2)} Td (${echap(pied)}) Tj ET`);
      const s = P.join('\n'), np = 5 + i * 2, nc = np + 1;
      objs[nc] = `<< /Length ${s.length} >>\nstream\n${s}\nendstream`;
      objs[np] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW.toFixed(2)} ${PH.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${nc} 0 R >>`;
      kids.push(`${np} 0 R`);
    });
    objs[2] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${N} >>`;
    const titre = echap('Carnet de vol' + (o.pilote ? ' - ' + o.pilote : ''));
    objs.push(`<< /Title (${titre}) /Author (${echap(o.pilote || '')}) >>`); const info = objs.length - 1;
    let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'; const off = [];
    for (let i = 1; i < objs.length; i++) { off[i] = out.length; out += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
    const xref = out.length;
    out += `xref\n0 ${objs.length}\n0000000000 65535 f \n` + off.slice(1).map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('');
    out += `trailer\n<< /Size ${objs.length} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    const b = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) b[i] = out.charCodeAt(i) & 255;
    return { octets: b, jours: J.length, vols: nbVols, total_s: tot, fusionnes: nbF };
  }
  const base64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  G.CarnetPDF = { regrouper, pdf, base64, hmTxt, nomFichier: () => { const d = new Date(); return `carnet_pilote_${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.pdf`; } };
})(typeof window !== 'undefined' ? window : globalThis);
