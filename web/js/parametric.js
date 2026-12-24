import { roofPanels } from './roof-lights.js';
import { hasRoofShape, roofShape, roofHeightAt } from './roof-shapes.js';
import { doorPlanState } from './doors.js';
import { facadePaths } from './curves.js';
import { orientationFromNormal, hasFacadeStudy, resolveOrientationSpec, readFacadeFrom } from './facade-study.js';
import { hasFacadeSystem, facadeElements, facadeGlass, facadeShading } from './facade-system.js';
// Deterministic building definition. Legacy masses have no details and retain their old geometry.
import * as P from './poly.js';

export const DETAIL_DEFAULTS = {
  ground_height: 4, wall: .4, slab: .2, interior_wall: .2,
  window_opacity: .75, window_depth: .5, window_frame_color: '#5c5c5c',
  windows: true, window_w: 1.3, window_h: 1.8, sill: .6, window_spacing: 3,
  balconies: true, balcony_w: 3.8, balcony_d: 1.8, balcony_slab: .18, balcony_every: 2,
  cornices: true, cornice_d: .15, color: '#ecebe6', facade: 'grouped',
  roof_aperture_style:'flush', dormer_pitch:30, dormer_height:1.8, dormer_sides:.4, dormer_top:.5,
  roof_lights:false, roof_light_width:1.2, roof_light_length:1.6, roof_light_spacing:4,
  roof: 'flat', roof_angle: 25, roof_color: '#858b91', roof_axis_cross:false, roof_flip:false,
  roof_spaces:false, roof_space_height:2.1, roof_space_lining:.2, roof_space_floor:.15,
  roof_rooms:false, roof_room_area:25, roof_corridor_width:1.5, roof_room_wall:.15,
  core_parking_access:true, core_roof_access:false,
  core_access: 'legacy', core_direction: 'along', core_entry: 'none',
  spaces: true, cores: true, custom_cores: false, core_w: 5, core_d: 4, core_spacing: 22,
};
export const DETAIL_FIELDS = [
  ['Floors and walls', [['ground_height','Ground floor height','m',2.4,12,.1], ['wall','Facade thickness','m',.1,1,.05], ['slab','Slab thickness','m',.1,.6,.05], ['interior_wall','Internal wall thickness','m',0,.5,.05]]],
  ['Windows', [['window_w','Window width','m',.3,5,.1], ['window_h','Window height','m',.3,5,.1], ['sill','Sill height','m',0,3,.1], ['window_spacing','Window module','m',1,12,.1], ['window_opacity','Glazing opacity','',0,1,.05], ['window_depth','Recess through wall','fraction',0,1,.05]]],
  ['Balconies', [['balcony_w','Balcony width','m',1,8,.1], ['balcony_d','Balcony depth','m',.5,4,.1], ['balcony_slab','Balcony slab','m',.1,.5,.01], ['balcony_every','Every N window modules','',1,10,1]]],
  ['Roof and cornices', [['roof_angle','Roof pitch','°',5,60,1], ['cornice_d','Cornice projection','m',.05,1,.05]]],
  ['Roof lights', [['roof_light_width','Roof-light width','m',.5,4,.1], ['roof_light_length','Flush length on slope','m',.5,4,.1], ['roof_light_spacing','Roof-light spacing','m',1,12,.5]]],
  ['Roof spaces', [['roof_space_height','Minimum clear headroom','m',1.5,3.5,.1], ['roof_space_lining','Vertical roof lining allowance','m',0,.6,.05], ['roof_space_floor','Floor build-up above roof level','m',0,.6,.05]]],
  ['Roof room layout', [['roof_room_area','Target room net area','m²',9,100,1], ['roof_corridor_width','Roof corridor width','m',1.2,3,.1], ['roof_room_wall','Roof partition thickness','m',.1,.3,.01]]],
  ['Dormers', [['dormer_pitch','Gabled dormer pitch','°',10,60,1], ['dormer_height','Dormer glazing height','m',.6,3,.1], ['dormer_sides','Cheek thickness','m',.1,1,.05], ['dormer_top','Roof slab thickness','m',.1,1.2,.05]]],
  ['Cores', [['core_w','Core width','m',2,15,.5], ['core_d','Core depth','m',2,15,.5], ['core_spacing','Core spacing','m',10,60,1]]],
];
export const apertureConfigured = m => ['window_opacity','window_depth','window_frame_color'].some(k=>Object.hasOwn(m.details||{},k));
export const detailsOf = (m) => ({ ...DETAIL_DEFAULTS, ...(!apertureConfigured(m)?{window_opacity:1,window_depth:0}:{}), ...m.details });
export function validateDetails(d) {
  for (const [,fields] of DETAIL_FIELDS) for (const [key,label,,lo,hi] of fields)
    if (!Number.isFinite(d[key]) || d[key] < lo || d[key] > hi) throw new Error(`${label}: use ${lo}–${hi}.`);
  if(!['legacy','central','edge'].includes(d.core_access)||!['along','across'].includes(d.core_direction)||!['none','front','back','left','right'].includes(d.core_entry))throw new Error('Choose a valid core access layout, direction and entry side.');
  if(!['flush','dormer','gable_dormer'].includes(d.roof_aperture_style))throw new Error('Choose a supported roof aperture style.');
  if (!Number.isInteger(d.balcony_every)) throw new Error('Balcony interval must be a whole number.');
  if (!['flat','gable','shed'].includes(d.roof) || !['grouped','panels'].includes(d.facade)) throw new Error('Unknown roof or facade style.');
  if (![d.color,d.roof_color,d.window_frame_color].every((v) => /^#[0-9a-f]{6}$/i.test(v))) throw new Error('Use a six-digit color.');
  return d;
}
export const floorAppearance=(m,k)=>{const d=detailsOf(m),o=m.floorOverrides?.[k]||{};return {...d,facade:o.facade??d.facade,color:o.color??d.color,cornices:o.cornices??d.cornices};};
export const floorUse = (m,k) => m.floorOverrides?.[k]?.use ?? m.use;
export const storeyHeight = (m,k) => m.floorOverrides?.[k]?.height ?? (k === 0 && m.details ? detailsOf(m).ground_height : m.ftf);
export const floorBase = (m,k) => m.base + Array.from({length:Math.max(0,k)},(_,i)=>storeyHeight(m,i)).reduce((a,b)=>a+b,0);
export const bodyHeight = (m) => floorBase(m,m.floors)-m.base;
export const floorIndex = (m,h) => Math.max(0,Array.from({length:m.floors},(_,k)=>k).findLast(k=>floorBase(m,k)<=h+.001) ?? 0);
export function roofAccessRegion(m,layout){if(!m.details||!detailsOf(m).core_roof_access||detailsOf(m).roof!=='flat')return [];const L=Array.isArray(layout)?layout[m.floors-1]?.layout:layout;return P.intersect(L?.cores||[],m.shapes);}
export const floorLayout = (x,k) => x.floorData?.[k]?.layout ?? x.layout;
export function setFloorOverrides(m,overrides) {
  if(!overrides||typeof overrides!=='object'||Array.isArray(overrides))throw new Error('Invalid floor definitions.');
  const next={};
  for(const [key,row] of Object.entries(overrides)) {
    const k=Number(key);
    if(!Number.isInteger(k)||k<0||k>=m.floors||!row||typeof row!=='object')throw new Error('Choose a floor within this building.');
    if(row.height!=null&&(!Number.isFinite(row.height)||row.height<2.4||row.height>12))throw new Error('Floor height must be 2.4–12 m.');
    if(row.use!=null&&!['residential','office','retail','hotel','parking'].includes(row.use))throw new Error('Unknown floor use.');
    if(row.facade!=null&&!['grouped','panels'].includes(row.facade))throw new Error('Unknown floor facade style.');
    if(row.color!=null&&!/^#[0-9a-f]{6}$/i.test(row.color))throw new Error('Use a six-digit floor facade color.');
    if(row.cornices!=null&&typeof row.cornices!=='boolean')throw new Error('Choose inherit, on or off for floor cornices.');
    const clean={};for(const key of ['facade','color','cornices'])if(row[key]!=null)clean[key]=row[key];if(row.height!=null)clean.height=row.height;if(row.use!=null)clean.use=row.use;
    if(Object.keys(clean).length)next[k]=clean;
  }
  if(Object.keys(next).length)m.floorOverrides=next;else delete m.floorOverrides;
}
export const innerRegion = (m) => m.details ? P.offset(m.shapes,-detailsOf(m).wall) : m.shapes;

export function roofFrame(m) {
  // A pitched roof is supported only on a single rectangular footprint.
  if (m.roof || m.pathDefinition || !m.details || detailsOf(m).roof === 'flat' || m.shapes.length !== 1 || m.shapes[0].outer.length !== 4 || m.shapes[0].holes?.length) return null;
  const frame = P.mrr(m.shapes[0].outer);
  if (Math.abs(frame.w*frame.d-P.regionArea(m.shapes)) > .02) return null;
  const d=detailsOf(m);
  return {...frame,w:d.roof_axis_cross?frame.d:frame.w,d:d.roof_axis_cross?frame.w:frame.d,angle:frame.angle+(d.roof_axis_cross?Math.PI/2:0)+(d.roof_flip?Math.PI:0)};
}
/** Faces of the roof shape of a building (roof-shapes.js) at their real height: [[x, y, z]]. */
export const roofFaces = (m) => { const top = m.base + bodyHeight(m); return (roofShape(m)?.faces || []).map((f) => f.pts.map(([x, y, h]) => [x, y, top + h])); };
/** Roof windows of a shaped roof in the form of the other roof lights: glass, and a thin frame round it. */
export function shapeRoofLights(m) {
  const top = m.base + bodyHeight(m);
  return (roofShape(m)?.lights || []).map((q) => {
    const glass = q.pts.map(([x, y, h]) => [x, y, top + h]), mid = [0, 1, 2].map((i) => glass.reduce((t, p) => t + p[i], 0) / 4);
    const inner = glass.map((p) => p.map((v, i) => v + (mid[i] - v) * Math.min(0.14, 0.14 / Math.max(q.w, q.l)))).map(([x, y, z]) => [x, y, z + 0.01]);
    return { glass, frames: glass.map((p, i) => [p, glass[(i + 1) % 4], inner[(i + 1) % 4], inner[i]].map(([x, y, z], j) => [x, y, j < 2 ? z + 0.01 : z])), walls: [], cap: [], kind: 'flush', width: q.w, length: q.l, slope: q.slope };
  });
}
export function roofRise(m) {
  if (hasRoofShape(m)) return roofShape(m)?.rise || 0;
  const f = roofFrame(m), d = detailsOf(m);
  return f ? Math.tan(d.roof_angle*Math.PI/180)*f.d*(d.roof === 'gable' ? .5 : 1) : 0;
}
export function roofElevation(m,p) {
  if (hasRoofShape(m)) return m.base + bodyHeight(m) + roofHeightAt(m, p);
  const f = roofFrame(m), d = detailsOf(m), top = m.base+bodyHeight(m);
  if (!f) return top;
  const local = P.rot(p,f.c,-f.angle), y = local[1]-f.c[1];
  const t = d.roof === 'gable' ? 1-Math.abs(y)/(f.d/2) : (y+f.d/2)/f.d;
  return top + roofRise(m)*Math.max(0,Math.min(1,t));
}

/** Shared descriptions consumed by viewer and mesh exports. Boxes use plan centre, elevation, axis angle. */
/** Floors as facade-system.js wants them. */
export const facadeFloors = (m) => (k) => ({ base: floorBase(m, k), height: storeyHeight(m, k), use: floorUse(m, k) });
readFacadeFrom((m) => (hasFacadeSystem(m) ? { glass: facadeGlass(m, facadeFloors(m)), shading: facadeShading(m, facadeFloors(m)) } : null));
/** Glass share of a building with a facade system, whole and per direction, or null. */
export const glassOf = (m) => (hasFacadeSystem(m) ? facadeGlass(m, facadeFloors(m)) : null);
export function buildingParts(m, project = null) {
  if (hasFacadeSystem(m)) {        // a facade system stands in for the older facade settings; the roof stays as it is
    const { facade, facadeStudy, ...plain } = m, rest = plain.details ? buildingParts({ ...plain, details: { ...plain.details, windows: false, balconies: false, cornices: false } }) : { roof: roofFaces(m), roofLights: shapeRoofLights(m) };
    const paths = facadePaths(m), doors = doorPlanState(m, paths, Array.from({ length: m.floors }, (_, k) => storeyHeight(m, k)), detailsOf(m).slab).doors;
    return { ...facadeElements(m, facadeFloors(m), doors), roof: rest.roof, roofLights: rest.roofLights };
  }
  const studyActive = hasFacadeStudy(m);
  if (!m.details && !studyActive) return { windows:[], frames:[], doors:[], balconies:[], rails:[], cornices:[], fins:[], roof:roofFaces(m), roofLights:shapeRoofLights(m) };
  const d=detailsOf(m), out={ windows:[],frames:[],doors:[],balconies:[],rails:[],cornices:[],fins:[],roof:[],roofLights:[] };
  const projectWwr = Number(project?.units?.wwr) || 40;
  const paths=facadePaths(m),doors=doorPlanState(m,paths,Array.from({length:m.floors},(_,k)=>storeyHeight(m,k)),d.slab).doors;
  for (const [facade,path] of paths.entries()) {
      const length=path.length;
      if (length < 1) continue;
      const midSample = path.at(length / 2);
      const ori = orientationFromNormal(midSample.n[0], midSample.n[1]);
      const box=(t,offset,z,w,depth,h)=>{const {p,n,angle}=path.at(t);return {x:p[0]+n[0]*offset,y:p[1]+n[1]*offset,z,w,d:depth,h,angle,ori};};
      for (let k=0;k<m.floors;k++) {
        const appearance=floorAppearance(m,k),base=floorBase(m,k),fh=storeyHeight(m,k);
        const os = studyActive ? resolveOrientationSpec(m, ori, d, projectWwr, fh) : null;
        const winSpacing = os ? os.window_spacing : d.window_spacing;
        const winWSpec = os ? os.window_w : d.window_w;
        const winHSpec = os ? os.window_h : d.window_h;
        const sillSpec = os ? os.sill : d.sill;
        const count=Math.min(200,Math.max(0,Math.floor(length/Math.max(winSpacing, Math.max(0.3, winWSpec) + (os ? 0.1 : 0.5)))));
        const wh=Math.min(winHSpec,fh-d.slab-sillSpec-.15);
        const entries=doors.filter(v=>v.floor===k&&v.facade===facade);
        for(const v of entries)out.doors.push({...box(v.distance,.025,base+d.slab+v.height/2,v.width,.05,v.height),floor:k,facade,distance:v.distance,doorId:v.id});
        if ((d.windows || d.balconies) && wh>.2 && winWSpec > 0.05) for (let j=0;j<count;j++) {
          const t=length*(j+.5)/count;
          const actualW = Math.min(winWSpec, length/(count||1) - (os ? 0.1 : 0.2));
          if(d.windows&&actualW>0.1&&!entries.some(v=>Math.abs(t-v.distance)<(v.width+actualW)/2+.05)) {
            const offset=apertureConfigured(m)?-.04-(d.wall-.08)*d.window_depth:.025;
            const w={...box(t,offset,base+d.slab+sillSpec+wh/2,actualW,apertureConfigured(m)?.04:.08,wh),floor:k,facade,distance:t,frames:[]};
            if(apertureConfigured(m)) {
              const r=Math.min(.06,w.w/4,w.h/4),axis=[Math.cos(w.angle),Math.sin(w.angle)];
              for(const side of [-1,1]) {
                w.frames.push({...w,frames:undefined,d:.08,x:w.x+axis[0]*side*(w.w-r)/2,y:w.y+axis[1]*side*(w.w-r)/2,w:r,h:w.h-2*r});
                w.frames.push({...w,frames:undefined,d:.08,z:w.z+side*(w.h-r)/2,h:r});
              }
              out.frames.push(...w.frames);
            }
            out.windows.push(w);
          }
          if (d.balconies && !path.courtyard && k>0 && j%d.balcony_every===0 && t>d.balcony_w/2+.15 && t<length-d.balcony_w/2-.15) {
            out.balconies.push(box(t,d.balcony_d/2,base+d.balcony_slab/2,d.balcony_w,d.balcony_d,d.balcony_slab));
            out.rails.push(box(t,d.balcony_d-.035,base+d.balcony_slab+.55,d.balcony_w,.07,1.1));
            for(const side of [-1,1]) out.rails.push(box(t+side*(d.balcony_w/2-.035),d.balcony_d/2,base+d.balcony_slab+.55,.07,d.balcony_d,1.1));
          }
        }
        // Horizontal and vertical shading fins per orientation (T-031)
        if (os && !path.courtyard) {
          const finThick = 0.08;
          if (os.hFinDepth > 0.02) {
            const zTop = base + d.slab + sillSpec + Math.max(0.4, wh);
            const stepZ = os.hFinSpacing > 0.15 ? os.hFinSpacing : fh;
            const zLevels = [];
            if (os.hFinSpacing > 0.15) {
              for (let z = zTop; z >= base + d.slab + sillSpec + 0.2; z -= stepZ) zLevels.push(z);
            } else {
              zLevels.push(zTop);
            }
            for (const zf of zLevels) {
              for (let j = 0; j < path.dist.length - 1; j++) {
                const a = path.pts[j], b = path.pts[j + 1], segL = Math.hypot(b[0] - a[0], b[1] - a[1]);
                if (segL < 0.2) continue;
                const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), nn = [Math.sin(ang), -Math.cos(ang)];
                out.fins.push({
                  x: (a[0] + b[0]) / 2 + nn[0] * (os.hFinDepth / 2),
                  y: (a[1] + b[1]) / 2 + nn[1] * (os.hFinDepth / 2),
                  z: zf,
                  w: segL,
                  d: os.hFinDepth,
                  h: finThick,
                  angle: ang,
                  floor: k,
                  facade,
                  ori,
                  kind: 'horizontal',
                  finDepth: os.hFinDepth,
                  finSpacing: os.hFinSpacing || fh,
                });
              }
            }
          }
          if (os.vFinDepth > 0.02) {
            const vStep = os.vFinSpacing > 0.2 ? os.vFinSpacing : winSpacing;
            const vCount = Math.min(200, Math.max(1, Math.floor(length / vStep)));
            for (let j = 0; j <= vCount; j++) {
              const t = Math.min(length - 0.05, Math.max(0.05, (length * j) / vCount));
              out.fins.push({
                ...box(t, os.vFinDepth / 2, base + fh / 2, finThick, os.vFinDepth, fh - d.slab),
                floor: k,
                facade,
                ori,
                kind: 'vertical',
                finDepth: os.vFinDepth,
                finSpacing: vStep,
              });
            }
          }
        }
        if(appearance.facade==='panels')for(let j=1;j<count;j++)out.cornices.push({...box(length*j/count,.06,base+fh/2,.08,.12,fh),color:appearance.color,floor:k});
        if(appearance.cornices) for(let j=0;j<path.dist.length-1;j++) {
          const a=path.pts[j],b=path.pts[j+1],length=Math.hypot(b[0]-a[0],b[1]-a[1]),angle=Math.atan2(b[1]-a[1],b[0]-a[0]),n=[Math.sin(angle),-Math.cos(angle)];
          out.cornices.push({x:(a[0]+b[0])/2+n[0]*d.cornice_d/2,y:(a[1]+b[1])/2+n[1]*d.cornice_d/2,z:base+fh-d.slab/2,w:length+.01,d:d.cornice_d,h:d.slab,angle,color:appearance.color,floor:k});
        }
      }
  }
  out.roof.push(...roofFaces(m));
  out.roofLights.push(...shapeRoofLights(m));
  const f=roofFrame(m);
  if(f) {
    const p=(x,y)=>P.rot([f.c[0]+x,f.c[1]+y],f.c,f.angle),w=f.w/2,h=f.d/2;
    const strips=detailsOf(m).roof==='gable' ? [[-h,0],[0,h]] : [[-h,h]];
    const panels=roofPanels(f,strips,d,(x,y)=>{const pt=p(x,y);return [...pt,roofElevation(m,pt)];});
    out.roof.push(...panels.surfaces);out.roofLights=panels.lights;
    // Close gable/shed end faces with the same roof envelope.
    for(const side of [-1,1]) {
      const a=p(side*w,-h),b=p(side*w,h),c=p(side*w,0),top=m.base+bodyHeight(m);
      out.roof.push(detailsOf(m).roof==='gable' ? [[...a,top],[...b,top],[...c,roofElevation(m,c)]] : [[...a,top],[...b,top],[...b,roofElevation(m,b)]]);
    }
    if(detailsOf(m).roof==='shed') { const a=p(-w,h),b=p(w,h),top=m.base+bodyHeight(m); out.roof.push([[...a,top],[...b,top],[...b,roofElevation(m,b)],[...a,roofElevation(m,a)]]); }
  }
  return out;
}

export function syncBuildingTypes(project) {
  for(const alt of project.alternatives||[]) for(const m of alt.masses||[]) {
    const type=project.buildingTypes?.find(t=>t.id===m.typeId);
    if(type) for(const k of ['use','floors','ftf','details']) m[k]=structuredClone(type[k]);
    if(m.floorOverrides)setFloorOverrides(m,Object.fromEntries(Object.entries(m.floorOverrides).filter(([k])=>Number(k)<m.floors)));
  }
}
