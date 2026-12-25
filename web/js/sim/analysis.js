import { floorBase, bodyHeight, storeyHeight, buildingParts, roofElevation, floorUse, floorLayout } from '../parametric.js';
// Environmental analyses on the massing model. All are early-design estimates:
//   sun hours, daylight (VSC + average daylight factor), annual solar radiation (clear sky),
//   views (green / water / openness) and road traffic noise. Wind runs in wind.worker.js.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import * as P from '../poly.js';
import { wallAttenuationDb, pointSourceDb, lineSourceDb } from '../noise-sources.js';
import { sunVector, sunriseSunset, daysInMonth } from './sun.js';
import { massTop } from '../model.js';
import { heightAt } from '../terrain.js';

const tick = () => new Promise((r) => setTimeout(r, 0));

// ------------------------------------------------------------------ geometry for ray casting
export function buildBVH(masses, contextBuildings, terrainMesh) {
  const pos = [];
  if (terrainMesh) {
    const g = terrainMesh.geometry.index ? terrainMesh.geometry.toNonIndexed() : terrainMesh.geometry;
    const a = g.attributes.position.array;
    for (let i = 0; i < a.length; i++) pos.push(a[i]);
  }
  const addShape = (s, base, h) => {
    const sh = new THREE.Shape(s.outer.map((p) => new THREE.Vector2(p[0], p[1])));
    (s.holes || []).forEach((hh) => sh.holes.push(new THREE.Path(hh.map((p) => new THREE.Vector2(p[0], p[1])))));
    const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false });
    g.rotateX(-Math.PI / 2); g.translate(0, base, 0);
    const a = g.attributes.position.array;
    for (let i = 0; i < a.length; i++) pos.push(a[i]);
    g.dispose();
  };
  for (const m of masses) {
    for (const s of m.shapes) addShape(s,m.base,bodyHeight(m));
    for(const face of buildingParts(m).roof) for(let i=1;i<face.length-1;i++) for(const p of [face[0],face[i],face[i+1]]) pos.push(p[0],p[2],-p[1]);
  }
  for (const b of contextBuildings || []) if (b.outer && b.outer.length >= 3) addShape({ outer: b.outer, holes: b.holes || [] }, b.base || 0, b.ht || b.h || 10);
  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex([...Array(pos.length / 3).keys()]);
  return new MeshBVH(geo);
}
const _ray = new THREE.Ray();
function hitDist(bvh, o, d, far = 5000) {
  if (!bvh) return Infinity;
  _ray.origin.set(o[0], o[1], o[2]); _ray.direction.set(d[0], d[1], d[2]);
  const h = bvh.raycastFirst(_ray, THREE.DoubleSide, 0, far);
  return h ? h.distance : Infinity;
}

// ------------------------------------------------------------------ sample points
/** Is a world point inside another volume (hidden facade / covered roof)? */
function insideAny(masses, x, y, h, skip) {
  for (const m of masses) {
    if (m === skip) continue;
    if (h > m.base - 0.01 && h < roofElevation(m,[x,y]) + 0.01 && P.inRegion([x, y], m.shapes)) return true;
  }
  return false;
}
/**
 * Facade cells (one per ~cell m × floor), roof cells and open ground cells.
 * Each sample: {p:[x,h,-y] world, n:[nx,ny,nz], quad:[4 world pts], kind, area, mass}
 */
