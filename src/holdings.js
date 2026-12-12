(function () {
// Holdings-Dateien der ETF-Anbieter (CSV oder Excel) → Bestandteile mit Gewicht, Land, Sektor.
// Erkennt die Kopfzeile über Spaltennamen (deutsch/englisch), egal ob iShares, Vanguard, Amundi oder L&G.
const zahlFlex = (s) => {
  if (typeof s === 'number') return s;
  let t = String(s || '').replace(/[%\s€$]/g, '').replace(/ /g, '');
  if (!t || t === '-') return NaN;
  if (/,\d+$/.test(t) && !/\.\d+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(/,/g, '');
  return parseFloat(t);
};

function isinOk(isin) {
  const ziffern = isin.split('').map((c) => (/\d/.test(c) ? c : String(c.charCodeAt(0) - 55))).join('');
  let sum = 0;
  for (let i = 0; i < ziffern.length; i++) { let d = +ziffern[ziffern.length - 1 - i]; if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; } sum += d; }
  return sum % 10 === 0;
}

function csvZeilen(text) {
  text = text.replace(/^﻿/, '');
  const ersteZeilen = text.split(/\r?\n/).slice(0, 30).join('\n');
  const trenner = (ersteZeilen.match(/;/g) || []).length > (ersteZeilen.match(/,/g) || []).length / 2 ? ';' : (ersteZeilen.match(/\t/g) || []).length > 5 ? '\t' : ',';
  const zeilen = []; let feld = ''; let zeile = []; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { feld += '"'; i++; } else if (c === '"') q = false; else feld += c; }
    else if (c === '"') q = true;
    else if (c === trenner) { zeile.push(feld); feld = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; zeile.push(feld); zeilen.push(zeile); zeile = []; feld = ''; }
    else feld += c;
  }
  if (feld || zeile.length) { zeile.push(feld); zeilen.push(zeile); }
  return zeilen;
}

const SPALTEN = {
  name: /^(name|bezeichnung|holding|holding name|security|security name|security description|description|constituent|constituent name|wertpapier|wertpapiername|instrument|emittent|issuer|titel)$/i,
  gewicht: /(gewicht|weight|%\s*(of\s*)?(the\s*)?(net\s*)?(assets|market value|fund|portfolio|nav)|% des|anteil|portfolio %|%\s*$)/i,
  land: /^(standort|land|country|location|domicile|sitzland|country of risk|region)$/i,
  sektor: /^(sektor|sector|branche|industry|gics sector)$/i,
  isin: /^isin$/i,
  ticker: /^(emittententicker|ticker|symbol|börsenticker|issuer ticker)$/i,
  klasse: /^(anlageklasse|asset class|assetklasse|asset type)$/i,
};

