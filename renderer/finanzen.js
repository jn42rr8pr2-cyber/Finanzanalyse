// Übersicht, Investments (Positionen, Analyse, Dividenden, Steuern, Watchlist), Budget (Analyse, Sankey, Budgets)
// und Präsentationsmodus. Nutzt die Hilfsfunktionen aus app.js (wird davor geladen, Aufruf erst zur Laufzeit).

// Reiter-Gruppen: Hauptreiter → Unterseiten (ui.tab ist immer die Unterseite)
const GRUPPEN = [
  { id: 'uebersicht', name: 'Übersicht', subs: [['uebersicht', 'Dashboard']] },
  { id: 'investments', name: 'Investments', subs: [['positionen', 'Positionen'], ['depot', 'Depot-Auswertung'], ['wp', 'Buchungen'], ['analyse', 'Analyse'], ['dividenden', 'Dividenden'], ['look', 'Look-through'], ['verkauf', 'Verkauf simulieren'], ['watchlist', 'Watchlist']] },
  { id: 'budget', name: 'Budget', subs: [['banalyse', 'Analyse'], ['sankey', 'Sankey'], ['budgets', 'Budgets'], ['budget', 'Jahresbilanz'], ['buchungen', 'Buchungen']] },
  { id: 'steuern', name: 'Steuern', subs: [['steuern', 'Freistellungsaufträge'], ['vorab', 'Vorabpauschale'], ['splanung', 'Planung nächstes Jahr']] },
  { id: 'kinder', name: 'Kinder-Depots', subs: [['kinder', 'Kinder-Depots']] },
  { id: 'pruefung', name: 'Prüfbericht', subs: [['pruefung', 'Prüfbericht']] },
  { id: 'regeln', name: 'Kategorien & Regeln', subs: [['regeln', 'Kategorien & Regeln']] },
  { id: 'einst', name: 'Einstellungen', subs: [['einst', 'Einstellungen']] },
];
const gruppeVon = (tab) => (GRUPPEN.find((g) => g.subs.some(([s]) => s === tab)) || GRUPPEN[0]);
const letzteSub = {};
function subnav() {
  const g = gruppeVon(ui.tab);
  letzteSub[g.id] = ui.tab;
  if (g.subs.length < 2) return '';
  return `<nav class="subnav">${g.subs.map(([s, n]) => `<button data-sub="${s}" class="${s === ui.tab ? 'active' : ''}">${n}</button>`).join('')}</nav>`;
}
const zuGruppe = (id) => { const g = GRUPPEN.find((x) => x.id === id) || GRUPPEN[0]; return letzteSub[g.id] || g.subs[0][0]; };

const ZEITRAEUME = [['1w', '1W'], ['1m', '1M'], ['ytd', 'YTD'], ['1j', '1J'], ['3j', '3J'], ['5j', '5J'], ['max', 'Max']];
const zrLeiste = (key = 'zr') => `<div class="seg">${ZEITRAEUME.map(([k, t]) => `<button class="${(ui[key] || '1j') === k ? 'on' : ''}" data-zrf="${k}" data-zrkey="${key}">${t}</button>`).join('')}</div>`;
const inflationStd = () => (B.einst && B.einst.inflation != null ? B.einst.inflation : 0.02);
const erstesDatum = () => R.depotTrades.map((t) => t.datum).filter(Boolean).sort()[0];
const KLASSEN_FARBE = { ETF: 'var(--s1)', Aktien: 'var(--s2)', Fonds: 'var(--s7)', Krypto: 'var(--s4)', Derivate: 'var(--s8)', Cash: 'var(--s3)' };

// Positionen über alle Depots (ohne Kinder), mit Assetklasse
function positionenListe() {
  return R.wertpapiere.filter((w) => w.stueck > 1e-6 && w.wert > 0.005).map((w) => ({ ...w, klasse: Analyse.assetklasse(w.isin, w.name), tag: Analyse.tagesaenderung(R.reihe, w.isin) }));
}
function kennzahlenZeitraum(z) {
  const zr = Analyse.zeitraum(z, R.heute, erstesDatum());
  return Analyse.kennzahlen(R.depotTrades, R.reihe, R.verkaeufe, zr.von, zr.bis, { inflation: inflationStd() });
}

