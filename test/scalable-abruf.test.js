const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const P = require('../src/parser');
const K = require('../src/kern');
const S = require('../src/scalable');

const I = 'IE00B4L5Y983';
const kauf = (id, tag, stueck, betrag, mehr = {}) => ({ id, type: 'SECURITY_TRANSACTION', status: 'SETTLED', is_cancellation: false, currency: 'EUR', last_event_datetime: tag + 'T10:00:00Z', description: 'Welt ETF', isin: I, security_transaction_type: 'SAVINGS_PLAN', quantity: String(stueck), amount: String(betrag), side: 'BUY', ...mehr });
const halten = (stueck) => [{ isin: I, name: 'Welt ETF', quantity: String(stueck), valuation: String(stueck * 100), valuation_currency: 'EUR' }];
const abruf = (buchungen, stueck) => P.scalableAbruf({ buchungen, bestand: halten(stueck) }, '2026-06-30');
const nimm = (B, erg, tag = '2026-06-30') => K.uebernehme(B, [K.abrufErgebnis(B, 'SC', erg, tag)]);
const pdf = (hash, datum, stueck, betrag) => ({ hash, pfad: '/x/' + hash, ordner: 'SC', datei: hash + '.pdf', bank: 'Scalable Capital', art: 'wertpapier', buchungen: [], positionen: [], trades: [{ datum, typ: 'kauf', isin: I, name: 'Welt ETF', stueck, betrag, kurs: 100, quelle: 'abrechnung', gebuehren: 0.99, steuern: 0 }] });

test('Abruf: Kauf, Verkauf, Ausschüttung; Storno, offene und fremde Buchungen bleiben draußen', () => {
  const r = abruf([
    kauf('1', '2026-01-05', 2, '200.00'), kauf('2', '2026-02-05', 1, '-110.00', { side: 'SELL', security_transaction_type: 'SINGLE' }),
    kauf('3', '2026-02-06', 1, '1', { status: 'CANCELLED' }), kauf('4', '2026-02-06', 1, '1', { is_cancellation: true }), kauf('5', '2026-02-07', 1, '90', { currency: 'USD' }),
    { id: '6', type: 'CASH_TRANSACTION', cash_transaction_type: 'DISTRIBUTION', status: 'SETTLED', currency: 'EUR', amount: '3.50', related_isin: I, last_event_datetime: '2026-03-31T22:30:00Z' },
    { id: '7', type: 'CASH_TRANSACTION', cash_transaction_type: 'DEPOSIT', status: 'SETTLED', currency: 'EUR', amount: '500', last_event_datetime: '2026-03-01T09:00:00Z' },
  ], 1);
  assert.deepStrictEqual(r.trades.map((t) => [t.typ, t.datum, t.stueck, t.betrag]), [['kauf', '2026-01-05', 2, -200], ['verkauf', '2026-02-05', 1, 110], ['dividende', '2026-04-01', null, 3.5]]);
  assert.match(r.hinweise.join(' '), /USD/);
  assert.strictEqual(r.positionen[0].stueck, 1);
});

test('Abruf ersetzt den vorigen und zählt PDF-Käufe nicht doppelt', () => {
  const B = K.neuerBestand(); B.konten = [{ ordner: 'SC', name: 'Scalable', typ: 'depot' }];
  K.uebernehme(B, [pdf('p1', '2026-01-02', 2, -200.99)]);
  const eins = [kauf('1', '2026-01-06', 2, '200'), kauf('2', '2026-02-05', 1, '100')];
  nimm(B, abruf(eins, 3)); nimm(B, abruf(eins, 3));
  assert.strictEqual(B.trades.length, 2);
  // PDF kommt erst nach dem Abruf: ersetzt ihn samt Gebühr und überlebt den nächsten Abruf
  K.uebernehme(B, [pdf('p2', '2026-02-03', 1, -100.99)]);
  assert.strictEqual(B.trades.length, 2);
  nimm(B, abruf([...eins, kauf('3', '2026-03-05', 1, '100'), kauf('4', '2026-03-05', 1, '100')], 5));
  assert.strictEqual(B.trades.length, 4);
  assert.strictEqual(B.trades.filter((t) => t.gebuehren === 0.99).length, 2);
  assert.ok(K.berechne(B).abgleich.every((a) => a.ok));
  // Deutlich weniger Buchungen als zuvor: nichts anfassen
  assert.throws(() => nimm(B, abruf([kauf('1', '2026-01-06', 2, '200')], 2)), /nichts übernommen/);
});

