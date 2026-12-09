import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
globalThis.self=globalThis;vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js',import.meta.url),'utf8'));
const P=await import('../web/js/poly.js'),{createBuilding}=await import('../web/js/building.js'),{newProject}=await import('../web/js/model.js'),{computeDesign}=await import('../web/js/metrics.js'),{setCorePlan}=await import('../web/js/core-plan.js'),{innerRegion}=await import('../web/js/parametric.js');
const p=newProject('Residential floor-specific cores'),m=createBuilding([[0,0],[40,0],[40,30],[0,30]],{use:'residential',floors:4,ftf:3.2});
const low={id:'low',x:12,y:15,width:4,depth:7,angle:0,stairs:1,lifts:0,from:0,to:1,conceptStair:true},high={...low,id:'high',x:28,from:2,to:null};
setCorePlan(m,{cores:[low,high],routes:[]},innerRegion(m));const run=()=>computeDesign(p,{masses:[m]}),d=run(),x=d.masses[0];
assert.ok(P.regionCentroid(x.floorData[1].layout.cores)[0]<20);assert.ok(P.regionCentroid(x.floorData[2].layout.cores)[0]>20,'L2 must use its own served core instead of the cached L1 layout');assert.equal(x.coordination.rows[2].unsupported,28);assert.equal(x.shaftContinuity.area,0);assert.equal(x.stairs.length,2);assert.ok(x.stairs.every(s=>s.valid));assert.deepEqual(x.stairs.map(s=>s.floor),[0,2]);
// A core-free upper floor must remain empty even after earlier floors populate the cache.
m.corePlan.cores[1].to=2;const gap=run().masses[0];assert.equal(gap.floorData[3].layout.cores.length,0);assert.equal(gap.stairs.length,1);assert.deepEqual(run().masses[0].floorData.map(f=>P.regionArea(f.layout.cores)),[28,28,28,0]);
console.log('Residential core cache: floor-specific served ranges/positions, missing upper cores, coordination, shaft continuity, stair fit and repeated computations passed.');
