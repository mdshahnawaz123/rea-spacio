// Room plans made of square-cornered rooms: places doors, open sides, windows and partitions between them and hands the
// result on in the form apartment-rooms.js documents, so drawings, the Inside view, IFC and the schedules read it as any
// other room plan. Used by villa-plan.js and office-plan.js. Metres; rooms are measured to wall centre lines.
import * as P from './poly.js';

const E = 0.02, r2 = (v) => Math.round(v * 100) / 100;
/** Cuts a length into parts [{ min, want, most?, grow? }]: each its least, then towards its wish, then by `grow`. null when it is too short. */
export function split(total, parts) {
  const out = parts.map((p) => p.min); let rest = total - out.reduce((t, v) => t + v, 0);
  if (rest < -1e-6) return null;
  const want = parts.map((p) => Math.max(0, (p.want ?? p.min) - p.min)), all = want.reduce((t, v) => t + v, 0), k = all ? Math.min(1, rest / all) : 0;
  want.forEach((v, i) => { out[i] += v * k; }); rest -= all * k;
  for (let n = 0; n < 4 && rest > 1e-6; n++) {
    const room = parts.map((p, i) => Math.max(0, (p.most ?? Infinity) - out[i]) > 1e-6 ? p.grow ?? 1 : 0), sum = room.reduce((t, v) => t + v, 0);
    if (!sum) break;
    const had = rest; parts.forEach((p, i) => { const g = Math.min((p.most ?? Infinity) - out[i], had * room[i] / sum); if (room[i]) { out[i] += g; rest -= g; } });
  }
  return rest > 0.01 ? null : out;
}
/** Longest wall two rooms share: { a, b, n (from A into B), len } in plan axes, or null. */
export function sharedWall(A, B) {
  let best = null;
  const put = (a, b, n) => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len > 0.3 && (!best || len > best.len)) best = { a, b, n, len }; };
  for (const p of A.rects) for (const q of B.rects) {
    const y0 = Math.max(p[1], q[1]), y1 = Math.min(p[3], q[3]), x0 = Math.max(p[0], q[0]), x1 = Math.min(p[2], q[2]);
    if (y1 - y0 > 0.05) { if (Math.abs(p[2] - q[0]) < E) put([p[2], y0], [p[2], y1], [1, 0]); if (Math.abs(q[2] - p[0]) < E) put([p[0], y0], [p[0], y1], [-1, 0]); }
    if (x1 - x0 > 0.05) { if (Math.abs(p[3] - q[1]) < E) put([x0, p[3]], [x1, p[3]], [0, 1]); if (Math.abs(q[3] - p[1]) < E) put([x0, p[1]], [x1, p[1]], [0, -1]); }
  }
  return best;
}
const hit = (p, q, e = 0.03) => Math.min(p[2], q[2]) - Math.max(p[0], q[0]) > e && Math.min(p[3], q[3]) - Math.max(p[1], q[1]) > e;
const boxOf = (pts) => { const b = P.bbox(pts); return [b.x0, b.y0, b.x1, b.y1]; };

/**
 * rooms: [{ id, kind, label, rects: [[x0, y0, x1, y1]...], items? }]   items: furniture, or (room, boxes to keep clear) => furniture; own: entered from outside only
 * doors: [[from, to, { w, kind, at }]]  the leaf swings into `to` (or into `into`); from null: from outside, on side `side` ('front', 'rear', 'left', 'right')
 * opens: [[a, b]]      rooms that run into each other
 * windows: [{ room, side, w (m, or up to 1 a share of the wall; m for high ones), garden, high }]
 * W, D: the floor inside its outside walls; place: plan axes to the world.
 * Returns { rooms, doors, windows, openings, walls, issues }.
 */
