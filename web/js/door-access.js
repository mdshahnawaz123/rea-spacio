import * as P from './poly.js';
import { facadePaths } from './curves.js';
import { doorPlanState } from './doors.js';
import { detailsOf,storeyHeight,innerRegion } from './parametric.js';
import { setCorePlan } from './core-plan.js';

export function doorAccessState(m) {
  const paths=facadePaths(m),d=detailsOf(m),state=doorPlanState(m,paths,Array.from({length:m.floors},(_,k)=>storeyHeight(m,k)),d.slab);
  return {...state,doors:state.doors.map(door=>{const path=paths[door.facade],q=path.at(door.distance);return {...door,external:!path.courtyard,inward:q.n.map(v=>-v),point:[q.p[0]-q.n[0]*(d.wall+.02),q.p[1]-q.n[1]*(d.wall+.02)]};})};
}
export function entryDoor(m,id=m.entryDoorId) {
  if(!id)return null;
  const state=doorAccessState(m),door=state.doors.find(d=>d.id===id);
  if(state.issues.length||!door)return {error:'Selected entry door is invalid or missing; repair it or clear the door-controlled entry.'};
  if(door.floor!==0||!door.external)return {error:'Entry routing requires an outer-facade door on L0.'};
  return door;
}
export function manualDoorEntry(m,id,routeId) {
  const door=entryDoor(m,id);if(!door||door.error)throw new Error(door?.error||'Select a door first.');
  const candidate=structuredClone(m),plan=structuredClone(m.corePlan),route=plan?.routes.find(r=>r.id===routeId&&r.from===0);
  if(!route)throw new Error('Choose a manual corridor serving L0.');
  const stub=door.point.map((v,i)=>v+door.inward[i]*(route.width+.1));route.points=[door.point,stub,...route.points.slice(route.entryStub?2:1)];route.entryStub=true;setCorePlan(candidate,plan,innerRegion(m));return candidate.corePlan;
}
export function doorAccessReport(x) {
  const state=doorAccessState(x.m);
  const rows=state.doors.map(d=>{const L=x.floorData[d.floor].layout,R=[...L.cores,...L.corridor],distance=P.inRegion(d.point,R)?0:Math.min(Infinity,...R.flatMap(s=>[s.outer,...(s.holes||[])].map(r=>P.ringDist(d.point,r))));return {...d,distance,connected:distance<=.25};});
  return {rows,issues:state.issues,detached:rows.filter(d=>!d.connected).length};
}
