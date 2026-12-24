// T-059: Where rain water collects on the plot (first-look priority-flood screening).
// Pure calculation module — no drains, pipes, or time-dependent infiltration.
// Result is never used in any check, cost, or report.
import * as P from './poly.js';
import { heightAt } from './terrain.js';
import { entryDoor } from './door-access.js';

export const RAIN_HONEST_LIMIT =
  'First look only. It has no drains, pipes or infiltration over time, does not count water that comes from outside the plot, and is not a drainage design.';
export const RAIN_FLAT_MESSAGE =
  'The ground is flat in this project, so this view cannot show where water collects.';

/** Editable starting runoff shares (0..1) — all explicitly marked as assumptions. */
export const RUNOFF_ASSUMPTIONS = Object.freeze({
  paving:   { value: 0.90, source: 'assumption' },
  road:     { value: 0.90, source: 'assumption' },
  roof:     { value: 0.95, source: 'assumption' },
  gravel:   { value: 0.50, source: 'assumption' },
  lawn:     { value: 0.25, source: 'assumption' },
  planting: { value: 0.20, source: 'assumption' },
});

const D8_X = [1, 1, 0, -1, -1, -1, 0, 1];
const D8_Y = [0, 1, 1, 1, 0, -1, -1, -1];

class MinHeap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    let i = this.k.length;
    this.k.push(key); this.v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.k[p] <= key) break;
      this.k[i] = this.k[p]; this.v[i] = this.v[p];
      i = p;
    }
    this.k[i] = key; this.v[i] = val;
  }
  pop() {
    const topV = this.v[0];
    const lastK = this.k.pop(), lastV = this.v.pop();
    if (this.k.length > 0) {
      this.k[0] = lastK; this.v[0] = lastV;
      let i = 0; const n = this.k.length;
      while (true) {
        let s = i, l = (i << 1) + 1, r = l + 1;
        if (l < n && this.k[l] < this.k[s]) s = l;
        if (r < n && this.k[r] < this.k[s]) s = r;
        if (s === i) break;
        const tk = this.k[i], tv = this.v[i];
        this.k[i] = this.k[s]; this.v[i] = this.v[s];
        this.k[s] = tk; this.v[s] = tv;
        i = s;
      }
    }
    return topV;
  }
}

/**
 * Pure priority-flood + mass-conserving basin fill on a regular grid.
 * About 10 ms for the largest grid, so it runs on the page itself.
 */
