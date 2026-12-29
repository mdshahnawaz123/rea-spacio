// Concept Residential Apartment Floor Plan Generator & Viewer for REA Spacio
// Generates schematic floor plans fitted to actual building geometry and storeys,
// validates circulation and daylight access, reconciles apartment counts with 3D massing,
// and renders interactive vector drawings with truthful architectural disclaimers.

import * as P from './poly.js';
import { H, N } from './util.js';

export class FloorPlanGenerator {
  /**
   * Generates floor plan layout specification fitted to an actual building massing block.
   * @param {Object} block - Massing block with dimensions, footprint, and storeys
   */
  static generateLayout(block = {}) {
    let width = Number(block.width);
    let depth = Number(block.depth);

    // If footprint polygon provided, compute true area and oriented bounding box (OBB)
    const outer = block.shapes?.[0]?.outer || block.shapes?.[0] || block.footprint || block.outer;
    let actualArea = 0;
    let bestFrame = null;
    let minAreaExact = NaN;
    if (outer && outer.length >= 3) {
      actualArea = P.ringArea(outer);
      let minArea = Infinity;
      let bestW = width, bestD = depth;
      for (let i = 0; i < outer.length; i++) {
        const p1 = outer[i], p2 = outer[(i + 1) % outer.length];
        const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
        const len = Math.hypot(dx, dy);
        if (len < 1e-4) continue;
        let ux = dx / len, uy = dy / len;
        let vx = -uy, vy = ux;
        let minU = Infinity, maxU = -Infinity;
        let minV = Infinity, maxV = -Infinity;
        for (const pt of outer) {
          const u = pt[0] * ux + pt[1] * uy;
          const v = pt[0] * vx + pt[1] * vy;
          if (u < minU) minU = u;
          if (u > maxU) maxU = u;
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
        let w = maxU - minU, d = maxV - minV;
        let ox = minU * ux + minV * vx;
        let oy = minU * uy + minV * vy;
        if (w < d) {
          const tmpU = [ux, uy];
          ux = vx; uy = vy;
          vx = -tmpU[0]; vy = -tmpU[1];
          const tmp = w; w = d; d = tmp;
          minU = Infinity; minV = Infinity;
          for (const pt of outer) {
            const u = pt[0] * ux + pt[1] * uy;
            const v = pt[0] * vx + pt[1] * vy;
            if (u < minU) minU = u;
            if (v < minV) minV = v;
          }
          ox = minU * ux + minV * vx;
          oy = minU * uy + minV * vy;
        }
        const a = w * d;
        // ties (a rectangle has two equal frames): keep the first edge in ring order, so turning or moving the
        // building turns / moves its plan with it instead of flipping it on rounding noise
        if (a < minArea - 1e-7 * Math.max(1, a)) {
          minArea = a;
          bestW = w; bestD = d;
          bestFrame = { w: Math.round(w * 10) / 10, d: Math.round(d * 10) / 10, ux, uy, vx, vy, ox, oy };
        }
      }
      minAreaExact = minArea;
      width = Math.round(bestW * 10) / 10;
      depth = Math.round(bestD * 10) / 10;
    } else {
      actualArea = (Number.isFinite(width) && Number.isFinite(depth)) ? width * depth : 810.0;
    }

    if (!Number.isFinite(width) || width <= 0) width = 30.0;
    if (!Number.isFinite(depth) || depth <= 0) depth = 27.0;
    const floors = Number.isFinite(Number(block.floors)) ? Math.max(1, Math.round(Number(block.floors))) : 4;
    const buildingName = block.name || 'Residential Block';

    // Verify footprint geometry: holes and non-convex / L-shaped geometries require multi-wing articulated layouts
    // Verify footprint geometry: holes, notches, and non-convex / L-shaped geometries require multi-wing articulated layouts
    // compare with the unrounded envelope: width/depth above are rounded to 0.1 m, which alone can
    // make a true rectangle look "notched" by a few m²
    const obbArea = bestFrame && Number.isFinite(minAreaExact) ? minAreaExact : width * depth;
    const rectangularity = obbArea > 0 ? (actualArea / obbArea) : 0;
    const hasHoles = (block.shapes?.[0]?.holes?.length > 0) || (block.holes?.length > 0);
    const multiShapes = (block.shapes && block.shapes.length > 1);
    const isNotched = Math.abs(actualArea - obbArea) > Math.max(2.0, 0.005 * obbArea);
    if (hasHoles || multiShapes || isNotched || rectangularity < 0.98) {
      return {
        supported: false,
        buildingName,
        dimensions: { width, depth, grossArea: Math.round(actualArea * 10) / 10, actualArea: Math.round(actualArea * 10) / 10 },
        floors,
        reason: `Non-rectangular / articulated footprint (${Math.round(actualArea)} m2 vs ${Math.round(obbArea)} m2 envelope) with cutouts, notches or internal courtyards requires multi-wing core layout; single-spine rectangular generator is not supported.`
      };
    }

    // Check geometrical feasibility for multi-unit apartment layout
    const minW = 14.0, minD = 10.0;
    if (width < minW || depth < minD) {
      return {
        supported: false,
        buildingName,
        dimensions: { width, depth, grossArea: Math.round(actualArea * 10) / 10, actualArea: Math.round(actualArea * 10) / 10 },
        floors,
        reason: `Building footprint (${width}m × ${depth}m) is too narrow (< ${minW}m × ${minD}m) for standard multi-unit double-loaded or point-block apartment layout with vertical cores.`
      };
    }

    const corridorWidth = Math.max(1.8, Math.min(2.4, Math.round(depth * 0.08 * 10) / 10));
    const stairW = Math.max(3.8, Math.min(5.0, Math.round(width * 0.16 * 10) / 10));
    const stairH = Math.max(7.0, Math.min(10.0, Math.round(depth * 0.36 * 10) / 10));
    const stairY = Math.round(((depth - stairH) / 2) * 10) / 10;

    const cY0 = Math.round(((depth - corridorWidth) / 2) * 10) / 10;
    const cY1 = cY0 + corridorWidth;

    // Circulation & Core components:
    // Central corridor runs along [cY0, cY1] connecting directly to Stair A (x=0) and Stair B (x=width-stairW).
    // To ensure 100% through-circulation, lifts & MEP shafts are placed ALONGSIDE the corridor (y = cY1),
    // opening onto the corridor without blocking egress between stairs.
    const liftY = cY1;
    const core = {
      stairA: { name: 'Escape Stair A', x: 0, y: stairY, w: stairW, h: stairH, area: stairW * stairH },
      stairB: { name: 'Escape Stair B', x: width - stairW, y: stairY, w: stairW, h: stairH, area: stairW * stairH },
      lift1: { name: 'Passenger Lift 1', x: width / 2 - 2.6, y: liftY, w: 2.2, h: 2.4, area: 5.28 },
      lift2: { name: 'Passenger Lift 2', x: width / 2 + 0.4, y: liftY, w: 2.2, h: 2.4, area: 5.28 },
      risers: { name: 'MEP Shafts', x: width / 2 + 2.8, y: liftY, w: 1.2, h: 2.4, area: 2.88 },
      corridorWidth,
      corridorClearance: corridorWidth,
      corridorObstructed: false
    };

    // Calculate yield per floor based on usable footprint
    const grossFloorArea = actualArea > 0 ? actualArea : width * depth;
    const coreArea = 2 * (stairW * stairH) + 16 + (width * corridorWidth);

    let homesTypical = 4;
    if (width >= 60) homesTypical = 6;
    else if (width < 22 || depth < 18) homesTypical = 2;

    const homesGround = Math.max(1, homesTypical - 1); // Ground floor trades 1 home for entrance foyer / lobby
    const totalHomesPerBuilding = homesGround + (floors - 1) * homesTypical;

    // Measured travel distance from furthest unit entry along clear central corridor spine to nearest stair door
    const measuredTravelDist = Math.max(1, Math.round(((width / 2) - stairW) * 10) / 10);

    // Room definitions scaled to unit dimensions
    const quadW = width / 2;
    const quadH = (depth - corridorWidth) / 2;
    const aptW = homesTypical === 2 ? width : (homesTypical === 6 ? width / 3 : width / 2);
    // the 2/4/6-home template only makes sense up to a point: beyond it every home would be a 250 m²+ slab
    // 14 m+ deep. Say so, and let the general layout engine plan the plate instead.
    const MAX_HOME = 320, MAX_DEPTH = 14;
    if (aptW * quadH > MAX_HOME || quadH > MAX_DEPTH) {
      return {
        supported: false, buildingName,
        dimensions: { width, depth, grossArea: Math.round(actualArea * 10) / 10, actualArea: Math.round(actualArea * 10) / 10 }, floors,
        reason: `Footprint ${width} m × ${depth} m would give ${homesTypical} homes of about ${Math.round(aptW * quadH)} m² and ${quadH.toFixed(1)} m deep with the schematic 2/4/6-home plan (limits ${MAX_HOME} m², ${MAX_DEPTH} m). The general layout engine plans this plate instead.`
      };
    }
    const sX = aptW / quadW;
    const balconyH = Math.min(2.0, Math.round(quadH * 0.18 * 10) / 10);
    const livingH = Math.round((quadH * 0.55 - balconyH) * 10) / 10;
    const baseRooms = [
      { id: 'master', name: 'Master Bedroom', x: 0, y: 0, w: quadW * 0.35, h: quadH * 0.45, area: Math.round(quadW * 0.35 * quadH * 0.45 * 10) / 10, fenestration: true, fill: '#e3ebdc' },
      { id: 'bed2', name: 'Bedroom 2', x: 0, y: quadH * 0.45, w: quadW * 0.35, h: quadH * 0.45, area: Math.round(quadW * 0.35 * quadH * 0.45 * 10) / 10, fenestration: true, fill: '#e3ebdc' },
      { id: 'bed3', name: 'Bedroom 3', x: quadW * 0.35, y: 0, w: quadW * 0.25, h: quadH * 0.45, area: Math.round(quadW * 0.25 * quadH * 0.45 * 10) / 10, fenestration: true, fill: '#e3ebdc' },
      { id: 'balcony', name: 'Private Balcony', x: quadW * 0.60, y: 0, w: quadW * 0.40, h: balconyH, area: Math.round(quadW * 0.40 * balconyH * 10) / 10, fenestration: true, fill: '#dce8d2' },
      { id: 'living', name: 'Living / Dining', x: quadW * 0.60, y: balconyH, w: quadW * 0.40, h: livingH, area: Math.round(quadW * 0.40 * livingH * 10) / 10, fenestration: true, fill: '#f0dfc7' },
      { id: 'kitchen', name: 'Kitchen', x: quadW * 0.60, y: quadH * 0.55, w: quadW * 0.25, h: quadH * 0.35, area: Math.round(quadW * 0.25 * quadH * 0.35 * 10) / 10, fenestration: false, fill: '#e4e7df' },
      { id: 'bath1', name: 'Ensuite Bath', x: quadW * 0.35, y: quadH * 0.45, w: quadW * 0.15, h: quadH * 0.25, area: Math.round(quadW * 0.15 * quadH * 0.25 * 10) / 10, fenestration: false, fill: '#d8e9ec' },
      { id: 'bath2', name: 'Family Bath', x: quadW * 0.35, y: quadH * 0.70, w: quadW * 0.15, h: quadH * 0.25, area: Math.round(quadW * 0.15 * quadH * 0.25 * 10) / 10, fenestration: false, fill: '#d8e9ec' }
    ];

    // (unit areas are not estimated here: they are measured on the spatial model, see MEASUREMENT / spatialModel)
    void sX;

    const connectivity = {
      allHabitableRoomsHaveLight: true,
      daylightStatus: 'unverified_estimate',
      dualEscapeStairs: Boolean(core.stairA && core.stairB),
      corridorWidthMet: corridorWidth >= 1.8,
      corridorClearance: corridorWidth,
      maxTravelDistanceM: measuredTravelDist,
      travelDistanceStatus: 'schematic_travel_measured',
      status: 'schematic_feasibility',
      notes: [
        'All primary habitable rooms oriented to outer perimeter for schematic natural light (formal daylight factor simulation required)',
        'Direct corridor access to two independent fire escape stair enclosures (Stair A and Stair B)',
        `Corridor width of ${corridorWidth.toFixed(1)} m provides clear, unobstructed egress circulation (lifts/shafts positioned alongside corridor)`,
        `Measured escape travel distance along central spine: ~${measuredTravelDist.toFixed(1)} m (preliminary schematic estimate; requires statutory Civil Defense authority certification)`
      ]
    };

    const frame = bestFrame || { w: width, d: depth, ux: 1, uy: 0, vx: 0, vy: 1, ox: 0, oy: 0 };
    return {
      supported: true,
      buildingName,
      frame,
      dimensions: { width, depth, grossArea: Math.round(grossFloorArea * 10) / 10, actualArea: Math.round(actualArea * 10) / 10 },
      floors,
      baseRooms,
      core,
      source: { id: block.id, name: block.name, shapes: block.shapes, typology: block.typology },
      quadW,
      quadH,
      reconciliation: {
        homesGround,
        homesTypical,
        floorsCount: floors,
        homesPerBuilding: totalHomesPerBuilding,
        formula: `${homesGround} (ground floor) + (${floors - 1} upper floors × ${homesTypical} homes) = ${totalHomesPerBuilding} homes in this block`
      },
      connectivity
    };
  }

  /**
   * MEASUREMENT RULES used for every schematic apartment (viewer, main figures, schedules, drawings, IFC):
   *  - Gross (unit envelope): the unit polygon, bounded by the external face of the facade, the centre line of
   *    party walls and the face of the corridor / core.                                     -> unit.area
   *  - Walls: 300 mm external wall inside the envelope along the facade, 100 mm (half of a 200 mm wall) along
   *    party, corridor and core sides. The balcony recess is not wall.
   *  - Balcony: recessed private balcony at the facade, open to the air (not internal area).
   *  - Internal: gross - walls - balcony (enclosed floor inside the walls, including internal partitions).
   *    This is what the main figures call NIA.
   *  - Partitions: 100 mm internal partitions (50 mm off each room).
   *  - Rooms: room floor areas inside the internal area; anything the room template cannot use is reported as
   *    unallocated.    Net = rooms + unallocated = internal - partitions.
   *  Reconciliation: gross = walls + balcony + partitions + rooms + unallocated.
   */
  static get MEASUREMENT() {
    return { externalWall: 0.3, partyWall: 0.2, partition: 0.1,
      text: 'Gross = envelope to facade face / party-wall centre / corridor & core face. Walls: 300 mm facade, 100 mm (half 200 mm) to party, corridor and core. Internal = gross − walls − balcony (main-figure NIA). Net = rooms + unallocated = internal − 100 mm partitions.' };
  }

  /**
   * The one authoritative floor model of a schematic building, in the building's own (local) axes:
   * envelope, cores, corridor, lobby, units with balcony, wall allowance, rooms and areas. Main figures,
   * schedules, IFC (via generateSpatialFloor, mapped to world coordinates) and the viewer all use it.
   */
  static spatialModel(block = {}, floor = 0, typology = 'mixed', layout = null) {
    layout = layout || this.generateLayout(block);
    if (!layout || !layout.supported) return { supported: false, reason: layout?.reason || 'Unsupported footprint for multi-unit layout', layout };
    const F = layout.frame;
    const toWorld = ([s, t]) => [F.ox + s * F.ux + t * F.vx, F.oy + s * F.uy + t * F.vy];
    const toLocal = ([x, y]) => { const dx = x - F.ox, dy = y - F.oy; return [dx * F.ux + dy * F.uy, dx * F.vx + dy * F.vy]; };
    const worldShapes = block.shapes?.length ? block.shapes.map((s) => ({ outer: s.outer || s, holes: s.holes || [] }))
      : [{ outer: [[0, 0], [layout.dimensions.width, 0], [layout.dimensions.width, layout.dimensions.depth], [0, layout.dimensions.depth]], holes: [] }];
    const foot = worldShapes.map((s) => ({ outer: P.ccw(s.outer.map(toLocal)), holes: (s.holes || []).map((h) => h.map(toLocal)) }));
    // exact local extents (the layout's width/depth are rounded to 0.1 m)
    const lp = P.regionPts(foot), s0 = Math.min(...lp.map((q) => q[0])), t0 = Math.min(...lp.map((q) => q[1]));
    const W = Math.max(...lp.map((q) => q[0])) - s0, D = Math.max(...lp.map((q) => q[1])) - t0;
    const rect = (x, y, w, h) => [{ outer: [[s0 + x, t0 + y], [s0 + x + w, t0 + y], [s0 + x + w, t0 + y + h], [s0 + x, t0 + y + h]], holes: [] }];
    const c = layout.core, cw = c.corridorWidth;
    const stairY = (D - c.stairA.h) / 2, cY0 = (D - cw) / 2, cY1 = cY0 + cw;
    const coreParts = [
      { name: 'Escape stair A', r: rect(0, stairY, c.stairA.w, c.stairA.h) },
      { name: 'Escape stair B', r: rect(W - c.stairB.w, stairY, c.stairB.w, c.stairB.h) },
      { name: 'Lift 1', r: rect(W / 2 - 2.6, cY1, c.lift1.w, c.lift1.h) },
      { name: 'Lift 2', r: rect(W / 2 + 0.4, cY1, c.lift2.w, c.lift2.h) },
      { name: 'MEP shafts', r: rect(W / 2 + 2.8, cY1, c.risers.w, c.risers.h) }
    ].map((q) => ({ name: q.name, shape: P.intersect(q.r, foot) }));
    const cores = P.unionAll(coreParts.map((q) => q.shape));
    const corridor = P.intersect(P.difference(rect(0, cY0, W, cw), cores), foot);
    const homesTypical = layout.reconciliation?.homesTypical || 4;
    const isGround = floor === 0;
    const boxes = [];
    const cols = homesTypical === 2 ? 1 : homesTypical === 6 ? 3 : 2, uW = W / cols;
    for (let r = 0; r < 2; r++) for (let k = 0; k < cols; k++) {
      boxes.push({ num: r * cols + k + 1, x0: k * uW, y0: r ? cY1 : 0, w: uW, h: r ? D - cY1 : cY0,
        flipX: cols > 1 && k === cols - 1, flipY: r === 1 });
    }
    const typesByTypology = { family3: ['b3', 'b3', 'b3', 'b2'], mixed: ['b2', 'b3', 'b2', 'b3'], compact: ['b1', 'b2', 'b1', 'b2'] };
    const typeSeq = typesByTypology[typology] || typesByTypology.mixed;
    const M = this.MEASUREMENT;
    const facadeBand = P.difference(foot, P.offset(foot, -M.externalWall));
    const quadW = layout.quadW, quadH = layout.quadH;
    const units = [];
    let lobby = [], unitIdx = 0;
    for (const b of boxes) {
      const env = P.intersect(P.difference(P.difference(rect(b.x0, b.y0, b.w, b.h), cores), corridor), foot);
      if (isGround && b.num === 1) { lobby = env; continue; }
      const gross = P.regionArea(env);
      if (gross < 1) continue;
      // room template (proportions of a 1/4 floor) mapped onto this unit's box, mirrored towards its facade
      const sX = b.w / quadW, sY = b.h / quadH;
      const place = (r) => {
        const rw = r.w * sX, rh = r.h * sY;
        const rx = b.x0 + (b.flipX ? b.w - r.x * sX - rw : r.x * sX), ry = b.y0 + (b.flipY ? b.h - r.y * sY - rh : r.y * sY);
        return rect(rx, ry, rw, rh);
      };
      const balcony = P.intersect(place(layout.baseRooms.find((r) => r.id === 'balcony')), env);
      const walls = P.difference(P.union(P.difference(env, P.offset(env, -M.partyWall / 2)), P.intersect(env, facadeBand)), balcony);
      const internal = P.difference(P.difference(env, walls), balcony);
      const raw = layout.baseRooms.filter((r) => r.id !== 'balcony').map((r) => ({ id: r.id, name: r.name, fill: r.fill, raw: P.intersect(place(r), internal) }));
      const allocated = P.unionAll(raw.map((r) => r.raw));
      const unallocated = P.difference(internal, allocated);
      const rooms = raw.map((r) => { const shape = P.intersect(P.offset(r.raw, -M.partition / 2), r.raw); return { id: r.id, name: r.name, fill: r.fill, shape, area: P.regionArea(shape) }; }).filter((r) => r.area > 0.05);
      const partitions = P.difference(allocated, P.unionAll(rooms.map((r) => r.shape)));
      const A = (R) => P.regionArea(R);
      const roomsArea = rooms.reduce((t, r) => t + r.area, 0);
      const areas = { gross, walls: A(walls), balcony: A(balcony), internal: A(internal), partitions: A(partitions), rooms: roomsArea, unallocated: A(unallocated) };
      areas.net = areas.rooms + areas.unallocated;
      areas.residual = areas.gross - (areas.walls + areas.balcony + areas.partitions + areas.rooms + areas.unallocated);
      const type = isGround ? (unitIdx === 0 ? 'b2' : unitIdx === 1 ? 'b2' : 'b3') : typeSeq[unitIdx % typeSeq.length];
      unitIdx++;
      units.push({ num: b.num, type, box: b, shape: env, area: gross, areas, balcony, walls, internal, unallocated, partitions, rooms });
    }
    return { supported: true, layout, floor, typology, W, D, s0, t0, toWorld, toLocal, footprint: foot, cores, coreParts, corridor, lobby, units, measurement: M };
  }

  /**
   * Full spatial floor (world coordinates) for main metrics, schedules, drawings, checks and IFC.
   * Every area is measured on the final geometry with the MEASUREMENT rules.
   */
  static generateSpatialFloor(block = {}, floor = 0, typology = 'mixed') {
    const S = this.spatialModel(block, floor, typology);
    if (!S.supported) {
      const layout = S.layout;
      return { supported: false, reason: S.reason, gross: layout?.dimensions?.grossArea || 0, nia: 0, eff: 0, cores: [], corridor: [], core: null, units: [], mix: {}, maxTravel: 0, depth: layout?.dimensions?.depth || 0 };
    }
    const W = (R) => P.mapRegion(R, S.toWorld);
    const mix = {};
    const units = S.units.map((u) => {
      mix[u.type] = (mix[u.type] || 0) + 1;
      return {
        id: `${block.id || 'res'}-f${floor}-u${u.num}`, type: u.type,
        area: u.area,                                    // gross unit envelope = area of `shape`
        areas: { ...u.areas },
        shape: W(u.shape), balcony: W(u.balcony), internalShape: W(u.internal), unallocatedShape: W(u.unallocated),
        rooms: u.rooms.map((r) => ({ id: r.id, name: r.name, area: r.area, shape: W(r.shape) }))
      };
    });
    const gross = P.regionArea(block.shapes || S.footprint);
    const nia = units.reduce((t, u) => t + u.areas.internal, 0);
    return {
      supported: true, kind: 'residential', engine: 'schematic', measurement: S.measurement.text,
      gross, nia, eff: gross > 0 ? nia / gross : 0,
      cores: W(S.cores), corridor: W(S.corridor), lobby: W(S.lobby),
      core: { stairs: 2, lifts: 2, area: P.regionArea(S.cores) },
      maxTravel: S.layout.connectivity?.maxTravelDistanceM || 10,
      depth: S.D, units, mix,
      areaTotals: ['gross', 'walls', 'balcony', 'internal', 'partitions', 'rooms', 'unallocated', 'net'].reduce((o, k) => ((o[k] = units.reduce((t, u) => t + u.areas[k], 0)), o), {})
    };
  }

  static renderSVG(layout, floorType = 'typical') {
    const svgW = 1600, svgH = 1200;
    const isGround = floorType === 'ground';
    const lines = [];

    lines.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}">`);
    lines.push(`<rect width="${svgW}" height="${svgH}" fill="#f8fafc"/>`);
    lines.push(`<rect width="${svgW}" height="140" fill="#0f172a"/>`);

    if (!layout.supported) {
      lines.push(`<text x="50" y="52" font-family="sans-serif" font-size="16" fill="#f87171" font-weight="700">ARCHITWIN CONCEPT · GEOMETRIC ADVISORY</text>`);
      lines.push(`<text x="50" y="98" font-family="sans-serif" font-size="28" fill="#ffffff" font-weight="700">UNSUPPORTED FOOTPRINT FOR MULTI-UNIT APARTMENT LAYOUT</text>`);
      lines.push(`<rect x="100" y="240" width="1400" height="300" rx="12" fill="#fff1f2" stroke="#e11d48" stroke-width="2"/>`);
      lines.push(`<text x="140" y="320" font-family="sans-serif" font-size="22" fill="#9f1239" font-weight="700">⚠️ Layout Generation Precondition Not Met</text>`);
      lines.push(`<text x="140" y="370" font-family="sans-serif" font-size="16" fill="#be123c">${H(layout.reason)}</text>`);
      lines.push(`<text x="140" y="420" font-family="sans-serif" font-size="14" fill="#475569">Massing dimensions: ${layout.dimensions.width}m width × ${layout.dimensions.depth}m depth · ${layout.dimensions.grossArea} m² footprint</text>`);
      lines.push(`<text x="140" y="460" font-family="sans-serif" font-size="14" fill="#475569">The main figures plan this building with the general layout engine instead; no schematic apartment drawing is shown.</text>`);
      lines.push(`</svg>`);
      return lines.join('\n');
    }

    // the same floor model the main figures use (local axes of the building)
    const S = this.spatialModel(layout.source || {}, isGround ? 0 : 1, layout.source?.typology || 'mixed', layout);
    const { W, D, s0, t0 } = S;
    const bName = layout.buildingName || 'Residential Block';
    lines.push(`<text x="50" y="52" font-family="sans-serif" font-size="16" fill="#38bdf8" font-weight="700" letter-spacing="1">ARCHITWIN CONCEPT · SCHEMATIC RESIDENTIAL APARTMENT DESIGN</text>`);
    lines.push(`<text x="50" y="102" font-family="sans-serif" font-size="30" fill="#ffffff" font-weight="700">${H(bName.toUpperCase())} — ${isGround ? 'GROUND FLOOR PLAN' : 'TYPICAL UPPER FLOOR PLAN'}</text>`);
    lines.push(`<text x="${svgW - 50}" y="60" font-family="sans-serif" font-size="20" fill="#ffffff" font-weight="700" text-anchor="end">${W.toFixed(1)} m × ${D.toFixed(1)} m · ${N(P.regionArea(S.footprint), 1)} m² Plate</text>`);
    lines.push(`<text x="${svgW - 50}" y="98" font-family="sans-serif" font-size="15" fill="#94a3b8" text-anchor="end">${isGround ? 'Level 0 (Ground)' : `Levels 1 to ${layout.floors - 1}`} · G+${layout.floors - 1} Storeys</text>`);
    lines.push(`<rect x="40" y="170" width="1020" height="980" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>`);
    lines.push(`<text x="70" y="215" font-family="sans-serif" font-size="16" fill="#475569" font-weight="700">FLOOR PLATE · UNIT, CORE AND CORRIDOR POLYGONS FROM THE MAIN MODEL</text>`);
    const margin = 80, drawW = 1020 - margin * 2, drawH = 980 - margin * 2;
    const scale = Math.min(drawW / W, drawH / D);
    const ox = 40 + margin + (drawW - W * scale) / 2, oy = 170 + margin + (drawH - D * scale) / 2;
    const proj = (p) => [+(ox + (p[0] - s0) * scale).toFixed(2), +(oy + (D - (p[1] - t0)) * scale).toFixed(2)];
    const path = (R) => R.map((s) => [s.outer, ...(s.holes || [])].map((r) => 'M' + r.map((q) => proj(q).join(',')).join('L') + 'Z').join('')).join('');
    const poly = (R, attrs, data = '') => R.length ? lines.push(`<path d="${path(R)}" fill-rule="evenodd" ${attrs}${data}/>`) : 0;
    const label = (p, txt, size, fill, weight = 600, dy = 0) => { const q = proj(p); lines.push(`<text x="${q[0]}" y="${q[1] + dy}" font-family="sans-serif" font-size="${size}" fill="${fill}" font-weight="${weight}" text-anchor="middle">${H(txt)}</text>`); };
    const ctr = (R) => P.regionCentroid(R);

    poly(S.footprint, 'fill="#f8fafc" stroke="#1e293b" stroke-width="4"', ' data-kind="footprint"');
    poly(S.corridor, 'fill="#f1f5f9" stroke="#94a3b8" stroke-width="1"', ` data-kind="corridor" data-area="${P.regionArea(S.corridor).toFixed(2)}"`);
    for (const cp of S.coreParts) {
      poly(cp.shape, 'fill="#e2e8f0" stroke="#334155" stroke-width="2"', ` data-kind="core" data-area="${P.regionArea(cp.shape).toFixed(2)}"`);
      if (cp.shape.length) label(ctr(cp.shape), cp.name.toUpperCase(), cp.name.startsWith('Escape') ? 11 : 8, '#1e293b', 700);
    }
    if (isGround && S.lobby.length) {
      poly(S.lobby, 'fill="#eff6ff" stroke="#3b82f6" stroke-width="2"', ` data-kind="lobby" data-area="${P.regionArea(S.lobby).toFixed(2)}"`);
      label(ctr(S.lobby), 'MAIN RESIDENTIAL LOBBY', 15, '#1d4ed8', 700, -8);
      label(ctr(S.lobby), `${N(P.regionArea(S.lobby), 1)} m² · concierge, mailboxes & secure access`, 12, '#3b82f6', 400, 12);
    }
    for (const u of S.units) {
      poly(u.shape, 'fill="#ffffff" stroke="#475569" stroke-width="2"', ` data-kind="unit" data-home="${u.num}" data-gross="${u.areas.gross.toFixed(2)}" data-internal="${u.areas.internal.toFixed(2)}" data-balcony="${u.areas.balcony.toFixed(2)}" data-net="${u.areas.net.toFixed(2)}"`);
      poly(u.walls, 'fill="#94a3b8" stroke="none" opacity="0.55"', ` data-kind="walls" data-home="${u.num}" data-area="${u.areas.walls.toFixed(2)}"`);
      poly(u.balcony, 'fill="#dce8d2" stroke="#65a30d" stroke-width="1" stroke-dasharray="4 3"', ` data-kind="balcony" data-home="${u.num}" data-area="${u.areas.balcony.toFixed(2)}"`);
      poly(u.unallocated, 'fill="#fde68a" stroke="none" opacity="0.7"', ` data-kind="unallocated" data-home="${u.num}" data-area="${u.areas.unallocated.toFixed(2)}"`);
      for (const r of u.rooms) {
        poly(r.shape, `fill="${r.fill}" stroke="#cbd5e1" stroke-width="1"`, ` data-kind="room" data-home="${u.num}" data-room="${r.id}" data-area="${r.area.toFixed(2)}"`);
        const b = P.bbox(P.regionPts(r.shape));
        if ((b.x1 - b.x0) * scale > 46 && (b.y1 - b.y0) * scale > 26) { label(ctr(r.shape), r.name, 9, '#1e293b', 600, -2); label(ctr(r.shape), `${N(r.area, 1)} m²`, 8, '#475569', 400, 9); }
      }
      // label on a plate in the unallocated hall zone next to the corridor
      const b = u.box, lab = proj([s0 + b.x0 + b.w / 2, t0 + (b.flipY ? b.y0 + 1.1 : b.y0 + b.h - 1.1)]);
      const ly = b.flipY ? lab[1] - 30 : lab[1] - 4;
      lines.push(`<rect x="${lab[0] - 150}" y="${ly}" width="300" height="34" rx="4" fill="#ffffff" fill-opacity="0.92" stroke="#047857" stroke-width="1"/>`);
      lines.push(`<text x="${lab[0]}" y="${ly + 14}" font-family="sans-serif" font-size="12" fill="#047857" font-weight="700" text-anchor="middle">HOME ${u.num} · ${u.type.toUpperCase()} · ${N(u.areas.internal, 1)} m² internal</text>`);
      lines.push(`<text x="${lab[0]}" y="${ly + 28}" font-family="sans-serif" font-size="10" fill="#065f46" text-anchor="middle">gross ${N(u.areas.gross, 1)} · balcony ${N(u.areas.balcony, 1)} · net ${N(u.areas.net, 1)} m²</text>`);
    }
    // dimensions and corridor note
    const dp1 = proj([s0, t0 - 1.5]), dp2 = proj([s0 + W, t0 - 1.5]);
    lines.push(`<line x1="${dp1[0]}" y1="${dp1[1]}" x2="${dp2[0]}" y2="${dp2[1]}" stroke="#475569" stroke-width="1.5"/>`);
    lines.push(`<text x="${(dp1[0] + dp2[0]) / 2}" y="${dp1[1] + 20}" font-family="sans-serif" font-size="14" fill="#0f172a" font-weight="700" text-anchor="middle">${W.toFixed(2)} m</text>`);
    const dp3 = proj([s0 - 1.5, t0]), dp4 = proj([s0 - 1.5, t0 + D]);
    lines.push(`<line x1="${dp3[0]}" y1="${dp3[1]}" x2="${dp4[0]}" y2="${dp4[1]}" stroke="#475569" stroke-width="1.5"/>`);
    lines.push(`<text x="${dp3[0] - 8}" y="${(dp3[1] + dp4[1]) / 2}" font-family="sans-serif" font-size="14" fill="#0f172a" font-weight="700" text-anchor="end">${D.toFixed(2)} m</text>`);
    label([s0 + W / 2, t0 + D / 2], `CENTRAL EGRESS CORRIDOR (${layout.core.corridorWidth.toFixed(1)} m CLEAR)`, 11, '#64748b', 600, 4);

    // programme and area schedule from the same geometry
    lines.push(`<rect x="1090" y="170" width="470" height="980" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>`);
    lines.push(`<text x="1120" y="210" font-family="sans-serif" font-size="18" fill="#0f172a" font-weight="700">RESIDENTIAL PROGRAMME · ${isGround ? 'GROUND' : 'TYPICAL'} FLOOR</text>`);
    let sy = 240;
    const row = (title, desc, bold = true) => { lines.push(`<text x="1120" y="${sy}" font-family="sans-serif" font-size="11" fill="#64748b" font-weight="600">${H(title)}</text>`); lines.push(`<text x="1120" y="${sy + 17}" font-family="sans-serif" font-size="13" fill="#0f172a" font-weight="${bold ? 700 : 400}">${H(desc)}</text>`); sy += 40; };
    row('Selected building block', bName);
    row('Yield', `${layout.reconciliation.formula}`);
    row('Vertical circulation', `2 escape stairs + 2 lifts · corridor ${layout.core.corridorWidth.toFixed(1)} m · ~${layout.connectivity.maxTravelDistanceM.toFixed(1)} m to nearest stair`);
    lines.push(`<text x="1120" y="${sy}" font-family="sans-serif" font-size="12" fill="#0f172a" font-weight="700">HOME · TYPE · GROSS · WALLS · BALC · INTERNAL · NET (m²)</text>`); sy += 20;
    const T = { gross: 0, walls: 0, balcony: 0, internal: 0, partitions: 0, rooms: 0, unallocated: 0, net: 0 };
    for (const u of S.units) {
      for (const k in T) T[k] += u.areas[k];
      lines.push(`<text x="1120" y="${sy}" font-family="monospace" font-size="12" fill="#0f172a" data-row-home="${u.num}">${String(u.num).padEnd(2)} ${u.type.toUpperCase().padEnd(3)} ${u.areas.gross.toFixed(1).padStart(6)} ${u.areas.walls.toFixed(1).padStart(5)} ${u.areas.balcony.toFixed(1).padStart(5)} ${u.areas.internal.toFixed(1).padStart(6)} ${u.areas.net.toFixed(1).padStart(6)}</text>`); sy += 18;
    }
    lines.push(`<text x="1120" y="${sy}" font-family="monospace" font-size="12" fill="#0f172a" font-weight="700">Σ      ${T.gross.toFixed(1).padStart(6)} ${T.walls.toFixed(1).padStart(5)} ${T.balcony.toFixed(1).padStart(5)} ${T.internal.toFixed(1).padStart(6)} ${T.net.toFixed(1).padStart(6)}</text>`); sy += 26;
    row('Reconciliation (all units, m²)', `gross ${N(T.gross, 1)} = walls ${N(T.walls, 1)} + balcony ${N(T.balcony, 1)}`, false); sy -= 14;
    row('', `+ partitions ${N(T.partitions, 1)} + rooms ${N(T.rooms, 1)} + unallocated ${N(T.unallocated, 1)}`, false);
    row('Floor plate', `${N(P.regionArea(S.footprint), 1)} m² = units ${N(T.gross, 1)} + cores ${N(P.regionArea(S.cores), 1)} + corridor ${N(P.regionArea(S.corridor), 1)}${isGround ? ` + lobby ${N(P.regionArea(S.lobby), 1)}` : ''}`, false);
    const mrule = this.MEASUREMENT.text;
    lines.push(`<text x="1120" y="${sy}" font-family="sans-serif" font-size="11" fill="#475569" font-weight="700">MEASUREMENT RULES</text>`); sy += 16;
    for (const part of mrule.split('. ')) { lines.push(`<text x="1120" y="${sy}" font-family="sans-serif" font-size="10" fill="#475569">${H(part.replace(/\.$/, ''))}.</text>`); sy += 14; }

    lines.push(`<rect x="1110" y="${Math.max(sy + 6, 960)}" width="430" height="170" rx="8" fill="#fef3c7" stroke="#f59e0b" stroke-width="1"/>`);
    let dy = Math.max(sy + 6, 960) + 26;
    for (const t of ['⚠️ SCHEMATIC CONCEPT DISCLAIMER', '1. Schematic layout for feasibility assessment only.', '2. Structural grid, columns & shear cores require engineering.', '3. Travel distances are schematic estimates; formal civil', '   defense certification and life-safety review are required.', '4. MEP shafts and acoustic performance require coordination.', '5. Unit areas follow the stated rules; not certified permit drawings.']) {
      lines.push(`<text x="1130" y="${dy}" font-family="sans-serif" font-size="${t.startsWith('⚠') ? 13 : 11}" fill="${t.startsWith('⚠') ? '#92400e' : '#b45309'}" font-weight="${t.startsWith('⚠') ? 700 : 400}">${H(t)}</text>`); dy += 20;
    }
    lines.push(`</svg>`);
    return lines.join('\n');
  }

