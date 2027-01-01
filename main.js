// Finanzanalyse – Hauptprozess (Electron). Alle Daten bleiben lokal.
const { app, BrowserWindow, ipcMain, dialog, shell, session, safeStorage, systemPreferences, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { pdfZeilen } = require('./src/pdftext');
const { analysiere } = require('./src/parser');
const H = require('./src/holdings');
// Alle Blätter einer Excel-Datei; das Blatt mit den Positionen zuerst
function xlsxBlaetter(bytes) {
  const XLSX = require('xlsx');
  const wb = XLSX.read(bytes, { type: 'buffer' });
  const blaetter = wb.SheetNames.map((n) => ({ name: n, zeilen: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) }));
  const rang = (b) => (/position|holding|bestand|zusammensetzung|composition|constituent/i.test(b.name) ? 0 : 1);
  const titel = blaetter.length ? blaetter[0].zeilen.slice(0, 3).map((z) => z.filter(Boolean).join(' ')).join(' ') : '';
  return { titel, blaetter: [...blaetter].sort((a, b) => rang(a) - rang(b) || b.zeilen.length - a.zeilen.length) };
}
function holdingsAuswerten(f, bytes, datei) {
  const h = holdingsLesen(f, bytes, datei);
  // Ohne Länderspalte: reine US-Fonds erkennen
  if (h.positionen.every((p) => !p.land) && /\b(USA|S&P 500|US)\b/i.test(h.vorspann + ' ' + datei)) for (const p of h.positionen) p.land = 'USA';
  return h;
}
function holdingsLesen(f, bytes, datei) {
  if (/\.pdf$/i.test(f)) throw new Error('PDF wird nicht unterstützt. Bitte die Positionsliste als Excel oder CSV herunterladen (ein Verkaufsprospekt enthält keine Positionen).');
  if (/\.csv$/i.test(f)) return H.auswerten(H.csvZeilen(bytes.toString('utf8')), datei);
  const x = xlsxBlaetter(bytes); let fehler = null;
  for (const b of x.blaetter) {
    try { const h = H.auswerten(b.zeilen, datei); h.vorspann = (x.titel + ' \n ' + h.vorspann).slice(0, 400); return h; } catch (e) { fehler = fehler || e; }
  }
  throw fehler || new Error('Keine Tabelle gefunden');
}

const MAX_BYTES = 25e6; // Obergrenze je eingelesener Datei (PDF, CSV, Excel)
let win;
// Daten liegen verschlüsselt (Schlüssel im System-Schlüsselbund: Mac-Schlüsselbund bzw. Windows-Anmeldekonto).
// finanzdaten.json ist das alte, unverschlüsselte Format und wird beim ersten Speichern ersetzt.
const datenDatei = () => path.join(app.getPath('userData'), 'finanzdaten.json');
const datenDateiVerschl = () => path.join(app.getPath('userData'), 'finanzdaten.enc');
let ladenFehlgeschlagen = false;

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 1050, minHeight: 680,
    title: 'Finanzanalyse',
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}
app.setAboutPanelOptions({ copyright: 'Felix Bartels · erstellt mit Claude Opus 5.6' });
app.whenReady().then(() => {
  // Kein Netzwerkzugriff aus dem Fenster heraus
  // Fenster: nur lokale Dateien (file:, data:, devtools), alles andere sperren; keine Berechtigungen
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|devtools|chrome-extension):/i.test(d.url) }));
  session.defaultSession.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  // Kurs-Sitzung: jede Anfrage (auch Weiterleitungen) nur zu den Kursdiensten
  const ks = session.fromPartition('kurse');
  ks.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !ERLAUBT.test(d.url) }));
  ks.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  createWindow();
  // Beim Sperren des Macs oder im Ruhezustand wieder sperren
  powerMonitor.on('lock-screen', sperren);
  powerMonitor.on('suspend', sperren);
  // Nach 15 Minuten ohne Eingabe am Rechner ebenfalls sperren
  setInterval(() => { if (entsperrt && powerMonitor.getSystemIdleTime() >= 15 * 60) sperren(); }, 60 * 1000);
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });

// ---------- Sicherheit ----------
// Nur die eigene Oberfläche (renderer/index.html im Hauptframe) darf den Hauptprozess aufrufen.
const vomFenster = (e) => {
  const f = e.senderFrame;
  return !!f && !f.parent && /^file:\/\/.*\/renderer\/index\.html$/.test(f.url.split(/[?#]/)[0]);
};
// Keine Navigation weg von der App, keine neuen Fenster.
app.on('web-contents-created', (_e, wc) => {
  wc.on('will-navigate', (ev, url) => { if (url !== wc.getURL()) ev.preventDefault(); });
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
});

// ---------- Touch ID (nur macOS) ----------
const sperrDatei = () => path.join(app.getPath('userData'), 'sperre.json');
const touchVerfuegbar = () => process.platform === 'darwin' && systemPreferences.canPromptTouchID();
const sperrLesen = () => { try { return JSON.parse(fs.readFileSync(sperrDatei(), 'utf8')); } catch { return {}; } };
const sperrSchreiben = (x) => fs.writeFileSync(sperrDatei(), JSON.stringify({ ...sperrLesen(), ...x }));
const touchAn = () => sperrLesen().touchId !== false;
const touchAktiv = () => touchVerfuegbar() && touchAn();
// App-Passwort (vor allem für Windows): nur ein scrypt-Hash wird gespeichert
const pwDaten = () => sperrLesen().passwort || null;
const pwHash = (pw, salt) => crypto.scryptSync(String(pw).normalize('NFC'), Buffer.from(salt, 'base64'), 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
const pwPruefen = (pw) => { const d = pwDaten(); if (!d) return true; const h = pwHash(pw, d.salt); return crypto.timingSafeEqual(h, Buffer.from(d.hash, 'base64')); };
const pwRegel = (pw) => typeof pw === 'string' && pw.length >= 9 && /[a-z]/.test(pw) && /[A-Z]/.test(pw) && /\d/.test(pw) && /[^A-Za-z0-9]/.test(pw);
// Google Authenticator (TOTP): Geheimnis per safeStorage verschlüsselt in sperre.json
const TOTP = require('./src/totp');
const totpAktiv = () => !!(sperrLesen().totp && sperrLesen().totp.geheim);
const totpGeheim = () => safeStorage.decryptString(Buffer.from(sperrLesen().totp.geheim, 'base64'));
let totpNeu = null; // beim Einrichten, bis der erste Code bestätigt ist
function totpPruefen(code) {
  const t = sperrLesen().totp;
  const z = TOTP.pruefe(Buffer.from(totpGeheim(), 'base64'), code, { zuletzt: t.zuletzt ?? -1 });
  if (z == null) return false;
  sperrSchreiben({ totp: { ...t, zuletzt: z } }); // derselbe Code gilt nur einmal
  return true;
}
const sperreAktiv = () => touchAktiv() || !!pwDaten() || totpAktiv();
let entsperrt = false;
const OHNE_SPERRE = new Set(['entsperren', 'sperre-status']);
function sperren() { if (!sperreAktiv()) return; entsperrt = false; if (win && !win.isDestroyed()) win.reload(); }

const handle = (name, fn) => ipcMain.handle(name, async (e, ...args) => {
  if (!vomFenster(e)) return { ok: false, error: 'Nicht erlaubt' };
  if (!entsperrt && !OHNE_SPERRE.has(name)) return { ok: false, error: 'Gesperrt' };
  try { return { ok: true, data: await fn(...args) }; }
  catch (err) { return { ok: false, error: err.message || String(err) }; }
});

handle('sperre-status', async () => ({ verfuegbar: touchVerfuegbar(), an: touchAn(), touch: touchAktiv(), passwort: !!pwDaten(), totp: totpAktiv(), plattform: process.platform, entsperrt }));
handle('entsperren', async (pw, code) => {
  if (entsperrt) return true;
  // Fehlversuche überleben einen Neustart (in sperre.json): ab dem 3. Versuch wachsende Wartezeit
  const f = sperrLesen().fehl || { n: 0, bis: 0 };
  if (Date.now() < f.bis) throw new Error(`Zu viele Fehlversuche. Bitte ${Math.ceil((f.bis - Date.now()) / 1000)} Sekunden warten.`);
  const fehler = (text) => { const n = f.n + 1; sperrSchreiben({ fehl: { n, bis: n >= 3 ? Date.now() + Math.min(5 * 60000, 1000 * 2 ** (n - 2)) : 0 } }); throw new Error(text); };
  if (touchAktiv()) await systemPreferences.promptTouchID('die Finanzdaten zu öffnen');
  else if (pwDaten() && !pwPruefen(pw || '')) fehler('Falsches Passwort');
  if (totpAktiv() && !totpPruefen(code)) fehler('Falscher oder schon benutzter Code');
  sperrSchreiben({ fehl: { n: 0, bis: 0 } });
  entsperrt = true;
  return true;
});
handle('totp-start', async () => {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Die Verschlüsselung des Betriebssystems ist nicht verfügbar.');
  totpNeu = TOTP.neuesGeheimnis();
  const uri = TOTP.uri(totpNeu, 'Finanzanalyse');
  return { uri, schluessel: TOTP.base32(totpNeu).replace(/(.{4})/g, '$1 ').trim(), qr: await require('qrcode').toDataURL(uri, { margin: 1, width: 220 }) };
});
handle('totp-bestaetigen', async (code) => {
  if (!totpNeu) throw new Error('Bitte die Einrichtung neu starten.');
  const z = TOTP.pruefe(totpNeu, code);
  if (z == null) throw new Error('Der Code stimmt nicht. Uhrzeit am Handy prüfen und neuen Code eingeben.');
  sperrSchreiben({ totp: { geheim: safeStorage.encryptString(totpNeu.toString('base64')).toString('base64'), zuletzt: z } });
  totpNeu = null;
  return true;
});
handle('totp-aus', async (code) => {
  if (!totpAktiv()) return true;
  if (!totpPruefen(code)) throw new Error('Der Code stimmt nicht.');
  const d = sperrLesen(); delete d.totp; fs.writeFileSync(sperrDatei(), JSON.stringify(d));
  return true;
});
handle('jetzt-sperren', async () => { if (!sperreAktiv()) return false; setTimeout(sperren, 50); return true; });
handle('sperre-setzen', async (an) => { sperrSchreiben({ touchId: !!an }); return !!an; });
handle('passwort-setzen', async (alt, neu) => {
  if (pwDaten() && !pwPruefen(alt || '')) throw new Error('Das bisherige Passwort stimmt nicht.');
  if (neu == null) { const d = sperrLesen(); delete d.passwort; fs.writeFileSync(sperrDatei(), JSON.stringify(d)); return false; }
  if (!pwRegel(neu)) throw new Error('Mindestens 9 Zeichen mit Groß- und Kleinbuchstaben, Zahl und Sonderzeichen.');
  const salt = crypto.randomBytes(16).toString('base64');
  sperrSchreiben({ passwort: { salt, hash: pwHash(neu, salt).toString('base64') } });
  return true;
});

// ---------- Daten ----------
handle('daten-laden', async () => {
  try {
    if (fs.existsSync(datenDateiVerschl())) return JSON.parse(safeStorage.decryptString(fs.readFileSync(datenDateiVerschl())));
    return fs.existsSync(datenDatei()) ? JSON.parse(fs.readFileSync(datenDatei(), 'utf8')) : null;
  } catch {
    ladenFehlgeschlagen = true; // nichts überschreiben
    throw new Error('Die gespeicherten Daten konnten nicht entschlüsselt werden. Bitte das Programm neu starten und den Zugriff auf den Schlüsselbund erlauben. Es wurde nichts verändert.');
  }
});
handle('daten-speichern', async (d) => {
  if (ladenFehlgeschlagen) throw new Error('Speichern gesperrt, weil die vorhandenen Daten nicht gelesen werden konnten.');
  const json = JSON.stringify(d);
  // Nie im Klartext speichern: ohne Schlüsselbund lieber abbrechen
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Die Verschlüsselung des Betriebssystems ist nicht verfügbar. Es wurde nichts gespeichert.');
  const verschl = true;
  const ziel = datenDateiVerschl();
  const tmp = ziel + '.tmp';
  fs.writeFileSync(tmp, safeStorage.encryptString(json), { mode: 0o600 });
  fs.renameSync(tmp, ziel);
  if (verschl) fs.rmSync(datenDatei(), { force: true }); // alte Klartext-Datei entfernen
  return true;
});
handle('datenordner', async () => { shell.showItemInFolder(fs.existsSync(datenDateiVerschl()) ? datenDateiVerschl() : datenDatei()); return true; });

handle('sicherung-speichern', async (d, name) => {
  const erlaubt = (d && d.art === 'finanzanalyse-sicherung-verschluesselt' && istTresor(d.daten)) || (d && d.art === 'finanzanalyse-voreinstellungen' && !d.dateien && !d.buchungen && !d.trades);
  if (!erlaubt) throw new Error('Speichern abgelehnt: Sicherungen nur verschlüsselt.');
  const r = await dialog.showSaveDialog(win, {
    title: name ? 'Voreinstellungen speichern' : 'Sicherung speichern',
    defaultPath: path.join(app.getPath('downloads'), name || `Finanzanalyse-Sicherung-${new Date().toISOString().slice(0, 10)}.json`),
    filters: [{ name: 'Sicherung', extensions: ['json'] }]
  });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, JSON.stringify(d, null, 1));
  return r.filePath;
});
// Verschlüsselter Export für die iPhone-Web-App (Standard: iCloud Drive neben dem Finanzen-Ordner)
// Exporte prüft der Hauptprozess: nur verschlüsselte Umschläge (Tresor), Voreinstellungen ohne Beträge
const istTresor = (t) => { try { const h = JSON.parse(t); return h && h.art === 'finanzanalyse-export' && typeof h.daten === 'string' && typeof h.iv === 'string' && typeof h.salt === 'string'; } catch { return false; } };
handle('export-speichern', async (text, ordner) => {
  if (!istTresor(text)) throw new Error('Export abgelehnt: Die Datei ist nicht verschlüsselt.');
  const basis = ordner && fs.existsSync(path.dirname(ordner)) ? path.dirname(ordner) : app.getPath('documents');
  const r = await dialog.showSaveDialog(win, { title: 'Export für das iPhone speichern', defaultPath: path.join(basis, 'Finanzanalyse-Export.fanx'), filters: [{ name: 'Finanzanalyse-Export', extensions: ['fanx'] }] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, text);
  return r.filePath;
});
// ---------- Automatischer iPhone-Export (Passwort im System-Schlüsselbund verschlüsselt) ----------
const autoDatei = () => path.join(app.getPath('userData'), 'iphone-auto-export.json');
const autoLesen = () => { try { return JSON.parse(fs.readFileSync(autoDatei(), 'utf8')); } catch { return null; } };
handle('auto-export-einrichten', async (pw, pfad) => {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Der System-Schlüsselbund ist nicht verfügbar.');
  fs.writeFileSync(autoDatei(), JSON.stringify({ pfad, pw: safeStorage.encryptString(pw).toString('base64') }), { mode: 0o600 });
  return pfad;
});
handle('auto-export-status', async () => { const a = autoLesen(); return a ? { pfad: a.pfad } : null; });
handle('auto-export-aus', async () => { try { fs.unlinkSync(autoDatei()); } catch {} return true; });
handle('auto-export-schreiben', async (inhalt) => {
  const a = autoLesen(); if (!a) return null;
  if (!fs.existsSync(path.dirname(a.pfad))) throw new Error('Ordner für den iPhone-Export nicht gefunden: ' + path.dirname(a.pfad));
  const pw = safeStorage.decryptString(Buffer.from(a.pw, 'base64'));
  const text = await require('./src/tresor').verschluessele(inhalt, pw);
  if (!istTresor(text)) throw new Error('Verschlüsselung fehlgeschlagen');
  const tmp = a.pfad + '.tmp'; fs.writeFileSync(tmp, text); fs.renameSync(tmp, a.pfad);
  return a.pfad;
});
// ---------- Automatische Sicherung (Passwort im System-Schlüsselbund verschlüsselt) ----------
const SICHERUNG = require('./src/sicherung');
const sichDatei = () => path.join(app.getPath('userData'), 'auto-sicherung.json');
const sichLesen = () => { try { return JSON.parse(fs.readFileSync(sichDatei(), 'utf8')); } catch { return null; } };
handle('auto-sicherung-einrichten', async (pw) => {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Der System-Schlüsselbund ist nicht verfügbar.');
  if (typeof pw !== 'string' || pw.length < require('./src/tresor').MIN_LAENGE) throw new Error('Das Passwort ist zu kurz.');
  const r = await dialog.showOpenDialog(win, { title: 'Ordner für die automatischen Sicherungen wählen (z. B. in iCloud Drive)', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  fs.writeFileSync(sichDatei(), JSON.stringify({ ordner: r.filePaths[0], pw: safeStorage.encryptString(pw).toString('base64') }), { mode: 0o600 });
  return r.filePaths[0];
});
handle('auto-sicherung-status', async () => { const a = sichLesen(); return a ? { ordner: a.ordner, zuletzt: a.zuletzt || null } : null; });
handle('auto-sicherung-aus', async () => { fs.rmSync(sichDatei(), { force: true }); return true; });
handle('auto-sicherung-schreiben', async (inhalt) => {
  const a = sichLesen(); if (!a) return null;
  if (!fs.existsSync(a.ordner)) throw new Error('Ordner nicht gefunden: ' + a.ordner);
  const text = await require('./src/tresor').verschluessele(inhalt, safeStorage.decryptString(Buffer.from(a.pw, 'base64')));
  if (!istTresor(text)) throw new Error('Verschlüsselung fehlgeschlagen');
  const pfad = SICHERUNG.schreibe(a.ordner, text);
  fs.writeFileSync(sichDatei(), JSON.stringify({ ...a, zuletzt: new Date().toISOString() }), { mode: 0o600 });
  return pfad;
});
handle('text-speichern', async (text, name) => {
  const r = await dialog.showSaveDialog(win, { title: 'Exportieren', defaultPath: path.join(app.getPath('downloads'), name || 'Export.csv') });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, text);
  return r.filePath;
});
handle('sicherung-laden', async (titel) => {
  const r = await dialog.showOpenDialog(win, { title: titel || 'Sicherung laden', properties: ['openFile'], filters: [{ name: 'Sicherung', extensions: ['json'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  return JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
});

// Alte Kurse als CSV (einmaliger Import), nur lesen
handle('kursdateien-laden', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Alte Kurse importieren', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Kursdatei', extensions: ['csv', 'txt'] }] });
  if (r.canceled) return [];
  return r.filePaths.slice(0, 30).map((p) => {
    const name = path.basename(p);
    if (fs.statSync(p).size > 5 * 1024 * 1024) return { name, fehler: 'Datei ist größer als 5 MB.' };
    const bytes = fs.readFileSync(p); const text = bytes.toString('utf8');
    return { name, text: text.includes('\uFFFD') ? bytes.toString('latin1') : text };
  });
});

// ---------- Kurse online (eigene Sitzung, nur die Kursdienste erlaubt) ----------
const { holeKurse, sucheWertpapier } = require('./src/kurse-online');
const ERLAUBT = /^https:\/\/(eodhd\.com|api\.kraken\.com)\//i;
handle('kurse-online', async (auftraege, bis, opt) => {
  const ses = session.fromPartition('kurse');
  const fetchFn = (url, o) => {
    if (!ERLAUBT.test(url)) throw new Error('Adresse nicht erlaubt');
    return ses.fetch(url, o);
  };
  return holeKurse(fetchFn, auftraege, bis, opt, (i, n, isin) => win && win.webContents.send('fortschritt', { text: `Kurse ${i}/${n}: ${isin}` }));
});

handle('asset-suche', async (q, key) => {
  const ses = session.fromPartition('kurse');
  return sucheWertpapier((url, o) => { if (!ERLAUBT.test(url)) throw new Error('Adresse nicht erlaubt'); return ses.fetch(url, o); }, key, q);
});

// ---------- Scalable Capital (offizielles Zusatzprogramm, nur lesen) ----------
const SC = require('./src/scalable');
const scDatei = () => path.join(app.getPath('userData'), 'scalable.json');
const scGemerkt = () => { try { return JSON.parse(fs.readFileSync(scDatei(), 'utf8')).programm || null; } catch { return null; } };
const scProgramm = () => { const p = SC.finde(scGemerkt()); if (!p) throw new Error('Scalable: Das Zusatzprogramm wurde nicht gefunden.'); return p; };
const scRuf = () => { const p = scProgramm(); return (args) => SC.rufe(p, args); };
const fortschritt = (text) => { if (win && !win.isDestroyed()) win.webContents.send('fortschritt', { text }); };
let scAnmeldung = null;
handle('scalable-status', async () => ({ programm: SC.finde(scGemerkt()), plattform: process.platform }));
// Nur ein Programm, das du selbst im Dialog auswählst und das wie das Zusatzprogramm heißt
handle('scalable-programm', async () => {
  const r = await dialog.showOpenDialog(win, { title: process.platform === 'win32' ? 'scalable-cli.exe auswählen' : 'Programm „sc“ auswählen', properties: ['openFile', 'treatPackageAsDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  if (!SC.nameOk(r.filePaths[0])) throw new Error(process.platform === 'win32' ? 'Bitte die Datei scalable-cli.exe auswählen.' : 'Bitte das Programm „sc“ auswählen.');
  fs.writeFileSync(scDatei(), JSON.stringify({ programm: r.filePaths[0] }), { mode: 0o600 });
  return r.filePaths[0];
});
handle('scalable-anmelden', async () => {
  if (scAnmeldung) scAnmeldung.abbrechen();
  const a = SC.anmelden(scProgramm(), { oeffne: (url) => shell.openExternal(url), melde: (code) => { if (win && !win.isDestroyed()) win.webContents.send('fortschritt', { text: '', scalableCode: code }); } });
  scAnmeldung = a;
  try { return await a.fertig; } finally { if (scAnmeldung === a) scAnmeldung = null; }
});
handle('scalable-abbrechen', async () => { if (scAnmeldung) scAnmeldung.abbrechen(); return true; });
handle('scalable-depots', async () => SC.depots(scRuf()));
handle('scalable-abrufen', async (id, heute) => {
  const daten = await SC.depotDaten(scRuf(), id, (n) => fortschritt(`Scalable: ${n} Buchungen …`));
  return require('./src/parser').scalableAbruf(daten, /^\d{4}-\d{2}-\d{2}$/.test(heute) ? heute : new Date().toISOString().slice(0, 10));
});
app.on('before-quit', () => { if (scAnmeldung) scAnmeldung.abbrechen(); });

// ---------- Import aus dem Finanzen-Ordner ----------
const { analysiereCsv } = require('./src/parser');

function standardOrdner() {
  const h = app.getPath('home');
  const kandidaten = [
    path.join(h, 'iCloudDrive', 'Finanzen'),
    path.join(h, 'Library', 'Mobile Documents', 'com~apple~CloudDocs', 'Finanzen'),
    path.join(h, 'iCloud Drive', 'Finanzen'),
  ];
  return kandidaten.find((k) => fs.existsSync(k)) || '';
}
// Nur im Finanzen-Ordner arbeiten: Standardordner oder ein Ordner, den du selbst im Dialog gewählt hast
const ordnerDatei = () => path.join(app.getPath('userData'), 'ordner.json');
const gewaehlt = () => { try { return JSON.parse(fs.readFileSync(ordnerDatei(), 'utf8')).ordner || []; } catch { return []; } };
const erlaubteOrdner = () => [standardOrdner(), ...gewaehlt()].filter(Boolean).map((o) => path.resolve(o));
const imOrdner = (f) => { if (typeof f !== 'string' || !f) return false; const r = path.resolve(f); return erlaubteOrdner().some((o) => r === o || r.startsWith(o + path.sep)); };
handle('standard-ordner', async () => standardOrdner());
handle('ordner-waehlen', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Finanzen-Ordner wählen (je Konto ein Unterordner)', properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  fs.writeFileSync(ordnerDatei(), JSON.stringify({ ordner: [...new Set([...gewaehlt(), r.filePaths[0]])].slice(-5) }));
  return r.filePaths[0];
});

function dateienIn(dir, tiefe = 0, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory() && tiefe < 3) dateienIn(p, tiefe + 1, out);
    else if (/\.(pdf|csv)$/i.test(e.name) || (/\.xlsx?$/i.test(e.name) && /holdings/i.test(dir))) out.push(p);
  }
  return out;
}

async function lies(f, root) {
  const st = fs.statSync(f);
  const rel = path.relative(root, f).split(path.sep);
  const ordner = rel.length > 1 ? rel[0] : '';
  const basis = { pfad: f, ordner, datei: path.basename(f), mtime: st.mtimeMs, size: st.size };
  if (st.size > MAX_BYTES) return { ...basis, hash: 'fehler-' + st.size + '-' + st.mtimeMs, art: 'fehler', bank: '', hinweise: [`Datei ist größer als ${MAX_BYTES / 1e6} MB, übersprungen.`], buchungen: [], trades: [], positionen: [] };
  try {
    const bytes = fs.readFileSync(f);
    const hash = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16);
    let erg;
    if (/^holdings$/i.test(ordner)) {
      try { erg = { art: 'holdings', bank: 'ETF-Anbieter', holdings: holdingsAuswerten(f, bytes, basis.datei), hinweise: [], buchungen: [], trades: [], positionen: [] }; }
      catch (e) { erg = { art: 'fehler', bank: '', hinweise: ['Holdings-Datei: ' + e.message], buchungen: [], trades: [], positionen: [] }; }
      erg.hinweise.push(...(erg.holdings ? [`${erg.holdings.positionen.length} Bestandteile erkannt`] : []));
    } else if (/\.csv$/i.test(f)) erg = analysiereCsv(bytes.toString('utf8'), basis.datei);
    else erg = analysiere(await pdfZeilen(bytes), basis.datei);
    return { ...erg, ...basis, hash };
  } catch (err) {
    return { ...basis, hash: 'fehler-' + st.size + '-' + st.mtimeMs, art: 'fehler', bank: '', hinweise: ['Datei konnte nicht gelesen werden: ' + (err.message || err)], buchungen: [], trades: [], positionen: [] };
  }
}

// Liest nur neue oder geänderte Dateien (Pfad, Änderungsdatum, Größe)
handle('ordner-einlesen', async (root, bekannt, alles) => {
  if (!root || !fs.existsSync(root)) throw new Error('Ordner nicht gefunden: ' + root);
  if (!imOrdner(root)) throw new Error('Dieser Ordner ist nicht freigegeben. Bitte unter „Eingelesene Unterlagen › ändern“ neu wählen.');
  const alle = dateienIn(root);
  const neu = alle.filter((f) => { if (alles) return true; const b = bekannt[f]; if (!b) return true; const st = fs.statSync(f); return b.mtime !== st.mtimeMs || b.size !== st.size; });
  const out = [];
  let i = 0;
  for (const f of neu) {
    out.push(await lies(f, root));
    i++;
    if (win && !win.isDestroyed()) win.webContents.send('fortschritt', { i, n: neu.length, datei: path.basename(f) });
  }
  return { gesamt: alle.length, ergebnisse: out };
});
handle('rohtext', async (f) => {
  if (!imOrdner(f)) throw new Error('Datei liegt nicht im Finanzen-Ordner.');
  const s = await pdfZeilen(fs.readFileSync(f));
  return s.map((z, i) => `--- Seite ${i + 1} ---\n` + z.join('\n')).join('\n');
});
// Nur Bank-Unterlagen öffnen (shell.openPath würde auch Programme starten)
handle('datei-oeffnen', async (f) => { if (imOrdner(f) && /\.(pdf|csv|xlsx?)$/i.test(f) && fs.existsSync(f)) await shell.openPath(f); return true; });
// Nur bekannte Seiten (Holdings-Downloads der Anbieter, Kursdienst, Releases)
const LINKS_OK = /^https:\/\/(www\.ishares\.com|www\.vanguard\.co\.uk|www\.lgim\.com|www\.amundietf\.de|eodhd\.com|de\.scalable\.capital(?:\/|$)|github\.com\/jn42rr8pr2-cyber\/|github\.com\/ScalableCapital\/scalable-cli(?:\/|$))/i;
handle('link-oeffnen', async (u) => { if (typeof u === 'string' && LINKS_OK.test(u)) await shell.openExternal(u); return true; });
handle('datei-zeigen', async (f) => { if (imOrdner(f) && fs.existsSync(f)) shell.showItemInFolder(f); return true; });

// ---------- PDF-Bericht ----------
handle('export-pdf', async (html, baseName) => {
  const r = await dialog.showSaveDialog(win, { title: 'Bericht als PDF speichern', defaultPath: path.join(app.getPath('downloads'), `${baseName}.pdf`), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled || !r.filePath) return null;
  const pw = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
  try {
    await pw.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    fs.writeFileSync(r.filePath, await pw.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 } }));
  } finally { pw.destroy(); }
  return r.filePath;
});