export function buildSamples(masses, D, opt = {}) {
  const cell = opt.cell || 3, gcell = opt.groundCell || 2.5;
  const S = [];
  const off = 0.15;
  for (const m of masses) {
    for (const s of m.shapes) {
      for (const r of [s.outer, ...(s.holes || [])]) {
        for (let i = 0; i < r.length; i++) {
          const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (L < 0.4) continue;
          const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, nx = uy, ny = -ux;   // outward (right) normal
          const n = Math.max(1, Math.round(L / cell));
          const rows = opt.rowsPerFloor ? m.floors : Math.max(1, Math.round((bodyHeight(m)) / cell));
          const rh = (bodyHeight(m)) / rows;
          for (let k = 0; k < n; k++) {
            const s0 = (k * L) / n, s1 = ((k + 1) * L) / n, sm = (s0 + s1) / 2;
            const px = a[0] + ux * sm, py = a[1] + uy * sm;
            for (let f = 0; f < rows; f++) {
              const h0 = opt.rowsPerFloor ? floorBase(m,f) : m.base+f*rh, h1 = h0+(opt.rowsPerFloor?storeyHeight(m,f):rh), hm=(h0+h1)/2;
              if (insideAny(masses, px + nx * 0.3, py + ny * 0.3, hm, m)) continue;
              const q = (t, h) => [a[0] + ux * t + nx * 0.06, h, -(a[1] + uy * t + ny * 0.06)];
              S.push({ kind: 'facade', p: [px + nx * off, hm, -(py + ny * off)], n: [nx, 0, -ny], quad: [q(s0, h0), q(s1, h0), q(s1, h1), q(s0, h1)], area: (s1 - s0) * (h1-h0), mass: m.id });
            }
          }
        }
      }
      // roof
      const b = P.bbox(s.outer), rc = Math.max(cell, 2);
      for (let x = b.x0 + rc / 2; x < b.x1; x += rc) for (let y = b.y0 + rc / 2; y < b.y1; y += rc) {
        const top=roofElevation(m,[x,y]);
        if (!P.inShape([x, y], s) || insideAny(masses, x, y, top + 0.05, m)) continue;
        const q = (dx, dy) => [x+dx,roofElevation(m,[x+dx,y+dy])+.08,-(y+dy)];
        const gx=(roofElevation(m,[x+.001,y])-roofElevation(m,[x-.001,y]))/.002, gy=(roofElevation(m,[x,y+.001])-roofElevation(m,[x,y-.001]))/.002;
        const normal=new THREE.Vector3(-gx,1,gy).normalize().toArray();
        S.push({ kind: 'roof', p: [x, top + off, -y], n: normal, quad: [q(-rc / 2, -rc / 2), q(rc / 2, -rc / 2), q(rc / 2, rc / 2), q(-rc / 2, rc / 2)], area: rc*rc*Math.sqrt(1+gx*gx+gy*gy), mass: m.id });
      }
    }
  }
  // open ground on the plot (and a ring around it if asked)
  const G = opt.groundRegion || D.openRegion;
  const gb = P.bbox(P.regionPts(G.length ? G : D.plot));
  for (let x = gb.x0 + gcell / 2; x < gb.x1; x += gcell) for (let y = gb.y0 + gcell / 2; y < gb.y1; y += gcell) {
    if (!P.inRegion([x, y], G)) continue;
    const q = (dx, dy) => [x + dx, 0.14, -(y + dy)];
    S.push({ kind: 'ground', p: [x, 0.5, -y], n: [0, 1, 0], quad: [q(-gcell / 2, -gcell / 2), q(gcell / 2, -gcell / 2), q(gcell / 2, gcell / 2), q(-gcell / 2, gcell / 2)], area: gcell * gcell, inPlot: true });
  }
  return S;
}

/** One receptor per home per floor: the middle of its window wall. */
export function unitReceptors(D) {
  const out = [];
  for (const x of D.masses) {
    for(let k=0;k<x.m.floors;k++) {
    if (!['residential', 'hotel'].includes(floorUse(x.m,k))) continue;
    const L=floorLayout(x,k);
    for (const u of L.units) {
      const f = u.facade; if (!f) continue;
        const h = floorBase(x.m,k) + storeyHeight(x.m,k)/2;
        out.push({ p: [f.p[0] + f.n[0] * 0.2, h, -(f.p[1] + f.n[1] * 0.2)], n: [f.n[0], 0, -f.n[1]], w: f.w, depth: L.depth, ftf: storeyHeight(x.m,k), area: u.area, type: u.type, mass: x.m.id, floor: k, unit: u.id });
      }
    }
  }
  return out;
}

// ------------------------------------------------------------------ sun hours
export async function sunHours(ctx, onProgress) {
  const { bvh, samples, lat, month, day, step = 0.25 } = ctx;
  const [sr, ss] = sunriseSunset(lat, month, day);
  const suns = [];
  for (let h = Math.ceil(sr / step) * step; h <= ss; h += step) { const v = sunVector(lat, month, day, h); if (v.alt > 0.03) suns.push([v.x, v.y, v.z]); }
  const vals = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    let n = 0;
    for (const d of suns) {
      if (s.n[0] * d[0] + s.n[1] * d[1] + s.n[2] * d[2] <= 0.01) continue;
      if (hitDist(bvh, s.p, d, 3000) === Infinity) n++;
    }
    vals[i] = n * step;
    if (i % 250 === 0) { onProgress?.(i / samples.length); await tick(); }
  }
  return { vals, maxPossible: suns.length * step };
}

