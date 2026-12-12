const test = require('node:test');
const assert = require('node:assert');
const { analysiere, zahl, isinGueltig } = require('../src/parser');
const K = require('../src/kern');

test('zahl', () => {
  assert.strictEqual(zahl('1.234,56'), 1234.56);
  assert.strictEqual(zahl('-12,30'), -12.3);
  assert.strictEqual(zahl('12,30-'), -12.3);
  assert.strictEqual(zahl('0,123456'), 0.123456);
});

test('ISIN-Prüfziffer', () => {
  assert.ok(isinGueltig('IE00B4L5Y983'));
  assert.ok(isinGueltig('US0378331005'));
  assert.ok(!isinGueltig('IE00B4L5Y984'));
});

test('ING-Kontoauszug (Muster)', () => {
  const r = analysiere([[
    'ING-DiBa AG · Theodor-Heuss-Allee 2 · 60486 Frankfurt',
    'Girokonto Nummer 1234567890',
    'Kontoauszug November 2026',
    'IBAN DE12 5001 0517 1234 5678 90',
    'Buchung   Buchung / Verwendungszweck   Betrag (EUR)',
    'Valuta',
    'Alter Saldo   1.000,00 EUR',
    '02.11.2026   Gutschrift Land Schleswig-Holstein   3.200,00',
    '02.11.2026   Dienstbezuege 11/2026',
    '03.11.2026   Lastschrift REWE Markt GmbH   -45,67',
    '03.11.2026   NR XXXX 1234 KIEL KAUFUMSATZ',
    '05.11.2026   Dauerauftrag/Terminueberw. Vermieter   -950,00',
    'Neuer Saldo   3.204,33 EUR',
  ]], 'ing.pdf');
  assert.strictEqual(r.bank, 'ING');
  assert.strictEqual(r.art, 'konto');
  assert.strictEqual(r.konto, 'DE12500105171234567890');
  assert.strictEqual(r.buchungen.length, 3);
  assert.deepStrictEqual(r.buchungen.map((b) => b.betrag), [3200, -45.67, -950]);
  assert.match(r.buchungen[0].text, /Dienstbezuege/);
  assert.match(r.hinweise[0], /stimmt/);
});

test('Trade-Republic-Kontoauszug (Muster, Vorzeichen über Saldo)', () => {
  const r = analysiere([[
    'TRADE REPUBLIC BANK GMBH',
    'KONTOAUSZUG   01 Nov. 2026 - 30 Nov. 2026',
    'ANFANGSSALDO   500,00 €',
    'DATUM   TYP   BESCHREIBUNG   ZAHLUNGSEINGANG   ZAHLUNGSAUSGANG   SALDO',
    '01 Nov.   Zinszahlung   Your interest payment   1,25 €   501,25 €',
    '2026',
    '04 Nov.   Kartentransaktion   EDEKA Center   21,40 €   479,85 €',
    '2026',
    '10 Nov.   Überweisung   Einzahlung von Max   300,00 €   779,85 €',
    '2026',
    '15 Nov.   Handel   Savings plan execution IE00B4L5Y983 iShares Core MSCI World   100,00 €   679,85 €',
    '2026',
    'ENDSALDO   679,85 €',
  ]], 'tr.pdf');
  assert.strictEqual(r.bank, 'Trade Republic');
  assert.strictEqual(r.art, 'konto');
  assert.deepStrictEqual(r.buchungen.map((b) => b.betrag), [1.25, -21.4, 300, -100]);
  assert.strictEqual(r.buchungen[1].datum, '2026-11-04');
});

