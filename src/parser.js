// Auswertung der Original-Unterlagen: ING, Scalable Capital (inkl. Baader Bank),
// Trade Republic, FNZ/finvesto, Bank Norwegian, Amazon Visa, BSDEX (CSV).
// Reine Funktionen auf Textzeilen, damit testbar. Ergebnis je Datei:
// { bank, art, konto, zeitraum, korrektur, buchungen[], trades[], positionen[], karte, hinweise[] }

const MONATE = { jan: 1, feb: 2, mär: 3, mar: 3, mrz: 3, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, dez: 12, dec: 12 };
const ISIN_RE = /\b[A-Z]{2}[A-Z0-9]{9}\d\b/g;
const BETRAG_RE = /[-+]?\d{1,3}(?:\.\d{3})*,\d{2,}|[-+]?\d+,\d{2,}/g;
const r2 = (x) => Math.round(x * 100) / 100;
const r6 = (x) => Math.round(x * 1e6) / 1e6;

// Deutsche Zahl: 1.234,56 | -12,30 | 12,30- | - 1,99 | +3,01
function zahl(s) {
  if (s == null) return null;
  let t = String(s).replace(/€|EUR|\s/g, '');
  let neg = false;
  if (/-$/.test(t)) { neg = true; t = t.slice(0, -1); }
  if (/^-/.test(t)) { neg = true; t = t.slice(1); }
  t = t.replace(/^\+/, '');
  if (!/^\d[\d.]*(,\d+)?$/.test(t)) return null;
  const n = parseFloat(t.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}
// Englische Zahl (Scalable-Stückzahlen): 972.1923 | 2.0
function zahlEn(s) {
  const n = parseFloat(String(s).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

const pad = (n) => String(n).padStart(2, '0');
function iso(d, m, y) {
  y = +y; if (y < 100) y += 2000;
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}
const isoAus = (s) => { const m = String(s || '').match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4})/); return m ? iso(+m[1], +m[2], +m[3]) : null; };

function datumAmAnfang(line) {
  let m = line.match(/^\s*(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})?(?=\s|$)/);
  if (m) return { d: +m[1], m: +m[2], y: m[3] ? +m[3] : null, len: m[0].length };
  m = line.match(/^\s*(\d{1,2})\.?\s+(Jan|Feb|Mär|Mar|Mrz|Apr|Mai|May|Jun|Jul|Aug|Sep|Okt|Oct|Nov|Dez|Dec)[a-zä]*\.?(?:\s+(\d{4}))?(?=\s|$)/i);
  if (m) return { d: +m[1], m: MONATE[m[2].toLowerCase()], y: m[3] ? +m[3] : null, len: m[0].length };
  return null;
}
function alleDaten(text) {
  const out = [];
  for (const m of text.matchAll(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/g)) { const i = iso(+m[1], +m[2], +m[3]); if (i) out.push(i); }
  return out;
}
function haeufigstesJahr(text) {
  const c = {};
  for (const d of alleDaten(text)) { const y = d.slice(0, 4); c[y] = (c[y] || 0) + 1; }
  const best = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
  return best ? +best[0] : new Date().getFullYear();
}

// bis zu zwei Beträge am Zeilenende (Betrag, ggf. Saldo); erkennt "1.000,00 -" und "- 1,99 €"
function betraegeAmEnde(line) {
  const re = /\s((?:[-+]\s?)?\d{1,3}(?:\.\d{3})*,\d{2}|(?:[-+]\s?)?\d+,\d{2})(\s?-)?(?:\s?(?:€|EUR|Euro))?(?=\s*$)/;
  const out = [];
  let rest = line;
  for (let i = 0; i < 2; i++) {
    const m = rest.match(re);
    if (!m) break;
    const roh = (m[1] + (m[2] || '')).replace(/\s/g, '');
    out.unshift({ wert: zahl(roh), explizit: /[-+]/.test(roh) });
    rest = rest.slice(0, m.index);
  }
  return { betraege: out, rest };
}
const betraegeIn = (s) => [...String(s).matchAll(BETRAG_RE)].map((m) => zahl(m[0])).filter((n) => n != null);

function isinGueltig(isin) {
  if (!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin)) return false;
  const z = isin.slice(0, 11).split('').map((c) => (/\d/.test(c) ? c : String(c.charCodeAt(0) - 55))).join('');
  let sum = 0; let dbl = true;
  for (let i = z.length - 1; i >= 0; i--) { let n = +z[i]; if (dbl) { n *= 2; if (n > 9) n -= 9; } sum += n; dbl = !dbl; }
  return (10 - (sum % 10)) % 10 === +isin[11];
}
const isins = (text) => [...new Set([...String(text).matchAll(ISIN_RE)].map((m) => m[0]).filter(isinGueltig))];
const ersteIsin = (s) => isins(s)[0] || null;

function nachLabel(lines, re, { letzter = true } = {}) {
  for (const l of lines) {
    const m = l.match(re);
    if (!m) continue;
    const nums = betraegeIn(l.slice(m.index + m[0].length));
    if (nums.length) return letzter ? nums[nums.length - 1] : nums[0];
  }
  return null;
}
function summeLabel(lines, re) {
  let s = 0;
  for (const l of lines) {
    const m = l.match(re);
    if (!m) continue;
    const nums = betraegeIn(l.slice(m.index + m[0].length));
    if (nums.length) s += Math.abs(nums[nums.length - 1]);
  }
  return r2(s);
}
const datumNachLabel = (text, re) => { const m = text.match(new RegExp(re.source + '[^\\d\\n]{0,30}(\\d{1,2}\\.\\d{1,2}\\.\\d{2,4})', 'i')); return m ? isoAus(m[m.length - 1]) : null; };

function trade(t) {
  return {
    datum: t.datum || null, typ: t.typ || null, isin: t.isin || null, name: (t.name || '').replace(/\s+/g, ' ').trim().slice(0, 90),
    stueck: t.stueck != null ? r6(Math.abs(t.stueck)) : null, kurs: t.kurs != null ? Math.abs(t.kurs) : null,
    betrag: t.betrag != null ? r2(t.betrag) : null, gebuehren: r2(t.gebuehren || 0), steuern: r2(t.steuern || 0),
    wiederanlage: !!t.wiederanlage, naeherung: !!t.naeherung, ...(t.intern ? { intern: true } : {}), stueckGenau: t.stueckGenau !== false, sparplan: !!t.sparplan, quelle: t.quelle || 'abrechnung',
  };
}

