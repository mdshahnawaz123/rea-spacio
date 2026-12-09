import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as THREE from 'three';
globalThis.self=globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js',import.meta.url),'utf8'));
const {newProject}=await import('../web/js/model.js');
const {createBuilding}=await import('../web/js/building.js');
const {DETAIL_DEFAULTS,detailsOf,validateDetails,buildingParts,syncBuildingTypes}=await import('../web/js/parametric.js');
const {facadePaths,setOutline,transformBuilding}=await import('../web/js/curves.js');
const {detailedBuilding,exportBuildingGeometry}=await import('../web/js/building-view.js');
const {ifcFacades}=await import('../web/js/ifc-facades.js');
const {computeDesign,designHash}=await import('../web/js/metrics.js');
const {toIFC}=await import('../web/js/exports.js');
const {assertIFC}=await import('../web/js/ifc-validate.js');
const close=(a,b)=>assert.ok(Math.abs(a-b)<.0001,`${a} != ${b}`);
const p=newProject('Aperture regression'),m=createBuilding([[10,10],[40,10],[40,30],[10,30]],{use:'residential',floors:2,ftf:3.2,details:{...DETAIL_DEFAULTS,balconies:false,cornices:false}});
const keys=['window_opacity','window_depth','window_frame_color'];
for(const key of keys){const d={...DETAIL_DEFAULTS,[key]:key.includes('color')?'bad':-1};assert.throws(()=>validateDetails(d));}
assert.throws(()=>validateDetails({...DETAIL_DEFAULTS,window_depth:1.01}));
assert.throws(()=>validateDetails({...DETAIL_DEFAULTS,window_opacity:NaN}));
function verify(m){
 const parts=buildingParts(m),paths=facadePaths(m),d=detailsOf(m);
 assert.equal(parts.frames.length,parts.windows.length*4);
 for(const w of parts.windows){
  const q=paths[w.facade].at(w.distance),offset=(w.x-q.p[0])*q.n[0]+(w.y-q.p[1])*q.n[1];
  close(offset,-.04-(d.wall-.08)*d.window_depth);
  for(const f of w.frames){assert.ok(f.w>0&&f.h>0);close(f.d,.08);close((f.x-w.x)*q.n[0]+(f.y-w.y)*q.n[1],0);}
 }
 const group=detailedBuilding(m,null),glass=group.children.find(c=>c.isInstancedMesh&&c.material.color.getHexString()==='526e83');group.updateMatrixWorld(true);
 close(glass.material.opacity,d.window_opacity);assert.equal(glass.material.transparent,d.window_opacity<1);
 assert.ok(group.children.some(c=>c.isInstancedMesh&&c.material.color.getHexString()===d.window_frame_color.slice(1)));
 const w=parts.windows[0],q=paths[w.facade].at(w.distance),ray=new THREE.Raycaster(new THREE.Vector3(w.x+q.n[0]*5,w.z+w.h/2-.03,-w.y-q.n[1]*5),new THREE.Vector3(-q.n[0],0,q.n[1]));
 const hit=ray.intersectObjects(group.children,true)[0];assert.equal(hit.object.material.color.getHexString(),d.window_frame_color.slice(1),'frame surface stays in front of glass');
 const D=computeDesign(p,{masses:[m]}),text=toIFC(p,D),report=assertIFC(text);
 assert.equal(report.counts.IFCWINDOW,parts.windows.length);
 for(const f of ifcFacades(m))for(const w of f.windows){assert.equal(w.frames.length,4);for(const frame of w.frames)assert.ok(frame.height>0);}
 const records=report.records,get=token=>records.get(Number(token.match(/#(\d+)/)[1]));
 for(const win of records.values())if(win.type==='IFCWINDOW'){
  const shape=get(win.args[6]),rep=get(shape.args[2]);assert.equal([...rep.args[3].matchAll(/#\d+/g)].length,5,'one pane and four frame solids');
 }
 assert.ok(text.includes('REA_ApertureAppearance'));assert.ok(text.includes(d.window_frame_color));
 for(const g of exportBuildingGeometry(m,null)){assert.ok([...g.attributes.position.array].every(Number.isFinite));g.dispose();}
 return {D,text};
}
const initial=verify(m);for(const depth of [0,.5,1]){m.details.window_depth=depth;verify(m);}
for(const opacity of [0,.35,1]){m.details.window_opacity=opacity;verify(m);}
m.details.window_frame_color='#a63b21';verify(m);
const hash=designHash(p,{masses:[m]});m.details.window_depth=.25;assert.notEqual(hash,designHash(p,{masses:[m]}));
const curved=structuredClone(m);setOutline(curved,{points:[[10,10],[40,10],[40,30],[10,30]],bows:[3,0,0,0]});verify(curved);
transformBuilding(curved,pt=>[-pt[1]+80,pt[0]],Math.PI/2);verify(curved);
const legacy=structuredClone(m);for(const key of keys)delete legacy.details[key];
assert.equal(buildingParts(legacy).frames.length,0);assert.equal(detailsOf(legacy).window_opacity,1);
const w=buildingParts(legacy).windows[0],q=facadePaths(legacy)[0].at(w.distance);close(w.y,q.p[1]+q.n[1]*.025);
const same=computeDesign(p,{masses:[legacy]});close(same.gfa,initial.D.gfa);close(same.gia,initial.D.gia);close(same.nia,initial.D.nia);
const disabled=structuredClone(m);disabled.details.windows=false;assert.equal(buildingParts(disabled).frames.length,0);
p.buildingTypes=[{id:'test',use:m.use,floors:m.floors,ftf:m.ftf,details:m.details}];p.alternatives=[{masses:[{...structuredClone(legacy),typeId:'test'}]}];syncBuildingTypes(p);assert.equal(p.alternatives[0].masses[0].details.window_frame_color,m.details.window_frame_color);
if(process.argv.includes('--write-fixture'))fs.writeFileSync(new URL('../docs/ifc-verification/apertures.ifc',import.meta.url),verify(m).text);
console.log('Apertures: depth bounds on straight/curved/rotated facades, frame solids, transparency/color, legacy preservation, unchanged areas, shared types, IFC and mesh exports passed.');
