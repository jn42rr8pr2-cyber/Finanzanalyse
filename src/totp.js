// Einmal-Codes nach RFC 6238 (TOTP, HMAC-SHA1, 30 s, 6 Stellen), kompatibel mit Google Authenticator.
const crypto = require('crypto');
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32(buf) {
  let bits = 0; let wert = 0; let out = '';
  for (const b of buf) { wert = (wert << 8) | b; bits += 8; while (bits >= 5) { out += ALPHABET[(wert >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += ALPHABET[(wert << (5 - bits)) & 31];
  return out;
}
function unbase32(s) {
  const t = String(s).toUpperCase().replace(/[\s=]/g, '');
  let bits = 0; let wert = 0; const out = [];
  for (const c of t) { const i = ALPHABET.indexOf(c); if (i < 0) throw new Error('Ungültiger Schlüssel'); wert = (wert << 5) | i; bits += 5; if (bits >= 8) { out.push((wert >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
function code(geheim, zaehler, stellen = 6) {
  const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(zaehler));
  const h = crypto.createHmac('sha1', geheim).update(c).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** stellen).padStart(stellen, '0');
}
const zaehlerJetzt = (ms = Date.now()) => Math.floor(ms / 1000 / 30);
// Prüft einen Code mit ±1 Zeitfenster. Gibt den Zähler zurück (für Schutz gegen Wiederverwendung) oder null.
function pruefe(geheim, eingabe, { jetzt = Date.now(), fenster = 1, zuletzt = -1 } = {}) {
  const e = String(eingabe || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(e)) return null;
  const z0 = zaehlerJetzt(jetzt);
  for (let d = -fenster; d <= fenster; d++) {
    const z = z0 + d;
    if (z <= zuletzt) continue;
    if (crypto.timingSafeEqual(Buffer.from(code(geheim, z)), Buffer.from(e))) return z;
  }
  return null;
}
function neuesGeheimnis() { return crypto.randomBytes(20); }
function uri(geheim, konto = 'Finanzanalyse', aussteller = 'Finanzanalyse') {
  return `otpauth://totp/${encodeURIComponent(aussteller)}:${encodeURIComponent(konto)}?secret=${base32(geheim)}&issuer=${encodeURIComponent(aussteller)}&algorithm=SHA1&digits=6&period=30`;
}
module.exports = { base32, unbase32, code, pruefe, neuesGeheimnis, uri, zaehlerJetzt };
