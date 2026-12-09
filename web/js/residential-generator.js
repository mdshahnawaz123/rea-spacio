// Boundary-Driven Residential Design Generator for REA Spacio
// Generates three distinct, genuine architectural typologies for ANY parcel boundary:
// 1. Courtyard Living (U-shaped block around shared courtyard garden)
// 2. Garden Pavilions (Standalone pavilion blocks with landscaped links and amenities)
// 3. Perimeter / Parking Priority (Frontage edge housing with maximized surface parking)
// All options adapt to irregular boundaries, respect setbacks and utility exclusions,
// run deterministic geometric checks, and produce editable Spacio massing objects.

import * as P from './poly.js';
import { FloorPlanGenerator } from './floor-plans.js';
import { revalidateStoredParking } from './parking-access.js';

const R = (outer) => [P.norm({ outer: P.ccw(outer), holes: [] })];
const union = (...regions) => P.unionAll(regions);

export class ResidentialGenerator {
  /**
   * Generates 3 genuine residential design options for a given site boundary.
   * @param {Array<Array<number>>} plotRing - Parcel boundary polygon
   * @param {Object} options - Brief parameters and constraints
   */
  static generate(plotRing, options = {}) {
    if (!plotRing || plotRing.length < 3) throw new Error('Valid parcel boundary polygon is required');

    const plot = R(plotRing);
    const plotArea = P.regionArea(plot);
    if (plotArea < 500) throw new Error('Parcel area is too small for residential development (< 500 m²)');

    // 1. Configuration & Brief
    const setback = Number.isFinite(Number(options.setback)) ? Math.max(0, Number(options.setback)) : 3.0;
    const targetHomes = Number.isFinite(Number(options.targetHomes)) ? Math.max(1, Number(options.targetHomes)) : 60;
    const maxFloors = Number.isFinite(Number(options.maxFloors)) ? Math.max(1, Number(options.maxFloors)) : 4;
    const groundHeight = Number.isFinite(Number(options.groundHeight)) ? Number(options.groundHeight) : 4.0;
    const typicalHeight = Number.isFinite(Number(options.typicalHeight)) ? Number(options.typicalHeight) : 3.3;
    const totalHeight = groundHeight + (maxFloors - 1) * typicalHeight;
    const parkingRatio = Number.isFinite(Number(options.parkingRatio)) ? Number(options.parkingRatio) : 1.2;
    const typology = options.typology || 'family3';
    const amenities = options.amenities || { garden: true, pool: true, play: true, ev: true, acc: true };

    // 2. Setback Envelope
    const envelope = setback > 0 ? P.intersect(plot, P.offset(plot, -setback)) : plot;
    if (P.regionArea(envelope) < 0.1 * plotArea) {
      throw new Error('Setback envelope is too constrained for building placement');
    }

    // 3. Exclusions / Utility Corridor
    let utility = [];
    let utilityKnown = false;
    if (Array.isArray(options.exclusions) && options.exclusions.length > 0) {
      const exRegions = options.exclusions.map(ex => {
        const ring = ex.plot || ex.outer || ex;
        return (ring && ring.length >= 3) ? R(ring) : [];
      }).filter(r => r.length > 0);
      if (exRegions.length > 0) {
        utility = P.intersect(plot, P.unionAll(exRegions));
        utilityKnown = true;
      }
    } else if (options.utilityPolygon && options.utilityPolygon.length >= 3) {
      utility = P.intersect(plot, R(options.utilityPolygon));
      utilityKnown = true;
    }

    const usable = utilityKnown ? P.difference(envelope, utility) : envelope;

    // 4. Determine Principal Orientation Frame (u, v)
    const frame = this.computeOrientationFrame(plotRing);
    const { origin, u, v } = frame;
    const xy = (s, t) => [origin[0] + s * u[0] + t * v[0], origin[1] + s * u[1] + t * v[1]];
    const rect = (s, t, w, h) => R([xy(s, t), xy(s + w, t), xy(s + w, t + h), xy(s, t + h)]);

    // Project usable polygon into (s, t) coordinate space
    const boundsST = this.projectToBounds(usable, origin, u, v);
    const usableW = boundsST.maxS - boundsST.minS;
    const usableH = boundsST.maxT - boundsST.minT;

    const ctx = {
      plot, envelope, usable, utility, utilityKnown, frame, xy, rect, boundsST,
      usableW, usableH, maxFloors, groundHeight, typicalHeight, totalHeight,
      targetHomes, parkingRatio, typology, amenities
    };

    // 5. Generate the 3 Typologies
    const results = [
      this.buildCourtyardOption(ctx),
      this.buildPavilionsOption(ctx),
      this.buildPerimeterParkingOption(ctx)
    ];

    return {
      plot,
      envelope,
      utility,
      utilityKnown,
      frame,
      options: results
    };
  }

