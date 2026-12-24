import * as P from './poly.js';
import { facadePaths } from './curves.js';
import { doorSource,doorPlanState } from './doors.js';
import { detailsOf,storeyHeight,innerRegion } from './parametric.js';
import { refrontHouse } from './villa-plan.js';
import { carryFacade } from './facade-rules.js';
import { coreShape,routeShape } from './core-plan.js';

// An infinite straight plan cut, clipped to the existing footprint.
export function splitBuildingInPlan(source,a,b,id) {
  if(![a,b].every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))||Math.hypot(b[0]-a[0],b[1]-a[1])<.1)throw new Error('Use two finite cut points at least 0.1 m apart.');
  if(!id||id===source.id)throw new Error('The second volume needs a unique identifier.');
  if(source.details&&detailsOf(source).roof!=='flat')throw new Error('Choose a flat roof before splitting the footprint.');
  if(source.outline?.bows.some(v=>Math.abs(v)>.0001))throw new Error('Curved facade splitting is not supported yet. Straighten the curves first.');
  const paths=facadePaths(source),heights=Array.from({length:source.floors},(_,k)=>storeyHeight(source,k)),slab=detailsOf(source).slab;
  if(source.doorPlan){const state=doorPlanState(source,paths,heights,slab);if(state.issues.length)throw new Error('Repair door references before splitting: '+state.issues[0]);}
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]),u=[(b[0]-a[0])/length,(b[1]-a[1])/length],v=[-u[1],u[0]],radius=Math.max(...P.regionPts(source.shapes).map(p=>Math.hypot(p[0]-a[0],p[1]-a[1])))+10;
  const point=(x,y)=>[a[0]+u[0]*x+v[0]*y,a[1]+u[1]*x+v[1]*y],half=sign=>[{outer:[point(-radius,0),point(radius,0),point(radius,sign*radius),point(-radius,sign*radius)],holes:[]}];
  const regions=[1,-1].map(sign=>P.intersect(source.shapes,half(sign)));
  if(regions.some(R=>!R.length||R.some(s=>P.shapeArea(s)<4)))throw new Error('The line must leave at least 4 m² in every resulting footprint component.');
  if(Math.abs(regions.reduce((n,R)=>n+P.regionArea(R),0)-P.regionArea(source.shapes))>.03)throw new Error('The cut could not preserve the footprint area.');
  const parts=regions.map((shapes,i)=>{
    const m=structuredClone(source);m.shapes=shapes;m.id=i?id:source.id;m.name=(source.name||'Building')+(i?' · side B':' · side A');m.autoBase=false;
    for(const key of ['outline','pathDefinition','footprintPreset','typeId','templateId','templatePlacement','doorPlan','entryDoorId'])delete m[key];
    refrontHouse(source,m,true);
    if(source.facade)m.facade=carryFacade(source,m);
    if(m.details&&P.regionArea(innerRegion(m))<1)throw new Error('A resulting volume is too narrow for its facade thickness.');
    if(m.corePlan)m.corePlan={cores:[],routes:[]};
    return m;
  });
  const inside=(region,R)=>P.regionArea(P.difference(region,R))<.02;
  if(source.corePlan)for(const [key,shape]of [['cores',c=>[coreShape(c)]],['routes',routeShape]])for(const item of source.corePlan[key]){
    const region=P.intersect(shape(item),innerRegion(source)),owner=P.regionArea(region)>.02&&parts.find(m=>inside(region,innerRegion(m)));
    if(!owner)throw new Error('Move manual cores and corridors clear of the cut and new facade walls before splitting.');
    owner.corePlan[key].push(structuredClone(item));
  }
  if(source.doorPlan){
    const nextPaths=parts.map(facadePaths),plans=parts.map((m,i)=>({source:doorSource(m),facadeCount:nextPaths[i].length,doors:[]}));
    for(const door of source.doorPlan.doors){
      const old=paths[door.facade],p=old.at(door.distance).p,oldDirection=[(old.b[0]-old.a[0])/old.chord,(old.b[1]-old.a[1])/old.chord];let found=false;
      for(let i=0;i<parts.length&&!found;i++)for(let j=0;j<nextPaths[i].length;j++){
        const path=nextPaths[i][j],direction=[(path.b[0]-path.a[0])/path.chord,(path.b[1]-path.a[1])/path.chord],distance=(p[0]-path.a[0])*direction[0]+(p[1]-path.a[1])*direction[1];
        if(direction[0]*oldDirection[0]+direction[1]*oldDirection[1]<.99999||P.segDist(p,path.a,path.b)>.01||distance-door.width/2<.15||distance+door.width/2>path.length-.15)continue;
        plans[i].doors.push({...door,facade:j,distance});if(source.entryDoorId===door.id)parts[i].entryDoorId=door.id;found=true;break;
      }
      if(!found)throw new Error('The cut crosses a door or its corner clearance. Move the cut or door first.');
    }
    parts.forEach((m,i)=>{m.doorPlan=plans[i];const state=doorPlanState(m,nextPaths[i],heights,slab);if(state.issues.length)throw new Error(state.issues[0]);});
  }
  return {first:parts[0],second:parts[1]};
}
