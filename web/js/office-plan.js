// Office floors planned as offices: one core with stairs, lifts, toilets and plant, sized by the core rules of layout.js; the
// floor between core and glass kept at a working depth; walls on a 1.5 m planning grid; one, two or four tenants with a
// shared corridor and two ways out each; a lobby on the ground floor; and desks, meeting rooms and a pantry as an indication.
//
// A building keeps a short wish list, m.officePlan; the floors are worked out from the outline each time and never stored:
//   { v: 1, core: 'auto' | 'central' | 'side' | 'ends', tenants: 1 | 2 | 4, module (m), m2 (net m² per person), build_up (m) }
// Ranges marked BCO: British Council for Offices, Guide to Specification 2019, summary (UK, not a Dubai rule). Clear height:
// Dubai Building Code 2021, Table B.4. Everything else in ASSUMED is this tool's assumption and is shown as one.
import * as P from './poly.js';
import { CORE, assemble, liftBank, liftNames, stairsOf } from './core-plan.js';
import { leafOf, mapItem } from './plan-rects.js';

export const OFFICE_DEFAULTS = Object.freeze({ v: 1, core: 'auto', tenants: 1, module: 1.5, m2: 10, build_up: 1.2 });
/** [least, most]: limits of the number fields. */
export const OFFICE_LIMITS = Object.freeze({ module: [0.9, 3], m2: [4, 40], build_up: [0.6, 2] });
export const OFFICE_RANGE = Object.freeze({ toGlass: [6, 13.5], sideToGlass: [6, 15], clear: 2.5, efficiency: [75, 88] });
/** Concept assumptions, metres and square metres. */
export const ASSUMED = Object.freeze({ wall: 0.3, desk: [1.6, 0.8], benchPitch: 3, aisle: 0.9, crossAisle: 1.8, fromGlass: 1.1, peoplePerWc: 25, wcArea: 3.2, plantShare: 0.012, twoDoorsOver: 49, groundHeight: 6, floorHeight: 4 });
const CORES = ['auto', 'central', 'side', 'ends'], num = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);
export const officeOptions = (m) => ({ ...OFFICE_DEFAULTS, ...m.officePlan });
/** Why m.officePlan cannot be used, or ''. */
export function officeIssue(o) {
  if (!o || typeof o !== 'object' || o.v !== 1) return 'Unknown office plan.';
  if (o.core != null && !CORES.includes(o.core)) return 'Choose where the core stands.';
  if (o.tenants != null && ![1, 2, 4].includes(o.tenants)) return 'Use 1, 2 or 4 tenants on a floor.';
  for (const [k, [lo, hi]] of Object.entries(OFFICE_LIMITS)) if (o[k] != null && !(Number.isFinite(o[k]) && o[k] >= lo && o[k] <= hi)) return `Office ${k}: use ${lo} to ${hi}.`;
  return '';
}
/** Clear height left under the ceiling: floor to floor less slab, services, ceiling and raised floor (build_up, an assumption). */
export const clearHeight = (m, ftf = m.ftf) => ftf - num(officeOptions(m).build_up, 1.2);

const R = (a, b, c, d) => P.rect(a, b, c, d), big = 400;
const up = (v, step) => Math.ceil(v / step - 1e-6) * step;

