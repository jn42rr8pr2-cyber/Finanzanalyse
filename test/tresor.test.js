const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/tresor');

test('Export: verschlüsseln, entschlüsseln, falsches Passwort, ohne Schlüssel', async () => {
  const B = { trades: [{ isin: 'X', stueck: 1 }], bekannt: { a: 1 }, einst: { eodhdKey: 'geheim', online: true } };
  const text = await T.verschluessele(T.exportInhalt(B), 'langespasswort');
  assert.ok(!text.includes('geheim') && !text.includes('"trades"'));
  const r = await T.entschluessele(text, 'langespasswort');
  assert.deepStrictEqual(r.daten.trades, B.trades);
  assert.strictEqual(r.daten.einst.eodhdKey, '');
  assert.deepStrictEqual(r.daten.bekannt, {});
  await assert.rejects(T.entschluessele(text, 'falschespasswort'), /Falsches Passwort/);
  await assert.rejects(T.verschluessele({}, 'kurz'), /8 Zeichen/);
});