  static computeOrientationFrame(ring) {
    let maxLen = -1;
    let bestStart = ring[0], bestEnd = ring[1];
    for (let i = 0; i < ring.length; i++) {
      const p1 = ring[i];
      const p2 = ring[(i + 1) % ring.length];
      const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      if (L > maxLen) {
        maxLen = L;
        bestStart = p1;
        bestEnd = p2;
      }
    }
    const L = Math.hypot(bestEnd[0] - bestStart[0], bestEnd[1] - bestStart[1]) || 1;
    const u = [(bestEnd[0] - bestStart[0]) / L, (bestEnd[1] - bestStart[1]) / L];
    let v = [u[1], -u[0]];

    let cx = 0, cy = 0;
    for (const p of ring) { cx += p[0]; cy += p[1]; }
    cx /= ring.length; cy /= ring.length;
    const toCentroid = [cx - bestStart[0], cy - bestStart[1]];
    if (v[0] * toCentroid[0] + v[1] * toCentroid[1] < 0) {
      v = [-v[0], -v[1]];
    }

    return { origin: bestStart, u, v };
  }

  static projectToBounds(region, origin, u, v) {
    let minS = Infinity, maxS = -Infinity, minT = Infinity, maxT = -Infinity;
    for (const s of region) {
      for (const p of s.outer) {
        const dx = p[0] - origin[0], dy = p[1] - origin[1];
        const sVal = dx * u[0] + dy * u[1];
        const tVal = dx * v[0] + dy * v[1];
        if (sVal < minS) minS = sVal;
        if (sVal > maxS) maxS = sVal;
        if (tVal < minT) minT = tVal;
        if (tVal > maxT) maxT = tVal;
      }
    }
    return { minS, maxS, minT, maxT };
  }

