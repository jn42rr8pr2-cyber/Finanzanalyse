// Verschlüsselter Export für die iPhone-Web-App.
// AES-256-GCM, Schlüssel aus dem Passwort per PBKDF2-SHA-256 (600.000 Runden), Inhalt gzip-komprimiert.
// Läuft im Browser (Electron-Fenster, Safari) und in Node ≥ 18.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Tresor = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const RUNDEN = 600000;
  const sub = () => globalThis.crypto.subtle;
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  async function strom(bytes, art, wie) {
    const S = art === 'zu' ? CompressionStream : DecompressionStream;
    const r = new Blob([bytes]).stream().pipeThrough(new S(wie));
    return new Uint8Array(await new Response(r).arrayBuffer());
  }
  const MIN_LAENGE = 12; // Passphrase: gegen Offline-Raten zählt vor allem die Länge
  const RUNDEN_MIN = 100000; const RUNDEN_MAX = 2000000; // Kopfdaten stammen aus der Datei: Grenzen gegen Blockade
  async function schluessel(pw, salt, runden) {
    if (!(runden >= RUNDEN_MIN && runden <= RUNDEN_MAX)) throw new Error('Ungültige Export-Datei.');
    const k = await sub().importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return sub().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: runden }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  const aad = (h) => new TextEncoder().encode(JSON.stringify([h.art, h.version, h.erstellt, h.kdf, h.runden, h.gzip, h.salt, h.iv]));
  async function verschluessele(obj, pw) {
    if (!pw || pw.length < MIN_LAENGE) throw new Error(`Das Passwort braucht mindestens ${MIN_LAENGE} Zeichen.`);
    pw = pw.normalize('NFC'); // gleiche Bytes auf Windows, Mac und iPhone
    let roh = new TextEncoder().encode(JSON.stringify(obj));
    const gz = typeof CompressionStream !== 'undefined';
    if (gz) roh = await strom(roh, 'zu', 'gzip');
    const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const k = await schluessel(pw, salt, RUNDEN);
    const kopf = { art: 'finanzanalyse-export', version: 2, erstellt: new Date().toISOString(), kdf: 'PBKDF2-SHA256', runden: RUNDEN, gzip: gz, salt: b64(salt), iv: b64(iv) };
    // Version 2: Kopfdaten sind mit authentifiziert (AES-GCM additionalData)
    const ct = new Uint8Array(await sub().encrypt({ name: 'AES-GCM', iv, additionalData: aad(kopf) }, k, roh));
    return JSON.stringify({ ...kopf, daten: b64(ct) });
  }

  async function entschluessele(text, pw) {
    let h;
    try { h = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { throw new Error('Keine Export-Datei der Finanzanalyse.'); }
    if (!h || h.art !== 'finanzanalyse-export') throw new Error('Keine Export-Datei der Finanzanalyse.');
    const opt = { name: 'AES-GCM', iv: unb64(h.iv) };
    if (h.version >= 2) opt.additionalData = aad(h);
    let roh = null;
    // erst NFC (so wird seit Version 2 verschlüsselt), dann das Passwort wie eingegeben
    for (const p of [...new Set([String(pw).normalize('NFC'), String(pw)])]) {
      const k = await schluessel(p, unb64(h.salt), h.runden || RUNDEN);
      try { roh = new Uint8Array(await sub().decrypt(opt, k, unb64(h.daten))); break; } catch (e) { /* nächster Versuch */ }
    }
    if (!roh) throw new Error('Falsches Passwort oder beschädigte Datei.');
    if (h.gzip) roh = await strom(roh, 'auf', 'gzip');
    return { daten: JSON.parse(new TextDecoder().decode(roh)), erstellt: h.erstellt };
  }

  // Was in den Export kommt: Bestand ohne Importverwaltung und ohne Zugangsschlüssel
  function exportInhalt(B) {
    const d = { ...B, bekannt: {}, protokoll: [] };
    d.einst = { ...(B.einst || {}), eodhdKey: '', online: false }; delete d.einst.scalable;
    return d;
  }

  return { verschluessele, entschluessele, exportInhalt, RUNDEN, MIN_LAENGE };
});
