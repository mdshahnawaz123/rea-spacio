import * as P from './poly.js';
import { detailsOf,bodyHeight,roofAccessRegion } from './parametric.js';

/** Vertical clearance over walking plates inset 2 mm for polygon rounding against the represented horizontal solids. */
export function stairHeadroom(m,floorData,stairs) {
  const valid=stairs.filter(s=>s.valid);if(!valid.length)return null;
  const d=detailsOf(m),pieces=valid.flatMap(s=>s.solids),obstacles=[...pieces];
  for(let k=0;k<floorData.length;k++){
    const openings=P.unionAll(valid.filter(s=>s.toFloor===k).map(s=>s.opening));
    obstacles.push({region:P.difference(m.shapes,openings),z:floorData[k].base,height:d.slab});
  }
  const flat=d.roof==='flat';
  if(flat)obstacles.push({region:P.difference(m.shapes,roofAccessRegion(m,floorData)),z:m.base+bodyHeight(m)-d.slab,height:d.slab});
  const rows=pieces.map((piece,index)=>{
    const level=piece.z+piece.height,probe=P.offset(piece.region,-.002);let clearance=null;
    for(const obstacle of obstacles){
      if(obstacle===piece||obstacle.z+obstacle.height<=level+.001)continue;
      if(P.regionArea(P.intersect(probe,obstacle.region))<=.0001)continue;
      const gap=Math.max(0,obstacle.z-level);clearance=clearance==null?gap:Math.min(clearance,gap);
    }
    return {surface:index,level,clearance};
  });
  const measured=rows.filter(r=>r.clearance!=null).map(r=>r.clearance);
  return {rows,minimum:measured.length?Math.min(...measured):null,roofIncluded:flat,
    scope:'Vertical clearance over concept plates inset 2 mm against generated stair plates, floor slabs and flat roof cap only; excludes beams, services, handrails, doors and pitched roofs.'};
}
