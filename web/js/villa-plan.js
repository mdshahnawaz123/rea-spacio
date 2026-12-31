// Room plans of villas and townhouses, floor by floor, planned the way Gulf houses are: guests come in at the front to a
// majlis with its own toilet, the family lives at the back on the garden, cooking and staff stand on one service side with
// their own door, and bedrooms with dressing and bath lie upstairs round a lounge. (Which rooms a villa has: UAE practice,
// research notes of 24 Dec 2026, unconfirmed. Room minimums: Dubai Building Code 2021, Table B.3, in apartment-rooms.js.
// Every other size here is a concept assumption.)
//
// A house keeps a short wish list, m.homePlan; its rooms are worked out from the outline each time and never stored:
//   { v: 1, front: index of the road-side wall in shapes[0].outer, beds: 3..6, mirror, party: [left, right] (walls shared with a
//     neighbour, seen from that front wall's start), maid, driver, garage: 0 | 1 | 2, pool, front_m, rear_m (garden depths),
//     step (how far the upper floors stand back all round), inset (the same, on the upper part itself), level (floors below this part), of (floors of the whole house) }
// Plan axes: x along the front, y from the road to the garden. Three bands (front, stair, garden) and, by width, two columns
// (guest and stair), three (with a service side) or four (with a garage side) stand on every floor, so walls and stair line up.
import * as P from './poly.js';
import { makePlan, split } from './plan-rects.js';
import { moveWall } from './villa-rooms.js';

export const BEDS = [3, 4, 5, 6];
const WALL = 0.25, RISER = 0.175, GOING = 0.28;
const PASS = 1.15, STRIP = 1.1;                                       // widths of the passage and of the landing by the garden rooms
export const HOUSE_LIMITS = { width: 6.7, depth: 12.8, wide: 22.5, deep: 20 };   // outside sizes these plans are made for (m)
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const stairLength = (ftf) => (Math.ceil(ftf / (2 * RISER)) - 1) * GOING + 2;

/** Flights and landings that fill the stair of a house, as stair-settings.js takes them. */
export const houseStair = (r, rise) => ({ width: Math.max(0.9, Math.min(1.2, (r.w - 0.22) / 2)), landing: Math.max(0.9, (r.d - 0.12 - (Math.ceil(rise / (2 * RISER)) - 1) * GOING) / 2), going: GOING, maxRiser: RISER, wall: 0.05, gap: 0.1 });
/** Starting sizes of a house for a number of bedrooms (m), by kind. Concept assumptions. */
export const HOUSE_SIZES = {
  detached: { 3: [12, 13, 2], 4: [12, 14, 2], 5: [15, 14.5, 2], 6: [15, 15, 3] },
  twin: { 3: [9.5, 13, 2], 4: [9.5, 13.5, 2], 5: [9.5, 14, 3], 6: [9.5, 14, 3] },
  townhouse: { 3: [7.5, 13, 2], 4: [7.5, 13, 2], 5: [7.5, 13.5, 3], 6: [7.5, 14, 3] },
};

// ---------------------------------------------------------------- furniture (plan axes)
const seat = (b) => ({ kind: 'sofa', box: b, lines: [[b[0] + 0.12, b[1] + 0.12, b[2] - 0.12, b[3] - 0.12]] });
function majlisItems([x0, y0, x1, y1]) {
  const g = 0.12, d = 0.85, clear = 1.25, o = [seat([x0 + g, y0 + g, x0 + g + d, y1 - g])];
  if (x1 - x0 > 3.2) o.push(seat([x0 + g + d, y0 + g, x1 - clear, y0 + g + d]), seat([x0 + g + d, y1 - g - d, x1 - clear, y1 - g]));
  const cx = (x0 + g + d + x1 - 0.6) / 2, cy = (y0 + y1) / 2; o.push({ kind: 'coffee_table', box: [cx - 0.6, cy - 0.35, cx + 0.6, cy + 0.35] });
  return o;
}
function livingItems([x0, y0, x1, y1], right = true) {
  const cy = (y0 + y1) / 2 + 0.1, X = (v) => (right ? x1 - v : x0 + v), box = (a, b, c, d) => [Math.min(X(a), X(c)), b, Math.max(X(a), X(c)), d];
  const o = [seat(box(0.12, cy - 1.2, 1.02, cy + 1.2)), { kind: 'coffee_table', box: box(1.45, cy - 0.5, 2.05, cy + 0.5) }];
  if (x1 - x0 > 3.6) o.push({ kind: 'tv', box: box(Math.min(x1 - x0 - 0.2, 3.9), cy - 0.8, Math.min(x1 - x0 - 0.2, 3.9) - 0.4, cy + 0.8) });
  return o;
}
function tableItems([x0, y0, x1, y1], most = 8) {
  const w = x1 - x0, h = y1 - y0, long = w >= h, free = (long ? w : h) - 1.7, n = Math.max(2, Math.min(most / 2, Math.floor(free / 0.6))), L = n * 0.6 + 0.1, T = 0.95, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, lines = [];
  const box = (a, b, c, d) => (long ? [cx + a, cy + b, cx + c, cy + d] : [cx + b, cy + a, cx + d, cy + c]);
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const a = -L / 2 + 0.05 + i * 0.6 + 0.08; lines.push(box(a, s > 0 ? T / 2 + 0.04 : -T / 2 - 0.46, a + 0.44, s > 0 ? T / 2 + 0.46 : -T / 2 - 0.04)); }
  return [{ kind: 'dining_table', box: box(-L / 2, -T / 2, L / 2, T / 2), lines }];
}
/** A run of cupboards or machines along the wall that no door needs. */
const alongWall = (kind, deep, most = 9) => (r, keep) => {
  const [x0, y0, x1, y1] = r.local, g = 0.06, runs = [[x0 + g, y0 + g, x0 + g + deep, y1 - g], [x1 - g - deep, y0 + g, x1 - g, y1 - g], [x0 + g, y0 + g, x1 - g, y0 + g + deep], [x0 + g, y1 - g - deep, x1 - g, y1 - g]];
  let best = null;
  for (const q of runs) {
    const v = q[3] - q[1] > q[2] - q[0], i = v ? 1 : 0; let s = [[q[i], q[i + 2]]];
    for (const k of keep) if (Math.min(k[2], q[2]) - Math.max(k[0], q[0]) > 0.02 && Math.min(k[3], q[3]) - Math.max(k[1], q[1]) > 0.02) s = s.flatMap(([a, b]) => [[a, Math.min(b, k[i])], [Math.max(a, k[i + 2]), b]].filter(([m, n]) => n - m > 0.5));
    for (const [a, b] of s) if (!best || b - a > best.l + 0.05) best = { l: b - a, box: v ? [q[0], a, q[2], Math.min(b, a + most)] : [a, q[1], Math.min(b, a + most), q[3]], v };
  }
  if (!best) return [];
  const [a, b, c, d] = best.box, mid = best.v ? [[(a + c) / 2, b], [(a + c) / 2, d]] : [[a, (b + d) / 2], [c, (b + d) / 2]];
  return [{ kind, box: best.box, lines: [mid] }];
};
const singleBed = (r, keep) => { const [x0, y0, x1, y1] = r.local; for (const b of [[x0 + 0.08, y0 + 0.08, x0 + 1.0, y0 + 2.08], [x1 - 1.0, y0 + 0.08, x1 - 0.08, y0 + 2.08], [x0 + 0.08, y0 + 0.08, x0 + 2.08, y0 + 1.0], [x0 + 0.08, y1 - 1.0, x0 + 2.08, y1 - 0.08], [x1 - 2.08, y1 - 1.0, x1 - 0.08, y1 - 0.08]]) if (b[0] >= x0 && b[2] <= x1 && b[3] <= y1 && !keep.some((k) => Math.min(k[2], b[2]) - Math.max(k[0], b[0]) > 0.02 && Math.min(k[3], b[3]) - Math.max(k[1], b[1]) > 0.02)) return [{ kind: 'single_bed', box: b, lines: [b[3] - b[1] > 1.5 ? [b[0] + 0.12, b[1] + 0.1, b[2] - 0.12, b[1] + 0.45] : [b[0] + 0.1, b[1] + 0.12, b[0] + 0.45, b[3] - 0.12]] }]; return []; };
const cars = ([x0, , x1], n) => Array.from({ length: n }, (_, i) => { const c = x0 + ((x1 - x0) * (i + 0.5)) / n; return { kind: 'car', box: [c - 0.93, 0.6, c + 0.93, 5.3], lines: [[c - 0.75, 1.7, c + 0.75, 3.9]] }; });

