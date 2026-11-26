/* Foto-Aufmaß – Dachgeometrie aus einem (auch schrägen) Foto.
   Verfahren:
   - Gebäudefoto: Perspektivische Entzerrung der Giebelebene über ein Bezugsrechteck (Homographie).
     Schornstein hinter der Giebelebene: Korrektur über den Fluchtpunkt der Tiefenrichtung
     (Firstlinie + Trauflinie) und die bekannte Breite des Schornsteinkopfs.
   - Bauplan/frontal: Maßstab über eine bekannte Strecke. */
(function (root) {
  'use strict';

  /* ======================= Mathematik ======================= */
  function solve(A, b) {
    const n = b.length, M = A.map((r, i) => r.concat([b[i]]));
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = M[r][c] / M[c][c];
        for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    return M.map((r, i) => r[n] / r[i]);
  }
  /* Homographie: src[i] (Bild) -> dst[i] (Ebene), 4 Punktpaare */
  function homography(src, dst) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    const h = solve(A, b);
    if (!h) return null;
    return [[h[0], h[1], h[2]], [h[3], h[4], h[5]], [h[6], h[7], 1]];
  }
  const mulH = (H, p) => [H[0][0] * p[0] + H[0][1] * p[1] + H[0][2] * p[2], H[1][0] * p[0] + H[1][1] * p[1] + H[1][2] * p[2], H[2][0] * p[0] + H[2][1] * p[1] + H[2][2] * p[2]];
  const applyH = (H, p) => { const q = mulH(H, [p[0], p[1], 1]); return [q[0] / q[2], q[1] / q[2]]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const hom = p => [p[0], p[1], 1];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const deg = r => r * 180 / Math.PI;

  /* Auswertung in Ebenenkoordinaten (m, y nach oben). Traufen bei x=0 und x=W auf Höhe yT. */
  function evaluate(W, yT, F, Qm, warn) {
    const hF = F[1] - yT;
    if (!(hF > 0)) return { err: 'Der First liegt nicht über der Traufe – Punkte prüfen.' };
    if (!(F[0] > 0 && F[0] < W)) return { err: 'Der First liegt nicht zwischen den Traufen – Punkte prüfen.' };
    const aL = deg(Math.atan2(hF, F[0])), aR = deg(Math.atan2(hF, W - F[0]));
    const right = Qm[0] >= F[0];
    const alpha = right ? aR : aL;
    const A = Math.abs(Qm[0] - F[0]);
    const B = right ? W - Qm[0] : Qm[0];
    const roofY = F[1] - A * Math.tan(alpha * Math.PI / 180);
    const C = Qm[1] - F[1];
    const lm = Qm[1] - roofY;
    if (Math.abs(aL - aR) > 3) warn.push('Dachneigung links ' + aL.toFixed(1).replace('.', ',') + '° / rechts ' + aR.toFixed(1).replace('.', ',') + '° – asymmetrisches Dach oder Punkte ungenau gesetzt.');
    if (B < 0) warn.push('Der Schornstein liegt außerhalb der Traufen – Punkte prüfen.');
    if (lm < 0) warn.push('Die Mündung liegt unter der Dachfläche – Punkte prüfen.');
    return { W, hF, xF: F[0], aL, aR, alpha, side: right ? 'rechts' : 'links', A, B, C, lm, Qm };
  }

  function computeGiebel(P, W, Ht, wS) {
    const need = ['BL', 'BR', 'TR', 'TL', 'F', 'CL', 'CR'];
    if (need.some(k => !P[k])) return { err: 'Bitte alle Pflichtpunkte setzen.' };
    if (!(W > 0) || !(Ht > 0)) return { err: 'Bitte Breite und Höhe des Bezugsrechtecks eingeben.' };
    const H = homography([P.BL, P.BR, P.TR, P.TL], [[0, 0], [W, 0], [W, Ht], [0, Ht]]);
    if (!H) return { err: 'Bezugsrechteck ungültig – Ecken prüfen.' };
    const warn = [], info = [];
    const F = applyH(H, P.F);
    const PL = applyH(H, P.CL), PR = applyH(H, P.CR);
    const Pm = [(PL[0] + PR[0]) / 2, (PL[1] + PR[1]) / 2];
    const wImg = dist(PL, PR);
    let Qm = Pm, s = null, depth = false, method = null;
    const haveLines = P.R2 && P.E1 && P.E2;
    if (wS > 0) s = wImg / wS;
    let Cpt = null;
    if (haveLines) {
      const v = cross(cross(hom(P.F), hom(P.R2)), cross(hom(P.E1), hom(P.E2)));
      const c = mulH(H, v);
      const n = Math.hypot(c[0], c[1]);
      if (Math.abs(c[2]) > 1e-9 * n) Cpt = [c[0] / c[2], c[1] / c[2]];
      else warn.push('Firstlinie und Trauflinie sind parallel – Tiefenkorrektur nicht möglich.');
    }
    if (Cpt && P.CB) {
      /* Robuste Variante: Fußpunkt des Schornsteins liegt auf der Dachfläche (gleiche Tiefe wie Mündung). */
      const Pb = applyH(H, P.CB);
      const hF0 = F[1] - Ht;
      for (const sg of [1, -1]) {
        const t = hF0 / (sg > 0 ? W - F[0] : F[0]);
        const den = F[1] - Cpt[1] - sg * t * (Cpt[0] - F[0]);
        if (Math.abs(den) < 1e-9) continue;
        const ss = ((Pb[1] - Cpt[1]) + sg * t * (Pb[0] - Cpt[0])) / den;
        if (!(ss > 0)) continue;
        const Xc = Cpt[0] + (Pb[0] - Cpt[0]) / ss;
        if ((Xc - F[0]) * sg >= -1e-6) { s = ss; method = 'fuss'; break; }
      }
      if (method && wS > 0) {
        const sw = wImg / wS;
        if (Math.abs(sw / s - 1) > 0.15) warn.push('Kopfbreite und Fußpunkt passen nicht zusammen (Abweichung ' + Math.round(Math.abs(sw / s - 1) * 100) + ' %) – Punkte oder Kopfbreite prüfen.');
      }
    }
    if (!method && Cpt && wS > 0) { s = wImg / wS; method = 'breite'; }
    if (method) {
      Qm = [Cpt[0] + (Pm[0] - Cpt[0]) / s, Cpt[1] + (Pm[1] - Cpt[1]) / s];
      depth = true;
      if (s > 1.03) warn.push('Der Schornstein scheint vor der Giebelebene zu stehen (Faktor ' + s.toFixed(2).replace('.', ',') + ') – Punkte prüfen.');
      info.push('Tiefenkorrektur aktiv über ' + (method === 'fuss' ? 'Fußpunkt auf der Dachfläche' : 'Breite des Schornsteinkopfs') + ' (Faktor s = ' + s.toFixed(2).replace('.', ',') + ').');
      if (method === 'breite') warn.push('Tiefenkorrektur nur über die Kopfbreite: empfindlich gegen Tippungenauigkeit. Wenn sichtbar, zusätzlich den Fußpunkt des Schornsteins setzen.');
    } else if (Cpt && !(wS > 0)) {
      warn.push('Für die Tiefenkorrektur den Fußpunkt des Schornsteins setzen oder die Breite des Schornsteinkopfs eingeben.');
    } else if (wS > 0 && Math.abs(1 - s) > 0.05) {
      warn.push('Der Schornstein liegt nicht in der Giebelebene (Faktor ' + s.toFixed(2).replace('.', ',') + '). Für genaue Werte Firstlinie und Trauflinie markieren (Tiefenkorrektur).');
    } else if (!(wS > 0)) {
      info.push('Ohne Tiefenkorrektur wird angenommen, dass der Schornstein in der Giebelebene liegt.');
    }
    const r = evaluate(W, Ht, F, Qm, warn);
    if (r.err) return r;
    return Object.assign(r, { warn, info, s, depth, method, Ht, H });
  }

  function computePlan(P, L) {
    const need = ['S1', 'S2', 'TL', 'TR', 'F', 'CL', 'CR'];
    if (need.some(k => !P[k])) return { err: 'Bitte alle Punkte setzen.' };
    if (!(L > 0)) return { err: 'Bitte die Länge der Maßstabsstrecke eingeben.' };
    const ds = dist(P.S1, P.S2);
    if (ds < 1) return { err: 'Maßstabspunkte liegen aufeinander.' };
    const k = L / ds;
    const d = dist(P.TL, P.TR);
    const u = [(P.TR[0] - P.TL[0]) / d, (P.TR[1] - P.TL[1]) / d], n = [u[1], -u[0]];
    const to = p => { const q = [p[0] - P.TL[0], p[1] - P.TL[1]]; return [(q[0] * u[0] + q[1] * u[1]) * k, (q[0] * n[0] + q[1] * n[1]) * k]; };
    const W = d * k, F = to(P.F), PL = to(P.CL), PR = to(P.CR);
    const Qm = [(PL[0] + PR[0]) / 2, (PL[1] + PR[1]) / 2];
    const warn = [], info = ['Maßstab: 1 Bildpunkt = ' + (k * 1000).toFixed(1) + ' mm.'];
    const r = evaluate(W, 0, F, Qm, warn);
    if (r.err) return r;
    return Object.assign(r, { warn, info, s: null, depth: false, Ht: null });
  }

  /* Unsicherheit: jeden Punkt um ±px verschieben und maximale Änderung der Ergebnisse ermitteln */
  function uncertainty(fn, P, px) {
    const base = fn(P);
    if (base.err) return null;
    const keys = ['A', 'B', 'C', 'lm', 'alpha'], dev = { A: 0, B: 0, C: 0, lm: 0, alpha: 0 };
    for (const k of Object.keys(P)) {
      if (!P[k]) continue;
      for (const d of [[px, 0], [-px, 0], [0, px], [0, -px]]) {
        const Q = Object.assign({}, P, { [k]: [P[k][0] + d[0], P[k][1] + d[1]] });
        const r = fn(Q);
        if (r.err) continue;
        for (const m of keys) dev[m] = Math.max(dev[m], Math.abs(r[m] - base[m]));
      }
    }
    return dev;
  }

  const PhotoMath = { homography, applyH, computeGiebel, computePlan, uncertainty };
  if (typeof module !== 'undefined' && module.exports) { module.exports = PhotoMath; return; }
  root.PhotoMath = PhotoMath;

  /* ======================= Oberfläche ======================= */
  const STEPS = {
    giebel: [
      { id: 'BL', g: 1, label: 'Bezug unten links', hint: 'Linke untere Ecke des Bezugsrechtecks an der Giebelwand (z. B. Hausecke am Gelände).' },
      { id: 'BR', g: 1, label: 'Bezug unten rechts', hint: 'Rechte untere Ecke – auf derselben waagerechten Linie.' },
      { id: 'TR', g: 1, label: 'Traufe rechts', hint: 'Rechte obere Ecke der Giebelwand (Traufpunkt).' },
      { id: 'TL', g: 1, label: 'Traufe links', hint: 'Linke obere Ecke der Giebelwand (Traufpunkt).' },
      { id: 'F', g: 2, label: 'First', hint: 'Giebelspitze (First an der Giebelwand).' },
      { id: 'CL', g: 3, label: 'Schornstein oben links', hint: 'Linke obere Ecke der vorderen Fläche des Schornsteinkopfs.' },
      { id: 'CR', g: 3, label: 'Schornstein oben rechts', hint: 'Rechte obere Ecke der vorderen Fläche des Schornsteinkopfs.' },
      { id: 'CB', g: 3, opt: true, label: 'Schornstein Fuß', hint: 'Wo die vordere Fläche des Schornsteins aus dem Dach kommt (Mitte). Macht die Tiefenkorrektur genau.' },
      { id: 'R2', g: 4, opt: true, label: 'Firstlinie hinten', hint: 'Ein Punkt möglichst weit hinten auf der Firstlinie (z. B. Firstende) – je länger die Linie, desto genauer.' },
      { id: 'E1', g: 4, opt: true, label: 'Trauflinie vorne', hint: 'Vorderer Punkt einer Trauflinie an der Längsseite (z. B. Traufecke).' },
      { id: 'E2', g: 4, opt: true, label: 'Trauflinie hinten', hint: 'Ein Punkt möglichst weit hinten auf derselben Trauflinie – je länger die Linie, desto genauer.' }
    ],
    plan: [
      { id: 'S1', g: 1, label: 'Maßstab Anfang', hint: 'Anfang einer bekannten Strecke (z. B. Maßkette, Giebelbreite).' },
      { id: 'S2', g: 1, label: 'Maßstab Ende', hint: 'Ende der bekannten Strecke.' },
      { id: 'TL', g: 2, label: 'Traufe links', hint: 'Linker Traufpunkt.' },
      { id: 'TR', g: 2, label: 'Traufe rechts', hint: 'Rechter Traufpunkt.' },
      { id: 'F', g: 2, label: 'First', hint: 'Firstpunkt.' },
      { id: 'CL', g: 3, label: 'Schornstein oben links', hint: 'Linke obere Ecke des Schornsteinkopfs.' },
      { id: 'CR', g: 3, label: 'Schornstein oben rechts', hint: 'Rechte obere Ecke des Schornsteinkopfs.' }
    ]
  };
  const GROUPS = {
    giebel: { 1: '1 · Bezugsrechteck an der Giebelwand', 2: '2 · First', 3: '3 · Schornsteinkopf', 4: '4 · Tiefenkorrektur (für Schrägfotos empfohlen)' },
    plan: { 1: '1 · Maßstab', 2: '2 · Dachkontur', 3: '3 · Schornsteinkopf' }
  };
  const COLOR = { BL: '#36c5f0', BR: '#36c5f0', TR: '#36c5f0', TL: '#36c5f0', F: '#ff8a3d', CL: '#3ddc84', CR: '#3ddc84', CB: '#3ddc84', R2: '#e063ff', E1: '#e063ff', E2: '#e063ff', S1: '#ffd43b', S2: '#ffd43b' };

  /* IndexedDB für das Foto */
  const idb = {
    open() { return new Promise((res, rej) => { const r = indexedDB.open('schornsteinhoehe', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
    async get(k) { const db = await this.open(); return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
    async set(k, v) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }
  };

  let img = null, imgLoaded = false;
  let ctx, F, els = {}, view = { s: 1, tx: 0, ty: 0 }, dpr = 1, lastResult = null;

  const pts = () => (F.pts[F.mode] = F.pts[F.mode] || {});
  const steps = () => STEPS[F.mode];

  function mount(container, c) {
    ctx = c; F = ctx.S.foto;
    if (!F.pts || typeof F.pts !== 'object' || Array.isArray(F.pts)) F.pts = {};
    container.innerHTML = `<div class="layout photo-layout">
      <div><div class="card" id="phPanel"></div><div class="card tips" id="phTips"></div></div>
      <div>
        <div class="card"><div class="ph-head"><h2>Foto</h2><div class="ph-zoom">
          <button type="button" data-z="in" aria-label="Vergrößern">+</button><button type="button" data-z="out" aria-label="Verkleinern">−</button><button type="button" data-z="fit">Einpassen</button></div></div>
          <div class="ph-btns" id="phBtns"><label class="ph-btn primary">📷 Foto aufnehmen<input type="file" accept="image/*" capture="environment" data-file="cam" hidden></label>
          <label class="ph-btn">🖼 Aus Galerie<input type="file" accept="image/*" data-file="gal" hidden></label></div>
          <div class="ph-banner" id="phBanner"></div>
          <div class="ph-wrap" id="phWrap"><canvas id="phCanvas"></canvas><canvas id="phLoupe" class="ph-loupe" hidden></canvas>
            <div class="ph-empty" id="phEmpty"><div>📷</div><p>Noch kein Foto.<br>Oben auf „Foto aufnehmen“ tippen.</p></div></div>
          <img id="phPrint" class="photo-print" alt="Foto mit Messpunkten">
        </div>
        <div class="card" id="phResult"></div>
      </div></div>`;
    els = { panel: container.querySelector('#phPanel'), tips: container.querySelector('#phTips'), banner: container.querySelector('#phBanner'), wrap: container.querySelector('#phWrap'),
      canvas: container.querySelector('#phCanvas'), loupe: container.querySelector('#phLoupe'), empty: container.querySelector('#phEmpty'), result: container.querySelector('#phResult'), print: container.querySelector('#phPrint') };
    els.tips.innerHTML = `<h2>Tipps für gute Messfotos</h2><ul class="tiplist">
      <li>Giebelseite <b>komplett</b> ins Bild, Schornsteinkopf gut sichtbar.</li>
      <li><b>Hauptkamera (1×)</b> verwenden – kein Ultraweitwinkel (0,5×), der verzerrt.</li>
      <li>Lieber etwas weiter weg stehen und heranzoomen als direkt vor dem Haus nach oben fotografieren.</li>
      <li>Bezugsrechteck: Giebelbreite (Traufe–Traufe) und Höhe bis Traufe vorher mit dem Laser messen.</li>
      <li>Schräg fotografieren ist in Ordnung: Firstlinie und eine Trauflinie der Längsseite sollten dann sichtbar sein.</li>
      <li>Für die Tiefenkorrektur: den <b>Fuß des Schornsteins</b> (wo er aus dem Dach kommt) mit aufs Bild nehmen – dazu von der Seite des Schornsteins aus etwas Abstand fotografieren.</li><li>Breite des Schornsteinkopfs bereithalten – dient als Kontrolle.</li></ul>`;
    bindPanel(container); bindCanvas();
    renderPanel();
    resize();
    if (window.ResizeObserver) new ResizeObserver(() => resize()).observe(els.wrap);
    if (!imgLoaded) loadStored(); else { fit(); draw(); renderResult(); }
  }

  async function loadStored() {
    try {
      const blob = await idb.get('photo');
      if (blob) { img = await createImageBitmap(blob); imgLoaded = true; fit(); }
    } catch (e) { /* kein Foto gespeichert */ }
    updateBanner(); draw(); renderResult();
  }

  async function loadFile(file) {
    if (!file) return;
    els.banner.textContent = 'Foto wird geladen …';
    let src;
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { src = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(file); }); }
    const max = 4096, k = Math.min(1, max / Math.max(src.width, src.height));
    const c = document.createElement('canvas');
    c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    img = c; imgLoaded = true;
    F.pts = {}; F.active = steps()[0].id; ctx.save();
    try { const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9)); await idb.set('photo', blob); } catch (e) { /* ohne Speicherung weiter */ }
    fit(); renderPanel(); draw(); renderResult();
  }

  /* ---------- Panel ---------- */
  function inp(k, sym, label, unit, hint, opt) {
    return `<div class="field"><div class="lbl"><b>${sym}</b>${ctx.esc(label)}${opt ? ' <span class="optional">(optional)</span>' : ''}</div>
      <div class="inwrap"><input data-pk="${k}" inputmode="decimal" autocomplete="off" value="${ctx.esc(F[k] ?? '')}"><span class="unit">${unit}</span></div>${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
  }
  function renderPanel() {
    const P = pts(), st = steps();
    if (!F.active || !st.some(s => s.id === F.active)) F.active = (st.find(s => !P[s.id]) || st[0]).id;
    let h = `<h2>Foto-Aufmaß</h2><p class="lead">Dachneigung, Abstände und Höhen aus einem Foto ermitteln – auch bei Schrägaufnahmen vom Boden.</p>
      <div class="seg" role="group"><button type="button" data-pmode="giebel" aria-pressed="${F.mode === 'giebel'}">Gebäudefoto</button><button type="button" data-pmode="plan" aria-pressed="${F.mode === 'plan'}">Bauplan / frontal</button></div>`;
    h += '<h3>Bezugsmaße</h3>';
    if (F.mode === 'giebel') {
      h += inp('W', 'b', 'Breite Bezugsrechteck = Giebelbreite (Traufe–Traufe)', 'm');
      h += inp('Ht', 'h', 'Höhe Bezugsrechteck (untere Ecken bis Traufe)', 'm');
      h += inp('wS', 'w', 'Breite Schornsteinkopf (vordere Fläche)', 'm', 'Für die Tiefenkorrektur bei Schrägfotos.', true);
    } else {
      h += inp('L', 'L', 'Länge der Maßstabsstrecke', 'm');
    }
    h += '<h3>Messpunkte</h3><div class="ph-steps">';
    let g = 0;
    for (const s of st) {
      if (s.g !== g) { g = s.g; h += `<div class="ph-group">${GROUPS[F.mode][g]}</div>`; }
      const done = !!P[s.id], act = F.active === s.id;
      h += `<button type="button" class="ph-step${done ? ' done' : ''}${act ? ' active' : ''}" data-step="${s.id}"><span class="dot" style="background:${COLOR[s.id]}"></span><span class="t">${s.label}${s.opt ? ' <span class="optional">(optional)</span>' : ''}</span><span class="st">${done ? '✓' : act ? 'jetzt' : ''}</span></button>`;
    }
    h += '</div><button type="button" class="addbtn" data-preset="1" style="border-style:solid;opacity:.85">Messpunkte zurücksetzen</button>';
    els.panel.innerHTML = h;
    updateBanner();
  }
  function updateBanner() {
    const s = steps().find(x => x.id === F.active);
    if (!imgLoaded) { els.banner.innerHTML = 'Zuerst ein Foto aufnehmen oder aus der Galerie wählen.'; return; }
    const isSet = s && pts()[s.id];
    els.banner.innerHTML = !s ? 'Alle Punkte gesetzt. Punkte zum Korrigieren verschieben.'
      : isSet ? `<span class="dot" style="background:${COLOR[s.id]}"></span><b>${s.label}</b> gesetzt – zum Korrigieren den Punkt ziehen oder an der richtigen Stelle neu tippen. <span class="sub">Zwei Finger = Zoom · Lupe beim Ziehen</span>`
      : `<span class="dot" style="background:${COLOR[s.id]}"></span><b>Tippen: ${s.label}</b> – ${s.hint} <span class="sub">Punkte lassen sich verschieben · zwei Finger = Zoom</span>`;
  }
  function bindPanel(container) {
    els.panel.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.pmode) { F.mode = b.dataset.pmode; F.active = ''; ctx.save(); renderPanel(); draw(); renderResult(); }
      else if (b.dataset.step) { F.active = b.dataset.step; ctx.save(); renderPanel(); draw(); }
      else if (b.dataset.preset) { F.pts[F.mode] = {}; F.active = ''; ctx.save(); renderPanel(); draw(); renderResult(); }
    });
    container.querySelector('#phBtns').addEventListener('change', e => { if (e.target.dataset.file) { loadFile(e.target.files[0]); e.target.value = ''; } });
    els.panel.addEventListener('input', e => { const k = e.target.dataset.pk; if (!k) return; F[k] = e.target.value; ctx.save(); renderResult(); });
    els.result.addEventListener('click', e => {
      const b = e.target.closest('button[data-to]');
      if (!b || !lastResult || lastResult.err) return;
      const r = lastResult, f = (v, d) => ctx.fmt(v, d).replace(/\./g, '');
      if (b.dataset.to === 'firstnah') {
        Object.assign(ctx.S.firstnah, { roof: 'sattel', alpha: f(r.alpha, 1), a: f(r.A), b: f(r.B), cIst: f(r.C) });
      } else {
        Object.assign(ctx.S.vdi, { roof: 'sattel', alpha: f(r.alpha, 1), a: f(r.A), bmode: 'b', b: f(r.W) });
      }
      ctx.go(b.dataset.to);
    });
    document.querySelector('.photo-layout').addEventListener('click', e => {
      const z = e.target.closest('button[data-z]');
      if (!z) return;
      if (z.dataset.z === 'fit') fit();
      else zoomAt(z.dataset.z === 'in' ? 1.4 : 1 / 1.4, els.canvas.width / 2, els.canvas.height / 2);
      draw();
    });
  }

  /* ---------- Canvas ---------- */
  function resize() {
    dpr = window.devicePixelRatio || 1;
    const w = els.wrap.clientWidth, h = els.wrap.clientHeight;
    const old = els.canvas.width;
    els.canvas.width = Math.round(w * dpr); els.canvas.height = Math.round(h * dpr);
    if (old !== els.canvas.width || !imgLoaded) fit();
    draw();
  }
  function fit() {
    if (!img) return;
    const cw = els.canvas.width, ch = els.canvas.height;
    if (!cw || !ch) return;
    view.s = Math.min(cw / img.width, ch / img.height);
    view.tx = (cw - img.width * view.s) / 2; view.ty = (ch - img.height * view.s) / 2;
  }
  function zoomAt(f, cx, cy) {
    const ns = Math.max(0.05, Math.min(view.s * f, 20));
    const ix = (cx - view.tx) / view.s, iy = (cy - view.ty) / view.s;
    view.s = ns; view.tx = cx - ix * ns; view.ty = cy - iy * ns;
  }
  const toC = p => [p[0] * view.s + view.tx, p[1] * view.s + view.ty];
  const toI = p => [(p[0] - view.tx) / view.s, (p[1] - view.ty) / view.s];

  function overlay(g, map, u, P) {
    const line = (a, b, col, dash, w) => { if (!P[a] || !P[b]) return; const A = map(P[a]), B = map(P[b]); g.beginPath(); g.setLineDash(dash ? [8 * u, 6 * u] : []); g.strokeStyle = col; g.lineWidth = (w || 2.5) * u; g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke(); };
    g.save();
    if (F.mode === 'giebel') {
      line('BL', 'BR', COLOR.BL); line('BR', 'TR', COLOR.BL); line('TR', 'TL', COLOR.BL); line('TL', 'BL', COLOR.BL);
      line('TL', 'F', COLOR.F, false, 3); line('F', 'TR', COLOR.F, false, 3);
      line('F', 'R2', COLOR.R2, true); line('E1', 'E2', COLOR.E1, true);
    } else {
      line('S1', 'S2', COLOR.S1, false, 3);
      line('TL', 'F', COLOR.F, false, 3); line('F', 'TR', COLOR.F, false, 3);
    }
    line('CL', 'CR', COLOR.CL, false, 3);
    g.setLineDash([]);
    for (const s of steps()) {
      const p = P[s.id]; if (!p) continue;
      const c = map(p), act = F.active === s.id;
      g.beginPath(); g.arc(c[0], c[1], (act ? 9 : 7) * u, 0, Math.PI * 2);
      g.fillStyle = COLOR[s.id]; g.fill(); g.lineWidth = 2 * u; g.strokeStyle = '#fff'; g.stroke();
      g.beginPath(); g.arc(c[0], c[1], 1.6 * u, 0, Math.PI * 2); g.fillStyle = '#000'; g.fill();
      g.font = `600 ${12 * u}px system-ui, sans-serif`;
      const t = s.label, tw = g.measureText(t).width;
      g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(c[0] + 11 * u, c[1] - 9 * u, tw + 8 * u, 18 * u);
      g.fillStyle = '#fff'; g.fillText(t, c[0] + 15 * u, c[1] + 4 * u);
    }
    g.restore();
  }
  function draw() {
    if (!els.canvas) return;
    const g = els.canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, els.canvas.width, els.canvas.height);
    els.empty.hidden = !!imgLoaded;
    if (!img) return;
    g.setTransform(view.s, 0, 0, view.s, view.tx, view.ty);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    overlay(g, toC, dpr, pts());
  }
  function snapshot() {
    if (!img) { els.print.removeAttribute('src'); return; }
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, c.width, c.height);
    overlay(g, p => [p[0] * k, p[1] * k], Math.max(1, c.width / 900), pts());
    els.print.src = c.toDataURL('image/jpeg', 0.85);
  }

  function drawLoupe(cp, ip) {
    const L = els.loupe, size = 150;
    L.hidden = false;
    L.width = size * dpr; L.height = size * dpr;
    let left = cp[0] / dpr - size / 2, top = cp[1] / dpr - size - 60;
    if (top < 4) top = cp[1] / dpr + 60;
    left = Math.max(4, Math.min(left, els.wrap.clientWidth - size - 4));
    L.style.left = left + 'px'; L.style.top = top + 'px';
    const g = L.getContext('2d');
    const z = Math.max(view.s * 3, 1.2) ; // Pixel im Lupenbild je Bildpixel (in Gerätepixeln)
    const r = (size * dpr) / z / 2;
    g.fillStyle = '#000'; g.fillRect(0, 0, L.width, L.height);
    g.imageSmoothingEnabled = false;
    g.drawImage(img, ip[0] - r, ip[1] - r, 2 * r, 2 * r, 0, 0, L.width, L.height);
    const m = L.width / 2;
    g.strokeStyle = '#ff3b30'; g.lineWidth = 1.5 * dpr;
    g.beginPath(); g.moveTo(m, m - 18 * dpr); g.lineTo(m, m - 5 * dpr); g.moveTo(m, m + 5 * dpr); g.lineTo(m, m + 18 * dpr);
    g.moveTo(m - 18 * dpr, m); g.lineTo(m - 5 * dpr, m); g.moveTo(m + 5 * dpr, m); g.lineTo(m + 18 * dpr, m); g.stroke();
  }
  const hideLoupe = () => { els.loupe.hidden = true; };

  function bindCanvas() {
    const cv = els.canvas, ptrs = new Map();
    let drag = null, gest = null;
    const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr]; };
    const hit = p => {
      const P = pts(); let best = null, bd = 26 * dpr;
      for (const s of steps()) { const q = P[s.id]; if (!q) continue; const d = dist(toC(q), p); if (d < bd) { bd = d; best = s.id; } }
      return best;
    };
    const clampI = p => [Math.max(0, Math.min(img.width, p[0])), Math.max(0, Math.min(img.height, p[1]))];
    cv.addEventListener('pointerdown', e => {
      if (!img) return;
      try { cv.setPointerCapture(e.pointerId); } catch (x) { /* */ }
      const p = pos(e); ptrs.set(e.pointerId, p);
      if (ptrs.size === 1) {
        const h = hit(p);
        /* Punkt wird erst verschoben, wenn tatsächlich gezogen wird – ein Tipp setzt sonst den offenen Punkt */
        if (h) drag = { id: h, pid: e.pointerId, start: p, moved: false, off: [toC(pts()[h])[0] - p[0], toC(pts()[h])[1] - p[1]] };
        else gest = { t: 'pan', last: p, start: p, moved: false };
      } else if (ptrs.size === 2) {
        drag = null; hideLoupe();
        const [a, b] = [...ptrs.values()];
        gest = { t: 'pinch', d: dist(a, b), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], s: view.s, tx: view.tx, ty: view.ty };
      }
    });
    cv.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return;
      const p = pos(e); ptrs.set(e.pointerId, p);
      if (drag && e.pointerId === drag.pid) {
        if (!drag.moved) {
          if (dist(p, drag.start) < 6 * dpr) return;
          drag.moved = true; F.active = drag.id; renderPanel();
        }
        const cp = [p[0] + drag.off[0], p[1] + drag.off[1]];
        const ip = clampI(toI(cp));
        pts()[drag.id] = ip; draw(); drawLoupe(toC(ip), ip);
      } else if (gest && gest.t === 'pan' && ptrs.size === 1) {
        if (!gest.moved && dist(p, gest.start) > 8 * dpr) gest.moved = true;
        if (gest.moved) { view.tx += p[0] - gest.last[0]; view.ty += p[1] - gest.last[1]; draw(); }
        gest.last = p;
      } else if (gest && gest.t === 'pinch' && ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()];
        const ns = Math.max(0.05, Math.min(gest.s * dist(a, b) / gest.d, 20));
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const ix = (gest.mid[0] - gest.tx) / gest.s, iy = (gest.mid[1] - gest.ty) / gest.s;
        view.s = ns; view.tx = mid[0] - ix * ns; view.ty = mid[1] - iy * ns; draw();
      }
    });
    const end = e => {
      if (!ptrs.has(e.pointerId)) return;
      const p = pos(e);
      if (drag && e.pointerId === drag.pid) {
        const d = drag; drag = null; hideLoupe();
        if (d.moved) { ctx.save(); renderResult(); }
        else if (e.type === 'pointerup') {
          if (F.active && !pts()[F.active]) placeActive(clampI(toI(p)));   // offener Punkt: setzen
          else { F.active = d.id; ctx.save(); renderPanel(); draw(); }      // gesetzter Punkt: auswählen
        }
      }
      else if (gest && gest.t === 'pan' && !gest.moved && ptrs.size === 1 && e.type === 'pointerup') placeActive(clampI(toI(p)));
      ptrs.delete(e.pointerId);
      if (ptrs.size === 1 && gest && gest.t === 'pinch') { const q = [...ptrs.values()][0]; gest = { t: 'pan', last: q, start: q, moved: true }; }
      else if (ptrs.size === 0) gest = null;
    };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('wheel', e => { if (!img) return; e.preventDefault(); const p = pos(e); zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, p[0], p[1]); draw(); }, { passive: false });
  }
  function placeActive(ip) {
    const P = pts(), st = steps();
    if (!F.active) return;
    P[F.active] = ip;
    const next = st.find(s => !P[s.id] && !s.opt) || st.find(s => !P[s.id]);
    F.active = next ? next.id : F.active;
    ctx.save(); renderPanel(); draw(); renderResult();
  }
  function renderPanelLight() { renderPanel(); }

  /* ---------- Ergebnis ---------- */
  function renderResult() {
    const fmt = ctx.fmt, n = ctx.num;
    let r;
    if (!imgLoaded) r = { err: 'Noch kein Foto vorhanden.' };
    else r = F.mode === 'giebel' ? computeGiebel(pts(), n(F.W), n(F.Ht), n(F.wS)) : computePlan(pts(), n(F.L));
    lastResult = r;
    if (r.err) { els.result.innerHTML = `<h2>Messergebnis</h2><div class="err">${ctx.esc(r.err)}</div>`; return; }
    /* Tippgenauigkeit: 0,1 % der Bilddiagonale (bei 4000 px Breite ca. 5 px) */
    const px = Math.max(1, Math.hypot(img.width, img.height) * 0.001);
    const fn = F.mode === 'giebel' ? (Q => computeGiebel(Q, n(F.W), n(F.Ht), n(F.wS))) : (Q => computePlan(Q, n(F.L)));
    const dev = uncertainty(fn, pts(), px) || {};
    const pm = (m, unit) => dev[m] !== undefined ? `<div class="pm">± ${unit === '°' ? fmt(dev[m], 1) + '°' : Math.max(1, Math.round(dev[m] * 100)) + ' cm'}</div>` : '';
    const big = (k, v, cls, unit, d, m) => `<div class="big ${cls || ''}"><div class="k">${k}</div><div class="v">${fmt(v, d)}<small>${unit || 'm'}</small></div>${m ? pm(m, unit) : ''}</div>`;
    let h = '<h2>Messergebnis</h2><div class="result">';
    h += big('Dachneigung α (Seite Schornstein)', r.alpha, 'main', '°', 1, 'alpha');
    h += big('A Abstand First – Schornstein', r.A, 'main', 'm', 2, 'A');
    h += big('B Abstand Traufe – Schornstein', r.B, '', 'm', 2, 'B');
    h += big('C Mündung über First', r.C, '', 'm', 2, 'C');
    h += big('lm Mündung über Dachfläche', r.lm, '', 'm', 2, 'lm');
    h += big('Giebelbreite b', r.W);
    h += big('Firsthöhe über Traufe', r.hF);
    h += '</div>';
    const chk = [
      { ok: r.A < r.B, t: 'A < B (horizontal näher am First als an der Traufe)' },
      { ok: r.C > r.A, t: 'C > A (vertikaler Abstand zum First größer als horizontaler)' },
      { ok: r.C >= 0.4, t: 'C ≥ 0,40 m über First' }
    ];
    h += '<ul class="checks">' + chk.map(c => `<li class="${c.ok ? 'ok' : 'bad'}"><span class="ic">${c.ok ? '✓' : '✕'}</span><span>${c.t}</span></li>`).join('') + '</ul>';
    const notes = r.warn.map(t => `<li>${ctx.esc(t)}</li>`).concat(r.info.map(t => `<li class="info">${ctx.esc(t)}</li>`));
    if (dev.A > 0.15 || dev.C > 0.15) notes.unshift('<li>Große Messunsicherheit: Punkte vergrößert (Zoom) genauer setzen, Linienpunkte weit auseinander wählen und – falls sichtbar – den Schornsteinfuß setzen.</li>');
    const crit = Math.min(Math.abs(r.B - r.A), Math.abs(r.C - r.A), Math.abs(r.C - 0.4));
    if (crit < Math.max(dev.A || 0, dev.C || 0)) notes.unshift('<li>Ergebnis liegt innerhalb der Messunsicherheit an einer Grenze – vor Ort nachmessen.</li>');
    notes.push('<li class="info">± Werte: Änderung, wenn ein Punkt um ' + Math.round(px) + ' Bildpunkte daneben gesetzt wird. Ungenaue Bezugsmaße kommen hinzu.</li>');
    h += '<ul class="notes">' + notes.join('') + '</ul>';
    h += `<div class="ph-transfer"><button type="button" class="ph-btn primary" data-to="firstnah">Werte in § 19 Firstnähe übernehmen →</button><button type="button" class="ph-btn" data-to="vdi">Werte in VDI 3781-4 übernehmen →</button></div>`;
    els.result.innerHTML = h;
  }

  window.addEventListener('beforeprint', () => { if (els.print && document.body.contains(els.print)) snapshot(); });
  root.PhotoTool = { mount, snapshot: () => snapshot(), _debug: () => ({ view, dpr, iw: img && img.width, ih: img && img.height, cw: els.canvas.width, ch: els.canvas.height }) };
})(this);
