// T-036: Client Option Board — 2–3 design options side by side on one landscape page (PNG + 1-page PDF).
// Every figure comes strictly from computeDesign() and T-026 compareInvestmentOptions(); zero new figures are invented.
// Confidential projects mask money figures and display "financial figures hidden".
import * as P from './poly.js';
import { UNIT_TYPES } from './model.js';
import { isConfidential } from './confidential.js';
import { compareInvestmentOptions } from './investment-compare.js';

export const CONFIDENTIAL_HIDDEN_TEXT = 'financial figures hidden';

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const fmtNum = (v, d = 0) => (v == null || !Number.isFinite(v)
  ? '—'
  : v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));

const fmtDelta = (v, unit = '', d = 0) => {
  if (v == null || !Number.isFinite(v)) return '—';
  if (Math.abs(v) < (d > 0 ? 0.05 : 0.5)) return `0${unit ? ' ' + unit : ''}`;
  const sign = v > 0 ? '+' : '';
  return `${sign}${fmtNum(v, d)}${unit ? ' ' + unit : ''}`;
};

/**
 * Build structured data for a 2–3 option client board from precomputed designs.
 * @param {object} project
 * @param {Array<{ alt: object, D: object, renderUrl?: string }>} computedOptions
 * @param {{ selectedIds?: string[], hideFinance?: boolean }} [opts]
 */
export function buildOptionBoard(project, computedOptions, opts = {}) {
  const all = computedOptions || [];
  let picked = all;
  if (Array.isArray(opts.selectedIds) && opts.selectedIds.length) {
    const byId = new Map(all.map((x) => [x.alt.id, x]));
    picked = opts.selectedIds.map((id) => byId.get(id)).filter(Boolean);
  }
  picked = picked.slice(0, 3);

  const confidential = isConfidential(project);
  const hideFinance = opts.hideFinance !== undefined ? !!opts.hideFinance : confidential;
  const invReport = compareInvestmentOptions(project, picked, { rankBy: 'surplus' });
  const invById = new Map(invReport.options.map((o) => [o.id, o]));

  const plotRing = Array.isArray(project?.site?.plot) && project.site.plot.length >= 3
    ? project.site.plot
    : [[0, 0], [100, 0], [100, 80], [0, 80]];

  const baseOpt = picked[0] || null;
  const baseInv = baseOpt ? invById.get(baseOpt.alt.id) : null;

  const options = picked.map(({ alt, D, renderUrl }, idx) => {
    const inv = invById.get(alt.id) || {};
    const mix = {};
    for (const t of UNIT_TYPES) mix[t.key] = Number(D?.mix?.[t.key]) || 0;

    const metrics = {
      gfa: Number(D?.gfa) || 0,
      gia: Number(D?.gia) || 0,
      nia: Number(D?.nia) || 0,
      units: Number(D?.units) || 0,
      mix,
      parkingProvided: Number(D?.parking?.provided) || 0,
      parkingRequired: Number(D?.parking?.required) || 0,
      basements: Number.isFinite(D?.parking?.basements) ? D.parking.basements : null,
      height: Number(D?.height) || 0,
      storeys: Number(D?.storeys) || 0,
      coverage: Number(D?.coverage) || 0,
      far: Number(D?.far) || 0,
    };

    const investment = hideFinance
      ? {
          hidden: true,
          label: CONFIDENTIAL_HIDDEN_TEXT,
          revenue: null,
          cost: null,
          surplus: null,
          margin: null,
          revenueMethod: CONFIDENTIAL_HIDDEN_TEXT,
          costMethod: CONFIDENTIAL_HIDDEN_TEXT,
        }
      : {
          hidden: false,
          label: null,
          revenue: inv.revenue ?? null,
          cost: inv.cost ?? null,
          surplus: inv.surplus ?? null,
          margin: inv.margin ?? null,
          revenueStatus: inv.revenueStatus || 'rate not set',
          revenueMethod: inv.revenueMethod || 'rate not set',
          costMethod: inv.costMethod || 'single construction rate',
        };

    // What-if differences against the first option
    const deltas = idx === 0 || !baseOpt ? null : {
      gfa: metrics.gfa - (Number(baseOpt.D?.gfa) || 0),
      nia: metrics.nia - (Number(baseOpt.D?.nia) || 0),
      units: metrics.units - (Number(baseOpt.D?.units) || 0),
      parkingProvided: metrics.parkingProvided - (Number(baseOpt.D?.parking?.provided) || 0),
      height: metrics.height - (Number(baseOpt.D?.height) || 0),
      coverage: metrics.coverage - (Number(baseOpt.D?.coverage) || 0),
      far: metrics.far - (Number(baseOpt.D?.far) || 0),
      surplus: !hideFinance && inv.surplus != null && baseInv?.surplus != null ? inv.surplus - baseInv.surplus : null,
      revenue: !hideFinance && inv.revenue != null && baseInv?.revenue != null ? inv.revenue - baseInv.revenue : null,
      cost: !hideFinance && inv.cost != null && baseInv?.cost != null ? inv.cost - baseInv.cost : null,
    };

    const footprints = (D?.masses || []).flatMap((x) =>
      (x.m.shapes || []).map((s) => ({ outer: s.outer, use: x.m.use || 'residential' }))
    );

    return {
      id: alt.id,
      name: alt.name || `Option ${idx + 1}`,
      isBaseline: idx === 0,
      renderUrl: renderUrl || alt.renderUrl || alt.thumb || null,
      metrics,
      investment,
      deltas,
      footprints,
    };
  });

  return {
    projectName: project?.name || 'Project',
    address: project?.site?.address || '',
    date: new Date().toISOString().slice(0, 10),
    confidential,
    hideFinance,
    disclaimer: invReport.disclaimer,
    plotRing,
    options,
  };
}

