const { contextBridge, ipcRenderer } = require('electron');

// Nur diese Funktionen des Hauptprozesses sind für die Oberfläche freigegeben.
const ERLAUBT = new Set([
  'entsperren',
  'sperre-status',
  'sperre-setzen',
  'jetzt-sperren',
  'passwort-setzen',
  'totp-start',
  'totp-bestaetigen',
  'totp-aus',
  'daten-laden',
  'daten-speichern',
  'datenordner',
  'sicherung-speichern',
  'export-speichern',
  'auto-export-einrichten',
  'auto-export-status',
  'auto-export-aus',
  'auto-export-schreiben',
  'auto-sicherung-einrichten',
  'auto-sicherung-status',
  'auto-sicherung-aus',
  'auto-sicherung-schreiben',
  'text-speichern',
  'sicherung-laden',
  'kurse-online',
  'kursdateien-laden',
  'asset-suche',
  'scalable-status',
  'scalable-programm',
  'scalable-anmelden',
  'scalable-abbrechen',
  'scalable-depots',
  'scalable-abrufen',
  'standard-ordner',
  'ordner-waehlen',
  'ordner-einlesen',
  'rohtext',
  'datei-oeffnen',
  'link-oeffnen',
  'datei-zeigen',
  'export-pdf'
]);

const call = async (name, ...args) => {
  if (!ERLAUBT.has(name)) throw new Error('Unbekannte Funktion: ' + name);
  const r = await ipcRenderer.invoke(name, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};

contextBridge.exposeInMainWorld('api', {
  call,
  onFortschritt: (fn) => ipcRenderer.on('fortschritt', (_e, d) => fn(d)),
});
