// T-057: Streets in IFC4 and DXF 3D exports.
// Verifies:
//  1) Strip areas in IFC and DXF match on-screen D.landscape.zones within 0.5% for
//     one straight street, one curved street, and two crossing streets.
//  2) IFC passes inspectIFC (ifc-validate.js), has REA_Street psets + street trees under IfcSite.
//  3) DXF has STREET-WALK, STREET-PLANT, STREET-PARKING, STREET-BIKE, STREET-SHARED,
//     STREET-LANE, STREET-MARKING, STREET-CENTRE, STREET-TREE layers.
//  4) A design without streets gives the exact same IFC and DXF as before (ignoring IDs/dates).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const S = await import('../web/js/streets.js');
const { newProject } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { toIFC, toDXF3D } = await import('../web/js/exports.js');
const { inspectIFC } = await import('../web/js/ifc-validate.js');

function signedArea(ring) {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

// Parse IFC4 IFCCIVILELEMENT street strip areas directly from STEP geometry
function ifcStreetStripAreas(ifcText) {
  const rec = new Map();
  for (const line of ifcText.split(/\r?\n/)) {
    const m = line.match(/^#(\d+)=([A-Z0-9_]+)\((.*)\);$/);
    if (m) rec.set(Number(m[1]), { type: m[2], body: m[3] });
  }
  const refs = (s) => [...s.matchAll(/#(\d+)/g)].map((m) => Number(m[1]));
  const pt2 = (id) => {
    const r = rec.get(id);
    const m = r.body.match(/\(\s*([-\d.eE+]+)\s*,\s*([-\d.eE+]+)/);
    return [Number(m[1]), Number(m[2])];
  };
  const polyArea = (plId) => {
    const pts = refs(rec.get(plId).body).map(pt2);
    return Math.abs(signedArea(pts));
  };
  const profileArea = (profId) => {
    const r = rec.get(profId);
    const rs = refs(r.body);
    if (r.type === 'IFCARBITRARYCLOSEDPROFILEDEF') return polyArea(rs[0]);
    if (r.type === 'IFCARBITRARYPROFILEDEFWITHVOIDS') {
      return polyArea(rs[0]) - rs.slice(1).reduce((t, h) => t + polyArea(h), 0);
    }
    return 0;
  };
  let total = 0;
  let count = 0;
  for (const [, r] of rec) {
    if (r.type !== 'IFCCIVILELEMENT') continue;
    count++;
    const rs = refs(r.body);
    const pds = rec.get(rs[rs.length - 1]); // IFCPRODUCTDEFINITIONSHAPE
    for (const srId of refs(pds.body)) {
      const sr = rec.get(srId);
      if (sr.type !== 'IFCSHAPEREPRESENTATION') continue;
      for (const solidId of refs(sr.body)) {
        const solid = rec.get(solidId);
        if (solid.type !== 'IFCEXTRUDEDAREASOLID') continue;
        const profId = refs(solid.body)[0];
        total += profileArea(profId);
      }
    }
  }
  return { count, total };
}

// Parse DXF POLYLINE areas per layer
function dxfLayerAreas(dxfText) {
  const lines = dxfText.split(/\r?\n/);
  const areas = {};
  const counts = {};
  let i = 0;
  while (i < lines.length - 1) {
    if (lines[i].trim() === '0' && lines[i + 1].trim() === 'POLYLINE') {
      i += 2;
      let layer = '0', closed = false;
      const pts = [];
      while (i < lines.length - 1) {
        const code = lines[i].trim(), val = lines[i + 1].trim();
        i += 2;
        if (code === '8') layer = val;
        else if (code === '70') closed = (Number(val) & 1) === 1;
        else if (code === '0' && val === 'VERTEX') {
          let x = 0, y = 0;
          while (i < lines.length - 1) {
            const vc = lines[i].trim(), vv = lines[i + 1].trim();
            if (vc === '0') break;
            i += 2;
            if (vc === '10') x = Number(vv);
            else if (vc === '20') y = Number(vv);
          }
          pts.push([x, y]);
        } else if (code === '0' && val === 'SEQEND') {
          break;
        }
      }
      counts[layer] = (counts[layer] || 0) + 1;
      if (closed && pts.length >= 3) {
        areas[layer] = (areas[layer] || 0) + signedArea(pts);
      }
    } else {
      i++;
    }
  }
  return { areas, counts };
}

function makeProject(streets) {
  const p = newProject('T-057 Streets Export');
  p.site.plot = [[0, 0], [160, 0], [160, 120], [0, 120]];
  const m = { id: 'm1', name: 'Block 1', use: 'residential', base: 0, floors: 4, ftf: 3.4, shapes: [{ outer: [[105, 80], [145, 80], [145, 108], [105, 108]], holes: [] }] };
  p.alternatives = [{ id: 'a1', name: 'Option 1', masses: [m], ...(streets ? { streets } : {}) }];
  p.activeAlt = 'a1';
  return p;
}

const STRIP_LAYERS = ['STREET-WALK', 'STREET-PLANT', 'STREET-PARKING', 'STREET-BIKE', 'STREET-SHARED', 'STREET-LANE'];

function checkScenario(label, streets, expectLayers = []) {
  const p = makeProject(streets);
  const D = computeDesign(p, p.alternatives[0]);
  const expectedArea = D.landscape.zones.filter((z) => z.street).reduce((t, z) => t + z.area, 0);
  assert.ok(expectedArea > 100, `${label}: expected positive street area, got ${expectedArea}`);

  const ifc = toIFC(p, D, 'Option 1');
  const rep = inspectIFC(ifc);
  assert.equal(rep.valid, true, `${label}: IFC valid (${rep.errors.join('; ')})`);
  assert.ok(ifc.includes("'REA_Street'"), `${label}: IFC has REA_Street pset`);
  assert.ok(ifc.includes("'ConceptOnly',$,IFCBOOLEAN(.T.)"), `${label}: IFC has ConceptOnly = true`);
  assert.ok(ifc.includes('IFCGEOGRAPHICELEMENT'), `${label}: IFC has street tree elements`);
  assert.ok(ifc.includes("'REA_StreetTree'"), `${label}: IFC has REA_StreetTree pset`);

  const ifcArea = ifcStreetStripAreas(ifc);
  assert.ok(ifcArea.count > 0, `${label}: IFC has IFCCIVILELEMENT strips`);
  const ifcRelErr = Math.abs(ifcArea.total - expectedArea) / expectedArea;
  assert.ok(ifcRelErr <= 0.005, `${label}: IFC area ${ifcArea.total.toFixed(2)} vs screen ${expectedArea.toFixed(2)} (err ${(ifcRelErr * 100).toFixed(3)}%)`);

  const dxf = toDXF3D(p, D);
  const { areas, counts } = dxfLayerAreas(dxf);
  const dxfTotal = STRIP_LAYERS.reduce((t, ly) => t + (areas[ly] || 0), 0);
  const dxfRelErr = Math.abs(dxfTotal - expectedArea) / expectedArea;
  assert.ok(dxfRelErr <= 0.005, `${label}: DXF area ${dxfTotal.toFixed(2)} vs screen ${expectedArea.toFixed(2)} (err ${(dxfRelErr * 100).toFixed(3)}%)`);

  // a site 25 m above sea level: streets stay at the feet of the buildings
  const high = { ...D, platform: 25 }, tables = (x) => x.split('IFCCARTESIANPOINT((').slice(1).map((q) => q.split(')')[0].split(',').map(Number)[2] || 0);
  assert.equal(toDXF3D(p, high), dxf, `${label}: DXF streets at building level`);
  assert.equal(Math.max(...tables(toIFC(p, high, 'Option 1'))), Math.max(...tables(ifc)), `${label}: IFC streets at building level`);

  for (const ly of expectLayers) {
    assert.ok(dxf.includes(`\n${ly}\n`), `${label}: DXF contains layer ${ly}`);
  }
  assert.ok(counts['STREET-CENTRE'] >= streets.length, `${label}: DXF has STREET-CENTRE polylines`);
  assert.ok(dxf.includes('\nCIRCLE\n8\nSTREET-TREE\n'), `${label}: DXF has STREET-TREE circles`);

  return { expectedArea, ifcTotal: ifcArea.total, dxfTotal, ifc };
}

// 1. One straight street
const straight = S.makeStreet([[10, 40], [150, 40]], 'homes', 'Palm Avenue');
const r1 = checkScenario('straight', [straight], ['STREET-WALK', 'STREET-PLANT', 'STREET-PARKING', 'STREET-LANE', 'STREET-MARKING', 'STREET-CENTRE', 'STREET-TREE']);

// 2. One curved street (collector has bike + lane + plant + walk; shared adds STREET-SHARED)
const curved = S.makeStreet([[10, 20], [55, 35], [100, 70], [145, 50]], 'collector', 'Collector Curve');
const r2 = checkScenario('curved', [curved], ['STREET-WALK', 'STREET-PLANT', 'STREET-BIKE', 'STREET-LANE', 'STREET-MARKING', 'STREET-CENTRE', 'STREET-TREE']);

// 3. Two crossing streets (shared + homes)
const crossA = S.makeStreet([[10, 50], [150, 50]], 'shared', 'Shared Mews');
const crossB = S.makeStreet([[75, 10], [75, 110]], 'homes', 'Cross Street');
const r3 = checkScenario('crossing', [crossA, crossB], ['STREET-WALK', 'STREET-PLANT', 'STREET-PARKING', 'STREET-SHARED', 'STREET-LANE', 'STREET-MARKING', 'STREET-CENTRE', 'STREET-TREE']);

// 4. Design without streets produces the exact same IFC and DXF (ignoring GlobalIds and timestamp)
const normIfc = (s) => s
  .replace(/'[0-3][0-9A-Za-z_$]{21}'/g, "'GUID'")
  .replace(/'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}'/g, "'DATE'")
  .replace(/,\d{10}\);/g, ',TS);');

const pBare1 = makeProject(undefined);
const pBare2 = makeProject([]);
const D1 = computeDesign(pBare1, pBare1.alternatives[0]);
const D2 = computeDesign(pBare2, pBare2.alternatives[0]);
assert.equal(normIfc(toIFC(pBare1, D1, 'Option 1')), normIfc(toIFC(pBare2, D2, 'Option 1')), 'street-free IFC unchanged');
assert.equal(toDXF3D(pBare1, D1), toDXF3D(pBare2, D2), 'street-free DXF unchanged');
assert.equal(toIFC(pBare1, D1, 'Option 1').includes('IFCCIVILELEMENT'), false, 'no IFCCIVILELEMENT when no streets');
assert.equal(toDXF3D(pBare1, D1).includes('STREET-LANE'), false, 'no STREET-LANE when no streets');

// Optional: write crossing IFC if SPACIO_WRITE_IFC is set (for ifcopenshell validation)
if (process.env.SPACIO_WRITE_IFC) {
  fs.writeFileSync(process.env.SPACIO_WRITE_IFC, r3.ifc, 'utf8');
}

console.log('streets-export tests: PASS', {
  straight: { screen: Math.round(r1.expectedArea), ifc: Math.round(r1.ifcTotal), dxf: Math.round(r1.dxfTotal) },
  curved: { screen: Math.round(r2.expectedArea), ifc: Math.round(r2.ifcTotal), dxf: Math.round(r2.dxfTotal) },
  crossing: { screen: Math.round(r3.expectedArea), ifc: Math.round(r3.ifcTotal), dxf: Math.round(r3.dxfTotal) },
});