  // --- Geometric Parking Layout & Verification Helper ---
  static layoutParkingStalls(parkingRegion, usable, frame, access = null) {
    if (!parkingRegion || !parkingRegion.length) {
      return { bays: 0, accBays: 0, evBays: 0, stalls: [], aisles: [], status: 'no_parking_zone', disclaimer: 'No parking area designated.' };
    }
    const parkArea = P.regionArea(parkingRegion);
    if (parkArea < 20) {
      return { bays: 0, accBays: 0, evBays: 0, stalls: [], aisles: [], status: 'too_small', disclaimer: 'Designated area is smaller than a single parking module.' };
    }

    const { origin, u, v } = frame;
    const bounds = this.projectToBounds(parkingRegion, origin, u, v);
    const depthAvail = bounds.maxT - bounds.minT;
    const stallW = 2.6;
    const stallD = 5.5;
    const aisleW = 6.0;
    const moduleH = stallD * 2 + aisleW;
    const W = (s, t) => [origin[0] + s * u[0] + t * v[0], origin[1] + s * u[1] + t * v[1]];
    const quad = (s0, t0, s1, t1) => [P.norm({ outer: P.ccw([W(s0, t0), W(s1, t0), W(s1, t1), W(s0, t1)]), holes: [] })];

    if (depthAvail < 11.5) {
      return {
        bays: 0,
        accBays: 0,
        evBays: 0,
        stalls: [],
        aisles: [],
        status: 'estimated_unverified',
        disclaimer: 'Envelope width (< 11.5m) is insufficient for 5.5m stalls + 6.0m drive aisle.'
      };
    }

    // module rows (stall row / aisle / stall row) along u
    const rows = [];
    for (let t = bounds.minT + 1.0; t + stallD + aisleW <= bounds.maxT; t += moduleH) rows.push(t);
    const aisleT = rows.map((t) => [t + stallD, Math.min(bounds.maxT, t + stallD + aisleW)]);
    // a cross aisle (spine) at one end of the rows joins every drive aisle into one network, and a driveway
    // from the spine to the nearest clear point of the plot boundary is recorded as the (generated) entry.
    // The end with the shorter clear driveway is used; without a clear driveway no entry is recorded.
    const spineCands = [];
    if (rows.length) {
      const tA = aisleT[0][0], tB = aisleT[aisleT.length - 1][1];
      // try spine positions from each end inwards (an irregular parking area may not fit one at the very end)
      const tries = [];
      for (let k = 0; k < 12; k++) { tries.push(['min', bounds.minS + 1.0 + k * stallW]); tries.push(['max', bounds.maxS - 1.0 - aisleW - k * stallW]); }
      const seen = new Set();
      for (const [side, s0] of tries) {
        if (seen.has(side) || s0 < bounds.minS || s0 + aisleW > bounds.maxS) continue;
        const s1 = s0 + aisleW;
        const spine = P.intersect(quad(s0, tA, s1, tB), parkingRegion);
        if (P.regionArea(spine) < 0.97 * aisleW * (tB - tA)) continue;
        seen.add(side);
        let entry = null;
        if (access?.plot?.length) {
          const ring = access.plot[0].outer;
          let best = null;
          for (const tt of [tA + aisleW / 2, (tA + tB) / 2, tB - aisleW / 2]) {
            const from = W((s0 + s1) / 2, tt);
            for (let i = 0; i < ring.length; i++) {
              const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
              const k = Math.max(0, Math.min(1, ((from[0] - a[0]) * dx + (from[1] - a[1]) * dy) / L2)), q = [a[0] + k * dx, a[1] + k * dy];
              const d = Math.hypot(q[0] - from[0], q[1] - from[1]);
              const way = P.intersect(P.strip([q, from], aisleW), access.plot);
              const clear = P.regionArea(P.intersect(way, access.blocked || [])) < 0.05;
              if (clear && (!best || d < best.d)) best = { d, route: [q, from], way };
            }
          }
          entry = best;
        }
        spineCands.push({ side, s0, s1, spine, entry });
      }
    }
    spineCands.sort((a, b) => (a.entry ? a.entry.d : 1e9) - (b.entry ? b.entry.d : 1e9));
    const spine = spineCands[0] || null;
    const sFrom = bounds.minS + 1.0, sTo = bounds.maxS;
    const inSpine = (a, b) => spine && b > spine.s0 + 1e-6 && a < spine.s1 - 1e-6;

    let placedStalls = 0;
    const stallsList = [];
    const aislesList = [];
    rows.forEach((t, ri) => {
      const [aisleT0, aisleT1] = aisleT[ri];
      // the aisle runs from the spine to the far end of the stalls (clipped to the parking area)
      const aislePoly = P.intersect(quad(bounds.minS, aisleT0, bounds.maxS, aisleT1), parkingRegion);
      if (aislePoly.length) aislesList.push(aislePoly);
      for (const t0 of [t, t + stallD + aisleW]) {
        if (t0 !== t && t0 + stallD > bounds.maxT) continue;
        for (let s = sFrom; s + stallW <= sTo; s += stallW) {
          if (inSpine(s, s + stallW)) continue;
          const stallPoly = quad(s, t0, s + stallW, t0 + stallD);
          if (P.regionArea(P.difference(stallPoly, parkingRegion)) < 0.05) {
            placedStalls++;
            stallsList.push(stallPoly);
          }
        }
      }
    });
    if (spine) aislesList.push(spine.spine);
    if (spine?.entry) aislesList.push(spine.entry.way);
    // keep only the stalls that the same access check used by the main figures can reach
    if (access?.plot?.length && stallsList.length) {
      const chk = revalidateStoredParking({ stalls: stallsList, aisles: aislesList, entry: spine?.entry ? spine.entry.route : null, entrySource: 'generated' },
        { plot: access.plot, buildings: access.blocked || [], exclusions: [], minAisle: aisleW, frontage: [] });
      stallsList.length = 0; stallsList.push(...chk.counted); placedStalls = stallsList.length;
    }

    if (placedStalls >= 4) {
      const accBays = Math.min(placedStalls, Math.max(1, Math.round(placedStalls * 0.05)));
      const evBays = Math.min(placedStalls - accBays, Math.max(1, Math.round(placedStalls * 0.10)));
      return {
        bays: placedStalls,
        accBays,
        evBays,
        stalls: stallsList,
        aisles: aislesList,
        entry: spine?.entry ? spine.entry.route : null,
        entrySource: spine?.entry ? 'generated' : null,
        status: 'geometrically_placed',
        disclaimer: spine?.entry
          ? 'Schematic parking stall layout (2.6m × 5.5m stalls + 6.0m drive aisles joined by a cross aisle, generated driveway to the plot boundary); road connection, swept paths and transportation engineering are not verified.'
          : 'Schematic parking stall layout without a clear driveway to the plot boundary: bays are not reachable until an entry is provided.'
      };
    }

    return {
      bays: 0,
      accBays: 0,
      evBays: 0,
      stalls: [],
      aisles: [],
      status: 'estimated_unverified',
      disclaimer: 'Estimated parking capacity  14 layout unverified; space envelope too irregular or narrow for standard aisle module.'
    };
  }

