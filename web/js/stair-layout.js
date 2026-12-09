import { stairSettings,stairOrientation,STAIR_DEFAULTS } from './stair-settings.js';
import * as P from './poly.js';
import { servesFloor,coreShape } from './core-plan.js';
import { detailsOf,bodyHeight,roofAccessRegion } from './parametric.js';

// Concept packing assumptions, not jurisdictional minimums.
export const STAIR_ASSUMPTIONS=Object.freeze({...STAIR_DEFAULTS,wall:.15,gap:.15});
export function doglegStair(core,height,base=0) {
  if(!Number.isFinite(height)||height<=0||!Number.isFinite(base))throw new Error('Stair levels must be finite with a positive rise.');
  const a={...STAIR_ASSUMPTIONS,...stairSettings(core)},risers=2*Math.ceil(height/(2*a.maxRiser)),half=risers/2,riser=height/risers,run=(half-1)*a.going;
  const width=2*a.width+a.gap+2*a.wall,depth=run+2*a.landing+2*a.wall,orientation=stairOrientation(core);
  if(core.stairs!==1||core.lifts!==0)return {valid:false,issue:'Concept stair packing supports one stair and no lifts per envelope.'};
  if(orientation.width<width-1e-6||orientation.depth<depth-1e-6)return {valid:false,issue:`Needs ${width.toFixed(2)} × ${depth.toFixed(2)} m envelope in the selected stair direction.`};
  const world=p=>[core.x+p[0]*Math.cos(orientation.angle)-p[1]*Math.sin(orientation.angle),core.y+p[0]*Math.sin(orientation.angle)+p[1]*Math.cos(orientation.angle)];
  const x=-width/2+a.wall,y=-depth/2+a.wall+a.landing;
  const rect=(x0,y0,x1,y1)=>P.mapRegion(P.rect(x0,y0,x1,y1),world);
  const flights=[rect(x,y,x+a.width,y+run),rect(x+a.width+a.gap,y,x+2*a.width+a.gap,y+run)];
  const landings=[rect(x,y-a.landing,x+2*a.width+a.gap,y),rect(x,y+run,x+2*a.width+a.gap,y+run+a.landing)];
  const treads=[];for(let j=0;j<2;j++)for(let i=0;i<half;i++){const tx=x+j*(a.width+a.gap),ty=y+i*a.going;treads.push([world([tx,ty]),world([tx+a.width,ty])]);}
  const path=[{p:world([x+a.width/2,y]),z:base},{p:world([x+a.width/2,y+run]),z:base+height/2},{p:world([x+1.5*a.width+a.gap,y+run]),z:base+height/2},{p:world([x+1.5*a.width+a.gap,y]),z:base+height}];
  const region=P.unionAll([...flights,...landings]);
  const thickness=.12,solids=[];
  for(let j=0;j<2;j++)for(let i=0;i<half-1;i++){
    const tx=x+j*(a.width+a.gap),ty=j?y+run-(i+1)*a.going:y+i*a.going;
    solids.push({region:rect(tx,ty,tx+a.width,ty+a.going),z:base+(j*half+i+1)*riser-thickness,height:thickness});
  }
  solids.push({region:landings[1],z:base+height/2-thickness,height:thickness},
    {region:rect(x,y-a.landing,x+a.width,y),z:base-thickness,height:thickness},
    {region:rect(x+a.width+a.gap,y-a.landing,x+2*a.width+a.gap,y),z:base+height-thickness,height:thickness});
  const opening=P.unionAll([...flights,landings[1]]);
  if(P.regionArea(P.difference(region,[coreShape(core)]))>.001)return {valid:false,issue:'Stair geometry is outside its core envelope.'};
  return {valid:true,risers,riser,going:a.going,width:a.width,landing:a.landing,requiredWidth:width,requiredDepth:depth,flights,landings,treads,path,region,solids,opening};
}
export function buildingStairs(m,floorData) {
  const rows=[];
  for(const c of m.corePlan?.cores||[])if(c.conceptStair)for(let k=0;k<floorData.length-1;k++)if(servesFloor(c,k)&&servesFloor(c,k+1)){
    const f=floorData[k],next=floorData[k+1],stair=doglegStair(c,next.base-f.base,f.base+detailsOf(m).slab);
    if(stair.valid&&P.regionArea(P.difference(stair.region,P.intersect(f.layout.cores,next.layout.cores)))>.01){stair.valid=false;stair.issue='Stair footprint is not reserved on both served floors.';}
    rows.push({coreId:c.id,floor:k,toFloor:k+1,...stair});
  }
  for(const c of m.corePlan?.cores||[])if(c.conceptStair&&c.conceptRoofStair&&floorData.length&&servesFloor(c,floorData.length-1)){
    const k=floorData.length-1,f=floorData[k],d=detailsOf(m),roof=m.base+bodyHeight(m);
    let stair;
    if(d.roof!=='flat'||!d.core_roof_access)stair={valid:false,issue:'Roof stair needs a flat roof and enabled flat-roof core access reservation.'};
    else {
      stair=doglegStair(c,roof-f.base-d.slab,f.base+d.slab);
      const reserved=P.intersect(f.layout.cores,roofAccessRegion(m,floorData));
      if(stair.valid&&P.regionArea(P.difference(stair.region,reserved))>.01){stair.valid=false;stair.issue='Roof stair footprint is outside the top-floor/roof core reservation.';}
    }
    rows.push({coreId:c.id,floor:k,toFloor:k+1,roof:true,...stair});
  }
  return rows;
}
