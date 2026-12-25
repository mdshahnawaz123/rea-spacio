// T-066: Street cross-section geometry & SVG, street plan sheet builder, and shared zero point
// for IFC4 (IFCMAPCONVERSION), DXF, and Rhino exports.
import * as P from './poly.js';
import { BANDS, streetShape, alongLine, streetWidth, usable } from './streets.js';
import { bodyHeight } from './parametric.js';
import { contours } from './terrain.js';
import { H } from './util.js';
import { PLANTS } from './plants-uae.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

/** True if project.site.zeroPoint is active. */
export function hasZeroPoint(zp) {
  return Boolean(zp && typeof zp === 'object' && fin(zp.x) && fin(zp.y));
}

/** Validate and normalize a zero point object. Returns null when empty. */
export function normalizeZeroPoint(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.x === '' || raw.x == null || raw.y === '' || raw.y == null) return null;
  const x = Number(raw.x), y = Number(raw.y);
  if (!fin(x) || !fin(y)) throw new Error('Zero point X and Y must be valid numbers.');
  const opt = (v) => (v === '' || v == null ? 0 : Number(v));
  const easting = opt(raw.easting), northing = opt(raw.northing), height = opt(raw.height);
  if (!fin(easting) || !fin(northing) || !fin(height)) throw new Error('Easting, northing and height must be valid numbers.');
  return {
    x: Math.round(x * 1000) / 1000,
    y: Math.round(y * 1000) / 1000,
    easting: Math.round(easting * 1000) / 1000,
    northing: Math.round(northing * 1000) / 1000,
    height: Math.round(height * 1000) / 1000,
    label: String(raw.label || '').trim().slice(0, 80),
  };
}

/** Translation vector (dx, dy, dz) mapping local platform coords -> shared zero-point coords. */
export function zeroOffset(zp) {
  if (!hasZeroPoint(zp)) return { dx: 0, dy: 0, dz: 0 };
  return {
    dx: (fin(zp.easting) ? zp.easting : 0) - zp.x,
    dy: (fin(zp.northing) ? zp.northing : 0) - zp.y,
    dz: fin(zp.height) ? zp.height : 0,
  };
}

/** Crown width (m) of a street tree species, as in the planting list; the same limit as in streets.js. */
export const streetCrown = (id) => Math.min(PLANTS.find((p) => p.id === id)?.canopy_m || 6, 7);

/** Default kerb height (mm) for a band when not explicitly typed by the user. */
export function defaultKerbMm(streetType, bandKind) {
  if (streetType === 'shared' || bandKind === 'shared') return { mm: 0, assumed: false };
  if (bandKind === 'walk' || bandKind === 'plant') return { mm: 150, assumed: true };
  return { mm: 0, assumed: true };
}

