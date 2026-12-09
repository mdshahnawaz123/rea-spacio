import * as P from './poly.js';
import { vehicleRoute,vehicleSettings } from './vehicle-clearance.js';

// Bounded straight and one-bend plan connections. Full-width containment is checked;
// these are not vehicle swept paths or grade-transition checks.
export function connectRamp(landing,allowed,aisles,width,options={}) {
  if(!landing.length||!aisles.length)return null;
  const start=P.regionCentroid(landing),targets=aisles.flatMap(s=>{
    const c=P.regionCentroid([s]);if(!options.vehicle)return [c];
    const b=P.bbox(s.outer);return [c,...[.25,.75].map(t=>b.w>=b.h?[b.x0+b.w*t,c[1]]:[c[0],b.y0+b.h*t])];
  }).sort((a,b)=>Math.hypot(a[0]-start[0],a[1]-start[1])-Math.hypot(b[0]-start[0],b[1]-start[1])).slice(0,options.vehicle?24:16);
  const vehicle=options.vehicle?vehicleSettings(options.vehicle):null;
  let best=null;
  for(const target of targets){
    const routes=[[start,target],[start,[start[0],target[1]],target],[start,[target[0],start[1]],target]];
    if(options.vehicle&&options.heading)for(const lead of [vehicle.radius,2*vehicle.radius+vehicle.length]){const p=start.map((v,i)=>v+options.heading[i]*lead);routes.push([start,p,Math.abs(options.heading[1])>.5?[target[0],p[1]]:[p[0],target[1]],target]);}
    for(const route of routes){
    const points=route.filter((p,i)=>!i||Math.hypot(p[0]-route[i-1][0],p[1]-route[i-1][1])>.01);
    if(points.length<2)continue;
    let region=P.strip(points,width);
    if(!region.length||P.regionArea(P.difference(region,allowed))>.02||P.regionArea(P.intersect(region,aisles))<.05)continue;
    const length=points.slice(1).reduce((s,p,i)=>s+Math.hypot(p[0]-points[i][0],p[1]-points[i][1]),0);
    if(best&&length>=best.length)continue;
    if(options.vehicle){
      if(options.heading){const delta=points[1].map((v,i)=>v-start[i]),len=Math.hypot(...delta);if(delta.reduce((s,v,i)=>s+v/len*options.heading[i],0)<.999)continue;}
      const sweep=vehicleRoute(points,options.vehicle);if(!sweep.valid)continue;
      const vehicleAllowed=options.vehicleAllowed||allowed;
      if(sweep.poses.some(p=>P.regionArea(P.difference([p.shape],vehicleAllowed))>.02))continue;
      region=P.union(region,P.intersect(P.union(sweep.poses.map(p=>p.shape)),allowed));
    }
    best={points,region,length,vehicleDesigned:!!options.vehicle};
    }
  }
  return best;
}
