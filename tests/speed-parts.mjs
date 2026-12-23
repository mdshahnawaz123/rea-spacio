/** The quick ways used by the generator give what the plain ways give, and a background job can be stopped. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js'), { shortestWalks } = await import('../web/js/shortest-walks.js');
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const star = (cx, cy, r, n) => Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n, q = r * (0.4 + 0.6 * rnd()); return [cx + q * Math.cos(a), cy + q * Math.sin(a)]; });

// grid points by rows, and one by one
for (let k = 0; k < 40; k++) {
  const R = [{ outer: star(0, 0, 20, 9), holes: [P.cw(star(0, 0, 5, 5))] }, { outer: star(45, 5, 15, 7), holes: [] }], xs = P.steps(-21.3, 62, 1.7), ys = P.steps(-22.1, 25, 1.3);
  const plain = []; for (const x of xs) for (const y of ys) if (P.inRegion([x, y], R)) plain.push([x, y]);
  assert.ok(plain.length > 50); assert.deepEqual(P.gridInRegion(xs, ys, R), plain);
}
assert.deepEqual(P.gridInRegion([], [1], P.rect(0, 0, 2, 2)), []);
// area inside a turned rectangle
for (let k = 0; k < 60; k++) {
  const R = [{ outer: star(0, 0, 12, 11), holes: k % 2 ? [P.cw(star(0, 0, 3, 5))] : [] }], q = P.orientedRect([rnd() * 8 - 4, rnd() * 8 - 4], 6 + 8 * rnd(), 5 + 5 * rnd(), rnd() * 3);
  const exact = P.regionArea(P.intersect([q], R)); assert.ok(Math.abs(P.areaWithin(R, P.ccw(q.outer)) - exact) < 0.05, `${k}: ${exact}`);
}
assert.deepEqual(P.intersect(P.rect(0, 0, 5, 5), P.rect(6, 0, 9, 5)), []); assert.equal(P.regionArea(P.intersect(P.rect(0, 0, 5, 5), P.rect(4, 4, 9, 5))), 1);
// walks, against the plain search
for (let k = 0; k < 20; k++) {
  const n = 60, adj = Array.from({ length: n }, () => []); for (let e = 0; e < 110; e++) { const a = Math.floor(rnd() * n), b = Math.floor(rnd() * n), w = 0.1 + rnd(); adj[a].push([b, w]); adj[b].push([a, w]); }
  const start = Array.from({ length: n }, (_, i) => (i % 29 === 3 ? rnd() : Infinity)), slow = start.slice();
  for (let round = 0; round < n; round++) for (let i = 0; i < n; i++) for (const [j, w] of adj[i]) if (slow[i] + w < slow[j]) slow[j] = slow[i] + w;
  assert.deepEqual(shortestWalks(adj, start.slice()), slow);
}

// a job in the background: stopping one ends the worker at once, another that waited in it is started again and finishes
const workers = [];
globalThis.Worker = class { constructor() { this.sent = []; workers.push(this); } postMessage(m) { this.sent.push(m); } terminate() { this.ended = true; } };
const { runJob, cancelled } = await import('../web/js/design-jobs.js');
const control = new AbortController(), heard = [];
const first = runJob({ type: 'quick' }, null, { signal: control.signal }), second = runJob({ type: 'figures', alts: [] }, (...p) => heard.push(p));
assert.equal(workers.length, 1); assert.equal(workers[0].sent.length, 2);
control.abort();
await assert.rejects(first, cancelled);
assert.ok(workers[0].ended); assert.equal(workers.length, 2); assert.equal(workers[1].sent.length, 1);
const again = workers[1].sent[0]; assert.equal(again.job.type, 'figures');
workers[1].onmessage({ data: { id: again.id, progress: [1, 2] } }); workers[1].onmessage({ data: { id: again.id, result: 'done' } });
assert.equal(await second, 'done'); assert.deepEqual(heard, [[1, 2]]);
await assert.rejects(runJob({ type: 'quick' }, null, { signal: AbortSignal.abort() }), cancelled);
console.log('speed-parts: ok');
process.exit(0);