// ------------------------------------------------------------------ sky integration (CIE overcast)
const SKY = (() => {
  const dirs = [];
  const nAlt = 9, nAz = 36;
  let Eh = 0;
  for (let i = 0; i < nAlt; i++) {
    const th = ((i + 0.5) / nAlt) * (Math.PI / 2), dth = Math.PI / 2 / nAlt;
    for (let j = 0; j < nAz; j++) {
      const ph = ((j + 0.5) / nAz) * 2 * Math.PI, dph = (2 * Math.PI) / nAz;
      const L = (1 + 2 * Math.sin(th)) / 3, dw = Math.cos(th) * dth * dph;
      const d = [Math.cos(th) * Math.sin(ph), Math.sin(th), -Math.cos(th) * Math.cos(ph)];
      dirs.push({ d, L, dw });
      Eh += L * Math.sin(th) * dw;
    }
  }
  return { dirs, Eh };
})();

/** VSC (%) on a vertical surface and the sky view factor. */
export function skyAt(bvh, p, n) {
  let vis = 0, svf = 0, svfAll = 0;
  for (const s of SKY.dirs) {
    const c = n[0] * s.d[0] + n[1] * s.d[1] + n[2] * s.d[2];
    if (c <= 0) continue;
    const w = s.L * c * s.dw;
    const free = hitDist(bvh, p, s.d, 2000) === Infinity;
    if (free) vis += w;
    svfAll += c * s.dw; if (free) svf += c * s.dw;
  }
  return { vsc: (100 * vis) / SKY.Eh, svf: svfAll ? (svf / svfAll) * (n[1] > 0.9 ? 1 : 0.5) : 0 };
}

export async function daylight(ctx, onProgress) {
  const { bvh, samples, receptors, project } = ctx;
  const fac = samples.filter((s) => s.kind === 'facade');
  const vals = new Float32Array(samples.length).fill(NaN);
  let pass = 0;
  for (let i = 0, k = 0; i < samples.length; i++) {
    const s = samples[i];
    if (s.kind !== 'facade') continue;
    vals[i] = skyAt(bvh, s.p, s.n).vsc;
    if (vals[i] >= project.rules.min_vsc) pass++;
    if (++k % 120 === 0) { onProgress?.(0.7 * k / fac.length); await tick(); }
  }
  // homes: average daylight factor estimate (BRE: ADF = T·Aw·θ·M / (A·(1−R²)))
  const T = 0.68, M = 0.9, R = 0.5, wwr = project.units.wwr / 100;
  const units = [];
  for (let i = 0; i < receptors.length; i++) {
    const u = receptors[i];
    const { vsc } = skyAt(bvh, u.p, u.n);
    const theta = Math.max(0, Math.min(90, (90 * vsc) / 39.6));
    const w = Math.max(2.5, u.w), d = Math.max(3, Math.min(u.depth, u.area / w)), h = u.ftf - 0.35;
    const Aw = wwr * w * h, A = 2 * (w * d + w * h + d * h);
    const adf = (T * Aw * theta * M) / (A * (1 - R * R));
    units.push({ ...u, vsc, adf });
    if (i % 80 === 0) { onProgress?.(0.7 + 0.3 * i / receptors.length); await tick(); }
  }
  const okU = units.filter((u) => u.adf >= project.rules.min_adf).length;
  return {
    vals, units,
    vscPassShare: fac.length ? (100 * pass) / fac.length : 0,
    adfPassShare: units.length ? (100 * okU) / units.length : 0,
    avgAdf: units.length ? units.reduce((t, u) => t + u.adf, 0) / units.length : 0,
    avgVsc: (() => { let t = 0, n = 0; for (const v of vals) if (!Number.isNaN(v)) { t += v; n++; } return n ? t / n : 0; })(),
  };
}

