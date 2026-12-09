// Change Impact Ledger: deterministic what-if with traceable consequences (docs/CONCEPT_PACKAGE_V0.md §2).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { DETAIL_DEFAULTS } = await import('../web/js/parametric.js');
const { computeDesign } = await import('../web/js/metrics.js');
const L = await import('../web/js/impact-ledger.js');

function scenario() {
  const project = newProject('Ledger test');
  project.site.plot = [[0, 0], [120, 0], [120, 90], [0, 90]];
  project.brief.max_height = 80; project.brief.max_floors = 22;
  const tower = createBuilding([[20, 20], [62, 20], [62, 44], [20, 44]], { name: 'Tower A', use: 'residential', floors: 18, ftf: 3.2, details: { ...DETAIL_DEFAULTS, ground_height: 4.5 } });
  return { project, alt: { id: 'alt1', name: 'Option B', masses: [tower] }, tower };
}

// 1. "Remove two floors": every ledger number equals the engine's own result, and the originals are untouched
{
  const { project, alt, tower } = scenario();
  const snapshot = JSON.stringify([project, alt]);
  const D0 = computeDesign(project, alt);
  const r = L.validateChange(project, alt, { op: 'floors', massId: tower.id, delta: -2 });
  assert.equal(r.ok, true, r.errors.join('; '));
  assert.equal(JSON.stringify([project, alt]), snapshot, 'the original design must not change');
  assert.equal(r.alt.masses[0].floors, 16);
  const D1 = computeDesign(r.project, r.alt);
  const line = (k) => r.ledger.find((l) => l.key === k);
  assert.ok(Math.abs(line('gfa').delta - (D1.gfa - D0.gfa)) < 1e-6 && line('gfa').delta < 0);
  assert.equal(line('units').delta, D1.units - D0.units);
  assert.ok(line('units').delta < 0, 'two residential floors fewer means fewer homes');
  const mixDelta = r.ledger.filter((l) => l.key.startsWith('mix.')).reduce((t, l) => t + l.delta, 0);
  assert.equal(mixDelta, line('units').delta, 'home-type deltas add up to the homes delta');
  assert.equal(line('parking_required').after, D1.parking.required);
  assert.ok(line('parking_required').delta < 0);
  assert.equal(line('storeys').delta, -2);
  assert.ok(line('height').delta < 0);
  for (const l of r.ledger) assert.ok(l.because && l.because.length > 10, `${l.key} has a reason`);
  assert.ok([1, 2].every((lv) => r.ledger.some((l) => l.level === lv)), 'direct effects and consequences');
  assert.match(r.explanation, /^Removing 2 floors on Tower A: GFA −[\d,]+ m², −\d+ homes/);
  assert.match(r.explanation, /Parking required falls by \d+ bays/);
  assert.ok(r.invariants.every((i) => i.ok));
  // determinism: same change, same ledger and text
  const r2 = L.validateChange(project, alt, { op: 'floors', massId: tower.id, delta: -2 });
  assert.equal(JSON.stringify([r2.ledger, r2.explanation]), JSON.stringify([r.ledger, r.explanation]));
}

// 2. The cascade: removing floors until one basement level is no longer needed shows it in the ledger and the text
{
  const { project, alt, tower } = scenario();
  Object.assign(project.parking, { studio: 1.5, b1: 3, b2: 3.5, b3: 4, visitor_pct: 20 }); // enough demand for two basement levels
  const D0 = computeDesign(project, alt);
  assert.ok(Number.isFinite(D0.parking.basements) && D0.parking.basements >= 2, `scenario needs ≥ 2 basements, got ${D0.parking.basements}`);
  let found = null;
  for (let d = 1; d <= 12 && !found; d++) {
    const r = L.validateChange(project, alt, { op: 'floors', massId: tower.id, delta: -d });
    const b = r.ledger.find((l) => l.key === 'basements');
    if (r.ok && b && b.delta < 0) found = { d, r, b };
  }
  assert.ok(found, 'some floor reduction removes a basement level');
  const { r, b } = found;
  const D1 = computeDesign(r.project, r.alt);
  assert.equal(b.after, D1.parking.basements);
  assert.equal(b.after, Math.ceil(Math.max(0, D1.parking.required - D1.parking.aboveGround - D1.parking.surfaceBays) / D1.parking.perLevel));
  assert.ok(r.ledger.find((l) => l.key === 'basement_area').delta < 0);
  assert.ok(r.ledger.find((l) => l.key === 'construction').delta < 0);
  assert.match(r.explanation, /basement levels? fewer/);
  assert.match(r.explanation, /On your rates: total cost −[\d,]+ AED, sales value −[\d,]+ AED, profit [−+][\d,]+ AED/);
}