const R = (id, kind, label, rect, more = {}) => ({ id, kind, label, rects: Array.isArray(rect[0]) ? rect : [rect], ...more });
const DRESS = { items: alongWall('wardrobe', 0.6) }, WASH = { items: alongWall('laundry', 0.62, 1.9) }, SHELF = { items: alongWall('shelves', 0.4) };

// ---------------------------------------------------------------- bands and columns
/** Depths of the three bands and widths of the columns, in metres inside the outside walls; null with a reason when they do not fit. */
function gridOf(W, D, ftf, want) {
  const e = want.step || 0, cols = (parts) => split(W, parts);       // e: what the upper floors lose on every side
  let c = null, n = 0;
  if (W >= 14) { const two = want.garage > 1; c = cols([{ min: 4.2, want: 5.2, most: 7 }, { min: 3.5, want: 4, most: 4.8, grow: 0.3 }, { min: 3, want: 3.5, most: 4.4, grow: 0.5 }, { min: two ? 5.6 : 3.3, want: two ? 5.8 : 3.8, most: 7, grow: 0.6 }]) || (two ? cols([{ min: 4.2, want: 5.2, most: 7 }, { min: 3.5, want: 4, most: 4.8, grow: 0.3 }, { min: 3, want: 3.5, most: 4.4, grow: 0.5 }, { min: 3.3 + e, want: 3.8 + e, most: 7, grow: 0.6 }]) : null); if (c) n = 4; }
  if (!c && W >= 10.7) { c = cols([{ min: W >= 11.5 + e ? 5 : 4.2, want: 5.2, most: 7 }, { min: 3.5, want: 4, most: 4.6, grow: 0.3 }, { min: 3 + e, want: 3.5 + e, most: 4.6 + e, grow: 0.5 }]); if (c) n = 3; }
  if (!c) { c = cols([{ min: 3, want: 5.4, most: 7.2 }, { min: 3.2, want: 3.7, most: 4.4, grow: 0.3 }]); if (c) n = 2; }
  if (!c) return null;
  // a front bedroom or majlis takes 10.5 m² (DBC Table B.3) in the narrowest column it stands in
  const ls0 = stairLength(ftf), fm = Math.max(3.2, 10.55 / Math.min(c[0] - e, n === 2 ? c[1] : n === 3 ? c[2] - e : c[2])) + e, least = fm + ls0 + STRIP + 3.3 + e;
  const bands = split(D, [{ min: fm, want: 4.2 + e, most: 5.4 + e, grow: 1 }, { min: ls0 + STRIP, want: ls0 + STRIP + 0.5, most: 8.2, grow: 0.6 }, { min: 3.3 + e, want: 4.5 + e, most: 6.2 + e, grow: 1.1 }]);
  if (!bands) return { least };
  const [f, m, r] = bands, ls = Math.min(ls0 + 0.4, m - STRIP);
  return { f, m, r, ls, a: c[0], h: c[1], s: c[2] || 0, g: c[3] || 0, n, W, D, pw: Math.max(PASS, Math.min(1.5, c[1] - 2.3)) };
}
const hallOf = (G) => { const { f, m, a, h, ls, pw } = G; return { pass: [[a, f, a + pw, f + m], [a + pw, f + ls, a + h, f + m]], stair: [a + pw, f, a + h, f + ls] }; };