// ------------------------------------------------------------------ annual solar radiation (clear sky, ASHRAE)
const ASH = { A: [1202, 1187, 1164, 1130, 1106, 1092, 1093, 1107, 1136, 1166, 1190, 1204], B: [0.141, 0.142, 0.149, 0.164, 0.177, 0.185, 0.186, 0.182, 0.165, 0.152, 0.144, 0.141], C: [0.103, 0.104, 0.109, 0.120, 0.130, 0.137, 0.138, 0.134, 0.121, 0.111, 0.106, 0.103] };
export async function radiation(ctx, onProgress) {
  const { bvh, samples, lat } = ctx;
  const suns = [];
  for (let mo = 1; mo <= 12; mo++) {
    for (let h = 4.5; h <= 19.5; h += 1) {
      const v = sunVector(lat, mo, 21, h);
      if (v.alt <= 0.02) continue;
      const dni = ASH.A[mo - 1] * Math.exp(-ASH.B[mo - 1] / Math.sin(v.alt));
      suns.push({ d: [v.x, v.y, v.z], dni, dhi: ASH.C[mo - 1] * dni, days: daysInMonth(mo) });
    }
  }
  const vals = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const { svf } = skyAt(bvh, s.p, s.n);
    let wh = 0;
    for (const u of suns) {
      const c = s.n[0] * u.d[0] + s.n[1] * u.d[1] + s.n[2] * u.d[2];
      const diffuse = u.dhi * svf;
      let direct = 0;
      if (c > 0.01 && hitDist(bvh, s.p, u.d, 3000) === Infinity) direct = u.dni * c;
      wh += (direct + diffuse) * u.days;
    }
    vals[i] = wh / 1000;
    if (i % 60 === 0) { onProgress?.(i / samples.length); await tick(); }
  }
  return { vals };
}

// ------------------------------------------------------------------ views
export async function views(ctx, onProgress) {
  const { bvh, samples, receptors, greens, waters } = ctx;
  const gB = greens.map((r) => ({ r, b: P.bbox(r) })), wB = waters.map((r) => ({ r, b: P.bbox(r) }));
  const inAny = (list, x, y) => list.some(({ r, b }) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && P.inRing([x, y], r));
  const fan = [];
  for (let az = -60; az <= 60; az += 10) for (const el of [-24, -14, -7, -2, 4, 12]) fan.push([az * Math.PI / 180, el * Math.PI / 180]);
  const T = ctx.terrain, pl = ctx.platform || 0;
  const one = (p, n) => {
    const base = Math.atan2(n[0], -n[2]);           // azimuth of the normal (from north, clockwise)
    let g = 0, w = 0, o = 0;
    for (const [da, de] of fan) {
      const az = base + da;
      const d = [Math.sin(az) * Math.cos(de), Math.sin(de), -Math.cos(az) * Math.cos(de)];
      const hb = hitDist(bvh, p, d, 600);
      if (T) {
        // the terrain is part of the model: a hit close to the ground surface is a view of the ground
        if (hb < 600) {
          const x = p[0] + d[0] * hb, y = -(p[2] + d[2] * hb), hy = p[1] + d[1] * hb;
          const inPlot = ctx.plot && P.inRegion([x, y], ctx.plot);
          const gy = inPlot ? 0 : heightAt(T, x, y) - pl;
          if (Math.abs(hy - gy) < 0.8) { if (inAny(gB, x, y)) g++; else if (inAny(wB, x, y)) w++; if (hb > 400) o++; continue; }
        }
        if (hb > 400) o++;
        continue;
      }
      if (hb > 400) o++;
      if (d[1] < 0) {
        const tg = -p[1] / d[1];
        if (tg < hb && tg < 600) {
          const x = p[0] + d[0] * tg, y = -(p[2] + d[2] * tg);
          if (inAny(gB, x, y)) g++; else if (inAny(wB, x, y)) w++;
        }
      }
    }
    return { green: (100 * g) / fan.length, water: (100 * w) / fan.length, open: (100 * o) / fan.length };
  };
  const res = new Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    res[i] = s.kind === 'facade' ? one(s.p, s.n) : null;
    if (i % 150 === 0) { onProgress?.(0.75 * i / samples.length); await tick(); }
  }
  const units = receptors.map((u, i) => ({ ...u, ...one(u.p, u.n) }));
  const share = (k, t) => (units.length ? (100 * units.filter((u) => u[k] >= t).length) / units.length : 0);
  return { res, units, greenShare: share('green', 5), waterShare: share('water', 5), avgOpen: units.length ? units.reduce((t, u) => t + u.open, 0) / units.length : 0 };
}