// ======================================================================
// Übersicht
// ======================================================================
function renderUebersicht() {
  if (!R.positionen.length && !R.buchungen.length) return leer('Noch keine Unterlagen eingelesen. Oben auf „Neue Unterlagen einlesen“ klicken.');
  const z = ui.zr || '1j';
  const k = kennzahlenZeitraum(z);
  const konten = Kern.kontostaende(B);
  const cash = konten.reduce((s, x) => s + x.saldo, 0);
  const pos = positionenListe();
  const depotwert = R.gesamt.wert;
  // Ältester Import der Ordner, die zu einem Depot zusammengefasst sind
  const stand = Kern.importStand(B);
  const imp = (g) => { const d = stand.filter((o) => { const x = B.konten.find((y) => y.ordner === o.ordner) || {}; return (x.gruppe || o.ordner) === g; }).map((o) => o.importiert).filter(Boolean).sort()[0]; return d ? ` <span class="small muted">Import ${dat(d)}</span>` : ''; };
  const gesamt = depotwert + cash;
  const ertragGesamt = k.gesamtertrag;
  // Aufteilung nach Assetklassen
  const klassen = {};
  for (const p of pos) klassen[p.klasse] = (klassen[p.klasse] || 0) + p.wert;
  if (cash > 0) klassen.Cash = cash;
  const kl = Object.entries(klassen).sort((a, b) => b[1] - a[1]);
  const modus = ui.uModus || 'vermoegen';
  let h = `<div class="card"><div class="toolbar"><div class="seg"><button class="${modus === 'vermoegen' ? 'on' : ''}" data-umodus="vermoegen">Vermögen</button><button class="${modus === 'rendite' ? 'on' : ''}" data-umodus="rendite">Rendite</button></div><span class="spacer"></span>${zrLeiste()}
    ${vergleichWahl(pos)}</div>${vergleichHinweis(k.reihe)}
    <div class="gross">${modus === 'vermoegen' ? `${eur(gesamt, true)} <span class="${vz(ertragGesamt)} klein">${ertragGesamt >= 0 ? '+' : ''}${eur(ertragGesamt, true)}</span>` : `<span class="${vz(k.twror)}">${pct(k.twror)}</span> <span class="klein muted">zeitgewichtet (TWROR)</span>`}</div>
    <div class="small muted">${modus === 'vermoegen' ? `Gesamtvermögen (Depots ${eur(depotwert, true)} + Konten ${eur(cash, true)}) · Gewinn im Zeitraum` : `IZF ${pct(k.izf)} p. a. im Zeitraum`}</div>
    <div id="chUeb"></div></div>`;
  h += `<div class="grid2">
    ${karte('Aufteilung', `<div class="donutwrap"><div id="chKlassen"></div><table>${kl.map(([n, w]) => `<tr><td><span class="dot" style="background:${KLASSEN_FARBE[n] || GRAU}"></span>${n}</td><td class="num">${eur(w, true)}</td><td class="num muted">${pct(w / (gesamt || 1))}</td></tr>`).join('')}</table></div>`)}
    ${karte(`Kennzahlen · ${ZEITRAEUME.find((x) => x[0] === z)[1]}`, `<table class="kz">
      <tr><td>Investiertes Kapital</td><td class="num">${eur(k.investiert, true)}</td><td></td></tr>
      <tr><td>Kursgewinn</td><td class="num ${vz(k.kursgewinn)}">${eur(k.kursgewinn, true)}</td><td class="num ${vz(k.kursgewinn)}">${pct(k.kursgewinnPct)}</td></tr>
      <tr><td>Realisierte Gewinne</td><td class="num ${vz(k.realisiert)}">${eur(k.realisiert, true)}</td><td></td></tr>
      <tr><td>Dividenden</td><td class="num">${eur(k.dividenden, true)}</td><td></td></tr>
      <tr><td>Steuern &amp; Gebühren</td><td class="num">${eur(k.gebuehren + k.steuern, true)}</td><td></td></tr>
      <tr class="sum"><td>Gesamtertrag</td><td class="num ${vz(k.gesamtertrag)}">${eur(k.gesamtertrag, true)}</td><td></td></tr>
      <tr><td>TWROR</td><td></td><td class="num ${vz(k.twror)}">${pct(k.twror)}${k.twrorPa != null ? ` <span class="muted small">(${pct(k.twrorPa)} p. a.)</span>` : ''}</td></tr>
      <tr><td>IZF</td><td></td><td class="num ${vz(k.izf)}">${pct(k.izf)} <span class="muted small">p. a.</span></td></tr>
      <tr><td>Inflation</td><td></td><td class="num">${pct(k.inflation)}</td></tr>
      <tr><td>Realrendite (IZF)</td><td></td><td class="num ${vz(k.realrendite)}">${pct(k.realrendite)}</td></tr></table>
      ${methode('Gesamtertrag = Wert am Ende − Wert am Anfang − neu eingezahlt + Dividenden, soweit nicht wieder angelegt. Kursgewinn = Gesamtertrag − realisierte Gewinne − Dividenden + Steuern auf Verkäufe (realisierte Gewinne sind vor Steuer). TWROR verkettet die Tagesrenditen und blendet Ein- und Auszahlungen aus; IZF berücksichtigt den Zeitpunkt jeder Zahlung. Realrendite = (1 + IZF) / (1 + Inflation) − 1. Ohne Kinder-Depots.')}`)}
  </div>`;
  // Top / Flop
  const tf = Analyse.topFlop(pos, R.reihe, ui.tfTag ? Analyse.plusTage(R.heute, -1) : k.von, R.heute);
  const tfTag = ui.tfTag ? pos.map((p) => ({ ...p, pct: p.tag && p.tag.pct, eur: p.tag ? p.tag.diff * p.stueck : null })).filter((x) => x.pct != null).sort((a, b) => b.pct - a.pct) : tf;
  const zeileTf = (x) => `<tr><td>${esc(x.name)}</td><td class="num">${eur(x.kurs)}</td><td class="num ${vz(x.pct)}">${pct(x.pct)}</td><td class="num ${vz(x.eur)}">${eur(x.eur, true)}</td></tr>`;
  h += `<div class="grid2">${karte('Holdings: Top &amp; Flop', `<div class="toolbar"><div class="seg"><button class="${ui.tfTag ? 'on' : ''}" data-tftag="1">1 Tag</button><button class="${ui.tfTag ? '' : 'on'}" data-tftag="">Zeitraum</button></div></div>
      ${(() => { const n = Math.min(3, Math.ceil(tfTag.length / 2)); const top = tfTag.slice(0, n); const flop = tfTag.slice(n).slice(-3).reverse();
        return `<table><tr><th>Top</th><th class="num">Kurs</th><th class="num">%</th><th class="num">€</th></tr>${top.map(zeileTf).join('')}
        <tr><th>Flop</th><th></th><th></th><th></th></tr>${flop.map(zeileTf).join('') || '<tr><td class="muted" colspan="4">–</td></tr>'}</table>`; })()}`)}
    ${karte('Portfolios &amp; Konten', `<table>
      <tr class="sum"><td>Depots</td><td class="num">${eur(depotwert, true)}</td></tr>
      ${Object.entries(R.depotSummen).sort((a, b) => b[1].wert - a[1].wert).map(([n, s]) => `<tr><td class="einr">${esc(n)}${imp(n)}</td><td class="num">${eur(s.wert, true)}</td></tr>`).join('')}
      <tr class="sum"><td>Konten</td><td class="num">${eur(cash, true)}</td></tr>
      ${konten.map((x) => `<tr><td class="einr">${esc(x.name)} <span class="small muted">Stand ${dat(x.datum)}</span></td><td class="num">${eur(x.saldo, true)}</td></tr>`).join('') || '<tr><td class="einr muted" colspan="2">Kontostände kommen aus den Kontoauszügen.</td></tr>'}
      ${R.kinder.length ? `<tr><td class="muted small" colspan="2">Kinder-Depots (${eur(R.kinder.reduce((s, x) => s + x.wert, 0), true)}) zählen nicht zum Vermögen.</td></tr>` : ''}</table>`)}</div>`;
  // Einnahmen & Ausgaben + Budgets
  const per = Analyse.budgetPerioden(R.buchungen, 'monat');
  const monate = Analyse.periodenFolge(R.heute.slice(0, 7), 'monat', 12);
  const akt = per[R.heute.slice(0, 7)] || per[monate[10]] || { einnahmen: 0, ausgaben: 0, saldo: 0, sparen: 0, sparquote: null, kat: {} };
  h += `<div class="grid2">${karte('Einnahmen &amp; Ausgaben', `<div id="chUebEA"></div><div class="kpis klein3">${kpi('Einnahmen', eur(akt.einnahmen, true), monatName(R.heute.slice(0, 7)))}${kpi('Ausgaben', eur(-akt.ausgaben, true))}${kpi('Saldo', eur(akt.saldo, true), '', vz(akt.saldo))}${kpi('Gespart', eur(akt.sparen, true), 'Sparquote ' + pct(akt.sparquote))}</div>`)}
    ${karte('Budgets', budgetBalken(akt, 1, 5) || `<p class="muted">Noch keine Budgets angelegt. <button class="link" data-sub="budgets">Budgets anlegen</button></p>`)}</div>`;
  setTimeout(() => {
    const r = k.reihe;
    if (modus === 'vermoegen') {
      // Konten: Saldo des jeweils letzten Auszugs dazurechnen
      const kontoAm = (d) => konten.reduce((s, x) => { let v = null; for (const p of x.verlauf) if (p.datum <= d) v = p.saldo; return s + (v ?? 0); }, 0);
      const serien = [{ name: 'Vermögen', farbe: 'var(--s1)', punkte: r.map((p) => ({ x: Date.parse(p.datum), y: p.wert + kontoAm(p.datum) })) },
        { name: 'investiert', farbe: 'var(--s0)', stufe: true, punkte: r.map((p) => ({ x: Date.parse(p.datum), y: p.netto + kontoAm(p.datum) })) }];
      vergleichSerie(serien, r.map((p) => ({ datum: p.datum, y: p.wert + kontoAm(p.datum) })), (y) => y);
      Charts.linie($('chUeb'), { serien, format: (v, kurz) => (kurz ? eurK(v) : eur(v, true)), hoehe: 300 });
    } else {
      const serien = [{ name: 'Rendite (TWROR)', farbe: 'var(--s1)', punkte: k.twrorVerlauf.map((p) => ({ x: Date.parse(p.datum), y: p.idx - 1 })) }];
      vergleichSerie(serien, k.twrorVerlauf.map((p) => ({ datum: p.datum, y: p.idx })), (y) => y - 1);
      Charts.linie($('chUeb'), { serien, format: (v) => pct(v), hoehe: 300 });
    }
    Charts.ring($('chKlassen'), { teile: kl.map(([n, w]) => ({ name: n, wert: w, farbe: KLASSEN_FARBE[n] || GRAU })), format: (v) => eur(v, true), mitte: eurK(gesamt) });
    Charts.balken($('chUebEA'), { labels: monate.map((m) => monatName(m, true)), serien: [{ name: 'Einnahmen', farbe: 'var(--s3)', werte: monate.map((m) => (per[m] || {}).einnahmen || 0) }, { name: 'Ausgaben', farbe: 'var(--s8)', werte: monate.map((m) => (per[m] || {}).ausgaben || 0) }], format: (v, kk) => (kk ? eurK(v) : eur(v, true)), hoehe: 200 });
  });
  return h;
}
const MONATE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
function monatName(p, kurz) {
  if (/^\d{4}-\d{2}$/.test(p)) return kurz ? `${MONATE[+p.slice(5) - 1]} ${p.slice(2, 4)}` : `${['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'][+p.slice(5) - 1]} ${p.slice(0, 4)}`;
  if (/Q/.test(p)) return kurz ? `${p.slice(5)}/${p.slice(2, 4)}` : `${p.slice(5)}. Quartal ${p.slice(0, 4)}`.replace('Q', '');
  return p;
}
// Vergleichswert: bekannte Welt-ETFs oder ein Wertpapier aus dem Depot
const vergleichName = (isin) => { const v = Kern.VERGLEICHE.find((x) => x.isin === isin); return v ? v.name : (R.wertpapiere.find((p) => p.isin === isin) || {}).name || isin; };
function vergleichWahl(pos) {
  const wahl = B.einst.vergleich || '';
  const opt = (isin, text) => `<option value="${esc(isin)}"${wahl === isin ? ' selected' : ''}>${esc(text)}</option>`;
  const eigene = pos.filter((p) => (p.klasse === 'ETF' || p.klasse === 'Krypto') && !Kern.VERGLEICHE.some((v) => v.isin === p.isin));
  return `<select id="uVergleich"><option value="">Vergleichen mit …</option><optgroup label="Bekannte Welt-ETFs">${Kern.VERGLEICHE.map((v) => opt(v.isin, `${v.name} (${v.etf})`)).join('')}</optgroup>${eigene.length ? `<optgroup label="Aus deinen Depots">${eigene.map((p) => opt(p.isin, p.name)).join('')}</optgroup>` : ''}</select>`;
}
function vergleichHinweis(r) {
  const isin = B.einst.vergleich; if (!isin || !r.length) return '';
  const l = R.reihe[isin] || []; const fehler = ((B.kurseOnline || {}).fehler || {})[isin];
  const text = ui.vglLaedt === isin ? 'Kurse für den Vergleich werden geholt …'
    : !l.length ? `Noch keine Kurse für ${vergleichName(isin)}. ${fehler ? fehler + '.' : 'Sie kommen mit „Kurse aktualisieren“.'}`
      : l[0][0] > r[0].datum ? `${vergleichName(isin)}: Kurse erst ab ${dat(l[0][0])} vorhanden, der Vergleich beginnt dort.` : '';
  const knopf = ui.vglLaedt !== isin && isin !== 'BTC' && (!l.length || l[0][0] > r[0].datum) ? ' <button class="link" data-kursimport="1">Alte Kurse importieren …</button>' : '';
  return text ? `<div class="small muted">${esc(text)}${knopf}</div>` : '';
}
function vergleichSerie(serien, kurve, y) {
  const isin = B.einst.vergleich; if (!isin) return;
  const v = Analyse.vergleichsLinie(R.reihe, isin, kurve);
  if (v.length) serien.push({ name: 'Vergleich: ' + vergleichName(isin), farbe: 'var(--s2)', gestrichelt: true, punkte: v.map((p) => ({ x: Date.parse(p.datum), y: y(p.y) })) });
}
// Einmaliger Import alter Kurse: je Datei das Wertpapier bestätigen (ISIN aus Name oder Inhalt vorbelegt)
async function kurseImportieren() {
  let dateien; try { dateien = await call('kursdateien-laden'); } catch (e) { toast(e.message); return; }
  if (!dateien || !dateien.length) return;
  const papiere = new Map(Kern.VERGLEICHE.map((v) => [v.isin, `${v.name} (${v.etf})`]));
  for (const p of [...R.wertpapiere, ...R.kinder.flatMap((k) => k.positionen), ...(B.einst.watchlist || [])]) if (p.isin && p.isin !== 'BTC' && !papiere.has(p.isin)) papiere.set(p.isin, p.name || p.isin);
  const bericht = [];
  for (const f of dateien) {
    try {
      if (f.fehler) throw new Error(f.fehler);
      const punkte = Kern.kurseAusCsv(f.text);
      const vor = [...papiere.keys()].find((i) => f.name.includes(i)) || [...papiere.keys()].find((i) => f.text.slice(0, 2000).includes(i)) || B.einst.vergleich;
      const w = await dialog(`<h2>Kurse zuordnen</h2><p>${esc(f.name)}: ${punkte.length} Kurse, ${dat(punkte[0][0])} bis ${dat(punkte[punkte.length - 1][0])}, zuletzt ${eur(punkte[punkte.length - 1][1])}</p><p><label>Wertpapier <select name="isin">${[...papiere].map(([i, n]) => `<option value="${esc(i)}"${i === vor ? ' selected' : ''}>${esc(n)} · ${esc(i)}</option>`).join('')}</select></label></p><p class="small muted">Die Kurse müssen in Euro sein.</p>`, [['Überspringen', null], ['Importieren', 'form', true]]);
      if (!w) continue;
      const e = Kern.importiereKurse(B, w.isin, punkte);
      bericht.push(`${papiere.get(w.isin)}: ${e.neu} neue Kurse ab ${dat(e.von)}${e.geprueft ? '' : ' (Höhe nicht prüfbar, noch keine EODHD-Kurse)'}`);
    } catch (e) { bericht.push(`${f.name}: ${e.message}`); }
  }
  if (!bericht.length) return;
  geaendert(); render();
  await dialog(`<h2>Alte Kurse</h2>${bericht.map((x) => `<p>${esc(x)}</p>`).join('')}`);
}
// Kurse nur für den gewählten Vergleichswert holen (EODHD), die übrigen Meldungen des letzten Abrufs bleiben stehen
async function vergleichHolen(isin) {
  const heute = new Date().toISOString().slice(0, 10);
  const auftrag = B.einst.online === false ? null : Kern.kursAuftraege(B, heute).find((a) => a.isin === isin);
  if (!auftrag) return;
  ui.vglLaedt = isin; render();
  try {
    const erg = await call('kurse-online', [auftrag], heute, { key: B.einst.eodhdKey || '', symbole: B.einst.symbole || {} });
    const alt = B.kurseOnline || {}; const fehler = { ...(alt.fehler || {}) }; delete fehler[isin];
    B.einst.symbole = { ...(B.einst.symbole || {}), ...(erg.symbole || {}) };
    Kern.uebernehmeKurse(B, erg);
    B.kurseOnline = { stand: alt.stand || B.kurseOnline.stand, fehler: { ...fehler, ...(erg.fehler || {}) } };
    geaendert();
  } catch (e) { toast('Vergleich: ' + e.message); }
  if (ui.vglLaedt === isin) ui.vglLaedt = null;
  render();
}

