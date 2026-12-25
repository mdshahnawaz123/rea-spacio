// T-062: Noise source attribution ("ask a point"), user-placed point & line sources,
// user-drawn noise walls (Maekawa screening), and before-vs-after facade comparison.
// Formulas are explicit and named; no built-in source levels or invented limits.

export const NOISE_FORMULAS = Object.freeze({
  road: 'UK CRTN L10,18h − 10·log10(d/13.5) + angle & soft-ground terms, LAeq ≈ L10 − 2 dB',
  point: 'Hemispherical spreading: Lp = Lw − 20·log10(d) − 8 dB (falls 6.0 dB per doubling)',
  line: 'Cylindrical line source: Lp = L25 − 10·log10(d/25) + 10·log10(Δθ/π) dB',
  barrier: 'Maekawa barrier screening: ΔL = min(20, 10·log10(3 + 20·N)), N = 2·δ / 0.686 m',
});

export const NOISE_LIMITS = Object.freeze({
  maxSources: 40,
  maxWalls: 40,
});

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const uid = (p) => p + '_' + Math.random().toString(36).slice(2, 9);

/** Exact Maekawa barrier attenuation (dB >= 0) for a ray from src3 to rec3 over a vertical barrier segment. */
export function wallAttenuationDb(src3, rec3, walls) {
  if (!walls?.length) return 0;
  const sx = src3[0], sz = src3[1], sy = -src3[2];
  const rx = rec3[0], rz = rec3[1], ry = -rec3[2];
  const c = Math.hypot(rx - sx, rz - sz, ry - sy);
  if (c < 0.5) return 0;

  let maxAtten = 0;
  for (const w of walls) {
    if (!w?.pts || w.pts.length < 2 || !(w.height > 0)) continue;
    for (let i = 0; i < w.pts.length - 1; i++) {
      const a = w.pts[i], b = w.pts[i + 1];
      const hit = segIntersectParam([sx, sy], [rx, ry], a, b);
      if (!hit) continue;
      const hx = hit.x, hy = hit.y;
      const lineZ = sz + (rz - sz) * hit.t;
      const wallTop = w.height;
      if (wallTop <= lineZ) continue; // direct line of sight clears wall top
      const d1 = Math.hypot(hx - sx, wallTop - sz, hy - sy);
      const d2 = Math.hypot(rx - hx, rz - wallTop, ry - hy);
      const delta = Math.max(0, d1 + d2 - c);
      const N = (2 * delta) / 0.686;
      const atten = Math.min(20, 10 * Math.log10(3 + 20 * N));
      if (atten > maxAtten) maxAtten = atten;
    }
  }
  return maxAtten;
}

function segIntersectParam(p1, p2, p3, p4) {
  const x1 = p1[0], y1 = p1[1], x2 = p2[0], y2 = p2[1];
  const x3 = p3[0], y3 = p3[1], x4 = p4[0], y4 = p4[1];
  const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(den) < 1e-9) return null;
  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den;
  const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / den;
  if (t > 1e-4 && t < 1 - 1e-4 && u >= -1e-4 && u <= 1 + 1e-4) {
    return { t, u, x: x1 + t * (x2 - x1), y: y1 + t * (y2 - y1) };
  }
  return null;
}

/** Combine dB values by acoustic energy: 10*log10(sum(10^(L/10))). */
export function energySumDb(levels) {
  let e = 0;
  for (const L of levels) {
    if (Number.isFinite(L) && L > -100) e += Math.pow(10, L / 10);
  }
  return e > 0 ? 10 * Math.log10(e) : 0;
}

/**
 * Evaluate a single point source (Lw sound power level in dB(A)) at receiver rec3 = [x, y_up, -y_plan].
 * On open ground with no screening: Lp = Lw - 20*log10(d) - 8 (falls exact 6.0 dB per doubling of distance).
 */
export function pointSourceDb(src, rec3, walls = [], bvhAttenFn = null) {
  if (!src || !fin(src.levelDb) || !src.pts?.[0]) return -Infinity;
  const sx = src.pts[0][0], sy = src.pts[0][1], sz = fin(src.height) ? src.height : 1.5;
  const src3 = [sx, sz, -sy];
  const d = Math.max(0.5, Math.hypot(src3[0] - rec3[0], src3[1] - rec3[1], src3[2] - rec3[2]));
  let L = src.levelDb - 20 * Math.log10(d) - 8;
  const wAtt = wallAttenuationDb(src3, rec3, walls);
  const bAtt = bvhAttenFn ? bvhAttenFn(src3, rec3) : 0;
  L -= Math.max(wAtt, bAtt);
  return L;
}

/**
 * Evaluate a user line source (levelDb at 25 m) at receiver rec3 = [x, y_up, -y_plan].
 */
