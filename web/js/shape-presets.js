import * as P from './poly.js';

export const SHAPE_PRESETS = [
  ['rectangle','Rectangle'],['l','L shape'],['u','U shape'],['t','T shape'],
  ['h','H shape'],['cross','Cross'],['courtyard','Courtyard'],
];

export function presetFootprint(spec) {
  const {kind,width:w,depth:d,wing:t,center:c=[0,0],angle=0}=spec;
  if(!SHAPE_PRESETS.some(([k])=>k===kind))throw new Error('Choose a supported building shape.');
  if(![w,d].every(v=>Number.isFinite(v)&&v>=4&&v<=1000)||!Array.isArray(c)||c.length!==2||!c.every(Number.isFinite)||!Number.isFinite(angle))throw new Error('Shape width and depth must be 4–1000 m.');
  if(kind!=='rectangle'&&(!Number.isFinite(t)||t<2||2*t+2>Math.min(w,d)))throw new Error('Wing thickness must be at least 2 m and leave a minimum 2 m opening between opposite wings.');
  const x=-w/2,y=-d/2,rect=(a,b,z,v)=>P.rect(a,b,z,v);
  let shapes;
  if(kind==='rectangle')shapes=rect(x,y,-x,-y);
  else if(kind==='courtyard')shapes=[{outer:rect(x,y,-x,-y)[0].outer,holes:[P.cw(rect(x+t,y+t,-x-t,-y-t)[0].outer)]}];
  else {
    let pieces;
    if(kind==='l')pieces=[rect(x,y,-x,y+t),rect(x,y,x+t,-y)];
    if(kind==='u')pieces=[rect(x,y,-x,y+t),rect(x,y,x+t,-y),rect(-x-t,y,-x,-y)];
    if(kind==='t')pieces=[rect(x,-y-t,-x,-y),rect(-t/2,y,t/2,-y)];
    if(kind==='h')pieces=[rect(x,y,x+t,-y),rect(-x-t,y,-x,-y),rect(x,-t/2,-x,t/2)];
    if(kind==='cross')pieces=[rect(x,-t/2,-x,t/2),rect(-t/2,y,t/2,-y)];
    shapes=P.unionAll(pieces);
  }
  return P.mapRegion(shapes,p=>P.rot([p[0]+c[0],p[1]+c[1]],c,angle));
}

export function applyShapePreset(m,spec) {
  const shapes=presetFootprint(spec);
  if(spec.kind!=='rectangle'&&m.details&&m.details.roof!=='flat')throw new Error('Choose a flat roof before applying a nonrectangular shape.');
  m.shapes=shapes;m.footprintPreset=structuredClone(spec);delete m.outline;delete m.pathDefinition;
  return m;
}

// Small plan silhouettes share the same geometry definitions as the actual models.
export function shapeIcon(kind) {
  const shapes=presetFootprint({kind,width:40,depth:32,wing:9});
  const path=shapes.flatMap(s=>[s.outer,...s.holes]).map(r=>'M'+r.map(p=>p.join(',')).join('L')+'Z').join('');
  return `<svg viewBox="-23 -19 46 38" width="46" height="38" aria-hidden="true"><path d="${path}" fill="currentColor" fill-rule="evenodd"/></svg>`;
}