test('Wertpapierabrechnung Kauf (ING-Muster)', () => {
  const r = analysiere([[
    'ING-DiBa AG',
    'Wertpapierabrechnung Kauf',
    'Ordernummer 12345678',
    'ISIN (WKN)   IE00B4L5Y983 (A0RPWH)',
    'Wertpapierbezeichnung   iShs Core MSCI World U.ETF Registered Shs USD (Acc) o.N.',
    'Nominale Stück   10',
    'Kurs   EUR 98,50',
    'Handelsplatz   Xetra',
    'Ausführungstag / -zeit   05.11.2026 um 09:04:11 Uhr',
    'Kurswert   EUR 985,00',
    'Provision   EUR 4,90',
    'Endbetrag zu Ihren Lasten   EUR 989,90',
  ]], 'kauf.pdf');
  assert.strictEqual(r.art, 'wertpapier');
  const t = r.trades[0];
  assert.strictEqual(t.typ, 'kauf');
  assert.strictEqual(t.isin, 'IE00B4L5Y983');
  assert.strictEqual(t.stueck, 10);
  assert.strictEqual(t.kurs, 98.5);
  assert.strictEqual(t.betrag, -989.9);
  assert.strictEqual(t.gebuehren, 4.9);
  assert.strictEqual(t.datum, '2026-11-05');
  assert.match(t.name, /MSCI World/);
});

test('Dividende (Trade-Republic-Muster)', () => {
  const r = analysiere([[
    'TRADE REPUBLIC BANK GMBH',
    'DIVIDENDE',
    'DATUM 15.11.2026',
    'POSITION   ANZAHL   ERTRAG   BETRAG',
    'Apple Inc. Registered Shares   12,5 Stk.   0,25 USD   2,95 EUR',
    'ISIN: US0378331005',
    'Quellensteuer   -0,44 EUR',
    'GESAMT   2,51 EUR',
  ]], 'div.pdf');
  const t = r.trades[0];
  assert.strictEqual(t.typ, 'dividende');
  assert.strictEqual(t.isin, 'US0378331005');
  assert.strictEqual(t.betrag, 2.51);
  assert.strictEqual(t.steuern, 0.44);
  assert.strictEqual(t.datum, '2026-11-15');
});

test('IZF', () => {
  const z = K.izf([{ datum: '2025-01-01', betrag: -1000 }, { datum: '2026-01-01', betrag: 1100 }]);
  assert.ok(Math.abs(z - 0.1) < 0.001);
});

test('FIFO: Kauf, Teilverkauf, Dividende, Wiederanlage', () => {
  const tr = [
    { ordner: 'D', datum: '2025-01-01', typ: 'kauf', isin: 'X', stueck: 10, betrag: -1000 },
    { ordner: 'D', datum: '2025-02-01', typ: 'kauf', isin: 'X', stueck: 10, betrag: -1200 },
    { ordner: 'D', datum: '2025-06-01', typ: 'verkauf', isin: 'X', stueck: 12, betrag: 1500 },
    { ordner: 'D', datum: '2025-07-01', typ: 'dividende', isin: 'X', betrag: 20 },
    { ordner: 'D', datum: '2025-07-01', typ: 'kauf', isin: 'X', stueck: 0.2, betrag: -20, wiederanlage: true },
  ];
  const { positionen, verkaeufe } = K.fifo(tr, { kursliste: { X: { kurs: 130, datum: '2026-01-01' } }, heute: '2026-01-01' });
  const p = positionen[0];
  assert.ok(Math.abs(p.stueck - 8.2) < 1e-9);
  assert.strictEqual(K.r2(p.einstand), 980); // 8 × 120 + 20
  assert.strictEqual(K.r2(verkaeufe[0].gewinn), 260); // 1500 − (1000 + 2 × 120)
  assert.strictEqual(K.r2(p.nettoInvestiert), 700); // 2200 − 1500, ohne Wiederanlage
  assert.strictEqual(K.r2(p.wert), 1066);
  assert.ok(p.izf > 0);
});

test('Budget-Regeln: Januar-Bargeld ist Schulfahrt, Gehalt erkannt', () => {
  const regel = K.REGELN.find((r) => r.monate && r.monate.includes(1));
  assert.ok(regel, 'Regel für Januar-Barabhebungen vorhanden');
  const geh = K.REGELN.find((r) => r.kategorie === 'Gehalt');
  assert.ok(K.passt(geh, { datum: '2026-03-01', betrag: 3000, empfaenger: 'Land SH', text: 'Bezuege 03/2026' }));
  assert.ok(!K.passt(geh, { datum: '2026-03-01', betrag: -3000, empfaenger: 'Finanzministerium SH', text: '' }));
});

