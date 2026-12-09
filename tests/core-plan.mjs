import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as THREE from 'three';
globalThis.self=globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js',import.meta.url),'utf8'));
const P=await import('../web/js/poly.js');
const {newProject,upgrade}=await import('../web/js/model.js');
const {createBuilding}=await import('../web/js/building.js');
const {DETAIL_DEFAULTS,innerRegion,setFloorOverrides}=await import('../web/js/parametric.js');
const {setCorePlan,coreGeometry}=await import('../web/js/core-plan.js');
const {computeDesign,designHash}=await import('../web/js/metrics.js');
const {transformBuilding}=await import('../web/js/curves.js');
const {buildingSchedule}=await import('../web/js/schedule.js');
const {detailedBuilding}=await import('../web/js/building-view.js');
const {buildSheets}=await import('../web/js/drawings.js');
const {toIFC,toOBJ,toXLSX}=await import('../web/js/exports.js');
const {Scene3D}=await import('../web/js/scene.js');
const close=(a,b)=>assert.ok(Math.abs(a-b)<.03,`${a} != ${b}`);
const p=newProject('Core/access regression'),m=createBuilding([[10,10],[70,10],[70,40],[10,40]],{use:'residential',floors:4,ftf:3.2,details:{...DETAIL_DEFAULTS}}),alt={masses:[m]};p.alternatives=[alt];
setFloorOverrides(m,{0:{use:'office'},1:{use:'parking'}});
const original=computeDesign(p,alt),hash=designHash(p,alt),F=innerRegion(m);
const plan={cores:[{id:'c1',x:40,y:25,width:10,depth:8,angle:0,stairs:2,lifts:2,from:0,to:null}],routes:[{id:'r1',points:[[11.4,25],[40,25]],width:1.8,from:0,to:null}]};
setCorePlan(m,plan,F);assert.notEqual(designHash(p,alt),hash);
const D=computeDesign(p,alt),x=D.masses[0],c=x.coordination;
assert.equal(c.unsupported,0);assert.equal(c.outside,0);assert.equal(c.disconnected,0);assert.equal(c.hasEntry,true);assert.equal(c.groundUnreached,0);assert.equal(c.undersized,0);
for(const f of x.floorData){close(P.regionArea(f.layout.cores),80);assert.equal(f.layout.core.stairs,2);assert.equal(f.layout.core.lifts,2);assert.ok(P.regionArea(P.intersect(f.layout.cores,f.layout.corridor))<.01);}
for(const f of x.floorData)for(const u of f.layout.units)assert.ok(P.regionArea(P.intersect(u.shape,[...f.layout.cores,...f.layout.corridor]))<.01);
close(x.floorData[0].nia,P.regionArea(F)-80-P.regionArea(x.floorData[0].layout.corridor));
assert.ok(D.parking.aboveGround<original.parking.aboveGround);assert.ok(x.floorData[0].nia<original.masses[0].floorData[0].nia);
assert.equal(buildingSchedule(D).totals.coreSpaces,4);
assert.ok(D.checks.some(q=>q.rule==='Core alignment between floors'&&q.status==='ok'));
const sheets=buildSheets(p,D);assert.ok(sheets.some(s=>s.title.startsWith('Floor plan')&&s.views[0].prims.some(v=>v.cls==='core')));
const mesh=detailedBuilding(m,x.floorData);mesh.traverse(o=>{if(o.geometry)assert.ok([...o.geometry.attributes.position.array].every(Number.isFinite));o.geometry?.dispose();o.material?.dispose();});
// IFC GUIDs can contain the letters NaN; reject invalid numeric tokens, not random identifier substrings.
for(const text of [toIFC(p,D),toOBJ(p,D)]){assert.doesNotMatch(text,/(?:^|[\s,(])NaN(?=[\s,)]|$)/m);assert.ok(!text.includes('undefined'));}
const saved=upgrade(JSON.parse(JSON.stringify(p)));assert.deepEqual(saved.alternatives[0].masses[0].corePlan,plan);
const before=JSON.stringify(m);
for(const change of [a=>a.cores[0].x=500,a=>a.cores[0].stairs=1.5,a=>a.cores[0].from=5,a=>a.routes[0].width=.5,a=>a.routes[0].points=[[1,2]],a=>a.cores.push({...a.cores[0],id:'c2'})]){
  const bad=structuredClone(plan);change(bad);assert.throws(()=>setCorePlan(m,bad,F));assert.equal(JSON.stringify(m),before);
}
const stagger=structuredClone(m);stagger.corePlan.cores[0].to=1;stagger.corePlan.cores.push({...plan.cores[0],id:'upper',x:60,width:8,from:2});
const staggerD=computeDesign(p,{masses:[stagger]});assert.ok(staggerD.masses[0].coordination.unsupported>60);assert.ok(staggerD.checks.some(q=>q.rule==='Core alignment between floors'&&q.status==='fail'));
const floating=structuredClone(m);floating.corePlan.cores[0].from=1;assert.equal(computeDesign(p,{masses:[floating]}).masses[0].coordination.hasEntry,false);
const disconnected=structuredClone(m);disconnected.corePlan.routes=[{...plan.routes[0],points:[[55,25],[65,25]]}];
const badD=computeDesign(p,{masses:[disconnected]});assert.ok(badD.masses[0].coordination.disconnected>0);assert.equal(badD.masses[0].coordination.hasEntry,false);
const narrow=structuredClone(m);narrow.corePlan.routes[0].width=1;assert.ok(computeDesign(p,{masses:[narrow]}).checks.some(q=>q.rule==='Manual access corridor width'&&q.status==='fail'));
const small=structuredClone(m);small.corePlan.cores[0].width=3;assert.ok(computeDesign(p,{masses:[small]}).masses[0].coordination.undersized>0);
// Footprint changes keep saved coordinates and expose outside portions; repairs can be incremental.
const resized=structuredClone(m);resized.shapes=[{outer:[[10,10],[40,10],[40,40],[10,40]],holes:[]}];
assert.ok(computeDesign(p,{masses:[resized]}).masses[0].coordination.outside>0);
const fix=structuredClone(resized.corePlan);fix.cores[0].x=25;setCorePlan(resized,fix,innerRegion(resized));
fix.routes[0].points=[[11.4,25],[25,25]];setCorePlan(resized,fix,innerRegion(resized));close(computeDesign(p,{masses:[resized]}).masses[0].coordination.outside,0);
const moved=structuredClone(m);transformBuilding(moved,q=>P.rot([q[0]+5,q[1]+7],[0,0],Math.PI/3));close(coreGeometry(moved.corePlan,0,innerRegion(moved)).outsideArea,0);
close(moved.corePlan.cores[0].angle,Math.PI/3);assert.notDeepEqual(moved.corePlan,m.corePlan);
const scene=Object.create(Scene3D.prototype),drag={orig:structuredClone(m),p0:new THREE.Vector3(),y:0,riders:[],ridersOrig:[]};
scene.selected=()=>m;scene.planeHit=()=>new THREE.Vector3(3,0,-4);scene.sn=v=>v;scene.live=()=>{};
scene.dragMove({},drag);scene.dragMove({},drag);close(m.corePlan.cores[0].x,43);close(m.corePlan.cores[0].y,29);
assert.deepEqual(m.corePlan.routes[0].points[0],[14.4,29]);
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/xlsx.full.min.js',import.meta.url),'utf8'));globalThis.window={XLSX};
const wb=XLSX.read(toXLSX(p,D),{type:'array'}),rows=XLSX.utils.sheet_to_json(wb.Sheets['Core coordination'],{header:1});assert.equal(rows.length,5);assert.equal(rows[1][5],2);
delete m.corePlan;assert.equal(computeDesign(p,alt).masses[0].layout.access,undefined);
console.log('Manual cores/access: floor ranges, alignment, entry/connectivity, envelopes, corridors/NIA/parking, validation, incremental repairs, transforms/drags, automatic fallback, meshes, plans and exports passed.');