function auswerten(zeilen, dateiname = '') {
  let kopf = -1; let idx = {};
  for (let i = 0; i < Math.min(zeilen.length, 60); i++) {
    const z = zeilen[i].map((x) => String(x == null ? '' : x).trim());
    const m = {};
    z.forEach((v, j) => { for (const [k, re] of Object.entries(SPALTEN)) if (m[k] == null && re.test(v)) m[k] = j; });
    if (m.name != null && m.gewicht != null) { kopf = i; idx = m; break; }
  }
  if (kopf < 0) throw new Error('Keine Spalten „Name“ und „Gewichtung“ gefunden');
  const vorspann = zeilen.slice(0, kopf).map((z) => z.filter(Boolean).join(' ')).join(' \n ');
  const isins = [...new Set([...(vorspann + ' ' + dateiname).matchAll(/(?=([A-Z]{2}[A-Z0-9]{9}\d))/g)].map((m) => m[1]).filter(isinOk))];
  const MON = { jan: '01', feb: '02', 'mär': '03', mar: '03', apr: '04', mai: '05', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', sept: '09', okt: '10', oct: '10', nov: '11', dez: '12', dec: '12' };
  const stand = vorspann.match(/(?:as at|as of|stand|per|zum|trade date|datum)\s*:?\s*([^\n]{6,20})/i);
  const quelle = stand ? stand[1] : vorspann;
  const iso = quelle.match(/(\d{4})-(\d{2})-(\d{2})/);
  let datum = iso ? [null, iso[3], iso[2], iso[1]] : (quelle.match(/(\d{2})\.(\d{2})\.(\d{4})/) || quelle.match(/(\d{2})\/(\d{2})\/(\d{4})/) || []);
  const dm = quelle.match(/(\d{1,2})\.?[\s-]?([A-Za-zä]{3,4})\.?[\s-]?(\d{4})/);
  if (!datum.length && dm && MON[dm[2].toLowerCase()]) datum = [null, dm[1].padStart(2, '0'), MON[dm[2].toLowerCase()], dm[3]];
  const positionen = [];
  for (const z of zeilen.slice(kopf + 1)) {
    const name = String(z[idx.name] || '').trim();
    const g = zahlFlex(z[idx.gewicht]);
    if (!name || !isFinite(g)) continue;
    const klasse = idx.klasse != null ? String(z[idx.klasse] || '') : '';
    positionen.push({
      name, gewicht: g,
      land: idx.land != null ? String(z[idx.land] || '').trim() : '',
      sektor: idx.sektor != null ? String(z[idx.sektor] || '').trim() : '',
      isin: idx.isin != null ? String(z[idx.isin] || '').trim() : '',
      ticker: idx.ticker != null ? String(z[idx.ticker] || '').trim() : '',
      bar: /cash|bargeld|liquid|geldmarkt|futures|derivat|fx/i.test(klasse + ' ' + name) && !/aktien|equity/i.test(klasse),
    });
  }
  if (!positionen.length) throw new Error('Keine Positionen gefunden');
  // Ohne Länderspalte: Land aus der ISIN (Sitzland, gute Näherung)
  if (idx.land == null) for (const p of positionen) if (/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(p.isin)) p.land = p.isin.slice(0, 2);
  // Gewichte als Bruchteil (manche Anbieter liefern 0,0532 statt 5,32 %)
  const summe = positionen.reduce((s, p) => s + p.gewicht, 0);
  const faktor = summe > 2 ? 0.01 : 1;
  for (const p of positionen) p.gewicht *= faktor;
  return { vorspann: vorspann.slice(0, 400), isins, stand: datum.length ? `${datum[3]}-${datum[2]}-${datum[1]}` : null, positionen, summe: summe * faktor };
}

// Namen über Anbieter hinweg vergleichbar machen
function schluessel(p) {
  const n = String(p.name || '').toUpperCase()
    .replace(/\b[A-Z]{3}\s?[\d]+(?:[.,]\d+)?\b/g, ' ')        // Nennwerte wie „USD 0.01“, „PHP10“
    .replace(/\b[\d.]+P\b/g, ' ')                             // „5P“ (Pence)
    .replace(/[&+]/g, ' AND ').replace(/[.,'"()\-/]/g, ' ')
    .replace(/\b(INC|CORP|CORPO|CORPORATION|CO|COS|COR|COMPANY|LTD|LIMITED|PLC|AG|SA|SE|NV|ASA|AB|SPA|HOLDINGS?|HLDGS?|GROUP|GRP|GROEP|CLASS|CL|REG|REGISTERED|SHS|ORD|COMMON|STOCK|COM|NPV|ADR|THE|OYJ|KGAA|144A|PBC|NEW|TBK|BHD|SAB|CV|PJSC|DE|MASS|PCL|NPV)\b/g, ' ')
    .replace(/\b[A-Z0-9]\b/g, ' ')                             // einzelne Buchstaben/Ziffern
    .replace(/\s+/g, ' ').trim();
  return n || p.isin || '';
}

const LAND = { us: 'USA', jp: 'Japan', gb: 'Großbritannien', uk: 'Großbritannien', ca: 'Kanada', fr: 'Frankreich', ch: 'Schweiz', de: 'Deutschland', cn: 'China', tw: 'Taiwan', in: 'Indien', au: 'Australien', nl: 'Niederlande', kr: 'Südkorea', se: 'Schweden', dk: 'Dänemark', es: 'Spanien', it: 'Italien', ie: 'Irland', br: 'Brasilien', hk: 'Hongkong', sg: 'Singapur', fi: 'Finnland', no: 'Norwegen', be: 'Belgien', za: 'Südafrika', sa: 'Saudi-Arabien', mx: 'Mexiko', il: 'Israel', 'vereinigte staaten': 'USA', 'united states': 'USA', usa: 'USA', japan: 'Japan', 'vereinigtes königreich': 'Großbritannien', 'united kingdom': 'Großbritannien', 'großbritannien': 'Großbritannien', kanada: 'Kanada', canada: 'Kanada', frankreich: 'Frankreich', france: 'Frankreich', schweiz: 'Schweiz', switzerland: 'Schweiz', deutschland: 'Deutschland', germany: 'Deutschland', china: 'China', taiwan: 'Taiwan', indien: 'Indien', india: 'Indien', australien: 'Australien', australia: 'Australien', niederlande: 'Niederlande', netherlands: 'Niederlande', 'südkorea': 'Südkorea', 'korea (south)': 'Südkorea', 'korea, republic of': 'Südkorea', 'south korea': 'Südkorea', korea: 'Südkorea', schweden: 'Schweden', sweden: 'Schweden', 'dänemark': 'Dänemark', denmark: 'Dänemark', spanien: 'Spanien', spain: 'Spanien', italien: 'Italien', italy: 'Italien', irland: 'Irland', ireland: 'Irland', brasilien: 'Brasilien', brazil: 'Brasilien', 'hongkong': 'Hongkong', 'hong kong': 'Hongkong' };
const SEKTOR = { 'informationstechnologie': 'IT', 'information technology': 'IT', technology: 'IT', 'it': 'IT', financials: 'Finanzen', finanzen: 'Finanzen', finanzwesen: 'Finanzen', 'roh-, hilfs- & betriebsstoffe': 'Rohstoffe', telekommunikation: 'Kommunikation', 'consumer cyclical': 'Zyklischer Konsum', 'consumer defensive': 'Basiskonsum', financial: 'Finanzen', 'gesundheitsversorgung': 'Gesundheit', gesundheitswesen: 'Gesundheit', finanzdienstleistungen: 'Finanzen', 'health care': 'Gesundheit', healthcare: 'Gesundheit', gesundheit: 'Gesundheit', 'nicht-basiskonsumgüter': 'Zyklischer Konsum', 'zyklische konsumgüter': 'Zyklischer Konsum', 'consumer discretionary': 'Zyklischer Konsum', 'basiskonsumgüter': 'Basiskonsum', 'consumer staples': 'Basiskonsum', industrials: 'Industrie', industrie: 'Industrie', kommunikation: 'Kommunikation', 'communication services': 'Kommunikation', 'telecommunications': 'Kommunikation', energie: 'Energie', energy: 'Energie', materialien: 'Rohstoffe', materials: 'Rohstoffe', 'basic materials': 'Rohstoffe', versorger: 'Versorger', utilities: 'Versorger', immobilien: 'Immobilien', 'real estate': 'Immobilien' };
const norm = (map) => (s) => { const k = String(s || '').trim().toLowerCase(); return map[k] || (s ? String(s).trim() : 'ohne Angabe'); };

const api = { csvZeilen, auswerten, schluessel, landName: norm(LAND), sektorName: norm(SEKTOR), zahlFlex };
if (typeof module === 'object' && module.exports) module.exports = api; else window.Holdings = api;
})();