test('Import-Datum je Depot: neue Dateien und Abruf zählen, erneutes Auswerten nicht', () => {
  const B = K.neuerBestand(); B.konten = [{ ordner: 'SC', name: 'Scalable', typ: 'depot' }, { ordner: 'X', name: 'X', typ: 'aus' }];
  K.uebernehme(B, [pdf('p1', '2026-01-02', 2, -200.99), { ...pdf('p9', '2026-01-02', 2, -200.99), ordner: 'X' }]);
  B.dateien.p1.importiert = '2026-02-01'; B.dateien.p1.leser = 1;
  K.uebernehme(B, [pdf('p1', '2026-01-02', 2, -200.99)]);
  let s = K.importStand(B);
  assert.deepStrictEqual(s.map((o) => [o.name, o.importiert, o.bis, o.abruf]), [['Scalable', '2026-02-01', '2026-01-02', null]]);
  nimm(B, abruf([kauf('1', '2026-01-06', 2, '200')], 2));
  s = K.importStand(B);
  assert.deepStrictEqual([s[0].importiert, s[0].bis, s[0].abruf], ['2026-06-30', '2026-06-30', '2026-06-30']);
  K.abrufEntfernen(B, 'SC');
  assert.strictEqual(K.importStand(B)[0].importiert, '2026-02-01');
  assert.strictEqual(B.trades.filter((t) => t.ordner === 'SC').length, 1);
});

test('Abruf läuft über alle Seiten und nur mit Lese-Anmeldung', async () => {
  const ruf = (lesen) => async (a) => {
    if (a[0] === 'whoami') return { session: { local_read_only: lesen } };
    if (a[1] === 'holdings') return { items: halten(2) };
    return a.includes('--cursor=-x') ? { cursor: null, items: [kauf('2', '2026-02-05', 1, '100')] } : { cursor: '-x', items: [kauf('1', '2026-01-05', 1, '100')] };
  };
  assert.strictEqual((await S.depotDaten(ruf(true), 'abc-1')).buchungen.length, 2);
  await assert.rejects(S.depotDaten(ruf(false), 'abc-1'), /nur lesen/);
  await assert.rejects(S.depotDaten(ruf(true), '--json'), /Ungültige/);
});

test('Anmeldung öffnet nur Adressen von Scalable', () => {
  const t = (u) => S.anmeldeDaten(`Open this URL:\n${u}\n\nVerify the code ABCD-EFGH in your browser.\n`);
  assert.deepStrictEqual(t('https://secure.scalable.capital/activate?user_code=ABCD-EFGH'), { url: 'https://secure.scalable.capital/activate?user_code=ABCD-EFGH', code: 'ABCD-EFGH' });
  for (const u of ['http://secure.scalable.capital/', 'https://scalable.capital.example.com/', 'https://x@evil.example/', 'file:///x']) assert.strictEqual(t(u).url, null);
});

test('Nur das echte Zusatzprogramm, nie die Windows-Dienststeuerung sc.exe', () => {
  assert.ok(!S.nameOk('sc.exe', 'win32')); assert.ok(S.nameOk('scalable-cli.exe', 'win32')); assert.ok(S.nameOk('/opt/homebrew/bin/sc', 'darwin'));
});

test('Fehler des Zusatzprogramms kommen verständlich an', { skip: process.platform === 'win32' }, async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-')); const p = path.join(d, 'sc');
  fs.writeFileSync(p, '#!/bin/sh\nif [ "$1" = whoami ]; then echo \'{"ok":true,"command":"whoami","data":{"session":{"local_read_only":true}}}\'; else echo \'{"ok":false,"command":"x","error":{"code":"no_session","message":"m"}}\'; exit 20; fi\n', { mode: 0o755 });
  assert.strictEqual((await S.rufe(p, ['whoami'])).session.local_read_only, true);
  await assert.rejects(S.rufe(p, ['broker', 'portfolios']), /neu anmelden/);
  fs.rmSync(d, { recursive: true });
});