// ======================================================================
// Kontoauszüge (Girokonto, Verrechnungskonten)
// ======================================================================
const SALDO_RE = /(Alter|Neuer)\s+Saldo|Kontostand (in EUR )?am|^\s*Saldo\b|ANFANGSSALDO|ENDSALDO/i;
const STOP_RE = /^(Seite\s+\d|Girokonto Nummer|Kontoauszug\b|Datum\s+\d|Buchung\s+(Buchung|Wertstellung)|Valuta$|Buchungstag\s+Erläuterungen|in EUR\s+in EUR|Zeitraum\s+\d|Verteilung Ihrer Einlagen|Bitte beachten|Dieses Dokument|Herausgeberin|Abschluss|Rechnungsabschluss|\d{2}[A-Z]{4}\d{10}|Scalable Capital|Seitzstraße|80538|Sofern Sie|Kunden-Information|Ihre ING|Perioden-Kontoauszug|Periodenauszugs)/i;
const PLUS_WORTE = /Gutschrift|Gehalt|Lohn|Bezüge|Besoldung|Zinszahlung|Zinsen|Eingang|Erstattung|Lastschrift aktiv|Einzahlung|Kindergeld|Rente/i;

function parseKonto(lines, text, { valutaZeile = false } = {}) {
  const jahr = haeufigstesJahr(text);
  const roh = [];
  let akt = null;
  let anfang = null; let ende = null;
  const mitVorzeichen = lines.some((l) => datumAmAnfang(l) && betraegeAmEnde(l).betraege.some((b) => b.explizit));
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (SALDO_RE.test(line)) {
      const b = betraegeAmEnde(line).betraege;
      if (b.length) {
        const w = b[b.length - 1].wert;
        if (/Alter|ANFANG/i.test(line) || (/Kontostand/i.test(line) && anfang == null && !roh.length)) { if (anfang == null) anfang = w; }
        else ende = w;
      }
      akt = null; continue;
    }
    if (STOP_RE.test(line.trim())) { akt = null; continue; }
    const d = datumAmAnfang(line);
    const { betraege, rest } = betraegeAmEnde(line);
    const istValuta = valutaZeile && akt && akt.zeile === i - 1 && d && d.y;
    if (d && betraege.length && !istValuta) {
      let y = d.y;
      if (!y) { const n = (lines[i + 1] || '').match(/^\s*(\d{4})\b/); y = n ? +n[1] : jahr; }
      let t = rest.slice(d.len).trim();
      t = t.replace(/^\d{1,2}\.\d{1,2}\.\d{2,4}\s+/, '').replace(/\s+\d{1,2}\.\d{1,2}\.\d{4}$/, '').trim();
      akt = { datum: iso(d.d, d.m, y), betrag: betraege[0].wert, explizit: betraege[0].explizit, saldo: betraege.length > 1 ? betraege[1].wert : null, kopf: t, zusatz: [], zeile: i };
      roh.push(akt);
      continue;
    }
    if (akt) {
      let t = line.trim();
      if (/^\d{4}$/.test(t)) continue;
      const dz = datumAmAnfang(t);
      if (dz && dz.y) t = t.slice(dz.len).trim();
      if (t && akt.zusatz.join(' ').length < 400) akt.zusatz.push(t);
    }
  }
  let vorher = anfang;
  for (const b of roh) {
    const abs = Math.abs(b.betrag);
    if (b.saldo != null && vorher != null && Math.abs(Math.abs(b.saldo - vorher) - abs) < 0.011) b.betrag = b.saldo - vorher >= 0 ? abs : -abs;
    else if (b.explizit || mitVorzeichen) { /* Vorzeichen aus dem Dokument */ }
    else b.betrag = PLUS_WORTE.test(b.kopf) ? abs : -abs;
    if (b.saldo != null) vorher = b.saldo;
  }
  const buchungen = roh.filter((b) => b.datum && b.betrag).map((b) => {
    const art = (b.kopf.match(/^(Lastschrift aktiv|Lastschrift|Gutschrift\/Dauerauftrag|Gutschrift|Echtzeitüberweisung|Überweisung|Ueberweisung|Dauerauftrag\/Terminueberw\.|Dauerauftrag|Abbuchung|Entgelt|Zinsen|Abschluss|Retoure|Kauf eines Finanzinstruments|Verkauf eines Finanzinstruments|Kauf|Verkauf|Erhaltene Zinsen|Ausschüttung|Steuern?|Kartenzahlung|Bargeldauszahlung)\b/i) || [''])[0];
    const empfaenger = b.kopf.slice(art.length).trim();
    return { datum: b.datum, betrag: r2(b.betrag), art: art || '', empfaenger, text: [b.kopf, ...b.zusatz].join(' ').replace(/\s+/g, ' ').trim(), zusatz: b.zusatz.join(' ') };
  });
  const hinweise = [];
  let saldoOk = null;
  if (anfang != null && ende != null) {
    const summe = buchungen.reduce((s, b) => s + b.betrag, 0);
    const diff = r2(anfang + summe - ende);
    saldoOk = Math.abs(diff) < 0.01;
    hinweise.push(saldoOk ? 'Saldo-Prüfung stimmt.' : `Saldo-Prüfung weicht um ${diff.toFixed(2).replace('.', ',')} € ab.`);
  }
  return { buchungen, anfangsSaldo: anfang, endSaldo: ende, saldoOk, hinweise };
}