// ------------------------------------------------------------------ road traffic noise (UK CRTN method)
// Default traffic by road class: 18-hour flow (vehicles), speed (km/h), heavy vehicles (%).
export const ROAD_TRAFFIC = {
  motorway: [80000, 100, 15], trunk: [50000, 80, 12], primary: [25000, 60, 10], secondary: [12000, 50, 8], tertiary: [6000, 50, 5],
  unclassified: [2000, 40, 5], residential: [1500, 40, 3], living_street: [300, 20, 2], service: [400, 20, 3],
  motorway_link: [20000, 60, 12], trunk_link: [15000, 60, 10], primary_link: [10000, 50, 8], secondary_link: [5000, 40, 6],
};
export const ROAD_LEVEL = ROAD_TRAFFIC;   // classes that make traffic noise
export function trafficOf(r) {
  const d = ROAD_TRAFFIC[r.kind] || [0, 40, 0];
  return { q: r.q ?? d[0], v: r.v ?? d[1], p: r.p ?? d[2] };
}
/** CRTN basic noise level L10,18h at 10 m, corrected for speed and heavy vehicles. */
export function crtnBasic(q, v, p) {
  if (!(q > 0)) return -Infinity;
  v = Math.max(20, v);
  return 29.1 + 10 * Math.log10(q) + 33 * Math.log10(v + 40 + 500 / v) + 10 * Math.log10(1 + (5 * p) / v) - 68.8;
}
export async function noise(ctx, onProgress) {
  const evalFn = buildNoiseEvaluator(ctx);
  const { samples, receptors } = ctx;
  const vals = new Float32Array(samples.length).fill(NaN);
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (s.kind !== 'roof') vals[i] = evalFn.at(s.kind === 'ground' ? [s.p[0], 1.5, s.p[2]] : s.p, s.kind === 'facade');
    if (i % 40 === 0) { onProgress?.(0.8 * i / samples.length); await tick(); }
  }
  const units = [];
  for (let i = 0; i < receptors.length; i++) {
    units.push({ ...receptors[i], level: evalFn.at(receptors[i].p, true) });
    if (i % 40 === 0) { onProgress?.(0.8 + 0.2 * i / receptors.length); await tick(); }
  }
  const lim = ctx.limit;
  return { vals, units, sources: evalFn.segmentCount, method: 'CRTN', passShare: units.length ? (100 * units.filter((u) => u.level <= lim).length) / units.length : 0,
    maxLevel: units.reduce((t, u) => Math.max(t, u.level), 0), quietSide: units.length ? (100 * units.filter((u) => u.level <= lim - 5).length) / units.length : 0 };
}

