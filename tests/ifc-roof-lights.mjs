import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
globalThis.self=globalThis;vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js',import.meta.url),'utf8'));
const {newProject}=await import('../web/js/model.js');const {createBuilding}=await import('../web/js/building.js');
const {DETAIL_DEFAULTS,buildingParts}=await import('../web/js/parametric.js');const {computeDesign}=await import('../web/js/metrics.js');
const {transformBuilding}=await import('../web/js/curves.js');const {toIFC}=await import('../web/js/exports.js');
const {ifcFacadeSummary}=await import('../web/js/ifc-facades.js');
const {inspectIFC}=await import('../web/js/ifc-validate.js');const {roofLightOpening}=await import('../web/js/ifc-roof-lights.js');
const p=newProject('Semantic roof skylights'),m=createBuilding([[10,10],[40,10],[40,30],[10,30]],{use:'residential',floors:3,ftf:3.2,details:{...DETAIL_DEFAULTS,roof:'gable',roof_lights:true}});m.base=5.5;
const ids=s=>[...s.matchAll(/#(\d+)/g)].map(m=>Number(m[1]));
const dot=(a,b)=>a.reduce((t,v,i)=>t+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function verify(){
 assert.equal(ifcFacadeSummary(computeDesign(p,{masses:[m]})).roofWindows,buildingParts(m).roofLights.length);
 const parts=buildingParts(m),text=toIFC(p,computeDesign(p,{masses:[m]})),report=inspectIFC(text);assert.equal(report.valid,true,report.errors.join('\n'));
 const rows=[...report.records.values()],windows=rows.filter(r=>r.type==='IFCWINDOW'&&r.args[10]==='.SKYLIGHT.');assert.equal(windows.length,parts.roofLights.length);assert.ok(windows.length>0);
 for(const [i,w]of windows.entries()){
  const light=parts.roofLights[i];assert.ok(Math.abs(Number(w.args[8])-light.length)<1e-5);assert.ok(Math.abs(Number(w.args[9])-light.width)<1e-5);
  const fill=rows.find(r=>r.type==='IFCRELFILLSELEMENT'&&r.args[5]===`#${w.id}`),op=report.records.get(ids(fill.args[4])[0]);
  const rel=rows.find(r=>r.type==='IFCRELVOIDSELEMENT'&&r.args[5]===`#${op.id}`),host=report.records.get(ids(rel.args[4])[0]);assert.equal(host.type,'IFCROOF');
  const shape=report.records.get(ids(op.args[6])[0]),rep=report.records.get(ids(shape.args[2])[0]),mesh=report.records.get(ids(rep.args[3])[0]);assert.equal(mesh.type,'IFCPOLYGONALFACESET');assert.equal(mesh.args[1],'.T.');
  const faces=roofLightOpening(light),volume=faces.reduce((sum,face)=>sum+face.slice(1,-1).reduce((v,b,j)=>v+dot(face[0],cross(b,face[j+2]))/6,0),0);
  assert.ok(Math.abs(Math.abs(volume)-light.width*light.length*.3)<1e-6);
 }
 const roof=rows.find(r=>r.type==='IFCROOF'),shape=report.records.get(ids(roof.args[6])[0]),rep=report.records.get(ids(shape.args[2])[0]),mesh=report.records.get(ids(rep.args[3])[0]);assert.equal(ids(mesh.args[2]).length,parts.roof.length,'glazing is not duplicated in the host roof');
 assert.equal(inspectIFC(text.replace(/(IFCRELVOIDSELEMENT\([^;]+,)(#\d+),(#\d+)\);/,(_,a,b,c)=>a+'#1,'+c+');')).valid,false);
 return text;
}
const fixture=verify();transformBuilding(m,q=>[-q[1]+100,q[0]-10]);verify();m.details.roof='shed';verify();
m.details.roof_lights=false;assert.equal([...inspectIFC(toIFC(p,computeDesign(p,{masses:[m]}))).records.values()].filter(r=>r.type==='IFCWINDOW'&&r.args[10]==='.SKYLIGHT.').length,0);
if(process.argv.includes('--write-fixture'))fs.writeFileSync(new URL('../docs/ifc-verification/semantic-roof-lights.ifc',import.meta.url),fixture);
console.log('Semantic skylights: counts, dimensions, roof host/void/fill, closed opening volume, no duplicated glazing, rotation, shed roofs and disabled fallback passed.');
