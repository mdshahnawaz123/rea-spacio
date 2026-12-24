import { buildingStairs } from './stair-layout.js';
import { roofShape } from './roof-shapes.js';
import { facadePaths } from './curves.js';
import { roofSpace } from './roof-space.js';
import * as THREE from 'three';
import * as P from './poly.js';
import { detailsOf, floorAppearance, roofAccessRegion, buildingParts, floorBase, storeyHeight, innerRegion, bodyHeight } from './parametric.js';
import { hasFacadeStudy } from './facade-study.js';
import { hasFacadeSystem } from './facade-system.js';
import { mergedInstances } from './scene-kit.js';
import { facadeMeshes, facadeTones } from './facade-view.js';

const shapeOf = (s) => {
  const shape=new THREE.Shape(s.outer.map(p=>new THREE.Vector2(...p)));
  for(const h of s.holes||[]) shape.holes.push(new THREE.Path(h.map(p=>new THREE.Vector2(...p))));
  return shape;
};
// A building with a facade system: the shell comes from facade-view.js, the floors, cores and roof stay as here. inside: also
// the inner walls (only seen in a cut or an export); facade: options for the shell.
export function detailedBuilding(m,layout,clip=null,selected=false,{inside=true,facade=null}={}) {
  const system=hasFacadeSystem(m);
  const group=new THREE.Group(),d=detailsOf(m),parts=buildingParts(m);
  const material=(color)=>new THREE.MeshStandardMaterial({color,roughness:.8,side:THREE.DoubleSide,clippingPlanes:clip,
    emissive:selected ? 0x142032 : 0,emissiveIntensity:.25});
  const wallMat=material(system?facadeTones(m).wall:d.color),slabMat=material('#dadbd7'),glassMat=material('#526e83'),railMat=material('#aeb8bd'),roofMat=material(m.roof?.color||d.roof_color);
  glassMat.opacity=d.window_opacity;glassMat.transparent=d.window_opacity<1;glassMat.depthWrite=d.window_opacity===1;
  const solid=(s,z,h,mat)=>{
    const geometry=new THREE.ExtrudeGeometry(shapeOf(s),{depth:h,bevelEnabled:false});geometry.rotateX(-Math.PI/2);geometry.translate(0,z,0);
    group.add(new THREE.Mesh(geometry,mat));
  };
  const stairs=Array.isArray(layout)?buildingStairs(m,layout).filter(s=>s.valid):[];
  const stairMat=material('#b5bec4');
  const paths=m.outline||m.doorPlan||hasFacadeStudy(m)?facadePaths(m):null;
  if(system)group.add(...facadeMeshes(m,{clip,selected,...facade}));
  for(let k=0;k<m.floors&&(inside||!system);k++) {
    const base=floorBase(m,k),fh=storeyHeight(m,k),floorWallMat=material(floorAppearance(m,k).color);
    const L=Array.isArray(layout)?layout[k]?.layout:layout;
    const arriving=stairs.filter(s=>s.toFloor===k),departing=stairs.filter(s=>s.floor===k);
    const openings=P.unionAll(arriving.map(s=>s.opening));
    for(const s of (openings.length?P.difference(m.shapes,openings):m.shapes))solid(s,base,d.slab,slabMat);
    if(!system)for(const s of m.shapes) {
      if(!paths) for(const ring of [P.ccw(s.outer),...(s.holes||[]).map(P.cw)]) for(let i=0;i<ring.length;i++) {
        const a=ring[i],b=ring[(i+1)%ring.length],length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(length<.01)continue;
        const ux=(b[0]-a[0])/length,uy=(b[1]-a[1])/length;
        const wall=new THREE.Shape([[0,0],[length,0],[length,fh],[0,fh]].map(p=>new THREE.Vector2(...p)));
        const count=Math.min(200,Math.max(0,Math.floor(length/Math.max(d.window_spacing,d.window_w+.5)))),wh=Math.min(d.window_h,fh-d.slab-d.sill-.15);
        if(d.windows && wh>.2)for(let j=0;j<count;j++) {
          const t=length*(j+.5)/count,w=Math.min(d.window_w,length/count-.2),z=d.slab+d.sill;
          wall.holes.push(new THREE.Path([[t-w/2,z],[t-w/2,z+wh],[t+w/2,z+wh],[t+w/2,z]].map(p=>new THREE.Vector2(...p))));
        }
        const geo=new THREE.ExtrudeGeometry(wall,{depth:d.wall,bevelEnabled:false});
        const matrix=new THREE.Matrix4().makeBasis(new THREE.Vector3(ux,0,-uy),new THREE.Vector3(0,1,0),new THREE.Vector3(uy,0,ux));
        matrix.setPosition(a[0]-uy*d.wall,base,-a[1]-ux*d.wall);geo.applyMatrix4(matrix);
        group.add(new THREE.Mesh(geo,floorWallMat));
      }
    }
    if(paths&&!system) for(const [facade,path] of paths.entries()) {
      const apertures=[...parts.windows,...parts.doors].filter(b=>b.floor===k&&b.facade===facade).map(b=>[b.distance-b.w/2,b.distance+b.w/2,b.z-b.h/2-base,b.z+b.h/2-base]);
      group.add(new THREE.Mesh(curvedWallGeometry(path,base,fh,d,apertures),floorWallMat));
    }
    // The layout is shared with the floor-plan and quantity pipeline.
    if(L) {
      const stairRegion=P.unionAll([...arriving,...departing].map(s=>s.region));
      for(const core of (stairRegion.length?P.difference(L.cores,stairRegion):L.cores)) solid(core,base+d.slab,fh-d.slab,material('#9dabb6'));
      if(d.spaces && d.interior_wall>0 && L.units.length) {
        const occupied=P.union([...L.units.flatMap(u=>u.shape),...L.cores,...L.corridor]);
        const walls=m.corePlan||L.access?.automatic?P.intersect(innerRegion(m),P.difference(P.unionAll(L.units.map(u=>P.offset(u.shape,d.interior_wall/2))),occupied)):P.difference(innerRegion(m),occupied);
        for(const wall of walls) solid(wall,base+d.slab,fh-d.slab,slabMat);
      }
    }
  }
  if(inside||!system)for(const stair of stairs)for(const piece of stair.solids)for(const shape of piece.region)solid(shape,piece.z,piece.height,stairMat);
  if(d.roof==='flat' || !parts.roof.length) for(const s of P.difference(m.shapes,roofAccessRegion(m,layout))) solid(s,m.base+bodyHeight(m)-d.slab,d.slab,roofMat);
  const candidate=roofSpace(m,(Array.isArray(layout)?layout.at(-1)?.layout:layout)?.cores||[]);
  if(candidate?.valid)for(const s of candidate.region)solid(s,candidate.base-.04,.04,material('#9cc7d8'));
  if(candidate?.layout?.valid)for(const s of candidate.layout.walls)solid(s,candidate.base,Math.min(2.4,candidate.minimum),slabMat);
  const addBoxes=(boxes,mat)=>{
    if(!boxes.length)return;
    const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),mat,boxes.length),matrix=new THREE.Matrix4(),q=new THREE.Quaternion(),axis=new THREE.Vector3(0,1,0);
    boxes.forEach((b,i)=>{q.setFromAxisAngle(axis,b.angle);matrix.compose(new THREE.Vector3(b.x,b.z,-b.y),q,new THREE.Vector3(b.w,b.h,b.d));mesh.setMatrixAt(i,matrix);});
    mesh.instanceMatrix.needsUpdate=true;group.add(mesh);
  };
  if(!system){addBoxes(parts.doors,material('#8b7057'));addBoxes(parts.frames,material(d.window_frame_color));addBoxes(parts.windows,glassMat);addBoxes(parts.balconies,slabMat);addBoxes(parts.rails,railMat);addBoxes(parts.fins||[],material('#64748b'));for(const color of new Set(parts.cornices.map(b=>b.color||d.color)))addBoxes(parts.cornices.filter(b=>(b.color||d.color)===color),material(color));}
  const addFaces=(faces,mat)=>{
    if(!faces.length)return;
    const vertices=[];
    for(const face of faces)for(let i=1;i<face.length-1;i++)for(const p of [face[0],face[i],face[i+1]])vertices.push(p[0],p[2],-p[1]);
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.computeVertexNormals();group.add(new THREE.Mesh(geo,mat));
  };
  const shaped=roofShape(m);                              // the end walls under a gable or one slope are wall, not roof covering
  const isWall=(_,i)=>!!shaped?.faces[i]?.wall, ends=parts.roof.filter(isWall);
  if(ends.length)addFaces(ends,material(m.facade?.spec?.wall||d.color));
  addFaces(parts.roof.filter((f,i)=>!isWall(f,i)),roofMat);addFaces(parts.roofLights.map(l=>l.glass),glassMat);addFaces(parts.roofLights.flatMap(l=>l.frames),material(d.window_frame_color));
  addFaces(parts.roofLights.flatMap(l=>l.walls),wallMat);addFaces(parts.roofLights.flatMap(l=>l.cap),roofMat);
  group.traverse(o=>{if(o.isMesh){o.userData.mass=m.id;if(!o.userData.facade)o.castShadow=o.receiveShadow=true;}});
  return group;
}