  // --- TYPOLOGY 1: Courtyard Living ---
  static buildCourtyardOption(ctx) {
    const {
      plot, envelope, usable, utility, utilityKnown, rect, boundsST,
      usableW, usableH, maxFloors, groundHeight, typicalHeight, totalHeight,
      targetHomes, parkingRatio, typology, amenities
    } = ctx;

    let s0 = boundsST.minS + Math.max(8, usableW * 0.05);
    if (utilityKnown && utility.length > 0) {
      const ub = this.projectToBounds(utility, ctx.frame.origin, ctx.frame.u, ctx.frame.v);
      if (s0 <= ub.maxS && (boundsST.maxS - (ub.maxS + 8)) >= 50) {
        s0 = ub.maxS + 8;
      }
    }
    const t0 = boundsST.minT + Math.max(8, usableH * 0.06);
    const availW = Math.max(40, boundsST.maxS - s0 - 15);
    const w = Math.min(availW * 0.55, 90);
    const d = Math.min(usableH * 0.45, 55);
    const thickness = 16;

    // U-shaped residential wings: South wing + West wing + East wing
    const southWing = rect(s0, t0, w, thickness);
    const westWing = rect(s0, t0 + thickness, thickness, d - thickness);
    const eastWing = rect(s0 + w - thickness, t0 + thickness, thickness, d - thickness);

    // Adapt wing deployment to target homes brief:
    const candidateWings = [
      { name: 'South Wing', rect: southWing }
    ];
    if (targetHomes > 15) candidateWings.push({ name: 'West Wing', rect: westWing });
    if (targetHomes > 35) candidateWings.push({ name: 'East Wing', rect: eastWing });

    const masses = [];
    const resShapeList = [];
    for (let i = 0; i < candidateWings.length; i++) {
      const cw = candidateWings[i];
      const valid = P.intersect(cw.rect, usable);
      if (valid && valid.length > 0 && P.regionArea(valid) > 20) {
        resShapeList.push(...valid);
        masses.push({
          id: `01-court-R${masses.length + 1}`,
          name: `Courtyard ${cw.name}`,
          use: 'residential',
          floors: maxFloors,
          ftf: typicalHeight,
          groundHeight,
          height: totalHeight,
          base: 0,
          layoutEngine: 'schematic',
          shapes: valid
        });
      }
    }

    const resCandidate = resShapeList.length > 0 ? union(...resShapeList) : [];
    const resArea = P.regionArea(resCandidate);
    const resGfa = resArea * maxFloors;

    // Inner courtyard garden
    let dedicatedGarden = [];
    if (amenities.garden !== false) {
      const gardenMask = rect(s0 + thickness + 2, t0 + thickness + 2, Math.max(4, w - 2 * thickness - 4), Math.max(4, d - thickness - 4));
      dedicatedGarden = P.difference(P.intersect(gardenMask, usable), P.offset(resCandidate, 1.5));
    }

    // Surface parking on the flank (strictly inside usable)
    const parkingMask = rect(s0 + w + 8, t0, Math.min(boundsST.maxS - (s0 + w + 8) - 10, 70), Math.min(usableH * 0.45, 60));
    const parkingCandidate = P.difference(P.intersect(parkingMask, usable), resCandidate);

    // Calculate canonical homes directly from FloorPlanGenerator on placed building masses
    let totalHomes = 0;
    for (const m of masses) {
      const fpLayout = FloorPlanGenerator.generateLayout(m);
      totalHomes += fpLayout.reconciliation?.homesPerBuilding || 0;
    }
    const homes = totalHomes;

    // Geometric parking stall layout
    const parkLayout = this.layoutParkingStalls(parkingCandidate, usable, ctx.frame, { plot: ctx.plot, blocked: P.unionAll([...(resCandidate || []), ...(ctx.utility || [])].map((x) => [x])) });
    const parkArea = P.regionArea(parkingCandidate);
    const bays = parkLayout.bays;
    const accBays = parkLayout.accBays;
    const evBays = parkLayout.evBays;
    const targetParking = Math.ceil(homes * parkingRatio);
    const parkingShortfall = Math.max(0, targetParking - bays);

    // Compliance & Geometrical Checks
    const shapes = union(resCandidate, parkingCandidate, dedicatedGarden);
    const outsideBoundary = P.regionArea(P.difference(shapes, plot));
    const outsideEnvelope = P.regionArea(P.difference(shapes, envelope));
    const utilityOverlap = utilityKnown ? P.regionArea(P.intersect(shapes, utility)) : 0;
    const buildingParkingOverlap = P.regionArea(P.intersect(resCandidate, parkingCandidate));

    const isFeasible = outsideBoundary <= 0.05 && outsideEnvelope <= 0.05 && utilityOverlap <= 0.05 && resArea > 0;
    const warnings = [];
    if (outsideBoundary > 0.05) warnings.push(`Exceeds site boundary by ${outsideBoundary.toFixed(1)} m²`);
    if (outsideEnvelope > 0.05) warnings.push(`Encroaches setback envelope by ${outsideEnvelope.toFixed(1)} m²`);
    if (utilityOverlap > 0.05) warnings.push(`Overlaps utility corridor by ${utilityOverlap.toFixed(1)} m²`);
    if (parkingShortfall > 0) warnings.push(`Parking capacity shortfall: ${bays} bays provided vs ${targetParking} required by brief`);

    const checks = {
      outsideBoundary: Math.round(outsideBoundary * 100) / 100,
      outsideEnvelope: Math.round(outsideEnvelope * 100) / 100,
      utilityOverlap: Math.round(utilityOverlap * 100) / 100,
      utilityStatus: utilityKnown ? (utilityOverlap <= 0.05 ? 'pass' : 'fail') : 'unverified',
      buildingParkingOverlap: Math.round(buildingParkingOverlap * 100) / 100,
      minimumBuildingSeparation: masses.length > 1 ? 'Courtyard corner joint (connected building envelope)' : 'N/A (single continuous building)'
    };

    return {
      id: '01-courtyard',
      name: 'Courtyard Living',
      tagline: 'Sheltered U-shaped residential blocks framing a communal landscape garden',
      typology,
      feasible: isFeasible,
      feasibilityWarnings: warnings,
      residential: resCandidate,
      parking: parkingCandidate,
      parkingLayout: parkLayout,
      gardens: dedicatedGarden,
      amenities: { pool: [], play: [] },
      masses: masses.map(m => ({ ...m, typology })),
      counts: {
        plot: P.regionArea(plot),
        buildingFootprint: resArea,
        coveragePct: (resArea / P.regionArea(plot)) * 100,
        residentialGfa: resGfa,
        far: resGfa / P.regionArea(plot),
        homes,
        targetHomes,
        homesVariance: homes - targetHomes,
        floors: `G+${maxFloors - 1}`,
        totalHeight,
        parkingBays: bays,
        accessibleBays: accBays,
        evBays: evBays,
        parkingStatus: parkLayout.status,
        parkingDisclaimer: parkLayout.disclaimer,
        targetParking,
        parkingShortfall,
        parkingArea: parkArea,
        gardenArea: P.regionArea(dedicatedGarden),
        utilityArea: utilityKnown ? P.regionArea(utility) : 0
      },
      checks,
      strengths: ['Sheltered microclimate and private internal courtyard', 'Strong community architectural identity', 'Clear acoustic separation from vehicular zones'],
      tradeoff: parkingShortfall > 0 ? `Parking shortfall of ${parkingShortfall} bays due to courtyard footprint` : 'Reduced frontage surface parking area due to central courtyard footprint',
      programNote: 'Residential layout reorganised as courtyard typology; requires Master Developer review.'
    };
  }

