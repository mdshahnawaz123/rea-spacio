import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
globalThis.self=globalThis;vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js',import.meta.url),'utf8'));
const P=await import('../web/js/poly.js');const {newProject,upgrade}=await import('../web/js/model.js');const {computeDesign,designHash}=await import('../web/js/metrics.js');const {parkingBoundary,basementLayout}=await import('../web/js/parking.js');const {buildSheets}=await import('../web/js/drawings.js');
const p=newProject('Parking areas');p.site.plot=[[0,0],[80,0],[80,60],[0,60]];
// Use an explicit plot through the application's existing site model.
const area=P.rect(0,0,60,40),empty={masses:[]};
const a=basementLayout(p,area,[],null,{surface:true,angle:0,setback:0,checkFrontage:true});assert.equal(a.perLevel,96);assert.equal(a.ramp.length,0);
const blocked=P.rect(10,0,20,40),b=basementLayout(p,area,blocked,null,{surface:true,angle:0,setback:0,checkFrontage:true});assert.ok(b.perLevel<a.perLevel);for(const bay of b.bays){assert.ok(P.regionArea(P.intersect([bay],P.offset(blocked,.5)))<.02);assert.ok(P.regionArea(P.difference([bay],area))<.02);}
const angled=basementLayout(p,area,[],null,{surface:true,angle:30,setback:0,checkFrontage:true});assert.ok(angled.perLevel>0);assert.notEqual(angled.perLevel,a.perLevel);
assert.throws(()=>parkingBoundary([[0,0],[10,10],[0,10],[10,0]]),/simple/);assert.throws(()=>parkingBoundary([[0,0],[1,0],[0,1]]),/4 m/);
const legacy=computeDesign(p,empty);p.parking.surface_enabled=true;p.parking.surface_boundary=[[0,0],[60,0],[60,40],[0,40]];p.parking.layout_angle=0;
const D=computeDesign(p,empty);assert.ok(D.parking.surfaceBays>0);assert.equal(D.parking.provided,D.parking.surfaceBays);assert.equal(D.parking.basements,0);assert.equal(D.gfa,legacy.gfa);assert.equal(D.gia,legacy.gia);assert.ok(buildSheets(p,D).some(s=>s.num==='A-102'));assert.ok(D.feasibility.surfaceParkingCost>0);assert.equal(D.feasibility.surfaceParkingCost,D.feasibility.surfaceParkingArea*p.feasibility.surface_parking_cost);
const hash=designHash(p,empty);p.parking.layout_angle=30;assert.notEqual(hash,designHash(p,empty));
p.parking.basement_boundary=[[0,0],[20,0],[20,20],[0,20]];const custom=computeDesign(p,empty);assert.ok(P.regionArea(custom.parking.layout.region)<P.regionArea(legacy.parking.layout.region));
assert.equal(upgrade(JSON.parse(JSON.stringify(p))).parking.surface_enabled,true);
console.log('Parking areas: counts, row angle, obstacle/boundary exclusion, invalid polygons, surface totals, basement boundary, hash, drawings and persistence passed.');
