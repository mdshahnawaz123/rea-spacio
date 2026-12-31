// Rooms of a house that a person changes: a wall between rooms is moved, the rooms on both sides give way, and everything
// else (outside walls, stair) stays. Kept in the wish list of the house as homePlan.edits = [{ f, r, s, v }]:
//   f: floor of the house, r: id of a room, s: which of its walls ('x0' left, 'x1' right, 'y0' road side, 'y1' garden side,
//   in the plan axes of villa-plan.js), v: metres the wall moves along that axis.
// The plan is worked out again from the outline each time and the moves are put on it in their order, each only while every
// room keeps its least size and every door and way through still fits; a move that no longer fits is left out and counted.
import { DBC_ROOMS } from './apartment-rooms.js';

const E = 1e-4, r2 = (v) => Math.round(v * 100) / 100;
export const SIDES = Object.freeze(['x1', 'y1', 'y0', 'x0']);
export const MOST_EDITS = 60;

/** Least [narrow side m, area m²] of a room. Bedrooms, living rooms and enclosed kitchens: Dubai Building Code 2021, Table B.3; the others are concept assumptions. */
const LEAST = {
  bedroom: [DBC_ROOMS.habitable.dim, DBC_ROOMS.habitable.area], living: [DBC_ROOMS.habitable.dim, DBC_ROOMS.habitable.area], lounge: [2.6, 7], dining: [2.6, 7.5], study: [2.4, 6], gym: [2.4, 6],
  kitchen: [DBC_ROOMS.kitchen.dim, DBC_ROOMS.kitchen.area], laundry: [1.5, 2.5], bath: [1.2, 1.9], wash: [1, 1.6], hall: [2, 5], passage: [1.1, 1.2], dressing: [1.2, 1.9], store: [1.2, 1.8], staff: [2.3, 6], pantry: [1.2, 1.9], garage: [3, 16],
};
const wide = (q) => q[2] - q[0], deep = (q) => q[3] - q[1];
export const roomArea = (room) => room.rects.reduce((t, q) => t + wide(q) * deep(q), 0);
export const roomBox = (room) => [Math.min(...room.rects.map((q) => q[0])), Math.min(...room.rects.map((q) => q[1])), Math.max(...room.rects.map((q) => q[2])), Math.max(...room.rects.map((q) => q[3]))];
const narrow = (room) => Math.min(...room.rects.map((q) => Math.min(wide(q), deep(q))));
/** What a room must keep: its least size, or the size the automatic plan gave it when that is smaller. */
const keeps = (room, first) => { const [d, a] = LEAST[room.kind] || [1, 1]; return first ? [Math.min(d, narrow(first)), Math.min(a, roomArea(first))] : [d, a]; };

/**
 * The wall on side s of a room with everything that stands on the same line: { axis: 0 | 1, at, lo, hi, edges: [[room, rect, index]] },
 * or { why: 'outside' | 'stair' } when it cannot move.
 */
