// Plot import from GIS files: GeoJSON and KML, with the authority limits carried in their attributes.
//
// Coordinates: WGS 84 longitude/latitude (GeoJSON default, always in KML), or projected metres in Dubai Local TM
// (EPSG:3997), UTM 39N (EPSG:32639) or UTM 40N (EPSG:32640), read from the file's "crs" member or chosen by the user;
// projected files with no stated system are not guessed. Projections use the Krüger series for the transverse
// Mercator (third order, millimetre-level within the zone), checked against PROJ in tests/plot-import.mjs.
// Attributes: common names for FAR, GFA, height, storeys (including "G+12"), coverage, setbacks, plot number and land
// use are filled into the brief; anything not recognised is listed, never guessed.
import * as P from './poly.js';
import { toLocal } from './geo.js';

const A_ = 6378137, F_ = 1 / 298.257223563, N_ = F_ / (2 - F_);
const AA = A_ / (1 + N_) * (1 + N_ ** 2 / 4 + N_ ** 4 / 64);
const AL = [N_ / 2 - 2 * N_ ** 2 / 3 + 5 * N_ ** 3 / 16, 13 * N_ ** 2 / 48 - 3 * N_ ** 3 / 5, 61 * N_ ** 3 / 240];
const BE = [N_ / 2 - 2 * N_ ** 2 / 3 + 37 * N_ ** 3 / 96, N_ ** 2 / 48 + N_ ** 3 / 15, 17 * N_ ** 3 / 480];
const DE = [2 * N_ - 2 * N_ ** 2 / 3 - 2 * N_ ** 3, 7 * N_ ** 2 / 3 - 8 * N_ ** 3 / 5, 56 * N_ ** 3 / 15];
const RAD = Math.PI / 180;

export const CRS = {
  4326: { key: 4326, label: 'WGS 84 longitude / latitude (EPSG:4326)', geographic: true },
  3997: { key: 3997, label: 'Dubai Local TM (EPSG:3997)', lon0: 55 + 1 / 3, k0: 1, fe: 500000, fn: 0 },
  32640: { key: 32640, label: 'UTM zone 40N (EPSG:32640)', lon0: 57, k0: 0.9996, fe: 500000, fn: 0 },
  32639: { key: 32639, label: 'UTM zone 39N (EPSG:32639)', lon0: 51, k0: 0.9996, fe: 500000, fn: 0 },
};

export function tmForward(lat, lon, c) {
  const phi = lat * RAD, dl = (lon - c.lon0) * RAD, s = 2 * Math.sqrt(N_) / (1 + N_);
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - s * Math.atanh(s * Math.sin(phi)));
  const xi = Math.atan2(t, Math.cos(dl)), eta = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t));
  let x = eta, y = xi;
  for (let j = 1; j <= 3; j++) { x += AL[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); y += AL[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); }
  return [c.fe + c.k0 * AA * x, c.fn + c.k0 * AA * y];
}
export function tmInverse(e, n, c) {
  const xi = (n - c.fn) / (c.k0 * AA), eta = (e - c.fe) / (c.k0 * AA);
  let xp = xi, ep = eta;
  for (let j = 1; j <= 3; j++) { xp -= BE[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); ep -= BE[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); }
  const chi = Math.asin(Math.sin(xp) / Math.cosh(ep));
  let phi = chi;
  for (let j = 1; j <= 3; j++) phi += DE[j - 1] * Math.sin(2 * j * chi);
  return [phi / RAD, c.lon0 + Math.atan2(Math.sinh(ep), Math.cos(xp)) / RAD];
}

// "urn:ogc:def:crs:EPSG::3997", "EPSG:32640", "CRS84" ...
export function crsFromName(name) {
  const s = String(name || '');
  if (/CRS84/i.test(s)) return 4326;
  const m = s.match(/EPSG[^0-9]*(\d{4,5})/i);
  return m && CRS[+m[1]] ? +m[1] : m ? 'unsupported' : null;
}

