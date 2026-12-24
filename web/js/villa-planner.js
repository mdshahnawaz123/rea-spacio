// Villa & Townhouse Line Generator + Masterplan Villa Plot Subdivision.
// Supports Detached Villas, Semi-Detached Twin Villas (0 m party wall), and Attached Townhouse Rows
// with front setback offset, side setback gap, rear private garden, optional upper-floor step-back,
// connected internal access roads + perpendicular spine road(s) to the public road edge, and sub-plot parcels.
import * as P from './poly.js';
import { uid } from './model.js';
import { buildable, plotRegion, plotArea } from './sitecalc.js';
import { roadFrameAngle, plotRing } from './plot-edit.js';
import { createSteppedUpperMass } from './building-offset.js';
import { frontEdge, edgeNormal, housePlan } from './villa-plan.js';

const r2 = (v) => Math.round(v * 100) / 100;

export const VILLA_MODES = {
  detached: {
    label: 'Detached villas',
    unitWidth: 12,
    unitDepth: 14,
    sideGap: 4,
    frontOffset: 5,
    rearGarden: 5,
    floors: 2,
    ftf: 3.5,
    clusterSize: 1,
    upperStepback: 0,
  },
  twin: {
    label: 'Semi-detached / twin villas',
    unitWidth: 9.5,
    unitDepth: 13.5,
    sideGap: 4,
    frontOffset: 4.5,
    rearGarden: 4.5,
    floors: 2,
    ftf: 3.5,
    clusterSize: 2,
    upperStepback: 0,
  },
  townhouse: {
    label: 'Attached townhouse row',
    unitWidth: 7.5,
    unitDepth: 13,
    sideGap: 4,
    frontOffset: 4,
    rearGarden: 5,
    floors: 2,
    ftf: 3.4,
    clusterSize: 4,
    upperStepback: 0,
  },
};

function rectFromFrame(origin, u, n, s0, s1, d0, d1) {
  const pt = (s, d) => [
    r2(origin[0] + u[0] * s + n[0] * d),
    r2(origin[1] + u[1] * s + n[1] * d),
  ];
  return P.ccw([pt(s0, d0), pt(s1, d0), pt(s1, d1), pt(s0, d1)]);
}

function insideRegion(ring, region) {
  if (!region || !region.length) return true;
  return P.regionArea(P.difference([{ outer: ring, holes: [] }], region)) < 0.08;
}

/**
 * Generate detached villas, twin villas, or attached townhouse rows along any 2D polyline `points`.
 * Each unit is placed perpendicular to the line at `frontOffset` m on `side` ('left' or 'right'),
 * with its own private sub-plot polygon and optional recessed upper-floor mass (`upperStepback > 0`).
 * For townhouses, clusters require at least 2 adjacent homes (never leaves a 1-home townhouse stub).
 */
