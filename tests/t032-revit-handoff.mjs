// T-032 Part A: Revit native handoff (revit-handoff.json) schema & geometry parity tests.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { floorBase, storeyHeight } = await import('../web/js/parametric.js');
const { buildRevitHandoff, REVIT_HANDOFF_SCHEMA } = await import('../web/js/revit-handoff.js');

const schema = JSON.parse(fs.readFileSync(new URL('../docs/revit-handoff.schema.json', import.meta.url), 'utf8'));

// Lightweight JSON Schema Draft 2020-12 validator covering const, type, required, properties, items, minItems, maxItems, minimum, exclusiveMinimum, enum, $ref
function resolveRef(ref, root) {
  if (!ref.startsWith('#/')) throw new Error(`Unsupported ref ${ref}`);
  return ref.slice(2).split('/').reduce((obj, k) => obj[k], root);
}
function validateAgainstSchema(data, node, root, path = '$') {
  const s = node.$ref ? resolveRef(node.$ref, root) : node;
  if ('const' in s) {
    if (data !== s.const) throw new Error(`${path}: expected const ${JSON.stringify(s.const)}, got ${JSON.stringify(data)}`);
  }
  if (s.enum) {
    if (!s.enum.includes(data)) throw new Error(`${path}: value ${JSON.stringify(data)} not in enum ${JSON.stringify(s.enum)}`);
  }
  if (s.type) {
    const types = Array.isArray(s.type) ? s.type : [s.type];
    const okType = types.some((t) => {
      if (t === 'null') return data === null;
      if (t === 'array') return Array.isArray(data);
      if (t === 'integer') return typeof data === 'number' && Number.isInteger(data);
      if (t === 'number') return typeof data === 'number' && Number.isFinite(data);
      if (t === 'object') return data !== null && typeof data === 'object' && !Array.isArray(data);
      return typeof data === t;
    });
    if (!okType) throw new Error(`${path}: expected type ${JSON.stringify(s.type)}, got ${typeof data} (${JSON.stringify(data)?.slice(0, 60)})`);
  }
  if (typeof data === 'number') {
    if (s.minimum != null && data < s.minimum) throw new Error(`${path}: ${data} < minimum ${s.minimum}`);
    if (s.exclusiveMinimum != null && data <= s.exclusiveMinimum) throw new Error(`${path}: ${data} <= exclusiveMinimum ${s.exclusiveMinimum}`);
  }
  if (typeof data === 'string' && s.minLength != null && data.length < s.minLength) {
    throw new Error(`${path}: string length ${data.length} < minLength ${s.minLength}`);
  }
  if (Array.isArray(data)) {
    if (s.minItems != null && data.length < s.minItems) throw new Error(`${path}: length ${data.length} < minItems ${s.minItems}`);
    if (s.maxItems != null && data.length > s.maxItems) throw new Error(`${path}: length ${data.length} > maxItems ${s.maxItems}`);
    if (s.items) data.forEach((item, idx) => validateAgainstSchema(item, s.items, root, `${path}[${idx}]`));
  }
  if (data !== null && typeof data === 'object' && !Array.isArray(data)) {
    for (const req of s.required || []) {
      if (!(req in data)) throw new Error(`${path}: missing required key "${req}"`);
    }
    if (s.properties) {
      for (const [k, propSchema] of Object.entries(s.properties)) {
        if (k in data) validateAgainstSchema(data[k], propSchema, root, `${path}.${k}`);
      }
    }
  }
}

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: got ${a}, expected ${b}`); checks += 1; };

// Build a synthetic 2-building project (Tower + Podium with T-031 facade study openings/fins)
const project = newProject('T032 Synthetic Two-Building');
project.site.address = 'Synthetic Plot 42';
project.site.origin = { lat: 25.2048, lon: 55.2708 };
project.site.plot = [[0, 0], [110, 0], [110, 80], [0, 80]];

const b1 = createBuilding([[15, 15], [55, 15], [55, 35], [15, 35]], {
  name: 'North Block',
  use: 'residential',
  floors: 4,
  ftf: 3.2,
});
b1.facadeStudy = {
  N: { wwr: 50, window_spacing: 3.0 },
  S: { wwr: 35, window_spacing: 3.0, hFinDepth: 1.0, hFinSpacing: 1.6 },
  E: { wwr: 30, window_spacing: 3.0 },
  W: { wwr: 30, window_spacing: 3.0, vFinDepth: 0.8, vFinSpacing: 2.0 },
};

const b2 = createBuilding([[65, 15], [95, 15], [95, 45], [65, 45]], {
  name: 'East Retail & Office',
  use: 'office',
  floors: 3,
  ftf: 3.8,
});

const D = computeDesign(project, { id: 'opt1', name: 'Scheme A', masses: [b1, b2] });
const handoff = buildRevitHandoff(project, D, { altName: 'Scheme A', wallThickness: 0.35, generatedAt: '2026-12-10T12:00:00.000Z' });

// 1. Validate live export against JSON Schema
validateAgainstSchema(handoff, schema, schema);
ok(handoff.schema === REVIT_HANDOFF_SCHEMA && handoff.units === 'metres', 'schema version and units valid');
ok(handoff.buildings.length === 2, '2 buildings exported');

// 2. Validate saved synthetic fixture against JSON Schema
const fixtureUrl = new URL('./fixtures/revit-handoff-sample.json', import.meta.url);
if (fs.existsSync(fixtureUrl)) {
  const sample = JSON.parse(fs.readFileSync(fixtureUrl, 'utf8'));
  validateAgainstSchema(sample, schema, schema);
  ok(sample.schema === REVIT_HANDOFF_SCHEMA && sample.buildings.length === 2, 'saved synthetic sample fixture validates cleanly');
}

// 3. Level elevations strictly equal parametric.js floorBase
for (const [bIdx, b] of handoff.buildings.entries()) {
  const m = D.masses[bIdx].m;
  ok(b.levels.length === m.floors, `${b.name}: ${b.levels.length} levels === ${m.floors} floors`);
  for (const lvl of b.levels) {
    near(lvl.elevation_m, floorBase(m, lvl.level_index), 0.002, `${b.name} L${lvl.level_index} elevation === floorBase`);
    near(lvl.storey_height_m, storeyHeight(m, lvl.level_index), 0.002, `${b.name} L${lvl.level_index} height === storeyHeight`);
  }
}

// 4. Exterior wall lengths strictly sum to outline perimeters
const ringPerim = (r) => r.reduce((t, p, i) => t + Math.hypot(r[(i + 1) % r.length][0] - p[0], r[(i + 1) % r.length][1] - p[1]), 0);
for (const [bIdx, b] of handoff.buildings.entries()) {
  const m = D.masses[bIdx].m;
  const expectedPerim = m.shapes.reduce((t, s) => t + ringPerim(s.outer) + (s.holes || []).reduce((ht, h) => ht + ringPerim(h), 0), 0);
  const wallSum = b.levels[0].exterior_walls.reduce((t, w) => t + w.length_m, 0);
  near(wallSum, expectedPerim, 0.01, `${b.name} exterior wall lengths (${wallSum.toFixed(2)} m) === outline perimeter (${expectedPerim.toFixed(2)} m)`);
  ok(b.wall_thickness_m === 0.35 && b.wall_thickness_assumed === true, `${b.name} carries user wall thickness assumption (0.35 m)`);
  ok(b.grids.x_lines.length >= 2 && b.grids.y_lines.length >= 2, `${b.name} exports structural grids`);
}

// 5. Unit NIA and room areas match app's NIA per unit
{
  const bRes = handoff.buildings[0];
  const xRes = D.masses[0];
  let checkedUnits = 0;
  for (let k = 0; k < bRes.levels.length; k++) {
    const appUnits = xRes.floorData[k].layout.units;
    const hUnits = bRes.levels[k].units;
    ok(hUnits.length === appUnits.length, `L${k}: unit count matches (${hUnits.length})`);
    for (let i = 0; i < hUnits.length; i++) {
      const appNia = appUnits[i].areas ? appUnits[i].areas.internal : appUnits[i].area;
      near(hUnits[i].nia_m2, appNia, 0.02, `${hUnits[i].unit_id} nia_m2 === app NIA`);
      ok(hUnits[i].rooms.length >= 1, `${hUnits[i].unit_id} includes rooms (${hUnits[i].rooms.length})`);
      const roomSum = hUnits[i].rooms.reduce((t, r) => t + r.area_m2, 0);
      near(roomSum, appNia, Math.max(0.5, appNia * 0.06), `${hUnits[i].unit_id} room areas sum (${roomSum.toFixed(1)}) matches unit NIA (${appNia.toFixed(1)})`);
      checkedUnits += 1;
    }
  }
  ok(checkedUnits > 0, `verified ${checkedUnits} residential units`);
}

// 6. T-031 facade openings & shading fins exported on North Block
{
  const openings0 = handoff.buildings[0].levels[0].openings;
  ok(openings0.some((o) => o.kind === 'window'), 'exports facade windows');
  ok(openings0.some((o) => o.kind === 'shading_fin' && o.fin_type === 'horizontal' && o.orientation === 'S'), 'exports T-031 South horizontal shading fins');
  ok(openings0.some((o) => o.kind === 'shading_fin' && o.fin_type === 'vertical' && o.orientation === 'W'), 'exports T-031 West vertical shading fins');
}

console.log(`t032-revit-handoff: ${checks} checks passed`);
