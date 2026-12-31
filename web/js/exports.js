import { houseStair } from './villa-plan.js';
import { WALLS } from './apartment-rooms.js';
import { homeRooms, floorKit } from './plan-geometry.js';
import { exportBuildingGeometry } from './building-view.js';
import { hasFacadeSystem } from './facade-system.js';
import { floorBase, bodyHeight, storeyHeight, detailsOf, floorAppearance, roofAccessRegion, buildingParts, floorUse, floorLayout, floorIndex } from './parametric.js';
import { hasRoofShape, roofSurfaceArea } from './roof-shapes.js';
import { roofTotals } from './submission.js';
// Model exports: IFC4 (storeys, slabs, walls, roofs, spaces with unit data), DXF 3D, OBJ, dotBIM, Excel.
import * as THREE from 'three';
import { computeCarbonScorecard } from './carbon-scorecard.js';
import * as P from './poly.js';
import { USES, UNIT_TYPES, massTop } from './model.js';
import { unitLabel } from './layout.js';
import { DXF } from './dxf.js';
import { levels, gridLabelAlpha } from './drawings.js';
import { ifcFacades } from './ifc-facades.js';
import { internalWalls, WALL_KINDS } from './ifc-walls.js';
import { buildingGrid } from './structure.js';
import { assertIFC } from './ifc-validate.js';
import { roofLightOpening } from './ifc-roof-lights.js';
import { parkingModel, BASEMENT, streetsModel, STREET_SURFACE_THICKNESS } from './export-site.js';
import { hasZeroPoint, zeroOffset } from './street-section.js';
import { coreItems, stairSolids, itemFootprint, itemKey } from './export-cores.js';
import { homeDoors, HOME_DOOR } from './export-doors.js';
import { modelParts, prismTriangles } from './export-solids.js';
import { addFeasibility, finishWorkbook, formatSheet } from './export-xlsx.js';

// ------------------------------------------------------------------ IFC
const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
function guid() {
  const b = new Uint8Array(16); crypto.getRandomValues(b);
  let n = 0n; for (const x of b) n = (n << 8n) | BigInt(x);
  let s = '';
  for (let i = 0; i < 22; i++) { s = B64[Number(n % 64n)] + s; n /= 64n; }
  return s;
}
const f = (v) => { const s = (Math.round(v * 10000) / 10000).toString(); return s.includes('.') || s.includes('e') ? s : s + '.'; };
const q = (s) => `'${String(s ?? '').replace(/\\/g, '\\\\').replace(/'/g, "''").replace(/[^\x20-\x7E]/g, '?')}'`;

/** Floors of the buildings this one stands on: level 0 is always the ground. */
const floorsBelow = (x) => Math.max(0, (x.storeys || 0) - x.m.floors);

