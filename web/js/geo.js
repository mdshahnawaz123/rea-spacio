// Geographic helpers: local metric coordinates around an origin, and OpenStreetMap import.
import * as P from './poly.js';

const R = 6378137;
// Local east/north metres on the WGS 84 ellipsoid: meridian radius M (north) and prime-vertical radius N (east) at the
// origin's latitude. Until 2026-12-08 a sphere of radius 6378137 m was used for both, which overstated north-south
// distances by about 0.5% in the UAE (plot areas from the map came out about 0.5% large). Within a few hundred metres
// of the origin this agrees with geodesic distances to centimetres (tests/plot-import.mjs).
const E2 = 0.00669437999014;
function radii(lat) {
  const s = Math.sin(lat * Math.PI / 180), w = 1 - E2 * s * s;
  return { m: R * (1 - E2) / (w * Math.sqrt(w)), n: R / Math.sqrt(w) };
}
export function toLocal(origin, lat, lon) {
  const p0 = origin.lat * Math.PI / 180, { m, n } = radii(origin.lat);
  return [n * ((lon - origin.lon) * Math.PI / 180) * Math.cos(p0), m * ((lat - origin.lat) * Math.PI / 180)];
}
export function toLatLon(origin, x, y) {
  const p0 = origin.lat * Math.PI / 180, { m, n } = radii(origin.lat);
  return [origin.lat + (y / m) * 180 / Math.PI, origin.lon + (x / (n * Math.cos(p0))) * 180 / Math.PI];
}
export function bboxAround(origin, radius) {
  const [s, w] = toLatLon(origin, -radius, -radius), [n, e] = toLatLon(origin, radius, radius);
  return { south: s, west: w, north: n, east: e };
}

const ROAD_W = { motorway: 24, trunk: 20, primary: 16, secondary: 13, tertiary: 10, unclassified: 8, residential: 8, living_street: 6, service: 5, pedestrian: 6, footway: 2.5, cycleway: 2.5, path: 2, steps: 2 };
const closed = (g) => g.length > 3 && g[0].lat === g[g.length - 1].lat && g[0].lon === g[g.length - 1].lon;

const saysHeight = (t) => /\d/.test(`${t.height || ''}${t['building:levels'] || ''}`);
function heightOf(t) {
  const num = (v) => { const m = String(v || '').match(/[\d.]+/); return m ? parseFloat(m[0]) : NaN; };
  let h = num(t.height);
  if (!isFinite(h)) { const lv = num(t['building:levels']); if (isFinite(lv)) h = lv * 3.2 + (num(t['roof:levels']) || 0) * 2.5; }
  if (!isFinite(h)) h = /house|detached|bungalow|garage|shed|hut/.test(t.building || '') ? 6 : /retail|commercial|industrial|warehouse/.test(t.building || '') ? 8 : 10;
  return Math.max(3, Math.min(900, h));
}

/** Convert an Overpass result to local context. Buildings on the plot itself are left out. */
export function parseOSM(data, origin, plot) {
  const ctx = { buildings: [], roads: [], greens: [], waters: [] };
  const L = (g) => g.map((q) => toLocal(origin, q.lat, q.lon));
  const plotR = plot && plot.length >= 3 ? [{ outer: P.ccw(plot), holes: [] }] : null;
  const onPlot = (ring) => {
    if (!plotR) return false;
    const a = P.ringArea(ring);
    return a > 0 && P.regionArea(P.intersect([{ outer: P.ccw(ring), holes: [] }], plotR)) > 0.5 * a;
  };
  const addArea = (list, ring) => { if (ring.length >= 4) { const r = ring.slice(0, -1); if (P.ringArea(r) > 2) list.push(P.ccw(r)); } };
  for (const el of data.elements || []) {
    const t = el.tags || {};
    if (el.type === 'way' && el.geometry) {
      const g = el.geometry;
      if (t.building && closed(g)) {
        const r = L(g).slice(0, -1);
        if (r.length >= 3 && !onPlot(r)) ctx.buildings.push({ outer: P.ccw(r), h: heightOf(t), name: t.name || '', osm: el.id, ...(saysHeight(t) ? {} : { assumed: true }) });
      } else if (t.highway && !closed(g)) {
        ctx.roads.push({ pts: L(g), kind: t.highway, name: t.name || '', width: ROAD_W[t.highway] || 6 });
      } else if (closed(g) && (/park|garden|pitch|playground/.test(t.leisure || '') || /grass|forest|meadow|recreation_ground|village_green/.test(t.landuse || '') || /wood|scrub|grassland/.test(t.natural || ''))) {
        addArea(ctx.greens, L(g));
      } else if (closed(g) && (t.natural === 'water' || t.water || t.waterway === 'riverbank' || t.natural === 'beach' && false)) {
        addArea(ctx.waters, L(g));
      }
    } else if (el.type === 'relation' && el.members) {
      const outers = el.members.filter((m) => m.role === 'outer' && m.geometry && closed(m.geometry));
      for (const m of outers) {
        const r = L(m.geometry);
        if (t.building) { const rr = r.slice(0, -1); if (!onPlot(rr)) ctx.buildings.push({ outer: P.ccw(rr), h: heightOf(t), name: t.name || '', ...(saysHeight(t) ? {} : { assumed: true }) }); }
        else if (t.natural === 'water' || t.water) addArea(ctx.waters, r);
      }
    }
  }
  return ctx;
}