export function lineSourceDb(src, rec3, walls = [], bvhAttenFn = null) {
  if (!src || !fin(src.levelDb) || !src.pts || src.pts.length < 2) return { db: -Infinity, hottestPt: null };
  const rx = rec3[0], rh = rec3[1], ry = -rec3[2];
  const sz = fin(src.height) ? src.height : 0.8;
  let e = 0, bestE = -1, hottestPt = null;
  for (let i = 0; i < src.pts.length - 1; i++) {
    const a = src.pts[i], b = src.pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(len / 10));
    for (let k = 0; k < n; k++) {
      const p0 = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n];
      const p1 = [a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n];
      const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2;
      const a0 = Math.atan2(p0[1] - ry, p0[0] - rx), a1 = Math.atan2(p1[1] - ry, p1[0] - rx);
      let dA = Math.abs(a1 - a0); if (dA > Math.PI) dA = 2 * Math.PI - dA;
      if (dA < 1e-4) continue;
      const d = Math.max(1.0, Math.hypot(mx - rx, my - ry, sz - rh));
      const src3 = [mx, sz, -my];
      let L = src.levelDb - 10 * Math.log10(d / 25) + 10 * Math.log10(dA / Math.PI);
      const wAtt = wallAttenuationDb(src3, rec3, walls);
      const bAtt = bvhAttenFn ? bvhAttenFn(src3, rec3) : 0;
      L -= Math.max(wAtt, bAtt);
      const ek = Math.pow(10, L / 10);
      e += ek;
      if (ek > bestE) { bestE = ek; hottestPt = src3; }
    }
  }
  return { db: e > 0 ? 10 * Math.log10(e) : -Infinity, hottestPt };
}

/** Create a validated noise source (point or line) with id for merge.js. */
export function makeNoiseSource({ kind, name = '', levelDb, pts, height }) {
  if (kind !== 'point' && kind !== 'line') throw new Error('Source kind must be point or line.');
  const L = Number(levelDb);
  if (!fin(L) || L < 20 || L > 160) throw new Error('Enter a sound level between 20 and 160 dB(A).');
  if (!Array.isArray(pts) || (kind === 'point' ? pts.length < 1 : pts.length < 2)) {
    throw new Error(kind === 'point' ? 'Point source needs a position.' : 'Line source needs at least 2 points.');
  }
  return {
    id: uid('ns'),
    kind,
    name: String(name || (kind === 'point' ? 'Point source' : 'Line source')).slice(0, 80),
    levelDb: Math.round(L * 10) / 10,
    pts: pts.map((p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]),
    height: fin(Number(height)) ? Math.max(0, Math.min(100, Number(height))) : (kind === 'point' ? 1.5 : 0.8),
  };
}

/** Create a validated noise wall with id for merge.js. */
export function makeNoiseWall({ name = '', pts, height }) {
  const h = Number(height);
  if (!fin(h) || h < 0.5 || h > 20) throw new Error('Noise wall height must be 0.5 to 20 m.');
  if (!Array.isArray(pts) || pts.length < 2) throw new Error('Noise wall needs at least 2 points.');
  return {
    id: uid('nw'),
    name: String(name || 'Noise wall').slice(0, 80),
    pts: pts.map((p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]),
    height: Math.round(h * 100) / 100,
  };
}

/**
 * Compare a "before" and "after" noise unit list against a user-typed limitDb.
 * Facade status: better (diff < -1 dB), same (|diff| <= 1 dB), worse (diff > 1 dB).
 */
export function compareNoiseRuns(beforeUnits, afterUnits, limitDb = null) {
  const bMap = new Map((beforeUnits || []).map((u) => [`${u.mass}|${u.floor}|${u.unit}`, u.level]));
  let better = 0, same = 0, worse = 0, added = 0, maxDelta = 0, minDelta = 0;
  const rows = [];
  for (const u of afterUnits || []) {
    const key = `${u.mass}|${u.floor}|${u.unit}`;
    const bVal = bMap.get(key);
    const aVal = u.level;
    if (!fin(bVal)) {                                  // a home that was not there before: nothing to compare it with
      added++; rows.push({ key, mass: u.mass, floor: u.floor, unit: u.unit, beforeDb: null, afterDb: aVal, diff: null, status: 'new' });
      continue;
    }
    const diff = fin(aVal) ? aVal - bVal : 0;
    const status = diff < -1.0 ? 'better' : diff > 1.0 ? 'worse' : 'same';
    if (status === 'better') better++;
    else if (status === 'worse') worse++;
    else same++;
    if (diff > maxDelta) maxDelta = diff;
    if (diff < minDelta) minDelta = diff;
    rows.push({ key, mass: u.mass, floor: u.floor, unit: u.unit, beforeDb: bVal ?? null, afterDb: aVal, diff, status });
  }
  const lim = fin(Number(limitDb)) && limitDb !== '' && limitDb !== null ? Number(limitDb) : null;
  const beforeAbove = lim != null ? (beforeUnits || []).filter((u) => u.level > lim).length : null;
  const afterAbove = lim != null ? (afterUnits || []).filter((u) => u.level > lim).length : null;
  return { better, same, worse, added, maxDelta, minDelta, total: rows.length, limitDb: lim, beforeAbove, afterAbove, rows };
}
