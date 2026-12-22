// Native client-side Rhino (.3dm) importer using the vendored rhino3dm WASM runtime.
// Supports Extrusions (including holes), Breps, Meshes, and closed planar Curves, with automatic
// unit conversion to metres, layer/user-string metadata restoration (round-trips toRhino()),
// and conversion into editable building masses, context buildings, or a plot boundary with holes.
import * as P from './poly.js';
import { uid, USES } from './model.js';

let _rhinoPromise = null;
export async function loadRhino3dm() {
  if (!_rhinoPromise) {
    const modUrl = new URL('../vendor/rhino3dm/rhino3dm.module.js', import.meta.url).href;
    _rhinoPromise = import(modUrl).then((m) => m.default());
  }
  return _rhinoPromise;
}

const UNIT_SCALE_BY_NAME = {
  Millimeters: 0.001,
  Centimeters: 0.01,
  Decimeters: 0.1,
  Meters: 1,
  Kilometers: 1000,
  Inches: 0.0254,
  Feet: 0.3048,
  Yards: 0.9144,
  None: 1,
  Unset: 1,
};

export const RHINO_UNIT_OPTIONS = [
  ['auto', 'Read from .3dm header'],
  ['Meters', 'Metres (m)'],
  ['Millimeters', 'Millimetres (mm)'],
  ['Centimeters', 'Centimetres (cm)'],
  ['Feet', 'Feet (ft)'],
  ['Inches', 'Inches (in)'],
];

function detectUnitSystem(rh, doc) {
  try {
    const us = doc.settings().modelUnitSystem;
    for (const [name, factor] of Object.entries(UNIT_SCALE_BY_NAME)) {
      if (rh.UnitSystem[name] && us === rh.UnitSystem[name]) return { name, scale: factor };
      if (us && typeof us.value === 'number' && rh.UnitSystem[name]?.value === us.value) return { name, scale: factor };
    }
  } catch (_) {}
  return { name: 'Meters', scale: 1 };
}

function dedupeRing(pts, eps = 0.02) {
  const out = [];
  for (const p of pts) {
    if (!p || !isFinite(p[0]) || !isFinite(p[1])) continue;
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > eps) out.push([p[0], p[1]]);
  }
  if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= eps) {
    out.pop();
  }
  return out;
}