// Wertpapiergeschäfte aus Kontoauszügen von Scalable/Baader (Stück oft gerundet)
function tradesAusKonto(buchungen) {
  const out = [];
  for (const b of buchungen) {
    const t = b.text;
    const isin = ersteIsin(t);
    if (!isin) continue;
    let typ = null;
    if (/^Kauf/i.test(b.art)) typ = 'kauf';
    else if (/^Verkauf/i.test(b.art)) typ = 'verkauf';
    else if (/Ausschüttung|Dividende|Ertrag/i.test(t)) typ = 'dividende';
    if (!typ) continue;
    let stueck = null; let stueckGenau = true;
    let m = t.match(/(\d[\d.]*,\d+|\d+)\s*Stk\./) || t.match(/STK\s+(\d[\d.]*,\d+|\d+)/);
    if (m) { stueck = zahl(m[1]); stueckGenau = (String(m[1]).split(',')[1] || '').length > 2; }
    let name = '';
    const nm = t.match(/Stk\.\s+(.+)\s+\([A-Z]{2}[A-Z0-9]{9}\d\)/);
    if (nm) name = nm[1];
    else name = b.zusatz.replace(/ISIN.*$/, '').trim();
    out.push(trade({ datum: b.datum, typ, isin, name, stueck, kurs: stueck ? Math.abs(b.betrag) / stueck : null, betrag: b.betrag, quelle: 'kontoauszug', stueckGenau, naeherung: !stueckGenau }));
  }
  return out;
}

// ======================================================================
// ING
// ======================================================================
function ingAbrechnung(lines, text) {
  const kopf = (text.match(/Wertpapierabrechnung\s+([^\n]+)/) || [])[1] || '';
  const istVorab = /^\s*Vorabpauschale\s*$/m.test(text);
  const istErtrag = /Ertragsgutschrift|Dividendengutschrift|Ausschüttung|Ertragsthesaurierung/i.test(text) && !kopf;
  let typ = null;
  if (/Verkauf/.test(kopf)) typ = 'verkauf';
  else if (/Kauf/.test(kopf)) typ = 'kauf';
  else if (istVorab) typ = 'vorabpauschale';
  else if (istErtrag) typ = 'dividende';
  const isin = ersteIsin(text);
  const nameZ = lines.findIndex((l) => /^Wertpapierbezeichnung/.test(l));
  let name = nameZ >= 0 ? lines[nameZ].replace(/^Wertpapierbezeichnung\s*/, '') : '';
  if (nameZ >= 0 && lines[nameZ + 1] && !/^(Nominale|Kurs|Ex-Tag|Zahltag)/.test(lines[nameZ + 1])) name += ' ' + lines[nameZ + 1];
  let stueck = null;
  const m = text.match(/Nominale\s+Stück\s+([\d.,]+)/) || text.match(/Nominale\s+([\d.,]+)\s+Stück/);
  if (m) stueck = zahl(m[1]);
  const kurs = nachLabel(lines, /^Kurs\b/);
  const gebuehren = summeLabel(lines, /^(Provision|Handelsplatzgebühr|Börsengebühr|Transaktionsentgelt|Fremde Spesen|Ausgabeaufschlag)\b/);
  const steuern = summeLabel(lines, /^(Kapitalertragsteuer|Solidaritätszuschlag|Kirchensteuer|Quellensteuer)\b/);
  const endbetrag = nachLabel(lines, /^(Endbetrag zu Ihren (Lasten|Gunsten)|Gesamtbetrag zu Ihren (Lasten|Gunsten)|Endbetrag)\b/);
  const zuLasten = /zu Ihren Lasten/.test(text);
  const datum = datumNachLabel(text, /Ausführungstag/) || datumNachLabel(text, /Zahltag/) || datumNachLabel(text, /Datum:/);
  const wiederanlage = /Wiederanlage/i.test(kopf);
  let betrag = endbetrag == null ? null : (typ === 'kauf' || zuLasten ? -Math.abs(endbetrag) : Math.abs(endbetrag));
  if (typ === 'vorabpauschale') betrag = zuLasten ? -Math.abs(endbetrag || 0) : 0;
  return { trades: typ ? [trade({ datum, typ, isin, name, stueck, kurs, betrag, gebuehren, steuern: typ === 'vorabpauschale' ? Math.abs(betrag || 0) : steuern, wiederanlage, sparplan: /Sparplan/.test(kopf) })] : [], hinweise: typ ? [] : ['Art der ING-Abrechnung nicht erkannt.'] };
}

function ingDepotauszug(lines, text) {
  const stichtag = isoAus((text.match(/(?:zum|per)\s+(\d{1,2}\.\d{1,2}\.\d{4})/) || [])[1]) || datumNachLabel(text, /Datum:/);
  const positionen = [];
  lines.forEach((l, i) => {
    const m = l.match(/^([\d.,]+)\s+Stück\s+(.+?)\s+([\d.,]+)\s+EUR\s+([\d.,]+)\s+EUR\s*$/);
    if (!m) return;
    positionen.push({ isin: ersteIsin(lines.slice(i, i + 4).join(' ')), name: m[2], stueck: zahl(m[1]), kurs: zahl(m[3]), wert: zahl(m[4]), datum: stichtag });
  });
  return { positionen, stichtag, hinweise: positionen.length ? [] : ['Keine Positionen im Depotauszug gefunden.'] };
}

// ======================================================================
// Scalable Capital (neu) und Baader Bank (alt)
// ======================================================================
function scalableAbrechnung(lines, text) {
  const out = [];
  const datum = datumNachLabel(text, /Ausführung/) || datumNachLabel(text, /Datum/);
  const wiederanlage = /Automatische Wiederanlage/.test(text) && !/Sparplan/.test(text);
  lines.forEach((l, i) => {
    const m = l.match(/^(Kauf|Verkauf)\s+(.+?)\s+([\d.,]+)\s+Stk\.\s+([\d.,]+)\s+EUR\s+([\d.,]+)\s+EUR/);
    if (!m) return;
    const typ = m[1] === 'Kauf' ? 'kauf' : 'verkauf';
    const gebuehren = summeLabel(lines, /^(Ordergebühr|Fremdkostenzuschlag|Börsengebühr|Gebühr|Transaktionsgebühr)\b/);
    const steuern = summeLabel(lines, /^(Kapitalertragsteuer|Solidaritätszuschlag|Kirchensteuer)\b/);
    const gesamt = nachLabel(lines, /^(Belastung|Gutschrift)\b/);
    const kw = zahl(m[5]);
    const betrag = typ === 'kauf' ? -(gesamt ?? kw + gebuehren) : (gesamt ?? kw - gebuehren - steuern);
    out.push(trade({ datum, typ, isin: ersteIsin(lines.slice(i, i + 3).join(' ')), name: m[2], stueck: zahl(m[3]), kurs: zahl(m[4]), betrag, gebuehren, steuern, wiederanlage, sparplan: /Sparplan/.test(text) }));
  });
  return { trades: out, hinweise: out.length ? [] : ['Keine Position in der Scalable-Abrechnung gefunden.'] };
}

