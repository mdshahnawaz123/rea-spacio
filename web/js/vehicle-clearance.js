import * as P from './poly.js';

export function vehicleSettings(settings) {
  const {vehicle_length:length=4.8,vehicle_width:width=1.9,vehicle_margin:margin=.25,vehicle_radius:radius=5}=settings;
  if(![length,width,margin,radius].every(Number.isFinite)||length<2||length>15||width<1||width>4||margin<0||margin>2||radius<1||radius>20)throw new Error('Use vehicle length 2–15 m, width 1–4 m, margin 0–2 m and body-centre turning radius 1–20 m.');
  return {length,width,margin,radius};
}

// A rigid body centred on a tangent/arc path. No wheelbase or steering dynamics.
export function vehicleRoute(points,settings) {
  const v=vehicleSettings(settings),poses=[],corners=new Map(),lengths=[];
  if(!Array.isArray(points)||points.length<2||points.length>16||points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))return {valid:false,issue:'Use 2–16 finite route points.',poses};
  const dirs=[];
  for(let i=1;i<points.length;i++){const dx=points[i][0]-points[i-1][0],dy=points[i][1]-points[i-1][1],len=Math.hypot(dx,dy);if(len<.1)return {valid:false,issue:'Route points are too close.',poses};lengths.push(len);dirs.push([dx/len,dy/len]);}
  for(let i=1;i<points.length-1;i++){
    const u=dirs[i-1],w=dirs[i],angle=Math.acos(Math.max(-1,Math.min(1,u[0]*w[0]+u[1]*w[1])));
    if(angle<1e-5)continue;
    if(angle>Math.PI-.01)return {valid:false,issue:'A reversing turn needs a separate manoeuvre model.',poses};
    const trim=v.radius*Math.tan(angle/2),sign=Math.sign(u[0]*w[1]-u[1]*w[0]),p=points[i],before=[p[0]-u[0]*trim,p[1]-u[1]*trim],after=[p[0]+w[0]*trim,p[1]+w[1]*trim],center=[before[0]-u[1]*v.radius*sign,before[1]+u[0]*v.radius*sign];
    corners.set(i,{trim,before,after,center,sign,angle,start:Math.atan2(before[1]-center[1],before[0]-center[0])});
  }
  for(let i=0;i<lengths.length;i++)if((corners.get(i)?.trim||0)+(corners.get(i+1)?.trim||0)>lengths[i]+1e-6)return {valid:false,issue:'The specified turning radius does not fit the available straight lengths.',poses};
  const add=(p,angle)=>{const u=[Math.cos(angle),Math.sin(angle)],w=[-u[1],u[0]],hl=v.length/2+v.margin,hw=v.width/2+v.margin;poses.push({point:p,angle,shape:{outer:[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>[p[0]+u[0]*a*hl+w[0]*b*hw,p[1]+u[1]*a*hl+w[1]*b*hw]),holes:[]}});};
  for(let i=0;i<lengths.length;i++){
    const a=corners.get(i)?.after||points[i],b=corners.get(i+1)?.before||points[i+1],len=Math.hypot(b[0]-a[0],b[1]-a[1]),steps=Math.max(1,Math.ceil(len/.5)),angle=Math.atan2(dirs[i][1],dirs[i][0]);
    if(poses.length+steps+1>2000)return {valid:false,issue:'Route is too long for this bounded clearance check.',poses:[]};
    for(let j=0;j<=steps;j++)add([a[0]+(b[0]-a[0])*j/steps,a[1]+(b[1]-a[1])*j/steps],angle);
    const c=corners.get(i+1);if(c){const n=Math.max(1,Math.ceil(c.angle/(Math.PI/36)),Math.ceil(c.angle*v.radius/.5));for(let j=1;j<=n;j++){const angle=c.start+c.sign*c.angle*j/n;add([c.center[0]+v.radius*Math.cos(angle),c.center[1]+v.radius*Math.sin(angle)],angle+c.sign*Math.PI/2);}}
  }
  return {valid:true,issue:'',poses,vehicle:v};
}

export function vehicleClearance(layout,settings) {
  if(!settings.vehicle_check)return {enabled:false};
  const v=vehicleSettings(settings),drivable=P.union(layout.aisles||[],layout.rampInfo?.valid?layout.ramp||[]:[]),region=layout.region||[];
  const inputs=[];if(layout.entry?.points.length)inputs.push(['Entry',layout.entry.points]);if(layout.rampConnection)inputs.push(['Ramp connector',layout.rampConnection.points]);
  const routes=inputs.map(([name,points])=>{
    const route=vehicleRoute(points,settings),failures=[];let outsidePoses=0;
    for(const pose of route.poses){const body=[pose.shape],inside=P.intersect(body,region);if(P.regionArea(P.difference(body,region))>.02)outsidePoses++;if(P.regionArea(P.difference(inside,drivable))>.02)failures.push(pose.shape);}
    const connected=name==='Entry'?layout.entry.valid:layout.rampInfo?.connected;const valid=route.valid&&!!connected&&P.regionArea(drivable)>0&&P.regionArea(region)>0;
    const issue=route.issue||(!connected?'Route is not connected to counted parking bays.':!P.regionArea(drivable)||!P.regionArea(region)?'No modelled driving area is available.':'');
    return {name,valid,issue,poses:route.poses.length,failedPoses:failures.length,outsidePoses,passed:valid&&route.poses.length>0&&!failures.length,envelope:route.valid?P.union(route.poses.map(p=>p.shape)):[],failures:failures.slice(0,20)};
  });
  const centres=P.offset(drivable,-(v.width/2+v.margin)),pinch=drivable.length>0&&(centres.length===0||centres.length>drivable.length);
  return {enabled:true,vehicle:v,routes,pinch,pinchComponents:centres.length,passed:routes.length?routes.every(r=>r.passed)&&!pinch:null};
}
