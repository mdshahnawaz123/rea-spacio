import { exportBuildingGeometry } from './building-view.js';
import { floorBase, bodyHeight, storeyHeight, detailsOf, floorAppearance, roofAccessRegion, buildingParts, floorUse, floorLayout, floorIndex } from './parametric.js';
// Model exports: IFC4 (storeys, slabs, walls, roofs, spaces with unit data), DXF 3D, OBJ, dotBIM, Excel.
import * as THREE from 'three';
import { computeCarbonScorecard } from './carbon-scorecard.js';
import * as P from './poly.js';
import { USES, UNIT_TYPES, massTop } from './model.js';
import { unitLabel } from './layout.js';
import { DXF } from './dxf.js';
import { levels } from './drawings.js';
import { ifcFacades } from './ifc-facades.js';
import { internalWalls, WALL_KINDS } from './ifc-walls.js';
import { buildingGrid } from './structure.js';
import { assertIFC } from './ifc-validate.js';
import { roofLightOpening } from './ifc-roof-lights.js';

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

export function toIFC(project, D, altName, opts = {}) {
  const L = []; let id = 0;
  const e = (s) => { L.push(`#${++id}=${s};`); return `#${id}`; };
  const pt3 = (x, y, z) => e(`IFCCARTESIANPOINT((${f(x)},${f(y)},${f(z)}))`);
  const pt2 = (x, y) => e(`IFCCARTESIANPOINT((${f(x)},${f(y)}))`);
  const dir = (x, y, z) => e(`IFCDIRECTION((${f(x)},${f(y)},${f(z)}))`);
  const person = e(`IFCPERSON($,$,'',$,$,$,$,$)`), org = e(`IFCORGANIZATION($,'REA Spacio',$,$,$)`);
  const po = e(`IFCPERSONANDORGANIZATION(${person},${org},$)`);
  const app = e(`IFCAPPLICATION(${org},'1.0','REA Spacio','REASpacio')`);
  const oh = e(`IFCOWNERHISTORY(${po},${app},$,.ADDED.,$,$,$,${Math.floor(Date.now() / 1000)})`);
  const X = dir(1, 0, 0), Z = dir(0, 0, 1), O = pt3(0, 0, 0);
  const ax0 = e(`IFCAXIS2PLACEMENT3D(${O},${Z},${X})`);
  const ctx = e(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${ax0},$)`);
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
    if (!types.has(key)) types.set(key, { t: e(`IFC${entity}TYPE('${guid()}',${oh},${q(name)},$,$,$,$,$,$,.${predefined}.)`), items: [] });
    types.get(key).items.push(target);
  };
  const wallMaterial = 'Facade wall (concept)', columnSize = 0.5;
  const withColumns = opts.columns !== false;
  const grids = new Map(), gridOf = (x) => { if (!grids.has(x)) { let g = null; try { g = buildingGrid(x, project); } catch { g = null; } grids.set(x, g); } return grids.get(x); };
  const blds = [];
  const allStoreys = [];
  if (!D.masses.length) {
    const bldPl = e(`IFCLOCALPLACEMENT(${sitePl},${e(`IFCAXIS2PLACEMENT3D(${O},$,$)`)})`);
    blds.push(e(`IFCBUILDING('${guid()}',${oh},${q(altName || 'Building 1')},$,$,${bldPl},$,$,.ELEMENT.,$,$,$)`));
  }
  for (const [massIdx, x] of D.masses.entries()) {
    const m = x.m;
    const tag = `B${massIdx + 1}`;
    const rawBldName = (m.name && String(m.name).trim() && String(m.name).trim().toLowerCase() !== 'building') ? String(m.name).trim() : (altName && D.masses.length === 1 && String(altName).trim().toLowerCase() !== 'building' ? String(altName).trim() : `Building ${massIdx + 1}`);
    const bldPl = e(`IFCLOCALPLACEMENT(${sitePl},${e(`IFCAXIS2PLACEMENT3D(${O},$,$)`)})`);
    const bld = e(`IFCBUILDING('${guid()}',${oh},${q(rawBldName)},${q(tag)},$,${bldPl},$,${q(rawBldName)},.ELEMENT.,$,$,$)`);
    blds.push(bld);
    const elev = new Map();
    for (let k = 0; k < m.floors; k++) elev.set(Math.round((floorBase(m, k)) * 100) / 100, null);
    const hs = [...elev.keys()].sort((a, b) => a - b);
    const storeys = hs.map((h, i) => {
      const pl = e(`IFCLOCALPLACEMENT(${bldPl},${e(`IFCAXIS2PLACEMENT3D(${pt3(0, 0, h)},$,$)`)})`);
      const s = e(`IFCBUILDINGSTOREY('${guid()}',${oh},${q(`Level ${i}`)},$,$,${pl},$,$,.ELEMENT.,${f(h)})`);
      const stObj = { s, pl, items: [], spaces: [] };
      elev.set(h, stObj);
      allStoreys.push(stObj);
      return s;
    });
    if (storeys.length) e(`IFCRELAGGREGATES('${guid()}',${oh},$,$,${bld},(${storeys.join(',')}))`);
    const facades=ifcFacades(m);
    const slabT = m.details ? detailsOf(m).slab : .3;
    const r1 = (v) => Math.round(v * 100) / 100;
    for (let k = 0; k < m.floors; k++) {
      const use=USES[floorUse(m,k)]?.label||floorUse(m,k);
      const h = Math.round((floorBase(m,k)) * 100) / 100, st = elev.get(h);
      for (const s of m.shapes) {
        const slab = e(`IFCSLAB('${guid()}',${oh},${q(`${use} slab L${hs.indexOf(h)}`)},$,$,${localPl(st)},${extrude(profile(s), 0, slabT)},$,.FLOOR.)`);
        st.items.push(slab);
        const sArea = r1(P.shapeArea(s));
        pset(slab, 'Dimensions', { Area: sArea, Volume: r1(sArea * slabT) });
        qto(slab, 'Qto_SlabBaseQuantities', { Width: slabT, GrossArea: sArea, GrossVolume: r1(sArea * slabT) });
        material('Concrete (concept)', slab); typed('SLAB', `Floor slab ${Math.round(slabT * 1000)}`, 'FLOOR', slab);
      }
      for(const facade of facades.filter(f=>f.floor===k)) {
        const pl=e(`IFCLOCALPLACEMENT(${st.pl},${e(`IFCAXIS2PLACEMENT3D(${pt3(...facade.origin,facade.base-h)},${Z},${dir(...facade.axis,0)})`)})`);
        const wall=e(`IFCWALL('${guid()}',${oh},${q(`Facade wall ${use} ${facade.index+1}`)},$,$,${pl},${extrude(profile({outer:facade.wall,holes:[]}),0,facade.height)},$,.STANDARD.)`);
        st.items.push(wall);
        pset(wall,'Pset_WallCommon',{IsExternal:true,LoadBearing:false,Reference:facade.courtyard?'Courtyard facade':'Facade'});
        { const len=r1(Math.abs(P.ringArea(facade.wall))/facade.thickness),open=[...facade.windows,...facade.doors].reduce((a,w)=>a+w.width*w.height,0);
          qto(wall,'Qto_WallBaseQuantities',{Length:len,Width:facade.thickness,Height:r1(facade.height),GrossSideArea:r1(len*facade.height),NetSideArea:r1(Math.max(0,len*facade.height-open)),GrossVolume:r1(Math.abs(P.ringArea(facade.wall))*facade.height)});
          material(wallMaterial,wall); typed('WALL',`Facade wall ${Math.round(facade.thickness*1000)}`,'STANDARD',wall); }
        pset(wall,'REA_ConceptFacade',{ProjectWWRAssumption:project.units.wwr/100,FacadeStyle:floorAppearance(m,k).facade,FacadeColor:floorAppearance(m,k).color,Cornices:floorAppearance(m,k).cornices,ConceptOnly:true});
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
        for (const [fi, fn] of (facade.fins || []).entries()) {
          const sh = e(`IFCSHADINGDEVICE('${guid()}',${oh},${q(`Shading fin (${fn.kind} ${fn.ori}) L${k} F${facade.index+1}-${fi+1}`)},$,$,${localPl({pl})},${extrude(profile({outer:fn.outer,holes:[]}),fn.bottom,fn.height)},$,.SUNSCREEN.)`);
          st.items.push(sh);
          material('Shading fin (concept)', sh);
          pset(sh, 'REA_ConceptFacade', { Orientation: fn.ori, FinKind: fn.kind, FinDepth: r1(fn.finDepth), FinSpacing: r1(fn.finSpacing), ConceptOnly: true });
        }
      }
      // spaces: homes, cores, corridors
      const L2 = floorLayout(x,k);
      for (const [uIdx, u] of L2.units.entries()) {
        const unitId = `${tag}-L${String(k).padStart(2, '0')}-U${String(uIdx + 1).padStart(3, '0')}`;
        if (u.shape && u.shape.length) {
          const sp = e(`IFCSPACE('${guid()}',${oh},${q(`${unitLabel(u.type)} ${u.id}`)},$,$,${localPl(st)},${extrudeMany(u.shape.map(profile), slabT, storeyHeight(m,k) - slabT)},${q(unitLabel(u.type))},.ELEMENT.,.INTERNAL.,$)`);
          st.spaces.push(sp);
          const intArea = r1(u.areas ? u.areas.internal : u.area);
          const grossPolyArea = r1(u.shape.reduce((acc, s) => acc + P.shapeArea(s), 0));
          // the same measured areas as the viewer, figures and schedules (see FloorPlanGenerator.MEASUREMENT)
          pset(sp, 'Siteform_Unit', u.areas ? { UnitId: unitId, Building: rawBldName, BuildingTag: tag, UnitType: unitLabel(u.type), GrossArea: r1(u.areas.gross), WallAllowance: r1(u.areas.walls), BalconyArea: r1(u.areas.balcony),
            InternalArea: intArea, PartitionArea: r1(u.areas.partitions), RoomArea: r1(u.areas.rooms), UnallocatedArea: r1(u.areas.unallocated), NetArea: r1(u.areas.net),
            Rooms: (u.rooms || []).map((r) => `${r.name} ${r1(r.area)}`).join('; '), AreaBasis: 'schematic floor model: gross = walls + balcony + partitions + rooms + unallocated', Use: use, Level: hs.indexOf(h) }
            : { UnitId: unitId, Building: rawBldName, BuildingTag: tag, UnitType: unitLabel(u.type), GrossArea: r1(u.area), InternalArea: intArea, NetArea: r1(u.area), AreaBasis: 'unit polygon (general layout engine, no wall allowance)', Use: use, Level: hs.indexOf(h) });
          pset(sp, 'Pset_SpaceCommon', { Reference: unitId, Category: unitLabel(u.type), IsExternal: false, NetFloorArea: intArea });
          qto(sp, 'Qto_SpaceBaseQuantities', { Height: r1(storeyHeight(m,k) - slabT), NetFloorArea: intArea, GrossFloorArea: grossPolyArea });
        }
        for (const s of u.balcony || []) {
          const sp = e(`IFCSPACE('${guid()}',${oh},${q(`Balcony ${u.id}`)},$,$,${localPl(st)},${extrude(profile(s), slabT, storeyHeight(m,k) - slabT)},'Balcony',.ELEMENT.,.EXTERNAL.,$)`);
          st.spaces.push(sp);
          const bArea = r1(P.shapeArea(s));
          pset(sp, 'Siteform_Balcony', { UnitId: unitId, Unit: String(u.id), Area: bArea, Level: hs.indexOf(h) });
          pset(sp, 'Pset_SpaceCommon', { Reference: unitId, Category: 'Balcony', IsExternal: true, NetFloorArea: bArea });
        }
      }
      for (const s of L2.cores) { const sp = e(`IFCSPACE('${guid()}',${oh},'Core',$,$,${localPl(st)},${extrude(profile(s), slabT, storeyHeight(m,k) - slabT)},'Core',.ELEMENT.,.INTERNAL.,$)`); st.spaces.push(sp); pset(sp, 'Pset_SpaceCommon', { Category: 'Core', IsExternal: false }); }
      for (const s of L2.corridor) { const sp = e(`IFCSPACE('${guid()}',${oh},'Corridor',$,$,${localPl(st)},${extrude(profile(s), slabT, storeyHeight(m,k) - slabT)},'Corridor',.ELEMENT.,.INTERNAL.,$)`); st.spaces.push(sp); pset(sp, 'Pset_SpaceCommon', { Category: 'Corridor', IsExternal: false }); }
      // internal walls between homes, along corridors and round cores
      const wallH = storeyHeight(m,k) - slabT;
      for (const [wi, w] of internalWalls(L2).entries()) {
        const wall = e(`IFCWALL('${guid()}',${oh},${q(`${w.label} L${hs.indexOf(h)}-${wi + 1}`)},$,$,${localPl(st)},${extrude(profile({ outer: w.outline, holes: [] }), slabT, wallH)},$,.${w.predefined}.)`);
        st.items.push(wall);
        pset(wall, 'Pset_WallCommon', { IsExternal: false, LoadBearing: w.loadBearing, Reference: w.label });
        pset(wall, 'REA_ConceptWall', { Kind: w.label, ConceptOnly: true, Note: 'Centred on the layout line; thickness is a concept allowance' });
        qto(wall, 'Qto_WallBaseQuantities', { Length: r1(w.length), Width: w.thickness, Height: r1(wallH), GrossSideArea: r1(w.length * wallH), GrossVolume: r1(w.length * w.thickness * wallH) });
        material(w.material, wall); typed('WALL', `${w.label} ${Math.round(w.thickness * 1000)}`, w.predefined, wall);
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
    // Roof surface uses the same envelope as the viewer; flat caps sit within body height.
    const use=USES[floorUse(m,m.floors-1)]?.label||m.use;
    const topH = m.base+bodyHeight(m), level = hs.filter(h => h <= topH-.01).pop(), stTop = elev.get(level);
    if (stTop) {
      const parts=buildingParts(m),faces=[...parts.roof,...parts.roofLights.filter(l=>l.kind!=='flush').flatMap(l=>[l.glass,...l.frames,...l.walls,...l.cap])];
      if(faces.length) {
        const roofPl=localPl(stTop),roof=e(`IFCROOF('${guid()}',${oh},${q(`${use} pitched roof`)},$,$,${roofPl},${faceShape(faces,level)},$,.NOTDEFINED.)`);stTop.items.push(roof);
        for(const [i,light]of parts.roofLights.filter(l=>l.kind==='flush').entries()){
          const opPl=localPl({pl:roofPl}),opening=e(`IFCOPENINGELEMENT('${guid()}',${oh},${q(`Roof light opening ${i+1}`)},$,$,${opPl},${faceShape(roofLightOpening(light),level,true)},$,.OPENING.)`);
          e(`IFCRELVOIDSELEMENT('${guid()}',${oh},$,$,${roof},${opening})`);
          const window=e(`IFCWINDOW('${guid()}',${oh},${q(`Roof light ${i+1}`)},$,$,${localPl({pl:opPl})},${faceShape([light.glass,...light.frames],level)},$,${f(light.length)},${f(light.width)},.SKYLIGHT.,.NOTDEFINED.,$)`);
          stTop.items.push(window);e(`IFCRELFILLSELEMENT('${guid()}',${oh},$,$,${opening},${window})`);
          pset(window,'REA_ConceptRoofWindow',{Building:m.name||'Building',Width:light.width,LengthOnSlope:light.length,Slope:light.slope,OpeningDepth:.3,ConceptOnly:true});
        }
        if(x.roofSpace)pset(roof,'REA_ConceptRoofSpace',{CandidateArea:x.roofSpace.area,CoreReservation:x.roofSpace.coreArea,ClearVolume:x.roofSpace.volume,FloorElevation:x.roofSpace.base,MinimumClearHeight:x.roofSpace.minimum,EnvelopeValid:x.roofSpace.valid,VerticalLining:x.roofSpace.lining,FloorBuildUp:x.roofSpace.build,IncludedInFloorTotals:false,AccessReviewed:false,ConceptOnly:true});
        if(x.roofSpace?.layout)pset(roof,'REA_ConceptRoofRooms',{Count:x.roofSpace.layout.rooms.length,NetPlanArea:x.roofSpace.layout.roomArea,CirculationArea:x.roofSpace.layout.corridorArea,PartitionArea:x.roofSpace.layout.wallArea,UnallocatedArea:x.roofSpace.layout.unusedArea,HabitableUseReviewed:false,IncludedInFloorTotals:false});
        if(parts.roofLights.length)pset(roof,'REA_ConceptRoofLights',{Count:parts.roofLights.length,Width:detailsOf(m).roof_light_width,LengthOnSlope:detailsOf(m).roof_aperture_style==='flush'?detailsOf(m).roof_light_length:0,Spacing:detailsOf(m).roof_light_spacing,FlushOnly:detailsOf(m).roof_aperture_style==='flush',Style:detailsOf(m).roof_aperture_style,DormerCheek:detailsOf(m).dormer_sides,DormerTop:detailsOf(m).dormer_top,DormerHeight:detailsOf(m).dormer_height,DormerPitch:detailsOf(m).dormer_pitch,ConceptOnly:true});
      } else for (const s of P.difference(m.shapes,roofAccessRegion(m,x.floorData))) {
        const rs = e(`IFCSLAB('${guid()}',${oh},${q(`${use} roof`)},$,$,${localPl(stTop)},${extrude(profile(s), topH-level-(m.details?slabT:0), slabT)},$,.ROOF.)`);
        stTop.items.push(rs); const ra = r1(P.shapeArea(s));
        qto(rs, 'Qto_SlabBaseQuantities', { Width: slabT, GrossArea: ra, GrossVolume: r1(ra * slabT) });
        material('Concrete (concept)', rs); typed('SLAB', `Roof slab ${Math.round(slabT * 1000)}`, 'ROOF', rs);
      }
    }
  }
  if (blds.length) e(`IFCRELAGGREGATES('${guid()}',${oh},$,$,${site},(${blds.join(',')}))`);
  for (const { m, items } of materials.values()) e(`IFCRELASSOCIATESMATERIAL('${guid()}',${oh},$,$,(${items.join(',')}),${m})`);
  for (const { t, items } of types.values()) e(`IFCRELDEFINESBYTYPE('${guid()}',${oh},$,$,(${items.join(',')}),${t})`);
  if (types.size) e(`IFCRELDECLARES('${guid()}',${oh},$,$,${proj},(${[...types.values()].map((v) => v.t).join(',')}))`);
  for (const st of allStoreys) {
    if (!st) continue;
    if (st.items.length) e(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid()}',${oh},$,$,(${st.items.join(',')}),${st.s})`);
    if (st.spaces.length) e(`IFCRELAGGREGATES('${guid()}',${oh},$,$,${st.s},(${st.spaces.join(',')}))`);
  }
  const head = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');\nFILE_NAME(${q(project.name + '.ifc')},'${new Date().toISOString().slice(0, 19)}',(''),(''),'Siteform','Siteform','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n`;
  const output=head+L.join('\n')+'\nENDSEC;\nEND-ISO-10303-21;\n';assertIFC(output);return output;
}

// ------------------------------------------------------------------ meshes
function massGeometries(D) {
  const out=[];
  for(const x of D.masses) {
    if(x.m.details) {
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
  }
  return out;
}

export function toOBJ(project, D) {
  let s = `# Siteform export – ${project.name}\n# units: metres, Z up\n`, base = 1;
  massGeometries(D).forEach(({ x, pos }, i) => {
    s += `o ${x.m.use}_${i + 1}_${x.m.floors}F\n`;
    for (let k = 0; k < pos.length; k += 3) s += `v ${pos[k].toFixed(3)} ${pos[k + 1].toFixed(3)} ${pos[k + 2].toFixed(3)}\n`;
    for (let k = 0; k < pos.length / 3; k += 3) s += `f ${base + k} ${base + k + 1} ${base + k + 2}\n`;
    base += pos.length / 3;
  });
  return s;
}