test('Import: gleiche Datei nur einmal', () => {
  const b = K.neuerBestand();
  const erg = { datei: 'a.pdf', ordner: 'ING Konto', hash: 'h1', bank: 'ING', art: 'konto', konto: 'DE1', zeitraum: { von: '2026-01-01', bis: '2026-01-31' },
    buchungen: [{ datum: '2026-01-05', betrag: -10, empfaenger: 'REWE', text: 'Einkauf' }], trades: [], positionen: [], hinweise: [] };
  K.uebernehme(b, [erg]);
  K.uebernehme(b, [{ ...erg, datei: 'a (1).pdf' }]);
  assert.strictEqual(b.buchungen.length, 1);
});

test('Unbekannter Ordner wird als Konto angelegt, Voreinstellungen ersetzen Regeln', () => {
  const b = K.neuerBestand();
  K.uebernehme(b, [{ datei: 'g.pdf', ordner: 'Giro', hash: 'h2', bank: 'ING', art: 'konto', konto: 'DE2', zeitraum: { von: '2026-02-01', bis: '2026-02-28' },
    buchungen: [{ datum: '2026-02-03', betrag: 5, empfaenger: 'X', text: '' }], trades: [], positionen: [], hinweise: [] }]);
  assert.strictEqual(b.konten.find((k) => k.ordner === 'Giro').typ, 'giro');
  assert.strictEqual(b.buchungen.length, 1);
  K.voreinstellungen(b, { art: 'finanzanalyse-voreinstellungen', konten: [{ ordner: 'Depot A', typ: 'depot' }], regeln: [{ muster: 'X', kategorie: 'Sonstiges' }] });
  assert.deepStrictEqual(b.konten.map((k) => k.ordner), ['Depot A', 'Giro']);
  assert.strictEqual(b.regeln.length, 1);
  assert.throws(() => K.voreinstellungen(b, { foo: 1 }));
});

test('Online-Kurse: EODHD (Frankfurt bevorzugt), Bitcoin über Kraken, Einpflegen', async () => {
  const { holeKurse } = require('../src/kurse-online');
  const antwort = (body, status = 200) => ({ ok: status === 200, status, json: async () => body });
  const aufrufe = [];
  const fetchFn = async (url) => {
    aufrufe.push(url);
    if (url.startsWith('https://eodhd.com/api/search/IE00B4L5Y983')) return antwort([{ Code: 'EUNL', Exchange: 'XETRA', ISIN: 'IE00B4L5Y983', Currency: 'EUR' }, { Code: 'EUNL', Exchange: 'F', ISIN: 'IE00B4L5Y983', Currency: 'EUR' }]);
    if (url.startsWith('https://eodhd.com/api/eod/EUNL.F')) return url.includes('from=2020-01-01') ? antwort({}, 403) : antwort([{ date: '2026-12-10', close: 100 }, { date: '2026-12-11', close: 101.5 }]);
    if (url.includes('kraken')) return antwort({ error: [], result: { XXBTZEUR: [[1765411200, '1', '1', '1', '85000.5', '1', '1', 1]], last: 1 } });
    return antwort({}, 404);
  };
  const erg = await holeKurse(fetchFn, [{ isin: 'IE00B4L5Y983', von: '2020-01-01' }, { isin: 'BTC', von: '2021-01-01' }], '2026-12-12', { key: 'k' });
  assert.deepStrictEqual(erg.fehler, {});
  assert.strictEqual(erg.symbole.IE00B4L5Y983, 'EUNL.F');
  assert.strictEqual(erg.kurse.IE00B4L5Y983.quelle, 'Börse Frankfurt');
  assert.ok(aufrufe.some((u) => u.includes('from=2025-12-17')), 'Rückfall auf ein Jahr Historie');
  assert.strictEqual(erg.kurse.BTC.punkte[0][1], 85000.5);
  const ohne = await holeKurse(fetchFn, [{ isin: 'IE00B4L5Y983', von: '2026-01-01' }], '2026-12-12', {});
  assert.match(ohne.fehler.IE00B4L5Y983, /Schlüssel/);
  const b = K.neuerBestand();
  b.trades.push({ isin: 'IE00B4L5Y983', datum: '2026-01-05', typ: 'kauf', kurs: 90, stueck: 1, betrag: -90 });
  K.uebernehmeKurse(b, erg, '2026-12-11T20:00:00Z');
  const k = K.kurse(b);
  assert.strictEqual(k.IE00B4L5Y983.kurs, 101.5);
  assert.deepStrictEqual(K.kursAuftraege(b, '2026-12-12').map((a) => a.von), ['2026-12-04']);
  assert.deepStrictEqual(K.kursAuftraege(b, '2026-12-11'), []); // heute schon abgerufen
});