function groundFloor(G, H) {
  const { f, m, r, a, h, s, g, n, W, D, ls } = G, y1 = f + m, { pass, stair } = hallOf(G), rooms = [], doors = [], opens = [], windows = [], says = [];
  const left = H.open[0], right = H.open[1], win = (room, side, w, more = {}) => { if ((side === 'left' && !left) || (side === 'right' && !right)) return; windows.push({ room, side, w, ...more }); };
  rooms.push(R('hall', 'hall', 'Entrance hall', [a, 0, a + h, f]), R('majlis', 'living', 'Majlis', [0, 0, a, f], { role: 'majlis', items: majlisItems([0, 0, a, f]) }), R('pass', 'passage', 'Passage', pass), R('stair', 'stair', 'Stair', stair));
  doors.push([null, 'hall', { side: 'front', w: H.beside ? 1.1 : 1.2, at: H.beside ? 'end' : 'mid' }], ['hall', 'majlis', { w: 1 }]); opens.push(['hall', 'pass'], ['pass', 'stair']); win('majlis', 'front', 0.45); win('hall', 'front', 0);
  if (n === 2) {
    const medium = a >= 5.3 && H.maid, d1 = medium ? Math.max(2.35, m * 0.42) : 1.65;
    if (medium) {
      // the maid's room looks to the side, so it needs an open side wall
      const wm = left ? Math.max(2.5, a - 3.2) : 0;
      if (wm) {
        rooms.push(R('maid', 'staff', "Maid's room", [0, f, wm, f + d1], { items: singleBed }), R('maidbath', 'bath', 'Bath', [wm, f, wm + 1.4, f + d1]), R('wc', 'bath', 'Guest toilet', [wm + 1.4, f, a, f + d1]));
        doors.push(['maid', 'maidbath', { w: 0.75 }]); win('maid', 'left', 1.2, { high: true });
      } else rooms.push(R('store', 'store', 'Store', [0, f, a - 2, f + d1], SHELF), R('wc', 'bath', 'Guest toilet', [a - 2, f, a, f + d1]));
      const wl = 1.7; rooms.push(R('laundry', 'laundry', 'Laundry', [0, f + d1, wl, y1], WASH), R('kitchen', 'kitchen', 'Main kitchen', [wl, f + d1, a, y1], { enclosed: true }));
      doors.push(['laundry', wm ? 'maid' : 'store', { w: 0.8 }]); if (!wm) says.push('maid'); win('laundry', 'left', 0.6, { high: true }); if (left) doors.push([null, 'laundry', { side: 'left', w: 0.9, name: 'service' }]);
    } else {
      if (H.maid) says.push('maid');
      const ww = Math.min(1.7, a - 1.35); rooms.push(R('laundry', 'laundry', 'Laundry', [0, f, a - ww, f + d1], WASH), R('wc', 'bath', 'Guest toilet', [a - ww, f, a, f + d1]), R('kitchen', 'kitchen', 'Kitchen', [0, f + d1, a, y1], { enclosed: true })); win('kitchen', 'left', 1.2, { high: true });
    }
    doors.push(['pass', 'wc', { w: 0.8 }], ['pass', 'kitchen'], ['kitchen', 'laundry', { w: 0.8 }]); win('stair', 'right', 0.9, { high: true });
    if (W >= 8.6) {
      const k = Math.max(2.8, W * 0.29), d = Math.max(2.6, W * 0.28);
      rooms.push(R('show', 'kitchen', 'Show kitchen', [0, y1, k, D], { enclosed: false }), R('dining', 'dining', 'Dining', [k, y1, k + d, D], { items: tableItems([k, y1, k + d, D]) }), R('living', 'living', 'Family living', [k + d, y1, W, D], { items: livingItems([k + d, y1, W, D]) }));
      opens.push(['show', 'dining']); win('show', 'rear', 1.2); doors.push(['kitchen', 'show']);
    } else { const d = Math.max(2.75, Math.min(a, W * 0.42)); rooms.push(R('dining', 'dining', 'Dining', [0, y1, d, D], { items: tableItems([0, y1, d, D], 6) }), R('living', 'living', 'Family living', [d, y1, W, D], { items: livingItems([d, y1, W, D]) })); doors.push(['kitchen', 'dining']); if (H.beds > 3) says.push('one_kitchen'); }
    opens.push(['dining', 'living'], ['pass', 'living']); win('dining', 'rear', 0.6, { garden: true }); win('living', 'rear', 0.78, { garden: true });
    if (H.garage) says.push('garage'); if (H.driver) says.push('driver');
    return { rooms, doors, opens, windows, says };
  }
  // guest toilet behind its washing place, the dining room between guests and garden
  const x2 = a + h, x3 = x2 + s, d1 = Math.min(2, Math.max(1.75, m * 0.3)), wo = Math.min(2, a * 0.42);
  rooms.push(R('wc', 'bath', 'Guest toilet', [0, f, wo, f + d1]), R('wash', 'wash', 'Guest washing', [wo, f, a, f + d1], { items: alongWall('basin', 0.5, 1.4) }), R('dining', 'dining', 'Dining', [0, f + d1, a, y1], { items: tableItems([0, f + d1, a, y1], 10) }), R('living', 'living', 'Family living', [0, y1, x2, D], { items: livingItems([0, y1, x2, D], false) }));
  doors.push(['pass', 'wash', { w: 0.9 }], ['wash', 'wc', { w: 0.8 }]); opens.push(['pass', 'dining'], ['dining', 'living'], ['pass', 'living']);
  win('wc', 'left', 0.6, { high: true }); win('living', 'rear', 0.75, { garden: true });
  rooms.push(R('show', 'kitchen', 'Show kitchen', [x2, y1, x3, D], { enclosed: false })); opens.push(['living', 'show']); win('show', 'rear', 0.55);
  if (n === 3) {
    let yk = f;
    if (H.maid) {
      const ym = Math.max(2.5, Math.min(3.2, f - 0.9)), yr = ym + 1.7; yk = yr;
      rooms.push(R('maid', 'staff', "Maid's room", [x2, 0, x3, ym], { items: singleBed }), R('maidbath', 'bath', 'Bath', [x2, ym, x2 + 1.35, yr]), R('laundry', 'laundry', 'Laundry', [x2 + 1.35, ym, x3, yr], WASH));
      doors.push(['laundry', 'maid', { w: 0.8 }], ['maid', 'maidbath', { w: 0.75 }]); win('maid', 'front', 1);
    } else { yk = f + 1.7; rooms.push(R('study', 'study', 'Study', [x2, 0, x3, f]), R('laundry', 'laundry', 'Laundry', [x2, f, x3, yk], WASH)); doors.push(['hall', 'study']); win('study', 'front', 1.2); }
    rooms.push(R('kitchen', 'kitchen', 'Main kitchen', [x2, yk, x3, y1], { enclosed: true })); win('kitchen', 'right', 1.2, { high: true });
    if (right) doors.push([null, 'laundry', { side: 'right', w: 0.9, name: 'service' }]);
    if (H.garage) says.push('garage'); if (H.driver) says.push('driver');
  } else {
    // a guest or fifth bedroom at the front, and a side of its own for car, staff and laundry
    const guest = H.beds > H.upstairs, yb = f + (guest ? 1.9 : 0);
    if (guest) { rooms.push(R('bedG', 'bedroom', `Bedroom ${H.beds}`, [x2, 0, x3, f], { guest: true }), R('bathG', 'bath', 'Bath', [x2, f, x3, yb])); doors.push(['hall', 'bedG'], ['bedG', 'bathG', { w: 0.8 }]); win('bedG', 'front', 1.6); }
    else { rooms.push(R('study', 'study', 'Study', [x2, 0, x3, f])); doors.push(['hall', 'study']); win('study', 'front', 1.4); }
    rooms.push(R('kitchen', 'kitchen', 'Main kitchen', [x2, yb, x3, y1], { enclosed: true }));
    const bays = H.garage ? (g >= 5.5 ? H.garage : 1) : 0, yg = bays ? 5.8 : H.driver ? 4.1 : 0; if (H.garage > bays) says.push('garage2');
    if (bays) rooms.push(R('garage', 'garage', bays > 1 ? 'Garage, 2 cars' : 'Garage', [x3, 0, W, yg], { bays, items: cars([x3, 0, W, yg], bays) })), doors.push([null, 'garage', { side: 'front', w: Math.min(bays > 1 ? 4.8 : 2.6, g - 0.4), at: 'mid', open: true, name: 'service' }]);
    else if (H.driver) { rooms.push(R('driver', 'staff', "Driver's room", [x3, 0, W, 2.6], { items: singleBed, own: true }), R('driverbath', 'bath', 'Bath', [x3, 2.6, W, yg])); doors.push([null, 'driver', right ? { side: 'right', w: 0.9, name: 'service' } : { side: 'front', w: 0.9, name: 'service' }], ['driver', 'driverbath', { w: 0.75 }]); win('driver', 'front', 1); }
    if (bays && H.driver) says.push('driver');
    // laundry beside the kitchen, then the maid's room behind it towards the garden side
    const yl = Math.max(yg, yb) + 1.75, wide = [x3, yg, W, yl];
    const deep = D - yl;
    if (yl - Math.max(yg, yb) >= 1.6 && yl <= y1 && deep > 2.6) {
      rooms.push(R('laundry', 'laundry', 'Laundry', wide, WASH)); doors.push(['kitchen', 'laundry', { w: 0.8 }]); if (bays) doors.push(['garage', 'laundry', { w: 0.9 }]); if (right) doors.push([null, 'laundry', { side: 'right', w: 0.9, name: 'service' }]);
      if (H.maid && !right) {          // a shared wall on this side: the maid's room looks to the garden instead
        const wb = [W - 1.5, yl, W, yl + 2.2]; rooms.push(R('maid', 'staff', "Maid's room", [[x3, yl, W - 1.5, yl + 2.2], [x3, yl + 2.2, W, D]], { items: (q, keep) => singleBed(q, [...keep, wb]) }), R('maidbath', 'bath', 'Bath', wb)); doors.push(['laundry', 'maid', { w: 0.8 }], ['maid', 'maidbath', { w: 0.75 }]); win('maid', 'rear', 1);
      } else if (H.maid) { const yb2 = Math.min(D - 1.7, yl + Math.max(2.6, deep * 0.5)); rooms.push(R('maid', 'staff', "Maid's room", [x3, yl, W, yb2], { items: singleBed }), R('maidbath', 'bath', 'Bath', [x3, yb2, x3 + Math.min(1.6, g / 2), D]), R('outside', 'store', 'Garden store', [x3 + Math.min(1.6, g / 2), yb2, W, D], { ...SHELF, own: true })); doors.push(['laundry', 'maid', { w: 0.8 }], ['maid', 'maidbath', { w: 0.75 }], [null, 'outside', { side: 'rear', w: 0.9, name: 'service' }]); win('maid', 'right', 1, { high: true }); }
      else { rooms.push(R('breakfast', 'dining', 'Breakfast', [x3, Math.max(yl, y1), W, D], { items: tableItems([x3, Math.max(yl, y1), W, D], 6) })); if (yl < y1 - 0.05) rooms.at(-1).rects[0][1] = yl; opens.push(['show', 'breakfast']); win('breakfast', 'rear', 0.6, { garden: true }); }
    } else return null;
  }
  doors.push(['kitchen', 'laundry', { w: 0.8 }], ['pass', 'kitchen'], ['kitchen', 'show']);
  if (n === 4) doors.splice(doors.findIndex((d) => d[0] === 'kitchen' && d[1] === 'laundry'), 1);
  return { rooms, doors, opens, windows, says };
}

