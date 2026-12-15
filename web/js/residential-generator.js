// Boundary-Driven Residential Design Generator for REA Spacio
// Generates three distinct, genuine architectural typologies for ANY parcel boundary:
// 1. Courtyard Living (U-shaped block around shared courtyard garden)
// 2. Garden Pavilions (Standalone pavilion blocks with landscaped links and amenities)
// 3. Perimeter / Parking Priority (Frontage edge housing with maximized surface parking)
// All options adapt to irregular boundaries, respect setbacks and utility exclusions,
// run deterministic geometric checks, and produce editable Spacio massing objects.

import * as P from './poly.js';
import { sweepRegion } from './generate.js';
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
    const rawWingDepth = options.wingDepth ?? options.barDepth ?? options.buildingDepth;
    const wingDepth = Number.isFinite(Number(rawWingDepth)) ? Math.max(12, Math.min(18, Number(rawWingDepth))) : 16;
    const frontageDepth = Number.isFinite(Number(options.frontageDepth)) ? Math.max(14, Math.min(24, Number(options.frontageDepth))) : 20;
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
    const frame = this.computeOrientationFrame(plotRing, options.frontEdges);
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
      targetHomes, parkingRatio, wingDepth, frontageDepth, typology, amenities,
      frontEdges: Array.isArray(options.frontEdges) ? options.frontEdges : null,
      plotRing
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

  /** Frame along the road edge (the longest of `frontEdges`, indices into `ring`), else along the longest edge. */
  static computeOrientationFrame(ring, frontEdges = null) {
    let maxLen = -1;
    let bestStart = ring[0], bestEnd = ring[1];
    const n = ring.length;
    const roads = Array.isArray(frontEdges) ? frontEdges.filter((i) => Number.isInteger(i) && i >= 0 && i < n) : [];
    for (let i = 0; i < n; i++) {
      if (roads.length && !roads.includes(i)) continue;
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

  // --- Shared Plot-Adaptive Helpers ---
  static _rectContained(region, rectFn, xyFn, s, t, w, h) {
    if (w < 10 || h < 10) return null;
    const eps = 0.25;
    const pts = [
      xyFn(s + eps, t + eps),
      xyFn(s + w - eps, t + eps),
      xyFn(s + w - eps, t + h - eps),
      xyFn(s + eps, t + h - eps),
      xyFn(s + w / 2, t + h / 2),
    ];
    for (const pt of pts) {
      if (!P.inRegion(pt, region)) return null;
    }
    const cand = rectFn(s, t, w, h);
    if (P.regionArea(P.difference(cand, region)) < 0.005) return cand;
    return null;
  }

  /**
   * Largest axis-aligned rectangle in the road frame (u, v) inside [s0, s1] × [t0, t1]
   * that is strictly contained in `region` (difference < 0.05 m²).
   */
  static _fitRectInStrip(region, frame, rectFn, xyFn, s0, t0, s1, t1, axis = 's') {
    const w0 = s1 - s0, h0 = t1 - t0;
    if (w0 < 10 || h0 < 10) return null;
    const direct = this._rectContained(region, rectFn, xyFn, s0, t0, w0, h0);
    if (direct) return { shape: direct, s: s0, t: t0, w: w0, h: h0 };

    const clipped = P.intersect(rectFn(s0, t0, w0, h0), region);
    if (!clipped || !clipped.length || P.regionArea(clipped) < 100) return null;
    const cb = this.projectToBounds(clipped, frame.origin, frame.u, frame.v);
    const cs0 = Math.max(s0, cb.minS), cs1 = Math.min(s1, cb.maxS);
    const ct0 = Math.max(t0, cb.minT), ct1 = Math.min(t1, cb.maxT);

    // Try trimming inward along the primary axis first, then minor inset on cross axis
    const crossInsets = [0, 1, 2, 4];
    for (const ci of crossInsets) {
      const a0 = axis === 's' ? cs0 : ct0;
      const a1 = axis === 's' ? cs1 : ct1;
      const b0 = (axis === 's' ? ct0 : cs0) + ci;
      const b1 = (axis === 's' ? ct1 : cs1) - ci;
      if (b1 - b0 < 10) continue;
      // Binary-search symmetric / one-sided trim on the primary axis
      for (const [lFrac, rFrac] of [[0, 0], [0, 1], [1, 0], [0.5, 0.5]]) {
        let lo = 0, hi = Math.max(0, (a1 - a0) - 10);
        let best = null;
        for (let iter = 0; iter < 14; iter++) {
          const trim = iter === 0 ? 0 : (lo + hi) / 2;
          const na0 = a0 + trim * lFrac;
          const na1 = a1 - trim * rFrac;
          if (na1 - na0 < 10) { lo = trim; continue; }
          const rs = axis === 's' ? na0 : b0;
          const rt = axis === 's' ? b0 : na0;
          const rw = axis === 's' ? (na1 - na0) : (b1 - b0);
          const rh = axis === 's' ? (b1 - b0) : (na1 - na0);
          const hit = this._rectContained(region, rectFn, xyFn, rs, rt, rw, rh);
          if (hit) {
            best = { shape: hit, s: rs, t: rt, w: rw, h: rh };
            if (iter === 0) break;
            hi = trim;
          } else {
            lo = trim;
          }
        }
        if (best) return best;
      }
    }
    return null;
  }

  static _fpEval(width, depth, floors) {
    const fp = FloorPlanGenerator.generateLayout({ width, depth, floors });
    return {
      supported: Boolean(fp.supported),
      homes: fp.supported ? (fp.reconciliation?.homesPerBuilding || 0) : 0,
    };
  }

  static _fpSupportedBounds(depth, floors) {
    const small = this._fpEval(18, depth, floors);
    const med = this._fpEval(30, depth, floors);
    const large = this._fpEval(64, depth, floors);
    // Find max supported width for large (6/fl) and small (2/fl) buckets
    let maxSmallW = 14;
    for (let w = 14; w <= 59; w += 1) {
      const ev = this._fpEval(w, depth, floors);
      if (ev.supported && ev.homes === small.homes) maxSmallW = w;
    }
    let maxMedW = 0;
    if (med.supported && med.homes > small.homes) {
      for (let w = 22; w <= 59; w += 1) {
        const ev = this._fpEval(w, depth, floors);
        if (ev.supported && ev.homes === med.homes) maxMedW = w;
      }
    }
    let maxLargeW = 0;
    if (large.supported) {
      for (let w = 60; w <= 132; w += 2) {
        const ev = this._fpEval(w, depth, floors);
        if (ev.supported) maxLargeW = w;
      }
    }
    return {
      smallHomes: small.homes, maxSmallW,
      medHomes: maxMedW > 0 ? med.homes : 0, maxMedW,
      largeHomes: maxLargeW > 0 ? large.homes : 0, maxLargeW,
    };
  }

  /**
   * Partition a linear span [start, end] of building depth `depth` into FloorPlanGenerator-supported
   * rectangular segments separated by `gap` (0 for joined wings, 16 for detached frontage blocks),
   * scaling segment lengths with the span while stopping once `remainingHomes` is met.
   * No segment shorter than `minLen` is emitted.
   */
  static _planLinearSpan(start, end, depth, floors, remainingHomes, gap = 0, preferredMaxLen = 96, minLen = 14) {
    const totalLen = end - start;
    const effMin = Math.max(14, minLen);
    if (totalLen < effMin || remainingHomes <= 0) return [];
    const b = this._fpSupportedBounds(depth, floors);
    const capLarge = Math.min(preferredMaxLen, b.maxLargeW);
    const segs = [];
    let cursor = start;
    let rem = remainingHomes;

    while (rem > 0) {
      const avail = end - cursor;
      if (avail < effMin) break;
      const choices = [];
      if (b.largeHomes > 0 && avail >= Math.max(60, effMin) && capLarge >= Math.max(60, effMin)) {
        // When a single 60+ m block would block a second >= effMin block, prefer two medium blocks if they yield more homes
        const twoMedFits = b.medHomes > 0 && avail < 60 + gap + effMin && avail >= 2 * Math.max(22, effMin) + gap && 2 * b.medHomes > b.largeHomes && rem > b.largeHomes;
        if (!twoMedFits) {
          const needMore = rem > b.largeHomes * 1.15;
          let w = needMore ? Math.min(capLarge, Math.max(60, Math.floor((avail - gap) / Math.max(1, Math.ceil(rem / b.largeHomes))))) : Math.min(capLarge, Math.max(60, Math.min(avail, Math.round(avail * 0.72))));
          w = Math.max(Math.max(60, effMin), Math.min(capLarge, Math.min(avail, w)));
          choices.push({ len: w, homes: b.largeHomes });
        }
      }
      if (b.medHomes > 0 && avail >= Math.max(22, effMin) && b.maxMedW >= Math.max(22, effMin)) {
        const minMed = Math.max(22, effMin);
        const capForPair = avail >= 2 * minMed + gap ? Math.floor((avail - gap) / 2) : avail;
        const targetMed = avail >= 2 * minMed + gap && rem > b.medHomes ? Math.min(b.maxMedW, capForPair) : Math.min(b.maxMedW, Math.min(avail, Math.round(Math.min(b.maxMedW, Math.max(28, avail * 0.48)))));
        const w = Math.max(minMed, Math.min(b.maxMedW, Math.min(avail, targetMed)));
        choices.push({ len: w, homes: b.medHomes });
      }
      if (b.smallHomes > 0 && avail >= effMin && b.maxSmallW >= effMin) {
        const w = Math.max(effMin, Math.min(b.maxSmallW, Math.min(avail, Math.round(Math.min(b.maxSmallW, Math.max(effMin, avail * 0.45))))));
        choices.push({ len: w, homes: b.smallHomes });
      }
      if (!choices.length) break;

      let chosen = null;
      const maxYield = Math.max(...choices.map(c => c.homes));
      if (rem >= maxYield) {
        chosen = choices.find(c => c.homes === maxYield);
      } else {
        choices.sort((x, y) => Math.abs(rem - x.homes) - Math.abs(rem - y.homes));
        const best = choices[0];
        if (segs.length > 0 && Math.abs(rem - best.homes) >= rem) {
          break;
        }
        chosen = best;
      }

      segs.push({ s0: cursor, s1: cursor + chosen.len, homes: chosen.homes });
      cursor += chosen.len + gap;
      rem -= chosen.homes;
    }
    return segs;
  }

  /** Horizontal s-span of `region` across the vertical band [tA, tB] (intersection of top & bottom slices). */
  static _bandSafeS(region, frame, rectFn, uS0, uS1, tA, tB) {
    const pad = 2;
    const spanW = (uS1 - uS0) + 2 * pad;
    const sLo = P.intersect(region, rectFn(uS0 - pad, tA, spanW, Math.min(1.0, (tB - tA) * 0.4)));
    const sHi = P.intersect(region, rectFn(uS0 - pad, Math.max(tA, tB - Math.min(1.0, (tB - tA) * 0.4)), spanW, Math.min(1.0, (tB - tA) * 0.4)));
    if (!sLo.length || !sHi.length) return null;
    const bLo = this.projectToBounds(sLo, frame.origin, frame.u, frame.v);
    const bHi = this.projectToBounds(sHi, frame.origin, frame.u, frame.v);
    const minS = Math.max(bLo.minS, bHi.minS);
    const maxS = Math.min(bLo.maxS, bHi.maxS);
    return maxS > minS ? { minS, maxS } : null;
  }

  // --- TYPOLOGY 1: Courtyard Living ---
  static buildCourtyardOption(ctx) {
    const {
      plot, envelope, usable, utility, utilityKnown, frame, xy, rect, boundsST,
      usableW, usableH, maxFloors, groundHeight, typicalHeight, totalHeight,
      targetHomes, parkingRatio, wingDepth, typology, amenities
    } = ctx;

    const marginS = Math.min(6, Math.max(1.0, usableW * 0.025));
    const marginT = Math.min(6, Math.max(1.0, usableH * 0.025));
    let s0 = boundsST.minS + marginS;
    if (utilityKnown && utility.length > 0) {
      const ub = this.projectToBounds(utility, frame.origin, frame.u, frame.v);
      if (s0 <= ub.maxS && (boundsST.maxS - (ub.maxS + 6)) >= 44) {
        s0 = ub.maxS + 6;
      }
    }
    const t0 = boundsST.minT + marginT;
    const availW = Math.max(20, boundsST.maxS - s0 - marginS);
    const availH = Math.max(16, boundsST.maxT - t0 - marginT);

    // Size the courtyard zone directly from the usable area (no fixed 90 x 55 m caps).
    // Reserve the right flank for surface parking (scales with plot width).
    const parkFlankReserve = availW >= 72 ? Math.max(24, availW * 0.28) : (availW >= 54 ? Math.max(13, availW * 0.22) : (availW >= 46 ? 12 : 0));
    const zoneW = Math.max(Math.min(availW, 34), availW - parkFlankReserve - (parkFlankReserve > 0 ? 4 : 0));
    const zoneD = Math.max(Math.min(availH, wingDepth), availH * 0.86);

    // Keep wing depth within residential daylight bounds [12, 18] m (default 16 m from brief)
    const thickness = Math.max(12, Math.min(wingDepth, Math.floor((zoneW - 8) / 2)));

    // Follow the usable outline: blockZone = usable ∩ courtyardZone, opening swept out with sweepRegion (like generate.js u_block)
    const courtyardZone = rect(s0, t0, zoneW, zoneD);
    const blockZone = P.clean(P.intersect(usable, courtyardZone), 0.3);
    const innerHole = P.offset(blockZone, -thickness);
    const far = (usableW + usableH) * 2;
    const sweptOpening = P.regionArea(innerHole) > 10
      ? sweepRegion(innerHole, [frame.v[0] * far, frame.v[1] * far])
      : [];
    const uRegion = sweptOpening.length > 0 ? P.difference(blockZone, sweptOpening) : blockZone;
    const uBounds = uRegion.length > 0
      ? this.projectToBounds(uRegion, frame.origin, frame.u, frame.v)
      : { minS: s0, maxS: s0 + zoneW, minT: t0, maxT: t0 + zoneD };

    const uS0 = uBounds.minS, uS1 = uBounds.maxS;
    const uT0 = uBounds.minT, uT1 = uBounds.maxT;
    const armLen = Math.max(0, uT1 - (uT0 + thickness));

    const masses = [];
    const resShapeList = [];
    let currentHomes = 0;

    const tryAddMass = (name, region, stripS0, stripT0, stripS1, stripT1, axis) => {
      const fitted = this._fitRectInStrip(region, frame, rect, xy, stripS0, stripT0, stripS1, stripT1, axis);
      if (!fitted) return null;
      const candMass = {
        id: `01-court-R${masses.length + 1}`,
        name,
        use: 'residential',
        floors: maxFloors,
        ftf: typicalHeight,
        groundHeight,
        height: totalHeight,
        base: 0,
        layoutEngine: 'schematic',
        shapes: fitted.shape
      };
      const fp = FloorPlanGenerator.generateLayout(candMass);
      if (!fp.supported) return null;
      const gained = fp.reconciliation?.homesPerBuilding || 0;
      if (gained <= 0) return null;
      if (resShapeList.length > 0 && P.regionArea(P.intersect(fitted.shape, union(...resShapeList))) > 0.5) return null;
      resShapeList.push(...fitted.shape);
      masses.push(candMass);
      currentHomes += gained;
      return { fitted, gained };
    };

    // Place a courtyard arm ('west' or 'east') along [armT0, armT1] following the slanted/stepped outline of blockZone.
    // On slanted edges (e.g. trapezoid), steps each segment inward along s so it stays strictly inside usable/blockZone
    // while connecting to the road wing at armT0 and leaving the central courtyard open.
    const placeArm = (side, armT0, armT1, budgetHomes, southSpan, otherSideBoundS) => {
      const placed = [];
      const maxSpan = armT1 - armT0;
      if (maxSpan < 14 || budgetHomes <= 0) return placed;

      // Determine the actual maximum vertical reach on this side of blockZone (handles L-plots where east leg is shorter)
      let effT1 = armT1;
      const sideProbeS = side === 'west'
        ? [southSpan.minS, Math.min(southSpan.maxS, southSpan.minS + Math.max(thickness * 2.5, (southSpan.maxS - southSpan.minS) * 0.4))]
        : [Math.max(southSpan.minS, southSpan.maxS - Math.max(thickness * 2.5, (southSpan.maxS - southSpan.minS) * 0.4)), southSpan.maxS];
      const sideSlice = P.intersect(blockZone, rect(sideProbeS[0], armT0, Math.max(1, sideProbeS[1] - sideProbeS[0]), maxSpan));
      if (sideSlice.length) {
        const sb = this.projectToBounds(sideSlice, frame.origin, frame.u, frame.v);
        effT1 = Math.min(armT1, sb.maxT);
      }
      if (effT1 - armT0 < 14) return placed;

      // Check whether this side of blockZone is slanted (needs stepping) or vertical (straight arm)
      const bandBase = this._bandSafeS(blockZone, frame, rect, uS0, uS1, armT0, Math.min(effT1, armT0 + 20));
      const bandTop = this._bandSafeS(blockZone, frame, rect, uS0, uS1, Math.max(armT0, effT1 - 20), effT1);
      const slanted = bandBase && bandTop && (
        side === 'west' ? Math.abs(bandTop.minS - bandBase.minS) > 1.5 : Math.abs(bandTop.maxS - bandBase.maxS) > 1.5
      );
      const armPrefMax = slanted
        ? Math.min(40, Math.max(22, Math.round((effT1 - armT0) / 3)))
        : Math.min(110, Math.max(42, Math.round((effT1 - armT0) * 0.95)));

      const segs = this._planLinearSpan(armT0, effT1, thickness, maxFloors, budgetHomes, 0, armPrefMax);
      let prevPlaced = null;
      for (let i = 0; i < segs.length; i++) {
        if (currentHomes >= targetHomes && placed.length > 0) break;
        const seg = segs[i];
        const segLen = seg.s1 - seg.s0;
        const safe = this._bandSafeS(blockZone, frame, rect, uS0, uS1, seg.s0, seg.s1);
        if (!safe || safe.maxS - safe.minS < thickness) break;

        // Compute candidate s-start flush to the slanted/vertical side edge, sliding inward if needed to fit strictly inside blockZone
        let chosen = null;
        const stepS = 1.0;
        if (side === 'west') {
          const minAllowed = Math.max(safe.minS, prevPlaced ? prevPlaced.s - 0.5 : southSpan.minS);
          const maxAllowed = Math.min(safe.maxS - thickness, otherSideBoundS - thickness - 6);
          for (let candS = minAllowed; candS <= maxAllowed + 0.05; candS += stepS) {
            const hit = this._rectContained(blockZone, rect, xy, candS, seg.s0, thickness, segLen);
            if (hit) {
              // Ensure segment 0 touches the South wing and subsequent segments overlap/touch the previous segment
              if (i === 0 && (candS + thickness <= southSpan.minS + 1 || candS >= southSpan.maxS - 1)) continue;
              if (prevPlaced && (candS >= prevPlaced.s + thickness - 1 || candS + thickness <= prevPlaced.s + 1)) continue;
              chosen = { s: candS, t: seg.s0, w: thickness, h: segLen, shape: hit };
              break;
            }
          }
        } else {
          const maxStart = Math.min(safe.maxS - thickness, prevPlaced ? prevPlaced.s + 0.5 : southSpan.maxS - thickness);
          const minStart = Math.max(safe.minS, otherSideBoundS + 6);
          for (let candS = maxStart; candS >= minStart - 0.05; candS -= stepS) {
            const hit = this._rectContained(blockZone, rect, xy, candS, seg.s0, thickness, segLen);
            if (hit) {
              if (i === 0 && (candS + thickness <= southSpan.minS + 1 || candS >= southSpan.maxS - 1)) continue;
              if (prevPlaced && (candS >= prevPlaced.s + thickness - 1 || candS + thickness <= prevPlaced.s + 1)) continue;
              chosen = { s: candS, t: seg.s0, w: thickness, h: segLen, shape: hit };
              break;
            }
          }
        }

        // If exact segment length didn't fit at the slanted edge, try a slightly shorter step (down to 14 m)
        if (!chosen && segLen > 16) {
          for (const tryLen of [Math.max(14, Math.floor(segLen * 0.75)), 18, 16, 14]) {
            if (tryLen >= segLen) continue;
            const s2 = this._bandSafeS(blockZone, frame, rect, uS0, uS1, seg.s0, seg.s0 + tryLen);
            if (!s2 || s2.maxS - s2.minS < thickness) continue;
            const startS = side === 'west' ? s2.minS : (s2.maxS - thickness);
            const hit = this._rectContained(blockZone, rect, xy, startS, seg.s0, thickness, tryLen);
            if (hit) {
              chosen = { s: startS, t: seg.s0, w: thickness, h: tryLen, shape: hit };
              break;
            }
          }
        }

        if (!chosen) break;
        const label = side === 'west'
          ? (segs.length > 1 ? `Courtyard West Wing ${placed.length + 1}` : 'Courtyard West Wing')
          : (segs.length > 1 ? `Courtyard East Wing ${placed.length + 1}` : 'Courtyard East Wing');
        const added = tryAddMass(label, blockZone, chosen.s, chosen.t, chosen.s + chosen.w, chosen.t + chosen.h, 't');
        if (!added) break;
        prevPlaced = added.fitted;
        placed.push(added.fitted);
      }
      return placed;
    };

    // 1. South wing along the road edge (first arm of the U, clipped to actual usable band at uT0..uT0+thickness)
    const southBand = this._bandSafeS(blockZone, frame, rect, uS0, uS1, uT0, uT0 + thickness) || { minS: uS0, maxS: uS1 };
    const southS0 = southBand.minS, southS1 = southBand.maxS;
    const prefSouthMax = Math.min(120, Math.max(60, Math.round((southS1 - southS0) * 0.95)));
    const canFormU = armLen >= 14 && (southS1 - southS0) >= 2 * thickness + 6;
    // Balanced 3-arm U: ~1/3 budget on South road wing, ~1/3 West arm, ~1/3 East arm
    const southTarget = (canFormU && targetHomes > 15) ? Math.max(7, Math.floor(targetHomes * 0.36)) : targetHomes;
    let southSegs;
    if (canFormU && (southS1 - southS0) <= 44 && this._fpEval(southS1 - southS0, thickness, maxFloors).supported) {
      // Compact U: one full-width road wing connecting both West & East arms
      southSegs = [{ s0: southS0, s1: southS1, homes: this._fpEval(southS1 - southS0, thickness, maxFloors).homes }];
    } else {
      southSegs = this._planLinearSpan(southS0, southS1, thickness, maxFloors, southTarget, 0, prefSouthMax);
    }
    const southPlaced = [];
    southSegs.forEach((seg, idx) => {
      const label = southSegs.length > 1 ? `Courtyard South Wing ${idx + 1}` : 'Courtyard South Wing';
      const res = tryAddMass(label, blockZone, seg.s0, uT0, seg.s1, uT0 + thickness, 's');
      if (res) southPlaced.push(res.fitted);
    });
    // If southSegs stopped short of southS1 while canFormU is true and more homes are needed, extend South wing so East arm attaches cleanly
    let southEnd = southPlaced.length > 0 ? Math.max(...southPlaced.map(f => f.s + f.w)) : southS0;
    if (canFormU && targetHomes > 15 && southS1 - southEnd >= 14) {
      const bridgeSegs = this._planLinearSpan(southEnd, southS1, thickness, maxFloors, Math.max(7, targetHomes - currentHomes), 0, prefSouthMax);
      bridgeSegs.forEach((seg, idx) => {
        if (currentHomes >= targetHomes && southS1 - southEnd < thickness) return;
        const res = tryAddMass(`Courtyard South Extension ${idx + 1}`, blockZone, seg.s0, uT0, seg.s1, uT0 + thickness, 's');
        if (res) {
          southPlaced.push(res.fitted);
          southEnd = Math.max(southEnd, res.fitted.s + res.fitted.w);
        }
      });
    }

    const southSpan = southPlaced.length > 0
      ? { minS: Math.min(...southPlaced.map(f => f.s)), maxS: Math.max(...southPlaced.map(f => f.s + f.w)) }
      : { minS: southS0, maxS: southS1 };

    // 2. Both West and East arms (a U needs both arms whenever armLen >= 14 m and targetHomes > 15)
    let westPlaced = [];
    let eastPlaced = [];
    if (canFormU && targetHomes > 15) {
      const midS = (southSpan.minS + southSpan.maxS) / 2;
      const remAfterSouth = Math.max(14, targetHomes - currentHomes);
      const westBudget = Math.max(7, Math.ceil(remAfterSouth * 0.5));
      westPlaced = placeArm('west', uT0 + thickness, uT1, westBudget, southSpan, midS + thickness / 2);
      const westMaxInnerS = westPlaced.length > 0 ? Math.max(...westPlaced.map(f => f.s + f.w)) : southSpan.minS + thickness;
      const eastBudget = Math.max(7, targetHomes - currentHomes);
      eastPlaced = placeArm('east', uT0 + thickness, uT1, eastBudget, southSpan, westMaxInnerS);
    }

    // 3. If targetHomes is still not met, close the rear of the U into a full courtyard ring (NEVER place loose blocks inside the garden!)
    let northPlaced = [];
    if (currentHomes < targetHomes && westPlaced.length > 0 && eastPlaced.length > 0) {
      const westTopT = Math.max(...westPlaced.map(f => f.t + f.h));
      const eastTopT = Math.max(...eastPlaced.map(f => f.t + f.h));
      const ringT1 = Math.min(westTopT, eastTopT);
      const ringT0 = ringT1 - thickness;
      // Require >= 16 m clear courtyard garden depth between South wing and North closing bar
      if (ringT0 - (uT0 + thickness) >= 16) {
        const westInnerAtTop = Math.max(...westPlaced.filter(f => f.t + f.h > ringT0 + 0.5).map(f => f.s + f.w));
        const eastInnerAtTop = Math.min(...eastPlaced.filter(f => f.t + f.h > ringT0 + 0.5).map(f => f.s));
        const ringS0 = westInnerAtTop;
        const ringS1 = eastInnerAtTop;
        const ringGapW = ringS1 - ringS0;
        if (ringGapW >= 14) {
          // Close the U into a full perimeter courtyard ring spanning 100% of ringS0..ringS1 (never a partial stub)
          const bRing = this._fpSupportedBounds(thickness, maxFloors);
          const maxBarW = Math.min(115, bRing.maxLargeW || bRing.maxSmallW || 40);
          const nBars = Math.max(1, Math.ceil(ringGapW / maxBarW));
          const barW = ringGapW / nBars;
          const barEv = this._fpEval(barW, thickness, maxFloors);
          // Only close the ring if every bar is FloorPlanGenerator-supported and closing brings homes closer to targetHomes (or within +15%)
          const ringGain = barEv.supported ? barEv.homes * nBars : 0;
          const curErr = Math.abs(targetHomes - currentHomes);
          const closedErr = Math.abs(targetHomes - (currentHomes + ringGain));
          if (ringGain > 0 && (closedErr <= curErr || (currentHomes + ringGain) <= targetHomes * 1.15)) {
            for (let bi = 0; bi < nBars; bi++) {
              const bs0 = ringS0 + bi * barW;
              const bs1 = bi === nBars - 1 ? ringS1 : ringS0 + (bi + 1) * barW;
              const label = nBars > 1 ? `Courtyard North Wing ${bi + 1}` : 'Courtyard North Wing';
              const res = tryAddMass(label, blockZone, bs0, ringT0, bs1, ringT1, 's');
              if (res) northPlaced.push(res.fitted);
            }
          }
        }
      }
    }

    const resCandidate = resShapeList.length > 0 ? union(...resShapeList) : [];
    const resArea = P.regionArea(resCandidate);
    const resGfa = resArea * maxFloors;

    // Inner courtyard garden strictly framed between West arm, East arm, South wing, and (if closed) North wing
    let dedicatedGarden = [];
    if (amenities.garden !== false) {
      let gardenBase = P.regionArea(innerHole) > 10 ? P.intersect(innerHole, usable) : [];
      if (westPlaced.length > 0 && eastPlaced.length > 0) {
        const gMinS = Math.max(...westPlaced.map(f => f.s + f.w)) + 1.5;
        const gMaxS = Math.min(...eastPlaced.map(f => f.s)) - 1.5;
        const gMinT = uT0 + thickness + 1.5;
        const gMaxT = northPlaced.length > 0
          ? (Math.min(...northPlaced.map(f => f.t)) - 1.5)
          : (Math.max(Math.max(...westPlaced.map(f => f.t + f.h)), Math.max(...eastPlaced.map(f => f.t + f.h))) - 1.5);
        if (gMaxS - gMinS >= 4 && gMaxT - gMinT >= 4) {
          gardenBase = P.intersect(rect(gMinS, gMinT, gMaxS - gMinS, gMaxT - gMinT), blockZone);
        }
      }
      dedicatedGarden = gardenBase.length ? P.difference(gardenBase, P.offset(resCandidate, 1.5)) : [];
    }

    // Surface parking on the flank (scales with usable width/depth, strictly inside usable, zero overlap with buildings)
    const resBounds = resCandidate.length > 0 ? this.projectToBounds(resCandidate, frame.origin, frame.u, frame.v) : uBounds;
    const parkStartS = Math.min(boundsST.maxS - 12, Math.max(uS1 + 6, resBounds.maxS + 6));
    const parkW = Math.max(0, boundsST.maxS - parkStartS - marginS);
    const parkH = Math.max(0, boundsST.maxT - t0 - marginT);
    const parkingMask = (parkW >= 12 && parkH >= 12) ? rect(parkStartS, t0, parkW, parkH) : [];
    const parkingCandidate = parkingMask.length ? P.difference(P.intersect(parkingMask, usable), P.offset(resCandidate, 1.5)) : [];

    // Canonical homes directly from FloorPlanGenerator on placed building masses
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
      plot, envelope, usable, utility, utilityKnown, frame, xy, rect, boundsST,
      usableW, usableH, maxFloors, groundHeight, typicalHeight, totalHeight,
      targetHomes, parkingRatio, wingDepth, typology, amenities
    } = ctx;

    const marginS = Math.min(6, Math.max(1.0, usableW * 0.025));
    const marginT = Math.min(6, Math.max(1.0, usableH * 0.025));
    let s0 = boundsST.minS + marginS;
    if (utilityKnown && utility.length > 0) {
      const ub = this.projectToBounds(utility, frame.origin, frame.u, frame.v);
      if (s0 <= ub.maxS && (boundsST.maxS - (ub.maxS + 8)) >= 48) {
        s0 = ub.maxS + 8;
      }
    }
    const t0 = boundsST.minT + marginT;
    const availW = Math.max(20, boundsST.maxS - s0 - marginS);
    const availH = Math.max(16, boundsST.maxT - t0 - marginT);

    // Residential daylight depth (12–18 m from brief; 18 m gives 4-home point blocks when plot height allows)
    const bH = availH >= 20 ? 18 : Math.max(14, Math.min(18, Math.floor(availH - 1)));
    // Separation strictly >= 16 m, scaling gently on large plots
    const sep = availW >= 160 ? Math.max(16, Math.min(22, Math.round(availW * 0.08))) : 16;
    // Reserve a right flank for surface parking on medium/large plots
    const parkFlank = availW >= 95 ? Math.max(22, Math.round(availW * 0.24)) : (availW >= 65 ? 14 : 0);
    const gridMaxS = boundsST.maxS - marginS - parkFlank - (parkFlank > 0 ? 5 : 0);
    const gridMaxT = boundsST.maxT - marginT;
    const gridW = Math.max(18, gridMaxS - s0);
    // Pavilion length grows cleanly with the plot while guaranteeing >= 2 columns on medium plots (e.g. 110x80)
    const targetCols = gridW >= 110 ? Math.max(3, Math.floor((gridW + sep) / (32 + sep))) : (gridW >= 60 ? 2 : 1);
    const maxWForCols = Math.floor((gridW - (targetCols - 1) * sep) / targetCols);
    const bW = Math.max(16, Math.min(36, Math.min(maxWForCols, Math.round(availW * 0.14 + 13))));

    // Build dynamic pavilion grid across usable (tested with P.inRegion + full containment, never fixed 4 slots)
    const fullYield = this._fpEval(bW, bH, maxFloors);
    const smallW = Math.min(bW, 18);
    const smallYield = this._fpEval(smallW, bH, maxFloors);

    const gridCells = [];
    for (let t = t0; t + bH <= gridMaxT + 0.05; t += bH + sep) {
      for (let s = s0; s + bW <= gridMaxS + 0.05; s += bW + sep) {
        const cand = this._rectContained(usable, rect, xy, s, t, bW, bH);
        if (cand) gridCells.push({ s, t, w: bW, h: bH, shape: cand });
      }
    }
    // On compact plots where 2 full pavilions don't fit in a row, check if a smaller companion pavilion fits at >= 16 m separation
    if (gridCells.length === 1 && (boundsST.maxS - marginS) - (s0 + bW + sep) >= 14) {
      const remW = Math.min(smallW, Math.floor((boundsST.maxS - marginS) - (s0 + bW + sep)));
      const cand2 = this._rectContained(usable, rect, xy, s0 + bW + sep, t0, remW, bH);
      if (cand2) gridCells.push({ s: s0 + bW + sep, t: t0, w: remW, h: bH, shape: cand2 });
    }
    // Fallback if gridMaxS was slightly tight on small plots: scan entire usable width
    if (gridCells.length === 0) {
      for (let t = t0; t + bH <= gridMaxT + 0.05; t += bH + sep) {
        for (let s = s0; s + smallW <= boundsST.maxS - marginS + 0.05; s += smallW + sep) {
          const cand = this._rectContained(usable, rect, xy, s, t, smallW, bH);
          if (cand) gridCells.push({ s, t, w: smallW, h: bH, shape: cand });
        }
      }
    }

    // Place pavilions until targetHomes is met (tuning the last pavilion size when smaller hits target closer)
    const chosenPavilions = [];
    const chosenCells = [];
    let currentHomes = 0;

    for (const cell of gridCells) {
      const rem = targetHomes - currentHomes;
      if (rem <= 0) break;

      const cellHomes = (cell.w === bW ? fullYield.homes : smallYield.homes) || 7;
      // Consider a compact final pavilion if it lands strictly closer to targetHomes
      let pickShape = cell.shape;
      let pickW = cell.w;
      let pickHomes = cellHomes;

      if (chosenPavilions.length > 0 && rem < cellHomes) {
        if (smallYield.supported && smallYield.homes > 0 && Math.abs(rem - smallYield.homes) < Math.abs(rem - cellHomes) && Math.abs(rem - smallYield.homes) < rem) {
          const compact = this._rectContained(usable, rect, xy, cell.s, cell.t, smallW, cell.h);
          if (compact) {
            pickShape = compact;
            pickW = smallW;
            pickHomes = smallYield.homes;
          }
        } else if (Math.abs(rem - cellHomes) >= rem) {
          // Stopping here is closer to targetHomes than adding another full pavilion
          break;
        }
      }

      // Verify >= 16 m separation from all already chosen pavilions
      const tooClose = chosenPavilions.some(p => P.regionDistance(p, pickShape) < 15.95);
      if (tooClose) continue;

      chosenPavilions.push(pickShape);
      chosenCells.push({ ...cell, w: pickW });
      currentHomes += pickHomes;
    }

    const resCandidate = chosenPavilions.length > 0 ? union(...chosenPavilions) : [];

    let minSep = Infinity;
    for (let i = 0; i < chosenPavilions.length; i++) {
      for (let j = i + 1; j < chosenPavilions.length; j++) {
        minSep = Math.min(minSep, P.regionDistance(chosenPavilions[i], chosenPavilions[j]));
      }
    }
    const sepResult = Number.isFinite(minSep) ? Math.round(minSep * 10) / 10 : (chosenPavilions.length <= 1 ? 'N/A (single pavilion block)' : 16.0);

    // Communal Amenities placed in the landscaped corridors between pavilions (strictly inside usable)
    const resBounds = resCandidate.length > 0 ? this.projectToBounds(resCandidate, frame.origin, frame.u, frame.v) : { minS: s0, maxS: s0 + bW, minT: t0, maxT: t0 + bH };
    const gardenCenterS = s0 + Math.min(bW + 2, (resBounds.maxS - s0) * 0.45);
    const gardenCenterT = t0 + bH + 2;

    let dedicatedGarden = [];
    if (amenities.garden !== false) {
      const gardenMask = rect(resBounds.minS, resBounds.minT, Math.max(20, resBounds.maxS - resBounds.minS), Math.max(16, resBounds.maxT - resBounds.minT));
      dedicatedGarden = P.difference(P.intersect(gardenMask, usable), P.offset(resCandidate, 2));
    }

    let pool = [];
    if (amenities.pool !== false) {
      const poolCand = P.difference(P.intersect(rect(gardenCenterS + 4, gardenCenterT + 3, 22, 8), usable), P.offset(resCandidate, 2));
      if (P.regionArea(poolCand) >= 40) pool = poolCand;
    }

    let play = [];
    if (amenities.play !== false) {
      const playCand = P.difference(P.intersect(rect(gardenCenterS + 30, gardenCenterT + 2, 16, 12), usable), P.offset(union(resCandidate, pool), 2));
      if (P.regionArea(playCand) >= 40) play = playCand;
    }

    // Parking strictly within remaining usable flank (scales with plot, zero building/amenity overlap)
    const parkingS = Math.min(boundsST.maxS - 14, resBounds.maxS + 6);
    const parkingW = Math.max(0, boundsST.maxS - parkingS - marginS);
    const parkingH = Math.max(0, boundsST.maxT - t0 - marginT);
    const parkingMask = (parkingW >= 12 && parkingH >= 12) ? rect(parkingS, t0, parkingW, parkingH) : [];
    const reservedAmenities = union(resCandidate, dedicatedGarden, pool, play);
    const parkingCandidate = parkingMask.length ? P.difference(P.intersect(parkingMask, usable), P.offset(reservedAmenities, 1.5)) : [];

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
      strengths: ['Independent addresses with four-sided daylight and cross-ventilation', 'Interconnected green walking corridors and shared recreational amenities', `Exceeds minimum 16m building separation (actual: ${checks.minimumBuildingSeparation}m)`],
      tradeoff: parkingShortfall > 0 ? `Parking shortfall of ${parkingShortfall} bays; multiple vertical cores required` : 'Higher perimeter-to-floor area ratio and more core risers to coordinate',
      programNote: 'Residential footprint positions reorganised; Master Developer review required.'
    };
  }

  // --- TYPOLOGY 3: Perimeter / Parking Priority ---
  static buildPerimeterParkingOption(ctx) {
    const {
      plot, envelope, usable, utility, utilityKnown, frame, xy, rect, boundsST,
      usableW, usableH, maxFloors, groundHeight, typicalHeight, totalHeight,
      targetHomes, parkingRatio, frontageDepth, typology, amenities
    } = ctx;

    const marginS = Math.min(8, Math.max(1.5, usableW * 0.03));
    const marginT = Math.min(8, Math.max(1.5, usableH * 0.03));
    let s0 = boundsST.minS + marginS;
    if (utilityKnown && utility.length > 0) {
      const ub = this.projectToBounds(utility, frame.origin, frame.u, frame.v);
      if (s0 <= ub.maxS && (boundsST.maxS - (ub.maxS + 8)) >= 44) {
        s0 = ub.maxS + 8;
      }
    }
    const t0 = boundsST.minT + marginT;
    const sEnd = boundsST.maxS - marginS;
    const availW = Math.max(16, sEnd - s0);
    const blockDepth = Math.min(frontageDepth, Math.max(12, Math.floor(usableH - 2 * marginT)));
    const gap = 16;

    const validBlocks = [];
    const masses = [];
    let currentHomes = 0;
    // Minimum block length (medium floor-plan module, >= 28 m) to prevent tiny leftover fragments
    const minBlockLen = 28;

    const tryAddFrontage = (sA, tA, sB, tB, axis = 's', labelPrefix = 'Frontage Residential Block', reqMinLen = minBlockLen) => {
      const fitted = this._fitRectInStrip(usable, frame, rect, xy, sA, tA, sB, tB, axis);
      if (!fitted) return 0;
      if (Math.max(fitted.w, fitted.h) < reqMinLen - 0.1) return 0;
      const candMass = {
        id: `03-parking-R${masses.length + 1}`,
        name: `${labelPrefix} ${masses.length + 1}`,
        use: 'residential',
        floors: maxFloors,
        ftf: typicalHeight,
        groundHeight,
        height: totalHeight,
        base: 0,
        layoutEngine: 'schematic',
        shapes: fitted.shape
      };
      const fp = FloorPlanGenerator.generateLayout(candMass);
      if (!fp.supported) return 0;
      const gained = fp.reconciliation?.homesPerBuilding || 0;
      if (gained <= 0) return 0;
      if (validBlocks.length > 0 && validBlocks.some(b => P.regionDistance(b, fitted.shape) < gap - 0.1)) return 0;
      validBlocks.push(fitted.shape);
      masses.push(candMass);
      currentHomes += gained;
      return gained;
    };

    // Place as many frontage blocks along the road edge as fit with the 16 m gap rule (depth unchanged, length >= 28 m),
    // stopping once targetHomes is met.
    const frontBand = this._bandSafeS(usable, frame, rect, s0, sEnd, t0, t0 + blockDepth) || { minS: s0, maxS: sEnd };
    const fS0 = Math.max(s0, frontBand.minS), fS1 = Math.min(sEnd, frontBand.maxS);
    const prefMax = Math.min(100, Math.max(60, Math.round((fS1 - fS0) * 0.62)));
    const frontMin = (fS1 - fS0) >= minBlockLen ? minBlockLen : 14;
    const frontSegs = this._planLinearSpan(fS0, fS1, blockDepth, maxFloors, targetHomes, gap, prefMax, frontMin);
    for (const seg of frontSegs) {
      if (currentHomes >= targetHomes) break;
      tryAddFrontage(seg.s0, t0, seg.s1, t0 + blockDepth, 's', 'Frontage Residential Block', frontMin);
    }

    // If the front edge is full and targetHomes still requires more homes on a deep plot,
    // extend along the rear & west perimeter edges (same depth, 16 m gap, minimum 28 m length) while keeping
    // the east flank open so the central surface parking court retains a clear driveway to the plot boundary.
    const tEnd = boundsST.maxT - marginT;
    const rearT0 = tEnd - blockDepth;
    const canRear = (rearT0 - (t0 + blockDepth)) >= Math.max(gap, 22);
    let placedRear = false;
    if (currentHomes < targetHomes && canRear) {
      const rearBand = this._bandSafeS(usable, frame, rect, s0, sEnd, rearT0, tEnd);
      if (rearBand && rearBand.maxS - rearBand.minS >= minBlockLen) {
        const rS0 = Math.max(s0, rearBand.minS), rS1 = Math.min(sEnd, rearBand.maxS);
        const rearPrefMax = Math.min(100, Math.max(60, Math.round((rS1 - rS0) * 0.62)));
        const rearSegs = this._planLinearSpan(rS0, rS1, blockDepth, maxFloors, targetHomes - currentHomes, gap, rearPrefMax, minBlockLen);
        for (const seg of rearSegs) {
          if (currentHomes >= targetHomes) break;
          if (tryAddFrontage(seg.s0, rearT0, seg.s1, tEnd, 's', 'Perimeter Residential Block', minBlockLen) > 0) {
            placedRear = true;
          }
        }
      }
    }
    const sideT0 = t0 + blockDepth + gap;
    const sideT1 = (placedRear ? rearT0 : tEnd) - gap;
    let placedWest = false;
    if (currentHomes < targetHomes && sideT1 - sideT0 >= minBlockLen && (sEnd - s0) >= blockDepth + 55) {
      const sidePrefMax = Math.min(96, Math.max(60, Math.round((sideT1 - sideT0) * 0.72)));
      const westSegs = this._planLinearSpan(sideT0, sideT1, blockDepth, maxFloors, targetHomes - currentHomes, gap, sidePrefMax, minBlockLen);
      for (const seg of westSegs) {
        if (currentHomes >= targetHomes) break;
        const wb = this._bandSafeS(usable, frame, rect, s0, sEnd, seg.s0, seg.s1);
        const ws = wb ? Math.max(s0, wb.minS) : s0;
        if (tryAddFrontage(ws, seg.s0, ws + blockDepth, seg.s1, 't', 'Perimeter West Block', minBlockLen) > 0) {
          placedWest = true;
        }
      }
    }

    const resCandidate = validBlocks.length > 0 ? union(...validBlocks) : [];

    // Ground surface parking occupies the expansive rear/central court (no 180 x 120 m cap, strictly inside usable)
    const parkingS = placedWest ? (s0 + blockDepth + 6) : s0;
    const parkingT = t0 + blockDepth + 8;
    const parkingMaxT = placedRear ? (rearT0 - 6) : (boundsST.maxT - marginT);
    const parkingMask = (sEnd - parkingS >= 12 && parkingMaxT - parkingT >= 12)
      ? rect(parkingS, parkingT, sEnd - parkingS, parkingMaxT - parkingT)
      : [];
    const parkingCandidate = parkingMask.length
      ? P.difference(P.intersect(parkingMask, usable), P.offset(resCandidate, 3))
      : [];

    // Linear garden buffer between frontage buildings and parking
    let dedicatedGarden = [];
    if (amenities.garden !== false && (sEnd - s0) >= 12) {
      const gardenMask = rect(s0, t0 + blockDepth, sEnd - s0, 6);
      dedicatedGarden = P.difference(P.intersect(gardenMask, usable), P.offset(resCandidate, 0.5));
    }

    const resArea = P.regionArea(resCandidate);
    const resGfa = resArea * maxFloors;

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
      let bestSep = Infinity;
      for (let i = 0; i < validBlocks.length; i++) {
        for (let j = i + 1; j < validBlocks.length; j++) {
          bestSep = Math.min(bestSep, P.regionDistance(validBlocks[i], validBlocks[j]));
        }
      }
      minSep = Math.round(bestSep * 10) / 10;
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