// ------------------------------------------------------------------ attributes
const norm = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
const FIELDS = [
  ['max_far', ['far', 'maxfar', 'floorarearatio', 'plotratio', 'permittedfar']],
  ['target_gfa', ['gfa', 'maxgfa', 'permittedgfa', 'bua', 'maxbua', 'grossfloorarea', 'allowablegfa']],
  ['max_height', ['height', 'maxheight', 'heightlimit', 'buildingheight', 'maxbuildingheight', 'heightm']],
  ['max_floors', ['floors', 'storeys', 'stories', 'maxfloors', 'maxstoreys', 'nooffloors', 'numberoffloors', 'heightfloors', 'heightstoreys']],
  ['max_coverage', ['coverage', 'sitecoverage', 'maxcoverage', 'plotcoverage', 'maxsitecoverage']],
  ['setback_front', ['setbackfront', 'frontsetback', 'roadsetback', 'setbackroad']],
  ['setback_side', ['setbackside', 'sidesetback', 'setbacksides']],
  ['setback_rear', ['setbackrear', 'rearsetback', 'backsetback', 'setbackback']],
  ['setback_all', ['setback', 'setbacks', 'setbackall', 'buildingsetback']],
  ['plot_number', ['plotno', 'plotnumber', 'plot', 'plotid', 'parcelid', 'parcelno', 'landno', 'landnumber']],
  ['land_use', ['landuse', 'use', 'zoning', 'zone', 'permitteduse']],
  ['area', ['area', 'plotarea', 'shapearea', 'areasqm', 'aream2']],
];
const num = (v) => { const m = String(v).replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? +m[0] : NaN; };
// "G+12" → 13 storeys; "B+G+12+R" → 13 above ground (basements and roof not counted); plain numbers as given
export function storeysFrom(v) {
  const s = String(v).toUpperCase().replace(/\s/g, '');
  const g = s.match(/G\+(\d+)/);
  if (g) return +g[1] + 1;
  if (/^G$/.test(s)) return 1;
  const n = num(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : NaN;
}
export function readAttributes(props = {}) {
  const filled = {}, unknown = [];
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === '' || typeof v === 'object') continue;
    const f = FIELDS.find(([, names]) => names.includes(norm(k)));
    if (!f) { unknown.push(k); continue; }
    const key = f[0];
    if (key === 'plot_number' || key === 'land_use') { filled[key] = String(v).trim(); continue; }
    // "G+20" in any height field is a storey count, not metres
    if (key === 'max_height' && /G\s*\+\s*\d/i.test(String(v))) { const st = storeysFrom(v); if (Number.isFinite(st)) { filled.max_floors = st; continue; } }
    let x = key === 'max_floors' ? storeysFrom(v) : num(v);
    if (!Number.isFinite(x) || x < 0) { unknown.push(k); continue; }
    if (key === 'max_coverage' && x <= 1) x = Math.round(x * 100 * 1e6) / 1e6;
    filled[key] = x;
  }
  if (Number.isFinite(filled.setback_all)) for (const s of ['setback_front', 'setback_side', 'setback_rear']) if (!Number.isFinite(filled[s])) filled[s] = filled.setback_all;
  delete filled.setback_all;
  return { filled, unknown };
}

// ------------------------------------------------------------------ geometry
function rings2(geom) {
  if (!geom) return [];
  if (geom.type === 'Polygon') {
    const coords = geom.coordinates || [];
    return coords[0] ? [{ outer: coords[0], holes: coords.slice(1).filter(Boolean) }] : [];
  }
  if (geom.type === 'MultiPolygon') {
    return (geom.coordinates || [])
      .filter((p) => p?.[0])
      .map((p) => ({ outer: p[0], holes: p.slice(1).filter(Boolean) }));
  }
  if (geom.type === 'GeometryCollection') return (geom.geometries || []).flatMap(rings2);
  return [];
}
function features(gj) {
  if (gj?.type === 'FeatureCollection') return gj.features || [];
  if (gj?.type === 'Feature') return [gj];
  if (gj?.type) return [{ type: 'Feature', geometry: gj, properties: {} }];
  return [];
}
export function isGeoJSON(o) { return !!o && typeof o === 'object' && ['FeatureCollection', 'Feature', 'Polygon', 'MultiPolygon'].includes(o.type); }

function parseKmlCoords(raw) {
  return raw.trim().split(/\s+/).map((t) => t.split(',').map(Number)).filter((p) => p.length >= 2 && p.every(Number.isFinite)).map((p) => [p[0], p[1]]);
}

