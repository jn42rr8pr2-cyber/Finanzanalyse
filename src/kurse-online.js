// Kurse online über offizielle Schnittstellen:
//  - EODHD (eigener Schlüssel; Schlusskurse Börse Frankfurt, sonst Xetra)
//  - Kraken (öffentliche API) für Bitcoin in EUR
// Gesendet werden nur ISINs/Kürzel und Datumsbereiche – keine Beträge, Bestände oder Namen.
const TAG = 864e5;
const BOERSEN = ['F', 'XETRA']; // Frankfurt zuerst, dann Xetra
const quelleName = (sym) => (/\.F$/.test(sym) ? 'Börse Frankfurt' : /\.XETRA$/.test(sym) ? 'Xetra' : sym);

async function json(fetchFn, url) {
  const r = await fetchFn(url);
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error('Schlüssel ungültig oder Tarif reicht nicht (HTTP ' + r.status + ')'), { status: r.status });
  if (r.status === 402 || r.status === 429) throw Object.assign(new Error('Tageslimit erreicht (HTTP ' + r.status + ')'), { status: r.status, limit: true });
  if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
  return r.json();
}

// ISIN -> Kürzel wie "EUNL.F"
async function eodhdSymbol(fetchFn, key, isin) {
  const liste = await json(fetchFn, `https://eodhd.com/api/search/${isin}?api_token=${encodeURIComponent(key)}&fmt=json&limit=50`);
  const passend = (Array.isArray(liste) ? liste : []).filter((x) => x.Code && x.Exchange && (!x.ISIN || x.ISIN === isin));
  for (const b of BOERSEN) { const x = passend.find((y) => y.Exchange === b); if (x) return `${x.Code}.${x.Exchange}`; }
  const eur = passend.find((y) => y.Currency === 'EUR');
  if (eur) return `${eur.Code}.${eur.Exchange}`;
  throw new Error('ISIN bei EODHD nicht gefunden');
}

async function eodhdReihe(fetchFn, key, sym, von, bis) {
  const url = (v) => `https://eodhd.com/api/eod/${encodeURIComponent(sym)}?api_token=${encodeURIComponent(key)}&fmt=json&period=d&from=${v}&to=${bis}`;
  let daten;
  try { daten = await json(fetchFn, url(von)); } catch (e) {
    // kostenloser Tarif: nur etwa ein Jahr Historie
    if (e.limit || (e.status !== 403 && e.status !== 402)) throw e;
    const einJahr = new Date(Date.parse(bis) - 360 * TAG).toISOString().slice(0, 10);
    if (von >= einJahr) throw e;
    daten = await json(fetchFn, url(einJahr));
  }
  const punkte = (Array.isArray(daten) ? daten : []).map((x) => [String(x.date).slice(0, 10), +x.close]).filter((p) => p[1] > 0);
  if (!punkte.length) throw new Error('keine Kurse');
  return punkte;
}

// Dividenden-Historie (kostenloser Tarif enthält sie): [{ex, zahltag, wert, waehrung}]
async function eodhdDividenden(fetchFn, key, sym, von) {
  const liste = await json(fetchFn, `https://eodhd.com/api/div/${encodeURIComponent(sym)}?api_token=${encodeURIComponent(key)}&fmt=json&from=${von}`);
  return (Array.isArray(liste) ? liste : []).map((d) => ({ ex: String(d.date || '').slice(0, 10), zahltag: d.paymentDate ? String(d.paymentDate).slice(0, 10) : null, wert: +(d.unadjustedValue ?? d.value) || 0, waehrung: d.currency || 'EUR' })).filter((d) => d.ex);
}

async function bitcoinReihe(fetchFn) {
  const j = await json(fetchFn, 'https://api.kraken.com/0/public/OHLC?pair=XBTEUR&interval=1440');
  if (j.error && j.error.length) throw new Error(j.error.join(', '));
  const reihe = Object.values(j.result || {}).find(Array.isArray) || [];
  const punkte = reihe.map((x) => [new Date(x[0] * 1000).toISOString().slice(0, 10), +x[4]]).filter((p) => p[1] > 0);
  if (!punkte.length) throw new Error('keine Kurse');
  return punkte;
}

// auftraege: [{isin, von}], opt: {key, symbole:{isin:sym}}
// Ergebnis: {kurse:{isin:{quelle, mic, punkte}}, fehler:{isin:text}, symbole:{isin:sym}}
async function holeKurse(fetchFn, auftraege, bis, opt = {}, melde = () => {}) {
  const kurse = {}; const fehler = {}; const symbole = { ...(opt.symbole || {}) };
  let limit = false; let i = 0;
  for (const a of auftraege) {
    melde(++i, auftraege.length, a.isin);
    try {
      if (a.isin === 'BTC') { kurse.BTC = { quelle: 'Kraken (BTC/EUR)', mic: 'Kraken', punkte: await bitcoinReihe(fetchFn) }; continue; }
      if (!opt.key) throw new Error('Kein EODHD-Schlüssel eingetragen (Einstellungen › Kurse online)');
      if (limit) throw new Error('Tageslimit erreicht, morgen erneut');
      if (!symbole[a.isin]) symbole[a.isin] = await eodhdSymbol(fetchFn, opt.key, a.isin);
      const sym = symbole[a.isin];
      kurse[a.isin] = { quelle: quelleName(sym), mic: sym, punkte: await eodhdReihe(fetchFn, opt.key, sym, a.von, bis) };
    } catch (e) { if (e.limit) limit = true; fehler[a.isin] = e.message; }
  }
  // Dividenden (opt.dividenden: [isin], höchstens einmal pro Woche vom Programm angefordert)
  const dividenden = {};
  if (opt.key && Array.isArray(opt.dividenden)) {
    const von = new Date(Date.parse(bis) - 800 * TAG).toISOString().slice(0, 10);
    for (const isin of opt.dividenden) {
      if (limit) break;
      try {
        if (!symbole[isin]) symbole[isin] = await eodhdSymbol(fetchFn, opt.key, isin);
        dividenden[isin] = await eodhdDividenden(fetchFn, opt.key, symbole[isin], von);
      } catch (e) { if (e.limit) limit = true; fehler['Dividenden ' + isin] = e.message; }
    }
  }
  return { kurse, fehler, symbole, dividenden };
}

// Wertpapiersuche (Name, ISIN oder Kürzel) für die Watchlist
async function sucheWertpapier(fetchFn, key, q) {
  if (!key) throw new Error('Für die Suche wird ein EODHD-Schlüssel gebraucht (Einstellungen).');
  const liste = await json(fetchFn, `https://eodhd.com/api/search/${encodeURIComponent(q)}?api_token=${encodeURIComponent(key)}&fmt=json&limit=15`);
  return (Array.isArray(liste) ? liste : []).filter((x) => x.ISIN).map((x) => ({ isin: x.ISIN, name: x.Name, boerse: x.Exchange, kuerzel: x.Code, waehrung: x.Currency, typ: x.Type }));
}

module.exports = { holeKurse, sucheWertpapier };
