// Client feasibility report: a short A4 landscape PDF that answers "what should be built here and does it pay?".
// buildReport() returns one SVG string per page; exportReportPDF() turns them into a PDF with selectable text.
// Every figure comes from computeDesign() and appraise(). When finance is hidden no money figure is written at all.
import * as P from './poly.js';
import { UNIT_TYPES, USES, RULE_PRESETS } from './model.js';
import { INVESTMENT_DISCLAIMER } from './feasibility.js';
import { homeRates, appraiseOptions, verdictText, appraisalMode, listWords, APPRAISAL_FIELDS, RENT_FIELDS, PRICE_STEPS, COST_STEPS, SQFT_PER_M2 } from './appraisal.js';
import { partyRules, unusedNotes, whenText, TIMED_LINES } from './cash-schedule.js';
import { premiumInputs, viewsMissing, VIEW_KINDS } from './price-premium.js';
import { ensurePdfLibs, keepArabic } from './drawings-pdf.js';
import { floorKit } from './plan-geometry.js';
import { sizesOffText, limitsInWords, limitedBy, basementText, parkingSum, shopFacts, shopPriceText, buildingsOf } from './design-facts.js';

export const PAGE = { w: 297, h: 210, m: 16 };
const C = { ink: '#17252b', mute: '#5b6b72', line: '#cfd8da', soft: '#eef3f3', deep: '#0f4c4a', gold: '#b9812a', bad: '#a8322a', ok: '#1f7a4d' };
/** Net area over GFA: the only efficiency the report and the Money screen speak of. */
const efficiency = (D) => `${n0(100 * (D.efficiency || 0))}% of GFA`;
const useName = (u) => (u === 'retail' ? 'Shops (retail)' : USES[u]?.label || u);
const USE_COL = { residential: '#d9a45b', office: '#5f94c4', retail: '#c0708b', hotel: '#8d78bd', parking: '#98a3a8' };

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n0 = (v, d = 0) => (Number.isFinite(v) ? v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '-');
/** Areas in m² or, when the reader thinks in them, sq ft. Set at the start of each report. */
let sqft = false;
const unit = () => (sqft ? 'sq ft' : 'm²'), per = () => (sqft ? SQFT_PER_M2 : 1);
const area = (v) => (Number.isFinite(v) ? `${n0(v * per())} ${unit()}` : '-');
/** The checks write their own m² figures. */
const inUnit = (t) => (sqft ? String(t ?? '').replace(/([\d][\d,.]*)\s*m²/g, (_, v) => area(Number(v.replace(/,/g, '')))) : t);
/** Money in millions so columns line up; small sums in full. */
const aed = (v) => (!Number.isFinite(v) ? 'not set' : Math.abs(v) >= 1e6 ? `${n0(v / 1e6, 1)} M` : n0(Math.round(v)));

