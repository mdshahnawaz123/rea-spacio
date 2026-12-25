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

/**
 * The main way into a building, just outside its wall: the entrance door the user chose, else the way in the floor plan drew,
 * else the middle of the ground-floor wall nearest to a road edge of the plot (assumed: true).
 */
export function mainEntrance(x, site) {
  const m = x?.m || x, L = x?.floorData?.[0]?.layout || x?.layout;
  let door = null;
  try { door = entryDoor(m); } catch (_) { door = null; }
  if (door && !door.error) return { point: [door.point[0] - door.inward[0] * .5, door.point[1] - door.inward[1] * .5], assumed: false };
  const drawn = L?.access?.entryPoint || L?.entrance?.door?.p;
  if (drawn?.length >= 2) return { point: [drawn[0], drawn[1]], assumed: false };
  const plot = Array.isArray(site?.plot?.[0]) ? site.plot : null, n = plot?.length || 0;
  const fronts = n ? ((site.frontEdges?.length ? site.frontEdges : plot.map((_, i) => i)).map((i) => [plot[i % n], plot[(i + 1) % n]])) : [];
  let best = null, least = Infinity;
  for (const s of m?.shapes || []) for (let i = 0; i < s.outer.length; i++) {
    const a = s.outer[i], b = s.outer[(i + 1) % s.outer.length], q = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 2) continue;
    const d = fronts.length ? Math.min(...fronts.map(([u, v]) => P.segDist(q, u, v))) : 0;
    if (d < least - 1e-6) { least = d; best = q; }
  }
  best ||= m?.shapes?.[0]?.outer?.[0] || null;
  return best ? { point: best, assumed: true } : null;
}

/** The top of the basement ramp: the middle of its side nearest to the plot edge, or null without a basement ramp. */
export function rampTop(D) {
  const ramp = D?.parking?.layout?.ramp, plot = D?.plot;
  if (!(D?.parking?.basements > 0) || !Number.isFinite(D.parking.basements) || !ramp?.length || !plot?.length) return null;
  let best = null, least = Infinity;
  for (const s of ramp) for (let i = 0; i < s.outer.length; i++) {
    const a = s.outer[i], b = s.outer[(i + 1) % s.outer.length], q = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d = Math.min(...plot.map((r) => P.ringDist(q, r.outer)));
    if (d < least) { least = d; best = q; }
  }
  return best;
}
