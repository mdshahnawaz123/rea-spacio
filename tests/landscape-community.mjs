// Community patterns and figures: the courtyard-commons and paseo-spine layouts of the concept generator, and the
// community experience figures (Green Space Factor, shared open space per home, play near every building).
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
const C = await import('../web/js/landscape-community.js');
const DATA = await import('../web/js/plants-uae.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} ≈ ${b}`); checks++; };
const details = { ...DETAIL_DEFAULTS, ground_height: 4 };
// Two blocks facing each other across the middle of a 120 × 90 plot; the street is the bottom edge.
function scenario() {
  const project = newProject('Community test');
  project.site.plot = [[0, 0], [120, 0], [120, 90], [0, 90]];
  project.site.frontEdges = [0];
  const a = createBuilding([[10, 20], [35, 20], [35, 70], [10, 70]], { name: 'West block', use: 'residential', floors: 5, ftf: 3.2, details });
  const b = createBuilding([[85, 20], [110, 20], [110, 70], [85, 70]], { name: 'East block', use: 'residential', floors: 5, ftf: 3.2, details });
  return { project, alt: { id: 'a1', name: 'Option', masses: [a, b], landscape: LS.emptyLandscape() } };
}
const gen = (D, o) => O.generateConcept(D, { mixes: DATA.MIXES, plants: DATA.PLANTS, seed: 4, ...o });
const real = Object.fromEntries(DATA.PLANTS.map((p) => [p.id, p]));

// 1. Green Space Factor by hand (the Malmö method): 1,000 m² lawn ×1 + 500 planting ×1 + 100 water ×1 + 400 paving ×0
//    + a 200 m² roof garden ×0.6, on a 10,000 m² plot = (1000 + 500 + 100 + 0 + 120) / 10000 = 0.172
{
  const LF = { plotArea: 10000, roofSoft: 200, byKind: { lawn: 1000, planting: 500, water: 100, paving: 400, road: 300, play: 0, pool: 0, gravel: 0, wadi: 0 }, zones: [] };
  const CF = C.communityFigures(LF, { masses: [], units: 50 }, null);
  near(CF.gsf, 0.172, 1e-9, 'GSF');
  eq(CF.gsfMissing, [], 'no surface without a factor');
  near(CF.shared, 2000, 1e-9, 'shared open space leaves out the road'); near(CF.sharedPct, 20, 1e-9, 'share of plot'); near(CF.sharedPerHome, 40, 1e-9, 'per home');
  // gravel and wadi have no published factor: they count 0 and are named until the user sets one
  const LF2 = { ...LF, byKind: { ...LF.byKind, gravel: 1000, wadi: 200 } };
  const c2 = C.communityFigures(LF2, { masses: [], units: 0 }, null);
  near(c2.gsf, 0.172, 1e-9, 'unsourced surfaces add nothing by default'); eq(c2.gsfMissing, ['gravel', 'wadi'], 'and are named');
  eq(c2.sharedPerHome, null, 'no homes: no per-home figure');
  const c3 = C.communityFigures(LF2, { masses: [], units: 0 }, { gravel: 0.2, wadi: 0.5, roof: 7 });
  near(c3.gsf, (1000 + 500 + 100 + 120 + 200 + 100) / 10000, 1e-9, 'own factors used; an out-of-range factor is ignored'); eq(c3.gsfMissing, [], 'nothing missing now');
}

// 2. courtyard commons: a court at the heart with a play area and a ring of shade trees; a path from every building
for (const theme of ['oasis_court', 'desert_garden']) {
  const { project, alt } = scenario();
  const D = computeDesign(project, alt);
  const c = gen(D, { theme, pattern: 'courtyard' });
  eq(c.pattern, 'courtyard', 'pattern returned');
  const court = c.zones.find((z) => z.court), play = c.zones.find((z) => z.kind === 'play');
  ok(court && court.kind === (theme === 'oasis_court' ? 'lawn' : 'gravel'), `${theme}: the court is ${theme === 'oasis_court' ? 'lawn' : 'a gravel court (no lawn in this theme)'}`);
  ok(play && P.inRing(P.centroid(play.ring), court.ring), `${theme}: the play area sits in the court`);
  const cc = P.centroid(court.ring);
  ok(cc[0] > 40 && cc[0] < 80, `${theme}: the court lies between the two blocks (x = ${cc[0].toFixed(0)})`);
  const ring = c.trees.filter((t) => t.shade);
  ok(ring.length >= 5 && ring.every((t) => real[t.species].form === 'tree'), `${theme}: ${ring.length} shade trees (broad crowns, not palms) around the court`);
  ok(c.zones.filter((z) => z.path).length >= 2, `${theme}: paths reach the court`);
  alt.landscape = { zones: c.zones, trees: c.trees };
  const LF = computeDesign(project, alt).landscape, CF = LF.community;
  eq(LF.treesBlocked, 0, `${theme}: all trees on open ground`);
  ok(CF.hasPlay && CF.buildings.length === 2 && CF.buildings.every((b) => b.playDistance < 40), `${theme}: play within 40 m of both blocks`);
  ok(CF.playArea > 20, `${theme}: play area ${Math.round(CF.playArea)} m² not buried under paths`);
  const noTreeOnPlay = c.trees.every((t) => !P.inRing([t.x, t.y], play.ring));
  ok(noTreeOnPlay, `${theme}: no tree inside the play area`);
}

// 3. paseo spine: an avenue from the street through the site, trees both sides, plazas and play along it
{
  const { project, alt } = scenario();
  const D = computeDesign(project, alt);
  const c = gen(D, { theme: 'oasis_court', pattern: 'paseo', streetPoint: [60, 0] });
  const av = c.zones.find((z) => z.paseo);
  ok(av && av.kind === 'paving', 'the avenue is paving');
  const ys = av.ring.map((p) => p[1]), xs = av.ring.map((p) => p[0]);
  ok(Math.min(...ys) < 3 && Math.max(...ys) > 75, `runs from the street (y ${Math.min(...ys).toFixed(0)}) to the far side (y ${Math.max(...ys).toFixed(0)})`);
  ok(Math.min(...xs) > 40 && Math.max(...xs) < 80, 'between the blocks');
  eq(c.zones.filter((z) => z.plaza).length, 2, 'two small plazas along it');
  ok(c.zones.some((z) => z.kind === 'play'), 'a play area beside it');
  const shade = c.trees.filter((t) => t.shade), cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  ok(shade.length >= 10 && shade.some((t) => t.x < cx) && shade.some((t) => t.x > cx), `${shade.length} shade trees on both sides`);
  ok(shade.every((t) => !P.inRing([t.x, t.y], av.ring)), 'none on the avenue itself');
  alt.landscape = { zones: c.zones, trees: c.trees };
  const LF = computeDesign(project, alt).landscape;
  eq(LF.treesBlocked, 0, 'all trees on open ground');
  // same seed, same result; the garden pattern is unchanged by the new option
  const strip = (x) => ({ zones: x.zones.map(({ id, ...z }) => z), trees: x.trees.map(({ id, ...t }) => t) });
  eq(strip(gen(D, { theme: 'oasis_court', pattern: 'paseo', streetPoint: [60, 0] })), strip(c), 'deterministic');
  eq(strip(gen(D, { theme: 'oasis_court', pattern: 'garden' })), strip(gen(D, { theme: 'oasis_court' })), 'garden is the default');
  assert.throws(() => gen(D, { theme: 'oasis_court', pattern: 'maze' }), /layout pattern/); checks++;
}

// 4. figures through the normal pipeline and the user's own targets as checks
{
  const { project, alt } = scenario();
  const c = gen(computeDesign(project, alt), { theme: 'oasis_court', pattern: 'courtyard' });
  alt.landscape = { zones: c.zones, trees: c.trees };
  project.landscape = { targets: { min_gsf: 0.99, min_shared_open_pct: 10, min_open_per_home: 1, max_play_distance_m: 60 } };
  const D = computeDesign(project, alt), CF = D.landscape.community;
  ok(CF.gsf > 0.2 && CF.gsf < 0.9, `GSF ${CF.gsf.toFixed(2)}`);
  near(CF.sharedPct, (100 * CF.shared) / 10800, 1e-9, 'shared share of the 10,800 m² plot');
  ok(CF.homes === D.units && (CF.homes === 0 || Math.abs(CF.sharedPerHome - CF.shared / CF.homes) < 1e-9), 'per home uses the design\'s home count');
  const rows = LS.landscapeChecks(D.landscape).filter((r) => ['Green Space Factor', 'Shared open space', 'Open space per home', 'Play area near every building'].includes(r[0]));
  eq(rows.map((r) => r[0]), ['Green Space Factor', 'Shared open space', 'Open space per home', 'Play area near every building'], 'four community checks');
  eq(rows[0][3], false, 'GSF 0.99 is not met'); eq(rows[1][3], true, 'shared open space over 10%'); eq(rows[3][3], true, 'play within 60 m');
  // no play area at all: the play check fails and says why
  alt.landscape.zones = alt.landscape.zones.filter((z) => z.kind !== 'play');
  const r2 = LS.landscapeChecks(computeDesign(project, alt).landscape).find((r) => r[0] === 'Play area near every building');
  eq([r2[2], r2[3]], ['no play area', false], 'no play area reported');
}
console.log(`landscape-community: ${checks} checks passed`);