/** A floor with bedrooms: `n` of them, numbered on from `from` (the first upstairs is the master); what is left over is for the family. */
function bedFloor(G, H, { n: count, from, top }) {
  const { f, m, a, h, s, g, n, W, D, ls, pw } = G, y1 = f + m, { pass, stair } = hallOf(G), rooms = [], doors = [], opens = [], windows = [];
  const left = H.open[0], right = H.open[1], win = (room, side, w, more = {}) => { if ((side === 'left' && !left) || (side === 'right' && !right)) return; windows.push({ room, side, w, ...more }); };
  const name = (i) => (i === 1 ? 'Master bedroom' : `Bedroom ${i}`); let nr = from;
  const bed = (id, rect, side, w) => { rooms.push(R(id, 'bedroom', name(nr++), rect)); win(id, side, w); };
  const spare = (id, kind, label, rect, side, w, more = {}) => { rooms.push(R(id, kind, label, rect, more)); win(id, side, w); };
  rooms.push(R('pass', 'passage', 'Landing', pass), R('stair', 'stair', 'Stair', stair)); opens.push(['pass', 'stair']);
  const says = [];
  if (n === 2) {
    const d1 = 1.85, d2 = Math.min(1.9, Math.max(1.7, m - d1 - 2.4)), y2 = f + d1, y3 = y2 + d2, wb = a / 2 < 1.75 ? a - 1.45 : a / 2, big = a >= 4.6, xm = Math.min(W - (count > 3 ? Math.max(3.05, 10.6 / G.r) : 2.6), Math.max(a, W * 0.54, 10.6 / G.r));
    if (count > 0) bed('A', [0, y1, xm, D], 'rear', 0.6); else spare('A', 'living', 'Family majlis', [0, y1, xm, D], 'rear', 0.6, { items: livingItems([0, y1, xm, D], false) });
    if (count > 1) bed('B', [0, 0, a, f], 'front', 0.5); else spare('B', 'study', 'Study', [0, 0, a, f], 'front', 0.5);
    if (count > 2) bed('C', [a, 0, W, f], 'front', 0.5); else spare('C', top && H.missing.has('maid') ? 'staff' : 'store', top && H.missing.has('maid') ? "Maid's room" : 'Store', [a, 0, W, f], 'front', 1.2, top && H.missing.has('maid') ? { items: singleBed } : SHELF);
    if (rooms.at(-1).kind === 'staff') says.push('maid_top');
    if (count > 3) { bed('E', [xm, y1, W, D], 'rear', 0.55); doors.push(['pass', 'E']); } else { spare('E', 'lounge', 'Family lounge', [xm, y1, W, D], 'rear', 0.7, { items: livingItems([xm, y1, W, D]) }); opens.push(['pass', 'E']); }
    rooms.push(R('bathB', 'bath', 'Bath', [0, f, wb, y2]), R('dressB', 'dressing', 'Dressing', [wb, f, a, y2], DRESS), R('bathC', 'bath', count > 3 ? 'Shared bath' : 'Bath', [big ? a - 2.6 : 0, y2, a, y3]), R('bathA', 'bath', count > 0 && from === 1 ? 'Master bath' : 'Bath', big ? [0, y2, a - 2.6, y1] : [0, y3, a - 1.7, y1]), R('dressA', 'dressing', count > 0 ? 'Dressing' : 'Pantry', [big ? a - 2.6 : a - 1.7, y3, a, y1], DRESS));
    doors.push(['pass', 'dressA'], ['dressA', 'A'], ['dressA', 'bathA', { w: 0.8 }], ['pass', 'dressB'], ['dressB', 'B'], ['dressB', 'bathB', { w: 0.8 }], ['pass', 'C'], ['pass', 'bathC', { w: 0.8 }]);
    for (const b of ['bathA', 'bathB', ...(big ? [] : ['bathC'])]) win(b, 'left', 0.6, { high: true });
    win('stair', 'right', 0.9, { high: true });
    if (count > 3) says.push('shared_bath');
    return { rooms, doors, opens, windows, says };
  }
  const { r } = G, x2 = a + h, xm = a + h / 2, d1 = Math.max(1.9, m * 0.34), y2 = f + d1, wo = a * 0.52, wide = n === 4;
  if (count > 0) bed('A', [0, y1, xm, D], 'rear', 0.6); else spare('A', 'living', 'Family majlis', [0, y1, xm, D], 'rear', 0.6, { items: livingItems([0, y1, xm, D], false) });
  if (count > 1) bed('B', [0, 0, a, f], 'front', 0.45); else spare('B', 'study', 'Study', [0, 0, a, f], 'front', 0.45);
  if (count > 2) bed('E', [xm, y1, wide ? W - 3 : W, D], 'rear', 0.5); else spare('E', 'gym', 'Gym', [xm, y1, wide ? W - 3 : W, D], 'rear', 0.5);
  if (count > 3) bed('D', [x2, 0, wide ? Math.min(W - 3, x2 + 4.6) : W, f], 'front', 0.5); else spare('D', 'study', count > 1 ? 'Study' : 'Play room', [x2, 0, wide ? Math.min(W - 3, x2 + 4.6) : W, f], 'front', 0.5);
  rooms.push(R('C', 'lounge', 'Family lounge', [a, 0, x2, f], { items: livingItems([a, 0, x2, f], false) })); opens.push(['pass', 'C']); win('C', 'front', 0.65);
  rooms.push(R('bathB', 'bath', 'Bath', [0, f, wo, y2]), R('dressB', 'dressing', 'Dressing', [wo, f, a, y2], DRESS), R('bathA', 'bath', count > 0 && from === 1 ? 'Master bath' : 'Bath', [0, y2, wo, y1]), R('dressA', 'dressing', count > 0 ? 'Dressing' : 'Pantry', [wo, y2, a, y1], DRESS));
  doors.push(['pass', 'A'], ['A', 'dressA'], ['dressA', 'bathA', { w: 0.8 }], ['C', 'B'], ['B', 'dressB'], ['dressB', 'bathB', { w: 0.8 }], ['C', 'D'], ['pass', 'E']);
  for (const b of ['bathA', 'bathB']) win(b, 'left', 0.6, { high: true });
  if (!wide) {
    const ys = f + m / 2, xw = W - x2 >= 3.15 ? x2 + 1.3 : W;
    if (xw < W) { rooms.push(R('dressD', 'dressing', 'Dressing', [x2, f, xw, ys], DRESS), R('dressE', 'dressing', 'Dressing', [x2, ys, xw, y1], DRESS), R('bathD', 'bath', 'Bath', [xw, f, W, ys]), R('bathE', 'bath', 'Bath', [xw, ys, W, y1])); doors.push(['D', 'dressD', { w: 0.8 }], ['E', 'dressE', { w: 0.8 }], ['dressD', 'bathD', { w: 0.8 }], ['dressE', 'bathE', { w: 0.8 }]); }
    else { rooms.push(R('bathD', 'bath', 'Bath', [x2, f, W, ys]), R('bathE', 'bath', 'Bath', [x2, ys, W, y1])); doors.push(['D', 'bathD', { w: 0.8 }], ['E', 'bathE', { w: 0.8 }]); }
  } else {
    const xd = Math.min(W - 3, x2 + 4.6), xe = W - 3, hd = f * 0.45, he = y1 + r * 0.42, yl = f + 2;
    rooms.push(R('dressD', 'dressing', 'Dressing', [xd, 0, W, hd], DRESS), R('bathD', 'bath', 'Bath', [xd, hd, W, f]), R('linen', 'laundry', 'Laundry and linen', [x2, f, W, yl], WASH), R('play', 'lounge', 'Play and film room', [x2, yl, W, y1], { items: livingItems([x2, yl, W, y1]) }), R('dressE', 'dressing', 'Dressing', [xe, he, W, D], DRESS), R('bathE', 'bath', 'Bath', [xe, y1, W, he]));
    doors.push(['D', 'dressD', { w: 0.8 }], ['dressD', 'bathD', { w: 0.8 }], ['pass', 'play'], ['play', 'linen', { w: 0.8 }], ['E', 'dressE', { w: 0.8 }], ['dressE', 'bathE', { w: 0.8 }]); win('dressD', 'front', 0.8); win('dressE', 'rear', 0.8); win('play', 'right', 1.6, { high: true });
  }
  for (const b of ['bathD', 'bathE']) win(b, 'right', 0.6, { high: true });
  return { rooms, doors, opens, windows, says };
}

