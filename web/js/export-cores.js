// Stairs and lift shafts inside the cores of each storey, for the model exports. Where the layout already places the
// stairs (a manual concept stair, or the two stairs at the ends of a central core) those places are used; otherwise
// the counted stairs and lifts are packed into the core outline. Packed positions are indicative and say so; what
// does not fit is reported as not drawn, never squeezed in.
import * as P from './poly.js';
import { doglegStair } from './stair-layout.js';
import { floorLayout, storeyHeight } from './parametric.js';

export const LIFT_SHAFT = Object.freeze({ w: 2.1, d: 2.3 });
const STEP = 0.2;

export const rectAt = (c, angle, w, d) => P.orientedRect(c, w, d, angle);

function pack(shapes, items) {
  const rooms = shapes.map((s) => ({ s, f: P.mrr(s.outer), taken: [] })).sort((a, b) => b.f.w * b.f.d - a.f.w * a.f.d);
  const out = [];
  const place = (room, item) => {
    const { f, s, taken } = room, ca = Math.cos(f.angle), sa = Math.sin(f.angle);
    const world = (u, v) => [f.c[0] + u * ca - v * sa, f.c[1] + u * sa + v * ca];
    let best = null;
    for (const [a, b, turned] of [[item.w, item.d, false], [item.d, item.w, true]]) {
      const mu = (f.w - a) / 2, mv = (f.d - b) / 2;
      if (mu < -0.02 || mv < -0.02) continue;
      const U = Math.max(0, mu), V = Math.max(0, mv), nu = Math.ceil((2 * U) / STEP), nv = Math.ceil((2 * V) / STEP);
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
        const u = nu ? -U + (2 * U * i) / nu : 0, v = nv ? -V + (2 * V * j) / nv : 0;
        if (taken.some((t) => Math.abs(t.u - u) < (t.a + a) / 2 - 0.01 && Math.abs(t.v - v) < (t.b + b) / 2 - 0.01)) continue;
        const inside = [-1, 0, 1].every((x) => [-1, 0, 1].every((y) => (!x && !y) || P.inShape(world(u + (x * (a - 0.1)) / 2, v + (y * (b - 0.1)) / 2), s)));
        if (!inside) continue;
        // stairs as far apart as the core allows; lifts gathered near the middle
        const stairsHere = taken.filter((t) => t.kind === 'stair');
        const score = item.kind === 'stair' ? (stairsHere.length ? Math.min(...stairsHere.map((t) => Math.hypot(t.u - u, t.v - v))) : -u - Math.abs(v) / 10) : -Math.hypot(u, v);
        if (!best || score > best.score) best = { score, u, v, a, b, turned };
      }
    }
    if (!best) return false;
    taken.push({ ...best, kind: item.kind });
    // angle = direction of the item's long side d (the flight of a stair, the depth of a shaft)
    out.push({ kind: item.kind, centre: world(best.u, best.v), angle: f.angle + (best.turned ? 0 : Math.PI / 2), w: item.w, d: item.d });
    return true;
  };
  let turn = 0;
  const short = { stair: 0, lift: 0 };
  for (const item of items) {
    const order = item.kind === 'stair' ? rooms.map((_, i) => rooms[(turn + i) % rooms.length]) : rooms;
    const room = order.find((r) => place(r, item));
    if (!room) short[item.kind]++; else if (item.kind === 'stair') turn = (rooms.indexOf(room) + 1) % rooms.length;
  }
  return { placed: out, short };
}

/** Footprint of a dog-leg stair for the tallest storey it has to climb. */
function stairSize(rise) {
  const probe = doglegStair({ x: 0, y: 0, angle: 0, width: 30, depth: 30, stairs: 1, lifts: 0 }, rise, 0);
  return { w: probe.requiredWidth, d: probe.requiredDepth };
}

/** Per storey of one building: { stairs: [...], lifts: [...], need: {stairs,lifts}, short: {stair,lift} }. */
export function coreItems(x) {
  const m = x.m, cache = new Map();
  const rise = Math.max(...Array.from({ length: m.floors }, (_, k) => storeyHeight(m, k)));
  const size = stairSize(rise);
  return Array.from({ length: m.floors }, (_, k) => {
    const L = floorLayout(x, k), need = { stairs: L.core?.stairs || 0, lifts: (L.core?.lifts || 0) + (L.core?.service || 0) };
    if (!L.cores?.length || (!need.stairs && !need.lifts)) return { stairs: [], lifts: [], need, short: { stair: need.stairs, lift: need.lifts } };
    const fixed = L.stairs?.shapes?.length ? L.stairs.shapes.map((s) => {
      const f = P.mrr(s.outer);
      return { kind: 'stair', centre: f.c, angle: f.w >= f.d ? f.angle : f.angle + Math.PI / 2, w: Math.min(f.w, f.d), d: Math.max(f.w, f.d) };
    }) : null;
    const key = JSON.stringify([L.cores.map((s) => s.outer.map((p) => p.map((v) => Math.round(v * 20)))), need, !!fixed]);
    if (!cache.has(key)) {
      const free = fixed ? P.difference(L.cores, fixed.map(itemFootprint)) : L.cores;
      const items = [...Array.from({ length: fixed ? 0 : need.stairs }, () => ({ kind: 'stair', ...size })), ...Array.from({ length: need.lifts }, () => ({ kind: 'lift', ...LIFT_SHAFT }))];
      const r = pack(free.filter((s) => P.shapeArea(s) > 3), items);
      if (!free.length) r.short = { stair: fixed ? 0 : need.stairs, lift: need.lifts };
      cache.set(key, { stairs: fixed || r.placed.filter((i) => i.kind === 'stair'), lifts: r.placed.filter((i) => i.kind === 'lift'), short: r.short, packed: !fixed });
    }
    return { ...cache.get(key), need };
  });
}

/** A packed or placed stair from `base` up by `rise`: the step and landing solids, or null when it does not fit. */
export function stairSolids(item, base, rise) {
  const s = doglegStair({ x: item.centre[0], y: item.centre[1], angle: item.angle - Math.PI / 2, width: item.w + 0.001, depth: item.d + 0.001, stairs: 1, lifts: 0, ...(item.settings ? { stairSettings: item.settings } : {}) }, rise, base);
  return s.valid ? s : null;
}
export const itemFootprint = (i) => rectAt(i.centre, i.angle - Math.PI / 2, i.w, i.d);
export const itemKey = (i) => `${i.centre[0].toFixed(1)},${i.centre[1].toFixed(1)}`;