export function toIFC(project, D, altName, opts = {}) {
  const L = []; let id = 0;
  const e = (s) => { L.push(`#${++id}=${s};`); return `#${id}`; };
  const pt3 = (x, y, z) => e(`IFCCARTESIANPOINT((${f(x)},${f(y)},${f(z)}))`);
  const pt2 = (x, y) => e(`IFCCARTESIANPOINT((${f(x)},${f(y)}))`);
  const dir = (x, y, z) => e(`IFCDIRECTION((${f(x)},${f(y)},${f(z)}))`);
  const person = e(`IFCPERSON($,$,'',$,$,$,$,$)`), org = e(`IFCORGANIZATION($,'ArchiTwin',$,$,$)`);
  const po = e(`IFCPERSONANDORGANIZATION(${person},${org},$)`);
  const app = e(`IFCAPPLICATION(${org},'1.0','ArchiTwin Concept','ArchiTwinConcept')`);
  const oh = e(`IFCOWNERHISTORY(${po},${app},$,.ADDED.,$,$,$,${Math.floor(Date.now() / 1000)})`);
  const X = dir(1, 0, 0), Z = dir(0, 0, 1), O = pt3(0, 0, 0);
  const ax0 = e(`IFCAXIS2PLACEMENT3D(${O},${Z},${X})`);
  const ctx = e(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${ax0},$)`);
  const zp = project.site?.zeroPoint;
  if (hasZeroPoint(zp)) {
    const zOff = zeroOffset(zp);
    const crs = e(`IFCPROJECTEDCRS(${q(zp.label || 'Local')},$,$,$,$,$,$)`);
    e(`IFCMAPCONVERSION(${ctx},${crs},${f(zOff.dx)},${f(zOff.dy)},${f(zOff.dz)},1.,0.,1.)`);
  }
  const body = e(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ctx},$,.MODEL_VIEW.,$)`);
  const units = e(`IFCUNITASSIGNMENT((${e('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)')},${e('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)')},${e('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)')},${e('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')}))`);
  const proj = e(`IFCPROJECT('${guid()}',${oh},${q(project.name)},${q(altName || '')},$,$,$,(${ctx}),${units})`);
  const dms = (v) => { const a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), sFull = ((a - d) * 60 - m) * 60, s = Math.floor(sFull), us = Math.round((sFull - s) * 1e6); const sg = v < 0 ? -1 : 1; return `(${sg * d},${sg * m},${sg * s},${sg * us})`; };
  const o = project.site.origin;
  const sitePl = e(`IFCLOCALPLACEMENT($,${ax0})`);
  const siteName = (project.site?.address && String(project.site.address).trim()) || ((project.name && String(project.name).trim() && String(project.name).trim().toLowerCase() !== 'site') ? `${String(project.name).trim()} Site` : 'Masterplan Site');
  const poly2 = (ring) => { const pts = ring.map((p) => pt2(p[0], p[1])); return e(`IFCPOLYLINE((${[...pts, pts[0]].join(',')}))`); };
  const siteCurves = [];
  for (const s of D.plot || []) {
    if (s.outer?.length >= 3) siteCurves.push(poly2(P.ccw(s.outer)));
    for (const h of s.holes || []) if (h?.length >= 3) siteCurves.push(poly2(P.cw(h)));
  }
  const siteRep = siteCurves.length
    ? e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${body},'FootPrint','GeometricCurveSet',(${e(`IFCGEOMETRICCURVESET((${siteCurves.join(',')}))`)}))`)}))`)
    : '$';
  const site = e(`IFCSITE('${guid()}',${oh},${q(siteName)},${q(project.site.address || '')},$,${sitePl},${siteRep},$,.ELEMENT.,${o ? dms(o.lat) : '$'},${o ? dms(o.lon) : '$'},${f(D.platform || 0)},$,$)`);
  e(`IFCRELAGGREGATES('${guid()}',${oh},$,$,${proj},(${site}))`);
  const profile = (s) => {
    const outer = poly2(P.ccw(s.outer));
    const holes = (s.holes || []).map((h) => poly2(P.cw(h)));
    return holes.length ? e(`IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,${outer},(${holes.join(',')}))`) : e(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${outer})`);
  };
  const extrude = (prof, z, depth, frames=[]) => {
    const solid = e(`IFCEXTRUDEDAREASOLID(${prof},${e(`IFCAXIS2PLACEMENT3D(${pt3(0, 0, z)},$,$)`)},${Z},${f(depth)})`);
    const solids=[solid,...frames.map(b=>e(`IFCEXTRUDEDAREASOLID(${profile({outer:b.outer,holes:[]})},${e(`IFCAXIS2PLACEMENT3D(${pt3(0,0,b.bottom)},$,$)`)},${Z},${f(b.height)})`))];
    return e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${body},'Body','SweptSolid',(${solids.join(',')}))`)}))`);
  };
  const extrudeMany = (profs, z, depth) => {
    const solids = profs.map((prof) => e(`IFCEXTRUDEDAREASOLID(${prof},${e(`IFCAXIS2PLACEMENT3D(${pt3(0, 0, z)},$,$)`)},${Z},${f(depth)})`));
    return e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${body},'Body','SweptSolid',(${solids.join(',')}))`)}))`);
  };
  const localPl = (st) => e(`IFCLOCALPLACEMENT(${st.pl},${e(`IFCAXIS2PLACEMENT3D(${O},$,$)`)})`);
  const faceShape=(faces,level,closed=false)=>{
    const points=faces.flat(),coords=e(`IFCCARTESIANPOINTLIST3D((${points.map(p=>`(${f(p[0])},${f(p[1])},${f(p[2]-level)})`).join(',')}),$)`);
    let offset=0;
    const polygons=faces.map(face=>{const indices=face.map((_,i)=>offset+i+1);offset+=face.length;return e(`IFCINDEXEDPOLYGONALFACE((${indices.join(',')}))`);});
    const surface=e(`IFCPOLYGONALFACESET(${coords},.${closed?'T':'F'}.,(${polygons.join(',')}),$)`);
    return e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${body},'Body','Tessellation',(${surface}))`)}))`);
  };
  const pset = (target, name, props) => {
    const pv = Object.entries(props).map(([k, v]) => e(`IFCPROPERTYSINGLEVALUE(${q(k)},$,${typeof v === 'boolean' ? `IFCBOOLEAN(.${v ? 'T' : 'F'}.)` : typeof v === 'number' ? `IFCREAL(${f(v)})` : `IFCLABEL(${q(v)})`},$)`));
    const ps = e(`IFCPROPERTYSET('${guid()}',${oh},${q(name)},$,(${pv.join(',')}))`);
    e(`IFCRELDEFINESBYPROPERTIES('${guid()}',${oh},$,$,(${target}),${ps})`);
  };
  // identical property sets are written once and shared (doors, parking bays, stairs)
  const sharedSets = new Map();
  const shared = (target, name, props) => {
    const key = JSON.stringify([name, props]);
    if (!sharedSets.has(key)) sharedSets.set(key, { name, props, targets: [] });
    sharedSets.get(key).targets.push(target);
  };
  const box = (ring, z, depth) => extrude(profile({ outer: ring, holes: [] }), z, depth);
  const parking = parkingModel(project, D);
  // one representation serves the same bay on every level
  const bayShapes = (bays, z, depth) => bays.map((b) => extrude(profile(b), z, depth));
  const paintBay = (shape, placement, name, level) => {
    const sp = e(`IFCSPACE('${guid()}',${oh},${q(name)},$,$,${placement},${shape},'Parking bay',.ELEMENT.,.PARKING.,$)`);
    shared(sp, 'REA_Parking', { Level: level, BayWidth: project.parking.bay_w, BayLength: project.parking.bay_l });
    return sp;
  };
  // base quantities (Qto_*), materials and element types, so BIM tools read real walls, slabs and columns
  const qto = (target, name, qs) => {
    const items = Object.entries(qs).filter(([, v]) => Number.isFinite(v)).map(([k, v]) => {
      const kind = /Volume/.test(k) ? 'VOLUME' : /Area/.test(k) ? 'AREA' : 'LENGTH';
      return e(`IFCQUANTITY${kind}(${q(k)},$,$,${f(v)},$)`);
    });
    if (!items.length) return;
    const eq = e(`IFCELEMENTQUANTITY('${guid()}',${oh},${q(name)},$,$,(${items.join(',')}))`);
    e(`IFCRELDEFINESBYPROPERTIES('${guid()}',${oh},$,$,(${target}),${eq})`);
  };
  const materials = new Map();
  const material = (name, target) => { if (!materials.has(name)) materials.set(name, { m: e(`IFCMATERIAL(${q(name)},$,$)`), items: [] }); materials.get(name).items.push(target); };
  const types = new Map();
  const typed = (entity, name, predefined, target) => {
    const key = `${entity}:${name}`;
    if (!types.has(key)) types.set(key, { t: e(`IFC${entity}TYPE('${guid()}',${oh},${q(name)},$,$,$,$,$,$,.${predefined}.${entity === 'DOOR' ? ',.NOTDEFINED.,$,$' : ''})`), items: [] });
    types.get(key).items.push(target);
  };
  const wallMaterial = 'Facade wall (concept)', columnSize = 0.5;
  const withColumns = opts.columns !== false;
  const grids = new Map(), gridOf = (x) => { if (!grids.has(x)) { let g = null; try { g = buildingGrid(x, project); } catch { g = null; } grids.set(x, g); } return grids.get(x); };
  const withRooms = opts.rooms !== false, houses = new Map(), roomShapes = new Map();
  /** Same outline, same height above its storey: the shape is written once and used by every storey of a tower. */
  const shapeOnce = (rings, z, depth) => { const key = `${JSON.stringify(rings)}|${z}|${depth}`; if (!roomShapes.has(key)) roomShapes.set(key, extrudeMany(rings.map(profile), z, depth)); return roomShapes.get(key); };
  /**
   * The rooms of a home as parts of its space, the partitions between them and the inner doors in those: the same rooms the
   * drawings show (homeRooms). Returns the room spaces.
   */
  const putRooms = (u, L, { st, unitId, clear, slabT }) => {
    const inside = homeRooms(u, L), r1 = (v) => Math.round(v * 100) / 100, basis = L.planUnits ? 'Planned rooms' : u.roomPlan ? 'Chosen room layout' : 'Automatic room layout'; if (!inside.rooms.length) return [];
    const parts = inside.rooms.map((r, ri) => {
      const label = r.label || r.name || 'Room', room = e(`IFCSPACE('${guid()}',${oh},${q(`${unitId} ${label}`)},$,$,${localPl(st)},${shapeOnce(r.shape, slabT, clear)},${q(label)},.ELEMENT.,.INTERNAL.,$)`);
      pset(room, 'Pset_SpaceCommon', { Reference: `${unitId}-R${ri + 1}`, Category: label, IsExternal: false, NetFloorArea: r1(r.area ?? P.regionArea(r.shape)) });
      qto(room, 'Qto_SpaceBaseQuantities', { Height: r1(clear), NetFloorArea: r1(r.area ?? P.regionArea(r.shape)) });
      shared(room, 'Other', { Category: 'Areas' });      // Masterplan Twin counts every other space as a home of its own (unit_rules.py)
      return room;
    });
    const note = (wall, more = '') => { shared(wall, 'REA_ConceptWall', { Kind: 'Partition', ConceptOnly: true, Note: `${basis}${more}` }); shared(wall, 'Pset_WallCommon', { IsExternal: false, LoadBearing: false, Reference: 'Partition' }); material('Partition (concept)', wall); typed('WALL', `Partition ${Math.round(WALLS.partition * 1000)}`, 'PARTITIONING', wall); };
    if (!inside.walls) return parts;      // a fixed plan with rooms only: its partitions are written once for the floor, below
    let nr = 0;
    (inside.walls || []).forEach((w, wi) => {
      if (w.kind !== 'partition') return;
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), tk = w.t || WALLS.partition; if (len < 0.05) return;
      const n = [-(w.b[1] - w.a[1]) / len * tk / 2, (w.b[0] - w.a[0]) / len * tk / 2], pl = localPl(st);
      const wall = e(`IFCWALL('${guid()}',${oh},${q(`Partition ${unitId}-${wi + 1}`)},$,$,${pl},${shapeOnce([{ outer: P.ccw([[w.a[0] + n[0], w.a[1] + n[1]], [w.b[0] + n[0], w.b[1] + n[1]], [w.b[0] - n[0], w.b[1] - n[1]], [w.a[0] - n[0], w.a[1] - n[1]]]), holes: [] }], slabT, clear)},$,.PARTITIONING.)`);
      st.items.push(wall); note(wall); qto(wall, 'Qto_WallBaseQuantities', { Length: r1(len), Width: tk, Height: r1(clear) });
      for (const d of inside.doors || []) {
        if (d.wall !== wi || d.kind === 'entry') continue;
        const width = Math.min(d.w || Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]), len - 0.02), height = Math.min(HOME_DOOR.height, clear - 0.1), c = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2], angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]), rect = (t) => [{ outer: P.ccw(P.orientedRect(c, width, t, angle).outer), holes: [] }], id = `${unitId}-D${++nr}`; if (!(width > 0.3 && height > 1)) continue;
        const opPl = localPl({ pl }), opening = e(`IFCOPENINGELEMENT('${guid()}',${oh},${q(`Door opening ${id}`)},$,$,${opPl},${shapeOnce(rect(tk + 0.06), slabT, height)},$,.OPENING.)`);
        e(`IFCRELVOIDSELEMENT('${guid()}',${oh},$,$,${wall},${opening})`);
        const door = e(`IFCDOOR('${guid()}',${oh},${q(`Inner door ${id}`)},$,$,${localPl({ pl: opPl })},${shapeOnce(rect(HOME_DOOR.leaf), slabT, height)},$,${f(height)},${f(width)},.DOOR.,.NOTDEFINED.,$)`);
        e(`IFCRELFILLSELEMENT('${guid()}',${oh},$,$,${opening},${door})`); st.items.push(door);
        shared(door, 'Pset_DoorCommon', { IsExternal: false, Reference: 'Inner door' }); material('Door (concept)', door); typed('DOOR', `Inner door ${Math.round(width * 1000)}x${Math.round(height * 1000)}`, 'DOOR', door);
      }
    });
    return parts;
  };
  /** The column grid of a building with the letters and numbers of the drawings (indicative, as there). */
  const putGrid = (x, st) => {
    const g = gridOf(x)?.grid; if (!g || !g.xs?.length || !g.ys?.length) return;
    const at = (lx, ly) => P.rot([g.frame.c[0] + lx, g.frame.c[1] + ly], g.frame.c, g.frame.angle), w = g.frame.w / 2, d = g.frame.d / 2, curves = [];
    const axis = (tag, a, b) => { const c = e(`IFCPOLYLINE((${pt2(...a)},${pt2(...b)}))`); curves.push(c); return e(`IFCGRIDAXIS(${q(tag)},${c},.T.)`); };
    const U = g.xs.map((v, i) => axis(gridLabelAlpha(i), at(v, -d - 2), at(v, d + 2))), V = g.ys.map((v, i) => axis(String(i + 1), at(-w - 2, v), at(w + 2, v)));
    const rep = e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${body},'FootPrint','GeometricCurveSet',(${e(`IFCGEOMETRICCURVESET((${curves.join(',')}))`)}))`)}))`);
    const grid = e(`IFCGRID('${guid()}',${oh},${q(`Grid ${x.m.name || 'Building'}`)},'Indicative grid, not a structural design',$,${localPl(st)},${rep},(${U.join(',')}),(${V.join(',')}),$,.RECTANGULAR.)`); st.items.push(grid);
  };
  const blds = [];
  const allStoreys = [];
  const storey = (bldPl, name, elevation) => {
    const pl = e(`IFCLOCALPLACEMENT(${bldPl},${e(`IFCAXIS2PLACEMENT3D(${pt3(0, 0, elevation)},$,$)`)})`);
    const st = { s: e(`IFCBUILDINGSTOREY('${guid()}',${oh},${q(name)},$,$,${pl},$,$,.ELEMENT.,${f(elevation)})`), pl, items: [], spaces: [] };
    allStoreys.push(st);
    return st;
  };
  if (!D.masses.length) {
    const bldPl = e(`IFCLOCALPLACEMENT(${sitePl},${e(`IFCAXIS2PLACEMENT3D(${O},$,$)`)})`);
    blds.push(e(`IFCBUILDING('${guid()}',${oh},${q(altName || 'Building 1')},$,$,${bldPl},$,$,.ELEMENT.,$,$,$)`));
  }
  // the basement belongs to the only building, or to a car park of its own under several
  const basementStoreys = new Map();
  let basementHome = null, basementShapes = null;
  const basementStorey = (level) => {
    if (!basementStoreys.has(level.number)) {
      if (!basementHome) {
        const pl = e(`IFCLOCALPLACEMENT(${sitePl},${e(`IFCAXIS2PLACEMENT3D(${O},$,$)`)})`);
        const bld = D.masses.length === 1 ? buildingOne : e(`IFCBUILDING('${guid()}',${oh},'Basement car park',$,$,${pl},$,$,.ELEMENT.,$,$,$)`);
        if (bld !== buildingOne) blds.push(bld);
        basementHome = { bld, pl: D.masses.length === 1 ? buildingOnePl : pl };
      }
      const st = storey(basementHome.pl, level.name, level.elevation);
      e(`IFCRELAGGREGATES('${guid()}',${oh},$,$,${basementHome.bld},(${st.s}))`);
      basementStoreys.set(level.number, st);
    }
    return basementStoreys.get(level.number);
  };
  let buildingOne = null, buildingOnePl = null;
  for (const [massIdx, x] of D.masses.entries()) {
    const m = x.m;
    const tag = `B${massIdx + 1}`;
    const rawBldName = (m.name && String(m.name).trim() && String(m.name).trim().toLowerCase() !== 'building') ? String(m.name).trim() : (altName && D.masses.length === 1 && String(altName).trim().toLowerCase() !== 'building' ? String(altName).trim() : `Building ${massIdx + 1}`);
    const bldPl = e(`IFCLOCALPLACEMENT(${sitePl},${e(`IFCAXIS2PLACEMENT3D(${O},$,$)`)})`);
    const bld = e(`IFCBUILDING('${guid()}',${oh},${q(rawBldName)},${q(tag)},$,${bldPl},$,${q(rawBldName)},.ELEMENT.,$,$,$)`);
    blds.push(bld);
    if (!massIdx) { buildingOne = bld; buildingOnePl = bldPl; }
    const elev = new Map();
    for (let k = 0; k < m.floors; k++) elev.set(Math.round((floorBase(m, k)) * 100) / 100, null);
    const hs = [...elev.keys()].sort((a, b) => a - b), below = floorsBelow(x);      // a tower on a podium: its first floor is not Level 0
    const storeys = hs.map((h, i) => {
      const st = storey(bldPl, `Level ${i + below}`, h);
      elev.set(h, st);
      return st.s;
    });
    const topH = m.base + bodyHeight(m), parts = buildingParts(m), roofSt = storey(bldPl, 'Roof', topH);
    storeys.push(roofSt.s);
    e(`IFCRELAGGREGATES('${guid()}',${oh},$,$,${bld},(${storeys.join(',')}))`);
    putGrid(x, elev.get(hs[0]));
    const flatRoof = !parts.roof.length;
    const cores = coreItems(x), stairRows = x.stairs || [];
    const facades=ifcFacades(m, { wwr: project.units.wwr / 100 });
    const slabT = m.details ? detailsOf(m).slab : .3;
    const r1 = (v) => Math.round(v * 100) / 100;
    for (let k = 0; k < m.floors; k++) {
      const use=USES[floorUse(m,k)]?.label||floorUse(m,k);
      const h = Math.round((floorBase(m,k)) * 100) / 100, st = elev.get(h);
      // the top storey stops under the roof slab, which finishes at the building height
      const trim = k === m.floors - 1 && flatRoof ? slabT : 0, clear = storeyHeight(m,k) - slabT - trim;
      const shafts = k ? [...[...cores[k].lifts, ...(cores[k - 1].stairs)].flatMap(itemFootprint), ...(floorLayout(x, k - 1).planUnits || []).filter((u) => u.stair && !u.stair.last).map((u) => u.stair.shape)] : [];
      for (const s of m.shapes) {
        const pieces = shafts.length ? P.difference([s], shafts) : [s];
        const slab = e(`IFCSLAB('${guid()}',${oh},${q(`${use} slab L${hs.indexOf(h)}`)},$,$,${localPl(st)},${extrudeMany(pieces.map(profile), 0, slabT)},$,.FLOOR.)`);
        st.items.push(slab);
        const sArea = r1(P.shapeArea(s)), net = r1(P.regionArea(pieces));
        pset(slab, 'Dimensions', { Area: sArea, Volume: r1(sArea * slabT) });
        qto(slab, 'Qto_SlabBaseQuantities', { Width: slabT, GrossArea: sArea, GrossVolume: r1(sArea * slabT), NetArea: net, NetVolume: r1(net * slabT) });
        material('Concrete (concept)', slab); typed('SLAB', `Floor slab ${Math.round(slabT * 1000)}`, 'FLOOR', slab);
      }
      for(const facade of facades.filter(f=>f.floor===k)) {
        const pl=e(`IFCLOCALPLACEMENT(${st.pl},${e(`IFCAXIS2PLACEMENT3D(${pt3(...facade.origin,facade.base-h)},${Z},${dir(...facade.axis,0)})`)})`);
        const height = Math.max(facade.height - trim, ...[...facade.windows,...facade.doors].map(w => w.bottom + w.height));
        const wall=e(`IFCWALL('${guid()}',${oh},${q(`Facade wall ${use} ${facade.index+1}`)},$,$,${pl},${extrude(profile({outer:facade.wall,holes:[]}),0,height)},$,.STANDARD.)`);
        st.items.push(wall);
        pset(wall,'Pset_WallCommon',{IsExternal:true,LoadBearing:false,Reference:facade.courtyard?'Courtyard facade':'Facade'});
        { const len=r1(Math.abs(P.ringArea(facade.wall))/facade.thickness),open=[...facade.windows,...facade.doors].reduce((a,w)=>a+w.width*w.height,0);
          qto(wall,'Qto_WallBaseQuantities',{Length:len,Width:facade.thickness,Height:r1(height),GrossSideArea:r1(len*height),NetSideArea:r1(Math.max(0,len*height-open)),GrossVolume:r1(Math.abs(P.ringArea(facade.wall))*height)});
          material(wallMaterial,wall); typed('WALL',`Facade wall ${Math.round(facade.thickness*1000)}`,'STANDARD',wall); }
        pset(wall,'REA_ConceptFacade',{ProjectWWRAssumption:project.units.wwr/100,FacadeStyle:facade.system?facade.system.System:floorAppearance(m,k).facade,FacadeColor:facade.system?facade.system.WallColour:floorAppearance(m,k).color,Cornices:floorAppearance(m,k).cornices,ConceptOnly:true});
        for(const [i,w] of [...facade.windows,...facade.doors].entries()) {
          const kind=w.source.doorId?'Door':'Window',entity=kind.toUpperCase();
          const opPl=localPl({pl}),opening=e(`IFCOPENINGELEMENT('${guid()}',${oh},${q(`${kind} opening L${k} F${facade.index+1}-${i+1}`)},$,$,${opPl},${extrude(profile({outer:w.opening,holes:[]}),w.bottom,w.height)},$,.OPENING.)`);
          e(`IFCRELVOIDSELEMENT('${guid()}',${oh},$,$,${wall},${opening})`);
          const win=e(`IFC${entity}('${guid()}',${oh},${q(`${use} ${kind.toLowerCase()} L${k} F${facade.index+1}-${i+1}`)},$,$,${localPl({pl:opPl})},${extrude(profile({outer:w.glass,holes:[]}),w.bottom,w.height,w.frames)},$,${f(w.height)},${f(w.width)},.${entity}.,.NOTDEFINED.,$)`);
          if(kind==='Window')pset(win,'REA_ApertureAppearance',{Opacity:detailsOf(m).window_opacity,RecessFraction:detailsOf(m).window_depth,FrameColor:detailsOf(m).window_frame_color,FrameBorder:w.frames.length?.06:0,VisualOnly:true});
          qto(win,`Qto_${kind}BaseQuantities`,{Width:w.width,Height:w.height,Area:r1(w.width*w.height)});material(kind==='Window'?'Glazing (concept)':'Door (concept)',win);
          st.items.push(win);e(`IFCRELFILLSELEMENT('${guid()}',${oh},$,$,${opening},${win})`);
          pset(win,'REA_Concept'+kind,{Building:m.name||'Building',Floor:k,Facade:facade.index+1,Width:w.width,Height:w.height,NominalOpeningArea:w.width*w.height,WallThickness:facade.thickness,CurvedFacade:facade.curved,Courtyard:facade.courtyard,ConceptOnly:true});
        }
        if (facade.system) pset(wall, 'REA_FacadeSystem', facade.system);
        for (const [bi, b] of (facade.extras || []).entries()) {
          const slab = b.kind === 'balcony', shape = extrude(profile({ outer: b.outer, holes: [] }), b.bottom, b.height), name = `${slab ? 'Balcony' : 'Railing'} L${k} F${facade.index + 1}-${bi + 1}`;
          const it = slab ? e(`IFCSLAB('${guid()}',${oh},${q(name)},$,$,${localPl({ pl })},${shape},$,.FLOOR.)`) : e(`IFCRAILING('${guid()}',${oh},${q(name)},$,$,${localPl({ pl })},${shape},$,.BALUSTRADE.)`);
          st.items.push(it); material(slab ? 'Concrete (concept)' : 'Railing (concept)', it); shared(it, 'REA_ConceptBalcony', { Balcony: true, Type: b.type, ConceptOnly: true });
        }
        for (const [fi, fn] of (facade.fins || []).entries()) {
          const sh = e(`IFCSHADINGDEVICE('${guid()}',${oh},${q(`Shading fin (${fn.kind} ${fn.ori}) L${k} F${facade.index+1}-${fi+1}`)},$,$,${localPl({pl})},${extrude(profile({outer:fn.outer,holes:[]}),fn.bottom,fn.height)},$,.SUNSCREEN.)`);
          st.items.push(sh);
          material('Shading fin (concept)', sh);
          pset(sh, 'REA_ConceptFacade', { Orientation: fn.ori, FinKind: fn.kind, FinDepth: r1(fn.finDepth), FinSpacing: r1(fn.finSpacing), ConceptOnly: true });
        }
      }
      // spaces: homes, cores, corridors
      const L2 = floorLayout(x,k), inner = internalWalls(L2);
      const entrances = floorUse(m,k) === 'residential' ? homeDoors(L2, inner) : { doors: [], missing: [] };
      const nameOf = (u) => u.label || unitLabel(u.type);
      for (const [uIdx, u] of (L2.planUnits || L2.units).entries()) {      // tenants of an office; every floor of a planned house
        const unitId = `${tag}-L${String(k).padStart(2, '0')}-U${String(uIdx + 1).padStart(3, '0')}`;
        if (u.shape && u.shape.length) {
          const sp = e(`IFCSPACE('${guid()}',${oh},${q(u.type === 'office' ? u.label : `${nameOf(u)} ${u.id}`)},$,$,${localPl(st)},${extrudeMany(u.shape.map(profile), slabT, clear)},${q(unitLabel(u.type))},.${withRooms && homeRooms(u, L2).rooms.length ? 'COMPLEX' : 'ELEMENT'}.,.INTERNAL.,$)`);
          st.spaces.push(sp);
          const intArea = r1(u.areas ? u.areas.internal : u.area);
          const grossPolyArea = r1(u.shape.reduce((acc, s) => acc + P.shapeArea(s), 0));
          // the same measured areas as the viewer, figures and schedules (see FloorPlanGenerator.MEASUREMENT)
          pset(sp, 'Siteform_Unit', u.areas ? { UnitId: unitId, Building: rawBldName, BuildingTag: tag, UnitType: unitLabel(u.type), GrossArea: r1(u.areas.gross), WallAllowance: r1(u.areas.walls), BalconyArea: r1(u.areas.balcony),
            InternalArea: intArea, PartitionArea: r1(u.areas.partitions), RoomArea: r1(u.areas.rooms), UnallocatedArea: r1(u.areas.unallocated), NetArea: r1(u.areas.net),
            Rooms: (u.rooms || []).map((r) => `${r.name} ${r1(r.area)}`).join('; '), AreaBasis: 'schematic floor model: gross = walls + balcony + partitions + rooms + unallocated', Use: use, Level: hs.indexOf(h) }
            : { UnitId: unitId, Building: rawBldName, BuildingTag: tag, UnitType: unitLabel(u.type), InternalArea: intArea, AreaBasis: 'outline of the home in the layout, walls not deducted; gross and net areas are not known at this stage and are left out', Use: use, Level: hs.indexOf(h) });
          pset(sp, 'Pset_SpaceCommon', { Reference: unitId, Category: unitLabel(u.type), IsExternal: false, NetFloorArea: intArea });      // read by Masterplan Twin; its basis stands in Siteform_Unit.AreaBasis
          qto(sp, 'Qto_SpaceBaseQuantities', { Height: r1(clear), NetFloorArea: intArea, ...(u.areas ? { GrossFloorArea: grossPolyArea } : {}) });
          if (u.type === 'office') pset(sp, 'REA_OfficeTenant', { Tenant: u.label, NetArea: intArea, People: u.people, Desks: u.desks, MeetingRooms: u.meeting, DoorsToCorridor: u.exits, ConceptOnly: true });
          else pset(sp, 'REA_Home', { HomeType: unitLabel(u.type), Area: intArea, Storey: `Level ${hs.indexOf(h) + below}`, Number: unitId, EntranceDoor: L2.planUnits ? (k ? 'On the ground floor' : 'On the floor plan') : entrances.missing.includes(uIdx) ? 'Not modelled: no 0.9 m stretch of wall onto a corridor or core' : 'Modelled' });
          if (withRooms) {
            const parts = putRooms(u, L2, { st, unitId, clear, slabT });
            if (parts.length) e(`IFCRELAGGREGATES('${guid()}',${oh},$,$,${sp},(${parts.join(',')}))`);
          }
          if (L2.house) { const key = m.homeOf || m.id; if (!houses.has(key)) houses.set(key, { name: rawBldName, spaces: [] }); houses.get(key).spaces.push(sp); }
        }
        for (const s of u.balcony || []) {
          const sp = e(`IFCSPACE('${guid()}',${oh},${q(`Balcony ${u.id}`)},$,$,${localPl(st)},${extrude(profile(s), slabT, clear)},'Balcony',.ELEMENT.,.EXTERNAL.,$)`);
          st.spaces.push(sp);
          const bArea = r1(P.shapeArea(s));
          pset(sp, 'Siteform_Balcony', { UnitId: unitId, Unit: String(u.id), Area: bArea, Level: hs.indexOf(h) });
          pset(sp, 'Pset_SpaceCommon', { Reference: unitId, Category: 'Balcony', IsExternal: true, NetFloorArea: bArea });
        }
      }
      // homes of a fixed plan (rooms without walls of their own): the partitions as the drawings show them, door openings left as gaps
      if (withRooms && (L2.planUnits || L2.units).some((u) => u.rooms?.length && !u.walls)) for (const [i, s] of floorKit(x, k, project).walls.partition.entries()) {
        const wall = e(`IFCWALL('${guid()}',${oh},${q(`Partition ${tag}-L${String(k).padStart(2, '0')}-${i + 1}`)},$,$,${localPl(st)},${shapeOnce([s], slabT, clear)},$,.PARTITIONING.)`); st.items.push(wall);
        shared(wall, 'REA_ConceptWall', { Kind: 'Partition', ConceptOnly: true, Note: 'Fixed plan; door openings are left as gaps to the ceiling' }); shared(wall, 'Pset_WallCommon', { IsExternal: false, LoadBearing: false, Reference: 'Partition' }); material('Partition (concept)', wall); typed('WALL', `Partition ${Math.round(WALLS.partition * 1000)}`, 'PARTITIONING', wall);
      }
      for (const s of L2.cores) {
        const sp = e(`IFCSPACE('${guid()}',${oh},'Core',$,$,${localPl(st)},${extrude(profile(s), slabT, clear)},'Core',.ELEMENT.,.INTERNAL.,$)`);
        st.spaces.push(sp); pset(sp, 'Pset_SpaceCommon', { Category: 'Core', IsExternal: false });
        const c = cores[k];
        shared(sp, 'REA_ConceptCore', { StairsCounted: c.need.stairs, LiftsCounted: c.need.lifts, StairsNotDrawn: c.short.stair, LiftsNotDrawn: c.short.lift, Note: c.packed ? 'Stair and lift positions inside the core are indicative' : 'Stairs placed by the layout; lift positions are indicative' });
      }
      for (const s of L2.corridor) { const sp = e(`IFCSPACE('${guid()}',${oh},'Corridor',$,$,${localPl(st)},${extrude(profile(s), slabT, clear)},'Corridor',.ELEMENT.,.INTERNAL.,$)`); st.spaces.push(sp); pset(sp, 'Pset_SpaceCommon', { Category: 'Corridor', IsExternal: false }); }
      // shops: one space for the floor, with the net area the figures use; the tenants are not divided at this stage
      if (floorUse(m, k) === 'retail' && !(L2.planUnits || L2.units).length) {
        const region = P.difference(m.shapes, P.union(L2.cores, L2.corridor)), net = x.floorData?.[k]?.nia;
        if (P.regionArea(region) > 1) {
          const sp = e(`IFCSPACE('${guid()}',${oh},${q(`Shops ${tag}-L${String(k).padStart(2, '0')}`)},$,$,${localPl(st)},${extrudeMany(region.map(profile), slabT, clear)},'Shops',.ELEMENT.,.INTERNAL.,$)`);
          st.spaces.push(sp); pset(sp, 'Pset_SpaceCommon', { Category: 'Shops', IsExternal: false, ...(net ? { NetFloorArea: r1(net) } : {}) });
          if (net) qto(sp, 'Qto_SpaceBaseQuantities', { Height: r1(clear), NetFloorArea: r1(net) });
          shared(sp, 'Other', { Category: 'Areas' });      // ArchiTwin Hub: a space to let, not a home (unit_rules.py)
        }
      }
      // internal walls between homes, along corridors and round cores
      const wallH = clear;
      const innerHosts = [];
      for (const [wi, w] of inner.entries()) {
        const hostPl = localPl(st);
        const wall = e(`IFCWALL('${guid()}',${oh},${q(`${w.label} L${hs.indexOf(h)}-${wi + 1}`)},$,$,${hostPl},${extrude(profile({ outer: w.outline, holes: [] }), slabT, wallH)},$,.${w.predefined}.)`);
        st.items.push(wall);
        pset(wall, 'Pset_WallCommon', { IsExternal: false, LoadBearing: w.loadBearing, Reference: w.label });
        pset(wall, 'REA_ConceptWall', { Kind: w.label, ConceptOnly: true, Note: 'Centred on the layout line; thickness is a concept allowance' });
        qto(wall, 'Qto_WallBaseQuantities', { Length: r1(w.length), Width: w.thickness, Height: r1(wallH), GrossSideArea: r1(w.length * wallH), GrossVolume: r1(w.length * w.thickness * wallH) });
        material(w.material, wall); typed('WALL', `${w.label} ${Math.round(w.thickness * 1000)}`, w.predefined, wall);
        innerHosts.push({ wall, pl: hostPl });
      }
      // one entrance door per home, in the wall it shares with the corridor or core
      for (const d of entrances.doors) {
        const host = innerHosts[d.wallIndex], u = L2.units[d.unitIndex];
        const unitId = `${tag}-L${String(k).padStart(2, '0')}-U${String(d.unitIndex + 1).padStart(3, '0')}`;
        const height = Math.min(HOME_DOOR.height, clear - .1);
        const rect = (w, t) => P.orientedRect(d.centre, w, t, d.angle);
        const opPl = localPl(host), opening = e(`IFCOPENINGELEMENT('${guid()}',${oh},${q(`Door opening ${unitId}`)},$,$,${opPl},${box(rect(HOME_DOOR.width, d.thickness + .06).outer, slabT, height)},$,.OPENING.)`);
        e(`IFCRELVOIDSELEMENT('${guid()}',${oh},$,$,${host.wall},${opening})`);
        const door = e(`IFCDOOR('${guid()}',${oh},${q(`Home entrance door ${unitId}`)},$,$,${localPl({ pl: opPl })},${box(rect(HOME_DOOR.width, HOME_DOOR.leaf).outer, slabT, height)},${q(unitId)},${f(height)},${f(HOME_DOOR.width)},.DOOR.,.NOTDEFINED.,$)`);
        e(`IFCRELFILLSELEMENT('${guid()}',${oh},$,$,${opening},${door})`);
        st.items.push(door);
        shared(door, 'Pset_DoorCommon', { IsExternal: false, Reference: 'Home entrance' });
        shared(door, 'REA_HomeDoor', { HomeType: unitLabel(u.type), Storey: `Level ${hs.indexOf(h) + below}`, ConceptOnly: true });
        material('Door (concept)', door); typed('DOOR', 'Home entrance door 900x2100', 'DOOR', door);
      }
      // indicative columns on the structural screen's grid (occupied floors only, none inside cores)
      if (withColumns && ['residential', 'office', 'hotel'].includes(floorUse(m,k))) {
        const g = gridOf(x);
        for (const [ci, c] of (g?.grid.columns || []).entries()) {
          if ((L2.cores || []).some((s) => P.inShape(c, s))) continue;
          const a = g.grid.frame.angle || 0, ca = Math.cos(a), sa = Math.sin(a), hsz = columnSize / 2;
          const sq = [[-hsz, -hsz], [hsz, -hsz], [hsz, hsz], [-hsz, hsz]].map(([u, v]) => [c[0] + u * ca - v * sa, c[1] + u * sa + v * ca]);
          const col = e(`IFCCOLUMN('${guid()}',${oh},${q(`Indicative column L${hs.indexOf(h)}-${ci + 1}`)},$,$,${localPl(st)},${extrude(profile({ outer: sq, holes: [] }), slabT, wallH)},$,.COLUMN.)`);
          st.items.push(col);
          pset(col, 'Pset_ColumnCommon', { LoadBearing: true, IsExternal: false, Reference: 'Indicative grid' });
          pset(col, 'REA_ConceptStructure', { Indicative: true, SpanX: r1(g.grid.spans[0]), SpanY: r1(g.grid.spans[1]), SpanLimit: g.maxSpan, Note: 'Indicative grid from the structure screen, not a structural design' });
          qto(col, 'Qto_ColumnBaseQuantities', { Length: r1(wallH), CrossSectionArea: columnSize * columnSize, GrossVolume: r1(columnSize * columnSize * wallH) });
          material('Concrete (concept)', col); typed('COLUMN', `Indicative column ${columnSize * 1000}x${columnSize * 1000}`, 'COLUMN', col);
        }
      }
    }
    // stairs: a dog-leg in each stair position from every storey to the one above
    const putStair = (st, item, base, rise, name) => {
      const made = stairSolids(item, base, rise);
      if (!made) return false;
      const solids = made.solids.flatMap((o) => o.region.map((r) => e(`IFCEXTRUDEDAREASOLID(${profile(r)},${e(`IFCAXIS2PLACEMENT3D(${pt3(0, 0, o.z)},$,$)`)},${Z},${f(o.height)})`)));
      const shape = e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${body},'Body','SweptSolid',(${solids.join(',')}))`)}))`);
      const stair = e(`IFCSTAIR('${guid()}',${oh},${q(name)},$,$,${localPl(st)},${shape},$,.HALF_TURN_STAIR.)`);
      st.items.push(stair);
      shared(stair, 'Pset_StairCommon', { NumberOfRiser: made.risers, NumberOfTreads: made.risers - 2, RiserHeight: Math.round(made.riser * 1000) / 1000, TreadLength: made.going });
      material('Concrete (concept)', stair);
      return true;
    };
    for (const [i, row] of stairRows.entries()) if (row.valid) {
      const st = elev.get(Math.round(floorBase(m, row.floor) * 100) / 100);
      const solids = row.solids.flatMap((o) => o.region.map((r) => e(`IFCEXTRUDEDAREASOLID(${profile(r)},${e(`IFCAXIS2PLACEMENT3D(${pt3(0, 0, o.z - floorBase(m, row.floor))},$,$)`)},${Z},${f(o.height)})`)));
      const shape = e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${body},'Body','SweptSolid',(${solids.join(',')}))`)}))`);
      const stair = e(`IFCSTAIR('${guid()}',${oh},${q(`Concept stair L${row.floor}-${i + 1}`)},$,$,${localPl(st)},${shape},$,.HALF_TURN_STAIR.)`);
      st.items.push(stair); material('Concrete (concept)', stair);
    }
    for (let k = 0; k < m.floors; k++) for (const u of floorLayout(x, k).planUnits || []) if (u.stair && !u.stair.last) {
      const f0 = u.stair.rect; putStair(elev.get(Math.round(floorBase(m, k) * 100) / 100), { centre: f0.c, angle: u.stair.run, w: f0.w, d: f0.d, settings: houseStair(f0, storeyHeight(m, k)) }, slabT, storeyHeight(m, k), `House stair L${k} to L${k + 1}`);
    }
    if (!stairRows.length) for (let k = 0; k < m.floors - 1; k++) for (const [i, item] of cores[k].stairs.entries())
      putStair(elev.get(Math.round(floorBase(m, k) * 100) / 100), item, slabT, storeyHeight(m, k), `Stair ${i + 1} L${k} to L${k + 1}`);
    // and down through the basement, under the buildings that stand on the ground
    if (m.base < .1) for (const level of parking.levels) for (const [i, item] of cores[0].stairs.entries()) {
      const st = basementStorey(level);
      putStair(st, item, BASEMENT.slab, parking.height, `Stair ${i + 1} ${level.name} (${tag})`);
    }
    // lifts: one element per shaft, over the storeys it serves
    const shaftRows = new Map();
    for (let k = 0; k < m.floors; k++) for (const item of cores[k].lifts) {
      const key = itemKey(item), row = shaftRows.get(key) || { item, from: k, to: k };
      row.to = k; shaftRows.set(key, row);
    }
    for (const [i, row] of [...shaftRows.values()].entries()) {
      const down = row.from === 0 && m.base < .1 && parking.levels.length;
      const st = down ? basementStorey(parking.levels.at(-1)) : elev.get(Math.round(floorBase(m, row.from) * 100) / 100);
      const bottom = down ? BASEMENT.slab : slabT, height = floorBase(m, row.to + 1) - floorBase(m, row.from) - slabT + (down ? parking.levels.length * parking.height + slabT - BASEMENT.slab : 0);
      const lift = e(`IFCTRANSPORTELEMENT('${guid()}',${oh},${q(`Lift ${i + 1} (${tag})`)},$,$,${localPl(st)},${box(itemFootprint(row.item).outer, bottom, height)},$,.ELEVATOR.)`);
      st.items.push(lift);
      shared(lift, 'REA_ConceptLift', { ShaftWidth: row.item.w, ShaftDepth: row.item.d, Note: 'Indicative shaft position, not a lift design' });
    }
    // Roof surface uses the same envelope as the viewer; flat roofs finish at the building height.
    const use=USES[floorUse(m,m.floors-1)]?.label||m.use;
    const level = topH, stTop = roofSt;
    if (stTop) {
      const faces=[...parts.roof,...parts.roofLights.filter(l=>l.kind!=='flush').flatMap(l=>[l.glass,...l.frames,...l.walls,...l.cap])];
      if(faces.length) {
        const roofPl=localPl(stTop),roof=e(`IFCROOF('${guid()}',${oh},${q(`${use} pitched roof`)},$,$,${roofPl},${faceShape(faces,level)},$,.NOTDEFINED.)`);stTop.items.push(roof);
        if(hasRoofShape(m))qto(roof,'Qto_RoofBaseQuantities',{GrossArea:r1(roofSurfaceArea(m))});
        for(const [i,light]of parts.roofLights.filter(l=>l.kind==='flush').entries()){
          const opPl=localPl({pl:roofPl}),opening=e(`IFCOPENINGELEMENT('${guid()}',${oh},${q(`Roof light opening ${i+1}`)},$,$,${opPl},${faceShape(roofLightOpening(light),level,true)},$,.OPENING.)`);
          e(`IFCRELVOIDSELEMENT('${guid()}',${oh},$,$,${roof},${opening})`);
          const window=e(`IFCWINDOW('${guid()}',${oh},${q(`Roof light ${i+1}`)},$,$,${localPl({pl:opPl})},${faceShape([light.glass,...light.frames],level)},$,${f(light.length)},${f(light.width)},.SKYLIGHT.,.NOTDEFINED.,$)`);
          stTop.items.push(window);e(`IFCRELFILLSELEMENT('${guid()}',${oh},$,$,${opening},${window})`);
          pset(window,'REA_ConceptRoofWindow',{Building:m.name||'Building',Width:light.width,LengthOnSlope:light.length,Slope:light.slope,OpeningDepth:.3,ConceptOnly:true});
        }
        if(x.roofSpace)pset(roof,'REA_ConceptRoofSpace',{CandidateArea:x.roofSpace.area,CoreReservation:x.roofSpace.coreArea,ClearVolume:x.roofSpace.volume,FloorElevation:x.roofSpace.base,MinimumClearHeight:x.roofSpace.minimum,EnvelopeValid:x.roofSpace.valid,VerticalLining:x.roofSpace.lining,FloorBuildUp:x.roofSpace.build,IncludedInFloorTotals:false,AccessReviewed:false,ConceptOnly:true});
        if(x.roofSpace?.layout)pset(roof,'REA_ConceptRoofRooms',{Count:x.roofSpace.layout.rooms.length,NetPlanArea:x.roofSpace.layout.roomArea,CirculationArea:x.roofSpace.layout.corridorArea,PartitionArea:x.roofSpace.layout.wallArea,UnallocatedArea:x.roofSpace.layout.unusedArea,HabitableUseReviewed:false,IncludedInFloorTotals:false});
        if(parts.roofLights.length&&hasRoofShape(m))pset(roof,'REA_ConceptRoofLights',{Count:parts.roofLights.length,Width:parts.roofLights[0].width,LengthOnSlope:parts.roofLights[0].length,ConceptOnly:true});
        else if(parts.roofLights.length)pset(roof,'REA_ConceptRoofLights',{Count:parts.roofLights.length,Width:detailsOf(m).roof_light_width,LengthOnSlope:detailsOf(m).roof_aperture_style==='flush'?detailsOf(m).roof_light_length:0,Spacing:detailsOf(m).roof_light_spacing,FlushOnly:detailsOf(m).roof_aperture_style==='flush',Style:detailsOf(m).roof_aperture_style,DormerCheek:detailsOf(m).dormer_sides,DormerTop:detailsOf(m).dormer_top,DormerHeight:detailsOf(m).dormer_height,DormerPitch:detailsOf(m).dormer_pitch,ConceptOnly:true});
      } else for (const s of P.difference(m.shapes,roofAccessRegion(m,x.floorData))) {
        const rs = e(`IFCSLAB('${guid()}',${oh},${q(`${use} roof`)},$,$,${localPl(stTop)},${extrude(profile(s), -slabT, slabT)},$,.ROOF.)`);
        stTop.items.push(rs); const ra = r1(P.shapeArea(s));
        qto(rs, 'Qto_SlabBaseQuantities', { Width: slabT, GrossArea: ra, GrossVolume: r1(ra * slabT) });
        material('Concrete (concept)', rs); typed('SLAB', `Roof slab ${Math.round(slabT * 1000)}`, 'ROOF', rs);
      }
    }
  }
  // basement: floor slab, perimeter walls and every marked bay, per level
  for (const [li, level] of parking.levels.entries()) {
    const st = basementStorey(level), lowest = li === parking.levels.length - 1;
    for (const s of parking.region) {
      const slab = e(`IFCSLAB('${guid()}',${oh},${q(`${level.name} floor slab`)},$,$,${localPl(st)},${extrude(profile(s), 0, BASEMENT.slab)},$,.${lowest ? 'BASESLAB' : 'FLOOR'}.)`);
      st.items.push(slab);
      const area = P.shapeArea(s);
      qto(slab, 'Qto_SlabBaseQuantities', { Width: BASEMENT.slab, GrossArea: area, GrossVolume: area * BASEMENT.slab });
      material('Concrete (concept)', slab);
    }
    for (const [wi, w] of parking.walls.entries()) {
      const wall = e(`IFCWALL('${guid()}',${oh},${q(`${level.name} wall ${wi + 1}`)},$,$,${localPl(st)},${box(w.outline, BASEMENT.slab, parking.height - BASEMENT.slab)},$,.STANDARD.)`);
      st.items.push(wall);
      pset(wall, 'Pset_WallCommon', { IsExternal: true, LoadBearing: true, Reference: 'Basement wall' });
      material('Concrete (concept)', wall);
    }
    basementShapes ||= bayShapes(parking.bays, BASEMENT.slab, BASEMENT.bayClear);
    for (const [bi, shape] of basementShapes.entries()) st.spaces.push(paintBay(shape, localPl(st), `Bay B${level.number}-${String(bi + 1).padStart(3, '0')}`, level.name));
  }
  const surface = bayShapes(parking.surface, 0, BASEMENT.mark).map((shape, i) => paintBay(shape, localPl({ pl: sitePl }), `Surface bay ${i + 1}`, 'Ground'));
  if (surface.length) e(`IFCRELAGGREGATES('${guid()}',${oh},$,$,${site},(${surface.join(',')}))`);
  // T-057: Streets and street trees under IfcSite (only when streets exist, leaving street-free exports unchanged)
  const streets = streetsModel(project, D);
  if (!streets.empty) {
    const siteElements = [];
    const groundZ = 0;            // the model's zero is the building platform; its height above sea level is on the site
    for (const [si, strip] of streets.strips.entries()) {
      const profs = strip.region.filter((s) => s?.outer?.length >= 3).map(profile);
      if (!profs.length) continue;
      const rep = extrudeMany(profs, groundZ, STREET_SURFACE_THICKNESS);
      const name = `${strip.streetName} - ${strip.stripKind}${streets.strips.length > 1 ? ` (${si + 1})` : ''}`;
      const el = e(`IFCCIVILELEMENT('${guid()}',${oh},${q(name)},$,${q(strip.stripKind)},${localPl({ pl: sitePl })},${rep},$)`);
      siteElements.push(el);
      pset(el, 'REA_Street', {
        StreetName: strip.streetName,
        StreetType: strip.streetType,
        StripKind: strip.stripKind,
        Width: strip.width,
        Length: strip.length,
        Area: Math.round(strip.area * 100) / 100,
        ConceptOnly: true,
      });
    }
    const octRing = (cx, cy, rad) => Array.from({ length: 8 }, (_, k) => {
      const ang = (k * Math.PI) / 4;
      return [cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad];
    });
    for (const [ti, tr] of streets.trees.entries()) {
      const rad = Math.max(0.5, tr.crownWidth / 2);
      const rep = extrude(profile({ outer: octRing(tr.x, tr.y, rad), holes: [] }), groundZ + 2.0, 2.5);
      const el = e(`IFCGEOGRAPHICELEMENT('${guid()}',${oh},${q(`Street tree ${ti + 1} (${tr.species})`)},$,'Tree',${localPl({ pl: sitePl })},${rep},$,.NOTDEFINED.)`);
      siteElements.push(el);
      pset(el, 'REA_StreetTree', {
        Species: tr.species,
        CrownWidth: tr.crownWidth,
        StreetName: tr.streetName,
        ConceptOnly: true,
      });
    }
    if (siteElements.length) {
      e(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid()}',${oh},$,$,(${siteElements.join(',')}),${site})`);
    }
  }
  // a house on several floors: its floors are one home
  for (const h of houses.values()) if (h.spaces.length > 1) { const z = e(`IFCZONE('${guid()}',${oh},${q(h.name)},'One home on several floors','Home',${q(h.name)})`); e(`IFCRELASSIGNSTOGROUP('${guid()}',${oh},$,$,(${h.spaces.join(',')}),$,${z})`); }
  if (blds.length) e(`IFCRELAGGREGATES('${guid()}',${oh},$,$,${site},(${blds.join(',')}))`);
  for (const { name, props, targets } of sharedSets.values()) pset(targets.join(','), name, props);
  for (const { m, items } of materials.values()) e(`IFCRELASSOCIATESMATERIAL('${guid()}',${oh},$,$,(${items.join(',')}),${m})`);
  for (const { t, items } of types.values()) e(`IFCRELDEFINESBYTYPE('${guid()}',${oh},$,$,(${items.join(',')}),${t})`);
  if (types.size) e(`IFCRELDECLARES('${guid()}',${oh},$,$,${proj},(${[...types.values()].map((v) => v.t).join(',')}))`);
  for (const st of allStoreys) {
    if (!st) continue;
    if (st.items.length) e(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid()}',${oh},$,$,(${st.items.join(',')}),${st.s})`);
    if (st.spaces.length) e(`IFCRELAGGREGATES('${guid()}',${oh},$,$,${st.s},(${st.spaces.join(',')}))`);
  }
  const head = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');\nFILE_NAME(${q(project.name + '.ifc')},'${new Date().toISOString().slice(0, 19)}',(''),(''),'ArchiTwin Concept','ArchiTwin Concept','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n`;
  const output=head+L.join('\n')+'\nENDSEC;\nEND-ISO-10303-21;\n';assertIFC(output);return output;
}

// ------------------------------------------------------------------ meshes
function massGeometries(D) {
  const out=[];
  for(const x of D.masses) {
    const solid=x.m.details||hasFacadeSystem(x.m);          // a building with a facade is exported with it
    if(solid) {
      for(const geometry of exportBuildingGeometry(x.m,x.floorData||x.layout)) {
        const g=geometry.index ? geometry.toNonIndexed() : geometry;
        g.rotateX(Math.PI/2);out.push({x,pos:g.attributes.position.array});
        g.dispose();if(g!==geometry)geometry.dispose();
      }
    } else for(const s of x.m.shapes) {
      const sh=new THREE.Shape(s.outer.map(p=>new THREE.Vector2(...p)));
      for(const h of s.holes||[])sh.holes.push(new THREE.Path(h.map(p=>new THREE.Vector2(...p))));
      const g=new THREE.ExtrudeGeometry(sh,{depth:bodyHeight(x.m),bevelEnabled:false});g.translate(0,0,x.m.base);
      out.push({x,pos:g.attributes.position.array});g.dispose();
    }
    if(!solid) {
      const parts=buildingParts(x.m),pos=[...parts.roof,...parts.roofLights.map(l=>l.glass)].flatMap(f=>Array.from({length:f.length-2},(_,i)=>[f[0],f[i+1],f[i+2]]).flat(2));
      if(pos.length)out.push({x,pos});
    }
  }
  return out;
}

export function toOBJ(project, D) {
  let s = `# ArchiTwin Concept export – ${project.name}\n# units: metres, Z up\n`, base = 1;
  massGeometries(D).forEach(({ x, pos }, i) => {
    s += `o ${x.m.use}_${i + 1}_${x.m.floors}F\n`;
    for (let k = 0; k < pos.length; k += 3) s += `v ${pos[k].toFixed(3)} ${pos[k + 1].toFixed(3)} ${pos[k + 2].toFixed(3)}\n`;
    for (let k = 0; k < pos.length / 3; k += 3) s += `f ${base + k} ${base + k + 1} ${base + k + 2}\n`;
    base += pos.length / 3;
  });
  // the levels, homes, cores, stairs, lifts and parking as named objects of their own
  const cache = new Map(), out = [s];
  for (const part of modelParts(project, D)) {
    const { pos } = prismTriangles(THREE, part, cache);
    out.push(`o ${part.kind.replace(/ /g, '-')}_${part.name}${part.info.HomeType ? '_' + part.info.HomeType.replace(/ /g, '-') : ''}\n`);
    for (let k = 0; k < pos.length; k += 3) out.push(`v ${pos[k].toFixed(3)} ${pos[k + 1].toFixed(3)} ${(pos[k + 2] + part.z0).toFixed(3)}\n`);
    for (let k = 0; k < pos.length / 3; k += 3) out.push(`f ${base + k} ${base + k + 1} ${base + k + 2}\n`);
    base += pos.length / 3;
  }
  return out.join('');
}