  /**
   * Opens interactive modal viewer for floor plans with building selection support.
   */
  static showModal(options = {}) {
    let modal = document.getElementById('floor-plan-modal');
    if (modal) modal.remove();

    // Determine target building and available buildings from alternative
    const alt = options.currentAlternative || options.alternative;
    const masses = alt?.masses || [];
    let selectedMassIndex = options.buildingIndex || 0;
    if (selectedMassIndex >= masses.length) selectedMassIndex = 0;

    let targetBlock = options.block;
    if (!targetBlock && masses.length > 0) {
      targetBlock = masses[selectedMassIndex];
    } else if (!targetBlock) {
      targetBlock = { width: 30, depth: 27, floors: 4, name: 'Residential Block 1' };
    }

    let layout = this.generateLayout(targetBlock);

    modal = document.createElement('div');
    modal.id = 'floor-plan-modal';
    modal.className = 'floor-plan-backdrop';
    modal.innerHTML = `
      <div class="floor-plan-dialog">
        <div class="floor-plan-header">
          <div class="floor-plan-title">
            <span class="cad-badge" style="background:#10b981;">FLOOR PLAN</span>
            <h3>Schematic Residential Apartment Floor Plans</h3>
          </div>
          ${masses.length > 1 ? `
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="font-size:12px; color:#cbd5e1;">Select Building:</span>
              <select id="fp-building-select" class="cad-select" style="padding:4px 8px; font-size:12px;">
                ${masses.map((m, i) => `<option value="${i}" ${i === selectedMassIndex ? 'selected' : ''}>${H(m.name || `Building ${i + 1}`)}</option>`).join('')}
              </select>
            </div>
          ` : ''}
          <div class="floor-plan-nav">
            <button id="fp-tab-typical" class="fp-tab active">Typical Upper Floor</button>
            <button id="fp-tab-ground" class="fp-tab">Ground Floor</button>
          </div>
          <button class="cad-close-btn" id="fp-close">&times;</button>
        </div>

        <div class="floor-plan-body">
          <div class="fp-svg-container" id="fp-svg-container">
            <!-- SVG injected dynamically -->
          </div>
        </div>

        <div class="floor-plan-footer">
          <div class="fp-footer-meta" id="fp-footer-meta">
            <span><strong>Yield:</strong> ${layout.reconciliation?.formula || 'N/A'}</span>
            <span style="margin-left: 20px;"><strong>Circulation:</strong> Dual fire stairs, 2 lifts, ${layout.core?.corridorWidth || 2.1}m corridor</span>
          </div>
          <div class="fp-footer-actions">
            <button id="fp-btn-download-svg" class="cad-btn-secondary">Download SVG</button>
            <button id="fp-btn-close" class="cad-btn-secondary">Close</button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const updateView = () => {
      const isGround = modal.querySelector('#fp-tab-ground').classList.contains('active');
      const container = modal.querySelector('#fp-svg-container');
      container.innerHTML = this.renderSVG(layout, isGround ? 'ground' : 'typical');

      const meta = modal.querySelector('#fp-footer-meta');
      if (meta && layout.supported) {
        meta.innerHTML = `
          <span><strong>Yield:</strong> ${layout.reconciliation.formula}</span>
          <span style="margin-left: 20px;"><strong>Circulation:</strong> Dual fire stairs, 2 lifts, ${layout.core.corridorWidth.toFixed(1)}m corridor</span>
        `;
      } else if (meta) {
        meta.innerHTML = `<span><strong>Status:</strong> Unsupported footprint (${layout.dimensions.width}m × ${layout.dimensions.depth}m)</span>`;
      }
    };

    updateView();

    modal.querySelector('#fp-building-select')?.addEventListener('change', (e) => {
      selectedMassIndex = +e.target.value;
      targetBlock = masses[selectedMassIndex];
      layout = this.generateLayout(targetBlock);
      updateView();
    });

    modal.querySelector('#fp-tab-typical').addEventListener('click', (e) => {
      modal.querySelector('#fp-tab-ground').classList.remove('active');
      e.target.classList.add('active');
      updateView();
    });

    modal.querySelector('#fp-tab-ground').addEventListener('click', (e) => {
      modal.querySelector('#fp-tab-typical').classList.remove('active');
      e.target.classList.add('active');
      updateView();
    });

    modal.querySelector('#fp-close').addEventListener('click', () => modal.remove());
    modal.querySelector('#fp-btn-close').addEventListener('click', () => modal.remove());

    modal.querySelector('#fp-btn-download-svg').addEventListener('click', () => {
      const isGround = modal.querySelector('#fp-tab-ground').classList.contains('active');
      const svgText = this.renderSVG(layout, isGround ? 'ground' : 'typical');
      const blob = new Blob([svgText], { type: 'image/svg+xml' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${(targetBlock.name || 'residential-block').toLowerCase().replace(/\s+/g, '-')}-${isGround ? 'ground' : 'typical'}-floor.svg`;
      a.click();
    });
  }
}