function parseKML(text) {
  const out = [];
  const marks = text.match(/<Placemark[\s\S]*?<\/Placemark>/gi) || [];
  for (const pm of marks) {
    const props = {};
    const name = pm.match(/<name>([\s\S]*?)<\/name>/i); if (name) props.name = name[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim();
    for (const d of pm.matchAll(/<Data\s+name="([^"]+)"[^>]*>\s*<value>([\s\S]*?)<\/value>/gi)) props[d[1]] = d[2].replace(/<!\[CDATA\[|\]\]>/g, '').trim();
    for (const d of pm.matchAll(/<SimpleData\s+name="([^"]+)"[^>]*>([\s\S]*?)<\/SimpleData>/gi)) props[d[1]] = d[2].replace(/<!\[CDATA\[|\]\]>/g, '').trim();
    const polys = pm.match(/<Polygon[\s\S]*?<\/Polygon>/gi);
    if (polys && polys.length) {
      for (const poly of polys) {
        const ob = poly.match(/<outerBoundaryIs>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/i);
        if (!ob) continue;
        const ring = parseKmlCoords(ob[1]);
        const holes = [];
        for (const ib of poly.matchAll(/<innerBoundaryIs>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/gi)) {
          holes.push(parseKmlCoords(ib[1]));
        }
        out.push({ ring, holes, props });
      }
    } else {
      for (const ob of pm.matchAll(/<outerBoundaryIs>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/gi)) {
        out.push({ ring: parseKmlCoords(ob[1]), holes: [], props });
      }
    }
  }
  return out;
}

// raw rings in file coordinates + attributes; crs: 4326, a projected key, null (projected, unstated) or 'unsupported'
export function readPlotFile(text, name = '') {
  const lower = String(name).toLowerCase();
  if (lower.endsWith('.kml') || /^\s*<\?xml|<kml/i.test(text)) return { format: 'KML', crs: 4326, raw: parseKML(text) };
  let gj; try { gj = typeof text === 'string' ? JSON.parse(text) : text; } catch { throw new Error(`${name || 'File'} is not valid GeoJSON or KML.`); }
  if (!isGeoJSON(gj)) throw new Error(`${name || 'File'} is not GeoJSON (no FeatureCollection, Feature or Polygon).`);
  const raw = features(gj).flatMap((ft) =>
    rings2(ft.geometry).map((g) => ({
      ring: g.outer.map((p) => [Number(p[0]), Number(p[1])]),
      holes: (g.holes || []).map((hr) => hr.map((p) => [Number(p[0]), Number(p[1])])),
      props: ft.properties || {},
    }))
  );
  const named = gj.crs?.properties?.name;
  let crs = named ? crsFromName(named) : null;
  const pts = raw.flatMap((r) => r.ring);
  const geographic = pts.length && pts.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 90);
  if (!named) crs = geographic ? 4326 : null;
  return { format: 'GeoJSON', crs, raw };
}