export function toDXF3D(project, D) {
  const dx = new DXF();
  const zOff = zeroOffset(project.site?.zeroPoint);
  const sh2 = (ring) => (zOff.dx || zOff.dy) ? ring.map((p) => [p[0] + zOff.dx, p[1] + zOff.dy]) : ring;
  const sh3 = (p) => [p[0] + zOff.dx, p[1] + zOff.dy, p[2] + zOff.dz];
  for (const s of D.plot) {
    dx.poly(sh2(s.outer), true, dx.layer('SITE-PLOT', 1), zOff.dz);
    for (const h of s.holes || []) dx.poly(sh2(h), true, dx.layer('SITE-PLOT', 1), zOff.dz);
  }
  for (const s of D.buildable) {
    dx.poly(sh2(s.outer), true, dx.layer('SITE-SETBACK', 2), zOff.dz);
    for (const h of s.holes || []) dx.poly(sh2(h), true, dx.layer('SITE-SETBACK', 2), zOff.dz);
  }
  for (const b of project.site.context?.buildings || []) dx.poly(sh2(b.outer), true, dx.layer('CONTEXT', 8), zOff.dz);
  const colors = { residential: 30, office: 5, retail: 6, hotel: 200, parking: 8 };
  for (const { x, pos } of massGeometries(D)) {
    const ly = dx.layer(`MASS-${x.m.use.toUpperCase()}`, colors[x.m.use] || 7);
    for (let k = 0; k < pos.length; k += 9) dx.face(sh3([pos[k], pos[k + 1], pos[k + 2]]), sh3([pos[k + 3], pos[k + 4], pos[k + 5]]), sh3([pos[k + 6], pos[k + 7], pos[k + 8]]), null, ly);
  }
  const cache = new Map();
  for (const part of modelParts(project, D)) {
    const name = part.kind === 'Home' ? `HOMES-${part.info.HomeType}` : part.kind === 'Parking bay' ? 'PARKING-BAYS' : part.kind;
    const ly = dx.layer(name.toUpperCase().replace(/[^A-Z0-9]+/g, '-'), { Home: 40, Core: 1, Corridor: 9, Stair: 3, 'Lift shaft': 4, 'Parking bay': 2 }[part.kind] || 8);
    const { pos } = prismTriangles(THREE, part, cache);
    for (let k = 0; k < pos.length; k += 9) dx.face(...[0, 3, 6].map((o) => sh3([pos[k + o], pos[k + o + 1], pos[k + o + 2] + part.z0])), null, ly);
  }
  for(const x of D.masses) for(let k=1;k<x.m.floors;k++) for(const s of x.m.shapes) dx.poly(sh2(s.outer),true,dx.layer('FLOOR-LINES',9),floorBase(x.m,k)+zOff.dz);
  const streets = streetsModel(project, D);
  if (!streets.empty) {
    const z0 = zOff.dz;                 // same zero as the buildings
    for (const strip of streets.strips) {
      const ly = dx.layer(strip.dxfLayer.layer, strip.dxfLayer.color);
      for (const s of strip.region) {
        if (s.outer?.length >= 3) dx.poly(sh2(P.ccw(s.outer)), true, ly, z0);
        for (const h of s.holes || []) if (h?.length >= 3) dx.poly(sh2(P.cw(h)), true, ly, z0);
      }
    }
    const markLy = dx.layer('STREET-MARKING', 7);
    for (const [a, b] of streets.markings) dx.line(sh3([a[0], a[1], 0]), sh3([b[0], b[1], 0]), markLy);
    const centreLy = dx.layer('STREET-CENTRE', 1);
    for (const c of streets.centres) dx.poly(sh2(c.points), false, centreLy, z0);
    const treeLy = dx.layer('STREET-TREE', 3);
    for (const tr of streets.trees) dx.circle(tr.x + zOff.dx, tr.y + zOff.dy, Math.max(0.5, tr.crownWidth / 2), treeLy, z0);
  }
  return dx.toString();
}

