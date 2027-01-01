// Abruf bei Scalable Capital über das offizielle Zusatzprogramm „Scalable CLI“ (github.com/ScalableCapital/scalable-cli).
// Nur lesend: Es gibt hier ausschließlich die unten genannten festen Befehle, und abgerufen wird nur,
// wenn die Anmeldung im Zusatzprogramm selbst auf „nur lesen“ steht.
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const DEPOT_ID = /^[A-Za-z0-9][\w.:-]{0,119}$/;
const MAX_SEITEN = 200; // je 100 Buchungen

// Windows hat ein eigenes sc.exe (Dienststeuerung), dort heißt das Programm deshalb scalable-cli.exe
const nameOk = (p, plattform = process.platform) => (plattform === 'win32' ? /^scalable-cli\.exe$/i : /^(sc|scalable-cli)$/).test(path.basename(String(p || '')));
function finde(gemerkt, { plattform = process.platform, env = process.env } = {}) {
  const k = [gemerkt];
  if (plattform === 'darwin') k.push('/opt/homebrew/bin/sc', '/usr/local/bin/sc');
  if (plattform === 'win32' && env.LOCALAPPDATA) k.push(path.join(env.LOCALAPPDATA, 'Programs', 'scalable-cli', 'scalable-cli.exe'));
  return k.find((p) => p && nameOk(p, plattform) && fs.existsSync(p)) || null;
}

const NEU_ANMELDEN = new Set(['no_session', 'refresh_relogin_required', 'session_changed']);
function fehlerText(e = {}) {
  if (NEU_ANMELDEN.has(e.code)) return 'Scalable: Bitte neu anmelden (die Anmeldung gilt höchstens 7 Tage).';
  if (e.code === 'auth_grant_not_enabled') return 'Scalable: Der Zugang ist noch nicht freigeschaltet (Scalable im Browser › Profil › Sicherheit › Agentic Investing).';
  if (e.code === 'rate_limited') return 'Scalable: Zu viele Abfragen. Bitte in ein paar Minuten noch einmal versuchen.';
  if (e.code === 'network_error' || e.code === 'refresh_retryable') return 'Scalable ist gerade nicht erreichbar. Bitte später noch einmal versuchen.';
  if (e.code === 'device_locked') return 'Scalable: Bitte zuerst den Rechner entsperren.';
  return 'Scalable: ' + (e.message || 'Unbekannte Antwort des Zusatzprogramms.');
}

// Ein Befehl, Antwort als JSON. Ohne Shell, Argumente einzeln.
function rufe(programm, args, { timeout = 90000 } = {}) {
  return new Promise((res, rej) => {
    execFile(programm, [...args, '--json'], { timeout, windowsHide: true, maxBuffer: 32 * 1024 * 1024, encoding: 'utf8' }, (err, stdout) => {
      let a = null;
      try { a = JSON.parse(stdout); } catch { /* keine JSON-Antwort */ }
      if (a && a.ok && a.data) return res(a.data.result || a.data);
      if (a && a.error) return rej(Object.assign(new Error(fehlerText(a.error)), { code: a.error.code }));
      rej(new Error(err && err.killed ? 'Scalable: Zeitüberschreitung beim Abruf.' : 'Scalable: Das Zusatzprogramm hat nicht lesbar geantwortet.'));
    });
  });
}

async function nurLesen(ruf) {
  const w = await ruf(['whoami']);
  if (!w.session || w.session.local_read_only !== true) throw new Error('Scalable: Die Anmeldung im Zusatzprogramm ist nicht auf „nur lesen“ gestellt. Bitte hier neu anmelden.');
}

// Alle Depots der angemeldeten Person, mit Wertpapiernamen zum Wiedererkennen
async function depots(ruf) {
  await nurLesen(ruf);
  const out = [];
  for (const p of (await ruf(['broker', 'portfolios'])).portfolios || []) {
    if (!DEPOT_ID.test(p.portfolio_id || '')) throw new Error('Scalable: Unerwartete Depotkennung.');
    const h = await ruf(['broker', 'holdings', '--portfolio-id', p.portfolio_id]);
    const items = (h.items || []).filter((x) => Number(x.quantity) > 0);
    out.push({ id: p.portfolio_id, anzahl: items.length, wert: items.reduce((s, x) => s + (Number(x.valuation) || 0), 0), namen: items.map((x) => x.name || x.isin).slice(0, 3) });
  }
  return out;
}