// ---------------------------------------------------------------- the house
/** The wall of a rectangle that looks most in direction n (plan). */
export function frontEdge(shapes, n) {
  const r = shapes?.[0]?.outer || []; let best = 0, bv = -Infinity;
  r.forEach((p, i) => { const q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, v = ((q[1] - p[1]) * n[0] - (q[0] - p[0]) * n[1]) / l; if (v > bv + 1e-9) { bv = v; best = i; } });
  return best;
}
/** Outward direction of wall i. */
export function edgeNormal(shapes, i) { const r = shapes[0].outer, p = r[i % r.length], q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; }

const isRect = (shapes) => shapes?.length === 1 && !shapes[0].holes?.length && shapes[0].outer.length === 4 && (() => { const k = P.mrr(shapes[0].outer); return Math.abs(k.w * k.d - P.regionArea(shapes)) < 0.02 * k.w * k.d; })();
/** Furniture of the rooms whose size changed, set out again for the new size. */
function refit(rooms, before) {
  return rooms.map((r, i) => {
    if (r === before[i] || !Array.isArray(r.items) || !r.items.length) return r;
    const q = r.rects[0], old = before[i].rects[0], first = r.items[0].box, items = r.role === 'majlis' ? majlisItems(q) : r.kind === 'dining' ? tableItems(q, 10) : r.kind === 'garage' ? cars(q, r.bays) : livingItems(q, (first[0] + first[2]) / 2 > (old[0] + old[2]) / 2);
    return { ...r, items };
  });
}
/** What a set of rooms breaks: a door without a wall, a room that cannot be reached, a living room or bedroom under the code minimum; null when nothing. */
function roomIssue(raw, g, place) {
  const plan = makePlan({ ...raw, W: g.W, D: g.D, place }); if (plan.issues.length) return plan.issues[0];
  const small = plan.rooms.find((q) => ['bedroom', 'living'].includes(q.kind) && (q.area < 10.45 || Math.min(q.width, q.depth) < 2.99)); return small ? small.label : null;
}
const working = new WeakMap();
/** The rooms of floor k of a planned house in plan axes, for changing them: { raw, auto, W, D, back, floor, test, toWorld, toPlan } or null. */
export function houseFloor(m, k) {
  const H = housePlan(m), at = H.ok && working.get(H.plans[k]); if (!at) return null;
  const w = m.homePlan, inset = Math.max(0, num(w.inset, 0)), r = m.shapes[0].outer, i = Math.max(0, Math.min(3, num(w.front, 0))), A = r[i], B = r[(i + 1) % 4], C = r[(i + 2) % 4], lu = Math.hypot(B[0] - A[0], B[1] - A[1]), lv = Math.hypot(C[0] - B[0], C[1] - B[1]);
  const u = [(B[0] - A[0]) / lu, (B[1] - A[1]) / lu], v = [(C[0] - B[0]) / lv, (C[1] - B[1]) / lv], e = WALL + at.back, Wo = H.size[0];
  const toWorld = (p) => { const x = e + p[0], X = (w.mirror ? Wo - x : x) - inset, y = e + p[1] - inset; return [A[0] + u[0] * X + v[0] * y, A[1] + u[1] * X + v[1] * y]; };
  const toPlan = (q) => { const a = q[0] - A[0], b = q[1] - A[1], X = a * u[0] + b * u[1] + inset, y = a * v[0] + b * v[1] + inset; return [(w.mirror ? Wo - X : X) - e, y - e]; };
  return { ...at, toWorld, toPlan, test: (rooms) => roomIssue({ ...at.raw, rooms }, { W: at.W, D: at.D }, toWorld) };
}
/** What stands on the flat roof of a house in the 3D view: { stair: shape | null }. The stair room stands over the stair of the plan; without a plan at one end. In no area. */
export function houseRoof(m) {
  const area = P.regionArea(m.shapes); if (area <= 70) return { stair: null };
  const H = m.homePlan ? housePlan(m) : null, s = H?.ok ? H.plans.at(-1).stair.rect : null; if (s) return { stair: P.orientedRect(s.c, s.w + 0.3, s.d + 0.3, s.angle) };
  const f = P.mrr(P.regionPts(m.shapes)), x = f.w / 2 - 2.6, y = f.d / 2 - 2.9; return { stair: P.orientedRect([f.c[0] + Math.cos(f.angle) * x - Math.sin(f.angle) * y, f.c[1] + Math.sin(f.angle) * x + Math.cos(f.angle) * y], 3.2, 4.2, f.angle) };
}
const kept = new Map();
/**
 * Rooms of one house part (a mass with homePlan): { ok, why (code when not ok), v, plans: [per floor], beds, baths, asked,
 * all (bedrooms of the whole house), missing: [codes], cars (that stand on the plot), outside: [{ kind, label, shape }], size: [W, D] }. Shared: treat as read-only.
 */
