// Sets out the rooms of one apartment. Used only through apartment-rooms.js, which documents the result.
//
// Method. The home is looked at from each of its four sides in turn, with the entry side at the bottom (v = 0) and a
// window wall at the top. Across the home stand columns: one living room column and, to its left and right, bedroom
// columns; an end column may instead hold bedrooms stacked along the side wall when that wall has daylight. Behind the
// bedrooms, away from the window, stand the bathrooms, with a passage in between where a bedroom or bathroom would
// otherwise only be reached through another room. Entry hall and kitchen stand behind the living room. Every
// arrangement is measured on a coarse grid; the best few are cut to the home's real outline and measured again.
// All sizes in this file are metres.
import * as P from './poly.js';

/** Code minimums used while planning (sources in apartment-rooms.js, DBC_ROOMS). */
const BED_DIM = 3.0, BED_AREA = 10.5, KIT_DIM = 1.8, KIT_AREA = 5.4;
/** Planning sizes of this concept tool (not code values). */
export const PLAN_SIZES = { hall: 1.5, passage: 1.1, bath: 2.2, bay: 2.4, bedDeep: 5.4, bedWide: 4.2 };
const CELL = 0.2, PAD = 7;                       // grid cell, and grid margin around the home (cells)
const FREE = 0, HOME = 1, PARTY = 2, CORRIDOR = 3, CORE = 4;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------- grid

function paint(grid, nx, ny, shapes, x0, y0, value) {
  for (const s of shapes) {
    const rings = [s.outer, ...(s.holes || [])];
    let lo = Infinity, hi = -Infinity;
    for (const p of s.outer) { if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; }
    const j0 = Math.max(0, Math.floor((lo - y0) / CELL)), j1 = Math.min(ny - 1, Math.ceil((hi - y0) / CELL));
    for (let j = j0; j <= j1; j++) {
      const y = y0 + (j + 0.5) * CELL + 1e-7, xs = [];
      for (const r of rings) for (let i = 0, n = r.length; i < n; i++) {
        const a = r[i], b = r[(i + 1) % n];
        if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] - x0) / CELL - 0.5)), i1 = Math.min(nx - 1, Math.ceil((xs[k + 1] - x0) / CELL - 0.5) - 1);
        for (let i = i0; i <= i1; i++) grid[j * nx + i] = value;
      }
    }
  }
}

