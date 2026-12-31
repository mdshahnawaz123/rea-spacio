// T-030: One-click multi-page vector PDF export for REA Spacio drawing sets.
// Lazy-loads vendored jsPDF (4.2.1, MIT) and svg2pdf.js (2.9.0, MIT) from /vendor/ — no CDN at runtime.
import { sheetSVG, paperConfig } from './drawings.js';

let libsPromise = null;

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing && existing.dataset.loaded === '1') { resolve(); return; }
    const el = existing || document.createElement('script');
    el.src = src;
    el.async = true;
    el.addEventListener('load', () => { el.dataset.loaded = '1'; resolve(); }, { once: true });
    el.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
    if (!existing) document.head.appendChild(el);
  });
}

export async function ensurePdfLibs() {
  if (typeof window !== 'undefined' && window.jspdf?.jsPDF && (window.svg2pdf?.svg2pdf || window.jspdf.jsPDF.API?.svg)) {
    return { jsPDF: window.jspdf.jsPDF, svg2pdf: window.svg2pdf?.svg2pdf || null };
  }
  if (!libsPromise) {
    libsPromise = (async () => {
      await loadScriptOnce('/vendor/jspdf.umd.min.js');
      await loadScriptOnce('/vendor/svg2pdf.umd.min.js');
      if (!window.jspdf?.jsPDF) throw new Error('jsPDF library failed to initialize.');
      return { jsPDF: window.jspdf.jsPDF, svg2pdf: window.svg2pdf?.svg2pdf || null };
    })();
  }
  return libsPromise;
}

/**
 * Render an array of drawing sheets into a multi-page vector PDF (one page per sheet).
 * Returns Uint8Array of PDF bytes.
 */
const ARABIC = /[\u0590-\u08ff\ufb1d-\ufefc]/;
/** An Arabic name inside an English line keeps to itself: without this a number or a full stop beside it jumps to its other side. */
export const keepArabic = (s) => String(s).replace(/[\u0590-\u08ff\ufb1d-\ufefc](?:[\s\u0590-\u08ff\ufb1d-\ufefc]*[\u0590-\u08ff\ufb1d-\ufefc])?/g, '\u2068$&\u2069');
/** The PDF fonts have no Arabic letters. Words with Arabic (a project or client name) are taken out of the sheet and returned as a clear
 *  picture for the same place, drawn by the browser; everything else on the sheet stays lines and text. */
async function arabicLayer(svgEl) {
  const words = [...svgEl.querySelectorAll('text')].filter((t) => ARABIC.test(t.textContent)); if (!words.length || typeof Image === 'undefined') return null;
  for (const t of words) t.setAttribute('data-ar', '');
  const copy = svgEl.cloneNode(true), rule = copy.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'style');
  copy.querySelectorAll('image, use, path, line, rect, circle, ellipse, polygon, polyline, text:not([data-ar])').forEach((e) => { if (!e.closest('defs')) e.remove(); });
  const each = (n) => { for (const k of n.childNodes) if (k.nodeType === 3) k.data = keepArabic(k.data); else each(k); }; copy.querySelectorAll('[data-ar]').forEach(each);
  rule.textContent = '[data-ar], [data-ar] * { font-family: Arial, Tahoma, sans-serif !important; }'; copy.prepend(rule); words.forEach((t) => t.remove());
  const img = new Image(), url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('The Arabic names could not be drawn on the sheet.')); img.src = url; });
    const cv = document.createElement('canvas'), v = svgEl.viewBox.baseVal; cv.width = 4600; cv.height = Math.round((4600 * v.height) / v.width);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); return cv.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}

export async function exportSheetsPDF(sheets, { jsPDF: JsPdfCtor = null, svg2pdf: svg2pdfFn = null } = {}) {
  if (!Array.isArray(sheets) || !sheets.length) throw new Error('No drawing sheets to export.');
  let jsPDF = JsPdfCtor;
  let svg2pdf = svg2pdfFn;
  if (!jsPDF) {
    const libs = await ensurePdfLibs();
    jsPDF = libs.jsPDF;
    svg2pdf = libs.svg2pdf;
  }

  const firstPaper = sheets[0].paper || paperConfig('A3');
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [firstPaper.w, firstPaper.h],
    compress: true,
  });

  const parser = typeof DOMParser !== 'undefined' ? new DOMParser() : null;
  for (let i = 0; i < sheets.length; i++) {
    const sh = sheets[i];
    const paper = sh.paper || firstPaper;
    if (i > 0) doc.addPage([paper.w, paper.h], 'landscape');
    const svgText = sheetSVG(sh);
    if (parser && (svg2pdf || typeof doc.svg === 'function')) {
      const parsed = parser.parseFromString(svgText, 'image/svg+xml');
      const svgEl = parsed.documentElement;
      const arabic = await arabicLayer(svgEl);
      if (typeof svg2pdf === 'function') {
        await svg2pdf(svgEl, doc, { x: 0, y: 0, width: paper.w, height: paper.h });
      } else {
        await doc.svg(svgEl, { x: 0, y: 0, width: paper.w, height: paper.h });
      }
      if (arabic) doc.addImage(arabic, 'PNG', 0, 0, paper.w, paper.h);
    } else {
      // Fallback for non-DOM Node environments (unit testing jsPDF page creation without browser DOM)
      doc.setFontSize(12);
      doc.text(`${sh.num} — ${sh.title}`, 12, 18);
    }
  }

  const ab = doc.output('arraybuffer');
  return new Uint8Array(ab);
}