export function housePlan(m) {
  const key = JSON.stringify([m.shapes, m.floors, m.ftf, m.homePlan, m.plotBays]);
  let out = kept.get(key); if (!out) { if (kept.size > 400) kept.clear(); kept.set(key, out = planHouse(m)); }
  return out;
}
function planHouse(m) {
  const w = m.homePlan, beds = Math.max(1, Math.min(6, Math.round(num(w.beds, 4)))), inset = Math.max(0, num(w.inset, 0)), step = Math.max(inset, num(w.step, 0)), level = Math.max(0, num(w.level, 0)), all = Math.max(level + m.floors, num(w.of, m.floors));
  const no = (why, v = {}) => ({ ok: false, why, v, plans: [], beds: 0, baths: 0, asked: beds, missing: [], outside: [] });
  if (!isRect(m.shapes)) return no('outline');
  const r = m.shapes[0].outer, i = Math.max(0, Math.min(3, num(w.front, 0))), A = r[i], B = r[(i + 1) % 4], C = r[(i + 2) % 4], len = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  const Wo = len(A, B) + 2 * inset, Do = len(B, C) + 2 * inset, u = [(B[0] - A[0]) / len(A, B), (B[1] - A[1]) / len(A, B)], v = [(C[0] - B[0]) / len(B, C), (C[1] - B[1]) / len(B, C)], size = [Wo, Do];
  if (all < 2) return no('one_floor');
  if (Wo < HOUSE_LIMITS.width - 0.05) return no('narrow', { w: Wo, least: HOUSE_LIMITS.width });
  if (Wo > HOUSE_LIMITS.wide) return no('wide', { w: Wo, most: HOUSE_LIMITS.wide });
  if (Do > HOUSE_LIMITS.deep) return no('deep', { w: Do, most: HOUSE_LIMITS.deep });
  const party = w.party || [false, false], open = (w.mirror ? [party[1], party[0]] : party).map((p) => !p), garage = Math.max(0, Math.min(2, num(w.garage, 0)));
  let G = gridOf(Wo - 2 * WALL, Do - 2 * WALL, m.ftf, { garage, step }); if (!G) return no('narrow', { w: Wo, least: HOUSE_LIMITS.width });
  if (step > 0.01 && G.n === 2) return no('stepped', { step, w: Math.ceil((10.7 + step + 2 * WALL) * 10 - 1e-6) / 10 });
  const least = Math.ceil(((G.least || 0) + 2 * WALL) * 10 - 1e-6) / 10; if (!G.f) return no(Do < least ? 'shallow' : 'deep', { w: Do, least, most: HOUSE_LIMITS.deep });
  const half = G.W / 2 - 0.02, up = all - 1, most = G.n > 2 || (half >= 3.05 && half * G.r >= 10.65) ? 4 : 3, missing = new Set();
  // how many bedrooms each floor takes: a lounge on the first bedroom floor where another floor can take the rest
  const inHouse = beds > 4 && G.n === 4 && up === 1 ? 1 : 0, per = []; let left = beds - inHouse;
  for (let k = 0; k < up; k++) { const n = Math.min(left, k < up - 1 && left <= 3 * (up - k) ? 3 : most); per.push(n); left -= n; }
  if (left > 0) missing.add('beds');
  const H = { open, beds: beds - left, upstairs: beds - inHouse - left, beside: G.n === 2 && num(w.front_m, 0) >= 5 ? (G.W >= 8.9 ? 3 : G.W >= 6.9 ? 2 : 0) : 0, maid: w.maid !== false, driver: !!w.driver, garage, missing };
  const plans = [], O = [A[0], A[1]];
  const placeAt = (s) => (p) => { const x = WALL + p[0] + s, y = WALL + p[1] + s, X = w.mirror ? Wo - x : x; return [O[0] + u[0] * (X - inset) + v[0] * (y - inset), O[1] + u[1] * (X - inset) + v[1] * (y - inset)]; };
  let bathN = 0, bedN = 0; const issues = [], lost = [];
  let from = 1; for (let k = 0; k < level - 1; k++) from += per[k] || 0;
  for (let k = 0; k < m.floors; k++) {
    const F = level + k, back = F > 0 ? inset : 0;
    let g = G; if (back > 0) g = { ...G, W: G.W - 2 * back, D: G.D - 2 * back, a: G.a - back, f: G.f - back, r: G.r - back, ...(G.n === 4 ? { g: G.g - back } : { s: G.s - back }) };
    const raw = F === 0 ? groundFloor(g, H) : bedFloor(g, H, { n: per[F - 1] || 0, from, top: F === all - 1 }); if (F > 0) from += per[F - 1] || 0;
    if (!raw) return no('rooms', { text: 'the garage side is too short for staff rooms and laundry' });
    for (const q of raw.says) if (q === 'maid_top') missing.delete('maid'); else missing.add(q);
    const auto = raw.rooms, edits = (w.edits || []).filter((e) => e.f === F);
    if (edits.length && !makePlan({ ...raw, W: g.W, D: g.D, place: placeAt(back) }).issues.length) for (const e of edits) { const q = moveWall(raw, auto, g.W, g.D, e, (rooms) => roomIssue({ ...raw, rooms }, g, placeAt(back))); if (q.rooms) raw.rooms = refit(q.rooms, raw.rooms); else lost.push({ ...e, why: q.why }); }
    const plan = makePlan({ ...raw, W: g.W, D: g.D, place: placeAt(back) }); issues.push(...plan.issues);
    working.set(plan, { raw, auto, W: g.W, D: g.D, back, floor: F }); const small = plan.rooms.find((q) => ['bedroom', 'living'].includes(q.kind) && (q.area < 10.45 || Math.min(q.width, q.depth) < 2.99)); if (small) issues.push(`${small.label} would be ${small.width} × ${small.depth} m, under the 3 m and 10.5 m² of the Dubai Building Code`);
    const st = raw.rooms.find((q) => q.id === 'stair').rects[0], pl = placeAt(back), c = pl([(st[0] + st[2]) / 2, (st[1] + st[3]) / 2]);
    // the first step is at the landing by the garden rooms, away from the front door: guests do not cross the family stair
    plan.stair = { kind: 'stair', label: 'Stair', shape: P.norm({ outer: [[st[0], st[1]], [st[2], st[1]], [st[2], st[3]], [st[0], st[3]]].map(pl), holes: [] }), rect: { c, w: st[2] - st[0], d: st[3] - st[1], angle: Math.atan2(u[1], u[0]) }, run: Math.atan2(-v[1], -v[0]), door: null, last: F === all - 1 && !w.roof };
    bedN += plan.rooms.filter((q) => q.kind === 'bedroom').length; bathN += plan.rooms.filter((q) => q.kind === 'bath').length;
    // columns and bearing walls follow the bands and columns of the plan (structure.js reads them)
    const q = P.mrr(P.regionPts(m.shapes)), lines = { xs: [-q.w / 2, q.w / 2], ys: [-q.d / 2, q.d / 2] }, put = (p, along) => { const l = P.rot(pl(p), q.c, -q.angle), x = l[0] - q.c[0], y = l[1] - q.c[1], a = Math.abs(u[0] * Math.cos(q.angle) + u[1] * Math.sin(q.angle)) > 0.7; if (a === along) lines.xs.push(x); else lines.ys.push(y); };
    for (const x of [g.a, g.a + g.h, ...(g.n === 4 ? [g.a + g.h + g.s] : [])]) if (x < g.W - 0.5) put([x, 0], true); for (const y of [g.f, g.f + g.m]) put([0, y], false);
    plan.columnGrid = { w: q.w, d: q.d, area: P.regionArea(m.shapes), xs: lines.xs.sort((s, t) => s - t), ys: lines.ys.sort((s, t) => s - t) };
    plans.push(plan);
  }
  if (issues.length) return no('rooms', { text: issues[0] });
  const shade = level ? { list: [], cars: 0 } : outsideOf(m, G, placeAt(0), H, working.get(plans[0]).raw.rooms.find((q) => q.id === 'hall').rects[0]);
  return { ok: true, plans, cars: shade.cars, asked: beds, all: beds - left, beds: bedN, baths: bathN, missing: [...missing], outside: shade.list, size, ...(lost.length ? { lost } : {}) };
}

