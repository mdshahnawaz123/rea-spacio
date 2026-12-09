import { stairSettings,stairOrientation } from './stair-settings.js';
import * as P from './poly.js';

export const servesFloor=(item,k)=>k>=item.from&&(item.to==null||k<=item.to);
export const coreShape=c=>P.orientedRect([c.x,c.y],c.width,c.depth,c.angle);
export const routeShape=r=>P.strip(r.points,r.width);
const sumArea=regions=>regions.reduce((t,r)=>t+P.regionArea(r),0);
function entryRoute(r,F) {
  return F.some(s=>s.outer.some((p,i)=>P.segDist(r.points[0],p,s.outer[(i+1)%s.outer.length])<=r.width/2+.25));
}
export function coreGeometry(plan,k,F,extraRoutes=[]) {
  const defs=plan.cores.filter(c=>servesFloor(c,k)),paths=plan.routes.filter(r=>servesFloor(r,k));
  const rawC=defs.map(c=>[coreShape(c)]),rawR=[...paths.map(routeShape),...extraRoutes];
  const cores=P.unionAll(rawC.map(r=>P.intersect(r,F))),routes=P.unionAll(rawR.map(r=>P.intersect(r,F)));
  const corridor=P.difference(routes,cores),components=P.union([...cores,...routes]);
  const withCore=components.filter(s=>P.regionArea(P.intersect([s],cores))>.01);
  const entryComponents=components.filter(s=>paths.some((r,i)=>entryRoute(r,F)&&P.regionArea(P.intersect([s],rawR[i]))>.01));
  return {cores,corridor,definitions:defs,core:{stairs:defs.reduce((t,c)=>t+c.stairs,0),lifts:defs.reduce((t,c)=>t+c.lifts,0),service:0,fire:0,manual:true},
    undersized:defs.filter(c=>c.width*c.depth<c.stairs*19.2+c.lifts*13.78+6-.01).length,
    outsideArea:sumArea([...rawC,...rawR].map(r=>P.difference(r,F))),
    disconnectedRoutes:rawR.filter(r=>P.regionArea(P.intersect(r,withCore))<P.regionArea(P.intersect(r,F))-.01||!withCore.length).length,
    groundUnreached:k===0?rawC.filter(r=>P.regionArea(P.intersect(r,entryComponents))<P.regionArea(r)-.01).length:0,
    hasEntry:k===0&&paths.some(r=>entryRoute(r,F))};
}
export function validateCorePlan(m,plan,F,previous=null) {
  if(!plan||!Array.isArray(plan.cores)||!Array.isArray(plan.routes)||plan.cores.length>24||plan.routes.length>24)throw new Error('Use at most 24 cores and 24 access corridors.');
  const ids=new Set();
  for(const item of [...plan.cores,...plan.routes]) {
    if(typeof item.id!=='string'||!item.id||ids.has(item.id))throw new Error('Core and corridor IDs must be unique.');ids.add(item.id);
    const old=[...(previous?.cores||[]),...(previous?.routes||[])].find(v=>v.id===item.id),unchanged=old&&JSON.stringify(old)===JSON.stringify(item);
    if(!unchanged&&(!Number.isInteger(item.from)||item.from<0||item.from>=m.floors||(item.to!=null&&(!Number.isInteger(item.to)||item.to<item.from||item.to>=m.floors))))throw new Error('Choose a valid served-floor range; blank top follows the building.');
  }
  for(const c of plan.cores) {
    if(c.stairSettings!=null)stairSettings(c);
    if(c.stairDirection!=null)stairOrientation(c);
    if(![c.x,c.y,c.width,c.depth,c.angle,c.stairs,c.lifts].every(Number.isFinite)||c.width<2||c.width>30||c.depth<2||c.depth>30)throw new Error('Core dimensions must be 2–30 m with finite coordinates and rotation.');
    if(!Number.isInteger(c.stairs)||c.stairs<0||c.stairs>8||!Number.isInteger(c.lifts)||c.lifts<0||c.lifts>12||c.stairs+c.lifts===0)throw new Error('Each core needs 0–8 stairs and 0–12 lifts, with at least one component.');
  }
  for(const r of plan.routes) {
    if(!Number.isFinite(r.width)||r.width<1||r.width>6||!Array.isArray(r.points)||r.points.length<2||r.points.length>64||r.points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))throw new Error('Corridors need 2–64 coordinate pairs and width 1–6 m.');
    if(r.points.slice(1).some((p,i)=>Math.hypot(p[0]-r.points[i][0],p[1]-r.points[i][1])<.5))throw new Error('Keep corridor points at least 0.5 m apart.');
  }
  for(const [items,old,shape] of [[plan.cores,previous?.cores||[],c=>[coreShape(c)]],[plan.routes,previous?.routes||[],routeShape]])for(const item of items) {
    if(old.some(v=>v.id===item.id&&JSON.stringify(v)===JSON.stringify(item)))continue;
    if(P.regionArea(P.difference(shape(item),F))>.02)throw new Error('Keep complete core envelopes and corridor widths inside the usable floor plate.');
  }
  for(let i=0;i<plan.cores.length;i++)for(let j=i+1;j<plan.cores.length;j++) {
    const a=plan.cores[i],b=plan.cores[j];
    if(Math.max(a.from,b.from)<=Math.min(a.to??m.floors-1,b.to??m.floors-1)&&P.regionArea(P.intersect([coreShape(a)],[coreShape(b)]))>.01)throw new Error('Core envelopes cannot overlap on a served floor.');
  }
  return plan;
}
export function setCorePlan(m,plan,F) {validateCorePlan(m,plan,F,m.corePlan);m.corePlan=structuredClone(plan);}
export function transformCorePlan(plan,fn) {
  for(const c of plan.cores){const p=fn([c.x,c.y]),q=fn([c.x+Math.cos(c.angle),c.y+Math.sin(c.angle)]);c.x=p[0];c.y=p[1];c.angle=Math.atan2(q[1]-p[1],q[0]-p[0]);}
  for(const r of plan.routes)r.points=r.points.map(fn);
}
export function coreCoordination(x) {
  const rows=x.floorData.map((f,k)=>{
    const previous=k?x.floorData[k-1].layout.cores:[],L=f.layout;
    return {floor:k,use:f.use,cores:L.cores.length,stairs:L.core?.stairs||0,lifts:L.core?.lifts||0,
      unsupported:k?P.regionArea(P.difference(L.cores,previous)):0,
      outside:L.access?.outsideArea||0,disconnected:L.access?.disconnectedRoutes||0,
      undersized:L.access?.undersized||0,issues:L.access?.issues||[],
      unitMerges:L.access?.unitMerges||0,
      detached:L.units.filter(u=>L.access?.automatic?u.shape.some(s=>P.regionDistance([s],[...L.cores,...L.corridor])>.25):P.regionDistance(u.shape,[...L.cores,...L.corridor])>.25).length};
  });
  return {rows,unsupported:rows.reduce((t,r)=>t+r.unsupported,0),outside:rows.reduce((t,r)=>t+r.outside,0),
    disconnected:rows.reduce((t,r)=>t+r.disconnected,0),detached:rows.reduce((t,r)=>t+r.detached,0),
    undersized:rows.reduce((t,r)=>t+r.undersized,0),
    hasEntry:!!x.floorData[0].layout.access?.hasEntry&&x.floorData[0].layout.cores.length>0,groundUnreached:x.floorData[0].layout.access?.groundUnreached||0};
}

/** Common reserved shaft footprint through every floor, not a stair/egress validation. */
export function coreShaftContinuity(floorData) {
  let common=floorData[0]?.layout.cores||[];
  const rows=floorData.map((f,k)=>{
    if(k)common=P.intersect(common,f.layout.cores);
    return {floor:k,area:P.regionArea(common)};
  });
  const top=floorData.at(-1)?.layout.cores||[];
  return {region:common,area:P.regionArea(common),rows,
    topCores:top.length,continuousTopCores:top.filter(s=>P.regionArea(P.intersect([s],common))>.01).length};
}