export function generateVillasAlongPath(points, opts = {}) {
  const modeKey = VILLA_MODES[opts.mode] ? opts.mode : 'detached';
  const preset = VILLA_MODES[modeKey];
  const unitWidth = Math.max(4, Number(opts.unitWidth) || preset.unitWidth);
  const unitDepth = Math.max(5, Number(opts.unitDepth) || preset.unitDepth);
  const sideGap = Math.max(0, Number.isFinite(Number(opts.sideGap)) ? Number(opts.sideGap) : preset.sideGap);
  const frontOffset = Math.max(0, Number.isFinite(Number(opts.frontOffset)) ? Number(opts.frontOffset) : preset.frontOffset);
  const rearGarden = Math.max(0, Number.isFinite(Number(opts.rearGarden)) ? Number(opts.rearGarden) : preset.rearGarden);
  const floors = Math.max(1, Math.min(4, Math.round(Number(opts.floors) || preset.floors)));
  const ftf = Math.max(2.6, Math.min(5.0, Number(opts.ftf) || preset.ftf));
  const clusterSize = modeKey === 'detached'
    ? 1
    : modeKey === 'twin'
      ? 2
      : Math.max(2, Math.min(12, Math.round(Number(opts.clusterSize) || preset.clusterSize)));
  const minCluster = modeKey === 'townhouse' ? 2 : 1;
  const upperStepback = Math.max(0, Number(opts.upperStepback) || 0);
  const sideSign = opts.side === 'right' ? -1 : 1;
  const clipRegion = opts.clipToBuildable ? opts.buildableRegion : null;
  const plotClip = opts.plotRegion || null;
  const subPlotClip = opts.subPlotClipRegion || plotClip;
  const tagVillaPlan = !!opts.tagVillaPlan;
  const startIdx = opts.startIndex || 1;
  // rooms (villa-plan.js): asked for with opts.beds; without it a house is an outline as before
  const wish = opts.beds ? { v: 1, beds: Math.max(3, Math.min(6, Math.round(Number(opts.beds)))), maid: opts.maid !== false, driver: !!opts.driver, garage: Math.max(0, Math.min(2, Math.round(Number(opts.garage) || 0))), pool: !!opts.pool } : null;
  const plan = (m, normal, rIdx, last, more = {}) => {
    if (!wish) return m;
    // neighbours in a row are mirrored: stairs and service sides stand back to back; a shared wall has no window
    const front = frontEdge(m.shapes, normal), e = m.shapes[0].outer, a = e[front], b = e[(front + 1) % e.length], along = (b[0] - a[0]) * more.u[0] + (b[1] - a[1]) * more.u[1] > 0, party = along ? [rIdx > 0, !last] : [!last, rIdx > 0];
    const odd = (modeKey === 'detached' ? unitNum : rIdx) % 2 === 1; m.homePlan = { ...wish, front, mirror: along ? odd : !odd, party, front_m: r2(frontOffset), rear_m: r2(rearGarden), ...(upperStepback > 0.05 && floors >= 2 ? { step: r2(upperStepback) } : {}), ...(more.inset ? { inset: r2(more.inset) } : {}), ...(more.level ? { level: more.level } : {}), of: floors };
    // the bays that really stand on the plot of a planned house
    if (m.plotBays != null) { const h = housePlan({ ...m, plotBays: 3 }); if (h.ok) m.plotBays = h.cars; }
    return m;
  };
  // cars park in front of the house: 2.5 m a bay across its width, when the front garden is a bay deep
  const plotBays = frontOffset >= 5 ? Math.min(3, Math.floor(unitWidth / 2.5)) : 0;

  if (!Array.isArray(points) || points.length < 2) {
    return { masses: [], subPlots: [], summary: { villaCount: 0, clusterCount: 0, totalGfa: 0, avgVillaGfa: 0, avgPlotArea: 0, mode: modeKey } };
  }

  const masses = [];
  const subPlots = [];
  let unitNum = startIdx;
  let clusterCount = 0;

  for (let segIdx = 0; segIdx < points.length - 1; segIdx++) {
    const a = points[segIdx], b = points[segIdx + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < unitWidth * minCluster) continue;
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const n = [-u[1] * sideSign, u[0] * sideSign];

    const halfGap = sideGap / 2;
    let cursor = halfGap;
    while (cursor + unitWidth * minCluster <= L - halfGap + 0.01) {
      const avail = L - halfGap - cursor;
      const countInCluster = Math.min(clusterSize, Math.floor((avail + 0.01) / unitWidth));
      if (countInCluster < minCluster) break;

      // Evaluate every slot in this cluster first, then split into contiguous valid runs
      const validSlots = [];
      for (let k = 0; k < countInCluster; k++) {
        const s0 = cursor + k * unitWidth;
        const s1 = s0 + unitWidth;
        const bldgRing = rectFromFrame(a, u, n, s0, s1, frontOffset, frontOffset + unitDepth);
        if (clipRegion && !insideRegion(bldgRing, clipRegion)) continue;
        if (plotClip && !insideRegion(bldgRing, plotClip)) continue;
        validSlots.push({ k, s0, s1, bldgRing });
      }

      // Group valid slots into contiguous runs so townhouse rows never have 1-home stubs
      const runs = [];
      for (const slot of validSlots) {
        const last = runs[runs.length - 1];
        if (last && last[last.length - 1].k + 1 === slot.k) last.push(slot);
        else runs.push([slot]);
      }

      for (const run of runs) {
        if (run.length < minCluster) continue;
        const clusterId = run.length > 1 ? uid() : null;
        let placedInRun = 0;

        for (let rIdx = 0; rIdx < run.length; rIdx++) {
          const { s0, s1, bldgRing } = run[rIdx];
          const ps0 = rIdx === 0 ? Math.max(0, s0 - halfGap) : s0;
          const ps1 = rIdx === run.length - 1 ? Math.min(L, s1 + halfGap) : s1;
          let subPlotRing = rectFromFrame(a, u, n, ps0, ps1, 0, frontOffset + unitDepth + rearGarden);
          if (subPlotClip) {
            const clipped = P.intersect([{ outer: subPlotRing, holes: [] }], subPlotClip);
            if (!clipped.length) continue;
            // Pick piece containing the building centroid
            const bc = P.regionCentroid([{ outer: bldgRing, holes: [] }]);
            const best = clipped.find((sh) => P.inShape(bc, sh)) || clipped.sort((x, y) => P.shapeArea(y) - P.shapeArea(x))[0];
            subPlotRing = P.ccw(best.outer);
          }

          const bId = clusterId || uid();
          const typeLabel = modeKey === 'townhouse' ? 'Townhouse' : modeKey === 'twin' ? 'Twin Villa' : 'Villa';
          const baseName = `${typeLabel} ${unitNum}`;

          if (upperStepback > 0.05 && floors >= 2) {
            const groundMass = {
              id: uid(),
              buildingId: bId,
              ...(tagVillaPlan ? { villaPlan: true } : {}),
              wholeHome: true, plotBays,
              name: `${baseName} (GF)`,
              use: 'residential',
              floors: 1,
              ftf,
              base: 0,
              autoBase: false,
              shapes: P.clean([{ outer: bldgRing, holes: [] }]),
            };
            const upRes = createSteppedUpperMass(groundMass, {
              insetM: upperStepback,
              floors: floors - 1,
              ftf,
              use: 'residential',
              name: `${baseName} (Upper)`,
            });
            masses.push(groundMass);
            plan(groundMass, [-n[0], -n[1]], rIdx, rIdx === run.length - 1, { u });
            if (upRes.ok) {
              if (tagVillaPlan) upRes.mass.villaPlan = true;
              upRes.mass.wholeHome = true; upRes.mass.homeOf = groundMass.id; delete upRes.mass.plotBays; plan(upRes.mass, [-n[0], -n[1]], rIdx, rIdx === run.length - 1, { u, inset: upperStepback, level: 1 });
              masses.push(upRes.mass);
            }
          } else {
            masses.push(plan({
              id: uid(),
              buildingId: bId,
              ...(tagVillaPlan ? { villaPlan: true } : {}),
              wholeHome: true, plotBays,
              name: baseName,
              use: 'residential',
              floors,
              ftf,
              base: 0,
              autoBase: false,
              shapes: P.clean([{ outer: bldgRing, holes: [] }]),
            }, [-n[0], -n[1]], rIdx, rIdx === run.length - 1, { u }));
          }

          subPlots.push({
            id: uid(),
            name: `Plot ${unitNum}`,
            mode: modeKey,
            ring: subPlotRing,
            area: r2(P.ringArea(subPlotRing)),
            frontOffset,
            sideGap,
            rearGarden,
            unitNumber: unitNum,
          });
          unitNum++;
          placedInRun++;
        }
        if (placedInRun > 0) clusterCount++;
      }

      cursor += countInCluster * unitWidth + sideGap;
    }
  }

  const villaCount = subPlots.length;
  const totalGfa = masses.reduce((t, m) => t + P.regionArea(m.shapes) * m.floors, 0);
  const totalSubPlotArea = subPlots.reduce((t, sp) => t + sp.area, 0);
  return {
    masses,
    subPlots,
    summary: {
      villaCount,
      clusterCount,
      totalGfa: r2(totalGfa),
      avgVillaGfa: villaCount ? r2(totalGfa / villaCount) : 0,
      avgPlotArea: villaCount ? r2(totalSubPlotArea / villaCount) : 0,
      mode: modeKey,
    },
  };
}

