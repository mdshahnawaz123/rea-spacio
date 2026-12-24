import assert from 'node:assert/strict';
import { groundTiles } from '../web/js/ground-map.js';
import { toLatLon } from '../web/js/geo.js';
const site = { origin: { lat: 25.2048, lon: 55.2708 }, plot: [[0, 0], [110, 0], [110, 80], [0, 80]] };
const g = groundTiles(site);
assert.ok(g.tiles.length === g.nx * g.ny && g.tiles.length <= 36);
// true size: a tile at this zoom and latitude, on the ellipsoid within 0.5%
const tile = 40075016.686 * Math.cos(25.2048 * Math.PI / 180) / 2 ** g.z;
assert.ok(Math.abs(g.w / g.nx / tile - 1) < 0.005 && Math.abs(g.d / g.ny / tile - 1) < 0.008, `${g.w / g.nx} ${g.d / g.ny} ${tile}`);
// covers the plot and 120 m round it
assert.ok(g.x - g.w / 2 <= -120 && g.x + g.w / 2 >= 230 && g.y - g.d / 2 <= -120 && g.y + g.d / 2 >= 200);
// the plot's first corner falls on the pixel the map gives for it (standard tile formula)
const [lat, lon] = toLatLon(site.origin, 0, 0), n = 2 ** g.z, tx = (lon + 180) / 360 * n, r = lat * Math.PI / 180, ty = (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n;
const px = (0 - (g.x - g.w / 2)) / g.w * g.nx, py = ((g.y + g.d / 2) - 0) / g.d * g.ny;
assert.ok(Math.abs(px - (tx - g.tiles[0].x)) < 0.01 && Math.abs(py - (ty - g.tiles[0].y)) < 0.01);
assert.equal(groundTiles({ plot: site.plot }), null); assert.equal(groundTiles({ origin: site.origin, plot: [] }), null);
assert.ok(groundTiles({ origin: site.origin, plot: [[0, 0], [6000, 0], [6000, 6000], [0, 6000]] }).tiles.length <= 36, 'a whole district still loads few tiles');
console.log('ground-map: ok');
