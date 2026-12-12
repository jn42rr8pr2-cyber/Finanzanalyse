// Kurse online: Börse Frankfurt (Deutsche Börse, Schlusskurse je Tag) und Kraken für Bitcoin.
// Gesendet werden nur ISINs und Datumsbereiche – keine Beträge, Bestände oder Namen.
const crypto = require('crypto');
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const pad = (n) => String(n).padStart(2, '0');

const STARTSEITEN = ['https://live.deutsche-boerse.com/', 'https://www.boerse-frankfurt.de/'];
const API_STANDARD = ['https://api.live.deutsche-boerse.com/v1/', 'https://api.boerse-frankfurt.de/v1/'];
const BOERSEN = ['XFRA', 'XETR']; // Frankfurt zuerst, sonst Xetra (gleicher Betreiber)

let zugang = null; // { salt, apis, origin }

async function holeZugang(fetchFn) {
  const fehler = [];
  for (const start of STARTSEITEN) {
    try {
      const r = await fetchFn(start);
      const html = await r.text();
      const dateien = [...html.matchAll(/src="([^"]*main[^"]*\.js)"/g)].map((m) => m[1]);
      for (const f of dateien) {
        const js = await (await fetchFn(new URL(f, r.url || start).href)).text();
        const salt = (js.match(/salt:"(\w+)"/) || [])[1];
        if (!salt) continue;
        const apis = [...new Set([...js.matchAll(/https:\/\/api[\w.-]*\/v1\//g)].map((m) => m[0]))];
        return { salt, apis: [...new Set([...apis, ...API_STANDARD])], origin: new URL(r.url || start).origin };
      }
      fehler.push(start + ': Schlüssel nicht gefunden');
    } catch (e) { fehler.push(start + ': ' + e.message); }
  }
  throw new Error('Börse Frankfurt nicht erreichbar (' + fehler.join('; ') + ')');
}

function kopfzeilen(url, salt, origin) {
  const d = new Date();
  const cd = d.toISOString();
  return {
    accept: 'application/json, text/plain, */*',
    'client-date': cd,
    'x-client-traceid': md5(cd + url + salt),
    'x-security': md5(`${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}`),
    origin, referer: origin + '/',
  };
}

async function frankfurtReihe(fetchFn, isin, von, bis) {
  if (!zugang) zugang = await holeZugang(fetchFn);
  const tage = Math.max(5, Math.ceil((Date.parse(bis) - Date.parse(von)) / 864e5) + 5);
  let letzterFehler = '';
  for (let versuch = 0; versuch < 2; versuch++) {
    for (const api of zugang.apis) {
      for (const mic of BOERSEN) {
        try {
          const punkte = [];
          for (let offset = 0, seite = 0; seite < 30; seite++) {
            const url = `${api}data/price_history?isin=${isin}&mic=${mic}&minDate=${von}&maxDate=${bis}&limit=${tage}&offset=${offset}&cleanSplit=false&cleanPayout=false&cleanSubscription=false`;
            const r = await fetchFn(url, { headers: kopfzeilen(url, zugang.salt, zugang.origin) });
            if (!r.ok) { letzterFehler = `HTTP ${r.status}`; break; }
            const j = await r.json();
            const daten = (j && j.data) || [];
            for (const x of daten) { const k = +x.close; if (k > 0) punkte.push([String(x.date).slice(0, 10), k]); }
            offset += daten.length;
            if (!daten.length || !(j.totalCount > offset)) break;
          }
          if (punkte.length) { zugang.apis = [api, ...zugang.apis.filter((a) => a !== api)]; return { mic, punkte }; }
          if (!letzterFehler) letzterFehler = 'keine Kurse';
        } catch (e) { letzterFehler = e.message; }
      }
    }
    zugang = await holeZugang(fetchFn); // Schlüssel evtl. gewechselt
  }
  throw new Error(letzterFehler || 'keine Kurse');
}

async function bitcoinReihe(fetchFn) {
  const r = await fetchFn('https://api.kraken.com/0/public/OHLC?pair=XBTEUR&interval=1440');
  const j = await r.json();
  if (j.error && j.error.length) throw new Error(j.error.join(', '));
  const reihe = Object.values(j.result || {}).find(Array.isArray) || [];
  const punkte = reihe.map((x) => [new Date(x[0] * 1000).toISOString().slice(0, 10), +x[4]]).filter((p) => p[1] > 0);
  if (!punkte.length) throw new Error('keine Kurse');
  return { mic: 'Kraken', punkte };
}

// auftraege: [{isin, von}] ; Ergebnis: {kurse:{isin:{quelle, mic, punkte}}, fehler:{isin:text}}
async function holeKurse(fetchFn, auftraege, bis, melde = () => {}) {
  const kurse = {}; const fehler = {};
  let i = 0;
  for (const a of auftraege) {
    melde(++i, auftraege.length, a.isin);
    try {
      if (a.isin === 'BTC') kurse.BTC = { quelle: 'Kraken (BTC/EUR)', ...(await bitcoinReihe(fetchFn)) };
      else {
        const r = await frankfurtReihe(fetchFn, a.isin, a.von, bis);
        kurse[a.isin] = { quelle: r.mic === 'XFRA' ? 'Börse Frankfurt' : 'Xetra', ...r };
      }
    } catch (e) { fehler[a.isin] = e.message; }
  }
  return { kurse, fehler };
}

module.exports = { holeKurse, kopfzeilen, md5 };
