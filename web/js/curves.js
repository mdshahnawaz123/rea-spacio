import { pathFootprint } from './building-path.js';
// Editable quadratic footprint edges. Positive bow bends outward from a CCW outline.
// Stored controls are authoritative; downstream geometry uses a deterministic polyline.
import * as P from './poly.js';
import { transformCorePlan } from './core-plan.js';

export function edgePath(a,b,bow=0) {
  const dx=b[0]-a[0],dy=b[1]-a[1],chord=Math.hypot(dx,dy);
  if(chord<.1) throw new Error('Keep footprint corners at least 0.1 m apart.');
  const normal=[dy/chord,-dx/chord],steps=Math.abs(bow)<.0001?1:Math.min(256,Math.max(8,Math.ceil(chord),Math.ceil(Math.sqrt(Math.abs(bow)/.01))));
  const segments=steps===1?1:Math.ceil(steps/2)*2;
  const pts=[],dist=[0];
  for(let i=0;i<=segments;i++) {
    const t=i/segments,w=4*bow*t*(1-t);
    pts.push([a[0]+dx*t+normal[0]*w,a[1]+dy*t+normal[1]*w]);
    if(i) dist.push(dist[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));
  }
  const length=dist.at(-1);
  const at=s=>{
    s=Math.max(0,Math.min(length,s));let i=1;while(i<dist.length-1&&dist[i]<s)i++;
    const t=(i-1+(s-dist[i-1])/(dist[i]-dist[i-1]))/segments;
    const vx=dx+normal[0]*4*bow*(1-2*t),vy=dy+normal[1]*4*bow*(1-2*t),vl=Math.hypot(vx,vy),w=4*bow*t*(1-t);
    return {p:[a[0]+dx*t+normal[0]*w,a[1]+dy*t+normal[1]*w],n:[vy/vl,-vx/vl],angle:Math.atan2(vy,vx)};
  };
  return {a,b,bow,chord,normal,pts,dist,length,at};
}

export function editableOutline(m) {
  if(m.shapes.length!==1 || m.shapes[0].holes?.length) return null;
  if(m.outline) return structuredClone(m.outline);
  if(m.shapes[0].outer.length>64) return null;
  const points=P.ccw(m.shapes[0].outer).map(p=>p.slice());
  return {points,bows:points.map(()=>0)};
}

export function setOutline(m,outline) {
  const {points,bows}=outline;
  if(!Array.isArray(points)||points.length<3||points.length>64||!Array.isArray(bows)||bows.length!==points.length||points.some(p=>p.length!==2||!p.every(Number.isFinite))) throw new Error('Use 3–64 valid footprint corners.');
  const paths=points.map((a,i)=>{
    const path=edgePath(a,points[(i+1)%points.length],bows[i]);
    if(!Number.isFinite(bows[i])||Math.abs(bows[i])>path.chord*.75) throw new Error('Curve bow must be within 75% of its edge chord.');
    return path;
  });
  const ring=paths.flatMap(p=>p.pts.slice(0,-1));
  let simple=true;
  for(let i=0;i<ring.length&&simple;i++) for(let j=i+2;j<ring.length;j++){
    if(i===0&&j===ring.length-1)continue;
    const a=ring[i],b=ring[(i+1)%ring.length],c=ring[j],d=ring[(j+1)%ring.length];
    if(P.segIntersect(a,b,c,d)||Math.min(P.segDist(a,c,d),P.segDist(b,c,d),P.segDist(c,a,b),P.segDist(d,a,b))<.0001){simple=false;break;}
  }
  if(P.area2(ring)<8 || !simple) throw new Error('The curved footprint would cross itself or be smaller than 4 m².');
  if(m.shapes.length!==1||m.shapes[0].holes?.length) throw new Error('Curve editing currently needs one footprint without courtyards.');
  if(bows.some(b=>Math.abs(b)>.0001)&&m.details&&m.details.roof!=='flat') throw new Error('Choose a flat roof before curving the footprint.');
  delete m.pathDefinition;
  delete m.footprintPreset;
  m.outline=structuredClone(outline);m.shapes=[{outer:ring,holes:[]}];
  return m;
}

export function facadePaths(m) {
  if(m.outline) return m.outline.points.map((a,i)=>({...edgePath(a,m.outline.points[(i+1)%m.outline.points.length],m.outline.bows[i]),courtyard:false}));
  return m.shapes.flatMap(s=>[P.ccw(s.outer),...(s.holes||[]).map(P.cw)].flatMap((r,ri)=>r.flatMap((a,i)=>Math.hypot(a[0]-r[(i+1)%r.length][0],a[1]-r[(i+1)%r.length][1])<.1?[]:[{...edgePath(a,r[(i+1)%r.length]),courtyard:ri>0}])));
}

export function transformBuilding(m,fn) {
  if(m.templatePlacement){const at=m.templatePlacement,c=at.center,a=fn(c),b=fn([c[0]+Math.cos(at.angle),c[1]+Math.sin(at.angle)]);at.center=a;at.angle=Math.atan2(b[1]-a[1],b[0]-a[0]);}
  if(m.corePlan)transformCorePlan(m.corePlan,fn);
  if(m.footprintPreset) {
    const spec=m.footprintPreset,c=spec.center||[0,0],angle=spec.angle||0;
    const a=fn(c),b=fn([c[0]+1000*Math.cos(angle),c[1]+1000*Math.sin(angle)]);
    spec.center=a;spec.angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
  }
  m.shapes=P.mapRegion(m.shapes,fn);
  if(m.outline) m.outline.points=m.outline.points.map(fn);
  if(m.pathDefinition){m.pathDefinition.points=m.pathDefinition.points.map(fn);m.shapes=pathFootprint(m.pathDefinition);}
}

export function splitOutlineEdge(outline,i,distance) {
  const next=structuredClone(outline),path=edgePath(next.points[i],next.points[(i+1)%next.points.length],next.bows[i]);
  if(Math.abs(path.bow)>.0001) throw new Error('Straighten this edge before adding a corner.');
  const at=distance??path.length/2;
  if(!Number.isFinite(at)||at<.1||at>path.length-.1)throw new Error('Split at least 0.1 m from either end.');
  next.points.splice(i+1,0,path.at(at).p);next.bows.splice(i+1,0,0);return next;
}

export function extrudeOutlineSegment(outline,i,start,end,depth) {
  const next=structuredClone(outline),path=edgePath(next.points[i],next.points[(i+1)%next.points.length],next.bows[i]);
  if(Math.abs(path.bow)>.0001)throw new Error('Choose a straight edge for a building extension or recess.');
  if(![start,end,depth].every(Number.isFinite)||start<.1||end>path.length-.1||end-start<.1||Math.abs(depth)<.1)throw new Error('Keep the segment and its ends at least 0.1 m apart, with depth at least 0.1 m.');
  const a=path.at(start).p,b=path.at(end).p,offset=p=>[p[0]+path.normal[0]*depth,p[1]+path.normal[1]*depth];
  next.points.splice(i+1,0,a,offset(a),offset(b),b);next.bows.splice(i+1,0,0,0,0,0);
  return next;
}
