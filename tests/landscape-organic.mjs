// Organic landscape (web/js/landscape-organic.js): smooth outlines, meandering paths, groves with a species mix, and the
// one-click concept generator. Uses a small plant fixture so it does not depend on the researched palette.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { DETAIL_DEFAULTS } = await import('../web/js/parametric.js');
const { computeDesign } = await import('../web/js/metrics.js');
const LS = await import('../web/js/landscape.js');
const O = await import('../web/js/landscape-organic.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const PLANTS = [
  { id: 'ghaf', form: 'tree', canopy_m: 10, origin: 'native', water: 'very_low' },
  { id: 'sidr', form: 'tree', canopy_m: 8, origin: 'native', water: 'low' },
  { id: 'date', form: 'palm', canopy_m: 6, origin: 'native', water: 'medium' },
  { id: 'arta', form: 'shrub', canopy_m: 2, origin: 'native', water: 'very_low' },
  { id: 'thumam', form: 'grass', canopy_m: 1, origin: 'native', water: 'very_low' },
];
const mixOf = () => ({ trees: [['ghaf', 0.5], ['sidr', 0.3], ['date', 0.2]], shrubs: [['arta', 1]], ground: [['thumam', 1]] });
const MIXES = { desert_garden: mixOf(), oasis_court: mixOf(), wadi_park: mixOf() };
const byId = Object.fromEntries(PLANTS.map((p) => [p.id, p]));
function scenario() {
  const project = newProject('Organic test');
  project.site.plot = [[0, 0], [120, 0], [120, 90], [0, 90]];
  const a = createBuilding([[15, 15], [45, 15], [45, 40], [15, 40]], { name: 'A', use: 'residential', floors: 8, ftf: 3.2, details: { ...DETAIL_DEFAULTS, ground_height: 4 } });
  const b = createBuilding([[75, 50], [105, 50], [105, 75], [75, 75]], { name: 'B', use: 'residential', floors: 8, ftf: 3.2, details: { ...DETAIL_DEFAULTS, ground_height: 4 } });
  return { project, alt: { id: 'a1', name: 'Option', masses: [a, b], landscape: LS.emptyLandscape() } };
}

// 1. seeded random: repeatable, in range
{
  const a = O.rng(42), b = O.rng(42), c = O.rng(43);
  const xs = Array.from({ length: 50 }, () => a());
  eq(xs, Array.from({ length: 50 }, () => b()), 'same seed, same numbers');
  ok(xs.every((v) => v >= 0 && v < 1) && xs[0] !== c(), 'in [0,1) and seed matters');
}

// 2. smooth outline: a square becomes a curved shape inside it, still simple, a bit smaller
{
  const sq = [[0, 0], [20, 0], [20, 20], [0, 20]];
  const s = O.smoothRing(sq);
  ok(s.length > 12 && P.isSimple(s), 'more points, simple');
  const a = P.ringArea(s);
  ok(a < 400 && a > 300, `rounded area ${a}`);
  ok(s.every(([x, y]) => x >= -0.01 && x <= 20.01 && y >= -0.01 && y <= 20.01), 'stays inside the drawn outline');
  eq(O.smoothRing([[0, 0], [1, 0]]), [[0, 0], [1, 0]], 'too few points: unchanged');
}

// 3. organic blob: closed simple ring around the centre, about the asked size
{
  const r = O.blob(50, 40, 10, O.rng(3));
  ok(P.isSimple(r) && P.inRing([50, 40], r), 'simple, contains its centre');
  const a = P.ringArea(r);
  ok(a > 120 && a < 520, `blob area ${a}`);
}

// 4. meandering path: right width, follows the line, makes a usable zone; straight option; clear errors
{
  const ring = O.pathRing([[0, 0], [60, 0]], 3, O.rng(5));
  const a = P.ringArea(ring);
  ok(a > 170 && a < 215, `60 m × 3 m path ≈ 180 m² (meander adds a little): ${a}`);
  const ys = ring.map((p) => p[1]);
  ok(Math.max(...ys) - Math.min(...ys) > 3.5, 'it wanders sideways');
  const z = LS.makeZone('paving', ring);
  ok(z.kind === 'paving' && z.ring.length === ring.length, 'accepted as a landscape zone');
  const straight = O.pathRing([[0, 0], [60, 0]], 3, null, { meander: false });
  ok(Math.abs(P.ringArea(straight) - 180) < 1, 'straight path area exact');
  assert.throws(() => O.pathRing([[0, 0]], 3, O.rng(1)), /two points/); checks++;
  assert.throws(() => O.pathRing([[0, 0], [10, 0]], 0.2, O.rng(1)), /width/); checks++;
}