/** A house cut at a floor stays one house: the upper part belongs to the lower one and goes on with the same plan. */
export function cutHouse(source, lower, upper, floor) {
  if (!source.wholeHome || source.use !== 'residential') return;
  upper.homeOf = source.homeOf || source.id; delete upper.plotBays;
  const w = source.homePlan; if (!w) return;
  const level = num(w.level, 0), of = Math.min(12, Math.max(level + source.floors, num(w.of, 0)));      // the most the server keeps
  lower.homePlan = { ...lower.homePlan, of }; upper.homePlan = { ...upper.homePlan, of, level: Math.min(10, level + floor) };
}
/** A house with another outline: its front wall is found again; cut in plan, the walls along the cut are shared walls. */
export function refrontHouse(source, m, cut = false) {
  const w = m.homePlan, r = source.shapes[0]?.outer, q = m.shapes[0]?.outer; if (!w || !r || !q) return;
  const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }, i = num(source.homePlan?.front, 0) % r.length, u = dir(r[i], r[(i + 1) % r.length]);
  const n = q.length, turn = (k) => { const d = dir(q[k], q[(k + 1) % n]); return d[0] * u[0] + d[1] * u[1]; }; let front = 0; for (let k = 1; k < n; k++) if (turn(k) > turn(front)) front = k;
  const inside = (k) => { const a = q[k % n], b = q[(k + 1) % n], d = dir(a, b); return P.inRegion([(a[0] + b[0]) / 2 + d[1] * 0.1, (a[1] + b[1]) / 2 - d[0] * 0.1], source.shapes); }, was = w.party || [false, false];
  w.front = front; if (cut && n === 4) w.party = [was[0] || inside(front + 3), was[1] || inside(front + 1)];
}
/** The ground part of a house was taken away or is no home any more: the lowest upper part is counted as the home. */
export function freeUpperParts(masses, id) {
  if (masses.some((m) => m.id === id && m.wholeHome && m.use === 'residential')) return;
  const [first, ...rest] = masses.filter((m) => m.homeOf === id && m.use === 'residential').sort((a, b) => a.base - b.base); if (!first) return;
  delete first.homeOf; for (const k of rest) k.homeOf = first.id;
}