/** Width of the parts of a core besides its stairs. */
function coreSizes(need, people, gross, d) {
  const lifts = need.lifts + need.service, per = Math.max(1, Math.floor(d / CORE.liftW + 1e-6)), banks = Math.ceil(lifts / per), lobbies = Math.max(1, Math.ceil(banks / 2));
  const wcs = Math.max(1, Math.ceil(people / 2 / ASSUMED.peoplePerWc)) + (people > 50 ? 1 : 0);      // for each of men and women; on a larger floor one more, a wide one
  return { lifts, banks, mid: lobbies * CORE.lobby + banks * CORE.liftD, lobbies, wcs, wc: up(Math.max(2.4, (2 * wcs * ASSUMED.wcArea) / d), 0.1), plant: Math.max(1.4, (ASSUMED.plantShare * gross) / d) };
}
/** Lifts and their lobbies from x; `through`: open to both long sides. */
function liftGroup(parts, names, x, d, z, through) {
  let left = z.banks;
  for (let k = 0; k < z.lobbies; k++) {
    if (left > 0) { liftBank(parts, names, x, x + CORE.liftD, 0, d, 1); x += CORE.liftD; left--; }
    const door = (y, n) => ({ p: [x + CORE.lobby / 2, y], n, w: CORE.lobby });
    if (through) parts.push({ kind: 'lobby', label: 'Lift lobby', b: [x, 0, x + CORE.lobby, d / 2], door: door(0, [0, -1]) }, { kind: 'lobby', label: '', b: [x, d / 2, x + CORE.lobby, d], door: door(d, [0, 1]) });
    else parts.push({ kind: 'lobby', label: 'Lift lobby', b: [x, 0, x + CORE.lobby, d], door: door(0, [0, -1]) });
    x += CORE.lobby;
    if (left > 0) { liftBank(parts, names, x, x + CORE.liftD, 0, d, -1); x += CORE.liftD; left--; }
  }
  return x;
}
const door = (x, y, dir, w = 0.9) => ({ p: [x, y], n: [0, dir], w });
/** One core with a stair at each end. through: it stands free between two long sides; otherwise every door is on y = 0. */
function mainCore({ w, d, need, z, through }, place) {
  const parts = [], sl = Math.min(d, CORE.stairL), sw = CORE.stairW, names = liftNames(need), n = names.length;
  parts.push({ kind: 'stair', label: 'Stair 1', b: [0, 0, sw, sl], run: [0, 1], door: door(sw / 2, 0, -1, 1) });
  const y2 = through ? d - sl : 0; parts.push({ kind: 'stair', label: 'Stair 2', b: [w - sw, y2, w, y2 + sl], run: [0, 1], door: through ? door(w - sw / 2, d, 1, 1) : door(w - sw / 2, 0, -1, 1) });
  if (d - sl > 0.02) for (const [x, y] of [[0, sl], [w - sw, through ? 0 : sl]]) parts.push({ kind: d - sl > 1 && through ? 'store' : 'riser', label: d - sl > 1 && through ? 'Store' : 'Risers', b: [x, y, x + sw, y + d - sl], door: through ? door(x + sw / 2, y > 0 ? d : 0, y > 0 ? 1 : -1) : null });
  const spare = w - 2 * sw - z.mid - z.wc - z.plant, x0 = sw, xWc = x0 + z.wc + Math.max(0, spare) / 2;
  // toilets on one side of the lifts, plant and stores on the other, so the lift lobby is in the middle
  if (through) parts.push({ kind: 'store', label: 'Toilets, men', b: [x0, 0, xWc, d / 2], door: door((x0 + xWc) / 2, 0, -1) }, { kind: 'store', label: 'Toilets, women', b: [x0, d / 2, xWc, d], door: door((x0 + xWc) / 2, d, 1) });
  else { const xm = (x0 + xWc) / 2; parts.push({ kind: 'store', label: 'Toilets, men', b: [x0, 0, xm, d], door: door((x0 + xm) / 2, 0, -1, Math.min(0.9, xm - x0 - 0.2)) }, { kind: 'store', label: 'Toilets, women', b: [xm, 0, xWc, d], door: door((xm + xWc) / 2, 0, -1, Math.min(0.9, xWc - xm - 0.2)) }); }
  const xl = liftGroup(parts, names, xWc, d, z, through), xe = w - sw;
  if (xe - xl > 0.05) {
    if (through && xe - xl >= 1.4) parts.push({ kind: 'store', label: 'Plant', b: [xl, 0, xe, d / 2], door: door((xl + xe) / 2, 0, -1) }, { kind: 'store', label: 'Stores', b: [xl, d / 2, xe, d], door: door((xl + xe) / 2, d, 1) });
    else parts.push({ kind: xe - xl > 1.4 ? 'store' : 'riser', label: xe - xl > 1.4 ? 'Plant and stores' : 'Risers', b: [xl, 0, xe, d], door: door((xl + xe) / 2, 0, -1, Math.min(0.9, xe - xl)) });
  }
  return { core: assemble(parts, w, d, 'central', place, 2, n), lobby: (xWc + xl) / 2 };
}
/** One of two cores at the ends of a bar: a stair, its share of the lifts, toilets. Doors on y = 0. */
function endCore({ w, d, need, z, no }, place) {
  const parts = [], names = liftNames(need), n = names.length, sl = Math.min(d, CORE.stairL), sw = CORE.stairW;
  parts.push({ kind: 'stair', label: `Stair ${no}`, b: [0, 0, sw, sl], run: [0, 1], door: door(sw / 2, 0, -1, 1) });
  if (d - sl > 0.02) parts.push({ kind: 'riser', label: 'Risers', b: [0, sl, sw, d], door: null });
  const xl = liftGroup(parts, names, sw, d, z, false), rest = w - xl, plant = Math.min(rest / 3, z.plant), xm = xl + (rest - plant) / 2;
  parts.push({ kind: 'store', label: 'Toilets, men', b: [xl, 0, xm, d], door: door((xl + xm) / 2, 0, -1) }, { kind: 'store', label: 'Toilets, women', b: [xm, 0, w - plant, d], door: door((xm + w - plant) / 2, 0, -1) }, { kind: 'store', label: 'Plant', b: [w - plant, 0, w, d], door: door(w - plant / 2, 0, -1, Math.min(0.9, plant - 0.1)) });
  return { core: assemble(parts, w, d, 'side', place, 1, n), lobby: sw + z.mid - CORE.lobby / 2 - (z.banks > 1 ? CORE.liftD : 0) };
}

/** Column lines in one direction: from the middle outwards, no further apart than `max`, on the planning grid; kept: lines that must be there. */
function columnLines(half, max, step, kept = []) {
  const bay = Math.max(step, Math.floor(max / step + 1e-6) * step), sets = [0, bay / 2].map((o) => { const l = [-half, half]; for (let v = o; v < half - 1.4; v += bay) { l.push(v); if (v) l.push(-v); } return [...new Set(l.map((v) => Math.round(v * 1000) / 1000))].sort((a, b) => a - b); });
  if (!kept.length) return sets.sort((p, q) => p.length - q.length)[0];
  const l = [-half, ...kept, half].filter((v, i, a) => !a.some((o, j) => j < i && Math.abs(o - v) < 1)).sort((a, b) => a - b), out = [];
  l.forEach((v, i) => { if (i) { const g = v - l[i - 1], n = Math.ceil(g / max - 1e-6), at = (k) => { const e = (g * k) / n, s = i === 1 && l.length > 2 ? g - Math.round((g - e) / step) * step : Math.round(e / step) * step; return s; }, on = Array.from({ length: n + 1 }, (_, k) => (k === 0 ? 0 : k === n ? g : at(k))), fits = on.every((q, k) => !k || (q - on[k - 1] <= max + 1e-6 && q > on[k - 1])); for (let k = 1; k < n; k++) out.push(l[i - 1] + (fits ? on[k] : (g * k) / n)); } out.push(v); });
  return out;
}