/**
 * Render an inline SVG site plan thumbnail for one option.
 */
export function sitePlanThumbSVG(plotRing, footprints, w = 220, h = 130) {
  const pts = [...(plotRing || []), ...(footprints || []).flatMap((f) => f.outer || [])];
  const b = P.bbox(pts.length ? pts : [[0, 0], [100, 80]]);
  const pad = 10;
  const scale = Math.min((w - 2 * pad) / Math.max(1, b.w), (h - 2 * pad) / Math.max(1, b.h));
  const ox = (w - b.w * scale) / 2 - b.x0 * scale;
  const oy = (h + b.h * scale) / 2 + b.y0 * scale;
  const mapPt = ([x, y]) => `${(ox + x * scale).toFixed(1)},${(oy - y * scale).toFixed(1)}`;
  const useCol = { residential: '#e8b86b', office: '#6ba8e8', retail: '#d9779b', hotel: '#a98be0', parking: '#9aa3b2' };
  const plotPoly = plotRing?.length >= 3
    ? `<polygon points="${plotRing.map(mapPt).join(' ')}" fill="#f8fafc" stroke="#c0392b" stroke-width="1.3" stroke-dasharray="4 2"/>`
    : '';
  const massPolys = (footprints || [])
    .map((f) => `<polygon points="${f.outer.map(mapPt).join(' ')}" fill="${useCol[f.use] || '#cbd5e1'}" fill-opacity="0.88" stroke="#1e293b" stroke-width="1"/>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="background:#f1f5f9;border-radius:6px;border:1px solid #cbd5e1;display:block;width:100%;height:auto;">
    ${plotPoly}${massPolys}
    <text x="${w - 8}" y="14" text-anchor="end" font-size="9" font-weight="700" fill="#475569">N ↑</text>
  </svg>`;
}

/**
 * Render the interactive Client Option Board preview HTML.
 */
export function renderOptionBoardHTML(board, allAlts = []) {
  const cols = Math.max(1, board.options.length);
  const selectedIds = new Set(board.options.map((o) => o.id));
  const invText = (opt) => {
    if (opt.investment.hidden) {
      return `<div style="background:#fef2f2;border:1px solid #fca5a5;color:#991b1b;border-radius:6px;padding:6px 8px;font-size:11.5px;font-weight:600;">${esc(CONFIDENTIAL_HIDDEN_TEXT)}</div>`;
    }
    const rev = opt.investment.revenue != null ? `${fmtNum(Math.round(opt.investment.revenue))} AED` : 'rate not set';
    const cost = opt.investment.cost != null ? `${fmtNum(Math.round(opt.investment.cost))} AED` : 'n/a';
    const sur = opt.investment.surplus != null ? `${fmtNum(Math.round(opt.investment.surplus))} AED` : 'rate not set';
    const mar = opt.investment.margin != null ? `${fmtNum(opt.investment.margin, 1)}%` : 'rate not set';
    return `<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:6px;padding:6px 8px;font-size:11.5px;line-height:1.45;">
      <div><b>Revenue:</b> ${esc(rev)} · <b>Cost:</b> ${esc(cost)}</div>
      <div><b>Surplus:</b> ${esc(sur)} · <b>Margin:</b> ${esc(mar)}</div>
    </div>`;
  };

  return `<div id="client-option-board" style="display:flex;flex-direction:column;gap:12px;">
    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px 14px;">
      <div>
        <div style="font-size:15px;font-weight:700;color:#0f172a;">Client Option Board — ${esc(board.projectName)}</div>
        <div style="font-size:11.5px;color:#475569;">Pick 2–3 design options · one landscape page (PDF / PNG) · every number from the app's computed design.</div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <label style="display:flex;align-items:center;gap:5px;font-size:12px;font-weight:600;color:${board.confidential ? '#991b1b' : '#334155'};">
          <input type="checkbox" id="obHideFin" ${board.hideFinance ? 'checked' : ''}/> Hide financial figures
        </label>
        <button class="btn sm" id="obExportPng">Export PNG</button>
        <button class="btn sm primary" id="obExportPdf">Export 1-page PDF</button>
      </div>
    </div>

    ${allAlts.length > 1 ? `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:12px;">
      <span style="font-weight:600;color:#334155;">Options on board (max 3):</span>
      ${allAlts.map((a) => `<label style="display:inline-flex;align-items:center;gap:4px;background:#fff;border:1px solid #cbd5e1;border-radius:999px;padding:3px 10px;cursor:pointer;">
        <input type="checkbox" data-ob-alt="${esc(a.id)}" ${selectedIds.has(a.id) ? 'checked' : ''}/> ${esc(a.name)}
      </label>`).join('')}
    </div>` : ''}

    <div style="display:grid;grid-template-columns:repeat(${cols}, minmax(260px, 1fr));gap:14px;">
      ${board.options.map((o, idx) => {
        const m = o.metrics;
        const mixStr = UNIT_TYPES.map((t) => `${t.label}: ${m.mix[t.key] || 0}`).join(' · ');
        const d = o.deltas;
        return `<div class="card" data-board-opt="${esc(o.id)}" style="display:flex;flex-direction:column;gap:8px;padding:12px;background:#fff;border:1px solid #cbd5e1;border-radius:10px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <div>
              <div style="font-size:10.5px;text-transform:uppercase;letter-spacing:.08em;color:#64748b;">Option ${idx + 1}${o.isBaseline ? ' · Baseline' : ''}</div>
              <div style="font-size:15px;font-weight:700;color:#0f172a;">${esc(o.name)}</div>
            </div>
            <button class="btn sm" data-ob-fly="${esc(o.id)}" title="Record 22 s WebM flythrough">Record Flythrough</button>
          </div>
          <div style="aspect-ratio:16/10;background:#e2e8f0;border-radius:6px;overflow:hidden;border:1px solid #cbd5e1;display:flex;align-items:center;justify-content:center;">
            ${o.renderUrl ? `<img src="${o.renderUrl}" alt="${esc(o.name)}" style="width:100%;height:100%;object-fit:cover;"/>` : '<span class="small muted">3D view snapshot</span>'}
          </div>
          <div style="display:grid;grid-template-columns:1fr 1.25fr;gap:8px;align-items:start;">
            <div>${sitePlanThumbSVG(board.plotRing, o.footprints, 180, 118)}</div>
            <table class="t" style="font-size:11.5px;margin:0;">
              <tr><td>GFA</td><td class="n"><b>${fmtNum(m.gfa, 0)} m²</b></td></tr>
              <tr><td>Homes</td><td class="n"><b>${fmtNum(m.units, 0)}</b></td></tr>
              <tr><td>Parking</td><td class="n">${fmtNum(m.parkingProvided, 0)} / ${fmtNum(m.parkingRequired, 0)}</td></tr>
              <tr><td>Height</td><td class="n">${fmtNum(m.height, 1)} m (${m.storeys}F)</td></tr>
              <tr><td>Coverage</td><td class="n">${fmtNum(m.coverage, 1)}%</td></tr>
              <tr><td>FAR</td><td class="n">${fmtNum(m.far, 2)}</td></tr>
            </table>
          </div>
          <div class="small muted">${esc(mixStr)}</div>
          ${invText(o)}
          ${d ? `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:6px 8px;font-size:11px;color:#334155;">
            <b>vs ${esc(board.options[0].name)}:</b>
            GFA ${esc(fmtDelta(d.gfa, 'm²'))} · Homes ${esc(fmtDelta(d.units))} · Height ${esc(fmtDelta(d.height, 'm', 1))} · FAR ${esc(fmtDelta(d.far, '', 2))}
            ${!board.hideFinance && d.surplus != null ? ` · Surplus ${esc(fmtDelta(Math.round(d.surplus), 'AED'))}` : ''}
          </div>` : `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:6px 8px;font-size:11px;color:#64748b;">Baseline option for What-if comparison</div>`}
        </div>`;
      }).join('')}
    </div>
    <div class="small muted">${esc(board.disclaimer)}</div>
  </div>`;
}

function loadImg(url) {
  return new Promise((resolve) => {
    if (!url || typeof Image === 'undefined') { resolve(null); return; }
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Draw the complete 1-page landscape Client Option Board onto an HTMLCanvasElement (A3 aspect 420:297).
 */
export async function renderOptionBoardCanvas(board, { width = 2100, height = 1485 } = {}) {
  const cv = document.createElement('canvas');
  cv.width = width;
  cv.height = height;
  const cx = cv.getContext('2d');

  // Crisp paper background & border
  cx.fillStyle = '#ffffff';
  cx.fillRect(0, 0, width, height);
  cx.strokeStyle = '#0f172a';
  cx.lineWidth = 3;
  cx.strokeRect(24, 24, width - 48, height - 48);

  // Header bar
  cx.fillStyle = '#0f172a';
  cx.fillRect(24, 24, width - 48, 92);
  cx.fillStyle = '#ffffff';
  cx.font = 'bold 34px Arial, sans-serif';
  cx.fillText(`${board.projectName} — Client Option Board`, 54, 74);
  cx.fillStyle = '#cbd5e1';
  cx.font = '18px Arial, sans-serif';
  cx.fillText(`${board.options.length} design options side by side · ${board.date}${board.address ? ' · ' + board.address : ''}`, 54, 102);

  const n = Math.max(1, board.options.length);
  const gap = 28;
  const padX = 48;
  const colW = (width - 2 * padX - gap * (n - 1)) / n;
  const topY = 140;
  const colH = height - topY - 96;

  const imgs = await Promise.all(board.options.map((o) => loadImg(o.renderUrl)));
  const useCol = { residential: '#e8b86b', office: '#6ba8e8', retail: '#d9779b', hotel: '#a98be0', parking: '#9aa3b2' };

  board.options.forEach((o, i) => {
    const x = padX + i * (colW + gap);
    cx.fillStyle = '#f8fafc';
    cx.fillRect(x, topY, colW, colH);
    cx.strokeStyle = '#cbd5e1';
    cx.lineWidth = 2;
    cx.strokeRect(x, topY, colW, colH);

    // Option title
    cx.fillStyle = '#64748b';
    cx.font = 'bold 16px Arial, sans-serif';
    cx.fillText(`OPTION ${i + 1}${o.isBaseline ? ' · BASELINE' : ''}`, x + 20, topY + 32);
    cx.fillStyle = '#0f172a';
    cx.font = 'bold 28px Arial, sans-serif';
    cx.fillText(o.name, x + 20, topY + 66);

    // 3D Render / snapshot box
    const imgX = x + 20, imgY = topY + 84, imgW = colW - 40, imgH = Math.round(imgW * 0.54);
    cx.fillStyle = '#e2e8f0';
    cx.fillRect(imgX, imgY, imgW, imgH);
    if (imgs[i]) {
      cx.drawImage(imgs[i], imgX, imgY, imgW, imgH);
    }
    cx.strokeStyle = '#94a3b8';
    cx.lineWidth = 1.5;
    cx.strokeRect(imgX, imgY, imgW, imgH);

    // Site plan thumbnail + metrics row
    const midY = imgY + imgH + 22;
    const planW = Math.round(imgW * 0.44), planH = 220;
    cx.fillStyle = '#f1f5f9';
    cx.fillRect(imgX, midY, planW, planH);
    cx.strokeStyle = '#cbd5e1';
    cx.strokeRect(imgX, midY, planW, planH);

    const pts = [...(board.plotRing || []), ...(o.footprints || []).flatMap((f) => f.outer || [])];
    const b = P.bbox(pts.length ? pts : [[0, 0], [100, 80]]);
    const sc = Math.min((planW - 24) / Math.max(1, b.w), (planH - 24) / Math.max(1, b.h));
    const ox = imgX + (planW - b.w * sc) / 2 - b.x0 * sc;
    const oy = midY + (planH + b.h * sc) / 2 + b.y0 * sc;
    if (board.plotRing?.length >= 3) {
      cx.save();
      cx.beginPath();
      board.plotRing.forEach(([px, py], idx) => (idx ? cx.lineTo(ox + px * sc, oy - py * sc) : cx.moveTo(ox + px * sc, oy - py * sc)));
      cx.closePath();
      cx.fillStyle = '#ffffff';
      cx.fill();
      cx.strokeStyle = '#c0392b';
      cx.lineWidth = 2;
      cx.setLineDash([6, 4]);
      cx.stroke();
      cx.restore();
    }
    for (const fp of o.footprints || []) {
      cx.beginPath();
      fp.outer.forEach(([px, py], idx) => (idx ? cx.lineTo(ox + px * sc, oy - py * sc) : cx.moveTo(ox + px * sc, oy - py * sc)));
      cx.closePath();
      cx.fillStyle = useCol[fp.use] || '#cbd5e1';
      cx.fill();
      cx.strokeStyle = '#1e293b';
      cx.lineWidth = 1.5;
      cx.stroke();
    }

    // Key metrics table beside site plan
    const tx = imgX + planW + 18;
    const tw = imgW - planW - 18;
    const m = o.metrics;
    const kv = [
      ['GFA', `${fmtNum(m.gfa, 0)} m²`],
      ['NIA', `${fmtNum(m.nia, 0)} m²`],
      ['Homes', `${fmtNum(m.units, 0)}`],
      ['Parking', `${fmtNum(m.parkingProvided, 0)} / ${fmtNum(m.parkingRequired, 0)}`],
      ['Height', `${fmtNum(m.height, 1)} m (${m.storeys}F)`],
      ['Coverage / FAR', `${fmtNum(m.coverage, 1)}% · ${fmtNum(m.far, 2)}`],
    ];
    kv.forEach(([k, v], ri) => {
      const ry = midY + 28 + ri * 34;
      cx.fillStyle = '#475569';
      cx.font = '18px Arial, sans-serif';
      cx.textAlign = 'left';
      cx.fillText(k, tx, ry);
      cx.fillStyle = '#0f172a';
      cx.font = 'bold 18px Arial, sans-serif';
      cx.textAlign = 'right';
      cx.fillText(v, tx + tw, ry);
      cx.strokeStyle = '#e2e8f0';
      cx.lineWidth = 1;
      cx.beginPath(); cx.moveTo(tx, ry + 8); cx.lineTo(tx + tw, ry + 8); cx.stroke();
    });
    cx.textAlign = 'left';

    // Homes by type strip
    const mixY = midY + planH + 34;
    cx.fillStyle = '#334155';
    cx.font = '17px Arial, sans-serif';
    const mixStr = UNIT_TYPES.map((t) => `${t.label}: ${m.mix[t.key] || 0}`).join('   ·   ');
    cx.fillText(mixStr, imgX, mixY);

    // Investment box
    const invY = mixY + 20;
    const invH = 88;
    if (o.investment.hidden) {
      cx.fillStyle = '#fef2f2';
      cx.fillRect(imgX, invY, imgW, invH);
      cx.strokeStyle = '#fca5a5';
      cx.strokeRect(imgX, invY, imgW, invH);
      cx.fillStyle = '#991b1b';
      cx.font = 'bold 20px Arial, sans-serif';
      cx.fillText(`Confidential: ${CONFIDENTIAL_HIDDEN_TEXT}`, imgX + 16, invY + 52);
    } else {
      cx.fillStyle = '#f0fdf4';
      cx.fillRect(imgX, invY, imgW, invH);
      cx.strokeStyle = '#86efac';
      cx.strokeRect(imgX, invY, imgW, invH);
      cx.fillStyle = '#14532d';
      cx.font = 'bold 18px Arial, sans-serif';
      const rev = o.investment.revenue != null ? `${fmtNum(Math.round(o.investment.revenue))} AED` : 'rate not set';
      const cost = o.investment.cost != null ? `${fmtNum(Math.round(o.investment.cost))} AED` : 'n/a';
      const sur = o.investment.surplus != null ? `${fmtNum(Math.round(o.investment.surplus))} AED` : 'rate not set';
      const mar = o.investment.margin != null ? `${fmtNum(o.investment.margin, 1)}%` : 'rate not set';
      cx.fillText(`Revenue: ${rev}   |   Cost: ${cost}`, imgX + 14, invY + 34);
      cx.fillText(`Surplus: ${sur}   |   Margin: ${mar}`, imgX + 14, invY + 66);
    }

    // What-if delta box vs Option 1
    const dY = invY + invH + 16;
    cx.fillStyle = '#ffffff';
    cx.fillRect(imgX, dY, imgW, 64);
    cx.strokeStyle = '#cbd5e1';
    cx.strokeRect(imgX, dY, imgW, 64);
    cx.fillStyle = '#334155';
    cx.font = '16px Arial, sans-serif';
    if (o.deltas) {
      const d = o.deltas;
      cx.fillText(`What-if vs ${board.options[0].name}: GFA ${fmtDelta(d.gfa, 'm²')} · Homes ${fmtDelta(d.units)} · FAR ${fmtDelta(d.far, '', 2)}`, imgX + 14, dY + 26);
      const line2 = !board.hideFinance && d.surplus != null
        ? `Height ${fmtDelta(d.height, 'm', 1)} · Coverage ${fmtDelta(d.coverage, '%', 1)} · Surplus ${fmtDelta(Math.round(d.surplus), 'AED')}`
        : `Height ${fmtDelta(d.height, 'm', 1)} · Coverage ${fmtDelta(d.coverage, '%', 1)}`;
      cx.fillText(line2, imgX + 14, dY + 50);
    } else {
      cx.fillText('Baseline option for What-if differences.', imgX + 14, dY + 38);
    }
  });

  // Footer disclaimer
  cx.fillStyle = '#475569';
  cx.font = '16px Arial, sans-serif';
  cx.fillText(`${board.disclaimer}  ·  Concept design — not for construction.`, 48, height - 42);
  return cv;
}

function loadJsPdfOnce() {
  if (typeof window !== 'undefined' && window.jspdf?.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  return new Promise((resolve, reject) => {
    const src = '/vendor/jspdf.umd.min.js';
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing && window.jspdf?.jsPDF) { resolve(window.jspdf.jsPDF); return; }
    const el = existing || document.createElement('script');
    el.src = src;
    el.async = true;
    el.addEventListener('load', () => window.jspdf?.jsPDF ? resolve(window.jspdf.jsPDF) : reject(new Error('jsPDF failed to load')), { once: true });
    el.addEventListener('error', () => reject(new Error('Failed to load /vendor/jspdf.umd.min.js')), { once: true });
    if (!existing) document.head.appendChild(el);
  });
}

/**
 * Export the Client Option Board as a single landscape A3 PDF (Uint8Array).
 */
export async function exportOptionBoardPDF(board, opts = {}) {
  const JsPdfCtor = opts.jsPDF || await loadJsPdfOnce();
  const doc = new JsPdfCtor({ orientation: 'landscape', unit: 'mm', format: [420, 297], compress: true });
  if (typeof document !== 'undefined') {
    const cv = await renderOptionBoardCanvas(board, opts);
    const pngDataUrl = cv.toDataURL('image/png');
    doc.addImage(pngDataUrl, 'PNG', 0, 0, 420, 297);
  } else {
    doc.setFontSize(16);
    doc.text(`${board.projectName} — Client Option Board`, 15, 20);
  }
  return new Uint8Array(doc.output('arraybuffer'));
}

export async function exportOptionBoardPNG(board, opts = {}) {
  const cv = await renderOptionBoardCanvas(board, opts);
  return new Promise((resolve) => {
    cv.toBlob((blob) => resolve(blob), 'image/png');
  });
}
