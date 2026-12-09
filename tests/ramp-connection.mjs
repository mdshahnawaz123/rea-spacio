import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
globalThis.self=globalThis;vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js',import.meta.url),'utf8'));
const P=await import('../web/js/poly.js');const {connectRamp}=await import('../web/js/ramp-connection.js');const {basementLayout}=await import('../web/js/parking.js');const {newProject}=await import('../web/js/model.js');const {computeDesign}=await import('../web/js/metrics.js');const {buildSheets,sheetSVG}=await import('../web/js/drawings.js');
const allowed=P.rect(0,0,40,40),landing=P.rect(10,0,17,3),aisles=P.rect(0,20,40,26);
const link=connectRamp(landing,allowed,aisles,6);assert.ok(link);assert.ok(P.regionArea(P.difference(link.region,allowed))<.02);assert.ok(P.regionArea(P.intersect(link.region,aisles))>.05);
assert.equal(connectRamp(landing,P.difference(allowed,P.rect(0,8,40,12)),aisles,6),null);
const p=newProject('Ramp connection');Object.assign(p.parking,{ramp_design:true,ramp_width:7,ramp_ratio:7,ramp_landing:3});
for(const front of [[30,0],[30,60]]){
 const L=basementLayout(p,P.rect(0,0,60,60),[],front,{angle:0,style:'grid'});assert.equal(L.rampInfo.connected,true,L.rampInfo.connectionIssue);assert.ok(L.perLevel>0);assert.equal(L.rampInfo.servedBays,L.perLevel);assert.ok(L.rampConnection);assert.equal(P.union(L.aisles).length,1);
 assert.ok(P.regionArea(P.intersect(L.aisles,L.lowerLanding))>0);
 for(const bay of L.bays){assert.ok(P.regionArea(P.intersect([bay],L.rampConnection.region))<.02);assert.ok(P.regionArea(P.intersect([bay],L.ramp))<.02);}
 assert.deepEqual(basementLayout(p,P.rect(0,0,60,60),[],front,{angle:0,style:'grid'}),L);
}
const base=basementLayout(p,P.rect(0,0,60,60),[],[30,0],{angle:0,style:'grid'}),rot=q=>[100-q[1],q[0]+20],turned=basementLayout(p,P.mapRegion(P.rect(0,0,60,60),rot),[],rot([30,0]),{angle:90,style:'grid'});assert.equal(turned.rampInfo.connected,true);assert.equal(turned.perLevel,base.perLevel);
p.parking.ramp_width=4;const narrow=basementLayout(p,allowed,[],[20,0],{angle:0});assert.equal(narrow.rampInfo.valid,true);assert.equal(narrow.rampInfo.connected,false);assert.equal(narrow.perLevel,0);
p.parking.ramp_width=7;p.parking.ramp_landing=0;const noLanding=basementLayout(p,allowed,[],[20,0],{angle:0});assert.equal(noLanding.perLevel,0);assert.match(noLanding.rampInfo.connectionIssue,/landing/);
p.parking.ramp_landing=3;p.site.plot=P.rect(0,0,60,60)[0].outer;const D=computeDesign(p,{masses:[]});assert.ok(D.checks.some(c=>c.rule==='Ramp to parking aisles'&&c.ok));assert.ok(buildSheets(p,D).map(sheetSVG).join('').includes('RAMP LINK'));
console.log('Ramp connections: full-width routes, barrier rejection, both road sides, reserved bays, single served network, narrow/no-landing rejection, deterministic geometry, checks and drawings passed.');
