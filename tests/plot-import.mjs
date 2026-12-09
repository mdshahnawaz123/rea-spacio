// GIS plot import (web/js/plot-import.js): projections against PROJ, GeoJSON / KML reading, authority limits.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const I = await import('../web/js/plot-import.js');
const { newProject } = await import('../web/js/model.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const near = (a, b, t, m) => ok(Math.abs(a - b) <= t, `${m}: ${a} vs ${b}`);

// 1. projections: reference values computed with pyproj 3.7 / PROJ (EPSG:4326 → 3997, 32640, 32639)
const REF = [
  [3997, 55.2744, 25.1972, 494060.205, 2787900.173], [3997, 54.3773, 24.4539, 403063.169, 2705898.112], [3997, 56.0, 25.5, 567026.108, 2821610.362],
  [32640, 55.2744, 25.1972, 326132.286, 2787898.607], [32640, 54.3773, 24.4539, 234124.881, 2707001.291], [32640, 56.0, 25.5, 399499.257, 2820691.504],
  [32639, 55.2744, 25.1972, 930894.010, 2793634.975], [32639, 54.3773, 24.4539, 842424.478, 2708662.074], [32639, 56.0, 25.5, 1002891.917, 2829776.509],
];
for (const [epsg, lon, lat, e, nn] of REF) {
  const [x, y] = I.tmForward(lat, lon, I.CRS[epsg]);
  near(x, e, 0.02, `E ${epsg}`); near(y, nn, 0.02, `N ${epsg}`);
  const [la, lo] = I.tmInverse(e, nn, I.CRS[epsg]);
  near(la, lat, 2e-7, `lat back ${epsg}`); near(lo, lon, 2e-7, `lon back ${epsg}`);
}
ok(I.crsFromName('urn:ogc:def:crs:EPSG::3997') === 3997 && I.crsFromName('EPSG:32640') === 32640 && I.crsFromName('urn:ogc:def:crs:OGC:1.3:CRS84') === 4326, 'crs names');
ok(I.crsFromName('EPSG:2154') === 'unsupported', 'unsupported crs flagged');

// 2. attributes
ok(I.storeysFrom('G+12') === 13 && I.storeysFrom('B+G+12+R') === 13 && I.storeysFrom('G') === 1 && I.storeysFrom('20') === 20, 'G+n storeys');
const at = I.readAttributes({ FAR: '3.5', 'Height (m)': '45 m', Floors: 'G+12', Coverage: 0.6, Setback: 3, 'Setback Front': '6', 'Plot No': '6457123', 'Land Use': 'Residential', Developer: 'X', GFA: '12,500' });
ok(at.filled.max_far === 3.5 && at.filled.max_height === 45 && at.filled.max_floors === 13 && at.filled.max_coverage === 60, 'limits read');
ok(at.filled.setback_front === 6 && at.filled.setback_side === 3 && at.filled.setback_rear === 3, 'setbacks: own front, general for the rest');
ok(at.filled.target_gfa === 12500 && at.filled.plot_number === '6457123' && at.filled.land_use === 'Residential', 'GFA, plot number, use');
ok(at.unknown.includes('Developer') && !at.unknown.includes('FAR'), 'unknown listed');
ok(I.readAttributes({ FAR: 'n/a' }).unknown.includes('FAR'), 'non-numeric value not guessed');

// 3. GeoJSON in WGS 84: a rectangle near Dubai whose geodesic area is 5974.18 m² (pyproj Geod, WGS 84)
const TRUE = 5974.184;
const o = { lat: 25.08, lon: 55.15 }, dLat = 60 / 6378137 * 180 / Math.PI, dLon = 100 / (6378137 * Math.cos(o.lat * Math.PI / 180)) * 180 / Math.PI;
const ringLL = [[o.lon, o.lat], [o.lon + dLon, o.lat], [o.lon + dLon, o.lat + dLat], [o.lon, o.lat + dLat], [o.lon, o.lat]];
const gj = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { PLOT_NO: '3451234', FAR: 3, MAX_HEIGHT: 40, Area: 5974 }, geometry: { type: 'Polygon', coordinates: [ringLL] } }] };
let r = I.plotsFromFile(JSON.stringify(gj), 'plot.geojson');
ok(r.format === 'GeoJSON' && r.crs === 4326 && r.plots.length === 1, 'one plot read');
near(r.plots[0].area, TRUE, 1, 'area'); ok(r.plots[0].plot.length === 4, 'closing point dropped');
near(r.plots[0].origin.lat, o.lat + dLat / 2, 1e-6, 'origin lat'); ok(r.plots[0].label === '3451234', 'labelled by plot number');
ok(!r.warnings.length, 'no warnings');
const wrong = structuredClone(gj); wrong.features[0].properties.Area = 9000;
ok(I.plotsFromFile(JSON.stringify(wrong), 'p.geojson').warnings.some((w) => /differs from its stated area/.test(w)), 'stated area mismatch warned');

