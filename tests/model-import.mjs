// T-060: OBJ & IFC reference model reader unit tests + 1,000 seeded random transform cases.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const MI = await import('../web/js/model-import.js');
const { newProject } = await import('../web/js/model.js');
const { computeDesign, designHash } = await import('../web/js/metrics.js');
const { toIFC } = await import('../web/js/exports.js');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (tol ${tol})`);

// 1. Round-trip IFC written by our own exports.js: floor outline & height within 1 cm
const p = newProject('T-060 Roundtrip');
p.site.plot = [[0, 0], [80, 0], [80, 60], [0, 60]];
p.parking = { ...p.parking, per_unit: 0, per_100m2: 0, visitor_pct: 0, surface: false };
const mass = {
  id: 'm1', name: 'Block A', use: 'residential', base: 0, floors: 5, ftf: 3.4,
  shapes: [{ outer: [[10, 10], [30, 10], [30, 25], [10, 25]], holes: [] }],
};
p.alternatives = [{ id: 'a1', name: 'Option 1', masses: [mass] }];
p.activeAlt = 'a1';
const D = computeDesign(p, p.alternatives[0]);
const hashBefore = designHash(p, p.alternatives[0]);
const ifcText = toIFC(p, D, 'Option 1');

const ifcRes = MI.parseReferenceModel({ fileName: 'roundtrip.ifc', text: ifcText });
assert.equal(ifcRes.ok, true, `IFC parse failed: ${ifcRes.error}`);
assert.ok(ifcRes.summary.readElements > 0 && ifcRes.summary.totalElements >= ifcRes.summary.readElements);
// Above-ground building vertices (z >= -0.001, excluding full-plot basement slab below z=0)
let agMinX = Infinity, agMaxX = -Infinity, agMinY = Infinity, agMaxY = -Infinity, agMaxZ = -Infinity;
for (let i = 0; i < ifcRes.positions.length; i += 3) {
  const x = ifcRes.positions[i], y = ifcRes.positions[i + 1], z = ifcRes.positions[i + 2];
  if (z >= 0.05) {
    if (x < agMinX) agMinX = x; if (x > agMaxX) agMaxX = x;
    if (y < agMinY) agMinY = y; if (y > agMaxY) agMaxY = y;
    if (z > agMaxZ) agMaxZ = z;
  }
}
// Verify exact IFC round-trip: floor slabs match 20x15 m within 1 cm, and building height matches 17.0 m within 1 cm
const slabOnlyIfc = ifcText.split('\n').filter((l) => !/^#\d+=IFC(?:WALL|ROOF|WINDOW|DOOR|COLUMN|STAIR|TRANSPORTELEMENT)\(/.test(l)).join('\n');
const slabRes = MI.parseReferenceModel({ fileName: 'slabs.ifc', text: slabOnlyIfc });
assert.equal(slabRes.ok, true);
let sMinX = Infinity, sMaxX = -Infinity, sMinY = Infinity, sMaxY = -Infinity, sMaxZ = -Infinity;
for (let i = 0; i < slabRes.positions.length; i += 3) {
  const x = slabRes.positions[i], y = slabRes.positions[i + 1], z = slabRes.positions[i + 2];
  if (z >= 0.05) {
    if (x < sMinX) sMinX = x; if (x > sMaxX) sMaxX = x;
    if (y < sMinY) sMinY = y; if (y > sMaxY) sMaxY = y;
    if (z > sMaxZ) sMaxZ = z;
  }
}
near(sMaxX - sMinX, 20, 0.01, 'IFC round-trip floor outline width X within 1 cm');
near(sMaxY - sMinY, 15, 0.01, 'IFC round-trip floor outline depth Y within 1 cm');
near(agMaxZ, 5 * 3.4, 0.01, 'IFC round-trip building height within 1 cm');

// 2. Hand-made OBJ box in mm (Z up), m (Z up), and m (Y up) with quads & negative indices -> identical size in metres
function boxObj(w, d, h, yUp = false, scale = 1, negIdx = false) {
  const pts = [
    [0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0],
    [0, 0, h], [w, 0, h], [w, d, h], [0, d, h],
  ].map(([x, y, z]) => (yUp ? [x * scale, z * scale, -y * scale] : [x * scale, y * scale, z * scale]));
  const lines = ['g Box'];
  for (const [x, y, z] of pts) lines.push(`v ${x} ${y} ${z}`);
  const faces = [
    [1, 2, 3, 4], [5, 6, 7, 8], [1, 2, 6, 5], [2, 3, 7, 6], [3, 4, 8, 7], [4, 1, 5, 8],
  ];
  for (const f of faces) {
    lines.push('f ' + f.map((i) => (negIdx ? `${i - 9}/1/1` : `${i}`)).join(' '));
  }
  return lines.join('\n');
}

const bM = MI.parseReferenceModel({ fileName: 'b.obj', text: boxObj(10, 8, 12, false, 1), unit: 'm', upAxis: 'z' });
const bMM = MI.parseReferenceModel({ fileName: 'b.obj', text: boxObj(10, 8, 12, false, 1000, true), unit: 'mm', upAxis: 'z' });
const bYUp = MI.parseReferenceModel({ fileName: 'b.obj', text: boxObj(10, 8, 12, true, 1), unit: 'm', upAxis: 'y' });
for (const [lbl, r] of [['m Z-up', bM], ['mm Z-up', bMM], ['m Y-up', bYUp]]) {
  assert.equal(r.ok, true, `${lbl} ok`);
  near(r.bounds.maxX - r.bounds.minX, 10, 0.001, `${lbl} X`);
  near(r.bounds.maxY - r.bounds.minY, 8, 0.001, `${lbl} Y`);
  near(r.height, 12, 0.001, `${lbl} Z`);
}

// 3. SKP / 3DS clear message
assert.equal(MI.precheckImportFile('tower.skp', 1000).error, 'Export it as OBJ or IFC first.');
assert.equal(MI.precheckImportFile('tower.3ds', 1000).error, 'Export it as OBJ or IFC first.');

// 4. Broken, empty, oversized, and hostile files fail cleanly without hanging
assert.equal(MI.precheckImportFile('big.obj', 26 * 1024 * 1024).ok, false);
assert.equal(MI.parseReferenceModel({ fileName: 'empty.obj', text: '   ' }).ok, false);
assert.equal(MI.parseReferenceModel({ fileName: 'long.obj', text: 'v ' + '1'.repeat(600000) }).ok, false);
const cyclicIfc = `ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n#1=IFCLOCALPLACEMENT(#2,$);\n#2=IFCLOCALPLACEMENT(#1,$);\n#3=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,10.,10.);\n#4=IFCEXTRUDEDAREASOLID(#3,$,#5,5.);\n#5=IFCDIRECTION((0.,0.,1.));\n#6=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(#4));\n#7=IFCPRODUCTDEFINITIONSHAPE($,$,(#6));\n#8=IFCWALL('0000000000000000000001',$,'W',$,$,#1,#7,$);\nENDSEC;\nEND-ISO-10303-21;`;
const cycRes = MI.parseReferenceModel({ fileName: 'cyclic.ifc', text: cyclicIfc });
assert.equal(cycRes.ok, true, 'cyclic placement handled safely without infinite recursion');
near(cycRes.height, 5, 0.01, 'cyclic IFC solid still read safely');