/** Detect closed plot polylines in ASCII DXF. Units and choice are explicit. Supports curved arc bulges and HATCH boundaries when allowCurved: true. */
export function detectDXFPlots(text, unitOverride = null, { allowCurved = false, includeContext = false } = {}) {
  if (text.startsWith('AutoCAD Binary DXF')) throw new Error('Export an ASCII DXF first. Binary DXF and DWG require conversion.');

  const records = [];
  let unitCode = 0;
  let section = '', awaitingSection = false;
  let prevCode = null;
  let lastVar = '';
  let lineStart = 0;
  const len = text.length;
  if (text.charCodeAt(0) === 0xFEFF) lineStart = 1;

  while (lineStart < len) {
    let lineEnd = text.indexOf('\n', lineStart);
    if (lineEnd === -1) lineEnd = len;
    let line = text.slice(lineStart, lineEnd).trim();
    lineStart = lineEnd + 1;
    if (!line && lineEnd === len) break;

    if (prevCode === null) {
      prevCode = line;
    } else {
      const code = prevCode;
      const value = line;
      prevCode = null;

      if (code === '0' && value === 'SECTION') { awaitingSection = true; continue; }
      if (awaitingSection && code === '2') { section = value; awaitingSection = false; continue; }
      if (code === '0' && value === 'ENDSEC') { section = ''; continue; }

      if (section === 'HEADER') {
        if (code === '9') lastVar = value;
        else if (lastVar === '$INSUNITS' && code === '70') {
          unitCode = +value;
          lastVar = '';
        }
      }

      if (section !== 'ENTITIES') continue;
      if (code === '0') records.push({ type: value, fields: [] });
      else if (records.length) records[records.length - 1].fields.push([code, value]);
    }
  }

  const units = { 1: ['inches', .0254], 2: ['feet', .3048], 4: ['mm', .001], 5: ['cm', .01], 6: ['m', 1], 7: ['km', 1000] };
  const chosen = unitOverride ? { m: ['m', 1], mm: ['mm', .001], cm: ['cm', .01], feet: ['feet', .3048], inches: ['inches', .0254] }[unitOverride] : units[unitCode];
  if (!chosen) throw new Error('DXF units are missing or unsupported. Select the drawing units before importing.');

  const candidates = [], exclusions = [], warnings = [], contextLines = [];
  const field = (r, code) => r.fields.find(([c]) => c === code)?.[1];
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (includeContext && r.type === 'LINE') {
      const x1 = +field(r, '10') * chosen[1], y1 = +field(r, '20') * chosen[1];
      const x2 = +field(r, '11') * chosen[1], y2 = +field(r, '21') * chosen[1];
      if (Number.isFinite(x1) && Number.isFinite(y1) && Number.isFinite(x2) && Number.isFinite(y2)) {
        contextLines.push({ type: 'line', p1: [x1, y1], p2: [x2, y2], layer: field(r, '8') || '0' });
      }
      continue;
    }

    if (r.type === 'HATCH') {
      const layer = field(r, '8') || '0';
      const handle = field(r, '5') || `hatch_${exclusions.length + 1}`;
      const isExclusion = /UTIL|EASEMENT|CORRIDOR|EXCLUSION|RIGHTOFWAY|ROW|SETBACK/i.test(layer);
      const f = r.fields;
      let fi = 0;
      while (fi < f.length && f[fi][0] !== '93') fi++;
      if (fi < f.length) {
        const numEdges = +f[fi][1];
        fi++;
        const hPts = [];
        for (let e = 0; e < numEdges && fi < f.length; e++) {
          const edgeType = +f[fi][1]; // 72
          fi++;
          if (edgeType === 1) { // Line edge
            let x1 = null, y1 = null, x2 = null, y2 = null;
            while (fi < f.length && f[fi][0] !== '72' && f[fi][0] !== '97' && f[fi][0] !== '0') {
              if (f[fi][0] === '10') x1 = +f[fi][1] * chosen[1];
              if (f[fi][0] === '20') y1 = +f[fi][1] * chosen[1];
              if (f[fi][0] === '11') x2 = +f[fi][1] * chosen[1];
              if (f[fi][0] === '21') y2 = +f[fi][1] * chosen[1];
              fi++;
            }
            if (x1 !== null && y1 !== null) hPts.push([x1, y1]);
          } else if (edgeType === 2) { // Arc edge
            let cx = null, cy = null, radius = null, a1Deg = 0, a2Deg = 0, ccw = 0;
            while (fi < f.length && f[fi][0] !== '72' && f[fi][0] !== '97' && f[fi][0] !== '0') {
              if (f[fi][0] === '10') cx = +f[fi][1] * chosen[1];
              if (f[fi][0] === '20') cy = +f[fi][1] * chosen[1];
              if (f[fi][0] === '40') radius = +f[fi][1] * chosen[1];
              if (f[fi][0] === '50') a1Deg = +f[fi][1];
              if (f[fi][0] === '51') a2Deg = +f[fi][1];
              if (f[fi][0] === '73') ccw = +f[fi][1];
              fi++;
            }
            if (!allowCurved) {
              warnings.push('Skipped curved boundary: convert arcs to straight segments.');
            } else if (cx !== null && cy !== null && radius !== null && hPts.length > 0) {
              const prevPt = hPts[hPts.length - 1];
              const startAng = Math.atan2(prevPt[1] - cy, prevPt[0] - cx);
              let nextFi = fi;
              let nextX = null, nextY = null;
              while (nextFi < f.length && f[nextFi][0] !== '0') {
                if (f[nextFi][0] === '10' && nextX === null) nextX = +f[nextFi][1] * chosen[1];
                if (f[nextFi][0] === '20' && nextY === null) nextY = +f[nextFi][1] * chosen[1];
                if (nextX !== null && nextY !== null) break;
                nextFi++;
              }
              const endAng = (nextX !== null && nextY !== null)
                ? Math.atan2(nextY - cy, nextX - cx)
                : (a2Deg * Math.PI / 180);
              let dAng = endAng - startAng;
              if (!ccw && dAng > 0) dAng -= 2 * Math.PI;
              if (ccw && dAng < 0) dAng += 2 * Math.PI;
              const steps = Math.max(6, Math.min(64, Math.ceil(Math.abs(radius * dAng) / 1.0)));
              for (let s = 1; s < steps; s++) {
                const ang = startAng + (s / steps) * dAng;
                hPts.push([cx + radius * Math.cos(ang), cy + radius * Math.sin(ang)]);
              }
            }
          } else {
            while (fi < f.length && f[fi][0] !== '72' && f[fi][0] !== '97' && f[fi][0] !== '0') fi++;
          }
        }
        if (hPts.length >= 3 && hPts.every(p => p.every(Number.isFinite))) {
          const repeated = Math.hypot(hPts[0][0] - hPts.at(-1)[0], hPts[0][1] - hPts.at(-1)[1]) < 0.0001;
          if (repeated) hPts.pop();
          if (P.isSimple(hPts) && P.ringArea(hPts) >= 0.01) {
            const b = P.bbox(hPts);
            let perimeter = 0;
            for (let j = 0; j < hPts.length; j++) {
              perimeter += Math.hypot(hPts[(j + 1) % hPts.length][0] - hPts[j][0], hPts[(j + 1) % hPts.length][1] - hPts[j][1]);
            }
            const hatchRecord = {
              id: handle,
              handle,
              layer,
              type: isExclusion ? 'utility' : 'boundary',
              area: P.ringArea(hPts),
              perimeter: Math.round(perimeter * 100) / 100,
              dimensions: { width: Math.round((b.x1 - b.x0) * 100) / 100, depth: Math.round((b.y1 - b.y0) * 100) / 100 },
              worldPlot: hPts,
              offset: [b.x0, b.y0]
            };
            if (isExclusion) {
              exclusions.push(hatchRecord);
            }
          }
        }
      }
      continue;
    }

    if (!['LWPOLYLINE', 'POLYLINE'].includes(r.type)) continue;
    if (r.type === 'POLYLINE' && (+field(r, '70') & (16 | 64))) { warnings.push('Skipped a mesh polyline.'); continue; }
    const isClosed = (+field(r, '70') & 1) !== 0;
    const rawVerts = [];
    if (r.type === 'LWPOLYLINE') {
      let curX = null, curY = null, curBulge = 0;
      for (const [c, val] of r.fields) {
        if (c === '10') {
          if (curX !== null && curY !== null) {
            rawVerts.push({ x: curX, y: curY, bulge: curBulge });
            curBulge = 0;
          }
          curX = +val;
        } else if (c === '20') {
          curY = +val;
        } else if (c === '42') {
          curBulge = +val;
        }
      }
      if (curX !== null && curY !== null) rawVerts.push({ x: curX, y: curY, bulge: curBulge });
    } else if (r.type === 'POLYLINE') {
      const vertexRecords = [];
      while (records[i + 1]?.type === 'VERTEX') vertexRecords.push(records[++i]);
      for (const v of vertexRecords) {
        let vx = null, vy = null, vbulge = 0;
        for (const [c, val] of v.fields) {
          if (c === '10') vx = +val;
          if (c === '20') vy = +val;
          if (c === '42') vbulge = +val;
        }
        if (vx !== null && vy !== null) rawVerts.push({ x: vx, y: vy, bulge: vbulge });
      }
    }

    const hasBulges = rawVerts.some((v) => v.bulge !== 0);
    if (hasBulges && !allowCurved) {
      warnings.push('Skipped curved boundary: convert arcs to straight segments.');
      continue;
    }

    const pts = [];
    const nVerts = rawVerts.length;
    for (let vi = 0; vi < nVerts; vi++) {
      const v1 = rawVerts[vi];
      const v2 = rawVerts[(vi + 1) % nVerts];
      const p1 = [v1.x * chosen[1], v1.y * chosen[1]];
      pts.push(p1);
      const b = v1.bulge;
      if (allowCurved && b !== 0 && (vi + 1 < nVerts || isClosed)) {
        const p2 = [v2.x * chosen[1], v2.y * chosen[1]];
        const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
        const L = Math.hypot(dx, dy);
        if (L > 1e-4) {
          const cx = (p1[0] + p2[0]) / 2 - dy * (1 - b * b) / (4 * b);
          const cy = (p1[1] + p2[1]) / 2 + dx * (1 - b * b) / (4 * b);
          const R = Math.hypot(p1[0] - cx, p1[1] - cy);
          const theta = 4 * Math.atan(b);
          const alpha1 = Math.atan2(p1[1] - cy, p1[0] - cx);
          const steps = Math.max(3, Math.min(64, Math.ceil(Math.abs(R * theta) / 1.0)));
          for (let s = 1; s < steps; s++) {
            const t = s / steps;
            const ang = alpha1 + t * theta;
            pts.push([cx + R * Math.cos(ang), cy + R * Math.sin(ang)]);
          }
        }
      }
    }

    if (pts.length < 3 || pts.some((p) => !p.every(Number.isFinite))) continue;
    const repeated = Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < .00001;
    if (!isClosed && !repeated) {
      if (includeContext) {
        contextLines.push({ type: 'polyline', pts, layer: field(r, '8') || '0' });
      }
      continue;
    }
    if (repeated) pts.pop();
    if (!P.isSimple(pts) || P.ringArea(pts) < .01 || pts.some((p,i) => Math.hypot(p[0]-pts[(i+1)%pts.length][0],p[1]-pts[(i+1)%pts.length][1]) < .00001)) {
      warnings.push('Skipped invalid or self-intersecting boundary.');
      continue;
    }
    const layer = field(r, '8') || '0', b = P.bbox(pts);
    const handle = field(r, '5') || `cad_${candidates.length + 1}`;
    let perimeter = 0;
    for (let j = 0; j < pts.length; j++) {
      const pA = pts[j], pB = pts[(j + 1) % pts.length];
      perimeter += Math.hypot(pB[0] - pA[0], pB[1] - pA[1]);
    }
    const localPlot = P.ccw(pts.map((p) => [p[0] - b.x0, p[1] - b.y0]));
    const area = P.ringArea(pts);
    const simple = P.isSimple(pts);
    const issues = [];
    if (!simple) issues.push('Self-intersecting boundary');
    if (area < 1) issues.push('Area is too small (< 1 m²)');
    if (pts.length < 3) issues.push('Fewer than 3 vertices');

    const isExclusion = /UTIL|EASEMENT|CORRIDOR|EXCLUSION|RIGHTOFWAY|ROW|SETBACK/i.test(layer);
    if (isExclusion) {
      exclusions.push({
        id: handle,
        handle,
        layer,
        type: 'utility',
        area,
        perimeter: Math.round(perimeter * 100) / 100,
        dimensions: { width: Math.round((b.x1 - b.x0) * 100) / 100, depth: Math.round((b.y1 - b.y0) * 100) / 100 },
        worldPlot: pts,
        offset: [b.x0, b.y0]
      });
    } else {
      candidates.push({
        id: handle,
        handle,
        layer,
        area,
        perimeter: Math.round(perimeter * 100) / 100,
        dimensions: { width: Math.round((b.x1 - b.x0) * 100) / 100, depth: Math.round((b.y1 - b.y0) * 100) / 100 },
        plot: localPlot,
        worldPlot: pts,
        offset: [b.x0, b.y0],
        named: /PLOT|SITE|BOUND|PARCEL|MSCP|EH\./i.test(layer),
        validity: {
          valid: issues.length === 0,
          closed: true,
          simple,
          vertexCount: pts.length,
          issues
        }
      });
    }
  }

  for (const cand of candidates) {
    cand.exclusions = exclusions.filter((ex) => {
      try {
        const inter = P.intersect(
          [P.norm({ outer: P.ccw(cand.worldPlot), holes: [] })],
          [P.norm({ outer: P.ccw(ex.worldPlot), holes: [] })]
        );
        return inter && inter.length > 0 && P.regionArea(inter) > 0.1;
      } catch (e) {
        return false;
      }
    }).map((ex) => {
      const localRing = P.ccw(ex.worldPlot.map((p) => [p[0] - cand.offset[0], p[1] - cand.offset[1]]));
      return {
        ...ex,
        localPlot: localRing,
        plot: localRing
      };
    });
  }

  candidates.sort((a,b) => Number(b.named)-Number(a.named) || b.area-a.area || a.layer.localeCompare(b.layer));
  if (!candidates.length) throw new Error('No valid straight closed plot polyline found. ' + warnings.join(' '));
  return { candidates, exclusions, units: chosen[0], warnings, context: contextLines };
}
export function plotFromDXF(text, unitOverride = null) {
  const result = detectDXFPlots(text, unitOverride);
  return { ...result.candidates[0], units: result.units, warnings: result.warnings };
}