export function solveRainGrid({ nx, ny, dx, x0, y0, inPlot, building, z, runoff, rainMm, roofRunoff = 0.95 }) {
  const N = nx * ny;
  const rainM = Math.max(0, Number(rainMm) || 0) / 1000;
  const cellArea = dx * dx;

  // Check if ground is flat across open-plot cells
  let minZ = Infinity, maxZ = -Infinity, openCount = 0;
  for (let i = 0; i < N; i++) {
    if (inPlot[i] && !building[i]) {
      openCount++;
      if (z[i] < minZ) minZ = z[i];
      if (z[i] > maxZ) maxZ = z[i];
    }
  }
  if (!openCount || maxZ - minZ < 0.02) {
    return { flat: true, message: RAIN_FLAT_MESSAGE, nx, ny, dx, x0, y0 };
  }

  // 1. Water in, kept by surfaces, and effective runoff (routing roof water to building drip edge)
  const eff = new Float64Array(N);
  let waterInM3 = 0;
  let keptM3 = 0;
  let leavingM3 = 0;

  // Map every building cell to its nearest open-plot edge cell via multi-source BFS
  const nearestOpen = new Int32Array(N).fill(-1);
  const bfsQ = new Int32Array(N);
  let qHead = 0, qTail = 0;
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      const i = y * nx + x;
      if (inPlot[i] && !building[i]) {
        nearestOpen[i] = i;
        bfsQ[qTail++] = i;
      }
    }
  }
  while (qHead < qTail) {
    const u = bfsQ[qHead++];
    const ux = u % nx, uy = (u - ux) / nx;
    for (let d = 0; d < 8; d++) {
      const vx = ux + D8_X[d], vy = uy + D8_Y[d];
      if (vx < 0 || vx >= nx || vy < 0 || vy >= ny) continue;
      const v = vy * nx + vx;
      if (inPlot[v] && building[v] && nearestOpen[v] === -1) {
        nearestOpen[v] = nearestOpen[u];
        bfsQ[qTail++] = v;
      }
    }
  }

  for (let i = 0; i < N; i++) {
    if (!inPlot[i]) continue;
    const cellIn = cellArea * rainM;
    waterInM3 += cellIn;
    if (building[i]) {
      const rc = Math.max(0, Math.min(1, roofRunoff));
      keptM3 += cellIn * (1 - rc);
      const tgt = nearestOpen[i];
      if (tgt >= 0) eff[tgt] += cellIn * rc;
      else leavingM3 += cellIn * rc;
    } else {
      const rc = Math.max(0, Math.min(1, runoff[i]));
      keptM3 += cellIn * (1 - rc);
      eff[i] += cellIn * rc;
    }
  }

  // 2. Priority-Flood from open-plot boundary cells
  const visited = new Uint8Array(N);
  const fill = new Float64Array(N);
  const parent = new Int32Array(N).fill(-1); // -1 means exits plot boundary
  const heap = new MinHeap(), popped = new Int32Array(N);      // popped: order in which the flood reached a cell, outlets first
  let turn = 0;

  const isOpen = (i) => inPlot[i] && !building[i];
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      const i = y * nx + x;
      if (!isOpen(i)) continue;
      let onEdge = (x === 0 || x === nx - 1 || y === 0 || y === ny - 1);
      if (!onEdge) {
        for (let d = 0; d < 4; d++) {
          const j = (y + D8_Y[d * 2]) * nx + (x + D8_X[d * 2]);
          if (!inPlot[j]) { onEdge = true; break; }
        }
      }
      if (onEdge) {
        visited[i] = 1;
        fill[i] = z[i];
        parent[i] = -1;
        heap.push(z[i], i);
      }
    }
  }

  while (heap.size > 0) {
    const u = heap.pop();
    popped[u] = turn++;
    const ux = u % nx, uy = (u - ux) / nx;
    const fu = fill[u];
    for (let d = 0; d < 8; d++) {
      const vx = ux + D8_X[d], vy = uy + D8_Y[d];
      if (vx < 0 || vx >= nx || vy < 0 || vy >= ny) continue;
      const v = vy * nx + vx;
      if (!isOpen(v) || visited[v]) continue;
      visited[v] = 1;
      fill[v] = z[v] < fu ? fu : z[v];
      parent[v] = u;
      heap.push(fill[v], v);
    }
  }

  // 3. Group connected depressed cells (fill > z) with the same spill level into basins. Two hollows that touch but
  // spill at different heights are two basins: the upper one runs over into the lower one
  const basinOf = new Int32Array(N).fill(-1);
  const basins = [];
  const stack = [];
  for (let i = 0; i < N; i++) {
    if (!isOpen(i) || basinOf[i] !== -1 || !(fill[i] > z[i] + 1e-7)) continue;
    const bid = basins.length;
    const cells = [];
    let cap = 0, minZb = Infinity, first = i;
    stack.push(i);
    basinOf[i] = bid;
    while (stack.length) {
      const u = stack.pop();
      cells.push(u);
      cap += Math.max(0, fill[u] - z[u]) * cellArea;
      if (z[u] < minZb) minZb = z[u];
      if (popped[u] < popped[first]) first = u;
      const ux = u % nx, uy = (u - ux) / nx;
      for (let d = 0; d < 8; d++) {
        const vx = ux + D8_X[d], vy = uy + D8_Y[d];
        if (vx < 0 || vx >= nx || vy < 0 || vy >= ny) continue;
        const v = vy * nx + vx;
        if (isOpen(v) && basinOf[v] === -1 && fill[v] === fill[i] && fill[v] > z[v] + 1e-7) {
          basinOf[v] = bid;
          stack.push(v);
        }
      }
    }
    basins.push({ id: bid, cells, cap, minZ: minZb, maxFill: fill[i], first: popped[first], spillExit: parent[first], inflow: 0 });      // it runs over where the flood came in
  }

  // Route a volume starting at cell `startCell` until it hits a basin or exits the plot
  const routeDown = (startCell, vol) => {
    if (vol <= 0) return;
    let cur = startCell;
    let guard = 0;
    while (cur >= 0 && guard++ < N) {
      const b = basinOf[cur];
      if (b !== -1) { basins[b].inflow += vol; return; }
      cur = parent[cur];
    }
    leavingM3 += vol;
  };

  for (let i = 0; i < N; i++) {
    if (!isOpen(i) || eff[i] <= 0) continue;
    routeDown(i, eff[i]);
  }

  // A basin only runs over into cells the flood reached earlier, so in this order nothing arrives after its turn
  const order = basins.slice().sort((a, b) => b.first - a.first);
  const depth = new Float32Array(N);
  let pooledM3 = 0;
  let maxDepth = 0;

  for (const b of order) {
    if (b.inflow <= 0) continue;
    if (b.inflow >= b.cap) {
      for (const u of b.cells) {
        const d = Math.max(0, fill[u] - z[u]);
        depth[u] = d;
        if (d > maxDepth) maxDepth = d;
      }
      pooledM3 += b.cap;
      const overflow = b.inflow - b.cap;
      if (overflow > 1e-9) {
        if (b.spillExit >= 0) routeDown(b.spillExit, overflow);
        else leavingM3 += overflow;
      }
    } else {
      // Binary search exact water surface elevation `w` matching b.inflow
      let lo = b.minZ, hi = b.maxFill;
      for (let it = 0; it < 36; it++) {
        const mid = 0.5 * (lo + hi);
        let vol = 0;
        for (const u of b.cells) {
          const capZ = mid < fill[u] ? mid : fill[u];
          if (capZ > z[u]) vol += (capZ - z[u]) * cellArea;
        }
        if (vol < b.inflow) lo = mid; else hi = mid;
      }
      const w = 0.5 * (lo + hi);
      for (const u of b.cells) {
        const capZ = w < fill[u] ? w : fill[u];
        const d = capZ > z[u] ? capZ - z[u] : 0;
        depth[u] = d;
        if (d > maxDepth) maxDepth = d;
      }
      pooledM3 += b.inflow;
    }
  }

  // Sample flow direction arrows on a clean stride
  const stride = Math.max(3, Math.round(Math.max(nx, ny) / 14));
  const arrows = [];
  for (let y = Math.floor(stride / 2); y < ny; y += stride) {
    for (let x = Math.floor(stride / 2); x < nx; x += stride) {
      const i = y * nx + x;
      if (!isOpen(i)) continue;
      if (depth[i] > 0.005) continue;                       // standing water has no arrow
      let p = -1, drop = 0;                                  // downhill on the real ground
      for (let d = 0; d < 8; d++) {
        const ax = x + D8_X[d], ay = y + D8_Y[d], q = ay * nx + ax;
        if (ax < 0 || ax >= nx || ay < 0 || ay >= ny || !isOpen(q)) continue;
        const fall = (z[i] - z[q]) / Math.hypot(D8_X[d], D8_Y[d]);
        if (fall > drop + 1e-9) { drop = fall; p = q; }
      }
      if (p < 0) continue;
      const px = p % nx, py = (p - px) / nx;
      const vx = px - x, vy = py - y;
      const len = Math.hypot(vx, vy) || 1;
      arrows.push({
        x: x0 + (x + 0.5) * dx,
        y: y0 + (y + 0.5) * dx,
        z: z[i],
        dx: vx / len,
        dy: vy / len,
      });
    }
  }

  return {
    flat: false,
    nx, ny, dx, x0, y0,
    depth,
    z,
    inPlot,
    building,
    arrows,
    waterInM3,
    pooledM3,
    leavingM3,
    keptM3,
    maxDepthM: maxDepth,
    basinCount: basins.length,
    honestLimit: RAIN_HONEST_LIMIT,
  };
}

