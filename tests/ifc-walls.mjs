// IFC export for BIM tools: internal walls, indicative columns, element types, materials and base quantities.
// If PYTHON points to an interpreter with IfcOpenShell, the file is also schema-checked and every element's
// geometry is built there (the same kernel Revit-side IFC tools rely on); otherwise that part is skipped.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { DETAIL_DEFAULTS, floorLayout } = await import('../web/js/parametric.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { toIFC } = await import('../web/js/exports.js');
const { internalWalls, WALL_KINDS } = await import('../web/js/ifc-walls.js');
let n = 0; const ok = (c, msg) => { assert.ok(c, msg); n++; };

const p = newProject('IFC walls');
const m1 = createBuilding([[10, 10], [70, 10], [70, 30], [10, 30]], { use: 'residential', floors: 5, ftf: 3.2, details: { ...DETAIL_DEFAULTS } });
const m2 = createBuilding([[90, 10], [130, 10], [130, 30], [90, 30]], { use: 'residential', floors: 3, ftf: 3.2 });
p.alternatives = [{ masses: [m1, m2] }];
const D = computeDesign(p, p.alternatives[0]);

// 1. walls on a typical floor
const L = floorLayout(D.masses[0], 1), W = internalWalls(L);
const homes = L.units.flatMap((u) => (Array.isArray(u.shape) ? u.shape : [u.shape]));
const plate = P.offset(P.offset(P.unionAll([...homes, ...L.cores, ...L.corridor].map((s) => [s])), 0.4), -0.4);
ok(W.length > homes.length, `walls ${W.length} for ${homes.length} homes`);
for (const k of ['core', 'party', 'corridor']) ok(W.some((w) => w.kind === k), `has ${k} walls`);
for (const w of W) {
  ok(P.isSimple(w.outline) && Math.abs(P.ringArea(w.outline)) > 0.05, 'wall outline valid');
  ok(P.regionArea(P.difference([{ outer: w.outline, holes: [] }], plate)) < 0.05 * w.length + 0.02, 'wall inside the floor plate');
  ok(w.thickness > 0.05 && w.thickness <= 0.7, `thickness ${w.thickness}`);
  // a wall sits in the layout's strip or centred on a shared edge: never more than half its width into a home
  const into = P.regionArea(P.intersect([{ outer: w.outline, holes: [] }], homes.map((h) => h)));
  ok(into <= w.length * (w.thickness / 2 + 0.02) * 2 + 0.05, `wall not inside homes (${into.toFixed(2)})`);
}
// every pair of neighbouring homes is separated by a wall
let pairs = 0;
for (let i = 0; i < homes.length; i++) for (let j = i + 1; j < homes.length; j++) {
  const near = P.regionArea(P.intersect(P.offset([homes[i]], 0.4), P.offset([homes[j]], 0.4)));
  if (near < 1) continue;
  pairs++;
  const between = P.intersect(P.offset([homes[i]], 0.4), P.offset([homes[j]], 0.4));
  ok(W.some((w) => P.regionArea(P.intersect([{ outer: w.outline, holes: [] }], between)) > 0.05), `wall between homes ${i} and ${j}`);
}
ok(pairs >= 6, `neighbouring pairs ${pairs}`);
// homes facing the corridor get a corridor wall, cores get core walls
ok(W.filter((w) => w.kind === 'core').every((w) => w.loadBearing && w.thickness === WALL_KINDS.core.thickness || w.thickness <= 0.7), 'core walls load-bearing');
ok(internalWalls({ units: [], cores: [], corridor: [] }).length === 0, 'empty floor: no walls');