/** Build a reusable noise evaluator (CRTN roads + optional T-062 point/line sources & noise walls). */
export function buildNoiseEvaluator(ctx) {
  const { bvh, roads = [], greens = [], noiseSources = [], noiseWalls = [] } = ctx;
  const gB = greens.map((r) => ({ r, b: P.bbox(r) }));
  const soft = (x, y) => gB.some(({ r, b }) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && P.inRing([x, y], r));
  const segs = [];
  roads.forEach((r, ri) => {
    const t = trafficOf(r), L10 = crtnBasic(t.q, t.v, t.p);
    if (!isFinite(L10)) return;
    const roadId = `road:${ri}`;
    const roadName = r.name || `${r.kind || 'Road'} ${ri + 1}`;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.round(len / 10));
      for (let k = 0; k < n; k++) {
        const p0 = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], p1 = [a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n];
        segs.push({ roadId, roadName, p0, p1, m: [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], L10, half: (r.width || 7) / 2 });
      }
    }
  });
  const ray = new THREE.Ray();
  const top = (x, z) => { ray.origin.set(x, 2000, z); ray.direction.set(0, -1, 0); const h = bvh && bvh.raycastFirst(ray, THREE.DoubleSide, 0, 4000); return h ? h.point.y : 0; };
  const bvhAtten = (src, p) => {
    const dx = src[0] - p[0], dy = src[1] - p[1], dz = src[2] - p[2], c = Math.hypot(dx, dy, dz);
    if (!(c > 1)) return 0;
    const dir = [dx / c, dy / c, dz / c];
    const hb = hitDist(bvh, p, dir, c - 0.3);
    if (!(hb < c - 0.3)) return 0;
    const hx = p[0] + dir[0] * hb, hz = p[2] + dir[2] * hb, ty = top(hx, hz) + 0.01;
    const a = Math.hypot(src[0] - hx, src[1] - ty, src[2] - hz), b = Math.hypot(p[0] - hx, p[1] - ty, p[2] - hz);
    const delta = Math.max(0, a + b - c), N = (2 * delta) / 0.686;
    return Math.min(20, 10 * Math.log10(3 + 20 * N));
  };

  const evaluateDetailed = (p, facade) => {
    const rx = p[0], ry = -p[2], rh = p[1];
    const roadE = new Map();
    let eRoadTotal = 0;
    const facAdj = (facade ? 2.5 : 0) - 2; // LAeq,16h ≈ L10,18h + facade - 2 dB
    for (const s of segs) {
      const a0 = Math.atan2(s.p0[1] - ry, s.p0[0] - rx), a1 = Math.atan2(s.p1[1] - ry, s.p1[0] - rx);
      let dA = Math.abs(a1 - a0); if (dA > Math.PI) dA = 2 * Math.PI - dA;
      if (dA < 1e-4) continue;
      const dm = Math.hypot(s.m[0] - rx, s.m[1] - ry);
      if (dm > 600) continue;
      const d = Math.max(0.5, dm - s.half);
      const h = Math.max(0, rh - 0.5);
      const d2 = Math.hypot(d + 3.5, h);
      let L = s.L10 - 10 * Math.log10(d2 / 13.5) + 10 * Math.log10((dA * 180 / Math.PI) / 180);
      let I = 0; for (let k = 1; k <= 4; k++) { const t = k / 5; if (soft(rx + (s.m[0] - rx) * t, ry + (s.m[1] - ry) * t)) I += 0.25; }
      if (I > 0) {
        if (h < 0.75) L += 5.2 * I * Math.log10(6 / (d + 3.5));
        else if (h <= (d + 5) / 3) L += 5.2 * I * Math.log10((3 * h) / (d + 3.5));
      }
      const src = [s.m[0], 0.5 + (ctx.srcLevel ? ctx.srcLevel(s.m[0], s.m[1]) : 0), -s.m[1]];
      const att = Math.max(bvhAtten(src, p), wallAttenuationDb(src, p, noiseWalls));
      L -= att;
      const ek = Math.pow(10, L / 10);
      eRoadTotal += ek;
      let rec = roadE.get(s.roadId);
      if (!rec) { rec = { id: s.roadId, name: s.roadName, kind: 'road', e: 0, bestSegE: -1, hottestPt: src }; roadE.set(s.roadId, rec); }
      rec.e += ek;
      if (ek > rec.bestSegE) { rec.bestSegE = ek; rec.hottestPt = src; }
    }

    // Road-only fast path preserves exact floating-point result of pre-T-062 CRTN
    if (!noiseSources.length) {
      const totalDb = eRoadTotal > 0 ? 10 * Math.log10(eRoadTotal) + facAdj : 0;
      const sources = [...roadE.values()]
        .filter((r) => r.e > 0)
        .map((r) => ({ id: r.id, name: r.name, kind: 'road', db: 10 * Math.log10(r.e) + facAdj, sharePct: (100 * r.e) / eRoadTotal, hottestPt: r.hottestPt }))
        .sort((a, b) => b.db - a.db);
      return { totalDb, sources, loudestPt: sources[0]?.hottestPt || null };
    }

    // Convert road energy to LAeq scale and combine with user point/line sources by energy
    const items = [];
    let totalE = 0;
    for (const r of roadE.values()) {
      if (!(r.e > 0)) continue;
      const db = 10 * Math.log10(r.e) + facAdj;
      const eEq = Math.pow(10, db / 10);
      totalE += eEq;
      items.push({ id: r.id, name: r.name, kind: 'road', db, e: eEq, hottestPt: r.hottestPt });
    }
    const facRefl = facade ? 2.5 : 0;
    for (const src of noiseSources) {
      if (src.kind === 'point') {
        const L = pointSourceDb(src, p, noiseWalls, bvhAtten) + facRefl;
        if (Number.isFinite(L) && L > -100) {
          const eEq = Math.pow(10, L / 10);
          totalE += eEq;
          items.push({ id: src.id, name: src.name, kind: 'point', db: L, e: eEq, hottestPt: [src.pts[0][0], src.height ?? 1.5, -src.pts[0][1]] });
        }
      } else if (src.kind === 'line') {
        const r = lineSourceDb(src, p, noiseWalls, bvhAtten);
        if (Number.isFinite(r.db) && r.db > -100) {
          const L = r.db + facRefl;
          const eEq = Math.pow(10, L / 10);
          totalE += eEq;
          items.push({ id: src.id, name: src.name, kind: 'line', db: L, e: eEq, hottestPt: r.hottestPt });
        }
      }
    }
    const totalDb = totalE > 0 ? 10 * Math.log10(totalE) : 0;
    const sources = items
      .map((it) => ({ id: it.id, name: it.name, kind: it.kind, db: it.db, sharePct: totalE > 0 ? (100 * it.e) / totalE : 0, hottestPt: it.hottestPt }))
      .sort((a, b) => b.db - a.db);
    return { totalDb, sources, loudestPt: sources[0]?.hottestPt || null };
  };

  return {
    segmentCount: segs.length + noiseSources.length,
    at: (p, facade) => evaluateDetailed(p, facade).totalDb,
    explain: (p, facade = true) => evaluateDetailed(p, facade),
  };
}

