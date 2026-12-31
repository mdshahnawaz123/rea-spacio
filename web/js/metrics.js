import { stairHeadroom } from './stair-headroom.js';
import { buildingStairs } from './stair-layout.js';
import { FloorPlanGenerator } from './floor-plans.js';
import { surfaceParkingLots } from './parking-lots.js';
import { roofSpace } from './roof-space.js';
import { vehicleClearance } from './vehicle-clearance.js';
import { entryDoor,doorAccessReport } from './door-access.js';
import { innerRegion, roofAccessRegion, detailsOf, floorUse, floorBase, storeyHeight } from './parametric.js';
import { feasibility, FEASIBILITY_DEFAULTS } from './feasibility.js';
import { areaLedger } from './area-ledger.js';
import { homeBedrooms, sellAsDrawn } from './home-rooms.js';
import { withRoomChoices, roomChoiceReport, typesOf } from './room-choice.js';
// Live figures for one design (alternative): areas, homes, parking and the code checks.
import { shaftReport } from './shafts.js';
import * as P from './poly.js';
import { applyPlanEdits, noteRaw } from './plan-edits.js';
import { buildable, plotRegion, plotArea, plotHolesArea, plotNetArea, edgeRoles } from './sitecalc.js';
import { layoutMass, ownLayout } from './layout.js';
import { basementLayout, parkingBoundary } from './parking.js';
import { revalidateStoredParking } from './parking-access.js';
import { runChecks } from './checks.js';
import { massTop, HOME_BAYS } from './model.js';
import { cutFill, balancedLevel, padCutFill, applyGradingPads } from './terrain.js';
import { unitProgramReport } from './unit-program.js';
import { coreCoordination, coreShaftContinuity } from './core-plan.js';
import { housePlan } from './villa-plan.js';
import { officeFigures } from './office-plan.js';
import { landscapeFigures } from './landscape.js';
import { markFacades } from './facade-marks.js';
import { energyOf } from './sim/energy.js';