const EASEMENT_LAYER_RE = /easement|utility|reserve|hole|exclusion|substation|tree|corridor|row|dewa|sewa|addc|etisalat/i;

/**
 * List closed inner polylines inside `result.candidates[candIdx]` as opt-in plot hole candidates.
 * Includes both detected exclusion-layer polylines inside the boundary and any other closed inner polylines.
 * Each item carries `{ ring (CW), area, layer, isEasement }`; callers keep them UNCHECKED by default so
 * neighbouring parcels or building footprints in a masterplan DXF are never silently cut out.
 */
export function detectCadInnerHoles(result, candIdx = 0) {
  const chosen = result?.candidates?.[candIdx];
  if (!chosen?.plot?.length) return [];
  const outerReg = [{ outer: P.ccw(chosen.plot), holes: [] }];
  const [ox, oy] = chosen.offset || [0, 0];
  const found = [];
  const addIfInside = (ring, layer, forceEasement = false) => {
    if (!Array.isArray(ring) || ring.length < 3) return;
    const area = P.ringArea(ring);
    if (area < 1 || area >= chosen.area * 0.99) return;
    const inside = P.regionArea(P.difference([{ outer: P.ccw(ring), holes: [] }], outerReg)) < 0.05;
    if (!inside) return;
    const cw = P.cw(ring);
    const c = P.regionCentroid([{ outer: P.ccw(ring), holes: [] }]);
    // Avoid duplicates if the same polygon appeared in both exclusions and candidates
    if (found.some((f) => Math.abs(f.area - area) < 0.2 && Math.hypot(f.centroid[0] - c[0], f.centroid[1] - c[1]) < 0.2)) return;
    found.push({
      ring: cw,
      area: Math.round(area * 100) / 100,
      layer: layer || '0',
      isEasement: forceEasement || EASEMENT_LAYER_RE.test(layer || ''),
      centroid: c,
    });
  };
  for (const ex of chosen.exclusions || []) {
    addIfInside(ex.localPlot || ex.plot, ex.layer || 'EXCLUSION', true);
  }
  for (const [k, other] of (result.candidates || []).entries()) {
    if (k === candIdx || !other?.plot?.length || !other.offset) continue;
    const shifted = other.plot.map(([x, y]) => [x + other.offset[0] - ox, y + other.offset[1] - oy]);
    addIfInside(shifted, other.layer || '0', false);
  }
  found.sort((a, b) => Number(b.isEasement) - Number(a.isEasement) || b.area - a.area);
  return found.map(({ ring, area, layer, isEasement }) => ({ ring, area, layer, isEasement }));
}