/** The home and what surrounds it, seen from one side: u along the entry side, v from it towards the opposite wall. */
function viewFrom(side, home, around, b) {
  const map = side === 'bottom' ? (p) => [p[0] - b.x0, p[1] - b.y0] : side === 'top' ? (p) => [b.x1 - p[0], b.y1 - p[1]]
    : side === 'left' ? (p) => [b.y1 - p[1], p[0] - b.x0] : (p) => [p[1] - b.y0, b.x1 - p[0]];
  const back = side === 'bottom' ? (q) => [b.x0 + q[0], b.y0 + q[1]] : side === 'top' ? (q) => [b.x1 - q[0], b.y1 - q[1]]
    : side === 'left' ? (q) => [b.x0 + q[1], b.y1 - q[0]] : (q) => [b.x1 - q[1], b.y0 + q[0]];
  const along = side === 'bottom' || side === 'top', W = along ? b.w : b.h, D = along ? b.h : b.w;
  const nx = Math.ceil(W / CELL) + 2 * PAD, ny = Math.ceil(D / CELL) + 2 * PAD, x0 = -PAD * CELL, y0 = -PAD * CELL;
  const grid = new Uint8Array(nx * ny), shape = P.mapRegion(home, map);
  for (const [shapes, value] of around) paint(grid, nx, ny, P.mapRegion(shapes, map), x0, y0, value);
  paint(grid, nx, ny, shape, x0, y0, HOME);
  const at = (i, j) => (i < 0 || j < 0 || i >= nx || j >= ny ? FREE : grid[j * nx + i]);
  // daylight needs open air next to the wall and a metre beyond it, not a gap between two homes
  const open = (i, j, di, dj) => at(i + 2 * di, j + 2 * dj) === FREE && at(i + 5 * di, j + 5 * dj) === FREE;
  const top = new Float64Array(nx).fill(NaN), bot = new Float64Array(nx).fill(NaN), lit = new Uint8Array(nx), door = new Uint8Array(nx);
  for (let i = 0; i < nx; i++) {
    let best = 0, s = -1;
    for (let j = 0; j <= ny; j++) {
      if (j < ny && at(i, j) === HOME) { if (s < 0) s = j; continue; }
      if (s >= 0 && j - s > best) { best = j - s; bot[i] = y0 + s * CELL; top[i] = y0 + j * CELL; lit[i] = open(i, j - 1, 0, 1) ? 1 : 0; door[i] = at(i, s - 2); }
      s = -1;
    }
  }
  const col = (u) => clamp(Math.floor((u - x0) / CELL), 0, nx - 1), row = (v) => clamp(Math.floor((v - y0) / CELL), 0, ny - 1);
  let reach = new Map(), loose = false;       // loose: columns may run past a slanted or stepped wall by a third of their width
  const setLoose = (on) => { loose = on; reach = new Map(); };
  const daylight = lit.reduce((t, x) => t + x, 0) * CELL;
  /** Lower and upper end of the home within a column of it, and how much of its top is a window wall. */
  const column = (u0, u1) => {
    const key = `${Math.round(u0 * 10)}_${Math.round(u1 * 10)}`;
    if (reach.has(key)) return reach.get(key);
    const t = [], q = []; let light = 0;
    for (let i = col(u0 + 0.05); i <= col(u1 - 0.05); i++) if (top[i] === top[i]) { t.push(top[i]); q.push(bot[i]); if (lit[i]) light += CELL; }
    let out = null;
    if (t.length) {
      t.sort((x, y) => x - y); q.sort((x, y) => x - y);
      const n = t.length, k = Math.floor(n * (loose ? 0.35 : 0.12));
      out = { vt: Math.min(D, t[k]), vb: Math.max(0, q[n - 1 - k]), light, most: Math.min(D, t[n - 1 - k] - q[k]) };
    }
    reach.set(key, out);
    return out;
  };
  /** Length of daylight along the left (-1) or right (1) wall between two heights. */
  const sideLight = (dir, v0, v1) => {
    let len = 0;
    for (let j = row(v0 + 0.05); j <= row(v1 - 0.05); j++) {
      let i = dir < 0 ? 0 : nx - 1;
      while (i >= 0 && i < nx && at(i, j) !== HOME) i -= dir;
      if (i >= 0 && i < nx && open(i, j, dir, 0)) len += CELL;
    }
    return len;
  };
  /** Runs of corridor (or, failing that, core) along the bottom wall and along the two side walls. */
  const runs = (n, test, o) => { const out = []; let s = -1; for (let i = 0; i <= n; i++) { if (i < n && test(i)) { if (s < 0) s = i; } else if (s >= 0) { if ((i - s) * CELL >= 0.95) out.push([o + s * CELL, o + i * CELL]); s = -1; } } return out; };
  const sideDoor = (dir, value) => runs(ny, (j) => { let i = dir < 0 ? 0 : nx - 1; while (i >= 0 && i < nx && at(i, j) !== HOME) i -= dir; return i >= 0 && i < nx && at(i + 2 * dir, j) === value; }, y0);
  const contact = (value) => ({ bottom: runs(nx, (i) => door[i] === value, x0), left: sideDoor(-1, value), right: sideDoor(1, value) });
  let access = contact(CORRIDOR);
  if (!access.bottom.length && !access.left.length && !access.right.length) access = contact(CORE);
  // where the outline steps, a wall between two rooms is best placed
  const steps = [];
  for (let i = 1; i < nx; i++) if (top[i] === top[i] && top[i - 1] === top[i - 1] && (Math.abs(top[i] - top[i - 1]) > 0.5 || Math.abs(bot[i] - bot[i - 1]) > 0.5 || lit[i] !== lit[i - 1])) steps.push(x0 + i * CELL);
  // exact positions from the outline itself
  const ux = shape.flatMap((s) => s.outer.map((p) => p[0]));
  const exact = steps.map((u) => ux.reduce((m, x) => (Math.abs(x - u) < Math.abs(m - u) ? x : m), Infinity)).filter((x, i) => Math.abs(x - steps[i]) < 0.35);
  return { setLoose, daylight, side, W, D, nx, ny, x0, y0, grid, at, open, shape, back, column, sideLight, access, steps: [...new Set(exact.map((x) => Math.round(x * 1000) / 1000))], anyAccess: !!(access.bottom.length || access.left.length || access.right.length), lit, top, bot, col };
}

// ---------------------------------------------------------------- arrangements

/** Every way of standing the columns and rooms across one view. Returns lists of { kind, r: [u0, v0, u1, v1] }. */
function arrangements(V, N, baths, studio, turn) {
  const out = [], { W } = V, E = 3;                   // E: how far rooms run past the outline before they are cut to it
  // part of the width whose top wall has daylight; what stands left and right of it can only hold service rooms
  let a = 0, z = W;
  const litRuns = []; let s = -1;
  for (let i = 0; i <= V.nx; i++) { if (i < V.nx && V.lit[i]) { if (s < 0) s = i; } else if (s >= 0) { litRuns.push([V.x0 + s * CELL, V.x0 + i * CELL]); s = -1; } }
  const wide = litRuns.filter((r) => r[1] - r[0] >= PLAN_SIZES.bay - 0.05);
  if (!wide.length) return out;
  a = Math.max(0, wide[0][0]); z = Math.min(W, wide[wide.length - 1][1]);
  const near = (u) => V.steps.reduce((m, x) => (Math.abs(x - u) < Math.abs(m - u) ? x : m), Infinity);
  a = a < 0.7 ? 0 : (Math.abs(near(a) - a) < 0.35 ? near(a) : a); z = z > W - 0.7 ? W : (Math.abs(near(z) - z) < 0.35 ? near(z) : z);
  const spans = [[a, z]];
  if ((a > 0 || z < W)) spans.push([0, W]);
  const most = (dir) => Math.min(N, 3, Math.floor((V.sideLight(dir, 0, V.D) + 0.5) / 2));      // bedrooms a side wall can light
  const mostL = most(-1), mostR = most(1);
  for (const [A, Z] of spans) for (let sl = 0; sl <= mostL; sl++) for (let sr = 0; sr <= mostR && sr + sl <= N; sr++) for (let k = 0; k + sl + sr <= N; k++) {
    const m = N - sl - sr - k;
    if (sr > 3 || k > 2 && m > 2) continue;
    columns(V, A, Z, sl, k, m, sr, baths, studio, E, out, turn);
  }
  return out;
}