// 4. projected: Dubai Local TM, stated and unstated
const ringTM = ringLL.map(([lon, lat]) => I.tmForward(lat, lon, I.CRS[3997]));
const gTM = { type: 'FeatureCollection', crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::3997' } }, features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ringTM] } }] };
r = I.plotsFromFile(JSON.stringify(gTM), 'tm.geojson');
ok(r.crs === 3997 && r.plots.length === 1, 'DLTM read'); near(r.plots[0].area, TRUE, 1, 'DLTM area'); near(r.plots[0].origin.lon, o.lon + dLon / 2, 1e-6, 'DLTM origin lon');
const bare = structuredClone(gTM); delete bare.crs;
r = I.plotsFromFile(JSON.stringify(bare), 'tm.geojson');
ok(r.needsCrs && !r.plots.length, 'unstated projected system not guessed');
r = I.plotsFromFile(JSON.stringify(bare), 'tm.geojson', 3997); ok(r.plots.length === 1 && r.plots[0].origin, 'user-chosen system');
r = I.plotsFromFile(JSON.stringify(bare), 'tm.geojson', 'local'); ok(r.plots[0].origin === null, 'local metres, no map');
near(r.plots[0].area, TRUE, 1, 'local area');
const unsup = structuredClone(gTM); unsup.crs.properties.name = 'EPSG:2154';
assert.throws(() => I.plotsFromFile(JSON.stringify(unsup), 'x.geojson'), /does not convert/); n++;

// 5. MultiPolygon, bad shapes, not GeoJSON
const multi = { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: [[ringLL], [ringLL.map(([x, y]) => [x + 0.01, y])], [[[o.lon, o.lat], [o.lon + dLon, o.lat + dLat], [o.lon + dLon, o.lat], [o.lon, o.lat + dLat]]]] } };
r = I.plotsFromFile(JSON.stringify(multi), 'm.json');
ok(r.plots.length === 2 && r.warnings.some((w) => /crosses itself/.test(w)), 'multipolygon, bow-tie skipped');
assert.throws(() => I.plotsFromFile('{"hello":1}', 'a.json'), /not GeoJSON/); n++;
assert.throws(() => I.plotsFromFile('nope', 'a.geojson'), /not valid/); n++;

// 6. KML with ExtendedData
const kml = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>Plot 6823</name>
<ExtendedData><Data name="FAR"><value>4</value></Data><Data name="Height"><value>G+20</value></Data><SchemaData><SimpleData name="Setback">5</SimpleData></SchemaData></ExtendedData>
<Polygon><outerBoundaryIs><LinearRing><coordinates>${ringLL.map(([x, y]) => `${x},${y},0`).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></Document></kml>`;
r = I.plotsFromFile(kml, 'plot.kml');
ok(r.format === 'KML' && r.plots.length === 1, 'KML read'); near(r.plots[0].area, TRUE, 1, 'KML area');
ok(r.plots[0].attributes.filled.max_far === 4 && r.plots[0].attributes.filled.setback_rear === 5, 'KML attributes');
ok(r.plots[0].attributes.filled.max_floors === 21 && r.plots[0].attributes.filled.max_height === undefined && r.plots[0].label === 'Plot 6823', '"Height: G+20" read as 21 storeys, not 20 m');

// 7. applying limits to a project
const p = newProject('Import'); const before = { ...p.brief };
const res = I.applyPlotLimits(p, I.readAttributes({ FAR: 3.5, Floors: 'G+12', Setback: 4, PlotNo: '123' }));
ok(p.brief.max_far === 3.5 && p.brief.max_floors === 13 && p.brief.setback_side === 4, 'brief filled');
ok(p.brief.max_height === before.max_height && res.kept.includes('max_height') && res.filled.includes('max_far'), 'unfilled fields kept as they were');
ok(p.site.plot_number === '123' && p.compliance.reference === 'Plot 123', 'plot number recorded');
// 8. local metres agree with geodesic distances (pyproj Geod: 100.0602 m east, 59.7060 m north)
const { toLocal, toLatLon } = await import('../web/js/geo.js');
const e1 = toLocal({ lat: o.lat, lon: o.lon }, o.lat, o.lon + dLon), n1 = toLocal({ lat: o.lat, lon: o.lon }, o.lat + dLat, o.lon);
near(e1[0], 100.0602, 0.02, 'east distance'); near(n1[1], 59.7060, 0.02, 'north distance');
const back = toLatLon(o, 123.4, -56.7), again = toLocal(o, back[0], back[1]);
near(again[0], 123.4, 1e-6, 'round trip x'); near(again[1], -56.7, 1e-6, 'round trip y');
console.log(`plot-import: ${n} checks passed`);