// ======================================================================
// Investments › Positionen
// ======================================================================
function renderPositionen() {
  const pos = positionenListe();
  if (!pos.length) return leer('Noch keine Depot-Unterlagen eingelesen.');
  const z = ui.zr || '1j';
  const k = kennzahlenZeitraum(z);
  const klassen = [...new Set(pos.map((p) => p.klasse))];
  const filter = ui.posKlasse || '';
  const liste = pos.filter((p) => !filter || p.klasse === filter);
  const summe = pos.reduce((s, p) => s + p.wert, 0);
  const sp = ui.posSort || 'wert';
  liste.sort((a, b) => (sp === 'name' ? a.name.localeCompare(b.name) : sp === 'kg' ? (b.kursgewinnPct || 0) - (a.kursgewinnPct || 0) : b.wert - a.wert));
  let h = `<div class="card"><div class="toolbar"><div class="gross">${eur(summe, true)} <span class="klein ${vz(k.gesamtertrag)}">${k.gesamtertrag >= 0 ? '+' : ''}${eur(k.gesamtertrag, true)}</span></div><span class="spacer"></span>${zrLeiste()}</div>
    <div class="small muted">Investments (ohne Konten, ohne Kinder) · Gewinn im Zeitraum</div><div id="chPos"></div>
    <div class="toolbar small"><span class="muted">Assetklassen:</span>${klassen.map((x) => `<label><input type="checkbox" data-posaus="${x}" ${(ui.posAus || {})[x] ? '' : 'checked'}> <span class="dot" style="background:${KLASSEN_FARBE[x] || GRAU}"></span>${x}</label>`).join('')}</div></div>`;
  h += karte(`Positionen (${liste.length})`, `<div class="toolbar"><div class="seg"><button class="${!filter ? 'on' : ''}" data-posklasse="">Alle</button>${klassen.map((x) => `<button class="${filter === x ? 'on' : ''}" data-posklasse="${x}">${x}</button>`).join('')}</div>
      <span class="spacer"></span><label class="small">Sortieren <select id="posSort"><option value="wert"${sp === 'wert' ? ' selected' : ''}>Aktueller Wert</option><option value="kg"${sp === 'kg' ? ' selected' : ''}>Kursgewinn %</option><option value="name"${sp === 'name' ? ' selected' : ''}>Name</option></select></label>
      <button class="mini" id="posExport">Export (CSV)</button></div>
    <div class="tablewrap"><table><tr><th>Name</th><th class="num">Aktueller Kurs</th><th class="num">Aktueller Wert</th><th class="num">Einstiegswert</th><th class="num">Kursgewinn</th><th class="num">Allokation</th><th class="num">Dividende</th></tr>
    ${liste.map((p) => `<tr><td><b>${esc(p.name)}</b><div class="small muted">${p.klasse} · ${esc(p.isin)} · ${esc([...new Set(p.depots)].join(', '))}</div></td>
      <td class="num">${eur(p.kurs)}<div class="small ${vz(p.tag && p.tag.pct)}">${p.tag ? pct(p.tag.pct, 2) : ''}</div></td>
      <td class="num">${eur(p.wert, true)}<div class="small muted">${stk(p.stueck)} St.</div></td>
      <td class="num">${eur(p.einstand, true)}<div class="small muted">⌀ ${eur(p.stueck ? p.einstand / p.stueck : null)}</div></td>
      <td class="num ${vz(p.kursgewinn)}">${eur(p.kursgewinn, true)}<div class="small">${pct(p.kursgewinnPct)}</div></td>
      <td class="num">${pct(p.wert / (summe || 1))}<div class="minibar"><i style="width:${Math.round(p.wert / (summe || 1) * 100)}%"></i></div></td>
      <td class="num">${p.dividenden ? eur(p.dividenden, true) : '–'}</td></tr>`).join('')}</table></div>`);
  const verkauft = R.wertpapiere.filter((w) => w.stueck <= 1e-6 && (w.realisiert || w.verkaeufe));
  if (verkauft.length) h += karte(`Verkaufte Investments (${verkauft.length})`, `<table><tr><th>Name</th><th class="num">Erlös</th><th class="num">realisiert</th><th class="num">Dividenden</th></tr>${verkauft.map((w) => `<tr><td>${esc(w.name)}<div class="small muted">${esc(w.isin)}</div></td><td class="num">${eur(w.verkaeufe, true)}</td><td class="num ${vz(w.realisiert)}">${eur(w.realisiert, true)}</td><td class="num">${w.dividenden ? eur(w.dividenden, true) : '–'}</td></tr>`).join('')}</table>`);
  setTimeout(() => {
    const aus = ui.posAus || {};
    const trades = R.depotTrades.filter((t) => !aus[Analyse.assetklasse(t.isin, t.name)]);
    const kk = Analyse.kennzahlen(trades, R.reihe, R.verkaeufe, k.von, k.bis);
    Charts.linie($('chPos'), { serien: [{ name: 'Wert', farbe: 'var(--s3)', punkte: kk.reihe.map((p) => ({ x: Date.parse(p.datum), y: p.wert })) }, { name: 'investiert', farbe: 'var(--s0)', stufe: true, punkte: kk.reihe.map((p) => ({ x: Date.parse(p.datum), y: p.netto })) }], format: (v, kurz) => (kurz ? eurK(v) : eur(v, true)), hoehe: 260 });
  });
  return h;
}
function positionenCsv() {
  const z = (x) => (x == null ? '' : String(Math.round(x * 100) / 100).replace('.', ','));
  const zeilen = [['Name', 'ISIN', 'Assetklasse', 'Depots', 'Stück', 'Kurs', 'Wert', 'Einstand', 'Kursgewinn', 'Kursgewinn %', 'Dividenden'].join(';')];
  for (const p of positionenListe()) zeilen.push([p.name, p.isin, p.klasse, [...new Set(p.depots)].join(', '), String(p.stueck).replace('.', ','), z(p.kurs), z(p.wert), z(p.einstand), z(p.kursgewinn), z((p.kursgewinnPct || 0) * 100), z(p.dividenden)].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(';'));
  return '﻿' + zeilen.join('\r\n');
}

// ======================================================================
// Investments › Analyse
// ======================================================================
function renderAnalyse() {
  const pos = positionenListe();
  if (!pos.length) return leer('Noch keine Depot-Unterlagen eingelesen.');
  const tab = ui.anaTab || 'investments';
  const summe = pos.reduce((s, p) => s + p.wert, 0);
  let teile = [];
  let hinweis = '';
  if (tab === 'investments') teile = pos.map((p) => ({ name: p.name, wert: p.wert }));
  else if (tab === 'klassen') { const m = {}; for (const p of pos) m[p.klasse] = (m[p.klasse] || 0) + p.wert; teile = Object.entries(m).map(([name, wert]) => ({ name, wert, farbe: KLASSEN_FARBE[name] })); }
  else if (tab === 'regionen' || tab === 'branchen') {
    const lt = Kern.lookThrough(B, R.positionen, window.Holdings);
    teile = (tab === 'regionen' ? lt.laender : lt.sektoren).map((x) => ({ name: x.name, wert: x.wert }));
    hinweis = `Aus dem Look-through (Holdings-Dateien der Anbieter), ${pct(lt.abdeckung)} aufgeschlüsselt. Hebel-ETFs zählen mit ihrem Exposure.`;
  } else if (tab === 'vola') {
    const m = { 'niedrig (< 10 %)': 0, 'mittel (10–20 %)': 0, 'hoch (20–40 %)': 0, 'sehr hoch (> 40 %)': 0, 'unbekannt': 0 };
    for (const p of pos) { const v = (R.wertpapiere.find((w) => w.isin === p.isin) || {}).vola; m[v == null ? 'unbekannt' : v < 0.1 ? 'niedrig (< 10 %)' : v < 0.2 ? 'mittel (10–20 %)' : v < 0.4 ? 'hoch (20–40 %)' : 'sehr hoch (> 40 %)'] += p.wert; }
    teile = Object.entries(m).filter(([, w]) => w > 0).map(([name, wert]) => ({ name, wert }));
    hinweis = 'Volatilität = Schwankung der Tagesrenditen der letzten 12 Monate, hochgerechnet aufs Jahr.';
  } else if (tab === 'rendite') {
    const m = { 'Verlust': 0, '0–10 %': 0, '10–25 %': 0, '25–50 %': 0, '> 50 %': 0 };
    for (const p of pos) { const r = p.kursgewinnPct || 0; m[r < 0 ? 'Verlust' : r < 0.1 ? '0–10 %' : r < 0.25 ? '10–25 %' : r < 0.5 ? '25–50 %' : '> 50 %'] += p.wert; }
    teile = Object.entries(m).filter(([, w]) => w > 0).map(([name, wert]) => ({ name, wert }));
    hinweis = 'Positionen nach Kursgewinn seit Kauf.';
  }
  teile = teile.filter((t) => t.wert > 0.005).sort((a, b) => b.wert - a.wert);
  const ges = teile.reduce((s, t) => s + t.wert, 0);
  const tabs = [['investments', 'Investments'], ['klassen', 'Assetklassen'], ['regionen', 'Regionen'], ['branchen', 'Branchen'], ['vola', 'Volatilität'], ['rendite', 'Rendite']];
  let h = `<div class="card"><div class="seg">${tabs.map(([k, t]) => `<button class="${tab === k ? 'on' : ''}" data-anatab="${k}">${t}</button>`).join('')}</div>
    <div class="donutwrap" style="margin-top:12px"><div id="chAna"></div><div style="flex:1">${teile.slice(0, 14).map((t, i) => `<div class="balkenzeile"><span><span class="dot" style="background:${t.farbe || FARBEN[i % 8]}"></span>${esc(t.name)}</span><span class="num">${pct(t.wert / (ges || 1))}</span><div class="minibar"><i style="width:${Math.round(t.wert / (ges || 1) * 100)}%;background:${t.farbe || FARBEN[i % 8]}"></i></div></div>`).join('')}${teile.length > 14 ? `<p class="small muted">… und ${teile.length - 14} weitere</p>` : ''}</div></div>
    ${hinweis ? `<p class="small muted">${hinweis}</p>` : ''}</div>`;
  // Rendite
  const rv = ui.renditeAnsicht || 'linie';
  const jr = Analyse.jahresrenditen(R.depotTrades, R.reihe, R.verkaeufe, R.heute, inflationStd());
  const kmax = kennzahlenZeitraum('max');
  h += karte('Rendite', `<div class="toolbar"><div class="seg">${[['linie', 'Linie'], ['heatmap', 'Heatmap'], ['balken', 'Balken']].map(([k2, t]) => `<button class="${rv === k2 ? 'on' : ''}" data-rendite="${k2}">${t}</button>`).join('')}</div><span class="spacer"></span>${rv === 'linie' ? zrLeiste('zrAna') : ''}</div>
    <div id="chRendite"></div>
    <div class="kpis">${kpi('Rendite (IZF)', pct(kmax.izf), 'p. a. seit Beginn')}${kpi('Inflation', pct(inflationStd()), 'p. a. (Annahme, Einstellungen)')}${kpi('Realrendite (IZF)', pct(kmax.izf == null ? null : (1 + kmax.izf) / (1 + inflationStd()) - 1), 'p. a. seit Beginn')}${kpi('TWROR', pct(kmax.twror), kmax.twrorPa != null ? pct(kmax.twrorPa) + ' p. a.' : '')}</div>`);
  h += karte('Wertentwicklung je Jahr', `<table><tr><th>Jahr</th><th class="num">TWROR</th><th class="num">IZF</th><th class="num">Inflation</th><th class="num">Realrendite</th><th class="num">Gesamtertrag</th></tr>
    ${jr.map((j) => `<tr><td>${j.jahr}${j.teiljahr ? ' <span class="small muted">(Teiljahr)</span>' : ''}</td><td class="num ${vz(j.twror)}">${pct(j.twror)}</td><td class="num ${vz(j.izf)}">${pct(j.izf)}</td><td class="num">${pct(j.inflation)}</td><td class="num ${vz(j.real)}">${pct(j.real)}</td><td class="num ${vz(j.gesamtertrag)}">${eur(j.gesamtertrag, true)}</td></tr>`).join('')}</table>
    ${methode('TWROR je Kalenderjahr (zeitgewichtet, ohne Einfluss von Ein- und Auszahlungen), IZF annualisiert. Inflation: Verbraucherpreisindex Deutschland (Destatis) bis 2025, danach die Annahme aus den Einstellungen. Realrendite = (1 + TWROR) / (1 + Inflation) − 1.')}`);
  h += karte('Portfoliovergleich', `<div class="toolbar"><span class="spacer"></span>${zrLeiste('zrVgl')}</div><div id="chVgl"></div><p class="small muted">Zeitgewichtete Rendite je Depot im gewählten Zeitraum.</p>`);
  setTimeout(() => {
    Charts.ring($('chAna'), { teile: teile.map((t, i) => ({ ...t, farbe: t.farbe || FARBEN[i % 8] })), format: (v) => eur(v, true), mitte: eurK(summe) });
    if (rv === 'linie') {
      const k2 = kennzahlenZeitraum(ui.zrAna || '1j');
      Charts.linie($('chRendite'), { serien: [{ name: 'TWROR', farbe: 'var(--s1)', punkte: k2.twrorVerlauf.map((p) => ({ x: Date.parse(p.datum), y: p.idx - 1 })) }], format: (v) => pct(v), hoehe: 260 });
    } else if (rv === 'heatmap') $('chRendite').innerHTML = heatmapKarte(R.monatsrenditen, 'Rendite je Monat');
    else { const l = [...jr].reverse(); Charts.balken($('chRendite'), { labels: l.map((j) => String(j.jahr)), serien: [{ name: 'TWROR', farbe: 'var(--s1)', werte: l.map((j) => j.twror || 0) }, { name: 'Realrendite', farbe: 'var(--s3)', werte: l.map((j) => j.real || 0) }], format: (v) => pct(v), hoehe: 240 }); }
    // Depotvergleich
    const zr = Analyse.zeitraum(ui.zrVgl || '1j', R.heute, erstesDatum());
    const gruppen = Object.keys(R.depotSummen);
    const serien = gruppen.map((g, i) => {
      const ts = R.depotTrades.filter((t) => (B.konten.find((x) => x.ordner === t.ordner) || {}).gruppe === g);
      const kk = Analyse.kennzahlen(ts, R.reihe, R.verkaeufe, zr.von, zr.bis);
      return { name: g, farbe: FARBEN[i % 8], punkte: kk.twrorVerlauf.filter((p) => p.datum).map((p) => ({ x: Date.parse(p.datum), y: p.idx - 1 })) };
    }).filter((s) => s.punkte.length > 1);
    Charts.linie($('chVgl'), { serien, format: (v) => pct(v), hoehe: 260 });
  });
  return h;
}

