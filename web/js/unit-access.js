import * as P from './poly.js';
import { unitBounds } from './unit-program.js';

// Reallocate inaccessible facade fragments without inventing a route through another home.
export function repairUnitAccess(units,access,mix) {
  const bounds=Object.values(mix).filter(v=>v.share>0).map(unitBounds),maxArea=Math.max(0,...bounds.map(v=>v.maxArea)),minArea=Math.min(Infinity,...bounds.map(v=>v.minArea));
  const pieces=units.flatMap(u=>P.union(u.shape).map(shape=>({...u,shape:[shape],area:P.shapeArea(shape)})));
  const connected=u=>P.regionDistance(u.shape,access)<=.001;
  let merges=0,changed=true;
  while(changed){
    changed=false;
    for(let i=0;i<pieces.length;i++){
      const u=pieces[i];if(connected(u)&&u.area>=minArea)continue;
      const candidates=pieces.map((v,j)=>({v,j})).filter(({v,j})=>j!==i&&connected(v)&&u.area+v.area<=maxArea+.001&&P.regionDistance(u.shape,v.shape)<=.001).sort((a,b)=>a.v.area-b.v.area||a.j-b.j);
      for(const {v,j} of candidates){
        const shape=P.union(u.shape,v.shape);if(shape.length!==1)continue;
        pieces[j]={...v,shape,area:P.regionArea(shape)};pieces.splice(i,1);merges++;changed=true;break;
      }
      if(changed)break;
    }
  }
  units.splice(0,units.length,...pieces);return merges;
}