// 3. Refused changes: shape errors never compute, never modify anything
{
  const { project, alt, tower } = scenario();
  const snap = JSON.stringify([project, alt]);
  const bad = [
    { op: 'delete', massId: tower.id },
    { op: 'floors', massId: 'nope', delta: -1 },
    { op: 'floors', massId: tower.id, delta: -18 },
    { op: 'floors', massId: tower.id, value: 121 },
    { op: 'floors', massId: tower.id, delta: 1.5 },
    { op: 'floors', massId: tower.id, delta: -1, value: 3 },
    { op: 'set', path: 'site.plot', value: 1 },
    { op: 'set', path: 'rules.max_basements', value: 9 },
    { op: 'set', path: 'feasibility.sale_price', value: NaN },
    { op: 'set', path: 'parking.b2', value: 99 },
    null,
  ];
  for (const c of bad) {
    const r = L.validateChange(project, alt, c);
    assert.equal(r.ok, false, `should refuse ${JSON.stringify(c)}`);
    assert.ok(r.errors.length > 0);
  }
  assert.equal(JSON.stringify([project, alt]), snap);
}

// 4. Strict mode (AI proposals): a new planning-limit breach blocks; normal mode only warns
{
  const { project, alt, tower } = scenario();
  const up = { op: 'floors', massId: tower.id, delta: 8 }; // 26 storeys > max 22
  const loose = L.validateChange(project, alt, up);
  assert.equal(loose.ok, true);
  assert.ok(loose.warnings.some((w) => /Storeys 26 exceeds the brief limit of 22/.test(w)));
  const strict = L.validateChange(project, alt, up, { strict: true });
  assert.equal(strict.ok, false);
  assert.ok(strict.errors.some((e) => e.startsWith('Strict mode: Storeys')));
  // an input that only touches money passes strict mode and changes only money lines
  const price = L.validateChange(project, alt, { op: 'set', path: 'feasibility.sale_price', value: 15000 }, { strict: true });
  assert.equal(price.ok, true);
  assert.deepEqual(price.ledger.map((l) => l.key).sort(), ['margin', 'profit', 'revenue']);
  assert.match(price.explanation, /^Changing feasibility\.sale_price to 15,000:/);
}

// 5. Property test: 300 random accepted changes always keep the area and unit invariants; rejected ones change nothing
{
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const { project, alt, tower } = scenario();
  let accepted = 0, refused = 0;
  for (let i = 0; i < 300; i++) {
    const pick = rnd();
    const c = pick < 0.5 ? { op: 'floors', massId: tower.id, delta: Math.round(rnd() * 30 - 20) }
      : { op: 'set', path: L.SETTABLE_PATHS[Math.floor(rnd() * L.SETTABLE_PATHS.length)], value: Math.round(rnd() * 200) };
    const snap = JSON.stringify([project, alt]);
    const r = L.validateChange(project, alt, c);
    assert.equal(JSON.stringify([project, alt]), snap);
    if (!r.ok) { refused++; continue; }
    accepted++;
    const D = r.D;
    assert.ok(D.nia <= D.gia + 0.01 && D.gia <= D.gross + 0.01, `areas ${JSON.stringify(c)}`);
    assert.equal(Object.values(D.mix).reduce((t, n) => t + n, 0), D.units);
  }
  assert.ok(accepted > 100 && refused > 20, `accepted ${accepted}, refused ${refused}`);
}

console.log('impact-ledger: all tests passed');
