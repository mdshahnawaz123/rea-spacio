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
      if (typeof svg2pdf === 'function') {
        await svg2pdf(svgEl, doc, { x: 0, y: 0, width: paper.w, height: paper.h });
      } else {
        await doc.svg(svgEl, { x: 0, y: 0, width: paper.w, height: paper.h });
      }
    } else {
      // Fallback for non-DOM Node environments (unit testing jsPDF page creation without browser DOM)
      doc.setFontSize(12);
      doc.text(`${sh.num} — ${sh.title}`, 12, 18);
    }
  }

  const ab = doc.output('arraybuffer');
  return new Uint8Array(ab);
}
