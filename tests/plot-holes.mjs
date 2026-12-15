// T-042: GIS and CAD plots keep their holes (inner rings) through buildable area, figures, 3D, drawings, and exports.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const P = await import('../web/js/poly.js');
const { newProject, upgrade } = await import('../web/js/model.js');
const { plotsFromFile, CRS, tmForward } = await import('../web/js/plot-import.js');
const { plotRegion, plotArea, plotNetArea, plotHolesArea, buildable, validPlotHoles, clipPlotHolesToPlot } = await import('../web/js/sitecalc.js');
const { detectDXFPlots, detectCadInnerHoles } = await import('../web/js/geo.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { generateAll } = await import('../web/js/generate.js');
const { buildSheets, sheetSVG, sheetsDXF } = await import('../web/js/drawings.js');
const { toIFC, toDXF3D } = await import('../web/js/exports.js');
const { buildRevitHandoff } = await import('../web/js/revit-handoff.js');

const close = (a, b, tol = 0.5) => assert.ok(Math.abs(a - b) <= tol, `Expected ${a} ≈ ${b} (tol ${tol})`);

// 1. GeoJSON Polygon with 1 hole (EPSG:3997 Dubai Local TM)
const o = { lat: 25.08, lon: 55.15 };
const m2lat = (m) => (m / 6378137) * (180 / Math.PI);
const m2lon = (m) => (m / (6378137 * Math.cos((o.lat * Math.PI) / 180))) * (180 / Math.PI);
const to3997 = (pts) => pts.map(([x, y]) => tmForward(o.lat + m2lat(y), o.lon + m2lon(x), CRS[3997]));

const outerM = [[0, 0], [120, 0], [120, 90], [0, 90], [0, 0]];
const hole1M = [[45, 35], [45, 55], [75, 55], [75, 35], [45, 35]]; // 30 x 20 = 600 m²
const gjPoly = {
  type: 'FeatureCollection',
  crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::3997' } },
  features: [{
    type: 'Feature',
    properties: { PLOT_NO: 'H-101' },
    geometry: { type: 'Polygon', coordinates: [to3997(outerM), to3997(hole1M)] },
  }],
};
const rPoly = plotsFromFile(JSON.stringify(gjPoly), 'hole_poly.geojson');
assert.equal(rPoly.plots.length, 1);
assert.equal(rPoly.plots[0].holes.length, 1, 'GeoJSON Polygon must preserve its inner ring');
close(rPoly.plots[0].grossArea, 10800, 60);
close(rPoly.plots[0].holesArea, 600, 10);
close(rPoly.plots[0].netArea, rPoly.plots[0].grossArea - rPoly.plots[0].holesArea, 1);

// 2. GeoJSON MultiPolygon with 2 holes (local metres)
const holeA = [[20, 20], [20, 35], [40, 35], [40, 20], [20, 20]]; // 300 m²
const holeB = [[75, 45], [75, 65], [95, 65], [95, 45], [75, 45]]; // 400 m²
const gjMulti = {
  type: 'Feature',
  properties: { name: 'Multi Two Holes' },
  geometry: {
    type: 'MultiPolygon',
    coordinates: [
      [outerM, holeA, holeB],
    ],
  },
};
const rMulti = plotsFromFile(JSON.stringify(gjMulti), 'multi.geojson', 'local');
assert.equal(rMulti.plots.length, 1);
assert.equal(rMulti.plots[0].holes.length, 2, 'GeoJSON MultiPolygon must preserve both inner rings');
close(rMulti.plots[0].grossArea, 10800, 0.5);
close(rMulti.plots[0].holesArea, 700, 0.5);
close(rMulti.plots[0].netArea, 10100, 0.5);

// 3. KML Polygon with innerBoundaryIs
const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml><Document><Placemark><name>KML Hole</name><Polygon>
  <outerBoundaryIs><LinearRing><coordinates>
    ${o.lon},${o.lat},0 ${o.lon + m2lon(100)},${o.lat},0 ${o.lon + m2lon(100)},${o.lat + m2lat(80)},0 ${o.lon},${o.lat + m2lat(80)},0 ${o.lon},${o.lat},0
  </coordinates></LinearRing></outerBoundaryIs>
  <innerBoundaryIs><LinearRing><coordinates>
    ${o.lon + m2lon(40)},${o.lat + m2lat(30)},0 ${o.lon + m2lon(40)},${o.lat + m2lat(50)},0 ${o.lon + m2lon(60)},${o.lat + m2lat(50)},0 ${o.lon + m2lon(60)},${o.lat + m2lat(30)},0 ${o.lon + m2lon(40)},${o.lat + m2lat(30)},0
  </coordinates></LinearRing></innerBoundaryIs>
</Polygon></Placemark></Document></kml>`;
const rKml = plotsFromFile(kml, 'parcel.kml');
assert.equal(rKml.plots.length, 1);
assert.equal(rKml.plots[0].holes.length, 1, 'KML innerBoundaryIs must be kept as a hole');
close(rKml.plots[0].holesArea, 400, 5);

// 4. Holes outside the outer ring or < 1 m² are dropped with a warning
const tinyHole = [[10, 10], [10, 10.5], [10.5, 10.5], [10.5, 10], [10, 10]]; // 0.25 m²
const outsideHole = [[200, 200], [200, 210], [210, 210], [210, 200], [200, 200]];
const gjBad = {
  type: 'Polygon',
  coordinates: [outerM, hole1M, tinyHole, outsideHole],
};
const rBad = plotsFromFile(JSON.stringify(gjBad), 'bad_holes.geojson', 'local');
assert.equal(rBad.plots[0].holes.length, 1, 'Only the valid interior hole survives');
assert.ok(rBad.warnings.some((w) => /smaller than 1 m²/i.test(w)), 'Tiny hole drop must emit warning');
assert.ok(rBad.warnings.some((w) => /outside/i.test(w)), 'Outside hole drop must emit warning');

// 5. Buildable area excludes hole + side setback; net = gross - holes; FAR & coverage unchanged
const pNoHole = newProject('Without hole');
pNoHole.site.plot = [[0, 0], [120, 0], [120, 90], [0, 90]];
delete pNoHole.site.plotHoles; // legacy project without plotHoles field
pNoHole.brief.setback_front = 6;
pNoHole.brief.setback_side = 4;
pNoHole.brief.setback_rear = 6;
const testMass = {
  id: 'm1', name: 'Block A', use: 'residential', floors: 6, ftf: 3.2, base: 0,
  shapes: [{ outer: [[10, 10], [35, 10], [35, 28], [10, 28]], holes: [] }],
};
const dNoHole = computeDesign(pNoHole, { masses: [testMass] });

// Verify upgraded legacy project without plotHoles matches identical baseline figures
const upgradedLegacy = upgrade(JSON.parse(JSON.stringify(pNoHole)));
const dUpgraded = computeDesign(upgradedLegacy, { masses: [testMass] });
assert.equal(dNoHole.plotArea, 10800);
assert.equal(dUpgraded.plotArea, 10800);
assert.equal(dUpgraded.plotNetArea, 10800);
assert.equal(dUpgraded.plotHolesArea, 0);
assert.equal(P.regionArea(dUpgraded.buildable), P.regionArea(dNoHole.buildable));
assert.equal(dUpgraded.gfa, dNoHole.gfa);
assert.equal(dUpgraded.far, dNoHole.far);
assert.equal(dUpgraded.coverage, dNoHole.coverage);
assert.equal(dUpgraded.units, dNoHole.units);

// Now add a centered 20 x 16 m hole (320 m²). With setback_side = 4 m, excluded buildable box is (20+8) x (16+8) = 28 x 24 = 672 m²
const holeRect = [[50, 37], [70, 37], [70, 53], [50, 53]];
const pWithHole = newProject('With hole');
pWithHole.site.plot = [[0, 0], [120, 0], [120, 90], [0, 90]];
pWithHole.site.plotHoles = [holeRect];
pWithHole.brief.setback_front = 6;
pWithHole.brief.setback_side = 4;
pWithHole.brief.setback_rear = 6;

const dWithHole = computeDesign(pWithHole, { masses: [testMass] });
assert.equal(plotArea(pWithHole.site), 10800, 'plotArea() stays gross');
assert.equal(plotHolesArea(pWithHole.site), 320);
assert.equal(plotNetArea(pWithHole.site), 10480);
assert.equal(dWithHole.plotArea, 10800);
assert.equal(dWithHole.plotNetArea, 10480);
assert.equal(dWithHole.plotHolesArea, 320);
// FAR and coverage MUST stay identical (gross plot area basis)
assert.equal(dWithHole.far, dNoHole.far, 'FAR must keep using gross plot area');
assert.equal(dWithHole.coverage, dNoHole.coverage, 'Coverage must keep using gross plot area');
// Buildable excludes the hole + 4 m side setback around it: (120-8)*(90-12) - (20+8)*(16+8) = 8736 - 672 = 8064 m²
const bHole = buildable(pWithHole.site, pWithHole.brief);
close(P.regionArea(bHole), 112 * 78 - 28 * 24, 1.0);
assert.equal(bHole[0].holes.length, 1, 'Buildable region must contain the setback-expanded hole');
assert.equal(
  P.regionArea(P.intersect(bHole, [{ outer: P.ccw(holeRect), holes: [] }])),
  0,
  'Buildable area must not overlap the hole'
);

// 6. Generated options never cover the hole
const holeReg = [{ outer: P.ccw(holeRect), holes: [] }];
const opts = generateAll({ B: bHole, plotArea: plotArea(pWithHole.site), brief: pWithHole.brief, roadAngle: 0 });
assert.ok(opts.some((o) => o.masses.length > 0), 'At least one generated option must produce masses');
for (const opt of opts) {
  for (const m of opt.masses) {
    const ov = P.regionArea(P.intersect(m.shapes, holeReg));
    assert.ok(ov < 0.05, `Generated ${opt.kind} mass must not cover the plot hole (overlap ${ov.toFixed(2)} m²)`);
  }
}

// 7. Drawings (SVG + 2D CAD DXF), IFC, 3D DXF, and Revit handoff all carry the hole
const sheets = buildSheets(pWithHole, dWithHole, { altName: 'Hole Option' });
const siteSheet = sheets.find((s) => /site/i.test(s.title));
assert.ok(siteSheet, 'Site plan sheet must exist');
const siteSvg = sheetSVG(siteSheet);
assert.ok(siteSvg.includes('Hole 1'), 'Site plan SVG must render and label the hole');
const coverSheet = sheets.find((s) => /cover/i.test(s.title) || s.num === 'A-001') || sheets[0];
assert.ok(coverSheet && sheetSVG(coverSheet).includes('Plot area (net'), 'Cover summary sheet must show net plot area');
const dxf2d = sheetsDXF(sheets);
assert.ok(dxf2d.includes('Hole 1'), '2D CAD DXF drawing set must include the plot hole');

const ifc = toIFC(pWithHole, dWithHole, 'Hole Option');
assert.ok(ifc.includes('IFCGEOMETRICCURVESET'), 'IFC export must include site footprint curves');
const dxf = toDXF3D(pWithHole, dWithHole);
assert.ok((dxf.match(/SITE-PLOT/g) || []).length >= 2, '3D DXF must export both outer plot and hole on SITE-PLOT');
const handoff = buildRevitHandoff(pWithHole, dWithHole, { altName: 'Hole Option' });
assert.equal(handoff.project.plot_outline[0].holes.length, 1, 'Revit handoff plot_outline must carry the hole');

// 8. CAD DXF case: plot boundary + inner easement polyline + outside neighbouring parcel
{
  const lwpoly = (layer, pts) => [
    '0', 'LWPOLYLINE', '8', layer, '90', String(pts.length), '70', '1',
    ...pts.flatMap(([x, y]) => ['10', String(x), '20', String(y)]),
  ].join('\n');
  const dxfText = [
    '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '6', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    lwpoly('PLOT_BOUNDARY', [[0, 0], [100, 0], [100, 80], [0, 80]]),
    lwpoly('EASEMENT_DEWA', [[40, 30], [60, 30], [60, 45], [40, 45]]),
    lwpoly('PARCEL_NEIGHBOUR', [[120, 0], [160, 0], [160, 40], [120, 40]]),
    '0', 'ENDSEC', '0', 'EOF',
  ].join('\n');
  const parsed = detectDXFPlots(dxfText, 'm');
  const plotIdx = parsed.candidates.findIndex((c) => c.layer === 'PLOT_BOUNDARY');
  assert.ok(plotIdx >= 0, 'DXF must detect PLOT_BOUNDARY');
  const inner = detectCadInnerHoles(parsed, plotIdx);
  assert.equal(inner.length, 1, `Expected only the inner easement (not outside neighbour), got ${inner.length}`);
  assert.equal(inner[0].layer, 'EASEMENT_DEWA');
  assert.equal(inner[0].isEasement, true);
  assert.ok(Math.abs(inner[0].area - 300) < 0.5, `Expected 300 m² easement, got ${inner[0].area}`);
}

// 9. Plot edit moving the outline across a 320 m² hole (partial clip, then full removal)
{
  const hole320 = [[50, 30], [70, 30], [70, 46], [50, 46]]; // 20 x 16 = 320 m²
  const pClip = newProject('Hole Clip Edit');
  pClip.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
  pClip.site.plotHoles = [hole320];
  assert.ok(Math.abs(plotHolesArea(pClip.site) - 320) < 0.5);

  // Move East edge inward to x = 60 -> splits hole in half (10 x 16 = 160 m²)
  pClip.site.plot = [[0, 0], [60, 0], [60, 80], [0, 80]];
  pClip.site.plotHoles = clipPlotHolesToPlot(pClip.site.plot, pClip.site.plotHoles);
  assert.equal(validPlotHoles(pClip.site).length, 1, 'Partially clipped hole must remain 1 piece');
  assert.ok(Math.abs(P.ringArea(validPlotHoles(pClip.site)[0]) - 160) < 0.5, `Clipped hole should be 160 m², got ${P.ringArea(validPlotHoles(pClip.site)[0])}`);
  assert.ok(Math.abs(plotNetArea(pClip.site) - (4800 - 160)) < 0.5);

  // Move East edge inward to x = 40 -> hole completely outside -> dropped cleanly
  pClip.site.plot = [[0, 0], [40, 0], [40, 80], [0, 80]];
  const unclippedSite = { ...pClip.site }; // even before explicit clip, validPlotHoles clips against site.plot
  assert.equal(validPlotHoles(unclippedSite).length, 0, 'Hole outside shrunk plot must not appear in validPlotHoles');
  assert.equal(plotHolesArea(unclippedSite), 0);
  pClip.site.plotHoles = clipPlotHolesToPlot(pClip.site.plot, pClip.site.plotHoles);
  assert.equal(pClip.site.plotHoles.length, 0, 'clipPlotHolesToPlot must drop outside holes');
}

// 10. Hole touching the plot edge (boundary-adjacent easement / substation pocket)
{
  const pTouch = newProject('Hole Touching Edge');
  pTouch.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
  pTouch.site.plotHoles = [[[80, 30], [100, 30], [100, 45], [80, 45]]]; // 20 x 15 = 300 m² touching East edge x=100
  pTouch.brief.setback_front = 6; pTouch.brief.setback_side = 4; pTouch.brief.setback_rear = 6;
  const clipped = clipPlotHolesToPlot(pTouch.site.plot, pTouch.site.plotHoles);
  assert.equal(clipped.length, 1, 'Edge-touching hole must survive clipping');
  assert.ok(Math.abs(plotNetArea(pTouch.site) - 7700) < 0.5, `Expected net plot 7700 m², got ${plotNetArea(pTouch.site)}`);
  const bTouch = buildable(pTouch.site, pTouch.brief).region;
  assert.ok(P.regionArea(bTouch) > 5000, 'Buildable region must stay valid when hole touches edge');
  assert.equal(
    P.regionArea(P.intersect(bTouch, [{ outer: P.ccw(pTouch.site.plotHoles[0]), holes: [] }])),
    0,
    'Buildable region must exclude edge-touching hole'
  );
}

console.log('PASS: tests/plot-holes.mjs (GeoJSON/KML/CAD holes, clipping on plot edit, edge-touching hole, buildable+setback, gross/net figures, generated options, drawings, IFC, DXF, Revit handoff)');
