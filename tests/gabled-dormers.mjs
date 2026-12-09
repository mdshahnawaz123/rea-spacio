import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self=globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js',import.meta.url),'utf8'));
const P=await import('../web/js/poly.js');
const {newProject}=await import('../web/js/model.js');
const {createBuilding}=await import('../web/js/building.js');
const {DETAIL_DEFAULTS,buildingParts,roofElevation,roofRise,bodyHeight}=await import('../web/js/parametric.js');
const {transformBuilding}=await import('../web/js/curves.js');
const {computeDesign}=await import('../web/js/metrics.js');
const {toIFC}=await import('../web/js/exports.js');
const {assertIFC}=await import('../web/js/ifc-validate.js');
const {exportBuildingGeometry}=await import('../web/js/building-view.js');
const p=newProject('Gabled dormers'),m=createBuilding([[10,10],[40,10],[40,30],[10,30]],{use:'residential',floors:3,ftf:3.2,details:{...DETAIL_DEFAULTS,roof:'gable',roof_lights:true,roof_aperture_style:'gable_dormer'}});
const close=(a,b)=>assert.ok(Math.abs(a-b)<.001,`${a} != ${b}`);
function verify(m){
 const parts=buildingParts(m);assert.ok(parts.roofLights.length);
 for(const light of parts.roofLights){
  assert.equal(light.kind,'gable_dormer');assert.equal(light.cap.length,10);assert.equal(light.walls.length,12);
  close(light.rise,(m.details.roof_light_width+2*m.details.dormer_sides)/2*Math.tan(m.details.dormer_pitch*Math.PI/180));
  assert.ok(light.topZ<m.base+bodyHeight(m)+roofRise(m));
  for(const index of [0,5])for(const q of light.cap[index].slice(1,3))close(q[2],roofElevation(m,q));
 }
 const off=structuredClone(m);off.details.roof_lights=false;
 const area=parts=>parts.roof.reduce((t,f)=>t+P.ringArea(f.map(q=>q.slice(0,2))),0);
 const expected=parts.roofLights.reduce((t,l)=>t+(l.width+2*m.details.dormer_sides)*(l.depth-l.rise/2/Math.tan(m.details.roof_angle*Math.PI/180)),0);
 close(area(buildingParts(off))-area(parts),expected);
 const D=computeDesign(p,{masses:[m]}),text=toIFC(p,D);assertIFC(text);assert.ok(text.includes('gable_dormer'));assert.ok(text.includes('DormerPitch'));
 for(const g of exportBuildingGeometry(m,null)){assert.ok([...g.attributes.position.array].every(Number.isFinite));g.dispose();}
 return text;
}
const first=verify(m);m.details.dormer_pitch=45;verify(m);transformBuilding(m,q=>[-q[1]+70,q[0]+5],Math.PI/2);verify(m);m.details.roof='shed';verify(m);
if(process.argv.includes('--write-fixture'))fs.writeFileSync(new URL('../docs/ifc-verification/gabled-dormers.ifc',import.meta.url),first);
console.log('Gabled dormers: pitched caps, valley-aligned roof cuts, rear intersections, slope changes, rotation, shed support and IFC/mesh output passed.');
