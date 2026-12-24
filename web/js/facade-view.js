// The facade system of a building (facade-system.js) as solids for the 3D view, the photo render and the model exports.
// Walls, glass, frames, balconies and shading are read from facadeCells() and facadeElements(), so the picture shows the
// same windows the drawings, the IFC and the glass share use. Everything is instanced boxes: a tall tower is a few draws.
import * as THREE from 'three';
import * as P from './poly.js';
import { facadePaths } from './curves.js';
import { facadeCells, SYSTEMS, finishOf } from './facade-system.js';
import { buildingParts, facadeFloors, floorBase, bodyHeight, detailsOf, DETAIL_DEFAULTS } from './parametric.js';
import { shapeOf, steady, unpickable } from './scene-kit.js';
import { glassMaterial } from './scene-sky.js';

const THICK = 0.42, SLAB = 0.3, C = new THREE.Color(), D = new THREE.Color();
/** The kinds of surface a facade is made of; photo render and exports keep them apart by name. */
const wood = '#8a5f3c';

/** Boxes of one material: a matrix and a colour each, and for glass which window it is (wall, floor, bay). */
class Boxes {
  constructor() { this.m = []; this.c = []; this.id = []; }
  /** at: { p, n, angle } on the wall; t along, off outwards; z0..z1 height; w wide, d deep; roll turns it in the wall's plane. */
  add(at, t, off, z0, z1, w, d, color, { roll = 0, id = null, lean = 0 } = {}) {
    if (w <= 0.004 || d <= 0.002 || z1 - z0 <= 0.004) return;
    const c = Math.cos(at.angle), s = Math.sin(at.angle), h = z1 - z0, a = Math.cos(roll), b = Math.sin(roll), x = at.p[0] + c * t + at.n[0] * off, y = at.p[1] + s * t + at.n[1] * off, nx = at.n[0], ny = at.n[1];
    // columns: along the wall, up, outwards (plan x, y is world x, -z)
    this.m.push(c * a * w, b * w, -s * a * w, 0, -c * b * h + nx * lean, a * h, s * b * h - ny * lean, 0, nx * d, 0, -ny * d, 0, x, (z0 + z1) / 2, -y, 1);
    C.set(color); this.c.push(C.r, C.g, C.b); if (id) this.id.push(...id);
  }
  mesh(geometry, material, { cast = true, receive = true, name = '' } = {}) {
    const n = this.m.length / 16; if (!n) { geometry.dispose(); material.dispose(); return null; }
    const mesh = new THREE.InstancedMesh(geometry, material, n);
    mesh.instanceMatrix.array.set(this.m); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.c), 3);
    if (this.id.length) mesh.userData.cells = new Int32Array(this.id);
    mesh.castShadow = cast; mesh.receiveShadow = receive; mesh.userData.facade = name; mesh.name = name; return unpickable(mesh);
  }
}
/** The corner pieces that turn the top of an opening into an arch: 1 wide, 1 high, 1 deep, the arch springs at its foot. */
function archGeometry() {
  const s = new THREE.Shape(); s.moveTo(-0.5, 0); s.lineTo(-0.5, 1.02); s.lineTo(0.5, 1.02); s.lineTo(0.5, 0);
  for (let i = 1; i <= 14; i++) { const a = (Math.PI * i) / 14; s.lineTo(Math.cos(a) * 0.5, Math.sin(a)); }
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }); g.translate(0, -0.5, -0.5); return g;
}
const tint = (color, k, to = '#ffffff') => `#${C.set(color).lerp(D.set(to), k).getHexString()}`;

/** Colours of one wall; a facade colour chosen in the building's own settings is kept. */
function colours(spec, m) {
  const f = finishOf(spec), own = m.details?.color; if (!spec.wall && own && own.toLowerCase() !== DETAIL_DEFAULTS.color) f.wall = own;
  return f;
}
/** Wall colours for the parapet and the plant of a building with a facade system. */
export function facadeTones(m) { const f = colours({ ...SYSTEMS[m.facade.spec.system].spec, ...m.facade.spec }, m); return { ...f, dark: SYSTEMS[m.facade.spec.system].kind === 'louvres' }; }