/** Ray-segment intersection in 2D: ray p + t*dir (t >= 0) vs segment a-b. Returns t or null. */
function raySegHit(p, dir, a, b) {
  const rx = dir[0], ry = dir[1];
  const sx = b[0] - a[0], sy = b[1] - a[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const qpx = a[0] - p[0], qpy = a[1] - p[1];
  const t = (qpx * sy - qpy * sx) / den;
  const u = (qpx * ry - qpy * rx) / den;
  if (t >= 0 && u >= -1e-6 && u <= 1 + 1e-6) return t;
  return null;
}

/** Find nearest building hit along ray p + t*dir starting outside halfWidth up to maxDist. */
function findSideBuilding(p, dir, halfW, masses, maxDist = 45) {
  let best = null;
  for (const x of masses || []) {
    const m = x.m || x;
    if (!m?.shapes?.length) continue;
    const h = bodyHeight(m);
    const base = fin(m.base) ? m.base : 0;
    const hits = [];
    for (const s of m.shapes) {
      const ring = s.outer || [];
      for (let i = 0; i < ring.length; i++) {
        const t = raySegHit(p, dir, ring[i], ring[(i + 1) % ring.length]);
        if (t != null && t >= halfW - 0.5 && t <= halfW + maxDist) hits.push(t);
      }
    }
    if (!hits.length) continue;
    hits.sort((a, b) => a - b);
    const tNear = hits[0];
    const tFar = hits.length > 1 ? hits[hits.length - 1] : tNear + 12;
    if (!best || tNear < best.tNear) {
      best = {
        name: m.name || m.id || 'Building',
        tNear,
        distFromEdge: Math.max(0, tNear - halfW),
        depth: Math.max(4, Math.min(25, tFar - tNear)),
        height: h,
        base,
      };
    }
  }
  return best;
}

/**
 * Build cross-section data for a street at `cutDist` metres along its centreline.
 * Sum of returned strip widths equals exact `streetWidth(street)`.
 */
export function buildStreetSection(street, cutDist, masses = [], canopyOf = streetCrown) {
  const G = streetShape(street);
  const d = Math.max(0, Math.min(G.length, fin(cutDist) ? cutDist : G.length / 2));
  const at = alongLine(G.line, d);
  const halfW = G.width / 2;
  const strips = G.bands.map((b) => {
    const def = defaultKerbMm(street.type, b.kind);
    const hasCustom = fin(b.kerbMm) && b.kerbMm >= 0 && b.kerbMm <= 300;
    const kerbMm = hasCustom ? b.kerbMm : def.mm;
    const kerbAssumed = !hasCustom && def.assumed;
    const tree = b.kind === 'plant' && b.every
      ? { crownWidth: canopyOf(b.species), species: b.species || 'ghaf', mid: (b.from + b.to) / 2 }
      : null;
    return {
      i: b.i,
      kind: b.kind,
      w: b.w,
      from: b.from,
      to: b.to,
      kerbMm,
      kerbAssumed,
      css: BANDS[b.kind]?.css || '#cbd5e1',
      tree,
    };
  });
  const leftBuilding = findSideBuilding(at.p, [-at.n[0], -at.n[1]], halfW, masses);
  const rightBuilding = findSideBuilding(at.p, [at.n[0], at.n[1]], halfW, masses);
  return {
    streetId: street.id,
    streetName: street.name || street.type || 'Street',
    streetType: street.type,
    cutDist: d,
    length: G.length,
    totalWidth: streetWidth(street),
    cutPoint: at.p,
    normal: at.n,
    strips,
    leftBuilding,
    rightBuilding,
  };
}

/**
 * Render a to-scale SVG cross-section of a street (1 unit = 1 mm on paper at `scale`, e.g. 1:100 -> 10 px/m).
 */
export function streetSectionSVG(sec, { pxPerM = 14 } = {}) {
  const padL = sec.leftBuilding ? (sec.leftBuilding.distFromEdge + Math.min(8, sec.leftBuilding.depth)) : 3;
  const padR = sec.rightBuilding ? (sec.rightBuilding.distFromEdge + Math.min(8, sec.rightBuilding.depth)) : 3;
  const spanM = sec.totalWidth + padL + padR;
  const maxH = Math.max(8, sec.leftBuilding ? sec.leftBuilding.base + sec.leftBuilding.height : 0, sec.rightBuilding ? sec.rightBuilding.base + sec.rightBuilding.height : 0);
  const margin = 22;
  const W = Math.max(320, Math.round(spanM * pxPerM + margin * 2));
  const Hh = Math.max(150, Math.round(maxH * pxPerM + 62));
  const groundY = Hh - 42;
  const xOf = (m) => margin + (padL + sec.totalWidth / 2 + m) * pxPerM;
  const yOf = (z) => groundY - z * pxPerM;

  const stripSvg = sec.strips.map((s) => {
    const x0 = xOf(s.from), x1 = xOf(s.to), wPx = x1 - x0;
    const kerbM = s.kerbMm / 1000;
    const yTop = yOf(kerbM);
    const hPx = Math.max(3, groundY - yTop + 4);
    const treeSvg = s.tree ? (() => {
      const tx = xOf(s.tree.mid);
      const r = (s.tree.crownWidth / 2) * pxPerM;
      const trunkH = 2.6 * pxPerM;
      return `<line x1="${tx.toFixed(1)}" y1="${yTop.toFixed(1)}" x2="${tx.toFixed(1)}" y2="${(yTop - trunkH).toFixed(1)}" stroke="#6b4f35" stroke-width="2"/>
        <circle cx="${tx.toFixed(1)}" cy="${(yTop - trunkH - r * 0.75).toFixed(1)}" r="${r.toFixed(1)}" fill="#84a970" fill-opacity="0.72" stroke="#4d7c43" stroke-width="1"/>`;
    })() : '';
    return `<rect x="${x0.toFixed(1)}" y="${yTop.toFixed(1)}" width="${wPx.toFixed(1)}" height="${hPx.toFixed(1)}" fill="${H(s.css)}" stroke="#475569" stroke-width="0.6"/>
      ${treeSvg}
      <line x1="${x0.toFixed(1)}" y1="${groundY + 12}" x2="${x1.toFixed(1)}" y2="${groundY + 12}" stroke="#334155" stroke-width="0.8"/>
      <line x1="${x0.toFixed(1)}" y1="${groundY + 8}" x2="${x0.toFixed(1)}" y2="${groundY + 16}" stroke="#334155" stroke-width="0.8"/>
      <line x1="${x1.toFixed(1)}" y1="${groundY + 8}" x2="${x1.toFixed(1)}" y2="${groundY + 16}" stroke="#334155" stroke-width="0.8"/>
      <text x="${((x0 + x1) / 2).toFixed(1)}" y="${groundY + 23}" text-anchor="middle" font-size="8.5" fill="#0f172a">${s.w.toFixed(1)}m</text>
      <text x="${((x0 + x1) / 2).toFixed(1)}" y="${groundY + 33}" text-anchor="middle" font-size="7.5" fill="#64748b">${H(s.kind)}</text>`;
  }).join('');

  const bldgSvg = (b, side) => {
    if (!b) return '';
    const dShow = Math.min(8, b.depth);
    const m0 = side === 'left' ? -(sec.totalWidth / 2 + b.distFromEdge + dShow) : (sec.totalWidth / 2 + b.distFromEdge);
    const x0 = xOf(m0), wPx = dShow * pxPerM;
    const yTop = yOf(b.base + b.height), hPx = b.height * pxPerM;
    return `<rect x="${x0.toFixed(1)}" y="${yTop.toFixed(1)}" width="${wPx.toFixed(1)}" height="${hPx.toFixed(1)}" fill="#e2e8f0" stroke="#334155" stroke-width="1"/>
      <text x="${(x0 + wPx / 2).toFixed(1)}" y="${(yTop - 4).toFixed(1)}" text-anchor="middle" font-size="8.5" fill="#0f172a">${b.height.toFixed(1)} m</text>`;
  };

  return `<svg viewBox="0 0 ${W} ${Hh}" data-total-width="${sec.totalWidth.toFixed(2)}" data-px-per-m="${pxPerM}" style="width:100%;height:auto;display:block;background:#fff;border:1px solid #e2e8f0;border-radius:6px">
    <line x1="${margin}" y1="${groundY + 4}" x2="${W - margin}" y2="${groundY + 4}" stroke="#94a3b8" stroke-dasharray="3,2"/>
    ${bldgSvg(sec.leftBuilding, 'left')}
    ${bldgSvg(sec.rightBuilding, 'right')}
    ${stripSvg}
    <text x="${W / 2}" y="13" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0f172a">${H(sec.streetName)} — ${sec.totalWidth.toFixed(1)} m total (cut @ ${sec.cutDist.toFixed(1)} m)</text>
  </svg>`;
}

/** Build a street plan sheet descriptor for drawings.js (returns null if no streets exist). */
export function buildStreetPlanView(project, D, alt) {
  const list = usable(alt);
  if (!list.length) return null;
  const streets = list.map((s) => {
    const G = streetShape(s);
    return { id: s.id, name: s.name || s.type, type: s.type, width: G.width, length: G.length, bands: G.bands };
  });
  // real height lines, cut out of the terrain at whole levels and kept inside the plot's surroundings
  const T = project?.site?.terrain, lines = [];
  if (T?.z?.length && D?.plot?.length) {
    const bb = P.bbox(P.regionPts(D.plot)), pad = 10;
    const inside = (p) => p[0] >= bb.x0 - pad && p[0] <= bb.x1 + pad && p[1] >= bb.y0 - pad && p[1] <= bb.y1 + pad;
    let lo = Infinity, hi = -Infinity;
    for (const z of T.z) { if (z < lo) lo = z; if (z > hi) hi = z; }
    for (const c of contours(T, hi - lo > 40 ? 5 : hi - lo > 10 ? 1 : 0.5)) {
      const segs = c.segs.filter(([a, b]) => inside(a) && inside(b));
      if (segs.length) lines.push({ level: c.level, major: c.major, segs });
    }
  }
  return { streets, contours: lines, hasTerrain: lines.length > 0 };
}