/** Longest front edge segment in local (road-aligned) coordinates so Row 0 and spine road(s) anchor to the true public road edge. */
function localFrontEdgeY(site, c, angle) {
  const r = plotRing(site.plot), n = r.length;
  const flip = P.area2(site.plot) < 0;
  const idx = (i) => (flip ? (n - 2 - i + n) % n : i);
  const fe = Array.isArray(site.frontEdges) && site.frontEdges.length ? site.frontEdges : [0];
  let bestLen = -1, bestSeg = null;
  for (const f of fe) {
    const i = idx(((f % n) + n) % n);
    const a = P.rot(r[i], c, -angle), b = P.rot(r[(i + 1) % n], c, -angle);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L > bestLen) { bestLen = L; bestSeg = [a, b]; }
  }
  if (!bestSeg) return null;
  return {
    y: (bestSeg[0][1] + bestSeg[1][1]) / 2,
    x0: Math.min(bestSeg[0][0], bestSeg[1][0]),
    x1: Math.max(bestSeg[0][0], bestSeg[1][0]),
  };
}

/**
 * Subdivide an entire plot into a complete Villa / Townhouse Community Masterplan:
 * - aligns rows square to the road edge (`roadFrameAngle(site.plot, site.frontEdges)`);
 * - lays out double-loaded villa rows served by horizontal internal roads;
 * - connects EVERY internal road to the public road edge via one (or two on wide plots > 160 m)
 *   perpendicular spine road(s), removing any villas crossed by the spine;
 * - guarantees every sub-plot fronts either the public road edge or a connected internal road,
 *   respects perimeter setbacks & plot holes, and tags masses with `villaPlan: true`.
 */