function columns(V, A, Z, sl, k, m, sr, baths, studio, E, out, turn) {
  const w = Z - A, nB = k + m, nS = (sl ? 1 : 0) + (sr ? 1 : 0);
  const all = V.column(A, Z);
  if (!all) return;
  // an L-shaped home is planned for its shallow part and for its deep part; each column then takes its own depth
  const depths = all.most - (all.vt - all.vb) > 1 ? [all.vt - all.vb, all.most] : [all.vt - all.vb];
  for (const whole of depths) for (const s of [(whole < 7 ? [1.8, 2.2] : [2.2, 2.6])[turn]]) for (const hp of nB ? [0, PLAN_SIZES.passage, 'open'] : [0]) {
    if (hp === 0 && (k > 1 || m > 1)) continue;
    const depthB = whole - s - (hp === 'open' ? 3.0 : hp);
    const deep = hp === 'open' ? clamp(depthB, 0, 4.2) : Math.min(depthB, PLAN_SIZES.bedDeep);
    if (nB && deep < BED_DIM - 0.02) continue;
    const wbMin = nB ? Math.max(BED_DIM, Math.ceil((BED_AREA / deep) * 20) / 20) : 0, dsMin = BED_DIM;
    const liveMin = hp === 'open' ? PLAN_SIZES.bay : BED_DIM;
    const slack = w - nB * wbMin - nS * dsMin - liveMin;
    if (slack < -0.02) continue;
    // share the spare width: living room up to about 4.2 m first, then bedrooms, then the living room again
    const shares = [];
    for (const goal of slack > 0.4 ? [3.6, 4.6] : [liveMin]) {
      const wl0 = Math.min(liveMin + slack, Math.max(liveMin, goal)), spare = Math.max(0, w - nB * wbMin - nS * dsMin - wl0), n = nB + nS;
      const grow = n ? Math.min(spare / n, PLAN_SIZES.bedWide - BED_DIM) : 0;
      shares.push([wbMin + (nB ? Math.min(grow, Math.max(0, PLAN_SIZES.bedWide - wbMin)) : 0), dsMin + grow]);
      if (!n) break;
    }
    for (const [wb, ds] of shares) for (const snap of V.steps.length ? [false, true] : [false]) {
      // column edges, left to right
      const widths = [...(sl ? [ds] : []), ...Array(k).fill(wb), null, ...Array(m).fill(wb), ...(sr ? [ds] : [])];
      const edges = [A]; let li = widths.indexOf(null);
      for (let i = 0; i < li; i++) edges.push(edges[i] + widths[i]);
      const right = [Z]; for (let i = widths.length - 1; i > li; i--) right.unshift(right[0] - widths[i]);
      const E0 = [...edges, ...right];
      if (snap) {
        for (let i = 1; i < E0.length - 1; i++) for (const x of V.steps) if (Math.abs(x - E0[i]) < 0.9) {
          const lo = i - 1 === li ? liveMin : BED_DIM, hi = i === li ? liveMin : BED_DIM;
          if (x - E0[i - 1] >= lo - 0.01 && E0[i + 1] - x >= hi - 0.01) { E0[i] = x; break; }
        }
      }
      fill(V, E0, li, { A, Z, sl, sr, k, m, s, hp, baths, studio, E, liveMin }, out);
    }
  }
}