const layoutCache = new Map(), planCache = new Map();
const SCHEMATIC_NAME = /^(Courtyard (South|West|East) Wing|Garden Pavilion \d+|Frontage Residential Block \d+)$/;
/** True for buildings created by the residential workflow (flag, or the names it gives older projects). */
export function usesSchematicPlan(m) {
  return m.layoutEngine === 'schematic' || (m.layoutEngine == null && typeof m.name === 'string' && SCHEMATIC_NAME.test(m.name));
}
/** A villa or townhouse is one home over all its floors: no shared corridor, stair core or flats. */
function houseLayout(m, project, floor) {
  const cfg = m.details ? innerRegion(m) : P.offset(m.shapes, -0.25), a = P.regionArea(cfg), gross = P.regionArea(m.shapes), mix = project.units?.mix || {};
  const total = a * m.floors, near = (k) => Math.abs((Number(mix[k]?.area) || 0) - total);
  const plan = m.homePlan ? housePlan(m) : null, made = plan?.ok ? plan.plans[floor] : null;      // rooms of a planned house (villa-plan.js)
  const all = plan?.ok ? plan.all : 0, type = all ? `b${Math.min(4, all)}` : ['b2', 'b3', 'b4'].reduce((x, y) => (near(y) < near(x) ? y : x));
  const first = floor === 0 && !m.homeOf;
  const own = m.homePlan ? { housePlan: plan, planUnits: [{ id: 1, type, house: true, label: all > 4 ? `${all} Bed` : null, shape: cfg, area: a, ...(made ? { rooms: made.rooms, doors: made.doors, windows: made.windows, openings: made.openings, walls: made.walls, stair: made.stair } : { rooms: [], noRooms: true }) }], ...(made ? { columnGrid: made.columnGrid } : {}), ...(floor === 0 && plan.outside.length ? { outside: plan.outside } : {}) } : {};
  return { ...own, kind: 'residential', house: true, gross, cores: [], corridor: [], units: first ? [{ id: 1, type, planned: type, shape: cfg, area: total, facade: null, corridorDoor: true, noCorridorDoor: false, doorIssue: null }] : [],
    nia: a, eff: gross ? a / gross : 0, mix: first ? { [type]: 1 } : {}, maxTravel: 0, depth: 0, core: { stairs: 0, lifts: 0, service: 0, fire: 0, area: 0 }, deadEnd: 0, homesWithoutCorridorDoor: [], homesOffCorridor: 0 };
}
function layoutFor(m, project, floor=0, above=null) {
  if (m.wholeHome && m.use === 'residential') return houseLayout(m, project, floor);
  const floorKey = m.corePlan||(m.details&&detailsOf(m).core_access!=='legacy') ? floor : (floor === 0 ? 0 : 1);
  const asked = [m.use, m.floors, m.ftf, m.base, m.shapes, m.details, m.floorOverrides, m.planFit, m.corePlan, m.entryDoorId,m.entryDoorId?m.doorPlan:null, floorKey, project.units, project.rules, usesSchematicPlan(m), m.typology, m.modulePlan?.key, m.modulePlan?.homes?.length, m.setOut, project.site?.frontEdges, floorKey && !m.officePlan ? 0 : project.site?.plot, above, ...(m.officePlan ? [m.officePlan] : [])].map((v) => JSON.stringify(v) ?? '').join('|');
  const key = `${asked}|${!!m.soldAsDrawn}|${!!m.columnGrid}`;
  let L = layoutCache.get(key);
  if (!L) {
    // Buildings placed by the residential workflow keep its schematic 2/4/6-home plan, so the
    // workflow comparison, the apartment viewer and these figures agree. Every other building
    // (generated options, drawn or edited footprints of any shape) uses the general layout engine.
    if (m.use === 'residential' && !m.details && usesSchematicPlan(m)) {
      const typology = m.typology || project.brief?.typology || 'mixed';
      const flGen = FloorPlanGenerator.generateSpatialFloor(m, floor, typology);
      if (flGen) {
        if (!flGen.supported) {
          L = null;   // not a simple rectangle any more (edited): fall back to the general engine below
        } else {
          L = {
            kind: 'residential',
            supported: true,
            gross: flGen.gross,
            nia: flGen.nia,
            eff: flGen.eff,
            cores: flGen.cores,
            corridor: flGen.corridor,
            core: flGen.core,
            maxTravel: flGen.maxTravel,
            depth: flGen.depth,
            units: flGen.units,
            mix: flGen.mix,
            lobby: flGen.lobby,
            engine: 'schematic',
            measurement: flGen.measurement,
            areaTotals: flGen.areaTotals
          };
        }
      }
    }
    if (!L) {
      // whether a building has its column lines, or is sold as drawn, never enters the plan itself: one plan serves both
      const planKey = `${asked}|${!m.setOut && !!m.columnGrid}`;
      let plan = planCache.get(planKey);
      if (!plan) {
        plan = layoutMass(m.details ? {...m,shapes:innerRegion(m),requestedEntry:entryDoor(m)} : m, project, floor, above);
        if (planCache.size > 200) planCache.clear();
        planCache.set(planKey, plan);
      }
      L = ownLayout(plan);
      if(m.details && detailsOf(m).interior_wall>0 && L.units.length) {
        const thickness=detailsOf(m).interior_wall;noteRaw(L,L.units,thickness);
        L.units=L.units.map(u=>{ const shape=P.offset(u.shape,-thickness/2); return {...u,shape,area:P.regionArea(shape)}; }).filter(u=>u.area>.5);
        L.nia=L.units.reduce((t,u)=>t+u.area,0);
        L.mix=L.units.reduce((t,u)=>{t[u.type]=(t[u.type]||0)+1;return t;},{});
        L.eff=L.gross ? L.nia/L.gross : 0;
      }
      // details.spaces only says whether the inner walls are shown in 3D (building-view.js); homes and areas never depend on it
      if(m.details) L.eff=P.regionArea(m.shapes) ? L.nia/P.regionArea(m.shapes) : 0;
    }
    if (layoutCache.size > 400) layoutCache.clear();
    layoutCache.set(key, L);
  }
  return L;
}

/** Typical-floor layout of one building (cached), as used for the design figures. */
export const typicalLayout = (m, project, floor = 0, above = null) => layoutFor(m, project, floor, above);