/** Map landscape zone kind to one of the 6 runoff assumption keys. */
function surfaceKeyForZone(kind) {
  if (kind === 'road') return 'road';
  if (kind === 'paving' || kind === 'play' || kind === 'pool_deck') return 'paving';
  if (kind === 'lawn') return 'lawn';
  if (kind === 'planting') return 'planting';
  if (kind === 'water') return 'paving';
  return 'gravel';
}

/**
 * Prepare the grid from the project and its computed design D.
 */
export function buildRainGridInput(project, D, { rainMm, runoff = {}, maxCells = 100 } = {}) {
  const terrain = D?.gradedTerrain || project?.site?.terrain || null;
  if (!terrain || !D?.plot?.length) {
    return { flat: true, message: RAIN_FLAT_MESSAGE };
  }
  const bb = P.bbox(P.regionPts(D.plot));
  const w = Math.max(1, bb.x1 - bb.x0);
  const h = Math.max(1, bb.y1 - bb.y0);
  const nMax = Math.max(10, Math.min(100, maxCells));
  const dx = Math.max(w, h) / nMax;
  const nx = Math.max(4, Math.min(nMax, Math.ceil(w / dx)));
  const ny = Math.max(4, Math.min(nMax, Math.ceil(h / dx)));
  const N = nx * ny;

  const rVals = {
    paving: runoff.paving ?? RUNOFF_ASSUMPTIONS.paving.value,
    road: runoff.road ?? RUNOFF_ASSUMPTIONS.road.value,
    roof: runoff.roof ?? RUNOFF_ASSUMPTIONS.roof.value,
    gravel: runoff.gravel ?? RUNOFF_ASSUMPTIONS.gravel.value,
    lawn: runoff.lawn ?? RUNOFF_ASSUMPTIONS.lawn.value,
    planting: runoff.planting ?? RUNOFF_ASSUMPTIONS.planting.value,
  };

  const inPlot = new Uint8Array(N);
  const building = new Uint8Array(N);
  const z = new Float64Array(N);
  const runoffArr = new Float64Array(N);

  const fp = D.footprintRegion || [];
  const zones = (D.landscape?.zones || []).filter((zn) => zn.level !== 'roof' && zn.region?.length);

  for (let j = 0; j < ny; j++) {
    const cy = bb.y0 + (j + 0.5) * dx;
    for (let i = 0; i < nx; i++) {
      const cx = bb.x0 + (i + 0.5) * dx;
      const idx = j * nx + i;
      if (!P.inRegion([cx, cy], D.plot)) continue;
      inPlot[idx] = 1;
      z[idx] = heightAt(terrain, cx, cy);
      if (fp.length && P.inRegion([cx, cy], fp)) {
        building[idx] = 1;
        runoffArr[idx] = rVals.roof;
      } else {
        let sk = 'gravel';
        for (let k = zones.length - 1; k >= 0; k--) {
          if (P.inRegion([cx, cy], zones[k].region)) { sk = surfaceKeyForZone(zones[k].kind); break; }
        }
        runoffArr[idx] = rVals[sk] ?? rVals.gravel;
      }
    }
  }

  return {
    flat: false,
    nx, ny, dx, x0: bb.x0, y0: bb.y0,
    inPlot, building, z, runoff: runoffArr,
    rainMm: Number(rainMm) || 0,
    roofRunoff: rVals.roof,
  };
}