function fill(V, e, li, o, out) {
  const { A, Z, sl, sr, s, hp, baths, studio, E } = o, n = e.length - 1, L0 = e[li], L1 = e[li + 1], h = L1 - L0 < 3.6 ? 1.2 : PLAN_SIZES.hall;
  const cols = []; for (let i = 0; i < n; i++) { const c = V.column(e[i], e[i + 1]); if (!c) return; cols.push({ ...c, u0: i === 0 && A === 0 ? -E : e[i], u1: i === n - 1 && Z === V.W ? V.W + E : e[i + 1], a: e[i], b: e[i + 1] }); }
  const T = V.D + E, live = cols[li], rooms = [], wet = [], circ = [];
  if (live.light < PLAN_SIZES.bay - 0.25) return;
  const isStack = (i) => (sl && i === 0) || (sr && i === n - 1);
  // --- bedroom columns
  for (let i = 0; i < n; i++) {
    if (i === li) continue;
    const c = cols[i], H = c.vt - c.vb, cw = c.b - c.a;
    if (isStack(i)) {
      const count = i === 0 ? sl : sr, dir = i === 0 ? -1 : 1, each = Math.max(BED_DIM, BED_AREA / cw);
      let rest = H - count * each;
      if (rest < -0.02) return;
      let tall = each, low = 0;
      if (rest >= 1.7) { low = Math.min(rest, 2.4); rest -= low; }
      tall += Math.min(rest / count, PLAN_SIZES.bedWide - BED_DIM);
      low = H - tall * count; if (low < 1.7) { tall += low / count; low = 0; }
      if (tall > 5.4) { tall = Math.min(tall, 5.4); low = H - tall * count; }
      for (let q = 0; q < count; q++) {
        const v1 = c.vt - q * tall, v0 = v1 - tall;
        if (V.sideLight(dir, v0, v1) < 1.2 && !(q === 0 && c.light >= 1.2)) return;
        rooms.push({ kind: 'bedroom', r: [c.u0, q === count - 1 && !low ? -E : v0, c.u1, q === 0 ? T : v1] });
      }
      if (low) stackWet(wet, c, -E, c.vb, c.vb + low, i < li ? 1 : -1);
      continue;
    }
    const left = i < li, first = left ? i === li - 1 : i === li + 1, last = left ? i === (sl ? 1 : 0) : i === n - 1 - (sr ? 1 : 0), ends = last && !first && !(left ? sl : sr);
    if (c.light < 1.2) return;
    if (first && H >= BED_DIM && H < s + BED_DIM) {
      // a shallow wing next to the living room: the bedroom takes all of it, the bathroom stands elsewhere
      if (H * cw < BED_AREA - 0.05) return;
      rooms.push({ kind: 'bedroom', r: [c.u0, -E, c.u1, T] });
      continue;
    }
    const pass = hp === 'open' ? 3.0 : hp;
    // bedroom depth, then what is left over behind it
    let base = c.vb + s, depth = c.vt - base - (ends ? 0 : pass);
    if (hp === 'open') depth = Math.min(depth, 4.2);
    else if (depth > PLAN_SIZES.bedDeep) depth = PLAN_SIZES.bedDeep;
    if (depth < BED_DIM - 0.02 || depth * cw < BED_AREA - 0.05) return;
    const v0 = c.vt - depth, p1 = v0, p0 = ends ? v0 : hp === 'open' ? base : v0 - pass;
    // an end bedroom may run past the passage, whose end wall holds its door
    rooms.push({ kind: 'bedroom', r: [c.u0, v0, c.u1, T] });
    if (!ends && pass) circ.push({ kind: hp === 'open' ? 'living' : 'passage', r: [c.u0, p0, c.u1, p1] });
    stackWet(wet, c, -E, c.vb, p0, left ? 1 : -1);
  }
  // --- living column: hall, kitchen and, where still missing, a bathroom behind the living room
  const depthL = live.vt - live.vb, sLive = clamp(Math.max(s, depthL - 3 * Math.min(live.light, L1 - L0) + 0.05), s, Math.max(s, Math.min(4.4, depthL - 3.0)));
  if (depthL - s < BED_DIM) return;
  const lowBy = (u0, u1, v1, u) => (u >= u0 - 0.01 && u <= u1 + 0.01 ? v1 : null);
  const halls = [];
  const addHall = (r, where) => { if (!halls.some((x) => Math.abs(x.r[0] - r[0]) < 0.15 && Math.abs(x.r[1] - r[1]) < 0.15)) halls.push({ r, where }); };
  const hw = PLAN_SIZES.hall;
  for (const [c0, c1] of V.access.bottom) {
    // in the living column, against either side of it or where the corridor is
    for (const u of [L0, L1 - h, clamp(c0, L0, L1 - h), clamp(c1 - h, L0, L1 - h)]) if (Math.min(c1, u + h) - Math.max(c0, u) >= 0.95) addHall([u, -E, u + h, live.vb + s], 'live');
    // behind a bedroom column that has a passage or the living room above its service rooms
    for (const w of wet) if (w.over) for (const u of [w.r[0] < 0 ? 0 : w.r[0], (w.r[2] > V.W ? V.W : w.r[2]) - hw, c0, c1 - hw]) if (u >= w.a - 0.01 && u + hw <= w.b + 0.01 && Math.min(c1, u + hw) - Math.max(c0, u) >= 0.95) addHall([u, -E, u + hw, w.r[3]], 'wet');
  }
  for (const [runs, dir] of [[V.access.left, -1], [V.access.right, 1]]) for (const [v0, v1] of runs) {
    if (dir < 0 ? li !== 0 : li !== n - 1) continue;
    const hv = clamp(v0, live.vb, live.vt - 3);
    const y0 = hv - live.vb < 1.7 ? live.vb : hv, y1 = Math.max(y0 + 1.5, Math.min(v0 + 1.5, v1));
    if (y1 > live.vt - 2.4) continue;
    addHall(dir < 0 ? [-E, y0 === live.vb ? -E : y0, live.a + hw, y1] : [live.b - hw, y0 === live.vb ? -E : y0, V.W + E, y1], 'side');
  }
  if (!halls.length && !V.anyAccess) addHall([L0, -E, L0 + h, live.vb + s], 'live');
  for (const hall of halls) {
    const list = [...rooms], H = hall.r, wets = [];
    list.push({ kind: 'hall', r: H });
    for (const w of wet) {
      if (hall.where !== 'wet' || H[2] <= w.a + 0.01 || H[0] >= w.b - 0.01 || w.r[1] > -1) { wets.push(w); continue; }
      const l = H[0] - w.a, r = w.b - H[2];
      if (l >= 1.5) wets.push({ ...w, r: [w.r[0], w.r[1], H[0], w.r[3]], b: H[0] }); else if (l > 0.01) H[0] = w.r[0];
      if (r >= 1.5) wets.push({ ...w, r: [H[2], w.r[1], w.r[2], w.r[3]], a: H[2] }); else if (r > 0.01) H[2] = w.r[2];
    }
    // what is free along the bottom of the living column
    const top = live.vb + sLive, free = [];
    const cu0 = Math.max(H[0], live.a), cu1 = Math.min(H[2], live.b), sideLow = hall.where === 'side' && H[1] < live.vb;
    if (hall.where === 'live' || sideLow) {
      if (cu0 - live.a > 0.05) free.push([live.a, cu0]);
      if (live.b - cu1 > 0.05) free.push([cu1, live.b]);
    } else if (hall.where === 'side') { if (H[1] - live.vb >= 1.7) free.push([live.a, live.b]); }
    else free.push([live.a, live.b]);
    if (hall.where === 'live') H[3] = top;
    const kTop = hall.where === 'side' ? (sideLow ? Math.max(H[3], Math.min(top, live.vb + 2.6)) : Math.min(H[1], top)) : top;
    const ext = ([u0, u1]) => [u0 === live.a ? live.u0 : u0, u1 === live.b ? live.u1 : u1];
    const need = Math.max(0, 1 - wets.length);        // at least one bathroom always
    const more = wets.length < baths && wets.length ? baths - wets.length : 0;
    free.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]));
    const bands = [];
    for (const want of new Set([need, need + (more ? 1 : 0)])) for (const flip of want ? [false, true] : [false]) {
      const extra = [], room = free.map((f) => f.slice()); let left = want, kitchen = null;
      if (room.length === 2 && left && room[1][1] - room[1][0] >= 1.6) { const f = room.pop(); extra.push({ kind: 'bath', r: [ext(f)[0], -E, ext(f)[1], kTop] }); left--; }
      if (room.length && left) {
        const f = room[0], wd = f[1] - f[0], bw = wd >= 3.5 ? clamp(wd - 2.0, 1.7, 2.4) : wd >= 1.6 ? wd : 0;
        if (!bw) continue;
        const atLeft = flip ? f[0] !== live.a : f[0] === live.a, b0 = bw === wd ? f : atLeft ? [f[0], f[0] + bw] : [f[1] - bw, f[1]];
        const [x0, x1] = ext(b0);
        extra.push({ kind: 'bath', r: [x0, -E, x1, kTop] }); left--;
        room[0] = bw === wd ? null : atLeft ? [b0[1], f[1]] : [f[0], b0[0]];
      }
      if (left) continue;
      let f = room[0];
      if (f && f[1] - f[0] >= 1.6) {
        // a kitchen is at most 4.6 m long; the rest of the wall joins the living room as its dining end
        if (f[1] - f[0] > 5.2) f = Math.abs(f[0] - live.a) < 0.02 ? [f[0], f[0] + 4.6] : [f[1] - 4.6, f[1]];
        const [x0, x1] = ext(f); kitchen = { kind: 'kitchen', r: [x0, -E, x1, kTop] };
      } else {
        // no width left for a kitchen beside the hall: it stands above the bathroom, open to the room
        const b = extra.find((x) => x.kind === 'bath') || null, u0 = b ? Math.max(b.r[0], live.a) : live.a, u1 = b ? Math.min(b.r[2], live.b) : live.b;
        const kw = Math.min(u1 - u0, 3.0), kv0 = b || hall.where === 'live' ? kTop : live.vb;
        if (live.vt - kv0 - 1.8 < (studio ? 1.2 : 3.0)) { /* no kitchen fits */ }
        else kitchen = { kind: 'kitchen', r: (!b && hall.where === 'live') ? (cu0 > live.a + 0.05 ? [live.u0, kv0, live.a + kw, kv0 + 1.8] : [live.b - kw, kv0, live.u1, kv0 + 1.8]) : (u0 - live.a < 0.02 ? [live.u0, kv0, u0 + kw, kv0 + 1.8] : [u1 - kw, kv0, live.u1, kv0 + 1.8]) };
      }
      bands.push([...extra, ...(kitchen ? [kitchen] : [])]);
    }
    for (const band of bands) {
      const done = [...list, ...band, ...wets.map((x) => ({ kind: x.kind || 'bath', r: x.r })), ...circ.filter((x) => x.kind === 'passage'),
        { kind: studio ? 'studio' : 'living', r: [live.u0, -E, live.u1, T] }];
      const wings = circ.filter((x) => x.kind === 'living').map((x) => x.r);
      if (wings.length) done[done.length - 1].more = wings;
      // columns without daylight at the ends
      for (const [x0, x1, edge] of [[0, A, 0], [Z, V.W, 1]]) if (x1 - x0 >= 0.4) dead(V, done, x0, x1, edge, E);
      out.push(done);
    }
  }
}