/** What a layout hands down to the floor below it. */
const handDown = (L) => {
  const plans = L.flatMap((x) => x.corePlans || []), cores = P.union(L.flatMap((x) => x.cores)), max = (k) => Math.max(...L.map((x) => x.core?.[k] || 0));
  return { cores, ...(plans.length ? { corePlans: plans } : {}), zone: P.union([...cores, ...L.flatMap((x) => (x.units.length ? x.corridor : []))]), stairs: L.length === 1 ? L[0].stairs || null : null,
    core: { lifts: max('lifts'), service: max('service'), fire: max('fire'), stairs: max('stairs'), area: max('area') } };
};
/**
 * Cores that floor k of a building must keep: those of the buildings on top, and, where its floors have different uses, those
 * of the use most floors have (set out first), so a shop or lobby floor holds the stairs and lifts of the floors above it.
 */
function aboveFloor(m, k, project, top) {
  if (!m.floorOverrides) return top;
  const uses = Array.from({ length: m.floors }, (_, i) => floorUse(m, i)), main = [...new Set(uses)].sort((a, b) => uses.filter((u) => u === b).length - uses.filter((u) => u === a).length || uses.lastIndexOf(b) - uses.lastIndexOf(a))[0];
  if (uses[k] === main || m.corePlan) return top;
  const L = layoutFor({ ...m, use: main }, project, Math.max(1, uses.indexOf(main)), top);
  return L.corePlans?.length ? handDown([L]) : top;
}
/**
 * What the buildings standing on each building bring down through it: Map(mass → { cores, zone, stairs, core, corePlans }).
 * Worked out from the top down, so a tower on a podium on a car park reaches the ground through both.
 */
export function carriedCores(masses, project) {
  const out = new Map(), onTop = new Map();
  for (const m of masses) { const s = support(m, masses); if (s && !m.wholeHome && !s.wholeHome) onTop.set(s, [...(onTop.get(s) || []), m]); }
  for (const m of [...onTop.keys()].sort((a, b) => b.base - a.base)) {
    const L = onTop.get(m).map((o) => layoutFor({ ...o, use: floorUse(o, 0) }, project, 0, aboveFloor(o, 0, project, out.get(o) || null))).filter((x) => x.cores.length);
    if (L.length) out.set(m, handDown(L));
  }
  return out;
}
/** Area of a building's cores that runs through everything below it to the ground (0 when a building below has no core there). */
function coreAreaToGround(x, per) {
  const masses = per.map((y) => y.m);
  let through = x.floorData[0].layout.cores, m = x.m;
  for (let i = 0; i < 20 && through.length; i++) {
    if (m.base < 0.1) return P.regionArea(through);
    m = support(m, masses);
    if (!m) return 0;
    for (const f of per.find((y) => y.m === m).floorData) through = P.intersect(through, f.layout.cores);
  }
  return 0;
}

/** The mass that a volume stands on (its top equals this one's base and it is under its centre). */
export function support(m, masses) {
  if (m.base <= 0.01) return null;
  return masses.find((o) => o !== m && Math.abs(massTop(o) - m.base) < 0.06 && standsOn(m, o)) || null;
}
export function storeysOf(m, masses, depth = 0) {
  const s = depth < 20 ? support(m, masses) : null;
  return m.floors + (s ? storeysOf(s, masses, depth + 1) : Math.round(m.base / 3.5));
}

/** m is (at least half) over o in plan. */
export function standsOn(m, o) {
  const a = P.regionArea(m.shapes);
  return a > 0 && P.regionArea(P.intersect(m.shapes, o.shapes)) > 0.5 * a;
}

/** Volumes with "auto base" stand on the highest earlier volume (in list order) that they are over.
 *  List order is the stacking order, so the result never depends on the current bases. */
export function settleBases(masses) {
  masses.forEach((m, i) => {
    if (!m.autoBase) return;
    let b = 0;
    for (let j = 0; j < i; j++) { const o = masses[j]; if (standsOn(m, o)) b = Math.max(b, massTop(o)); }
    m.base = Math.round(b * 100) / 100;
  });
  return masses;
}

