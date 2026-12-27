// Auswertungen für Übersicht, Analyse, Dividenden, Steuern und Budget (rechnet nur, zeichnet nichts).
// Läuft im Fenster (window.Analyse) und in Node (Tests).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./kern'));
  else root.Analyse = factory(root.Kern);
})(typeof self !== 'undefined' ? self : this, function (Kern) {
  const TAG = 86400000;
  const iso = (d) => new Date(d).toISOString().slice(0, 10);
  const plusTage = (d, n) => iso(Date.parse(d) + n * TAG);
  const r2 = (x) => Math.round(x * 100) / 100;
  const kursAm = (reihe, isin, datum) => { const l = reihe[isin] || []; let k = null; for (const [d, v] of l) { if (d <= datum) k = v; else break; } return k ?? (l[0] ? l[0][1] : null); };
  const wirkung = (t) => (t.typ === 'kauf' || t.typ === 'einlieferung' ? (t.stueck || 0) : (t.typ === 'verkauf' || t.typ === 'auslieferung' || t.typ === 'entgelt') ? -(t.stueck || 0) : 0);

  // Verbraucherpreisindex Deutschland, Jahresdurchschnitt (Destatis); spätere Jahre aus den Einstellungen
  const INFLATION = { 2019: 0.014, 2020: 0.005, 2021: 0.031, 2022: 0.069, 2023: 0.059, 2024: 0.022, 2025: 0.022 };
  const inflationJahr = (j, standard) => INFLATION[j] ?? standard;
  // Basiszins für die Vorabpauschale (BMF, jeweils Anfang des Jahres)
  const BASISZINS = { 2023: 0.0255, 2024: 0.0229, 2025: 0.0253, 2026: 0.032 };

  // ---------- Zeiträume ----------
  function zeitraum(z, heute, erster) {
    const h = new Date(heute + 'T00:00:00Z');
    const vor = (j, m = 0, t = 0) => iso(Date.UTC(h.getUTCFullYear() - j, h.getUTCMonth() - m, h.getUTCDate() - t));
    const von = { '1w': vor(0, 0, 7), '1m': vor(0, 1), ytd: `${h.getUTCFullYear() - 1}-12-31`, '1j': vor(1), '3j': vor(3), '5j': vor(5) }[z];
    const start = von && (!erster || von > erster) ? von : (erster ? plusTage(erster, -1) : vor(1));
    return { von: start, bis: heute };
  }

  // Interne Überträge (Ein- und Auslieferung gleicher Stückzahl innerhalb von 30 Tagen) sind keine Zu- oder Abflüsse
  const intern = (trades) => new Set([...Kern.uebertraege(trades)].flat());
  // Zu-/Abfluss eines Trades aus Sicht des Depots (+ = Geld hinein)
  function fluss(t, reihe, ints) {
    if (t.typ === 'kauf') return -(t.betrag || 0); // auch Wiederanlage: gleicht die Ausschüttung aus
    if (t.typ === 'verkauf') return -(t.betrag || 0);
    if (t.typ === 'dividende') return -(t.betrag || 0); // Ausschüttung verlässt das Depot
    if ((t.typ === 'einlieferung' || t.typ === 'auslieferung') && !ints.has(t)) return (t.typ === 'einlieferung' ? 1 : -1) * (t.stueck || 0) * (kursAm(reihe, t.isin, t.datum) || 0);
    return 0;
  }

  // Stichtage für Reihen: Kurstage im Zeitraum (bei langen Zeiträumen wöchentlich bzw. monatlich)
  function stichtage(reihe, isins, von, bis) {
    const set = new Set([von, bis]);
    for (const i of isins) for (const [d] of reihe[i] || []) if (d > von && d < bis) set.add(d);
    let liste = [...set].sort();
    const tage = (Date.parse(bis) - Date.parse(von)) / TAG;
    if (tage > 3 * 366) { const m = new Map(); for (const d of liste) m.set(d.slice(0, 7), d); liste = [von, ...m.values(), bis]; }
    else if (tage > 400) { const m = new Map(); for (const d of liste) { const w = Math.floor(Date.parse(d) / (7 * TAG)); m.set(w, d); } liste = [von, ...m.values(), bis]; }
    if (liste.length < 8 && tage > 20) { // zu wenige Kurse: Monatsenden ergänzen
      for (let y = +von.slice(0, 4), m = +von.slice(5, 7); ;) { const e = iso(Date.UTC(y, m, 0)); if (e >= bis) break; if (e > von) liste.push(e); m++; if (m > 12) { m = 1; y++; } }
    }
    return [...new Set(liste)].sort();
  }

  // Wert, netto investiert und Zuflüsse je Stichtag
  function wertReihe(trades, reihe, daten) {
    const sort = [...trades].filter((t) => t.datum && t.isin).sort((a, b) => a.datum.localeCompare(b.datum));
    const ints = intern(sort);
    const st = {}; let netto = 0; let i = 0; let vorher = null;
    const out = [];
    for (const d of daten) {
      let f = 0;
      while (i < sort.length && sort[i].datum <= d) {
        const t = sort[i++];
        st[t.isin] = (st[t.isin] || 0) + wirkung(t);
        const x = fluss(t, reihe, ints);
        if (vorher !== null) f += x; // Zuflüsse vor dem ersten Stichtag stecken im Startwert
        if (t.typ === 'kauf' && !t.wiederanlage) netto += -(t.betrag || 0);
        if (t.typ === 'verkauf') netto -= t.betrag || 0;
      }
      let wert = 0; const teile = {};
      for (const [isin, n] of Object.entries(st)) if (n > 1e-6) { const w = n * (kursAm(reihe, isin, d) || 0); wert += w; teile[isin] = w; }
      out.push({ datum: d, wert, netto, fluss: f, teile, stueck: { ...st } });
      vorher = d;
    }
    return out;
  }

  // Vergleichswert auf den Stichtagen einer Kurve. Fehlen frühere Kurse, beginnt er beim ersten bekannten Kurs auf Höhe der Kurve,
  // statt bis dahin eine waagerechte Linie vorzutäuschen. kurve: [{datum, y}], Ergebnis: [{datum, y}]
  function vergleichsLinie(reihe, isin, kurve) {
    const l = reihe[isin] || []; if (!l.length) return [];
    const ab = kurve.filter((p) => p.datum >= l[0][0]); if (ab.length < 2) return [];
    const k0 = kursAm(reihe, isin, ab[0].datum);
    return ab.map((p) => ({ datum: p.datum, y: ab[0].y * kursAm(reihe, isin, p.datum) / k0 }));
  }

  // Zeitgewichtete Rendite (verkettet) über eine Wertreihe
  function twror(r) {
    let idx = 1; const verlauf = [{ datum: r[0] && r[0].datum, idx: 1 }];
    for (let k = 1; k < r.length; k++) {
      const a = r[k - 1].wert; const e = r[k].wert; const f = r[k].fluss;
      const basis = a + Math.max(0, f); // Zufluss am Tagesanfang angenommen
      if (basis > 1) idx *= (e + Math.max(0, -f)) / basis;
      verlauf.push({ datum: r[k].datum, idx });
    }
    return { gesamt: idx - 1, verlauf };
  }

  function izf(flows) {
    const f = flows.filter((x) => x.betrag && x.datum).map((x) => ({ t: Date.parse(x.datum), b: x.betrag })).sort((a, b) => a.t - b.t);
    if (f.length < 2 || !f.some((x) => x.b > 0) || !f.some((x) => x.b < 0)) return null;
    const t0 = f[0].t;
    if (f[f.length - 1].t - t0 < TAG * 7) return null;
    const npv = (r) => f.reduce((s, x) => s + x.b / Math.pow(1 + r, (x.t - t0) / TAG / 365.25), 0);
    let lo = -0.99; let hi = 10; let flo = npv(lo); const fhi = npv(hi);
    if (flo * fhi > 0) return null;
    for (let k = 0; k < 200; k++) { const m = (lo + hi) / 2; const fm = npv(m); if (Math.abs(fm) < 1e-7) return m; if (flo * fm < 0) hi = m; else { lo = m; flo = fm; } }
    return (lo + hi) / 2;
  }

  // Kennzahlen eines Zeitraums
  function kennzahlen(trades, reihe, verkaeufe, von, bis, { inflation = 0.02 } = {}) {
    const isins = [...new Set(trades.map((t) => t.isin).filter(Boolean))];
    const daten = stichtage(reihe, isins, von, bis);
    const r = wertReihe(trades, reihe, daten);
    const a = r[0]; const e = r[r.length - 1];
    const im = trades.filter((t) => t.datum > von && t.datum <= bis);
    const ints = intern(trades);
    let ein = 0; let aus = 0; let wieder = 0; let steuVerkauf = 0; let div = 0; let geb = 0; let steu = 0;
    const flows = [];
    if (a.wert > 0) flows.push({ datum: von, betrag: -a.wert });
    for (const t of im) {
      const x = fluss(t, reihe, ints);
      if (t.typ === 'kauf' && t.wiederanlage) wieder += x; else if (x > 0) ein += x; else if (t.typ !== 'dividende') aus += -x;
      if (t.typ === 'dividende') div += t.betrag || 0;
      if (t.typ === 'verkauf') steuVerkauf += t.steuern || 0;
      geb += t.gebuehren || 0; steu += t.steuern || 0;
      if (x) flows.push({ datum: t.datum, betrag: -x });
    }
    if (e.wert > 0) flows.push({ datum: bis, betrag: e.wert });
    const realisiert = verkaeufe.filter((v) => v.datum > von && v.datum <= bis).reduce((s, v) => s + v.gewinn, 0);
    const gesamtertrag = e.wert - a.wert - (ein - aus) + div - wieder;
    const kursgewinn = gesamtertrag - realisiert - div + steuVerkauf; // realisierte Gewinne sind vor Steuer
    const tw = twror(r);
    const jahre = Math.max((Date.parse(bis) - Date.parse(von)) / TAG / 365.25, 1 / 365);
    const i = izf(flows);
    const infl = Math.pow(1 + inflation, Math.min(jahre, 1)) - 1;
    return {
      von, bis, reihe: r, wertStart: a.wert, wertEnde: e.wert, einzahlungen: ein, auszahlungen: aus, investiert: e.netto,
      kursgewinn, kursgewinnPct: (a.wert + ein) > 0 ? kursgewinn / (a.wert + ein) : null, realisiert, dividenden: div, gebuehren: geb, steuern: steu,
      gesamtertrag, twror: tw.gesamt, twrorPa: jahre >= 1 ? Math.pow(1 + tw.gesamt, 1 / jahre) - 1 : null, twrorVerlauf: tw.verlauf,
      izf: i, inflation: jahre >= 1 ? inflation : infl, realrendite: i == null ? null : (1 + i) / (1 + inflation) - 1, jahre,
    };
  }

  // Rendite je Kalenderjahr
  function jahresrenditen(trades, reihe, verkaeufe, heute, inflationStandard = 0.02) {
    const erster = trades.map((t) => t.datum).filter(Boolean).sort()[0];
    if (!erster) return [];
    const out = [];
    for (let j = +erster.slice(0, 4); j <= +heute.slice(0, 4); j++) {
      const von = j === +erster.slice(0, 4) ? plusTage(erster, -1) : `${j - 1}-12-31`;
      const bis = j === +heute.slice(0, 4) ? heute : `${j}-12-31`;
      const k = kennzahlen(trades, reihe, verkaeufe, von, bis, { inflation: inflationJahr(j, inflationStandard) });
      const inf = inflationJahr(j, inflationStandard);
      out.push({ jahr: j, twror: k.twror, izf: k.izf, gesamtertrag: k.gesamtertrag, inflation: inf, real: k.twror == null ? null : (1 + k.twror) / (1 + inf) - 1, teiljahr: von !== `${j - 1}-12-31` || bis !== `${j}-12-31` });
    }
    return out.reverse();
  }

  // ---------- Klassifizierung ----------
  // Verbreitete ETFs, deren Name in Abrechnungen oft weder „ETF“ noch den Anbieter nennt (z. B. Trade Republic)
  const ETF_ISIN = new Set(['IE00B4L5Y983', 'IE00B6R52259', 'IE00B52SFT06', 'IE00B3RBWM25', 'IE00BK5BQT80', 'IE0001UQQ933', 'IE0009DRDY20']);
  function assetklasse(isin, name = '') {
    if (isin === 'BTC' || /bitcoin|ethereum|krypto/i.test(name)) return 'Krypto';
    if (/turbo|zertifikat|optionsschein|knock|faktor|mini.?future|warrant|\bcall\b|\bput\b|t\+b|turboc/i.test(name)) return 'Derivate';
    if (ETF_ISIN.has(isin) || /\((acc|dist|inc|thes\.?|aussch\.?)\)|all[- ]world|all country/i.test(name)) return 'ETF';
    if (/\betf\b|ucits|ishs|ishares|vanguard|amundi|xtrackers|lyxor|spdr|invesco|wisdomtree|l&g|index|msci/i.test(name)) return 'ETF';
    if (/fonds|fund|invest|sicav/i.test(name)) return 'Fonds';
    return 'Aktien';
  }
  const istFonds = (k) => k === 'ETF' || k === 'Fonds';
  // Teilfreistellung, solange nichts eingestellt ist: 30 % für Fonds (Annahme Aktienfonds), sonst keine
  const tfStandard = (isin, name) => (istFonds(assetklasse(isin, name)) ? 0.3 : 0);

  // Gewinner und Verlierer im Zeitraum (je Wertpapier)
  function topFlop(wertpapiere, reihe, von, bis) {
    return wertpapiere.filter((w) => w.stueck > 1e-6 && w.wert > 0.5).map((w) => {
      const k0 = kursAm(reihe, w.isin, von); const k1 = kursAm(reihe, w.isin, bis) || w.kurs;
      return { isin: w.isin, name: w.name, kurs: k1, pct: k0 ? k1 / k0 - 1 : null, eur: k0 ? (k1 - k0) * w.stueck : null };
    }).filter((x) => x.pct != null).sort((a, b) => b.pct - a.pct);
  }
  // Letzte Tagesänderung je Wertpapier
  function tagesaenderung(reihe, isin) {
    const l = reihe[isin] || []; if (l.length < 2) return null;
    const [d1, k1] = l[l.length - 1]; const [, k0] = l[l.length - 2];
    return { datum: d1, pct: k0 ? k1 / k0 - 1 : null, diff: k1 - k0 };
  }

  // ---------- Dividenden ----------
  function dividenden(trades, kalender, wert, heute) {
    const j = +heute.slice(0, 4);
    const proJahr = {}; const proWp = {};
    for (const t of trades) if (t.typ === 'dividende') {
      const y = +t.datum.slice(0, 4); proJahr[y] = (proJahr[y] || 0) + (t.betrag || 0);
      const w = (proWp[t.isin] = proWp[t.isin] || { isin: t.isin, name: t.name, jahre: {} }); w.jahre[y] = (w.jahre[y] || 0) + (t.betrag || 0); if ((t.name || '').length > (w.name || '').length) w.name = t.name;
    }
    const ab12 = plusTage(heute, -365);
    const l12 = trades.filter((t) => t.typ === 'dividende' && t.datum > ab12).reduce((s, t) => s + (t.betrag || 0), 0);
    const prognose = {};
    for (const v of (kalender && kalender.vorschau) || []) { const y = +v.datum.slice(0, 4); prognose[y] = (prognose[y] || 0) + v.betrag; const w = (proWp[v.isin] = proWp[v.isin] || { isin: v.isin, name: v.name, jahre: {} }); w.prognose = w.prognose || {}; w.prognose[y] = (w.prognose[y] || 0) + v.betrag; }
    const a = proJahr[j - 1]; const b = proJahr[j - 3];
    return { jahr: j, dieses: proJahr[j] || 0, l12, proMonat: l12 / 12, rendite: wert > 0 ? l12 / wert : null, cagr2: a && b ? Math.pow(a / b, 1 / 2) - 1 : null, proJahr, prognose, proWp: Object.values(proWp) };
  }

  // ---------- Steuern ----------
  // Ausschüttung je Anteil im Jahr (vor Steuer) je ISIN. Sie gilt für den ganzen Fonds, deshalb zählt das Depot,
  // das alle Termine mitgenommen hat, auch für Depots, die später dazukamen.
  function jeAnteilAusgeschuettet(trades, paare, jahr) {
    const imDepot = new Set([...paare].filter(([e, a]) => e.ordner === a.ordner).flat());
    const je = {}; const out = {};
    for (const t of trades) if (t.typ === 'dividende' && t.datum.slice(0, 4) === String(jahr)) {
      const n = trades.filter((x) => x.ordner === t.ordner && x.isin === t.isin && x.datum <= t.datum && !imDepot.has(x)).reduce((s, x) => s + wirkung(x), 0);
      if (n > 0) { const d = (je[t.isin] = je[t.isin] || {}); d[t.ordner] = (d[t.ordner] || 0) + brutto(t) / n; }
    }
    for (const [isin, d] of Object.entries(je)) out[isin] = Math.max(...Object.values(d));
    return out;
  }
  // Ausschüttung vor Steuerabzug (gebucht wird der Betrag nach Steuer)
  const brutto = (t) => (t.betrag || 0) + (t.steuern || 0);

  // Vorabpauschale eines Jahres je Depot (Schätzung, Stand heute für das laufende Jahr)
  const steuersatz = (kist) => (kist ? 0.25 / (1 + kist / 4) * (1 + 0.055 + kist) : 0.26375);
  function vorabpauschale(trades, reihe, jahr, heute, { teilfreistellung = 0.3, tf = {}, kist = 0, basiszins = null, endFaktor = 1 } = {}) {
    const bz = BASISZINS[jahr] ?? basiszins;
    if (bz == null) return { jahr, basiszins: null, depots: [], summe: 0, steuer: 0 };
    const start = `${jahr - 1}-12-31`; const ende = jahr === +heute.slice(0, 4) ? heute : `${jahr}-12-31`;
    // Bestand am Stichtag mit ursprünglichem Kaufdatum: Ein Depotwechsel ist kein neuer Kauf, verkaufte Anteile fallen weg.
    // Ist ein Übertrag am Stichtag noch unterwegs, zählt die spätere Einlieferung schon mit.
    const paare = Kern.uebertraege(trades);
    const bisEnde = trades.filter((t) => t.isin && (t.datum <= ende || (paare.has(t) && paare.get(t).datum <= ende)));
    const ausschuettung = jeAnteilAusgeschuettet(bisEnde, paare, jahr);
    const depots = {}; const ohne = []; // Bestände ohne Vorabpauschale mit Grund, damit nichts still fehlt
    for (const p of Kern.fifo(bisEnde, { heute: ende }).positionen) {
      const { ordner, isin, name } = p;
      if (p.stueck <= 1e-6) continue;
      if (!istFonds(assetklasse(isin, name))) { ohne.push({ ordner, isin, name, grund: `kein Fonds (${assetklasse(isin, name)})` }); continue; }
      const p0 = kursAm(reihe, isin, start); const p1r = kursAm(reihe, isin, ende);
      if (!p0 || !p1r) { ohne.push({ ordner, isin, name, grund: 'kein Kurs bekannt' }); continue; }
      const p1 = ende === heute ? p1r * endFaktor : p1r;
      const tfI = tf[isin] ?? teilfreistellung;
      const dist = ausschuettung[isin] || 0;
      const basis = p0 * bz * 0.7;
      const jeAnteil = Math.max(0, Math.min(basis, p1 - p0 + dist) - dist);
      if (jeAnteil <= 0) { ohne.push({ ordner, isin, name, grund: p1 <= p0 ? 'kein Wertzuwachs im Jahr' : 'Ausschüttung deckt den Basisertrag' }); continue; }
      // Anteile vom Jahresanfang voll, Käufe im Jahr um 1/12 je vollem Monat davor gekürzt
      let anfang = 0; const monate = {};
      for (const l of p.lots) if (l.datum <= start) anfang += l.stueck; else { const m = +l.datum.slice(5, 7); monate[m] = (monate[m] || 0) + l.stueck; }
      const zukaeufe = Object.entries(monate).map(([m, stueck]) => ({ monat: +m, stueck, zwoelftel: 13 - m, zaehlt: stueck * (13 - m) / 12 }));
      const gewichtet = anfang + zukaeufe.reduce((s, z) => s + z.zaehlt, 0);
      const vp = gewichtet * jeAnteil;
      const d = (depots[ordner] = depots[ordner] || { ordner, vp: 0, steuerpflichtig: 0, posten: [] });
      d.vp += vp; d.steuerpflichtig += vp * (1 - tfI); d.posten.push({ isin, name, vp, jeAnteil, anteile: gewichtet, anfang, zukaeufe, p0, p1, basis, dist });
    }
    const satz = steuersatz(kist);
    const liste = Object.values(depots).filter((d) => d.vp >= 0.5).map((d) => ({ ...d, steuer: d.steuerpflichtig * satz })).sort((a, b) => b.vp - a.vp);
    for (const d of Object.values(depots)) if (d.vp < 0.5) for (const x of d.posten) ohne.push({ ordner: d.ordner, isin: x.isin, name: x.name, grund: 'unter 0,50 €' });
    return { jahr, basiszins: bz, ohne, depots: liste, summe: liste.reduce((s, d) => s + d.vp, 0), steuerpflichtig: liste.reduce((s, d) => s + d.steuerpflichtig, 0), steuer: liste.reduce((s, d) => s + d.steuer, 0) };
  }

  // Vorabpauschale eines künftigen Jahres: heutiger Bestand und Kurs als Startwert, Annahmen für Basiszins, Kursentwicklung und Sparrate
  function vpPrognose(trades, reihe, jahr, heute, { basiszins = 0.03, wachstum = 0.05, teilfreistellung = 0.3, tf = {}, kist = 0, sparrate = {} } = {}) {
    const gruppen = {};
    for (const t of trades) if (t.isin) (gruppen[t.ordner + '|' + t.isin] = gruppen[t.ordner + '|' + t.isin] || []).push(t);
    const depots = {}; const vor = plusTage(heute, -365);
    for (const [key, ts] of Object.entries(gruppen)) {
      const [ordner, isin] = key.split('|');
      const name = (ts.find((t) => t.name) || {}).name || isin;
      if (!istFonds(assetklasse(isin, name))) continue;
      const n = ts.reduce((s, t) => s + wirkung(t), 0);
      const p0 = kursAm(reihe, isin, heute);
      if (!p0 || n <= 1e-6) continue;
      const dist12 = ts.filter((t) => t.typ === 'dividende' && t.datum > vor).reduce((s, t) => s + brutto(t), 0) / n;
      const basis = p0 * basiszins * 0.7;
      const jeAnteil = Math.max(0, Math.min(basis, p0 * wachstum + dist12) - dist12);
      const rate = sparrate[ordner + '|' + isin] || 0; // € je Monat
      const sparAnteile = rate > 0 ? Array.from({ length: 12 }, (_, m) => rate / (p0 * (1 + wachstum * m / 12)) * (12 - m) / 12).reduce((a, b) => a + b, 0) : 0; // gleiche Regel wie oben: der Kaufmonat zählt mit
      const vp = (n + sparAnteile) * jeAnteil;
      const tfI = tf[isin] ?? teilfreistellung;
      const d = (depots[ordner] = depots[ordner] || { ordner, vp: 0, steuerpflichtig: 0, posten: [] });
      d.vp += vp; d.steuerpflichtig += vp * (1 - tfI); d.posten.push({ isin, name, vp, jeAnteil, anteile: n, sparAnteile, p0, basis, dist: dist12 });
    }
    const satz = steuersatz(kist);
    const liste = Object.values(depots).filter((d) => d.vp >= 0.5).map((d) => ({ ...d, steuer: d.steuerpflichtig * satz })).sort((a, b) => b.vp - a.vp);
    return { jahr, basiszins, depots: liste, summe: liste.reduce((s, d) => s + d.vp, 0), steuerpflichtig: liste.reduce((s, d) => s + d.steuerpflichtig, 0), steuer: liste.reduce((s, d) => s + d.steuer, 0) };
  }

  // Ausgeschöpfter Freibetrag im Jahr je Depot (Schätzung: realisierte Gewinne, Ausschüttungen, Vorabpauschale des Vorjahres)
  function freibetragGenutzt(trades, verkaeufe, vpVorjahr, jahr, { teilfreistellung = 0.3, tf = {} } = {}) {
    const j = String(jahr); const out = {};
    const add = (o, x) => { out[o] = (out[o] || 0) + x; };
    for (const v of verkaeufe) if (v.datum.slice(0, 4) === j && v.isin !== 'BTC') add(v.ordner, v.gewinn * (istFonds(assetklasse(v.isin, v.name)) ? 1 - (tf[v.isin] ?? teilfreistellung) : 1));
    for (const t of trades) if (t.typ === 'dividende' && t.datum.slice(0, 4) === j) add(t.ordner, brutto(t) * (istFonds(assetklasse(t.isin, t.name)) ? 1 - (tf[t.isin] ?? teilfreistellung) : 1));
    for (const d of (vpVorjahr && vpVorjahr.depots) || []) add(d.ordner, d.steuerpflichtig);
    return out;
  }

  // ---------- Budget ----------
  function periodeVon(datum, art) {
    if (art === 'jahr') return datum.slice(0, 4);
    if (art === 'quartal') return `${datum.slice(0, 4)}-Q${Math.floor((+datum.slice(5, 7) - 1) / 3) + 1}`;
    return datum.slice(0, 7);
  }
  function periodenFolge(letzte, art, n) {
    const out = [letzte];
    for (let k = 1; k < n; k++) {
      const p = out[0];
      if (art === 'jahr') out.unshift(String(+p - 1));
      else if (art === 'quartal') { const [y, q] = [+p.slice(0, 4), +p.slice(6)]; out.unshift(q === 1 ? `${y - 1}-Q4` : `${y}-Q${q - 1}`); }
      else { const [y, m] = p.split('-').map(Number); out.unshift(m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`); }
    }
    return out;
  }
  function verschiebe(p, art, n) {
    if (art === 'jahr') return String(+p + n);
    if (art === 'quartal') { let y = +p.slice(0, 4); let q = +p.slice(6) + n; while (q > 4) { q -= 4; y++; } while (q < 1) { q += 4; y--; } return `${y}-Q${q}`; }
    let [y, m] = p.split('-').map(Number); m += n; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return `${y}-${String(m).padStart(2, '0')}`;
  }
  function budgetPerioden(buchungen, art) {
    const p = {};
    for (const b of buchungen) {
      const k = periodeVon(b.datum, art);
      const x = (p[k] = p[k] || { einnahmen: 0, ausgaben: 0, sparen: 0, kat: {}, katE: {}, anzahl: {} });
      if (b.art === 'einnahme') { x.einnahmen += b.betrag; x.katE[b.kategorie] = (x.katE[b.kategorie] || 0) + b.betrag; }
      else if (b.art === 'ausgabe') { x.ausgaben -= b.betrag; x.kat[b.kategorie] = (x.kat[b.kategorie] || 0) - b.betrag; x.anzahl[b.kategorie] = (x.anzahl[b.kategorie] || 0) + 1; }
      else if (b.art === 'sparen') x.sparen -= b.betrag;
    }
    for (const x of Object.values(p)) { x.saldo = x.einnahmen - x.ausgaben; x.sparquote = x.einnahmen > 0 ? (x.einnahmen - x.ausgaben) / x.einnahmen : null; }
    return p;
  }
  // Monate einer Periode (für Monatsbudgets)
  const monateIn = (p, art) => (art === 'jahr' ? 12 : art === 'quartal' ? 3 : 1);

  return { vergleichsLinie, zeitraum, stichtage, wertReihe, twror, izf, kennzahlen, jahresrenditen, assetklasse, istFonds, tfStandard, brutto, topFlop, tagesaenderung, dividenden, vorabpauschale, vpPrognose, steuersatz, freibetragGenutzt, budgetPerioden, periodeVon, periodenFolge, verschiebe, monateIn, kursAm, INFLATION, BASISZINS, inflationJahr, plusTage };
});