export function toDotBIM(project, D) {
  const meshes = [], elements = [];
  massGeometries(D).forEach(({ x, pos }, i) => {
    meshes.push({ mesh_id: i, coordinates: Array.from(pos, (v) => Math.round(v * 1000) / 1000), indices: [...Array(pos.length / 3).keys()] });
    const c = new THREE.Color(USES[x.m.use]?.color ?? 0xcccccc);
    elements.push({ info: { Name: `${USES[x.m.use]?.label || x.m.use} ${i + 1}`, Use: x.m.use, Storeys: String(x.m.floors), 'Floor height': String(x.m.ftf), 'Floor definitions': JSON.stringify(Array.from({length:x.m.floors},(_,k)=>({floor:k,use:floorUse(x.m,k),height:storeyHeight(x.m,k),base:floorBase(x.m,k)}))), GFA: String(Math.round(x.gfa)), Homes: String((x.floorData||[]).filter(y=>y.use==='residential').reduce((t,y)=>t+y.units,0)) },
      mesh_id: i, vector: { x: 0, y: 0, z: 0 }, rotation: { qx: 0, qy: 0, qz: 0, qw: 1.0 }, guid: crypto.randomUUID(), type: 'Building volume',
      color: { r: Math.round(c.r * 255), g: Math.round(c.g * 255), b: Math.round(c.b * 255), a: 255 } });
  });
  // levels, homes, cores, stairs, lifts and parking; the same shape on every floor is one mesh, moved up
  const cache = new Map(), ids = new Map();
  const tones = { Home: [233, 196, 140], Core: [150, 150, 160], Corridor: [200, 200, 200], Stair: [120, 140, 170], 'Lift shaft': [90, 110, 150], 'Parking bay': [240, 240, 240] };
  for (const part of modelParts(project, D)) {
    const { key, pos } = prismTriangles(THREE, part, cache);
    if (!ids.has(key)) { ids.set(key, meshes.length); meshes.push({ mesh_id: meshes.length, coordinates: pos, indices: [...Array(pos.length / 3).keys()] }); }
    const [r, g, b] = tones[part.kind] || [170, 165, 155];
    elements.push({ info: { Name: part.name, ...part.info }, mesh_id: ids.get(key), vector: { x: 0, y: 0, z: Math.round(part.z0 * 1000) / 1000 }, rotation: { qx: 0, qy: 0, qz: 0, qw: 1.0 }, guid: crypto.randomUUID(), type: part.kind,
      color: { r, g, b, a: 255 } });
  }
  return JSON.stringify({ schema_version: '1.0.0', meshes, elements, info: { Project: project.name, Generator: 'ArchiTwin Concept' } });
}

