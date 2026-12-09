import * as P from './poly.js';
import { roofRoomLayout } from './roof-room-layout.js';
import { roofFrame,roofRise,roofElevation,bodyHeight,detailsOf,innerRegion } from './parametric.js';

export function roofSpace(m,cores=[]) {
  const d=detailsOf(m);if(!d.roof_spaces)return null;
  const minimum=d.roof_space_height,lining=d.roof_space_lining,build=d.roof_space_floor;
  if(!Number.isFinite(minimum)||minimum<1.5||minimum>3.5||![lining,build].every(v=>Number.isFinite(v)&&v>=0&&v<=.6))throw new Error('Use roof-space headroom 1.5–3.5 m and vertical lining/floor allowances 0–0.6 m.');
  const frame=roofFrame(m),base=m.base+bodyHeight(m)+build,empty={enabled:true,valid:false,base,minimum,lining,build,region:[],headroomRegion:[],cores:[],area:0,headroomArea:0,coreArea:0,volume:0};
  if(!frame)return {...empty,issue:'Use one rectangular gable or shed roof to generate roof space.'};
  const rise=roofRise(m),threshold=minimum+lining+build;
  if(rise<=threshold)return {...empty,issue:'The roof does not reach the chosen clear headroom after floor and lining allowances.'};
  const y0=d.roof==='gable'?-frame.d/2*(1-threshold/rise):-frame.d/2+frame.d*threshold/rise,y1=d.roof==='gable'?-y0:frame.d/2;
  const world=p=>P.rot([p[0]+frame.c[0],p[1]+frame.c[1]],frame.c,frame.angle),local=p=>{const q=P.rot(p,frame.c,-frame.angle);return [q[0]-frame.c[0],q[1]-frame.c[1]];};
  const headroomRegion=P.intersect(innerRegion(m),P.mapRegion(P.rect(-frame.w/2,y0,frame.w/2,y1),world)),reserved=P.intersect(headroomRegion,cores),region=P.difference(headroomRegion,reserved),parts=P.mapRegion(region,local);
  // Integrate each linear roof slope using signed ring moments, including holes.
  let volume=0;
  for(const [low,high]of d.roof==='gable'?[[-frame.d/2,0],[0,frame.d/2]]:[[-frame.d/2,frame.d/2]])for(const shape of P.intersect(parts,P.rect(-frame.w/2,low,frame.w/2,high)))for(const [ring,sign]of [[shape.outer,1],...(shape.holes||[]).map(h=>[h,-1])]){const c=world(P.centroid(ring));volume+=sign*P.ringArea(ring)*(roofElevation(m,c)-lining-base);}
  const area=P.regionArea(region);
  const result={...empty,valid:area>.02,issue:area>.02?'':'No candidate area remains after facade walls and core reservations.',region,headroomRegion,cores:reserved,area,headroomArea:P.regionArea(headroomRegion),coreArea:P.regionArea(reserved),volume:Math.max(0,volume)};
  result.layout=result.valid?roofRoomLayout(m,result):null;return result;
}

export function roofRoomCSV(masses) {
  const text=v=>'"'+String(v).replace(/^(\s*[=+@-]|[\t\r\n])/,"'$1").replaceAll('"','""')+'"',rows=[['Building','Room','Net_plan_area_m2','Floor_elevation_m','Declared_minimum_headroom_m','Plan_connected_to_projected_core','Status']];
  for(const x of masses)for(const room of x.roofSpace?.layout?.rooms||[])rows.push([text(x.m.name||'Building'),room.id,room.area.toFixed(2),x.roofSpace.base.toFixed(3),x.roofSpace.minimum.toFixed(2),room.planConnected?'yes':'no','Concept room; access and habitable use unverified']);
  return rows.map(r=>r.join(',')).join('\r\n');
}

export function roofSpaceCSV(masses) {
  const text=v=>'"'+String(v).replace(/^(\s*[=+@-]|[\t\r\n])/,"'$1").replaceAll('"','""')+'"',rows=[['Building','Status','Floor_elevation_m','Minimum_clear_height_m','Candidate_area_m2','Core_reservation_m2','Clear_volume_m3']];
  for(const x of masses)if(x.roofSpace){const r=x.roofSpace;rows.push([text(x.m.name||'Building'),text(r.valid?'Candidate only':r.issue),r.base.toFixed(3),r.minimum.toFixed(2),r.area.toFixed(2),r.coreArea.toFixed(2),r.volume.toFixed(2)]);}
  return rows.map(r=>r.join(',')).join('\r\n');
}
