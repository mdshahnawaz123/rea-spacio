import * as P from './poly.js';
import { roofFrame,detailsOf } from './parametric.js';

export function roofRoomLayout(m,candidate) {
  const d=detailsOf(m);if(!d.roof_rooms)return null;
  const target=d.roof_room_area,width=d.roof_corridor_width,wall=d.roof_room_wall;
  if(!Number.isFinite(target)||target<9||target>100||!Number.isFinite(width)||width<1.2||width>3||!Number.isFinite(wall)||wall<.1||wall>.3)throw new Error('Use target room area 9–100 m², corridor width 1.2–3 m and partitions 0.1–0.3 m.');
  const empty={valid:false,rooms:[],corridor:[],walls:[],unused:candidate.region,roomArea:0,corridorArea:0,wallArea:0,unusedArea:candidate.area};
  if(candidate.minimum<2)return {...empty,issue:'This room generator requires at least 2 m declared clear headroom.'};
  const frame=roofFrame(m),local=p=>{const q=P.rot(p,frame.c,-frame.angle);return [q[0]-frame.c[0],q[1]-frame.c[1]];},world=p=>P.rot([p[0]+frame.c[0],p[1]+frame.c[1]],frame.c,frame.angle),region=P.mapRegion(candidate.region,local),box=P.bbox(P.regionPts(P.mapRegion(candidate.headroomRegion,local))),cy=(box.y0+box.y1)/2;
  let corridor=P.intersect(region,P.rect(box.x0,cy-width/2,box.x1,cy+width/2));
  const free=P.difference(region,corridor),cells=[],rooms=[],portals=[];
  for(const [low,high,front]of [[box.y0,cy-width/2,'high'],[cy+width/2,box.y1,'low']]){
    const depth=high-low;if(depth-2*wall<2.4||box.w-2*wall<2.4)continue;
    const count=Math.min(100,Math.max(1,Math.floor(box.w/Math.max(2.4+2*wall,target/(depth-2*wall)+wall)))),step=box.w/count,candidates=[];
    for(let i=0;i<count;i++){
      const x0=box.x0+i*step,x1=x0+step,cell=P.rect(x0,low,x1,high),band=P.rect(x0,front==='high'?high:low-.1,x1,front==='high'?high+.1:low);
      if((step-2*wall)*(depth-2*wall)<9||P.regionArea(P.difference(cell,free))>.02||P.regionArea(P.difference(band,P.union(corridor,P.mapRegion(candidate.cores,local))))>.02)continue;
      candidates.push({i,x0,x1,cell});
    }
    const accepted=new Set(candidates.map(c=>c.i));
    for(const {i,x0,x1,cell}of candidates){
      const net=P.rect(x0+(accepted.has(i-1)?wall/2:wall),low+wall,x1-(accepted.has(i+1)?wall/2:wall),high-wall),cx=(x0+x1)/2,frontY=front==='high'?high:low,portal=front==='high'?P.rect(cx-.45,high-wall,cx+.45,high):P.rect(cx-.45,low,cx+.45,low+wall);
      cells.push(...cell);portals.push(...portal);rooms.push({id:'R'+(rooms.length+1),shape:P.mapRegion(net,world),area:P.regionArea(net),door:[[cx-.45,frontY+(front==='high'?-wall/2:wall/2)],[cx+.45,frontY+(front==='high'?-wall/2:wall/2)]].map(world)});
    }
  }
  const net=rooms.flatMap(r=>P.mapRegion(r.shape,local)),walls=P.difference(cells,P.union(net,portals));corridor=P.union(corridor,portals);
  const unused=P.difference(region,P.unionAll([net,walls,corridor]));
  const corridorWorld=P.mapRegion(corridor,world),network=P.union(P.offset(corridorWorld,.001),P.offset(candidate.cores,.001)),served=network.filter(s=>P.regionArea(P.intersect([s],candidate.cores))>.02);
  const connectedRooms=rooms.filter(r=>{const at=[(r.door[0][0]+r.door[1][0])/2,(r.door[0][1]+r.door[1][1])/2];r.planConnected=served.some(s=>P.inShape(at,s)||P.ringDist(at,s.outer)<.005);return r.planConnected;}).length;
  return {connectedRooms,disconnectedRooms:rooms.length-connectedRooms,valid:rooms.length>0,issue:rooms.length?'':'No rectangular rooms fit the current headroom, cores and corridor settings.',rooms,corridor:P.mapRegion(corridor,world),walls:P.mapRegion(walls,world),unused:P.mapRegion(unused,world),roomArea:rooms.reduce((n,r)=>n+r.area,0),corridorArea:P.regionArea(corridor),wallArea:P.regionArea(walls),unusedArea:P.regionArea(unused)};
}
