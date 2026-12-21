// Automatische Sicherung: höchstens eine Datei pro Tag, die neuesten bleiben liegen (läuft im Hauptprozess).
const fs = require('fs');
const path = require('path');

const BEHALTEN = 8;
const NAME = /^Finanzanalyse-Auto-Sicherung-\d{4}-\d{2}-\d{2}\.json$/;

const vorhandene = (ordner) => fs.readdirSync(ordner).filter((n) => NAME.test(n)).sort();

// Schreibt die (schon verschlüsselte) Sicherung und räumt alte auf. Fremde Dateien im Ordner bleiben unberührt.
function schreibe(ordner, tresorText, tag = new Date().toISOString().slice(0, 10)) {
  const ziel = path.join(ordner, `Finanzanalyse-Auto-Sicherung-${tag}.json`);
  const tmp = ziel + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ art: 'finanzanalyse-sicherung-verschluesselt', version: 1, daten: tresorText }), { mode: 0o600 });
  fs.renameSync(tmp, ziel);
  for (const n of vorhandene(ordner).slice(0, -BEHALTEN)) fs.rmSync(path.join(ordner, n), { force: true });
  return ziel;
}

module.exports = { schreibe, vorhandene, BEHALTEN };
