import * as P from './poly.js';
import { floorBase,storeyHeight,floorUse,floorLayout } from './parametric.js';
import { coreShape, routeShape, servesFloor } from './core-plan.js';

export const scopeKey=s=>s?JSON.stringify([s.massId,s.floor??null,s.kind,String(s.key??'')]):'';
export function floorObjects(x,k) {
  if(!Number.isInteger(k)||k<0||k>=x.m.floors)return [];
  const L=floorLayout(x,k),base={massId:x.m.id,floor:k};
  return [...L.cores.map((_,i)=>({...base,kind:'core',key:String(i)})),
    ...L.corridor.map((_,i)=>({...base,kind:'corridor',key:String(i)})),
    ...L.units.map(u=>({...base,kind:'space',key:String(u.id)}))];
}
export function resolveScope(D,scope) {
  if(!scope)return null;
  const x=D.masses.find(x=>x.m.id===scope.massId);if(!x)return null;
  const m=x.m,base={scope,building:m.name||'Building',massId:m.id,manual:!!m.corePlan};
  if(scope.kind==='building')return {...base,label:base.building,use:[...new Set(x.floorData.map(f=>f.use))].join(' / '),base:m.base,top:x.top,height:x.top-m.base,area:x.area,gfa:x.gfa,gia:x.gia,nia:x.nia,homes:x.floorData.filter(f=>f.use==='residential').reduce((t,f)=>t+f.units,0),keys:x.floorData.filter(f=>f.use==='hotel').reduce((t,f)=>t+f.units,0),region:m.shapes};
  const k=scope.floor;if(!Number.isInteger(k)||k<0||k>=m.floors)return null;
  const L=floorLayout(x,k),f=x.floorData[k],level={...base,use:floorUse(m,k),base:floorBase(m,k),height:storeyHeight(m,k),top:floorBase(m,k+1),floor:k};
  if(scope.kind==='floor')return {...level,label:`L${k}`,area:x.area,gfa:f.gfa,gia:f.gia,nia:f.nia,homes:f.use==='residential'?f.units:0,keys:f.use==='hotel'?f.units:0,stairs:L.core?.stairs??null,lifts:L.core?.lifts??null,region:m.shapes};
  if(scope.kind==='space') {
    const u=L.units.find(u=>String(u.id)===String(scope.key));if(!u)return null;
    return {...level,label:`Space ${u.id}`,type:u.type,area:u.area,nia:u.area,gfa:null,gia:null,homes:f.use==='residential'?1:0,keys:f.use==='hotel'?1:0,region:u.shape};
  }
  if(!['core','corridor'].includes(scope.kind)||!/^(0|[1-9]\d*)$/.test(String(scope.key)))return null;
  const i=Number(scope.key),shape=(scope.kind==='core'?L.cores:L.corridor)[i];if(!shape)return null;
  const area=P.shapeArea(shape),matches=scope.kind==='core'?(L.access?.definitions||[]).filter(c=>P.regionArea(P.intersect([coreShape(c)],[shape]))>=area-.02):(m.corePlan?.routes||[]).filter(r=>servesFloor(r,k)&&P.regionArea(P.intersect(routeShape(r),[shape]))>=area-.02);
  const definition=matches.length===1?matches[0]:null;
  return {...level,label:`${scope.kind==='core'?'Core':'Corridor'} ${i+1}`,area,gfa:null,gia:null,nia:null,region:[shape],stairs:definition?.stairs??null,lifts:definition?.lifts??null,definitionId:definition?.id??null,width:definition?.width??null,depth:definition?.depth??null,angle:definition?.angle??null,from:definition?.from??null,to:definition?.to??null};
}
export function reconcileScope(D,scope,changed=false) {
  if(!scope)return null;
  if(!changed&&resolveScope(D,scope))return scope;
  const floor={massId:scope.massId,kind:'floor',floor:scope.floor};
  return resolveScope(D,floor)?floor:null;
}
export function scopeCSV(value) {
  const rows=[['Project',value.project],['Design',value.design],['Selection',value.label],['Building',value.building],['Scope',value.scope.kind],['Use',value.use],['Floor',value.floor??'All'],
    ['Base (m)',value.base],['Top (m)',value.top],['Height (m)',value.height],['Plan area (m²)',value.area],
    ['GFA (m²)',value.gfa],['GIA estimate (m²)',value.gia],['NIA (m²)',value.nia],['Homes',value.homes],['Hotel keys',value.keys],['Stairs',value.stairs],['Lifts',value.lifts],
    ['Width (m)',value.width],['Depth (m)',value.depth],['Rotation (degrees)',value.angle==null?null:value.angle*180/Math.PI],['From floor',value.from],['Through floor',value.definitionId?(value.to??'Top'):null],
    ['Measurement','Selection only. Blank means not applicable/unallocated. Core/corridor area is reserved plan area; concept estimates.']];
  const cell=v=>{let s=v==null?'':String(v);if(typeof v==='string'&&/^[\s]*[=+\-@]/.test(v))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
  return '\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n');
}
