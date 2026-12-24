// T-032 Part A: Native Revit handoff JSON export (revit-handoff.json).
// Exports levels, structural grids, floor outlines, exterior wall centrelines, cores, units & rooms,
// and facade openings/fins (from T-031 when present) in local metres with explicit coordinate transform.
import * as P from './poly.js';
import { floorBase, bodyHeight, storeyHeight, detailsOf, buildingParts, floorUse, floorLayout, roofFaces, shapeRoofLights } from './parametric.js';
import { roofShape, roofFootprint, ROOF_DEFAULTS } from './roof-shapes.js';
import { SYSTEMS, hasFacadeSystem } from './facade-system.js';
import { buildingGrid } from './structure.js';
import { roomsForUnit } from './apartment-rooms.js';
import { unitLabel } from './layout.js';
import { orientationFromNormal } from './facade-study.js';

export const REVIT_HANDOFF_SCHEMA = 'rea-spacio-revit-handoff/1.0';
export const DEFAULT_ASSUMED_WALL_THICKNESS_M = 0.30;

const r3 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
const r2 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
const pt2 = ([x, y]) => [r3(x), r3(y)];
const ring2 = (r) => (r || []).map(pt2);
const shapes2 = (R) => (R || []).map((s) => ({
  outer: ring2(s.outer),
  holes: (s.holes || []).map(ring2),
  area_m2: r2(P.shapeArea(s)),
}));

function gridAlpha(i) {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  return i < letters.length ? letters[i] : `G${i + 1}`;
}

function unitNia(u) {
  return u.areas && Number.isFinite(u.areas.internal) ? u.areas.internal : (Number(u.area) || 0);
}

function extractWallCentrelines(shapes, heightM, thicknessM, thicknessAssumed) {
  const walls = [];
  let idx = 0;
  for (const s of shapes || []) {
    for (const [isHole, ringRaw] of [[false, P.ccw(s.outer)], ...(s.holes || []).map((h) => [true, P.cw(h)])]) {
      for (let i = 0; i < ringRaw.length; i++) {
        const a = ringRaw[i], b = ringRaw[(i + 1) % ringRaw.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 0.05) continue;
        // Outward normal for CCW outer ring (and inward-to-courtyard normal for CW hole)
        const nx = (b[1] - a[1]) / len, ny = -(b[0] - a[0]) / len;
        // Centreline is inset half wall thickness into the building solid
        const inset = thicknessM / 2;
        const p0 = [a[0] - nx * inset, a[1] - ny * inset];
        const p1 = [b[0] - nx * inset, b[1] - ny * inset];
        walls.push({
          id: `W${++idx}`,
          start: pt2(p0),
          end: pt2(p1),
          outer_start: pt2(a),
          outer_end: pt2(b),
          length_m: r3(len),
          height_m: r3(heightM),
          thickness_m: r3(thicknessM),
          thickness_assumed: thicknessAssumed,
          courtyard: isHole,
          orientation: orientationFromNormal(nx, ny),
        });
      }
    }
  }
  return walls;
}

const pt3 = ([x, y, z]) => [r3(x), r3(y), r3(z)];
/** The shaped roof of a building (optional in the file; add-ins that do not know it ignore it). */
function roofForHandoff(m) {
  const q = roofShape(m); if (!q) return null;
  const top = m.base + bodyHeight(m), foot = roofFootprint(m), faces = roofFaces(m);
  return {
    kind: m.roof.kind,
    slope_deg: r2(m.roof.angle ?? ROOF_DEFAULTS.angle),
    colour: m.roof.color || ROOF_DEFAULTS.color,
    eaves_m: r3(m.roof.eaves || 0),
    top_of_walls_m: r3(top),
    eaves_elevation_m: r3(top + foot.low),
    footprint: foot.loops.map((l) => ({ outer: ring2(l.outer), outer_slopes: l.outer_slopes, holes: l.holes.map(ring2), hole_slopes: l.hole_slopes })),
    faces: faces.map((pts, i) => ({ points: pts.map(pt3), wall: !!q.faces[i].wall })),
    skylights: shapeRoofLights(m).map((l) => ({ points: l.glass.map(pt3), width_m: r3(l.width), length_m: r3(l.length) })),
  };
}