// rings → plots in local metres around their own centroid; `crs` overrides an unstated system ('local' = no map)
export function plotsFromFile(text, name = '', crs = undefined) {
  const file = readPlotFile(text, name), warnings = [];
  let sys = crs !== undefined ? crs : file.crs;
  if (sys === 'unsupported') throw new Error('The file uses a coordinate system ArchiTwin Concept does not convert. Re-export in WGS 84, Dubai Local TM (EPSG:3997) or UTM 39N / 40N.');
  if (sys === null) return { ...file, needsCrs: true, plots: [], warnings: ['The file is in projected metres but does not say which system. Choose it before importing.'] };
  const plots = [];
  const toLocalRing = (rawRing, origin, localCentroid) => {
    let pts = rawRing.slice();
    if (pts.length > 3 && pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1]) pts.pop();
    if (pts.length < 3) return null;
    let loc;
    if (sys === 'local') {
      loc = pts.map(([x, y]) => [x - localCentroid[0], y - localCentroid[1]]);
    } else {
      const ll = sys === 4326 ? pts.map(([lon, lat]) => [lat, lon]) : pts.map(([e, n]) => tmInverse(e, n, CRS[sys]));
      loc = ll.map(([lat, lon]) => toLocal(origin, lat, lon));
    }
    return loc.map((p) => p.map((v) => Math.round(v * 100) / 100));
  };
  for (const [i, r] of file.raw.entries()) {
    let ring = r.ring.slice();
    if (ring.length > 3 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1]) ring.pop();
    if (ring.length < 3) { warnings.push(`Shape ${i + 1} has fewer than 3 points: skipped.`); continue; }
    let origin = null, localCentroid = null, local;
    if (sys === 'local') {
      localCentroid = P.centroid(ring);
      local = ring.map(([x, y]) => [x - localCentroid[0], y - localCentroid[1]]);
    } else {
      const ll = sys === 4326 ? ring.map(([lon, lat]) => [lat, lon]) : ring.map(([e, n]) => tmInverse(e, n, CRS[sys]));
      origin = { lat: ll.reduce((t, p) => t + p[0], 0) / ll.length, lon: ll.reduce((t, p) => t + p[1], 0) / ll.length };
      local = ll.map(([lat, lon]) => toLocal(origin, lat, lon));
    }
    local = local.map((p) => p.map((v) => Math.round(v * 100) / 100));
    if (!P.isSimple(local) || Math.abs(P.ringArea(local)) < 1) { warnings.push(`Shape ${i + 1} crosses itself or is too small: skipped.`); continue; }
    const outerCCW = P.ccw(local);
    const outerReg = [{ outer: outerCCW, holes: [] }];

    // Transform & validate inner rings (holes) using the same CRS / origin as the outer ring
    const holes = [];
    for (const [hi, rawHole] of (r.holes || []).entries()) {
      const hl = toLocalRing(rawHole, origin, localCentroid);
      if (!hl || !P.isSimple(hl) || Math.abs(P.ringArea(hl)) < 1) {
        warnings.push(`Shape ${i + 1}: hole ${hi + 1} is smaller than 1 m² or invalid and was dropped.`);
        continue;
      }
      const holeReg = [{ outer: P.ccw(hl), holes: [] }];
      const outside = P.regionArea(P.difference(holeReg, outerReg));
      if (outside > 0.05) {
        warnings.push(`Shape ${i + 1}: hole ${hi + 1} lies outside the outer plot boundary and was dropped.`);
        continue;
      }
      holes.push(P.cw(hl));
    }

    const attrs = readAttributes(r.props), area = Math.abs(P.ringArea(outerCCW));
    const netRegion = holes.length ? P.difference(outerReg, holes.map((h) => ({ outer: P.ccw(h), holes: [] }))) : outerReg;
    const netArea = holes.length ? P.regionArea(netRegion) : area;
    const holesArea = Math.max(0, area - netArea);
    if (Number.isFinite(attrs.filled.area) && Math.abs(attrs.filled.area - area) > Math.max(5, area * 0.02)) warnings.push(`Shape ${i + 1}: drawn area ${Math.round(area)} m² differs from its stated area ${Math.round(attrs.filled.area)} m².`);
    plots.push({
      index: i,
      plot: outerCCW,
      holes,
      origin,
      area,
      grossArea: area,
      holesArea,
      netArea,
      label: attrs.filled.plot_number || r.props.name || `Shape ${i + 1}`,
      attributes: attrs,
    });
  }
  if (!plots.length && !warnings.length) warnings.push('No polygon found in the file.');
  return { ...file, crs: sys, plots, warnings };
}

// brief fields an imported plot fills, and the ones it leaves as they were
export const BRIEF_FIELDS = ['max_far', 'target_gfa', 'max_height', 'max_floors', 'max_coverage', 'setback_front', 'setback_side', 'setback_rear'];
export function applyPlotLimits(project, attributes) {
  const f = attributes?.filled || {}, filled = [], kept = [];
  for (const k of BRIEF_FIELDS) {
    if (Number.isFinite(f[k])) { project.brief[k] = f[k]; filled.push(k); } else kept.push(k);
  }
  if (f.plot_number) { project.site.plot_number = f.plot_number; if (project.compliance && !project.compliance.reference) project.compliance.reference = `Plot ${f.plot_number}`; }
  if (f.land_use) project.site.land_use = f.land_use;
  return { filled, kept, unknown: attributes?.unknown || [] };
}