// The PDF's built-in font covers Latin-1; map the few other signs the app uses.
const SIGNS = { '≥': 'at least ', '≤': 'at most ', '–': '-', '—': '-', '−': '-', '→': 'to', '’': "'", '‘': "'", '“': '"', '”': '"', '•': '-', '…': '...', '₂': '2', 'Δ': 'change ', '√': 'sqrt ' };
export const plain = (s) => String(s ?? '').replace(/[≥≤–—−→’‘“”•…₂Δ√]/g, (c) => SIGNS[c]);
/** True when a page needs letters the PDF font lacks (Arabic names, say): that page is then placed as a picture. */
export const needsPicture = (svg) => /[^\u0000-\u00ff]/.test(svg.replace(/data:[^"]+/g, ''));

// Helvetica advance widths in 1/1000 em, grouped: near enough for wrapping and for the overflow test.
const wide = (ch) => (/[ijl.,:;'|!]/.test(ch) ? 260 : /[ftrI()\/\- \[\]]/.test(ch) ? 310 : /[mwMW%@]/.test(ch) ? 860 : /[A-Z&]/.test(ch) ? 690 : /[ckszvxyJ]/.test(ch) ? 505 : 556);
export const textWidth = (s, size, bold = false) => ([...String(s)].reduce((t, c) => t + wide(c), 0) / 1000) * size * (bold ? 1.06 : 1);
export function wrap(s, size, width, bold = false) {
  const out = []; let line = '';
  for (const w of plain(s).split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${w}` : w;
    if (line && textWidth(next, size, bold) > width) { out.push(line); line = w; } else line = next;
  }
  if (line) out.push(line);
  return out;
}
const cut = (s, size, width, bold) => { let t = plain(s); if (textWidth(t, size, bold) <= width) return t; while (t.length > 1 && textWidth(`${t}...`, size, bold) > width) t = t.slice(0, -1); return `${t.trimEnd()}...`; };

const T = (x, y, s, { size = 3.6, bold = false, fill = C.ink, anchor = 'start' } = {}) =>
  `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-family="Helvetica, Arial, sans-serif" font-size="${size}"${bold ? ' font-weight="bold"' : ''} fill="${fill}"${anchor === 'start' ? '' : ` text-anchor="${anchor}"`}>${esc(keepArabic(plain(s)))}</text>`;
const R = (x, y, w, h, fill, extra = '') => `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${Math.max(0, w).toFixed(2)}" height="${Math.max(0, h).toFixed(2)}" fill="${fill}" ${extra}/>`;
const L = (x1, y1, x2, y2, col = C.line, w = 0.2) => `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${col}" stroke-width="${w}"/>`;
const para = (x, y, s, width, o = {}) => {
  const size = o.size || 3.6, lh = o.lh || size * 1.42, lines = wrap(s, size, width, o.bold).slice(0, o.max || 99);
  return { svg: lines.map((l, i) => T(x, y + i * lh, l, o)).join(''), y: y + lines.length * lh };
};
export const LOGO_MAX_BYTES = 300 * 1024;
export const COMPANY_MAX = 80;

/** A PNG or JPEG data URL of at most 300 KB whose contents really are that type: { type, bytes, w, h }, else null. */
export function logoInfo(url) {
  const m = typeof url === 'string' && url.length <= LOGO_MAX_BYTES * 1.4 && /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(url);
  if (!m || m[2].length % 4) return null;
  let b;
  try { b = atob(m[2]); } catch { return null; }
  const at = (i) => b.charCodeAt(i), u16 = (i) => at(i) * 256 + at(i + 1);
  let w = 0, h = 0;
  if (m[1] === 'png') {
    if (b.slice(0, 8) !== '\x89PNG\r\n\x1a\n' || b.slice(12, 16) !== 'IHDR') return null;
    w = u16(16) * 65536 + u16(18); h = u16(20) * 65536 + u16(22);
  } else {
    if (u16(0) !== 0xffd8) return null;
    for (let i = 2; i + 9 < b.length && at(i) === 0xff;) {
      const k = at(i + 1);
      if (k === 0xff) { i += 1; continue; }
      if (k >= 0xc0 && k <= 0xcf && k !== 0xc4 && k !== 0xc8 && k !== 0xcc) { h = u16(i + 5); w = u16(i + 7); break; }
      i += 2 + u16(i + 2);
    }
  }
  return b.length <= LOGO_MAX_BYTES && w > 0 && h > 0 ? { type: m[1], bytes: b.length, w, h } : null;
}

/** Company name and logo on a white plate over the top left of the cover picture. Nothing when neither is set. */
function brandPlate(project, x, y) {
  const url = project.branding?.logo, info = logoInfo(url);
  const name = String(project.branding?.company ?? '').trim().slice(0, COMPANY_MAX);
  if (!info && !name) return '';
  const pad = 3, k = info ? Math.min(42 / info.w, 14 / info.h) : 0, lw = info ? info.w * k : 0, lh = info ? info.h * k : 0;
  const text = name ? cut(name, 5, 150, true) : '', tw = text ? textWidth(text, 5, true) * 1.06 : 0;
  const ph = 14 + pad * 2, pw = pad * 2 + lw + (lw && tw ? 4 : 0) + tw;
  return R(x, y, pw, ph, '#ffffff')
    + (info ? picture(url, x + pad, y + pad + (14 - lh) / 2, lw, lh) : '')
    + (text ? T(x + pad + (lw ? lw + 4 : 0), y + ph / 2 + 1.8, text, { size: 5, bold: true, fill: C.deep }) : '');
}

const picture = (url, x, y, w, h) => (url
  ? `<image x="${x}" y="${y}" width="${w}" height="${h}" href="${esc(url)}" xlink:href="${esc(url)}" preserveAspectRatio="none"/>`
  : R(x, y, w, h, C.soft) + T(x + w / 2, y + h / 2, 'No picture', { fill: C.mute, anchor: 'middle' }));

function page(ctx, title, body) {
  const { w, h, m } = PAGE;
  ctx.no += 1;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${w} ${h}" width="${w}mm" height="${h}mm" role="img" aria-label="${esc(title)}">${R(0, 0, w, h, '#ffffff')}`
    + (ctx.no === 1 ? '' : T(m, 21, title, { size: 7.4, bold: true, fill: C.deep }))
    + body
    + L(m, h - 12.5, w - m, h - 12.5)
    + T(m, h - 8, cut(ctx.project.name || 'Project', 2.9, 120), { size: 2.9, fill: C.mute })
    + T(w / 2 + 12, h - 8, 'Concept study, not for construction', { size: 2.9, fill: C.mute, anchor: 'middle' })
    + T(w - m - 8, h - 8, ctx.date, { size: 2.9, fill: C.mute, anchor: 'end' }) + T(w - m, h - 8, String(ctx.no), { size: 2.9, bold: true, anchor: 'end' }) + '</svg>';
}

function table(x, y, cols, rows, { size = 3.5, rh = 6.3, head = null } = {}) {
  let s = '', cy = y;
  const row = (cells, o = {}) => {
    let cx = x;
    cells.forEach((c, i) => { const cw = cols[i]; s += i ? T(cx + cw, cy, cut(c, size, cw - 1, o.bold), { size, anchor: 'end', ...o }) : T(cx, cy, cut(c, size, cw - 1, o.bold), { size, ...o }); cx += cw; });
  };
  const W = cols.reduce((a, b) => a + b, 0);
  if (head) { row(head, { fill: C.mute }); s += L(x, cy + 1.9, x + W, cy + 1.9, C.ink, 0.3); cy += rh; }
  for (const r of rows) { row(r.cells, r.bold ? { bold: true } : {}); s += L(x, cy + 1.9, x + W, cy + 1.9, r.bold ? C.ink : C.line, r.bold ? 0.3 : 0.2); cy += rh; }
  return { svg: s, y: cy };
}

/** Plot, setback line and buildings at a true, round scale with a scale bar and north. */
function sitePlan(project, D, x, y, w, h) {
  const ring = (project.site?.plot || []).length >= 3 ? project.site.plot : D.plot, shapes = D.masses.flatMap((k) => k.m.shapes.map((sh) => ({ sh, use: k.m.use })));
  const pts = [...(ring || []), ...shapes.flatMap((k) => k.sh.outer)];
  if (pts.length < 3) return '';
  const b = P.bbox(pts), pad = 9;
  const need = Math.max((b.w * 1000) / (w - 2 * pad), (b.h * 1000) / (h - 2 * pad - 6));
  const scale = [100, 200, 250, 400, 500, 750, 1000, 1250, 1500, 2000, 2500, 5000, 10000, 20000].find((k) => k >= need) || Math.ceil(need / 10000) * 10000;
  const k = 1000 / scale, ox = x + (w - b.w * k) / 2 - b.x0 * k, oy = y + (h - 6 + b.h * k) / 2 + b.y0 * k;
  const d = (r) => `M${r.map(([px, py]) => `${(ox + px * k).toFixed(2)},${(oy - py * k).toFixed(2)}`).join('L')}Z`;
  const region = (r) => d(r.outer) + (r.holes || []).map(d).join('');
  let s = R(x, y, w, h, C.soft);
  if (ring) s += `<path d="${d(ring)}" fill="#ffffff" stroke="${C.ink}" stroke-width="0.5"/>`;
  for (const r of D.buildable || []) s += `<path d="${region(r)}" fill="none" stroke="${C.bad}" stroke-width="0.25" stroke-dasharray="1.6 1"/>`;
  for (const { sh, use } of shapes) s += `<path d="${region(sh)}" fill="${USE_COL[use] || '#bbb'}" fill-rule="evenodd" stroke="${C.ink}" stroke-width="0.25"/>`;
  const step = [5, 10, 20, 25, 50, 100, 200, 500].find((v) => v * k >= 14) || 500, by = y + h - 4;
  s += L(x + 5, by, x + 5 + step * k, by, C.ink, 0.6) + T(x + 7 + step * k, by + 1, `${step} m, scale 1:${n0(scale)} at A4`, { size: 2.9 });
  const nx = x + w - 8, ny = y + 13;
  return s + `<path d="M${nx},${ny - 7}L${nx - 2.4},${ny}L${nx},${ny - 1.6}L${nx + 2.4},${ny}Z" fill="${C.ink}"/>` + T(nx, ny + 4, 'N', { size: 3.2, bold: true, anchor: 'middle' });
}

const TYPE_COL = { studio: '#e9d8b4', b1: '#d9b36f', b2: '#a9c4bd', b3: '#6f9f97', b4: '#457a74' };
/** One floor, north up as on the drawings: walls, doors, windows, rooms, stairs and lifts from the layout of the figures. */
function floorPlan(project, D, x, px, py, w, h, k0 = 0) {
  const fl = x.floorData?.[k0], l = fl?.layout || x.layout, shop = fl?.use === 'retail', kit = floorKit(x, k0, project), H = h - 20;
  const b = P.bbox(x.m.shapes.flatMap((q) => q.outer)), need = Math.max((b.w * 1000) / w, (b.h * 1000) / H);
  const scale = [50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000].find((q) => q >= need) || Math.ceil(need / 1000) * 1000;
  const k = 1000 / scale, ox = px + (w - b.w * k) / 2 - b.x0 * k, oy = py + (H + b.h * k) / 2 + b.y0 * k, X = (p) => ox + p[0] * k, Y = (p) => oy - p[1] * k;
  const ring = (r, close = true) => `M${r.map((p) => `${X(p).toFixed(2)},${Y(p).toFixed(2)}`).join('L')}${close ? 'Z' : ''}`;
  const fill = (R0, col) => { const d = (R0 || []).map((q) => [q.outer, ...(q.holes || [])].map((r) => ring(r)).join('')).join(''); return d ? `<path d="${d}" fill="${col}" fill-rule="evenodd" stroke="none"/>` : ''; };
  const line = (list, col, sw, close = false, f = 'none') => (list.length ? `<path d="${list.map((r) => ring(r, close)).join('')}" fill="${f}" stroke="${col}" stroke-width="${sw}"/>` : '');
  const fine = scale <= 400;
  let s = fill(x.m.shapes, '#ffffff') + fill(l.corridor, '#f1f3f3');
  for (const { u, rooms } of kit.homes) { s += fill(u.shape, `${TYPE_COL[u.type] || C.soft}`) + fill(rooms.filter((r) => r.kind === 'bath').flatMap((r) => r.shape), '#eef4f6'); }
  if (shop) s += fill(P.difference(x.m.shapes, P.union([...(l.corridor || []), ...(l.cores || [])])), '#f0dbe3');
  s += fill(l.cores, '#e9eced');
  if (fine) s += line(kit.homes.flatMap((q) => q.items.map((i) => i.ring)), '#6d7a80', 0.07, true, '#ffffff');
  for (const c of kit.cores) s += line(c.stairs.flatMap((q) => q.treads), '#6d7a80', 0.08) + line(c.lifts.flatMap((q) => [[q.ring[0], q.ring[2]], [q.ring[1], q.ring[3]]]), '#6d7a80', 0.08) + line(c.lifts.map((q) => q.ring), C.ink, 0.12, true);
  s += line(kit.windows.map((q) => [q.a, q.b, [q.b[0] - q.n[0] * kit.tExt, q.b[1] - q.n[1] * kit.tExt], [q.a[0] - q.n[0] * kit.tExt, q.a[1] - q.n[1] * kit.tExt]]), '#4f7c96', 0.1, true, '#cfe2ec');
  s += fill(kit.walls.partition, '#59666b') + fill(kit.walls.party, C.ink) + fill(kit.walls.core, C.ink) + fill(kit.walls.external, C.ink);
  if (fine) s += line([...kit.doors, ...kit.cores.flatMap((c) => c.doors)].map((d) => d.leaf), C.ink, 0.16) + line(kit.doors.map((d) => d.arc), '#6d7a80', 0.06);
  // home type and area in the largest room, then the room names; a label that does not fit its room is left out
  const used = [], put = (lines, R0, size) => {
    const q = P.bbox(P.regionPts(R0)), tw = Math.max(...lines.map((t) => textWidth(t.s, size, t.bold))) + 0.8, th = lines.length * size * 1.22;
    let best = null;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
      const cx = X([q.x0, 0]) + tw / 2 + ((q.w * k - tw) * i) / 8, cy = Y([0, q.y1]) + th / 2 + ((q.h * k - th) * j) / 8, box = [cx - tw / 2, cy - th / 2, cx + tw / 2, cy + th / 2];
      if (q.w * k < tw || q.h * k < th || used.some((v) => box[0] < v[2] && box[2] > v[0] && box[1] < v[3] && box[3] > v[1])) continue;
      if (![[0, 1], [2, 1], [2, 3], [0, 3]].every(([m, n]) => P.inRegion([(box[m] - ox) / k, (oy - box[n]) / k], R0))) continue;
      const cost = Math.hypot(i - 4, j - 4);
      if (!best || cost < best.cost) best = { cost, box, cx, cy };
    }
    if (!best) return false;
    used.push(best.box);
    s += R(best.box[0], best.box[1], tw, th, '#ffffff', 'fill-opacity="0.72"') + lines.map((t, i) => T(best.cx, best.cy - th / 2 + size * (0.95 + 1.22 * i), t.s, { size, bold: !!t.bold, anchor: 'middle', fill: t.fill || C.ink })).join('');
    return true;
  };
  for (const { u, rooms } of kit.homes) {
    if (!u.shape?.length) continue;
    const t = UNIT_TYPES.find((q) => q.key === u.type)?.label || '', lines = [{ s: t, bold: true }, { s: area(u.areas?.internal || u.area) }], net = P.offset(u.shape, -0.15), big = [...rooms].sort((p, q) => (q.area || 0) - (p.area || 0))[0];
    for (const [R0, size] of [[big && P.offset(big.shape, -0.1), 3], [net, 3], [net, 2.4], [net, 1.9]]) if (R0?.length && put(lines, R0, size)) break;
  }
  if (fine) for (const { rooms } of kit.homes) for (const r of rooms) { const n = String(r.label || r.kind), R0 = P.offset(r.shape, -0.08); if (r.kind !== 'void' && R0.length) for (const size of [2.2, 1.9]) if (put([{ s: n, fill: C.mute }], R0, size)) break; }
  if (shop) for (const size of [5, 4, 3]) if (put([{ s: 'Shops', bold: true }, { s: `${area(fl.nia)} net` }], P.difference(x.m.shapes, P.offset([...(l.corridor || []), ...(l.cores || [])], 0.3)), size)) break;
  // scale bar, north and the summary line
  const step = [2, 5, 10, 20, 25, 50].find((v) => v * k >= 14) || 50, by = py + h - 9, nx = px + w - 4;
  s += L(px, by, px + step * k, by, C.ink, 0.6) + T(px + 2 + step * k, by + 1, `${step} m, scale 1:${n0(scale)} at A4`, { size: 2.9 });
  s += `<path d="M${nx},${by - 9}L${nx - 2.4},${by - 2}L${nx},${(by - 3.6).toFixed(2)}L${nx + 2.4},${by - 2}Z" fill="${C.ink}"/>` + T(nx, by + 1.8, 'N', { size: 3.2, bold: true, anchor: 'middle' });
  const alike = (x.floorData || []).filter((f) => f.layout === l).length, sum = [shop ? `${area(fl.nia)} of shops on this floor` : `${l.units.length} homes on this floor`, `${area(fl?.nia ?? l.nia)} of its ${area(P.regionArea(x.m.shapes))} is net area`, ...(x.m.floors > 1 ? [`${alike} of ${x.m.floors} floors are like this`] : [])];
  if (Number.isFinite(l.maxTravel)) sum.push(`longest walk to a stair ${n0(l.maxTravel, 1)} m`);
  return s + T(px, py + h - 2.7, 'Wall thickness and furniture are indicative.', { size: 2.9, fill: C.mute }) + T(px + w, py + h - 2.7, `${sum.join(', ')}.`, { size: 3.2, fill: C.mute, anchor: 'end' });
}

/** Cumulative cash position over the months, zero line and lowest point marked. */
function cashChart(r, x, y, w, h) {
  const v = r.months.map((m) => m.balance), hi = Math.max(0, ...v), lo = Math.min(0, ...v), span = hi - lo || 1;
  const px = (i) => x + (w * i) / Math.max(1, v.length - 1), py = (q) => y + (h * (hi - q)) / span;
  let s = R(x, y, w, h, C.soft) + L(x, py(0), x + w, py(0), C.ink, 0.3);
  s += `<path d="M${px(0).toFixed(2)},${py(0).toFixed(2)}${v.map((q, i) => `L${px(i).toFixed(2)},${py(q).toFixed(2)}`).join('')}L${px(v.length - 1).toFixed(2)},${py(0).toFixed(2)}Z" fill="${C.deep}" fill-opacity="0.16" stroke="none"/>`;
  s += `<path d="M${v.map((q, i) => `${px(i).toFixed(2)},${py(q).toFixed(2)}`).join('L')}" fill="none" stroke="${C.deep}" stroke-width="0.7"/>`;
  if (r.peakFunding > 0) {
    s += `<circle cx="${px(r.peakMonth).toFixed(2)}" cy="${py(-r.peakFunding).toFixed(2)}" r="1.2" fill="${C.bad}"/><circle cx="${x + 4}" cy="${y + 5}" r="1.2" fill="${C.bad}"/>`
      + T(x + 7, y + 6.1, `Most cash needed: AED ${aed(r.peakFunding)} in month ${r.peakMonth}`, { size: 3.2, fill: C.bad, bold: true });
  }
  const every = v.length > 61 ? 24 : v.length > 25 ? 12 : 6;
  for (let i = 0; i < v.length; i += every) s += T(px(i), y + h + 4.2, String(i), { size: 2.9, fill: C.mute, anchor: i ? 'middle' : 'start' });
  return s + T(x + w, y + h + 8.4, 'Months from land purchase', { size: 2.9, fill: C.mute, anchor: 'end' });
}

/** The floor most of a building's floors look like (the first one of them); the ground floor is often another. */
function typicalFloor(x) {
  const n = new Map(); (x.floorData || []).forEach((f) => { if (f.layout?.units?.length) n.set(f.layout, (n.get(f.layout) || 0) + 1); });
  const most = [...n].sort((p, q) => q[1] - p[1])[0]?.[0];
  return Math.max(0, (x.floorData || []).findIndex((f) => f.layout === most));
}
/** Profit in AED with its share of income. Without a land price the share is the target itself, so it is called that. */
export const profitWords = (r) => `${aed(r.profit)} (${n0(r.marginPct, 1)}%${!r.landKnown && r.reachable ? ', the target' : !r.landKnown ? ', land free' : ''})`;
/** The design that supports a higher land price than this one: first among those that meet the limits, then any. null when there is none. */
export function betterThan(all, o) {
  const worth = (k) => (k.r.status === 'ready' && k.r.reachable ? k.r.residualLand : 0), more = all.options.filter((k) => k.id !== o.id && worth(k) > worth(o) * 1.001 + 1).sort((p, q) => worth(q) - worth(p));
  return more.find((k) => !k.blocking.length) || more[0] || null;
}

/** Past 100% a year the rate says little: almost no money is tied up. */
export const irrText = (r) => (r.irrPct === null ? 'none' : r.irrPct > 100 ? 'over 100% a year' : `${n0(r.irrPct, 1)}% a year`);
const unitsText = (D) => (D.units ? `${n0(D.units)} homes` : D.keys ? `${n0(D.keys)} hotel keys` : `${area(D.nia)} net`);

export const SEVERAL_RATES = 'More than one yearly return fits the project\'s cash flow, because money comes in before large costs. The one nearest 0% is shown.';
/** The user's payment plan, launches, timing and land instalments in sentences. */
export function dealInWords(r) {
  const d = r.a.deal, out = [], p = (v) => `${n0(v, v % 1 ? 2 : 0)}%`, last = r.a.pre_months + r.a.build_months;
  if (d.plan) out.push(`Buyers pay ${listWords(d.plan.map((q) => `${p(q.share)} ${whenText(q)}`))}. A payment due before a home is sold is paid when it is sold.`);
  if (d.launches) out.push(`Homes are sold in ${d.launches.length === 1 ? 'one launch' : `${d.launches.length} launches`}: ${listWords(d.launches.map((q) => `${p(q.share)} over ${q.months} ${q.months === 1 ? 'month' : 'months'} from month ${q.start}${q.price ? ` at prices ${p(Math.abs(q.price))} ${q.price > 0 ? 'higher' : 'lower'}` : ''}`))}.`);
  else if (d.plan) out.push(`${p(r.a.sold_pct)} of the homes are sold when construction starts (month ${r.a.pre_months + 1})${r.a.sold_pct < 100 ? `, the rest ${r.a.sell_months ? `evenly over ${r.a.sell_months} months after handover` : 'at handover'}` : ''}.`);
  if (d.held) out.push(`${p(d.held)} of what buyers pay before handover is held back until handover.`);
  for (const [k, name] of TIMED_LINES) {
    const t = d.timing[k];
    if (!t) continue;
    const how = t.curve === 'even' ? 'evenly' : 'with a slow start and end', start = t.start ?? 1;
    out.push(k === 'construction' ? `${name} is spent ${how}.` : `${name}: spent ${how} over ${t.months ?? Math.max(1, last - start + 1)} months from month ${start}.`);
  }
  if (d.land) out.push(`Land is paid in instalments: ${listWords(d.land.map((q) => `${p(q.share)} in month ${q.month}`))}. The transfer fee is paid in month 0.`);
  out.push(`Month 0 is the land purchase. Construction runs from month ${r.a.pre_months + 1} to handover in month ${last}. If construction runs late, handover and the payments tied to it move with it; months entered as fixed do not.`);
  return out;
}

/**
 * rows: [{ alt, D }]. pictures: { [altId]: dataUrl (16:10) }, cover: dataUrl (297:118) of the chosen option.
 * opts: { recommendedId, optionIds, hideFinance, preparedBy, date }
 */
export function buildReport(project, rows, { pictures = {}, cover = null, recommendedId = null, optionIds = null, hideFinance = false, preparedBy = '', date = new Date().toISOString().slice(0, 10) } = {}) {
  sqft = project.display?.area_unit === 'sqft';
  const all = appraiseOptions(project, rows);
  if (!all.options.length) throw new Error('Create a design first.');
  const chosen = all.options.find((o) => o.id === recommendedId) || all.best || all.options[0];
  let shown = optionIds ? all.options.filter((o) => optionIds.includes(o.id)) : all.options;
  shown = [chosen, ...shown.filter((o) => o.id !== chosen.id).sort((p, q) => (q.r.residualLand || 0) - (p.r.residualLand || 0))].slice(0, 3);
  const blocked = (chosen.blocking || chosen.fails).length > 0;          // it breaks a limit or an escape rule: shown, never recommended
  const D = chosen.D, r = chosen.r, money = !hideFinance && r.status === 'ready';
  const renting = appraisalMode(project) === 'rent', term = renting ? 'Rent' : 'Price';
  const ctx = { project, date, no: 0 }, { w, h, m } = PAGE, W = w - 2 * m, pages = [];

  // 1. Cover
  {
    const ph = 118;
    let s = picture(cover || pictures[chosen.id], 0, 0, w, ph) + brandPlate(project, m, 8);
    let y = ph + 15;
    const name = wrap(project.name || 'Project', 10.5, W * 0.62, true).slice(0, 2);
    name.forEach((l, i) => { s += T(m, y + i * 11, l, { size: 10.5, bold: true, fill: C.deep }); });
    y += name.length * 11 - 1;
    if (project.site?.address) { s += T(m, y, cut(project.site.address, 3.8, W * 0.6), { size: 3.8, fill: C.mute }); y += 7; }
    const answer = hideFinance || !money
      ? `${chosen.name}: ${unitsText(D)}, ${area(D.gfa)} GFA, ${n0(D.height, 1)} m high.`
      : verdictText(r, chosen.name);
    const said = para(m, y + 2, answer, W * 0.6, { size: 5, lh: 6.8, max: 4 }); s += said.svg; y = Math.min(said.y + 0.6, h - 32);
    if (blocked) { const q = para(m, y, `Not a recommendation: this design does not meet ${(chosen.blocking || chosen.fails).length === 1 ? 'one planning, parking or escape limit' : `${(chosen.blocking || chosen.fails).length} planning, parking or escape limits`}. See the checks page.`, W * 0.6, { size: 3.9, lh: 5, max: 2, fill: C.bad }); s += q.svg; y = q.y + 0.6; }
    const lim = limitsInWords(project), notMine = [...(lim.assumed.length ? [`Assumed, not confirmed: ${lim.assumed.join(', ')}.`] : []), ...(money && r.startingRates.length ? [`Starting values, not market data: ${listWords(r.startingRates)}.`] : [])];
    if (notMine.length) s += para(m, y, notMine.join(' '), W * 0.62, { size: 3.2, lh: 4.3, max: Math.max(1, Math.floor((h - 15 - y) / 4.3) + 1), fill: C.bad, bold: true }).svg;
    const fx = m + W * 0.69, fw = W * 0.31;
    const facts = [['Plot', `${area(D.plotArea)}`], ['GFA', `${area(D.gfa)}`], [D.units || !D.keys ? 'Homes' : 'Hotel keys', n0(D.units || D.keys)], ['Height', `${n0(D.height, 1)} m, ${D.storeys} storeys`]];
    const shops = shopFacts(project, D); if (shops) facts.splice(3, 0, ['Shops', `${area(shops.gfa)} GFA`]);
    if (money) facts.push([blocked ? 'Land worth up to *' : 'Land worth up to', r.reachable ? `AED ${aed(r.residualLand)}` : 'below zero']);
    s += table(fx, ph + 14, [fw * 0.44, fw * 0.56], facts.map((c, i) => ({ cells: c, bold: money && i === facts.length - 1 })), { size: 3.8, rh: shops ? 6.9 : 7.6 }).svg;
    if (money && blocked) s += T(fx, ph + 14 + facts.length * (shops ? 6.9 : 7.6) - 0.6, `* checks not met: ${(chosen.blocking || chosen.fails).length}`, { size: 3.1, fill: C.bad });
    if (preparedBy) s += T(fx, h - 17, `Prepared by ${cut(preparedBy, 3.2, fw - 20)}`, { size: 3.2, fill: C.mute });
    pages.push(page(ctx, 'Feasibility study', s));
  }

  // 2. Options side by side
  {
    const lab = 47, gap = 6, cw = (W - lab - gap * (shown.length - 1)) / Math.max(shown.length, 2), top = 28, ph = Math.min(cw / 1.6, 56), pw = ph * 1.6;
    const cx = (i) => m + lab + i * (cw + gap);
    let s = '';
    shown.forEach((o, i) => {
      if (o.id === chosen.id) s += R(cx(i) - 2, top - 2, cw + 4, h - 19 - top, '#e6f0ee');
      s += picture(pictures[o.id], cx(i), top, pw, ph) + T(cx(i), top + ph + 7, cut(o.name, 4.4, cw, true), { size: 4.4, bold: true });
      if (o.id === chosen.id) s += T(cx(i), top + ph + 12, 'The design in this report', { size: 3.3, bold: true, fill: C.deep });
    });
    const lines = [
      ['GFA', (o) => `${area(o.D.gfa)}`], ['Net area', (o) => `${area(o.D.nia)}, ${efficiency(o.D)}`],
      ...(shown.every((o) => Number.isFinite(o.D.areas?.bua)) ? [['Total built-up area', (o) => area(o.D.areas.bua)], ['Sellable area with balconies', (o) => area(o.D.areas.sellable)]] : []),
      ...(shown.some((o) => o.D.gfaByUse?.retail) ? [['Shops, GFA', (o) => (o.D.gfaByUse?.retail ? area(o.D.gfaByUse.retail) : 'none')]] : []),
      ['Homes', (o) => n0(o.D.units)], ...(shown.some((o) => o.D.keys) ? [['Hotel keys', (o) => n0(o.D.keys)]] : []),
      ['Floor area ratio', (o) => n0(o.D.far, 2)], ['Site coverage', (o) => `${n0(o.D.coverage, 1)}%`],
      ['Height', (o) => `${n0(o.D.height, 1)} m, ${o.D.storeys} storeys`], ['Parking, planned / needed', (o) => `${n0(o.D.parking.provided)} / ${n0(o.D.parking.required)}`],
      ['Planning limits not met', (o) => (o.fails.length ? String(o.fails.length) : 'none')],
      // the same count as the checks page: target area, structure, homes and other design checks
      ['Other checks not met', (o) => { const k = (o.D.checks || []).filter((c) => c.status === 'fail').length - o.fails.length; return k > 0 ? String(k) : 'none'; }],
      ...(hideFinance ? [] : [
        ...(renting ? [
          ['Net yearly income, AED', (o) => (o.r.rent.net === null ? 'rent not set' : aed(o.r.rent.net))],
          ['Value at exit yield, AED', (o) => aed(o.r.revenue)], ['Total cost, AED', (o) => aed(o.r.totalCost)],
          ['Yield on cost', (o) => (o.r.status === 'ready' ? `${n0(o.r.yieldOnCostPct, 1)}%` : 'not set')],
        ] : [['Sales income, AED', (o) => aed(o.r.revenue)], ['Total cost, AED', (o) => aed(o.r.totalCost)]]),
        [renting ? 'Profit on value, AED' : 'Profit on income, AED', (o) => (o.r.status === 'ready' ? profitWords(o.r) : 'not set')],
        ['Land worth up to, AED', (o) => { const k = (o.blocking || o.fails).length; return `${o.r.status !== 'ready' ? 'not set' : o.r.reachable ? aed(o.r.residualLand) : 'below zero'}${k ? ` (checks not met: ${k})` : ''}`; }, true],
      ]),
    ];
    let y = top + ph + 20;
    const rh = Math.min(7, (h - 21 - y) / lines.length);
    for (const [label, get, strong] of lines) {
      s += T(m, y, label, { size: Math.min(3.5, (3.5 * (lab - 4)) / textWidth(label, 3.5, !!strong)),          // a long label never runs into the figures
        fill: strong ? C.ink : C.mute, bold: !!strong });
      shown.forEach((o, i) => { const v = get(o); s += T(cx(i), y, cut(v, 3.6, cw, true), { size: 3.6, bold: !!strong, fill: label.endsWith('not met') && v !== 'none' ? C.bad : C.ink }); });
      s += L(m, y + rh * 0.32, w - m, y + rh * 0.32); y += rh;
    }
    const better = !hideFinance && betterThan(all, chosen);
    if (better && y < h - 15) s += T(m, y + 0.6, cut(`${better.name} is worth more for the land: AED ${aed(better.r.residualLand)}${better.blocking.length ? `, but ${better.blocking.length} of its checks are not met` : ' and meets the limits'}.`, 3.3, W), { size: 3.3, fill: C.ink });
    pages.push(page(ctx, shown.length > 1 ? `The options compared${all.options.length > shown.length ? `: ${shown.length} of the ${all.options.length} designs` : ''}` : 'The scheme in figures', s));
  }

  // 3. The scheme
  {
    const pw = 150, top = 28, ph = h - 19 - top - 8;
    let s = sitePlan(project, D, m, top, pw, ph), kx = m;
    const uses = [...new Set(D.masses.map((k) => k.m.use))];
    for (const u of uses) { s += R(kx, top + ph + 3.4, 3.4, 3.4, USE_COL[u] || '#bbb') + T(kx + 5, top + ph + 6.3, useName(u), { size: 3.1 }); kx += 9 + textWidth(useName(u), 3.1); }
    s += L(kx + 1, top + ph + 5.2, kx + 8, top + ph + 5.2, C.bad, 0.4) + T(kx + 10, top + ph + 6.3, 'Setback line', { size: 3.1 });
    const x = m + pw + 12, cw = W - pw - 12;
    const a = table(x, top + 4, [cw * 0.52, cw * 0.48], [
      ['Plot area', `${area(D.plotArea)}`], ['Gross floor area (GFA)', `${area(D.gfa)}`], ['Net area', `${area(D.nia)}, ${efficiency(D)}`],
      ...(D.gfaByUse?.retail ? [['Shops, GFA', area(D.gfaByUse.retail)]] : []), ['Buildings', n0(buildingsOf(D.masses).length)], ['Open space at ground', `${area(D.plotArea - D.footprint)} (${n0(D.openSpace)}%)`],
      ['Parking planned / needed', `${n0(D.parking.provided)} / ${n0(D.parking.required)}`], ['Basement levels', Number.isFinite(D.parking.basements) ? n0(D.parking.basements) : 'does not fit'],
    ].map((cells) => ({ cells })), { size: 3.3, rh: 5.6 });
    s += a.svg;
    let y = a.y + 3.5;
    const mix = UNIT_TYPES.map((t) => [t.label, Number(D.mix?.[t.key]) || 0]).filter((t) => t[1]), most = Math.max(1, ...mix.map((t) => t[1]));
    if (mix.length) {
      s += T(x, y, 'Homes by type', { size: 4, bold: true, fill: C.deep }); y += 5.6;
      for (const [label, c] of mix) {
        const bw = (cw - 52) * (c / most);
        s += T(x, y, label, { size: 3.3 }) + R(x + 22, y - 2.9, bw, 3.7, USE_COL.residential) + T(x + 24.5 + bw, y, `${n0(c)}  (${n0((100 * c) / D.units)}%)`, { size: 3.3 });
        y += 5.2;
      }
      s += T(x, y + 0.5, `Average home ${area(D.masses.flatMap((k) => k.floorData || []).filter((f) => f.use === 'residential').reduce((t, f) => t + f.nia, 0) / D.units)} net`, { size: 3.1, fill: C.mute }); y += 7;
    }
    const park = parkingSum(project, D);
    if (park.rows.length) {
      s += T(x, y, 'Parking needed', { size: 4, bold: true, fill: C.deep }); y += 5.2;
      const rh = Math.min(4.8, (h - 27 - y) / (park.rows.length + 1)), t = table(x, y, [cw * 0.24, cw * 0.56, cw * 0.2], [...park.rows.map((q) => ({ cells: [q.label, `${inUnit(q.amount)}, ${q.rate}`, n0(q.bays, q.bays % 1 ? 1 : 0)] })), { cells: ['Total', 'rounded up', n0(park.required)], bold: true }], { size: 3, rh });
      s += t.svg; y = t.y;
      const own = park.rows.filter((q) => q.source === 'entered in the brief').map((q) => q.label);
      s += para(x, y, own.length === park.rows.length ? 'Rates as entered in the brief.' : `Rates are starting values of the app, not the authority's${own.length ? `, except ${listWords(own)}, entered in the brief` : ''}.`, cw, { size: 2.9, lh: 3.9, max: 2, fill: C.mute }).svg;
    }
    pages.push(page(ctx, `The scheme: ${cut(chosen.name, 7.4, 150, true)}`, s));
  }

  // Typical floor of the building with most homes
  {
    const x = D.masses.filter((k) => k.layout?.units?.length && k.m.use !== 'parking').sort((p, q) => q.units - p.units)[0];
    if (x) pages.push(page(ctx, `Typical floor: ${cut(x.m.name || 'Building', 7.4, 170, true)}`, floorPlan(project, D, x, m, 28, W, h - 19 - 28, typicalFloor(x))));
    // the shops on the ground, when that floor is not the one shown above
    const g = D.masses.filter((k) => k.m.base < 0.1 && k.floorData?.[0]?.use === 'retail').sort((p, q) => q.area - p.area)[0];
    if (g) pages.push(page(ctx, `Ground floor with shops: ${cut(g.m.name || 'Building', 7.4, 140, true)}`, floorPlan(project, D, g, m, 28, W, h - 19 - 28, 0)));
  }

  // 4. Money
  if (money) {
    const top = 30, lw = 112, x = m + lw + 14, rw = W - lw - 14, c = r.cost;
    const t = table(m, top, [lw * 0.62, lw * 0.38], [
      { cells: [renting ? 'Value at completion' : 'Sales income', aed(r.revenue)], bold: true },
      { cells: [r.landKnown ? 'Land, price you entered' : 'Land, at the highest price shown', aed(c.land)] }, { cells: ['Land transfer fee', aed(c.landFee)] },
      { cells: ['Construction', aed(c.construction)] }, { cells: ['Design, permits and other soft costs', aed(c.soft)] }, { cells: ['Contingency', aed(c.contingency)] },
      ...(renting ? [] : [{ cells: ['Sales and marketing', aed(c.selling)] }]), { cells: ['Interest', aed(c.interest)] },
      { cells: ['Total cost', aed(r.totalCost)], bold: true }, { cells: ['Profit', aed(r.profit)], bold: true },
    ], { head: ['', 'AED'], rh: 6.6 });
    let s = t.svg, y = t.y + 4;
    const facts = [...(renting ? [['Net yearly income', `AED ${aed(r.rent.net)}`], ['Yield on cost', `${n0(r.yieldOnCostPct, 1)}%`]] : []),
      [renting ? 'Profit on value' : 'Profit on income', `${n0(r.marginPct, 1)}%${!r.landKnown && r.reachable ? ' (the target)' : ''}`], ['Profit on cost', `${n0(r.profitOnCostPct, 1)}%`], ['Project return (IRR, before interest)', irrText(r)],
      [`Land value per ${unit()} of plot`, `AED ${n0(r.residualPerPlotM2 / per(), sqft ? 1 : 0)}`], [`Land value per ${unit()} of GFA`, `AED ${n0(r.residualPerGfaSqft * (sqft ? 1 : SQFT_PER_M2), sqft ? 1 : 0)}`]];
    const ft = table(m, y + 2, [lw * 0.62, lw * 0.38], facts.map((cells) => ({ cells })), { rh: 6.6 });
    s += ft.svg + T(m, ft.y + 3, 'If construction runs late', { size: 4.2, bold: true, fill: C.deep });
    s += table(m, ft.y + 9, [lw * 0.34, lw * 0.19, lw * 0.25, lw * 0.22], r.delays.map((k) => ({
      cells: [k.extra ? `${k.extra} months longer` : 'As planned', `${n0(k.marginPct, 1)}%`, irrText(k).replace(' a year', ''), k.reachable ? aed(k.residualLand) : 'below zero'],
    })), { head: ['Construction', 'Profit', 'IRR a year', 'Land, AED'], size: 3.3, rh: 5.8 }).svg;
    s += T(x, top, 'Cash position month by month', { size: 4.2, bold: true, fill: C.deep }) + cashChart(r, x, top + 4, rw, 52);
    y = top + 75;
    s += T(x, y, renting ? 'What if rents or costs move?' : 'What if prices or costs move?', { size: 4.2, bold: true, fill: C.deep });
    s += T(x, y + 5.4, `Highest land price for ${r.a.target_margin_pct}% profit, AED. Profit at the land price above in brackets.`, { size: 3.1, fill: C.mute });
    const g0 = 30, gw = (rw - g0) / COST_STEPS.length, gy = y + 12;
    COST_STEPS.forEach((q, j) => { s += T(x + g0 + gw * (j + 0.5), gy, q ? `Cost ${q > 0 ? '+' : ''}${q}%` : 'Cost as is', { size: 3.1, fill: C.mute, anchor: 'middle' }); });
    PRICE_STEPS.forEach((q, i) => {
      const ry = gy + 3 + i * 11;
      s += T(x, ry + 6.4, q ? `${term} ${q > 0 ? '+' : ''}${q}%` : `${term} as is`, { size: 3.1, fill: C.mute });
      COST_STEPS.forEach((_, j) => {
        const k = r.sensitivity[i][j], good = k.marginPct >= r.a.target_margin_pct - 1e-3, bad = k.marginPct < 0, bx = x + g0 + gw * j;
        s += R(bx + 0.5, ry + 0.5, gw - 1, 10, good ? '#dcefe4' : bad ? '#f6dfdc' : '#f8efdc', q === 0 && COST_STEPS[j] === 0 ? `stroke="${C.ink}" stroke-width="0.4"` : '')
          + T(bx + gw / 2, ry + 5, k.residualLand > 0 ? aed(k.residualLand) : 'none', { size: 3.4, bold: true, anchor: 'middle' }) + T(bx + gw / 2, ry + 8.9, `(${n0(k.marginPct, 0)}%)`, { size: 2.9, anchor: 'middle', fill: C.mute });
      });
    });
    pages.push(page(ctx, 'Does it pay?', s));
  }

  // Payment plan, timing and partners, when the user set any of them
  if (money && r.a.deal?.on) {
    const deal = r.a.deal, gap = 12, cw = (W - gap) / 2, x = m + cw + gap, top = 30;
    let s = T(m, top, 'When money moves', { size: 4.2, bold: true, fill: C.deep }), y = top + 6.5;
    const item = (t) => { const q = para(m, y, t, cw, { size: 3.1, lh: 4.3 }); s += q.svg; y = q.y + 1.4; };
    for (const t of dealInWords(r)) item(t);
    s += T(x, top, 'Who puts in what and gets what', { size: 4.2, bold: true, fill: C.deep });
    const names = { developer: 'Developer', owner: 'Land owner', lender: 'Lender' };
    const t = table(x, top + 7, [cw * 0.24, cw * 0.28, cw * 0.22, cw * 0.26], r.parties.list.map((q) => ({ cells: [names[q.key], aed(q.putIn), aed(q.profit), irrText(q).replace(' a year', '')] })), { head: ['', 'Most money in, AED', 'Profit, AED', 'Return a year'], size: 3.3, rh: 5.8 });
    s += t.svg;
    let ry = t.y + 1;
    for (const q of [...partyRules(r), ...(r.severalRates ? [SEVERAL_RATES] : [])]) { const k = para(x, ry, q, cw, { size: 3.1, lh: 4.3 }); s += k.svg; ry = k.y + 1.2; }
    y = Math.max(y, ry) + 5;
    // the months added up by year; what does not fit is added into the last row
    const years = Math.max(1, Math.ceil(r.durationMonths / 12)), shownYears = Math.max(1, Math.min(years, Math.floor((h - 24 - y - 14) / 5.2)));
    const lines = [['Income', 'revenue'], ['Land and fee', 'land'], ['Construction', 'build'], ['Soft costs', 'soft'], ['Sales and marketing', 'selling'], ...(deal.partner?.mode === 'income' ? [['Paid to land owner', 'ownerIncome']] : []), ['Interest', 'interest']];
    const sums = Array.from({ length: shownYears }, () => ({}));
    for (const q of r.months) { const b = sums[Math.min(shownYears, Math.max(1, Math.ceil(q.m / 12))) - 1]; for (const [, k] of lines) b[k] = (b[k] || 0) + (k === 'land' ? q.land - q.inKind : q[k]); b.balance = q.balance; }
    const c0 = 34, cx = (W - c0) / (lines.length + 1), cell = (v) => (Math.round(v) ? aed(v) : '0');
    s += T(m, y, 'Cash by year, AED', { size: 4.2, bold: true, fill: C.deep });
    s += table(m, y + 6.5, [c0, ...Array(lines.length + 1).fill(cx)], [
      ...sums.map((b, i) => ({ cells: [`Months ${i ? i * 12 + 1 : 0} to ${i === shownYears - 1 ? r.durationMonths : (i + 1) * 12}`, ...lines.map(([, k]) => cell(b[k] || 0)), cell(b.balance)] })),
      { cells: ['Total', ...lines.map(([, k]) => cell(sums.reduce((v, b) => v + (b[k] || 0), 0))), ''], bold: true }], { head: ['', ...lines.map((q) => q[0]), 'Cash at the end'], size: 3.1, rh: 5.2 }).svg;
    pages.push(page(ctx, 'Payment plan, timing and partners', s));
  }

  // 5. Checks and assumptions
  {
    const top = 30, lw = 128, x = m + lw + 12, rw = W - lw - 12, checks = (D.checks || []).filter((c) => c.status !== 'na');
    const fails = checks.filter((c) => c.status === 'fail'), key = checks.filter((c) => c.status === 'ok' && ['Planning', 'Site', 'Parking'].includes(c.group)), others = checks.filter((c) => c.status === 'ok').length - key.length;
    let y = top, s = T(m, y, 'Checks run on this scheme', { size: 4.2, bold: true, fill: C.deep }); y += 7;
    const list = [...fails, ...key], keep = checks.some((c) => c.status === 'unverified' || c.status === 'stale') ? 40 : 0;
    let used = 0;
    for (const c of list) {
      const f = c.status === 'fail', cells = [[c.where && D.masses.length > 1 ? `${c.rule}: ${c.where}` : c.rule, 16, 40], [inUnit(c.limit), 58, 34], [inUnit(c.value), 94, 34]].map(([t, dx, cw]) => [wrap(t, 3.2, cw).slice(0, 3), dx]);
      const lines = Math.max(1, ...cells.map((k) => k[0].length)), rh = 2.6 + lines * 3.9;
      if (y + rh > h - 22 - keep) break;
      s += T(m, y, f ? 'Not met' : 'Met', { size: 3.2, bold: true, fill: f ? C.bad : C.ok });
      cells.forEach(([ls, dx], i) => ls.forEach((l, j) => { s += T(m + dx, y + j * 3.9, l, { size: 3.2, fill: i === 1 ? C.mute : C.ink }); }));
      y += rh; s += L(m, y - 4.7 + 0.4, m + lw, y - 4.7 + 0.4); used += 1;
    }
    const rest = list.length - used, restFail = Math.max(0, fails.length - used);
    if (rest + others > 0) s += T(m, y + 1, `${restFail ? `${restFail} more not met. ` : ''}${n0(rest - restFail + others)} more checks met.`, { size: 3.2, fill: C.mute });
    // what nobody has confirmed is said on the same page: a client must not take silence for a pass
    const open = checks.filter((c) => c.status === 'unverified' || c.status === 'stale');
    if (open.length) {
      y += 7; s += T(m, y, 'Not verified in this study', { size: 3.6, bold: true, fill: C.bad }); y += 5;
      const q = para(m, y, `${open.map((c) => `${c.rule}${/^(not checked|doors are|top floor|counted in)/.test(String(c.value)) ? '' : ` (${inUnit(String(c.value))})`}`).join('; ')}.`, lw, { size: 3.2, lh: 4.3, max: 7 }); s += q.svg; y = q.y;
    }
    y = top; s += T(x, y, 'What this study assumes', { size: 4.2, bold: true, fill: C.deep }); y += 7;
    const f = project.feasibility || {}, item = (t, o = {}) => { const q = para(x, y, t, rw, { size: 3.2, lh: 4.5, ...o }); s += q.svg; y = q.y + 1.9; };
    const lim = limitsInWords(project), stops = limitedBy(project, D);
    if (lim.entered.length) item(`Planning limits entered for this plot: ${lim.entered.join(', ')}. Confirm them against the plot's affection plan.`);
    if (lim.assumed.length) item(`Assumed, not confirmed: ${lim.assumed.join(', ')}. These are starting values of the app. Nobody entered them for this plot.`, { bold: true, fill: C.bad });
    if (stops) item(stops.text);
    const off = sizesOffText(project, D, undefined, (k) => UNIT_TYPES.find((t) => t.key === k)?.label || k, area); if (off) item(off);
    item(`Checked against: ${RULE_PRESETS[project.rules?.preset]?.label || 'custom rule values'}. A concept screening, not a code review.${project.rules?.preset === 'ibc' ? ' Construction type and the allowable height and area of IBC chapter 5 are not checked.' : ''}`);
    const base = inUnit(basementText(project, D, undefined, { money })); if (base) item(base);
    if (project.compliance?.reference) item(`Authority reference: ${project.compliance.reference}.`);
    if (money) {
      const rates = homeRates(project) ? 'by home type, as entered' : `AED ${n0(Number(f.sale_price) / per())} per ${unit()} of net area`;
      const income = renting ? `Yearly rent AED ${n0(r.rent.rent_aed_m2 / per())} per ${unit()} of net area` : `Sale price ${rates}`;
      if (shopFacts(project, D)) item(renting ? 'One rent is used for homes and shops alike.' : inUnit(shopPriceText(project, D)));
      item(`${income}. Construction AED ${n0(Number(f.build_cost) / per())} per ${unit()} gross above ground and AED ${n0(Number(f.basement_cost) / per())} per ${unit()} in basements. Soft costs ${n0(Number(f.soft_pct), 1)}%, contingency ${n0(Number(f.contingency_pct), 1)}%.`);
      if (r.startingRates.length) { const q = para(x, y, `The ${listWords(r.startingRates)} ${r.startingRates.length > 1 ? 'are starting values of the program' : "is the program's starting value"}, not market data. Replace before relying on the money figures.`, rw, { size: 3.2, lh: 4.5, bold: true, fill: C.bad }); s += q.svg; y = q.y + 1.9; }
      const say = (v, [k, label, unit]) => `${label} ${n0(v[k], v[k] % 1 ? 2 : 0)}${unit.startsWith('%') ? unit : ` ${unit}`}`;
      item(APPRAISAL_FIELDS.filter(([k]) => !renting || (k !== 'selling_pct' && k !== 'during_pct')).filter(([k]) => k !== 'during_pct' || !r.a.deal?.plan).map((q) => say(r.a, q)).join('. ') + '.');
      if (renting) {
        item(RENT_FIELDS.slice(1).map((q) => say(r.rent, q)).join('. ') + '.');
        item('Net yearly income is rent x net area, less vacancy, then less running costs. Value is that income divided by the exit yield. Yield on cost is that income divided by total cost.');
        item('The building is valued at completion as fully let; rent starts after construction. No letting period, sale costs or rent lost by late completion are counted.');
      } else if (r.a.deal?.plan || r.a.deal?.launches) {
        item('Buyers pay by the payment plan and sales launches on the page before.');
      } else if (r.a.sold_pct < 100) {
        item(`${n0(r.a.sold_pct)}% of sales income is sold by handover: buyers' payments during construction are spread evenly and the rest of that share arrives at handover. The unsold ${n0(100 - r.a.sold_pct)}% arrives ${r.a.sell_months ? `evenly over ${n0(r.a.sell_months)} months after handover` : 'at handover'}.`);
      } else item('Buyers\' payments during construction are spread evenly and the rest arrives at handover. All homes are assumed sold by handover.');
      const up = !renting && premiumInputs(project);
      if (up) item(`Prices of homes: ${[...(up.floor ? [`${up.floor > 0 ? '+' : ''}${n0(up.floor, 2)}% for each floor above the ground`] : []), ...up.views.map((v) => `${v.pct > 0 ? '+' : ''}${n0(v.pct, 1)}% with ${VIEW_KINDS.find((k) => k[0] === v.kind)[1].toLowerCase()} from ${n0(v.min)}%`)].join(', ')}.${viewsMissing(project, D) ? ' The views are not worked out for this design, so view prices are not counted.' : ''}`);
      for (const t of unusedNotes(r.a.deal)) item(t, { bold: true, fill: C.bad });
      item(r.disclaimer);
    } else if (hideFinance) item('Money figures are left out of this copy.');
    else item(`Money figures are left out because these are not set: ${r.missing.join(', ')}.`);
    item('Checks are automatic concept checks, not an approval. A licensed consultant must confirm the design with the authority.');
    pages.push(page(ctx, 'Checks and assumptions', s));
  }
  return { pages, chosenId: chosen.id, chosenName: chosen.name, shownIds: shown.map((o) => o.id), shownNames: shown.map((o) => o.name), bestMeetsLimits: all.bestMeetsLimits, noteExcludes: INVESTMENT_DISCLAIMER };
}

async function rasterise(svg, px = 2600) {
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('A report page could not be drawn.')); img.src = url; });
    const cv = document.createElement('canvas'); cv.width = px; cv.height = Math.round((px * PAGE.h) / PAGE.w);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', 0.92);
  } finally { URL.revokeObjectURL(url); }
}

export async function exportReportPDF(pages, title = 'Feasibility study') {
  const { jsPDF, svg2pdf } = await ensurePdfLibs();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [PAGE.w, PAGE.h], compress: true });
  doc.setProperties({ title });
  for (let i = 0; i < pages.length; i++) {
    if (i) doc.addPage([PAGE.w, PAGE.h], 'landscape');
    if (needsPicture(pages[i])) { doc.addImage(await rasterise(pages[i]), 'JPEG', 0, 0, PAGE.w, PAGE.h); continue; }
    const el = new DOMParser().parseFromString(pages[i], 'image/svg+xml').documentElement, at = { x: 0, y: 0, width: PAGE.w, height: PAGE.h };
    if (typeof svg2pdf === 'function') await svg2pdf(el, doc, at); else await doc.svg(el, at);
  }
  return new Uint8Array(doc.output('arraybuffer'));
}
