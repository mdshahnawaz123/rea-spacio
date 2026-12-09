import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
globalThis.self=globalThis;vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js',import.meta.url),'utf8'));
const P=await import('../web/js/poly.js');const {newProject}=await import('../web/js/model.js');const {basementLayout}=await import('../web/js/parking.js');
const p=newProject('Parking styles'),area=P.rect(0,0,60,60),base={surface:true,angle:0,setback:0,checkFrontage:true};
const layouts={};
for(const style of ['legacy','grid','island','optimized']){
 const L=basementLayout(p,area,[],null,{...base,style});layouts[style]=L;assert.ok(L.perLevel>0);assert.equal(L.style,style);
 for(const bay of L.bays){assert.ok(P.regionArea(P.intersect([bay],L.aisles))<.02);assert.ok(P.regionArea(P.intersect([bay],L.islands))<.02);assert.ok(P.regionArea(P.difference([bay],L.region))<.02);}
 assert.ok(P.regionArea(P.intersect(L.aisles,L.islands))<.02);
 if(style!=='legacy')assert.equal(P.union(L.aisles).length,1);
 assert.deepEqual(basementLayout(p,area,[],null,{...base,style}),L,'deterministic layout');
}
assert.ok(layouts.optimized.perLevel>=layouts.island.perLevel);assert.ok(layouts.grid.perLevel<layouts.legacy.perLevel);assert.ok(P.regionArea(layouts.island.islands)>0);
const obstacle=P.rect(0,25,60,35),cut=basementLayout(p,area,obstacle,null,{...base,style:'grid'});
assert.ok(cut.unservedBays>0);assert.ok(cut.components>1);assert.equal(P.union(cut.aisles).length,1);
for(const bay of cut.bays)assert.ok(P.regionArea(P.intersect([bay],P.offset(obstacle,.5)))<.02);
const rotated=basementLayout(p,area,[],null,{...base,angle:25,style:'optimized'});assert.ok(rotated.perLevel>0);
assert.throws(()=>basementLayout(p,area,[],null,{...base,angle:NaN}),/finite/);assert.throws(()=>basementLayout(p,area,[],null,{...base,style:'unknown'}),/style/);
console.log('Parking styles: connected cross aisles, island/drive separation, unreachable-bay exclusion, bounded optimization, deterministic geometry and validation passed.');