export function toDXF3D(project, D) {
  const dx = new DXF();
  for (const s of D.plot) {
    dx.poly(s.outer, true, dx.layer('SITE-PLOT', 1));
    for (const h of s.holes || []) dx.poly(h, true, dx.layer('SITE-PLOT', 1));
  }
  for (const s of D.buildable) {
    dx.poly(s.outer, true, dx.layer('SITE-SETBACK', 2));
    for (const h of s.holes || []) dx.poly(h, true, dx.layer('SITE-SETBACK', 2));
  }
  for (const b of project.site.context?.buildings || []) dx.poly(b.outer, true, dx.layer('CONTEXT', 8));
  const colors = { residential: 30, office: 5, retail: 6, hotel: 200, parking: 8 };
  for (const { x, pos } of massGeometries(D)) {
    const ly = dx.layer(`MASS-${x.m.use.toUpperCase()}`, colors[x.m.use] || 7);
    for (let k = 0; k < pos.length; k += 9) dx.face([pos[k], pos[k + 1], pos[k + 2]], [pos[k + 3], pos[k + 4], pos[k + 5]], [pos[k + 6], pos[k + 7], pos[k + 8]], null, ly);
  }
  for(const x of D.masses) for(let k=1;k<x.m.floors;k++) for(const s of x.m.shapes) dx.poly(s.outer,true,dx.layer('FLOOR-LINES',9),floorBase(x.m,k));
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
  return JSON.stringify({ schema_version: '1.0.0', meshes, elements, info: { Project: project.name, Generator: 'Siteform' } });
}

