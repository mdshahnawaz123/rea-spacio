import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import * as THREE from 'three';
globalThis.self=globalThis;vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js',import.meta.url),'utf8'));
const P=await import('../web/js/poly.js'),{createBuilding}=await import('../web/js/building.js'),{newProject}=await import('../web/js/model.js'),{computeDesign}=await import('../web/js/metrics.js'),{setCorePlan}=await import('../web/js/core-plan.js'),{innerRegion,detailsOf}=await import('../web/js/parametric.js'),{detailedBuilding,exportBuildingGeometry}=await import('../web/js/building-view.js');
const m=createBuilding([[0,0],[40,0],[40,30],[0,30]],{use:'residential',floors:3,ftf:3.2}),p=newProject('3D stairs');setCorePlan(m,{cores:[{id:'s',x:20,y:15,width:4,depth:7,angle:0,stairs:1,lifts:0,from:0,to:null,conceptStair:true}],routes:[]},innerRegion(m));const x=computeDesign(p,{masses:[m]}).masses[0],s=x.stairs[0];assert.ok(s.valid);assert.equal(s.path[0].z,detailsOf(m).slab);assert.equal(s.solids.length,s.risers-2+3);
for(const piece of s.solids){assert.ok(piece.height>0);assert.ok(P.regionArea(P.difference(piece.region,s.region))<.001);assert.ok(piece.z+piece.height<=s.path.at(-1).z+1e-9);}
assert.ok(Math.abs(s.solids.at(-1).z+s.solids.at(-1).height-s.path.at(-1).z)<1e-9);
const group=detailedBuilding(m,x.floorData),meshes=[];group.updateMatrixWorld(true);group.traverse(o=>{if(o.isMesh){meshes.push(o);assert.ok([...o.geometry.attributes.position.array].every(Number.isFinite));}});
const steps=meshes.filter(o=>o.material.color.getHexString()==='b5bec4');assert.equal(steps.length,x.stairs.reduce((n,s)=>n+s.solids.reduce((n,p)=>n+p.region.length,0),0));
// A vertical ray in the first flight must not hit upper storey slabs.
const at=P.regionCentroid(s.flights[0]),ray=new THREE.Raycaster(new THREE.Vector3(at[0],20,-at[1]),new THREE.Vector3(0,-1,0));
const slabHits=ray.intersectObjects(meshes.filter(o=>o.material.color.getHexString()==='dadbd7'));assert.ok(slabHits.length>0);assert.ok(slabHits.every(h=>h.point.y<detailsOf(m).slab+.01));
const exported=exportBuildingGeometry(m,x.floorData);assert.ok(exported.length>=steps.length);exported.forEach(g=>g.dispose());
const off=structuredClone(m);off.corePlan.cores[0].conceptStair=false;const old=detailedBuilding(off,computeDesign(p,{masses:[off]}).masses[0].floorData);let count=0;old.traverse(o=>{if(o.isMesh&&o.material.color.getHexString()==='b5bec4')count++;});assert.equal(count,0);
for(const g of [group,old])g.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
console.log('Stair mesh: finite tread/landing solids, finished-floor elevations, shaft slab ray openings, mesh exports and disabled preservation passed.');