// Alle Buchungen und der heutige Bestand eines Depots. Bricht eine Seite ab, gilt der ganze Abruf als gescheitert.
async function depotDaten(ruf, id, melde = () => {}) {
  if (!DEPOT_ID.test(id || '')) throw new Error('Scalable: Ungültige Depotkennung.');
  await nurLesen(ruf);
  const buchungen = new Map(); const gesehen = new Set();
  let cursor = null; let krypto = 0;
  for (let seite = 1; ; seite++) {
    if (seite > MAX_SEITEN) throw new Error('Scalable: Zu viele Buchungen, Abruf abgebrochen.');
    const r = await ruf(['broker', 'transactions', '--portfolio-id', id, '--page-size', '100', ...(cursor ? [`--cursor=${cursor}`] : [])]);
    if (!Array.isArray(r.items)) throw new Error('Scalable: Unerwartete Antwort bei den Buchungen.');
    for (const x of r.items) buchungen.set(x.id || `${seite}-${buchungen.size}`, x);
    if (seite === 1) krypto = ((r.crypto || {}).items || []).length;
    melde(buchungen.size);
    if (!r.cursor) break;
    if (gesehen.has(r.cursor)) throw new Error('Scalable: Die Buchungen ließen sich nicht vollständig abrufen.');
    gesehen.add(r.cursor); cursor = r.cursor;
  }
  const h = await ruf(['broker', 'holdings', '--portfolio-id', id]);
  if (!Array.isArray(h.items)) throw new Error('Scalable: Unerwartete Antwort beim Bestand.');
  return { buchungen: [...buchungen.values()], bestand: h.items, krypto };
}

// Anmeldung: Das Zusatzprogramm nennt Adresse und Code, bestätigt wird im Browser und in der Scalable-App.
function anmeldeDaten(text) {
  const t = text.replace(/\x1b\[[0-9;]*m/g, '');
  const url = (t.match(/Open this URL:\s*(\S+)/) || [])[1] || null;
  const code = (t.match(/Verify the code\s+(\S+)/) || [])[1] || null;
  let ok = false;
  try { const u = new URL(url); ok = u.protocol === 'https:' && !u.username && !u.port && /(^|\.)scalable\.capital$/.test(u.hostname); } catch { /* */ }
  return { url: ok ? url : null, code };
}
function anmelden(programm, { oeffne, melde }) {
  let kind;
  const fertig = new Promise((res, rej) => {
    let aus = ''; let fehler = ''; let gezeigt = false;
    kind = spawn(programm, ['login', '--local-read-only'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], timeout: 15 * 60000 });
    kind.stdout.setEncoding('utf8'); kind.stderr.setEncoding('utf8');
    kind.stdout.on('data', (d) => {
      aus = (aus + d).slice(-20000);
      const a = gezeigt ? {} : anmeldeDaten(aus);
      if (a.url && a.code) { gezeigt = true; melde(a.code); oeffne(a.url); }
    });
    kind.stderr.on('data', (d) => { fehler = (fehler + d).slice(-2000); });
    kind.on('error', () => rej(new Error('Scalable: Das Zusatzprogramm ließ sich nicht starten.')));
    kind.on('close', (code, signal) => {
      if (code === 0) return res(true);
      rej(new Error(signal ? 'Scalable: Anmeldung abgebrochen.' : 'Scalable: Anmeldung fehlgeschlagen. ' + fehler.trim().split('\n').pop().slice(0, 300)));
    });
  });
  return { fertig, abbrechen: () => kind.kill() };
}

module.exports = { nameOk, finde, rufe, depots, depotDaten, anmeldeDaten, anmelden, fehlerText };
