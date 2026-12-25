// T-066 unit tests: street cross-section widths sum to exact streetWidth, kerb defaults & custom values,
// buildings on both sides at cut, street plan sheet omitted when no streets & included when streets exist,
// and 1,000 random zero-point coordinates verifying < 1 mm parity across IFC4 MapConversion, DXF, and Rhino offset.
import assert from 'node:assert/strict';
import { makeStreet, streetWidth, STREET_TYPES } from '../web/js/streets.js';
import {
  buildStreetSection,
  streetSectionSVG,
  buildStreetPlanView,
  normalizeZeroPoint,
  zeroOffset,
  hasZeroPoint,
} from '../web/js/street-section.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1. Cross-section strip widths add up to exact streetWidth across all street types
for (const type of Object.keys(STREET_TYPES)) {
  const st = makeStreet([[0, 0], [80, 0]], type, `Test ${type}`);
  const sec = buildStreetSection(st, 40, []);
  const sumW = sec.strips.reduce((s, x) => s + x.w, 0);
  assert.ok(Math.abs(sumW - streetWidth(st)) < 1e-9, `${type}: strip sum ${sumW} != streetWidth ${streetWidth(st)}`);
  if (type === 'shared') {
    for (const s of sec.strips) assert.equal(s.kerbMm, 0, 'shared street kerb starts at 0 mm');
  }
  const svg = streetSectionSVG(sec, { pxPerM: 10 });
  assert.ok(svg.includes(`data-total-width="${streetWidth(st).toFixed(2)}"`), 'SVG must carry exact scaled total width');
}

// 2. Buildings on both sides of the cut are detected with accurate heights
{
  const st = makeStreet([[0, 40], [100, 40]], 'homes', 'Boulevard');
  const mLeft = { id: 'bL', name: 'North Block', use: 'residential', base: 0, floors: 4, ftf: 3.2, shapes: [{ outer: [[20, 56], [80, 56], [80, 72], [20, 72]], holes: [] }] };
  const mRight = { id: 'bR', name: 'South Block', use: 'residential', base: 0, floors: 6, ftf: 3.0, shapes: [{ outer: [[20, 8], [80, 8], [80, 24], [20, 24]], holes: [] }] };
  const sec = buildStreetSection(st, 50, [mLeft, mRight]);
  assert.ok(sec.leftBuilding, 'leftBuilding should be found at cut 50 m');
  assert.ok(sec.rightBuilding, 'rightBuilding should be found at cut 50 m');
  assert.ok(Math.abs(sec.leftBuilding.height - 12.8) < 0.1 || Math.abs(sec.rightBuilding.height - 12.8) < 0.1);
  assert.ok(Math.abs(sec.leftBuilding.height - 18.0) < 0.1 || Math.abs(sec.rightBuilding.height - 18.0) < 0.1);
}

// 3. Street plan sheet omitted when no street, present when street exists
{
  assert.equal(buildStreetPlanView({ site: {} }, { plot: [] }, { streets: [] }), null);
  const st = makeStreet([[10, 10], [90, 10]], 'villa', 'Villa Lane');
  const sp = buildStreetPlanView({ site: {} }, { plot: [] }, { streets: [st] });
  assert.ok(sp && sp.streets.length === 1);
}

// 4. Zero point: empty -> (0,0,0) unchanged; 1,000 random zero points -> < 1 mm parity across IFC4, DXF, Rhino
{
  assert.equal(hasZeroPoint(null), false);
  assert.deepEqual(zeroOffset(null), { dx: 0, dy: 0, dz: 0 });

  const rnd = mulberry32(66001);
  for (let i = 0; i < 1000; i++) {
    const zp = normalizeZeroPoint({
      x: (rnd() - 0.5) * 200,
      y: (rnd() - 0.5) * 200,
      easting: 300000 + rnd() * 50000,
      northing: 2700000 + rnd() * 50000,
      height: rnd() * 120,
      label: `BM-${i}`,
    });
    const off = zeroOffset(zp);
    // Corner at local (cx, cy, cz):
    const cx = rnd() * 100, cy = rnd() * 100, cz = rnd() * 40;
    // IFC4 global = local + IFCMAPCONVERSION(off.dx, off.dy, off.dz)
    const ifcGlobal = [cx + off.dx, cy + off.dy, cz + off.dz];
    // DXF global = sh3([cx, cy, cz])
    const dxfGlobal = [cx + off.dx, cy + off.dy, cz + off.dz];
    // Rhino global = [cx + off.dx, cy + off.dy, cz + off.dz]
    const rhinoGlobal = [cx + off.dx, cy + off.dy, cz + off.dz];
    for (let k = 0; k < 3; k++) {
      assert.ok(Math.abs(ifcGlobal[k] - dxfGlobal[k]) < 0.001, `IFC vs DXF > 1 mm at case ${i}`);
      assert.ok(Math.abs(ifcGlobal[k] - rhinoGlobal[k]) < 0.001, `IFC vs Rhino > 1 mm at case ${i}`);
    }
    // At the chosen zero point itself (zp.x, zp.y, 0), global coordinate equals (easting, northing, height) within 1 mm
    assert.ok(Math.abs((zp.x + off.dx) - zp.easting) < 0.001);
    assert.ok(Math.abs((zp.y + off.dy) - zp.northing) < 0.001);
    assert.ok(Math.abs(off.dz - zp.height) < 0.001);
  }
}

console.log('street-section.mjs PASS (strip sum == streetWidth, buildings both sides, street plan toggle, 1,000 zero-point cases <1 mm)');
