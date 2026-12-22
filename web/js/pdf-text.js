// Reads the text of a PDF with PDF.js (compressed streams, embedded fonts, tables), line by line, on this computer.
export const PDF_LIMITS = { bytes: 30 * 1024 * 1024, pages: 20 };

let lib = null;
async function pdfjs() {
  if (!lib) lib = import('/vendor/pdfjs/pdf.min.mjs').then((m) => { m.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs'; return m; }).catch((e) => { lib = null; throw e; });
  return lib;
}

/** Text items to lines: same baseline = same line, left to right; so "Max GFA" and its value in the next cell stay together. */
export function itemsToLines(items) {
  const rows = [];
  for (const it of items) {
    if (!it.str?.trim()) continue;
    const x = it.transform[4], y = it.transform[5], h = Math.abs(it.transform[3]) || it.height || 8;
    let row = rows.find((r) => Math.abs(r.y - y) < Math.max(1.5, h * 0.4));
    if (!row) rows.push(row = { y, parts: [] });
    row.parts.push({ x, end: x + (it.width || 0), s: it.str });
  }
  return rows.sort((a, b) => b.y - a.y).map((r) => {
    let out = '', end = null;
    for (const p of r.parts.sort((a, b) => a.x - b.x)) { out += (end !== null && p.x - end > 1 ? ' ' : '') + p.s; end = p.end; }
    return out.replace(/\s+/g, ' ').trim();
  });
}

/** { text, pages, read } ; text is empty for a scan. Throws a plain message for a file that cannot be read. */
export async function readPdfText(bytes) {
  if (bytes.length > PDF_LIMITS.bytes) throw new Error('This PDF is larger than 30 MB.');
  const { getDocument } = await pdfjs();
  const task = getDocument({ data: bytes.slice(), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 });
  let doc;
  try { doc = await task.promise; } catch (e) {
    throw new Error(e?.name === 'PasswordException' ? 'This PDF is locked with a password.' : 'This file is not a readable PDF.');
  }
  try {
    const read = Math.min(doc.numPages, PDF_LIMITS.pages), lines = [];
    for (let i = 1; i <= read; i++) lines.push(...itemsToLines((await (await doc.getPage(i)).getTextContent()).items));
    return { text: lines.join('\n').trim(), pages: doc.numPages, read };
  } finally { await task.destroy(); }
}