function scalableDepotauszug(lines, text) {
  const stichtag = isoAus((text.match(/per\s+(\d{1,2}\.\d{1,2}\.\d{4})/) || [])[1]);
  const positionen = [];
  lines.forEach((l, i) => {
    const m = l.match(/^(\d[\d,]*(?:\.\d+)?)\s+(.+?)\s+(Girosammelverwahrung|Wertpapierrechnung|Streifbandverwahrung)\s+([\d.,]+)\s+EUR/);
    if (!m) return;
    const stueck = zahlEn(m[1]); const wert = zahl(m[4]);
    positionen.push({ isin: ersteIsin(lines.slice(i, i + 2).join(' ')), name: m[2], stueck, kurs: stueck ? wert / stueck : null, wert, datum: stichtag });
  });
  return { positionen, stichtag, hinweise: positionen.length ? [] : ['Keine Positionen im Depotauszug gefunden.'] };
}

function scalableEinlieferung(lines, text) {
  const out = [];
  lines.forEach((l, i) => {
    const m = l.match(/^(\d[\d,]*(?:\.\d+)?)\s+(.+?)\s+(Girosammelverwahrung|Wertpapierrechnung)\s+(\d{1,2}\.\d{1,2}\.\d{4})/);
    if (!m) return;
    out.push(trade({ datum: isoAus(m[4]), typ: /Auslieferung/i.test(text) ? 'auslieferung' : 'einlieferung', isin: ersteIsin(lines.slice(i, i + 2).join(' ')), name: m[2], stueck: zahlEn(m[1]), betrag: 0 }));
  });
  return { trades: out, hinweise: out.length ? [] : ['Keine Einlieferung gefunden.'] };
}

function baaderDepotauszug(lines, text) {
  const stichtag = isoAus((text.match(/Depotauszug per\s+(\d{1,2}\.\d{1,2}\.\d{4})/) || [])[1]);
  const positionen = [];
  lines.forEach((l, i) => {
    const m = l.match(/^Stück\s+([\d.,]+)\s+.*?EUR\s+([\d.,]+)\s+([\d.,]+)\s+EUR/);
    if (!m) return;
    const block = lines.slice(i + 1, i + 4);
    const name = (block.find((x) => !/ISIN|WKN/.test(x)) || '').trim();
    positionen.push({ isin: ersteIsin(lines.slice(i, i + 4).join(' ')), name, stueck: zahl(m[1]), kurs: zahl(m[2]), wert: zahl(m[3]), datum: stichtag });
  });
  return { positionen, stichtag, hinweise: [] };
}

function baaderEreignis(lines, text) {
  const isin = ersteIsin(text);
  const stk = zahl((text.match(/STK\s+([\d.,]+)/) || [])[1]);
  const name = ((lines.find((l) => /^STK\s+[\d.,]+\s+/.test(l)) || '').replace(/^STK\s+[\d.,]+\s+/, ''));
  const datum = datumNachLabel(text, /Handelstag:/) || datumNachLabel(text, /Zahltag:/) || datumNachLabel(text, /Valuta:/);
  if (/Depotauslieferung/.test(text)) return { trades: [trade({ datum, typ: 'auslieferung', isin, name, stueck: stk, betrag: 0 })], hinweise: [] };
  if (/Depoteinlieferung/.test(text)) return { trades: [trade({ datum, typ: 'einlieferung', isin, name, stueck: stk, betrag: 0 })], hinweise: [] };
  if (/^Vorabpauschale$/m.test(text)) {
    const steuer = summeLabel(lines, /^(Kapitalertragsteuer|Solidaritätszuschlag|Kirchensteuer)\b/);
    return { trades: [trade({ datum, typ: 'vorabpauschale', isin, name, stueck: stk, betrag: -steuer, steuern: steuer })], hinweise: [] };
  }
  return { trades: [], hinweise: ['Baader-Mitteilung ohne auswertbaren Inhalt.'] };
}

// ======================================================================
// Trade Republic
// ======================================================================
function trBuchungsbetrag(lines) {
  const i = lines.findIndex((l) => /^(VERRECHNUNGSKONTO|IBAN)\s+(VALUTA|WERTSTELLUNG|BUCHUNGSDATUM|DATUM)/.test(l));
  if (i < 0) return null;
  const n = betraegeIn(lines[i + 1] || '');
  return n.length ? n[n.length - 1] : null;
}
function trAbrechnung(lines, text) {
  const datum = datumNachLabel(text, /(?:Sparplanausführung|Kauf|Verkauf) am/) || datumNachLabel(text, /DATUM/);
  let typ = null;
  if (/VORABPAUSCHALE/.test(text)) typ = 'vorabpauschale';
  else if (/DIVIDENDE|AUSSCHÜTTUNG|ERTRÄGNISAUSSCHÜTTUNG/.test(text)) typ = 'dividende';
  else if (/Verkauf|VERKAUF/.test(text)) typ = 'verkauf';
  else if (/Kauf|SPARPLAN|Sparplan/.test(text)) typ = 'kauf';
  const isin = ersteIsin(text);
  let stueck = null; let kurs = null; let name = '';
  const pos = lines.find((l) => /\s[\d.,]+\s+(Stk\.|Stück)/.test(l));
  if (pos) {
    const m = pos.match(/^(.*?)\s+([\d.,]+)\s+(?:Stk\.|Stück)(?:\s+([\d.,]+)\s+(?:EUR|USD))?/);
    if (m) { name = m[1]; stueck = zahl(m[2]); kurs = m[3] ? zahl(m[3]) : null; }
  }
  const gebuehren = summeLabel(lines, /^(Fremdkostenzuschlag|Ordergebühr|Gebühr)\b/);
  const steuern = summeLabel(lines, /^(Kapitalertrag(s)?steuer|Solidaritätszuschlag|Kirchensteuer|Quellensteuer)\b/);
  let betrag = trBuchungsbetrag(lines);
  if (betrag == null) { const g = lines.filter((l) => /^GESAMT\b/.test(l)).pop(); if (g) { const n = betraegeIn(g); betrag = n.length ? n[n.length - 1] : null; if (betrag != null && typ === 'kauf') betrag = -Math.abs(betrag); } }
  if (!typ) return { trades: [], hinweise: ['Art der Trade-Republic-Abrechnung nicht erkannt.'] };
  return { trades: [trade({ datum, typ, isin, name, stueck, kurs, betrag: typ === 'vorabpauschale' ? (betrag || 0) : betrag, gebuehren, steuern: typ === 'vorabpauschale' ? Math.abs(betrag || 0) : steuern, sparplan: /SPARPLAN|Sparplan/.test(text) })], hinweise: [] };
}

