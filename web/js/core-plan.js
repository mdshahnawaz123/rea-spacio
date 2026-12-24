import { stairSettings,stairOrientation } from './stair-settings.js';
import * as P from './poly.js';

/**
 * CORE DATA FOR DRAWINGS: layout.corePlans, one entry per core that has stairs or lifts (set by set-out.js and layout.js).
 *   {
 *     shape:  { outer: [[x,y]×4], holes: [] }     the core outline, one clean rectangle (also in layout.cores)
 *     rect:   { c: [x,y], w, d, angle }           the same rectangle: centre, width along `angle` (radians), depth across it
 *     kind:   'central' | 'side' | 'podium'       between two corridors | on one side of a corridor | a tower core with the floor round it
 *     stairs, lifts                               how many of each stand in it
 *     parts:  [{
 *       kind:  'stair' | 'lift' | 'lobby' | 'riser' | 'store'
 *       label: 'Stair 1' | 'Lift 2' | 'Service lift' | 'Fire lift' | 'Lift lobby' | 'Passage' | 'Risers' | 'Stores and plant'
 *       shape: { outer, holes }                   a rectangle ('store' and the passages of a podium can have other square-cornered outlines)
 *       rect:  { c, w, d, angle }                 null for a part that is not a rectangle
 *       run:   angle in radians                   stairs only: the direction the flights run
 *       door:  { p: [x,y], n: [x,y], w } | null   middle of the opening on the part's edge, direction out of the part, clear width
 *     }]
 *   }
 * A lobby that runs through between two corridors is two 'lobby' parts side by side with no wall between them.
 * A floor under other buildings holds the same core plans as the floor above, in the same place, before any of its own.
 * The ground floor also has  entrance: { shape (region), area, label, door } and  exits: [the same]  (shafts.js), part of layout.corridor.
 * The parts fill the core exactly and never overlap. Walls have no thickness: draw them on the part edges. Sizes are concept
 * assumptions (the constants below), not a stair or lift design. layout.stairs = { centres, shapes } lists the stair parts of the floor.
 * Coordinates are plan metres, the same as every other shape of the layout.
 */