// 5. grove: inside the region, natural spacing, species follow the mix, crown from the species
{
  const region = [{ outer: [[0, 0], [60, 0], [60, 60], [0, 60]], holes: [] }];
  const trees = O.scatterTrees(region, MIXES.desert_garden.trees, byId, O.rng(9), { areaPerTree: 60 });
  ok(trees.length >= 40 && trees.length <= 60, `about 60 trees on 3,600 m²: ${trees.length}`);
  ok(trees.every((t) => t.x >= 0 && t.x <= 60 && t.y >= 0 && t.y <= 60), 'all inside');
  for (let i = 0; i < trees.length; i++) for (let j = i + 1; j < trees.length; j++)
    assert.ok(Math.hypot(trees[i].x - trees[j].x, trees[i].y - trees[j].y) >= 0.7 * (trees[i].canopy + trees[j].canopy) / 2 - 1e-6);
  checks++;
  const share = (id) => trees.filter((t) => t.species === id).length / trees.length;
  ok(share('ghaf') > 0.3 && share('ghaf') < 0.7 && share('date') < 0.4, 'mix shares roughly kept');
  ok(trees.every((t) => t.canopy >= byId[t.species].canopy_m * 0.8 - 0.01 && t.canopy <= byId[t.species].canopy_m * 1.1 + 0.01), 'crown 80–110% of the species size');
  const keep = [[{ outer: [[0, 0], [30, 0], [30, 60], [0, 60]], holes: [] }]];
  ok(O.scatterTrees(region, MIXES.desert_garden.trees, byId, O.rng(9), { areaPerTree: 60, keepOut: keep }).every((t) => t.x >= 30), 'keep-out respected');
  const noId = (ts) => ts.map(({ id, ...t }) => t);
  eq(noId(O.scatterTrees(region, MIXES.desert_garden.trees, byId, O.rng(9))), noId(O.scatterTrees(region, MIXES.desert_garden.trees, byId, O.rng(9))), 'same seed, same grove');
}

// 6. concept generator: every theme gives a valid, repeatable landscape that the figures accept
for (const theme of Object.keys(O.THEMES)) {
  const { project, alt } = scenario();
  const D0 = computeDesign(project, alt);
  const c1 = O.generateConcept(D0, { theme, seed: 11, mixes: MIXES, plants: PLANTS });
  const c2 = O.generateConcept(D0, { theme, seed: 11, mixes: MIXES, plants: PLANTS });
  const strip = (c) => ({ zones: c.zones.map(({ id, ...z }) => z), trees: c.trees.map(({ id, ...t }) => t) });
  eq(strip(c1), strip(c2), `${theme}: same seed, same concept`);
  const c3 = O.generateConcept(D0, { theme, seed: 12, mixes: MIXES, plants: PLANTS });
  ok(JSON.stringify(strip(c3)) !== JSON.stringify(strip(c1)), `${theme}: another seed, another layout`);
  ok(c1.zones.length >= 6 && c1.trees.length >= 5, `${theme}: zones ${c1.zones.length}, trees ${c1.trees.length}`);
  ok(c1.zones.every((z) => LS.ZONE_KINDS[z.kind] && P.isSimple(z.ring) && P.ringArea(z.ring) >= 1 && z.organic), `${theme}: every zone is a usable outline`);
  const kinds = new Set(c1.zones.map((z) => z.kind));
  ok(kinds.has('planting') && kinds.has('paving'), `${theme}: planting and paths`);
  if (theme === 'desert_garden') ok(!kinds.has('lawn') && kinds.has('gravel') && kinds.has('wadi'), 'desert garden: no lawn, gravel and a wadi');
  if (theme === 'oasis_court') ok(kinds.has('lawn') && kinds.has('water'), 'oasis: lawn and water');
  if (theme === 'wadi_park') ok(kinds.has('wadi'), 'wadi park has its wadi');
  // through the normal figures: trees all counted (none in a building / off the plot), nothing double counted
  alt.landscape = { zones: c1.zones, trees: c1.trees };
  const LF = computeDesign(project, alt).landscape;
  eq(LF.treesBlocked, 0, `${theme}: no tree inside a building or off the plot`);
  eq(LF.trees, c1.trees.length, `${theme}: all trees counted`);
  ok(LF.assigned <= LF.openArea + 0.5 && LF.assigned > 0.25 * LF.openArea, `${theme}: covers ${Math.round((100 * LF.assigned) / LF.openArea)}% of the open ground`);
  if (theme === 'oasis_court') ok(LF.byKind.water > 10, `oasis: the water feature is not buried under the paths (${Math.round(LF.byKind.water)} m²)`);
  const wz = c1.zones.find((z) => z.kind === 'wadi');
  if (wz) ok(LF.byKind.wadi > 0.55 * P.ringArea(wz.ring), `${theme}: the wadi runs on open ground, not through the buildings`);
  // trees keep off paths and water
  const hard = c1.zones.filter((z) => z.kind === 'paving' || z.kind === 'water').map((z) => [{ outer: z.ring, holes: [] }]);
  ok(c1.trees.every((t) => !hard.some((h) => P.inRegion([t.x, t.y], h))), `${theme}: no tree on a path or in water`);
  ok(c1.trees.every((t) => byId[t.species]), `${theme}: every tree has a species from the mix`);
}