export function subdivideVillaMasterplan(site, brief, opts = {}) {
  const modeKey = VILLA_MODES[opts.mode] ? opts.mode : 'detached';
  const preset = VILLA_MODES[modeKey];
  const unitWidth = Math.max(4, Number(opts.unitWidth) || preset.unitWidth);
  const unitDepth = Math.max(5, Number(opts.unitDepth) || preset.unitDepth);
  const sideGap = Math.max(0, Number.isFinite(Number(opts.sideGap)) ? Number(opts.sideGap) : preset.sideGap);
  const frontOffset = Math.max(0, Number.isFinite(Number(opts.frontOffset)) ? Number(opts.frontOffset) : preset.frontOffset);
  const rearGarden = Math.max(0, Number.isFinite(Number(opts.rearGarden)) ? Number(opts.rearGarden) : preset.rearGarden);
  const roadWidth = Math.max(6, Math.min(24, Number(opts.roadWidth) || 10));
  const floors = Math.max(1, Math.min(4, Math.round(Number(opts.floors) || preset.floors)));
  const ftf = Math.max(2.6, Math.min(5.0, Number(opts.ftf) || preset.ftf));
  const clusterSize = modeKey === 'detached' ? 1 : modeKey === 'twin' ? 2 : Math.max(2, Math.min(12, Math.round(Number(opts.clusterSize) || preset.clusterSize)));
  const upperStepback = Math.max(0, Number(opts.upperStepback) || 0);

  const plotR = plotRegion(site);
  const { region: B } = buildable(site, brief);
  if (!plotR.length || !B.length) {
    return { masses: [], subPlots: [], roads: [], summary: { villaCount: 0, subPlotCount: 0, avgPlotArea: 0, totalPlotArea: 0, roadArea: 0, roadSharePct: 0, totalGfa: 0, avgVillaGfa: 0, coveragePct: 0, mode: modeKey } };
  }

  const angle = roadFrameAngle(site.plot, site.frontEdges) ?? 0;
  const c = P.regionCentroid(plotR);
  const toL = (R) => P.mapRegion(R, (p) => P.rot(p, c, -angle));
  const toW = (R) => P.mapRegion(R, (p) => P.rot(p, c, angle));
  const ringToW = (ring) => ring.map((p) => { const q = P.rot(p, c, angle); return [r2(q[0]), r2(q[1])]; });

  const plotL = toL(plotR);
  const buildL = toL(B);
  const pb = P.bbox(P.regionPts(plotL));
  const bb = P.bbox(P.regionPts(buildL));
  const frontSeg = localFrontEdgeY(site, c, angle);
  const yBase = frontSeg ? frontSeg.y : pb.y0;

  const parcelDepth = frontOffset + unitDepth + rearGarden;
  const firstFrontOffset = Math.max(frontOffset, brief?.setback_front ?? 0);
  const firstParcelDepth = firstFrontOffset + unitDepth + rearGarden;

  // Step 1: Plan the row layout and horizontal internal road Y-bands first so we can cut perpendicular spine road(s) cleanly
  const rowSpecs = []; // { yFront, faceDir, frontOff, roadBandIdx (null for public road) }
  const horizRoadBands = []; // { y0, y1 }
  let y = yBase;
  let rowIndex = 0;

  if (y + firstParcelDepth <= pb.y1 + 0.5) {
    rowSpecs.push({ yFront: y, faceDir: +1, frontOff: firstFrontOffset, roadBandIdx: null });
    y += firstParcelDepth;
    rowIndex = 1;
  }

  while (y + parcelDepth <= pb.y1 + 0.5 && rowIndex < 30) {
    if (rowIndex % 2 === 1) {
      const yRoad0 = y + parcelDepth;
      const yRoad1 = yRoad0 + roadWidth;
      if (yRoad0 > pb.y1 - 2) break;
      const rIdx = horizRoadBands.length;
      horizRoadBands.push({ y0: yRoad0, y1: Math.min(pb.y1, yRoad1) });
      rowSpecs.push({ yFront: yRoad0, faceDir: -1, frontOff: frontOffset, roadBandIdx: rIdx });
      y = yRoad1;
    } else {
      const rIdx = horizRoadBands.length - 1;
      rowSpecs.push({ yFront: y, faceDir: +1, frontOff: frontOffset, roadBandIdx: rIdx >= 0 ? rIdx : null });
      y += parcelDepth;
    }
    rowIndex++;
  }

  // Step 2: Build horizontal internal roads + perpendicular spine road(s) connecting to the public road edge
  const horizRoadShapes = []; // per band
  for (const band of horizRoadBands) {
    const clip = P.intersect(plotL, P.rect(pb.x0 - 1, band.y0, pb.x1 + 1, band.y1));
    horizRoadShapes.push(clip);
  }

  // Pick spine X-coordinate(s) that sit inside the public road frontage AND reach the topmost internal road
  const spineRegs = [];
  if (horizRoadBands.length > 0) {
    const ySpineTop = horizRoadBands[horizRoadBands.length - 1].y1;
    const fX0 = frontSeg ? frontSeg.x0 : pb.x0;
    const fX1 = frontSeg ? frontSeg.x1 : pb.x1;
    // Also intersect with top road span so the spine hits every horizontal road cleanly on trapezoids
    const topBand = horizRoadShapes[horizRoadShapes.length - 1];
    const tb = topBand.length ? P.bbox(P.regionPts(topBand)) : pb;
    const commonX0 = Math.max(fX0 + roadWidth, tb.x0 + roadWidth);
    const commonX1 = Math.min(fX1 - roadWidth, tb.x1 - roadWidth);
    const spanW = commonX1 - commonX0;
    let spineXs = [];
    if (spanW > 140) {
      // Wide plot (> 160 m frontage): two perpendicular spine roads forming a clean loop
      spineXs = [commonX0 + spanW / 3, commonX0 + (2 * spanW) / 3];
    } else if (commonX1 >= commonX0) {
      spineXs = [(commonX0 + commonX1) / 2];
    } else {
      spineXs = [(fX0 + fX1) / 2];
    }
    // Slide each spine to the nearest place where nothing (a plot hole, a notch) cuts it off from the public road
    const len = ySpineTop - yBase, clear = (x) => P.regionArea(P.intersect(plotL, P.rect(x - roadWidth / 2, yBase + 0.5, x + roadWidth / 2, ySpineTop))) >= roadWidth * (len - 0.5) * 0.985;
    const lo = Math.min(fX0, fX1) + roadWidth / 2, hi = Math.max(fX0, fX1) - roadWidth / 2;
    spineXs = [...new Set(spineXs.map((x) => {
      for (let d = 0; d <= hi - lo; d += 1) for (const q of d ? [x - d, x + d] : [x]) if (q >= lo && q <= hi && clear(q)) return q;
      return x;
    }))];
    for (const sx of spineXs) {
      const strip = P.intersect(plotL, P.rect(sx - roadWidth / 2, yBase - 0.5, sx + roadWidth / 2, ySpineTop));
      if (strip.length) spineRegs.push(...strip);
    }
  }

  // Only road that joins up with the public road counts; a piece beyond a hole or in another leg of the plot does not
  const joined = spineRegs.length ? P.unionAll([...horizRoadShapes.flat(), ...spineRegs].map((s) => [s])).filter((s) => P.regionArea(P.intersect([s], P.rect(pb.x0 - 1, yBase - 1, pb.x1 + 1, yBase + 1))) > 0.5) : [];
  let cutOff = 0;
  for (let i = 0; i < horizRoadShapes.length; i++) horizRoadShapes[i] = P.intersect(horizRoadShapes[i], joined);
  for (const s of P.intersect(spineRegs.splice(0), joined)) spineRegs.push(s);

  // Combine all road polygons for clipping villas & sub-plots (so NO villa/sub-plot ever overlaps a road!)
  const allRoadPieces = [...horizRoadShapes.flat(), ...spineRegs];
  const allRoadRegion = allRoadPieces.length ? P.unionAll(allRoadPieces.map((s) => [s])) : [];
  const buildForVillas = allRoadRegion.length ? P.difference(buildL, allRoadRegion) : buildL;
  const plotForSubPlots = allRoadRegion.length ? P.difference(plotL, allRoadRegion) : plotL;

  // Step 3: Place villas along each planned row (automatically splits cleanly around spine road(s) & plot holes!)
  const allMassesL = [];
  const allSubPlotsL = [];
  const usedRoadBands = new Set();
  let nextUnit = 1;

  for (const row of rowSpecs) {
    const yMid = row.yFront + row.faceDir * (row.frontOff + unitDepth / 2);
    let slice = P.intersect(buildForVillas, P.rect(bb.x0 - 1, yMid - unitDepth / 2, bb.x1 + 1, yMid + unitDepth / 2));
    if (row.roadBandIdx != null) {
      // homes only where the road in front of them is there
      const all = P.regionArea(slice);
      slice = horizRoadShapes[row.roadBandIdx].flatMap((rd) => { const q = P.bbox(rd.outer); return P.intersect(slice, P.rect(q.x0, bb.y0 - 1, q.x1, bb.y1 + 1)); });
      cutOff += Math.max(0, all - P.regionArea(slice));
    }
    if (!slice.length) continue;

    // Sort horizontal pieces left-to-right for deterministic unit numbering
    slice.sort((a, b) => P.bbox(a.outer).x0 - P.bbox(b.outer).x0);

    for (const sh of slice) {
      const sb = P.bbox(sh.outer);
      if (sb.w < unitWidth) continue;
      // Extend segment slightly outward by halfGap within the non-road plot so outer units get clean margins
      const pathPts = row.faceDir > 0
        ? [[sb.x0, row.yFront], [sb.x1, row.yFront]]
        : [[sb.x1, row.yFront], [sb.x0, row.yFront]];
      const res = generateVillasAlongPath(pathPts, {
        mode: modeKey,
        unitWidth,
        unitDepth,
        sideGap,
        frontOffset: row.frontOff,
        rearGarden,
        floors,
        ftf,
        clusterSize,
        upperStepback,
        side: 'left',
        clipToBuildable: true,
        buildableRegion: buildForVillas,
        plotRegion: plotL,
        subPlotClipRegion: plotForSubPlots,
        tagVillaPlan: true,
        startIndex: nextUnit,
        beds: opts.beds, maid: opts.maid, driver: opts.driver, garage: opts.garage, pool: opts.pool,
      });
      if (res.subPlots.length > 0) {
        allMassesL.push(...res.masses);
        allSubPlotsL.push(...res.subPlots);
        nextUnit += res.subPlots.length;
        if (row.roadBandIdx != null) usedRoadBands.add(row.roadBandIdx);
      }
    }
  }

  // Keep only internal roads that actually serve placed villas, plus the spine road(s) connecting them to the public road
  const activeHorizRoads = [];
  let maxUsedBand = -1;
  for (const rIdx of usedRoadBands) {
    if (rIdx > maxUsedBand) maxUsedBand = rIdx;
    activeHorizRoads.push(...horizRoadShapes[rIdx]);
  }
  const activeSpineRoads = [];
  if (maxUsedBand >= 0 && spineRegs.length) {
    const yMaxRoad = horizRoadBands[maxUsedBand].y1;
    const trimmed = P.intersect(spineRegs, P.rect(pb.x0 - 1, yBase - 0.5, pb.x1 + 1, yMaxRoad));
    activeSpineRoads.push(...trimmed);
  }
  const activeRoadPieces = [...activeHorizRoads, ...activeSpineRoads];
  const activeRoadUnion = activeRoadPieces.length ? P.unionAll(activeRoadPieces.map((s) => [s])) : [];

  // Transform all generated masses, sub-plots, and connected road polygons back to world coordinates
  const masses = allMassesL.map((m) => {
    const shapes = P.clean(toW(m.shapes));
    // the road side is kept as a wall number, which cleaning the turned outline may change
    return { ...m, shapes, ...(m.homePlan ? { homePlan: { ...m.homePlan, front: frontEdge(shapes, P.rot(edgeNormal(m.shapes, m.homePlan.front), [0, 0], angle)) } } : {}) };
  });
  const subPlots = allSubPlotsL.map((sp) => ({
    ...sp,
    ring: P.ccw(ringToW(sp.ring)),
  }));
  const roads = activeRoadUnion.map((sh) => P.ccw(ringToW(sh.outer)));

  const A = plotArea(site);
  const villaCount = subPlots.length;
  const totalPlotArea = subPlots.reduce((t, sp) => t + sp.area, 0);
  const roadArea = activeRoadUnion.length ? P.regionArea(activeRoadUnion) : 0;
  const totalGfa = masses.reduce((t, m) => t + P.regionArea(m.shapes) * m.floors, 0);
  const footprint = masses.length ? P.regionArea(P.unionAll(masses.flatMap((m) => m.shapes))) : 0;

  return {
    masses,
    subPlots,
    roads,
    summary: {
      villaCount,
      subPlotCount: subPlots.length,
      avgPlotArea: villaCount ? r2(totalPlotArea / villaCount) : 0,
      totalPlotArea: r2(totalPlotArea),
      roadArea: r2(roadArea),
      roadSharePct: A > 0 ? r2((100 * roadArea) / A) : 0,
      noRoadArea: cutOff > unitWidth * unitDepth ? r2(cutOff) : 0,   // land left empty because no road reaches it
      totalGfa: r2(totalGfa),
      avgVillaGfa: villaCount ? r2(totalGfa / villaCount) : 0,
      coveragePct: A > 0 ? r2((100 * footprint) / A) : 0,
      mode: modeKey,
    },
  };
}

/**
 * Replace any previously generated `villaPlan` masses in `existingMasses` with `newMasses`,
 * and detect (optionally remove) any other existing non-villa buildings that overlap the new layout.
 */
export function applyVillaSubdivisionToMasses(existingMasses, newMasses, { removeOverlapping = false } = {}) {
  const prev = Array.isArray(existingMasses) ? existingMasses : [];
  const kept = prev.filter((m) => !m?.villaPlan);
  const replacedCount = prev.length - kept.length;
  const newRegion = newMasses.length ? P.unionAll(newMasses.flatMap((m) => m.shapes || [])) : [];
  const overlappingIds = new Set();
  if (newRegion.length) {
    for (const m of kept) {
      if (!m?.shapes?.length) continue;
      if (P.regionArea(P.intersect(m.shapes, newRegion)) > 0.05) overlappingIds.add(m.id);
    }
  }
  const finalKept = removeOverlapping ? kept.filter((m) => !overlappingIds.has(m.id)) : kept;
  return {
    masses: [...finalKept, ...newMasses],
    replacedCount,
    overlappingCount: overlappingIds.size,
  };
}
