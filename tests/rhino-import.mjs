// Unit tests for native Rhino (.3dm) importer: Extrusions, Breps, Meshes, closed Curves,
// automatic unit conversion (mm -> m), plot + holes extraction, and editable mass conversion.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { loadRhino3dm, parseRhino3dm, rhinoToMasses, rhinoToContext, rhinoToPlot } = await import('../web/js/rhino-import.js');
const P = await import('../web/js/poly.js');

const rh = await loadRhino3dm();

function makeRectCurve(x0, y0, x1, y1, z = 0) {
  const pl = new rh.Polyline(5);
  for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]) pl.add(x, y, z);
  return pl.toNurbsCurve();
}

// 1. Mixed Metres .3dm: Site plot + inner hole + Extrusion (with user strings) + Brep + Mesh
{
  const doc = new rh.File3dm();
  doc.settings().modelUnitSystem = rh.UnitSystem.Meters;
  const addLayer = (name) => { const l = new rh.Layer(); l.name = name; return doc.layers().add(l); };
  const lSite = addLayer('Site');
  const lRes = addLayer('Residential');
  const lOff = addLayer('Office');
  const lCtx = addLayer('Context');

  const addObj = (geo, li, name, user = {}) => {
    const a = new rh.ObjectAttributes();
    a.layerIndex = li; a.name = name;
    for (const [k, v] of Object.entries(user)) a.setUserString(k, String(v));
    doc.objects().add(geo, a);
  };

  // Plot 100x80 m with 20x10 m inner hole
  addObj(makeRectCurve(0, 0, 100, 80, 0), lSite, 'Plot');
  addObj(makeRectCurve(40, 30, 60, 40, 0), lSite, 'Plot hole');

  // Residential Extrusion 30x20 m, 32 m tall (10 floors @ 3.2 m)
  const ext = rh.Extrusion.create(makeRectCurve(10, 10, 40, 30, 0), 32, true);
  addObj(ext, lRes, 'Tower A', { use: 'residential', floors: 10, ftf: 3.2 });

  // Office Brep 25x20 m, 18 m tall
  const brep = rh.Brep.createFromBox(new rh.Box(new rh.BoundingBox([65, 10, 0], [90, 30, 18])));
  addObj(brep, lOff, 'Office Block');

  // Context Mesh 20x20 m, 15 m tall
  const mesh = new rh.Mesh();
  for (const z of [0, 15]) {
    mesh.vertices().add(-30, 0, z);
    mesh.vertices().add(-10, 0, z);
    mesh.vertices().add(-10, 20, z);
    mesh.vertices().add(-30, 20, z);
  }
  addObj(mesh, lCtx, 'Neighbour');

  const bytes = doc.toByteArray();
  doc.delete();

  const parsed = await parseRhino3dm(bytes, { rh });
  assert.equal(parsed.unitName, 'Meters');
  assert.equal(parsed.scale, 1);
  assert.equal(parsed.volumes.length, 3, 'expected 3 volumes (Extrusion, Brep, Mesh)');
  assert.equal(parsed.curves.length, 2, 'expected 2 closed curves (Plot + Hole)');

  // Plot + hole
  const pl = rhinoToPlot(parsed);
  assert.ok(Math.abs(pl.grossArea - 8000) < 1, `expected gross 8000 m², got ${pl.grossArea}`);
  assert.equal(pl.holes.length, 1, 'expected 1 inner plot hole preserved');
  assert.ok(Math.abs(pl.holesArea - 200) < 1, `expected hole 200 m², got ${pl.holesArea}`);
  assert.ok(Math.abs(pl.netArea - 7800) < 1, `expected net 7800 m², got ${pl.netArea}`);

  // Editable building masses (excludes Context by default)
  const masses = rhinoToMasses(parsed, { plot: pl.plot, brief: { typical_ftf: 3.2 } });
  assert.equal(masses.length, 2, 'expected 2 editable building masses (excluding Context)');
  const tower = masses.find((m) => m.name === 'Tower A');
  assert.ok(tower, 'Tower A must exist');
  assert.equal(tower.use, 'residential');
  assert.equal(tower.floors, 10);
  assert.ok(Math.abs(P.regionArea(tower.shapes) - 600) < 1);
  const off = masses.find((m) => m.name === 'Office Block');
  assert.ok(off, 'Office Block Brep must exist');
  assert.equal(off.use, 'office');
  assert.ok(Math.abs(P.regionArea(off.shapes) - 500) < 1);

  // Context conversion includes all 3 volumes
  const ctx = rhinoToContext(parsed, { plot: pl.plot });
  assert.equal(ctx.length, 3);
}

// 2. Millimetres .3dm: automatic conversion mm -> m (40000 x 30000 x 16000 mm -> 40 x 30 x 16 m)
{
  const doc = new rh.File3dm();
  doc.settings().modelUnitSystem = rh.UnitSystem.Millimeters;
  const ext = rh.Extrusion.create(makeRectCurve(0, 0, 40000, 30000, 0), 16000, true);
  doc.objects().addExtrusion(ext, null);
  const bytes = doc.toByteArray();
  doc.delete();

  const parsed = await parseRhino3dm(bytes, { rh });
  assert.equal(parsed.unitName, 'Millimeters');
  assert.equal(parsed.scale, 0.001);
  assert.equal(parsed.volumes.length, 1);
  assert.ok(Math.abs(parsed.volumes[0].area - 1200) < 1, `expected 1200 m², got ${parsed.volumes[0].area}`);
  assert.ok(Math.abs(parsed.volumes[0].height - 16) < 0.05, `expected height 16 m, got ${parsed.volumes[0].height}`);
  const masses = rhinoToMasses(parsed, { brief: { typical_ftf: 3.2 } });
  assert.equal(masses[0].floors, 5);
}

// 3. Far-from-origin coordinates automatically warn and center onto current plot
{
  const doc = new rh.File3dm();
  doc.settings().modelUnitSystem = rh.UnitSystem.Meters;
  const ext = rh.Extrusion.create(makeRectCurve(500000, 2780000, 500020, 2780020, 0), 20, true);
  doc.objects().addExtrusion(ext, null);
  const bytes = doc.toByteArray();
  doc.delete();

  const parsed = await parseRhino3dm(bytes, { rh });
  assert.ok(parsed.warnings.length > 0, 'expected far-from-origin warning');
  const masses = rhinoToMasses(parsed, { plot: [[0, 0], [100, 0], [100, 80], [0, 80]], centerOnPlot: true });
  const c = P.regionCentroid(masses[0].shapes);
  assert.ok(Math.hypot(c[0] - 50, c[1] - 40) < 0.5, `expected centered at (50, 40), got (${c[0]}, ${c[1]})`);
}

// Plot and buildings imported together move together, also between 2 and 5 km from the origin
{
  const sq = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
  const parsed = { bbox: P.bbox(sq(3000, 3000, 100)), curves: [{ ring: sq(3000, 3000, 100), area: 1e4, name: 'plot' }], volumes: [{ name: 'A', use: 'residential', height: 12, base: 0, shapes: [{ outer: sq(3010, 3010, 20), holes: [] }] }] };
  const pl = rhinoToPlot(parsed, 0), [m] = rhinoToMasses(parsed, { plot: pl.plot, shift: pl.offset });
  assert.deepEqual([P.bbox(pl.plot).x0, P.bbox(m.shapes[0].outer).x0], [0, 10]);
}

console.log('rhino-import tests: PASS');
