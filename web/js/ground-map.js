// The street map lying under the 3D model: OpenStreetMap tiles joined into one picture and placed at true size around
// the plot. Only a view of the site: it is not saved in the project and changes no figure. Needs a plot with a map position.
import * as P from './poly.js';
import { toLocal, toLatLon } from './geo.js';

const tileOf = (lat, lon, z) => { const n = 2 ** z, r = lat * Math.PI / 180; return [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n]; };
const latLonOf = (x, y, z) => { const n = 2 ** z; return [Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI, x / n * 360 - 180]; };

/** Tiles that cover `reach` metres round the plot, at the sharpest zoom that needs at most `max` tiles; places are local metres. */
export function groundTiles(site, { reach = 120, max = 36 } = {}) {
  if (!site?.origin || !(site.plot?.length >= 3)) return null;
  const b = P.bbox(site.plot), a = toLatLon(site.origin, b.x0 - reach, b.y1 + reach), c = toLatLon(site.origin, b.x1 + reach, b.y0 - reach);
  for (let z = 19; z >= 12; z--) {
    const [x0, y0] = tileOf(...a, z).map(Math.floor), [x1, y1] = tileOf(...c, z).map(Math.floor), nx = x1 - x0 + 1, ny = y1 - y0 + 1;
    if (nx * ny > max) continue;
    const nw = toLocal(site.origin, ...latLonOf(x0, y0, z)), se = toLocal(site.origin, ...latLonOf(x1 + 1, y1 + 1, z)), tiles = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles.push({ x, y, px: (x - x0) * 256, py: (y - y0) * 256 });
    return { z, nx, ny, tiles, w: se[0] - nw[0], d: nw[1] - se[1], x: (nw[0] + se[0]) / 2, y: (nw[1] + se[1]) / 2 };
  }
  return null;
}
const load = (src) => new Promise((ok) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.referrerPolicy = 'origin'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });

/** The joined picture with its source written on it, or null when no tile could be loaded. */
export async function groundPicture(site) {
  const g = groundTiles(site); if (!g) return null;
  const cv = document.createElement('canvas'); cv.width = g.nx * 256; cv.height = g.ny * 256;
  const c = cv.getContext('2d'); c.fillStyle = '#eef0ee'; c.fillRect(0, 0, cv.width, cv.height);
  const got = await Promise.all(g.tiles.map((t) => load(`https://tile.openstreetmap.org/${g.z}/${t.x}/${t.y}.png`)));
  got.forEach((im, i) => im && c.drawImage(im, g.tiles[i].px, g.tiles[i].py));
  const n = got.filter(Boolean).length; if (!n) return null;
  c.fillStyle = 'rgba(255,255,255,.45)'; c.fillRect(0, 0, cv.width, cv.height);       // paler than the model standing on it
  return { ...g, canvas: cv, missing: got.length - n };
}
