// A constant-width, open building path in the horizontal plan plane.
import * as P from './poly.js';

export function pathFootprint({points,width,alignment='center',offset=0}) {
  if(!Number.isFinite(width)||width<2||width>100)throw new Error('Path width must be 2–100 m.');
  if(!['center','left','right'].includes(alignment))throw new Error('Choose centre, left or right alignment.');
  const shift = Number.isFinite(Number(offset)) ? Number(offset) : 0;
  if(Math.abs(shift)>200)throw new Error('Path offset must be within ±200 m.');
  if(!Array.isArray(points)||points.length<2||points.length>64||points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))throw new Error('A building path needs 2–64 valid points.');
  const segments=points.slice(1).map((b,i)=>{
    const a=points[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(length<1)throw new Error('Keep path points at least 1 m apart.');
    return {u:[(b[0]-a[0])/length,(b[1]-a[1])/length]};
  });
  const cross=(a,b)=>a[0]*b[1]-a[1]*b[0],offsetPt=(p,u,d)=>[p[0]-u[1]*d,p[1]+u[0]*d];
  const chain=distance=>points.map((p,i)=>{
    if(i===0)return offsetPt(p,segments[0].u,distance);
    if(i===points.length-1)return offsetPt(p,segments.at(-1).u,distance);
    const a=segments[i-1].u,b=segments[i].u,det=cross(a,b),dot=a[0]*b[0]+a[1]*b[1];
    if(dot<-.98)throw new Error('This path turns back on itself. Move or remove a point.');
    if(Math.abs(det)<1e-8)return offsetPt(p,a,distance);
    const q=offsetPt(p,a,distance),r=offsetPt(p,b,distance),t=cross([r[0]-q[0],r[1]-q[1]],b)/det;
    const out=[q[0]+a[0]*t,q[1]+a[1]*t];
    if(Math.hypot(out[0]-p[0],out[1]-p[1])>(width+Math.abs(shift))*4)throw new Error('This corner is too sharp for the path width and offset.');
    return out;
  });
  const left=chain((alignment==='right'?0:alignment==='left'?width:width/2)+shift);
  const right=chain((alignment==='left'?0:alignment==='right'?-width:-width/2)+shift);
  const ring=P.ccw([...left,...right.reverse()]);
  for(let i=0;i<ring.length;i++)for(let j=i+2;j<ring.length;j++) {
    if(i===0&&j===ring.length-1)continue;
    const a=ring[i],b=ring[(i+1)%ring.length],c=ring[j],d=ring[(j+1)%ring.length];
    if(P.segIntersect(a,b,c,d)||Math.min(P.segDist(a,c,d),P.segDist(b,c,d),P.segDist(c,a,b),P.segDist(d,a,b))<.0001)throw new Error('The path footprint overlaps or touches itself. Use wider turns or a smaller width.');
  }
  if(P.ringArea(ring)<4)throw new Error('The path footprint must cover at least 4 m².');
  return [{outer:ring,holes:[]}];
}

export function applyBuildingPath(m,definition) {
  const shapes=pathFootprint(definition);
  if(m.details&&m.details.roof!=='flat')throw new Error('Choose a flat roof before using a building path.');
  m.shapes=shapes;m.pathDefinition=structuredClone(definition);delete m.outline;delete m.footprintPreset;
  return m;
}

export function parsePathPoints(text) {
  return String(text).trim().split(/\r?\n/).map(line=>{
    const values=line.trim().split(/[ ,;]+/);if(values.length!==2||values.some(v=>v===''||!Number.isFinite(Number(v))))throw new Error('Enter one X, Y coordinate pair per line.');
    return values.map(Number);
  });
}
