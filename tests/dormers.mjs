import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as THREE from 'three';
globalThis.self=globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js',import.meta.url),'utf8'));
const P=await import('../web/js/poly.js');
const {newProject}=await import('../web/js/model.js');
const {createBuilding}=await import('../web/js/building.js');
const {DETAIL_DEFAULTS,buildingParts,bodyHeight,roofRise,roofElevation,validateDetails}=await import('../web/js/parametric.js');
const {transformBuilding}=await import('../web/js/curves.js');
const {computeDesign}=await import('../web/js/metrics.js');
const {detailedBuilding,exportBuildingGeometry}=await import('../web/js/building-view.js');
const {toIFC}=await import('../web/js/exports.js');
const {assertIFC}=await import('../web/js/ifc-validate.js');
const {buildSheets,sheetSVG}=await import('../web/js/drawings.js');
const p=newProject('Dormers'),m=createBuilding([[10,10],[40,10],[40,30],[10,30]],{use:'residential',floors:3,ftf:3.2,details:{...DETAIL_DEFAULTS,roof:'gable',roof_lights:true,roof_aperture_style:'dormer',balconies:false,cornices:false}});
const close=(a,b)=>assert.ok(Math.abs(a-b)<.001,`${a} != ${b}`);
for(const key of ['dormer_height','dormer_sides','dormer_top'])assert.throws(()=>validateDetails({...DETAIL_DEFAULTS,[key]:-1}));
assert.throws(()=>validateDetails({...DETAIL_DEFAULTS,roof_aperture_style:'bad'}));
function verify(m){
 const parts=buildingParts(m),d=m.details;assert.ok(parts.roofLights.length);const group=detailedBuilding(m,null);group.updateMatrixWorld(true);
 for(const light of parts.roofLights){
  assert.equal(light.kind,'dormer');assert.equal(light.walls.length,11);assert.equal(light.cap.length,6);
  const c=light.glass.reduce((a,p)=>a.map((v,i)=>v+p[i]/4),[0,0,0]),axis=new THREE.Vector3(...light.glass[1]).sub(new THREE.Vector3(...light.glass[0]));
  close(axis.length(),d.roof_light_width);close(light.glass[2][2]-light.glass[1][2],d.dormer_height);
  close(new THREE.Vector3(...light.cap[0][3]).distanceTo(new THREE.Vector3(...light.cap[0][0])),d.dormer_top);
  close(Math.min(...light.walls[1].map(q=>new THREE.Vector3(...q).distanceTo(new THREE.Vector3(...light.walls[0][0])))),d.dormer_sides);
  for(const q of [light.cap[0][1],light.cap[0][2]])close(q[2],roofElevation(m,q.slice(0,2)));
  assert.ok(light.topZ<m.base+bodyHeight(m)+roofRise(m));
  let n=[axis.y,-axis.x];const length=Math.hypot(...n);n=n.map(v=>v/length);
  if(roofElevation(m,[c[0]+n[0],c[1]+n[1]])>roofElevation(m,c.slice(0,2)))n=n.map(v=>-v);
  const ray=new THREE.Raycaster(new THREE.Vector3(c[0]+n[0]*2,c[2],-c[1]-n[1]*2),new THREE.Vector3(-n[0],0,n[1]));
  assert.equal(ray.intersectObjects(group.children,true)[0].object.material.color.getHexString(),'526e83','front ray hits vertical glazing');
 }
 const D=computeDesign(p,{masses:[m]}),text=toIFC(p,D);assertIFC(text);assert.ok(text.includes('DormerCheek'));assert.ok(text.includes('DormerTop'));assert.ok(buildSheets(p,D).map(sheetSVG).join('').length>1000);
 for(const g of exportBuildingGeometry(m,null)){assert.ok([...g.attributes.position.array].every(Number.isFinite));g.dispose();}
 return {D,text,parts};
}
const first=verify(m);const depth=first.parts.roofLights[0].depth;m.details.dormer_top=.8;assert.ok(verify(m).parts.roofLights[0].depth>depth);
m.details.dormer_sides=.7;verify(m);transformBuilding(m,q=>[-q[1]+70,q[0]+5],Math.PI/2);verify(m);m.details.roof='shed';verify(m);
const off=structuredClone(m);off.details.roof_lights=false;const D0=computeDesign(p,{masses:[off]});close(D0.gfa,first.D.gfa);close(D0.gia,first.D.gia);close(D0.nia,first.D.nia);
const shallow=structuredClone(m);shallow.details.roof_angle=5;assert.equal(buildingParts(shallow).roofLights.length,0);
const flush=structuredClone(m);delete flush.details.roof_aperture_style;assert.ok(buildingParts(flush).roofLights.every(l=>l.kind==='flush'&&l.walls.length===0));
if(process.argv.includes('--write-fixture'))fs.writeFileSync(new URL('../docs/ifc-verification/dormers.ifc',import.meta.url),first.text);
console.log('Dormers: vertical glazing rays, solid cheek/cap thicknesses, exact uphill roof intersections, fit limits, gable/shed rotation, unchanged areas, flush fallback and drawings/IFC/mesh export passed.');
