// iPhone-Web-App: Export-Datei öffnen, lokal entschlüsseln, Auswertungen der Desktop-App anzeigen (nur lesen).
// Die verschlüsselte Datei bleibt in IndexedDB, das Passwort wird nie gespeichert.
(function () {
  const $ = (id) => document.getElementById(id);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  // Updates sichtbar machen: Version anzeigen und melden, wenn sich der Code geändert hat
  const VERSION = '__VERSION__';
  const vorher = localStorage.getItem('fa-web-version');
  if (vorher !== VERSION) localStorage.setItem('fa-web-version', VERSION);
  const zeigeVersion = () => {
    const v = document.createElement('p'); v.className = 'muted small'; v.id = 'webVersion';
    v.textContent = `App-Version ${VERSION}` + (vorher && vorher !== VERSION ? ` · aktualisiert (vorher ${vorher})` : '');
    if (vorher && vorher !== VERSION) v.style.fontWeight = '600';
    (document.getElementById('tresor') || document.body).appendChild(v);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', zeigeVersion); else zeigeVersion();

  // ---- IndexedDB: nur die verschlüsselte Datei ----
  const db = () => new Promise((res, rej) => { const r = indexedDB.open('finanzanalyse', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const idb = async (modus, f) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('k', modus); const q = f(t.objectStore('k')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  const holen = () => idb('readonly', (s) => s.get('export'));
  const ablegen = (v) => idb('readwrite', (s) => s.put(v, 'export'));
  const loeschen = () => idb('readwrite', (s) => s.delete('export'));

  let text = null, daten = null, geladen = false;

  function zeige(pw) { $('schrittDatei').hidden = pw; $('schrittPw').hidden = !pw; $('tresorFehler').textContent = ''; if (pw) setTimeout(() => $('pw').focus(), 50); }
  function infoZu(t) { try { const h = JSON.parse(t); $('tresorInfo').textContent = 'Export vom ' + new Date(h.erstellt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) + '. Passwort eingeben.'; } catch (e) { /* */ } }

  $('datei').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const t = await f.text();
    try { const h = JSON.parse(t); if (h.art !== 'finanzanalyse-export') throw 0; } catch (err) { $('tresorFehler').textContent = 'Das ist keine Export-Datei der Finanzanalyse.'; return; }
    text = t; infoZu(t); zeige(true);
  };
  $('andere').onclick = async () => { await loeschen(); text = null; $('datei').value = ''; $('tresorInfo').textContent = 'Öffne die Export-Datei (.fanx) aus iCloud Drive.'; zeige(false); };
  $('schrittPw').onsubmit = async (e) => {
    e.preventDefault();
    $('oeffnen').disabled = true; $('tresorFehler').textContent = 'Entschlüssele …';
    try {
      const r = await Tresor.entschluessele(text, $('pw').value);
      $('pw').value = '';
      await ablegen(text);
      daten = r.daten;
      starteApp(r.erstellt);
    } catch (err) { $('tresorFehler').textContent = err.message; }
    finally { $('oeffnen').disabled = false; }
  };
  $('btnSperren').onclick = () => location.reload();
  // Nach 15 Minuten ohne Eingabe oder beim Verlassen der App für mehr als 5 Minuten wieder sperren (Daten nur im Speicher)
  let zuletzt = Date.now(); let weg = 0;
  for (const ev of ['pointerdown', 'keydown', 'touchstart', 'scroll']) document.addEventListener(ev, () => { zuletzt = Date.now(); }, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) weg = Date.now(); else if (weg && Date.now() - weg > 5 * 60 * 1000 && geladen) location.reload(); });
  setInterval(() => { if (geladen && Date.now() - zuletzt > 15 * 60 * 1000) location.reload(); }, 30 * 1000);

  // ---- Ersatz für die Desktop-Schnittstelle ----
  const nurDesktop = () => { const el = $('toast'); el.textContent = 'Nur in der Desktop-App.'; el.hidden = false; setTimeout(() => (el.hidden = true), 2500); return null; };
  window.api = {
    onFortschritt() {},
    async call(name, ...a) {
      switch (name) {
        case 'daten-laden': return daten;
        case 'daten-speichern': return true; // nur lesen: Änderungen gelten bis zum Sperren
        case 'standard-ordner': return null;
        case 'entsperren': return true;
        case 'sperre-status': return null;
        case 'auto-export-status': case 'auto-export-schreiben': case 'auto-sicherung-status': case 'auto-sicherung-schreiben': return null;
        case 'link-oeffnen': window.open(a[0], '_blank', 'noopener'); return true;
        case 'kurse-online': throw new Error('Kurse aktualisierst du in der Desktop-App.');
        default: return nurDesktop();
      }
    }
  };

  function lade(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Laden fehlgeschlagen: ' + src)); document.body.appendChild(s); }); }
  async function starteApp(erstellt) {
    $('tresor').hidden = true; $('appRahmen').hidden = false;
    if (geladen) return;
    geladen = true;
    for (const s of ['holdings.js', 'kern.js', 'analyse.js', 'charts.js', 'finanzen.js', 'app.js', 'signatur.js']) await lade(s);
  }

  holen().then((t) => { if (t) { text = t; infoZu(t); zeige(true); } }).catch(() => {});
})();