// 5. Design figures & designHash unchanged when reference model added with asNeighbour = false
p.referenceModels = [MI.toStoredReferenceModel(bM, { name: 'b.obj', asNeighbour: false })];
const D2 = computeDesign(p, p.alternatives[0]);
assert.equal(D2.gfa, D.gfa);
assert.equal(D2.units, D.units);
assert.equal(designHash(p, p.alternatives[0]), hashBefore, 'designHash unchanged when asNeighbour is false');

// 6. 1,000 seeded random OBJ box & transform checks
let seed = 20261225;
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const units = ['m', 'cm', 'mm', 'ft'];
for (let k = 0; k < 1000; k++) {
  const w = 2 + rand() * 40, d = 2 + rand() * 40, h = 2 + rand() * 80;
  const u = units[k % units.length];
  const sc = 1 / MI.UNIT_SCALES[u];
  const yUp = (k & 1) === 1;
  const res = MI.parseOBJ(boxObj(w, d, h, yUp, sc), { unit: u, upAxis: yUp ? 'y' : 'z' });
  assert.equal(res.ok, true);
  near(res.bounds.maxX - res.bounds.minX, w, 0.02, `rand[${k}] W`);
  near(res.bounds.maxY - res.bounds.minY, d, 0.02, `rand[${k}] D`);
  near(res.height, h, 0.02, `rand[${k}] H`);
  const trOut = MI.transformOutline(res.outer, [rand() * 50 - 25, rand() * 50 - 25, 0], rand() * 360);
  assert.ok(trOut.length >= 4, `rand[${k}] transformed outline valid`);
}

console.log('model-import tests: PASS (IFC round-trip < 1 cm, OBJ units/axes, hostile guards, 1000 random cases)');
