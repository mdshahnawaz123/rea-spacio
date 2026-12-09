import * as P from './poly.js';
import { editableOutline,extrudeOutlineSegment,setOutline,facadePaths,edgePath } from './curves.js';
import { splitBuildingAtFloor } from './building-split.js';
import { detailsOf,innerRegion } from './parametric.js';
import { coreShape,routeShape } from './core-plan.js';
import { doorSource } from './doors.js';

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
  const before=innerRegion(selected);
  setOutline(selected,change(outline));
  if(P.regionArea(innerRegion(selected))<1)throw new Error('The edited floors need usable interior area.');
  if(parts.length&&P.regionArea(P.intersect(selected.shapes,parts.at(-1).shapes))<=P.regionArea(selected.shapes)*.5||upper&&P.regionArea(P.intersect(selected.shapes,upper.shapes))<=P.regionArea(upper.shapes)*.5)throw new Error('Retain more than half the footprint overlap at each stacked interface for the current support checks.');
  if(selected.corePlan)for(const [items,shape]of [[selected.corePlan.cores,c=>[coreShape(c)]],[selected.corePlan.routes,routeShape]])for(const item of items){if(P.regionArea(P.difference(P.intersect(shape(item),before),innerRegion(selected)))>.02)throw new Error('The edit would cut a manual core or corridor. Move it or reduce the recess.');}
  if(selected.doorPlan){selected.doorPlan.source=doorSource(selected);selected.doorPlan.facadeCount=facadePaths(selected).length;delete selected.entryDoorId;}
  parts.push(selected);if(upper)parts.push(upper);
  let at=0;
  for(const part of parts){part.autoBase=false;part.name=(source.name||'Building')+` · L${at}–${at+part.floors-1}`;at+=part.floors;delete part.typeId;delete part.templateId;delete part.templatePlacement;}
  return {parts,editedId:selected.id};
}
