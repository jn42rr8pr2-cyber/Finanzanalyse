// Finanzanalyse – Oberfläche
const $ = (id) => document.getElementById(id);
const call = window.api.call;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const zahlDe = (t) => { const x = String(t || '').trim().replace(/\s|€/g, ''); return parseFloat(/,/.test(x) ? x.replace(/\./g, '').replace(',', '.') : x); };
const nf2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
// Beträge und Stückzahlen tragen class="g": im Präsentationsmodus unscharf
const geldSpan = (t) => `<span class="g">${t}</span>`;
const eur = (x, kurz) => (x == null || !Number.isFinite(x) ? '–' : geldSpan((kurz ? nf0.format(x) : nf2.format(x)) + ' €'));
const eurK = (x) => geldSpan(Math.abs(x) >= 10000 ? nf0.format(x / 1000) + ' T€' : nf0.format(x) + ' €');
const pct = (x, d = 1) => (x == null || !Number.isFinite(x) ? '–' : (x * 100).toFixed(d).replace('.', ',') + ' %');
const stk = (x) => (x == null ? '–' : geldSpan(new Intl.NumberFormat('de-DE', { maximumFractionDigits: 4 }).format(x)));
const dat = (d) => (d ? d.split('-').reverse().join('.') : '–');
const vz = (x) => (x > 0.005 ? 'pos' : x < -0.005 ? 'neg' : '');
const FARBEN = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)', 'var(--s8)'];
const GRAU = 'var(--s0)';

let B = null;      // Bestand (gespeichert)
let R = null;      // berechnete Sicht
const ui = { lookKinder: false, vkModus: 'stueck', vkStueck: 0, vkNetto: 0, vkKurs: null, vkPos: '', kinderAna: { heat: true, look: true }, tab: 'uebersicht', depotZeitraum: 'alles', depotAus: {}, kind: 'alle', budgetJahr: null, filter: { text: '', kat: '', jahr: '', nurStandard: false }, wpFilter: '', wpAuf: {} };

function toast(t) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 3500); }
async function speichern() { await call('daten-speichern', B); }
function neuRechnen() { R = Kern.berechne(B); }

function dialog(html, knoepfe = [['Schließen', null]]) {
  return new Promise((res) => {
    $('dlgInhalt').innerHTML = html;
    $('dlgBtn').innerHTML = '';
    for (const [t, wert, primary] of knoepfe) {
      const b = document.createElement('button'); b.textContent = t; if (primary) b.className = 'primary';
      b.onclick = () => { $('dlg').close(); res(wert === 'form' ? Object.fromEntries([...$('dlgInhalt').querySelectorAll('[name]')].map((e) => [e.name, e.type === 'checkbox' ? e.checked : e.value])) : wert); };
      $('dlgBtn').appendChild(b);
    }
    $('dlg').showModal();
  });
}