// ======================================================================
// Investments › Dividenden
// ======================================================================
function renderDividenden() {
  const d = Analyse.dividenden(R.depotTrades, R.dividendenKalender, R.gesamt.wert, R.heute);
  const jahre = [...new Set([...Object.keys(d.proJahr), ...Object.keys(d.prognose)])].map(Number).sort();
  if (!jahre.length) return leer('Noch keine Ausschüttungen eingelesen.');
  let h = `<div class="kpis">${kpi('Portfoliowert', eur(R.gesamt.wert, true))}${kpi(`Dividenden ${d.jahr}`, eur(d.dieses, true))}${kpi('Letzte 12 Monate', eur(d.l12, true))}${kpi('⌀ pro Monat', eur(d.proMonat, true))}${kpi('Dividendenrendite', pct(d.rendite, 2), 'letzte 12 Monate / Wert')}${kpi('CAGR 2 Jahre', pct(d.cagr2), `${d.jahr - 3} → ${d.jahr - 1}`)}</div>`;
  h += karte('Entwicklung', `<div id="chDivJ"></div>`);
  h += karte('Je Wertpapier und Jahr', `<div class="tablewrap"><table><tr><th>Wertpapier</th>${jahre.map((j) => `<th class="num">${j}</th>`).join('')}</tr>
    ${d.proWp.map((w) => `<tr><td>${esc(w.name || w.isin)}<div class="small muted">${esc(w.isin)}</div></td>${jahre.map((j) => `<td class="num">${w.jahre[j] ? eur(w.jahre[j], true) : ''}${w.prognose && w.prognose[j] ? `<div class="small muted">Prognose ${eur(w.prognose[j], true)}</div>` : ''}</td>`).join('')}</tr>`).join('')}
    <tr class="sum"><td>Gesamt</td>${jahre.map((j) => `<td class="num">${eur(d.proJahr[j] || 0, true)}${d.prognose[j] ? `<div class="small muted">+ ${eur(d.prognose[j], true)} erwartet</div>` : ''}</td>`).join('')}</tr></table></div>`);
  h += `<p class="small muted">Den Dividendenkalender mit allen erwarteten Zahltagen findest du unter <button class="link" data-sub="depot">Depot-Auswertung</button>. Wieder angelegte Ausschüttungen (ING) zählen mit.</p>`;
  setTimeout(() => {
    Charts.balken($('chDivJ'), { labels: jahre.map(String), serien: [{ name: 'erhalten', farbe: 'var(--s1)', werte: jahre.map((j) => d.proJahr[j] || 0) }, { name: 'Prognose', farbe: 'var(--s0)', werte: jahre.map((j) => d.prognose[j] || 0) }], gestapelt: true, format: (v, k) => (k ? eurK(v) : eur(v, true)), hoehe: 240 });
  });
  return h;
}

