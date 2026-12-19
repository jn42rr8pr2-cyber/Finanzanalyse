// PDF -> Textzeilen (läuft im Hauptprozess, nur lokal)
// Textstücke werden nach y-Position zu Zeilen gruppiert; größere Lücken
// werden als doppelte Leerzeichen ausgegeben, damit Spalten erkennbar bleiben.
let pdfjs;

const MAX_SEITEN = 60; // Bankunterlagen sind kurz; schützt vor riesigen oder präparierten PDFs
async function pdfZeilen(bytes) {
  if (!pdfjs) pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = bytes instanceof Uint8Array ? new Uint8Array(bytes) : new Uint8Array(bytes);
  const doc = await pdfjs.getDocument({ data, useSystemFonts: true, isEvalSupported: false, verbosity: 0 }).promise;
  const seiten = [];
  try {
    if (doc.numPages > MAX_SEITEN) { await doc.destroy(); throw new Error(`PDF hat ${doc.numPages} Seiten (höchstens ${MAX_SEITEN}), übersprungen`); }
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const items = tc.items
        .filter((it) => it.str && it.str.trim() !== '')
        .map((it) => ({ s: it.str, x: it.transform[4], y: it.transform[5], w: it.width, h: Math.abs(it.transform[3]) || 8 }));
      // nach y absteigend (oben zuerst), dann x
      items.sort((a, b) => b.y - a.y || a.x - b.x);
      const zeilen = [];
      for (const it of items) {
        const z = zeilen.find((l) => Math.abs(l.y - it.y) <= Math.max(2, it.h * 0.35));
        if (z) z.items.push(it); else zeilen.push({ y: it.y, items: [it] });
      }
      zeilen.sort((a, b) => b.y - a.y);
      seiten.push(zeilen.map((z) => {
        z.items.sort((a, b) => a.x - b.x);
        let out = '';
        let ende = null;
        for (const it of z.items) {
          if (ende !== null) {
            const gap = it.x - ende;
            out += gap > it.h * 1.2 ? '   ' : gap > it.h * 0.15 ? ' ' : '';
          }
          out += it.s;
          ende = it.x + it.w;
        }
        return out.replace(/\s+$/, '');
      }));
    }
  } finally { await doc.destroy(); }
  return seiten;
}

module.exports = { pdfZeilen };
