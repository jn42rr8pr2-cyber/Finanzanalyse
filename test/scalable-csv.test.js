const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/parser');
const K = require('../src/kern');

const CSV = `ID;Data;Tipo;Stato;Descrizione;Valuta;Importo;Quantità;ISIN;Sottotipo;Lato
a1;2026-02-02T10:00:00.000Z;SECURITY_TRANSACTION;SETTLED;Test ETF;EUR;-100;4,123456;IE00B4L5Y983;SAVINGS_PLAN;BUY
a2;2025-12-06T00:00:00.000Z;NON_TRADE_SECURITY_TRANSACTION;SETTLED;Test ETF;EUR;250;10;IE00B4L5Y983;TRANSFER_IN;
a3;2025-12-05T00:00:00.000Z;NON_TRADE_SECURITY_TRANSACTION;SETTLED;Test ETF;EUR;-240;10;IE00B4L5Y983;TRANSFER_OUT;
a4;2025-03-01T00:00:00.000Z;SECURITY_TRANSACTION;SETTLED;Test ETF;EUR;-200;10;IE00B4L5Y983;SINGLE;BUY
a5;2025-03-02T00:00:00.000Z;SECURITY_TRANSACTION;CANCELLED;Test ETF;EUR;0;1;IE00B4L5Y983;SINGLE;SELL
a6;2025-03-03T00:00:00.000Z;CASH_TRANSACTION;SETTLED;;EUR;0,5;;;INTEREST;`;

test('Scalable-CSV: Käufe, Sparplan, interner Depotwechsel, Status', () => {
  const r = P.analysiereCsv(CSV, 'scalable_transactions.csv');
  assert.strictEqual(r.bank, 'Scalable Capital');
  assert.strictEqual(r.trades.length, 4);
  const sp = r.trades.find((t) => t.sparplan);
  assert.strictEqual(sp.stueck, 4.123456);
  assert.strictEqual(sp.betrag, -100);
  assert.ok(r.trades.filter((t) => /lieferung/.test(t.typ)).every((t) => t.intern && t.betrag === 0));
});

test('Scalable-CSV + Kontoauszug: keine Doppelten, Betrag mit Gebühr, Einstand über den Wechsel', () => {
  const B = K.neuerBestand();
  const ka = { hash: 'k1', pfad: '/x/k.pdf', ordner: 'Scalable', datei: 'k.pdf', bank: 'Scalable Capital', art: 'konto', buchungen: [], positionen: [],
    trades: [{ datum: '2025-03-03', typ: 'kauf', isin: 'IE00B4L5Y983', name: 'Test ETF', stueck: 10, betrag: -200.99, quelle: 'kontoauszug', stueckGenau: true }] };
  const csv = { hash: 'c1', pfad: '/x/s.csv', ordner: 'Scalable', datei: 's.csv', ...P.analysiereCsv(CSV, 's.csv') };
  K.uebernehme(B, [ka, csv]);
  const kaeufe = B.trades.filter((t) => t.typ === 'kauf');
  assert.strictEqual(kaeufe.length, 2);
  assert.strictEqual(kaeufe.find((t) => t.datum === '2025-03-03').betrag, -200.99);
  const R = K.berechne(B, '2026-03-01');
  const pos = R.positionen.find((p) => p.isin === 'IE00B4L5Y983');
  assert.ok(Math.abs(pos.stueck - 14.123456) < 1e-6);
  assert.ok(Math.abs(pos.einstand - 300.99) < 0.01);
});