// ======================================================================
// FNZ / finvesto (VL-Depot): Umsatzliste
// ======================================================================
function fnzUmsaetze(lines, text) {
  const trades = [];
  for (let i = 0; i < lines.length - 1; i++) {
    const kopf = lines[i].match(/^([A-ZÄÖÜ][^\d]+?)\s+([\d.,]+)\s+EUR\s*$/);
    const zeile = lines[i + 1].match(/^\d{2}\s+([A-Z]{2}[A-Z0-9]{9}\d)\s+(\d{2}\.\d{2}\.\d{4})\s+(-?[\d.,]+)\s+(-?[\d.,]+)\s+EUR/);
    if (!kopf || !zeile) continue;
    const art = kopf[1].trim();
    const anteile = zahl(zeile[3]); const betragRoh = zahl(zeile[4]);
    const name = (lines[i + 2] || '').replace(/\s+\d{2}\.\d{2}\.\d{4}\s*$/, '');
    let typ = 'kauf'; let betrag = -Math.abs(betragRoh); let gebuehren = 0; let wiederanlage = false;
    if (/^Entgelt/.test(art)) { typ = 'entgelt'; betrag = 0; gebuehren = Math.abs(betragRoh); }
    else if (/^Verkauf/.test(art)) { typ = 'verkauf'; betrag = Math.abs(betragRoh); }
    else if (/Fondsertrag|Ausschüttung/.test(art)) { typ = 'dividende'; betrag = Math.abs(betragRoh); }
    else if (/Wiederanlage/.test(art)) { typ = 'kauf'; wiederanlage = true; }
    else if (/Vorabpauschale/.test(art)) { typ = 'vorabpauschale'; betrag = -Math.abs(betragRoh); }
    trades.push(trade({ datum: isoAus(zeile[2]), typ, isin: zeile[1], name, stueck: Math.abs(anteile), kurs: zahl(kopf[2]), betrag, gebuehren, wiederanlage }));
  }
  const bestand = zahl((text.match(/Bestand:\s*([\d.,]+)\s*EUR/) || [])[1]);
  const stichtag = isoAus((text.match(/(\d{2}\.\d{2}\.\d{4})\s+\d{2}:\d{2}\s+Uhr/) || [])[1]);
  const von = isoAus((text.match(/Zeitraum:\s*(\d{2}\.\d{2}\.\d{4})/) || [])[1]);
  const positionen = [];
  const alle = [...new Set(trades.map((t) => t.isin))];
  if (bestand != null && alle.length === 1) positionen.push({ isin: alle[0], name: trades[0].name, stueck: null, kurs: null, wert: bestand, datum: stichtag, nurWert: true });
  return { trades, positionen, stichtag, zeitraum: von ? { von, bis: stichtag } : null, hinweise: trades.length ? [] : ['Keine Umsätze gefunden.'] };
}

// ======================================================================
// Kreditkarten
// ======================================================================
function bankNorwegian(lines, text) {
  const buchungen = []; const zahlungen = [];
  for (const l of lines) {
    const d = datumAmAnfang(l);
    if (!d || !d.y) continue;
    const rest = l.slice(d.len).trim();
    const datum = iso(d.d, d.m, d.y);
    const pay = rest.match(/^(Payment|Zahlung|Einzahlung)\s+(-?[\d.,]+)$/i);
    if (pay) { zahlungen.push({ datum, betrag: Math.abs(zahl(pay[2])) }); continue; }
    const m = rest.match(/^(.+?)\s+\d{6}\*+\d{4}\s+(-?[\d.,]+)\s+([A-Z]{3})(?:\s+[\d.,]+)?\s+(-?[\d.,]+)$/);
    if (!m) continue;
    buchungen.push({ datum, betrag: r2(-zahl(m[4])), art: 'Kartenzahlung', empfaenger: m[1].replace(/\s*,.*$/, '').trim(), text: m[1] + (m[3] !== 'EUR' ? ` (${m[2]} ${m[3]})` : ''), zusatz: '' });
  }
  const gesamt = zahl((text.match(/Gesamtbetrag\s+\d{2}\.\d{2}\.\d{4}\s+EUR\s+([\d.,-]+)/) || [])[1]);
  return { buchungen, karte: { name: 'Bank Norwegian', rechnungsdatum: datumNachLabel(text, /Rechnungsdatum/), faellig: datumNachLabel(text, /Fälligkeitsdatum/), gesamt, zahlungen }, hinweise: [] };
}
function amazonVisa(lines, text) {
  const buchungen = [];
  let letzte = null;
  for (const l of lines) {
    const m = l.match(/^(\d{2}\.\d{2}\.\d{4})\s+\*+\d{4}\s+(.+?)\s+([-+])\s?([\d.,]+)\s+€(?:\s+[-+]?\s?\d+)?\s*$/);
    if (m) {
      const b = zahl(m[4]) * (m[3] === '-' ? -1 : 1);
      if (!b) { letzte = null; continue; }
      letzte = { datum: isoAus(m[1]), betrag: r2(b), art: 'Kartenzahlung', empfaenger: m[2].replace(/\s+[A-Z0-9]{9,}$/, ''), text: m[2], zusatz: '' };
      buchungen.push(letzte);
      continue;
    }
    if (letzte && /^Gebühr$/.test(l.trim())) { letzte.text += ' Gebühr'; letzte.empfaenger += ' (Gebühr)'; }
  }
  const abbuchung = zahl((text.match(/Der Betrag von\s+([\d.,]+)\s*€\s+wird am/) || [])[1]);
  return { buchungen, karte: { name: 'Amazon Visa', rechnungsdatum: datumNachLabel(text, /Abschlussdatum/), faellig: datumNachLabel(text, /Buchungsdatum/), gesamt: abbuchung, zahlungen: [] }, hinweise: [] };
}