/**
 * Meshes of the whole facade. opts: { clip, selected, plain, others, exported }
 * plain: many buildings are on the plot, so the smallest parts are left out. exported: no picture-only parts.
 */
export function facadeMeshes(m, { clip = null, selected = false, plain = false, exported = false, blocked = null, pergola = null } = {}) {
  const rows = facadeCells(m, facadeFloors(m)); if (!rows.length) return [];
  const parts = buildingParts(m), paths = facadePaths(m), out = [], B = Object.fromEntries(['wall', 'frame', 'glass', 'rail', 'clear', 'arch', 'dark'].map((k) => [k, new Boxes()]));
  const bays = rows.reduce((t, r) => t + r.bays.length, 0), light = plain || bays > 7000, glow = selected ? { emissive: 0x203a78, emissiveIntensity: 0.42 } : {}, cut = { clippingPlanes: clip, clipShadows: true };
  const base = m.base || 0, top = base + bodyHeight(m), seed = steady(m.id ?? 'building'), house = !!(m.wholeHome || m.homeOf);
  const rand = (a, b, c) => { let h = Math.imul(seed ^ (a * 73856093), 16777619) ^ Math.imul(b * 19349663, 83492791) ^ Math.imul(c + 11, 2654435761); h ^= h >>> 15; h = Math.imul(h, 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

  for (const r of rows) {
    const { path, spec, bays: Q, storey: S, base: z, floor: k, wall: w } = r, kind = SYSTEMS[spec.system].kind, F = colours(spec, m), L = path.length, straight = path.pts.length === 2, z0 = z + SLAB, zt = z + S;
    const T = Math.max(0.3, Math.min(0.9, (spec.reveal || 0) + 0.14)), deep = Math.max(0.03, spec.reveal ?? 0.1), whole = path.at(L / 2), stone = k === 0 && base < 0.6 && !house && kind === 'punched';
    /** A strip along the wall from a to b; on a curve it follows the curve. */
    const strip = (to, a, b, h0, h1, off, d, color) => {
      if (straight) { to.add(whole, (a + b) / 2 - L / 2, off, h0, h1, b - a, d, color); return; }
      const n = Math.max(1, Math.ceil((b - a) / 1.6)), step = (b - a) / n; for (let i = 0; i < n; i++) to.add(path.at(a + (i + 0.5) * step), 0, off, h0, h1, step + 0.03, d, color);
    };
    const wall = (a, b, h0, h1, color = F.wall) => strip(B.wall, a, b, h0, h1, -T / 2, T, color), pane = (at, t, off, h0, h1, ww, q, color, shiny = 0.012) => {
      const u = rand(w, k, q.i), v = rand(q.i, w + 7, k + 3), shade = kind === 'punched' ? (u < 0.3 ? tint(color, 0.1 + v * 0.16, '#ffffff') : tint(color, v * 0.22, '#1c262c')) : tint(color, Math.abs(u - 0.5) * 0.34, u > 0.5 ? '#c4d6df' : '#1b2a34');
      B.glass.add(at, t, off, h0, h1, ww, 0.04, shade, { id: [w, k, q.i], lean: light ? 0 : (v - 0.5) * shiny * 2 * (h1 - h0) });
    };
    // the main door: a glazed lobby with side lights, or the porch of a house
    const way = Q.filter((q) => q.entry), door = way.length ? parts.doors.find((d) => d.entry) : null, wa = way[0]?.a, wb = way.at(-1)?.b;
    if (door) entranceOf(B, path, door, wa, wb, { z, z0, S, F, T, house, use: m.use, wall, light: m.use === 'retail' });

    if (kind === 'curtain' || kind === 'ribbon') {
      const G = kind === 'ribbon' ? deep : 0.07, open = Q.filter((q) => !q.entry), same = open.filter((q) => q.w && !q.hand && q.h === open.find((v) => v.w && !v.hand)?.h && q.sill === open.find((v) => v.w && !v.hand)?.sill && q.balcony !== 'recessed');
      const fw = Math.max(0.04, spec.mullion ?? 0.06), panel = kind === 'curtain' && spec.system !== 'lobby' && spec.system !== 'shopfront', solid = (a, b, h0, h1) => { if (h1 - h0 > 0.01) { if (kind === 'ribbon') wall(a, b, h0, h1); else strip(B.wall, a, b, h0, h1, -0.13, 0.18, panel ? tint(F.wall, 0) : F.wall); } };
      // runs of equal bays share one strip of spandrel, sill and head
      let run = []; const flush = () => {
        if (!run.length) return; const a = run[0].a, b = run.at(-1).b, q = run[0], s0 = z0 + q.sill, s1 = s0 + q.h; run = [];
        solid(a, b, z, s0); solid(a, b, s1, zt);
        strip(B.frame, a, b, s0 - 0.03, s0 + 0.03, -G + 0.05, 0.1, F.frame); strip(B.frame, a, b, s1 - 0.03, s1 + 0.03, -G + 0.05, 0.1, F.frame);
        if (panel && !light) strip(B.frame, a, b, z - 0.012, z + 0.012, -0.03, 0.03, tint(F.wall, 0.45, '#000000'));
      };
      for (const q of Q) {
        if (q.entry) { flush(); continue; }
        if (q.balcony === 'recessed' && q.w) { flush(); niche(q); continue; }
        if (!q.w) { flush(); solid(q.a, q.b, z, zt); continue; }
        if (!same.includes(q) || (run.length && Math.abs(run.at(-1).b - q.a) > 0.01)) flush();
        run.push(q); const at = path.at(q.t); pane(at, 0, -G, z0 + q.sill, z0 + q.sill + q.h, q.b - q.a - 0.01, q, F.glass);
        if (q.hand || q.w < q.b - q.a - 0.35) for (const s of [-1, 1]) { const side = (q.b - q.a - q.w) / 2; if (side > 0.1) B.wall.add(at, s * (q.w / 2 + side / 2), -0.1, z0 + q.sill, z0 + q.sill + q.h, side, 0.2, F.wall); }
        if (!same.includes(q)) flush();
      }
      flush();
      // mullions run past the floor edge; the ribbon has them only in its glass
      const bars = [...Q.filter((q, i) => !q.entry || !Q[i - 1]?.entry).map((q) => [q.a, q]), [L, Q.at(-1)]];
      if (kind === 'curtain') { for (const [a, q] of bars) if (q.w || Q[q.i - 1]?.w) B.frame.add(path.at(Math.max(0.02, Math.min(L - 0.02, a))), 0, 0.02, z, zt, fw, panel ? 0.2 : 0.14, F.frame); }
      else for (const [a, q] of bars) if (q.w && a > 0.05 && a < L - 0.05) B.frame.add(path.at(a), 0, -G + 0.05, z0 + q.sill, z0 + q.sill + q.h, fw, 0.1, F.frame);
      if (kind === 'ribbon' && !light) strip(B.wall, 0, L, z0 + (open[0]?.sill || 0) - 0.05, z0 + (open[0]?.sill || 0), 0.03, 0.08, tint(F.wall, 0.4));
      if (kind === 'ribbon') { wall(0, 0.35, z, zt); wall(L - 0.35, L, z, zt); }
      if (spec.system === 'shopfront') { strip(B.wall, 0, L, zt - 0.75, zt, 0.06, 0.14, F.accent); for (const [a] of bars) if (a > 0.3 && a < L - 0.3) B.wall.add(path.at(a), 0, -0.02, z, zt - 0.7, 0.32, 0.26, F.wall); }
      if (spec.system === 'lobby') { strip(B.wall, 0, L, zt - 0.4, zt, 0.12, 0.28, F.accent); for (const [a] of bars) if (a > 0.3 && a < L - 0.3 && Math.round(a / spec.bay) % 2 === 0) B.wall.add(path.at(a), 0, 0.06, z, zt - 0.38, 0.42, 0.4, tint(F.wall, 0.35)); }
    } else if (kind === 'louvres') {
      const up = Math.min(1.05, S * 0.36);
      for (const [a, b] of spans(Q, (q) => !q.entry)) { wall(a, b, z, z + up); wall(a, b, zt - 0.28, zt); strip(B.dark, a, b, z + up, zt - 0.28, -1.1, 0.05, '#33373a');
        const n = Math.max(2, Math.round((S - up - 0.28) / (light ? 0.5 : 0.24))); for (let i = 0; i < n; i++) { const h = z + up + ((i + 0.5) * (S - up - 0.28)) / n; strip(B.frame, a, b, h - 0.045, h + 0.045, -0.06, 0.16, F.frame); } }
      for (const q of Q) if (!q.entry) B.wall.add(path.at(Math.max(0.12, q.a)), 0, -0.06, z, zt, 0.22, 0.3, F.wall); B.wall.add(path.at(L - 0.12), 0, -0.06, z, zt, 0.22, 0.3, F.wall);
    } else {
      // solid wall with openings cut into it
      const holes = [...Q.filter((q) => q.w > 0 && q.balcony !== 'recessed' && !parts.doors.some((d) => !d.entry && d.floor === k && d.facade === w && Math.abs(d.distance - q.t) < (d.w + q.w) / 2 + 0.05)).map((q) => ({ q, a: q.t - q.w / 2, b: q.t + q.w / 2, y0: z0 + q.sill, y1: z0 + q.sill + q.h })), ...Q.filter((q) => q.balcony === 'recessed' && q.w).map((q) => ({ niche: q, a: q.a, b: q.b })), ...parts.doors.filter((d) => !d.entry && d.floor === k && d.facade === w).map((d) => ({ door: d, a: d.distance - d.w / 2, b: d.distance + d.w / 2, y0: d.z - d.h / 2, y1: d.z + d.h / 2 })), ...(door ? [{ entry: true, a: wa, b: wb }] : [])].sort((p, q) => p.a - q.a);
      let at0 = 0; const paint = stone ? tint(F.wall, 0.28, F.accent) : F.wall;
      for (const h of holes) {
        wall(at0, Math.max(at0, h.a), z, zt, paint); at0 = Math.max(at0, h.b); if (h.entry) continue; if (h.niche) { niche(h.niche); continue; }
        const at = path.at((h.a + h.b) / 2), ww = h.b - h.a, hh = h.y1 - h.y0, mid = (h.y0 + h.y1) / 2; wall(h.a, h.b, z, h.y0, paint); wall(h.a, h.b, h.y1, zt, paint);
        if (h.door) { B.wall.add(at, 0, -deep, h.y0, h.y1, ww, 0.08, wood); continue; }
        windowOf(at, 0, -deep, h.q, h.y0, hh, ww, mid);
        if (spec.arch) { const rise = Math.min(ww / 2, hh * 0.45); B.arch.add(at, 0, -T / 2, h.y1 - rise, h.y1, ww + 0.01, T, paint); }
        else if (!light && h.q.sill > 0.2 && !h.q.balcony) B.wall.add(at, 0, 0.02, h.y0 - 0.06, h.y0, ww + 0.12, 0.12, tint(F.wall, 0.45));
        if (h.q.screen) screen(at, h.y0, hh, ww);
        if (house && !spec.arch && ww > 1.7) { const o = 0.3, c = tint(F.wall, 0.45), e = 0.14; for (const s of [-1, 1]) B.wall.add(at, (s * (ww + e)) / 2, o / 2, h.y0 - (h.q.slide ? 0 : e), h.y1 + e, e, o, c); B.wall.add(at, 0, o / 2, h.y1, h.y1 + e, ww, o, c); if (!h.q.slide) B.wall.add(at, 0, o / 2, h.y0 - e, h.y0, ww, o, c); }   // a deep frame round the large windows
      }
      wall(at0, L, z, zt, paint);
      if (!house && k > 0 && spec.balcony !== 'continuous' && !light) strip(B.wall, 0, L, z - 0.07, z + 0.07, 0.015, 0.05, tint(F.wall, 0.35));     // floor joint
      if (house && k === 0 && base < 0.6) strip(B.wall, 0, L, z, z + 0.3, 0.02, 0.06, tint(F.accent, 0.35, '#8b857c'));                              // plinth
    }

    /** Frame, glass and a blind here and there. */
    function windowOf(at, t, off, q, y0, hh, ww, mid) {
      const f = Math.min(0.07, ww / 8), y1 = y0 + hh; pane(at, t, off, y0, y1, ww, q, F.glass, 0.004);
      for (const s of [-1, 1]) B.frame.add(at, t + (s * (ww - f)) / 2, off + 0.04, y0, y1, f, 0.09, F.frame);
      B.frame.add(at, t, off + 0.04, y1 - f, y1, ww, 0.09, F.frame); B.frame.add(at, t, off + 0.04, y0, y0 + f, ww, 0.09, F.frame);
      if (light) return; const n = Math.max(1, Math.round(ww / (q.slide || q.balcony ? 1.25 : 1.05)));
      for (let i = 1; i < n; i++) B.frame.add(at, t - ww / 2 + (ww * i) / n, off + 0.035, y0, y1, 0.055, 0.08, F.frame);
      if (!house && !q.slide && !q.balcony && hh > 1.9 && !spec.arch) B.frame.add(at, t, off + 0.035, y0 + 0.75, y0 + 0.8, ww, 0.07, F.frame);
      const u = rand(q.i + 31, k, w); if (!exported && u < 0.3 && m.use !== 'retail') { const drop = hh * (0.2 + u * 2.2), side = u < 0.12; B.frame.add(at, side ? t + (ww * 0.31) * (u < 0.06 ? 1 : -1) : t, off + 0.024, side ? y0 + f : y1 - drop, y1 - f, side ? ww * 0.3 : ww - 2 * f, 0.012, u < 0.2 ? '#cfc8ba' : '#b9bdbd'); }
    }
    /** A balcony cut back into the building: side walls, a soffit, and the window at the back. */
    function niche(q) {
      const at = path.at(q.t), W = q.b - q.a, d = spec.balcony_d ?? 1.6, side = 0.25, inner = W - 2 * side, lintel = Math.min(0.35, S - 2.6), y1 = zt - Math.max(0.12, lintel), warm = tint(F.wall, 0.4, F.accent);
      for (const s of [-1, 1]) B.wall.add(at, (s * (W - side)) / 2, -(d + 0.1) / 2, z, zt, side, d + 0.1, F.wall);
      B.wall.add(at, 0, -(d + 0.1) / 2, y1, zt, inner, d + 0.1, F.wall); B.wall.add(at, 0, -d / 2, z, z + 0.18, inner, d, tint(F.wall, 0.4));
      const ww = Math.min(q.w, inner - 0.1), y0 = z0 + q.sill, hh = Math.min(q.h, y1 - y0 - 0.05), gap = (inner - ww) / 2; for (const s of [-1, 1]) B.wall.add(at, s * (ww / 2 + gap / 2), -d - 0.1, z, y1, gap, 0.2, warm);
      B.wall.add(at, 0, -d - 0.1, z, y0, ww, 0.2, warm); B.wall.add(at, 0, -d - 0.1, y0 + hh, y1, ww, 0.2, warm); windowOf(at, 0, -d - 0.05, q, y0, hh, ww);
    }
    /** A pierced screen in front of a window: crossed laths with a square lath grid, our own pattern. */
    function screen(at, y0, hh, ww) {
      const W = ww + 0.16, H = hh + 0.12, y = y0 - 0.06, off = 0.05, step = light ? 0.55 : bays > 1500 ? 0.4 : 0.26, bar = step * 0.17, col = F.accent;
      for (const s of [-1, 1]) B.frame.add(at, (s * (W - 0.07)) / 2, off, y, y + H, 0.07, 0.07, col); for (const h of [y, y + H - 0.07]) B.frame.add(at, 0, off, h, h + 0.07, W, 0.07, col);
      const n = Math.max(1, Math.round(W / step)), a = W / n, rowsN = Math.max(1, Math.round(H / a)), b = H / rowsN;
      for (let i = 1; i < n; i++) if (i % 2 === 0) B.frame.add(at, -W / 2 + i * a, off, y, y + H, bar, 0.035, col);
      for (let j = 1; j < rowsN; j++) if (j % 2 === 0) B.frame.add(at, 0, off, y + j * b - bar / 2, y + j * b + bar / 2, W, 0.035, col);
      // diagonals across the panel, cut at its edges
      for (const s of [1, -1]) for (let c = -rowsN; c < n; c++) if (((c % 2) + 2) % 2 === 1) {
        const u0 = Math.max(0, c), u1 = Math.min(n, c + rowsN); if (u1 - u0 < 0.5) continue; const v0 = u0 - c, v1 = u1 - c, xm = (-W / 2 + ((u0 + u1) / 2) * a) * s, ym = y + ((v0 + v1) / 2) * b, len = Math.hypot((u1 - u0) * a, (v1 - v0) * b);
        B.frame.add(at, xm, off, ym - len / 2, ym + len / 2, bar, 0.03, col, { roll: -s * Math.atan2(a, b) });
      }
    }
  }
  // stretches too short for a window
  for (const p of paths) if (p.length < 0.6) { const F = colours({ ...SYSTEMS[m.facade.spec.system].spec, ...m.facade.spec }, m); B.wall.add(p.at(p.length / 2), 0, -THICK / 2, base, top, p.length + 0.02, THICK, F.wall); }

  // balconies, railings, fins and shades, exactly as the drawings have them
  const specOf = new Map(rows.map((r) => [`${r.floor}|${r.facade ?? r.wall}`, colours(r.spec, m)])), F0 = facadeTones(m), at = (b) => ({ p: [b.x, b.y], n: [Math.sin(b.angle), -Math.cos(b.angle)], angle: b.angle }), key = (b) => specOf.get(`${b.floor}|${b.facade}`) || F0;
  const clear = (b) => !blocked || !blocked(b);
  for (const b of parts.balconies) if (clear(b)) { B.wall.add(at(b), 0, 0, b.z - 0.11, b.z + 0.09, b.w, b.d, tint(key(b).wall, 0.35)); }
  const bars = parts.rails.length > 2500 || light ? 0.24 : 0.12;
  for (const b of parts.rails) if (clear(b)) {
    const F = key(b), y0 = b.z - b.h / 2, y1 = b.z + b.h / 2, a = at(b), w = Math.max(b.w, b.d), side = b.d > b.w, q = side ? { p: a.p, n: [Math.cos(b.angle), Math.sin(b.angle)], angle: b.angle + Math.PI / 2 } : a;
    if (b.kind === 'solid') { B.wall.add(q, 0, 0, y0 - 0.1, y1, w, 0.12, F.wall); continue; }
    B.frame.add(q, 0, 0, y1 - 0.05, y1, w, 0.06, F.frame);
    if (b.kind === 'metal') { B.frame.add(q, 0, 0, y0 + 0.06, y0 + 0.1, w, 0.04, F.frame); const n = Math.max(1, Math.round(w / bars)); for (let i = 0; i <= n; i++) B.frame.add(q, -w / 2 + (w * i) / n, 0, y0, y1, 0.022, 0.022, F.frame); }
    else { B.clear.add(q, 0, 0, y0 + 0.03, y1 - 0.05, w - 0.02, 0.025, tint(F.glass, 0.72)); if (!light) for (const s of [-1, 1]) B.frame.add(q, (s * (w - 0.05)) / 2, 0, y0, y1, 0.05, 0.05, F.frame); }
  }
  for (const b of parts.fins) { const F = key(b), a = at(b); B.wall.add(a, 0, 0, b.z - b.h / 2, b.z + b.h / 2, b.w, b.d, b.kind === 'vertical' ? tint(F.frame, 0.1) : tint(F.frame, 0.05)); }
  if (pergola) pergolaOf(B, pergola, F0);

  // floor plates keep the shell closed and show in a cut
  const deck = m.shapes.flatMap((s) => P.offset([s], -0.12)), plates = [...Array(m.floors).keys()].slice(1).map((k) => floorBase(m, k)).concat(top - 0.26);
  for (const s of deck) { const g = new THREE.ExtrudeGeometry(shapeOf(s), { depth: 0.24, bevelEnabled: false }); g.rotateX(-Math.PI / 2); const b = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: 0xcfcbc3, ...cut }), plates.length), M = new THREE.Matrix4(); plates.forEach((y, i) => b.setMatrixAt(i, M.makeTranslation(0, y, 0))); b.castShadow = b.receiveShadow = true; b.userData.facade = 'plate'; out.push(unpickable(b)); }

  const box = () => new THREE.BoxGeometry(1, 1, 1), mat = (extra = {}) => new THREE.MeshLambertMaterial({ color: 0xffffff, ...cut, ...glow, ...extra });
  const made = [
    B.wall.mesh(box(), mat(), { name: 'wall' }), B.arch.mesh(archGeometry(), mat({ side: THREE.DoubleSide }), { name: 'wall' }), B.dark.mesh(box(), mat(), { cast: false, name: 'dark' }), B.frame.mesh(box(), mat(), { cast: !light, name: 'frame' }),
    B.glass.mesh(box(), glassMaterial(0xffffff, 0.4, { ...cut, ...glow }), { name: 'glass' }),
    B.clear.mesh(box(), new THREE.MeshLambertMaterial({ name: 'glass rail', color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false, ...cut, side: THREE.DoubleSide, ...glow }), { cast: false, name: 'rail' }),
  ];
  return [...out, ...made.filter(Boolean)];
}
/** Neighbouring bays that pass a test, joined: [[from, to]]. */
function spans(Q, test) { const out = []; for (const q of Q) if (test(q)) { const z = out.at(-1); if (z && Math.abs(z[1] - q.a) < 0.01) z[1] = q.b; else out.push([q.a, q.b]); } return out; }