/** Look up pooled water depth (m) at a plan point [x, y] from a solved rain result. */
export function depthAtPoint(res, pt) {
  if (!res || res.flat || !res.depth || !pt) return 0;
  const i = Math.floor((pt[0] - res.x0) / res.dx);
  const j = Math.floor((pt[1] - res.y0) / res.dx);
  if (i < 0 || i >= res.nx || j < 0 || j >= res.ny) return 0;
  // Check cell and immediate open neighbors (entrances sit right on building edge)
  let best = res.depth[j * res.nx + i] || 0;
  for (let d = 0; d < 8; d++) {
    const ni = i + D8_X[d], nj = j + D8_Y[d];
    if (ni < 0 || ni >= res.nx || nj < 0 || nj >= res.ny) continue;
    const v = res.depth[nj * res.nx + ni] || 0;
    if (v > best) best = v;
  }
  return best;
}

/** List building entrances and basement ramps standing in pooled water (> 5 mm). */
export function findWetAccessPoints(project, D, res) {
  if (!res || res.flat) return [];
  const wet = [];
  for (const [idx, x] of (D?.masses || []).entries()) {
    const m = x?.m;
    if (!m) continue;
    let pt = null;
    try {
      const door = entryDoor(m);
      if (door && !door.error && Number.isFinite(door.x) && Number.isFinite(door.y)) {
        pt = [door.x, door.y];
      }
    } catch (_) {}
    if (!pt && m.shapes?.[0]?.outer?.length >= 2) {
      const r = m.shapes[0].outer;
      pt = [(r[0][0] + r[1][0]) / 2, (r[0][1] + r[1][1]) / 2];
    }
    if (pt) {
      const d = depthAtPoint(res, pt);
      if (d > 0.005) {
        wet.push({
          kind: 'entrance',
          label: m.name || `Building ${idx + 1}`,
          point: pt,
          depthM: d,
        });
      }
    }
  }
  const pPts = project?.parking?.entry;
  if (Array.isArray(pPts) && pPts.length >= 2 && Array.isArray(pPts[0]) && pPts[0].length === 2) {
    const d = depthAtPoint(res, pPts[0]);
    if (d > 0.005) {
      wet.push({
        kind: 'ramp',
        label: 'Basement ramp entry',
        point: pPts[0],
        depthM: d,
      });
    }
  }
  return wet.sort((a, b) => b.depthM - a.depthM);
}

/** Full synchronous run helper (used in Node unit tests and fallback). */
export function computeRainWater(project, D, opts = {}) {
  const input = buildRainGridInput(project, D, opts);
  if (input.flat) return { flat: true, message: input.message, wetAccess: [], honestLimit: RAIN_HONEST_LIMIT };
  const solved = solveRainGrid(input);
  if (solved.flat) return { ...solved, wetAccess: [], honestLimit: RAIN_HONEST_LIMIT };
  solved.wetAccess = findWetAccessPoints(project, D, solved);
  return solved;
}
