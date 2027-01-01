// Rechenkern: Datenbestand, Import-Zusammenführung, FIFO, IZF, Budget.
// Läuft im Fenster (window.Kern) und in den Tests (require).
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Kern = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const TAG = 86400000;
  const r2 = (x) => Math.round(x * 100) / 100;
  const heuteIso = () => new Date().toISOString().slice(0, 10);
  const tageZwischen = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / TAG);
  function hash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }

  // ------------------------------------------------------------------
  // Voreinstellungen (aus Felix' Anforderungen)
  // ------------------------------------------------------------------
  // Persönliche Voreinstellungen (Konten, Kinder, eigene Regeln) liegen NICHT im Code,
  // sondern in einer lokalen Datei, die unter Einstellungen geladen wird.
  // Unbekannte Ordner werden beim Import automatisch als Konto angelegt.
  const KONTEN = [];
  const KINDER = [];
  const HEBEL = ['FR0010755611'];

  const K = (name, art, extra = {}) => ({ name, art, ...extra });
  const KATEGORIEN = [
    K('Gehalt', 'einnahme'), K('Gehalt Partner/in', 'einnahme'), K('Elterngeld', 'einnahme'), K('Arbeitsagentur', 'einnahme'),
    K('Familie', 'einnahme'), K('Einspeisung & Erstattungen Energie', 'einnahme'), K('Steuererstattung', 'einnahme', { einmalig: true }),
    K('Rückzahlung privater Kredit', 'einnahme', { einmalig: true }), K('Autoverkauf', 'einnahme', { einmalig: true }), K('Rente (einmalig)', 'einnahme', { einmalig: true }), K('Sonstige Einnahmen', 'einnahme'),
    K('Wohnen & Kredite', 'ausgabe'), K('Lebensmittel & Drogerie', 'ausgabe'), K('Energie & Nebenkosten', 'ausgabe'), K('Versicherungen & Vorsorge', 'ausgabe'),
    K('Mobilität', 'ausgabe'), K('Kita & Kinder', 'ausgabe'), K('Haus, Garten & Einrichtung', 'ausgabe'), K('Gesundheit & Pflege', 'ausgabe'), K('Kleidung', 'ausgabe'),
    K('Kommunikation & Medien', 'ausgabe'), K('Online-Käufe (Amazon/PayPal)', 'ausgabe'), K('Freizeit, Sport & Gastro', 'ausgabe'), K('Urlaub & Reisen', 'ausgabe'),
    K('Hobby & Bildung', 'ausgabe'), K('Geschenke & Familie', 'ausgabe'), K('Steuern & Gebühren', 'ausgabe'), K('Bargeld', 'ausgabe'),
    K('Kreditkarten (nicht aufgeschlüsselt)', 'ausgabe'), K('Sonstiges', 'ausgabe'),
    K('Sparen & Investieren', 'sparen'),
    K('Umbuchung eigene Konten', 'ausgeklammert'), K('Schulfahrt (dienstlich)', 'ausgeklammert'), K('Kreditkartenausgleich (aufgeschlüsselt)', 'ausgeklammert'), K('Depotverkauf', 'ausgeklammert'),
  ];
  // Regeln: Reihenfolge entscheidet. muster = Suchbegriffe mit | getrennt (Groß/Klein egal).
  const R = (muster, kategorie, extra = {}) => ({ muster, kategorie, ...extra });
  const REGELN = [
    R('Bargeld Klassenfahrt|Klassenfahrt|Schulfahrt|Kluehspies|Omnibusfahrten', 'Schulfahrt (dienstlich)'),
    R('Bargeldauszahlung|Geldautomat', 'Schulfahrt (dienstlich)', { monate: [1], hinweis: 'Barabhebungen im Januar = Klassenfahrt-Gelder' }),
    R('Amazon Visa|Bank Norwegian|LANDESBANK BERLIN|KARTENABRECHNUNG', 'Kreditkarten (nicht aufgeschlüsselt)', { richtung: 'aus', feld: 'empfaenger' }),
    R('Sparplan ISIN|Scalable Capital|Trade Republic|Wertpapierkauf', 'Sparen & Investieren', { richtung: 'aus' }),
    R('Wertpapierverkauf|Depotverkauf|Wertpapierabrechnung Verkauf', 'Depotverkauf', { richtung: 'ein' }),
    R('Renten Service|Rentenversicherung', 'Rente (einmalig)', { richtung: 'ein' }),
    R('Gehalt|Lohn|Bezuege|Bezüge|Besoldung', 'Gehalt', { richtung: 'ein' }),
    R('Bundesagentur|BA-Service', 'Arbeitsagentur', { richtung: 'ein' }),
    R('Elterngeld|Elterngeldstelle', 'Elterngeld', { richtung: 'ein' }),
    R('Finanzamt|Finanzkasse', 'Steuererstattung', { richtung: 'ein' }),
    R('HANSEWERK|NETZ AG|Tibber|Octopus|Vattenfall|Einspeisung', 'Einspeisung & Erstattungen Energie', { richtung: 'ein' }),
    R('AXA Krankenvers|DBV|Beihilfe|AOK|Krankenkasse|Unfallkasse', 'Gesundheit & Pflege', { richtung: 'ein' }),
    R('Darl.-Leistung|IB SH|Santander|Darlehen|Miete', 'Wohnen & Kredite', { richtung: 'aus' }),
    R('Tankrechnung|ARAL|SHELL|ESSO|TANKSTELLE|JET |DB Vertrieb|Deutsche Bahn|PARKAUTOMAT|Parkhaus|Kfz-Steuer|HVV|Westfalen Tank|Hoyer', 'Mobilität', { richtung: 'aus' }),
    R('HANSEWERK|Vattenfall|Tibber|Octopus|Raiff. Energie|RAIFFEISEN ENERGIE|WASSERBESCHAFFUNG|Stadtwerke|Schornsteinfeger', 'Energie & Nebenkosten', { richtung: 'aus' }),
    R('DBV|HUK|Condor|AXA|Allianz|AWP|Versicherung|Debeka|Signal Iduna|ottonova', 'Versicherungen & Vorsorge', { richtung: 'aus' }),
    R('Johanniter|Kita|Kindergarten|Tonies|Toniebox|Schulgeld', 'Kita & Kinder', { richtung: 'aus' }),
    R('Apple Services|iTunes|apple.com|Netflix|Spotify|Disney|Telefonica|Telekom|Vodafone|TNG|Kieler Zeitung|Rundfunk|freenet|congstar|Anthropic|Audible|YouTube', 'Kommunikation & Medien', { richtung: 'aus' }),
    R('REWE|LIDL|ALDI|EDEKA|NETTO|PENNY|ROSSMANN|DM-DROGERIE|DM DROGERIE|KAUFLAND|BAECKEREI|BÄCKEREI|famila|COFFEE CIRCLE|Markant|Sky Markt|Hofladen', 'Lebensmittel & Drogerie', { richtung: 'aus' }),
    R('APOTHEKE|PVS|Praxis|Krankenhaus|OSTEOPATH|Zahnarzt|Physio|Optik|Fielmann|Arzt|Klinik', 'Gesundheit & Pflege', { richtung: 'aus' }),
    R('TAKKO|ZALANDO|H&M|C&A|DEICHMANN|KLEIDER|Primark|Kik ', 'Kleidung', { richtung: 'aus' }),
    R('BAUHAUS|HORNBACH|OBI |RICHTER BAUSTOFFE|BAUXPERT|IKEA|HOEFFNER|GAERTNEREI|DAHLINGER|Elektro|Kanalreinigung|Tapeten|Clen Solar|Dehner|Poco|Jysk|Möbel', 'Haus, Garten & Einrichtung', { richtung: 'aus' }),
    R('Förderverein|Foerderverein|Kirchenkreis|Spende|Geschenk|UNICEF|Brot für die Welt', 'Geschenke & Familie', { richtung: 'aus' }),
    R('Finanzamt|Bundeskasse|Gebühr|Entgelt|Zoll', 'Steuern & Gebühren', { richtung: 'aus' }),
    R('Hotel|SKISTAR|booking.com|Airbnb|Reisen|Ferienwohnung|Jugendherberge|Fähre|Lufthansa|Ryanair|Eurowings', 'Urlaub & Reisen', { richtung: 'aus' }),
    R('TheosGym|Tennis|SHTV|Restaurant|IMBISS|KITCHEN|GASTHAUS|Pizza|McDonald|Burger|Cafe|Café|Kino|Schwimmbad|Freizeitpark|Eiscafe|Decathlon|Sportverein|SV ', 'Freizeit, Sport & Gastro', { richtung: 'aus' }),
    R('Buchhandlung|Thalia|Hugendubel|Volkshochschule|DPG|Filament|Fortbildung|Coursera|Udemy', 'Hobby & Bildung', { richtung: 'aus' }),
    R('Bargeldauszahlung|Geldautomat', 'Bargeld', { richtung: 'aus' }),
    R('AMAZON|AMZN|PayPal|Zahlungsdienst', 'Online-Käufe (Amazon/PayPal)', { richtung: 'aus' }),
  ];

  // Lokale Voreinstellungen übernehmen (ersetzt Konten/Kinder/Kategorien/Regeln, Daten bleiben)
  function voreinstellungen(bestand, v) {
    if (!v || v.art !== 'finanzanalyse-voreinstellungen') throw new Error('Keine Voreinstellungs-Datei.');
    const alteKat = new Set(bestand.kategorien.map((k) => k.name));
    if (Array.isArray(v.konten)) {
      const neu = v.konten.map((k) => ({ ...k }));
      for (const k of bestand.konten) if (!neu.some((n) => n.ordner === k.ordner)) neu.push(k);
      bestand.konten = neu;
    }
    if (Array.isArray(v.kinder)) bestand.kinder = v.kinder.map((k) => ({ ...k }));
    if (Array.isArray(v.hebel)) bestand.hebel = [...v.hebel];
    if (Array.isArray(v.kategorien)) bestand.kategorien = v.kategorien.map((k) => ({ ...k }));
    if (Array.isArray(v.regeln)) bestand.regeln = v.regeln.map((r, i) => ({ id: 'v' + i, ...r }));
    return { neueKategorien: bestand.kategorien.filter((k) => !alteKat.has(k.name)).length };
  }

  function neuerBestand() {
    return {
      version: 1,
      ordner: '',
      konten: KONTEN.map((k) => ({ ...k })),
      kinder: KINDER.map((k) => ({ ...k })),
      hebel: [...HEBEL],
      kategorien: KATEGORIEN.map((k) => ({ ...k })),
      regeln: REGELN.map((r, i) => ({ id: 'r' + i, ...r })),
      dateien: {},      // hash -> {pfad, ordner, datei, mtime, bank, art, zeitraum, korrektur, hinweise, ersetztDurch, duplikatVon}
      buchungen: [],    // Giro- und Kartenbuchungen
      trades: [],       // Wertpapierbuchungen
      bestaende: [],    // Positionen aus Depotauszügen
      karten: [],       // Kreditkartenabrechnungen (Kopf)
      kurse: {},        // isin -> {kurs, datum, quelle} (von Hand)
      online: {},       // isin -> {quelle, mic, punkte:[[datum, kurs]], stand}
      kurseOnline: null, // {stand, fehler}
      einst: { online: true, eodhdKey: '', symbole: {} },
      holdings: {},     // hash -> {datei, isins, stand, positionen:[{name, gewicht, land, sektor, isin}]}
      lookthrough: {},  // ETF-ISIN -> {datei: hash, faktor}
      manuell: { kategorie: {}, einstand: {}, splits: [] }, // Buchungs-ID -> Kategorie; Trade-ID -> Einstand; Splits [{isin, datum, faktor}]
      bekannt: {},      // pfad -> {mtime, size, hash}
      protokoll: [],
    };
  }

  // ------------------------------------------------------------------
  // Import: Ergebnisse der Parser in den Bestand übernehmen
  // ------------------------------------------------------------------
  const tradeSchluessel = (t) => [t.ordner, t.isin, t.typ, t.datum, Math.round(Math.abs(t.betrag || 0) * 100), Math.round((t.stueck || 0) * 1000)].join('|');

  function entferneDatei(bestand, h) {
    bestand.buchungen = bestand.buchungen.filter((b) => b.datei !== h);
    bestand.trades = bestand.trades.filter((t) => t.datei !== h);
    bestand.bestaende = bestand.bestaende.filter((p) => p.datei !== h);
    bestand.karten = bestand.karten.filter((k) => k.datei !== h);
    if (bestand.holdings) delete bestand.holdings[h];
  }

  // Kontostände aus den Kontoauszügen (Endsaldo des jeweils letzten Auszugs je Konto)
  function kontostaende(bestand) {
    const konten = {};
    for (const d of Object.values(bestand.dateien || {})) {
      if (d.art !== 'konto' || d.endSaldo == null || d.ersetztDurch || !d.zeitraum) continue;
      const art = /tagesgeld/i.test(d.pfad || d.datei) ? 'Tagesgeld' : /extra/i.test(d.datei) ? 'Extra-Konto' : /girokonto/i.test(d.datei) ? 'Girokonto' : d.bank === 'ING' ? 'Konto' : 'Verrechnungskonto';
      const key = d.ordner + '|' + (d.konto || art);
      const k = (konten[key] = konten[key] || { ordner: d.ordner, bank: d.bank, art, name: `${d.ordner} · ${art}`, verlauf: [] });
      k.verlauf.push({ datum: d.zeitraum.bis, saldo: d.endSaldo });
    }
    return Object.values(konten).map((k) => { k.verlauf.sort((a, b) => a.datum.localeCompare(b.datum)); const l = k.verlauf[k.verlauf.length - 1]; return { ...k, saldo: l.saldo, datum: l.datum }; }).sort((a, b) => b.saldo - a.saldo);
  }

  // Leser-Version: bei Änderungen am Einlesen erhöhen, dann werden alle Unterlagen einmal neu gelesen
  const LESER_VERSION = 6;
  // Je Unterordner: wann zuletzt etwas importiert wurde und bis zu welchem Tag die Daten reichen
  function importStand(bestand) {
    const out = {};
    for (const [h, d] of Object.entries(bestand.dateien || {})) {
      if (!d.ordner || ['holdings', 'fehler', 'unbekannt'].includes(d.art)) continue;
      const o = (out[d.ordner] = out[d.ordner] || { ordner: d.ordner, importiert: null, bis: null, dateien: 0, abruf: null });
      if (d.abruf) o.abruf = d.importiert; else o.dateien++;
      if (d.importiert && (!o.importiert || d.importiert > o.importiert)) o.importiert = d.importiert;
      const bis = d.zeitraum && d.zeitraum.bis;
      if (bis && (!o.bis || bis > o.bis)) o.bis = bis;
    }
    for (const x of [...bestand.trades, ...bestand.bestaende, ...bestand.buchungen]) { const o = out[x.ordner]; if (o && x.datum && (!o.bis || x.datum > o.bis)) o.bis = x.datum; }
    return Object.values(out).map((o) => { const k = bestand.konten.find((x) => x.ordner === o.ordner) || {}; return { ...o, name: k.name || o.ordner, typ: k.typ || 'depot' }; })
      .filter((o) => o.typ !== 'aus').sort((a, b) => (a.importiert || '').localeCompare(b.importiert || '') || a.name.localeCompare(b.name));
  }
  // Ergebnis des Scalable-Abrufs für uebernehme(): ersetzt den vorigen Abruf desselben Depots vollständig
  const abrufHash = (ordner) => 'abruf-' + hash('scalable|' + ordner);
  function abrufEntfernen(bestand, ordner) { const h = abrufHash(ordner); if (bestand.dateien[h]) { entferneDatei(bestand, h); delete bestand.dateien[h]; } }
  function abrufErgebnis(bestand, ordner, erg, heute = heuteIso()) {
    const h = abrufHash(ordner); const alt = bestand.dateien[h];
    if (alt && alt.anzahl && erg.trades.length < alt.anzahl * 0.9) throw new Error(`Scalable: Nur ${erg.trades.length} statt zuletzt ${alt.anzahl} Buchungen erhalten, nichts übernommen.`);
    return { ...erg, hash: h, ordner, importiert: heute, ersetzen: true };
  }
  // Letzter Stand des Freistellungsauftrags je Depot im Jahr laut Abrechnungen
  function fsaAusDokumenten(bestand, jahr) {
    const out = {};
    for (const d of Object.values(bestand.dateien || {})) {
      if (!d.fsa || !d.fsa.datum || d.fsa.datum.slice(0, 4) !== String(jahr)) continue;
      const o = out[d.ordner];
      if (!o || d.fsa.datum > o.datum) out[d.ordner] = { ...d.fsa, datei: d.datei };
    }
    return out;
  }
  // Bekannte Dateien, die nicht erneut gelesen werden müssen: ohne nicht erkannte Dateien
  // und ohne Dateien, die noch mit einer älteren Leser-Version eingelesen wurden
  function bekannteDateien(bestand) {
    const raus = new Set();
    for (const d of Object.values(bestand.dateien || {})) if (d.pfad && (d.art === 'fehler' || d.art === 'unbekannt' || d.leser !== LESER_VERSION)) raus.add(d.pfad);
    const b = {};
    for (const [p, v] of Object.entries(bestand.bekannt || {})) if (!raus.has(p)) b[p] = v;
    return b;
  }

  // Schon vorhandene Buchung zu t suchen. Jede vorhandene Buchung passt je Datei höchstens einmal (vergeben),
  // damit zwei gleiche Käufe in einer Datei zwei Käufe bleiben.
  function findeGleiche(trades, t, vergeben) {
    let best = null; let bestRang = Infinity;
    for (const x of trades) {
      if (x.ordner !== t.ordner || x.isin !== t.isin || x.typ !== t.typ || vergeben.has(x)) continue;
      // Online-Abruf gegen alles andere (auch gegen den CSV-Export) wie eine eigene Art von Unterlage behandeln
      const abruf = !!x.abruf !== !!t.abruf;
      const csv = abruf || (x.quelle !== t.quelle && (x.quelle === 'csv' || t.quelle === 'csv'));
      // CSV-Exporte (Scalable) nennen den Betrag ohne Ordergebühr → größere Toleranz, dafür gleiche Stückzahl
      if (Math.abs(Math.abs(x.betrag || 0) - Math.abs(t.betrag || 0)) >= (csv ? 1.5 : 0.011)) continue;
      const lieferung = /lieferung$/.test(t.typ);
      if ((x.typ === 'kauf' || x.typ === 'verkauf' || lieferung) && Math.abs((x.stueck || 0) - (t.stueck || 0)) >= (csv ? 0.006 : 0.02 * Math.max(1, x.stueck || 0))) continue;
      if (x.ref && t.ref && x.ref !== t.ref) continue; // verschiedene Ordernummern
      // Gleiche Art von Unterlage nennt denselben Tag; Abrechnung und Kontoauszug weichen um die Valuta ab, Depotüberträge je nach Bank
      const tage = Math.abs(tageZwischen(x.datum, t.datum));
      // Der Abruf nennt den Tag der letzten Statusänderung, über Feiertage kann das mehr als 4 Tage nach dem Kauf sein
      if (tage > (abruf ? 8 : x.quelle === t.quelle && !lieferung ? 0 : 4)) continue;
      // Der Kontoauszug bucht nie vor dem Handelstag: Treffer in dieser Richtung gehen vor
      const verkehrt = x.quelle !== t.quelle && (x.quelle === 'kontoauszug' ? x.datum < t.datum : t.quelle === 'kontoauszug' && t.datum < x.datum);
      const rang = tage + (verkehrt ? 5 : 0) + (x.quelle === t.quelle && !(x.ref && x.ref === t.ref) ? 10 : 0);
      if (rang < bestRang) { best = x; bestRang = rang; }
    }
    return best;
  }

  // ergebnisse: [{hash, pfad, ordner, datei, mtime, size, bank, art, ...Parserausgabe}]
  function uebernehme(bestand, ergebnisse) {
    const bericht = { neu: [], neuGelesen: [], moeglichDoppelt: [], duplikate: [], ersetzt: [], uebersprungen: [], fehler: [], buchungen: 0, trades: 0, bestaende: 0, naeherungErsetzt: 0 };
    // Mit älterer Leser-Version eingelesene Dateien zuerst entfernen, dann neu aufbauen
    const erneut = new Set(); const alteTrades = bestand.trades; const zuvor = {};
    for (const e of ergebnisse) {
      const alt = e.hash && bestand.dateien[e.hash];
      if (!alt || (alt.leser === LESER_VERSION && !e.ersetzen) || e.art === 'fehler' || e.art === 'unbekannt') continue;
      if (!e.ersetzen) zuvor[e.hash] = alt.importiert; // neu ausgewertet ist nicht neu importiert
      erneut.add(e.hash); entferneDatei(bestand, e.hash); delete bestand.dateien[e.hash];
    }
    // Eine ersetzte Datei ist nicht mehr da: Verweis lösen, falls die Korrektur neu gelesen wird
    for (const d of Object.values(bestand.dateien)) if (d.ersetztDurch && erneut.has(d.ersetztDurch)) delete d.ersetztDurch;
    for (const e of ergebnisse) {
      if (e.pfad) bestand.bekannt[e.pfad] = { mtime: e.mtime, size: e.size, hash: e.hash };
      if (e.hash && bestand.dateien[e.hash]) {
        const alt = bestand.dateien[e.hash];
        // Früher nicht erkannte Dateien und Holdings-Dateien mit neuem Leser ersetzen
        if (alt.art === 'fehler' || alt.art === 'unbekannt' || e.art === 'holdings') { entferneDatei(bestand, e.hash); delete bestand.dateien[e.hash]; }
        else { bericht.duplikate.push(e.datei); continue; }
      }
      const meta = { pfad: e.pfad, ordner: e.ordner, datei: e.datei, mtime: e.mtime, bank: e.bank, art: e.art, konto: e.konto, zeitraum: e.zeitraum || null, korrektur: !!e.korrektur, hinweise: e.hinweise || [], saldoOk: e.saldoOk ?? null, endSaldo: e.endSaldo ?? null, fsa: e.fsa || null, leser: LESER_VERSION, importiert: zuvor[e.hash] || e.importiert || heuteIso(), ...(e.ersetzen ? { abruf: true, anzahl: (e.trades || []).length } : {}) };
      bestand.dateien[e.hash] = meta;
      if (e.art === 'fehler' || e.art === 'unbekannt') { bericht.fehler.push(e.datei); continue; }
      if (e.art === 'info') { bericht.uebersprungen.push(e.datei); continue; }
      // Korrekturauszug ersetzt das Original desselben Kontos und Zeitraums
      if (e.korrektur && e.zeitraum) {
        for (const [h, d] of Object.entries(bestand.dateien)) {
          if (h === e.hash || d.ersetztDurch || d.konto !== e.konto || !d.zeitraum) continue;
          if (d.zeitraum.von === e.zeitraum.von && d.zeitraum.bis === e.zeitraum.bis) { entferneDatei(bestand, h); d.ersetztDurch = e.hash; bericht.ersetzt.push(d.datei); }
        }
      } else if (e.zeitraum && e.konto) {
        // Original nach der Korrektur eingelesen -> verwerfen
        const korr = Object.entries(bestand.dateien).find(([h, d]) => h !== e.hash && d.korrektur && !d.ersetztDurch && d.konto === e.konto && d.zeitraum && d.zeitraum.von === e.zeitraum.von && d.zeitraum.bis === e.zeitraum.bis);
        if (korr) { meta.ersetztDurch = korr[0]; bericht.ersetzt.push(e.datei); continue; }
      }
      (erneut.has(e.hash) ? bericht.neuGelesen : bericht.neu).push(e.datei);
      if (e.art === 'holdings') {
        bestand.holdings = bestand.holdings || {};
        for (const [h, x] of Object.entries(bestand.holdings)) if (x.pfad === e.pfad) delete bestand.holdings[h];
        if (e.holdings) bestand.holdings[e.hash] = { datei: e.datei, pfad: e.pfad, mtime: e.mtime, ...e.holdings };
        continue;
      }
      let konto = bestand.konten.find((k) => k.ordner === e.ordner);
      if (!konto && e.ordner) {
        konto = { ordner: e.ordner, name: e.ordner, typ: e.art === 'karte' ? 'karte' : (e.art === 'konto' && e.bank === 'ING') ? 'giro' : AVD_ORDNER.test(e.ordner) ? 'avd' : 'depot', inhaber: '', gruppe: e.ordner, auto: true };
        bestand.konten.push(konto);
      }
      konto = konto || { typ: 'depot', name: e.ordner };
      // Buchungen (Giro, Karte; Verrechnungskonten der Broker nur als Quelle für Trades)
      if (konto.typ === 'giro' || konto.typ === 'karte') {
        const anzahl = {};
        for (const b of e.buchungen || []) {
          // Gleiche Zahlungen im selben Auszug durchzählen (die erste behält ihre bisherige ID)
          const basis = [e.ordner, e.bank, b.datum, b.betrag, b.text].join('|');
          const n = (anzahl[basis] = (anzahl[basis] || 0) + 1);
          const id = hash(n > 1 ? `${basis}|#${n}` : basis);
          if (bestand.buchungen.some((x) => x.id === id)) continue;
          bestand.buchungen.push({ id, ordner: e.ordner, konto: e.bank === 'ING' ? 'ING Girokonto' : e.bank, datum: b.datum, betrag: b.betrag, art: b.art, empfaenger: b.empfaenger, text: b.text, datei: e.hash });
          bericht.buchungen++;
        }
        if (e.karte) bestand.karten.push({ ...e.karte, datei: e.hash, ordner: e.ordner });
      }
      const vergeben = new Set(); const jeSchluessel = {};
      for (const t0 of e.trades || []) {
        const t = { ...t0, ordner: e.ordner, datei: e.hash };
        const ts = tradeSchluessel(t) + '|' + e.hash; const n = (jeSchluessel[ts] = (jeSchluessel[ts] || 0) + 1);
        t.id = hash(n > 1 ? `${ts}|#${n}` : ts);
        // gleiche Buchung schon aus einer anderen Unterlage vorhanden?
        const mitCsv = (x) => x.quelle === 'csv' || t.quelle === 'csv';
        const gleich = findeGleiche(bestand.trades, t, vergeben);
        if (gleich) {
          vergeben.add(gleich);
          if (gleich.quelle === 'abrechnung' && t.quelle === 'abrechnung' && !(gleich.ref && t.ref) && /^(kauf|verkauf)$/.test(t.typ)) bericht.moeglichDoppelt.push(`${t.name || t.isin}, ${t.typ} am ${t.datum.split('-').reverse().join('.')} (${e.datei})`);
        }
        if (gleich && mitCsv(gleich) && gleich.quelle !== t.quelle && gleich.quelle !== 'abrechnung' && t.quelle !== 'abrechnung') {
          // Kontoauszug + CSV: Betrag (mit Gebühren) vom Kontoauszug, genaue Stückzahl und Sparplan-Kennung aus der CSV
          const csv = t.quelle === 'csv' ? t : gleich; const ka = t.quelle === 'csv' ? gleich : t;
          const stueck = csv.stueck || ka.stueck;
          Object.assign(gleich, { ...ka, id: gleich.id, datei: gleich.abruf ? t.datei : gleich.datei, abruf: false, stueck, stueckGenau: true, naeherung: false, sparplan: !!(csv.sparplan || ka.sparplan), kurs: stueck ? Math.abs(ka.betrag || 0) / stueck : ka.kurs, mitCsv: true });
          bericht.naeherungErsetzt++;
          continue;
        }
        if (gleich) {
          const rang = (z) => (z.quelle === 'abrechnung' ? 2 : z.quelle === 'csv' ? 1.5 : 1) - (z.naeherung ? 0.5 : 0);
          if (rang(t) > rang(gleich) || (gleich.abruf && !t.abruf && rang(t) === rang(gleich))) { Object.assign(gleich, t, { id: gleich.id, abruf: !!t.abruf }); bericht.naeherungErsetzt++; }
          continue;
        }
        bestand.trades.push(t); vergeben.add(t); bericht.trades++;
      }
      for (const p of e.positionen || []) { bestand.bestaende.push({ ...p, ordner: e.ordner, datei: e.hash }); bericht.bestaende++; }
    }
    uebertrageEinstand(bestand, alteTrades);
    bestand.protokoll.unshift({ zeit: new Date().toISOString(), ...bericht });
    bestand.protokoll = bestand.protokoll.slice(0, 30);
    return bericht;
  }

  // Von Hand eingetragene Einstände behalten, wenn die Buchung beim Neulesen eine andere ID bekommt
  function uebertrageEinstand(bestand, alteTrades) {
    const e = (bestand.manuell || {}).einstand || {};
    const ids = new Set(bestand.trades.map((t) => t.id));
    for (const id of Object.keys(e)) {
      if (ids.has(id)) continue;
      const a = alteTrades.find((t) => t.id === id);
      const n = a && bestand.trades.find((t) => e[t.id] == null && t.ordner === a.ordner && t.isin === a.isin && t.typ === a.typ && Math.abs((t.stueck || 0) - (a.stueck || 0)) < 0.01 && Math.abs(tageZwischen(t.datum, a.datum)) <= 4);
      if (n) { e[n.id] = e[id]; delete e[id]; }
    }
  }

  // ------------------------------------------------------------------
  // Aktiensplits: ältere Stückzahlen und Kurse auf heutige Anteile umrechnen (Beträge bleiben)
  // ------------------------------------------------------------------
  function mitSplits(bestand) {
    const splits = ((bestand.manuell || {}).splits || []).filter((s) => s.isin && s.datum && s.faktor > 0 && s.faktor !== 1);
    if (!splits.length) return bestand;
    const f = (isin, datum) => splits.reduce((x, s) => (s.isin === isin && datum && datum < s.datum ? x * s.faktor : x), 1);
    const um = (x) => { const k = f(x.isin, x.datum); return k === 1 ? x : { ...x, stueck: x.stueck == null ? x.stueck : x.stueck * k, kurs: x.kurs == null ? x.kurs : x.kurs / k, split: k }; };
    const jeIsin = (map, fn) => Object.fromEntries(Object.entries(map || {}).map(([isin, v]) => [isin, splits.some((s) => s.isin === isin) ? fn(isin, v) : v]));
    return { ...bestand, trades: bestand.trades.map(um), bestaende: bestand.bestaende.map(um),
      online: jeIsin(bestand.online, (isin, v) => ({ ...v, punkte: (v.punkte || []).map(([d, k]) => [d, k / f(isin, d)]) })),
      kurse: jeIsin(bestand.kurse, (isin, v) => ({ ...v, kurs: v.kurs / f(isin, v.datum) })),
      divDaten: bestand.divDaten && { ...bestand.divDaten, daten: jeIsin(bestand.divDaten.daten, (isin, l) => l.map((d) => ({ ...d, wert: d.wert / f(isin, d.ex) }))) } };
  }
  // Kurssprünge um einen glatten Faktor (2:1, 10:1, 1:10 …) zwischen zwei Handelstagen: wahrscheinlich ein Split
  function splitVerdacht(bestand) {
    const out = []; const bekannt = (bestand.manuell || {}).splits || [];
    const imBestand = new Set(bestand.trades.map((t) => t.isin));
    for (const [isin, v] of Object.entries(bestand.online || {})) {
      if (isin === 'BTC' || !imBestand.has(isin)) continue;
      const p = v.punkte || [];
      for (let i = 1; i < p.length; i++) {
        if (tageZwischen(p[i - 1][0], p[i][0]) > 7) continue;
        const q = p[i - 1][1] / p[i][1]; const n = Math.round(Math.max(q, 1 / q));
        if (n < 2 || Math.abs(Math.max(q, 1 / q) / n - 1) > 0.04) continue;
        const datum = p[i][0];
        if (!bekannt.some((s) => s.isin === isin && Math.abs(tageZwischen(s.datum, datum)) <= 7)) out.push({ isin, datum, faktor: q > 1 ? n : 1 / n, von: p[i - 1][1], auf: p[i][1], name: (bestand.trades.find((t) => t.isin === isin && t.name) || {}).name || isin });
      }
    }
    return out;
  }

  // Stückzahlen aus Kontoauszügen (2 Nachkommastellen) an Depotauszüge angleichen
  function gleicheNaeherungenAn(trades, bestaende) {
    const out = trades.map((t) => ({ ...t }));
    const gruppen = {};
    for (const p of bestaende) if (p.stueck != null && p.isin) (gruppen[p.ordner + '|' + p.isin] = gruppen[p.ordner + '|' + p.isin] || []).push(p);
    const hinweise = [];
    for (const [key, liste] of Object.entries(gruppen)) {
      const [ordner, isin] = key.split('|');
      const stichtage = [...new Map(liste.map((p) => [p.datum, p])).values()].sort((a, b) => a.datum.localeCompare(b.datum));
      let vorher = null;
      for (const s of stichtage) {
        const bis = out.filter((t) => t.ordner === ordner && t.isin === isin && t.datum <= s.datum);
        const bestand = bis.reduce((sum, t) => sum + stueckWirkung(t), 0);
        const diff = s.stueck - bestand;
        if (Math.abs(diff) > 0.001) {
          const kandidaten = bis.filter((t) => !t.stueckGenau && t.typ === 'kauf' && (!vorher || t.datum > vorher));
          const summe = kandidaten.reduce((x, t) => x + t.stueck, 0);
          if (kandidaten.length && Math.abs(diff) <= kandidaten.length * 0.006 + 0.001) {
            for (const t of kandidaten) { t.stueck += diff * (t.stueck / summe); t.angeglichen = true; t.kurs = Math.abs(t.betrag) / t.stueck; }
          }
        }
        vorher = s.datum;
      }
    }
    return { trades: out, hinweise };
  }
  function stueckWirkung(t) {
    if (t.typ === 'kauf' || t.typ === 'einlieferung') return t.stueck || 0;
    if (t.typ === 'verkauf' || t.typ === 'auslieferung' || t.typ === 'entgelt') return -(t.stueck || 0);
    return 0;
  }

  // Abgleich: Bestand zu jedem Stichtag gegen Depotauszug
  function abgleich(trades, bestaende, dateien = {}) {
    const out = [];
    const seen = new Set();
    const bank = (p) => (dateien[p.datei] || {}).bank || '';
    const sortiert = [...bestaende].filter((p) => p.stueck != null && p.isin).sort((a, b) => (a.datum || '').localeCompare(b.datum || ''));
    for (const p of sortiert) {
      const key = p.ordner + p.isin + p.datum;
      if (seen.has(key)) continue; seen.add(key);
      const ist = trades.filter((t) => t.ordner === p.ordner && t.isin === p.isin && t.datum <= p.datum).reduce((s, t) => s + stueckWirkung(t), 0);
      // Zwei Depots in einem Ordner (z. B. Baader und Scalable Bank während des Wechsels): letzten Auszug des anderen Depots (≤ 100 Tage alt) dazurechnen
      let auszug = p.stueck; const weitere = [];
      if (bank(p)) {
        const andere = {};
        for (const q of sortiert) if (q.ordner === p.ordner && q.isin === p.isin && bank(q) && bank(q) !== bank(p) && q.datum <= p.datum && tageZwischen(q.datum, p.datum) <= 100) andere[bank(q)] = q;
        for (const [b, q] of Object.entries(andere)) { auszug += q.stueck; weitere.push(`${b} ${q.datum.split('-').reverse().join('.')}`); }
      }
      let diff = auszug - ist;
      // Depotwechsel im selben Ordner: Stücke, die erst später aus dem alten Depot ausgeliefert und hier eingeliefert werden
      if (Math.abs(diff) > 0.001) {
        const ts = trades.filter((t) => t.ordner === p.ordner && t.isin === p.isin);
        const wechsel = ts.filter((a) => a.typ === 'auslieferung' && a.datum > p.datum && ts.some((e) => e.typ === 'einlieferung' && Math.abs((e.stueck || 0) - (a.stueck || 0)) < 0.001 && e.datum >= a.datum && tageZwischen(a.datum, e.datum) <= 30));
        const menge = wechsel.reduce((x, a) => x + (a.stueck || 0), 0);
        if (wechsel.length && Math.abs(diff + menge) <= 0.001) {
          auszug += menge; diff += menge;
          weitere.push(`${String(Math.round(menge * 1000) / 1000).replace('.', ',')} Stück im bisherigen Depot bis zum Wechsel am ${wechsel[0].datum.split('-').reverse().join('.')}`);
        }
      }
      const ok = Math.abs(diff) <= 0.001;
      out.push({ ordner: p.ordner, isin: p.isin, name: p.name, datum: p.datum, auszug: Math.round(auszug * 1e6) / 1e6, berechnet: Math.round(ist * 1e6) / 1e6, diff: Math.round(diff * 1e6) / 1e6, ok, weitere,
        // Stichtage der beiden Depots verschieden: Abweichung kann aus Käufen dazwischen kommen
        unsicher: !ok && weitere.length > 0 });
    }
    return out;
  }

  // Lücken: fehlende Monate je Depot (Sparpläne) und fehlende Kontoauszüge
  function luecken(bestand) {
    const out = [];
    const monat = (d) => d.slice(0, 7);
    const naechster = (m) => { const [y, mo] = m.split('-').map(Number); return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`; };
    // Girokonto: Monate ohne Auszug
    const giroMonate = new Set(Object.values(bestand.dateien).filter((d) => d.art === 'konto' && d.ordner && (bestand.konten.find((k) => k.ordner === d.ordner) || {}).typ === 'giro' && d.zeitraum && !d.ersetztDurch).map((d) => monat(d.zeitraum.von)));
    if (giroMonate.size) {
      const sort = [...giroMonate].sort();
      for (let m = sort[0]; m < sort[sort.length - 1]; m = naechster(m)) if (!giroMonate.has(m)) out.push({ art: 'Kontoauszug fehlt', ordner: 'ING Konto', text: `Girokonto ${m}` });
    }
    // Sparpläne: Monate ohne Kauf zwischen erstem und letztem Kauf (je Depot+ISIN mit ≥ 6 Sparplankäufen)
    const gruppen = {};
    for (const t of bestand.trades) if (t.typ === 'kauf' && !t.wiederanlage) (gruppen[t.ordner + '|' + t.isin] = gruppen[t.ordner + '|' + t.isin] || []).push(t);
    for (const [key, liste] of Object.entries(gruppen)) {
      if (liste.filter((t) => t.sparplan || t.quelle === 'kontoauszug').length < 6 && liste.length < 8) continue;
      const ms = new Set(liste.map((t) => monat(t.datum)));
      const sort = [...ms].sort();
      const [ordner, isin] = key.split('|');
      for (let m = sort[0]; m < sort[sort.length - 1]; m = naechster(m)) if (!ms.has(m)) out.push({ art: 'Kauf/Rate fehlt', ordner, isin, text: `${ordner}: kein Kauf ${isin} im ${m}` });
    }
    return out;
  }

  // ------------------------------------------------------------------
  // Kurse: letzter bekannter Kurs je ISIN (Depotauszug, Abrechnung, manuell)
  // ------------------------------------------------------------------
  function kurse(bestand) {
    const k = {};
    const setze = (isin, kurs, datum, quelle) => {
      if (!isin || !kurs || !datum) return;
      if (!k[isin] || datum > k[isin].datum || (datum === k[isin].datum && quelle === 'manuell')) k[isin] = { kurs, datum, quelle };
    };
    for (const t of bestand.trades) if ((t.typ === 'kauf' || t.typ === 'verkauf') && t.kurs && t.stueckGenau !== false) setze(t.isin, t.kurs, t.datum, 'Abrechnung');
    for (const p of bestand.bestaende) if (p.kurs) setze(p.isin, p.kurs, p.datum, 'Depotauszug');
    for (const [isin, v] of Object.entries(bestand.online || {})) { const p = v.punkte && v.punkte[v.punkte.length - 1]; if (p) setze(isin, p[1], p[0], v.quelle || 'online'); }
    for (const [isin, v] of Object.entries(bestand.kurse || {})) setze(isin, v.kurs, v.datum, v.quelle || 'manuell');
    return k;
  }
  // Kursreihe je ISIN für Wertverläufe
  function kursreihe(bestand) {
    const r = {};
    const add = (isin, d, kurs) => { if (isin && d && kurs) (r[isin] = r[isin] || []).push([d, kurs]); };
    for (const t of bestand.trades) if ((t.typ === 'kauf' || t.typ === 'verkauf') && t.kurs && t.stueckGenau !== false) add(t.isin, t.datum, t.kurs);
    for (const p of bestand.bestaende) add(p.isin, p.datum, p.kurs);
    for (const [isin, v] of Object.entries(bestand.online || {})) for (const [d, kurs] of v.punkte || []) add(isin, d, kurs);
    for (const [isin, v] of Object.entries(bestand.kurse || {})) add(isin, v.datum, v.kurs);
    for (const isin of Object.keys(r)) r[isin].sort((a, b) => a[0].localeCompare(b[0]));
    return r;
  }
  // Bekannte Welt-ETFs für „Vergleichen mit …“ (thesaurierend, damit Ausschüttungen im Kurs stecken)
  const VERGLEICHE = [
    { isin: 'IE00B4L5Y983', name: 'MSCI World', etf: 'iShares Core' },
    { isin: 'IE00B6R52259', name: 'MSCI ACWI', etf: 'iShares' },
    { isin: 'LU3386643970', name: 'MSCI ACWI 2x gehebelt', etf: 'Scalable Xtrackers' },
    { isin: 'IE00B5BMR087', name: 'S&P 500', etf: 'iShares Core' },
    { isin: 'IE00BK5BQT80', name: 'FTSE All-World', etf: 'Vanguard' },
    { isin: 'IE00BK5BR626', name: 'FTSE All-World High Dividend', etf: 'Vanguard' },
  ];
  // Welche Kurse online geholt werden: jede ISIN ab erstem Kauf (bzw. ab letztem bekannten Online-Kurs)
  function kursAuftraege(bestand, heute = heuteIso()) {
    const erst = {};
    for (const t of bestand.trades) if (t.isin && t.datum && (!erst[t.isin] || t.datum < erst[t.isin])) erst[t.isin] = t.datum;
    for (const p of bestand.bestaende) if (p.isin && p.datum && !erst[p.isin]) erst[p.isin] = p.datum;
    // Watchlist: ein Jahr Historie
    for (const w of (bestand.einst && bestand.einst.watchlist) || []) if (w.isin && !erst[w.isin]) erst[w.isin] = new Date(Date.parse(heute) - 366 * TAG).toISOString().slice(0, 10);
    // Gewählter Vergleichswert: nur dieser eine, damit das Tageslimit für die eigenen Wertpapiere reicht
    const vgl = bestand.einst && bestand.einst.vergleich;
    if (vgl && VERGLEICHE.some((v) => v.isin === vgl)) {
      const ab = bestand.trades.map((t) => t.datum).filter(Boolean).sort()[0];
      const o = (bestand.online || {})[vgl];
      if (ab && !(o && o.punkte && o.punkte.length)) erst[vgl] = ab; else if (!erst[vgl]) erst[vgl] = heute;
    }
    const out = [];
    for (const [isin, d] of Object.entries(erst)) {
      if (isin !== 'BTC' && !/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin)) continue;
      const o = (bestand.online || {})[isin];
      const letzt = o && o.punkte && o.punkte.length ? o.punkte[o.punkte.length - 1][0] : null;
      let von = letzt ? new Date(Date.parse(letzt) - 7 * TAG).toISOString().slice(0, 10) : d;
      if ((letzt && letzt >= heute) || (o && o.stand && o.stand.slice(0, 10) === heute)) continue;
      out.push({ isin, von });
    }
    return out;
  }
  // Für welche ISINs Dividendendaten geholt werden (einmal pro Woche): alle mit Ausschüttungen
  function dividendenAuftraege(bestand, heute = heuteIso()) {
    const st = bestand.divDaten && bestand.divDaten.stand;
    if (st && (Date.parse(heute) - Date.parse(st.slice(0, 10))) / TAG < 7) return [];
    return [...new Set(bestand.trades.filter((t) => (t.typ === 'dividende' || (t.typ === 'kauf' && t.wiederanlage)) && t.isin && t.isin !== 'BTC').map((t) => t.isin))];
  }
  // Online-Ergebnis einpflegen (Reihen zusammenführen)
  function uebernehmeKurse(bestand, erg, jetzt = new Date().toISOString()) {
    bestand.online = bestand.online || {};
    for (const [isin, v] of Object.entries(erg.kurse || {})) {
      const alt = bestand.online[isin] || { punkte: [] };
      const m = new Map(alt.punkte); for (const [d, k] of v.punkte) m.set(d, k);
      bestand.online[isin] = { quelle: v.quelle, mic: v.mic, punkte: [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])), stand: jetzt };
    }
    bestand.kurseOnline = { stand: jetzt, fehler: erg.fehler || {} };
    if (erg.dividenden && Object.keys(erg.dividenden).length) bestand.divDaten = { stand: jetzt, daten: { ...((bestand.divDaten && bestand.divDaten.daten) || {}), ...erg.dividenden } };
  }
  // Kursdatei (CSV von onvista, Stooq, Börsen …) lesen: Spalten für Datum und Schlusskurs werden am Kopf erkannt
  function kurseAusCsv(text) {
    const zeilen = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((z) => z.trim());
    const teile = (z, tr) => { const o = []; let f = ''; let q = false; for (const c of z) { if (c === '"') q = !q; else if (c === tr && !q) { o.push(f.trim()); f = ''; } else f += c; } o.push(f.trim()); return o; };
    let kopf = -1; let tr = ';'; let iD = -1; let iK = -1;
    for (let i = 0; i < Math.min(zeilen.length, 30) && kopf < 0; i++) for (const t of [';', '\t', ',']) {
      const k = teile(zeilen[i], t).map((x) => x.toLowerCase()); if (k.length < 2) continue;
      const d = k.findIndex((x) => /^(datum|date|<date>|tag|zeit|time)/.test(x));
      const s = [/^(schluss|close|<close>|schlu)/, /^(zuletzt|letzter|last|price|kurs|nav)/].map((re) => k.findIndex((x) => re.test(x))).find((x) => x >= 0);
      if (d >= 0 && s != null) { kopf = i; tr = t; iD = d; iK = s; break; }
    }
    if (kopf < 0) throw new Error('Keine Spalten für Datum und Schlusskurs gefunden.');
    const roh = zeilen.slice(kopf + 1).map((z) => teile(z, tr)).filter((z) => z[iD] && z[iK]);
    const komma = roh.some((z) => z[iK].includes(',') && !/,\d{3}\./.test(z[iK])); // deutsches Format: Komma trennt die Dezimalen
    const wert = (x) => parseFloat(x.replace(/[^\d.,-]/g, '').replace(komma ? /\./g : /,/g, '').replace(',', '.'));
    const tag = (x) => {
      let m = x.match(/^(\d{4})-?(\d{2})-?(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
      m = x.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4}|\d{2})\b/); if (!m) return null;
      return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    };
    const p = new Map();
    for (const z of roh) { const d = tag(z[iD]); const k = wert(z[iK]); if (d && !Number.isNaN(Date.parse(d)) && k > 0) p.set(d, k); }
    if (!p.size) throw new Error('Keine Kurse in der Datei gefunden.');
    return [...p.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }
  // Alte Kurse einmalig ergänzen; schon vorhandene Tage bleiben. Passt die Höhe nicht (anderes Papier, US-Dollar), wird nichts übernommen.
  function importiereKurse(bestand, isin, punkte) {
    const alt = (bestand.online || {})[isin] || { quelle: 'CSV-Import', punkte: [] };
    const da = new Map(alt.punkte);
    const nah = (d) => { for (let i = 0; i <= 7; i++) for (const v of [i, -i]) { const x = da.get(new Date(Date.parse(d) + v * TAG).toISOString().slice(0, 10)); if (x) return x; } return null; };
    const gleich = punkte.filter(([d]) => da.has(d)).map(([d, k]) => k / da.get(d));
    const q = (gleich.length ? gleich : punkte.map(([d, k]) => { const x = nah(d); return x ? k / x : null; }).filter(Boolean)).sort((a, b) => a - b);
    const mitte = q.length ? q[Math.floor(q.length / 2)] : null;
    if (mitte != null && Math.abs(mitte - 1) > (gleich.length ? 0.03 : 0.1)) throw new Error(`Die Kurse passen nicht zu den vorhandenen (im Mittel ${Math.round((mitte - 1) * 1000) / 10} % Abweichung). Anderes Wertpapier oder andere Währung?`.replace('.', ','));
    let neu = 0; for (const [d, k] of punkte) if (!da.has(d)) { da.set(d, k); neu++; }
    bestand.online = { ...(bestand.online || {}), [isin]: { ...alt, punkte: [...da.entries()].sort((a, b) => a[0].localeCompare(b[0])) } };
    return { neu, von: punkte[0][0], bis: punkte[punkte.length - 1][0], geprueft: mitte != null };
  }
  const kursAm = (reihe, isin, datum) => { const l = reihe[isin] || []; let k = null; for (const [d, v] of l) { if (d <= datum) k = v; else break; } return k ?? (l[0] ? l[0][1] : null); };

  // ------------------------------------------------------------------
  // IZF (XIRR)
  // ------------------------------------------------------------------
  function izf(flows) {
    const f = flows.filter((x) => x.betrag && x.datum).map((x) => ({ t: Date.parse(x.datum), b: x.betrag })).sort((a, b) => a.t - b.t);
    if (f.length < 2 || !f.some((x) => x.b > 0) || !f.some((x) => x.b < 0)) return null;
    const t0 = f[0].t;
    if (f[f.length - 1].t - t0 < TAG * 7) return null;
    const npv = (r) => f.reduce((s, x) => s + x.b / Math.pow(1 + r, (x.t - t0) / TAG / 365.25), 0);
    let lo = -0.99; let hi = 10; let flo = npv(lo); const fhi = npv(hi);
    if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) return null;
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2; const fm = npv(mid);
      if (Math.abs(fm) < 1e-8) return mid;
      if (fm * flo > 0) { lo = mid; flo = fm; } else hi = mid;
    }
    return (lo + hi) / 2;
  }

  // ------------------------------------------------------------------
  // FIFO je Depot und Wertpapier
  // ------------------------------------------------------------------
  // Depotwechsel: jeder Auslieferung die passende Einlieferung zuordnen (gleiche Stückzahl, höchstens 30 Tage Abstand)
  function uebertraege(trades) {
    const paare = new Map(); // Einlieferung -> Auslieferung
    for (const a of trades) {
      if (a.typ !== 'auslieferung') continue;
      let best = null; let abstand = 31;
      for (const e of trades) {
        if (e.typ !== 'einlieferung' || e.isin !== a.isin || paare.has(e) || Math.abs((e.stueck || 0) - (a.stueck || 0)) >= 0.001) continue;
        const tage = Math.abs(tageZwischen(a.datum, e.datum));
        if (tage < abstand) { best = e; abstand = tage; }
      }
      if (best) paare.set(best, a);
    }
    return paare;
  }

  function fifo(trades, { kursliste = {}, reihe = {}, heute = heuteIso(), einstandManuell = {} } = {}) {
    const pos = new Map();
    const pool = {}; // Auslieferungen: isin -> [lots]
    const verkaeufe = []; const hinweise = [];
    // Einlieferung nach ihrer Auslieferung buchen, auch wenn die Bank sie am selben Tag oder früher datiert
    const paare = uebertraege(trades);
    const wann = (t) => { const a = paare.get(t); return a && a.datum > (t.datum || '') ? a.datum : t.datum || ''; };
    const rang = (t) => (paare.has(t) ? 7 : rangTyp(t.typ));
    const sortiert = [...trades].filter((t) => t.isin).sort((a, b) => wann(a).localeCompare(wann(b)) || rang(a) - rang(b));
    for (const t of sortiert) {
      const key = t.ordner + '|' + t.isin;
      if (!pos.has(key)) pos.set(key, { ordner: t.ordner, isin: t.isin, name: t.name || t.isin, lots: [], kaeufe: 0, verkaeufe: 0, wiederanlage: 0, dividenden: 0, realisiert: 0, gebuehren: 0, steuern: 0, einlieferungen: 0, flows: [], erster: t.datum, raten: 0, einzelkaeufe: 0, trades: [] });
      const p = pos.get(key);
      p.trades.push(t);
      if (t.name && (p.name === p.isin || t.name.length > p.name.length)) p.name = t.name;
      p.gebuehren += t.gebuehren || 0;
      const b = t.betrag || 0;
      if (t.typ === 'kauf') {
        const kosten = -b;
        p.lots.push({ datum: t.datum, stueck: t.stueck || 0, preis: (t.stueck ? kosten / t.stueck : 0) });
        if (t.wiederanlage) p.wiederanlage += kosten; else p.kaeufe += kosten;
        if (t.sparplan || t.quelle === 'kontoauszug') p.raten++; else p.einzelkaeufe++;
        p.flows.push({ datum: t.datum, betrag: b });
      } else if (t.typ === 'verkauf' || t.typ === 'entgelt' || t.typ === 'auslieferung') {
        let rest = t.stueck || 0; let abgang = 0; const raus = [];
        while (rest > 1e-9 && p.lots.length) {
          const lot = p.lots[0]; const n = Math.min(rest, lot.stueck);
          abgang += n * lot.preis; raus.push({ ...lot, stueck: n });
          lot.stueck -= n; rest -= n;
          if (lot.stueck < 1e-9) p.lots.shift();
        }
        if (rest > 0.001) hinweise.push(`${t.ordner}: ${t.typ} von ${t.stueck} ${t.name || t.isin} am ${t.datum}, aber nur ${r2((t.stueck || 0) - rest)} im Bestand.`);
        if (t.typ === 'verkauf') {
          const steuern = t.steuern || 0;
          const gewinn = b + steuern - abgang; // vor Steuer: die Bank zieht sie vom Erlös ab
          p.realisiert += gewinn; p.verkaeufe += b; p.steuern += steuern;
          verkaeufe.push({ ordner: t.ordner, isin: t.isin, name: p.name, datum: t.datum, stueck: t.stueck, erloes: b, einstand: r2(abgang), steuern: r2(steuern), gewinn: r2(gewinn) });
          p.flows.push({ datum: t.datum, betrag: b });
        } else if (t.typ === 'entgelt') {
          p.realisiert -= abgang; // Depotentgelt per Anteilsverkauf
        } else {
          (pool[t.isin] = pool[t.isin] || []).push(...raus);
          p.einlieferungen -= abgang; p.kaeufe -= abgang;
          p.flows.push({ datum: t.datum, betrag: abgang, intern: true });
        }
      } else if (t.typ === 'einlieferung') {
        let rest = t.stueck || 0; let kosten = 0;
        const q = pool[t.isin] || [];
        while (rest > 1e-9 && q.length) {
          const lot = q[0]; const n = Math.min(rest, lot.stueck);
          p.lots.push({ datum: lot.datum, stueck: n, preis: lot.preis }); kosten += n * lot.preis;
          lot.stueck -= n; rest -= n; if (lot.stueck < 1e-9) q.shift();
        }
        if (rest > 1e-9) {
          const manuell = einstandManuell[t.id];
          const preis = manuell != null ? manuell / (t.stueck || 1) : (kursAm(reihe, t.isin, t.datum) || (kursliste[t.isin] || {}).kurs || 0);
          p.lots.push({ datum: t.datum, stueck: rest, preis }); kosten += rest * preis;
          if (manuell == null) hinweise.push(`${t.ordner}: Einlieferung ${t.stueck} ${t.name || t.isin} am ${t.datum} ohne Einstand – vorläufig zum Kurs des Tages bewertet (Näherung). Einstand bitte unter Wertpapier-Buchungen eintragen.`);
        }
        p.lots.sort((x, y) => (x.datum || '').localeCompare(y.datum || '')); // FIFO nach Anschaffung, nicht nach Eingang im Depot
        p.einlieferungen += kosten; p.kaeufe += kosten;
        p.flows.push({ datum: t.datum, betrag: -kosten, intern: true });
      } else if (t.typ === 'dividende') {
        p.dividenden += b; p.steuern += t.steuern || 0;
        p.flows.push({ datum: t.datum, betrag: b });
      } else if (t.typ === 'vorabpauschale') {
        p.steuern += Math.abs(b);
      }
    }
    const out = [];
    for (const p of pos.values()) {
      p.stueck = p.lots.reduce((s, l) => s + l.stueck, 0);
      if (p.stueck < 1e-6) p.stueck = 0;
      p.einstand = r2(p.lots.reduce((s, l) => s + l.stueck * l.preis, 0));
      const k = kursliste[p.isin];
      p.kurs = k ? k.kurs : (p.stueck ? p.einstand / p.stueck : 0);
      p.kursDatum = k ? k.datum : null; p.kursQuelle = k ? k.quelle : 'Einstand';
      p.wert = r2(p.stueck * p.kurs);
      p.kursgewinn = r2(p.wert - p.einstand);
      p.nettoInvestiert = r2(p.kaeufe - p.verkaeufe);
      p.dividendenAusgezahlt = r2(p.dividenden - p.wiederanlage);
      p.gesamtgewinn = r2(p.wert - p.nettoInvestiert + p.dividendenAusgezahlt);
      p.realisiert = r2(p.realisiert);
      const flows = p.flows.filter((f) => !f.intern || true);
      if (p.wert > 0) flows.push({ datum: heute, betrag: p.wert });
      p.izf = izf(flows);
      p.flowsMitWert = flows;
      out.push(p);
    }
    return { positionen: out.sort((a, b) => b.wert - a.wert), verkaeufe, hinweise };
  }
  const rangTyp = (t) => ({ einlieferung: 0, kauf: 1, dividende: 2, vorabpauschale: 3, entgelt: 4, verkauf: 5, auslieferung: 6 }[t] ?? 9);

  // Altersvorsorgedepot: zählt zum Vermögen, ist in der Ansparphase aber steuerfrei
  const AVD_ORDNER = /(^|[^a-zäöü])avd([^a-zäöü]|$)|altersvorsorge/i;
  const istAvd = (bestand, ordner) => (bestand.konten.find((k) => k.ordner === ordner) || {}).typ === 'avd';

  function summiere(positionen, heute = heuteIso()) {
    const s = { wert: 0, einstand: 0, kaeufe: 0, verkaeufe: 0, nettoInvestiert: 0, dividenden: 0, dividendenAusgezahlt: 0, realisiert: 0, gebuehren: 0, steuern: 0, kursgewinn: 0, gesamtgewinn: 0 };
    const flows = [];
    for (const p of positionen) { for (const k of Object.keys(s)) s[k] += p[k] || 0; flows.push(...p.flows.filter((f) => !f.intern)); }
    // interne Umbuchungen zwischen Depots heben sich auf; einseitige Einlieferungen zählen als Einzahlung
    const intern = positionen.flatMap((p) => p.flows.filter((f) => f.intern));
    const saldoIntern = intern.reduce((x, f) => x + f.betrag, 0);
    if (Math.abs(saldoIntern) > 1) for (const f of intern) flows.push(f);
    if (s.wert > 0) flows.push({ datum: heute, betrag: s.wert });
    for (const k of Object.keys(s)) s[k] = r2(s[k]);
    s.izf = izf(flows);
    s.kursgewinnPct = s.einstand ? s.kursgewinn / s.einstand : null;
    s.gesamtgewinnPct = s.nettoInvestiert > 0 ? s.gesamtgewinn / s.nettoInvestiert : null;
    return s;
  }

  // Kennzahlen der letzten 12 Monate
  function letzte12(trades, verkaeufe, heute = heuteIso()) {
    const ab = new Date(Date.parse(heute) - 365 * TAG).toISOString().slice(0, 10);
    const t12 = trades.filter((t) => t.datum > ab);
    return {
      realisiert: r2(verkaeufe.filter((v) => v.datum > ab).reduce((s, v) => s + v.gewinn, 0)),
      dividenden: r2(t12.filter((t) => t.typ === 'dividende').reduce((s, t) => s + t.betrag, 0)),
      gebuehren: r2(t12.reduce((s, t) => s + (t.gebuehren || 0), 0)),
      nettoNeu: r2(t12.filter((t) => t.typ === 'kauf' && !t.wiederanlage).reduce((s, t) => s - t.betrag, 0) - t12.filter((t) => t.typ === 'verkauf').reduce((s, t) => s + t.betrag, 0)),
    };
  }

  // Netto investiert und Wert über die Zeit (Monatsenden)
  function verlauf(trades, reihe, { von, bis = heuteIso() } = {}) {
    const sort = [...trades].filter((t) => t.datum).sort((a, b) => a.datum.localeCompare(b.datum));
    if (!sort.length) return [];
    const start = von || sort[0].datum;
    const monate = [];
    let d = new Date(start.slice(0, 7) + '-01T00:00:00Z');
    const ende = new Date(bis + 'T00:00:00Z');
    while (d <= ende) { const e = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)); monate.push(e > ende ? bis : e.toISOString().slice(0, 10)); d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)); }
    const out = [];
    for (const m of monate) {
      let netto = 0; const st = {};
      for (const t of sort) {
        if (t.datum > m) break;
        if (t.typ === 'kauf' && !t.wiederanlage) netto += -t.betrag;
        if (t.typ === 'verkauf') netto -= t.betrag;
        st[t.isin] = (st[t.isin] || 0) + stueckWirkung(t);
      }
      let wert = 0;
      for (const [isin, n] of Object.entries(st)) if (n > 1e-6) wert += n * (kursAm(reihe, isin, m) || 0);
      out.push({ datum: m, netto: r2(netto), wert: r2(wert) });
    }
    return out;
  }

  // Modified Dietz je Monat, Jahre verkettet
  function monatsrenditen(trades, reihe, bis = heuteIso()) {
    const v = verlauf(trades, reihe, { bis });
    const out = [];
    for (let i = 1; i < v.length; i++) {
      const a = v[i - 1]; const e = v[i];
      const tage = tageZwischen(a.datum, e.datum) || 1;
      let fluss = 0; let gew = 0;
      for (const t of trades) {
        if (!(t.datum > a.datum && t.datum <= e.datum)) continue;
        let f = 0;
        if (t.typ === 'kauf') f = -t.betrag; // Wiederanlage gleicht ihre Ausschüttung aus
        else if (t.typ === 'verkauf') f = -t.betrag;
        else if (t.typ === 'dividende') f = -t.betrag;
        else if (t.typ === 'einlieferung' || t.typ === 'auslieferung') continue;
        fluss += f; gew += f * (tage - tageZwischen(a.datum, t.datum)) / tage;
      }
      const basis = a.wert + gew;
      if (basis > 1) out.push({ monat: e.datum.slice(0, 7), r: (e.wert - a.wert - fluss) / basis });
    }
    const jahre = {};
    for (const m of out) { const y = m.monat.slice(0, 4); jahre[y] = (jahre[y] ?? 1) * (1 + m.r); }
    for (const y of Object.keys(jahre)) jahre[y] -= 1;
    return { monate: out, jahre };
  }

  // ------------------------------------------------------------------
  // Budget
  // ------------------------------------------------------------------
  function passt(regel, b) {
    if (regel.richtung === 'ein' && b.betrag < 0) return false;
    if (regel.richtung === 'aus' && b.betrag > 0) return false;
    if (regel.monate && regel.monate.length && !regel.monate.includes(+b.datum.slice(5, 7))) return false;
    if (regel.konto && regel.konto !== b.konto) return false;
    const feld = (regel.feld === 'empfaenger' ? b.empfaenger : (b.empfaenger + ' ' + b.text) || '').toLowerCase();
    const voll = (b.empfaenger + ' ' + b.text).toLowerCase();
    if (regel.ohne && regel.ohne.split('|').some((w) => w && voll.includes(w.toLowerCase().trim()))) return false;
    // "Apple Pay" ist nur Zahlungsart
    const f2 = feld.replace(/apple pay/g, '');
    return String(regel.muster || '').split('|').map((w) => w.trim().toLowerCase()).filter(Boolean).some((w) => f2.includes(w));
  }

  // Kreditkarten: Girokonto-Abbuchung ↔ Abrechnung
  function kartenAbgleich(bestand) {
    const zuordnung = {}; // Giro-Buchungs-ID -> karten-index
    const giro = bestand.buchungen.filter((b) => (bestand.konten.find((k) => k.ordner === b.ordner) || {}).typ === 'giro');
    const fehlend = [];
    bestand.karten.forEach((k, i) => {
      const betraege = k.name === 'Bank Norwegian' ? k.zahlungen.map((z) => ({ betrag: z.betrag, datum: z.datum })) : (k.gesamt ? [{ betrag: k.gesamt, datum: k.faellig || k.rechnungsdatum }] : []);
      for (const z of betraege) {
        const treffer = giro.find((b) => !zuordnung[b.id] && b.betrag < 0 && Math.abs(-b.betrag - z.betrag) < 0.005 && Math.abs(tageZwischen(b.datum, z.datum || b.datum)) <= 10 && /norwegian|amazon visa|kreditkarte|zinia|landesbank berlin/i.test(b.empfaenger + ' ' + b.text));
        if (treffer) zuordnung[treffer.id] = i;
      }
    });
    for (const b of giro) if (/norwegian|amazon visa/i.test(b.empfaenger) && b.betrag < 0 && zuordnung[b.id] == null) fehlend.push(b);
    return { zuordnung, fehlend };
  }

  function kategorisiere(bestand) {
    const { zuordnung, fehlend } = kartenAbgleich(bestand);
    const kats = Object.fromEntries(bestand.kategorien.map((k) => [k.name, k]));
    const out = [];
    for (const b of bestand.buchungen) {
      let kategorie = bestand.manuell.kategorie[b.id] || null; let quelle = kategorie ? 'manuell' : '';
      if (!kategorie && zuordnung[b.id] != null) { kategorie = 'Kreditkartenausgleich (aufgeschlüsselt)'; quelle = 'Kartenabgleich'; }
      if (!kategorie) {
        const r = bestand.regeln.find((x) => passt(x, b));
        if (r) { kategorie = r.kategorie; quelle = 'Regel'; }
      }
      if (!kategorie) { kategorie = b.betrag > 0 ? 'Sonstige Einnahmen' : 'Sonstiges'; quelle = 'Standard'; }
      const k = kats[kategorie] || { art: b.betrag > 0 ? 'einnahme' : 'ausgabe' };
      out.push({ ...b, kategorie, art: k.art, einmalig: !!k.einmalig, quelle });
    }
    return { buchungen: out, kartenFehlend: fehlend };
  }

  const quartal = (d) => `${d.slice(0, 4)} Q${Math.floor((+d.slice(5, 7) - 1) / 3) + 1}`;

  function budget(kb, { stand } = {}) {
    const jahre = [...new Set(kb.map((b) => b.datum.slice(0, 4)))].sort();
    const letzterAuszug = stand || kb.reduce((m, b) => (b.datum > m ? b.datum : m), '');
    const j = {};
    for (const y of jahre) j[y] = { einnahmen: 0, ausgaben: 0, sparen: 0, ausgeklammert: 0, einmalig: 0, monate: 12 };
    if (letzterAuszug) { const y = letzterAuszug.slice(0, 4); if (j[y]) j[y].monate = +letzterAuszug.slice(5, 7); }
    const nachKat = {}; const nachKatQ = {}; const einnahmenQuelle = {}; const nichtGezaehlt = {}; const ausgabenQ = {};
    for (const b of kb) {
      const y = b.datum.slice(0, 4); const q = quartal(b.datum);
      if (b.art === 'einnahme') { j[y].einnahmen += b.betrag; if (b.einmalig) j[y].einmalig += b.betrag; (einnahmenQuelle[b.kategorie] = einnahmenQuelle[b.kategorie] || {})[y] = (einnahmenQuelle[b.kategorie][y] || 0) + b.betrag; }
      else if (b.art === 'ausgabe') {
        j[y].ausgaben += -b.betrag;
        (nachKat[b.kategorie] = nachKat[b.kategorie] || {})[y] = (nachKat[b.kategorie][y] || 0) - b.betrag;
        (nachKatQ[b.kategorie] = nachKatQ[b.kategorie] || {})[q] = (nachKatQ[b.kategorie][q] || 0) - b.betrag;
        ausgabenQ[q] = (ausgabenQ[q] || 0) - b.betrag;
      } else if (b.art === 'sparen') j[y].sparen += -b.betrag;
      else { j[y].ausgeklammert += b.betrag; const n = (nichtGezaehlt[b.kategorie] = nichtGezaehlt[b.kategorie] || { summe: 0, anzahl: 0 }); n.summe += b.betrag; n.anzahl++; }
    }
    for (const y of jahre) {
      const x = j[y];
      x.ueberschuss = x.einnahmen - x.ausgaben;
      x.sparquote = x.einnahmen > 0 ? (x.einnahmen - x.ausgaben) / x.einnahmen : null;
      const ohne = x.einnahmen - x.einmalig;
      x.sparquoteOhneEinmal = ohne > 0 ? (ohne - x.ausgaben) / ohne : null;
      x.ausgabenProMonat = x.ausgaben / x.monate;
    }
    return { jahre, j, nachKat, nachKatQ, einnahmenQuelle, nichtGezaehlt, ausgabenQ, letzterAuszug };
  }

  // ------------------------------------------------------------------
  // Gesamtberechnung
  // ------------------------------------------------------------------
  // Wiederanlage ohne eigene Ertragsabrechnung (z. B. ING „Kauf aus Wiederanlage“):
  // die Ausschüttung ergibt sich aus dem Kaufbetrag → Dividende + Kauf ohne eigenes Geld.
  function mitImplizitenDividenden(trades) {
    const div = trades.filter((t) => t.typ === 'dividende');
    const extra = [];
    for (const t of trades) {
      if (t.typ !== 'kauf' || !t.wiederanlage) continue;
      const kosten = -(t.betrag || 0);
      const da = div.some((d) => d.ordner === t.ordner && d.isin === t.isin && Math.abs(tageZwischen(d.datum, t.datum)) <= 14 && d.betrag >= kosten * 0.9);
      if (!da && kosten > 0) extra.push({ ...t, id: (t.id || '') + '-div', typ: 'dividende', betrag: kosten, stueck: 0, kurs: null, gebuehren: 0, steuern: 0, wiederanlage: false, implizit: true, quelle: 'aus Wiederanlage' });
    }
    return extra.length ? [...trades, ...extra] : trades;
  }

  // Volatilität (annualisiert, aus Tagesrenditen) und maximaler Rückgang im Zeitfenster
  function risiko(reihe, isin, heute = heuteIso(), tage = 365) {
    const ab = new Date(Date.parse(heute) - tage * TAG).toISOString().slice(0, 10);
    const pts = (reihe[isin] || []).filter(([d]) => d >= ab && d <= heute);
    // je Tag nur ein Kurs (letzter)
    const m = new Map(); for (const [d, k] of pts) m.set(d, k);
    const l = [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    if (l.length < 30) return { vola: null, drawdown: null, n: l.length };
    const r = []; for (let i = 1; i < l.length; i++) r.push(Math.log(l[i][1] / l[i - 1][1]));
    const mw = r.reduce((a, b) => a + b, 0) / r.length;
    const varianz = r.reduce((a, b) => a + (b - mw) ** 2, 0) / (r.length - 1);
    const spanne = (Date.parse(l[l.length - 1][0]) - Date.parse(l[0][0])) / TAG || 1;
    const proJahr = Math.min(365, (l.length - 1) / spanne * 365); // Handelstage (ETF ≈ 252, Bitcoin 365)
    let hoch = l[0][1]; let dd = 0;
    for (const [, k] of l) { hoch = Math.max(hoch, k); dd = Math.min(dd, k / hoch - 1); }
    return { vola: Math.sqrt(varianz * proJahr), drawdown: dd, n: l.length };
  }
  function depotVola(monate) {
    const r = monate.slice(-36).map((m) => m.r);
    if (r.length < 6) return null;
    const mw = r.reduce((a, b) => a + b, 0) / r.length;
    return Math.sqrt(r.reduce((a, b) => a + (b - mw) ** 2, 0) / (r.length - 1) * 12);
  }

  // Dividendenkalender: erhaltene Ausschüttungen je Monat und Vorschau für 12 Monate.
  // Vorschau: Termine/Beträge je Anteil aus EODHD (falls in EUR), sonst gleicher Monat des Vorjahres × heutiger Bestand / damaliger Bestand.
  function dividendenKalender(trades, positionen, divDaten = {}, heute = heuteIso()) {
    const monat = (d) => d.slice(0, 7);
    const plusMonate = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };
    const erhalten = {};
    for (const t of trades) if (t.typ === 'dividende' && t.datum <= heute) erhalten[monat(t.datum)] = (erhalten[monat(t.datum)] || 0) + t.betrag;
    const bestand = {}; const namen = {};
    for (const p of positionen) { bestand[p.isin] = (bestand[p.isin] || 0) + p.stueck; namen[p.isin] = p.name; }
    const stueckAm = (isin, datum) => trades.filter((t) => t.isin === isin && t.datum < datum).reduce((s, t) => s + (t.typ === 'kauf' || t.typ === 'einlieferung' ? (t.stueck || 0) : (t.typ === 'verkauf' || t.typ === 'entgelt' || t.typ === 'auslieferung') ? -(t.stueck || 0) : 0), 0);
    const bis = plusMonate(heute, 12);
    const vorschau = [];
    for (const isin of Object.keys(bestand)) {
      if (bestand[isin] < 1e-6) continue;
      const ext = (divDaten[isin] || []).filter((d) => d.ex);
      const extEur = ext.filter((d) => (d.waehrung || 'EUR') === 'EUR' && d.wert > 0);
      // Rhythmus aus den letzten 15 Monaten
      const ab = plusMonate(heute, -15);
      const eigene = trades.filter((t) => t.typ === 'dividende' && t.isin === isin && t.datum >= ab && t.datum <= heute);
      const basis = ext.length ? ext.filter((d) => d.ex >= ab && d.ex <= heute) : [];
      if (basis.length) {
        for (const d of basis) {
          let datum = plusMonate(d.zahltag || d.ex, 12);
          if (datum <= heute) datum = plusMonate(datum, 12);
          if (datum > bis) continue;
          let betrag = null; let wie = '';
          if (extEur.includes(d)) { betrag = d.wert * bestand[isin]; wie = `${d.wert.toFixed(4).replace('.', ',')} € je Anteil (Vorjahr) × Bestand`; }
          else {
            const t = eigene.find((x) => Math.abs(tageZwischen(x.datum, d.zahltag || d.ex)) <= 20);
            const st = t ? stueckAm(isin, t.datum) : 0;
            if (t && st > 0) { betrag = t.betrag / st * bestand[isin]; wie = 'Vorjahresbetrag, auf heutigen Bestand hochgerechnet'; }
          }
          if (betrag) vorschau.push({ datum, isin, name: namen[isin], betrag: r2(betrag), wie, ex: plusMonate(d.ex, d.ex === datum ? 0 : 12) });
        }
      } else {
        for (const t of eigene) {
          let datum = plusMonate(t.datum, 12);
          if (datum <= heute) datum = plusMonate(datum, 12);
          const st = stueckAm(isin, t.datum);
          if (datum <= bis && st > 0) vorschau.push({ datum, isin, name: namen[isin], betrag: r2(t.betrag / st * bestand[isin]), wie: 'Vorjahresbetrag, auf heutigen Bestand hochgerechnet' });
        }
      }
    }
    vorschau.sort((a, b) => a.datum.localeCompare(b.datum));
    return { erhalten, vorschau, summeVorschau: r2(vorschau.reduce((s, v) => s + v.betrag, 0)) };
  }

  // ------------------------------------------------------------------
  // Look-through: ETFs in ihre Bestandteile aufschlüsseln (nach Exposure)
  // ------------------------------------------------------------------
  const FUELL = new Set(['UCITS', 'ETF', 'ACC', 'DIST', 'USD', 'EUR', 'ISHARES', 'ISHS', 'ISHSIII', 'VANGUARD', 'AMUNDI', 'L&G', 'LG', 'FUND', 'FONDS', 'CORE', 'ACCUMULATING', 'DISTRIBUTING', 'REGISTERED', 'SHARES', 'SHS', 'THE', 'AND', 'OF', 'INDEX', 'DR', 'C', 'D', 'O', 'N', 'ON', 'OF', 'U', 'PLC', 'II', 'III', 'IE', 'DE', 'FR']);
  const worte = (t) => new Set(String(t || '').toUpperCase().replace(/[^A-Z0-9-]+/g, ' ').split(' ').filter((w) => w.length > 1 && !FUELL.has(w)));
  const TICKER = { IE00B4L5Y983: ['EUNL', 'IWDA', 'SWDA'], IE00B6R52259: ['IUSQ', 'SSAC', 'ISAC'], IE00B52SFT06: ['SXR4', 'CSUS'], IE00B3RBWM25: ['VGWL', 'VWRL'], IE00BK5BQT80: ['VWCE', 'VWRA'] };
  function holdingsFuer(bestand, isin, name) {
    const cfg = (bestand.lookthrough || {})[isin] || {};
    const alle = Object.entries(bestand.holdings || {});
    if (cfg.datei === '-') return null;
    if (cfg.datei && bestand.holdings[cfg.datei]) return cfg.datei;
    // Börsenkürzel im Dateinamen (iShares: „EUNL_holdings.csv“) – aus den EODHD-Kürzeln oder bekannten Tickern
    const ticker = new Set([...(TICKER[isin] || []), ...[((bestand.einst || {}).symbole || {})[isin]].filter(Boolean).map((x) => x.split('.')[0].toUpperCase())]);
    const mitTicker = alle.filter(([, h]) => ticker.has(String(h.datei).split(/[_\s.-]/)[0].toUpperCase()));
    if (mitTicker.length) return mitTicker.sort((a, b) => (b[1].stand || '').localeCompare(a[1].stand || '') || b[1].mtime - a[1].mtime)[0][0];
    const mitIsin = alle.filter(([, h]) => (h.isins || []).includes(isin)).sort((a, b) => (b[1].stand || '').localeCompare(a[1].stand || '') || b[1].mtime - a[1].mtime);
    if (mitIsin.length) return mitIsin[0][0];
    const w = worte(name);
    let best = null; let bestScore = 1;
    for (const [h, x] of alle) {
      const v = worte(x.vorspann + ' ' + x.datei);
      const score = [...w].filter((y) => v.has(y)).length;
      if (score > bestScore || (score === bestScore && best && x.mtime > bestand.holdings[best].mtime)) { best = h; bestScore = score; }
    }
    return best;
  }
  function lookThrough(bestand, positionen, H) {
    const titel = {}; const laender = {}; const sektoren = {}; const ohne = []; const zuordnung = [];
    let gesamt = 0; let aufgeschluesselt = 0; let exposure = 0;
    const add = (map, k, v, quelle) => { const e = map[k] = map[k] || { name: k, wert: 0, quellen: new Set() }; e.wert += v; if (quelle) e.quellen.add(quelle); };
    // Fehlende Sektoren/Länder aus anderen Holdings-Dateien ergänzen (gleiche Firma)
    const info = {};
    const grob = (k) => { const w = k.split(' '); return w.length > 1 ? w[0] + ' ' + w[1].slice(0, 3) : w[0]; };
    const info2 = {};
    for (const x of Object.values(bestand.holdings || {})) for (const b of x.positionen) {
      const k = H.schluessel(b);
      for (const [m, key] of [[info, k], [info2, grob(k)]]) { const i = m[key] = m[key] || {}; if (b.sektor && !i.sektor) i.sektor = b.sektor; if (b.land && !i.land) i.land = b.land; }
    }
    const proIsin = {};
    for (const p of positionen) { if (p.wert > 0.5) { const x = proIsin[p.isin] = proIsin[p.isin] || { isin: p.isin, name: p.name, wert: 0 }; x.wert += p.wert; } }
    for (const p of Object.values(proIsin)) {
      gesamt += p.wert;
      const cfg = (bestand.lookthrough || {})[p.isin] || {};
      const faktor = cfg.faktor || ((bestand.hebel || []).includes(p.isin) ? 2 : 1);
      const h = p.isin === 'BTC' ? null : holdingsFuer(bestand, p.isin, p.name);
      const hd = h && bestand.holdings[h];
      zuordnung.push({ isin: p.isin, name: p.name, wert: p.wert, datei: h, dateiName: hd ? hd.datei : null, stand: hd ? hd.stand : null, faktor });
      if (!hd) {
        const art = p.isin === 'BTC' ? 'Kryptowährung' : 'ohne Aufschlüsselung';
        add(titel, p.isin === 'BTC' ? 'Bitcoin' : p.name, p.wert * faktor, p.name); add(laender, art, p.wert * faktor); add(sektoren, art, p.wert * faktor);
        exposure += p.wert * faktor;
        if (p.isin !== 'BTC') ohne.push(p);
        continue;
      }
      aufgeschluesselt += p.wert;
      const summe = hd.positionen.reduce((x, y) => x + y.gewicht, 0) || 1;
      for (const b of hd.positionen) {
        const v = p.wert * faktor * b.gewicht / summe; // auf 100 % normiert
        exposure += v;
        if (b.bar) { add(laender, 'Bargeld/Derivate', v); add(sektoren, 'Bargeld/Derivate', v); continue; }
        const k = H.schluessel(b);
        const e = titel[k] = titel[k] || { name: b.name, wert: 0, quellen: new Set() };
        e.wert += v; e.quellen.add(p.name);
        if (b.name.length < e.name.length || e.name === e.name.toUpperCase()) e.name = b.name;
        const i = { ...(info2[grob(k)] || {}), ...(info[k] || {}) };
        add(laender, H.landName(b.land || i.land), v); add(sektoren, H.sektorName(b.sektor || i.sektor), v);
      }
    }
    const liste = (m) => Object.values(m).map((e) => ({ name: e.name, wert: r2(e.wert), anteil: gesamt ? e.wert / gesamt : 0, quellen: e.quellen ? [...e.quellen] : [] })).sort((a, b) => b.wert - a.wert);
    return { gesamt: r2(gesamt), exposure: r2(exposure), abdeckung: gesamt ? aufgeschluesselt / gesamt : 0, titel: liste(titel), laender: liste(laender), sektoren: liste(sektoren), ohne, zuordnung };
  }

  // ------------------------------------------------------------------
  // Verkaufsrechner (FIFO, Abgeltungsteuer bzw. private Veräußerung bei Krypto)
  // ------------------------------------------------------------------
  // opt: {kurs, gebuehr, pauschbetrag, kirchensteuer (0|8|9), teilfreistellung (0..1), krypto, steuersatz, heute}
  function verkaufSimulieren(lots, stueck, opt) {
    const heute = opt.heute || heuteIso();
    let rest = Math.max(0, stueck); const verbraucht = [];
    for (const l of lots) {
      if (rest <= 1e-9) break;
      const n = Math.min(rest, l.stueck); rest -= n;
      const tage = tageZwischen(l.datum, heute);
      verbraucht.push({ datum: l.datum, stueck: n, preis: l.preis, einstand: n * l.preis, erloes: n * opt.kurs, gewinn: n * (opt.kurs - l.preis), ueberEinJahr: tage > 365 });
    }
    const verkauft = stueck - rest;
    const gebuehr = verkauft > 0 ? (opt.gebuehr || 0) : 0;
    const erloes = verbraucht.reduce((x, l) => x + l.erloes, 0);
    const einstand = verbraucht.reduce((x, l) => x + l.einstand, 0);
    const gewinn = erloes - einstand - gebuehr;
    let steuerpflichtig = 0; let steuer = 0; let erklaerung = '';
    if (opt.krypto) {
      const kurz = verbraucht.filter((l) => !l.ueberEinJahr).reduce((x, l) => x + l.gewinn, 0) - (gebuehr * (verbraucht.some((l) => !l.ueberEinJahr) ? 1 : 0));
      steuerpflichtig = Math.max(0, kurz);
      steuer = steuerpflichtig > 1000 ? steuerpflichtig * (opt.steuersatz || 0) * 1.055 : 0;
      erklaerung = steuerpflichtig > 1000 ? 'Privates Veräußerungsgeschäft (Haltedauer unter 1 Jahr) mit persönlichem Steuersatz + Soli.' : (steuerpflichtig > 0 ? 'Gewinn unter der Freigrenze von 1.000 € im Jahr: steuerfrei (sofern keine weiteren privaten Veräußerungsgewinne).' : 'Haltedauer über 1 Jahr oder kein Gewinn: steuerfrei.');
    } else {
      const tf = opt.teilfreistellung || 0;
      const basis = Math.max(0, gewinn * (1 - tf));
      steuerpflichtig = Math.max(0, basis - Math.max(0, opt.pauschbetrag || 0));
      const k = (opt.kirchensteuer || 0) / 100;
      const kapest = k ? steuerpflichtig / (4 + k) : steuerpflichtig * 0.25;
      steuer = kapest * 1.055 + kapest * k;
      erklaerung = `Gewinn ${tf ? `abzüglich ${Math.round(tf * 100)} % Teilfreistellung ` : ''}und verbleibendem Sparer-Pauschbetrag; 25 % Kapitalertragsteuer + 5,5 % Soli${k ? ` + ${opt.kirchensteuer} % Kirchensteuer` : ''}.`;
    }
    return { stueck: verkauft, fehlt: rest, erloes: r2(erloes), gebuehr: r2(gebuehr), einstand: r2(einstand), gewinn: r2(gewinn), steuerpflichtig: r2(steuerpflichtig), steuer: r2(steuer), netto: r2(erloes - gebuehr - steuer), lots: verbraucht, erklaerung, pauschbetragVerbraucht: opt.krypto ? 0 : r2(Math.min(Math.max(0, opt.pauschbetrag || 0), Math.max(0, gewinn * (1 - (opt.teilfreistellung || 0))))) };
  }
  // Stückzahl für einen gewünschten Nettobetrag (nach Steuer und Gebühr)
  function stueckFuerNetto(lots, netto, opt) {
    const max = lots.reduce((x, l) => x + l.stueck, 0);
    const alles = verkaufSimulieren(lots, max, opt);
    if (netto >= alles.netto) return { ...alles, zuWenig: netto > alles.netto + 0.005 };
    let lo = 0; let hi = max;
    for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (verkaufSimulieren(lots, m, opt).netto < netto) lo = m; else hi = m; }
    // auf ganze Tausendstel aufrunden (Bruchstücke sind bei Sparplan-ETFs üblich)
    const st = Math.min(max, Math.ceil(hi * 1000 - 1e-6) / 1000);
    return verkaufSimulieren(lots, st, opt);
  }

  function berechne(roh, heute = heuteIso()) {
    const bestand = mitSplits(roh);
    const ang = gleicheNaeherungenAn(bestand.trades, bestand.bestaende);
    const trades = mitImplizitenDividenden(ang.trades);
    const kl = kurse(bestand);
    const reihe = kursreihe(bestand);
    const konto = (o) => bestand.konten.find((k) => k.ordner === o) || { typ: 'depot', name: o, gruppe: o };
    // Kinder: Zuordnung über die ISIN (in jedem Ordner, außer ein anderer vorhandener Ordner ist ausdrücklich genannt),
    // ohne ISIN über den Ordner. Zugeordnete Wertpapiere zählen nicht mehr zu den Depots.
    const ordnerDa = new Set(trades.map((t) => t.ordner));
    const kindVon = (t) => {
      let i = bestand.kinder.findIndex((k) => k.isin && t.isin === k.isin && (!k.ordner || k.ordner === t.ordner || !ordnerDa.has(k.ordner)));
      if (i < 0) i = bestand.kinder.findIndex((k) => !k.isin && k.ordner && k.ordner === t.ordner);
      return i;
    };
    const kindIdx = new Map(trades.map((t) => [t, kindVon(t)]));
    const kinderTrades = trades.filter((t) => kindIdx.get(t) >= 0 || konto(t.ordner).typ === 'kinder');
    const depotTrades = trades.filter((t) => ['depot', 'avd'].includes(konto(t.ordner).typ) && !(kindIdx.get(t) >= 0));
    const fk = fifo(depotTrades, { kursliste: kl, reihe, heute, einstandManuell: bestand.manuell.einstand });
    const depots = {};
    for (const p of fk.positionen) { const g = konto(p.ordner).gruppe || p.ordner; (depots[g] = depots[g] || []).push(p); }
    const depotSummen = Object.fromEntries(Object.entries(depots).map(([g, ps]) => [g, summiere(ps, heute)]));
    const gesamt = summiere(fk.positionen, heute);
    // je Wertpapier über alle Depots
    const wp = {};
    for (const p of fk.positionen) (wp[p.isin] = wp[p.isin] || []).push(p);
    const wertpapiere = Object.entries(wp).map(([isin, ps]) => ({ isin, name: ps.sort((a, b) => b.name.length - a.name.length)[0].name, ...summiere(ps, heute), stueck: ps.reduce((s, p) => s + p.stueck, 0), kurs: ps[0].kurs, kursDatum: ps[0].kursDatum, kursQuelle: ps[0].kursQuelle, hebel: bestand.hebel.includes(isin), depots: ps.map((p) => konto(p.ordner).name), teile: ps.length > 1 ? ps.map((p) => ({ ordner: p.ordner, depot: konto(p.ordner).name, stueck: p.stueck, ...summiere([p], heute) })).sort((a, b) => b.wert - a.wert) : [] })).sort((a, b) => b.wert - a.wert);
    // Kinder
    const fKinder = fifo(kinderTrades, { kursliste: kl, reihe, heute });
    // Steuer: eigene Depots plus Kinder-Depots, die auf den eigenen Namen laufen (Kind mit steuerMir)
    // Ohne gesetzten Haken entscheidet der eingetragene Inhaber des Ordners: steht dort nicht das Kind, läuft es auf die Eltern
    const steuerMir = bestand.kinder.map((k, idx) => {
      if (k.steuerMir != null) return !!k.steuerMir;
      const t = kinderTrades.find((x) => kindIdx.get(x) === idx);
      const inhaber = ((t && konto(t.ordner).inhaber) || '').trim().toLowerCase(); const name = (k.name || '').trim().toLowerCase();
      return !!(inhaber && name && !inhaber.includes(name));
    });
    const kinderMir = kinderTrades.filter((t) => steuerMir[kindIdx.get(t)]);
    const steuerTrades = kinderMir.length ? (() => { const m = new Set([...depotTrades, ...kinderMir]); return trades.filter((t) => m.has(t)); })() : depotTrades;
    const fSteuer = kinderMir.length ? fifo(steuerTrades, { kursliste: kl, reihe, heute, einstandManuell: bestand.manuell.einstand }) : fk;
    const lk = luecken(bestand);
    const kinder = bestand.kinder.map((k, idx) => {
      const ts = kinderTrades.filter((t) => kindIdx.get(t) === idx);
      const ps = fifo(ts, { kursliste: kl, reihe, heute }).positionen;
      const s = summiere(ps, heute);
      const kaeufe = ts.filter((t) => t.typ === 'kauf');
      const besonders = [];
      if (!ts.length) besonders.push(k.isin ? `Keine Buchungen mit ISIN ${k.isin} gefunden.` : `Keine Buchungen im Ordner „${k.ordner}“ gefunden.`);
      for (const t of kaeufe) if (!t.sparplan) besonders.push(`Einzelkauf am ${t.datum}: ${(-t.betrag).toFixed(2).replace('.', ',')} €`);
      const orte = new Set(ts.map((t) => t.ordner + '|' + t.isin));
      for (const l of lk) if (l.art === 'Kauf/Rate fehlt' && orte.has(l.ordner + '|' + l.isin)) besonders.push('Nicht ausgeführte Rate: ' + l.text.split(' im ')[1]);
      return { ...k, ...s, steuerMir: steuerMir[idx], positionen: ps, seit: kaeufe.length ? kaeufe.map((t) => t.datum).sort()[0] : null, raten: kaeufe.filter((t) => t.sparplan).length, anteile: ps.reduce((x, p) => x + p.stueck, 0), kurs: ps[0] ? ps[0].kurs : null, kursDatum: ps[0] ? ps[0].kursDatum : null, eingezahlt: s.nettoInvestiert, trades: ts, besonders, name2: ps[0] ? ps[0].name : '' };
    });
    for (const w of wertpapiere) Object.assign(w, risiko(reihe, w.isin, heute));
    for (const k of kinder) for (const p of k.positionen) Object.assign(p, risiko(reihe, p.isin, heute));
    const mrDepot = monatsrenditen(depotTrades.filter((t) => t.isin !== 'BTC'), reihe, heute);
    const kat = kategorisiere(bestand);
    return {
      risikoDepot: { vola: depotVola(mrDepot.monate) }, monatsrenditen: mrDepot,
      dividendenKalender: dividendenKalender(depotTrades, fk.positionen, (bestand.divDaten && bestand.divDaten.daten) || {}, heute),
      heute, kurse: kl, reihe, trades, depotTrades, kinderTrades,
      steuerTrades, steuerPositionen: fSteuer.positionen, steuerVerkaeufe: fSteuer.verkaeufe,
      positionen: fk.positionen, verkaeufe: fk.verkaeufe, depots, depotSummen, gesamt, wertpapiere,
      letzte12: letzte12(depotTrades, fk.verkaeufe, heute),
      kinder, kinderOhne: fKinder.positionen.filter((p) => p.stueck > 1e-6 && !kinder.some((k) => k.positionen.some((q) => q.ordner === p.ordner && q.isin === p.isin))), kinderVerkaeufe: fKinder.verkaeufe,
      abgleich: abgleich(trades, bestand.bestaende, bestand.dateien),
      luecken: lk, splitVerdacht: splitVerdacht(roh),
      hinweise: [...fk.hinweise, ...fKinder.hinweise, ...ang.hinweise, ...Object.entries((bestand.kurseOnline && bestand.kurseOnline.fehler) || {}).map(([isin, f]) => `Kein Online-Kurs für ${isin}: ${f}`)],
      buchungen: kat.buchungen, kartenFehlend: kat.kartenFehlend,
      budget: budget(kat.buchungen),
    };
  }

  return { importStand, abrufErgebnis, abrufEntfernen, heuteIso, VERGLEICHE, kurseAusCsv, importiereKurse, istAvd, mitSplits, splitVerdacht, uebertraege, neuerBestand, uebernehme, entferneDatei, berechne, fifo, summiere, izf, verlauf, monatsrenditen, kurse, kursreihe, kursAm, passt, kategorisiere, budget, abgleich, gleicheNaeherungenAn, luecken, hash, r2, quartal, KATEGORIEN, REGELN, KONTEN, KINDER, HEBEL, voreinstellungen, kursAuftraege, uebernehmeKurse, risiko, dividendenKalender, dividendenAuftraege, lookThrough, holdingsFuer, verkaufSimulieren, stueckFuerNetto, bekannteDateien, LESER_VERSION, kontostaende, fsaAusDokumenten };
});