export function wallOf(rooms, id, s, W, D) {
  const i = rooms.findIndex((r) => r.id === id); if (i < 0) return { why: 'gone' };
  const axis = s[0] === 'x' ? 0 : 1, up = s[1] === '1', at = roomBox(rooms[i])[axis + (up ? 2 : 0)], end = axis ? D : W, o = 1 - axis;
  if (at < E || at > end - E) return { why: 'outside' };
  let lo = Infinity, hi = -Infinity; for (const q of rooms[i].rects) if (Math.abs(q[axis + (up ? 2 : 0)] - at) < E) { lo = Math.min(lo, q[o]); hi = Math.max(hi, q[o + 2]); }
  const edges = new Map();
  for (let more = true; more;) {
    more = false;
    rooms.forEach((r, a) => r.rects.forEach((q, b) => [axis, axis + 2].forEach((k) => {
      const key = `${a}|${b}|${k}`; if (edges.has(key) || Math.abs(q[k] - at) > E || Math.min(q[o + 2], hi) - Math.max(q[o], lo) < E) return;
      edges.set(key, [a, b, k]); more = true; lo = Math.min(lo, q[o]); hi = Math.max(hi, q[o + 2]);
    })));
  }
  const list = [...edges.values()];
  return { axis, at, lo, hi, edges: list, ...(list.some(([a]) => rooms[a].kind === 'stair') ? { why: 'stair' } : {}) };
}
/** Rooms with a wall moved by v metres; rooms that do not change stay the same objects. */
export function shift(rooms, wall, v) {
  const out = rooms.slice();
  for (const [a, b, k] of wall.edges) { if (out[a] === rooms[a]) out[a] = { ...rooms[a], rects: rooms[a].rects.map((q) => q.slice()) }; out[a].rects[b][k] += v; }
  return out;
}
/** The first room that would become too small: { room, dim, area } or null. first: the rooms of the automatic plan. */
export function tooSmall(rooms, first) {
  for (const r of rooms) {
    const was = first.find((q) => q.id === r.id); if (was && was.rects === r.rects) continue;
    const [d, a] = keeps(r, was); if (narrow(r) < d - 0.005 || roomArea(r) < a - 0.02) return { room: r, dim: d, area: a, by: narrow(r) < d - 0.005 ? 'dim' : 'area' };
  }
  return null;
}
/** One move put on a floor: { rooms } or { why, room?, dim?, area? }. test(rooms) -> text of what else is wrong, or null. */
export function moveWall(raw, first, W, D, e, test) {
  const wall = wallOf(raw.rooms, e.r, e.s, W, D); if (wall.why) return { why: wall.why };
  const rooms = shift(raw.rooms, wall, e.v), small = tooSmall(rooms, first); if (small) return { why: 'small', ...small, room: small.room };
  const text = test(rooms); return text ? { why: 'door', text } : { rooms };
}
/**
 * A wall moved with whatever stands behind it: a neighbour that is at its least size is pushed on, and the room after it gives way.
 * Returns { rooms, moves: in the order they have to be made } or what moveWall says of the last thing in the way.
 */
export function pushWall(raw, first, W, D, e, test, depth = 0) {
  const res = moveWall(raw, first, W, D, e, test); if (res.rooms) return { rooms: res.rooms, moves: [e] };
  if (res.why !== 'small' || res.room.id === e.r || depth > 4) return res;
  const axis = e.s[0] === 'x' ? 0 : 1, b = roomBox(res.room), along = b[axis + 2] - b[axis], cross = Math.max(0.1, b[3 - axis] - b[1 - axis]);      // res.room: as it would be after the move
  const missing = Math.max(res.dim - along, (res.area - roomArea(res.room)) / cross); if (!(missing > 1e-6)) return res;
  const far = pushWall(raw, first, W, D, { r: res.room.id, s: `${e.s[0]}${e.v > 0 ? 1 : 0}`, v: Math.sign(e.v) * (missing + 0.001) }, test, depth + 1); if (!far.rooms) return far.why === 'outside' ? res : far;
  const then = pushWall({ ...raw, rooms: far.rooms }, first, W, D, e, test, depth + 1); return then.rooms ? { rooms: then.rooms, moves: [...far.moves, ...then.moves] } : then;
}

/**
 * How to give a room a width, a depth or an area. raw: { rooms }, first: the automatic rooms, want: { w } | { d } | { a }.
 * Returns { ok: true, moves: [{ r, s, v }] } or { ok: false, why, room?, dim?, area?, most: the nearest size that fits, moves: how to get that }.
 */