function resolveRoomsForHandoff(u, L) {
  if (Array.isArray(u.rooms) && u.rooms.length) {
    return u.rooms.map((rm, idx) => ({
      id: `R${idx + 1}`,
      kind: rm.kind || 'room',
      name: rm.label || rm.name || rm.kind || `Room ${idx + 1}`,
      area_m2: r2(Number.isFinite(rm.area) ? rm.area : P.regionArea(rm.shape || [])),
      outline: shapes2(rm.shape || []),
    }));
  }
  if (!u.shape?.length) return [];
  try {
    const access = { corridor: L.corridor || [], cores: L.cores || [] };
    const others = (L.units || []).filter((v) => v !== u).flatMap((v) => v.shape || []);
    const res = roomsForUnit(u, access, others);
    if (res?.rooms?.length) {
      return res.rooms.map((rm, idx) => ({
        id: `R${idx + 1}`,
        kind: rm.kind || 'room',
        name: rm.label || rm.kind || `Room ${idx + 1}`,
        area_m2: r2(Number.isFinite(rm.area) ? rm.area : P.regionArea(rm.shape || [])),
        outline: shapes2(rm.shape || []),
      }));
    }
  } catch {
    // Fall through to single unit-level room
  }
  return [{
    id: 'R1',
    kind: 'unit_space',
    name: unitLabel(u.type),
    area_m2: r2(unitNia(u)),
    outline: shapes2(u.shape || []),
  }];
}

/**
 * Build a versioned `revit-handoff.json` document from a REA Spacio project and computed design `D`.
 * @param {object} project
 * @param {object} D - computeDesign() result
 * @param {{ altName?: string, wallThickness?: number, trueNorthDeg?: number, generatedAt?: string }} [opts]
 */