/**
 * One office floor. F: outline; need: stairs and lifts (coreNeed). Returns { layout } or { why } when the outline takes no such plan.
 * layout has the usual fields of a floor plus tenants as planUnits, and `office`: the figures and measures the checks read.
 */
export function officeFloor(m, F, { need, rules, corridor = 1.8, ground = false, streets = [] }) {
  const o = officeOptions(m), M = num(o.module, 1.5), gross = P.regionArea(F), key = JSON.stringify([F, m.officePlan, m.ftf, m.floors, need, rules.max_span, rules.min_corridor, corridor, ground, streets]);
  if (!kept.has(key)) { if (kept.size > 80) kept.clear(); kept.set(key, make(F, { o, M, gross, need, rules, c: Math.max(1.5, rules.min_corridor || 0, corridor), ground, streets })); }
  return kept.get(key);
}
const kept = new Map();
function make(F, { o, M, gross, need, rules, c, ground, streets }) {
  if (F.length !== 1) return { why: 'outline' };
  const k = P.mrr(F[0].outer); let ang = k.angle, flip = 1;
  // y runs from the street side of the building to its back
  const front = (a) => Math.max(...streets.map((s) => s[0] * Math.sin(a) - s[1] * Math.cos(a)), -9); if (streets.length && front(ang + Math.PI) > front(ang) + 0.01) { ang += Math.PI; flip = -1; }
  const ca = Math.cos(ang), sa = Math.sin(ang), place = (p) => [k.c[0] + p[0] * ca - p[1] * sa, k.c[1] + p[0] * sa + p[1] * ca], toL = (p) => { const x = p[0] - k.c[0], y = p[1] - k.c[1]; return [x * ca + y * sa, -x * sa + y * ca]; };
  const W = k.w, D = k.d, plate = P.mapRegion(F, toL).map(P.norm), inner = P.offset(plate, -ASSUMED.wall), rect = gross > 0.97 * W * D && !F[0].holes?.length;
  if (F[0].holes?.length || gross < 0.8 * P.ringArea(P.convexHull(F[0].outer)) || !inner.length) return { why: 'outline' };
  const net0 = 0.82 * gross, people0 = net0 / num(o.m2, 10), S = { ...need, stairs: need.stairs > 1 || people0 > ASSUMED.twoDoorsOver ? 2 : 1 }, sep = Math.hypot(W, D) / 3 + 0.3;
  const even = Math.abs((W / M) % 2 - 1) > 0.5, onGrid = (v) => { const s = even ? 0 : M / 2; return Math.round((v - s) / M) * M + s; };
  const lifts = S.lifts + S.service, tryCore = {
    central() {
      for (const d of [...(lifts > 4 ? [9, 7.8] : [7.5]), 6.4]) {
        if ((D - d) / 2 < 5.5) continue;
        const z = coreSizes(S, people0, gross, d), least = 2 * CORE.stairW + z.mid + z.wc + z.plant, want = Math.min(Math.max(least, sep + CORE.stairW), W - 11);
        if (want < least - 1e-6) continue;
        let w = up(want, M); if (w > W - 9) w = Math.max(least, Math.min(want, W - 9));
        const at = rect ? [0, 0] : P.regionCentroid(plate).map((v, i) => (i ? v : onGrid(v))), y0 = at[1] - d / 2, x0 = onGrid(at[0] - w / 2);
        const { core, lobby } = mainCore({ w, d, need: S, z, through: true }, (p) => place([x0 + p[0], y0 + p[1]]));
        const x1 = x0 + w, y1 = y0 + d, zone = R(x0, y0 - c, x1, y1 + c);
        if (P.regionArea(P.difference(zone, P.offset(inner, -2.5))) > 0.05) continue;
        const xl = x0 + lobby, K = R(x0, y0, x1, y1), halls = o.tenants > 1 ? [R(x0, y0 - c, x1, y0), R(x0, y1, x1, y1 + c)] : [], side = (a) => (a < 0 ? R(-big, -big, xl, big) : R(xl, -big, big, big));
        const parts = o.tenants === 1 ? [R(-big, -big, big, big)] : o.tenants === 2 ? [side(-1), side(1)] : [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => P.intersect(side(a), b < 0 ? R(-big, -big, big, at[1]) : R(-big, at[1], big, big)));
        return { kind: 'central', cores: [core], K: [K], halls, parts, xl, x0, x1, y0, y1, z, dead: o.tenants > 1 ? Math.max(xl - x0, x1 - xl) - CORE.lobby / 2 : 0, toGlass: [(D - d) / 2, Math.max(...[y0 - -D / 2, D / 2 - y1].map(Math.abs))], entry: { x: xl, y: y0 - (o.tenants > 1 ? c : 0) }, kept: [y0, y1] };
      }
      return null;
    },
    side() {
      if (!rect) return null;
      for (const d of lifts > 4 ? [7.8, 6.4] : [6.4]) {
        const top = D / 2 - ASSUMED.wall, y0 = top - d, deep = y0 - (o.tenants > 1 ? c : 0) + D / 2; if (deep < 5.5) continue;
        const one = S.stairs < 2, z = coreSizes(S, people0, gross, d), least = (one ? 1 : 2) * CORE.stairW + z.mid + z.wc + z.plant, want = Math.min(Math.max(least, one ? 0 : sep + CORE.stairW), W - 2 * ASSUMED.wall); if (want < least - 1e-6) continue;
        let w = up(want, M); if (w > W - 6) w = want > W - 6 ? W - 2 * ASSUMED.wall : want;
        const x0 = w > W - 6 ? -w / 2 : onGrid(-w / 2), x1 = x0 + w, { core, lobby } = (one ? endCore : mainCore)({ w, d, need: S, z, through: false, no: 1 }, (p) => place([x0 + p[0], y0 + p[1]])), xl = x0 + lobby, q = onGrid(W / 4), e = o.tenants === 4 ? Math.max(x1, -x0, q + 2.6) : 0;
        const halls = o.tenants > 1 ? [e ? R(-e, y0 - c, e, y0) : R(x0, y0 - c, x1, y0)] : [], outer = (s) => P.union(s > 0 ? R(q, -big, big, big) : R(-big, -big, -q, big), s > 0 ? R(x1, y0 - c / 2, big, big) : R(-big, y0 - c / 2, x0, big));
        const inside = (s) => P.difference(s > 0 ? R(onGrid(0), -big, q, big) : R(-q, -big, onGrid(0), big), s > 0 ? R(x1, y0 - c / 2, big, big) : R(-big, y0 - c / 2, x0, big));
        const parts = o.tenants === 1 ? [R(-big, -big, big, big)] : o.tenants === 2 ? [R(-big, -big, onGrid(0), big), R(onGrid(0), -big, big, big)] : [outer(-1), inside(-1), inside(1), outer(1)];
        return { kind: 'side', cores: [core], K: [R(x0, y0, x1, top)], halls, parts, xl, x0, x1, y0, y1: top, z, dead: one ? w - CORE.stairW : Math.max(0, e - x1), toGlass: [deep, deep], entry: { x: xl, y: y0 - (o.tenants > 1 ? c : 0) }, kept: [y0] };
      }
      return null;
    },
    ends() {
      if (!rect || W < 30) return null;
      S.stairs = 2;
      const half = (n, f) => (f ? Math.ceil(n / 2) : Math.floor(n / 2)), needs = [0, 1].map((i) => ({ ...S, stairs: 1, lifts: Math.max(1, half(S.lifts, !i)), service: i ? S.service : 0, fire: i ? 0 : S.fire })), d = 6.4, top = D / 2 - ASSUMED.wall, cores = [], K = [], ls = [], free = []; let z = null;
      for (const i of [0, 1]) {
        z = coreSizes(needs[i], people0 / 2, gross / 2, d); const least = CORE.stairW + z.mid + z.wc + z.plant; if (least > 2 * top + 0.01) return null;
        const w = 2 * top - least < 3.2 ? 2 * top : least, x = W / 2 - ASSUMED.wall, y = -Math.min(top, Math.max(w - top, CORE.stairW + CORE.liftD + CORE.lobby / 2));
        // core axes turned a quarter: its doors look along the building
        const { core, lobby } = endCore({ w, d, need: needs[i], z, no: i + 1 }, (p) => place(i ? [x - d + p[1], y + p[0]] : [-x + d - p[1], y + p[0]])); cores.push(core); K.push(i ? R(x - d, y, x, y + w) : R(-x, y, -x + d, y + w)); ls.push(y + lobby); if (top - y - w > 1) free.push(y + w); if (y + top > 1) free.push(y);
      }
      const x1 = W / 2 - ASSUMED.wall - d, y = (Math.max(...ls) + Math.min(...ls)) / 2, deep = Math.min(y - c / 2 + D / 2, D / 2 - y - c / 2); if (o.tenants > 1 && deep < 4.5) return null;
      const halls = o.tenants > 1 ? [R(-x1, y - c / 2, x1, y + c / 2)] : [], ns = (b) => (b < 0 ? R(-big, -big, big, y) : R(-big, y, big, big)), xm = onGrid(0);
      const parts = o.tenants === 1 ? [R(-big, -big, big, big)] : o.tenants === 2 ? [ns(-1), ns(1)] : [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => P.intersect(a < 0 ? R(-big, -big, xm, big) : R(xm, -big, big, big), ns(b)));
      return { kind: 'ends', cores, K, halls, parts, xl: -x1 + 4.5, x0: -x1, x1, y0: y, y1: y, z, dead: 0, toGlass: o.tenants > 1 ? [deep, D - deep - c] : [D / 2, D / 2], entry: { x: -x1 + 4.5, y: o.tenants > 1 ? y - c / 2 : Math.max(0, y) }, kept: free, through: o.tenants === 1 };
    },
  };
  const best = (D - 7.5) / 2 >= OFFICE_RANGE.toGlass[0] ? ['central', 'side', 'ends'] : W > 54 ? ['ends', 'side', 'central'] : ['side', 'ends', 'central'];
  let A = null; const order = o.core === 'auto' ? best : [o.core]; for (const q of order) if ((A = tryCore[q]())) break;
  if (!A) return { why: o.core === 'auto' ? 'no_core' : `no_${o.core}` };
  // ---- entrance lobby on the ground floor, from the lifts to the street side
  const core = P.unionAll(A.K), halls = A.halls.length ? P.intersect(P.unionAll(A.halls), inner) : []; let entrance = null, hall = [];
  if (ground) {
    const lw = Math.max(6, Math.min(12, onGrid(0.2 * W) || 6)), xa = Math.max(-W / 2, A.entry.x - lw / 2), box = P.intersect(R(xa, -big, xa + lw, A.entry.y), inner);
    hall = P.difference(box, P.unionAll([core, halls]));
    const b = P.bbox(P.regionPts(hall)), foot = plate[0].outer.map((p, i, l) => [p, l[(i + 1) % l.length]]).filter(([p, q]) => (p[0] - A.entry.x) * (q[0] - A.entry.x) <= 0 && Math.abs(p[0] - q[0]) > 1).map(([p, q]) => p[1] + (q[1] - p[1]) * (A.entry.x - p[0]) / (q[0] - p[0])), yd = Math.min(...foot, b.y0);
    entrance = { shape: P.mapRegion(hall, place), area: P.regionArea(hall), label: 'Entrance lobby', door: { p: place([A.entry.x, yd]), n: [sa, -ca], w: 2.4 } };
  }
  const taken = P.unionAll([core, halls, hall].filter((q) => q.length)), columns = columnsOf(W, D, rules.max_span || 9, M, A, flip);
  const T = A.parts.map((q) => P.difference(P.intersect(inner, q), taken)).map((q) => q.filter((s) => P.shapeArea(s) > 6)).filter((q) => P.regionArea(q) > 15);
  const stairDoors = A.cores.flatMap((q) => q.parts.filter((x) => x.kind === 'stair').map((x) => toL(x.door.p)));
  const tenants = T.map((q, i) => fitOut(q, i, { inner, taken, halls, core, place, columns: columns.points, m2: num(o.m2, 10), M, many: T.length > 1, coreDoors: A.cores.flatMap((x) => x.parts.filter((y) => y.door).map((y) => ({ p: toL(y.door.p), w: y.door.w }))) }));
  const nia = tenants.reduce((t, u) => t + u.area, 0), pts = T.flatMap((q) => { const b = P.bbox(P.regionPts(q)); return P.gridInRegion(P.steps(b.x0 + 0.5, b.x1, 3), P.steps(b.y0 + 0.5, b.y1, 3), q); });
  const walk = pts.reduce((t, p) => Math.max(t, Math.min(...stairDoors.map((s) => Math.abs(s[0] - p[0]) + Math.abs(s[1] - p[1])))), 0), corridor = P.mapRegion(P.unionAll([halls, hall].filter((q) => q.length)), place);
  let apart = 0; for (const a of stairDoors) for (const b of stairDoors) apart = Math.max(apart, Math.hypot(a[0] - b[0], a[1] - b[1]));
  const people = tenants.reduce((t, u) => t + u.people, 0), left = (v) => { const r = v - Math.round(v / M) * M; return Math.abs(r) < 0.06 ? 0 : r; }, plans = A.cores, cores = plans.map((q) => q.shape);
  const layout = { kind: 'office', gross, units: [], planUnits: tenants, cores, corridor, corePlans: plans, stairs: stairsOf(plans), walk: corridor, nia, eff: nia / gross, mix: {}, maxTravel: walk, travelMethod: 'walked square to the walls', core: { ...S, area: P.regionArea(core) }, depth: A.toGlass[0],
    setOut: `office_${A.kind}`, deadEnd: Math.max(0, A.dead), exitSep: S.stairs > 1 ? { dist: apart, need: Math.hypot(W, D) / 3 } : null, columnGrid: { ...columns.grid, area: gross }, ...(ground ? { entrance, exits: [] } : {}) };
  layout.office = { core: A.kind, asked: o.core, tenants: tenants.length, nia, gross, people, desks: tenants.reduce((t, u) => t + u.desks, 0), meeting: tenants.reduce((t, u) => t + u.meeting, 0), toGlass: A.toGlass, module: { size: M, over: [left(W), left(D)], size0: [W, D] }, wcs: 2 * A.z.wcs * (A.kind === 'ends' ? 2 : 1), coreShare: P.regionArea(core) / gross, exits: tenants.map((u) => ({ label: u.label, doors: u.exits, people: u.people, apart: u.apart, need: u.span / 3 })) };
  return { layout };
}