// ======================================================================
// BSDEX (CSV)
// ======================================================================
function csvZeilen(text) {
  const rows = []; let row = []; let feld = ''; let q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { feld += '"'; i++; } else q = false; } else feld += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(feld); feld = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(feld); rows.push(row); row = []; feld = ''; }
    else feld += c;
  }
  if (feld || row.length) { row.push(feld); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
function bsdexCsv(text) {
  const rows = csvZeilen(text);
  const kopf = rows.shift() || [];
  const idx = (name) => kopf.indexOf(name);
  const trades = []; const hinweise = [];
  for (const r of rows) {
    const typ = r[idx('Transaktionstyp')]; const seite = r[idx('Seite')]; const status = r[idx('Status')];
    const menge = zahl(String(r[idx('Betrag')] || '').replace(/BTC/, '').trim());
    const datum = isoAus(r[idx('Finalisiert am')] || r[idx('Erstellt')]);
    if (/Auszahlung/i.test(typ)) { hinweise.push(`Auszahlung ${String(menge).replace('.', ',')} BTC am ${datum} = Übertrag auf eigene Wallet, Bestand zählt weiter.`); continue; }
    if (!/Ausgeführt|Abgeschlossen/i.test(status || '')) continue;
    if (/Kaufen|Verkaufen/.test(seite || '')) {
      const preis = zahl(r[idx('Ausführungspreis')]) || zahl(r[idx('Limitpreis')]);
      const gebuehr = zahl(r[idx('Transaktionsentgelt')]) || 0;
      const kauf = /Kaufen/.test(seite);
      const kw = (menge || 0) * (preis || 0);
      trades.push(trade({ datum, typ: kauf ? 'kauf' : 'verkauf', isin: 'BTC', name: 'Bitcoin', stueck: menge, kurs: preis, betrag: kauf ? -(kw + gebuehr) : kw - gebuehr, gebuehren: gebuehr }));
    }
  }
  return { trades, hinweise };
}

// ======================================================================
// Scalable Capital: Transaktions-Export (CSV, Spaltennamen je nach App-Sprache)
// ID;Datum;Typ;Status;Beschreibung;Währung;Betrag;Anzahl;ISIN;Untertyp;Seite
// ======================================================================
const SC_SPALTEN = {
  datum: /^(datum|date|data|fecha)$/i, typ: /^(typ|type|tipo)$/i, status: /^(status|stato|estado)$/i,
  name: /^(beschreibung|description|descrizione|descripci[oó]n)$/i, betrag: /^(betrag|amount|importo|importe)$/i,
  stueck: /^(anzahl|stück|stueck|quantity|shares|quantit[aà]|cantidad)$/i, isin: /^isin$/i,
  untertyp: /^(untertyp|subtype|sottotipo|subtipo)$/i, seite: /^(seite|side|lato|lado)$/i,
};
function istScalableCsv(text) { return /SECURITY_TRANSACTION|CASH_TRANSACTION/.test(text) && /;ISIN;/i.test(text.split('\n')[0] || ''); }
function scalableCsv(text) {
  const zeilen = text.replace(/^﻿/, '').split(/\r?\n/).filter((z) => z.trim());
  const kopf = zeilen.shift().split(';').map((x) => x.trim());
  const ix = {};
  for (const [k, re] of Object.entries(SC_SPALTEN)) ix[k] = kopf.findIndex((h) => re.test(h));
  const zeilenObj = zeilen.map((z) => { const f = z.split(';'); const g = (k) => (ix[k] >= 0 ? (f[ix[k]] || '').trim() : ''); return { datum: g('datum').slice(0, 10), typ: g('typ'), status: g('status'), name: g('name'), betrag: zahl(g('betrag')), stueck: zahl(g('stueck')), isin: g('isin'), untertyp: g('untertyp'), seite: g('seite') }; })
    .filter((r) => /SETTLED/i.test(r.status));
  return scalableZeilen(zeilenObj);
}
// Gemeinsam für CSV-Export und Online-Abruf
function scalableZeilen(zeilenObj) {
  const trades = []; const hinweise = [];
  // Überträge zwischen eigenen Depots (Wechsel Baader → Scalable Bank): Ein- und Auslieferung gleicher Stückzahl
  const uebertraege = zeilenObj.filter((r) => /TRANSFER_(IN|OUT)/.test(r.untertyp) && r.isin);
  for (const r of zeilenObj) {
    if (/^SECURITY_TRANSACTION$/.test(r.typ) && /BUY|SELL/.test(r.seite) && r.isin && r.stueck) {
      const kauf = r.seite === 'BUY';
      trades.push(trade({ datum: r.datum, typ: kauf ? 'kauf' : 'verkauf', isin: r.isin, name: r.name, stueck: r.stueck, kurs: Math.abs(r.betrag) / r.stueck, betrag: r.betrag, sparplan: /SAVINGS_PLAN/.test(r.untertyp), quelle: 'csv' }));
    } else if (/^NON_TRADE_SECURITY_TRANSACTION$/.test(r.typ) && r.isin && r.stueck) {
      if (/TRANSFER_IN/.test(r.untertyp) || /TRANSFER_OUT/.test(r.untertyp)) {
        const ein = /TRANSFER_IN/.test(r.untertyp);
        const partner = uebertraege.find((x) => x !== r && x.isin === r.isin && Math.abs(x.stueck - r.stueck) < 1e-6 && /TRANSFER_(IN|OUT)/.test(x.untertyp) && x.untertyp !== r.untertyp);
        trades.push(trade({ datum: r.datum, typ: ein ? 'einlieferung' : 'auslieferung', isin: r.isin, name: r.name, stueck: r.stueck, betrag: 0, quelle: 'csv', intern: !!partner }));
        if (ein && !partner) hinweise.push(`Einlieferung ${r.name} am ${r.datum}: Einstand fehlt im Export, bitte unter „Wertpapier-Buchungen“ ergänzen.`);
      } else if (/SWAP_OUT/.test(r.untertyp)) {
        // z. B. Knock-out eines Zertifikats: Ausbuchung ohne Erlös
        trades.push(trade({ datum: r.datum, typ: 'verkauf', isin: r.isin, name: r.name, stueck: r.stueck, kurs: 0, betrag: Math.max(0, r.betrag || 0), quelle: 'csv' }));
        hinweise.push(`${r.name}: Ausbuchung am ${r.datum} ohne Erlös (Totalverlust).`);
      }
    }
  }
  return { trades, hinweise };
}

// Online-Abruf über die Scalable CLI: gleiche Buchungsarten wie im CSV-Export, dazu Ausschüttungen und der heutige Bestand
function scalableAbruf({ buchungen, bestand, krypto = 0 }, heute) {
  const num = (x) => (x == null || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));
  // Zeitpunkte kommen in UTC, gebucht wird nach deutschem Kalendertag
  const tag = (s) => { const d = new Date(s || NaN); return isNaN(d) ? null : new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); };
  const gilt = buchungen.filter((b) => /^(SETTLED|FILLED)$/.test(b.status || '') && !b.is_cancellation && tag(b.last_event_datetime));
  const namen = {};
  for (const h of bestand) if (h.isin && h.name) namen[h.isin] = h.name;
  for (const b of gilt) if (b.isin && b.description && !namen[b.isin]) namen[b.isin] = b.description;
  const fremd = new Set(); let unbekannt = 0;
  const zeilen = []; const ertraege = [];
  for (const b of gilt) {
    if (b.unknown_summary_type) { unbekannt++; continue; }
    const betrag = num(b.amount);
    if (b.currency && b.currency !== 'EUR') { fremd.add(b.currency); continue; }
    const datum = tag(b.last_event_datetime);
    if (b.cash_transaction_type) {
      if (/DISTRIBUTION/.test(b.cash_transaction_type) && b.related_isin && betrag) ertraege.push(trade({ datum, typ: 'dividende', isin: b.related_isin, name: namen[b.related_isin] || b.description, betrag, quelle: 'csv' }));
      continue;
    }
    const stueck = num(b.quantity) ?? num(b.eltif_quantity);
    // Vorzeichen selbst setzen: Kauf kostet, Verkauf bringt Geld
    const seite = b.side || '';
    zeilen.push({ datum, typ: b.type || '', status: b.status, name: namen[b.isin] || b.description || '', betrag: seite === 'BUY' ? -Math.abs(betrag || 0) : Math.abs(betrag || 0), stueck: stueck == null ? null : Math.abs(stueck), isin: b.isin || '', untertyp: b.security_transaction_type || b.non_trade_security_transaction_type || '', seite });
  }
  const r = scalableZeilen(zeilen);
  const positionen = bestand.filter((h) => h.isin && num(h.quantity) > 0).map((h) => {
    const stueck = num(h.quantity); const wert = h.valuation_currency === 'EUR' ? num(h.valuation) : null;
    return { isin: h.isin, name: h.name || h.isin, stueck, kurs: wert ? wert / stueck : null, wert, datum: heute };
  });
  const hinweise = [...r.hinweise];
  if (krypto) hinweise.push('Krypto-Buchungen bei Scalable werden nicht übernommen.');
  if (fremd.size) hinweise.push(`Buchungen in ${[...fremd].join(', ')} werden nicht übernommen.`);
  if (unbekannt) hinweise.push(`${unbekannt} Buchungen unbekannter Art übersprungen.`);
  const trades = [...r.trades, ...ertraege].map((t) => ({ ...t, abruf: true }));
  if (!trades.length && positionen.length) throw new Error('Scalable: Bestand ohne Buchungen erhalten, nichts übernommen.');
  return { datei: 'Scalable-Abruf', bank: 'Scalable Capital', art: 'wertpapier', konto: '', korrektur: false, buchungen: [], trades, positionen, hinweise };
}