/** Rooms without a window behind a bedroom: a bathroom and, where there is more depth, a dressing room or a laundry. */
function stackWet(wet, c, low, v0, v1, inner) {
  const z = v1 - v0, w = c.b - c.a;
  if (z < 1.4) return;
  const put = (kind, a, b, over, u0 = c.u0, u1 = c.u1, ua = c.a, ub = c.b) => wet.push({ kind, r: [u0, a, u1, b], a: ua, b: ub, over });
  const bath = (a, b, over) => {
    // a wide bathroom gives its inner end to a laundry
    if (w > 3.5 && b - a < 3) {
      const lw = Math.min(w - 2.3, 1.9);
      if (inner > 0) { put('bath', a, b, over, c.u0, c.b - lw, c.a, c.b - lw); put('store', a, b, over, c.b - lw, c.u1, c.b - lw, c.b); }
      else { put('bath', a, b, over, c.a + lw, c.u1, c.a + lw, c.b); put('store', a, b, over, c.u0, c.a + lw, c.a, c.a + lw); }
    } else put('bath', a, b, over);
  };
  if (z <= 3.0) bath(low, v1, true);
  else if (z <= 4.2) { put('store', low, v0 + z - 2.3, false); put('bath', v0 + z - 2.3, v1, true); }
  else if (z <= 5.6) { bath(low, v0 + z / 2, false); put(z / 2 > 2.2 ? 'bath' : 'dressing', v0 + z / 2, v1, true); }
  else { bath(low, v0 + 2.4, false); put('store', v0 + 2.4, v0 + 4, false); put('dressing', v0 + 4, v1, true); }
}

