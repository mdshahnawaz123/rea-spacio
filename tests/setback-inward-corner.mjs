// The setback holds at the inward corners of L, notched and odd plots: no buildable point is nearer to the boundary than asked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { buildable } = await import('../web/js/sitecalc.js');
const seg = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2))); return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]); };
const PLOTS = {
  L: [[0, 0], [45, 0], [45, 20], [20, 20], [20, 45], [0, 45]],
  clockwiseL: [[0, 45], [20, 45], [20, 20], [45, 20], [45, 0], [0, 0]],
  notch: [[0, 0], [60, 0], [60, 50], [40, 50], [40, 30], [25, 30], [25, 50], [0, 50]],
  slanted: [[0, 0], [60, 5], [45, 34], [62, 58], [5, 50]],
};
for (const [name, plot] of Object.entries(PLOTS)) for (const [f, sd] of [[4, 4], [6, 3]]) {
  const { region } = buildable({ plot, frontEdges: [0] }, { setback_front: f, setback_side: sd, setback_rear: sd });
  assert.ok(region.length, name);
  const near = Math.min(...region.flatMap((s) => s.outer.flatMap((a, i) => { const b = s.outer[(i + 1) % s.outer.length]; return Array.from({ length: 11 }, (_, k) => [a[0] + (b[0] - a[0]) * k / 10, a[1] + (b[1] - a[1]) * k / 10]); })).map((p) => Math.min(...plot.map((a, i) => seg(p, a, plot[(i + 1) % plot.length])))));
  assert.ok(near >= Math.min(f, sd) - 0.02, `${name} ${f}/${sd}: ${near.toFixed(2)} m`);
}
console.log('setback-inward-corner.mjs: ALL PASSED');