const kpi = (l, v, s = '', cls = '') => `<div class="kpi"><div class="l">${l}</div><div class="v ${cls}">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
const karte = (titel, inhalt, id = '') => `<div class="card"${id ? ` id="${id}"` : ''}><h2>${titel}</h2>${inhalt}</div>`;
const leer = (t) => `<div class="leer">${t}</div>`;
const methode = (t) => `<details class="small muted" style="margin-top:8px"><summary>Methode</summary><p>${t}</p></details>`;

// ======================================================================
// Einlesen
// ======================================================================
async function einlesen(alles = false) {
  if (!B.ordner) {
    const std = await call('standard-ordner');
    const w = std || (await call('ordner-waehlen'));
    if (!w) return;
    B.ordner = w;
  }
  $('btnEinlesen').disabled = true;
  try {
    const r = await call('ordner-einlesen', B.ordner, Kern.bekannteDateien(B), alles);
    const bericht = Kern.uebernehme(B, r.ergebnisse);
    await speichern();
    neuRechnen();
    ui.tab = 'pruefung';
    render();
    toast(r.ergebnisse.length ? `${bericht.neu.length} neue Dokumente${bericht.neuGelesen.length ? `, ${bericht.neuGelesen.length} neu ausgewertet` : ''}, ${bericht.buchungen} Buchungen, ${bericht.trades} Wertpapier-Buchungen.` : 'Keine neuen Unterlagen.');
  } catch (e) { toast('Fehler: ' + e.message); }
  finally { $('btnEinlesen').disabled = false; $('fortschritt').textContent = ''; }
  await autoExport();
  await autoSicherung();
}
window.api.onFortschritt((d) => {
  if (d.scalableCode) { if ($('scCode')) $('scCode').innerHTML = `Vergleiche im Browser den Code <b>${esc(d.scalableCode)}</b> und bestätige die Anmeldung. Danach geht es hier von selbst weiter.`; return; }
  $('fortschritt').textContent = d.text || `Lese ${d.i}/${d.n} …`;
});

// Scalable Capital über das offizielle Zusatzprogramm (nur lesen). Zuordnung: Depotkennung → Unterordner
const scZuordnung = () => Object.entries((B.einst.scalable || {}).zuordnung || {}).filter(([, o]) => o && B.konten.some((k) => k.ordner === o));
async function scalableAnmelden() {
  const warten = dialog('<h2>Bei Scalable anmelden</h2><p id="scCode">Verbindung wird aufgebaut …</p><p class="small muted">Dein Passwort gibst du nur im Browser bei Scalable ein. Die Anmeldung wird auf diesem Rechner auf „nur lesen“ gestellt.</p>', [['Abbrechen', 'ab']]);
  warten.then((w) => { if (w === 'ab') call('scalable-abbrechen'); });
  try { await call('scalable-anmelden'); } finally { if ($('dlg').open) $('dlg').close(); }
  ui.scDepots = await call('scalable-depots');
  if (!ui.scDepots.length) toast('Scalable: angemeldet, aber kein Depot gefunden.');
  else toast(scZuordnung().length ? 'Angemeldet. Jetzt „Scalable abrufen“ klicken.' : 'Angemeldet. Bitte das Depot einem Unterordner zuordnen.');
}
async function scalableAbrufen() {
  const z = scZuordnung();
  if (!z.length) return toast('Bitte zuerst unter Einstellungen › Scalable Capital das Depot zuordnen.');
  const heute = Kern.heuteIso(); const erg = []; const fehler = [];
  for (const [id, ordner] of z) {
    try { erg.push(Kern.abrufErgebnis(B, ordner, await call('scalable-abrufen', id, heute), heute)); }
    catch (e) { if (!fehler.includes(e.message)) fehler.push(e.message); }
  }
  $('fortschritt').textContent = '';
  if (erg.length) {
    const vorher = B.trades.length; Kern.uebernehme(B, erg);
    await speichern(); neuRechnen(); ui.tab = 'pruefung'; render();
    const n = B.trades.length - vorher;
    toast(`Scalable abgerufen: ${n > 0 ? n + ' neue' : 'keine neuen'} Wertpapier-Buchung${n === 1 ? '' : 'en'}.${fehler.length ? ' ' + fehler[0] : ''}`);
    await autoExport(); await autoSicherung();
  } else toast(fehler[0]);
}
function scalableKarte(st) {
  const d = ui.scDepots || []; const zu = (B.einst.scalable || {}).zuordnung || {};
  const ids = [...new Set([...d.map((x) => x.id), ...Object.keys(zu).filter((i) => zu[i])])];
  const win = st.plattform === 'win32';
  const link = (u, t) => `<button class="link" data-link="${u}">${t}</button>`;
  return karte('Scalable Capital abrufen', `<p>Buchungen und Bestand kommen direkt von Scalable, über das offizielle Zusatzprogramm und nur lesend.</p>
    ${st.programm ? `<p class="small muted">Zusatzprogramm: ${esc(st.programm)} · <button class="link" data-sc="programm">ändern</button></p>` : `<ol><li>Im Browser bei ${link('https://de.scalable.capital', 'Scalable')} unter Profil › Sicherheit › „Agentic Investing“ den Zugang freischalten.</li>
      <li>${link('https://github.com/ScalableCapital/scalable-cli/releases/latest', 'Zusatzprogramm laden')}: ${win ? 'die Datei „…windows-x86_64-gnu.zip“, und in einen festen Ordner entpacken.' : 'die Datei „…macos-universal2.pkg“, und installieren.'}</li>
      <li><button data-sc="programm">${win ? 'scalable-cli.exe auswählen …' : 'Programm „sc“ auswählen …'}</button></li></ol>`}
    ${st.programm ? `<p><button data-sc="anmelden">Anmelden …</button> <button class="primary" data-sc="abrufen"${scZuordnung().length ? '' : ' disabled'}>Scalable abrufen</button> <span class="small muted">Eine Anmeldung gilt höchstens 7 Tage.</span></p>` : ''}
    ${ids.length ? `<table class="katliste"><tr><th>Depot bei Scalable</th><th>Unterordner</th></tr>${ids.map((i) => { const x = d.find((y) => y.id === i); return `<tr><td>${x ? `${x.anzahl} Wertpapiere, ${eur(x.wert, true)}<div class="small muted">${esc(x.namen.join(', '))}</div>` : `<span class="small muted">${esc(i)}</span>`}</td><td><select data-scdepot="${esc(i)}"><option value="">(nicht abrufen)</option>${B.konten.filter((k) => k.ordner && ['depot', 'avd', 'kinder'].includes(k.typ)).map((k) => `<option value="${esc(k.ordner)}"${zu[i] === k.ordner ? ' selected' : ''}>${esc(k.name || k.ordner)}</option>`).join('')}</select></td></tr>`; }).join('')}</table>` : ''}
    <p class="small muted">Die Ordergebühr und Kontostände liefert der Abruf nicht, sie kommen weiter aus den PDF-Unterlagen. Schon eingelesene Käufe werden erkannt und nicht doppelt gezählt.</p>`);
}
async function scalableKlick(was) {
  const knoepfe = document.querySelectorAll('[data-sc]'); knoepfe.forEach((b) => (b.disabled = true));
  try {
    if (was === 'programm') await call('scalable-programm');
    if (was === 'anmelden') await scalableAnmelden();
    if (was === 'abrufen') await scalableAbrufen();
  } catch (e) { toast(e.message); }
  render();
}
// Wann wurde je Depot und Konto zuletzt importiert?
function importKarte() {
  const st = Kern.importStand(B); if (!st.length) return '';
  const grenze = new Date(Date.now() - 92 * 864e5).toISOString().slice(0, 10);
  return karte('Letzter Import je Depot und Konto', `<div class="tablewrap"><table><tr><th>Depot / Konto</th><th>Letzter Import</th><th>Daten bis</th><th></th></tr>
    ${st.map((o) => `<tr><td>${esc(o.name)}</td><td>${dat(o.importiert)}${o.abruf && o.abruf === o.importiert ? ' <span class="small muted">Online-Abruf</span>' : ''}</td><td>${o.bis ? dat(o.bis) : '–'}</td><td>${o.importiert < grenze ? '<span class="badge warn">über 3 Monate her</span>' : ''}</td></tr>`).join('')}</table></div>
    ${scZuordnung().length ? '<p><button data-sc="abrufen">Scalable abrufen</button></p>' : ''}
    ${methode('Letzter Import: Tag, an dem zuletzt eine neue Unterlage dazukam. „Daten bis“: jüngste Buchung oder jüngster Auszug. Werden alte Dateien nur neu ausgewertet, ändert sich das Datum nicht.')}`);
}

// Kurse online (Börse Frankfurt, Bitcoin über Kraken)
// Automatischer iPhone-Export nach Einlesen und Kursabruf (nur wenn eingerichtet)
async function autoExport() {
  try { const pfad = await call('auto-export-schreiben', Tresor.exportInhalt(B)); if (pfad) $('fortschritt').textContent = 'iPhone-Export aktualisiert'; }
  catch (e) { toast('iPhone-Export: ' + e.message); }
}

// Automatische Sicherung nach dem Einlesen und beim Start, wenn die letzte älter als 7 Tage ist (nur wenn eingerichtet)
async function autoSicherung(nurWennAlt = false) {
  try {
    const st = await call('auto-sicherung-status');
    if (!st || (nurWennAlt && st.zuletzt && Date.now() - Date.parse(st.zuletzt) < 7 * 864e5)) return;
    await call('auto-sicherung-schreiben', B);
  } catch (e) { toast('Automatische Sicherung: ' + e.message); }
}

async function kurseHolen(still = false) {
  if (!B.einst || B.einst.online === false) { if (!still) toast('Online-Kurse sind in den Einstellungen ausgeschaltet.'); return; }
  const heute = new Date().toISOString().slice(0, 10);
  const auftraege = Kern.kursAuftraege(B, heute);
  const divAuftraege = B.einst.eodhdKey ? Kern.dividendenAuftraege(B, heute) : [];
  if (!auftraege.length && !divAuftraege.length) { if (!still) toast('Kurse sind aktuell.'); return; }
  $('btnKurse').disabled = true;
  try {
    const erg = await call('kurse-online', auftraege, heute, { key: B.einst.eodhdKey || '', symbole: B.einst.symbole || {}, dividenden: divAuftraege });
    B.einst.symbole = { ...(B.einst.symbole || {}), ...(erg.symbole || {}) };
    Kern.uebernehmeKurse(B, erg);
    geaendert(); render();
    const nOk = Object.keys(erg.kurse).length; const nF = Object.keys(erg.fehler).length;
    if (!still || nF) toast(`Kurse aktualisiert: ${nOk}` + (nF ? `, ohne Kurs: ${nF} (siehe Prüfbericht)` : ''));
  } catch (e) { toast('Kurse: ' + e.message); }
  finally { $('btnKurse').disabled = false; $('fortschritt').textContent = ''; }
  await autoExport();
}

const veraltet = () => Object.values(B.dateien).filter((d) => d.pfad && d.leser !== Kern.LESER_VERSION).length;
const splitText = (f) => (f >= 1 ? `${zahlKurz(f)}:1` : `1:${zahlKurz(1 / f)}`);
const zahlKurz = (x) => String(Math.round(x * 1000) / 1000).replace('.', ',');

// ======================================================================
// Prüfbericht
// ======================================================================
function renderPruefung() {
  const p = B.protokoll[0];
  const dateien = Object.entries(B.dateien);
  if (!dateien.length) {
    return karte('Willkommen', `<p>Das Programm liest deine Original-Unterlagen aus einem Ordner mit je einem Unterordner pro Konto (z. B. <code>ING Konto</code>, <code>Scalable Felix</code>, <code>TR</code>). Alles bleibt auf diesem Rechner.</p>
      <p>Ordner: <b>${esc(B.ordner || '(noch nicht gewählt)')}</b> <button class="link" id="ordnerWahl">ändern</button></p>
      <p><button class="primary" id="ersteEinlesen">Jetzt einlesen</button></p>`);
  }
  let h = '';
  if (p) {
    h += `<div class="kpis">${kpi('Neue Dokumente', p.neu.length, (p.neuGelesen || []).length ? `${p.neuGelesen.length} neu ausgewertet` : '')}${kpi('Neue Buchungen', p.buchungen)}${kpi('Wertpapier-Buchungen', p.trades)}${kpi('Näherungen ersetzt', p.naeherungErsetzt)}${kpi('Duplikate ignoriert', p.duplikate.length)}${kpi('Korrekturen', p.ersetzt.length)}</div>`;
    const liste = (t, xs) => (xs.length ? `<p><b>${t}:</b> ${xs.slice(0, 12).map(esc).join(', ')}${xs.length > 12 ? ` und ${xs.length - 12} weitere` : ''}</p>` : '');
    h += karte(`Letzter Import (${new Date(p.zeit).toLocaleString('de-DE')})`, liste('Gleicher Kauf oder Verkauf am selben Tag nur einmal gezählt, bitte prüfen', p.moeglichDoppelt || []) + liste('Ersetzt durch Korrektur', p.ersetzt) + liste('Duplikate', p.duplikate) + liste('Nicht erkannt', p.fehler) + liste('Ohne Buchungen übersprungen', p.uebersprungen) || '<p class="muted">Keine Auffälligkeiten.</p>');
  }
  if (veraltet()) h += `<div class="hinweis">Das Einlesen wurde verbessert. Einmal auf „Neue Unterlagen einlesen“ klicken, dann werden ${veraltet()} vorhandene Dateien neu ausgewertet. Eigene Kategorien und Einstände bleiben.</div>`;
  h += importKarte();
  if (R.splitVerdacht.length) h += karte('Möglicher Aktiensplit', `<p class="small muted">Der Kurs ist von einem Handelstag zum nächsten um einen glatten Faktor gesprungen. War es ein Split, rechnet das Programm ältere Stückzahlen und Kurse um.</p>
    ${R.splitVerdacht.map((s, i) => `<div class="hinweis">${esc(s.name)} am ${dat(s.datum)}: ${eur(s.von)} auf ${eur(s.auf)} (${splitText(s.faktor)}) <button class="mini" data-splitja="${i}">Split übernehmen</button> <button class="mini" data-splitnein="${i}">kein Split</button></div>`).join('')}`);
  // Abgleich
  const ab = R.abgleich;
  h += karte('Bestand gegen Depotauszug', ab.length ? `<div class="tablewrap"><table><tr><th>Depot</th><th>Wertpapier</th><th>Stichtag</th><th class="num">Auszug</th><th class="num">berechnet</th><th class="num">Differenz</th><th></th></tr>
    ${ab.map((a) => `<tr><td>${esc(a.ordner)}</td><td>${esc(a.name || a.isin)}${a.weitere && a.weitere.length ? `<div class="small muted">inkl. ${esc(a.weitere.join(', '))}</div>` : ''}</td><td>${dat(a.datum)}</td><td class="num">${stk(a.auszug)}</td><td class="num">${stk(a.berechnet)}</td><td class="num ${a.ok ? '' : 'neg'}">${a.ok ? '' : stk(a.diff)}</td><td>${a.ok ? '<span class="badge">✓ stimmt</span>' : a.unsicher ? '<span class="badge">Stichtage verschieden</span>' : '<span class="badge warn">⚠ Abweichung</span>'}</td></tr>`).join('')}</table></div>
    ${methode('Zu jedem Depotauszug wird der Bestand aus allen Buchungen bis zum Stichtag berechnet. Abweichungen über 0,001 Anteile werden gemeldet – meist fehlt dann eine Abrechnung oder ein Kontoauszug. Stückzahlen aus Scalable-Kontoauszügen (nur 2 Nachkommastellen) werden vorher an den Depotauszug angeglichen.')}` : '<p class="muted">Noch keine Depotauszüge eingelesen.</p>');
  const hin = [...R.hinweise];
  if (R.luecken.length || hin.length || R.kartenFehlend.length) {
    h += karte('Hinweise und Lücken', `${hin.map((x) => `<div class="hinweis">${esc(x)}</div>`).join('')}
      ${R.luecken.map((l) => `<div class="hinweis">${esc(l.art)}: ${esc(l.text)}</div>`).join('')}
      ${R.kartenFehlend.length ? `<div class="hinweis">Kreditkarten: ${R.kartenFehlend.length} Abbuchungen ohne zugehörige Abrechnung (zählen vorläufig als Sammelposten), z. B. ${R.kartenFehlend.slice(0, 4).map((b) => `${dat(b.datum)} ${eur(b.betrag)}`).join(', ')}.</div>` : ''}`);
  }
  // Dateien je Ordner
  const proOrdner = {};
  for (const [hsh, d] of dateien) (proOrdner[d.ordner || '(Hauptordner)'] = proOrdner[d.ordner || '(Hauptordner)'] || []).push({ hsh, ...d });
  h += karte('Eingelesene Unterlagen', `<p class="small muted">Ordner: ${esc(B.ordner)} · <button class="link" id="ordnerWahl">ändern</button> · <button class="link" id="allesNeu">alles neu einlesen</button></p>
    ${Object.entries(proOrdner).sort().map(([o, ds]) => `<details><summary><b>${esc(o)}</b> – ${ds.length} Dateien${ds.some((d) => d.art === 'unbekannt' || d.art === 'fehler') ? ' <span class="badge warn">nicht alle erkannt</span>' : ''}</summary>
      <table><tr><th>Datei</th><th>Bank</th><th>Art</th><th>Status</th><th></th></tr>${ds.sort((a, b) => a.datei.localeCompare(b.datei)).map((d) => `<tr><td>${esc(d.datei)}</td><td>${esc(d.bank)}</td><td>${esc(d.art)}</td><td class="small">${d.ersetztDurch ? 'ersetzt durch Korrektur' : esc((d.hinweise || []).join(' '))}</td><td>${d.pfad ? `<button class="mini" data-oeffnen="${esc(d.pfad)}">öffnen</button>` : ''} ${d.art === 'unbekannt' ? `<button class="mini" data-roh="${esc(d.pfad)}">Text</button>` : ''}</td></tr>`).join('')}</table></details>`).join('')}`);
  return h;
}

// ======================================================================
// Depot-Auswertung
// ======================================================================
function zeitraumStart(z, erster) {
  const h = new Date();
  const iso = (d) => d.toISOString().slice(0, 10);
  if (z === '6m') return iso(new Date(h.getFullYear(), h.getMonth() - 6, 1));
  if (z === '1j') return iso(new Date(h.getFullYear() - 1, h.getMonth(), 1));
  if (z === 'ytd') return `${h.getFullYear()}-01-01`;
  if (z === '2024') return '2024-01-01';
  if (/^\d{4}-\d{2}$/.test(z)) return z + '-01';
  return erster;
}

// ---------- gemeinsame Analyse-Bausteine (Depot und Kinder) ----------
function heatmapKarte(mr, titel) {
  const jahre = [...new Set(mr.monate.map((m) => m.monat.slice(0, 4)))].sort();
  const farbeR = (r) => { if (r == null) return ''; const a = Math.min(1, Math.abs(r) / 0.1); return r >= 0 ? `background:rgba(37,125,224,${0.12 + a * 0.6})` : `background:rgba(236,70,71,${0.12 + a * 0.6})`; };
  return karte(titel, jahre.length ? `<table class="heat"><tr><th></th>${['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'].map((m) => `<th class="num">${m}</th>`).join('')}<th class="num">Jahr</th></tr>
    ${jahre.map((y) => `<tr><td><b>${y}</b></td>${Array.from({ length: 12 }, (_, i) => { const m = mr.monate.find((x) => x.monat === `${y}-${String(i + 1).padStart(2, '0')}`); return `<td class="num" style="${farbeR(m && m.r)}">${m ? pct(m.r) : ''}</td>`; }).join('')}<td class="num"><b>${pct(mr.jahre[y])}</b></td></tr>`).join('')}</table>
    ${methode('Monatsrendite nach Modified Dietz: (Endwert − Anfangswert − Zuflüsse) / (Anfangswert + zeitgewichtete Zuflüsse). Jahresrendite = verkettete Monatsrenditen. Mit Tageskursen (Kurse online) genau, sonst eine Näherung aus den Kursen der Unterlagen.')}` : '<p class="muted">Zu wenig Daten.</p>');
}
const balkenTabelle = (liste, gesamt, n = 12) => `<table>${liste.slice(0, n).map((e) => `<tr><td>${esc(e.name)}</td><td style="width:40%"><div style="height:8px;border-radius:4px;background:var(--s1);width:${Math.max(1, Math.min(100, e.wert / (liste[0].wert || 1) * 100))}%"></div></td><td class="num">${eur(e.wert, true)}</td><td class="num">${pct(e.wert / gesamt)}</td></tr>`).join('')}</table>`;
function lookThroughKarten(lt, kompakt = false) {
  if (!lt.gesamt) return '';
  let h = `<div class="kpis">${kpi('Wert', eur(lt.gesamt, true))}${kpi('Exposure', eur(lt.exposure, true), lt.exposure > lt.gesamt + 1 ? 'höher als der Wert wegen Hebel' : '')}${kpi('Aufgeschlüsselt', pct(lt.abdeckung), lt.ohne.length ? 'ohne Holdings-Datei: ' + lt.ohne.map((o) => o.name).join(', ') : 'alle ETFs')}${kpi('Einzeltitel', String(lt.titel.length))}</div>`;
  h += karte(`Größte Einzelpositionen (Top ${kompakt ? 10 : 30})`, `<table><tr><th>Titel</th><th class="num">Exposure</th><th class="num">Anteil am Wert</th><th>enthalten in</th></tr>${lt.titel.slice(0, kompakt ? 10 : 30).map((t) => `<tr><td>${esc(t.name)}</td><td class="num">${eur(t.wert, true)}</td><td class="num">${pct(t.wert / lt.gesamt)}</td><td class="small muted">${esc(t.quellen.join(', '))}</td></tr>`).join('')}</table>`);
  h += `<div class="grid2">${karte('Länder', balkenTabelle(lt.laender, lt.gesamt))}${karte('Sektoren', balkenTabelle(lt.sektoren, lt.gesamt))}</div>`;
  return h;
}

// ======================================================================
// Look-through
// ======================================================================
const HOLDINGS_LINKS = {
  IE00B4L5Y983: 'https://www.ishares.com/de/privatanleger/de/produkte/251882/',
  IE00B6R52259: 'https://www.ishares.com/de/privatanleger/de/produkte/251850/',
  IE00B3RBWM25: 'https://www.vanguard.co.uk/professional/product/etf/equity/9505/IE00B3RBWM25',
  IE00BK5BQT80: 'https://www.vanguard.co.uk/professional/product/etf/equity/9505/IE00B3RBWM25',
  FR0010755611: 'https://www.ishares.com/de/privatanleger/de/produkte/253740/',
  IE0009DRDY20: 'https://www.amundietf.de',
  IE0001UQQ933: 'https://www.lgim.com',
};
const HOLDINGS_HINWEIS = { FR0010755611: 'Swap-ETF: MSCI-USA-Liste von iShares nehmen, Faktor 2', IE00BK5BQT80: 'gleiche Datei wie Vanguard Dist', IE0009DRDY20: 'auf amundietf.de nach ISIN suchen › Zusammensetzung', IE0001UQQ933: 'auf lgim.com nach ISIN suchen › Holdings' };
function renderLook() {
  const pos = [...R.positionen, ...(ui.lookKinder ? R.kinder.flatMap((k) => k.positionen) : [])];
  if (!pos.some((p) => p.wert > 0.5)) return leer('Noch keine Depots eingelesen.');
  const lt = Kern.lookThrough(B, pos, window.Holdings);
  const dateien = Object.entries(B.holdings || {});
  let h = `<div class="toolbar"><label class="small"><input type="checkbox" id="lookKinder" ${ui.lookKinder ? 'checked' : ''}> Kinder-Depots einbeziehen</label></div>`;
  h += lookThroughKarten(lt);
  h += karte('Holdings-Dateien zuordnen', `<p class="small muted">Dateien in den Ordner <b>Finanzen › Holdings</b> legen (CSV oder Excel, so wie vom Anbieter heruntergeladen) und „Neue Unterlagen einlesen“. Die Zuordnung zum ETF passiert automatisch über ISIN oder Fondsnamen; hier lässt sie sich ändern. Ein Update pro Quartal reicht.</p>
    <table><tr><th>ETF</th><th class="num">Wert</th><th>Holdings-Datei</th><th>Stand</th><th class="num">Faktor</th><th>Download</th></tr>
    ${lt.zuordnung.filter((z) => z.isin !== 'BTC').map((z) => { const cfg = (B.lookthrough || {})[z.isin] || {}; return `<tr><td>${esc(z.name)}<div class="small muted">${esc(z.isin)}</div></td><td class="num">${eur(z.wert, true)}</td>
      <td><select data-ltdatei="${esc(z.isin)}"><option value="">automatisch${!cfg.datei && z.dateiName ? ' (' + esc(z.dateiName) + ')' : ''}</option><option value="-"${cfg.datei === '-' ? ' selected' : ''}>nicht aufschlüsseln</option>${dateien.map(([hsh, d]) => `<option value="${hsh}"${cfg.datei === hsh ? ' selected' : ''}>${esc(d.datei)}</option>`).join('')}</select></td>
      <td>${z.stand ? dat(z.stand) : (z.dateiName ? '' : '<span class="badge warn">fehlt</span>')}</td>
      <td class="num"><input class="num" style="width:50px" data-ltfaktor="${esc(z.isin)}" value="${String(z.faktor).replace('.', ',')}"></td>
      <td>${HOLDINGS_LINKS[z.isin] ? `<button class="mini" data-link="${HOLDINGS_LINKS[z.isin]}">Seite öffnen</button>` : ''}<div class="small muted">${esc(HOLDINGS_HINWEIS[z.isin] || '')}</div></td></tr>`; }).join('')}</table>
    ${methode('Exposure je Titel = Wert des ETFs × Faktor (2 bei Hebel-ETFs) × Gewicht des Titels im ETF (auf 100 % normiert). Gleiche Firmen aus verschiedenen ETFs werden über ISIN bzw. bereinigten Namen zusammengefasst. Bitcoin und ETFs ohne Datei erscheinen als eigene Zeile.')}`);
  return h;
}

// ======================================================================
// Verkaufsrechner
// ======================================================================
// Noch freier Sparer-Pauschbetrag für einen Verkauf in diesem Depot: Auftrag minus genutzt, ohne Aufträge der freie Rest insgesamt
function freiFuerVerkauf(p) {
  if (p.isin === 'BTC') return 0;
  if (p.gruppe !== 'Depot' && !p.steuerMir) return 1000; // Kinder haben einen eigenen Pauschbetrag, außer das Depot läuft auf den eigenen Namen
  const K = steuerKontext();
  if (K.ausgeblendet.has(p.ordner)) return K.fsa[p.ordner] || 1000;
  if (Object.values(K.fsa).some((x) => x > 0)) return Math.max(0, (K.fsa[p.ordner] || 0) - Math.max(0, K.genutzt[p.ordner] || 0));
  return Math.max(0, K.freibetrag - K.ordner.reduce((s, o) => s + Math.max(0, K.genutzt[o] || 0), 0));
}
function steuerOpt(p) {
  const st = B.einst.steuer || {};
  const krypto = p.isin === 'BTC';
  return {
    kurs: ui.vkKurs != null ? ui.vkKurs : p.kurs,
    gebuehr: st.gebuehr ?? 1,
    pauschbetrag: ui.vkFrei != null ? ui.vkFrei : freiFuerVerkauf(p),
    kirchensteuer: st.kirchensteuer ?? 0,
    teilfreistellung: krypto ? 0 : ((st.tf || {})[p.isin] ?? Analyse.tfStandard(p.isin, p.name)),
    krypto, steuersatz: st.steuersatz ?? 0.42,
  };
}
function renderVerkauf() {
  const alle = [...R.positionen.map((p) => ({ ...p, gruppe: 'Depot' })), ...R.kinder.flatMap((k) => k.positionen.map((p) => ({ ...p, gruppe: 'Kind ' + k.name, steuerMir: !!k.steuerMir })))].filter((p) => p.stueck > 1e-6 && !Kern.istAvd(B, p.ordner));
  if (!alle.length) return leer('Keine Bestände vorhanden (Altersvorsorgedepots werden hier nicht simuliert).');
  const key = (p) => p.gruppe + '|' + p.ordner + '|' + p.isin;
  const p = alle.find((x) => key(x) === ui.vkPos) || alle[0];
  ui.vkPos = key(p);
  const o = steuerOpt(p);
  const lots = p.lots || [];
  let r = null;
  if (ui.vkModus === 'netto' && ui.vkNetto > 0) r = Kern.stueckFuerNetto(lots, ui.vkNetto, o);
  else if (ui.vkStueck > 0) r = Kern.verkaufSimulieren(lots, ui.vkStueck, o);
  const st = B.einst.steuer || {};
  let h = karte('Verkauf simulieren', `<div class="formgrid">
    <label>Position <select id="vkPos">${alle.map((x) => `<option value="${esc(key(x))}"${key(x) === ui.vkPos ? ' selected' : ''}>${esc(x.gruppe)} · ${esc(x.ordner)} · ${esc(x.name)} (${stk(x.stueck)} Stk., ${eur(x.wert, true)})</option>`).join('')}</select></label>
    <label>Kurs je Anteil <input class="num" id="vkKurs" value="${nf2.format(o.kurs)}"> <span class="small muted">${p.kursDatum ? 'Stand ' + dat(p.kursDatum) : ''}</span></label>
    <label><input type="radio" name="vkModus" value="stueck" ${ui.vkModus !== 'netto' ? 'checked' : ''}> Stückzahl verkaufen <input class="num" id="vkStueck" value="${ui.vkStueck ? String(ui.vkStueck).replace('.', ',') : ''}" placeholder="z. B. 10"> <button class="mini" id="vkAlles">alles</button></label>
    <label><input type="radio" name="vkModus" value="netto" ${ui.vkModus === 'netto' ? 'checked' : ''}> Gewünschter Nettobetrag <input class="num" id="vkNetto" value="${ui.vkNetto ? nf2.format(ui.vkNetto) : ''}" placeholder="z. B. 5.000"> €</label>
  </div>
  <details class="small" style="margin-top:8px"><summary>Steuer-Einstellungen</summary><div class="formgrid">
    <label>Verbleibender Sparer-Pauschbetrag <input class="num" id="vkFrei" value="${nf2.format(o.pauschbetrag)}"> € <span class="muted">(${ui.vkFrei != null ? 'von Hand, leeren = automatisch' : p.gruppe === 'Depot' || p.steuerMir ? 'Freistellungsauftrag dieses Depots minus schon genutzt, siehe Steuern' : 'Kind: eigener Pauschbetrag von 1.000 €'})</span></label>
    <label>Kirchensteuer <select data-steuer="kirchensteuer">${[[0, 'keine'], [8, '8 % (BY, BW)'], [9, '9 %']].map(([v, t]) => `<option value="${v}"${+o.kirchensteuer === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>Teilfreistellung für dieses Wertpapier <select data-steuertf="${esc(p.isin)}"${o.krypto ? ' disabled' : ''}>${[[0.3, '30 % (Aktien-ETF)'], [0.15, '15 % (Mischfonds)'], [0, '0 %']].map(([v, t]) => `<option value="${v}"${o.teilfreistellung === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>Ordergebühr <input class="num" data-steuer="gebuehr" value="${nf2.format(o.gebuehr)}"> €</label>
    <label>Persönlicher Steuersatz (nur Bitcoin unter 1 Jahr) <input class="num" data-steuer="steuersatz" value="${String(Math.round((st.steuersatz ?? 0.42) * 100))}"> %</label>
  </div></details>`);
  if (r) {
    h += `<div class="kpis">${kpi('Stückzahl', stk(r.stueck), r.fehlt > 1e-6 ? 'mehr als im Bestand' : (r.zuWenig ? 'Gesamter Bestand reicht nicht für den Wunschbetrag' : ''), r.zuWenig ? 'neg' : '')}${kpi('Erlös brutto', eur(r.erloes))}${kpi('Gewinn (FIFO)', eur(r.gewinn), 'Einstand ' + eur(r.einstand), vz(r.gewinn))}${kpi('Steuer', eur(r.steuer), 'steuerpflichtig ' + eur(r.steuerpflichtig))}${kpi('Netto', eur(r.netto), 'nach Steuer und ' + eur(r.gebuehr) + ' Gebühr')}</div>`;
    h += karte('Verkaufte Tranchen (FIFO, älteste zuerst)', `<table><tr><th>Kauf am</th><th class="num">Stück</th><th class="num">Einstand je Stück</th><th class="num">Einstand</th><th class="num">Erlös</th><th class="num">Gewinn</th>${o.krypto ? '<th>Haltedauer</th>' : ''}</tr>${r.lots.map((l) => `<tr><td>${dat(l.datum)}</td><td class="num">${stk(l.stueck)}</td><td class="num">${eur(l.preis)}</td><td class="num">${eur(l.einstand)}</td><td class="num">${eur(l.erloes)}</td><td class="num ${vz(l.gewinn)}">${eur(l.gewinn)}</td>${o.krypto ? `<td>${l.ueberEinJahr ? 'über 1 Jahr (steuerfrei)' : 'unter 1 Jahr'}</td>` : ''}</tr>`).join('')}</table>
      <p class="small muted">${esc(r.erklaerung)} ${r.pauschbetragVerbraucht ? 'Davon verbraucht der Verkauf ' + eur(r.pauschbetragVerbraucht) + ' Pauschbetrag.' : ''} Nicht berücksichtigt: bereits versteuerte Vorabpauschalen (senken die Steuer leicht) und Verluste aus dem Verlusttopf. Die Bank rechnet FIFO je Depot.</p>`);
  }
  return h;
}

function renderDepot() {
  if (!R.positionen.length) return leer('Noch keine Depot-Unterlagen eingelesen. Oben auf „Neue Unterlagen einlesen“ klicken.');
  const g = R.gesamt; const l = R.letzte12;
  const gruppen = Object.keys(R.depotSummen).sort((a, b) => R.depotSummen[b].wert - R.depotSummen[a].wert);
  const farbe = Object.fromEntries(gruppen.map((x, i) => [x, FARBEN[i % 8]]));
  let h = `<div class="kpis">
    ${kpi('Depotwert', eur(g.wert, true))}
    ${kpi('Einstand', eur(g.einstand, true))}
    ${kpi('Kursgewinn', eur(g.kursgewinn, true), pct(g.kursgewinnPct), vz(g.kursgewinn))}
    ${kpi('Gesamtgewinn', eur(g.gesamtgewinn, true), pct(g.gesamtgewinnPct) + ' auf netto investiert', vz(g.gesamtgewinn))}
    ${kpi('IZF', pct(g.izf), 'pro Jahr')}
    ${kpi('Netto investiert', eur(g.nettoInvestiert, true))}
    ${kpi('Volatilität', pct(R.risikoDepot.vola), 'pro Jahr, aus Monatsrenditen')}
  </div>
  <div class="kpis">
    ${kpi('Realisiert (12 M)', eur(l.realisiert, true), 'seit Beginn ' + eur(g.realisiert, true), vz(l.realisiert))}
    ${kpi('Dividenden (12 M)', eur(l.dividenden, true), 'seit Beginn ' + eur(g.dividenden, true) + (g.dividenden - g.dividendenAusgezahlt > 0.5 ? ' · davon wieder angelegt ' + eur(g.dividenden - g.dividendenAusgezahlt, true) : ''))}
    ${kpi('Gebühren (12 M)', eur(l.gebuehren, true), 'seit Beginn ' + eur(g.gebuehren, true))}
    ${kpi('Netto neu angelegt (12 M)', eur(l.nettoNeu, true), 'seit Beginn ' + eur(g.nettoInvestiert, true))}
  </div>`;
  h += `<div class="grid2">
    ${karte('Aufteilung nach Depot', `<div class="donutwrap"><div id="chRing"></div><table>${gruppen.map((x) => `<tr><td><span class="dot" style="background:${farbe[x]}"></span>${esc(x)}</td><td class="num">${eur(R.depotSummen[x].wert, true)}</td><td class="num">${pct(R.depotSummen[x].wert / g.wert)}</td></tr>`).join('')}</table></div>`)}
    ${karte('Kurse', `<table><tr><th>Wertpapier</th><th class="num">Kurs</th><th>Stand</th><th>Quelle</th></tr>${R.wertpapiere.map((w) => `<tr><td>${esc(w.name)}</td><td class="num">${eur(w.kurs)}</td><td>${dat(w.kursDatum)}</td><td class="small muted">${esc(w.kursQuelle)}</td></tr>`).join('')}</table><p class="small muted">Schlusskurse der Börse Frankfurt (sonst Xetra) über EODHD, Bitcoin über Kraken. ${B.kurseOnline ? 'Zuletzt abgerufen: ' + new Date(B.kurseOnline.stand).toLocaleString('de-DE') + '.' : 'Noch nicht abgerufen.'} Fehlt ein aktueller Kurs, bleibt der letzte bekannte stehen; von Hand setzen unter „Wertpapier-Buchungen“.</p>`)}
  </div>`;
  const zeile = (name, s) => `<tr><td>${esc(name)}</td><td class="num">${eur(s.wert, true)}</td><td class="num">${eur(s.einstand, true)}</td><td class="num ${vz(s.kursgewinn)}">${eur(s.kursgewinn, true)}</td><td class="num ${vz(s.kursgewinn)}">${pct(s.kursgewinnPct)}</td><td class="num ${vz(s.realisiert)}">${eur(s.realisiert, true)}</td><td class="num">${eur(s.dividenden, true)}</td><td class="num ${vz(s.gesamtgewinn)}">${eur(s.gesamtgewinn, true)}</td><td class="num">${pct(s.izf)}</td></tr>`;
  h += karte('Je Depot', `<table><tr><th>Depot</th><th class="num">Wert</th><th class="num">Einstand</th><th class="num">Kursgewinn</th><th class="num">%</th><th class="num">realisiert</th><th class="num">Dividenden</th><th class="num">Gesamtgewinn</th><th class="num">IZF</th></tr>
    ${gruppen.map((x) => zeile(x, R.depotSummen[x])).join('')}<tr class="sum">${zeile('Gesamt', g).slice(4)}</table>`);
  h += karte('Je Wertpapier (alle Depots)', `<table><tr><th>Wertpapier</th><th class="num">Anteile</th><th class="num">Kurs</th><th class="num">Wert</th><th class="num">Einstand</th><th class="num">Kursgewinn</th><th class="num">Gesamtgewinn</th><th class="num">IZF</th><th class="num" title="Schwankung pro Jahr aus Tageskursen der letzten 12 Monate">Volatilität 1 J</th><th class="num" title="größter Rückgang vom Hoch in den letzten 12 Monaten">max. Rückgang</th><th class="num">Anteil</th></tr>
    ${R.wertpapiere.filter((w) => w.wert > 0.5 || w.realisiert).map((w) => `<tr${w.teile.length ? ` class="klapp" data-wpauf="${esc(w.isin)}" title="Je Depot auf-/zuklappen"` : ''}><td>${w.teile.length ? `<span class="pfeil">${ui.wpAuf[w.isin] ? '▾' : '▸'}</span> ` : ''}${esc(w.name)}<div class="small muted">${esc(w.isin)} · ${esc([...new Set(w.depots)].join(', '))}${w.hebel ? ' · <span class="badge warn">Hebel-ETF (2x täglich)</span>' : ''}</div></td><td class="num">${stk(w.stueck)}</td><td class="num">${eur(w.kurs)}</td><td class="num">${eur(w.wert, true)}</td><td class="num">${eur(w.einstand, true)}</td><td class="num ${vz(w.kursgewinn)}">${eur(w.kursgewinn, true)}</td><td class="num ${vz(w.gesamtgewinn)}">${eur(w.gesamtgewinn, true)}</td><td class="num">${pct(w.izf)}</td><td class="num">${w.vola != null ? pct(w.vola) : '<span class="muted" title="zu wenig Tageskurse">–</span>'}</td><td class="num neg">${w.drawdown != null ? pct(w.drawdown) : ''}</td><td class="num">${pct(w.wert / g.wert)}</td></tr>${ui.wpAuf[w.isin] ? w.teile.map((t) => `<tr class="teil"><td style="padding-left:26px">${esc(t.depot)}</td><td class="num">${stk(t.stueck)}</td><td></td><td class="num">${eur(t.wert, true)}</td><td class="num">${eur(t.einstand, true)}</td><td class="num ${vz(t.kursgewinn)}">${eur(t.kursgewinn, true)}</td><td class="num ${vz(t.gesamtgewinn)}">${eur(t.gesamtgewinn, true)}</td><td class="num">${pct(t.izf)}</td><td></td><td></td><td class="num">${pct(t.wert / g.wert)}</td></tr>`).join('') : ''}`).join('')}</table>${methode('Volatilität = Standardabweichung der täglichen Kursänderungen der letzten 12 Monate, auf ein Jahr hochgerechnet. Braucht Tageskurse (Kurse online). Depot-Volatilität aus den Monatsrenditen (Modified Dietz, bis 36 Monate, ohne Bitcoin).')}`);
  // Verlauf
  const erster = R.depotTrades.map((t) => t.datum).sort()[0];
  h += karte('Netto investiert und Wert', `<div class="toolbar">
      ${[['6m', '6 M'], ['1j', '1 J'], ['ytd', 'YTD'], ['2024', 'ab 2024'], ['alles', 'alles']].map(([k, t]) => `<button class="mini${ui.depotZeitraum === k ? ' primary' : ''}" data-zr="${k}">${t}</button>`).join('')}
      <label class="small">ab Monat <input type="month" id="zrMonat" value="${/^\d{4}-\d{2}$/.test(ui.depotZeitraum) ? ui.depotZeitraum : ''}"></label>
      <span class="spacer"></span>${gruppen.map((x) => `<label class="small"><input type="checkbox" data-aus="${esc(x)}" ${ui.depotAus[x] ? '' : 'checked'}> ${esc(x)}</label>`).join('')}
    </div><div id="chVerlauf"></div>${methode('Treppenlinie: netto investiert (Käufe minus Verkäufe, ohne wieder angelegte Ausschüttungen). Gestrichelt: Wert zum Monatsende mit dem letzten bekannten Kurs bis zu diesem Tag (aus Abrechnungen und Depotauszügen). Ohne tägliche Kurse ist der Wertverlauf eine Näherung.')}`);
  h += heatmapKarte(R.monatsrenditen, 'Rendite je Monat (Modified Dietz, ohne Bitcoin)');
  h += `<div class="grid2">${karte('Käufe pro Monat nach Depot (ohne Wiederanlage, ohne Bitcoin)', '<div id="chKaeufe"></div>')}${karte('Dividenden pro Quartal', '<div id="chDiv"></div>')}</div>`;
  const dk = R.dividendenKalender;
  h += karte('Dividendenkalender', `<div id="chDivKal"></div>
    ${dk.vorschau.length ? `<h3 style="margin-top:12px">Erwartet in den nächsten 12 Monaten: ${eur(dk.summeVorschau, true)}</h3><table><tr><th>Zahltag (erwartet)</th><th>Wertpapier</th><th class="num">Betrag</th><th>Grundlage</th></tr>${dk.vorschau.map((v) => `<tr><td>${dat(v.datum)}</td><td>${esc(v.name)}<div class="small muted">${esc(v.isin)}</div></td><td class="num">${eur(v.betrag)}</td><td class="small muted">${esc(v.wie)}</td></tr>`).join('')}</table>` : '<p class="muted">Noch keine Vorschau – dafür braucht es Ausschüttungen aus den letzten 15 Monaten.</p>'}
    ${methode('Vorschau: Termine aus der Dividenden-Historie von EODHD (wöchentlich aktualisiert, mit Schlüssel), sonst aus den eigenen Ausschüttungen des Vorjahres. Betrag = Vorjahresbetrag je Anteil × heutiger Bestand. Tatsächliche Ausschüttungen können abweichen.')}`);
  h += karte('Verkäufe mit realisiertem Gewinn', R.verkaeufe.length ? `<table><tr><th>Datum</th><th>Depot</th><th>Wertpapier</th><th class="num">Stück</th><th class="num">Erlös</th><th class="num">Einstand (FIFO)</th><th class="num">Steuer</th><th class="num">Gewinn vor Steuer</th></tr>${R.verkaeufe.map((v) => `<tr><td>${dat(v.datum)}</td><td>${esc(v.ordner)}</td><td>${esc(v.name)}</td><td class="num">${stk(v.stueck)}</td><td class="num">${eur(v.erloes)}</td><td class="num">${eur(v.einstand)}</td><td class="num">${v.steuern ? eur(v.steuern) : ''}</td><td class="num ${vz(v.gewinn)}">${eur(v.gewinn)}</td></tr>`).join('')}</table>` : '<p class="muted">Keine Verkäufe.</p>');
  h += karte('Methodennotiz', `<ul class="small">
    <li><b>Bestand und Einstand</b> nach FIFO je Depot und Wertpapier; Gebühren sind im Einstand enthalten. Depotentgelte per Anteilsverkauf (VL) mindern den realisierten Gewinn.</li>
    <li><b>Netto investiert</b> = Käufe − Verkäufe, ohne wieder angelegte Ausschüttungen. Einlieferungen zählen mit ihrem Einstand aus dem abgebenden Depot.</li>
    <li><b>Gesamtgewinn</b> = Wert − netto investiert + ausgezahlte Dividenden (= Kursgewinn + realisierte Gewinne + Dividenden − Steuern auf Verkäufe). Realisierte Gewinne sind vor Steuer.</li>
    <li><b>IZF</b> (XIRR) aus allen Käufen, Verkäufen, Dividenden und dem heutigen Wert.</li>
    <li><b>Zusammenfassen</b>: Depots mit gleichem „Zusammenfassen als“ (Einstellungen) erscheinen gemeinsam; die Buchungen bleiben getrennt gespeichert.</li></ul>`);
  setTimeout(() => {
    Charts.ring($('chRing'), { teile: gruppen.map((x) => ({ name: x, wert: R.depotSummen[x].wert, farbe: farbe[x] })), format: (v) => eur(v, true), mitte: eurK(g.wert) });
    // Verlauf
    const start = zeitraumStart(ui.depotZeitraum, erster);
    const serien = [];
    let gesamtN = null; let gesamtW = null;
    for (const x of gruppen) {
      if (ui.depotAus[x]) continue;
      const ts = R.depotTrades.filter((t) => (B.konten.find((k) => k.ordner === t.ordner) || {}).gruppe === x);
      const v = Kern.verlauf(ts, R.reihe, {}).filter((p) => p.datum >= start);
      if (!v.length) continue;
      serien.push({ name: x + ' netto', farbe: farbe[x], stufe: true, punkte: v.map((p) => ({ x: Date.parse(p.datum), y: p.netto })) });
      serien.push({ name: x + ' Wert', farbe: farbe[x], gestrichelt: true, punkte: v.map((p) => ({ x: Date.parse(p.datum), y: p.wert })) });
      for (const p of v) { gesamtN = gesamtN || {}; gesamtW = gesamtW || {}; gesamtN[p.datum] = (gesamtN[p.datum] || 0) + p.netto; gesamtW[p.datum] = (gesamtW[p.datum] || 0) + p.wert; }
    }
    if (gesamtN && serien.length > 2) {
      serien.push({ name: 'Gesamt netto', farbe: 'var(--text2)', stufe: true, punkte: Object.entries(gesamtN).map(([d, y]) => ({ x: Date.parse(d), y })) });
      serien.push({ name: 'Gesamt Wert', farbe: 'var(--text2)', gestrichelt: true, punkte: Object.entries(gesamtW).map(([d, y]) => ({ x: Date.parse(d), y })) });
    }
    Charts.linie($('chVerlauf'), { serien, format: (v, kurz) => (kurz ? eurK(v) : eur(v, true)), hoehe: 300, endLabels: true });
    // Käufe pro Monat
    const monate = {}; const gr = gruppen.filter((x) => x !== 'Bitcoin');
    for (const t of R.depotTrades) {
      if (t.typ !== 'kauf' || t.wiederanlage || t.isin === 'BTC') continue;
      const x = (B.konten.find((k) => k.ordner === t.ordner) || {}).gruppe;
      const m = t.datum.slice(0, 7); monate[m] = monate[m] || {}; monate[m][x] = (monate[m][x] || 0) - t.betrag;
    }
    const ml = Object.keys(monate).sort().slice(-36);
    Charts.balken($('chKaeufe'), { labels: ml.map((m) => m.slice(5) + '/' + m.slice(2, 4)), serien: gr.map((x) => ({ name: x, farbe: farbe[x], werte: ml.map((m) => monate[m][x] || 0) })), gestapelt: true, format: (v, k) => (k ? eurK(v) : eur(v, true)), tipLabel: (i) => ml[i] });
    const dq = {}; const dw = {};
    for (const t of R.depotTrades) if (t.typ === 'dividende') { const q = Kern.quartal(t.datum); dq[q] = dq[q] || 0; dw[q] = dw[q] || 0; if (t.implizit) dw[q] += t.betrag; else dq[q] += t.betrag; }
    for (const t of R.depotTrades) if (t.typ === 'kauf' && t.wiederanlage) { const q = Kern.quartal(t.datum); if (dq[q] != null && !R.depotTrades.some((d) => d.implizit && d.datum === t.datum && d.isin === t.isin)) { const w = Math.min(dq[q], -t.betrag); dq[q] -= w; dw[q] = (dw[q] || 0) + w; } }
    const ql = Object.keys(dq).sort();
    if (ql.length) Charts.balken($('chDiv'), { labels: ql, serien: [{ name: 'wieder angelegt', farbe: 'var(--s1)', werte: ql.map((q) => dw[q] || 0) }, { name: 'ausgezahlt', farbe: 'var(--s3)', werte: ql.map((q) => dq[q] || 0) }], gestapelt: true, format: (v) => eur(v, true) });
    else $('chDiv').innerHTML = '<p class="muted">Noch keine Ausschüttungen eingelesen.</p>';
    {
      const heute = new Date(); const mon = [];
      for (let i = -12; i <= 12; i++) { const d = new Date(heute.getFullYear(), heute.getMonth() + i, 1); mon.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); }
      const vor = {}; for (const v of dk.vorschau) { const m = v.datum.slice(0, 7); vor[m] = (vor[m] || 0) + v.betrag; }
      if (mon.some((m) => dk.erhalten[m] || vor[m])) Charts.balken($('chDivKal'), { labels: mon.map((m) => m.slice(5) + '/' + m.slice(2, 4)), serien: [{ name: 'erhalten', farbe: 'var(--s1)', werte: mon.map((m) => dk.erhalten[m] || 0) }, { name: 'erwartet', farbe: 'var(--s0)', werte: mon.map((m) => vor[m] || 0) }], gestapelt: true, format: (v) => eur(v, true), tipLabel: (i) => mon[i] });
    }
  });
  return h;
}

// ======================================================================
// Kinder-Depots
// ======================================================================
function renderKinder() {
  const ks = R.kinder;
  if (!ks.some((k) => k.trades.length)) return leer('Noch keine Kinder-Sparpläne eingelesen.');
  const sel = ui.kind === 'alle' ? ks : ks.filter((k) => k.name === ui.kind);
  const s = Kern.summiere(sel.flatMap((k) => k.positionen));
  const farbe = Object.fromEntries(ks.map((k, i) => [k.name, FARBEN[i % 8]]));
  let h = `<div class="toolbar"><button class="mini${ui.kind === 'alle' ? ' primary' : ''}" data-kind="alle">Alle fünf</button>${ks.map((k) => `<button class="mini${ui.kind === k.name ? ' primary' : ''}" data-kind="${esc(k.name)}">${esc(k.name)}</button>`).join('')}</div>
  <div class="kpis">${kpi('Wert', eur(s.wert))}${kpi('Eingezahlt', eur(s.nettoInvestiert))}${kpi('Kursgewinn', eur(s.kursgewinn), pct(s.kursgewinnPct), vz(s.kursgewinn))}${kpi('IZF', pct(s.izf), 'pro Jahr')}</div>`;
  h += karte('Je Kind', `<table class="klick"><tr><th>Kind</th><th>Wertpapier</th><th>seit</th><th class="num">Raten</th><th class="num">Anteile</th><th class="num">Kurs</th><th class="num">eingezahlt</th><th class="num">Wert</th><th class="num">Gewinn</th><th class="num">IZF</th><th class="num">Volatilität 1 J</th></tr>
    ${ks.map((k) => `<tr data-kind="${esc(k.name)}" style="cursor:pointer${ui.kind === k.name ? ';background:var(--hover)' : ''}"><td><span class="dot" style="background:${farbe[k.name]}"></span><b>${esc(k.name)}</b></td><td class="small">${esc(k.name2 || k.isin)}</td><td>${dat(k.seit)}</td><td class="num">${k.raten}</td><td class="num">${stk(k.anteile)}</td><td class="num">${eur(k.kurs)}</td><td class="num">${eur(k.eingezahlt)}</td><td class="num">${eur(k.wert)}</td><td class="num ${vz(k.gesamtgewinn)}">${eur(k.gesamtgewinn)}</td><td class="num">${pct(k.izf)}</td><td class="num">${k.positionen[0] && k.positionen[0].vola != null ? pct(k.positionen[0].vola) : '–'}</td></tr>`).join('')}</table>`);
  h += karte('Steuer', `<p class="small muted">Läuft ein Depot auf deinen Namen, zählen seine Erträge zu deinem Sparer-Pauschbetrag. Mit Haken erscheint es im Reiter Steuern (Freistellungsaufträge, Vorabpauschale, Planung) und im Verkaufsrechner bei dir. Ohne Haken gilt der eigene Freibetrag des Kindes. Vorbelegt ist der Haken, wenn unter Einstellungen › Konten als Inhaber des Ordners nicht das Kind steht. Vermögen und Rendite ändern sich nicht.</p>
    ${ks.map((k, i) => `<label style="margin-right:16px;white-space:nowrap"><input type="checkbox" data-kindsteuer="${i}" ${k.steuerMir ? 'checked' : ''}> ${esc(k.name)} läuft auf mich</label>`).join('')}`);
  const ANA = [['heat', 'Rendite je Monat'], ['look', 'Look-through'], ['risiko', 'Volatilität'], ['div', 'Dividenden']];
  h += `<div class="toolbar"><span class="small muted">Analysen für ${ui.kind === 'alle' ? 'alle Kinder' : esc(ui.kind)}:</span>${ANA.map(([k, t]) => `<label class="small"><input type="checkbox" data-kana="${k}" ${ui.kinderAna[k] ? 'checked' : ''}> ${t}</label>`).join('')}</div>`;
  const kTrades = sel.flatMap((k) => k.trades);
  const kPos = sel.flatMap((k) => k.positionen);
  if (ui.kinderAna.heat) h += heatmapKarte(Kern.monatsrenditen(kTrades, R.reihe), 'Rendite je Monat (Modified Dietz)' + (ui.kind === 'alle' ? ' – alle Kinder zusammen' : ' – ' + esc(ui.kind)));
  if (ui.kinderAna.risiko) h += karte('Volatilität und Rückgang (12 Monate)', `<table><tr><th>Kind</th><th>Wertpapier</th><th class="num">Volatilität</th><th class="num">max. Rückgang</th><th class="num">Tageskurse</th></tr>${sel.flatMap((k) => k.positionen.map((p) => `<tr><td>${esc(k.name)}</td><td>${esc(p.name)}</td><td class="num">${p.vola != null ? pct(p.vola) : '–'}</td><td class="num neg">${p.drawdown != null ? pct(p.drawdown) : ''}</td><td class="num">${p.n || 0}</td></tr>`)).join('')}</table>`);
  if (ui.kinderAna.look) { const lt = Kern.lookThrough(B, kPos, window.Holdings); h += lt.gesamt ? `<h2 style="margin:18px 0 6px">Look-through ${ui.kind === 'alle' ? 'alle Kinder' : esc(ui.kind)}</h2>` + lookThroughKarten(lt, true) + karte('Holdings-Dateien', `<table><tr><th>ETF</th><th>Datei</th><th>Download</th></tr>${lt.zuordnung.map((z) => `<tr><td>${esc(z.name)}<div class="small muted">${esc(z.isin)}</div></td><td>${z.dateiName ? esc(z.dateiName) + (z.stand ? ' <span class="small muted">(Stand ' + dat(z.stand) + ')</span>' : '') : '<span class="badge warn">fehlt</span>'}</td><td>${HOLDINGS_LINKS[z.isin] ? `<button class="mini" data-link="${HOLDINGS_LINKS[z.isin]}">Seite öffnen</button>` : ''}<div class="small muted">${esc(HOLDINGS_HINWEIS[z.isin] || '')}</div></td></tr>`).join('')}</table><p class="small muted">Dateien in Finanzen › Holdings legen und „Neue Unterlagen einlesen“. Zuordnung ändern unter Look-through.</p>`) : ''; }
  if (ui.kinderAna.div) { const dk = Kern.dividendenKalender(kTrades, kPos, (B.divDaten && B.divDaten.daten) || {}, R.heute); const summe = Object.values(dk.erhalten).reduce((a, b) => a + b, 0); h += karte('Dividenden', summe || dk.vorschau.length ? `<p>Bisher erhalten: <b>${eur(summe)}</b> · erwartet in 12 Monaten: <b>${eur(dk.summeVorschau)}</b></p>` : '<p class="muted">Thesaurierende ETFs: Erträge werden im Fonds wieder angelegt, es gibt keine Ausschüttungen.</p>'); }
  h += `<div class="grid2">${karte('Verlauf eingezahlt und Wert', `<div id="chKinder"></div><p class="small muted">Jedes Kind auf eigener Skala: Auswahl oben oder Klick auf eine Zeile.</p>`)}${karte('Besonderheiten', sel.map((k) => (k.besonders.length ? `<p><b>${esc(k.name)}</b></p>${k.besonders.map((b) => `<div class="hinweis">${esc(b)}</div>`).join('')}` : '')).join('') || '<p class="muted">Keine.</p>')}</div>`;
  setTimeout(() => {
    const serien = [];
    for (const k of sel) {
      const v = Kern.verlauf(k.trades, R.reihe);
      serien.push({ name: k.name + ' eingezahlt', farbe: farbe[k.name], stufe: true, punkte: v.map((p) => ({ x: Date.parse(p.datum), y: p.netto })) });
      serien.push({ name: k.name + ' Wert', farbe: farbe[k.name], gestrichelt: true, punkte: v.map((p) => ({ x: Date.parse(p.datum), y: p.wert })) });
    }
    Charts.linie($('chKinder'), { serien, format: (v) => eur(v, true), hoehe: 280 });
  });
  return h;
}

// ======================================================================
// Budget
// ======================================================================
function renderBudget() {
  const ab = B.budgetAb || '2023-01-01';
  const kb = R.buchungen.filter((b) => b.datum >= ab);
  if (!kb.length) return leer('Noch keine Kontoauszüge eingelesen.');
  const bu = Kern.budget(kb);
  const jahre = bu.jahre;
  let h = `<div class="card"><b>Ø Ausgaben pro Monat:</b> ${jahre.map((y) => `${y}: <b>${eur(bu.j[y].ausgabenProMonat, true)}</b>${bu.j[y].monate < 12 ? ` <span class="small muted">(${bu.j[y].monate} Monate)</span>` : ''}`).join(' · ')}
    <span class="small muted"> · Stand letzter Auszug ${dat(bu.letzterAuszug)} · Budget ab <input type="date" id="budgetAb" value="${ab}"></span></div>`;
  h += `<div class="kpis">${jahre.map((y) => kpi(`Ausgaben ${y}`, eur(bu.j[y].ausgaben, true), `Sparquote ${pct(bu.j[y].sparquote)} · ohne Einmaleffekte ${pct(bu.j[y].sparquoteOhneEinmal)}`)).join('')}${kpi('Gespart & investiert', eur(jahre.reduce((s, y) => s + bu.j[y].sparen, 0), true), 'Sparpläne ING, Scalable')}</div>`;
  h += karte('Jahresbilanz', `<table><tr><th></th>${jahre.map((y) => `<th class="num">${y}</th>`).join('')}</tr>
    <tr><td>Einnahmen</td>${jahre.map((y) => `<td class="num">${eur(bu.j[y].einnahmen, true)}</td>`).join('')}</tr>
    <tr><td>Ausgaben</td>${jahre.map((y) => `<td class="num">${eur(bu.j[y].ausgaben, true)}</td>`).join('')}</tr>
    <tr class="sum"><td>Überschuss</td>${jahre.map((y) => `<td class="num ${vz(bu.j[y].ueberschuss)}">${eur(bu.j[y].ueberschuss, true)}</td>`).join('')}</tr>
    <tr><td>in Sparpläne</td>${jahre.map((y) => `<td class="num">${eur(bu.j[y].sparen, true)}</td>`).join('')}</tr>
    <tr><td>Sparquote</td>${jahre.map((y) => `<td class="num">${pct(bu.j[y].sparquote)}</td>`).join('')}</tr>
    <tr><td class="muted">ohne Einmaleffekte</td>${jahre.map((y) => `<td class="num muted">${pct(bu.j[y].sparquoteOhneEinmal)}</td>`).join('')}</tr></table>
    ${methode('Sparquote = (Einnahmen − Ausgaben) / Einnahmen. „Ohne Einmaleffekte“ lässt Einnahmen aus Kategorien weg, die als einmalig markiert sind (z. B. Kreditrückzahlung, Autoverkauf, Steuererstattung). Sparpläne sind weder Einnahme noch Ausgabe, sondern Teil des Überschusses.')}`);
  const quellen = Object.keys(bu.einnahmenQuelle).sort((a, b) => sumY(bu.einnahmenQuelle[b]) - sumY(bu.einnahmenQuelle[a]));
  h += karte('Einnahmen nach Quelle und Jahr', `<table><tr><th>Quelle</th>${jahre.map((y) => `<th class="num">${y}</th>`).join('')}</tr>${quellen.map((q) => `<tr><td><button class="link" data-katfilter="${esc(q)}">${esc(q)}</button></td>${jahre.map((y) => `<td class="num">${bu.einnahmenQuelle[q][y] ? eur(bu.einnahmenQuelle[q][y], true) : ''}</td>`).join('')}</tr>`).join('')}
    <tr class="sum"><td>Gesamteinnahmen</td>${jahre.map((y) => `<td class="num">${eur(bu.j[y].einnahmen, true)}</td>`).join('')}</tr></table>`);
  h += karte('Ausgaben pro Quartal', '<div id="chQ"></div>');
  const kats = Object.keys(bu.nachKat).sort((a, b) => sumY(bu.nachKat[b]) - sumY(bu.nachKat[a]));
  h += karte('Ausgaben nach Kategorie und Jahr (Ø pro Monat)', `<div id="chKatJahr"></div><table><tr><th>Kategorie</th>${jahre.map((y) => `<th class="num">${y}</th>`).join('')}</tr>${kats.map((k) => `<tr><td><button class="link" data-katfilter="${esc(k)}">${esc(k)}</button></td>${jahre.map((y) => `<td class="num">${bu.nachKat[k][y] ? eur(bu.nachKat[k][y] / bu.j[y].monate, true) : ''}</td>`).join('')}</tr>`).join('')}
    <tr class="sum"><td>Summe</td>${jahre.map((y) => `<td class="num">${eur(bu.j[y].ausgabenProMonat, true)}</td>`).join('')}</tr></table>`);
  h += karte('Ausgaben nach Kategorie und Quartal (Top 7 + Übrige)', '<div id="chKatQ"></div><div id="tabKatQ"></div>');
  h += karte('Nicht mitgezählt', `<table><tr><th>Kategorie</th><th class="num">Buchungen</th><th class="num">Summe</th><th>Hinweis</th></tr>${Object.entries(bu.nichtGezaehlt).map(([k, v]) => `<tr><td><button class="link" data-katfilter="${esc(k)}">${esc(k)}</button></td><td class="num">${v.anzahl}</td><td class="num">${eur(v.summe, true)}</td><td class="small muted">${esc({ 'Umbuchung eigene Konten': 'Überträge zwischen eigenen Konten', 'Schulfahrt (dienstlich)': 'Klassenfahrt-Gelder, Barabhebungen im Januar', 'Kreditkartenausgleich (aufgeschlüsselt)': 'Abbuchung, deren Einzelumsätze aus der Abrechnung einzeln zählen', Depotverkauf: 'Erlöse aus Depotverkäufen' }[k] || '')}</td></tr>`).join('')}</table>
    ${R.kartenFehlend.length ? `<div class="hinweis">${R.kartenFehlend.length} Kreditkarten-Abbuchungen ohne Abrechnung zählen vorläufig als „Kreditkarten (nicht aufgeschlüsselt)“.</div>` : ''}`);
  setTimeout(() => {
    const ql = Object.keys(bu.ausgabenQ).sort();
    Charts.balken($('chQ'), { labels: ql.map((q) => q.replace(' ', ' ')), serien: [{ name: 'Ausgaben', farbe: 'var(--s1)', werte: ql.map((q) => bu.ausgabenQ[q]) }], format: (v, k) => (k ? eurK(v) : eur(v, true)) });
    const top = kats.slice(0, 8);
    Charts.balken($('chKatJahr'), { labels: top.map((k) => k.split(/[ ,&(]/)[0]), serien: jahre.map((y, i) => ({ name: y, farbe: FARBEN[i % 8], werte: top.map((k) => (bu.nachKat[k][y] || 0) / bu.j[y].monate) })), format: (v) => eur(v, true), tipLabel: (i) => top[i] });
    const top7 = kats.slice(0, 7);
    const serien = top7.map((k, i) => ({ name: k, farbe: FARBEN[i], werte: ql.map((q) => bu.nachKatQ[k][q] || 0) }));
    serien.push({ name: 'Übrige', farbe: GRAU, werte: ql.map((q) => kats.slice(7).reduce((s, k) => s + (bu.nachKatQ[k][q] || 0), 0)) });
    Charts.balken($('chKatQ'), { labels: ql.map((q) => q.replace(' ', ' ')), serien, gestapelt: true, format: (v, k) => (k ? eurK(v) : eur(v, true)), hoehe: 300 });
    $('tabKatQ').innerHTML = `<div class="tablewrap" style="margin-top:10px"><table><tr><th>Kategorie</th>${ql.map((q) => `<th class="num">${q}</th>`).join('')}</tr>${serien.map((s) => `<tr><td><span class="dot" style="background:${s.farbe}"></span>${esc(s.name)}</td>${s.werte.map((v) => `<td class="num">${v ? eur(v, true) : ''}</td>`).join('')}</tr>`).join('')}</table></div>`;
  });
  return h;
}
const sumY = (o) => Object.values(o || {}).reduce((s, x) => s + x, 0);

// ======================================================================
// Buchungen (Abfragen)
// ======================================================================
function renderBuchungen() {
  const f = ui.filter;
  const t = f.text.toLowerCase();
  let xs = R.buchungen.filter((b) => (!f.kat || b.kategorie === f.kat) && (!f.jahr || b.datum.startsWith(f.jahr)) && (!f.nurStandard || b.quelle === 'Standard') && (!t || (b.empfaenger + ' ' + b.text).toLowerCase().includes(t)));
  xs = xs.sort((a, b) => b.datum.localeCompare(a.datum));
  const summe = xs.reduce((s, b) => s + b.betrag, 0);
  const jahre = [...new Set(R.buchungen.map((b) => b.datum.slice(0, 4)))].sort().reverse();
  const optKat = B.kategorien.map((k) => `<option${k.name === f.kat ? ' selected' : ''}>${esc(k.name)}</option>`).join('');
  let h = `<div class="toolbar"><input id="fText" placeholder="Empfänger oder Verwendungszweck …" value="${esc(f.text)}" style="width:280px">
    <select id="fKat"><option value="">alle Kategorien</option>${optKat}</select>
    <select id="fJahr"><option value="">alle Jahre</option>${jahre.map((y) => `<option${y === f.jahr ? ' selected' : ''}>${y}</option>`).join('')}</select>
    <label class="small"><input type="checkbox" id="fStd" ${f.nurStandard ? 'checked' : ''}> nur ohne Regel</label>
    <span class="spacer"></span><span><b>${xs.length}</b> Buchungen · Summe <b class="${vz(summe)}">${eur(summe)}</b></span></div>`;
  // Monatszusammenfassung bei Filter
  if (f.text || f.kat) {
    const m = {};
    for (const b of xs) m[b.datum.slice(0, 7)] = (m[b.datum.slice(0, 7)] || 0) + b.betrag;
    const ml = Object.keys(m).sort();
    h += karte('Monatszusammenfassung', '<div id="chMon"></div>');
    setTimeout(() => Charts.balken($('chMon'), { labels: ml.map((x) => x.slice(5) + '/' + x.slice(2, 4)), serien: [{ name: 'Summe', farbe: 'var(--s1)', werte: ml.map((x) => -m[x]) }], format: (v) => eur(-v, true), hoehe: 180, tipLabel: (i) => ml[i] }));
  }
  h += `<div class="card"><div class="tablewrap"><table><tr><th>Datum</th><th>Konto</th><th>Empfänger / Verwendungszweck</th><th class="num">Betrag</th><th>Kategorie</th><th></th></tr>
    ${xs.slice(0, 600).map((b) => `<tr><td>${dat(b.datum)}</td><td class="small">${esc(b.konto)}</td><td class="text"><div title="${esc(b.text)}"><b>${esc(b.empfaenger || b.art)}</b> <span class="muted small">${esc(b.text.slice((b.art + ' ' + b.empfaenger).length, 200))}</span></div></td><td class="num ${vz(b.betrag)}">${eur(b.betrag)}</td>
      <td><select data-kat="${b.id}">${B.kategorien.map((k) => `<option${k.name === b.kategorie ? ' selected' : ''}>${esc(k.name)}</option>`).join('')}</select> <span class="small muted" title="Quelle der Einordnung">${b.quelle === 'manuell' ? '✎' : b.quelle === 'Kartenabgleich' ? '⇄' : b.quelle === 'Standard' ? '?' : ''}</span></td>
      <td><button class="mini" data-regel="${b.id}" title="Regel aus dieser Buchung anlegen">Regel …</button></td></tr>`).join('')}</table>${xs.length > 600 ? `<p class="muted small">Erste 600 von ${xs.length} angezeigt – Filter eingrenzen.</p>` : ''}</div></div>`;
  return h;
}

// ======================================================================
// Wertpapier-Buchungen
// ======================================================================
function renderWp() {
  const t = ui.wpFilter.toLowerCase();
  const xs = R.trades.filter((x) => !t || (x.ordner + x.name + x.isin + x.typ).toLowerCase().includes(t)).sort((a, b) => b.datum.localeCompare(a.datum));
  const quelleDatei = (h) => (B.dateien[h] || {}).datei || '';
  let h = `<div class="toolbar"><input id="wpFilter" placeholder="Filter (Depot, Name, ISIN, Art) …" value="${esc(ui.wpFilter)}" style="width:280px"><span class="spacer"></span><span>${xs.length} Buchungen</span></div>`;
  h += `<div class="card"><div class="tablewrap"><table><tr><th>Datum</th><th>Depot</th><th>Art</th><th>Wertpapier</th><th class="num">Stück</th><th class="num">Kurs</th><th class="num">Betrag</th><th class="num">Gebühr</th><th>Flags</th><th>Quelle</th></tr>
    ${xs.slice(0, 800).map((x) => `<tr><td>${dat(x.datum)}</td><td class="small">${esc(x.ordner)}</td><td>${esc(x.typ)}</td><td class="small">${esc(x.name)}<div class="muted">${esc(x.isin)}</div></td><td class="num">${stk(x.stueck)}</td><td class="num">${x.kurs ? eur(x.kurs) : ''}</td><td class="num ${vz(x.betrag)}">${eur(x.betrag)}</td><td class="num">${x.gebuehren ? eur(x.gebuehren) : ''}</td>
      <td class="small">${[x.wiederanlage && 'Wiederanlage', x.naeherung && !x.angeglichen && 'Näherung', x.angeglichen && 'an Depotauszug angeglichen', x.sparplan && 'Sparplan', x.split && 'Split umgerechnet'].filter(Boolean).map((f) => `<span class="badge">${f}</span>`).join(' ')}
      ${x.typ === 'einlieferung' ? `<div>Einstand: <input class="num" data-einstand="${x.id}" value="${B.manuell.einstand[x.id] != null ? nf2.format(B.manuell.einstand[x.id]) : ''}" placeholder="aus Pool"></div>` : ''}</td>
      <td class="small"><button class="link" data-oeffnen="${esc((B.dateien[x.datei] || {}).pfad)}" title="${esc(quelleDatei(x.datei))}">${esc(quelleDatei(x.datei).slice(0, 28))}</button></td></tr>`).join('')}</table></div></div>`;
  const namen = Object.fromEntries(R.trades.map((x) => [x.isin, x.name || x.isin]));
  h += karte('Aktiensplits', `<p class="small muted">Buchungen und Kurse vor dem Split werden auf heutige Anteile umgerechnet. Aus 10 Anteilen werden bei 4:1 also 40, der gezahlte Betrag bleibt gleich.</p>
    <table><tr><th>Wertpapier</th><th>Erster Tag nach dem Split</th><th>Verhältnis</th><th></th></tr>${(B.manuell.splits || []).map((s, i) => `<tr><td>${esc(namen[s.isin] || s.isin)}<div class="small muted">${esc(s.isin)}</div></td><td>${dat(s.datum)}</td><td>${s.faktor === 1 ? 'kein Split' : splitText(s.faktor)}</td><td><button class="mini" data-splitweg="${i}">✕</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">Keine Splits eingetragen.</td></tr>'}</table>
    <p><button id="splitNeu">Split eintragen …</button></p>`);
  h += karte('Kurse von Hand', `<p class="small muted">Für Wertpapiere ohne aktuellen Kurs aus den Unterlagen (z. B. Bitcoin). Der neueste Kurs gewinnt.</p><table><tr><th>ISIN</th><th>Name</th><th class="num">Kurs (€)</th><th>Datum</th></tr>
    ${R.wertpapiere.concat(R.kinder.flatMap((k) => k.positionen.map((p) => ({ isin: p.isin, name: p.name })))).filter((w, i, a) => a.findIndex((z) => z.isin === w.isin) === i).map((w) => `<tr><td>${esc(w.isin)}</td><td>${esc(w.name)}</td><td class="num"><input class="num" data-kurs="${esc(w.isin)}" value="${B.kurse[w.isin] ? nf2.format(B.kurse[w.isin].kurs) : ''}"></td><td><input type="date" data-kursdatum="${esc(w.isin)}" value="${B.kurse[w.isin] ? B.kurse[w.isin].datum : new Date().toISOString().slice(0, 10)}"></td></tr>`).join('')}</table>`);
  return h;
}

// ======================================================================
// Kategorien & Regeln
// ======================================================================
function renderRegeln() {
  const artName = { einnahme: 'Einnahme', ausgabe: 'Ausgabe', sparen: 'Sparen', ausgeklammert: 'Ausgeklammert' };
  let h = karte('Regeln (Reihenfolge entscheidet)', `<p class="small muted">Suchbegriffe mit | trennen; Groß-/Kleinschreibung egal. „Apple Pay“ im Text wird ignoriert (Zahlungsart). Manuelle Einordnungen in „Buchungen“ haben Vorrang, danach der Kreditkartenabgleich, dann die Regeln.</p>
    <div class="tablewrap"><table class="katliste"><tr><th></th><th>Suchbegriffe</th><th>Feld</th><th>Richtung</th><th>nur Monate</th><th>außer bei</th><th>Kategorie</th><th class="num">Treffer</th><th></th></tr>
    ${B.regeln.map((r, i) => `<tr><td class="small muted">${i + 1}</td><td><input data-r="${i}" data-f="muster" value="${esc(r.muster)}"></td>
      <td><select data-r="${i}" data-f="feld"><option value="">alles</option><option value="empfaenger"${r.feld === 'empfaenger' ? ' selected' : ''}>Empfänger</option></select></td>
      <td><select data-r="${i}" data-f="richtung"><option value="">beide</option><option value="ein"${r.richtung === 'ein' ? ' selected' : ''}>Eingang</option><option value="aus"${r.richtung === 'aus' ? ' selected' : ''}>Ausgang</option></select></td>
      <td><input data-r="${i}" data-f="monate" value="${esc((r.monate || []).join(','))}" style="width:60px"></td>
      <td><input data-r="${i}" data-f="ohne" value="${esc(r.ohne || '')}" style="width:110px"></td>
      <td><select data-r="${i}" data-f="kategorie">${B.kategorien.map((k) => `<option${k.name === r.kategorie ? ' selected' : ''}>${esc(k.name)}</option>`).join('')}</select></td>
      <td class="num">${R.buchungen.filter((b) => b.quelle === 'Regel' && B.regeln.find((x) => Kern.passt(x, b)) === r).length}</td>
      <td style="white-space:nowrap"><button class="mini" data-hoch="${i}">↑</button><button class="mini" data-runter="${i}">↓</button><button class="mini" data-weg="${i}">✕</button></td></tr>`).join('')}</table></div>
    <p><button id="regelNeu">Regel hinzufügen</button> <button id="regelnStandard">Standardregeln wiederherstellen</button></p>`);
  h += karte('Kategorien', `<table class="katliste"><tr><th>Name</th><th>Art</th><th>einmalig</th><th class="num">Buchungen</th><th></th></tr>
    ${B.kategorien.map((k, i) => `<tr><td><input data-k="${i}" data-f="name" value="${esc(k.name)}"></td><td><select data-k="${i}" data-f="art">${Object.entries(artName).map(([a, t]) => `<option value="${a}"${k.art === a ? ' selected' : ''}>${t}</option>`).join('')}</select></td><td><input type="checkbox" data-k="${i}" data-f="einmalig" ${k.einmalig ? 'checked' : ''}></td><td class="num">${R.buchungen.filter((b) => b.kategorie === k.name).length}</td><td><button class="mini" data-kweg="${i}">✕</button></td></tr>`).join('')}</table>
    <p><button id="katNeu">Kategorie hinzufügen</button></p>`);
  return h;
}

// ======================================================================
// Einstellungen
// ======================================================================
function renderEinst() {
  const typen = { depot: 'Depot-Auswertung', avd: 'Altersvorsorgedepot (AVD)', kinder: 'Kinder-Depots', giro: 'Girokonto (Budget)', karte: 'Kreditkarten (Budget)', aus: 'nicht auswerten' };
  let h = karte('Finanzen-Ordner', `<p>${esc(B.ordner || '(nicht gewählt)')} <button id="ordnerWahl">Ordner wählen …</button></p><p class="small muted">Je Konto ein Unterordner. Beim Einlesen werden nur neue oder geänderte Dateien gelesen (Änderungsdatum). Doppelt abgelegte Dateien wie „(1)“ werden am Inhalt erkannt.</p>`);
  h += karte('Konten und Depots (Unterordner)', `<table class="katliste"><tr><th>Unterordner</th><th>Anzeigename</th><th>Auswertung</th><th>Zusammenfassen als</th><th>Inhaber</th></tr>
    ${B.konten.map((k, i) => `<tr><td><input data-konto="${i}" data-f="ordner" value="${esc(k.ordner)}"></td><td><input data-konto="${i}" data-f="name" value="${esc(k.name)}"></td><td><select data-konto="${i}" data-f="typ">${Object.entries(typen).map(([a, t]) => `<option value="${a}"${k.typ === a ? ' selected' : ''}>${t}</option>`).join('')}</select></td><td><input data-konto="${i}" data-f="gruppe" value="${esc(k.gruppe || '')}"></td><td><input data-konto="${i}" data-f="inhaber" value="${esc(k.inhaber || '')}"></td></tr>`).join('')}</table>
    <p><button id="kontoNeu">Unterordner hinzufügen</button></p>`);
  h += karte('Kinder', `<table class="katliste"><tr><th>Name</th><th>Unterordner</th><th>ISIN (leer = ganzes Depot)</th><th></th></tr>${B.kinder.map((k, i) => `<tr><td><input data-kindcfg="${i}" data-f="name" value="${esc(k.name)}"></td><td><select data-kindcfg="${i}" data-f="ordner"><option value="">(beliebig – nur ISIN)</option>${[...new Set([...B.konten.map((x) => x.ordner), k.ordner].filter(Boolean))].map((o) => `<option${o === k.ordner ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></td><td><input data-kindcfg="${i}" data-f="isin" value="${esc(k.isin)}"></td><td><button class="mini" data-kindweg="${i}">✕</button></td></tr>`).join('')}</table><p><button id="kindNeu">Kind hinzufügen</button></p>`);
  h += karte('Voreinstellungen', `<p>Konten, Kinder, Kategorien und Regeln als Datei laden oder speichern (z. B. für einen zweiten Rechner). Eingelesene Daten bleiben unverändert.</p>
    <p><button id="vorLaden">Voreinstellungen laden …</button> <button id="vorSpeichern">Voreinstellungen speichern …</button></p>`);
  const syms = B.einst.symbole || {};
  h += karte('Kurse online', `<p><label><input type="checkbox" id="onlineKurse" ${B.einst.online !== false ? 'checked' : ''}> Kurse beim Start (einmal am Tag) und per Knopf abrufen</label></p>
    <p>EODHD-Schlüssel: <input id="eodhdKey" type="password" value="${esc(B.einst.eodhdKey || '')}" style="width:280px" placeholder="API-Token von eodhd.com"></p>
    <p><button data-kursimport="1">Alte Kurse importieren (CSV) …</button> <span class="small muted">Einmalig für die Zeit vor dem kostenlosen EODHD-Jahr, z. B. von onvista (Historische Kurse › Download als CSV, Handelsplatz Xetra). Neue Tageskurse kommen danach weiter über EODHD.</span></p>
    <p class="small muted">Kostenlos anlegen auf eodhd.com (Registrieren › Dashboard › API-Token). Der kostenlose Tarif erlaubt 20 Abrufe am Tag und etwa ein Jahr Kursverlauf. Kurse kommen von der Börse Frankfurt, sonst von Xetra. Bitcoin kommt ohne Schlüssel von Kraken. Gesendet werden nur ISINs bzw. Kürzel, keine Beträge oder Bestände.</p>
    ${Object.keys(syms).length ? `<table class="katliste"><tr><th>ISIN</th><th>Kürzel bei EODHD</th></tr>${Object.entries(syms).map(([i, v]) => `<tr><td>${esc(i)}</td><td><input data-sym="${esc(i)}" value="${esc(v)}"></td></tr>`).join('')}</table><p class="small muted">Kürzel ändern, z. B. EUNL.XETRA statt EUNL.F. Leeren = neu suchen.</p>` : ''}`);
  h += '<div id="scKarte"></div>';
  h += karte('Hebel-ETFs', `<p><input id="hebel" value="${esc(B.hebel.join(', '))}" style="width:400px"> <span class="small muted">ISINs, die als Hebel-ETF markiert werden</span></p>`);
  h += karte('Daten', `<p>Alle Daten liegen nur auf diesem Rechner. Ins Internet geht das Programm nur für Kurse (siehe oben).</p>
    <p><span id="touchZeile"></span><button id="iphoneExport" class="primary">Für iPhone exportieren …</button> <span id="autoStatus" class="small muted"></span> <span id="sichStatus" class="small muted"></span> <button id="sichAuto">Automatisch sichern …</button> <button id="sichern">Sicherung speichern …</button> <button id="laden">Sicherung laden …</button> <button id="datenordner">Datenordner zeigen</button> <button id="zuruecksetzen">Eingelesene Daten löschen …</button></p>`);
  return h;
}

// ======================================================================
// Rendern und Ereignisse
// ======================================================================
function render() {
  const gr = gruppeVon(ui.tab).id;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.gruppe === gr));
  const fn = { uebersicht: renderUebersicht, positionen: renderPositionen, analyse: renderAnalyse, dividenden: renderDividenden, steuern: renderSteuern, vorab: renderVorab, splanung: renderSteuerPlanung, watchlist: renderWatchlist, banalyse: renderBudgetAnalyse, sankey: renderSankey, budgets: renderBudgets,
    pruefung: renderPruefung, depot: renderDepot, look: renderLook, verkauf: renderVerkauf, kinder: renderKinder, budget: renderBudget, buchungen: renderBuchungen, wp: renderWp, regeln: renderRegeln, einst: renderEinst }[ui.tab] || renderUebersicht;
  const scroll = $('main').scrollTop;
  $('main').innerHTML = subnav() + fn();
  $('main').scrollTop = scroll;
  if ($('scKarte')) call('scalable-status').then((s) => { if (s && s.plattform && $('scKarte')) $('scKarte').innerHTML = scalableKarte(s); }).catch(() => {});
  if ($('touchZeile')) call('sperre-status').then((t) => { if (t && $('touchZeile')) $('touchZeile').innerHTML = (t.verfuegbar ? `<label style="display:block;margin-bottom:8px"><input type="checkbox" id="touchAn" ${t.an ? 'checked' : ''}> Beim Start und nach dem Sperren des Macs mit Touch ID entsperren</label>` : '') + (t.verfuegbar && t.an ? '' : `<p style="margin:0 0 8px">App-Passwort: <b>${t.passwort ? 'aktiv' : 'aus'}</b> <button id="pwSetzen">${t.passwort ? 'Ändern …' : 'Festlegen …'}</button></p>`) + `<p style="margin:0 0 8px">Google Authenticator: <b>${t.totp ? 'aktiv' : 'aus'}</b> <button id="totpSetzen">${t.totp ? 'Abschalten …' : 'Einrichten …'}</button></p>`; }).catch(() => {});
  if ($('autoStatus')) call('auto-export-status').then((a) => { if ($('autoStatus')) $('autoStatus').innerHTML = a ? `Automatisch aktualisiert: ${esc(a.pfad)} · <button class="link" id="autoAus">ausschalten</button>` : ''; }).catch(() => {});
  if ($('sichStatus')) call('auto-sicherung-status').then((a) => { if (a && $('sichStatus')) $('sichStatus').innerHTML = `Sicherung automatisch in ${esc(a.ordner)}${a.zuletzt ? ', zuletzt ' + new Date(a.zuletzt).toLocaleDateString('de-DE') : ''} · <button class="link" id="sichAus">ausschalten</button>`; }).catch(() => {});
  const n = Object.keys(B.dateien).length;
  $('stand').textContent = n ? `${n} Dokumente · ${B.buchungen.length} Buchungen · ${B.trades.length} Wertpapier-Buchungen` : '';
}

$('tabs').onclick = (e) => { const t = e.target.dataset.gruppe; if (t) { ui.tab = zuGruppe(t); $('main').scrollTop = 0; render(); } };
$('btnEinlesen').onclick = () => einlesen(false);
// Sperrknopf oben rechts: sofort sperren; ohne eingerichtete Sperre zum Einrichten anbieten
if ($('btnSperren')) $('btnSperren').onclick = async () => {
  if (await call('jetzt-sperren')) return;
  const st = await call('sperre-status');
  const w = await dialog(`<h2>Sperre einrichten</h2><p>Zum Sperren brauchst du ${st.verfuegbar ? 'Touch ID oder ' : ''}ein App-Passwort. Zusätzlich kannst du Google Authenticator als zweiten Faktor nutzen.</p>`, [['Abbrechen', null], ['Google Authenticator …', 'totp'], ['App-Passwort …', 'pw', true]]);
  if (w === 'pw') return passwortDialog(false);
  if (w === 'totp') return totpDialog(false);
};
$('btnKurse').onclick = () => kurseHolen(false);

let aenderTimer;
function geaendert(neu = true) { if (neu) neuRechnen(); clearTimeout(aenderTimer); aenderTimer = setTimeout(speichern, 400); }

$('main').addEventListener('click', async (e) => {
  const d = e.target.dataset;
  const klapp = e.target.closest && e.target.closest('[data-wpauf]');
  if (klapp) { const i = klapp.dataset.wpauf; ui.wpAuf[i] = !ui.wpAuf[i]; return render(); }
  if (e.target.id === 'ersteEinlesen') return einlesen(false);
  if (e.target.id === 'allesNeu') return einlesen(true);
  if (e.target.id === 'ordnerWahl') { const w = await call('ordner-waehlen'); if (w) { B.ordner = w; geaendert(false); render(); } return; }
  if (d.oeffnen) return call('datei-oeffnen', d.oeffnen);
  if (d.roh) { const t = await call('rohtext', d.roh); return dialog(`<h2>Erkannter Text</h2><p class="small muted">Diesen Text kannst du kopieren, damit der Parser angepasst werden kann.</p><pre>${esc(t)}</pre>`); }
  if (d.zr) { ui.depotZeitraum = d.zr; return render(); }
  if (d.link) return call('link-oeffnen', d.link);
  if (e.target.id === 'vkAlles') { const el = document.getElementById('vkPos'); const p = [...R.positionen.map((x) => ({ ...x, gruppe: 'Depot' })), ...R.kinder.flatMap((k) => k.positionen.map((x) => ({ ...x, gruppe: 'Kind ' + k.name })))].find((x) => x.gruppe + '|' + x.ordner + '|' + x.isin === ui.vkPos); if (p) { ui.vkStueck = p.stueck; ui.vkModus = 'stueck'; } return render(); }
  if (d.kind) { ui.kind = d.kind; return render(); }
  if (e.target.closest && e.target.closest('tr[data-kind]')) { ui.kind = e.target.closest('tr[data-kind]').dataset.kind; return render(); }
  if (d.katfilter) { ui.filter = { text: '', kat: d.katfilter, jahr: '', nurStandard: false }; ui.tab = 'buchungen'; return render(); }
  if (d.regel) {
    const b = R.buchungen.find((x) => x.id === d.regel);
    const vorschlag = (b.empfaenger || b.text).replace(/^VISA\s+/, '').split(/\s{2,}|,/)[0].slice(0, 30).trim();
    const r = await dialog(`<h2>Regel anlegen</h2><p class="small muted">${esc(b.text.slice(0, 160))}</p>
      <label>Suchbegriffe <input name="muster" value="${esc(vorschlag)}" style="width:260px"></label>
      <label>Kategorie <select name="kategorie">${B.kategorien.map((k) => `<option${k.name === b.kategorie ? ' selected' : ''}>${esc(k.name)}</option>`).join('')}</select></label>
      <label>Richtung <select name="richtung"><option value="">beide</option><option value="ein"${b.betrag > 0 ? ' selected' : ''}>Eingang</option><option value="aus"${b.betrag < 0 ? ' selected' : ''}>Ausgang</option></select></label>
      <label class="small">Die Regel kommt an den Anfang der Liste.</label>`, [['Abbrechen', null], ['Anlegen', 'form', true]]);
    if (r && r.muster) { B.regeln.unshift({ id: 'r' + Date.now(), muster: r.muster, kategorie: r.kategorie, richtung: r.richtung || undefined }); geaendert(); render(); toast('Regel angelegt.'); }
    return;
  }
  if (d.hoch != null || d.runter != null) { const i = +(d.hoch ?? d.runter); const j = d.hoch != null ? i - 1 : i + 1; if (j >= 0 && j < B.regeln.length) { [B.regeln[i], B.regeln[j]] = [B.regeln[j], B.regeln[i]]; geaendert(); render(); } return; }
  if (d.weg != null) { B.regeln.splice(+d.weg, 1); geaendert(); return render(); }
  if (d.kweg != null) { B.kategorien.splice(+d.kweg, 1); geaendert(); return render(); }
  if (e.target.id === 'regelNeu') { B.regeln.push({ id: 'r' + Date.now(), muster: '', kategorie: 'Sonstiges' }); geaendert(false); return render(); }
  if (e.target.id === 'regelnStandard') { if (await dialog('<p>Alle Regeln durch die Standardregeln ersetzen?</p>', [['Abbrechen', false], ['Ersetzen', true, true]])) { B.regeln = Kern.REGELN.map((r, i) => ({ id: 'r' + i, ...r })); geaendert(); render(); } return; }
  if (e.target.id === 'katNeu') { B.kategorien.push({ name: 'Neue Kategorie', art: 'ausgabe' }); geaendert(false); return render(); }
  if (d.sc) return scalableKlick(d.sc);
  if (d.kursimport) return kurseImportieren();
  if (e.target.id === 'kontoNeu') { B.konten.push({ ordner: '', name: '', typ: 'depot', gruppe: '' }); geaendert(false); return render(); }
  if (d.kindweg != null) { B.kinder.splice(+d.kindweg, 1); geaendert(); return render(); }
  if (e.target.id === 'kindNeu') { B.kinder.push({ name: '', ordner: '', isin: '' }); geaendert(false); return render(); }
  if (e.target.id === 'vorLaden') {
    const v = await call('sicherung-laden', 'Voreinstellungen laden');
    if (!v) return;
    try { Kern.voreinstellungen(B, v); geaendert(); render(); toast('Voreinstellungen übernommen.'); } catch (err) { toast(err.message); }
    return;
  }
  if (e.target.id === 'vorSpeichern') {
    const f = await call('sicherung-speichern', { art: 'finanzanalyse-voreinstellungen', version: 1, konten: B.konten, kinder: B.kinder, hebel: B.hebel, kategorien: B.kategorien, regeln: B.regeln }, 'Finanzanalyse-Voreinstellungen.json');
    if (f) toast('Gespeichert: ' + f);
    return;
  }
  if (e.target.id === 'iphoneExport') {
    const f = await dialog(`<h2>Export für das iPhone</h2><p class="small">Die Datei wird mit deinem Passwort verschlüsselt (AES-256). Leg sie in iCloud Drive und öffne sie in der Web-App auf dem iPhone. Ohne das Passwort ist sie nicht lesbar – es wird nirgends gespeichert.</p>
      <p><label>Passwort <input type="password" name="pw1" autocomplete="new-password"></label></p><p><label>Wiederholen <input type="password" name="pw2" autocomplete="new-password"></label></p>
      <p><label><input type="checkbox" name="auto" checked> Nach jedem Einlesen und Kursabruf automatisch aktualisieren</label></p><p class="small muted">Dafür wird das Passwort verschlüsselt im System-Schlüsselbund dieses Rechners gespeichert (Windows: Anmeldekonto, Mac: Schlüsselbund). Die Datei wird dann immer am selben Ort überschrieben.</p>`, [['Abbrechen', null], ['Exportieren', 'form', true]]);
    if (!f) return;
    if (f.pw1 !== f.pw2) return toast('Die Passwörter stimmen nicht überein.');
    if ((f.pw1 || '').length < Tresor.MIN_LAENGE) return toast(`Bitte mindestens ${Tresor.MIN_LAENGE} Zeichen verwenden, am besten eine Passphrase aus mehreren Wörtern.`);
    try {
      toast('Verschlüssele …');
      const text = await Tresor.verschluessele(Tresor.exportInhalt(B), f.pw1);
      const pfad = await call('export-speichern', text, B.ordner);
      if (pfad && f.auto) { await call('auto-export-einrichten', f.pw1, pfad); render(); }
      if (pfad) toast('Gespeichert: ' + pfad + (f.auto ? ' · wird ab jetzt automatisch aktualisiert' : ''));
    } catch (err) { toast(err.message); }
    return;
  }
  if (e.target.id === 'totpSetzen') { const t = await call('sperre-status'); return totpDialog(t.totp); }
  if (e.target.id === 'pwSetzen') { const t = await call('sperre-status'); return passwortDialog(t.passwort); }
  if (d.splitja || d.splitnein) {
    const s = R.splitVerdacht[+(d.splitja || d.splitnein)];
    B.manuell.splits = [...(B.manuell.splits || []), { isin: s.isin, datum: s.datum, faktor: d.splitja ? s.faktor : 1 }];
    geaendert(); return render();
  }
  if (d.splitweg) { B.manuell.splits.splice(+d.splitweg, 1); geaendert(); return render(); }
  if (e.target.id === 'splitNeu') {
    const wps = [...new Map(R.trades.filter((x) => x.isin && x.isin !== 'BTC').map((x) => [x.isin, x.name || x.isin]))].sort((a, b) => a[1].localeCompare(b[1]));
    const f = await dialog(`<h2>Aktiensplit eintragen</h2><p><label>Wertpapier <select name="isin">${wps.map(([i, n]) => `<option value="${esc(i)}">${esc(n)} (${esc(i)})</option>`).join('')}</select></label></p>
      <p><label>Erster Handelstag nach dem Split <input type="date" name="datum"></label></p>
      <p>Aus <input class="num" name="alt" value="1" style="width:60px"> alten werden <input class="num" name="neu" placeholder="z. B. 4" style="width:60px"> neue Anteile</p>`, [['Abbrechen', null], ['Eintragen', 'form', true]]);
    if (!f) return;
    const faktor = zahlDe(f.neu) / zahlDe(f.alt);
    if (!f.isin || !f.datum || !(faktor > 0) || !Number.isFinite(faktor) || faktor === 1) return toast('Bitte Datum und Verhältnis angeben.');
    B.manuell.splits = [...(B.manuell.splits || []), { isin: f.isin, datum: f.datum, faktor }];
    geaendert(); return render();
  }
  if (e.target.id === 'sichAus') { await call('auto-sicherung-aus'); render(); toast('Automatische Sicherung ausgeschaltet. Vorhandene Dateien bleiben liegen.'); return; }
  if (e.target.id === 'sichAuto') {
    const f = await dialog(`<h2>Automatisch sichern</h2><p class="small">Nach jedem Einlesen und sonst einmal pro Woche wird eine verschlüsselte Sicherung geschrieben, die letzten 8 bleiben liegen. Wähle im nächsten Schritt einen Ordner, am besten in iCloud Drive. <b>Notiere das Passwort:</b> Auf einem neuen Rechner brauchst du es zum Wiederherstellen.</p>
      <p><label>Passwort <input type="password" name="pw1" autocomplete="new-password"></label></p><p><label>Wiederholen <input type="password" name="pw2" autocomplete="new-password"></label></p>`, [['Abbrechen', null], ['Ordner wählen …', 'form', true]]);
    if (!f) return;
    if (f.pw1 !== f.pw2) return toast('Die Passwörter stimmen nicht überein.');
    if ((f.pw1 || '').length < Tresor.MIN_LAENGE) return toast(`Bitte mindestens ${Tresor.MIN_LAENGE} Zeichen verwenden, am besten eine Passphrase aus mehreren Wörtern.`);
    try { if (await call('auto-sicherung-einrichten', f.pw1)) { const pf = await call('auto-sicherung-schreiben', B); render(); toast('Gesichert: ' + pf); } } catch (err) { toast(err.message); }
    return;
  }
  if (e.target.id === 'autoAus') { await call('auto-export-aus'); render(); toast('Automatischer iPhone-Export ausgeschaltet.'); return; }
  if (e.target.id === 'sichern') {
    const f = await dialog(`<h2>Sicherung speichern</h2><p class="small">Die Sicherung enthält alle Finanzdaten und wird mit diesem Passwort verschlüsselt (AES-256). Ohne Passwort lässt sie sich nicht wiederherstellen.</p>
      <p><label>Passwort <input type="password" name="pw1" autocomplete="new-password"></label></p><p><label>Wiederholen <input type="password" name="pw2" autocomplete="new-password"></label></p>`, [['Abbrechen', null], ['Speichern', 'form', true]]);
    if (!f) return;
    if (f.pw1 !== f.pw2) return toast('Die Passwörter stimmen nicht überein.');
    if ((f.pw1 || '').length < Tresor.MIN_LAENGE) return toast(`Bitte mindestens ${Tresor.MIN_LAENGE} Zeichen verwenden, am besten eine Passphrase aus mehreren Wörtern.`);
    try { const text = await Tresor.verschluessele(B, f.pw1); const pf = await call('sicherung-speichern', { art: 'finanzanalyse-sicherung-verschluesselt', version: 1, daten: text }); if (pf) toast('Gespeichert: ' + pf); } catch (err) { toast(err.message); }
    return;
  }
  if (e.target.id === 'laden') {
    let d2 = await call('sicherung-laden');
    if (d2 && d2.art === 'finanzanalyse-sicherung-verschluesselt') {
      const f = await dialog('<h2>Sicherung laden</h2><p><label>Passwort <input type="password" name="pw" autocomplete="current-password"></label></p>', [['Abbrechen', null], ['Entschlüsseln', 'form', true]]);
      if (!f) return;
      try { d2 = (await Tresor.entschluessele(d2.daten, f.pw)).daten; } catch { return toast('Falsches Passwort oder beschädigte Datei.'); }
    }
    if (d2 && d2.dateien) { B = migriere(d2); geaendert(); render(); toast('Sicherung geladen.'); }
    return;
  }
  if (e.target.id === 'datenordner') return call('datenordner');
  if (e.target.id === 'zuruecksetzen') {
    if (await dialog('<p>Alle eingelesenen Unterlagen und Buchungen löschen? Einstellungen, Kategorien, Regeln und manuelle Einordnungen bleiben erhalten.</p>', [['Abbrechen', false], ['Löschen', true, true]])) {
      Object.assign(B, { dateien: {}, buchungen: [], trades: [], bestaende: [], karten: [], bekannt: {}, protokoll: [] }); geaendert(); render();
    }
  }
});

$('main').addEventListener('change', (e) => {
  const d = e.target.dataset; const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
  if (d.kat) { B.manuell.kategorie[d.kat] = v; geaendert(); return render(); }
  if (d.aus) { ui.depotAus[d.aus] = !v; return render(); }
  if (e.target.id === 'touchAn') { call('sperre-setzen', v).then(() => toast(v ? 'Touch ID ist eingeschaltet.' : 'Touch ID ist ausgeschaltet.')); return; }
  if (e.target.id === 'eodhdKey') { B.einst.eodhdKey = v.trim(); geaendert(false); kurseHolen(false); return; }
  if (d.sym) { if (v.trim()) B.einst.symbole[d.sym] = v.trim(); else delete B.einst.symbole[d.sym]; if (B.online) delete B.online[d.sym]; geaendert(false); return; }
  if (e.target.id === 'lookKinder') { ui.lookKinder = v; return render(); }
  if (d.ltdatei) { B.lookthrough = B.lookthrough || {}; B.lookthrough[d.ltdatei] = { ...(B.lookthrough[d.ltdatei] || {}), datei: v }; geaendert(false); return render(); }
  if (d.ltfaktor) { const f = parseFloat(String(v).replace(',', '.')); B.lookthrough = B.lookthrough || {}; B.lookthrough[d.ltfaktor] = { ...(B.lookthrough[d.ltfaktor] || {}), faktor: f > 0 ? f : undefined }; geaendert(false); return render(); }
  if (e.target.id === 'vkFrei') { const x = zahlDe(v); ui.vkFrei = Number.isFinite(x) ? Math.max(0, x) : null; return render(); }
  if (e.target.id === 'vkPos') { ui.vkPos = v; ui.vkKurs = null; ui.vkFrei = null; return render(); }
  if (e.target.name === 'vkModus') { ui.vkModus = v; return render(); }
  if (e.target.id === 'vkKurs') { const k = zahlDe(v); ui.vkKurs = k > 0 ? k : null; return render(); }
  if (e.target.id === 'vkStueck') { ui.vkStueck = zahlDe(v) || 0; ui.vkModus = 'stueck'; return render(); }
  if (e.target.id === 'vkNetto') { ui.vkNetto = zahlDe(v) || 0; ui.vkModus = 'netto'; return render(); }
  if (d.steuer) { B.einst.steuer = B.einst.steuer || {}; B.einst.steuer[d.steuer] = d.steuer === 'steuersatz' ? (zahlDe(v) || 0) / 100 : d.steuer === 'kirchensteuer' ? +v : (zahlDe(v) || 0); geaendert(false); return render(); }
  if (e.target.id === 'fsaRest') { B.einst.steuer = { ...(B.einst.steuer || {}), fsaRest: v }; geaendert(false); return render(); }
  if (d.steueraus) { B.einst.steuer = B.einst.steuer || {}; const a = new Set(B.einst.steuer.ausgeblendet || []); if (v) a.delete(d.steueraus); else a.add(d.steueraus); B.einst.steuer.ausgeblendet = [...a]; geaendert(false); return render(); }
  if (d.steuerp) { B.einst.steuer = B.einst.steuer || {}; B.einst.steuer[d.steuerp] = e.target.type === 'checkbox' ? v : (zahlDe(v) || 0) / 100; geaendert(false); return render(); }
  if (d.steuertf) { B.einst.steuer = B.einst.steuer || {}; B.einst.steuer.tf = { ...(B.einst.steuer.tf || {}), [d.steuertf]: +v }; geaendert(false); return render(); }
  if (d.kana) { ui.kinderAna[d.kana] = v; return render(); }
  if (e.target.id === 'onlineKurse') { B.einst.online = v; geaendert(false); if (v) kurseHolen(false); return; }
  if (e.target.id === 'zrMonat') { ui.depotZeitraum = v || 'alles'; return render(); }
  if (e.target.id === 'budgetAb') { B.budgetAb = v; geaendert(false); return render(); }
  if (e.target.id === 'fKat') { ui.filter.kat = v; return render(); }
  if (e.target.id === 'fJahr') { ui.filter.jahr = v; return render(); }
  if (e.target.id === 'fStd') { ui.filter.nurStandard = v; return render(); }
  if (d.einstand) { const n = parseFloat(String(v).replace(/\./g, '').replace(',', '.')); if (Number.isFinite(n)) B.manuell.einstand[d.einstand] = n; else delete B.manuell.einstand[d.einstand]; geaendert(); return render(); }
  if (d.kurs || d.kursdatum) {
    const isin = d.kurs || d.kursdatum;
    const kursEl = document.querySelector(`[data-kurs="${isin}"]`); const datEl = document.querySelector(`[data-kursdatum="${isin}"]`);
    const n = parseFloat(String(kursEl.value).replace(/\./g, '').replace(',', '.'));
    if (Number.isFinite(n) && n > 0) B.kurse[isin] = { kurs: n, datum: datEl.value, quelle: 'manuell' }; else delete B.kurse[isin];
    geaendert(); return;
  }
  if (d.r != null) { const r = B.regeln[+d.r]; if (d.f === 'monate') r.monate = v ? v.split(/[,; ]+/).map(Number).filter((x) => x >= 1 && x <= 12) : undefined; else r[d.f] = v || undefined; geaendert(); return; }
  if (d.k != null) {
    const k = B.kategorien[+d.k];
    if (d.f === 'name' && v !== k.name) { const alt = k.name; B.regeln.forEach((r) => { if (r.kategorie === alt) r.kategorie = v; }); for (const [id, kat] of Object.entries(B.manuell.kategorie)) if (kat === alt) B.manuell.kategorie[id] = v; }
    k[d.f] = v; geaendert(); return;
  }
  if (d.scdepot) {
    // Ein Unterordner gehört zu genau einem Depot; Abgerufenes des bisherigen Ordners wird entfernt
    const z = { ...((B.einst.scalable || {}).zuordnung || {}) }; const vorher = z[d.scdepot];
    for (const i of Object.keys(z)) if (z[i] === v) delete z[i];
    delete z[d.scdepot]; if (v) z[d.scdepot] = v;
    if (vorher && !Object.values(z).includes(vorher)) Kern.abrufEntfernen(B, vorher);
    B.einst.scalable = { ...(B.einst.scalable || {}), zuordnung: z }; geaendert(); return render();
  }
  if (d.konto != null) { B.konten[+d.konto][d.f] = v; geaendert(); return; }
  if (d.kindsteuer != null) { B.kinder[+d.kindsteuer].steuerMir = v; geaendert(); return render(); }
  if (d.kindcfg != null) { B.kinder[+d.kindcfg][d.f] = v; geaendert(); return; }
  if (e.target.id === 'hebel') { B.hebel = v.split(/[,; ]+/).filter(Boolean); geaendert(); }
});
$('main').addEventListener('input', (e) => {
  if (e.target.id === 'fText') { ui.filter.text = e.target.value; clearTimeout(aenderTimer); const pos = e.target.selectionStart; render(); const el = $('fText'); el.focus(); el.setSelectionRange(pos, pos); }
  if (e.target.id === 'wpFilter') { ui.wpFilter = e.target.value; const pos = e.target.selectionStart; render(); const el = $('wpFilter'); el.focus(); el.setSelectionRange(pos, pos); }
});
window.addEventListener('resize', () => { clearTimeout(render.t); render.t = setTimeout(render, 200); });

function migriere(d) {
  const n = Kern.neuerBestand();
  // Früher schrieb der Verkaufsrechner den freien Rest in den Pauschbetrag des Jahres
  const st = (d.einst || {}).steuer;
  if (st && st.pauschbetrag != null && ![1000, 2000].includes(st.pauschbetrag)) delete st.pauschbetrag;
  return { ...n, ...d, manuell: { ...n.manuell, ...(d.manuell || {}) }, einst: { ...n.einst, ...(d.einst || {}), symbole: { ...((d.einst || {}).symbole || {}) } } };
}

// ================= DARK MODE =================
const THEMES = [['system', '◐ System'], ['light', '☀ Hell'], ['dark', '☾ Dunkel']];
function setTheme(t) {
  if (t === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  localStorage.setItem('fa-theme', t);
  $('btnTheme').textContent = THEMES.find((x) => x[0] === t)[1];
  if (R) render();
}
setTheme(localStorage.getItem('fa-theme') || 'system');
$('btnTheme').onclick = () => {
  const i = THEMES.findIndex((x) => x[0] === (localStorage.getItem('fa-theme') || 'system'));
  setTheme(THEMES[(i + 1) % THEMES.length][0]);
};

// ================= START =================
async function entsperren() {
  const st = await call('sperre-status').catch(() => null);
  if (!st || st.entsperrt || (!st.touch && !st.passwort && !st.totp)) return call('entsperren');
  const sp = document.createElement('div'); sp.id = 'sperre';
  const pwFeld = !st.touch && st.passwort ? '<p><input type="password" id="sperrePw" placeholder="Passwort" autocomplete="current-password" style="width:260px"></p>' : '';
  const codeFeld = st.totp ? '<p><input id="sperreCode" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="6-stelliger Code" style="width:260px;text-align:center;letter-spacing:2px"></p>' : '';
  sp.innerHTML = `<form id="sperreForm"><div style="font-size:48px">🔒</div><h2>Finanzanalyse ist gesperrt</h2>${pwFeld}${codeFeld}<p class="muted" id="sperreText">${st.touch ? 'Mit Touch ID entsperren.' : ''}</p><p><button class="primary" id="sperreKnopf" type="submit">${st.touch ? 'Mit Touch ID entsperren' : 'Entsperren'}</button></p></form>`;
  document.body.appendChild(sp);
  const erstes = () => $('sperrePw') || $('sperreCode') || $('sperreKnopf');
  setTimeout(() => erstes().focus(), 50);
  for (;;) {
    await new Promise((r) => { $('sperreForm').onsubmit = (ev) => { ev.preventDefault(); r(); }; });
    try { await call('entsperren', $('sperrePw') ? $('sperrePw').value : undefined, $('sperreCode') ? $('sperreCode').value : undefined); sp.remove(); return; }
    catch (e) {
      $('sperreText').textContent = /Fehlversuche|Code|Passwort/.test(e.message) ? e.message + '.' : 'Nicht entsperrt. Erneut versuchen?';
      if ($('sperrePw')) $('sperrePw').value = '';
      if ($('sperreCode')) $('sperreCode').value = '';
      erstes().focus();
    }
  }
}

// Google Authenticator einrichten oder abschalten
async function totpDialog(aktiv) {
  if (aktiv) {
    const f = await dialog('<h2>Google Authenticator abschalten</h2><p><label>Aktueller Code <input name="code" inputmode="numeric" autocomplete="one-time-code"></label></p>', [['Abbrechen', null], ['Abschalten', 'form', true]]);
    if (!f) return;
    try { await call('totp-aus', f.code); toast('Google Authenticator ist abgeschaltet.'); render(); } catch (err) { toast(err.message); }
    return;
  }
  let t; try { t = await call('totp-start'); } catch (err) { return toast(err.message); }
  for (;;) {
    const f = await dialog(`<h2>Google Authenticator einrichten</h2><p class="small">In der App auf „+“ › „QR-Code scannen“ tippen. Danach den angezeigten Code eingeben. Ab dann fragt die Finanzanalyse beim Entsperren zusätzlich nach dem Code.</p>
      <p style="text-align:center"><img src="${t.qr}" alt="QR-Code" width="220" height="220" style="background:#fff;padding:6px;border-radius:8px"></p>
      <p class="small muted">Ohne Kamera: „Einrichtungsschlüssel eingeben“, Name Finanzanalyse, Schlüssel <code>${esc(t.schluessel)}</code>, zeitbasiert.</p>
      <p><label>Code aus der App <input name="code" inputmode="numeric" autocomplete="one-time-code"></label></p>
      <p class="small muted">Handy verloren? Dann im Datenordner sperre.json löschen. Damit sind App-Passwort und Code-Abfrage zurückgesetzt, die Daten bleiben erhalten.</p>`, [['Abbrechen', null], ['Aktivieren', 'form', true]]);
    if (!f) return;
    try { await call('totp-bestaetigen', f.code); toast('Google Authenticator ist aktiv.'); return render(); } catch (err) { toast(err.message); }
  }
}

// App-Passwort setzen, ändern oder entfernen
async function passwortDialog(vorhanden) {
  const f = await dialog(`<h2>App-Passwort ${vorhanden ? 'ändern' : 'festlegen'}</h2><p class="small">Das Passwort wird beim Start, nach Ruhezustand, Bildschirmsperre und 15 Minuten ohne Eingabe abgefragt. Mindestens 9 Zeichen mit Groß- und Kleinbuchstaben, Zahl und Sonderzeichen. Vergisst du es, musst du die Datei sperre.json im Datenordner löschen (deine Daten bleiben trotzdem durch dein Windows-Konto verschlüsselt).</p>
    ${vorhanden ? '<p><label>Bisheriges Passwort <input type="password" name="alt" autocomplete="current-password"></label></p>' : ''}
    <p><label>Neues Passwort <input type="password" name="pw1" autocomplete="new-password"></label></p><p><label>Wiederholen <input type="password" name="pw2" autocomplete="new-password"></label></p>`, [['Abbrechen', null], ...(vorhanden ? [['Passwort entfernen', 'weg']] : []), ['Speichern', 'form', true]]);
  if (!f) return;
  try {
    if (f === 'weg') { const g = await dialog('<h2>Passwort entfernen</h2><p><label>Bisheriges Passwort <input type="password" name="alt"></label></p>', [['Abbrechen', null], ['Entfernen', 'form', true]]); if (!g) return; await call('passwort-setzen', g.alt, null); toast('App-Passwort entfernt.'); return render(); }
    if (f.pw1 !== f.pw2) return toast('Die Passwörter stimmen nicht überein.');
    await call('passwort-setzen', f.alt, f.pw1); toast('App-Passwort gespeichert.'); render();
  } catch (err) { toast(err.message); }
}

(async () => {
  let d;
  await entsperren();
  try { d = await call('daten-laden'); }
  catch (e) { document.body.textContent = e.message; document.body.style.padding = '40px'; return; }
  B = d ? migriere(d) : Kern.neuerBestand();
  if (!B.ordner) B.ordner = await call('standard-ordner');
  neuRechnen();
  finanzenInit();
  if (!Object.keys(B.dateien).length) ui.tab = 'pruefung';
  render();
  if (veraltet()) toast('Das Einlesen wurde verbessert. Bitte einmal „Neue Unterlagen einlesen“ klicken.');
  if (B.trades.length) kurseHolen(true).then(() => autoSicherung(true));
  // Ohne Touch ID und ohne Passwort einmalig ein App-Passwort anbieten
  const sp = await call('sperre-status').catch(() => null);
  if (sp && !sp.touch && !sp.passwort && !localStorage.getItem('fa-pw-angeboten')) { localStorage.setItem('fa-pw-angeboten', '1'); passwortDialog(false); }
})();