// ------------------------------------------------------------------ overlay mesh
export const RAMPS = {
  sun: [[0, '#1d2b6b'], [0.25, '#4b3fa3'], [0.5, '#c2448b'], [0.75, '#f08a3c'], [1, '#ffe14d']],
  daylight: [[0, '#b2182b'], [0.35, '#f4a582'], [0.6, '#f7f7f7'], [0.8, '#92c5de'], [1, '#2166ac']],
  radiation: [[0, '#313695'], [0.25, '#74add1'], [0.5, '#fee090'], [0.75, '#f46d43'], [1, '#a50026']],
  green: [[0, '#e8e8e8'], [0.3, '#c7e9c0'], [0.6, '#74c476'], [1, '#00692c']],
  water: [[0, '#e8e8e8'], [0.3, '#c6dbef'], [0.6, '#6baed6'], [1, '#08519c']],
  open: [[0, '#4d4d4d'], [0.5, '#bdbdbd'], [1, '#f7fbff']],
  noise: [[0, '#1a9850'], [0.33, '#a6d96a'], [0.5, '#fee08b'], [0.7, '#fc8d59'], [1, '#b2182b']],
  wind: [[0, '#2c7bb6'], [0.25, '#abd9e9'], [0.5, '#ffffbf'], [0.75, '#fdae61'], [1, '#d7191c']],
};
export function rampColor(ramp, t) {
  t = Math.max(0, Math.min(1, t));
  for (let i = 1; i < ramp.length; i++) {
    if (t <= ramp[i][0]) {
      const [t0, c0] = ramp[i - 1], [t1, c1] = ramp[i], k = (t - t0) / (t1 - t0 || 1);
      const a = new THREE.Color(c0), b = new THREE.Color(c1);
      return a.lerp(b, k);
    }
  }
  return new THREE.Color(ramp[ramp.length - 1][1]);
}
export function overlayMesh(samples, vals, ramp, vmin, vmax, kinds) {
  const pos = [], col = [];
  for (let i = 0; i < samples.length; i++) {
    const v = vals[i];
    if (v == null || Number.isNaN(v)) continue;
    const s = samples[i];
    if (kinds && !kinds.includes(s.kind)) continue;
    const c = rampColor(ramp, (v - vmin) / (vmax - vmin || 1));
    const [a, b, cc, d] = s.quad;
    for (const p of [a, b, cc, a, cc, d]) { pos.push(p[0], p[1], p[2]); col.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
}