// ------------------------------------------------------------------ Excel
export function toXLSX(project, D, altName, analysis) {
  const X = window.XLSX;
  const wb = X.utils.book_new();
  const r1 = (v, d = 1) => (v == null || !isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
  const summary = [
    ['Project', project.name], ['Design', altName || ''], ['Address', project.site.address || ''], [],
    ['Plot area (m²)', r1(D.plotArea)],
    ...(D.plotHolesArea > 0 ? [['Plot area net (m²)', r1(D.plotNetArea)], ['Plot holes area (m²)', r1(D.plotHolesArea)], ['FAR / coverage basis', 'Gross plot area']] : []),
    ['Buildable area after setbacks (m²)', r1(P.regionArea(D.buildable))],
    ['Gross built area (m²)', r1(D.gross)], ['GIA estimate (m²)', r1(D.gia)], ['Development cost (AED)', r1(D.feasibility?.totalCost)], ['Sales estimate (AED)', r1(D.feasibility?.revenue)], ['Surplus (AED)', r1(D.feasibility?.profit)], ['GFA (m²)', r1(D.gfa)], ['NIA (m²)', r1(D.nia)], ['Efficiency (%)', r1(100 * D.efficiency)], ['FAR', r1(D.far, 2)], ['Site coverage (%)', r1(D.coverage)],
    ['Footprint (m²)', r1(D.footprint)], ['Height (m)', r1(D.height)], ['Storeys', D.storeys], ['Homes', D.units], ['Hotel keys', D.keys], ['Average home (m²)', r1(D.avgUnit)],
    ['Open space (%)', r1(D.openSpace)], ['Parking required', D.parking.required], ['Parking provided', D.parking.provided],
    ['Basement levels', isFinite(D.parking.basements) ? D.parking.basements : 'n/a'], ['Bays per basement level', D.parking.perLevel],
    ...(D.earth ? [['Platform level (m above sea level)', r1(D.platform, 2)], ['Ground on plot min / max (m)', `${r1(D.earth.min, 2)} / ${r1(D.earth.max, 2)}`], ['Cut (m³)', r1(D.earth.cut, 0)], ['Fill (m³)', r1(D.earth.fill, 0)], ['Basement excavation (m³)', r1(D.earth.excavation, 0)]] : []), [],
    ['GFA by use'], ...Object.entries(D.gfaByUse).map(([k, v]) => [USES[k]?.label || k, r1(v)]),
  ];
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(summary), 'Summary');
  const bl = [['#', 'Uses', 'Storeys', 'Default upper floor height (m)', 'Base (m)', 'Top (m)', 'Footprint (m²)', 'GFA (m²)', 'NIA (m²)', 'Efficiency (%)', 'Ground floor units', 'Homes', 'Ground floor cores', 'Ground floor lifts', 'Ground floor stairs', 'Max travel (m)']];
  D.masses.forEach((x, i) => bl.push([i + 1, [...new Set(Array.from({length:x.m.floors},(_,k)=>USES[floorUse(x.m,k)]?.label))].join(' / '), x.m.floors, x.m.ftf, r1(x.m.base, 2), r1(x.top, 2), r1(x.area), r1(x.gfa), r1(x.nia), r1(x.gfa?100*x.nia/x.gfa:0),
    x.layout.units.length, (x.floorData||[]).filter(y=>y.use==='residential').reduce((t,y)=>t+y.units,0), x.layout.cores.length, x.layout.core ? x.layout.core.lifts + x.layout.core.service : 0, x.layout.core?.stairs || 0, r1(Math.max(...(x.floorData||[{layout:x.layout}]).map(y=>y.layout.maxTravel||0)))]));
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(bl), 'Buildings');
  const lv = levels(D);
  const lr = [['Level', 'Elevation (m)', 'Floor-to-floor (m)', 'GFA (m²)', 'Homes', 'Uses']];
  lv.list.forEach((l, i) => lr.push([i, r1(l.h, 2), r1(l.top - l.h, 2), r1(l.present.reduce((t,x)=>t+(x.floorData?.[floorIndex(x.m,l.h)]?.gfa??x.gfa/x.m.floors),0)), l.present.reduce((t,x)=>{const k=floorIndex(x.m,l.h);return t+(floorUse(x.m,k)==='residential'?floorLayout(x,k).units.length:0);},0), [...new Set(l.present.map(x=>USES[floorUse(x.m,floorIndex(x.m,l.h))]?.label))].join(', ')]));
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(lr), 'Levels');
  const mx = [['Type', 'Target share (%)', 'Target size (m²)', 'Count', 'Share (%)','Minimum share (%)','Maximum share (%)','Minimum net size (m²)','Maximum net size (m²)','Average measured size (m²)','Homes outside size bounds','Share within bounds']];
  const tot = Object.values(D.mix).reduce((a, b) => a + b, 0) || 1;
  UNIT_TYPES.forEach(t=>{const v=D.unitProgram?.rows.find(r=>r.key===t.key);mx.push([t.label,v?.target??project.units.mix[t.key]?.share,project.units.mix[t.key]?.area,D.mix[t.key]||0,r1(100*(D.mix[t.key]||0)/tot),v?.minShare,v?.maxShare,v?.minArea,v?.maxArea,r1(v?.averageArea),v?.outsideSize,v?.shareOK==null?'Not assessed':v.shareOK?'Yes':'No']);});
  mx.push([], ['Home schedule (one row per home per floor)'], ['Building', 'Level', 'Home', 'Type', 'Unit area (m²)', 'Daylight factor (%)', 'Noise (dB(A))', 'View to green (%)', 'Gross (m²)', 'Walls (m²)', 'Balcony (m²)', 'Internal (m²)', 'Partitions (m²)', 'Rooms (m²)', 'Unallocated (m²)', 'Net (m²)', 'Area basis']);
  const byKey = (list) => new Map((list || []).map((u) => [`${u.mass}|${u.floor}|${u.unit}`, u]));
  const adf = byKey(analysis?.daylight?.units), nz = byKey(analysis?.noise?.units), vw = byKey(analysis?.views?.units);
  D.masses.forEach((x,i)=>{for(let k=0;k<x.m.floors;k++){if(floorUse(x.m,k)!=='residential')continue;for(const u of floorLayout(x,k).units){const key=`${x.m.id}|${k}|${u.id}`;const a=u.areas;mx.push([i+1,k,u.id,unitLabel(u.type),r1(u.area),r1(adf.get(key)?.adf,2),r1(nz.get(key)?.level),r1(vw.get(key)?.green),...(a?[r1(a.gross,2),r1(a.walls,2),r1(a.balcony,2),r1(a.internal,2),r1(a.partitions,2),r1(a.rooms,2),r1(a.unallocated,2),r1(a.net,2),'schematic floor model (gross = walls + balcony + partitions + rooms + unallocated)']:[r1(u.area,2),'','','','','','',r1(u.area,2),'unit polygon (general engine)'])]);}}});
  const floors=[['Building','Floor','Use','Base (m)','Height (m)','GFA (m²)','GIA (m²)','NIA (m²)','Homes','Hotel keys']];
  D.masses.forEach(x=>x.floorData?.forEach(y=>floors.push([x.m.name||x.m.id,y.k,y.use,y.base,y.height,y.gfa,y.gia,y.nia,y.use==='residential'?y.units:0,y.use==='hotel'?y.units:0])));
  X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet(floors),'Building floors');
  const coreRows=[['Building','Floor','Use','Mode','Core spaces','Stairs (configured / auto estimate)','Lifts (configured / auto estimate)','Unsupported core area (m²)','Outside area (m²)','Disconnected corridors','Detached homes','Undersized envelopes']];
  D.masses.forEach(x=>x.coordination?.rows.forEach(r=>coreRows.push([x.m.name||x.m.id,r.floor,r.use,x.m.corePlan?'Manual':'Automatic',r.cores,r.stairs,r.lifts,r.unsupported,r.outside,r.disconnected,r.detached,r.undersized])));
  X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet(coreRows),'Core coordination');
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(mx), 'Homes');
  const unitRows = [['unit_key', 'building', 'storey', 'unit_type', 'internal_area_m2', 'balcony_area_m2', 'total_area_m2']];
  D.masses.forEach((x, i) => {
    const tag = `B${i + 1}`;
    const bName = (x.m.name && String(x.m.name).trim() && String(x.m.name).trim().toLowerCase() !== 'building') ? String(x.m.name).trim() : (altName && D.masses.length === 1 && String(altName).trim().toLowerCase() !== 'building' ? String(altName).trim() : `Building ${i + 1}`);
    for (let k = 0; k < x.m.floors; k++) {
      if (floorUse(x.m, k) !== 'residential') continue;
      floorLayout(x, k).units.forEach((u, uIdx) => {
        const unitId = `${tag}-L${String(k).padStart(2, '0')}-U${String(uIdx + 1).padStart(3, '0')}`;
        const intArea = r1(u.areas ? u.areas.internal : u.area, 2) || 0;
        const balcArea = r1(u.areas ? u.areas.balcony : 0, 2) || 0;
        unitRows.push([unitId, bName, `Level ${k + Math.max(0, x.storeys - x.m.floors)}`, unitLabel(u.type), intArea, balcArea, r1(intArea + balcArea, 2)]);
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
  return X.write(wb, { bookType: 'xlsx', type: 'array' });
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
  const curve = (ring, z) => { const pl = new rh.Polyline(ring.length + 1); for (const p of [...ring, ring[0]]) pl.add(p[0], p[1], z); return pl.toNurbsCurve(); };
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