function entranceOf(B, path, door, a, b, { z, z0, S, F, T, house, use, wall }) {
  const at = path.at((a + b) / 2), t = door.distance - (a + b) / 2, w = b - a, zt = z + S, h = door.h, y1 = z0 + h, dw = door.w;
  if (house) {      // a porch: deep portal, timber door with a side light, canopy on two posts
    const pw = Math.min(w - 0.1, 2.5), x0 = t - pw / 2, x1 = t + pw / 2, l = -w / 2, r = w / 2, hh = Math.min(S - 0.75, h + 0.25), top = z + 0.12 + hh, side = 0.45;
    wall(a, a + (x0 - l), z, zt); wall(a + (x1 - l), b, z, zt); wall(a + (x0 - l), a + (x1 - l), top, zt);
    B.wall.add(at, t - side / 2, -0.24, z + 0.12, top, pw - side, 0.09, F.accent); for (let i = 1; i < 6; i++) B.dark.add(at, x0 + ((pw - side) * i) / 6, -0.19, z + 0.12, top, 0.012, 0.02, tint(F.accent, 0.5, '#000000'));
    B.glass.add(at, x1 - side / 2, -0.24, z + 0.12, top, side - 0.06, 0.04, F.glass, { id: [door.facade, 0, -1] }); B.frame.add(at, t + pw / 2 - side - 0.12, -0.12, z + 0.9, z + 1.9, 0.04, 0.05, '#2c2c2c');
    const span = pw + 1.1, d = 2.1; B.wall.add(at, t, d / 2 - 0.1, top + 0.08, top + 0.34, span, d + 0.1, tint(F.wall, 0.25)); B.wall.add(at, t, d / 2 - 0.1, top + 0.04, top + 0.08, span - 0.3, d - 0.2, F.accent);
    for (const s of [-1, 1]) B.wall.add(at, t + (s * (span - 0.4)) / 2, d - 0.35, z, top + 0.08, 0.3, 0.3, tint(F.wall, 0.25)); B.wall.add(at, t, d / 2, z, z + 0.12, span, d + 0.25, '#cfc4b0'); return;
  }
  const accent = F.accent, lintel = Math.min(zt - 0.35, Math.max(y1 + 0.35, z + 3.1));
  B.wall.add(at, 0, -0.5, z, lintel, w, 0.1, '#f0d7a8');                                                  // the lit lobby behind the doors
  const x0 = t - dw / 2, x1 = t + dw / 2; for (const [p, q] of [[-w / 2, x0], [x1, w / 2]]) if (q - p > 0.2) { B.clear.add(at, (p + q) / 2, -0.16, z + 0.05, lintel, q - p, 0.04, tint(F.glass, 0.35)); }
  B.clear.add(at, t, -0.16, z + 0.05, lintel, dw, 0.04, tint(F.glass, 0.5));
  for (const x of [-w / 2 + 0.05, x0, t, x1, w / 2 - 0.05]) B.frame.add(at, x, -0.12, z, lintel, x === t ? 0.06 : 0.09, 0.12, F.frame); B.frame.add(at, 0, -0.12, y1, y1 + 0.09, w, 0.12, F.frame); for (const s of [-1, 1]) B.frame.add(at, t + s * 0.16, -0.03, z + 0.75, z + 1.75, 0.035, 0.05, '#e8e8e6');
  wall(a, b, lintel, zt); const span = Math.min(w + 0.6, dw + 3.4), d = use === 'retail' ? 1.3 : 2.4;
  B.wall.add(at, t, d / 2 - 0.05, lintel + 0.02, lintel + 0.28, span, d, accent); B.wall.add(at, t, d / 2 - 0.05, lintel - 0.03, lintel + 0.02, span - 0.4, d - 0.3, '#f6ead2'); B.wall.add(at, t, d / 2 + 0.2, z, z + 0.05, span, d + 0.6, '#cfc6b8');
  if (use !== 'retail') for (const s of [-1, 1]) B.wall.add(at, t + s * (span / 2 - 0.25), 0.12, z, lintel + 0.02, 0.45, 0.5, accent);
}
/** A slatted shade over the garden doors of a house. spot: { at: {p, n, angle}, w, d, z, h }; a picture only. */
function pergolaOf(B, { at, w, d, z, h }, F) {
  for (const s of [-1, 1]) { B.wall.add(at, (s * (w - 0.18)) / 2, d - 0.12, z, z + h, 0.18, 0.18, tint(F.wall, 0.2)); B.wall.add(at, (s * (w - 0.18)) / 2, d / 2, z + h, z + h + 0.2, 0.14, d, F.accent); }
  B.wall.add(at, 0, d - 0.12, z + h, z + h + 0.2, w, 0.14, F.accent); const n = Math.round(d / 0.3); for (let i = 0; i < n; i++) B.wall.add(at, 0, ((i + 0.5) * d) / n, z + h + 0.2, z + h + 0.32, w + 0.3, 0.07, F.accent);
  B.wall.add(at, 0, d / 2, z, z + 0.1, w + 0.4, d + 0.3, '#d9cfbd');
}

/** Where a pergola suits a house: over its widest ground-floor opening away from the street. free(p): the ground there is clear. */
export function pergolaSpot(m, free, away = null) {
  if (!(m.wholeHome || m.homeOf) || (m.base || 0) > 0.6) return null;
  let best = null;
  for (const r of facadeCells(m, facadeFloors(m))) if (r.floor === 0 && r.path.pts.length === 2) for (const q of r.bays) {
    if (q.entry || q.w < 1.8 || q.sill > 0.2) continue; const at = r.path.at(q.t); if (away && at.n[0] * away[0] + at.n[1] * away[1] > 0.5) continue;
    if (best && best.g >= q.w * q.h) continue; const w = Math.min(6, Math.max(3.6, q.b - q.a)), d = 2.8, a = [Math.cos(at.angle), Math.sin(at.angle)];
    if ([[-w / 2, 0.4], [w / 2, 0.4], [0, d], [-w / 2, d + 0.3], [w / 2, d + 0.3]].every(([x, y]) => free([at.p[0] + a[0] * x + at.n[0] * y, at.p[1] + a[1] * x + at.n[1] * y]))) best = { at, w, d, z: r.base, h: Math.min(2.75, r.storey - 0.5), g: q.w * q.h };
  }
  return best;
}
