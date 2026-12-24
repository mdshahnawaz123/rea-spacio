import * as P from './poly.js';
import { facadePaths } from './curves.js';
import { transformCorePlan } from './core-plan.js';
import { doorSource,doorPlanState } from './doors.js';
import { roofFrame,detailsOf,storeyHeight } from './parametric.js';
import { pathFootprint } from './building-path.js';
import { mirrorRoof } from './roof-shapes.js';
import { carryFacade } from './facade-rules.js';

export function mirrorBuilding(source,axis,center=P.regionCentroid(source.shapes)) {
  if(!['x','y'].includes(axis)||!Array.isArray(center)||center.length!==2||!center.every(Number.isFinite))throw new Error('Choose a valid mirror axis and centre.');
  const reflect=p=>axis==='x'?[2*center[0]-p[0],p[1]]:[p[0],2*center[1]-p[1]],next=structuredClone(source),before=facadePaths(source),roof=roofFrame(source);
  if(source.doorPlan){const state=doorPlanState(source,before,Array.from({length:source.floors},(_,k)=>storeyHeight(source,k)),detailsOf(source).slab);if(state.issues.length)throw new Error('Repair door references before mirroring: '+state.issues[0]);}
  next.shapes=P.mapRegion(source.shapes,reflect).map(P.norm);
  if(next.corePlan)transformCorePlan(next.corePlan,reflect);
  if(source.outline){const n=source.outline.points.length;next.outline={points:Array.from({length:n},(_,i)=>reflect(source.outline.points[(n-i)%n])),bows:source.outline.bows.slice().reverse()};}
  if(next.pathDefinition){next.pathDefinition.points=next.pathDefinition.points.map(reflect);if(next.pathDefinition.alignment==='left')next.pathDefinition.alignment='right';else if(next.pathDefinition.alignment==='right')next.pathDefinition.alignment='left';next.shapes=pathFootprint(next.pathDefinition);}
  mirrorRoof(source,next,reflect);
  if(source.facade)next.facade=carryFacade(source,next,{map:reflect,flip:true});
  if(next.homePlan){const n=source.shapes[0].outer.length,w=next.homePlan;w.front=((n-2-(w.front||0))%n+n)%n;w.mirror=!w.mirror;if(w.party)w.party=[w.party[1],w.party[0]];}
  // Shape presets and template placements do not encode reflection handedness.
  delete next.footprintPreset;delete next.typeId;delete next.templateId;delete next.templatePlacement;
  if(roof){
    const origin=reflect(roof.c),high=reflect([roof.c[0]-Math.sin(roof.angle),roof.c[1]+Math.cos(roof.angle)]),direction=[high[0]-origin[0],high[1]-origin[1]];
    let best=-Infinity,choice;
    for(const cross of [false,true])for(const flip of [false,true]){next.details.roof_axis_cross=cross;next.details.roof_flip=flip;const frame=roofFrame(next),score=-Math.sin(frame.angle)*direction[0]+Math.cos(frame.angle)*direction[1];if(score>best){best=score;choice={cross,flip};}}
    next.details.roof_axis_cross=choice.cross;next.details.roof_flip=choice.flip;
  }
  if(next.doorPlan){
    const after=facadePaths(next),distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
    for(const door of next.doorPlan.doors){const old=before[door.facade],a=reflect(old.a),b=reflect(old.b),i=after.findIndex(path=>Math.abs(path.length-old.length)<.02&&((distance(path.a,a)<.01&&distance(path.b,b)<.01)||(distance(path.a,b)<.01&&distance(path.b,a)<.01)));if(i<0)throw new Error('The reflected facade could not retain a door reference.');door.facade=i;if(distance(after[i].a,b)<.01)door.distance=after[i].length-door.distance;}
    next.doorPlan.source=doorSource(next);next.doorPlan.facadeCount=after.length;
    const state=doorPlanState(next,after,Array.from({length:next.floors},(_,k)=>storeyHeight(next,k)),detailsOf(next).slab);if(state.issues.length)throw new Error(state.issues[0]);
  }
  return next;
}
