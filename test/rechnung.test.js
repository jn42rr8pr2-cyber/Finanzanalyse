// Rendite, Steuer, FIFO nach Depotwechsel, Splits und Import gleicher Buchungen – mit nachrechenbaren Zahlen
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const K = require('../src/kern');
const A = require('../src/analyse');
const { analysiere } = require('../src/parser');

const ISIN = 'IE00B4L5Y983';
const T = (o) => ({ ordner: 'D', isin: ISIN, name: 'iShares Core MSCI World ETF', gebuehren: 0, steuern: 0, ...o });
const nah = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} statt ${b}`);
function bestand(trades, punkte, ordner = ['D']) {
  const b = K.neuerBestand();
  b.trades = trades; b.konten = ordner.map((o) => ({ ordner: o, typ: 'depot', name: o, gruppe: o }));
  if (punkte) b.online = { [ISIN]: { punkte } };
  return b;
}
const datei = (hash, trades, extra = {}) => ({ hash, pfad: '/' + hash, ordner: 'D', datei: hash + '.pdf', bank: 'ING', art: 'wertpapier', trades, ...extra });

for (const mitAbrechnung of [true, false]) {
  test(`Wiederanlage ${mitAbrechnung ? 'mit' : 'ohne'} Ertragsabrechnung zählt einmal`, () => {
    const tr = [T({ typ: 'kauf', datum: '2025-12-01', stueck: 100, betrag: -10000 }), T({ typ: 'kauf', datum: '2026-03-02', stueck: 5, betrag: -500, wiederanlage: true })];
    if (mitAbrechnung) tr.push(T({ typ: 'dividende', datum: '2026-03-02', betrag: 500 }));
    const R = K.berechne(bestand(tr, [['2025-12-01', 100], ['2025-12-31', 100], ['2026-03-02', 100], ['2026-06-30', 100]]), '2026-06-30');
    const k = A.kennzahlen(R.depotTrades, R.reihe, R.verkaeufe, '2025-12-31', '2026-06-30');
    nah(R.gesamt.gesamtgewinn, 500); nah(k.gesamtertrag, 500); nah(k.dividenden, 500); nah(k.kursgewinn, 0); nah(k.einzahlungen, 0);
    nah(k.twror, 0.05); nah(R.monatsrenditen.jahre['2026'], 0.05);
  });
}

test('Ausgezahlte Dividende und Kursanstieg: Ertrag, TWROR und Dietz stimmen überein', () => {
  const tr = [T({ typ: 'kauf', datum: '2025-12-01', stueck: 100, betrag: -10000 }), T({ typ: 'dividende', datum: '2026-03-31', betrag: 200 })];
  const R = K.berechne(bestand(tr, [['2025-12-01', 100], ['2025-12-31', 100], ['2026-03-31', 100], ['2026-06-30', 110]]), '2026-06-30');
  const k = A.kennzahlen(R.depotTrades, R.reihe, R.verkaeufe, '2025-12-31', '2026-06-30');
  nah(k.gesamtertrag, 1200); nah(k.twror, 1.02 * 1.1 - 1); nah(R.monatsrenditen.jahre['2026'], 1.02 * 1.1 - 1);
});

test('Verkauf und Dividende: Gewinn und Freibetrag vor Steuer, Ertrag nach Steuer', () => {
  const tr = [T({ typ: 'kauf', datum: '2025-01-02', stueck: 100, betrag: -10000 }), T({ typ: 'verkauf', datum: '2026-06-01', stueck: 100, betrag: 19000, steuern: 1000 }),
    T({ typ: 'dividende', datum: '2026-03-01', isin: 'US0378331005', name: 'Apple Inc.', betrag: 73.63, steuern: 26.37 })];
  const { verkaeufe, positionen } = K.fifo(tr, { heute: '2026-12-21' });
  nah(verkaeufe[0].gewinn, 10000); nah(verkaeufe[0].steuern, 1000);
  nah(positionen.find((p) => p.isin === ISIN).gesamtgewinn, 9000);
  nah(A.freibetragGenutzt(tr, verkaeufe, null, 2026).D, 7000 + 100);
  const k = A.kennzahlen(tr.slice(0, 2), { [ISIN]: [['2025-01-02', 100], ['2025-12-31', 150], ['2026-06-01', 200]] }, verkaeufe, '2025-01-01', '2026-12-21');
  nah(k.gesamtertrag, 9000); nah(k.kursgewinn, 0);
});

test('Vorabpauschale: Depotwechsel ist kein neuer Kauf, Käufe zählen anteilig, Verkauftes nicht', () => {
  const reihe = { [ISIN]: [['2024-12-31', 100], ['2025-12-31', 120]] };
  const kauf = T({ typ: 'kauf', datum: '2024-01-02', stueck: 1000, betrag: -90000 });
  const vp = (tr) => A.vorabpauschale(tr, reihe, 2025, '2026-12-21');
  const voll = 1000 * 100 * 0.0253 * 0.7;
  nah(vp([kauf]).summe, voll);
  const wechsel = (aus, ein, ordner) => [kauf, T({ typ: 'auslieferung', datum: aus, stueck: 1000 }), T({ typ: 'einlieferung', datum: ein, stueck: 1000, ordner })];
  nah(vp(wechsel('2025-12-05', '2025-12-08', 'D')).summe, voll);
  const neu = vp(wechsel('2025-12-05', '2025-12-08', 'Neu')); nah(neu.summe, voll); assert.deepStrictEqual(neu.depots.map((d) => d.ordner), ['Neu']);
  nah(vp(wechsel('2025-12-30', '2026-01-03', 'Neu')).summe, voll); // über den Jahreswechsel unterwegs
  nah(vp([T({ typ: 'kauf', datum: '2025-10-15', stueck: 1000, betrag: -110000 })]).summe, voll * 3 / 12);
  nah(vp([kauf, T({ typ: 'verkauf', datum: '2025-07-01', stueck: 400, betrag: 44000 })]).summe, voll * 0.6);
  nah(vp([kauf, T({ typ: 'dividende', datum: '2025-06-01', betrag: 1000 })]).summe, voll - 1000);
});

test('FIFO nach Depotwechsel: ältester Kauf zuerst, auch bei gleichem Datum der Überträge', () => {
  for (const ein of ['2025-01-03', '2025-01-02', '2025-01-01']) {
    const tr = [T({ ordner: 'A', typ: 'kauf', datum: '2020-01-02', stueck: 10, betrag: -500 }), T({ ordner: 'B', typ: 'kauf', datum: '2024-01-02', stueck: 10, betrag: -900 }),
      T({ ordner: 'B', typ: 'einlieferung', datum: ein, stueck: 10 }), T({ ordner: 'A', typ: 'auslieferung', datum: '2025-01-02', stueck: 10 }),
      T({ ordner: 'B', typ: 'verkauf', datum: '2026-01-02', stueck: 10, betrag: 1000 })];
    const f = K.fifo(tr, { heute: '2026-12-21' });
    assert.deepStrictEqual(f.hinweise, []); nah(f.verkaeufe[0].gewinn, 500);
    nah(f.positionen.find((p) => p.ordner === 'B').einstand, 900);
  }
});

test('Aktiensplit: Verdacht erkannt, danach Bestand, Einstand und Rendite richtig', () => {
  const tr = [T({ typ: 'kauf', datum: '2025-01-02', stueck: 10, betrag: -1000, kurs: 100 }), T({ typ: 'kauf', datum: '2026-02-02', stueck: 10, betrag: -110, kurs: 11 })];
  const b = bestand(tr, [['2025-01-02', 100], ['2025-12-30', 100], ['2026-01-02', 10], ['2026-06-01', 11]]);
  const v = K.berechne(b, '2026-06-01').splitVerdacht;
  assert.deepStrictEqual(v.map((s) => [s.isin, s.datum, s.faktor]), [[ISIN, '2026-01-02', 10]]);
  b.manuell.splits = [{ isin: ISIN, datum: '2026-01-02', faktor: 10 }];
  const R = K.berechne(b, '2026-06-01');
  assert.deepStrictEqual(R.splitVerdacht, []);
  nah(R.gesamt.wert, 110 * 11); nah(R.gesamt.einstand, 1110); nah(R.reihe[ISIN][0][1], 10);
  assert.strictEqual(b.trades[0].stueck, 10); // gespeicherte Buchung unverändert
});

test('Import: gleiche Zahlungen im selben Auszug bleiben, doppelter Auszug nicht', () => {
  const b = K.neuerBestand(); b.konten = [{ ordner: 'G', typ: 'giro', name: 'G' }];
  const x = { datum: '2026-05-01', betrag: -2.5, art: 'Lastschrift', empfaenger: 'Parkautomat', text: 'Parkautomat' };
  const e = (hash) => ({ hash, pfad: '/' + hash, ordner: 'G', datei: hash, bank: 'ING', art: 'konto', buchungen: [x, { ...x }] });
  K.uebernehme(b, [e('a')]); K.uebernehme(b, [e('b')]);
  assert.strictEqual(b.buchungen.length, 2);
  assert.notStrictEqual(b.buchungen[0].id, b.buchungen[1].id);
});

test('Import: gleich große Käufe bleiben getrennt, Kopien und Kontoauszug zählen nicht doppelt', () => {
  const kauf = (datum, extra) => ({ typ: 'kauf', isin: ISIN, datum, stueck: 10, betrag: -1000, quelle: 'abrechnung', ...extra });
  const zahl = (...dateien) => { const b = K.neuerBestand(); const ber = K.uebernehme(b, dateien); return [b.trades.length, ber.moeglichDoppelt.length]; };
  assert.deepStrictEqual(zahl(datei('a', [kauf('2026-05-01')]), datei('b', [kauf('2026-05-04')])), [2, 0]);
  assert.deepStrictEqual(zahl(datei('a', [kauf('2026-05-01', { ref: '111' })]), datei('b', [kauf('2026-05-01', { ref: '222' })])), [2, 0]);
  assert.deepStrictEqual(zahl(datei('a', [kauf('2026-05-01', { ref: '111' })]), datei('b', [kauf('2026-05-01', { ref: '111' })])), [1, 0]);
  assert.deepStrictEqual(zahl(datei('a', [kauf('2026-05-01')]), datei('b', [kauf('2026-05-01')])), [1, 1]); // ohne Ordernummer: nur Hinweis
  const auszug = datei('k', [kauf('2026-05-03', { quelle: 'kontoauszug' }), kauf('2026-05-06', { quelle: 'kontoauszug' })]);
  assert.deepStrictEqual(zahl(auszug, datei('a', [kauf('2026-05-01')]), datei('b', [kauf('2026-05-04')])), [2, 0]);
  assert.deepStrictEqual(zahl(datei('a', [kauf('2026-05-01')]), datei('b', [kauf('2026-05-04')]), auszug), [2, 0]);
});

test('Neue Leser-Version: Dateien werden einmal neu ausgewertet, Eingaben bleiben', () => {
  const b = K.neuerBestand(); b.konten = [{ ordner: 'G', typ: 'giro', name: 'G' }];
  const x = { datum: '2026-05-01', betrag: -2.5, art: '', empfaenger: 'Park', text: 'Park' };
  const giro = { hash: 'g', pfad: '/g', ordner: 'G', datei: 'g', bank: 'ING', art: 'konto', buchungen: [x, { ...x }] };
  const ein = datei('e', [{ typ: 'einlieferung', isin: ISIN, datum: '2025-12-08', stueck: 5, betrag: 0, quelle: 'abrechnung' }]);
  K.uebernehme(b, [giro, ein]);
  b.buchungen.pop(); for (const d of Object.values(b.dateien)) delete d.leser; // Stand vor dem Update
  b.manuell.kategorie[b.buchungen[0].id] = 'Mobilität';
  b.trades[0].id = 'alt'; b.manuell.einstand.alt = 400;
  assert.deepStrictEqual(K.bekannteDateien(b), {});
  const ber = K.uebernehme(b, [giro, ein]);
  assert.deepStrictEqual([ber.neu.length, ber.neuGelesen.length, b.buchungen.length, b.trades.length], [0, 2, 2, 1]);
  assert.strictEqual(b.buchungen.filter((y) => b.manuell.kategorie[y.id]).length, 1);
  assert.deepStrictEqual(b.manuell.einstand, { [b.trades[0].id]: 400 });
  assert.deepStrictEqual(Object.keys(K.bekannteDateien(b)).sort(), ['/e', '/g']);
  assert.strictEqual(K.uebernehme(b, [giro, ein]).duplikate.length, 2);
});

test('Ordnernummer wird gelesen, Teilfreistellung nur für Fonds', () => {
  const r = analysiere([['ING-DiBa AG', 'Wertpapierabrechnung Kauf', 'Ordernummer 12345678', `ISIN (WKN)   ${ISIN} (A0RPWH)`, 'Nominale Stück   10', 'Kurs   EUR 98,50', 'Ausführungstag / -zeit   05.11.2026 um 09:04:11 Uhr', 'Endbetrag zu Ihren Lasten   EUR 985,00']], 'k.pdf');
  assert.strictEqual(r.trades[0].ref, '12345678');
  assert.strictEqual(A.tfStandard(ISIN, 'iShares Core MSCI World ETF'), 0.3);
  assert.strictEqual(A.tfStandard('US0378331005', 'Apple Inc.'), 0);
});

test('Automatische Sicherung: eine Datei pro Tag, alte weg, fremde Dateien bleiben', () => {
  const S = require('../src/sicherung');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fa-'));
  try {
    fs.writeFileSync(path.join(dir, 'Finanzanalyse-Sicherung-2020-01-01.json'), 'von Hand');
    for (let i = 1; i <= 12; i++) S.schreibe(dir, 'x' + i, `2026-01-${String(i).padStart(2, '0')}`);
    S.schreibe(dir, 'neu', '2026-01-12');
    assert.strictEqual(S.vorhandene(dir).length, S.BEHALTEN);
    assert.strictEqual(fs.readdirSync(dir).length, S.BEHALTEN + 1);
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, S.vorhandene(dir).pop()), 'utf8')).daten, 'neu');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Altersvorsorgedepot: am Ordnernamen erkannt, zählt zum Depot', () => {
  const b = K.neuerBestand();
  const kauf = (o) => ({ ...datei(o, [T({ ordner: o, typ: 'kauf', datum: '2027-01-04', stueck: 10, betrag: -1000 })]), ordner: o, bank: 'Scalable Capital' });
  K.uebernehme(b, [kauf('Scalable AVD'), kauf('Altersvorsorgedepot'), kauf('Scalable')]);
  assert.deepStrictEqual(['Scalable AVD', 'Altersvorsorgedepot', 'Scalable'].map((o) => K.istAvd(b, o)), [true, true, false]);
  const R = K.berechne(b, '2027-01-31');
  assert.strictEqual(R.depotTrades.length, 3); nah(R.gesamt.einstand, 3000);
});

test('Vorabpauschale: Zukäufe im Jahr zählen nach Kaufmonat und sind einzeln ausgewiesen', () => {
  const monat = (m) => `2026-${String(m).padStart(2, '0')}-05`;
  const tr = [T({ typ: 'kauf', datum: '2025-06-02', stueck: 100, betrag: -9000 }), ...Array.from({ length: 12 }, (_, i) => T({ typ: 'kauf', datum: monat(i + 1), stueck: 10, betrag: -1000 }))];
  const p = A.vorabpauschale(tr, { [ISIN]: [['2025-12-31', 100], ['2026-12-23', 112]] }, 2026, '2026-12-27').depots[0].posten[0];
  nah(p.anfang, 100); assert.strictEqual(p.zukaeufe.length, 12);
  assert.deepStrictEqual([p.zukaeufe[0], p.zukaeufe[11]].map((z) => [z.monat, z.stueck, z.zwoelftel]), [[1, 10, 12], [12, 10, 1]]);
  nah(p.anteile, 100 + 65); nah(p.vp, 165 * 100 * 0.032 * 0.7);
});

test('Prognose der Vorabpauschale: Sparplan zählt ab dem Kaufmonat', () => {
  const tr = [T({ typ: 'kauf', datum: '2026-01-05', stueck: 100, betrag: -10000 })];
  const r = A.vpPrognose(tr, { [ISIN]: [['2026-12-23', 100]] }, 2027, '2026-12-27', { basiszins: 0.03, wachstum: 0.05, sparrate: { ['D|' + ISIN]: 1000 } });
  const p = r.depots[0].posten[0];
  const soll = Array.from({ length: 12 }, (_, m) => 1000 / (100 * (1 + 0.05 * m / 12)) * (12 - m) / 12).reduce((a, b) => a + b, 0);
  nah(p.sparAnteile, soll); nah(p.vp, (100 + soll) * 100 * 0.03 * 0.7);
});

test('Kinder-Depot auf eigenen Namen zählt zur eigenen Steuer, aber nicht zum Vermögen', () => {
  const K2 = 'IE00BK5BQT80'; const K3 = 'IE00BKM4GZ66';
  const kauf = (ordner, isin, stueck) => ({ ordner, isin, name: 'MSCI World ETF', typ: 'kauf', datum: '2025-01-10', stueck, betrag: -stueck * 100, gebuehren: 0, steuern: 0, quelle: 'abrechnung' });
  const b = K.neuerBestand();
  b.konten = [{ ordner: 'D', typ: 'depot', name: 'D', gruppe: 'D' }, { ordner: 'Kids', typ: 'kinder', name: 'Kids' }];
  b.kinder = [{ name: 'Kind A', ordner: 'Kids', isin: K2, steuerMir: true }, { name: 'Kind B', ordner: 'Kids', isin: K3 }];
  b.trades = [kauf('D', ISIN, 10), kauf('Kids', K2, 5), { ...kauf('Kids', K2, 2), typ: 'verkauf', datum: '2026-03-01', betrag: 300 }, kauf('Kids', K3, 7)];
  const r = K.berechne(b, '2026-12-27');
  assert.deepStrictEqual(r.steuerTrades.map((t) => t.isin), [ISIN, K2, K2]);
  assert.deepStrictEqual(r.steuerPositionen.map((p) => [p.isin, p.stueck]).sort(), [[ISIN, 10], [K2, 3]].sort());
  nah(r.steuerVerkaeufe[0].gewinn, 100);
  assert.deepStrictEqual(r.positionen.map((p) => p.isin), [ISIN]); // Vermögen unverändert
  assert.strictEqual(r.verkaeufe.length, 0);
  b.kinder[0].steuerMir = false;
  assert.deepStrictEqual(K.berechne(b, '2026-12-27').steuerTrades.map((t) => t.isin), [ISIN]);
});

test('ETF ohne „ETF“ im Namen (Trade Republic) bekommt eine Vorabpauschale, Übriges wird mit Grund genannt', () => {
  assert.strictEqual(A.assetklasse('IE00BK5BQT80', 'FTSE All-World USD (Acc)'), 'ETF');
  assert.strictEqual(A.assetklasse('IE0001UQQ933', ''), 'ETF');
  assert.strictEqual(A.assetklasse('IE00B4BNMY34', 'Accenture PLC'), 'Aktien');
  const kauf = (isin, name) => T({ ordner: 'TR', isin, name, typ: 'kauf', datum: '2025-01-10', stueck: 10, betrag: -1000 });
  const reihe = { IE0001UQQ933: [['2025-12-31', 100], ['2026-12-23', 112]], US0378331005: [['2025-12-31', 100], ['2026-12-23', 112]] };
  const v = A.vorabpauschale([kauf('IE0001UQQ933', 'Gerd Kommer Multifactor Equity'), kauf('US0378331005', 'Apple')], reihe, 2026, '2026-12-27');
  nah(v.summe, 10 * 100 * 0.032 * 0.7);
  assert.deepStrictEqual(v.ohne.map((x) => [x.isin, x.grund]), [['US0378331005', 'kein Fonds (Aktien)']]);
});

test('Kinder-Depot: Inhaber des Ordners belegt die steuerliche Zuordnung vor, der Haken geht vor', () => {
  const K2 = 'IE00BK5BQT80';
  const kauf = (ordner, isin) => ({ ordner, isin, name: 'MSCI World ETF', typ: 'kauf', datum: '2025-01-10', stueck: 5, betrag: -500, gebuehren: 0, steuern: 0, quelle: 'abrechnung' });
  const b = K.neuerBestand();
  b.konten = [{ ordner: 'TR', typ: 'depot', name: 'TR', inhaber: 'Elternteil' }, { ordner: 'Eigen', typ: 'depot', name: 'Eigen', inhaber: 'Kind B' }];
  b.kinder = [{ name: 'Kind A', ordner: 'TR', isin: K2 }, { name: 'Kind B', ordner: 'Eigen', isin: '' }];
  b.trades = [kauf('TR', K2), kauf('Eigen', ISIN)];
  const zu = () => K.berechne(b, '2026-12-27').kinder.map((k) => k.steuerMir);
  assert.deepStrictEqual(zu(), [true, false]);
  b.kinder[0].steuerMir = false; b.kinder[1].steuerMir = true;
  assert.deepStrictEqual(zu(), [false, true]);
  b.konten = []; delete b.kinder[0].steuerMir;
  assert.strictEqual(zu()[0], false); // kein Inhaber eingetragen: wie bisher
});

test('Vergleichswert: nur der gewählte wird geholt, und er beginnt beim ersten bekannten Kurs', () => {
  const b = K.neuerBestand(); b.trades = [T({ typ: 'kauf', datum: '2024-02-01', stueck: 1, betrag: -100 })];
  const sp = 'IE00B5BMR087';
  assert.ok(!K.kursAuftraege(b, '2026-12-27').some((a) => a.isin === sp));
  b.einst.vergleich = sp;
  assert.deepStrictEqual(K.kursAuftraege(b, '2026-12-27').find((a) => a.isin === sp), { isin: sp, von: '2024-02-01' });
  b.online = { [sp]: { punkte: [['2026-12-20', 500]], stand: '2026-12-20T10:00:00Z' } };
  assert.strictEqual(K.kursAuftraege(b, '2026-12-27').find((a) => a.isin === sp).von, '2026-12-13');
  const kurve = [['2026-01-01', 1000], ['2026-06-01', 1200], ['2026-12-01', 1300]].map(([datum, y]) => ({ datum, y }));
  assert.deepStrictEqual(A.vergleichsLinie({ X: [['2026-06-01', 50], ['2026-12-01', 60]] }, 'X', kurve), [{ datum: '2026-06-01', y: 1200 }, { datum: '2026-12-01', y: 1440 }]);
  assert.deepStrictEqual(A.vergleichsLinie({}, 'X', kurve), []);
});

test('Alte Kurse aus CSV: deutsches und englisches Format, danach holt EODHD nur neue Tage', () => {
  assert.deepStrictEqual(K.kurseAusCsv('Datum;Eröffnung;Hoch;Tief;Schluss;Volumen\n03.01.2022;1.000,1;1;1;1.080,50;5\n04.01.2022;1;1;1;1.081,00;5'), [['2022-01-03', 1080.5], ['2022-01-04', 1081]]);
  assert.deepStrictEqual(K.kurseAusCsv('Date,Open,High,Low,Close,Volume\r\n2022-01-04,1,1,1,80.123,9\r\n2022-01-03,1,1,1,80.5,9\r\n'), [['2022-01-03', 80.5], ['2022-01-04', 80.123]]);
  assert.deepStrictEqual(K.kurseAusCsv('"Datum","Zuletzt","Eröffn."\n"03.01.2022","80,50","79,00"'), [['2022-01-03', 80.5]]);
  assert.throws(() => K.kurseAusCsv('a;b\n1;2'), /Spalten/);
  const sp = 'IE00B5BMR087'; const b = K.neuerBestand(); b.einst.vergleich = sp; b.trades = [T({ typ: 'kauf', datum: '2021-02-01', stueck: 1, betrag: -100 })];
  b.online = { [sp]: { quelle: 'Xetra', punkte: [['2026-01-05', 100], ['2026-12-23', 120]] } };
  const e = K.importiereKurse(b, sp, [['2022-01-03', 60], ['2026-01-05', 100.4]]);
  assert.strictEqual(e.neu, 1); assert.deepStrictEqual(b.online[sp].punkte[1], ['2026-01-05', 100]); // vorhandener Tag bleibt
  assert.strictEqual(K.kursAuftraege(b, '2026-12-27').find((a) => a.isin === sp).von, '2026-12-16');
  assert.throws(() => K.importiereKurse(b, sp, [['2022-01-04', 70], ['2026-01-05', 117]]), /passen nicht/); // US-Dollar
  assert.strictEqual(b.online[sp].punkte.length, 3);
});
