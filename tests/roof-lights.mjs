import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as THREE from 'three';
globalThis.self=globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js',import.meta.url),'utf8'));
const P=await import('../web/js/poly.js');
const {newProject}=await import('../web/js/model.js');
const {createBuilding}=await import('../web/js/building.js');
const {DETAIL_DEFAULTS,detailsOf,buildingParts,bodyHeight,validateDetails}=await import('../web/js/parametric.js');
const {transformBuilding}=await import('../web/js/curves.js');
const {computeDesign}=await import('../web/js/metrics.js');
const {detailedBuilding,exportBuildingGeometry}=await import('../web/js/building-view.js');
const {toIFC}=await import('../web/js/exports.js');
const {assertIFC}=await import('../web/js/ifc-validate.js');
const {buildSheets,sheetSVG}=await import('../web/js/drawings.js');
const p=newProject('Roof lights'),m=createBuilding([[10,10],[40,10],[40,30],[10,30]],{use:'residential',floors:3,ftf:3.2,details:{...DETAIL_DEFAULTS,roof:'gable',roof_lights:true,balconies:false,cornices:false}});
const close=(a,b)=>assert.ok(Math.abs(a-b)<.001,`${a} != ${b}`);
for(const key of ['roof_light_width','roof_light_length','roof_light_spacing'])assert.throws(()=>validateDetails({...DETAIL_DEFAULTS,[key]:-1}));
function verify(m){
 const parts=buildingParts(m);assert.ok(parts.roofLights.length);const group=detailedBuilding(m,null);group.updateMatrixWorld(true);
 for(const light of parts.roofLights){
  assert.equal(light.frames.length,4);const points=light.glass,c=points.reduce((a,p)=>a.map((v,i)=>v+p[i]/4),[0,0,0]);
  const area=new THREE.Vector3(...points[1]).sub(new THREE.Vector3(...points[0])).cross(new THREE.Vector3(...points[3]).sub(new THREE.Vector3(...points[0]))).length();close(area,light.width*light.length);
  const ray=new THREE.Raycaster(new THREE.Vector3(c[0],c[2]+5,-c[1]),new THREE.Vector3(0,-1,0));
  const hit=ray.intersectObjects(group.children,true)[0];assert.equal(hit.object.material.color.getHexString(),'526e83','roof surface is cut behind glazing');
  assert.ok(c[2]>m.base+bodyHeight(m));
 }
 const D=computeDesign(p,{masses:[m]}),text=toIFC(p,D);assertIFC(text);assert.ok(text.includes('REA_ConceptRoofLights'));assert.ok(buildSheets(p,D).map(sheetSVG).join('').length>1000);
 for(const g of exportBuildingGeometry(m,null)){assert.ok([...g.attributes.position.array].every(Number.isFinite));g.dispose();}
 return {D,text,parts};
}
const first=verify(m);const off=structuredClone(m);off.details.roof_lights=false;assert.equal(buildingParts(off).roofLights.length,0);const D0=computeDesign(p,{masses:[off]});close(D0.gfa,first.D.gfa);close(D0.gia,first.D.gia);close(D0.nia,first.D.nia);
const roofPlanArea=parts=>parts.roof.filter(f=>P.ringArea(f.map(p=>p.slice(0,2)))>.001).reduce((a,f)=>a+P.ringArea(f.map(p=>p.slice(0,2))),0);
close(roofPlanArea(buildingParts(off))-roofPlanArea(first.parts),first.parts.roofLights.length*1.2*1.6*Math.cos(25*Math.PI/180));
transformBuilding(m,q=>[-q[1]+70,q[0]+5],Math.PI/2);verify(m);m.details.roof='shed';verify(m);
const tiny=createBuilding([[0,0],[4,0],[4,4],[0,4]],{use:'residential',floors:1,ftf:3,details:{...DETAIL_DEFAULTS,roof:'gable',roof_lights:true,roof_light_length:4}});assert.equal(buildingParts(tiny).roofLights.length,0);
m.details.roof='flat';assert.equal(buildingParts(m).roofLights.length,0);const legacy=structuredClone(off);delete legacy.details.roof_lights;assert.equal(buildingParts(legacy).roofLights.length,0);
if(process.argv.includes('--write-fixture'))fs.writeFileSync(new URL('../docs/ifc-verification/roof-lights.ifc',import.meta.url),first.text);
console.log('Roof lights: actual roof cuts, slope area/dimensions, raycast glazing, frames, rotated gable/shed, inactive/legacy cases, unchanged quantities, drawings and IFC/mesh export passed.');