/** Column lines on the planning grid and the core walls. flip: this plan looks the other way than the rectangle structure.js measures from. */
function columnsOf(W, D, max, M, A, flip) {
  const xs = columnLines(W / 2, max, M, [A.x0, A.x1]), ys = columnLines(D / 2, max, M, A.kept), turn = (l) => (flip < 0 ? l.map((v) => -v).reverse() : l);
  return { points: xs.flatMap((x) => ys.map((y) => [x, y])).filter((p) => !A.K.some((q) => P.inRegion(p, q))), grid: { w: W, d: D, xs: turn(xs), ys: turn(ys) } };
}

/** Fits one tenant out as an indication: pantry and meeting rooms against the inner walls, desks in rows at right angles to the glass. */
function fitOut(T, i, { inner, taken, halls, core, place, columns, m2, M, many, coreDoors }) {
  const area = P.regionArea(T), people = Math.max(1, Math.floor(area / m2)), b = P.bbox(P.regionPts(T)), label = many ? `Tenant ${'ABCD'[i]}` : 'Office floor', rooms = [], doors = [], walls = [], zones = [];
  const facade = (p) => Math.min(...inner.map((s) => P.ringDist(p, s.outer)));
  // ---- ways in and out: on the corridor, as far apart as the tenant's stretch of it allows; one tenant opens straight onto the core
  const ways = []; let exits = 2;
  if (halls.length) {
    const spots = [];
    for (const s of T) s.outer.forEach((p, n, l) => { const q = l[(n + 1) % l.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < 1.3) return; const u = [(q[0] - p[0]) / len, (q[1] - p[1]) / len], nn = [-u[1], u[0]]; for (let t = 0.7; t <= len - 0.7 + 1e-6; t += 0.5) { const m = [p[0] + u[0] * t, p[1] + u[1] * t]; if (P.inRegion([m[0] - nn[0] * 0.3, m[1] - nn[1] * 0.3], halls)) spots.push({ m, u, n: nn }); } });
    const clear = spots.filter((s) => !coreDoors.some((d) => Math.hypot(d.p[0] - s.m[0], d.p[1] - s.m[1]) < 0.9)); const use = clear.length > 1 ? clear : spots;
    let pair = null; for (const p of use) for (const q of use) { const d = Math.hypot(p.m[0] - q.m[0], p.m[1] - q.m[1]); if (!pair || d > pair.d) pair = { d, p, q }; }
    if (pair) ways.push(pair.p, ...(pair.d > 2.5 ? [pair.q] : []));
    exits = ways.length;
    for (const s of ways) { const w = 1, h = [s.m[0] - s.u[0] * w / 2, s.m[1] - s.u[1] * w / 2], f = [s.m[0] + s.u[0] * w / 2, s.m[1] + s.u[1] * w / 2]; doors.push({ kind: 'entry', rooms: [0, null], wall: null, ...leafOf(h, f, s.n, place) }); zones.push([s.m[0] - 1.6, s.m[1] - 1.6, s.m[0] + 1.6, s.m[1] + 1.6]); }
  }
  for (const d of coreDoors) zones.push([d.p[0] - Math.max(1, d.w / 2 + 0.3), d.p[1] - 1.8, d.p[0] + Math.max(1, d.w / 2 + 0.3), d.p[1] + 1.8]);
  const meets = (p, q, e = 0.02) => Math.min(p[2], q[2]) - Math.max(p[0], q[0]) > e && Math.min(p[3], q[3]) - Math.max(p[1], q[1]) > e;
  // ---- closed rooms: far from the glass, with their back on an inner wall
  const want = [['pantry', 'Pantry', people > 60 ? [6, 3] : area < 150 ? [3, 2.4] : [4.5, 3]]]; const count = Math.min(8, Math.max(area > 150 ? 1 : 0, Math.round(people / 25))); for (let n = 0; n < count; n++) want.push(['meeting', '', n % 3 === 1 ? [6, 4.5] : [4.5, 3]]);
  const xs = new Set(), ys = new Set(), closed = [];
  for (const s of T) for (const p of s.outer) { xs.add(Math.round(p[0] * 100) / 100); ys.add(Math.round(p[1] * 100) / 100); }
  const inT = (q) => P.covers(T, [[q[0], q[1]], [q[2], q[1]], [q[2], q[3]], [q[0], q[3]]], (q[2] - q[0]) * (q[3] - q[1]) - 0.03);
  if (area > 60) for (const [kind, name, [l, d]] of want) {
    let best = null; const X = new Set(xs), Y = new Set(ys); for (const q of closed) { X.add(q[0]); X.add(q[2]); Y.add(q[1]); Y.add(q[3]); }
    for (const [w, h] of [[l, d], [d, l]]) for (const x of [...X].flatMap((v) => [v, v - w])) for (const y of [...Y].flatMap((v) => [v, v - h])) {
      const q = [x, y, x + w, y + h]; if (x < b.x0 - 0.01 || y < b.y0 - 0.01 || q[2] > b.x1 + 0.01 || q[3] > b.y1 + 0.01) continue;
      if (closed.some((v) => meets(v, q)) || zones.some((v) => meets(v, q)) || !inT(q)) continue;
      const away = Math.min(facade([x, y]), facade([q[2], y]), facade([x, q[3]]), facade([q[2], q[3]])), mids = [[x + w / 2, y - 0.2], [x + w / 2, q[3] + 0.2], [x - 0.2, y + h / 2], [q[2] + 0.2, y + h / 2]], back = mids.filter((p) => P.inRegion(p, inner) && !P.inRegion(p, T)).length, open = mids.filter((p) => P.inRegion(p, T) && !closed.some((v) => p[0] > v[0] && p[0] < v[2] && p[1] > v[1] && p[1] < v[3])).length, beside = mids.filter((p) => closed.some((v) => p[0] > v[0] && p[0] < v[2] && p[1] > v[1] && p[1] < v[3])).length;
      if (!open) continue;
      const cost = -1.5 * Math.min(away, 5) - 7 * Math.min(1, back) - 1.5 * Math.min(2, back + beside) + (back + beside ? 0 : 6) + 9 * columns.filter(([cx, cy]) => cx > x + 0.35 && cx < q[2] - 0.35 && cy > y + 0.35 && cy < q[3] - 0.35).length; if (!best || cost < best.cost - 1e-6) best = { q, cost, away };
    }
    // a room that would only stand on the glass is left out when the floor is small
    if (best) { closed.push(best.q); rooms.push({ kind, label: kind === 'pantry' ? name : `Meeting ${rooms.filter((r) => r.kind === 'meeting').length + 1}`, q: best.q }); }
  }
  const open = P.difference(T, closed.map((q) => R(...q)[0])), openRoom = { kind: 'open_plan', label: 'Open plan', shape: P.mapRegion(open, place).map(P.norm), area: P.regionArea(open), keep: [], windows: [] };
  // ---- doors of the closed rooms, onto the open plan
  const made = [openRoom]; for (const r of rooms) {
    const [x0, y0, x1, y1] = r.q, sides = [[[x0, y0], [x1, y0], [0, 1]], [[x1, y0], [x1, y1], [-1, 0]], [[x1, y1], [x0, y1], [0, -1]], [[x0, y1], [x0, y0], [1, 0]]]; let put = null;
    for (const [p, q, n] of sides) { const len = Math.hypot(q[0] - p[0], q[1] - p[1]), u = [(q[0] - p[0]) / len, (q[1] - p[1]) / len]; for (const t of [0.15, len - 1.05]) { const h = [p[0] + u[0] * t, p[1] + u[1] * t], m = [h[0] + u[0] * 0.45, h[1] + u[1] * 0.45]; const free = P.inRegion([m[0] - n[0] * 0.5, m[1] - n[1] * 0.5], open); if (free && (!put || len > put.len)) put = { len, h: t < 1 ? h : [h[0] + u[0] * 0.9, h[1] + u[1] * 0.9], f: t < 1 ? [h[0] + u[0] * 0.9, h[1] + u[1] * 0.9] : h, n }; } }
    const items = r.kind === 'pantry' ? pantry(r.q, put) : table(r.q), shape = P.mapRegion(R(...r.q), place).map(P.norm), no = made.length;
    made.push({ kind: r.kind, label: r.label, shape, area: P.regionArea(shape), width: x1 - x0, depth: y1 - y0, keep: [], windows: [], items: items.map((it) => mapItem(it, place)) });
    for (const [p, q] of sides) walls.push({ a: place(p), b: place(q), kind: 'partition', to: 'room', rooms: [no, 0], t: 0.1 });
    if (put) { const wall = walls.length - 4 + sides.findIndex((s) => s[2] === put.n); doors.push({ kind: 'internal', rooms: [no, 0], wall, ...leafOf(put.h, put.f, put.n, place) }); zones.push([Math.min(put.h[0], put.f[0]) - 0.3 - Math.abs(put.n[0]), Math.min(put.h[1], put.f[1]) - 0.3 - Math.abs(put.n[1]), Math.max(put.h[0], put.f[0]) + 0.3 + Math.abs(put.n[0]), Math.max(put.h[1], put.f[1]) + 0.3 + Math.abs(put.n[1])]); }
  }
  // ---- desks: double rows at right angles to the long glass walls, one row every two planning modules or so
  const [dw, dd] = ASSUMED.desk, O = P.offset(open, -ASSUMED.aisle), pitch = Math.max(2.8, Math.round(ASSUMED.benchPitch / M) * M), benches = [];
  const spans = (x) => { const cuts = []; for (const s of O) for (const r of [s.outer, ...(s.holes || [])]) for (let n = 0; n < r.length; n++) { const p = r[n], q = r[(n + 1) % r.length]; if ((p[0] > x) !== (q[0] > x)) cuts.push(p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0])); } cuts.sort((p, q) => p - q); const l = []; for (let n = 0; n + 1 < cuts.length; n += 2) l.push([cuts[n], cuts[n + 1]]); return l; };
  const start = Math.ceil((b.x0 + ASSUMED.fromGlass + dd) / pitch) * pitch;
  for (let x = start; x < b.x1 - ASSUMED.fromGlass - dd + 0.01; x += pitch) {
    let l = spans(x - dd + 0.01); for (const s of [x, x + dd - 0.01]) { const o2 = spans(s); l = l.flatMap(([p, q]) => o2.map(([u, v]) => [Math.max(p, u), Math.min(q, v)]).filter(([u, v]) => v - u > 2 * dw)); }
    for (let [p, q] of l) {
      const lowGlass = facade([x, p]) < 2, highGlass = facade([x, q]) < 2, g = ASSUMED.fromGlass - ASSUMED.aisle; if (lowGlass) p += g; if (highGlass) q -= g;
      const rows = []; let rest = q - p, n = Math.floor(rest / dw + 1e-6);
      if (n > 5) { const half = Math.floor((rest - ASSUMED.crossAisle) / 2 / dw + 1e-6), e = Math.min(5, half); rows.push([p, e], [q - e * dw, e]); } else rows.push([highGlass && !lowGlass ? q - n * dw : p, n]);
      for (const [y, e] of rows) {
        let run = [y, y + e * dw]; if (columns.some(([cx, cy]) => Math.abs(cx - x) < dd + 0.45 && cy > run[0] - 0.4 && cy < run[1] + 0.4)) { const cy = columns.filter(([cx, v]) => Math.abs(cx - x) < dd + 0.45 && v > run[0] - 0.4 && v < run[1] + 0.4)[0][1], lo = Math.floor((cy - 0.4 - run[0]) / dw), hi = Math.floor((run[1] - cy - 0.4) / dw); run = lo >= hi ? [run[0], run[0] + lo * dw] : [run[1] - hi * dw, run[1]]; }
        const k = Math.round((run[1] - run[0]) / dw), box = [x - dd, run[0], x + dd, run[1]]; if (k < 1 || zones.some((z) => meets(z, box))) continue;
        benches.push({ box, k });
      }
    }
  }
  // rows of one length for the whole tenant, as short as the number of people allows, starting at the glass; then evenly thinned out
  const seats = (cap) => benches.reduce((t, n) => t + 2 * Math.min(cap, n.k), 0); let cap = 3; while (cap < 5 && seats(cap) < people) cap++;
  const line = benches.sort((p, q) => p.box[0] - q.box[0] || p.box[1] - q.box[1]).map((n) => { const e = Math.min(cap, n.k), low = facade([n.box[0] + dd, n.box[1]]) <= facade([n.box[0] + dd, n.box[3]]); return { k: e, box: low ? [n.box[0], n.box[1], n.box[2], n.box[1] + e * dw] : [n.box[0], n.box[3] - e * dw, n.box[2], n.box[3]] }; });
  const all = line.reduce((t, n) => t + 2 * n.k, 0), share = Math.min(1, people / Math.max(1, all)), items = []; let desks = 0, due = 0;
  for (const n of line) { due += 2 * n.k * share; const e = Math.min(n.k, Math.round((due - desks) / 2)); if (e < 1 || (e < 2 && n.k > 1 && desks + 2 < people)) continue; desks += 2 * e; const low = facade([n.box[0] + dd, n.box[1]]) <= facade([n.box[0] + dd, n.box[3]]); items.push(bench(low ? [n.box[0], n.box[1], n.box[2], n.box[1] + e * dw] : [n.box[0], n.box[3] - e * dw, n.box[2], n.box[3]], e)); }
  openRoom.items = items.map((it) => mapItem(it, place)); desks = Math.min(desks, people);
  const shape = P.mapRegion(T, place).map(P.norm), span = P.mrr(P.regionPts(T)), apart = ways.length > 1 ? Math.hypot(ways[0].m[0] - ways[1].m[0], ways[0].m[1] - ways[1].m[1]) : null;
  return { id: i + 1, type: 'office', label, shape, area, people, desks, meeting: rooms.filter((r) => r.kind === 'meeting').length, exits, apart, span: Math.hypot(span.w, span.d), rooms: made, doors, windows: null, openings: [], walls };
}
function bench([x0, y0, x1, y1], k) {
  const [dw] = ASSUMED.desk, xm = (x0 + x1) / 2, lines = [[[xm, y0], [xm, y1]]]; for (let i = 1; i < k; i++) lines.push([[x0, y0 + i * dw], [x1, y0 + i * dw]]);
  for (let i = 0; i < k; i++) { const y = y0 + (i + 0.5) * dw; lines.push([x0 - 0.5, y - 0.24, x0 - 0.06, y + 0.24], [x1 + 0.06, y - 0.24, x1 + 0.5, y + 0.24]); }
  return { kind: 'desks', box: [x0, y0, x1, y1], lines };
}
function table([x0, y0, x1, y1]) {
  const long = x1 - x0 >= y1 - y0, L = Math.max(x1 - x0, y1 - y0), S = Math.min(x1 - x0, y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, a = Math.max(1.4, L - 2.4) / 2, b = Math.min(1.2, S - 1.9) / 2, box = (p, q, r, s) => (long ? [cx + p, cy + q, cx + r, cy + s] : [cx + q, cy + p, cx + s, cy + r]), n = Math.floor((2 * a) / 0.7), lines = [];
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const t = -a + ((i + 0.5) * 2 * a) / n; lines.push(box(t - 0.22, s > 0 ? b + 0.05 : -b - 0.47, t + 0.22, s > 0 ? b + 0.47 : -b - 0.05)); }
  return [{ kind: 'meeting_table', box: box(-a, -b, a, b), lines }];
}
function pantry([x0, y0, x1, y1], put) {
  const long = x1 - x0 >= y1 - y0, atLow = put ? (long ? Math.abs(put.h[1] - y1) < 0.05 : Math.abs(put.h[0] - x1) < 0.05) : true, run = long ? (atLow ? [x0 + 0.1, y0 + 0.08, x1 - 0.1, y0 + 0.68] : [x0 + 0.1, y1 - 0.68, x1 - 0.1, y1 - 0.08]) : (atLow ? [x0 + 0.08, y0 + 0.1, x0 + 0.68, y1 - 0.1] : [x1 - 0.68, y0 + 0.1, x1 - 0.08, y1 - 0.1]);
  const cx = (x0 + x1) / 2 + (long ? 0 : atLow ? 0.5 : -0.5), cy = (y0 + y1) / 2 + (long ? (atLow ? 0.45 : -0.45) : 0); return [{ kind: 'kitchen_run', box: run, lines: [] }, { kind: 'pantry_table', box: [cx - 0.4, cy - 0.4, cx + 0.4, cy + 0.4], lines: [] }];
}