// ======================================================================
// Erkennung
// ======================================================================
function erkenneFormat(volltext) {
  const text = volltext.split('\n').slice(0, 40).join('\n') + '\n' + volltext.split('\n').slice(-12).join('\n');
  const kopf3 = volltext.split('\n').slice(0, 3).join('\n');
  const ing = /ING-DiBa|ING Deutschland/.test(kopf3);
  if (!ing && /Bank Norwegian-Karte|Bank Norwegian/.test(kopf3 + volltext.split('\n').slice(0, 6).join('\n'))) return { bank: 'Bank Norwegian', art: 'karte', fn: bankNorwegian };
  if (!ing && /^Amazon Visa/m.test(kopf3) && /Kartenabrechnung/.test(kopf3)) return { bank: 'Amazon Visa', art: 'karte', fn: amazonVisa };
  if (/finvesto|FNZ Bank/i.test(text) && /Umsätze im Zeitraum/.test(text)) return { bank: 'FNZ', art: 'wertpapier', fn: fnzUmsaetze };
  if (/TRADE REPUBLIC|Trade Republic/.test(text)) {
    if (/WERTPAPIERABRECHNUNG|VORABPAUSCHALE|DIVIDENDE|AUSSCHÜTTUNG/.test(text)) return { bank: 'Trade Republic', art: 'wertpapier', fn: trAbrechnung };
    if (/ABRECHNUNG ZINSEN/.test(text)) return { bank: 'Trade Republic', art: 'info', grund: 'Zinsabrechnung (Verrechnungskonto)' };
    if (/KONTOAUSZUG/.test(text) && /DATUM\s+TYP/.test(volltext)) return { bank: 'Trade Republic', art: 'konto', fn: parseKonto };
    return { bank: 'Trade Republic', art: 'info', grund: 'Bestätigung ohne Buchung' };
  }
  if (/Baader Bank/.test(text)) {
    if (/Depotauszug per/.test(text)) return { bank: 'Baader Bank', art: 'depot', fn: baaderDepotauszug };
    if (/Perioden-Kontoauszug/.test(text)) return { bank: 'Baader Bank', art: 'konto', fn: parseKonto, broker: true };
    if (/Depotauslieferung|Depoteinlieferung|^Vorabpauschale$/m.test(text)) return { bank: 'Baader Bank', art: 'wertpapier', fn: baaderEreignis };
    return { bank: 'Baader Bank', art: 'info', grund: 'Mitteilung ohne Buchungen' };
  }
  if (/Scalable Capital/.test(text)) {
    if (/^Wertpapierabrechnung/m.test(text)) return { bank: 'Scalable Capital', art: 'wertpapier', fn: scalableAbrechnung };
    if (/^Depotauszug/m.test(text)) return { bank: 'Scalable Capital', art: 'depot', fn: scalableDepotauszug };
    if (/^Depot(ein|aus)lieferung/m.test(text)) return { bank: 'Scalable Capital', art: 'wertpapier', fn: scalableEinlieferung };
    if (/^Kontoauszug/m.test(text)) return { bank: 'Scalable Capital', art: 'konto', fn: parseKonto, broker: true };
    return { bank: 'Scalable Capital', art: 'info', grund: 'Mitteilung ohne Buchungen' };
  }
  if (ing || /ING-DiBa|ING Deutschland/.test(text)) {
    if (/depotauszug/i.test(text) && /Stücke\/Nominale/.test(text)) return { bank: 'ING', art: 'depot', fn: ingDepotauszug };
    if (/Wertpapierabrechnung|Ertragsgutschrift|Dividendengutschrift|^Vorabpauschale$|Ausschüttung/m.test(text) && isins(text).length) return { bank: 'ING', art: 'wertpapier', fn: ingAbrechnung };
    if (/Girokonto|Extra-Konto|Kontoauszug/.test(text)) return { bank: 'ING', art: 'konto', fn: (l, t) => parseKonto(l, t, { valutaZeile: true }) };
  }
  return { bank: 'Unbekannt', art: 'unbekannt' };
}

