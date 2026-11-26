/* Rechenkern – § 19 1. BImSchV und VDI 3781 Blatt 4 (2017-07), Einzelgebäude.
   Formeln übernommen aus:
   - "§ 19_Beurteilungshilfe_ABC-Tool.xlsx"
   - "Schornsteinhöhenberechnung VDI 3781 Blatt 4_Einzelgebäude_V1.10.xlsm" (LIV Bayern)
   Alle Längen in m, Winkel in Grad, Leistungen in kW. */
(function (root) {
  'use strict';
  const rad = d => d * Math.PI / 180;
  const tan = d => Math.tan(rad(d));
  const T20 = tan(20);
  const isNum = v => typeof v === 'number' && isFinite(v);

  /* ---------- VDI 3781-4: Dachneigungsfaktor f und Korrektur γ (α ≥ 20°) ----------
     Stützpunkte wie Tabellenblatt "Dachneigungsfaktor", linear interpoliert. */
  const F_PTS = [[20, 0.85], [30, 0.70], [45, 0.50], [60, 0.45], [90, 0.45]];
  const G_PTS = [[20, 0], [30, 0], [60, 20], [90, 20]];
  function interp(pts, x) {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      if (x <= x1) return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    }
    return pts[pts.length - 1][1];
  }
  const fFactor = a => a < 20 ? 0.85 * a / 20 : interp(F_PTS, a);
  const gammaCorr = a => a < 20 ? 0 : interp(G_PTS, a);

  /* Additiver Term HÜ nach Feuerungswärmeleistung / Nennleistung */
  function addTerm(q) {
    if (!isNum(q) || q <= 0) return { err: 'Bitte Leistung eingeben.' };
    /* VDI 3781 Blatt 4, Tabelle 1 */
    if (q <= 400) return { hu: 0.4 };
    if (q < 1000) return { hu: 1.0 };
    return { hu: 3.0 };
  }

  function need(obj, keys) {
    const miss = keys.filter(k => !isNum(obj[k]));
    return miss.length ? miss : null;
  }

  /* ===================== VDI 3781 Blatt 4 ===================== */
  function finishVdi(r, a, alphaSurface, hu) {
    if (a <= 0.1) {
      r.steps.push({ k: 'a ≤ 0,10 m', v: null, t: 'Mündung praktisch im First: HA1 = HÜ' });
      r.HS1 = 0;
    } else {
      r.HS1 = Math.min(r.H1, r.H2);
      r.steps.push({ k: 'HS1 = min(H1; H2)', v: r.HS1 });
    }
    r.HA1 = r.HS1 + hu;
    r.steps.push({ k: 'HA1 = HS1 + HÜ (über First)', v: r.HA1 });
    r.HDachhaut = r.HA1 + tan(alphaSurface) * a;
    r.steps.push({ k: 'Höhe über Dachhaut = HA1 + a·tan α', v: r.HDachhaut });
    return r;
  }

  const vdi = {};

  /* Symmetrisches Satteldach (α ≥ 20° bzw. 0° < α < 20°) */
  vdi.sattel = function (p) {
    const r = { steps: [], warn: [] };
    const miss = need(p, ['alpha', 'a', 'q']);
    if (miss) return { err: 'Eingaben fehlen.' };
    const { alpha, a } = p;
    if (alpha <= 0 || alpha >= 90) return { err: 'Dachneigung muss zwischen 0° und 90° liegen. Für 0° bitte „Flachdach“ wählen.' };
    const t = addTerm(p.q); if (t.err) return { err: t.err };
    const hu = t.hu; r.hu = hu;
    r.steps.push({ k: 'Additiver Term HÜ', v: hu });
    if (alpha >= 20) {
      let hd;
      if (p.mode === 'hdach' && isNum(p.hdach)) hd = p.hdach;
      else if (isNum(p.b)) hd = tan(alpha) * p.b / 2;
      else return { err: 'Bitte Giebelbreite b oder Dachhöhe HDach eingeben.' };
      const f = fFactor(alpha), g = gammaCorr(alpha);
      r.f = f; r.gamma = g; r.HDach = hd; r.branch = '≥20';
      r.steps.push({ k: 'Dachneigungsfaktor f', v: f, u: '' });
      r.steps.push({ k: 'Dachneigungskorrektur γ', v: g, u: '°' });
      r.steps.push({ k: 'HDach', v: hd });
      r.H1 = a * tan(alpha - g);
      r.steps.push({ k: 'H1 = a·tan(α − γ)', v: r.H1 });
      r.H2 = f * hd;
      r.steps.push({ k: 'H2 = f·HDach', v: r.H2 });
    } else {
      if (!isNum(p.b)) return { err: 'Bei Dachneigung < 20° wird die Giebelbreite b benötigt.' };
      const b = p.b, f = fFactor(alpha), hd = tan(alpha) * b / 2;
      r.f = f; r.HDach = hd; r.branch = '<20';
      r.steps.push({ k: 'f = 0,85·α/20', v: f, u: '' });
      r.steps.push({ k: 'HDach = tan α·b/2', v: hd });
      r.H1 = (a + b / 2) * T20 - hd;
      r.steps.push({ k: 'H1 = (a + b/2)·tan 20° − HDach', v: r.H1 });
      r.H2 = (1 + f) * (b / 2) * T20 - hd;
      r.steps.push({ k: 'H2 = (1 + f)·(b/2)·tan 20° − HDach', v: r.H2 });
      r.warn.push('Dachneigung unter 20°: Berechnung über fiktiven 20°-First.');
    }
    return finishVdi(r, a, alpha, hu);
  };

  /* Flachdach */
  vdi.flach = function (p) {
    const r = { steps: [], warn: [] };
    if (need(p, ['b', 'h', 'q'])) return { err: 'Eingaben fehlen.' };
    const t = addTerm(p.q); if (t.err) return { err: t.err };
    const hu = t.hu, G = 1.3; r.hu = hu;
    r.steps.push({ k: 'Additiver Term HÜ', v: hu });
    const hd = T20 * p.b / 2;
    r.HDach = hd;
    r.steps.push({ k: 'fiktive Dachhöhe HDach = tan 20°·b/2', v: hd });
    /* VDI 3781-4 Gl. (8): HA1,F = G·H^(2/3) + HÜ  (Excel-Vorlage rechnete G·(H^(2/3) + HÜ)) */
    r.HA_a = G * Math.pow(p.h, 2 / 3) + hu;
    r.steps.push({ k: 'HA1,F = G·H^(2/3) + HÜ, G = 1,3 m^(1/3)', v: r.HA_a });
    r.HA_excel = G * (Math.pow(p.h, 2 / 3) + hu);
    r.HA_b = hd + hu;
    r.steps.push({ k: 'HA,b = HDach + HÜ', v: r.HA_b });
    r.HA1 = Math.min(r.HA_a, r.HA_b);
    r.steps.push({ k: 'HA1 = kleinerer Wert (über Dachfläche)', v: r.HA1 });
    r.HDachhaut = r.HA1;
    if (r.HA1 > p.h) r.warn.push('Mündungshöhe über Dach größer als die Gebäudehöhe: Gesamthöhe über 2 × Gebäudehöhe – Plausibilität prüfen.');
    if (Math.abs(r.HA_excel - r.HA_a) > 0.005 && r.HA_a < r.HA_b)
      r.warn.push({ i: 1, t: 'Hinweis: Die Excel-Vorlage (LIV Bayern V1.10) ergibt hier ' + fmt(Math.min(r.HA_excel, r.HA_b)) + ' m, weil sie HÜ in Gl. (8) mit G multipliziert. Gerechnet wird hier nach Gl. (8) der Richtlinie: G·H^(2/3) + HÜ.' });
    return r;
  };

  /* Asymmetrisches Satteldach – maßgebliche Dachseite mit Winkel αc und Breite b1 */
  vdi.asym = function (p) {
    const r = { steps: [], warn: [] };
    if (need(p, ['alpha1', 'alpha2', 'a', 'q'])) return { err: 'Eingaben fehlen.' };
    const ac = p.useAlpha1 ? p.alpha1 : p.alpha2;
    if (ac <= 0 || ac >= 90) return { err: 'Berechnungswinkel muss zwischen 0° und 90° liegen.' };
    const t = addTerm(p.q); if (t.err) return { err: t.err };
    const hu = t.hu, a = p.a; r.hu = hu; r.alphaC = ac;
    r.steps.push({ k: 'Berechnungswinkel', v: ac, u: '°' });
    r.steps.push({ k: 'Additiver Term HÜ', v: hu });
    const f = fFactor(ac); r.f = f;
    let hd;
    if (p.mode === 'hdach' && isNum(p.hdach) && ac >= 20) hd = p.hdach;
    else if (isNum(p.b1)) hd = tan(ac) * p.b1;
    else return { err: 'Bitte Breite b1 (oder bei ≥ 20° die Dachhöhe) eingeben.' };
    r.HDach = hd;
    r.steps.push({ k: ac < 20 ? 'f = 0,85·α/20' : 'Dachneigungsfaktor f', v: f, u: '' });
    r.steps.push({ k: 'HDach', v: hd });
    if (ac < 20) {
      const b1 = p.b1;
      r.H1 = (a + b1) * T20 - hd;
      r.steps.push({ k: 'H1 = (a1 + b1)·tan 20° − HDach', v: r.H1 });
      r.H2 = (1 + f) * b1 * T20 - hd;
      r.steps.push({ k: 'H2 = (1 + f)·b1·tan 20° − HDach', v: r.H2 });
    } else {
      const g = gammaCorr(ac); r.gamma = g;
      r.steps.push({ k: 'Dachneigungskorrektur γ', v: g, u: '°' });
      r.H1 = a * tan(ac - g);
      r.steps.push({ k: 'H1 = a1·tan(α − γ)', v: r.H1 });
      r.H2 = f * hd;
      r.steps.push({ k: 'H2 = f·HDach', v: r.H2 });
    }
    r.warn.push({ i: 1, t: 'Die Wahl der Berechnungsseite folgt der Excel-Vorlage (LIV Bayern). Die Breite b1 statt b/2 ist durch veröffentlichte Gutachten bestätigt; welche Dachseite maßgeblich ist, bitte im Normtext prüfen.' });
    return finishVdi(r, a, ac, hu);
  };

  /* Pultdach (α ≥ 20° und < 20° mit Interpolationsparameter c) */
  vdi.pult = function (p) {
    const r = { steps: [], warn: [] };
    if (need(p, ['alpha', 'a', 'b', 'q'])) return { err: 'Eingaben fehlen.' };
    const { alpha, a, b } = p;
    if (alpha <= 0 || alpha >= 90) return { err: 'Dachneigung muss zwischen 0° und 90° liegen.' };
    const t = addTerm(p.q); if (t.err) return { err: t.err };
    const hu = t.hu; r.hu = hu;
    r.steps.push({ k: 'Additiver Term HÜ', v: hu });
    const c = alpha >= 20 ? 0 : (b / 2 - a) * (1 - alpha / 20);
    r.c = c;
    r.HDach = (p.mode === 'hdach' && isNum(p.hdach)) ? p.hdach : tan(alpha) * b;
    r.steps.push({ k: 'Interpolationsparameter c', v: c });
    r.H1 = (a + c) * T20;
    r.steps.push({ k: 'H1 = (a + c)·tan 20°', v: r.H1 });
    r.H2 = (b / 2) * T20;
    r.steps.push({ k: 'H2 = (b/2)·tan 20°', v: r.H2 });
    return finishVdi(r, a, alpha, hu);
  };

  /* Mansarddach (αO ≥ 20°) */
  vdi.mansard = function (p) {
    const r = { steps: [], warn: [] };
    if (need(p, ['alphaO', 'alphaU', 'bO', 'b', 'a', 'q'])) return { err: 'Eingaben fehlen.' };
    const { alphaO, alphaU, bO, b, a } = p;
    if (alphaO < 20) return { err: 'αO muss mindestens 20° betragen.' };
    if (alphaU < 20) return { err: 'αU unter 20° ist im Verfahren (Excel-Vorlage) nicht vorgesehen.' };
    if (!(bO > 0 && bO < b)) return { err: 'bO muss größer 0 und kleiner als b sein.' };
    const t = addTerm(p.q); if (t.err) return { err: t.err };
    const hu = t.hu; r.hu = hu;
    r.steps.push({ k: 'Additiver Term HÜ', v: hu });
    const fO = fFactor(alphaO), gO = gammaCorr(alphaO), fU = fFactor(alphaU), gU = gammaCorr(alphaU);
    r.steps.push({ k: 'fO / γO', v: fO, u: ' / ' + gO.toFixed(2) + '°' });
    r.steps.push({ k: 'fU / γU', v: fU, u: ' / ' + gU.toFixed(2) + '°' });
    const hdO = (b / 2) * tan(alphaO), hdU = (b / 2) * tan(alphaU);
    r.steps.push({ k: 'HDach,αO = b/2·tan αO', v: hdO });
    r.steps.push({ k: 'HDach,αU = b/2·tan αU', v: hdU });
    const H1O = a * tan(alphaO - gO), H2O = fO * hdO, H1U = a * tan(alphaU - gU), H2U = fU * hdU;
    r.steps.push({ k: 'H1,O = a·tan(αO − γO)', v: H1O });
    r.steps.push({ k: 'H2,O = fO·HDach,αO', v: H2O });
    r.steps.push({ k: 'H1,U = a·tan(αU − γU)', v: H1U });
    r.steps.push({ k: 'H2,U = fU·HDach,αU', v: H2U });
    const w = bO / b;
    r.H1 = w * H1O + (1 - w) * H1U;
    r.steps.push({ k: 'H1 = (bO/b)·H1,O + (1 − bO/b)·H1,U', v: r.H1 });
    r.H2 = w * H2O + (1 - w) * H2U;
    r.steps.push({ k: 'H2 = (bO/b)·H2,O + (1 − bO/b)·H2,U', v: r.H2 });
    r.warn.push({ i: 1, t: 'Gewichtung über bO/b aus der Excel-Vorlage (LIV Bayern) übernommen – in frei zugänglichen Quellen nicht nachprüfbar; im Zweifel mit dem Normtext abgleichen.' });
    if (a > bO / 2) r.warn.push('Der Schornstein liegt außerhalb des oberen Dachteils (a > bO/2) – Ergebnis kritisch prüfen.');
    return finishVdi(r, a, alphaO, hu);
  };

  /* ===================== § 19 Abs. 1 – Firstnähe (ABC-Tool) ===================== */
  function firstnah(p) {
    const r = { steps: [], warn: [], checks: [] };
    const roof = p.roof; // 'sattel' | 'flach'
    if (roof === 'flach') {
      if (need(p, ['d'])) return { err: 'Bitte Länge der kurzen Gebäudeseite D eingeben.' };
      const F = (p.d / 2) * T20;
      r.F = F; r.Cmin = 0.4;
      r.steps.push({ k: 'F = D/2·tan 20° (fiktiver First über Dachfläche)', v: F });
      r.lm = F + 0.4;
      r.steps.push({ k: 'lm = F + 0,40 m', v: r.lm });
      r.checks.push({ ok: null, t: 'Kriterien A < B und A < C entfallen beim Flachdach – die ermittelte Höhe gilt für die gesamte Dachfläche (Betrachtung nach VDI 3781 Blatt 4).' });
    } else {
      if (need(p, ['alpha', 'a'])) return { err: 'Bitte Dachneigung α und Abstand A eingeben.' };
      const { alpha, a, b } = p;
      if (alpha <= 0 || alpha >= 90) return { err: 'Dachneigung muss zwischen 0° und 90° liegen. Für 0° bitte „Flachdach“ wählen.' };
      if (alpha < 20 && !isNum(b)) return { err: 'Bei Dachneigung unter 20° wird B benötigt: Der fiktive 20°-First ergibt sich aus der Dachbreite A + B.' };
      r.hasB = isNum(b);
      const Cmin = Math.max(a + 0.01, 0.4);
      r.Cmin = Cmin;
      r.steps.push({ k: 'C min = max(A + 0,01; 0,40)', v: Cmin });
      if (alpha >= 20) {
        r.lm = a * tan(alpha) + Cmin;
        r.steps.push({ k: 'lm = A·tan α + C', v: r.lm });
      } else {
        r.lx = (a + b) * T20 + Cmin;
        r.steps.push({ k: 'lx = (A + B)·tan 20° + C (über Traufe, fiktives Dach)', v: r.lx });
        r.lm = r.lx - b * tan(alpha);
        r.steps.push({ k: 'lm = lx − B·tan α', v: r.lm });
        r.warn.push('Dachneigung unter 20°: Höhe auf fiktiven First mit 20° bezogen (§ 19 Abs. 1 Satz 3).');
      }
      if (r.hasB) r.checks.push({ ok: a < b, t: 'A < B – horizontaler Abstand zum First kleiner als zur Traufe' });
      else r.checks.push({ ok: null, t: 'A < B nicht geprüft – B nicht angegeben. Für die Firstnähe muss der Schornstein näher am First als an der Traufe liegen.' });
      if (isNum(p.cIst)) {
        r.checks.push({ ok: p.cIst > a, t: 'C > A – vertikaler Abstand zum First (' + fmt(p.cIst) + ' m) größer als horizontaler Abstand' });
        r.checks.push({ ok: p.cIst >= 0.4, t: 'C ≥ 0,40 m über First' });
      } else {
        r.checks.push({ ok: true, t: 'C > A und C ≥ 0,40 m – erfüllt mit erforderlicher Mindesthöhe C = ' + fmt(Cmin) + ' m' });
      }
    }
    if (r.lm > 3) r.warn.push('lm über 3,00 m: Anforderungen an freistehende Schornsteine beachten.');
    return r;
  }

  /* ===================== § 19 Abs. 1 Satz 5 / Abs. 2 Nr. 2 – Umkreisregel ===================== */
  function umkreisRule(q, fall) {
    if (!isNum(q) || q <= 0) return { err: 'Bitte Gesamtwärmeleistung eingeben.' };
    if (fall === 'bestand') {
      const extra = Math.max(0, Math.ceil((q - 50) / 50));
      return { radius: Math.min(15 + 2 * extra, 40), dh: 1.0,
        src: '§ 19 Abs. 2 Nr. 2: 15 m bis 50 kW, +2 m je weitere angefangene 50 kW, max. 40 m; Überragung 1 m' };
    }
    if (q <= 50) return { radius: 15, dh: 1, src: '§ 19 Abs. 1 Satz 5 Nr. 1' };
    if (q <= 100) return { radius: 17, dh: 2, src: '§ 19 Abs. 1 Satz 5 Nr. 2' };
    if (q <= 150) return { radius: 19, dh: 3, src: '§ 19 Abs. 1 Satz 5 Nr. 3' };
    if (q <= 200) return { radius: 21, dh: 3, src: '§ 19 Abs. 1 Satz 5 Nr. 4' };
    return { radius: null, dh: null, vdiTab3: true, src: '§ 19 Abs. 1 Satz 5 Nr. 5: Umkreis und Mindesthöhe nach VDI 3781 Blatt 4, Tabelle 3' };
  }

  function umkreis(p) {
    const rule = umkreisRule(p.q, p.fall);
    if (rule.err) return { err: rule.err };
    const r = { rule, rows: [], warn: [] };
    let radius = rule.radius, dh = rule.dh;
    if (rule.vdiTab3) {
      if (!isNum(p.radiusMan) || !isNum(p.dhMan)) return { rule, needManual: true, rows: [], warn: [] };
      radius = p.radiusMan; dh = p.dhMan;
    }
    r.radius = radius; r.dh = dh;
    let req = null;
    for (const o of (p.openings || [])) {
      if (!isNum(o.dist) || !isNum(o.top)) continue;
      const inside = o.dist <= radius;
      const need = o.top + dh;
      const row = { name: o.name || 'Öffnung', dist: o.dist, top: o.top, inside, need };
      if (inside) {
        req = req === null ? need : Math.max(req, need);
        if (isNum(p.mouth)) row.ok = p.mouth >= need;
      }
      r.rows.push(row);
    }
    r.req = req;
    if (isNum(p.mouth) && req !== null) r.ok = p.mouth >= req;
    return r;
  }

  /* ===================== § 19 Abs. 2 Nr. 1 – Bestand / wesentliche Änderung ===================== */
  function bestand(p) {
    if (need(p, ['alpha'])) return { err: 'Bitte Dachneigung eingeben.' };
    const r = { checks: [], warn: [] };
    const { alpha } = p;
    const okFirst = isNum(p.hFirst) ? p.hFirst >= 0.4 : null;
    r.checks.push({ ok: okFirst, t: 'Mündung überragt den First um mind. 0,40 m' + (isNum(p.hFirst) ? ' (vorhanden: ' + fmt(p.hFirst) + ' m)' : ' – keine Angabe') });
    let okAlt = null;
    if (alpha <= 20) {
      okAlt = isNum(p.dRoof) ? p.dRoof >= 1.0 : null;
      r.checks.push({ ok: okAlt, t: 'oder: Abstand von der Dachfläche mind. 1,00 m' + (isNum(p.dRoof) ? ' (vorhanden: ' + fmt(p.dRoof) + ' m)' : ' – keine Angabe') });
    } else {
      if (isNum(p.lm) && !isNum(p.dHor)) {
        r.dHorCalc = p.lm / tan(alpha);
      }
      const dh = isNum(p.dHor) ? p.dHor : r.dHorCalc;
      okAlt = isNum(dh) ? dh >= 2.3 : null;
      r.checks.push({ ok: okAlt, t: 'oder: horizontaler Abstand von der Dachfläche mind. 2,30 m' + (isNum(dh) ? ' (' + (isNum(p.dHor) ? 'vorhanden' : 'aus lm berechnet') + ': ' + fmt(dh) + ' m)' : ' – keine Angabe') });
    }
    r.ok = (okFirst === true || okAlt === true) ? true : (okFirst === false && (okAlt === false || okAlt === null)) || (okAlt === false && okFirst === null) ? false : null;
    return r;
  }

  function fmt(v, d) {
    if (!isNum(v)) return '–';
    return v.toLocaleString('de-DE', { minimumFractionDigits: d ?? 2, maximumFractionDigits: d ?? 2 });
  }

  const api = { vdi, firstnah, umkreis, umkreisRule, bestand, fFactor, gammaCorr, addTerm, fmt, tan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Calc = api;
})(this);