export function makePlan({ rooms, doors = [], opens = [], windows = [], W, D, place }) {
  const at = new Map(rooms.map((r, i) => [r.id, i])), issues = [], outDoors = [], outWindows = [], openings = [], walls = [], swings = [];
  const room = (id) => rooms[at.get(id)], openPairs = new Set();
  const list = rooms.map((r) => {
    const shape = r.rects.length > 1 ? P.unionAll(r.rects.map((q) => P.rect(...q))) : P.rect(...r.rects[0]), b = boxOf(r.rects.flatMap((q) => [[q[0], q[1]], [q[2], q[3]]]));
    return { ...r, local: b, area: P.regionArea(shape), shape: P.mapRegion(shape, place).map(P.norm), width: r2(b[2] - b[0]), depth: r2(b[3] - b[1]), keep: [], windows: [], items: undefined, rects: undefined };
  });
  const near0 = rooms.map(() => []);           // floor each room keeps clear for its doors, plan axes
  const edge = (r, side) => {
    let best = null;
    for (const q of r.rects) {
      const s = side === 'front' && q[1] < E ? [[q[0], 0], [q[2], 0], [0, 1]] : side === 'rear' && q[3] > D - E ? [[q[0], D], [q[2], D], [0, -1]] : side === 'left' && q[0] < E ? [[0, q[1]], [0, q[3]], [1, 0]] : side === 'right' && q[2] > W - E ? [[W, q[1]], [W, q[3]], [-1, 0]] : null;
      if (s) { const len = Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]); if (!best || len > best.len) best = { a: s[0], b: s[1], n: s[2], len }; }
    }
    return best;
  };
  // partitions first: every wall two rooms share, unless they are open to each other
  for (const [a, b] of opens) {
    const g = room(a) && room(b) && sharedWall(room(a), room(b));
    if (!g || g.len < 0.8) { issues.push(`${a} is not beside ${b}`); continue; }
    openPairs.add(`${Math.min(at.get(a), at.get(b))}|${Math.max(at.get(a), at.get(b))}`); for (const p of room(a).rects) for (const q of room(b).rects) { const o = sharedWall({ rects: [p] }, { rects: [q] }); if (o) openings.push({ a: place(o.a), b: place(o.b), rooms: [at.get(a), at.get(b)], w: r2(o.len) }); }
  }
  const wallAt = new Map();
  for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) {
    if (openPairs.has(`${i}|${j}`)) continue;
    for (const p of rooms[i].rects) for (const q of rooms[j].rects) {
      const g = sharedWall({ rects: [p] }, { rects: [q] }); if (!g) continue;
      walls.push({ a: place(g.a), b: place(g.b), kind: 'partition', to: 'room', rooms: [i, j], t: 0.1 });
      const key = `${i}|${j}`; wallAt.set(key, [...(wallAt.get(key) || []), { g, w: walls.length - 1 }]);
    }
  }
  const glass = windows.map((v) => {
    const r = room(v.room), g = r && edge(r, v.side); if (!g) return null;
    const w = Math.min(g.len - 0.5, v.w <= 1 && !v.high ? g.len * v.w : v.w); if (w < 0.4) return null;
    const m = [(g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2], d = [(g.b[0] - g.a[0]) / g.len, (g.b[1] - g.a[1]) / g.len], a = [m[0] - d[0] * w / 2, m[1] - d[1] * w / 2], b = [m[0] + d[0] * w / 2, m[1] + d[1] * w / 2];
    return { v, a, b, w, box: boxOf([a, b, [a[0] + g.n[0] * 0.1, a[1] + g.n[1] * 0.1], [b[0] + g.n[0] * 0.1, b[1] + g.n[1] * 0.1]]) };
  }).filter(Boolean);
  for (const [from, to, o = {}] of doors) {
    const T = room(to), F = from && room(from); if (!T || (from && !F)) continue;
    let g = from ? null : edge(T, o.side), wall = null;
    if (from) { const i = at.get(from), j = at.get(to), all = wallAt.get(`${Math.min(i, j)}|${Math.max(i, j)}`) || []; for (const s of all) if (!g || s.g.len > g.len) { g = i < j ? s.g : { ...s.g, n: [-s.g.n[0], -s.g.n[1]] }; wall = s.w; } }
    const w = o.w || 0.9;
    if (!g || g.len < w + 0.1) { issues.push(`no wall for a door from ${from || 'outside'} to ${to}`); continue; }
    const d = [(g.b[0] - g.a[0]) / g.len, (g.b[1] - g.a[1]) / g.len], n = o.out ? [-g.n[0], -g.n[1]] : g.n, near = 0.1;
    // the place whose swing meets no other door, no window and, if it can, no corner of the way through
    let best = null;
    const spots = o.at === 'mid' ? [(g.len - w) / 2] : o.at === 'end' ? [g.len - w - 0.25] : [near, g.len - w - near, (g.len - w) / 2, g.len * 0.25 - w / 2, g.len * 0.75 - w / 2].filter((t) => t > 0.04 && t < g.len - w - 0.04);
    if (!spots.length) spots.push((g.len - w) / 2);
    spots.forEach((t, i) => {
      const p = [g.a[0] + d[0] * t, g.a[1] + d[1] * t], q = [p[0] + d[0] * w, p[1] + d[1] * w], hingeAtP = t + w / 2 <= g.len / 2;
      const [h, f] = hingeAtP ? [p, q] : [q, p], deep = o.open ? 0.6 : w, sw = boxOf([p, q, [p[0] + n[0] * deep, p[1] + n[1] * deep], [q[0] + n[0] * deep, q[1] + n[1] * deep]]), way = boxOf([p, q, [p[0] - n[0] * 0.6, p[1] - n[1] * 0.6], [q[0] - n[0] * 0.6, q[1] - n[1] * 0.6]]);
      const cost = i * 0.1 + (from && Math.min(p[0] + q[0], 2 * W - p[0] - q[0], p[1] + q[1], 2 * D - p[1] - q[1]) < 1.7 ? 0.8 : 0) + swings.filter((s) => hit(s, sw)).length * 5 + swings.filter((s) => hit(s, way)).length * 2 + glass.filter((v) => hit(v.box, sw, 0.005)).length;
      if (!best || cost < best.cost) best = { cost, h, f, sw, way };
    });
    const { h, f, sw, way } = best, H = place(h), Fw = place(f), tip = place([h[0] + n[0] * w, h[1] + n[1] * w]), u = [(f[0] - h[0]) / w, (f[1] - h[1]) / w];
    const arc = Array.from({ length: 9 }, (_, i) => { const a = (i * Math.PI) / 16; return place([h[0] + (u[0] * Math.cos(a) + n[0] * Math.sin(a)) * w, h[1] + (u[1] * Math.cos(a) + n[1] * Math.sin(a)) * w]); });
    swings.push(sw); const into = at.get(to), src = from ? at.get(from) : null, [ra, rb] = o.out ? [src, into] : [into, src];
    outDoors.push({ kind: from ? (T.kind === 'bath' ? 'bath' : 'internal') : 'entry', name: o.name, ...(o.open ? { open: true } : {}), a: H, b: Fw, w, rooms: [into, src], wall, leaf: [H, tip], arc });
    for (const [k, box] of [[ra, sw], [rb, way]]) if (k != null) { near0[k].push(box); list[k].keep.push([[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]].map(place)); }
  }
  for (const v of glass) { const i = at.get(v.v.room), w = { a: place(v.a), b: place(v.b), w: r2(v.w), room: i, side: v.v.side, balcony: !!v.v.garden, high: !!v.v.high }; outWindows.push(w); list[i].windows.push(w); }
  rooms.forEach((r, i) => { if (r.items) list[i].items = (typeof r.items === 'function' ? r.items(list[i], near0[i]) : r.items.filter((it) => !near0[i].some((k) => hit(k, it.box)))).map((it) => mapItem(it, place)); });
  // which rooms are reached from the front door
  const seen = new Set(outDoors.filter((d) => d.rooms[1] == null && d.kind === 'entry' && (d.name !== 'service' || rooms[d.rooms[0]].own)).map((d) => d.rooms[0])), start = [...seen];
  if (!start.length) start.push(0), seen.add(0);
  while (start.length) { const k = start.pop(); for (const l of [...outDoors, ...openings]) if (l.rooms.includes(k)) for (const o of l.rooms) if (o != null && !seen.has(o)) { seen.add(o); start.push(o); } }
  list.forEach((r, i) => { if (!seen.has(i) && r.kind !== 'void') issues.push(`${r.label} cannot be reached`); });
  return { rooms: list, doors: outDoors, windows: outWindows, openings, walls, issues };
}

/** A piece of furniture in plan axes: { kind, box: [x0, y0, x1, y1], lines: [[x0, y0, x1, y1] box or [[x, y]...] line] }. */
function mapItem(it, place) {
  const ring = (b) => [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(place);
  return { kind: it.kind, ring: ring(it.box), lines: (it.lines || []).map((l) => (Array.isArray(l[0]) ? { pts: l.map(place), closed: false } : { pts: ring(l), closed: true })), zone: null, inside: true };
}
/** A door leaf in plan axes: hinge h, other jamb f, swinging towards n; the points go through `place`. */
export function leafOf(h, f, n, place) {
  const w = Math.hypot(f[0] - h[0], f[1] - h[1]), u = [(f[0] - h[0]) / w, (f[1] - h[1]) / w];
  return { a: place(h), b: place(f), w, leaf: [place(h), place([h[0] + n[0] * w, h[1] + n[1] * w])], arc: Array.from({ length: 9 }, (_, i) => { const a = (i * Math.PI) / 16; return place([h[0] + (u[0] * Math.cos(a) + n[0] * Math.sin(a)) * w, h[1] + (u[1] * Math.cos(a) + n[1] * Math.sin(a)) * w]); }) };
}
export { mapItem };
