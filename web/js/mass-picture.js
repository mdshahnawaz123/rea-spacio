// A small picture of a design from its outlines and heights, as SVG text. Fast enough for dozens at once; the 3D view is not used.
import { area2, regionCentroid, regionArea, intersect } from './poly.js';
import { roofShape, ROOF_DEFAULTS } from './roof-shapes.js';

const TURN = -0.5, TILT = 0.5, COS = Math.cos(TURN), SIN = Math.sin(TURN);
const ROOF = { retail: '#d6dfe3', office: '#cfdcec', residential: '#f3ead9', hotel: '#e2d9ef', parking: '#d9dde2' };
const flat = ([x, y], z = 0) => { const u = x * COS - y * SIN, v = x * SIN + y * COS; return [u, -(v * TILT) - z * 0.86]; };
const far = ([x, y]) => x * SIN + y * COS;
const shade = (hex, k) => `rgb(${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k)).join(' ')})`;

/** plot: ring in metres; masses: as saved; kept: ids drawn in a second colour. */
export function massPicture(plot, masses, kept = []) {
  const pts = [], at = (p, z) => { const q = flat(p, z); pts.push(q); return `${q[0].toFixed(1)} ${q[1].toFixed(1)}`; };
  const path = (ring, z) => `M${ring.map((p) => at(p, z)).join('L')}Z`;
  let out = `<path d="${path(plot, 0)}" fill="#e6ece6" stroke="#b7c4b9" vector-effect="non-scaling-stroke"/>`;
  const ground = (m) => (m.base < 0.1 ? m : masses.find((o) => o !== m && o.base < 0.1 && regionArea(intersect(o.shapes, m.shapes)) > 1) || m);
  const order = [...masses].map((m) => ({ m, d: far(regionCentroid(ground(m).shapes)) })).sort((a, b) => (Math.abs(a.d - b.d) > 0.01 ? b.d - a.d : a.m.base - b.m.base));
  for (const { m } of order) {
    const top = m.base + m.floors * m.ftf, base = kept.includes(m.id) ? '#8fb8b4' : ROOF[m.use] || ROOF.residential;
    for (const s of m.shapes) {
      const inner = [], outer = [];
      for (const [ring, list, hole] of [[s.outer, outer, false], ...(s.holes || []).map((h) => [h, inner, true])]) {
        const ccw = area2(ring) > 0, r = ccw !== hole ? ring : [...ring].reverse();        // outside on the right of every edge
        r.forEach((a, i) => {
          const b = r[(i + 1) % r.length], n = [b[1] - a[1], a[0] - b[0]], l = Math.hypot(...n);
          if (l < 0.01 || far(n) >= 0) return;
          const k = 0.72 + 0.16 * ((n[0] * COS - n[1] * SIN) / l);
          list.push({ d: far(a) + far(b), h: `<path d="M${at(a, m.base)}L${at(b, m.base)}L${at(b, top)}L${at(a, top)}Z" fill="${shade(base, k)}"/>` });
        });
      }
      const sorted = (list) => list.sort((p, q) => q.d - p.d).map((x) => x.h).join('');
      out += sorted(inner) + sorted(outer) + `<path d="${[s.outer, ...(s.holes || [])].map((r) => path(r, top)).join('')}" fill="${base}" fill-rule="evenodd" stroke="#6d7d84" stroke-width=".7" vector-effect="non-scaling-stroke"/>`;
    }
    const tint = m.roof?.color || ROOF_DEFAULTS.color, faces = (roofShape(m)?.faces || []).map((f) => ({ f, d: f.pts.reduce((t, p) => t + far(p), 0) / f.pts.length })).sort((a, b) => b.d - a.d);
    for (const { f } of faces) { const [a, b, c] = f.pts, n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])], l = Math.hypot(...n) || 1; out += `<path d="M${f.pts.map((p) => at(p, top + p[2])).join('L')}Z" fill="${shade(f.wall ? base : tint, f.flat ? 1 : 0.86 + 0.16 * ((n[0] * COS - n[1] * SIN) / l))}" stroke="#6d7d84" stroke-width=".4" vector-effect="non-scaling-stroke"/>`; }
  }
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y, pad = 0.04 * Math.max(w, h);
  return `<svg class="of-pic" viewBox="${[x - pad, y - pad, w + 2 * pad, h + 2 * pad].map((v) => v.toFixed(1)).join(' ')}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${out}</svg>`;
}