/** An end of the home whose far wall has no daylight: bathroom and laundry if it is wide enough, otherwise left to its neighbours. */
function dead(V, list, x0, x1, edge, E) {
  const c = V.column(x0, x1), w = x1 - x0;
  if (!c || w < 1.6 || c.vt - c.vb < 1.6) return;
  const u0 = edge ? x0 : -E, u1 = edge ? V.W + E : x1, H = c.vt - c.vb, at = list.length - 1;
  const add = (kind, a, b) => list.splice(at, 0, { kind, r: [u0, a, u1, b] });
  if (w > 3.2) { if (H < 3.2) add('bath', -E, V.D + E); return; }
  if (H <= 3) add('bath', -E, V.D + E);
  else if (H <= 5.4) { add('bath', -E, c.vb + H / 2); add(w * H / 2 > 5.5 ? 'bath' : 'store', c.vb + H / 2, V.D + E); }
  else add('bath', c.vt - 2.4, V.D + E);
}

// ---------------------------------------------------------------- quick measure on the grid

const CIRC = new Set(['hall', 'passage', 'living', 'studio']);
const WINDOWED = new Set(['bedroom', 'living', 'studio']);

/** What the quick score reads again and again: home cells counted from the grid's corner, side by side pairs of them, and the edge. */
function countsOf(V) {
  const { nx, ny, grid, at, open } = V, mx = nx + 1, cells = new Int32Array(mx * (ny + 1)), beside = new Int32Array(mx * (ny + 1)), above = new Int32Array(mx * (ny + 1)), edge = [];
  const home = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && grid[j * nx + i] === HOME ? 1 : 0;
  for (let j = 0; j < ny; j++) { let row = 0; for (let i = 0; i < nx; i++) { row += home(i, j); cells[(j + 1) * mx + i + 1] = cells[j * mx + i + 1] + row; } }
  for (let i = 0; i <= nx; i++) for (let j = 0; j < ny; j++) beside[(j + 1) * mx + i] = beside[j * mx + i] + (home(i - 1, j) & home(i, j));      // across the line left of column i, rows below j + 1
  for (let j = 0; j <= ny; j++) for (let i = 0; i < nx; i++) above[j * mx + i + 1] = above[j * mx + i] + (home(i, j - 1) & home(i, j));          // across the line under row j, columns left of i + 1
  for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const c = j * nx + i;
    if (grid[c] !== HOME) continue;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (grid[c + di + dj * nx] !== HOME) {
      const far = at(i + 2 * di, j + 2 * dj), is = far === CORRIDOR ? 1 : far === CORE ? 2 : open(i, j, di, dj) ? 3 : 0;
      if (is) edge.push(i, j, is);
    }
  }
  V.counts = { mx, cells, beside, above, edge: Int32Array.from(edge), col: new Int32Array(mx), row: new Int32Array(ny + 1), own: new Int8Array(4096) };
}

/** n times a step, added up one by one so that a count gives exactly the figure that adding cell by cell gives. */
const summed = (step) => { const t = [0]; return { of: (n) => { while (t.length <= n) t.push(t[t.length - 1] + step); return t[n]; } }; };
const AREAS = summed(CELL * CELL), LENGTHS = summed(CELL);