test('Kinder: ISIN-Zuordnung nimmt Wertpapiere aus dem Depot, auch bei anderem Ordnernamen', () => {
  const b = K.neuerBestand();
  b.kinder = [{ name: 'A', ordner: 'TR', isin: 'IE00B4L5Y983' }, { name: 'B', ordner: '', isin: 'IE00B6R52259' }];
  b.trades.push(
    { ordner: 'Trade Republic', isin: 'IE00B4L5Y983', datum: '2026-01-02', typ: 'kauf', stueck: 0.1, kurs: 100, betrag: -10, sparplan: true },
    { ordner: 'Trade Republic', isin: 'IE00B6R52259', datum: '2026-01-02', typ: 'kauf', stueck: 0.1, kurs: 100, betrag: -10, sparplan: true },
    { ordner: 'Trade Republic', isin: 'FR0010755611', datum: '2026-01-02', typ: 'kauf', stueck: 1, kurs: 30, betrag: -30 });
  const R = K.berechne(b, '2026-02-01');
  assert.deepStrictEqual(R.kinder.map((k) => k.eingezahlt), [10, 10]);
  assert.deepStrictEqual(R.depotTrades.map((t) => t.isin), ['FR0010755611']);
});

test('Wiederanlage ohne Ertragsabrechnung ergibt Dividende, Gesamtgewinn bleibt stimmig', () => {
  const b = K.neuerBestand();
  b.trades.push(
    { ordner: 'ING Depot', isin: 'IE00B3RBWM25', datum: '2025-01-02', typ: 'kauf', stueck: 10, kurs: 100, betrag: -1000 },
    { ordner: 'ING Depot', isin: 'IE00B3RBWM25', datum: '2025-04-03', typ: 'kauf', stueck: 0.5, kurs: 110, betrag: -55, wiederanlage: true });
  b.kurse = { IE00B3RBWM25: { kurs: 120, datum: '2025-12-31' } };
  const R = K.berechne(b, '2025-12-31');
  const g = R.gesamt;
  assert.strictEqual(K.r2(g.dividenden), 55);
  assert.strictEqual(K.r2(g.dividendenAusgezahlt), 0);
  assert.strictEqual(K.r2(g.nettoInvestiert), 1000);
  assert.strictEqual(K.r2(g.gesamtgewinn), 260); // 1260 − 1000
  assert.strictEqual(R.letzte12.dividenden, 55);
});