// ------------------------------------------------------------------ Excel
/** Balcony area of each home on floor k of a building with a facade system: the balconies that stand in front of its rooms. Map(index of the home -> m²). */
export function balconiesOfHomes(x, k) {
  const out = new Map(), homes = floorLayout(x, k).units; if (!hasFacadeSystem(x.m)) return out;
  for (const b of buildingParts(x.m).balconies) if (b.floor === k) {
    const n = [Math.sin(b.angle), -Math.cos(b.angle)], d = b.d / 2 + 0.6, i = homes.findIndex((u) => P.inRegion([b.x - n[0] * d, b.y - n[1] * d], u.shape));
    if (i >= 0) out.set(i, (out.get(i) || 0) + b.w * b.d);
  }
  return out;
}
export function toXLSX(project, D, altName, analysis) {
  const X = window.XLSX;
  const wb = X.utils.book_new();
  const r1 = (v, d = 1) => (v == null || !isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
  const given = (s) => { const v = String(s ?? '').trim(); return v && v.toLowerCase() !== 'building' ? v : ''; };
  /** The name of a building as the drawings and the list of buildings show it, never its id. */
  const bName = (x) => { const i = D.masses.indexOf(x); return given(x.m.name) || (D.masses.length === 1 && given(altName)) || `Building ${i + 1}`; };
  /** A table without the columns that hold nothing in any of its rows. */
  const filled = (rows) => { const keep = rows[0].map((_, c) => rows.slice(1).some((r) => r[c] !== undefined && r[c] !== null && r[c] !== '')); return rows.map((r) => r.filter((_, c) => keep[c])); };
  const summary = [
    ['Item', 'Value'],
    ['Project', project.name], ['Design', altName || ''], ['Address', project.site.address || ''], [],
    ['Plot area (m²)', r1(D.plotArea)],
    ...(D.plotHolesArea > 0 ? [['Plot area net (m²)', r1(D.plotNetArea)], ['Plot holes area (m²)', r1(D.plotHolesArea)], ['FAR / coverage basis', 'Gross plot area']] : []),
    ['Buildable area after setbacks (m²)', r1(P.regionArea(D.buildable))],
    ['Gross built area (m²)', r1(D.gross)], ['GIA estimate (m²)', r1(D.gia)], ['GFA (m²)', r1(D.gfa)], ['NIA (m²)', r1(D.nia)], ['Efficiency (%)', r1(100 * D.efficiency)], ['FAR', r1(D.far, 2)], ['Site coverage (%)', r1(D.coverage)],
    ['Footprint (m²)', r1(D.footprint)], ['Height (m)', r1(D.height)], ['Storeys', D.storeys], ['Homes', D.units], ['Hotel keys', D.keys], ['Average home (m²)', r1(D.avgUnit)],
    ...(roofTotals(D) ? [['Roof area on the slopes (m²)', r1(roofTotals(D).area)], ...(roofTotals(D).windows ? [['Roof window glass (m²)', r1(roofTotals(D).windows)]] : [])] : []),
    ...(D.areas?.balconies > 0 && D.masses.some((x) => hasFacadeSystem(x.m)) ? [['Balconies (m²): in the built-up area, not in GFA or NIA', r1(D.areas.balconies)]] : []),
    ['Open space (%)', r1(D.openSpace)], ['Parking required', D.parking.required], ['Parking provided', D.parking.provided],
    ['Basement levels', isFinite(D.parking.basements) ? D.parking.basements : 'n/a'], ['Bays per basement level', D.parking.perLevel],
    ...(D.earth ? [['Platform level (m above sea level)', r1(D.platform, 2)], ['Ground on plot min / max (m)', `${r1(D.earth.min, 2)} / ${r1(D.earth.max, 2)}`], ['Cut (m³)', r1(D.earth.cut, 0)], ['Fill (m³)', r1(D.earth.fill, 0)], ['Basement excavation (m³)', r1(D.earth.excavation, 0)]] : []), [],
    ['Money (from the Feasibility sheet: change the prices there)'], ['Sales income (AED)', 'revenue'], ['Highest land price for the target profit (AED)', 'highest'], ['Total cost with land, finance and selling (AED)', 'total'], ['Profit (AED)', 'profit'], ['Profit share of income (%)', 'margin'], [],
    ['GFA by use'], ...Object.entries(D.gfaByUse).map(([k, v]) => [USES[k]?.label || k, r1(v)]),
  ];
  const first = X.utils.aoa_to_sheet(summary);
  X.utils.book_append_sheet(wb, first, 'Summary');
  const { inputs, more, results } = addFeasibility(X, wb, project, D);
  summary.forEach((r, i) => { if (results[r[1]]) first[`B${i + 1}`] = { t: 'n', f: results[r[1]], z: r[1] === 'margin' ? '0.0' : '"AED" #,##0' }; });
  const bl = [['#', 'Building', 'Uses', 'Storeys', 'Default upper floor height (m)', 'Base (m)', 'Top (m)', 'Footprint (m²)', 'GFA (m²)', 'NIA (m²)', 'Efficiency (%)', 'Ground floor units', 'Homes', 'Ground floor cores', 'Ground floor lifts', 'Ground floor stairs', 'Max travel (m)']];
  D.masses.forEach((x, i) => bl.push([i + 1, bName(x), [...new Set(Array.from({length:x.m.floors},(_,k)=>USES[floorUse(x.m,k)]?.label))].join(' / '), x.m.floors, r1(x.m.ftf, 2), r1(x.m.base, 2), r1(x.top, 2), r1(x.area), r1(x.gfa), r1(x.nia), r1(x.gfa?100*x.nia/x.gfa:0),
    x.layout.units.length, (x.floorData||[]).filter(y=>y.use==='residential').reduce((t,y)=>t+y.units,0), x.layout.cores.length, x.layout.core ? x.layout.core.lifts + x.layout.core.service : 0, x.layout.core?.stairs || 0, r1(Math.max(...(x.floorData||[{layout:x.layout}]).map(y=>y.layout.maxTravel||0)))]));
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(bl), 'Buildings');
  const lv = levels(D);
  const lr = [['Level', 'Elevation (m)', 'Floor-to-floor (m)', 'GFA (m²)', 'Homes', 'Uses']];
  lv.list.forEach((l, i) => lr.push([i, r1(l.h, 2), r1(l.top - l.h, 2), r1(l.present.reduce((t,x)=>t+(x.floorData?.[floorIndex(x.m,l.h)]?.gfa??x.gfa/x.m.floors),0)), l.present.reduce((t,x)=>{const k=floorIndex(x.m,l.h);return t+(floorUse(x.m,k)==='residential'?floorLayout(x,k).units.length:0);},0), [...new Set(l.present.map(x=>USES[floorUse(x.m,floorIndex(x.m,l.h))]?.label))].join(', ')]));
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(lr), 'Levels');
  const mx = [['Type', 'Target share (%)', 'Target size (m²)', 'Count', 'Share (%)','Minimum share (%)','Maximum share (%)','Minimum net size (m²)','Maximum net size (m²)','Average measured size (m²)','Homes outside size bounds','Share within bounds']];
  const tot = Object.values(D.mix).reduce((a, b) => a + b, 0) || 1;
  UNIT_TYPES.forEach(t=>{const v=D.unitProgram?.rows.find(r=>r.key===t.key);mx.push([t.label,v?.target??project.units.mix[t.key]?.share,project.units.mix[t.key]?.area,D.mix[t.key]||0,r1(100*(D.mix[t.key]||0)/tot),v?.minShare,v?.maxShare,r1(v?.minArea,2),r1(v?.maxArea,2),r1(v?.averageArea),v?.outsideSize,v?.shareOK==null?'Not assessed':v.shareOK?'Yes':'No']);});
  const homeNo = (x, k, uIdx) => `B${D.masses.indexOf(x) + 1}-L${String(k).padStart(2, '0')}-U${String(uIdx + 1).padStart(3, '0')}`;
  const plans = [['Building', 'Level', 'Home', 'Home number', 'Type', 'Area (m²)', 'Daylight factor (%)', 'Noise (dB(A))', 'View to green (%)', 'Gross (m²)', 'Walls (m²)', 'Balcony (m²)', 'Internal (m²)', 'Partitions (m²)', 'Rooms (m²)', 'Unallocated (m²)', 'Net (m²)', 'Area basis']];
  const byKey = (list) => new Map((list || []).map((u) => [`${u.mass}|${u.floor}|${u.unit}`, u]));
  const adf = byKey(analysis?.daylight?.units), nz = byKey(analysis?.noise?.units), vw = byKey(analysis?.views?.units);
  D.masses.forEach((x) => { for (let k = 0; k < x.m.floors; k++) { if (floorUse(x.m, k) !== 'residential') continue; const balc = balconiesOfHomes(x, k); floorLayout(x, k).units.forEach((u, uIdx) => {
    const key = `${x.m.id}|${k}|${u.id}`, a = u.areas;
    plans.push([bName(x), k + floorsBelow(x), u.id, homeNo(x, k, uIdx), unitLabel(u.type), r1(u.area, 2), r1(adf.get(key)?.adf, 2), r1(nz.get(key)?.level), r1(vw.get(key)?.green),
      ...(a ? [r1(a.gross, 2), r1(a.walls, 2), r1(a.balcony, 2), r1(a.internal, 2), r1(a.partitions, 2), r1(a.rooms, 2), r1(a.unallocated, 2), r1(a.net, 2), 'schematic floor model (gross = walls + balcony + partitions + rooms + unallocated)'] : ['', '', balc.get(uIdx) ? r1(balc.get(uIdx), 2) : '', '', '', '', '', '', 'outline of the home, walls not deducted'])]);
  }); } });
  mx.push([], ['Home schedule (one row per home per floor)'], ...filled(plans));
  const floors=[['Building','Floor','Use','Base (m)','Height (m)','GFA (m²)','GIA (m²)','NIA (m²)','Homes','Hotel keys']];
  D.masses.forEach(x=>x.floorData?.forEach(y=>floors.push([bName(x),y.k+floorsBelow(x),y.use,r1(y.base,2),r1(y.height,2),r1(y.gfa,2),r1(y.gia,2),r1(y.nia,2),y.use==='residential'?y.units:0,y.use==='hotel'?y.units:0])));
  X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet(floors),'Building floors');
  const coreRows=[['Building','Floor','Use','Mode','Core spaces','Stairs (configured / auto estimate)','Lifts (configured / auto estimate)','Unsupported core area (m²)','Outside area (m²)','Disconnected corridors','Detached homes','Undersized envelopes']];
  D.masses.forEach(x=>x.coordination?.rows.forEach(r=>coreRows.push([bName(x),r.floor,r.use,x.m.corePlan?'Manual':'Automatic',r.cores,r.stairs,r.lifts,r1(r.unsupported,2),r1(r.outside,2),r.disconnected,r.detached,r.undersized])));
  X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet(coreRows),'Core coordination');
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(mx), 'Homes');
  // every room of every home, as the floor plans show them
  const roomRows = [['Building', 'Level', 'Home number', 'Home type', 'Room', 'Width (m)', 'Depth (m)', 'Room area (m²)', 'Rooms from']];
  D.masses.forEach((x) => { for (let k = 0; k < x.m.floors; k++) { if (floorUse(x.m, k) !== 'residential') continue; const L = floorLayout(x, k); (L.planUnits || L.units).forEach((u, uIdx) => {
    for (const r of homeRooms(u, L).rooms) { const b = P.mrr(P.regionPts(r.shape)); roomRows.push([bName(x), k + floorsBelow(x), homeNo(x, k, uIdx), unitLabel(u.type), r.label || r.name || 'Room', r1(r.width ?? b.w, 2), r1(r.depth ?? b.d, 2), r1(r.area ?? P.regionArea(r.shape), 2), L.planUnits ? 'house plan' : u.roomPlan ? 'chosen layout' : u.rooms?.length ? 'fixed plan' : 'automatic layout']); }
  }); } });
  if (roomRows.length > 1) X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(roomRows), 'Rooms');
  const unitRows = [['unit_key', 'building', 'storey', 'unit_type', 'internal_area_m2', 'balcony_area_m2', 'total_area_m2']];
  D.masses.forEach((x, i) => {
    for (let k = 0; k < x.m.floors; k++) {
      if (floorUse(x.m, k) !== 'residential') continue;
      const balc = balconiesOfHomes(x, k);
      floorLayout(x, k).units.forEach((u, uIdx) => {
        const unitId = homeNo(x, k, uIdx);
        const intArea = r1(u.areas ? u.areas.internal : u.area, 2) || 0;
        const balcArea = r1(u.areas ? u.areas.balcony : balc.get(uIdx) || 0, 2) || 0;
        unitRows.push([unitId, bName(x), `Level ${k + floorsBelow(x)}`, unitLabel(u.type), intArea, balcArea, r1(intArea + balcArea, 2)]);
      });
    }
  });
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(unitRows), 'Units');
  const ck = [['Group', 'Check', 'Requirement', 'Design', 'Result']];
  D.checks.forEach((c) => ck.push([c.group, c.rule, c.limit, c.value, c.status === 'ok' ? 'OK' : c.status === 'fail' ? 'Fails' : c.status === 'stale' ? 'Out of date' : c.status === 'unverified' ? 'Unverified' : 'Not run']));
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(ck), 'Checks');
  if (analysis && Object.keys(analysis).length) {
    const an = [['Analysis', 'Result', 'Value']];
    if (analysis.daylight) an.push(['Daylight', 'Homes meeting the daylight factor (%)', r1(analysis.daylight.adfPassShare)], ['Daylight', 'Average daylight factor (%)', r1(analysis.daylight.avgAdf, 2)], ['Daylight', 'Facade points meeting VSC (%)', r1(analysis.daylight.vscPassShare)]);
    if (analysis.sun) an.push(['Sun hours', 'Open space with ≥ 2 h sun on 21 March (%)', r1(analysis.sun.gardenShare)]);
    if (analysis.views) an.push(['Views', 'Homes with a view to green (%)', r1(analysis.views.greenShare)], ['Views', 'Homes with a view to water (%)', r1(analysis.views.waterShare)], ['Views', 'Average openness (%)', r1(analysis.views.avgOpen)]);
    if (analysis.noise) an.push(['Noise', 'Homes below the limit (%)', r1(analysis.noise.passShare)], ['Noise', 'Loudest home facade (dB(A))', r1(analysis.noise.maxLevel)]);
    if (analysis.wind) an.push(['Wind', 'Open space comfortable for sitting / standing (%)', r1(analysis.wind.comfortShare)]);
    if (analysis.utci) an.push(['Outdoor comfort (UTCI)', 'Open space in no thermal stress 9–26 °C (%)', r1(analysis.utci.comfortableShare)], ['Outdoor comfort (UTCI)', 'Mean UTCI (°C)', r1(analysis.utci.meanUtci, 1)], ['Outdoor comfort (UTCI)', 'Shaded open space (%)', r1(analysis.utci.shadedShare)], ['Outdoor comfort (UTCI)', 'Shade cooling benefit (°C)', r1(analysis.utci.shadeCooling, 1)]);
    if (analysis.energy) an.push(['Comfort & energy', 'Free-running comfort (% of occupied hours)', r1(analysis.energy.comfort)], ['Comfort & energy', 'Overheating (% of occupied hours)', r1(analysis.energy.overheating)], ['Comfort & energy', 'Cooling need (kWh/m²·yr)', r1(analysis.energy.cooling)], ['Comfort & energy', 'Heating need (kWh/m²·yr)', r1(analysis.energy.heating)], ['Comfort & energy', 'Peak cooling (W/m²)', r1(analysis.energy.peakCooling)]);
    if (analysis.wind) an.push(['Wind', 'Unsafe open area (m²)', r1(analysis.wind.unsafeArea, 0)]);
    if (analysis.radiation) an.push(['Solar radiation', 'Roof average (kWh/m²·yr, clear sky)', r1(analysis.radiation.roofAvg, 0)]);
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(an), 'Analysis');
  }
  const cc = computeCarbonScorecard(project, D, analysis);
  const ccRows = [
    ['Section', 'Metric', 'Value', 'Unit', 'Status / Source'],
    ['Embodied (A1-A3)', 'Structure (RC Frame & Slabs)', r1(cc.embodied.structureTco2), 'tCO2e', `ICE v3.0 (${cc.factors.structureRcKgPerM2Gfa} kg/m2)`],
    ['Embodied (A1-A3)', 'Glazing & Aluminium Framing', r1(cc.embodied.glazingTco2), 'tCO2e', `ICE v3.0 (${cc.factors.glazingKgPerM2 + cc.factors.aluFrameKgPerM2Glass} kg/m2 glass)`],
    ['Embodied (A1-A3)', 'Opaque Cladding / Masonry', r1(cc.embodied.opaqueTco2), 'tCO2e', `ICE v3.0 (${cc.factors.opaqueFacadeKgPerM2} kg/m2)`],
    ['Embodied (A1-A3)', 'Total Upfront Embodied Carbon', r1(cc.embodied.totalTco2), 'tCO2e', 'Screening sum'],
    ['Embodied (A1-A3)', 'Embodied Intensity', r1(cc.embodied.intensityKgM2), 'kgCO2e/m2 GFA', 'Screening intensity'],
    ['Operational (B6)', 'Annual Operational Carbon', cc.operational.annualTco2 != null ? r1(cc.operational.annualTco2) : 'not run', 'tCO2e/yr', cc.operational.status],
    ['Whole-Life', `${cc.wholeLife.studyLifeYears}-Year Total`, cc.wholeLife.totalTco2 != null ? r1(cc.wholeLife.totalTco2) : 'not run', 'tCO2e', cc.wholeLife.totalTco2 != null ? 'Screening total' : 'Requires Energy study'],
    ['Outdoor Comfort', 'UTCI Comfortable Share', cc.utci.comfortableShare != null ? r1(cc.utci.comfortableShare) : 'not run', '%', cc.utci.status],
    ['Method Note', cc.methodNote, '', '', ''],
  ];
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(ccRows), 'Carbon & Green');
  for (const name of wb.SheetNames) if (name !== 'Feasibility' && name !== 'Cash flow') formatSheet(X, wb.Sheets[name], { labelled: name === 'Summary' });
  return finishWorkbook(X, wb, { Feasibility: inputs, ...more });
}