/** Where along the road edge the basement ramp starts: the middle, or the nearest place where it misses the stairs and lifts. */
function rampPlace(region, cores, middle, edge, project, options, masses) {
  if (!middle || !edge || project.parking.ramp_design || !cores.length || !masses.some((m) => m.setOut)) return middle;
  const area = P.offset(region, -(options.setback ?? 0.6)); if (!P.regionArea(area)) return middle;
  const m = P.mrr(P.regionPts(area)), a = options.angle == null ? m.angle : options.angle * Math.PI / 180, toL = (p) => P.rot(p, m.c, -a), b = P.bbox(P.regionPts(area).map(toL)), C = P.offset(P.mapRegion(cores, toL), 0.5);
  const hits = (p) => { const f = toL(p), x = Math.max(b.x0 + 1, Math.min(b.x1 - 8, f[0] - 3.5)), y = f[1] < (b.y0 + b.y1) / 2 ? b.y0 : b.y1 - 32; return P.regionArea(P.intersect(P.rect(x, y, x + 7, y + 32), C)); };
  if (hits(middle) < 0.02) return middle;
  let best = { v: hits(middle), p: middle };
  for (let i = 1; i <= 24; i++) { const t = 0.5 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) / 24, p = [edge[0][0] + (edge[1][0] - edge[0][0]) * t, edge[0][1] + (edge[1][1] - edge[0][1]) * t], v = hits(p); if (v < 0.02) return p; if (v < best.v - 0.5) best = { v, p }; }
  return best.p;
}

