import { doorPlanState } from './doors.js';
import * as P from './poly.js';
import { facadePaths } from './curves.js';
import { buildingParts,detailsOf,floorBase,storeyHeight } from './parametric.js';

// Profiles use the host facade's chord frame; Z is relative to the wall above its floor slab.
export function ifcFacades(m) {
  const rows=[],parts=buildingParts(m),windows=[...parts.windows,...parts.doors],groups=new Map(),finGroups=new Map(),d=detailsOf(m),thickness=m.details?d.wall:.3,slab=m.details?d.slab:.3;
  const state=doorPlanState(m,facadePaths(m),Array.from({length:m.floors},(_,k)=>storeyHeight(m,k)),slab);
  if(state.issues.length)throw new Error(state.issues.join(' '));
  for(const w of windows){const key=`${w.floor}:${w.facade}`;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(w);}
  for(const fn of parts.fins||[]){const key=`${fn.floor}:${fn.facade}`;if(!finGroups.has(key))finGroups.set(key,[]);finGroups.get(key).push(fn);}
  for(const [index,path] of facadePaths(m).entries()) {
    const dx=path.b[0]-path.a[0],dy=path.b[1]-path.a[1],length=Math.hypot(dx,dy),axis=[dx/length,dy/length];
    const local=p=>{const x=p[0]-path.a[0],y=p[1]-path.a[1];return [x*axis[0]+y*axis[1],-x*axis[1]+y*axis[0]];};
    const band=(cuts,outside,inside)=>{
      const points=cuts.map(s=>path.at(s)),point=(q,offset)=>local([q.p[0]-q.n[0]*offset,q.p[1]-q.n[1]*offset]);
      return [...points.map(q=>point(q,-outside)),...points.slice().reverse().map(q=>point(q,inside))];
    };
    for(let k=0;k<m.floors;k++) {
      const list=groups.get(`${k}:${index}`)||[],cuts=[...new Set([...path.dist,...list.flatMap(w=>[w.distance-w.w/2,w.distance+w.w/2])])].sort((a,b)=>a-b);
      const wall=band(cuts,0,thickness);
      if(!P.isSimple(wall)||P.ringArea(wall)<.001)throw new Error('IFC facade offset crosses itself. Reduce curvature or wall thickness before exporting.');
      const openings=list.map(w=>{
        const a=w.distance-w.w/2,b=w.distance+w.w/2,stations=[a,...path.dist.filter(s=>s>a+.000001&&s<b-.000001),b];
        const tangent=[Math.cos(w.angle),Math.sin(w.angle)],normal=[Math.sin(w.angle),-Math.cos(w.angle)];
        const glass=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>local([w.x+tangent[0]*u*w.w/2+normal[0]*v*w.d/2,w.y+tangent[1]*u*w.w/2+normal[1]*v*w.d/2]));
        const opening=band(stations,.1,thickness+.1);
        if(!P.isSimple(opening))throw new Error('IFC opening offset crosses itself. Reduce curvature or wall thickness before exporting.');
        const frames=(w.frames||[]).map(b=>{const axis=[Math.cos(b.angle),Math.sin(b.angle)],normal=[Math.sin(b.angle),-Math.cos(b.angle)];return {outer:[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>local([b.x+axis[0]*u*b.w/2+normal[0]*v*b.d/2,b.y+axis[1]*u*b.w/2+normal[1]*v*b.d/2])),bottom:b.z-b.h/2-floorBase(m,k)-slab,height:b.h};});
        return {opening,glass,frames,width:w.w,height:w.h,bottom:w.z-w.h/2-floorBase(m,k)-slab,source:w};
      });
      const fins=(finGroups.get(`${k}:${index}`)||[]).map(b=>{
        const tan=[Math.cos(b.angle),Math.sin(b.angle)],nrm=[Math.sin(b.angle),-Math.cos(b.angle)];
        const outer=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>local([b.x+tan[0]*u*b.w/2+nrm[0]*v*b.d/2,b.y+tan[1]*u*b.w/2+nrm[1]*v*b.d/2]));
        return {outer,bottom:b.z-b.h/2-floorBase(m,k)-slab,height:b.h,width:b.w,depth:b.d,ori:b.ori||'',kind:b.kind||'horizontal',finDepth:b.finDepth||b.d,finSpacing:b.finSpacing||0};
      });
      rows.push({floor:k,index,origin:path.a,axis,wall,height:storeyHeight(m,k)-slab,base:floorBase(m,k)+slab,thickness,courtyard:!!path.courtyard,curved:Math.abs(path.bow)>.0001,windows:openings.filter(w=>!w.source.doorId),doors:openings.filter(w=>w.source.doorId),fins});
    }
  }
  return rows;
}
export function ifcFacadeSummary(D) {
  const facades=D.masses.flatMap(x=>ifcFacades(x.m));
  return {roofWindows:D.masses.reduce((n,x)=>n+buildingParts(x.m).roofLights.filter(l=>l.kind==='flush').length,0),walls:facades.length,windows:facades.reduce((t,f)=>t+f.windows.length,0),doors:facades.reduce((t,f)=>t+f.doors.length,0),openings:facades.reduce((t,f)=>t+f.windows.length+f.doors.length,0),curvedWalls:facades.filter(f=>f.curved).length};
}
