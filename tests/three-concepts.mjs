// T-043: "Generate three concepts" picks three distinct forms suited to the plot
// (at most one tower, at most one bar, at least one of courtyard / u_block / l_block)
// ranked by GFA closeness to target and coverage under limit, with one-line reasons.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { newProject } = await import('../web/js/model.js');
const { buildable, plotArea } = await import('../web/js/sitecalc.js');
const { generateAll, selectThreeConcepts, TYPOLOGIES } = await import('../web/js/generate.js');
const P = await import('../web/js/poly.js');

const TOWERS = new Set(['point_tower', 'podium_towers']);
const PERIMETER = new Set(['courtyard', 'u_block', 'l_block']);

function runForPlot(label, plot, roadAngle = 0) {
  const p = newProject(label);
  p.site.plot = plot;
  const A = plotArea(p.site);
  const { region: B } = buildable(p.site, p.brief);
  const ctx = { B, plotArea: A, brief: p.brief, roadAngle };
  const all = generateAll(ctx);
  assert.equal(all.length, TYPOLOGIES.length, `${label}: Explore all six should still return all 6 typologies`);
  const picks = selectThreeConcepts(all, ctx);
  assert.equal(picks.length, 3, `${label}: expected 3 concepts, got ${picks.length}`);

  const kinds = picks.map((o) => o.kind);
  assert.equal(new Set(kinds).size, 3, `${label}: picks must be 3 distinct forms, got ${kinds.join(', ')}`);

  const towerCount = kinds.filter((k) => TOWERS.has(k)).length;
  assert.ok(towerCount <= 1, `${label}: must never pick two tower forms, got ${kinds.join(', ')}`);

  const barCount = kinds.filter((k) => k === 'slabs').length;
  assert.ok(barCount <= 1, `${label}: at most one bar form, got ${kinds.join(', ')}`);

  const hasValidPerimeter = all.some((o) => PERIMETER.has(o.kind) && o.masses.length > 0);
  if (hasValidPerimeter) {
    assert.ok(kinds.some((k) => PERIMETER.has(k)), `${label}: must include one of courtyard/U/L, got ${kinds.join(', ')}`);
  }

  for (const o of picks) {
    assert.ok(o.masses.length > 0, `${label}: picked ${o.kind} must have masses`);
    assert.ok(typeof o.reason === 'string' && o.reason.trim().length >= 8, `${label}: ${o.kind} must have a one-line reason`);
  }
  return { all, picks, kinds };
}

// 1. Standard 110 x 80 m rectangular plot
const r1 = runForPlot('110x80 rect', [[0, 0], [110, 0], [110, 80], [0, 80]], 0);
assert.ok(r1.kinds.includes('l_block') || r1.kinds.includes('u_block'), `110x80 should surface U or L block, got ${r1.kinds.join(', ')}`);

// 2. L-shaped plot
const r2 = runForPlot('L-shaped plot', [[0, 0], [120, 0], [120, 45], [55, 45], [55, 100], [0, 100]], 0);
assert.ok(r2.kinds.includes('l_block') || r2.kinds.includes('u_block'), `L-shaped plot should pick U or L block, got ${r2.kinds.join(', ')}`);

// 3. Narrow 40 x 160 m plot
const r3 = runForPlot('40x160 narrow', [[0, 0], [40, 0], [40, 160], [0, 160]], 0);
assert.ok(r3.kinds.includes('slabs'), `40x160 narrow plot should include slabs, got ${r3.kinds.join(', ')}`);

// 4. Empty-mass options are dropped; if slabs has no masses, still picks 3 distinct forms with <=1 tower
{
  const p = newProject('no-slabs');
  p.site.plot = [[0, 0], [110, 0], [110, 80], [0, 80]];
  const A = plotArea(p.site);
  const { region: B } = buildable(p.site, p.brief);
  const ctx = { B, plotArea: A, brief: p.brief, roadAngle: 0 };
  const all = generateAll(ctx).map((o) => (o.kind === 'slabs' ? { ...o, masses: [] } : o));
  const picks = selectThreeConcepts(all, ctx);
  assert.equal(picks.length, 3, 'should still pick 3 concepts when slabs is empty');
  assert.ok(!picks.some((o) => o.kind === 'slabs'), 'empty slabs must be dropped');
  assert.ok(picks.filter((o) => TOWERS.has(o.kind)).length <= 1, 'never pick 2 towers even when slabs is missing');
  assert.ok(picks.some((o) => PERIMETER.has(o.kind)), 'must include perimeter form');
}

// 5. Coverage compliance ranks ahead of over-coverage, and exact ties break in original order
{
  const rect = (w, h) => P.rect(0, 0, w, h);
  const mk = (kind, name, area, floors) => ({ kind, name, masses: [{ shapes: rect(Math.sqrt(area), Math.sqrt(area)), floors }], notes: [] });
  const ctx = { plotArea: 10000, brief: { target_gfa: 20000, max_far: 3, max_coverage: 50 } };
  const synthetic = [
    mk('podium_towers', 'Podium + towers', 6000, 3), // 60% coverage (OVER 50% limit)
    mk('point_tower', 'Point tower + plaza', 3000, 7), // 30% coverage (OK)
    mk('courtyard', 'Courtyard block', 4000, 5), // 40% coverage, 20000 GFA (tie #1)
    mk('u_block', 'U-block', 4000, 5), // 40% coverage, 20000 GFA (tie #2)
    mk('l_block', 'L-block', 4000, 5), // 40% coverage, 20000 GFA (tie #3)
    mk('slabs', 'Parallel slabs', 3500, 6), // 35% coverage, 21000 GFA
  ];
  const picks = selectThreeConcepts(synthetic, ctx);
  assert.equal(picks.length, 3);
  assert.ok(picks.some((o) => o.kind === 'point_tower'), 'compliant point_tower must beat over-coverage podium_towers');
  assert.ok(!picks.some((o) => o.kind === 'podium_towers'), 'over-coverage tower must not be chosen over compliant tower');
  assert.ok(picks.some((o) => o.kind === 'courtyard'), 'exact tie among perimeter forms should tie-break in original order (courtyard first)');
}

console.log('three-concepts tests: PASS', {
  rect110x80: r1.picks.map((o) => `${o.kind} (${o.reason})`),
  lShape: r2.picks.map((o) => `${o.kind} (${o.reason})`),
  narrow40x160: r3.picks.map((o) => `${o.kind} (${o.reason})`),
});