/** What stands in the gardens: porch, shaded bays, terrace and pool. Drawn on the ground floor plan; not in any area. */
function outsideOf(m, G, place, H, hall) {
  const w = m.homePlan, out = [], fm = num(w.front_m, 0), rm = num(w.rear_m, 0), y0 = -WALL, y1 = G.D + WALL, put = (kind, label, b) => out.push({ kind, label, shape: P.norm({ outer: [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(place), holes: [] }) });
  // cars in front, clear of the way to the door
  const inside = H.garage > 0 && !H.missing.has('garage');       // a garage that does not fit takes no shaded bay away; beside one that does, a bay fits where the drive does not pass
  const x2 = G.a + G.h, sides = H.beside ? [[0, 2.5 * H.beside]] : [[0, G.a], ...(!inside && G.W - x2 > 2.6 ? [[x2, G.W]] : inside && G.s > 2.6 ? [[x2, x2 + G.s]] : [])], most = Math.max(0, num(m.plotBays, 0)); let cars = inside ? Math.min(H.garage, H.missing.has('garage2') ? 1 : 2) : 0;
  if (fm >= 1.5) put('porch', 'Porch', [H.beside ? 2.5 * H.beside + 0.1 : Math.max(G.a, hall[0]) + 0.2, y0 - Math.min(1.8, fm - 0.2), hall[2] - 0.1, y0]);
  if (fm >= 5) for (const [p, q] of sides) { const n = Math.min(Math.max(0, most - cars), Math.floor((q - p + 0.02) / 2.5)); if (n > 0) { put('parking', n > 1 ? `Shaded parking, ${n} cars` : 'Shaded parking', [p, y0 - 5, p + n * 2.5, y0]); cars += n; } }
  if (rm >= 2.4) { const td = Math.min(2.4, rm * 0.42), end = G.n === 2 ? G.W : G.a + G.h; put('terrace', 'Terrace', [0.2, y1, end - 0.2, y1 + td]); if (w.pool && rm - td >= 2.4) put('pool', 'Pool', [0.8, y1 + td + 0.3, Math.min(end - 0.4, 0.8 + 7), y1 + rm - 0.6]); }
  return { list: out, cars };
}
export const planKind = (m) => (m?.homePlan && m.wholeHome && m.use === 'residential' ? 'house' : m?.officePlan && m.use === 'office' ? 'office' : null);