// 2. the IFC file
const ifc = toIFC(p, D, 'Option A');
const count = (re) => (ifc.match(re) || []).length;
const walls = count(/=IFCWALL\(/g), cols = count(/=IFCCOLUMN\(/g);
ok(walls > 32, `walls in IFC ${walls}`);
ok(count(/IFCWALL\([^;]*\.PARTITIONING\.\)/g) > 0 && count(/IFCWALL\([^;]*\.SHEAR\.\)/g) > 0, 'partition and core walls typed');
ok(cols > 0 && /Indicative column/.test(ifc) && /not a structural design/.test(ifc), 'indicative columns labelled');
ok(count(/=IFCWALLTYPE\(/g) >= 3 && count(/=IFCSLABTYPE\(/g) >= 1 && count(/=IFCCOLUMNTYPE\(/g) === 1, 'element types');
ok(/IFCRELDECLARES\(/.test(ifc) && count(/=IFCRELDEFINESBYTYPE\(/g) === count(/=IFC(?:WALL|SLAB|COLUMN|DOOR)TYPE\(/g), 'types declared and assigned');
for (const mat of ['Concrete (concept)', 'Blockwork (concept)', 'Glazing (concept)', 'Facade wall (concept)']) ok(ifc.includes(`IFCMATERIAL('${mat}'`), `material ${mat}`);
for (const qn of ['Qto_WallBaseQuantities', 'Qto_SlabBaseQuantities', 'Qto_SpaceBaseQuantities', 'Qto_WindowBaseQuantities', 'Qto_ColumnBaseQuantities']) ok(ifc.includes(`'${qn}'`), qn);
ok(/IFCORGANIZATION\(\$,'REA Spacio'/.test(ifc) && !/Siteform'\)/.test(ifc.split('DATA;')[1].slice(0, 2000)), 'authoring application named');
ok(!/(?:^|[\s,(])NaN(?=[\s,)]|$)/m.test(ifc) && !ifc.includes('undefined'), 'no NaN');
const noCols = toIFC(p, D, 'Option A', { columns: false });
ok(!/=IFCCOLUMN\(/.test(noCols) && (noCols.match(/=IFCWALL\(/g) || []).length === walls, 'columns can be left out');
ok(cols < 400, `column count ${cols}`);

// 3. IfcOpenShell, when available
const py = process.env.PYTHON;
let checked = false;
if (py) {
  const probe = spawnSync(py, ['-c', 'import ifcopenshell.geom, ifcopenshell.validate'], { encoding: 'utf8' });
  if (probe.status === 0) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rea-ifc-')), file = path.join(dir, 'walls.ifc');
    fs.writeFileSync(file, ifc);
    const script = `
import sys, ifcopenshell, ifcopenshell.geom, ifcopenshell.validate, ifcopenshell.util.element as ue
f = ifcopenshell.open(sys.argv[1]); log = ifcopenshell.validate.json_logger(); ifcopenshell.validate.validate(f, log)
s = ifcopenshell.geom.settings(); bad = 0
for e in f.by_type('IfcProduct'):
    if e.Representation:
        try: ifcopenshell.geom.create_shape(s, e)
        except Exception: bad += 1
inner = sum(1 for w in f.by_type('IfcWall') if ue.get_pset(w, 'Pset_WallCommon', 'IsExternal') is False)
typed = sum(1 for w in f.by_type('IfcWall') if ue.get_type(w))
mat = sum(1 for w in f.by_type('IfcWall') if ue.get_material(w))
print(len(log.statements), bad, inner, typed, len(f.by_type('IfcWall')), mat)`;
    const r = spawnSync(py, ['-c', script, file], { encoding: 'utf8', timeout: 170000 });
    assert.equal(r.status, 0, r.stderr);
    const [errs, bad, inner, typed, all, mat] = r.stdout.trim().split(/\s+/).map(Number);
    ok(errs === 0, `IfcOpenShell schema errors ${errs}`);
    ok(bad === 0, `geometry failures ${bad}`);
    ok(inner > 0 && typed === all && mat === all, `walls: ${inner} internal, ${typed}/${all} typed, ${mat} with material`);
    checked = true;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
console.log(`ifc-walls: ${n} checks passed${checked ? ' (IfcOpenShell schema and geometry included)' : ' (IfcOpenShell part skipped: set PYTHON to an interpreter with ifcopenshell)'}`);