function quickScore(V, list, wantBeds) {
  if (!V.counts) countsOf(V);
  const { nx, ny, x0, y0 } = V, { mx, cells, beside, above, edge, col, row } = V.counts, n = list.length;
  // the rooms' sides cut the grid into a few blocks that each belong to one room; blocks are counted, not cells
  const rects = [], xs = [0], ys = [0];
  col.fill(0); row.fill(0); col[0] = col[nx] = row[0] = row[ny] = 1;
  for (let k = n - 1; k >= 0; k--) for (const r of list[k].more ? [list[k].r, ...list[k].more] : [list[k].r]) {
    const i0 = Math.max(PAD - 1, Math.round((r[0] - x0) / CELL)), i1 = Math.min(nx - PAD + 1, Math.round((r[2] - x0) / CELL)), j0 = Math.max(PAD - 1, Math.round((r[1] - y0) / CELL)), j1 = Math.min(ny - PAD + 1, Math.round((r[3] - y0) / CELL));
    if (i1 > i0 && j1 > j0) { rects.push(k, i0, i1, j0, j1); col[i0] = col[i1] = row[j0] = row[j1] = 1; }
  }
  // col and row now give the block that a column or row lies in
  let bx = 0, by = 0;
  for (let i = 1; i <= nx; i++) { if (col[i]) { bx++; xs.push(i); } col[i] = bx; }
  for (let j = 1; j <= ny; j++) { if (row[j]) { by++; ys.push(j); } row[j] = by; }
  const own = bx * by <= 4096 ? V.counts.own.fill(-1, 0, bx * by) : new Int8Array(bx * by).fill(-1);
  for (let q = 0; q < rects.length; q += 5) for (let j = row[rects[q + 3]]; j < row[rects[q + 4]]; j++) own.fill(rects[q], j * bx + col[rects[q + 1]], j * bx + col[rects[q + 2]]);      // the first room in the list is painted last
  const count = new Int32Array(n), sunny = new Int32Array(n), door = new Float64Array(n), pairs = new Int32Array(n * n), box = new Int32Array(4 * n);
  for (let k = 0; k < n; k++) { box[4 * k] = box[4 * k + 1] = 1e6; box[4 * k + 2] = box[4 * k + 3] = -1; }
  let none = 0;
  const inBlock = (a, b, c, d) => cells[d * mx + b] - cells[c * mx + b] - cells[d * mx + a] + cells[c * mx + a];
  for (let q = 0; q < by; q++) for (let p = 0; p < bx; p++) {
    let a = xs[p], b = xs[p + 1], c = ys[q], d = ys[q + 1];
    const k = own[q * bx + p], here = inBlock(a, b, c, d), right = p + 1 < bx ? own[q * bx + p + 1] : -1, up = q + 1 < by ? own[(q + 1) * bx + p] : -1;
    if (!here) continue;
    if (k < 0) { none += here; continue; }
    count[k] += here;
    if (right >= 0 && right !== k) pairs[k * n + right] += beside[d * mx + b] - beside[c * mx + b];
    if (up >= 0 && up !== k) pairs[k * n + up] += above[d * mx + b] - above[d * mx + a];
    if (here < (b - a) * (d - c)) {        // part of the block lies outside the home: how far the home reaches in it
      while (!inBlock(a, a + 1, c, d)) a++; while (!inBlock(b - 1, b, c, d)) b--;
      while (!inBlock(a, b, c, c + 1)) c++; while (!inBlock(a, b, d - 1, d)) d--;
    }
    const z = 4 * k;
    if (a < box[z]) box[z] = a; if (b - 1 > box[z + 2]) box[z + 2] = b - 1; if (c < box[z + 1]) box[z + 1] = c; if (d - 1 > box[z + 3]) box[z + 3] = d - 1;
  }
  for (let q = 0; q < edge.length; q += 3) { const k = own[row[edge[q + 1]] * bx + col[edge[q]]], is = edge[q + 2]; if (k < 0) continue; if (is === 1) door[k] += CELL; else if (is === 2) door[k] += CELL * 0.2; else sunny[k]++; }
  const area = Array.from(count, (v) => AREAS.of(v)), sun = Array.from(sunny, (v) => LENGTHS.of(v)), lost = AREAS.of(none);
  const adj = new Float64Array(n * n); for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) adj[a * n + b] = adj[b * n + a] = LENGTHS.of(pairs[a * n + b] + pairs[b * n + a]);
  const J = (a, b) => adj[a * n + b];
  let score = -lost * 8, beds = 0, publicBath = false;
  const reach = new Set(), hall = list.findIndex((x) => x.kind === 'hall');
  if (hall < 0 || !area[hall]) return -Infinity;
  score += door[hall] >= 0.95 ? 400 : door[hall] > 0.15 ? 200 : V.anyAccess ? -600 : 0;
  const queue = [hall]; reach.add(hall);
  while (queue.length) { const a = queue.pop(); for (let b = 0; b < n; b++) if (!reach.has(b) && CIRC.has(list[b].kind) && J(a, b) >= 0.9) { reach.add(b); queue.push(b); } }
  for (let k = 0; k < n; k++) {
    const kind = list[k].kind, z = 4 * k, bw = (box[z + 2] - box[z] + 1) * CELL, bh = (box[z + 3] - box[z + 1] + 1) * CELL, A = area[k];
    if (!A) { if (kind === 'bedroom') return -Infinity; continue; }
    let toCirc = 0; for (const c of reach) if (c !== k) toCirc = Math.max(toCirc, J(k, c));
    const full = A / (bw * bh);
    if (kind === 'bedroom') {
      const good = sun[k] >= 1.2 && A >= BED_AREA - 0.4 && Math.min(bw, bh) >= BED_DIM - 0.15 && toCirc >= 0.9;
      if (good) { beds++; score += 1000; } else score -= 150;
      score -= 40 * Math.max(0, Math.max(bw, bh) / Math.min(bw, bh) - 1.6) + 6 * Math.max(0, A - 19) + 9 * Math.max(0, 14 - A) + 60 * (1 - full);
    } else if (kind === 'living' || kind === 'studio') {
      if (sun[k] >= 2.2 && A >= (kind === 'studio' ? 12 : 10.5) && reach.has(k)) score += 700;
      if (Math.min(bw, bh) < BED_DIM - 0.15) score -= 300;
      score -= 30 * Math.max(0, Math.max(bw, bh) / Math.min(bw, bh) - 2) + 80 * (1 - full);
      if (kind === 'living') score -= 3 * Math.max(0, A - 40);
    } else if (kind === 'bath') {
      if (toCirc >= 0.8) publicBath = true;
      else if (!list.some((x, i) => (x.kind === 'bedroom' || x.kind === 'dressing') && J(k, i) >= 0.8)) score -= 250;
      score -= 12 * Math.max(0, A - 7) + (A < 3 ? 80 : 0) + 60 * (1 - full);
      if (Math.min(bw, bh) < 1.5) score -= 80;
    } else if (kind === 'kitchen') {
      score += toCirc >= 0.8 ? 150 : -100;
      if (A >= KIT_AREA && Math.min(bw, bh) >= KIT_DIM - 0.1) score += 25;
      score -= 5 * Math.max(0, A - 13) + 60 * (1 - full) + (Math.min(bw, bh) < 1.6 ? 80 : 0);
    } else if (kind === 'store') { if (toCirc < 0.8) score -= 40; score -= 30 * Math.max(0, A - 5) + 8; }
    else if (kind === 'dressing') score -= 30 + 10 * Math.max(0, A - 7);
    else if (kind === 'hall') score -= 12 * Math.max(0, A - 6);
    else if (kind === 'passage') score -= 4 * A;
  }
  score += publicBath ? 200 : 0;
  if (beds < wantBeds) score -= 50;
  return score;
}