function kontoKennung(text) {
  const m = text.match(/\b(DE\d{2}(?:\s?\d{4}){4}\s?\d{2})\b/);
  return m ? m[1].replace(/\s/g, '') : '';
}
const MONATSNAMEN = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

function analysiere(seiten, dateiname = '') {
  const lines = seiten.flat().map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim() !== '');
  const text = lines.join('\n');
  const f = erkenneFormat(text);
  const erg = { datei: dateiname, bank: f.bank, art: f.art, konto: kontoKennung(text), korrektur: /Korrektur/i.test(dateiname), buchungen: [], trades: [], positionen: [], hinweise: [] };
  const zr = text.match(/Zeitraum\s*:?\s*(\d{2}\.\d{2}\.\d{4})\s*-\s*(\d{2}\.\d{2}\.\d{4})/) || text.match(/Abrechnungszeitraum\s+(\d{2}\.\d{2}\.\d{4})\s*-\s*(\d{2}\.\d{2}\.\d{4})/);
  if (zr) erg.zeitraum = { von: isoAus(zr[1]), bis: isoAus(zr[2]) };
  const monat = text.match(new RegExp(`Kontoauszug\\s+(${MONATSNAMEN.join('|')})\\s+(\\d{4})`));
  if (monat && !erg.zeitraum) {
    const mi = MONATSNAMEN.indexOf(monat[1]) + 1;
    erg.zeitraum = { von: iso(1, mi, monat[2]), bis: iso(new Date(+monat[2], mi, 0).getDate(), mi, monat[2]) };
  }
  if (f.grund) erg.hinweise.push('Übersprungen: ' + f.grund + '.');
  if (!f.fn) { if (f.art === 'unbekannt') erg.hinweise.push('Dokumentart nicht erkannt.'); return erg; }
  const r = f.fn(lines, text);
  Object.assign(erg, r, { hinweise: [...erg.hinweise, ...(r.hinweise || [])] });
  if (f.broker) erg.trades = tradesAusKonto(erg.buchungen);
  // Stand des Freistellungsauftrags nach dem Geschäft (ING, Trade Republic)
  const fRest = text.match(/Sparer-Pauschbetrag nach (?:Geschäft|Ertrag)\s+(-?[\d.]+,\d{2})\s*EUR/);
  const fTr = text.match(/Freistellungsauftrag\s*\(eingereicht:\s*([\d.,]+)\s*EUR\)\s+(-?[\d.]+,\d{2})\s*EUR\s+(-?[\d.]+,\d{2})\s*EUR/);
  if (fRest || fTr) {
    const dm = text.match(/Datum:?\s+(\d{2}\.\d{2}\.\d{4})/) || text.match(/DATUM\s+(\d{2}\.\d{2}\.\d{4})/);
    const datum = dm ? isoAus(dm[1]) : (erg.trades[0] && erg.trades[0].datum) || null;
    if (datum) erg.fsa = fRest ? { datum, rest: zahl(fRest[1]) } : { datum, rest: zahl(fTr[3]), eingereicht: zahl(fTr[1]) };
  }
  // Ordernummer: unterscheidet zwei gleiche Käufe am selben Tag von einer doppelt abgelegten Abrechnung
  const ref = text.match(/\b(?:Ordernummer|Auftragsnummer|Order-?Nr\.?)\s*:?\s*([A-Z0-9][A-Z0-9-]{4,})/i) || text.match(/\bORDER\s+([0-9a-f]{4,}(?:-[0-9a-f]{4,})+)\b/);
  if (f.art === 'wertpapier' && ref && /\d/.test(ref[1]) && erg.trades.length === 1) erg.trades[0].ref = ref[1];
  for (const t of erg.trades) {
    if (!t.isin) erg.hinweise.push('ISIN fehlt.');
    if (t.betrag == null) erg.hinweise.push('Betrag fehlt.');
    if ((t.typ === 'kauf' || t.typ === 'verkauf') && !t.stueck) erg.hinweise.push('Stückzahl fehlt.');
  }
  return erg;
}

function analysiereCsv(text, dateiname = '') {
  if (istScalableCsv(text)) {
    return { datei: dateiname, bank: 'Scalable Capital', art: 'wertpapier', konto: '', korrektur: false, buchungen: [], positionen: [], ...scalableCsv(text) };
  }
  if (/Kryptowährung/.test(text) && /Transaktionstyp/.test(text)) {
    return { datei: dateiname, bank: 'BSDEX', art: 'wertpapier', konto: '', korrektur: false, buchungen: [], positionen: [], ...bsdexCsv(text) };
  }
  return { datei: dateiname, bank: 'Unbekannt', art: 'unbekannt', buchungen: [], trades: [], positionen: [], hinweise: ['CSV-Format nicht erkannt.'] };
}

module.exports = { analysiere, analysiereCsv, scalableAbruf, zahl, zahlEn, datumAmAnfang, betraegeAmEnde, isinGueltig, isins, parseKonto, csvZeilen };