export function computeDesign(project, alt, analysis, { rooms = true } = {}) {
  const site = project.site, brief = project.brief;
  const plot = plotRegion(site), A = plotArea(site), holesArea = plotHolesArea(site), netPlotArea = plotNetArea(site);
  const { region: B } = buildable(site, brief);
  const masses = (alt?.masses || []).filter((m) => P.regionArea(m.shapes) > 0.5);
  const f = { ...FEASIBILITY_DEFAULTS, ...project.feasibility };
  const carried = carriedCores(masses, project);
  const homeTypes = rooms ? typesOf(project) : [], choices = [];      // chosen room layouts (room-choice.js)
  const per = masses.map((m) => {
    const mine = []; choices.push(mine);
    const area = P.regionArea(m.shapes);
    const floorGia=m.details?P.regionArea(innerRegion(m)):area*(1-f.wall_pct/100);
    const floorData=Array.from({length:m.floors},(_,k)=>{
      const use=floorUse(m,k);let layout=layoutFor({...m,use},project,k,aboveFloor(m,k,project,carried.get(m)||null));
      if(rooms&&m.soldAsDrawn&&use==='residential'&&!m.wholeHome&&!m.details&&!m.floorOverrides)sellAsDrawn(layout,project.units?.mix);
      const hand=m.planEdits?applyPlanEdits(layout,m,k,project):null;if(hand)layout=hand.layout;   // homes changed by hand (plan-edits.js)
      if(rooms&&use==='residential'&&!m.wholeHome&&(m.roomPlans?.length||homeTypes.length)){const c=withRoomChoices(layout,m,k,homeTypes);layout=c.L;mine.push(c);}
      return {k,use,base:floorBase(m,k),height:storeyHeight(m,k),layout,
        gia:floorGia,...(hand?.issue?{editIssue:hand.issue}:{}),
        gfa:area*(use==='parking'?f.parking_gfa_pct/100:1),nia:layout.nia,units:layout.units.length};
    });
    const sum=key=>floorData.reduce((t,x)=>t+x[key],0);
    const x={ m, area, floorData, gia:sum('gia'),gfa:sum('gfa'),top:massTop(m),storeys:storeysOf(m,masses),layout:floorData[0].layout,units:sum('units'),nia:sum('nia') };
    x.roofSpace=roofSpace(m,floorData.at(-1).layout.cores);x.stairs=buildingStairs(m,floorData);x.stairHeadroom=stairHeadroom(m,floorData,x.stairs);x.coordination=coreCoordination(x);x.shaftContinuity=coreShaftContinuity(floorData);x.doorAccess=doorAccessReport(x);return x;
  });
  const gross = per.reduce((t, x) => t + x.area * x.m.floors, 0);
  const gia = per.reduce((t,x)=>t+(x.m.details ? P.regionArea(innerRegion(x.m))*x.m.floors : x.area*x.m.floors*(1-f.wall_pct/100)),0);
  const gfa = per.reduce((t, x) => t + x.gfa, 0);
  const gfaByUse = {};
  per.forEach(x=>x.floorData.forEach(y=>gfaByUse[y.use]=(gfaByUse[y.use]||0)+y.gfa));
  const nia = per.reduce((t, x) => t + x.nia, 0);
  const fpU = masses.length ? P.unionAll(masses.map((m) => m.shapes)) : [];
  const footprint = P.regionArea(fpU);
  const mix = {};
  let units = 0, keys = 0;
  const allFloors=per.flatMap(x=>x.floorData);
  allFloors.forEach(x=>{
    if(x.use==='hotel'){keys+=x.units;return;}
    if(x.use!=='residential')return;
    units+=x.units;
    for(const [k,n] of Object.entries(x.layout.mix))mix[k]=(mix[k]||0)+n;
  });
  const resNia = allFloors.filter(x=>x.use==='residential').reduce((t,x)=>t+x.nia,0);

  // parking
  const pk = project.parking;
  const vis = 1 + pk.visitor_pct / 100;
  const knownUnitKeys = new Set(['studio', 'b1', 'b2', 'b3', 'b4']);
  if (project.units?.mix) for (const k of Object.keys(project.units.mix)) knownUnitKeys.add(k);
  const unknownUnitTypes = [];
  const req = Math.ceil(Object.entries(mix).reduce((t, [k, n]) => {
    let rate;
    if (k in pk && pk[k] != null && Number.isFinite(+pk[k])) {
      rate = Number(pk[k]);
    } else if (knownUnitKeys.has(k)) {
      rate = HOME_BAYS[k] ?? 1;
    } else {
      unknownUnitTypes.push(k);
      rate = 1;
    }
    return t + n * rate;
  }, 0) * vis
    + (gfaByUse.office || 0) / (pk.office_m2_per_bay || 1e9) + (gfaByUse.retail || 0) / (pk.retail_m2_per_bay || 1e9)
    + keys / (pk.hotel_keys_per_bay || 1e9));
  const ownPlotBays = per.reduce((t, x) => t + (x.m.wholeHome ? Number(x.m.plotBays) || 0 : 0), 0);
  const aboveGround = allFloors.filter(x=>x.use==='parking').reduce((t,x)=>t+(x.layout.bays||0),0) + ownPlotBays;
  const groundCores = P.union(per.filter((x) => x.m.base < 0.1&&(!x.m.details||detailsOf(x.m).core_parking_access)).flatMap((x) => x.layout.cores));
  const { ring, roles } = edgeRoles(site);
  const fi = roles.indexOf('front');
  const frontMid = fi >= 0 ? [(ring[fi][0] + ring[(fi + 1) % ring.length][0]) / 2, (ring[fi][1] + ring[(fi + 1) % ring.length][1]) / 2] : null;
  const custom=pk.basement_boundary?.length?P.intersect(plot,parkingBoundary(pk.basement_boundary)):plot;
  const options={style:pk.layout_style||'legacy',angle:pk.layout_angle,setback:pk.boundary_setback,checkFrontage:!!pk.surface_enabled||!!pk.basement_boundary?.length};
  const basement = basementLayout(project, custom, groundCores, rampPlace(custom, groundCores, frontMid, fi >= 0 ? [ring[fi], ring[(fi + 1) % ring.length]] : null, project, options, masses),{...options,entry:pk.basement_entry});
  const {lots:surfaceLots,aggregate:surface}=surfaceParkingLots(project,plot,fpU,options);
  let surfaceBays = surface.perLevel, surfaceStatus = surface.perLevel ? 'layout' : null, surfaceStalls = null, surfaceAccess = null;
  if ((!surfaceBays || surfaceBays === 0) && (alt?.parkingLayout || alt?.parking)) {
    if (alt.parkingLayout?.stalls?.length) {
      const exclRegions = (site.exclusions || []).map(ex => {
        const r = ex.plot || ex.polygon || ex;
        return (r && r.length >= 3) ? [{ outer: r, holes: [] }] : [];
      }).filter(r => r.length > 0);
      const exUnion = exclRegions.length ? P.unionAll(exclRegions) : [];
      // full revalidation (stalls, drive aisles, entry and connectivity) against the CURRENT geometry;
      // computing figures never writes back into the saved design
      const frontage = ring.map((a, i) => [a, ring[(i + 1) % ring.length]]).filter((_, i) => roles[i] === 'front');
      surfaceAccess = revalidateStoredParking(alt.parkingLayout, {
        plot, buildings: fpU, exclusions: exUnion,
        minAisle: Number(pk.aisle_w) > 0 ? Number(pk.aisle_w) : 6,
        frontage: frontage.length ? frontage : ring.map((a, i) => [a, ring[(i + 1) % ring.length]])
      });
      surfaceStatus = surfaceAccess.bays !== alt.parkingLayout.stalls.length ? 'edited_revalidated' : (alt.parkingLayout.status || 'geometrically_placed');
      surfaceStalls = surfaceAccess.counted;
      surfaceBays = surfaceAccess.bays;
    } else if (alt.parkingLayout?.bays) {
      surfaceStatus = 'estimated_unverified';
      surfaceBays = 0;
    }
  }
  const stillNeed = Math.max(0, req - aboveGround - surfaceBays);
  // houses get no shared basement: any bays still missing show as missing
  const onlyHouses = per.length > 0 && per.every((x) => x.m.wholeHome);
  const basements = onlyHouses ? 0 : basement.perLevel ? Math.ceil(stillNeed / basement.perLevel) : (stillNeed ? Infinity : 0);
  const provided = aboveGround + surfaceBays + (isFinite(basements) ? basements * basement.perLevel : 0);

  // terrain and earthworks (respects site.gradingPads when present)
  let earth = null, platform = 0, gradedTerrain = site.terrain || null;
  if (site.terrain) {
    platform = site.platform != null && isFinite(site.platform) ? site.platform : balancedLevel(site.terrain, plot);
    const pads = Array.isArray(site.gradingPads) ? site.gradingPads.filter((gp) => gp && Array.isArray(gp.ring) && gp.ring.length >= 3 && isFinite(gp.elevation)) : [];
    const cf = pads.length ? padCutFill(site.terrain, pads, plot) : cutFill(site.terrain, plot, platform);
    gradedTerrain = cf.gradedTerrain || applyGradingPads(site.terrain, pads);
    const bl = isFinite(basements) ? basements : 0;
    const excavation = P.regionArea(basement.region) * bl * (project.parking.basement_h || 3.4);
    earth = { ...cf, platform, excavation, auto: site.platform == null, hasPads: pads.length > 0 };
  }
  const height = per.reduce((t, x) => Math.max(t, x.top), 0);
  const storeys = per.reduce((t, x) => Math.max(t, x.storeys), 0);
  const D = {
    plot, plotArea: A, plotHolesArea: holesArea, plotNetArea: netPlotArea, buildable: B, masses: per, footprintRegion: fpU,
    gross, gia, gfa, gfaByUse, nia, efficiency: gfa ? nia / gfa : 0, footprint, coverage: A ? (100 * footprint) / A : 0,
    far: A ? gfa / A : 0, height, storeys, units, keys, mix, avgUnit: units ? resNia / units : 0,
    parking: { required: req, aboveGround, surfaceBays, surfaceStatus, surfaceStalls, surfaceAccess, surface, surfaceLots, perLevel: basement.perLevel, basements, provided, layout: basement },
    earth, platform, gradedTerrain,
    openSpace: A ? 100 * (1 - footprint / A) : 0,
    openRegion: P.difference(plot, fpU),
    analysis: analysis || {},
  };
  D.parking.layout.vehicle=vehicleClearance(D.parking.layout,pk);
  markFacades(D, project, { rooms });               // party walls, rooms and the main door behind each facade (facade-marks.js)
  D.roofSpaceArea=per.reduce((n,x)=>n+(x.roofSpace?.area||0),0);
  D.verticalAccess=per.map(x=>({massId:x.m.id,name:x.m.name||'Building',stacked:!!support(x.m,masses),parkingEnabled:!x.m.details||detailsOf(x.m).core_parking_access,coreArea:P.regionArea(x.layout.cores),parkingArea:coreAreaToGround(x,per),roofEnabled:!!x.m.details&&detailsOf(x.m).core_roof_access,roofRegion:roofAccessRegion(x.m,x.floorData)}));
  D.shafts = shaftReport(per, (m) => support(m, masses), { levels: isFinite(basements) ? basements : 0, cores: basement.cores || [], ramp: basement.ramp || [] });
  D.unitProgram=unitProgramReport(D,project.units.mix);
  D.offices = officeFigures(D);
  D.landscape = landscapeFigures(project, alt, D); // zones, trees, canopy, cost (landscape.js)
  D.altId = alt?.id;
  D.feasibility = feasibility(project, D);   // prices by element rates by itself when all of them are entered
  D.areas = areaLedger(D);
  if (rooms) D.homeRooms = homeBedrooms(D);          // the slow part: searches that only compare areas leave it out
  if (rooms) D.roomChoices = roomChoiceReport(per, choices, homeTypes);
  D.checks = runChecks(project, D);
  return D;
}