// ======================================================================
// Investments › Steuern
// ======================================================================
// Gemeinsame Grundlage für den Reiter Steuern (eigene Depots und Kinder-Depots, die auf den eigenen Namen laufen; andere Kinder haben eigene Freibeträge)
function steuerKontext() {
  const st = B.einst.steuer || {};
  const jahr = +R.heute.slice(0, 4);
  // Depots, die auf die Steuer einer anderen Person laufen, lassen sich ausblenden
  const ausgeblendet = new Set(st.ausgeblendet || []);
  const alle = [...new Set([...R.steuerTrades.map((t) => t.ordner), ...Object.keys(B.einst.fsa || {})])].filter((o) => o !== 'BSDEX' && !Kern.istAvd(B, o));
  const zaehlt = (x) => !ausgeblendet.has(x.ordner) && !Kern.istAvd(B, x.ordner); // Altersvorsorgedepot: in der Ansparphase steuerfrei
  const trades = R.steuerTrades.filter(zaehlt);
  const verkaeufe = R.steuerVerkaeufe.filter(zaehlt);
  const positionen = R.steuerPositionen.filter(zaehlt);
  const opt = { teilfreistellung: 0.3, tf: st.tf || {}, kist: (st.kirchensteuer || 0) / 100, endFaktor: 1 + (st.vpRest || 0) };
  const vp = Analyse.vorabpauschale(trades, R.reihe, jahr, R.heute, opt);
  const vpVor = Analyse.vorabpauschale(trades, R.reihe, jahr - 1, R.heute, opt);
  const geschaetzt = Analyse.freibetragGenutzt(trades, verkaeufe, vpVor, jahr, opt);
  // Wert laut Bank (von Hand eingetragen) geht vor die Schätzung, gilt nur im eingetragenen Jahr
  const ist = (B.einst.fsaIst && B.einst.fsaIst.jahr === jahr) ? B.einst.fsaIst.werte || {} : {};
  const fsa = B.einst.fsa || {};
  // Stand laut Abrechnungen (ING, Trade Republic): genutzt = Auftrag − verbleibend
  const doks = Kern.fsaAusDokumenten(B, jahr); const ausDok = {};
  for (const [o, d] of Object.entries(doks)) { const auftrag = d.eingereicht ?? fsa[o]; if (auftrag) ausDok[o] = { ...d, genutzt: Math.max(0, auftrag - d.rest) }; }
  const genutzt = { ...geschaetzt };
  for (const [o, d] of Object.entries(ausDok)) genutzt[o] = d.genutzt;
  for (const [o, v] of Object.entries(ist)) genutzt[o] = v;
  const freibetrag = st.pauschbetrag ?? 2000;
  const ordner = alle.filter((o) => !ausgeblendet.has(o));
  const name = (o) => (B.konten.find((k) => k.ordner === o) || {}).name || o;
  const kind = (o, isin) => R.kinder.find((k) => k.steuerMir && k.trades.some((t) => t.ordner === o && t.isin === isin));
  const kindText = (o, isin) => { const k = kind(o, isin); return k ? ` <span class="small muted">(${esc(k.name)})</span>` : ''; };
  const satz = Analyse.steuersatz(opt.kist);
  return { kind, kindText, st, jahr, opt, vp, vpVor, genutzt, geschaetzt, ist, ausDok, freibetrag, fsa, ordner, name, satz, alle, ausgeblendet, trades, positionen };
}
function depotWahl(K) {
  // Was aus den Kinder-Depots hier fehlt und warum
  const eigene = R.kinder.filter((k) => !k.steuerMir && k.trades.length).map((k) => esc(k.name));
  const lose = R.kinderOhne.map((p) => `${esc(K.name(p.ordner))}: ${esc(p.name || p.isin)}`);
  const hinweis = (eigene.length ? `<p class="small muted" style="margin:0 0 12px">Nicht enthalten, weil eigener Freibetrag: ${eigene.join(', ')}. Läuft ein Depot auf dich, setz im Reiter Kinder-Depots den Haken „läuft auf mich“.</p>` : '')
    + (lose.length ? `<p class="small muted" style="margin:0 0 12px">Nicht enthalten, weil keinem Kind zugeordnet: ${lose.join(', ')}. Zuordnen unter Einstellungen › Kinder.</p>` : '');
  if (K.alle.length < 2) return hinweis;
  return hinweis + `<div class="small" style="margin:0 0 12px">Depots in der Steuer: ${K.alle.map((o) => `<label style="margin-right:12px;white-space:nowrap"><input type="checkbox" data-steueraus="${esc(o)}" ${K.ausgeblendet.has(o) ? '' : 'checked'}> ${esc(K.name(o))}</label>`).join('')}${K.ausgeblendet.size ? '<span class="muted"> · ausgeblendete Depots zählen hier nicht mit</span>' : ''}</div>`;
}
function steuerEinstellungen(K, mitPrognose) {
  const st = K.st;
  return `<details class="small" style="margin-top:8px"><summary>Annahmen und Einstellungen</summary><div class="formgrid">
    <label>Sparer-Pauschbetrag <select data-steuer="pauschbetrag">${[[1000, '1.000 € (Einzelperson)'], [2000, '2.000 € (Ehepaar)']].map(([v, t]) => `<option value="${v}"${K.freibetrag === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>Kirchensteuer <select data-steuer="kirchensteuer">${[[0, 'keine'], [8, '8 % (BY, BW)'], [9, '9 %']].map(([v, t]) => `<option value="${v}"${+(st.kirchensteuer || 0) === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    ${mitPrognose ? `<label>Basiszins ${K.jahr + 1} (Annahme) <input class="num" data-steuerp="vpBasis" value="${String(((st.vpBasis ?? Analyse.BASISZINS[K.jahr] ?? 0.03) * 100).toFixed(2)).replace('.', ',')}"> %</label>
    <label>Kursentwicklung ${K.jahr + 1} (Annahme) <input class="num" data-steuerp="vpWachstum" value="${String(((st.vpWachstum ?? 0.05) * 100).toFixed(1)).replace('.', ',')}"> %</label>
    <label><input type="checkbox" data-steuerp="vpSpar" ${st.vpSpar !== false ? 'checked' : ''}> Laufende Sparpläne mitrechnen</label>`
    : `<label>Kurs zum Jahresende gegenüber heute <input class="num" data-steuerp="vpRest" value="${String(((st.vpRest || 0) * 100).toFixed(1)).replace('.', ',')}"> %</label>`}
  </div><p class="muted">Teilfreistellung je Wertpapier (Standard 30 % für Aktien-ETFs) stellst du im Verkaufsrechner ein.</p></details>`;
}

// Steuern › Freistellungsaufträge
function renderSteuern() {
  const K = steuerKontext(); const { jahr, vp, genutzt, freibetrag, fsa, ordner, name } = K;
  const zugeteilt = ordner.reduce((s, o) => s + (fsa[o] || 0), 0);
  const genutztSumme = ordner.reduce((s, o) => s + Math.max(0, genutzt[o] || 0), 0);
  // Steuer im laufenden Jahr: was über den FSA hinausgeht
  const ueber = ordner.reduce((s, o) => s + Math.max(0, Math.max(0, genutzt[o] || 0) - (fsa[o] || 0)), 0);
  let h = depotWahl(K) + `<div class="kpis">${kpi('Freibetrag genutzt', `${eur(genutztSumme, true)} <span class="small muted">/ ${eur(freibetrag, true)}</span>`, eur(Math.max(0, freibetrag - genutztSumme), true) + ' noch verfügbar')}
    ${kpi('Freistellungsaufträge', eur(zugeteilt, true), zugeteilt > freibetrag ? 'mehr als der Freibetrag!' : zugeteilt < freibetrag ? eur(freibetrag - zugeteilt, true) + ' nicht verteilt' : 'voll verteilt', zugeteilt > freibetrag ? 'neg' : '')}
    ${kpi(`Steuer ${jahr} (geschätzt)`, eur(ueber * K.satz, true), `auf ${eur(ueber, true)} über den Aufträgen`, ueber > 0 ? 'neg' : '')}
    ${kpi(`Vorabpauschale ${jahr}`, eur(vp.summe, true), `belastet Januar ${jahr + 1}`)}</div>`;
  h += karte(`Freistellungsaufträge ${jahr}`, `<p class="small muted">Trag ein, wie viel vom Sparer-Pauschbetrag du jedem Depot zugeteilt hast. Den ausgeschöpften Betrag zeigt dein Online-Banking (Freistellungsauftrag). Trag ihn ein, dann rechnet das Programm damit weiter. Ohne Eintrag nimmt es den Stand aus der letzten Abrechnung, die ihn nennt (ING und Trade Republic drucken ihn mit, Scalable nicht). Spätere Buchungen ohne eigene Abrechnung, z. B. wieder angelegte Ausschüttungen bei ING, fehlen darin. Gibt es keine solche Abrechnung, gilt die Schätzung aus realisierten Gewinnen und Verlusten, Ausschüttungen (nach Teilfreistellung) und der Vorabpauschale ${jahr - 1}. Sie weicht ab, wenn die Bank Zinsen, Verluste oder die Vorabpauschale anders verrechnet hat, z. B. nach einem Depotwechsel.</p>
    <table><tr><th>Depot</th><th class="num">Zugeteilt</th><th class="num">Ausgeschöpft laut Bank</th><th class="num">Aus Unterlagen</th><th class="num">Verfügbar</th><th></th><th class="num">Steuerfrei realisierbar*</th></tr>
    ${ordner.map((o) => { const z = fsa[o] || 0; const g = Math.max(0, genutzt[o] || 0); const frei = Math.max(0, z - g);
      return `<tr><td>${esc(name(o))}</td><td class="num"><input class="num" data-fsa="${esc(o)}" value="${z ? nf2.format(z) : ''}" placeholder="0,00"> €</td><td class="num"><input class="num" data-fsaist="${esc(o)}" value="${K.ist[o] != null ? nf2.format(K.ist[o]) : ''}" placeholder="–"> €</td><td class="num ${K.ist[o] != null ? 'muted' : ''}">${K.ausDok[o] ? `${eur(K.ausDok[o].genutzt, true)}<div class="small muted">laut Abrechnung ${dat(K.ausDok[o].datum)}</div>` : eur(Math.max(0, K.geschaetzt[o] || 0), true) + '<div class="small muted">geschätzt</div>'}</td><td class="num ${z - g < 0 ? 'neg' : ''}">${z ? eur(z - g, true) : '–'}</td><td style="width:120px"><div class="minibar"><i style="width:${z ? Math.min(100, Math.round(g / z * 100)) : 0}%"></i></div></td><td class="num">${frei ? eur(frei / 0.7, true) : '–'}</td></tr>`; }).join('')}
    <tr class="sum"><td>Summe</td><td class="num">${eur(zugeteilt, true)}</td><td class="num">${eur(genutztSumme, true)}</td><td></td><td class="num">${eur(zugeteilt - genutztSumme, true)}</td><td></td><td></td></tr></table>
    <p class="small muted">* Kursgewinn aus Aktien-ETFs, den du dieses Jahr noch steuerfrei realisieren kannst (verfügbar ÷ 70 % wegen Teilfreistellung), z. B. durch Verkauf und sofortigen Rückkauf. Das hebt den Einstandskurs an und spart später Steuer.</p>` + steuerEinstellungen(K, false));
  h += freibetragNutzen(K, genutzt);
  return h;
}

// Wie viel muss verkauft und zurückgekauft werden, damit der freie Betrag genau ausgeschöpft wird? (FIFO je Depot)
// Order-Gebühren je Depot: fix + Prozent vom Kurswert, gedeckelt (Standard: Scalable 0,99 €, ING 4,99 € + 0,25 % max. 69,99 €)
function gebuehrModell(o) {
  const g = ((B.einst.steuer || {}).gebuehren || {})[o];
  if (g) return g;
  const n = (K0name(o) + ' ' + o).toLowerCase();
  if (/scalable/.test(n)) return { fix: 0.99, pct: 0, max: 0 };
  if (/\bing\b|ing depot|ing-diba/.test(n)) return { fix: 4.99, pct: 0.25, max: 69.99 };
  return { fix: 1, pct: 0, max: 0 };
}
const K0name = (o) => (B.konten.find((k) => k.ordner === o) || {}).name || o;
const gebuehr = (m, betrag) => { const x = m.fix + betrag * m.pct / 100; return m.max ? Math.min(m.max, x) : x; };

// Wie viel muss verkauft und zurückgekauft werden, damit der freie Betrag genau ausgeschöpft wird? (FIFO je Depot)
// Lohnt es sich? Kosten jetzt (Verkauf + Rückkauf) gegen Steuerersparnis beim späteren Verkauf, abgezinst mit dem IZF.
function freibetragNutzen(K, genutzt) {
  const st = K.st;
  const zeilen = [];
  for (const o of K.ordner) {
    const frei = Math.max(0, (K.fsa[o] || 0) - Math.max(0, genutzt[o] || 0));
    if (frei < 1) continue;
    const m = gebuehrModell(o);
    const ps = K.positionen.filter((p) => p.ordner === o && p.isin !== 'BTC' && p.stueck > 1e-6 && (p.lots || []).length && p.kurs > 0);
    for (const p of ps) {
      const tf = Analyse.istFonds(Analyse.assetklasse(p.isin, p.name)) ? ((st.tf || {})[p.isin] ?? 0.3) : 0;
      const sim = (n) => Kern.verkaufSimulieren(p.lots, n, { kurs: p.kurs, gebuehr: gebuehr(m, n * p.kurs), pauschbetrag: 0, kirchensteuer: st.kirchensteuer || 0, teilfreistellung: tf, krypto: false, heute: R.heute });
      const basis = (n) => Math.max(0, sim(n).gewinn * (1 - tf));
      const max = p.lots.reduce((x, l) => x + l.stueck, 0);
      if (basis(max) <= 0.5) { zeilen.push({ o, frei, p, keinGewinn: true }); continue; }
      let lo = 0; let hi = max;
      if (basis(max) <= frei) lo = hi = max;
      else for (let i = 0; i < 70; i++) { const mm = (lo + hi) / 2; if (basis(mm) <= frei) lo = mm; else hi = mm; }
      const exakt = sim(Math.floor(lo * 1000) / 1000); const ganz = Math.floor(lo) > 0 ? sim(Math.floor(lo)) : null;
      const r = exakt;
      const kosten = gebuehr(m, r.erloes) * 2; // Verkauf + Rückkauf zum gleichen Kurswert
      const ersparnis = Math.max(0, r.gewinn * (1 - tf)) * K.satz; // weniger Steuer beim späteren Verkauf
      const w = K.kind(o, p.isin) || R.wertpapiere.find((x) => x.isin === p.isin);
      const izf = w && Number.isFinite(w.izf) ? w.izf : R.gesamt.izf;
      const jahre = ersparnis <= kosten ? 0 : (!(izf > 0) ? Infinity : Math.log(ersparnis / kosten) / Math.log(1 + izf));
      zeilen.push({ o, frei, p, tf, m, alles: lo >= max, exakt, ganz, kosten, ersparnis, izf, jahre });
    }
  }
  if (!zeilen.length) return karte('Freibetrag ausnutzen', '<p class="muted">Kein freier Betrag in deinen Freistellungsaufträgen, oder noch keine Aufträge eingetragen.</p>');
  const lohnt = (z) => z.ersparnis <= z.kosten ? '<span class="neg">lohnt nicht</span>' : z.jahre === Infinity ? 'immer' : `<b>${z.jahre >= 100 ? 'über 100' : String(Math.round(z.jahre * 10) / 10).replace('.', ',')} Jahre</b>`;
  const modell = (m) => `${eur(m.fix)}${m.pct ? ` + ${String(m.pct).replace('.', ',')} %` : ''}${m.max ? `, max. ${eur(m.max)}` : ''}`;
  const depots = [...new Set(zeilen.map((z) => z.o))];
  return karte('Freibetrag ausnutzen: verkaufen und sofort zurückkaufen', `<p class="small muted">So viele Anteile musst du verkaufen, damit der Gewinn (nach Teilfreistellung) den noch freien Betrag füllt. Verkauft wird nach FIFO, also die ältesten Anteile zuerst. Kauf die gleiche Stückzahl direkt danach zurück. Kurs: letzter bekannter Kurs.</p>
    <table><tr><th>Depot / Wertpapier</th><th class="num">Frei</th><th class="num">Kurs</th><th class="num">Stück verkaufen</th><th class="num">Erlös</th><th class="num">nutzt Freibetrag</th><th class="num">ganze Stück</th><th class="num">Kosten<div class="small muted">Verkauf + Rückkauf</div></th><th class="num">Steuer gespart<div class="small muted">beim späteren Verkauf</div></th><th class="num">IZF</th><th class="num">Lohnt bei Verkauf<div class="small muted">innerhalb von</div></th></tr>
    ${zeilen.map((z) => z.keinGewinn ? `<tr><td>${esc(K.name(z.o))}<div class="small muted">${esc(z.p.name)}${K.kindText(z.o, z.p.isin)}</div></td><td class="num">${eur(z.frei, true)}</td><td class="num">${eur(z.p.kurs)}</td><td colspan="8" class="muted">kein Kursgewinn, Verkauf bringt nichts</td></tr>`
      : `<tr><td>${esc(K.name(z.o))}<div class="small muted">${esc(z.p.name)}${K.kindText(z.o, z.p.isin)}</div></td><td class="num">${eur(z.frei, true)}</td><td class="num">${eur(z.p.kurs)}</td><td class="num"><b>${stk(z.exakt.stueck)}</b>${z.alles ? '<div class="small muted">ganze Position, Gewinn reicht nicht</div>' : ''}</td><td class="num">${eur(z.exakt.erloes, true)}</td><td class="num">${eur(z.exakt.gewinn * (1 - z.tf), true)}</td><td class="num">${z.ganz ? `${stk(z.ganz.stueck)}<div class="small muted">${eur(z.ganz.gewinn * (1 - z.tf), true)}</div>` : '–'}</td><td class="num">${eur(z.kosten)}</td><td class="num">${eur(z.ersparnis)}</td><td class="num">${pct(z.izf)}</td><td class="num">${lohnt(z)}</td></tr>`).join('')}</table>
    <p class="small muted"><b>So ist „Lohnt bei Verkauf innerhalb von“ gemeint:</b> Die Gebühren zahlst du jetzt, die Steuerersparnis bekommst du erst, wenn du die Anteile endgültig verkaufst. Bis dahin hätte das Geld für die Gebühren mit deinem IZF weiter Rendite gebracht. Verkaufst du innerhalb dieser Zeit, hast du die Kosten wieder drin. Je früher, desto mehr bleibt übrig. Wird der Freibetrag beim späteren Verkauf ohnehin frei sein, ist die Ersparnis kleiner. Die Spanne zwischen Kauf- und Verkaufskurs ist nicht eingerechnet.</p>
    <details class="small"><summary>Order-Gebühren je Depot</summary><table><tr><th>Depot</th><th class="num">fix</th><th class="num">% vom Kurswert</th><th class="num">höchstens</th><th>aktuell</th></tr>${depots.map((o) => { const m = gebuehrModell(o); return `<tr><td>${esc(K.name(o))}</td><td class="num"><input class="num" data-geb="${esc(o)}" data-feld="fix" value="${nf2.format(m.fix)}"> €</td><td class="num"><input class="num" data-geb="${esc(o)}" data-feld="pct" value="${String(m.pct).replace('.', ',')}"> %</td><td class="num"><input class="num" data-geb="${esc(o)}" data-feld="max" value="${m.max ? nf2.format(m.max) : ''}" placeholder="–"> €</td><td class="small muted">${modell(m)}</td></tr>`; }).join('')}</table></details>
    <p class="small muted">Am besten im Dezember, wenn die Ausschüttungen des Jahres schon gebucht sind. Die zurückgekauften Anteile zählen als neueste Anteile mit höherem Einstandskurs. Die Vorabpauschale ${K.jahr} im Januar belastet schon den Freibetrag ${K.jahr + 1}, sie stört hier also nicht.</p>`);
}

// Wie sich die gewichteten Anteile zusammensetzen: Bestand am Jahresanfang plus Zukäufe je Monat
function anteileHerkunft(p) {
  if (!p.zukaeufe.length) return '';
  const summe = p.zukaeufe.reduce((s, z) => s + z.stueck, 0); const zaehlt = p.zukaeufe.reduce((s, z) => s + z.zaehlt, 0);
  return `<details class="small muted"><summary>${stk(p.anfang)} + ${stk(zaehlt)} aus Zukäufen</summary><table><tr><th>Kauf im</th><th class="num">Stück</th><th class="num">zählt</th><th class="num">Anteile</th></tr>
    <tr><td>Bestand 1.1.</td><td class="num">${stk(p.anfang)}</td><td class="num">12/12</td><td class="num">${stk(p.anfang)}</td></tr>
    ${p.zukaeufe.map((z) => `<tr><td>${MONATE[z.monat - 1]}</td><td class="num">${stk(z.stueck)}</td><td class="num">${z.zwoelftel}/12</td><td class="num">${stk(z.zaehlt)}</td></tr>`).join('')}
    <tr class="sum"><td>Summe</td><td class="num">${stk(p.anfang + summe)}</td><td></td><td class="num">${stk(p.anteile)}</td></tr></table></details>`;
}

// Steuern › Vorabpauschale
function renderVorab() {
  const K = steuerKontext(); const { jahr, vp, vpVor, name } = K;
  const tab = (v) => `<table><tr><th>Depot / Wertpapier</th><th class="num">Anteile*</th><th class="num">Kurs 1.1.</th><th class="num">Basisertrag je Anteil</th><th class="num">Ausschüttung je Anteil</th><th class="num">VP je Anteil</th><th class="num">Vorabpauschale</th><th class="num">steuerpflichtig</th><th class="num">Steuer</th></tr>
    ${v.depots.map((d) => `<tr class="sum"><td>${esc(name(d.ordner))}</td><td colspan="5"></td><td class="num">${eur(d.vp, true)}</td><td class="num">${eur(d.steuerpflichtig, true)}</td><td class="num">${eur(d.steuer, true)}</td></tr>` + d.posten.map((p) => `<tr><td style="padding-left:18px">${esc(p.name)}${K.kindText(d.ordner, p.isin)}<div class="small muted">${esc(p.isin)}</div></td><td class="num">${stk(p.anteile)}${anteileHerkunft(p)}</td><td class="num">${eur(p.p0)}</td><td class="num">${eur(p.basis)}</td><td class="num">${eur(p.dist)}</td><td class="num">${eur(p.jeAnteil)}</td><td class="num">${eur(p.vp, true)}</td><td></td><td></td></tr>`).join('')).join('') || '<tr><td colspan="9" class="muted">Keine Vorabpauschale (Wertverlust oder Ausschüttung höher als der Basisertrag).</td></tr>'}
    <tr class="sum"><td>Summe</td><td colspan="5"></td><td class="num">${eur(v.summe, true)}</td><td class="num">${eur(v.steuerpflichtig || 0, true)}</td><td class="num">${eur(v.steuer, true)}</td></tr></table>${v.ohne && v.ohne.length ? `<p class="small muted">Ohne Vorabpauschale: ${v.ohne.map((x) => `${esc(name(x.ordner))}, ${esc(x.name || x.isin)} (${esc(x.grund)})`).join(' · ')}</p>` : ''}`;
  let h = depotWahl(K) + `<div class="kpis">${kpi(`Vorabpauschale ${jahr}`, eur(vp.summe, true), vp.basiszins != null ? `Basiszins ${pct(vp.basiszins, 2)}` : 'Basiszins noch nicht bekannt')}${kpi('davon steuerpflichtig', eur(vp.steuerpflichtig || 0, true), 'nach Teilfreistellung')}${kpi('Steuer ohne Freibetrag', eur(vp.steuer, true), `wird Anfang Januar ${jahr + 1} abgebucht`)}${kpi('Steuer nach Freistellungsauftrag', eur(vp.depots.reduce((s, d) => s + Math.max(0, d.steuerpflichtig - (K.fsa[d.ordner] || 0)), 0) * K.satz, true), 'mit deinen Aufträgen, auf dem Verrechnungskonto bereithalten')}</div>`;
  h += karte(`Vorabpauschale ${jahr} (Stand ${dat(R.heute)})`, tab(vp) + steuerEinstellungen(K, false) + methode(`Basisertrag = Kurs am 1.1. × Basiszins (${jahr}: ${vp.basiszins != null ? pct(vp.basiszins, 2) : '?'}) × 70 %. Die Vorabpauschale ist der Basisertrag, höchstens aber die Wertsteigerung im Jahr plus Ausschüttungen, abzüglich der Ausschüttungen. * Anteile gewichtet: im Jahr gekaufte Anteile zählen je vollem Monat vor dem Kaufmonat 1/12 weniger (Januar 12/12, Juli 6/12, Dezember 1/12). Verkaufte Anteile zählen nicht, die ältesten gehen zuerst (FIFO). Steuerpflichtig nach Teilfreistellung, Steuer 25 % + Soli${K.opt.kist ? ' + Kirchensteuer' : ''}. Sie wird mit dem Freistellungsauftrag des Folgejahres verrechnet und später beim Verkauf vom Gewinn abgezogen (keine Doppelbesteuerung).`));
  if (vpVor.basiszins != null) h += karte(`Vorabpauschale ${jahr - 1} (im Januar ${jahr} abgerechnet)`, tab(vpVor));
  return h;
}

// Laufende Sparraten je Depot und Wertpapier (Durchschnitt der letzten 3 Monate)
function sparraten(K) {
  const von = Analyse.plusTage(R.heute, -92); const out = {};
  for (const t of K.trades) if (t.typ === 'kauf' && !t.wiederanlage && t.datum > von && (t.sparplan || (t.quelle === 'kontoauszug' && !t.mitCsv))) out[t.ordner + '|' + t.isin] = (out[t.ordner + '|' + t.isin] || 0) + Math.abs(t.betrag || 0) / 3;
  return out;
}

// Steuern › Planung nächstes Jahr: was belastet den Freibetrag im Folgejahr, wie verteilt man die Aufträge?
function renderSteuerPlanung() {
  const K = steuerKontext(); const { st, jahr, vp, freibetrag, fsa, name } = K;
  const j1 = jahr + 1;
  const prog = Analyse.vpPrognose(K.trades, R.reihe, j1, R.heute, { ...K.opt, basiszins: st.vpBasis ?? Analyse.BASISZINS[jahr] ?? 0.03, wachstum: st.vpWachstum ?? 0.05, sparrate: st.vpSpar !== false ? sparraten(K) : {} });
  const div = Analyse.dividenden(K.trades, R.dividendenKalender, R.gesamt.wert, R.heute);
  // erwartete Ausschüttungen je Depot: Vorschau des Folgejahres, sonst letzte 12 Monate
  const vor = Analyse.plusTage(R.heute, -365); const aus = {};
  for (const t of K.trades) if (t.typ === 'dividende' && t.datum > vor) aus[t.ordner] = (aus[t.ordner] || 0) + Analyse.brutto(t) * (Analyse.istFonds(Analyse.assetklasse(t.isin, t.name)) ? 1 - ((st.tf || {})[t.isin] ?? 0.3) : 1);
  const ordner = [...new Set([...K.ordner, ...prog.depots.map((d) => d.ordner)])];
  const zeilen = ordner.map((o) => {
    const vpJ = (vp.depots.find((d) => d.ordner === o) || {}).steuerpflichtig || 0;
    const vpJ1 = (prog.depots.find((d) => d.ordner === o) || {}).steuerpflichtig || 0;
    const a = aus[o] || 0;
    return { o, vpJ, a, bedarf: vpJ + a, vpJ1, fsa: fsa[o] || 0 };
  });
  const bedarf = zeilen.reduce((s, z) => s + z.bedarf, 0);
  // Vorschläge: Bedarf je Depot auf 50 € aufrunden, Summe immer = Freibetrag
  const restDepot = st.fsaRest && zeilen.some((z) => z.o === st.fsaRest) ? st.fsaRest : ((zeilen.find((z) => /ing/i.test(z.o)) || zeilen[0] || {}).o);
  const gewinn = {}; for (const p of K.positionen) if (p.ordner !== 'BSDEX') gewinn[p.ordner] = (gewinn[p.ordner] || 0) + Math.max(0, p.kursgewinn || 0) * (Analyse.istFonds(Analyse.assetklasse(p.isin, p.name)) ? 1 - ((st.tf || {})[p.isin] ?? 0.3) : 1);
  const verteile = (rest) => {
    const v = {}; let basis = zeilen.map((z) => [z.o, Math.ceil(z.bedarf / 50 - 1e-9) * 50]);
    const summe = basis.reduce((s, [, x]) => s + x, 0);
    if (summe > freibetrag) basis = zeilen.map((z) => [z.o, Math.floor(z.bedarf * freibetrag / bedarf)]);
    for (const [o, x] of basis) v[o] = x;
    let r = freibetrag - Object.values(v).reduce((s, x) => s + x, 0);
    if (r > 0) {
      if (rest === 'gewinn') {
        const g = zeilen.map((z) => [z.o, gewinn[z.o] || 0]); const gs = g.reduce((s, [, x]) => s + x, 0);
        if (gs > 0) { for (const [o, x] of g) { const plus = Math.floor(r * x / gs / 50) * 50; v[o] += plus; } r = freibetrag - Object.values(v).reduce((s, x) => s + x, 0); }
        const top = [...g].sort((a, b) => b[1] - a[1])[0]; if (top && r > 0) v[top[0]] += r;
      } else if (restDepot) v[restDepot] += r;
    }
    return v;
  };
  const vA = verteile('depot'); const vB = verteile('gewinn');
  for (const z of zeilen) { z.vorschlag = vA[z.o] || 0; z.vorschlagB = vB[z.o] || 0; z.gewinn = gewinn[z.o] || 0; }
  const steuerAktuell = zeilen.reduce((s, z) => s + Math.max(0, z.bedarf - z.fsa), 0) * K.satz;
  const steuerVorschlag = zeilen.reduce((s, z) => s + Math.max(0, z.bedarf - z.vorschlag), 0) * K.satz;
  let h = depotWahl(K) + `<div class="kpis">${kpi(`Belastung Freibetrag ${j1}`, eur(bedarf, true), `Vorabpauschale ${jahr} + Ausschüttungen`)}${kpi('Steuer mit deinen Aufträgen', eur(steuerAktuell, true), '', steuerAktuell > 0.5 ? 'neg' : '')}${kpi('Steuer mit Vorschlag', eur(steuerVorschlag, true), steuerAktuell - steuerVorschlag > 0.5 ? eur(steuerAktuell - steuerVorschlag, true) + ' gespart' : '')}${kpi(`Vorabpauschale ${j1} (Prognose)`, eur(prog.summe, true), `steuerpflichtig ${eur(prog.steuerpflichtig, true)}, belastet Januar ${j1 + 1}`)}</div>`;
  h += karte(`Freistellungsaufträge für ${j1}`, `<table><tr><th>Depot</th><th class="num">Vorabpauschale ${jahr}<div class="small muted">Januar ${j1}</div></th><th class="num">Ausschüttungen<div class="small muted">wie letzte 12 Monate</div></th><th class="num">Bedarf ${j1}</th><th class="num">Dein Auftrag</th><th class="num">Vorschlag A<div class="small muted">Rest auf ein Depot</div></th><th class="num">Vorschlag B<div class="small muted">Rest nach Kursgewinn</div></th><th class="num">Kursgewinn offen<div class="small muted">steuerpflichtig</div></th><th class="num">VP ${j1}<div class="small muted">Januar ${j1 + 1}</div></th></tr>
    ${zeilen.map((z) => `<tr><td>${esc(name(z.o))}</td><td class="num">${eur(z.vpJ, true)}</td><td class="num">${eur(z.a, true)}</td><td class="num"><b>${eur(z.bedarf, true)}</b></td><td class="num ${z.fsa + 0.5 < z.bedarf ? 'neg' : ''}">${eur(z.fsa, true)}</td><td class="num">${eur(z.vorschlag, true)}</td><td class="num">${eur(z.vorschlagB, true)}</td><td class="num">${eur(z.gewinn, true)}</td><td class="num">${eur(z.vpJ1, true)}</td></tr>`).join('')}
    <tr class="sum"><td>Summe</td><td class="num">${eur(zeilen.reduce((s, z) => s + z.vpJ, 0), true)}</td><td class="num">${eur(zeilen.reduce((s, z) => s + z.a, 0), true)}</td><td class="num">${eur(bedarf, true)}</td><td class="num">${eur(zeilen.reduce((s, z) => s + z.fsa, 0), true)}</td><td class="num">${eur(freibetrag, true)}</td><td class="num">${eur(freibetrag, true)}</td><td class="num">${eur(zeilen.reduce((s, z) => s + z.gewinn, 0), true)}</td><td class="num">${eur(prog.steuerpflichtig, true)}</td></tr></table>
    <p class="small">Rest bei Vorschlag A auf <select id="fsaRest">${zeilen.map((z) => `<option value="${esc(z.o)}"${z.o === restDepot ? ' selected' : ''}>${esc(name(z.o))}</option>`).join('')}</select></p>
    <p><button class="primary" id="fsaVorschlag">Vorschlag A übernehmen</button> <button id="fsaVorschlagB">Vorschlag B übernehmen</button> <span class="small muted">Ändert nur die Werte hier im Programm. Die Aufträge selbst stellst du bei den Banken ein.</span></p>
    <p class="small muted">Beide Vorschläge runden den Bedarf je Depot auf volle 50 € auf und verteilen den Rest bis ${eur(freibetrag, true)}. A legt den Rest auf ein Depot, auf dem du verkaufen willst. B verteilt ihn nach offenen Kursgewinnen. Dort lohnt es sich, ungenutzten Freibetrag am Jahresende durch Verkauf und Rückkauf zu nutzen. Falsch verteilter Freibetrag ist nicht verloren: Über die Steuererklärung (Anlage KAP) bekommst du zu viel gezahlte Steuer zurück.</p>
    <p class="small muted">Alle Beträge steuerpflichtig, also schon nach Teilfreistellung. Realisierte Gewinne aus Verkäufen und Zinsen sind nicht eingeplant.</p>`);
  h += karte(`Vorabpauschale ${j1} (Prognose)`, `<table><tr><th>Depot / Wertpapier</th><th class="num">Anteile heute</th><th class="num">Kurs heute</th><th class="num">Basisertrag je Anteil</th><th class="num">VP je Anteil</th><th class="num">Vorabpauschale</th><th class="num">Steuer ohne Freibetrag</th></tr>
    ${prog.depots.map((d) => `<tr class="sum"><td>${esc(name(d.ordner))}</td><td colspan="4"></td><td class="num">${eur(d.vp, true)}</td><td class="num">${eur(d.steuer, true)}</td></tr>` + d.posten.map((p) => `<tr><td style="padding-left:18px">${esc(p.name)}${K.kindText(d.ordner, p.isin)}</td><td class="num">${stk(p.anteile)}${p.sparAnteile ? `<div class="small muted">+ ${stk(p.sparAnteile)} aus Sparplan (anteilig)</div>` : ''}</td><td class="num">${eur(p.p0)}</td><td class="num">${eur(p.basis)}</td><td class="num">${eur(p.jeAnteil)}</td><td class="num">${eur(p.vp, true)}</td><td></td></tr>`).join('')).join('') || '<tr><td colspan="7" class="muted">Keine Vorabpauschale erwartet.</td></tr>'}</table>` + steuerEinstellungen(K, true) + methode(`Startwert ist der heutige Bestand zum heutigen Kurs. Der Basiszins ${j1} wird erst im Januar ${j1} veröffentlicht, bis dahin gilt deine Annahme. Steigt der Kurs mindestens um Basiszins × 70 %, ist die volle Pauschale fällig, bei Verlust fällt keine an. Sparplan-Käufe zählen anteilig je Monat.`));
  return h;
}

// ======================================================================
// Investments › Watchlist
// ======================================================================
function renderWatchlist() {
  const wl = B.einst.watchlist || [];
  let h = karte('Asset-Suche', `<div class="toolbar"><input id="wlSuche" placeholder="Name, ISIN oder Kürzel" style="flex:1;min-width:220px" value="${esc(ui.wlQ || '')}"><button class="primary" id="wlSuchen">Suchen</button></div>
    <div id="wlTreffer">${(ui.wlTreffer || []).map((t) => `<div class="treffer"><span><b>${esc(t.name)}</b> <span class="small muted">${esc(t.isin)} · ${esc(t.boerse)} · ${esc(t.typ || '')}</span></span><button class="mini" data-wladd="${esc(t.isin)}" data-wlname="${esc(t.name)}">+ Watchlist</button></div>`).join('')}</div>
    <p class="small muted">Die Suche nutzt EODHD (Schlüssel unter Einstellungen) und schickt nur den Suchbegriff. Alternativ eine ISIN eintippen und direkt hinzufügen: <button class="link" id="wlIsin">ISIN hinzufügen</button></p>`);
  if (!wl.length) return h + karte('Watchlist', '<p class="muted">Noch keine Wertpapiere auf der Watchlist.</p>');
  const zeile = (w) => {
    const l = R.reihe[w.isin] || []; const k1 = l.length ? l[l.length - 1][1] : null;
    const ch = (tage) => { const k0 = Analyse.kursAm(R.reihe, w.isin, Analyse.plusTage(R.heute, -tage)); return k0 && k1 ? k1 / k0 - 1 : null; };
    const t = Analyse.tagesaenderung(R.reihe, w.isin);
    const imDepot = R.wertpapiere.some((x) => x.isin === w.isin && x.stueck > 1e-6);
    return `<tr><td><b>${esc(w.name || w.isin)}</b><div class="small muted">${esc(w.isin)}${imDepot ? ' · im Depot' : ''}</div></td><td class="num">${k1 ? eur(k1) : '<span class="muted small">noch kein Kurs</span>'}</td>
      ${[t && t.pct, ch(30), ch(182), ch(365)].map((x) => `<td class="num ${vz(x)}">${pct(x)}</td>`).join('')}<td><div id="spark-${esc(w.isin)}" class="spark"></div></td><td><button class="mini" data-wlweg="${esc(w.isin)}">entfernen</button></td></tr>`;
  };
  h += karte(`Watchlist (${wl.length})`, `<table><tr><th>Wertpapier</th><th class="num">Kurs</th><th class="num">1 Tag</th><th class="num">1 M</th><th class="num">6 M</th><th class="num">1 J</th><th>Verlauf 1 J</th><th></th></tr>${wl.map(zeile).join('')}</table>
    <p class="small muted">Kurse kommen beim nächsten „Kurse aktualisieren“ (je Wertpapier ein Abruf, Free-Tarif 20 am Tag).</p>`);
  setTimeout(() => { for (const w of wl) { const el = document.getElementById('spark-' + w.isin); const l = (R.reihe[w.isin] || []).filter(([d]) => d >= Analyse.plusTage(R.heute, -365)); if (el && l.length > 1) Charts.linie(el, { serien: [{ name: w.name, farbe: l[l.length - 1][1] >= l[0][1] ? 'var(--pos)' : 'var(--neg)', punkte: l.map(([d, k]) => ({ x: Date.parse(d), y: k })) }], format: (v) => eur(v), hoehe: 44, spark: true }); } });
  return h;
}

// ======================================================================
// Budget › Analyse, Sankey, Budgets
// ======================================================================
function budgetZustand() {
  const art = ui.bArt || 'monat';
  const per = Analyse.budgetPerioden(R.buchungen, art);
  const vorhanden = Object.keys(per).sort();
  const letzte = vorhanden[vorhanden.length - 1] || Analyse.periodeVon(R.heute, art);
  const p = ui.bPer || letzte;
  return { art, per, p, x: per[p] || { einnahmen: 0, ausgaben: 0, sparen: 0, saldo: 0, sparquote: null, kat: {}, katE: {}, anzahl: {} } };
}
function periodenKopf(z) {
  return `<div class="toolbar"><button class="mini" data-bnav="-1">‹</button><b class="periode">${monatName(z.p)}</b><button class="mini" data-bnav="1">›</button>
    <button class="mini" data-bnav="0">Aktuell</button><span class="spacer"></span><div class="seg">${[['monat', 'Monat'], ['quartal', 'Quartal'], ['jahr', 'Jahr']].map(([k, t]) => `<button class="${z.art === k ? 'on' : ''}" data-bart="${k}">${t}</button>`).join('')}</div></div>`;
}
function renderBudgetAnalyse() {
  if (!R.buchungen.length) return leer('Noch keine Kontoauszüge eingelesen.');
  const z = budgetZustand(); const x = z.x;
  const folge = Analyse.periodenFolge(z.p, z.art, z.art === 'jahr' ? 6 : 12);
  const katArt = ui.bKatArt || 'ausgabe';
  const kats = Object.entries(katArt === 'ausgabe' ? x.kat : x.katE).sort((a, b) => b[1] - a[1]);
  const summe = kats.reduce((s, [, v]) => s + v, 0);
  let h = `<div class="card">${periodenKopf(z)}<div id="chBA"></div>
    <div class="kpis">${kpi('Einnahmen', eur(x.einnahmen, true), '', 'pos')}${kpi('Ausgaben', eur(-x.ausgaben, true), '', 'neg')}${kpi('Saldo', eur(x.saldo, true), '', vz(x.saldo))}${kpi('Gespart', eur(x.sparen, true), 'Sparpläne & Investieren')}${kpi('Sparquote', pct(x.sparquote), '(Einnahmen − Ausgaben) / Einnahmen')}</div></div>`;
  h += karte('Kategorien', `<div class="toolbar"><div class="seg"><button class="${katArt === 'ausgabe' ? 'on' : ''}" data-bkatart="ausgabe">Ausgaben</button><button class="${katArt === 'einnahme' ? 'on' : ''}" data-bkatart="einnahme">Einnahmen</button></div></div>
    <div class="donutwrap"><div id="chBK"></div><table>${kats.map(([k, v], i) => `<tr><td><span class="dot" style="background:${FARBEN[i % 8]}"></span><button class="link" data-katfilter="${esc(k)}">${esc(k)}</button>${katArt === 'ausgabe' && x.anzahl[k] ? ` <span class="small muted">(${x.anzahl[k]})</span>` : ''}</td><td class="num">${eur(katArt === 'ausgabe' ? -v : v, true)}</td><td class="num muted">${pct(v / (summe || 1))}</td></tr>`).join('')}
    <tr class="sum"><td>${katArt === 'ausgabe' ? 'Ausgaben' : 'Einnahmen'} gesamt</td><td class="num">${eur(katArt === 'ausgabe' ? -summe : summe, true)}</td><td></td></tr></table></div>`);
  setTimeout(() => {
    Charts.balken($('chBA'), { labels: folge.map((p) => monatName(p, true)), serien: [{ name: 'Einnahmen', farbe: 'var(--s3)', werte: folge.map((p) => (z.per[p] || {}).einnahmen || 0) }, { name: 'Ausgaben', farbe: 'var(--s8)', werte: folge.map((p) => (z.per[p] || {}).ausgaben || 0) }], format: (v, k) => (k ? eurK(v) : eur(v, true)), hoehe: 220 });
    Charts.ring($('chBK'), { teile: kats.map(([k, v], i) => ({ name: k, wert: v, farbe: FARBEN[i % 8] })), format: (v) => eur(v, true), mitte: eurK(summe) });
  });
  return h;
}
function renderSankey() {
  if (!R.buchungen.length) return leer('Noch keine Kontoauszüge eingelesen.');
  const z = budgetZustand(); const x = z.x;
  const modus = ui.sankeyPct ? 'pct' : 'eur';
  const ein = Object.entries(x.katE).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const aus = Object.entries(x.kat).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const top = aus.slice(0, 10); const rest = aus.slice(10).reduce((s, [, v]) => s + v, 0);
  const gesamtE = ein.reduce((s, [, v]) => s + v, 0); const gesamtA = aus.reduce((s, [, v]) => s + v, 0);
  const ueber = gesamtE - gesamtA;
  let h = `<div class="card">${periodenKopf(z)}<div class="toolbar"><span class="spacer"></span><div class="seg"><button class="${modus === 'eur' ? 'on' : ''}" data-sankey="">€</button><button class="${modus === 'pct' ? 'on' : ''}" data-sankey="1">%</button></div></div>
    <div id="chSankey"></div><p class="small muted">Links die Einnahmen, in der Mitte das verfügbare Geld, rechts wohin es fließt. ${ueber < 0 ? 'Ausgaben höher als Einnahmen: die Lücke kommt aus Rücklagen.' : 'Überschuss = Einnahmen − Ausgaben (inkl. Sparpläne).'}</p></div>`;
  setTimeout(() => {
    const links = ein.map(([k], i) => ({ id: 'e:' + k, name: k, farbe: 'var(--s3)' }));
    if (ueber < 0) links.push({ id: 'e:Rücklagen', name: 'aus Rücklagen', farbe: 'var(--s0)' });
    const mitte = [{ id: 'mitte', name: 'Budget', farbe: 'var(--s1)' }];
    const rechts = top.map(([k], i) => ({ id: 'a:' + k, name: k, farbe: FARBEN[(i + 1) % 8] }));
    if (rest > 0) rechts.push({ id: 'a:Übrige', name: 'Übrige', farbe: GRAU });
    if (ueber > 0) rechts.push({ id: 'a:Überschuss', name: 'Überschuss / Sparen', farbe: 'var(--s3)' });
    const fl = [...ein.map(([k, v]) => ({ von: 'e:' + k, nach: 'mitte', wert: v })), ...(ueber < 0 ? [{ von: 'e:Rücklagen', nach: 'mitte', wert: -ueber }] : []),
      ...top.map(([k, v]) => ({ von: 'mitte', nach: 'a:' + k, wert: v })), ...(rest > 0 ? [{ von: 'mitte', nach: 'a:Übrige', wert: rest }] : []), ...(ueber > 0 ? [{ von: 'mitte', nach: 'a:Überschuss', wert: ueber }] : [])];
    const basis = Math.max(gesamtE, gesamtA) || 1;
    Charts.sankey($('chSankey'), { spalten: [links, mitte, rechts], fluesse: fl, format: (v) => (modus === 'pct' ? pct(v / basis) : eur(v, true)), hoehe: Math.max(320, 26 * Math.max(links.length, rechts.length)) });
  });
  return h;
}
// Fortschrittsbalken der Budgets für eine Periode
function budgetBalken(x, monate = 1, max = 99) {
  const bud = Object.entries(B.budgets || {}).filter(([, v]) => v > 0);
  if (!bud.length) return '';
  return bud.slice(0, max).map(([k, limit]) => {
    const l = limit * monate; const v = (x.kat || {})[k] || 0; const q = v / l;
    return `<div class="budgetzeile"><div class="toolbar" style="margin:0"><span>${esc(k)}</span><span class="spacer"></span><span class="small">${eur(v, true)} / ${eur(l, true)}</span> <span class="small ${q > 1 ? 'neg' : 'muted'}">${pct(q, 0)}</span></div><div class="minibar gross"><i style="width:${Math.min(100, Math.round(q * 100))}%;background:${q > 1 ? 'var(--neg)' : q > 0.85 ? 'var(--warn)' : 'var(--pos)'}"></i></div></div>`;
  }).join('');
}
function renderBudgets() {
  const z = budgetZustand();
  const monate = Analyse.monateIn(z.p, z.art);
  const kats = B.kategorien.filter((k) => k.art === 'ausgabe').map((k) => k.name);
  // Durchschnitt der letzten 12 Monate als Vorschlag
  const per = Analyse.budgetPerioden(R.buchungen, 'monat');
  const letzte12 = Analyse.periodenFolge(R.heute.slice(0, 7), 'monat', 13).slice(0, 12);
  const schnitt = (k) => letzte12.reduce((s, m) => s + (((per[m] || {}).kat || {})[k] || 0), 0) / 12;
  let h = `<div class="card">${periodenKopf(z)}${budgetBalken(z.x, monate) || '<p class="muted">Lege unten für Kategorien ein Monatsbudget fest.</p>'}</div>`;
  h += karte('Monatsbudgets je Kategorie', `<table><tr><th>Kategorie</th><th class="num">⌀ letzte 12 Monate</th><th class="num">Budget pro Monat</th></tr>
    ${kats.map((k) => `<tr><td>${esc(k)}</td><td class="num muted">${eur(schnitt(k), true)}</td><td class="num"><input class="num" data-budget="${esc(k)}" value="${(B.budgets || {})[k] ? nf2.format(B.budgets[k]) : ''}" placeholder="–"> €</td></tr>`).join('')}</table>
    <p class="small muted">Leer lassen = kein Budget. Für Quartal und Jahr wird das Monatsbudget entsprechend vervielfacht. <button class="link" id="budgetVorschlag">Budgets aus dem Durchschnitt vorschlagen</button></p>`);
  return h;
}

// ======================================================================
// Präsentationsmodus
// ======================================================================
function setzePraesentation(an) {
  document.body.classList.toggle('praesentation', !!an);
  try { localStorage.setItem('fa-praes', an ? '1' : ''); } catch (e) { /* */ }
  const b = document.getElementById('btnPraes'); if (b) { b.classList.toggle('primary', !!an); b.title = an ? 'Präsentationsmodus beenden' : 'Präsentationsmodus: Beträge unscharf, Achsen ohne Beschriftung'; }
}

// ======================================================================
// Ereignisse (von app.js beim Start aufgerufen)
// ======================================================================
function finanzenInit() {
  const main = document.getElementById('main');
  Object.assign(ui, { zr: ui.zr || '1j' });
  setzePraesentation(localStorage.getItem('fa-praes') === '1');
  const bp = document.getElementById('btnPraes'); if (bp) bp.onclick = () => setzePraesentation(!document.body.classList.contains('praesentation'));
  main.addEventListener('click', async (e) => {
    if (e.target.id === 'fsaVorschlagB') { B.einst.fsa = { ...(ui.fsaVorschlagB || {}) }; geaendert(false); render(); toast('Freistellungsaufträge übernommen.'); return; }
    if (e.target.id === 'fsaVorschlag') { B.einst.fsa = { ...(ui.fsaVorschlag || {}) }; geaendert(false); render(); toast('Freistellungsaufträge übernommen.'); return; }
    const d = e.target.dataset || {};
    if (d.sub) { ui.tab = d.sub; main.scrollTop = 0; return render(); }
    if (d.zrf) { ui[d.zrkey || 'zr'] = d.zrf; return render(); }
    if (d.umodus) { ui.uModus = d.umodus; return render(); }
    if (d.tftag !== undefined) { ui.tfTag = !!d.tftag; return render(); }
    if (d.posklasse !== undefined) { ui.posKlasse = d.posklasse; return render(); }
    if (d.anatab) { ui.anaTab = d.anatab; return render(); }
    if (d.rendite) { ui.renditeAnsicht = d.rendite; return render(); }
    if (d.bart) { ui.bArt = d.bart; ui.bPer = null; return render(); }
    if (d.bnav !== undefined) { const z = budgetZustand(); ui.bPer = +d.bnav === 0 ? null : Analyse.verschiebe(z.p, z.art, +d.bnav); return render(); }
    if (d.bkatart) { ui.bKatArt = d.bkatart; return render(); }
    if (d.sankey !== undefined) { ui.sankeyPct = !!d.sankey; return render(); }
    if (e.target.id === 'posExport') { const ok = await call('text-speichern', positionenCsv(), 'Positionen.csv'); if (ok) toast('Gespeichert: ' + ok); return; }
    if (e.target.id === 'wlSuchen') return wlSuche();
    if (e.target.id === 'wlIsin') {
      const f = await dialog('<h2>ISIN hinzufügen</h2><p><label>ISIN <input name="isin" placeholder="z. B. IE00B4L5Y983"></label></p><p><label>Name <input name="name"></label></p>', [['Abbrechen', null], ['Hinzufügen', 'form', true]]);
      if (f && /^[A-Z]{2}[A-Z0-9]{9}\d$/.test((f.isin || '').trim().toUpperCase())) { wlAdd(f.isin.trim().toUpperCase(), f.name); } else if (f) toast('Keine gültige ISIN.');
      return;
    }
    if (d.wladd) return wlAdd(d.wladd, d.wlname);
    if (d.wlweg) { B.einst.watchlist = (B.einst.watchlist || []).filter((w) => w.isin !== d.wlweg); geaendert(false); return render(); }
    if (e.target.id === 'budgetVorschlag') {
      const per = Analyse.budgetPerioden(R.buchungen, 'monat'); const m12 = Analyse.periodenFolge(R.heute.slice(0, 7), 'monat', 13).slice(0, 12);
      B.budgets = B.budgets || {};
      for (const k of B.kategorien.filter((x) => x.art === 'ausgabe').map((x) => x.name)) { const s = m12.reduce((a, m) => a + (((per[m] || {}).kat || {})[k] || 0), 0) / 12; if (s >= 5 && !B.budgets[k]) B.budgets[k] = Math.ceil(s / 10) * 10; }
      geaendert(false); toast('Budgets vorgeschlagen (auf 10 € gerundet).'); return render();
    }
  });
  main.addEventListener('change', (e) => {
    const d = e.target.dataset || {};
    if (e.target.id === 'uVergleich') { B.einst.vergleich = e.target.value; geaendert(false); render(); vergleichHolen(e.target.value); return; }
    if (e.target.id === 'posSort') { ui.posSort = e.target.value; return render(); }
    if (d.posaus) { ui.posAus = { ...(ui.posAus || {}), [d.posaus]: !e.target.checked }; return render(); }
    if (d.geb) { const st = (B.einst.steuer = B.einst.steuer || {}); const g = { ...gebuehrModell(d.geb) }; const v = zahlDe(e.target.value); g[d.feld] = Number.isFinite(v) ? v : 0; st.gebuehren = { ...(st.gebuehren || {}), [d.geb]: g }; geaendert(false); return render(); }
    if (d.fsaist) { const v = zahlDe(e.target.value); const j = +R.heute.slice(0, 4); const a = B.einst.fsaIst && B.einst.fsaIst.jahr === j ? { ...B.einst.fsaIst.werte } : {}; if (Number.isFinite(v) && e.target.value.trim() !== '') a[d.fsaist] = v; else delete a[d.fsaist]; B.einst.fsaIst = { jahr: j, werte: a }; geaendert(false); return render(); }
    if (d.fsa) { const v = zahlDe(e.target.value); B.einst.fsa = { ...(B.einst.fsa || {}) }; if (Number.isFinite(v) && v > 0) B.einst.fsa[d.fsa] = v; else delete B.einst.fsa[d.fsa]; geaendert(false); return render(); }
    if (d.budget) { const v = zahlDe(e.target.value); B.budgets = { ...(B.budgets || {}) }; if (Number.isFinite(v) && v > 0) B.budgets[d.budget] = v; else delete B.budgets[d.budget]; geaendert(false); return render(); }
  });
  main.addEventListener('keydown', (e) => { if (e.target.id === 'wlSuche' && e.key === 'Enter') wlSuche(); });
}
async function wlSuche() {
  const q = (document.getElementById('wlSuche').value || '').trim(); if (!q) return;
  ui.wlQ = q;
  try { ui.wlTreffer = await call('asset-suche', q, B.einst.eodhdKey || ''); if (!ui.wlTreffer || !ui.wlTreffer.length) toast('Nichts gefunden.'); }
  catch (err) { toast(err.message); ui.wlTreffer = []; }
  render();
}
function wlAdd(isin, name) {
  B.einst.watchlist = B.einst.watchlist || [];
  if (!B.einst.watchlist.some((w) => w.isin === isin)) B.einst.watchlist.push({ isin, name: name || isin });
  geaendert(false); toast('Zur Watchlist hinzugefügt. Kurs kommt mit „Kurse aktualisieren“.'); render();
}