export const CORE = { stairW: 3.0, stairL: 6.4, stairShort: 5.7, liftW: 2.6, liftD: 2.7, lobby: 2.4, riser: 1.2 };
const box = (x0, y0, x1, y1) => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], holes: [] });
/** Shortest stair for a floor height (m): two flights and two landings; higher floors take the full length. */
export const stairDepth = (ftf) => (ftf <= 3.6 ? CORE.stairShort : CORE.stairL);
/** Width along the corridor of a core on one side of it. */
export const sideCoreWidth = (lifts) => (lifts > 2 ? CORE.stairW + CORE.lobby + 2 * CORE.liftD : lifts ? CORE.stairW + CORE.lobby + CORE.liftD : CORE.stairW + 0.6);
/** Length of a core between two corridors: a stair at each end, lifts and their lobbies between. */
export const centralCoreWidth = (lifts, d) => { const per = Math.max(1, Math.floor(d / CORE.liftW + 1e-6)), banks = Math.ceil(lifts / per); return 2 * CORE.stairW + Math.ceil(banks / 2) * CORE.lobby + banks * CORE.liftD; };
export const liftNames = ({ lifts, service = 0, fire = 0 }) => Array.from({ length: lifts + service }, (_, i) => (i >= lifts ? 'Service lift' : fire && !service && i === lifts - 1 ? 'Fire lift' : `Lift ${i + 1}`));
/** Lifts stacked in a bank x0..x1 that open to the side `dir` (+1 right, -1 left); what is left of the bank is risers. */
export function liftBank(parts, names, x0, x1, y0, d, dir, from = 0) {
  let y = y0;
  while (names.length && y + CORE.liftW <= y0 + d + 1e-6) {
    parts.push({ kind: 'lift', label: names.shift(), b: [x0, y, x1, y + CORE.liftW], door: { p: [dir > 0 ? x1 : x0, y + CORE.liftW / 2], n: [dir, 0], w: 1.1 } }); y += CORE.liftW;
  }
  if (y0 + d - y > 0.02) parts.push({ kind: 'riser', label: 'Risers', b: [x0, y, x1, y0 + d], door: y0 + d - y >= 0.6 ? { p: [dir > 0 ? x1 : x0, (y + y0 + d) / 2], n: [dir, 0], w: Math.min(0.9, y0 + d - y) } : null });
}
/** Parts in the core's own axes (x along the corridor, y from the corridor inwards, corner at 0,0) turned into plan shapes. */
export function assemble(parts, w, d, kind, place, stairs, lifts) {
  const at = (p) => place(p), dir = (n) => { const a = place([0, 0]), b = place(n); return [b[0] - a[0], b[1] - a[1]]; };
  const shapeOf = (b) => P.norm({ outer: box(...b).outer.map(at), holes: [] }), ux = dir([1, 0]), angle = Math.atan2(ux[1], ux[0]);
  const rectOf = (b) => ({ c: at([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]), w: b[2] - b[0], d: b[3] - b[1], angle });
  return { shape: shapeOf([0, 0, w, d]), rect: rectOf([0, 0, w, d]), kind, stairs, lifts,
    parts: parts.map(({ b, door, run, ...q }) => ({ ...q, shape: shapeOf(b), rect: rectOf(b), ...(run ? { run: Math.atan2(dir(run)[1], dir(run)[0]) } : {}), door: door ? { p: at(door.p), n: dir(door.n), w: door.w } : null })) };
}
/** Core on one side of a corridor: a stair, and with lifts a lobby open to the corridor. `place` maps core axes to the plan. */
export function sideCore({ w, d, lifts = 0, service = 0, fire = 0, no = 1 }, place) {
  const parts = [], names = liftNames({ lifts, service, fire }), n = names.length, sl = Math.min(d, CORE.stairL);
  parts.push({ kind: 'stair', label: `Stair ${no}`, b: [0, 0, CORE.stairW, sl], run: [0, 1], door: { p: [CORE.stairW / 2, 0], n: [0, -1], w: 1 } });
  if (d - sl > 0.02) parts.push({ kind: 'riser', label: 'Risers', b: [0, sl, CORE.stairW, d], door: null });
  let x = CORE.stairW;
  if (n) {
    const per = Math.max(1, Math.floor(d / CORE.liftW + 1e-6));
    if (n > per) { liftBank(parts, names, x, x + CORE.liftD, 0, d, 1); x += CORE.liftD; }
    parts.push({ kind: 'lobby', label: 'Lift lobby', b: [x, 0, x + CORE.lobby, d], door: { p: [x + CORE.lobby / 2, 0], n: [0, -1], w: CORE.lobby } });
    x += CORE.lobby;
    liftBank(parts, names, x, x + CORE.liftD, 0, d, -1); x += CORE.liftD;
  }
  if (w - x > 0.02) parts.push({ kind: w - x > 1.5 ? 'store' : 'riser', label: w - x > 1.5 ? 'Stores and plant' : 'Risers', b: [x, 0, w, d], door: { p: [(x + w) / 2, 0], n: [0, -1], w: Math.min(0.9, w - x) } });
  return assemble(parts, w, d, 'side', place, 1, n - names.length);
}
/** Core between two corridors (y = 0 and y = d): a stair at each end, the lift lobbies run through from corridor to corridor. */
export function centralCore({ w, d, lifts = 0, service = 0, fire = 0, stairs = 2 }, place) {
  const parts = [], names = liftNames({ lifts, service, fire }), n = names.length, sl = Math.min(d, CORE.stairL);
  const end = (x0, low, no) => {
    const y0 = low ? 0 : d - sl;
    parts.push({ kind: 'stair', label: `Stair ${no}`, b: [x0, y0, x0 + CORE.stairW, y0 + sl], run: [0, 1], door: { p: [x0 + CORE.stairW / 2, low ? 0 : d], n: [0, low ? -1 : 1], w: 1 } });
    if (d - sl > 0.02) parts.push({ kind: 'store', label: 'Stores and plant', b: low ? [x0, sl, x0 + CORE.stairW, d] : [x0, 0, x0 + CORE.stairW, d - sl], door: { p: [x0 + CORE.stairW / 2, low ? d : 0], n: [0, low ? 1 : -1], w: 0.9 } });
  };
  end(0, true, 1); if (stairs > 1) end(w - CORE.stairW, false, 2);
  const x0 = CORE.stairW, x1 = stairs > 1 ? w - CORE.stairW : w, per = Math.max(1, Math.floor(d / CORE.liftW + 1e-6)), banks = Math.max(1, Math.ceil(n / per)), lobbies = Math.ceil(banks / 2);
  const mid = n ? lobbies * CORE.lobby + banks * CORE.liftD : CORE.lobby;
  let x = (x0 + x1 - mid) / 2, left = banks;
  const side = (a, b) => { if (b - a > 0.02) parts.push({ kind: b - a > 1.5 ? 'store' : 'riser', label: b - a > 1.5 ? 'Stores and plant' : 'Risers', b: [a, 0, b, d], door: { p: [(a + b) / 2, 0], n: [0, -1], w: Math.min(0.9, b - a) } }); };
  side(x0, x);
  for (let k = 0; k < lobbies; k++) {
    if (n && left > 0) { liftBank(parts, names, x, x + CORE.liftD, 0, d, 1); x += CORE.liftD; left--; }
    // open to both corridors: two halves of one room, each with its opening (a part holds one door)
    parts.push({ kind: 'lobby', label: 'Lift lobby', b: [x, 0, x + CORE.lobby, d / 2], door: { p: [x + CORE.lobby / 2, 0], n: [0, -1], w: CORE.lobby } }, { kind: 'lobby', label: '', b: [x, d / 2, x + CORE.lobby, d], door: { p: [x + CORE.lobby / 2, d], n: [0, 1], w: CORE.lobby } }); x += CORE.lobby;
    if (n && left > 0) { liftBank(parts, names, x, x + CORE.liftD, 0, d, -1); x += CORE.liftD; left--; }
  }
  side(x, x1);
  return assemble(parts, w, d, 'central', place, stairs, n - names.length);
}
/** Stairs of a floor from its core plans: { centres, shapes }, or null. */
export function stairsOf(plans) {
  const s = plans.flatMap((c) => c.parts.filter((q) => q.kind === 'stair'));
  return s.length ? { centres: s.map((q) => q.rect.c), shapes: s.map((q) => q.shape), split: false, plans } : null;
}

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
  // most floors share one layout: it is measured once
  const off=new Map(),onto=new Map(),carried=(L,previous)=>{if(!onto.has(previous))onto.set(previous,new Map());const m=onto.get(previous);if(!m.has(L))m.set(L,P.regionArea(P.difference(L.cores,previous.cores)));return m.get(L);};
  const detached=L=>{if(!off.has(L))off.set(L,L.units.filter(u=>L.access?.automatic?u.shape.some(s=>P.regionDistance([s],[...L.cores,...L.corridor])>.25):P.regionDistance(u.shape,[...L.cores,...L.corridor])>.25).length);return off.get(L);};
  const rows=x.floorData.map((f,k)=>{
    const L=f.layout;
    return {floor:k,use:f.use,cores:L.cores.length,stairs:L.core?.stairs||0,lifts:L.core?.lifts||0,
      unsupported:k?carried(L,x.floorData[k-1].layout):0,
      outside:L.access?.outsideArea||0,disconnected:L.access?.disconnectedRoutes||0,
      undersized:L.access?.undersized||0,issues:L.access?.issues||[],
      unitMerges:L.access?.unitMerges||0,
      detached:detached(L)};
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
    if(k&&f.layout!==floorData[k-1].layout)common=P.intersect(common,f.layout.cores);
    return {floor:k,area:P.regionArea(common)};
  });
  const top=floorData.at(-1)?.layout.cores||[];
  return {region:common,area:P.regionArea(common),rows,
    topCores:top.length,continuousTopCores:top.filter(s=>P.regionArea(P.intersect([s],common))>.01).length};
}
