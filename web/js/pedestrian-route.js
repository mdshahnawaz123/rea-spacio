import * as P from './poly.js';

export function pedestrianRoute(definition,layout,plot,obstacles,bays,aisles) {
  if(!definition?.points?.length)return null;
  const {points,width}=definition;
  if(!Array.isArray(points)||points.length<2||points.length>100||points.some(p=>!Array.isArray(p)||p.length!==2||p.some(v=>!Number.isFinite(v)))||!Number.isFinite(width)||width<.9||width>4)throw new Error('Use 2–100 route points and a clear width of 0.9–4 m.');
  if(points.some((p,i)=>i&&Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1])<.01))throw new Error('Route points must be distinct.');
  const region=P.strip(points,width),issues=[];
  if(P.regionArea(P.difference(region,plot))>.02)issues.push('Clear width extends outside the plot');
  if(P.regionArea(P.intersect(region,obstacles))>.02)issues.push('Route intersects a building');
  if(P.regionArea(P.intersect(region,bays))>.02)issues.push('Route intersects parked bays');
  const crossings=P.regionArea(P.intersect(region,aisles));
  if(crossings>.02)issues.push('Driving-aisle crossing needs a protected crossing design');
  const access=layout.accessAisles||[],connected=access.filter(s=>P.regionArea(P.intersect(region,[s]))>.02).length;
  if(!access.length)issues.push('No accessible side aisles to connect');
  else if(connected<access.length)issues.push(`${access.length-connected} accessible side aisle(s) not reached`);
  return {points,width,region,connected,total:access.length,crossings,issues,passed:!issues.length,length:points.slice(1).reduce((n,p,i)=>n+Math.hypot(p[0]-points[i][0],p[1]-points[i][1]),0)};
}