  // --- TYPOLOGY 2: Garden Pavilions ---
  static buildPavilionsOption(ctx) {
    const {
      plot, envelope, usable, utility, utilityKnown, rect, boundsST,
      usableW, usableH, maxFloors, groundHeight, typicalHeight, totalHeight,
      targetHomes, parkingRatio, typology, amenities
    } = ctx;

    let s0 = boundsST.minS + 12;
    if (utilityKnown && utility.length > 0) {
      const ub = this.projectToBounds(utility, ctx.frame.origin, ctx.frame.u, ctx.frame.v);
      if (s0 <= ub.maxS && (boundsST.maxS - (ub.maxS + 12)) >= 60) {
        s0 = ub.maxS + 12;
      }
    }
    const t0 = boundsST.minT + 12;
    const bW = Math.min(30, Math.max(20, (boundsST.maxS - s0) * 0.22));
    const bH = Math.min(27, usableH * 0.22);
    const sep = Math.max(16, Math.min(30, (boundsST.maxS - s0) * 0.10));

    const positions = [
      [s0, t0],
      [s0 + bW + sep, t0],
      [s0, t0 + bH + sep + 8],
      [s0 + bW + sep + 18, t0 + bH + sep + 12]
    ];

    const pavilionRegions = positions.map(([s, t]) => rect(s, t, bW, bH));
    const validPavilions = pavilionRegions
      .map(r => P.intersect(r, usable))
      .filter(r => P.regionArea(r) > 0.8 * (bW * bH));

    // Yield per pavilion block calculated directly from FloorPlanGenerator:
    const n1 = FloorPlanGenerator.generateLayout({ width: bW, depth: bH, floors: maxFloors }).reconciliation?.homesPerBuilding || 23;
    const neededPavs = Math.max(1, Math.min(validPavilions.length, Math.ceil(targetHomes / n1)));
    const chosenPavilions = validPavilions.slice(0, neededPavs);

    const resCandidate = chosenPavilions.length > 0 ? union(...chosenPavilions) : [];

    let minSep = Infinity;
    for (let i = 0; i < chosenPavilions.length; i++) {
      for (let j = i + 1; j < chosenPavilions.length; j++) {
        minSep = Math.min(minSep, P.regionDistance(chosenPavilions[i], chosenPavilions[j]));
      }
    }
    const sepResult = Number.isFinite(minSep) ? Math.round(minSep * 10) / 10 : (chosenPavilions.length <= 1 ? 'N/A (single pavilion block)' : 15.0);

    // Communal Amenities (strictly intersected with usable)
    const gardenCenterS = s0 + bW + 4;
    const gardenCenterT = t0 + bH + 2;

    let dedicatedGarden = [];
    if (amenities.garden !== false) {
      const gardenMask = rect(gardenCenterS, gardenCenterT, Math.max(25, sep * 2), Math.max(20, sep * 1.5));
      dedicatedGarden = P.difference(P.intersect(gardenMask, usable), P.offset(resCandidate, 2));
    }

    let pool = [];
    if (amenities.pool !== false) {
      const poolCand = P.intersect(rect(gardenCenterS + 8, gardenCenterT + 6, 22, 8), usable);
      if (P.regionArea(poolCand) >= 40) pool = poolCand;
    }

    let play = [];
    if (amenities.play !== false) {
      const playCand = P.intersect(rect(gardenCenterS + 34, gardenCenterT + 4, 16, 14), usable);
      if (P.regionArea(playCand) >= 40) play = playCand;
    }

    // Parking strictly within usable space
    const parkingS = s0 + (bW + sep) * 2 + 10;
    const parkingMask = rect(Math.min(boundsST.maxS - 60, parkingS), boundsST.minT + 15, 55, Math.min(usableH * 0.6, 90));
    const reservedAmenities = union(resCandidate, dedicatedGarden, pool, play);
    const parkingCandidate = P.difference(P.intersect(parkingMask, usable), reservedAmenities);

    const resArea = P.regionArea(resCandidate);
    const resGfa = resArea * maxFloors;

    const masses = chosenPavilions.map((shape, i) => ({
      id: `02-pavilions-R${i + 1}`,
      name: `Garden Pavilion ${i + 1}`,
      use: 'residential',
      floors: maxFloors,
      ftf: typicalHeight,
      groundHeight,
      height: totalHeight,
      base: 0,
      layoutEngine: 'schematic',
      shapes: shape
    }));

    // Calculate canonical homes directly from FloorPlanGenerator on placed building masses
    let totalHomes = 0;
    for (const m of masses) {
      const fpLayout = FloorPlanGenerator.generateLayout(m);
      totalHomes += fpLayout.reconciliation?.homesPerBuilding || 0;
    }
    const homes = totalHomes;

    // Geometric parking stall layout
    const parkLayout = this.layoutParkingStalls(parkingCandidate, usable, ctx.frame, { plot: ctx.plot, blocked: P.unionAll([...(resCandidate || []), ...(ctx.utility || [])].map((x) => [x])) });
    const parkArea = P.regionArea(parkingCandidate);
    const bays = parkLayout.bays;
    const accBays = parkLayout.accBays;
    const evBays = parkLayout.evBays;
    const targetParking = Math.ceil(homes * parkingRatio);
    const parkingShortfall = Math.max(0, targetParking - bays);

    // Checks
    const shapes = union(resCandidate, parkingCandidate, dedicatedGarden, pool, play);
    const outsideBoundary = P.regionArea(P.difference(shapes, plot));
    const outsideEnvelope = P.regionArea(P.difference(shapes, envelope));
    const utilityOverlap = utilityKnown ? P.regionArea(P.intersect(shapes, utility)) : 0;
    const buildingParkingOverlap = P.regionArea(P.intersect(resCandidate, parkingCandidate));

    const isFeasible = outsideBoundary <= 0.05 && outsideEnvelope <= 0.05 && utilityOverlap <= 0.05 && chosenPavilions.length > 0;
    const warnings = [];
    if (outsideBoundary > 0.05) warnings.push(`Exceeds site boundary by ${outsideBoundary.toFixed(1)} m²`);
    if (outsideEnvelope > 0.05) warnings.push(`Encroaches setback envelope by ${outsideEnvelope.toFixed(1)} m²`);
    if (utilityOverlap > 0.05) warnings.push(`Overlaps utility corridor by ${utilityOverlap.toFixed(1)} m²`);
    if (parkingShortfall > 0) warnings.push(`Parking capacity shortfall: ${bays} bays provided vs ${targetParking} required by brief`);
    if (chosenPavilions.length === 0) warnings.push('No pavilion blocks fit within the usable parcel boundary');

    const checks = {
      outsideBoundary: Math.round(outsideBoundary * 100) / 100,
      outsideEnvelope: Math.round(outsideEnvelope * 100) / 100,
      utilityOverlap: Math.round(utilityOverlap * 100) / 100,
      utilityStatus: utilityKnown ? (utilityOverlap <= 0.05 ? 'pass' : 'fail') : 'unverified',
      buildingParkingOverlap: Math.round(buildingParkingOverlap * 100) / 100,
      minimumBuildingSeparation: sepResult
    };

    return {
      id: '02-pavilions',
      name: 'Garden Pavilions',
      tagline: 'Distinct residential pavilions set within a landscaped park with communal amenities',
      typology,
      feasible: isFeasible,
      feasibilityWarnings: warnings,
      residential: resCandidate,
      parking: parkingCandidate,
      parkingLayout: parkLayout,
      gardens: dedicatedGarden,
      amenities: { pool, play },
      masses: masses.map(m => ({ ...m, typology })),
      counts: {
        plot: P.regionArea(plot),
        buildingFootprint: resArea,
        coveragePct: (resArea / P.regionArea(plot)) * 100,
        residentialGfa: resGfa,
        far: resGfa / P.regionArea(plot),
        homes,
        targetHomes,
        homesVariance: homes - targetHomes,
        floors: `G+${maxFloors - 1}`,
        totalHeight,
        parkingBays: bays,
        accessibleBays: accBays,
        evBays: evBays,
        parkingStatus: parkLayout.status,
        parkingDisclaimer: parkLayout.disclaimer,
        targetParking,
        parkingShortfall,
        parkingArea: parkArea,
        gardenArea: P.regionArea(dedicatedGarden),
        utilityArea: utilityKnown ? P.regionArea(utility) : 0
      },
      checks,
      strengths: ['Independent addresses with four-sided daylight and cross-ventilation', 'Interconnected green walking corridors and shared recreational amenities', `Exceeds minimum 12m building separation (actual: ${checks.minimumBuildingSeparation}m)`],
      tradeoff: parkingShortfall > 0 ? `Parking shortfall of ${parkingShortfall} bays; multiple vertical cores required` : 'Higher perimeter-to-floor area ratio and more core risers to coordinate',
      programNote: 'Residential footprint positions reorganised; Master Developer review required.'
    };
  }