/** 2D Andrew's monotone chain convex hull (returns CCW ring). */
function convexHull2D(pts) {
  const uniq = [];
  const seen = new Set();
  for (const p of pts) {
    if (!p || !isFinite(p[0]) || !isFinite(p[1])) continue;
    const key = `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
    if (!seen.has(key)) { seen.add(key); uniq.push([p[0], p[1]]); }
  }
  if (uniq.length < 3) return [];
  uniq.sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of uniq) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = uniq.length - 1; i >= 0; i--) {
    const p = uniq[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}

/** Chain unordered 2D line segments into closed loops; returns largest valid CCW ring or null. */
function chainSegmentsToRing(segs, eps = 0.05) {
  if (!segs.length) return null;
  const used = new Array(segs.length).fill(false);
  const loops = [];
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= eps;

  for (let start = 0; start < segs.length; start++) {
    if (used[start]) continue;
    used[start] = true;
    const chain = [segs[start][0], segs[start][1]];
    let progressed = true;
    while (progressed) {
      progressed = false;
      const tail = chain[chain.length - 1];
      if (chain.length >= 4 && near(tail, chain[0])) break;
      for (let i = 0; i < segs.length; i++) {
        if (used[i]) continue;
        const [a, b] = segs[i];
        if (near(tail, a)) { used[i] = true; chain.push(b); progressed = true; break; }
        if (near(tail, b)) { used[i] = true; chain.push(a); progressed = true; break; }
      }
    }
    if (chain.length >= 4 && near(chain[0], chain[chain.length - 1])) {
      const ring = dedupeRing(chain, eps);
      if (ring.length >= 3 && Math.abs(P.area2(ring)) > 1) loops.push(P.ccw(ring));
    }
  }
  if (!loops.length) return null;
  loops.sort((a, b) => P.ringArea(b) - P.ringArea(a));
  return loops[0];
}

/** Sample a rhino3dm Curve into a 2D plan ring (metres). */
function sampleCurve2D(crv, scale) {
  if (!crv) return null;
  const pts3 = [];
  // Prefer exact control points for degree-1 / polyline curves
  let sampledExact = false;
  try {
    if (typeof crv.tryGetPolyline === 'function') {
      const pl = crv.tryGetPolyline();
      if (pl && pl.count >= 3) {
        for (let i = 0; i < pl.count; i++) pts3.push(pl.get(i));
        sampledExact = true;
      }
    }
  } catch (_) {}
  if (!sampledExact) {
    try {
      if (typeof crv.points === 'function' && crv.degree === 1) {
        const cp = crv.points();
        if (cp && cp.count >= 3) {
          for (let i = 0; i < cp.count; i++) pts3.push(cp.get(i));
          sampledExact = true;
        }
      }
    } catch (_) {}
  }
  if (!sampledExact) {
    try {
      const dom = crv.domain;
      if (Array.isArray(dom) && dom.length === 2 && isFinite(dom[0]) && isFinite(dom[1]) && dom[1] > dom[0]) {
        const spanCount = Math.max(24, Math.min(96, (crv.spanCount || 8) * 6));
        for (let i = 0; i <= spanCount; i++) {
          const t = dom[0] + ((dom[1] - dom[0]) * i) / spanCount;
          const pt = crv.pointAt(t);
          if (pt) pts3.push(pt);
        }
      }
    } catch (_) {}
  }
  if (pts3.length < 3) return null;
  const first = pts3[0], last = pts3[pts3.length - 1];
  const closedByCoords = Math.hypot((first[0] - last[0]) * scale, (first[1] - last[1]) * scale) < 0.25;
  if (!crv.isClosed && !closedByCoords) return null;
  const ring = dedupeRing(pts3.map((p) => [p[0] * scale, p[1] * scale]), 0.02);
  if (ring.length < 3) return null;
  const ccw = P.ccw(ring);
  const area = P.ringArea(ccw);
  if (!(area >= 1)) return null;
  const zs = pts3.map((p) => (p[2] || 0) * scale);
  const zAvg = zs.reduce((t, v) => t + v, 0) / zs.length;
  return { ring: ccw, area, z: zAvg };
}

function inferUse(layerName, objName, userUse) {
  if (userUse && USES[userUse]) return userUse;
  const s = `${layerName || ''} ${objName || ''}`.toLowerCase();
  if (/retail|shop|mall|commercial/.test(s)) return 'retail';
  if (/office|work/.test(s)) return 'office';
  if (/hotel|hospit/.test(s)) return 'hotel';
  if (/civic|school|mosque|public|community/.test(s)) return 'civic';
  if (/park|garage|podium/.test(s)) return 'parking';
  if (/res|apart|housing|tower|villa|home/.test(s)) return 'residential';
  return 'residential';
}

function isSiteLayer(layerName, objName) {
  const s = `${layerName || ''} ${objName || ''}`.toLowerCase();
  return /\b(site|plot|parcel|boundary|lot|property)\b/.test(s);
}

function isSetbackOrAuxLayer(layerName, objName) {
  const s = `${layerName || ''} ${objName || ''}`.toLowerCase();
  return /\b(setback|floor outlines?|grid|axis|context)\b/.test(s);
}

/**
 * Parse a Rhino .3dm byte array into normalized 2D/3D architectural entities in metres.
 * Returns { unitName, scale, volumes, curves, skipped, warnings, bbox }.
 */
export async function parseRhino3dm(bytes, opts = {}) {
  const rh = opts.rh || await loadRhino3dm();
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const doc = rh.File3dm.fromByteArray(arr);
  if (!doc) throw new Error('Could not read this .3dm file. Make sure it is a valid Rhino 3DM file.');

  const detected = detectUnitSystem(rh, doc);
  const override = opts.unitOverride && opts.unitOverride !== 'auto' ? opts.unitOverride : null;
  const unitName = override || detected.name;
  const scale = override && UNIT_SCALE_BY_NAME[override] ? UNIT_SCALE_BY_NAME[override] : detected.scale;

  const layerNames = new Map();
  const layers = doc.layers();
  for (let i = 0; i < layers.count; i++) {
    const l = layers.get(i);
    layerNames.set(i, l.name || '');
    if (l.index != null && l.index >= 0) layerNames.set(l.index, l.name || '');
  }

  const volumes = [];
  const curves = [];
  const warnings = [];
  let skipped = 0;

  const objects = doc.objects();
  for (let i = 0; i < objects.count; i++) {
    const obj = objects.get(i);
    const geo = obj.geometry();
    const attr = obj.attributes();
    const layerName = layerNames.get(attr?.layerIndex) || '';
    const objName = attr?.name || '';
    const getUser = (k) => {
      try { return attr?.getUserString?.(k) || ''; } catch (_) { return ''; }
    };
    const userUse = getUser('use');
    const userFloors = parseInt(getUser('floors'), 10);
    const userFtf = parseFloat(getUser('ftf'));
    const isContext = /\bcontext\b/i.test(layerName) || /\bcontext\b/i.test(objName);

    // 1. Extrusion (primary Rhino / Grasshopper massing object)
    if (geo instanceof rh.Extrusion) {
      const p0 = geo.pathStart, p1 = geo.pathEnd;
      const z0 = Math.min(p0[2], p1[2]) * scale;
      const z1 = Math.max(p0[2], p1[2]) * scale;
      const height = Math.max(0, z1 - z0);
      const outer = sampleCurve2D(geo.profile3d(0, 0), scale);
      if (outer && height >= 0.5) {
        const holes = [];
        const pc = geo.profileCount || 1;
        for (let k = 1; k < pc; k++) {
          const h = sampleCurve2D(geo.profile3d(k, 0), scale);
          if (h) holes.push(h.ring);
        }
        const shape = { outer: outer.ring, holes };
        volumes.push({
          kind: 'extrusion',
          name: objName || layerName || `Volume ${volumes.length + 1}`,
          layer: layerName,
          use: inferUse(layerName, objName, userUse),
          isContext,
          base: Math.round(z0 * 100) / 100,
          height: Math.round(height * 100) / 100,
          floors: isFinite(userFloors) && userFloors > 0 ? userFloors : null,
          ftf: isFinite(userFtf) && userFtf >= 2 ? userFtf : null,
          shapes: P.clean([shape]),
          area: P.regionArea([shape]),
        });
      } else {
        skipped++;
      }
      continue;
    }

    // 2. Brep (polysurface / box / boolean solid)
    if (geo instanceof rh.Brep) {
      const bb = geo.getBoundingBox();
      const z0 = bb.min[2] * scale, z1 = bb.max[2] * scale, height = z1 - z0;
      if (height >= 0.5) {
        const segs = [];
        const botPts = [];
        const allPts = [];
        const tol = Math.max(0.05, height * 0.01);
        const edges = geo.edges();
        for (let e = 0; e < edges.count; e++) {
          const ed = edges.get(e);
          const a = ed.pointAtStart, b = ed.pointAtEnd;
          if (!a || !b) continue;
          const ax = a[0] * scale, ay = a[1] * scale, az = a[2] * scale;
          const bx = b[0] * scale, by = b[1] * scale, bz = b[2] * scale;
          allPts.push([ax, ay], [bx, by]);
          if (Math.abs(az - z0) <= tol && Math.abs(bz - z0) <= tol && Math.hypot(bx - ax, by - ay) > 0.02) {
            segs.push([[ax, ay], [bx, by]]);
            botPts.push([ax, ay], [bx, by]);
          }
        }
        let ring = chainSegmentsToRing(segs);
        if (!ring) ring = convexHull2D(botPts.length >= 3 ? botPts : allPts);
        if (ring && ring.length >= 3 && P.ringArea(ring) >= 1) {
          const shape = { outer: P.ccw(ring), holes: [] };
          volumes.push({
            kind: 'brep',
            name: objName || layerName || `Brep ${volumes.length + 1}`,
            layer: layerName,
            use: inferUse(layerName, objName, userUse),
            isContext,
            base: Math.round(z0 * 100) / 100,
            height: Math.round(height * 100) / 100,
            floors: isFinite(userFloors) && userFloors > 0 ? userFloors : null,
            ftf: isFinite(userFtf) && userFtf >= 2 ? userFtf : null,
            shapes: P.clean([shape]),
            area: P.regionArea([shape]),
          });
        } else {
          skipped++;
        }
      } else {
        skipped++;
      }
      continue;
    }

    // 3. Mesh (3D mesh massing or context)
    if (geo instanceof rh.Mesh) {
      const verts = geo.vertices();
      const count = verts.count;
      if (count >= 4) {
        let z0 = Infinity, z1 = -Infinity;
        const pts3 = [];
        for (let v = 0; v < count; v++) {
          const p = verts.get(v);
          if (!p) continue;
          const x = p[0] * scale, y = p[1] * scale, z = p[2] * scale;
          z0 = Math.min(z0, z); z1 = Math.max(z1, z);
          pts3.push([x, y, z]);
        }
        const height = z1 - z0;
        if (height >= 0.5) {
          const tol = Math.max(0.1, height * 0.05);
          const botPts = pts3.filter((p) => Math.abs(p[2] - z0) <= tol).map((p) => [p[0], p[1]]);
          const hull = convexHull2D(botPts.length >= 3 ? botPts : pts3.map((p) => [p[0], p[1]]));
          if (hull.length >= 3 && P.ringArea(hull) >= 1) {
            const shape = { outer: P.ccw(hull), holes: [] };
            volumes.push({
              kind: 'mesh',
              name: objName || layerName || `Mesh ${volumes.length + 1}`,
              layer: layerName,
              use: inferUse(layerName, objName, userUse),
              isContext,
              base: Math.round(z0 * 100) / 100,
              height: Math.round(height * 100) / 100,
              floors: isFinite(userFloors) && userFloors > 0 ? userFloors : null,
              ftf: isFinite(userFtf) && userFtf >= 2 ? userFtf : null,
              shapes: P.clean([shape]),
              area: P.regionArea([shape]),
            });
            continue;
          }
        }
      }
      skipped++;
      continue;
    }

    // 4. Closed planar Curve (plot boundary, plot hole, or 2D footprint)
    if (geo instanceof rh.Curve) {
      const sampled = sampleCurve2D(geo, scale);
      if (sampled) {
        curves.push({
          name: objName || layerName || `Curve ${curves.length + 1}`,
          layer: layerName,
          ring: sampled.ring,
          area: sampled.area,
          z: Math.round(sampled.z * 100) / 100,
          isSite: isSiteLayer(layerName, objName),
          isAux: isSetbackOrAuxLayer(layerName, objName),
        });
      } else {
        skipped++;
      }
      continue;
    }

    skipped++;
  }

  try { doc.delete(); } catch (_) {}

  // Compute overall XY bounding box across all imported geometry
  const allPts = [];
  for (const v of volumes) for (const s of v.shapes) allPts.push(...s.outer);
  for (const c of curves) allPts.push(...c.ring);
  const bbox = allPts.length ? P.bbox(allPts) : null;
  if (bbox && (Math.abs(bbox.x0) > 5000 || Math.abs(bbox.y0) > 5000)) {
    warnings.push(`Model sits far from local origin (${Math.round(bbox.x0)}, ${Math.round(bbox.y0)} m); centering on plot is recommended.`);
  }

  return { unitName, detectedUnit: detected.name, scale, volumes, curves, skipped, warnings, bbox };
}

function computeShift(bbox, plot, centerOnPlot) {
  if (!bbox) return [0, 0];
  const farFromOrigin = Math.abs(bbox.x0) > 5000 || Math.abs(bbox.y0) > 5000;
  if (!centerOnPlot && !farFromOrigin) return [0, 0];
  const srcCx = (bbox.x0 + bbox.x1) / 2, srcCy = (bbox.y0 + bbox.y1) / 2;
  if (Array.isArray(plot) && plot.length >= 3) {
    const pb = P.bbox(plot);
    return [(pb.x0 + pb.x1) / 2 - srcCx, (pb.y0 + pb.y1) / 2 - srcCy];
  }
  return [-bbox.x0, -bbox.y0];
}

const shiftRing = (ring, dx, dy) => ring.map(([x, y]) => [Math.round((x + dx) * 1000) / 1000, Math.round((y + dy) * 1000) / 1000]);
const shiftShapes = (shapes, dx, dy) => shapes.map((s) => ({
  outer: shiftRing(s.outer, dx, dy),
  holes: (s.holes || []).map((h) => shiftRing(h, dx, dy)),
}));

/** Convert parsed Rhino volumes into editable REA Spacio building masses. */
export function rhinoToMasses(parsed, { plot, brief, centerOnPlot = false, includeContext = false, shift = null } = {}) {
  const ftfDef = brief?.typical_ftf || 3.2;
  const vols = (parsed.volumes || []).filter((v) => includeContext || !v.isContext);
  const minBase = vols.length ? Math.min(...vols.map((v) => v.base)) : 0;
  const baseShift = minBase < -0.5 || minBase > 50 ? -minBase : 0;

  const [dx, dy] = shift || computeShift(parsed.bbox, plot, centerOnPlot);
  return vols.map((v) => {
    const ftf = v.ftf || (v.use === 'retail' ? (brief?.podium_ftf || 4.5) : ftfDef);
    const floors = v.floors || Math.max(1, Math.round(v.height / ftf));
    const exactFtf = v.floors ? Math.round((v.height / v.floors) * 100) / 100 : ftf;
    return {
      id: uid(),
      name: v.name,
      use: v.use,
      floors,
      ftf: Math.max(2.4, Math.min(12, exactFtf)),
      base: Math.max(0, Math.round((v.base + baseShift) * 100) / 100),
      autoBase: false,
      shapes: P.clean(shiftShapes(v.shapes, dx, dy)),
    };
  }).filter((m) => P.regionArea(m.shapes) >= 1);
}

/** Convert parsed Rhino volumes into site context buildings. */
export function rhinoToContext(parsed, { plot, centerOnPlot = false } = {}) {
  const [dx, dy] = computeShift(parsed.bbox, plot, centerOnPlot);
  return (parsed.volumes || []).map((v) => ({
    name: v.name,
    outer: shiftRing(v.shapes[0].outer, dx, dy),
    holes: (v.shapes[0].holes || []).map((h) => shiftRing(h, dx, dy)),
    ht: Math.max(2, Math.round(v.height * 100) / 100),
    base: Math.max(0, Math.round(v.base * 100) / 100),
  }));
}

/**
 * Convert a chosen closed curve from a Rhino .3dm file into a site plot boundary + inner holes.
 * Automatically shifts large coordinates to local (0, 0) while keeping local-origin coordinates intact.
 */
export function rhinoToPlot(parsed, curveIndex = null) {
  const candidates = (parsed.curves || []).filter((c) => !c.isAux);
  if (!candidates.length) return null;
  let chosen;
  if (curveIndex != null && parsed.curves[curveIndex]) {
    chosen = parsed.curves[curveIndex];
  } else {
    const siteCurves = candidates.filter((c) => c.isSite);
    const pool = siteCurves.length ? siteCurves : candidates;
    chosen = [...pool].sort((a, b) => b.area - a.area)[0];
  }
  const bb = P.bbox(chosen.ring);
  const far = Math.abs(bb.x0) > 2000 || Math.abs(bb.y0) > 2000;
  const dx = far ? -bb.x0 : 0, dy = far ? -bb.y0 : 0;
  const outer = shiftRing(chosen.ring, dx, dy);
  const outerReg = [{ outer, holes: [] }];

  // Detect inner closed curves strictly inside the chosen plot boundary (e.g., plot holes)
  const holes = [];
  for (const c of candidates) {
    if (c === chosen || c.area >= chosen.area * 0.98 || c.area < 1) continue;
    const shifted = shiftRing(c.ring, dx, dy);
    if (P.regionArea(P.difference([{ outer: shifted, holes: [] }], outerReg)) < 0.05) {
      holes.push(shifted);
    }
  }
  const grossArea = P.ringArea(outer);
  const holesArea = holes.reduce((t, h) => t + P.ringArea(h), 0);
  return {
    plot: outer,
    holes,
    offset: [dx, dy],
    grossArea,
    holesArea,
    netArea: Math.max(0, grossArea - holesArea),
    label: chosen.name,
  };
}
