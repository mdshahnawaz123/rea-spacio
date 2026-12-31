import * as P from './poly.js';
import { editableOutline,extrudeOutlineSegment,setOutline,facadePaths,edgePath } from './curves.js';
import { splitBuildingAtFloor } from './building-split.js';
import { detailsOf,innerRegion } from './parametric.js';
import { coreShape,routeShape } from './core-plan.js';
import { doorSource } from './doors.js';
import { housePlan,refrontHouse } from './villa-plan.js';
import { carryFacade } from './facade-rules.js';
import { floorNames } from './building-parts.js';

/** Push or pull one whole wall on a range of floors (e.g. floors 5 and above of a 10-floor block). */
export function pushFloorRangeFace(source,from,through,edge,depth,id) {
  if(!Number.isFinite(depth)||Math.abs(depth)<.1)throw new Error('Move the face at least 0.1 m.');
  return editFloorRange(source,from,through,edge,id,outline=>{
    const next=structuredClone(outline),n=next.points.length,j=(edge+1)%n,path=edgePath(next.points[edge],next.points[j],next.bows[edge]);
    if(Math.abs(path.bow)>.0001)throw new Error('Choose a straight wall to push or pull on selected floors.');
    for(const k of [edge,j])next.points[k]=[next.points[k][0]+path.normal[0]*depth,next.points[k][1]+path.normal[1]*depth];
    if(!P.isSimple(next.points)||P.ringArea(next.points)<4)throw new Error('The wall cannot be pushed that far.');
    return next;
  });
}
/** One wall, or a stretch of it (from, to in metres along the wall), moved out (+) or in (-): the new outline. */
export function pushWall(outline,edge,depth,stretch=null) {
  const n=outline.points.length,j=(edge+1)%n,a=outline.points[edge],b=outline.points[j],path=edgePath(a,b,outline.bows[edge]);
  if(!Number.isFinite(depth)||Math.abs(depth)<.1)throw new Error('Move the wall at least 0.1 m.');
  if(!stretch){
    const next=structuredClone(outline);for(const k of [edge,j])next.points[k]=[next.points[k][0]+path.normal[0]*depth,next.points[k][1]+path.normal[1]*depth];
    if(P.area2(P.ccw(outline.points))*P.area2(next.points)<0||!P.isSimple(next.points)||P.ringArea(next.points)<4)throw new Error('The wall cannot be pushed that far.');
    return next;
  }
  const from=Math.max(0,stretch.from),to=Math.min(path.length,stretch.to);
  if(!(to-from>=.5))throw new Error('Choose at least 0.5 m of the wall.');
  if(outline.bows.some(v=>Math.abs(v)>.0001))return extrudeOutlineSegment(outline,edge,Math.max(.1,from),Math.min(path.length-.1,to),depth);
  const u=[(b[0]-a[0])/path.length,(b[1]-a[1])/path.length],at=(t,d)=>[a[0]+u[0]*t+path.normal[0]*d,a[1]+u[1]*t+path.normal[1]*d],over=depth>0?-.2:.2;
  const box=[{outer:P.ccw([at(from,over),at(to,over),at(to,depth),at(from,depth)]),holes:[]}],body=[{outer:P.ccw(outline.points),holes:[]}],made=depth>0?P.union(body,box):P.difference(body,box);
  if(made.length!==1||made[0].holes?.length)throw new Error('That would cut the building into pieces or close a courtyard.');
  if(P.shapeArea(made[0])<4)throw new Error('The wall cannot be pushed that far.');
  const points=P.ccw(made[0].outer).filter((p,i,r)=>{const o=r[(i+r.length-1)%r.length],q=r[(i+1)%r.length],l=Math.hypot(q[0]-o[0],q[1]-o[1]);return l<.01||Math.abs((q[0]-o[0])*(p[1]-o[1])-(q[1]-o[1])*(p[0]-o[0]))/l>.004;});
  return {points,bows:points.map(()=>0)};
}
/** The same on some floors only: stacked volumes, as pushFloorRangeFace. */
export function pushWallOnFloors(source,from,through,edge,depth,stretch,id) {
  return editFloorRange(source,from,through,edge,id,outline=>pushWall(outline,edge,depth,stretch));
}
/** The top floors stand back from the floors below on every side; what is left over becomes a terrace. */
export function stepBackTop(source,floors,depth,id) {
  if(!Number.isInteger(floors)||floors<1||floors>=source.floors)throw new Error('Choose fewer top floors than the building has.');
  if(!Number.isFinite(depth)||depth<.5||depth>20)throw new Error('Step the floors back 0.5 to 20 m.');
  const out=editFloorRange(source,source.floors-floors,source.floors-1,0,id,outline=>{
    if(outline.bows.some(b=>Math.abs(b)>.0001))throw new Error('Stepping back works on straight walls.');
    const inner=P.offset([{outer:P.ccw(outline.points),holes:[]}],-depth);
    if(inner.length!==1||inner[0].holes?.length||P.regionArea(inner)<30)throw new Error('Too little floor would be left. Use a smaller step.');
    return {points:inner[0].outer.map(p=>p.slice()),bows:inner[0].outer.map(()=>0)};
  });
  // a planned house keeps one plan: its upper floors are the ground plan less the step, so walls and stair stay in line
  // (where the house is large enough for that; if not, each part is planned from its own outline and the checks say so)
  if(source.homePlan&&!source.homePlan.inset&&!source.homePlan.step){
    const one=structuredClone(out.parts);for(const m of one){m.homePlan.step=depth;if(m.id===out.editedId){m.homePlan.inset=depth;refrontHouse(source,m);}}
    if(one.every(m=>housePlan(m).ok))out.parts=one;
  }
  return out;
}
export function editFloorRangeFootprint(source,from,through,edge,start,end,depth,id) {
  return editFloorRange(source,from,through,edge,id,outline=>extrudeOutlineSegment(outline,edge,start,end,depth));
}
function editFloorRange(source,from,through,edge,id,change) {
  if(!Number.isInteger(from)||!Number.isInteger(through)||from<0||through<from||through>=source.floors)throw new Error('Choose a valid inclusive floor range.');
  const outline=editableOutline(source);
  if(!outline||!Number.isInteger(edge)||edge<0||edge>=outline.points.length)throw new Error('Choose an edge on one outline without courtyards.');
  if(through===source.floors-1&&source.details&&detailsOf(source).roof!=='flat')throw new Error('Choose a flat roof before editing the top floor footprint.');
  const ids=new Set([source.id]),fresh=()=>{const next=id();if(!next||ids.has(next))throw new Error('Each resulting volume needs a unique identifier.');ids.add(next);return next;};
  const parts=[];let selected=structuredClone(source),upper=null;
  if(from>0){const split=splitBuildingAtFloor(selected,from,fresh());parts.push(split.lower);selected=split.upper;}
  if(through<source.floors-1){const split=splitBuildingAtFloor(selected,through-from+1,fresh());selected=split.lower;upper=split.upper;}
  if(selected.doorPlan?.doors.length)throw new Error('Remove or relocate explicit doors on the selected floors before changing their footprint.');
  const before=innerRegion(selected),was=selected.facade?structuredClone(selected):null;
  setOutline(selected,change(outline));if(was)selected.facade=carryFacade(was,selected,{edge});refrontHouse(source,selected);
  if(P.regionArea(innerRegion(selected))<1)throw new Error('The edited floors need usable interior area.');
  if(parts.length&&P.regionArea(P.intersect(selected.shapes,parts.at(-1).shapes))<=P.regionArea(selected.shapes)*.5||upper&&P.regionArea(P.intersect(selected.shapes,upper.shapes))<=P.regionArea(upper.shapes)*.5)throw new Error('Retain more than half the footprint overlap at each stacked interface for the current support checks.');
  if(selected.corePlan)for(const [items,shape]of [[selected.corePlan.cores,c=>[coreShape(c)]],[selected.corePlan.routes,routeShape]])for(const item of items){if(P.regionArea(P.difference(P.intersect(shape(item),before),innerRegion(selected)))>.02)throw new Error('The edit would cut a manual core or corridor. Move it or reduce the recess.');}
  if(selected.doorPlan){selected.doorPlan.source=doorSource(selected);selected.doorPlan.facadeCount=facadePaths(selected).length;delete selected.entryDoorId;}
  parts.push(selected);if(upper)parts.push(upper);
  const names=floorNames(source.name,parts.map(q=>q.floors));
  for(const [k,part] of parts.entries()){part.autoBase=false;part.name=names[k];delete part.typeId;delete part.templateId;delete part.templatePlacement;}
  return {parts,editedId:selected.id};
}