// ------------------------------------------------------------------ Rhino (.3dm) with layers per use
let rhinoP = null;
export async function toRhino(project, D, altName) {
  if (!rhinoP) rhinoP = import('/vendor/rhino3dm/rhino3dm.module.js').then((m) => m.default());
  const rh = await rhinoP;
  const doc = new rh.File3dm();
  doc.settings().modelUnitSystem = rh.UnitSystem.Meters;
  const layers = {};
  const layer = (name, rgb) => {
    if (layers[name] != null) return layers[name];
    const L = new rh.Layer(); L.name = name; L.color = { r: rgb[0], g: rgb[1], b: rgb[2], a: 255 };
    return (layers[name] = doc.layers().add(L));
  };
  const zOff = zeroOffset(project.site?.zeroPoint);
  const curve = (ring, z) => { const pl = new rh.Polyline(ring.length + 1); for (const p of [...ring, ring[0]]) pl.add(p[0] + zOff.dx, p[1] + zOff.dy, z + zOff.dz); return pl.toNurbsCurve(); };
  const add = (geo, li, name, user = {}) => { const a = new rh.ObjectAttributes(); a.layerIndex = li; a.name = name; for (const [k, v] of Object.entries(user)) a.setUserString(k, String(v)); doc.objects().add(geo, a); };
  const site = layer('Site', [200, 60, 50]), setb = layer('Setback', [210, 160, 40]), ctxL = layer('Context', [160, 160, 160]), floorsL = layer('Floor outlines', [120, 120, 120]);
  for (const s of D.plot) {
    add(curve(s.outer, 0), site, 'Plot');
    for (const h of s.holes || []) add(curve(h, 0), site, 'Plot hole');
  }
  for (const s of D.buildable) {
    add(curve(s.outer, 0), setb, 'Setback line');
    for (const h of s.holes || []) add(curve(h, 0), setb, 'Setback hole');
  }
  for (const b of project.site.context?.buildings || []) {
    const ex = rh.Extrusion.create(curve(P.ccw(b.outer), 0), b.h || 10, true);
    if (ex) add(ex.toBrep(true), ctxL, b.name || 'Context building', { Height: b.h || 10 });
  }
  D.masses.forEach((x, i) => {
    const use = USES[x.m.use]?.label || x.m.use, col = new THREE.Color(USES[x.m.use]?.color ?? 0xcccccc);
    const li = layer(use, [Math.round(col.r * 255), Math.round(col.g * 255), Math.round(col.b * 255)]);
    for (const s of x.m.shapes) {
      const ex = rh.Extrusion.create(curve(P.ccw(s.outer), 0), bodyHeight(x.m), true);
      if (!ex) continue;
      for (const h of s.holes || []) ex.addInnerProfile(curve(P.cw(h), 0));
      const brep = ex.toBrep(true);
      brep.translate([0, 0, x.m.base]);
      add(brep, li, `${use} ${i + 1}`, { Use: use, Storeys: x.m.floors, 'Floor height': x.m.ftf, Base: x.m.base, GFA: Math.round(x.gfa), Homes: x.units, Design: altName || '' });
      for (let k = 1; k < x.m.floors; k++) add(curve(s.outer, floorBase(x.m,k)), floorsL, `${use} ${i + 1} level ${k}`);
    }
  });
  return doc.toByteArray();
}