/**
 * The best few arrangements of a home. home: its region in its own square frame; around: [[shapes, code]] in the same
 * frame (homes 2, corridor 3, cores 4); b: its bounding box. Returns [{ score, side, W, D, back, shape, rooms }], best first.
 * group: gives the sort of arrangement as a text; with it the best of every sort is returned (to choose from), not the best few.
 */
export function planCandidates(home, around, b, { beds, baths, studio }, keep = 5, group = null) {
  const found = [], views = ['bottom', 'top', 'left', 'right'].map((side) => viewFrom(side, home, around, b));
  const daylight = views.reduce((t, V) => t + V.daylight, 0);
  // fewer bedrooms are only tried where all of them cannot stand; without the window wall for them nothing is tried
  for (let n = beds; n >= 0; n--) for (const loose of [false, true]) {
    if (n && daylight < n * BED_DIM + PLAN_SIZES.bay - 0.5) continue;
    if (found.length && found.some((f) => f.score > 1000 * (n + (loose ? 0 : 1)) + 700)) break;
    for (const V of views) V.setLoose(loose);
    let any = false;
    const measure = (V, turn) => {
      const seen = new Set();
      for (const list of arrangements(V, n, baths, studio, turn)) {
        let h1 = 7, h2 = 11;                       // two hashes of the rooms' kinds and positions
        for (const x of list) {
          h1 = Math.imul(h1, 31) + x.kind.charCodeAt(0) * 128 + x.kind.charCodeAt(1) | 0;
          const r = x.r;
          for (let q = 0; q < 4; q++) { const v = r[q] < -1 ? -5 : Math.round(r[q] * 5); h1 = Math.imul(h1, 131) + v | 0; h2 = Math.imul(h2, 16777619) ^ v + h1; }
        }
        const key = h1 * 4294967296 + (h2 >>> 0);
        if (seen.has(key)) continue;
        seen.add(key);
        const score = quickScore(V, list, beds);
        if (score > -Infinity) { found.push({ score, V, list }); any = any || score > 1000 * n + 700; }
      }
    };
    for (const V of views) measure(V, 0);
    // the deeper row of bathrooms and kitchen is tried from the most promising side, or from all while none works
    const top = views.map((V) => ({ V, s: found.reduce((m, f) => (f.V === V && f.score > m ? f.score : m), -Infinity) })).sort((p, q) => q.s - p.s);
    for (const { V } of any ? top.slice(0, 1) : top) measure(V, 1);
  }
  found.sort((p, q) => q.score - p.score);
  const out = [], seen = new Set();
  for (const f of found) {
    const key = group ? group(f.list, f.V) : `${f.V.side}|${Math.round(f.score)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ score: f.score, side: f.V.side, W: f.V.W, D: f.V.D, back: f.V.back, shape: f.V.shape, rooms: f.list });
    if (out.length >= keep) break;
  }
  return out;
}