test('Verkaufsrechner: FIFO, Teilfreistellung, Pauschbetrag, Nettobetrag rückwärts', () => {
  const lots = [{ datum: '2020-01-01', stueck: 10, preis: 50 }, { datum: '2024-01-01', stueck: 10, preis: 100 }];
  const opt = { kurs: 120, gebuehr: 0, pauschbetrag: 100, kirchensteuer: 0, teilfreistellung: 0.3, heute: '2026-12-12' };
  const r = K.verkaufSimulieren(lots, 15, opt);
  assert.strictEqual(r.gewinn, 800); // 10×70 + 5×20
  assert.strictEqual(r.steuerpflichtig, 460); // 800×0,7 − 100
  assert.strictEqual(r.steuer, K.r2(460 * 0.25 * 1.055));
  const n = K.stueckFuerNetto(lots, r.netto, opt);
  assert.ok(Math.abs(n.stueck - 15) < 0.002);
  const btc = K.verkaufSimulieren([{ datum: '2021-05-18', stueck: 0.05, preis: 36000 }, { datum: '2026-06-01', stueck: 0.05, preis: 60000 }], 0.1, { kurs: 90000, krypto: true, steuersatz: 0.42, heute: '2026-12-12' });
  assert.strictEqual(btc.steuerpflichtig, 1500); // nur der Anteil unter 1 Jahr
  assert.strictEqual(btc.steuer, K.r2(1500 * 0.42 * 1.055));
});

test('Holdings: iShares-CSV erkennen und Look-through nach Exposure', () => {
  const Hd = require('../src/holdings');
  const csv = 'iShares Core MSCI World UCITS ETF\nFondspositionen per,"10.12.2026"\n\n"Emittententicker","Name","Sektor","Anlageklasse","Marktwert","Gewichtung (%)","Standort"\n"AAPL","APPLE INC","Informationstechnologie","Aktien","1.000,00","60,00","Vereinigte Staaten"\n"SAP","SAP","Informationstechnologie","Aktien","500,00","40,00","Deutschland"\n';
  const h = Hd.auswerten(Hd.csvZeilen(csv), 'EUNL_holdings.csv');
  assert.strictEqual(h.positionen.length, 2);
  assert.strictEqual(h.stand, '2026-12-10');
  assert.ok(Math.abs(h.positionen[0].gewicht - 0.6) < 1e-9);
  const b = K.neuerBestand();
  b.holdings = { h1: { datei: 'EUNL_holdings.csv', mtime: 1, ...h } };
  b.hebel = ['X2'];
  const lt = K.lookThrough(b, [{ isin: 'IE00B4L5Y983', name: 'iShsIII-Core MSCI World U.ETF', wert: 1000 }, { isin: 'BTC', name: 'Bitcoin', wert: 500 }], Hd);
  assert.strictEqual(lt.titel[0].name, 'APPLE INC');
  assert.strictEqual(lt.titel[0].wert, 600);
  assert.strictEqual(lt.laender.find((l) => l.name === 'USA').wert, 600);
  assert.strictEqual(lt.sektoren.find((l) => l.name === 'IT').wert, 1000);
  assert.ok(Math.abs(lt.abdeckung - 2 / 3) < 1e-9);
});

test('Holdings: Vanguard-Format (Holding name, % of market value, Region als Ländercode)', () => {
  const Hd = require('../src/holdings');
  const z = [['This file was downloaded on 12 Dec 2026'], [], ['Holdings details'], ['Vanguard FTSE All-World UCITS ETF (USD) Distributing'], ['As at 31 Oct 2026'], [],
    ['Ticker', 'Holding name', '% of market value', 'Sector', 'Region', 'Market value', 'Shares'],
    ['AAPL', 'Apple Inc', '4.7436%', 'Technology', 'US', 'US$1', '1'], ['2330', 'Taiwan Semiconductor', '1.6847%', 'Technology', 'TW', 'US$1', '1']];
  const h = Hd.auswerten(z, 'x.xlsx');
  assert.strictEqual(h.stand, '2026-10-31');
  assert.ok(Math.abs(h.positionen[0].gewicht - 0.047436) < 1e-9);
  assert.strictEqual(Hd.landName(h.positionen[1].land), 'Taiwan');
  assert.strictEqual(Hd.sektorName(h.positionen[0].sektor), 'IT');
  assert.strictEqual(Hd.schluessel({ name: 'Apple Inc' }), Hd.schluessel({ name: 'APPLE' }));
});
