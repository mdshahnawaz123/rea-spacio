// The entrance door of each home, for the model exports: on the wall between the home and its corridor or core,
// near the door point the layout used for walking distances. A home the layout marks as having no door onto the
// corridor gets none.
import * as P from './poly.js';

export const HOME_DOOR = Object.freeze({ width: 0.9, height: 2.1, leaf: 0.05 });
const STEP = 0.05, PROBE = 0.45;

// Stretches of the home's outline that face the corridor (or, failing that, a core).
function frontage(unit, access) {
  const out = [];
  for (const s of unit.shape || []) for (const ring of [s.outer, ...(s.holes || [])]) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < HOME_DOOR.width) continue;
    const d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], n = [-d[1], d[0]], count = Math.max(1, Math.round(len / STEP));
    const at = (t) => [a[0] + d[0] * t, a[1] + d[1] * t];
    const faces = (t) => { const p = at(t); return [1, -1].some((k) => { const q = [p[0] + n[0] * PROBE * k, p[1] + n[1] * PROBE * k]; return !P.inShape(q, s) && access.some((c) => P.inShape(q, c)); }); };
    let from = null;
    for (let j = 0; j <= count; j++) {
      const t = Math.min(len, (j + 0.5) * (len / count)), hit = j < count && faces(t);
      if (hit && from === null) from = j * (len / count);
      if (!hit && from !== null) { const to = j * (len / count); if (to - from >= HOME_DOOR.width - 0.01) out.push({ at, d, from, to }); from = null; }
    }
  }
  return out;
}

/** [{ unitIndex, wallIndex, centre, angle, thickness }] on the given internal walls (from ifc-walls.js). */
export function homeDoors(L, walls) {
  const used = walls.map(() => []), doors = [], missing = [];
  const half = HOME_DOOR.width / 2;
  for (const [unitIndex, u] of (L.units || []).entries()) {
    if (u.noCorridorDoor) { missing.push(unitIndex); continue; }
    let runs = frontage(u, L.corridor || []);
    if (!runs.length) runs = frontage(u, L.cores || []);
    let found = null;
    for (const r of runs) for (const [wallIndex, w] of walls.entries()) {
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
      if (len < HOME_DOOR.width) continue;
      const d = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len];
      if (Math.abs(d[0] * r.d[1] - d[1] * r.d[0]) > 0.1) continue;
      const along = (p) => (p[0] - w.a[0]) * d[0] + (p[1] - w.a[1]) * d[1];
      const off = (p) => Math.abs(-(p[0] - w.a[0]) * d[1] + (p[1] - w.a[1]) * d[0]);
      const p = r.at(r.from), q = r.at(r.to);
      if (off(p) > w.thickness + 0.1 || off(q) > w.thickness + 0.1) continue;
      // where the home's frontage and this wall overlap, wide enough for the door
      const lo = Math.max(0, Math.min(along(p), along(q))), hi = Math.min(len, Math.max(along(p), along(q)));
      if (hi - lo < HOME_DOOR.width - 0.01) continue;
      const near = u.doorPoint ? along(u.doorPoint) : (lo + hi) / 2;
      const t = Math.max(half, Math.min(len - half, Math.max(lo + half, Math.min(hi - half, near))));
      if (used[wallIndex].some((o) => Math.abs(o - t) < HOME_DOOR.width + 0.1)) continue;
      const centre = [w.a[0] + d[0] * t, w.a[1] + d[1] * t];
      const cost = u.doorPoint ? Math.hypot(centre[0] - u.doorPoint[0], centre[1] - u.doorPoint[1]) : -(hi - lo);
      if (!found || cost < found.cost) found = { cost, unitIndex, wallIndex, t, centre, angle: Math.atan2(d[1], d[0]), thickness: w.thickness };
    }
    if (found) { used[found.wallIndex].push(found.t); doors.push(found); } else missing.push(unitIndex);
  }
  return { doors, missing };
}