// 7. clear messages
{
  const { project, alt } = scenario();
  const D0 = computeDesign(project, alt);
  assert.throws(() => O.generateConcept(D0, { theme: 'jungle', mixes: MIXES, plants: PLANTS }), /theme/); checks++;
  assert.throws(() => O.generateConcept(D0, { theme: 'oasis_court', mixes: {}, plants: PLANTS }), /species mix/); checks++;
  project.site.plot = [[0, 0], [12, 0], [12, 10], [0, 10]];
  alt.masses = [];
  assert.throws(() => O.generateConcept(computeDesign(project, alt), { theme: 'oasis_court', mixes: MIXES, plants: PLANTS }), /too little open ground/); checks++;
}
console.log(`landscape-organic: ${checks} checks passed`);

// 8. with the researched palette (web/js/plants-uae.js): every theme generates, the figures add up by hand
{
  const DATA = await import('../web/js/plants-uae.js');
  const real = Object.fromEntries(DATA.PLANTS.map((p) => [p.id, p]));
  for (const theme of Object.keys(O.THEMES)) {
    ok(DATA.MIXES[theme], `${theme}: the palette has a mix for this theme`);
    const { project, alt } = scenario();
    const c = O.generateConcept(computeDesign(project, alt), { theme, seed: 3, mixes: DATA.MIXES, plants: DATA.PLANTS });
    alt.landscape = { zones: c.zones, trees: c.trees, concept: { theme: c.theme, seed: c.seed } };
    const LF = computeDesign(project, alt).landscape, PF = LF.planting;
    ok(c.trees.length >= 5 && c.trees.every((t) => real[t.species] && ['tree', 'palm'].includes(real[t.species].form)), `${theme}: real tree species`);
    eq(PF.trees, LF.trees, `${theme}: schedule counts every tree`);
    eq(PF.unspecified, 0, `${theme}: every tree has a species`);
    const native = c.trees.filter((t) => real[t.species].origin === 'native').length;
    ok(Math.abs(PF.nativePct - (100 * native) / c.trees.length) < 1e-9, `${theme}: native share by hand`);
    // tree irrigation by hand from the class rates
    let lpd = 0, missing = false;
    for (const t of c.trees) { const r = DATA.WATER_CLASSES[real[t.species].water].lpd_tree; if (r == null) missing = true; else lpd += r; }
    ok(Math.abs(PF.irrigation.treeLpd - lpd) < 1e-6, `${theme}: tree irrigation ${Math.round(lpd)} L/day by hand`);
    if (missing) ok(!PF.irrigation.complete, `${theme}: a missing tree rate is reported`);
    eq(LF.concept, { theme, seed: 3 }, `${theme}: the concept is remembered for Shuffle`);
    if (theme === 'desert_garden') ok(LF.byKind.lawn === 0 && LF.dry > 0, 'desert garden: no lawn, dry landscape counted');
  }
  // a tree placed by hand with a species; an unknown or non-tree species is refused
  const t = LS.makeTrees([[5, 5]], { canopy: 6, species: 'ghaf' });
  eq(t[0].species, 'ghaf', 'species kept on the tree');
  ok(!('species' in LS.makeTrees([[5, 5]], { canopy: 6 })[0]), 'no species: plain tree as before');
  assert.throws(() => LS.makeTrees([[5, 5]], { canopy: 6, species: 'arta' }), /tree or palm/); checks++;
  // the user's own targets become checks
  const { project, alt } = scenario();
  project.landscape = { targets: { min_native_pct: 90, max_irrigation_m3d: 0.001 } };
  alt.landscape = { zones: [], trees: LS.makeTrees([[60, 20], [70, 20]], { canopy: 6, species: 'ghaf' }) };
  const rows = LS.landscapeChecks(computeDesign(project, alt).landscape);
  eq(rows.map((r) => [r[0], r[3]]), [['Native trees', true], ['Irrigation demand', false]], 'native 100% passes; 2 ghaf need more than 1 litre a day');
}
console.log(`landscape-organic (with palette): ${checks} checks passed`);