export function exportBuildingGeometry(m,layout) {
  const group=detailedBuilding(m,layout,null,false,{facade:{exported:true}}),out=[];group.updateMatrixWorld(true);
  group.traverse(o=>{
    if(!o.isMesh)return;
    if(o.isInstancedMesh&&o.userData.facade)out.push(mergedInstances(o));
    else if(o.isInstancedMesh)for(let i=0;i<o.count;i++){const matrix=new THREE.Matrix4();o.getMatrixAt(i,matrix);matrix.premultiply(o.matrixWorld);out.push(o.geometry.clone().applyMatrix4(matrix));}
    else out.push(o.geometry.clone().applyMatrix4(o.matrixWorld));
  });
  group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});return out;
}

// Split the developed facade at curve samples and aperture jambs, then bend each wall strip.
// Windows are spaced along the whole control edge, independent of tessellation density.
export function curvedWallGeometry(path,base,fh,d,apertures=null) {
  const length=path.length,count=Math.min(200,Math.max(0,Math.floor(length/Math.max(d.window_spacing,d.window_w+.5)))),wh=Math.min(d.window_h,fh-d.slab-d.sill-.15);
  const openings=apertures||[];
  if(!apertures&&d.windows&&wh>.2)for(let j=0;j<count;j++){const t=length*(j+.5)/count,w=Math.min(d.window_w,length/count-.2);openings.push([t-w/2,t+w/2,d.slab+d.sill,d.slab+d.sill+wh]);}
  const cuts=[...new Set([...path.dist,...openings.flatMap(o=>o.slice(0,2))])].sort((a,b)=>a-b),vertices=[];
  const box=(s0,s1,z0,z1)=>{
    if(z1-z0<.0001)return;
    const a=path.at(s0),b=path.at(s1),point=(q,z,inside)=>[q.p[0]-q.n[0]*inside,base+z,-q.p[1]+q.n[1]*inside];
    const v=[point(a,z0,0),point(b,z0,0),point(b,z1,0),point(a,z1,0),point(a,z0,d.wall),point(b,z0,d.wall),point(b,z1,d.wall),point(a,z1,d.wall)];
    for(const face of [[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[3,2,6,7],[4,5,1,0]]) for(const i of [0,1,2,0,2,3])vertices.push(...v[face[i]]);
  };
  for(let i=0;i<cuts.length-1;i++) {
    const a=cuts[i],b=cuts[i+1],mid=(a+b)/2;
    let z=0;
    for(const opening of openings.filter(([l,r])=>mid>l&&mid<r).sort((a,b)=>a[2]-b[2])){box(a,b,z,opening[2]);z=Math.max(z,opening[3]);}
    box(a,b,z,fh);
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.computeVertexNormals();return geo;
}