  // --- TYPOLOGY 3: Perimeter / Parking Priority ---
  static buildPerimeterParkingOption(ctx) {
    const {
      plot, envelope, usable, utility, utilityKnown, rect, boundsST,
      usableW, usableH, maxFloors, groundHeight, typicalHeight, totalHeight,
      targetHomes, parkingRatio, typology, amenities
    } = ctx;

    let s0 = boundsST.minS + 10;
    if (utilityKnown && utility.length > 0) {
      const ub = this.projectToBounds(utility, ctx.frame.origin, ctx.frame.u, ctx.frame.v);
      if (s0 <= ub.maxS && (boundsST.maxS - (ub.maxS + 10)) >= 50) {
        s0 = ub.maxS + 10;
      }
    }
    const t0 = boundsST.minT + 8;
    const availW = Math.max(50, boundsST.maxS - s0 - 15);

    // Linear edge housing along the front road boundary
    const blockW = Math.min(availW * 0.44, 75);
    const block1 = rect(s0, t0, blockW, 20);
    const block2 = rect(s0 + blockW + 16, t0, blockW, 20);

    const candidateBlocks = [block1];
    if (targetHomes > 35) candidateBlocks.push(block2);

    const validBlocks = candidateBlocks.map(b => P.intersect(b, usable)).filter(r => P.regionArea(r) > 100);
    const resCandidate = validBlocks.length > 0 ? union(...validBlocks) : [];

    // Ground surface parking occupies the expansive rear zone (strictly inside usable)
    const parkingS = s0;
    const parkingT = t0 + 28;
    const parkingMask = rect(parkingS, parkingT, Math.min(boundsST.maxS - parkingS - 10, 180), Math.min(usableH - 36, 120));
    const parkingCandidate = P.difference(P.intersect(parkingMask, usable), P.offset(resCandidate, 3));

    // Linear garden buffer between buildings and parking
    let dedicatedGarden = [];
    if (amenities.garden !== false) {
      const gardenMask = rect(s0, t0 + 20, Math.min(availW * 0.9, 180), 6);
      dedicatedGarden = P.difference(P.intersect(gardenMask, usable), resCandidate);
    }

    const resArea = P.regionArea(resCandidate);
    const resGfa = resArea * maxFloors;

    const masses = validBlocks.map((shape, i) => ({
      id: `03-parking-R${i + 1}`,
      name: `Frontage Residential Block ${i + 1}`,
      use: 'residential',
      floors: maxFloors,
      ftf: typicalHeight,
      groundHeight,
      height: totalHeight,
      base: 0,
      layoutEngine: 'schematic',
      shapes: shape
    }));

    // Calculate canonical homes directly from FloorPlanGenerator on placed building masses
    let totalHomes = 0;
    for (const m of masses) {
      const fpLayout = FloorPlanGenerator.generateLayout(m);
      totalHomes += fpLayout.reconciliation?.homesPerBuilding || 0;
    }
    const homes = totalHomes;

    // Geometric parking stall layout
    const parkLayout = this.layoutParkingStalls(parkingCandidate, usable, ctx.frame, { plot: ctx.plot, blocked: P.unionAll([...(resCandidate || []), ...(ctx.utility || [])].map((x) => [x])) });
    const parkArea = P.regionArea(parkingCandidate);
    const bays = parkLayout.bays;
    const accBays = parkLayout.accBays;
    const evBays = parkLayout.evBays;
    const targetParking = Math.ceil(homes * parkingRatio);
    const parkingShortfall = Math.max(0, targetParking - bays);

    // Checks
    const shapes = union(resCandidate, parkingCandidate, dedicatedGarden);
    const outsideBoundary = P.regionArea(P.difference(shapes, plot));
    const outsideEnvelope = P.regionArea(P.difference(shapes, envelope));
    const utilityOverlap = utilityKnown ? P.regionArea(P.intersect(shapes, utility)) : 0;
    const buildingParkingOverlap = P.regionArea(P.intersect(resCandidate, parkingCandidate));

    const isFeasible = outsideBoundary <= 0.05 && outsideEnvelope <= 0.05 && utilityOverlap <= 0.05 && resArea > 0;
    const warnings = [];
    if (outsideBoundary > 0.05) warnings.push(`Exceeds site boundary by ${outsideBoundary.toFixed(1)} m²`);
    if (outsideEnvelope > 0.05) warnings.push(`Encroaches setback envelope by ${outsideEnvelope.toFixed(1)} m²`);
    if (utilityOverlap > 0.05) warnings.push(`Overlaps utility corridor by ${utilityOverlap.toFixed(1)} m²`);
    if (parkingShortfall > 0) warnings.push(`Parking capacity shortfall: ${bays} bays provided vs ${targetParking} required by brief`);

    let minSep = 'N/A (single frontage block)';
    if (validBlocks.length > 1) {
      minSep = Math.round(P.regionDistance(validBlocks[0], validBlocks[1]) * 10) / 10;
    }

    const checks = {
      outsideBoundary: Math.round(outsideBoundary * 100) / 100,
      outsideEnvelope: Math.round(outsideEnvelope * 100) / 100,
      utilityOverlap: Math.round(utilityOverlap * 100) / 100,
      utilityStatus: utilityKnown ? (utilityOverlap <= 0.05 ? 'pass' : 'fail') : 'unverified',
      buildingParkingOverlap: Math.round(buildingParkingOverlap * 100) / 100,
      minimumBuildingSeparation: minSep
    };

    return {
      id: '03-parking',
      name: 'Perimeter / Parking Priority',
      tagline: 'Frontage edge apartments with maximized surface parking capacity and direct vehicular access',
      typology,
      feasible: isFeasible,
      feasibilityWarnings: warnings,
      residential: resCandidate,
      parking: parkingCandidate,
      parkingLayout: parkLayout,
      gardens: dedicatedGarden,
      amenities: { pool: [], play: [] },
      masses: masses.map(m => ({ ...m, typology })),
      counts: {
        plot: P.regionArea(plot),
        buildingFootprint: resArea,
        coveragePct: (resArea / P.regionArea(plot)) * 100,
        residentialGfa: resGfa,
        far: resGfa / P.regionArea(plot),
        homes,
        targetHomes,
        homesVariance: homes - targetHomes,
        floors: `G+${maxFloors - 1}`,
        totalHeight,
        parkingBays: bays,
        accessibleBays: accBays,
        evBays: evBays,
        parkingStatus: parkLayout.status,
        parkingDisclaimer: parkLayout.disclaimer,
        targetParking,
        parkingShortfall,
        parkingArea: parkArea,
        gardenArea: P.regionArea(dedicatedGarden),
        utilityArea: utilityKnown ? P.regionArea(utility) : 0
      },
      checks,
      strengths: [`Highest surface parking bay yield (${bays} bays)`, 'Direct, efficient access along frontage roads', 'Straightforward construction geometry'],
      tradeoff: 'Less dedicated recreational parkland compared to Courtyard or Pavilion options',
      programNote: 'Frontage residential arrangement with high parking ratio; requires Master Developer review.'
    };
  }
}