export function resize(raw, first, W, D, id, want, test) {
  const key = Object.keys(want)[0], sides = key === 'w' ? ['x1', 'x0'] : key === 'd' ? ['y1', 'y0'] : SIDES;
  const size = (rooms) => { const r = rooms.find((q) => q.id === id), b = roomBox(r); return key === 'w' ? b[2] - b[0] : key === 'd' ? b[3] - b[1] : roomArea(r); };
  const goal = want[key], begin = size(raw.rooms), bigger = goal > begin; if (Math.abs(goal - begin) < 0.005) return { ok: true, moves: [] };
  const tries = (now) => sides.map((s) => {
    const wall = wallOf(now.rooms, id, s, W, D); if (wall.why) return { s, stop: { why: wall.why }, gain: 0 };
    const sign = (s[1] === '1' ? 1 : -1) * (bigger ? 1 : -1), per = Math.abs(size(shift(now.rooms, wall, sign * 0.1)) - size(now.rooms)) / 0.1; if (per < 1e-6) return { s, stop: { why: 'outside' }, gain: 0 };
    const need = Math.abs(goal - size(now.rooms)) / per, at = (v) => pushWall(now, first, W, D, { r: id, s, v: sign * v }, test);
    let res = at(need); if (res.rooms) return Math.abs(size(res.rooms) - goal) < 0.01 ? { s, gain: need * per, full: true, ...res } : { s, stop: { why: 'door' }, gain: 0 };      // a push that comes round to the room itself is no answer
    let lo = 0, hi = need, stop = res; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2, q = at(m); if (q.rooms) lo = m; else { hi = m; stop = q; } }
    lo = Math.floor(lo * 100) / 100; return { s, gain: lo * per, ...(lo > 0.005 ? at(lo) : {}), stop };
  });
  const shape = (rooms) => { const b = roomBox(rooms.find((q) => q.id === id)), w = b[2] - b[0], d = b[3] - b[1]; return Math.max(w, d) / Math.min(w, d); };
  let now = raw, stop = null; const moves = [];
  for (let n = 0; n < sides.length; n++) {
    const T = tries(now), full = T.filter((t) => t.full).sort((p, q) => shape(p.rooms) - shape(q.rooms))[0];
    if (full) { moves.push(...full.moves); return { ok: true, moves }; }
    // what stands in the way is said for the wall that could be moved at all; an outside wall only when there is no other
    if (!stop) stop = (T.find((t) => t.stop?.why === 'small') || T.find((t) => t.stop?.why === 'door') || T.find((t) => t.stop?.why === 'stair') || T[0]).stop;
    const best = T.filter((t) => t.rooms).sort((p, q) => q.gain - p.gain)[0]; if (!best) break;
    moves.push(...best.moves); now = { ...now, rooms: best.rooms };
  }
  return { ok: false, ...stop, most: size(now.rooms), moves };
}

/** Walls of a floor that can be moved, each once: [{ r, s, axis, at, lo, hi }] in plan axes. */
export function movable(rooms, W, D) {
  const out = [], seen = new Set();
  for (const r of rooms) for (const s of SIDES) {
    const w = wallOf(rooms, r.id, s, W, D); if (w.why) continue;
    const key = [w.axis, r2(w.at), r2(w.lo), r2(w.hi)].join(); if (seen.has(key)) continue;
    seen.add(key); out.push({ r: r.id, s, axis: w.axis, at: w.at, lo: w.lo, hi: w.hi });
  }
  return out;
}
/** Moves added to a list; a second move of the same wall straight after the first becomes one. Kept to a tenth of a millimetre. */
export function joinEdits(edits, f, moves) {
  const out = (edits || []).map((e) => ({ ...e }));
  for (const q of moves) {
    const v = Math.round(q.v * 1e4) / 1e4, last = out.at(-1); if (Math.abs(v) < 0.001) continue;
    if (last && last.f === f && last.r === q.r && last.s === q.s) { last.v = Math.round((last.v + v) * 1e4) / 1e4; if (Math.abs(last.v) < 0.001) out.pop(); } else out.push({ f, r: q.r, s: q.s, v });
  }
  return out;
}

/** The part of a wall move that fits, going towards v: { v, moves, stop } (stop as in moveWall when it is less than asked). */
export function farthest(raw, first, W, D, e, test) {
  const at = (v) => pushWall(raw, first, W, D, { ...e, v }, test), res = at(e.v); if (res.rooms) return { v: e.v, moves: res.moves, stop: null };
  let lo = 0, hi = Math.abs(e.v), stop = res; const sign = Math.sign(e.v);
  for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2, q = at(sign * m); if (q.rooms) lo = m; else { hi = m; stop = q; } }
  const v = sign * Math.floor(lo * 100) / 100; return { v, moves: Math.abs(v) > 0.004 ? at(v).moves || [] : [], stop };
}
