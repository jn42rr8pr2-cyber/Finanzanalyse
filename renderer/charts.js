// Kleine SVG-Diagramme ohne Fremdbibliothek: Balken, Ring, Linie. Mit Hover-Tooltip.
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const maske = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); // Namen aus Dateien maskieren
  const el = (tag, attrs = {}, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  };
  // Text aus format() (darf <span class="g"> für Beträge enthalten) in SVG-Text schreiben
  const txt = (node, s, achse) => { const str = String(s ?? ''); if (/class="g"/.test(str)) node.classList.add('g'); if (achse) node.classList.add('achse'); node.textContent = str.replace(/<[^>]*>/g, ''); return node; };
  let tip;
  function zeigeTip(ev, html) {
    if (!tip) { tip = document.createElement('div'); tip.id = 'tip'; document.body.appendChild(tip); }
    tip.innerHTML = html; tip.hidden = false;
    const r = tip.getBoundingClientRect();
    let x = ev.clientX + 14; let y = ev.clientY + 14;
    if (x + r.width > innerWidth - 8) x = ev.clientX - r.width - 14;
    if (y + r.height > innerHeight - 8) y = ev.clientY - r.height - 14;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  const versteckeTip = () => { if (tip) tip.hidden = true; };

  function schritte(max, min = 0) {
    const span = max - min || 1;
    const roh = span / 4;
    const p = Math.pow(10, Math.floor(Math.log10(roh)));
    const step = [1, 2, 2.5, 5, 10].map((f) => f * p).find((s) => span / s <= 5);
    const lo = Math.floor(min / step) * step;
    const hi = Math.ceil(max / step) * step;
    const out = [];
    for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(10));
    return out;
  }

  // Balken (gruppiert oder gestapelt). serien: [{name, farbe, werte:[...]}]
  function balken(container, { labels, serien, format, hoehe = 240, gestapelt = false, tipLabel }) {
    container.innerHTML = '';
    container.classList.add('chart');
    const W = Math.max(container.clientWidth || 600, 300);
    const H = hoehe; const L = 64; const R = 8; const T = 10; const B = 26;
    let max = 0; let min = 0;
    labels.forEach((_, i) => {
      if (gestapelt) {
        const p = serien.reduce((s, x) => s + Math.max(0, x.werte[i] || 0), 0);
        const n = serien.reduce((s, x) => s + Math.min(0, x.werte[i] || 0), 0);
        max = Math.max(max, p); min = Math.min(min, n);
      } else serien.forEach((s) => { max = Math.max(max, s.werte[i] || 0); min = Math.min(min, s.werte[i] || 0); });
    });
    const ticks = schritte(max, min);
    const y0 = ticks[0]; const y1 = ticks[ticks.length - 1];
    const y = (v) => T + (H - T - B) * (1 - (v - y0) / (y1 - y0 || 1));
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H });
    const g = el('g', { class: 'grid' }, svg);
    ticks.forEach((t) => {
      el('line', { x1: L, x2: W - R, y1: y(t), y2: y(t) }, g);
      txt(el('text', { x: L - 6, y: y(t) + 4, 'text-anchor': 'end' }, svg), format(t, true), true);
    });
    el('line', { x1: L, x2: W - R, y1: y(0), y2: y(0), stroke: 'var(--muted)', 'stroke-width': 1 }, svg);
    const n = labels.length || 1;
    const band = (W - L - R) / n;
    const nb = gestapelt ? 1 : serien.length;
    const bw = Math.min(28, Math.max(3, (band * 0.72 - 2 * (nb - 1)) / nb));
    const jeder = Math.ceil(n / Math.floor((W - L - R) / 46));
    labels.forEach((lab, i) => {
      const x0 = L + band * i + (band - (bw * nb + 2 * (nb - 1))) / 2;
      let pos = 0; let neg = 0;
      serien.forEach((s, k) => {
        const v = s.werte[i] || 0;
        if (!v) return;
        let a; let b;
        if (gestapelt) { if (v >= 0) { a = pos; b = pos + v; pos = b; } else { a = neg; b = neg + v; neg = b; } }
        else { a = 0; b = v; }
        const x = gestapelt ? x0 : x0 + k * (bw + 2);
        const yt = y(Math.max(a, b)); const yb = y(Math.min(a, b));
        const h = Math.max(1, yb - yt - (gestapelt ? 2 : 0));
        el('rect', { class: 'bar', x, y: yt, width: bw, height: h, rx: Math.min(4, bw / 3), fill: s.farbe }, svg);
      });
      if (i % jeder === 0) txt(el('text', { x: L + band * i + band / 2, y: H - 8, 'text-anchor': 'middle' }, svg), lab, true);
      const hit = el('rect', { class: 'hit', x: L + band * i, y: T, width: band, height: H - T - B }, svg);
      hit.addEventListener('mousemove', (ev) => zeigeTip(ev, `<b>${tipLabel ? tipLabel(i) : lab}</b><br>` + serien.filter((s) => s.werte[i]).map((s) => `<span class="dot" style="background:${s.farbe}"></span>${maske(s.name)}: <b>${format(s.werte[i])}</b>`).join('<br>')));
      hit.addEventListener('mouseleave', versteckeTip);
    });
    container.appendChild(svg);
    if (serien.length > 1) {
      const lg = document.createElement('div'); lg.className = 'legend';
      lg.innerHTML = serien.map((s) => `<span><span class="dot" style="background:${s.farbe}"></span>${maske(s.name)}</span>`).join('');
      container.appendChild(lg);
    }
  }

  // Ring: teile [{name, wert, farbe}]
  function ring(container, { teile, format, mitte }) {
    container.innerHTML = '';
    container.classList.add('chart');
    const S = 210; const r = 92; const ri = 60; const c = S / 2;
    const svg = el('svg', { viewBox: `0 0 ${S} ${S}`, height: S });
    const sum = teile.reduce((s, t) => s + Math.max(0, t.wert), 0);
    if (!sum) { el('circle', { cx: c, cy: c, r: (r + ri) / 2, fill: 'none', stroke: 'var(--line)', 'stroke-width': r - ri }, svg); container.appendChild(svg); return; }
    let a = -Math.PI / 2;
    const gap = teile.length > 1 ? 0.012 : 0;
    for (const t of teile) {
      if (t.wert <= 0) continue;
      const da = (t.wert / sum) * Math.PI * 2;
      const a0 = a + gap; const a1 = a + da - gap;
      a += da;
      const big = a1 - a0 > Math.PI ? 1 : 0;
      const p = (rad, ang) => `${c + rad * Math.cos(ang)} ${c + rad * Math.sin(ang)}`;
      const d = da >= Math.PI * 2 - 0.001
        ? `M ${p(r, 0)} A ${r} ${r} 0 1 1 ${p(r, Math.PI)} A ${r} ${r} 0 1 1 ${p(r, 0)} M ${p(ri, 0)} A ${ri} ${ri} 0 1 0 ${p(ri, Math.PI)} A ${ri} ${ri} 0 1 0 ${p(ri, 0)} Z`
        : `M ${p(r, a0)} A ${r} ${r} 0 ${big} 1 ${p(r, a1)} L ${p(ri, a1)} A ${ri} ${ri} 0 ${big} 0 ${p(ri, a0)} Z`;
      const path = el('path', { d, fill: t.farbe, 'fill-rule': 'evenodd' }, svg);
      path.addEventListener('mousemove', (ev) => zeigeTip(ev, `<span class="dot" style="background:${t.farbe}"></span><b>${maske(t.name)}</b><br>${format(t.wert)} · ${(t.wert / sum * 100).toFixed(1).replace('.', ',')} %`));
      path.addEventListener('mouseleave', versteckeTip);
    }
    if (mitte) {
      const tx = el('text', { x: c, y: c + 5, 'text-anchor': 'middle', style: 'font-size:15px;font-weight:600;fill:var(--text)' }, svg);
      txt(tx, mitte);
    }
    container.appendChild(svg);
  }

  // Linien: serien [{name, farbe, punkte:[{x:Date-ms, y}], stufe?, nurPunkte?}]
  function linie(container, { serien, format, hoehe = 240, endLabels = false, spark = false }) {
    container.innerHTML = '';
    container.classList.add('chart');
    const W = Math.max(container.clientWidth || 600, 300);
    const H = hoehe; const L = spark ? 2 : 64; const R = spark ? 2 : endLabels ? 86 : 12; const T = spark ? 3 : 10; const B = spark ? 3 : 26;
    const alle = serien.flatMap((s) => s.punkte);
    if (!alle.length) return;
    const xs = alle.map((p) => p.x); const ys = alle.map((p) => p.y);
    let x0 = Math.min(...xs); let x1 = Math.max(...xs);
    if (x1 === x0) { x0 -= 86400000 * 15; x1 += 86400000 * 15; }
    const ticks = spark ? [Math.min(...ys), Math.max(...ys)] : schritte(Math.max(...ys, 0), Math.min(...ys, 0));
    const y0 = ticks[0]; const y1 = ticks[ticks.length - 1];
    const X = (v) => L + (W - L - R) * (v - x0) / (x1 - x0);
    const Y = (v) => T + (H - T - B) * (1 - (v - y0) / (y1 - y0 || 1));
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H });
    const g = el('g', { class: 'grid' }, svg);
    if (!spark) ticks.forEach((t) => {
      el('line', { x1: L, x2: W - R, y1: Y(t), y2: Y(t) }, g);
      txt(el('text', { x: L - 6, y: Y(t) + 4, 'text-anchor': 'end' }, svg), format(t, true), true);
    });
    // Jahres-/Monatsachse
    const d0 = new Date(x0); const d1 = new Date(x1);
    const monate = (d1.getFullYear() - d0.getFullYear()) * 12 + d1.getMonth() - d0.getMonth();
    const jeM = monate > 36 ? 12 : monate > 18 ? 6 : monate > 8 ? 3 : 1;
    if (spark) { /* keine Achse */ } else if (monate < 2) { // Tage
      const tage = (x1 - x0) / 86400000; const jeT = tage > 40 ? 7 : tage > 14 ? 5 : 1;
      for (let t = x0 + 86400000; t <= x1; t += 86400000 * jeT) { const d = new Date(t); txt(el('text', { x: X(t), y: H - 8, 'text-anchor': 'middle' }, svg), `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.`, true); }
    } else for (let d = new Date(d0.getFullYear(), d0.getMonth() + 1, 1); d <= d1; d.setMonth(d.getMonth() + 1)) {
      if (d.getMonth() % jeM) continue;
      txt(el('text', { x: X(+d), y: H - 8, 'text-anchor': 'middle' }, svg), jeM === 12 ? d.getFullYear() : `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(2)}`, true);
    }
    for (const s of serien) {
      const pts = [...s.punkte].sort((a, b) => a.x - b.x);
      if (!s.nurPunkte && pts.length) {
        let d = `M ${X(pts[0].x)} ${Y(pts[0].y)}`;
        for (let i = 1; i < pts.length; i++) d += s.stufe ? ` H ${X(pts[i].x)} V ${Y(pts[i].y)}` : ` L ${X(pts[i].x)} ${Y(pts[i].y)}`;
        if (s.stufe) d += ` H ${X(x1)}`;
        el('path', { d, fill: 'none', stroke: s.farbe, 'stroke-width': 2, 'stroke-linejoin': 'round', ...(s.gestrichelt ? { 'stroke-dasharray': '5 4' } : {}) }, svg);
      }
      if (!spark && (s.nurPunkte || pts.length < 40)) for (const p of pts) {
        el('circle', { cx: X(p.x), cy: Y(p.y), r: s.nurPunkte ? 4.5 : 3, fill: s.farbe, stroke: 'var(--bg-card)', 'stroke-width': 2 }, svg);
      }
    }
    if (endLabels) {
      const marken = serien.filter((s) => s.punkte.length && s.gestrichelt).map((s) => {
        const p = s.punkte.reduce((a, b) => (b.x > a.x ? b : a));
        return { s, y: Y(p.y), v: p.y };
      }).sort((a, b) => a.y - b.y);
      let last = -99;
      for (const m of marken) {
        const yy = Math.max(m.y, last + 13); last = yy;
        txt(el('text', { x: W - R + 6, y: yy + 4, style: 'fill:var(--text2);font-size:11px' }, svg), format(m.v, true), true);
      }
    }
    // Fadenkreuz
    const cross = el('line', { y1: T, y2: H - B, stroke: 'var(--muted)', 'stroke-dasharray': '3 3', visibility: 'hidden' }, svg);
    const hit = el('rect', { class: 'hit', x: L, y: T, width: W - L - R, height: H - T - B }, svg);
    hit.addEventListener('mousemove', (ev) => {
      const box = svg.getBoundingClientRect();
      const xv = x0 + ((ev.clientX - box.left) * (W / box.width) - L) / (W - L - R) * (x1 - x0);
      cross.setAttribute('x1', X(xv)); cross.setAttribute('x2', X(xv)); cross.setAttribute('visibility', 'visible');
      const zeilen = serien.map((s) => {
        const pts = [...s.punkte].sort((a, b) => a.x - b.x);
        let p = null;
        if (s.nurPunkte) p = pts.reduce((best, q) => (!best || Math.abs(q.x - xv) < Math.abs(best.x - xv) ? q : best), null);
        else for (const q of pts) if (q.x <= xv) p = q;
        return p ? `<span class="dot" style="background:${s.farbe}"></span>${maske(s.name)}: <b>${format(p.y)}</b>${s.nurPunkte ? ` <span class="muted">(${new Date(p.x).toLocaleDateString('de-DE')})</span>` : ''}` : '';
      }).filter(Boolean);
      zeigeTip(ev, `<b>${new Date(xv).toLocaleDateString('de-DE')}</b><br>` + zeilen.join('<br>'));
    });
    hit.addEventListener('mouseleave', () => { cross.setAttribute('visibility', 'hidden'); versteckeTip(); });
    container.appendChild(svg);
    if (serien.length > 1 && !spark) {
      const lg = document.createElement('div'); lg.className = 'legend';
      lg.innerHTML = serien.map((s) => `<span><span class="${s.gestrichelt ? 'dash' : 'dot'}" style="background:${s.farbe}"></span>${maske(s.name)}</span>`).join('');
      container.appendChild(lg);
    }
  }

  // Sankey: spalten [[{id, name, farbe}]], fluesse [{von, nach, wert}]
  function sankey(container, { spalten, fluesse, format, hoehe = 420 }) {
    container.innerHTML = ''; container.classList.add('chart');
    const W = Math.max(container.clientWidth || 700, 420); const H = hoehe; const NW = 12; const PAD = 8; const T = 6;
    const knoten = {}; spalten.forEach((sp, i) => sp.forEach((k) => { knoten[k.id] = { ...k, spalte: i, rein: 0, raus: 0 }; }));
    for (const f of fluesse) { if (knoten[f.von]) knoten[f.von].raus += f.wert; if (knoten[f.nach]) knoten[f.nach].rein += f.wert; }
    const wert = (k) => Math.max(k.rein, k.raus);
    const sk = Math.min(...spalten.map((sp) => { const sum = sp.reduce((s, k) => s + wert(knoten[k.id]), 0); return sum > 0 ? (H - T * 2 - PAD * (sp.length - 1)) / sum : Infinity; }));
    const xs = spalten.map((_, i) => 4 + (W - NW - 8 - 240) * (i / Math.max(1, spalten.length - 1)));
    spalten.forEach((sp, i) => { let y = T; for (const k of sp) { const n = knoten[k.id]; n.x = xs[i]; n.y = y; n.h = Math.max(1, wert(n) * sk); n.oy = n.y; n.iy = n.y; y += n.h + PAD; } });
    // Flüsse in Reihenfolge der Knoten stapeln (keine Überkreuzungen an den Knoten)
    const rang = {}; spalten.forEach((sp) => sp.forEach((k, j) => { rang[k.id] = j; }));
    const geordnet = [...fluesse].sort((a, b) => (rang[a.von] - rang[b.von]) || (rang[a.nach] - rang[b.nach]));
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H });
    for (const f of geordnet) {
      const a = knoten[f.von]; const b = knoten[f.nach]; if (!a || !b || f.wert <= 0) continue;
      const h = f.wert * sk; const x0 = a.x + NW; const x1 = b.x; const y0 = a.oy + h / 2; const y1 = b.iy + h / 2; a.oy += h; b.iy += h;
      const mx = (x0 + x1) / 2;
      const p = el('path', { d: `M ${x0} ${y0} C ${mx} ${y0}, ${mx} ${y1}, ${x1} ${y1}`, fill: 'none', stroke: b.farbe || a.farbe, 'stroke-opacity': 0.35, 'stroke-width': Math.max(1, h) }, svg);
      p.addEventListener('mousemove', (ev) => zeigeTip(ev, `${maske(a.name)} → <b>${maske(b.name)}</b><br>${format(f.wert)}`));
      p.addEventListener('mouseleave', versteckeTip);
    }
    for (const n of Object.values(knoten)) {
      if (n.h == null || wert(n) <= 0) continue;
      const r = el('rect', { x: n.x, y: n.y, width: NW, height: n.h, rx: 3, fill: n.farbe || 'var(--s1)' }, svg);
      r.addEventListener('mousemove', (ev) => zeigeTip(ev, `<b>${maske(n.name)}</b><br>${format(wert(n))}`)); r.addEventListener('mouseleave', versteckeTip);
      const t = el('text', { x: n.x + NW + 6, y: n.y + n.h / 2 + 4, style: 'fill:var(--text2);font-size:11px' }, svg);
      t.textContent = n.name + ' ';
      const ts = el('tspan', {}, t); txt(ts, format(wert(n), true));
    }
    container.appendChild(svg);
  }

  window.Charts = { balken, ring, linie, sankey };
})();