/**
 * Inputs of one study that are no part of the design itself (user noise sources and noise walls). A study is up to date only if
 * the design AND these are the same as when it ran, also after an undo or a change by another person.
 */
export function studyKey(k, hash, project, alt = null) {
  if (alt) hash = designHash(studyInputs(k, project), k === 'energy' ? alt : { ...alt, energy: null });
  if (k !== 'noise') return hash;
  const extra = [project?.noiseSources || [], project?.noiseWalls || []];
  return extra[0].length || extra[1].length ? `${hash}|${JSON.stringify(extra.map((l) => l.map(({ name, ...v }) => v)))}` : hash;
}

// the date, hour and wind settings that each study reads; a study not listed here reads all of them
const STUDY_SETTINGS = { sun: ['month', 'day'], daylight: [], radiation: [], views: [], noise: [], energy: [], wind: ['wind_mode', 'wind_dir', 'wind_speed'], utci: ['month', 'day', 'hour', 'wind_speed', 'utci_ta', 'utci_rh', 'utci_hour', 'utci_albedo'] };
/** The project with only the settings that study k reads, so that it is not called out of date by one it never used. */
function studyInputs(k, project) {
  const keys = STUDY_SETTINGS[k], a = project.analysis || {}, { villaSubPlots, villaRoads, ...site } = project.site || {};
  return { ...project, energy: k === 'energy' ? project.energy : undefined, analysis: keys ? Object.fromEntries(keys.map((q) => [q, a[q] ?? null])) : a,
    site: { ...site, ...(villaSubPlots?.length ? { villaSubPlots } : {}), ...(villaRoads?.length ? { villaRoads } : {}) } };      // an empty list is the same as none
}

