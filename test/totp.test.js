const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/totp');

test('TOTP: RFC-6238-Testwerte (SHA1), Base32, Fenster, Wiederverwendung', () => {
  const k = Buffer.from('12345678901234567890');
  // RFC 6238 Anhang B, 8 Stellen → letzte 6
  assert.strictEqual(T.code(k, T.zaehlerJetzt(59 * 1000), 8), '94287082');
  assert.strictEqual(T.code(k, T.zaehlerJetzt(1111111109 * 1000), 8), '07081804');
  assert.strictEqual(T.code(k, T.zaehlerJetzt(1234567890 * 1000), 8), '89005924');
  assert.strictEqual(T.base32(Buffer.from('foobar')), 'MZXW6YTBOI');
  assert.deepStrictEqual(T.unbase32('MZXW 6YTB OI'), Buffer.from('foobar'));
  const jetzt = 1234567890 * 1000; const z = T.zaehlerJetzt(jetzt);
  assert.strictEqual(T.pruefe(k, T.code(k, z), { jetzt }), z);
  assert.strictEqual(T.pruefe(k, T.code(k, z - 1), { jetzt }), z - 1);
  assert.strictEqual(T.pruefe(k, T.code(k, z - 2), { jetzt }), null);
  assert.strictEqual(T.pruefe(k, T.code(k, z), { jetzt, zuletzt: z }), null);
  assert.strictEqual(T.pruefe(k, 'abc', { jetzt }), null);
  assert.match(T.uri(k), /^otpauth:\/\/totp\/Finanzanalyse:Finanzanalyse\?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&/);
});
