import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
globalThis.self=globalThis;vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js',import.meta.url),'utf8'));
const P=await import('../web/js/poly.js'),{stairHeadroom}=await import('../web/js/stair-headroom.js'),{createBuilding}=await import('../web/js/building.js'),{newProject}=await import('../web/js/model.js'),{computeDesign}=await import('../web/js/metrics.js'),{setCorePlan}=await import('../web/js/core-plan.js'),{innerRegion}=await import('../web/js/parametric.js');
const m=createBuilding([[0,0],[40,0],[40,30],[0,30]],{use:'residential',floors:3,ftf:3.2}),p=newProject('Headroom screen');setCorePlan(m,{cores:[{id:'s',x:20,y:15,width:4,depth:7,angle:0,stairs:1,lifts:0,from:0,to:null,conceptStair:true}],routes:[]},innerRegion(m));
const run=()=>computeDesign(p,{masses:[m]});const d=run(),h=d.masses[0].stairHeadroom;assert.ok(h.minimum>2.1);assert.equal(h.roofIncluded,true);assert.ok(d.checks.some(c=>c.rule.includes('represented stair overhead')&&c.status==='na'));
// Introduce an explicit low overhead plate over a generated tread; the exact overlap must fail.
const x=d.masses[0],s=structuredClone(x.stairs),piece=s[0].solids[0],top=piece.z+piece.height;s[0].solids.push({region:piece.region,z:top+1,height:.12});assert.ok(stairHeadroom(m,x.floorData,s).minimum<=1.001);
// A nearby non-overlapping obstruction must not count.
const other=structuredClone(x.stairs);other[0].solids.push({region:P.rect(0,0,1,1),z:top+.1,height:.12});assert.equal(stairHeadroom(m,x.floorData,other).rows[0].clearance,h.rows[0].clearance);
m.corePlan.cores[0].angle=.3;assert.ok(Math.abs(run().masses[0].stairHeadroom.minimum-h.minimum)<.01);m.corePlan.cores[0].angle=0;
const old={ftf:m.ftf,ground:m.details.ground_height,slab:m.details.slab};m.ftf=2.4;m.details.ground_height=2.4;m.details.slab=.6;assert.ok(run().checks.some(c=>c.rule.includes('represented stair overhead')&&c.status==='fail'));m.ftf=old.ftf;m.details.ground_height=old.ground;m.details.slab=old.slab;
m.details.roof='gable';assert.equal(run().masses[0].stairHeadroom.roofIncluded,false);m.corePlan.cores[0].conceptStair=false;assert.equal(run().masses[0].stairHeadroom,null);
console.log('Stair headroom: modelled overhead gaps, exact footprint overlap, unrelated obstacle exclusion, incomplete roof scope and disabled behavior passed.');
