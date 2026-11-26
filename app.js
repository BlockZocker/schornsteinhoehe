/* Oberfläche – Schornsteinhöhe (offline PWA) */
(function () {
  'use strict';
  const VERSION = '1.1.2';
  const C = window.Calc;
  const fmt = C.fmt;
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = v => { if (v === undefined || v === null) return undefined; const s = String(v).trim().replace(',', '.'); if (s === '') return undefined; const n = Number(s); return isFinite(n) ? n : NaN; };

  /* ---------------- Zustand ---------------- */
  const KEY = 'schornsteinhoehe-v1';
  const DEFAULTS = {
    tab: 'firstnah',
    obj: { date: new Date().toISOString().slice(0, 10) },
    firstnah: { roof: 'sattel', alpha: '35', a: '1', b: '4', cIst: '', d: '10' },
    umkreis: { fall: 'neu', q: '15', mouth: '9,5', radiusMan: '', dhMan: '',
      openings: [{ name: 'Fenster Nachbar Nord', dist: '12', top: '7,8' }, { name: 'Dachfenster Nachbar Ost', dist: '18', top: '8,6' }] },
    bestand: { alpha: '30', hFirst: '', dRoof: '', lm: '1,5', dHor: '' },
    foto: { mode: 'giebel', pts: {}, active: '', W: '', Ht: '', wS: '', L: '' },
    vdi: { roof: 'sattel', alpha: '35', a: '2', bmode: 'b', b: '10', hdach: '', q: '15', h: '6', alpha1: '30', alpha2: '45', side: 'a1', b1: '6', alphaO: '30', alphaU: '70', bO: '6' }
  };
  let S;
  try { S = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { S = {}; }
  for (const k of Object.keys(DEFAULTS)) {
    if (typeof DEFAULTS[k] === 'object') S[k] = Object.assign({}, DEFAULTS[k], S[k] || {});
    else if (S[k] === undefined) S[k] = DEFAULTS[k];
  }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ohne Speicher weiter */ } };

  /* ---------------- Dachform-Symbole ---------------- */
  const ICON = {
    sattel: '<svg viewBox="0 0 56 34"><path d="M4 30V18L28 4L52 18V30Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>',
    flach: '<svg viewBox="0 0 56 34"><path d="M6 30V12H50V30Z" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M6 12L28 4L50 12" fill="none" stroke="currentColor" stroke-dasharray="3 3"/></svg>',
    pult: '<svg viewBox="0 0 56 34"><path d="M6 30V4L50 18V30Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>',
    asym: '<svg viewBox="0 0 56 34"><path d="M4 30V20L36 4L52 20V30Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>',
    mansard: '<svg viewBox="0 0 56 34"><path d="M4 30V22L12 10L28 4L44 10L52 22V30Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>'
  };
  const ROOFNAME = { sattel: 'Satteldach', flach: 'Flachdach', pult: 'Pultdach', asym: 'Asym. Satteldach', mansard: 'Mansarddach' };

  /* ---------------- Feldbausteine ---------------- */
  function field(mod, k, sym, label, unit, hint, opt) {
    const v = S[mod][k] ?? '';
    return `<div class="field"><div class="lbl">${sym ? `<b>${sym}</b>` : ''}${esc(label)}${opt ? ' <span class="optional">(optional)</span>' : ''}</div>
      <div class="inwrap"><input data-m="${mod}" data-k="${k}" inputmode="decimal" enterkeyhint="next" autocomplete="off" value="${esc(v)}" aria-label="${esc(label)}"><span class="unit">${unit}</span></div>
      ${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
  }
  function seg(mod, k, opts) {
    return `<div class="seg" role="group">${opts.map(([val, txt]) => `<button type="button" data-seg="${mod}.${k}" data-val="${val}" aria-pressed="${S[mod][k] === val}">${txt}</button>`).join('')}</div>`;
  }
  function roofPick(mod, roofs) {
    return `<div class="roofpick">${roofs.map(r => `<button type="button" data-roof="${mod}" data-val="${r[0]}" aria-pressed="${S[mod].roof === r[0]}">${ICON[r[1] || r[0]]}<span>${r[2] || ROOFNAME[r[0]]}</span></button>`).join('')}</div>`;
  }
  const resetBtn = mod => `<button type="button" class="addbtn" data-reset="${mod}" style="border-style:solid;opacity:.8">Eingaben leeren</button>`;

  /* ---------------- Skizzen-Engine (Weltkoordinaten in m, y nach oben) ---------------- */
  function drawSketch(items, opt = {}) {
    const W = 640, H = opt.h || 380, M = 46;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const ext = (x, y) => { if (!isFinite(x) || !isFinite(y)) return; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
    for (const it of items) {
      if (it.pts) it.pts.forEach(p => ext(p[0], p[1]));
      if (it.t === 'rect') { ext(it.x, it.y); ext(it.x + it.w, it.y + it.h); }
      if (it.t === 'line') { ext(it.x1, it.y1); ext(it.x2, it.y2); }
      if (it.t === 'vdim') { ext(it.x, it.y1); ext(it.x, it.y2); }
      if (it.t === 'hdim') { ext(it.x1, it.y); ext(it.x2, it.y); }
      if (it.t === 'circle') { ext(it.x - it.r, it.y - it.r); ext(it.x + it.r, it.y + it.r); }
      if (it.t === 'pt') ext(it.x, it.y);
    }
    if (!isFinite(x0)) return '';
    const sc = Math.min((W - 2 * M) / Math.max(x1 - x0, 0.1), (H - 2 * M) / Math.max(y1 - y0, 0.1));
    const ox = (W - (x1 - x0) * sc) / 2, oy = (H - (y1 - y0) * sc) / 2;
    const X = x => ox + (x - x0) * sc, Y = y => H - oy - (y - y0) * sc;
    const P = pts => pts.map(p => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' ');
    let out = '';
    const arrow = (x, y, dir) => { const s = 6; const d = { up: [[0, 0], [-s / 2, s], [s / 2, s]], down: [[0, 0], [-s / 2, -s], [s / 2, -s]], left: [[0, 0], [s, -s / 2], [s, s / 2]], right: [[0, 0], [-s, -s / 2], [-s, s / 2]] }[dir]; return `<polygon points="${d.map(p => (x + p[0]) + ',' + (y + p[1])).join(' ')}" fill="var(--dim)"/>`; };
    for (const it of items) {
      switch (it.t) {
        case 'poly': out += `<polygon class="${it.c}" points="${P(it.pts)}"/>`; break;
        case 'pl': out += `<polyline class="${it.c}" points="${P(it.pts)}"/>`; break;
        case 'rect': out += `<rect class="${it.c}" x="${X(it.x)}" y="${Y(it.y + it.h)}" width="${it.w * sc}" height="${it.h * sc}"/>`; break;
        case 'line': out += `<line class="${it.c}" x1="${X(it.x1)}" y1="${Y(it.y1)}" x2="${X(it.x2)}" y2="${Y(it.y2)}"/>`; break;
        case 'vdim': {
          const x = X(it.x) + (it.dx || 0), ya = Y(it.y1), yb = Y(it.y2);
          if (Math.abs(ya - yb) < 4) break;
          const top = Math.min(ya, yb), bot = Math.max(ya, yb);
          out += `<line class="sk-dim" x1="${x}" y1="${top}" x2="${x}" y2="${bot}"/>` + arrow(x, top, 'up') + arrow(x, bot, 'down');
          const anchor = it.side === 'l' ? 'end' : 'start', tx = x + (it.side === 'l' ? -6 : 6);
          out += `<text class="sk-dimtext" x="${tx}" y="${(top + bot) / 2 + 4}" text-anchor="${anchor}">${esc(it.label)}</text>`;
          break;
        }
        case 'hdim': {
          const y = Y(it.y) + (it.dy || 0), xa = X(it.x1), xb = X(it.x2);
          if (Math.abs(xa - xb) < 4) break;
          const l = Math.min(xa, xb), r = Math.max(xa, xb);
          out += `<line class="sk-dim" x1="${l}" y1="${y}" x2="${r}" y2="${y}"/>` + arrow(l, y, 'left') + arrow(r, y, 'right');
          out += `<text class="sk-dimtext" x="${(l + r) / 2}" y="${y - 6}" text-anchor="middle">${esc(it.label)}</text>`;
          break;
        }
        case 'text': out += `<text class="${it.c || 'sk-label'}" x="${X(it.x) + (it.dx || 0)}" y="${Y(it.y) + (it.dy || 0)}" text-anchor="${it.a || 'start'}">${esc(it.s)}</text>`; break;
        case 'circle': out += `<circle class="${it.c}" cx="${X(it.x)}" cy="${Y(it.y)}" r="${it.r * sc}"/>`; break;
        case 'pt': out += `<circle class="${it.c}" cx="${X(it.x)}" cy="${Y(it.y)}" r="${it.r || 6}"/>` + (it.s ? `<text class="sk-label" x="${X(it.x) + 9}" y="${Y(it.y) + 4}">${esc(it.s)}</text>` : ''); break;
      }
    }
    return `<svg class="sketch" viewBox="0 0 ${W} ${H}" role="img" aria-label="Skizze">${out}</svg>`;
  }

  /* Gebäude-Grundelemente */
  function building(roofPts, xL, xR, wallH) {
    return [
      { t: 'rect', c: 'sk-wall', x: xL, y: -wallH, w: xR - xL, h: wallH },
      { t: 'line', c: 'sk-ground', x1: xL - (xR - xL) * 0.08, y1: -wallH, x2: xR + (xR - xL) * 0.08, y2: -wallH },
      { t: 'poly', c: 'sk-roof', pts: roofPts }
    ];
  }
  function chimney(x, roofY, mouthY, span) {
    const w = Math.max(0.3, span * 0.035);
    return [{ t: 'rect', c: 'sk-chim', x: x - w / 2, y: roofY - 0.4, w, h: mouthY - roofY + 0.4 }, { t: 'line', c: 'sk-dim', x1: x - w, y1: mouthY, x2: x + w, y2: mouthY }];
  }

  /* ---------------- Module ---------------- */
  const MOD = {};

  /* ===== § 19 Abs. 1 – Firstnähe ===== */
  MOD.firstnah = {
    title: '§ 19 Abs. 1 1. BImSchV – firstnahe Anordnung',
    form() {
      const s = S.firstnah;
      let h = `<div class="card"><h2>Firstnahe Anordnung</h2><p class="lead">Feuerungsanlagen für feste Brennstoffe, errichtet nach dem 31.12.2021. Die Mündung muss firstnah liegen und den First um mind. 40 cm überragen.</p>`;
      h += roofPick('firstnah', [['sattel', 'sattel', 'Geneigtes Dach'], ['flach', 'flach', 'Flachdach']]);
      h += '<h3>Eingaben</h3>';
      if (s.roof === 'flach') {
        h += field('firstnah', 'd', 'D', 'Länge der kurzen Gebäudeseite', 'm');
      } else {
        h += field('firstnah', 'alpha', 'α', 'Dachneigung', '°', 'Unter 20° wird automatisch mit fiktivem 20°-First gerechnet.');
        h += field('firstnah', 'a', 'A', 'Horizontaler Abstand First – Mitte Mündung', 'm');
        h += field('firstnah', 'b', 'B', 'Horizontaler Abstand Traufe – Mitte Mündung', 'm', 'Nur für die Prüfung A < B – ab 20° Dachneigung optional, unter 20° erforderlich.', true);
        h += field('firstnah', 'cIst', 'C', 'Vorhandene Höhe der Mündung über First', 'm', 'Leer lassen, um die Mindesthöhe zu ermitteln.', true);
      }
      return h + resetBtn('firstnah') + '</div>';
    },
    compute() {
      const s = S.firstnah;
      return C.firstnah({ roof: s.roof, alpha: num(s.alpha), a: num(s.a), b: num(s.b), d: num(s.d), cIst: num(s.cIst) });
    },
    sketch(r) {
      const s = S.firstnah;
      if (s.roof === 'flach') {
        const D = num(s.d), F = r.F, wall = Math.max(1.4, D * 0.15);
        const items = building([[0, 0], [D, 0], [D, 0.25], [0, 0.25]], 0, D, wall);
        items.push({ t: 'pl', c: 'sk-fict', pts: [[0, 0], [D / 2, F], [D, 0]] });
        items.push({ t: 'line', c: 'sk-ref', x1: 0, y1: F, x2: D, y2: F });
        const cx = D * 0.82, mouth = F + 0.4;
        items.push(...chimney(cx, 0.25, mouth, D));
        items.push({ t: 'vdim', x: cx, y1: 0.25, y2: mouth, label: 'lm = ' + fmt(r.lm) + ' m', dx: 18 });
        items.push({ t: 'vdim', x: D / 2, y1: 0.25, y2: F, label: 'F = ' + fmt(F) + ' m', dx: 0, side: 'l' });
        items.push({ t: 'hdim', x1: 0, x2: D, y: -wall, dy: 22, label: 'D = ' + fmt(D) + ' m' });
        items.push({ t: 'text', x: D / 2, y: F, dy: -8, a: 'middle', s: 'fiktiver First 20°' });
        return { svg: drawSketch(items), legend: true };
      }
      const al = num(s.alpha), A = num(s.a), hasB = r.hasB, B = hasB ? num(s.b) : Math.max(2 * A, 3);
      const half = A + B, tf = C.tan(al), hFirst = half * tf;
      const fict = al < 20, hRef = fict ? half * C.tan(20) : hFirst;
      const cx = half + A, roofY = hFirst - A * tf;
      const cUse = isFinite(num(s.cIst)) ? num(s.cIst) : r.Cmin;
      const mouth = hRef + cUse;
      const wall = Math.max(1.4, half * 0.22);
      const items = building([[0, 0], [half, hFirst], [2 * half, 0]], 0, 2 * half, wall);
      if (fict) items.push({ t: 'pl', c: 'sk-fict', pts: [[0, 0], [half, hRef], [2 * half, 0]] });
      items.push({ t: 'line', c: 'sk-ref', x1: half - half * 0.3, y1: hRef, x2: cx + half * 0.25, y2: hRef });
      items.push({ t: 'line', c: 'sk-ref', x1: half, y1: hFirst, x2: half, y2: mouth + 0.3 });
      items.push(...chimney(cx, roofY, mouth, 2 * half));
      items.push({ t: 'hdim', x1: half, x2: cx, y: mouth, dy: -26, label: 'A = ' + fmt(A) });
      items.push({ t: 'hdim', x1: cx, x2: 2 * half, y: mouth, dy: -26, label: hasB ? 'B = ' + fmt(B) : 'B (nicht angegeben)' });
      items.push({ t: 'vdim', x: cx, y1: hRef, y2: mouth, dx: 20, label: 'C = ' + fmt(cUse) });
      items.push({ t: 'vdim', x: cx, y1: roofY, y2: mouth, dx: -20, side: 'l', label: 'lm = ' + fmt(r.lm) });
      items.push({ t: 'text', x: half - half * 0.3, y: hRef, dy: -6, a: 'start', s: fict ? 'fiktiver First 20°' : 'First' });
      return { svg: drawSketch(items), legend: fict };
    },
    result(r) {
      const s = S.firstnah;
      let h = '<div class="result">';
      if (s.roof === 'flach') {
        h += big('Mindesthöhe über Dachfläche lm', r.lm, 'main');
        h += big('Fiktive Firsthöhe F', r.F);
      } else {
        h += big(isFinite(num(s.cIst)) ? 'Mindesthöhe über First (erforderlich)' : 'Mindesthöhe über First C', r.Cmin, 'main');
        h += big('Länge über Dachfläche lm', r.lm);
        if (r.lx !== undefined) h += big('lx über Traufe (fiktiv)', r.lx);
        const anyBad = r.checks.some(c => c.ok === false), open = r.checks.some(c => c.ok === null);
        const st = anyBad ? ['bad', 'nicht erfüllt'] : open ? ['', 'A < B offen'] : ['ok', 'erfüllt'];
        h += `<div class="big ${st[0]}"><div class="k">Firstnah nach § 19</div><div class="v">${st[1]}</div></div>`;
      }
      h += '</div>';
      return h + checks(r.checks) + notes(r.warn) + steps(r.steps);
    }
  };

  /* ===== § 19 Umkreisregel ===== */
  MOD.umkreis = {
    title: '§ 19 1. BImSchV – Umkreisregel (Lüftungsöffnungen, Fenster, Türen)',
    form() {
      const s = S.umkreis;
      let h = `<div class="card"><h2>Umkreisregel</h2><p class="lead">Die Mündung muss die Oberkanten von Lüftungsöffnungen, Fenstern und Türen im Umkreis um ein Mindestmaß überragen. Alle Höhen auf <b>dieselbe Bezugsebene</b> beziehen (z. B. Gelände ±0,00).</p>`;
      h += seg('umkreis', 'fall', [['neu', 'Neuanlage (Abs. 1)'], ['bestand', 'Bestand / Änderung (Abs. 2)']]);
      h += '<h3>Anlage</h3>';
      h += field('umkreis', 'q', 'Q', 'Gesamtwärmeleistung der Feuerungsanlage', 'kW');
      h += field('umkreis', 'mouth', 'h', 'Höhe der Mündung', 'm', 'Über Bezugsebene. Leer lassen, um nur die erforderliche Höhe zu ermitteln.', true);
      const rule = C.umkreisRule(num(s.q), s.fall);
      if (rule.vdiTab3) {
        h += `<div class="notes"><li>Über 200 kW: Umkreis und Mindesthöhe nach VDI 3781 Blatt 4, Tabelle 3 – bitte Werte aus der Richtlinie eintragen.</li></div>`;
        h += field('umkreis', 'radiusMan', 'R', 'Umkreis nach VDI-Tabelle 3', 'm');
        h += field('umkreis', 'dhMan', 'Δh', 'Mindestüberragung nach VDI-Tabelle 3', 'm');
      }
      h += '<h3>Öffnungen im Umfeld</h3>';
      h += `<table class="openings"><thead><tr><th>Bezeichnung</th><th style="width:22%">Abstand (m)</th><th style="width:22%">Oberkante (m)</th><th></th></tr></thead><tbody>`;
      s.openings.forEach((o, i) => {
        h += `<tr><td><input data-row="${i}" data-f="name" value="${esc(o.name)}" placeholder="z. B. Fenster" aria-label="Bezeichnung"></td>
          <td><input class="num" data-row="${i}" data-f="dist" inputmode="decimal" value="${esc(o.dist)}" aria-label="Abstand"></td>
          <td><input class="num" data-row="${i}" data-f="top" inputmode="decimal" value="${esc(o.top)}" aria-label="Oberkante"></td>
          <td><button type="button" class="del" data-delrow="${i}" aria-label="Zeile löschen">×</button></td></tr>`;
      });
      h += '</tbody></table><button type="button" class="addbtn" data-addrow="1">+ Öffnung hinzufügen</button>';
      h += '<p class="lead" style="margin-top:10px">Abstand = horizontaler Abstand Mitte Mündung bis Öffnung.</p>';
      return h + resetBtn('umkreis') + '</div>';
    },
    compute() {
      const s = S.umkreis;
      return C.umkreis({ q: num(s.q), fall: s.fall, mouth: num(s.mouth), radiusMan: num(s.radiusMan), dhMan: num(s.dhMan),
        openings: s.openings.map(o => ({ name: o.name, dist: num(o.dist), top: num(o.top) })) });
    },
    sketch(r) {
      if (!r.radius) return null;
      const R = r.radius, items = [{ t: 'circle', c: 'sk-circle', x: 0, y: 0, r: R }];
      items.push({ t: 'hdim', x1: 0, x2: R, y: 0, dy: 0, label: 'R = ' + fmt(R, 0) + ' m' });
      r.rows.forEach((o, i) => {
        const ang = (i * 137.5 + 60) * Math.PI / 180;
        const cls = o.inside ? ('sk-pt-in' + (o.ok === false ? '' : o.ok ? ' ok' : '')) : 'sk-pt-out';
        items.push({ t: 'pt', c: cls, x: Math.cos(ang) * o.dist, y: Math.sin(ang) * o.dist, s: o.name });
      });
      items.push({ t: 'pt', c: 'sk-chim', x: 0, y: 0, r: 8 });
      items.push({ t: 'text', x: 0, y: 0, dy: 24, a: 'middle', s: 'Schornstein' });
      return { svg: drawSketch(items, { h: 420 }), legend: false, cap: 'Lageplan schematisch – Richtungen frei gewählt, Abstände maßstäblich.' };
    },
    result(r) {
      if (r.needManual) return `<div class="err">${esc(r.rule.src)}. Bitte Umkreis und Mindestüberragung aus der Richtlinie eintragen.</div>`;
      let h = '<div class="result">';
      h += big('Umkreis', r.radius, '', 'm', 0);
      h += big('Mindestüberragung', r.dh);
      if (r.req !== null) {
        const st = r.ok === undefined ? 'main' : r.ok ? 'ok' : 'bad';
        h += big('Erforderliche Mündungshöhe', r.req, st);
      }
      if (r.ok !== undefined) h += `<div class="big ${r.ok ? 'ok' : 'bad'}"><div class="k">Vorhandene Mündung ${fmt(num(S.umkreis.mouth))} m</div><div class="v">${r.ok ? 'erfüllt' : 'nicht erfüllt'}</div></div>`;
      h += '</div>';
      if (r.rows.length) {
        h += `<table class="restab"><thead><tr><th>Öffnung</th><th class="r">Abstand</th><th class="r">Oberkante</th><th>Lage</th><th class="r">Mündung mind.</th><th></th></tr></thead><tbody>`;
        for (const o of r.rows) {
          h += `<tr><td>${esc(o.name)}</td><td class="r">${fmt(o.dist)} m</td><td class="r">${fmt(o.top)} m</td>
            <td><span class="tag ${o.inside ? 'in' : 'out'}">${o.inside ? 'im Umkreis' : 'außerhalb'}</span></td>
            <td class="r">${o.inside ? fmt(o.need) + ' m' : '–'}</td>
            <td>${o.inside && o.ok !== undefined ? `<span class="tag ${o.ok ? 'ok' : 'bad'}">${o.ok ? 'ok' : 'zu niedrig'}</span>` : ''}</td></tr>`;
        }
        h += '</tbody></table>';
      }
      const n = [{ i: 1, t: 'Rechtsgrundlage: ' + r.rule.src + '.' }];
      if (r.req === null) n.push({ i: 1, t: 'Keine Öffnung im Umkreis – aus der Umkreisregel ergibt sich keine zusätzliche Anforderung.' });
      if (S.umkreis.fall === 'neu') n.push({ i: 1, t: 'Reichen die Anforderungen nicht aus, um schädliche Umwelteinwirkungen zu verhindern, ist nach VDI 3781 Blatt 4 unter Berücksichtigung vorgelagerter Bebauung und Hanglage zu bemessen (§ 19 Abs. 1 Satz 6).' });
      return h + notes(n);
    }
  };

  /* ===== § 19 Abs. 2 – Bestand ===== */
  MOD.bestand = {
    title: '§ 19 Abs. 2 1. BImSchV – Bestandsanlagen / wesentliche Änderung',
    form() {
      const s = S.bestand, al = num(s.alpha);
      let h = `<div class="card"><h2>Bestand / wesentliche Änderung</h2><p class="lead">Feste Brennstoffe: Anlagen vor dem 01.01.2022 errichtet und ab dann wesentlich geändert, Austausch der Feuerstätte, Umstellung von Öl/Gas auf feste Brennstoffe – oder Neuanlage in Bestandsgebäude, wenn Abs. 1 unverhältnismäßig ist.</p>`;
      h += '<h3>Eingaben</h3>';
      h += field('bestand', 'alpha', 'α', 'Dachneigung', '°');
      h += field('bestand', 'hFirst', 'C', 'Höhe der Mündung über First', 'm', 'Negativ, wenn die Mündung unterhalb des Firsts liegt.', true);
      if (!(al > 20)) h += field('bestand', 'dRoof', 'd', 'Abstand der Mündung von der Dachfläche', 'm', 'Bei Dachneigung bis einschließlich 20°: mind. 1,00 m.', true);
      else {
        h += field('bestand', 'lm', 'lm', 'Höhe der Mündung über Dachfläche (lotrecht)', 'm', 'Daraus wird der horizontale Abstand lm / tan α berechnet.', true);
        h += field('bestand', 'dHor', 'dh', 'oder: horizontaler Abstand zur Dachfläche (gemessen)', 'm', 'Wenn eingetragen, hat dieser Wert Vorrang.', true);
      }
      h += `<p class="lead" style="margin-top:10px">Zusätzlich gilt die Umkreisregel nach § 19 Abs. 2 Nr. 2 – siehe Reiter „§ 19 Umkreis“, Fall „Bestand“.</p>`;
      return h + resetBtn('bestand') + '</div>';
    },
    compute() {
      const s = S.bestand;
      return C.bestand({ alpha: num(s.alpha), hFirst: num(s.hFirst), dRoof: num(s.dRoof), lm: num(s.lm), dHor: num(s.dHor) });
    },
    sketch(r) {
      const s = S.bestand, al = num(s.alpha);
      if (!(al > 0 && al < 90)) return null;
      const half = 6, tf = C.tan(al), hF = half * tf, wall = 3;
      const items = building([[0, 0], [half, hF], [2 * half, 0]], 0, 2 * half, wall);
      const cx = half + 2.5, roofY = hF - 2.5 * tf;
      let mouth;
      if (isFinite(num(s.hFirst))) mouth = hF + num(s.hFirst);
      else if (al > 20 && isFinite(num(s.lm))) mouth = roofY + num(s.lm);
      else if (al <= 20 && isFinite(num(s.dRoof))) mouth = roofY + num(s.dRoof);
      else mouth = roofY + 1.2;
      items.push(...chimney(cx, roofY, mouth, 2 * half));
      items.push({ t: 'line', c: 'sk-ref', x1: half - 2, y1: hF, x2: cx + 2, y2: hF });
      items.push({ t: 'text', x: half - 2, y: hF, dy: -6, a: 'start', s: 'First' });
      if (al > 20) {
        const xr = half + (hF - mouth) / tf; // ansteigende Dachfläche (Firstseite) auf Mündungshöhe
        if (mouth < hF) items.push({ t: 'hdim', x1: xr, x2: cx, y: mouth, dy: -14, label: 'horiz. ' + fmt(cx - xr) + ' m' });
      }
      items.push({ t: 'vdim', x: cx, y1: roofY, y2: mouth, dx: 20, label: 'lm' });
      return { svg: drawSketch(items), legend: false, cap: 'Prinzipskizze (nicht maßstäblich zum Objekt).' };
    },
    result(r) {
      const st = r.ok === true ? 'ok' : r.ok === false ? 'bad' : 'main';
      let h = `<div class="result"><div class="big ${st}"><div class="k">§ 19 Abs. 2 Nr. 1</div><div class="v">${r.ok === true ? 'erfüllt' : r.ok === false ? 'nicht erfüllt' : 'Angaben fehlen'}</div></div>`;
      if (r.dHorCalc !== undefined) h += big('Horizontaler Abstand (berechnet)', r.dHorCalc);
      h += '</div>';
      const n = [{ i: 1, t: 'Eine der beiden Bedingungen genügt („oder“).' }];
      if (r.dHorCalc !== undefined) n.push({ i: 1, t: 'Horizontaler Abstand aus lm / tan α: gilt, wenn die Dachfläche auf Höhe der Mündung bis an den Schornstein heranreicht (Mündung unterhalb des Firsts).' });
      return h + checks(r.checks) + notes(n);
    }
  };

  /* ===== VDI 3781 Blatt 4 ===== */
  MOD.vdi = {
    title: 'VDI 3781 Blatt 4 (2017-07) – Mündungshöhe Einzelgebäude, Abschnitt 6.2.1',
    form() {
      const s = S.vdi, al = num(s.alpha);
      let h = `<div class="card"><h2>Mündungshöhe nach VDI 3781 Blatt 4</h2><p class="lead">Einzelgebäude ohne Einfluss vorgelagerter Bebauung. Additiver Term HÜ (Tabelle 1): bis 400 kW 0,40 m, unter 1 MW 1,00 m, ab 1 MW 3,00 m.</p>`;
      h += roofPick('vdi', [['sattel'], ['flach'], ['pult'], ['asym'], ['mansard']]);
      h += '<h3>Eingaben</h3>';
      const q = field('vdi', 'q', 'Q', 'Nennleistung bzw. Feuerungswärmeleistung', 'kW');
      const a = field('vdi', 'a', 'a', 'Horizontaler Abstand Mitte Mündung – First', 'm', 'a ≤ 0,10 m: Mündung gilt als im First, HA1 = HÜ.');
      switch (s.roof) {
        case 'sattel':
          h += field('vdi', 'alpha', 'α', 'Dachneigung', '°', 'Unter 20° wird automatisch das Verfahren für flache Neigungen verwendet.');
          h += a;
          if (al >= 20 || !isFinite(al)) h += '<div style="margin-top:6px">' + seg('vdi', 'bmode', [['b', 'Giebelbreite b'], ['hdach', 'Dachhöhe HDach']]) + '</div>';
          if (s.bmode === 'hdach' && al >= 20) h += field('vdi', 'hdach', 'HDach', 'Reale Dachhöhe (Traufe – First)', 'm');
          else h += field('vdi', 'b', 'b', 'Breite der Giebelseite', 'm');
          h += q; break;
        case 'flach':
          h += field('vdi', 'b', 'b', 'Länge der Schmalseite', 'm');
          h += field('vdi', 'h', 'H', 'Gebäudehöhe (HTraufe)', 'm');
          h += q; break;
        case 'pult':
          h += field('vdi', 'alpha', 'α', 'Dachneigung', '°', 'Unter 20° wird der Interpolationsparameter c berücksichtigt.');
          h += a.replace('Mitte Mündung – First', 'Mitte Mündung – First (hohe Kante)');
          h += field('vdi', 'b', 'b', 'Breite der Giebelseite (First bis Traufe)', 'm');
          h += q; break;
        case 'asym':
          h += field('vdi', 'alpha1', 'α1', 'Dachneigung Seite 1', '°');
          h += field('vdi', 'alpha2', 'α2', 'Dachneigung Seite 2', '°');
          h += '<div class="field"><div class="lbl">Liegt die Abgasanlage gegenüber α1?</div><div></div></div>' + seg('vdi', 'side', [['a1', 'Ja – mit α1 rechnen'], ['a2', 'Nein – mit α2 rechnen']]);
          h += a.replace('<b>a</b>', '<b>a1</b>');
          h += field('vdi', 'b1', 'b1', 'Breite b1 der Berechnungsseite (Traufe bis First, horizontal)', 'm');
          h += q; break;
        case 'mansard':
          h += field('vdi', 'alphaO', 'αO', 'Neigung oberer Dachteil', '°', 'Mindestens 20°.');
          h += field('vdi', 'alphaU', 'αU', 'Neigung unterer Dachteil', '°');
          h += field('vdi', 'bO', 'bO', 'Breite des oberen Dachteils', 'm');
          h += field('vdi', 'b', 'b', 'Breite der Giebelseite (gesamt)', 'm');
          h += a; h += q; break;
      }
      return h + resetBtn('vdi') + '</div>';
    },
    compute() {
      const s = S.vdi, n = k => num(s[k]);
      switch (s.roof) {
        case 'sattel': return C.vdi.sattel({ alpha: n('alpha'), a: n('a'), q: n('q'), mode: s.bmode, b: s.bmode === 'hdach' && n('alpha') >= 20 ? undefined : n('b'), hdach: n('hdach') });
        case 'flach': return C.vdi.flach({ b: n('b'), h: n('h'), q: n('q') });
        case 'pult': return C.vdi.pult({ alpha: n('alpha'), a: n('a'), b: n('b'), q: n('q') });
        case 'asym': return C.vdi.asym({ alpha1: n('alpha1'), alpha2: n('alpha2'), useAlpha1: s.side === 'a1', a: n('a'), b1: n('b1'), q: n('q') });
        case 'mansard': return C.vdi.mansard({ alphaO: n('alphaO'), alphaU: n('alphaU'), bO: n('bO'), b: n('b'), a: n('a'), q: n('q') });
      }
    },
    sketch(r) {
      const s = S.vdi, n = k => num(s[k]);
      const a = n('a');
      let items = [], legend = false;
      const dims = (cx, roofY, firstY, mouth, span, overFirstLabel) => {
        items.push(...chimney(cx, roofY, mouth, span));
        items.push({ t: 'line', c: 'sk-ref', x1: cx - span * 0.3, y1: firstY, x2: cx + span * 0.12, y2: firstY });
        if (overFirstLabel !== false) items.push({ t: 'vdim', x: cx, y1: firstY, y2: mouth, dx: 20, label: 'HA1 = ' + fmt(r.HA1) });
        items.push({ t: 'vdim', x: cx, y1: roofY, y2: mouth, dx: -20, side: 'l', label: fmt(r.HDachhaut) + ' über Dach' });
      };
      switch (s.roof) {
        case 'sattel': {
          const al = n('alpha'), tf = C.tan(al), hd = r.HDach, half = hd / tf;
          const wall = Math.max(1.4, half * 0.22);
          items = building([[0, 0], [half, hd], [2 * half, 0]], 0, 2 * half, wall);
          if (al < 20) { items.push({ t: 'pl', c: 'sk-fict', pts: [[0, 0], [half, half * C.tan(20)], [2 * half, 0]] }); legend = true; }
          const cx = half + a, roofY = hd - a * tf;
          dims(cx, roofY, hd, hd + r.HA1, 2 * half);
          items.push({ t: 'hdim', x1: half, x2: cx, y: hd + r.HA1, dy: -24, label: 'a = ' + fmt(a) });
          items.push({ t: 'hdim', x1: 0, x2: 2 * half, y: -wall, dy: 22, label: 'b = ' + fmt(2 * half) + ' m' });
          items.push({ t: 'text', x: cx - half * 0.6, y: hd, dx: -6, dy: 4, a: 'end', s: 'First' });
          break;
        }
        case 'flach': {
          const b = n('b'), H = n('h');
          items = building([[0, -0.25], [b, -0.25], [b, 0], [0, 0]], 0, b, H);
          items.push({ t: 'pl', c: 'sk-fict', pts: [[0, 0], [b / 2, r.HDach], [b, 0]] }); legend = true;
          const cx = b * 0.8;
          items.push(...chimney(cx, 0, r.HA1, b));
          items.push({ t: 'vdim', x: cx, y1: 0, y2: r.HA1, dx: 20, label: 'HA = ' + fmt(r.HA1) });
          items.push({ t: 'vdim', x: 0, y1: -H, y2: 0, dx: -16, side: 'l', label: 'H = ' + fmt(H) });
          items.push({ t: 'hdim', x1: 0, x2: b, y: -H, dy: 22, label: 'b = ' + fmt(b) + ' m' });
          break;
        }
        case 'pult': {
          const al = n('alpha'), b = n('b'), tf = C.tan(al), hd = r.HDach;
          const wall = Math.max(1.4, b * 0.15);
          items = building([[0, 0], [0, hd], [b, 0]], 0, b, wall);
          const cx = a, roofY = hd - a * tf;
          dims(cx, roofY, hd, hd + r.HA1, b);
          items.push({ t: 'hdim', x1: 0, x2: cx, y: hd + r.HA1, dy: -24, label: 'a = ' + fmt(a) });
          items.push({ t: 'hdim', x1: 0, x2: b, y: -wall, dy: 22, label: 'b = ' + fmt(b) + ' m' });
          break;
        }
        case 'asym': {
          const ac = r.alphaC, ao = s.side === 'a1' ? n('alpha2') : n('alpha1');
          const b1 = n('b1'), hd = r.HDach, w2 = Math.min(hd / C.tan(ao), b1 * 3);
          const wall = Math.max(1.4, (b1 + w2) * 0.12);
          items = building([[0, 0], [w2, hd], [w2 + b1, 0]], 0, w2 + b1, wall);
          const cx = w2 + a, roofY = hd - a * C.tan(ac);
          dims(cx, roofY, hd, hd + r.HA1, w2 + b1);
          items.push({ t: 'hdim', x1: w2, x2: cx, y: hd + r.HA1, dy: -24, label: 'a1 = ' + fmt(a) });
          items.push({ t: 'hdim', x1: w2, x2: w2 + b1, y: -wall, dy: 22, label: 'b1 = ' + fmt(b1) + ' m' });
          items.push({ t: 'text', x: w2 + b1 * 0.55, y: (hd) * 0.45, a: 'start', s: 'Berechnungsseite ' + fmt(ac, 1) + '°' });
          break;
        }
        case 'mansard': {
          const aO = n('alphaO'), aU = n('alphaU'), bO = n('bO'), b = n('b');
          const wl = (b - bO) / 2, hU = wl * C.tan(aU), hO = bO / 2 * C.tan(aO), top = hU + hO, half = b / 2;
          const wall = Math.max(1.4, b * 0.12);
          items = building([[0, 0], [wl, hU], [half, top], [b - wl, hU], [b, 0]], 0, b, wall);
          const cx = half + a;
          const roofY = a <= bO / 2 ? top - a * C.tan(aO) : hU - (a - bO / 2) * C.tan(aU);
          dims(cx, roofY, top, top + r.HA1, b);
          items.push({ t: 'hdim', x1: half, x2: cx, y: top + r.HA1, dy: -24, label: 'a = ' + fmt(a) });
          items.push({ t: 'hdim', x1: wl, x2: b - wl, y: hU, dy: 26, label: 'bO = ' + fmt(bO) });
          items.push({ t: 'hdim', x1: 0, x2: b, y: -wall, dy: 22, label: 'b = ' + fmt(b) + ' m' });
          break;
        }
      }
      return { svg: drawSketch(items), legend };
    },
    result(r) {
      let h = '<div class="result">';
      if (S.vdi.roof === 'flach') {
        h += big('Mündungshöhe über Dachfläche HA', r.HA1, 'main');
        h += big('nach Gebäudehöhe', r.HA_a);
        h += big('nach fiktivem 20°-Dach', r.HA_b);
      } else {
        h += big('HA1 über First', r.HA1, 'main');
        h += big('Höhe über Dachhaut', r.HDachhaut);
        if (r.H1 !== undefined && num(S.vdi.a) > 0.1) { h += big('H1', r.H1); h += big('H2', r.H2); }
      }
      h += '</div>';
      const n = r.warn.slice();
      if (S.vdi.roof === 'flach') n.push({ i: 1, t: 'Bei Flachdächern gilt der kleinere der beiden Werte. Die Höhe gilt für jede Position auf dem Dach.' });
      return h + notes(n) + steps(r.steps);
    }
  };

  /* ===== Foto-Aufmaß (Oberfläche in photo.js) ===== */
  MOD.foto = { title: 'Foto-Aufmaß – Dachgeometrie aus Foto' };

  /* ---------------- Ausgabebausteine ---------------- */
  function big(k, v, cls, unit, d) {
    return `<div class="big ${cls || ''}"><div class="k">${esc(k)}</div><div class="v">${fmt(v, d)}<small>${unit || 'm'}</small></div></div>`;
  }
  function checks(list) {
    if (!list || !list.length) return '';
    return '<ul class="checks">' + list.map(c => {
      const cls = c.ok === true ? 'ok' : c.ok === false ? 'bad' : 'na';
      const ic = c.ok === true ? '✓' : c.ok === false ? '✕' : 'i';
      return `<li class="${cls}"><span class="ic">${ic}</span><span>${esc(c.t)}</span></li>`;
    }).join('') + '</ul>';
  }
  function notes(list) {
    if (!list || !list.length) return '';
    return '<ul class="notes">' + list.map(n => typeof n === 'string' ? `<li>${esc(n)}</li>` : `<li class="info">${esc(n.t)}</li>`).join('') + '</ul>';
  }
  function steps(list) {
    if (!list || !list.length) return '';
    return `<details class="steps"><summary>Rechenweg anzeigen</summary><table class="steptab">${list.map(s => `<tr><td>${esc(s.k)}</td><td>${s.v === null ? esc(s.t || '') : fmt(s.v, s.u === '' ? 3 : 2) + (s.u === undefined ? ' m' : esc(s.u))}</td></tr>`).join('')}</table></details>`;
  }

  /* ---------------- Rendering ---------------- */
  const main = $('#main');
  function render() {
    if (!MOD[S.tab]) S.tab = 'firstnah';
    const m = MOD[S.tab];
    document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === S.tab));
    if (S.tab === 'foto') {
      window.PhotoTool.mount(main, { S, save, fmt, num, esc, go: tab => { S.tab = tab; save(); render(); window.scrollTo({ top: 0 }); } });
      printHead();
      return;
    }
    main.innerHTML = `<div class="layout"><div>${m.form()}</div><div><div class="card" id="skCard"></div><div class="card" id="resCard"></div></div></div>`;
    update();
  }
  function update() {
    const m = MOD[S.tab];
    let r;
    try { r = m.compute(); } catch (e) { r = { err: 'Berechnung nicht möglich: ' + e.message }; }
    const sk = $('#skCard'), res = $('#resCard');
    if (!r || r.err) {
      sk.innerHTML = '<h2>Skizze</h2><div class="err">Skizze erscheint, sobald alle Eingaben vorhanden sind.</div>';
      res.innerHTML = `<h2>Ergebnis</h2><div class="err">${esc(r ? r.err : 'Eingaben fehlen.')}</div>`;
    } else {
      let skHtml = '';
      try {
        const s = m.sketch(r);
        if (s && s.svg) skHtml = s.svg + (s.legend ? '<div class="legend"><span><i></i>fiktives Dach 20°</span></div>' : '') + (s.cap ? `<div class="legend">${esc(s.cap)}</div>` : '');
      } catch (e) { skHtml = ''; }
      sk.innerHTML = '<h2>Skizze</h2>' + (skHtml || '<div class="err">Keine Skizze für diese Eingaben.</div>');
      res.innerHTML = '<h2>Ergebnis</h2>' + m.result(r);
    }
    document.querySelectorAll('input[data-k]').forEach(inp => inp.classList.toggle('invalid', Number.isNaN(num(inp.value))));
    printHead();
  }
  function printHead() {
    const o = S.obj, rows = [['Objekt', o.name], ['Adresse', o.addr], ['Feuerstätte', o.fs], ['Bearbeiter', o.user], ['Datum', o.date ? new Date(o.date).toLocaleDateString('de-DE') : ''], ['Bemerkung', o.note]].filter(r => r[1]);
    $('#printHead').innerHTML = `<h1>${esc(MOD[S.tab].title)}</h1>` + (rows.length ? `<table>${rows.map(r => `<tr><td><b>${r[0]}</b></td><td>${esc(r[1])}</td></tr>`).join('')}</table>` : '');
  }

  /* ---------------- Ereignisse ---------------- */
  main.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.k) { S[t.dataset.m][t.dataset.k] = t.value; }
    else if (t.dataset.row !== undefined) { S.umkreis.openings[+t.dataset.row][t.dataset.f] = t.value; }
    else return;
    save();
    // Formularteile, die von Eingaben abhängen (z. B. α < 20°, > 200 kW), neu aufbauen ohne Fokusverlust
    const depends = (S.tab === 'vdi' && t.dataset.k === 'alpha') || (S.tab === 'bestand' && t.dataset.k === 'alpha') || (S.tab === 'umkreis' && t.dataset.k === 'q');
    if (depends) {
      const before = formSig();
      if (before !== lastSig) { const pos = t.selectionStart; const key = t.dataset.k; render(); const ni = main.querySelector(`input[data-k="${key}"]`); if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch (x) { /* */ } } return; }
    }
    update();
  });
  let lastSig = '';
  function formSig() {
    const s = S[S.tab];
    if (S.tab === 'vdi') return 'vdi' + (num(s.alpha) >= 20) + s.bmode + s.roof;
    if (S.tab === 'bestand') return 'b' + (num(s.alpha) > 20);
    if (S.tab === 'umkreis') return 'u' + !!C.umkreisRule(num(s.q), s.fall).vdiTab3;
    return S.tab;
  }
  const _render = render;
  render = function () { _render(); lastSig = formSig(); };

  main.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.roof) { S[b.dataset.roof].roof = b.dataset.val; }
    else if (b.dataset.seg) { const [m, k] = b.dataset.seg.split('.'); S[m][k] = b.dataset.val; }
    else if (b.dataset.addrow) { S.umkreis.openings.push({ name: '', dist: '', top: '' }); }
    else if (b.dataset.delrow !== undefined) { S.umkreis.openings.splice(+b.dataset.delrow, 1); }
    else if (b.dataset.reset) {
      const m = b.dataset.reset, keep = { roof: S[m].roof, fall: S[m].fall, bmode: S[m].bmode, side: S[m].side };
      const blank = {};
      for (const k of Object.keys(DEFAULTS[m])) blank[k] = Array.isArray(DEFAULTS[m][k]) ? [{ name: '', dist: '', top: '' }] : '';
      S[m] = Object.assign(blank, Object.fromEntries(Object.entries(keep).filter(([, v]) => v !== undefined)));
    }
    else return;
    save(); render();
  });
  // Enter springt zum nächsten Feld (Tablet-Tastatur)
  main.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
    const ins = [...main.querySelectorAll('input')];
    const i = ins.indexOf(e.target);
    if (i >= 0 && i < ins.length - 1) { e.preventDefault(); ins[i + 1].focus(); ins[i + 1].select(); }
    else e.target.blur();
  });
  main.addEventListener('focusin', e => { if (e.target.matches('input[inputmode="decimal"]')) setTimeout(() => e.target.select(), 0); });

  document.querySelector('.tabs').addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    S.tab = b.dataset.tab; save(); render(); window.scrollTo({ top: 0 });
  });
  $('#btnObj').addEventListener('click', () => { const p = $('#objPanel'); p.hidden = !p.hidden; });
  $('#btnPrint').addEventListener('click', () => { const d = main.querySelector('details.steps'); if (d) d.open = true; window.print(); });
  const objMap = { objName: 'name', objAddr: 'addr', objFs: 'fs', objUser: 'user', objDate: 'date', objNote: 'note' };
  for (const [id, k] of Object.entries(objMap)) {
    const el = document.getElementById(id);
    el.value = S.obj[k] || '';
    el.addEventListener('input', () => { S.obj[k] = el.value; save(); printHead(); });
  }
  $('#ver').textContent = 'Version ' + VERSION + '.';

  render();

  /* ---------------- Offline-Fähigkeit ---------------- */
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    // Neue Version übernommen -> Seite einmal neu laden, damit sie sofort sichtbar ist
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => reg.update()).catch(() => {}));
  }
})();
