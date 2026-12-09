import * as P from './poly.js';
import { coreGeometry, coreShape, routeShape } from './core-plan.js';

// Operates on the usable floor plate. Local front/back follow the short axis of its minimum rectangle.
export function automaticAccess(F,cfg,width,need,floor,door=null) {
  const frame=P.mrr(P.regionPts(F)),angle=frame.angle+(cfg.core_direction==='across'?Math.PI/2:0);
  const depth=cfg.core_direction==='across'?cfg.core_w:cfg.core_d;
  const wanted=Math.max(1,Math.ceil(frame.w/cfg.core_spacing)),count=Math.min(24,wanted),cores=[],routes=[],issues=[];let entryPoint=null;
  if(wanted>24)issues.push('Core spacing requests more than 24 cores; increase spacing or use a manual plan.');
  const world=(x,y)=>P.rot([frame.c[0]+x,frame.c[1]+y],frame.c,frame.angle);
  const y=cfg.core_access==='edge'?-frame.d/2+depth/2+.2:0;
  for(let i=0;i<count;i++) {
    const p=world(frame.w*((i+.5)/count-.5),y),c={id:`auto-core-${i}`,x:p[0],y:p[1],width:cfg.core_w,depth:cfg.core_d,angle,stairs:0,lifts:0,from:0,to:null};
    if(P.regionArea(P.difference([coreShape(c)],F))>.02){issues.push(`Core ${i+1} cannot fit inside the usable plate.`);continue;}
    if(cores.some(v=>P.regionArea(P.intersect([coreShape(c)],[coreShape(v)]))>.01)){issues.push(`Core ${i+1} overlaps another core; increase spacing.`);continue;}
    cores.push(c);
  }
  // Counts belong to the complete floor, not to every repeated core.
  for(let i=0;i<need.stairs&&cores.length;i++)cores[i%cores.length].stairs++;
  for(let i=0;i<need.lifts+need.service&&cores.length;i++)cores[i%cores.length].lifts++;
  const add=(points,label)=>{
    if(Math.hypot(points[0][0]-points[1][0],points[0][1]-points[1][1])<.01)return;
    const r={id:`auto-route-${routes.length}`,points,width,from:0,to:null},shape=routeShape(r);
    if(P.regionArea(P.difference(shape,F))>.02){issues.push(`${label} crosses an edge or courtyard; use a manual access plan.`);return;}
    routes.push(r);return true;
  };
  for(let i=1;i<cores.length;i++)add([[cores[i-1].x,cores[i-1].y],[cores[i].x,cores[i].y]],'Core corridor');
  if(floor===0&&door?.error)issues.push(door.error);
  if(floor===0&&door?.point&&cores.length){const c=cores.slice().sort((a,b)=>Math.hypot(a.x-door.point[0],a.y-door.point[1])-Math.hypot(b.x-door.point[0],b.y-door.point[1]))[0];const stub=door.point.map((v,i)=>v+door.inward[i]*(width+.1));if(add([door.point,stub,[c.x,c.y]],'Door entry'))entryPoint=door.point;}
  if(floor===0&&!door&&cfg.core_entry!=='none'&&cores.length) {
    const directions={front:[0,-1],back:[0,1],left:[-1,0],right:[1,0]},v=directions[cfg.core_entry];
    const dir=[v[0]*Math.cos(frame.angle)-v[1]*Math.sin(frame.angle),v[0]*Math.sin(frame.angle)+v[1]*Math.cos(frame.angle)];
    const c=cores.slice().sort((a,b)=>(b.x-a.x)*dir[0]+(b.y-a.y)*dir[1])[0],start=[c.x,c.y];
    // First outer boundary hit in the chosen direction. Holes are checked by the complete strip test.
    let distance=Infinity;
    for(const s of F)for(let i=0;i<s.outer.length;i++) {
      const a=s.outer[i],b=s.outer[(i+1)%s.outer.length],edge=[b[0]-a[0],b[1]-a[1]],den=dir[0]*edge[1]-dir[1]*edge[0];
      if(Math.abs(den)<1e-9)continue;
      const q=[a[0]-start[0],a[1]-start[1]],t=(q[0]*edge[1]-q[1]*edge[0])/den,u=(q[0]*dir[1]-q[1]*dir[0])/den;
      if(t>0&&u>=0&&u<=1)distance=Math.min(distance,t);
    }
    if(Number.isFinite(distance)){const point=[start[0]+dir[0]*distance,start[1]+dir[1]*distance];if(add([point,start],'Ground entry'))entryPoint=point;}
    else issues.push('No outer boundary found for the chosen ground-entry side.');
  }
  const envelopes=cores.map(coreShape);
  let circulation=[];
  if(envelopes.length){
    circulation=cfg.core_access==='central'?P.difference(P.offset(envelopes,width),envelopes):P.strip([world(-frame.w/2+width/2,y+depth/2+width/2),world(frame.w/2-width/2,y+depth/2+width/2)],width);
    if(P.regionArea(P.difference(circulation,F))>.02)issues.push('Circulation cannot keep its full width inside the plate; use a manual access plan.');
    circulation=P.intersect(circulation,F);
  }
  const access=coreGeometry({cores,routes},floor,F,circulation.length?[circulation]:[]);
  return {...access,automatic:true,issues,frame,entryPoint,core:{...access.core,manual:false,automatic:true,fire:need.fire}};
}