export function buildRevitHandoff(project, D, opts = {}) {
  const origin = project?.site?.origin || null;
  const userWallT = Number(opts.wallThickness ?? project?.revitHandoff?.wall_thickness_m);
  const hasUserWallT = Number.isFinite(userWallT) && userWallT > 0.05 && userWallT <= 1.5;
  const assumedWallT = hasUserWallT ? userWallT : DEFAULT_ASSUMED_WALL_THICKNESS_M;
  const trueNorthDeg = Number.isFinite(Number(opts.trueNorthDeg ?? project?.site?.true_north_deg))
    ? Number(opts.trueNorthDeg ?? project?.site?.true_north_deg)
    : 0;

  // Global sorted unique levels across all buildings (matching parametric.js floorBase)
  const elevSet = new Set();
  for (const x of D?.masses || []) {
    for (let k = 0; k < x.m.floors; k++) {
      elevSet.add(r3(floorBase(x.m, k)));
    }
    elevSet.add(r3(x.m.base + bodyHeight(x.m)));
  }
  const sortedElevs = [...elevSet].sort((a, b) => a - b);
  const levels = sortedElevs.map((elev, i) => ({
    id: `LVL-${String(i).padStart(2, '0')}`,
    name: i === sortedElevs.length - 1 ? 'Roof' : `Level ${i}`,
    elevation_m: elev,
  }));

  const buildings = (D?.masses || []).map((x, massIdx) => {
    const m = x.m;
    const tag = `B${massIdx + 1}`;
    const hasExplicitWall = !hasUserWallT && Boolean(m.details && Number.isFinite(Number(m.details.wall)) && Number(m.details.wall) > 0);
    const wallT = hasExplicitWall ? Number(m.details.wall) : assumedWallT;
    const wallAssumed = !hasExplicitWall;

    // Grids from structure.js
    const sg = m.use !== 'parking' ? buildingGrid(x, project) : null;
    const grids = sg ? {
      max_span_m: r2(sg.maxSpan),
      x_lines: sg.grid.xs.map((gx, i) => {
        const g = sg.grid;
        const toW = (lx, ly) => P.rot([g.frame.c[0] + lx, g.frame.c[1] + ly], g.frame.c, g.frame.angle);
        return { name: `${tag}-${gridAlpha(i)}`, start: pt2(toW(gx, -g.frame.d / 2)), end: pt2(toW(gx, g.frame.d / 2)) };
      }),
      y_lines: sg.grid.ys.map((gy, j) => {
        const g = sg.grid;
        const toW = (lx, ly) => P.rot([g.frame.c[0] + lx, g.frame.c[1] + ly], g.frame.c, g.frame.angle);
        return { name: `${tag}-${j + 1}`, start: pt2(toW(-g.frame.w / 2, gy)), end: pt2(toW(g.frame.w / 2, gy)) };
      }),
      columns: sg.grid.columns.map(pt2),
    } : { max_span_m: null, x_lines: [], y_lines: [], columns: [] };

    // Facade openings & shading fins (including T-031 per-orientation openings/fins when present)
    const parts = buildingParts(m, project);

    const floorLevels = [];
    for (let k = 0; k < m.floors; k++) {
      const elev = r3(floorBase(m, k));
      const fh = r3(storeyHeight(m, k));
      const use = floorUse(m, k);
      const L = floorLayout(x, k);
      const lvlRec = levels.find((l) => Math.abs(l.elevation_m - elev) < 0.002);

      const units = (use === 'residential' || L.planUnits ? (L.planUnits || L.units || []) : []).map((u, uIdx) => {
        const uId = `${tag}-L${String(k).padStart(2, '0')}-U${String(uIdx + 1).padStart(3, '0')}`;
        const nia = r2(unitNia(u));
        const rooms = resolveRoomsForHandoff(u, L);
        return {
          unit_id: uId,
          type: u.type,
          type_label: unitLabel(u.type),
          nia_m2: nia,
          outline: shapes2(u.shape || []),
          rooms,
        };
      });

      const openings = [
        ...(parts.windows || []).filter((w) => w.floor === k).map((w, wi) => ({
          id: `${tag}-L${k}-WIN-${wi + 1}`,
          kind: 'window',
          orientation: w.ori || orientationFromNormal(Math.sin(w.angle), -Math.cos(w.angle)),
          center_m: [r3(w.x), r3(w.y), r3(w.z)],
          width_m: r3(w.w),
          height_m: r3(w.h),
          sill_m: r3(w.z - w.h / 2 - elev),
          angle_rad: r3(w.angle),
        })),
        ...(parts.doors || []).filter((d) => d.floor === k).map((d, di) => ({
          id: `${tag}-L${k}-DR-${di + 1}`,
          kind: 'door',
          orientation: d.ori || orientationFromNormal(Math.sin(d.angle), -Math.cos(d.angle)),
          center_m: [r3(d.x), r3(d.y), r3(d.z)],
          width_m: r3(d.w),
          height_m: r3(d.h),
          sill_m: r3(d.z - d.h / 2 - elev),
          angle_rad: r3(d.angle),
        })),
        ...(parts.fins || []).filter((fn) => fn.floor === k).map((fn, fi) => ({
          id: `${tag}-L${k}-FIN-${fi + 1}`,
          kind: 'shading_fin',
          fin_type: fn.kind || 'horizontal',
          orientation: fn.ori || orientationFromNormal(Math.sin(fn.angle), -Math.cos(fn.angle)),
          center_m: [r3(fn.x), r3(fn.y), r3(fn.z)],
          width_m: r3(fn.w),
          depth_m: r3(fn.d),
          height_m: r3(fn.h),
          angle_rad: r3(fn.angle),
        })),
      ];

      floorLevels.push({
        level_index: k,
        level_id: lvlRec?.id || `LVL-${String(k).padStart(2, '0')}`,
        level_name: lvlRec?.name || `Level ${k}`,
        elevation_m: elev,
        storey_height_m: fh,
        use,
        floor_outlines: shapes2(m.shapes || []),
        exterior_walls: extractWallCentrelines(m.shapes || [], fh, wallT, wallAssumed),
        cores: shapes2(L.cores || []),
        corridors: shapes2(L.corridor || []),
        units,
        openings,
      });
    }

    return {
      id: m.id || tag,
      tag,
      name: m.name || `Building ${massIdx + 1}`,
      use: m.use,
      floors: m.floors,
      base_m: r3(m.base || 0),
      top_m: r3((m.base || 0) + bodyHeight(m)),
      wall_thickness_m: r3(wallT),
      wall_thickness_assumed: wallAssumed,
      grids,
      levels: floorLevels,
      ...(roofShape(m) ? { roof: roofForHandoff(m) } : {}),
      ...(hasFacadeSystem(m) ? { facade_system: { key: m.facade.spec.system, name: SYSTEMS[m.facade.spec.system].label } } : {}),
    };
  });

  return {
    schema: REVIT_HANDOFF_SCHEMA,
    units: 'metres',
    generated_at: opts.generatedAt || new Date().toISOString(),
    project: {
      name: project?.name || 'Untitled project',
      alternative_name: opts.altName || '',
      address: project?.site?.address || '',
      base_point: {
        x_m: 0,
        y_m: 0,
        z_m: r3(D?.platform || 0),
        lat: origin && Number.isFinite(origin.lat) ? origin.lat : null,
        lon: origin && Number.isFinite(origin.lon) ? origin.lon : null,
      },
      true_north_deg: r2(trueNorthDeg),
      coordinate_system: {
        kind: 'local_metres',
        axes: { x: 'East (+m)', y: 'North (+m)', z: 'Up (+m)' },
        transform_note: origin && Number.isFinite(origin.lat)
          ? `Local (0, 0) corresponds to WGS84 (${origin.lat}, ${origin.lon}), rotated ${r2(trueNorthDeg)}° clockwise from True North.`
          : 'Local project metres only; no map origin WGS84 coordinate is set on this project.',
      },
      plot_outline: shapes2(D?.plot || []),
    },
    assumptions: {
      default_exterior_wall_thickness_m: r3(assumedWallT),
      note: 'Concept-stage geometry for native Revit element creation (Levels, Grids, Walls, Floors, Rooms). Structural sizing and wall build-ups are user assumptions.',
    },
    levels,
    buildings,
  };
}