/** The figures of a floor that keeps its general plan because no office plan fits its outline. */
export function plainOffice(m, L, why) {
  const m2 = num(officeOptions(m).m2, 10), people = Math.max(1, Math.floor(L.nia / m2));
  return { core: null, why, asked: officeOptions(m).core, tenants: 1, nia: L.nia, gross: L.gross, people, desks: null, meeting: null, toGlass: null, module: null, exits: [] };
}
/** Net area, tenants, people and desks of a building or design: null when it has no planned office floors. */
export function officeFigures(D) {
  const f = (D?.masses || []).flatMap((x) => x.floorData || []).filter((y) => y.use === 'office' && y.layout?.office).map((y) => y.layout.office);
  if (!f.length) return null;
  const sum = (k) => f.reduce((t, o) => t + (o[k] || 0), 0), gross = sum('gross'), nia = sum('nia');
  return { floors: f.length, tenants: sum('tenants'), nia, gross, people: sum('people'), desks: f.some((o) => o.desks != null) ? sum('desks') : null, meeting: sum('meeting'), eff: gross ? nia / gross : 0, unplanned: f.filter((o) => o.why).length };
}
/** Turns office planning on for a building: a 4 m floor to floor where it had less, and a taller ground floor for the lobby, inside the height limit. */
export function startOffice(m, { maxHeight = Infinity, options = {}, heights = true } = {}) {
  m.officePlan = { ...OFFICE_DEFAULTS, ...options };
  if (!heights) return m;
  const room = maxHeight - m.base; if (m.ftf < ASSUMED.floorHeight && m.floors * ASSUMED.floorHeight <= room + 1e-6) m.ftf = ASSUMED.floorHeight;
  const g = Math.min(ASSUMED.groundHeight, Math.floor((room - (m.floors - 1) * m.ftf) * 10 + 1e-6) / 10);
  if (m.base < 0.1 && g > m.ftf + 0.2 && !m.floorOverrides?.[0]?.height) m.floorOverrides = { ...m.floorOverrides, 0: { ...m.floorOverrides?.[0], height: g } };
  return m;
}