/** A short signature of the geometry, used to tell whether analysis results are out of date. */
export function designHash(project, alt) {
  // the zero point only moves the coordinates of exported files
  let site = project.site;
  if (site && 'zeroPoint' in site) { const { zeroPoint, ...rest } = site; site = rest; }
  const cs = project.climateShift;
  const hasCs = cs && ((Number(cs.warmerC) > 0) || (Number(cs.cityHeatC) > 0) || cs.yearMode === 'hot' || cs.yearMode === 'cool');
  const wf = project.windFilter;
  const hasWf = wf && (wf.sectors > 8 || (Array.isArray(wf.months) && wf.months.length < 12) || (wf.hourStart ?? 0) !== 0 || (wf.hourEnd ?? 23) !== 23 || wf.minWs != null || wf.maxWs != null || wf.minT != null || wf.maxT != null);
  const s = JSON.stringify(['unit-access-v1',alt?.masses?.map((m) => [m.use, m.floors, m.ftf, m.base, m.shapes, m.details?.spaces === false ? { ...m.details, spaces: true } : m.details, m.floorOverrides, m.corePlan, m.doorPlan, m.entryDoorId, ...(m.planEdits ? [m.planEdits] : []), ...(m.officePlan ? [m.officePlan] : []), ...(m.homePlan ? [m.homePlan] : []), ...(m.facade ? [m.facade] : [])]), site, project.units, project.parking, project.rules, energyOf(project, alt), project.analysis, ...(hasCs ? [cs] : []), ...(hasWf ? [wf] : [])]);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
