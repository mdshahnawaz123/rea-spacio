// Fabric values belong to one design; older projects keep the values of the project. A study is out of date only after a change to what it reads.
import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
globalThis.self=globalThis;vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js',import.meta.url),'utf8'));
const {newProject}=await import('../web/js/model.js');const {createBuilding}=await import('../web/js/building.js');const {computeDesign,designHash,studyKey}=await import('../web/js/metrics.js');
const {simulate,energyOf,withEnergyOf}=await import('../web/js/sim/energy.js');const {coolingOf,energyMasses}=await import('../web/js/design-climate.js');const {commitIdeaToProject,ENERGY_IDEAS}=await import('../web/js/energy-ideas.js');
const p=newProject('Fabric');p.site.plot=[[0,0],[80,0],[80,50],[0,50]];
const mass=()=>({...createBuilding([[10,10],[60,10],[60,30],[10,30]],{use:'residential',floors:6,ftf:3.2}),id:'m',name:'A'});
const a={id:'a',name:'A',masses:[mass()]},b={id:'b',name:'A copy',masses:[mass()]};p.alternatives=[a,b];
// a made-up hot year: only differences between designs are looked at
const time=[],t=[],ghi=[],dni=[],dhi=[];for(let d=0;d<365;d++)for(let h=0;h<24;h++){const day=new Date(Date.UTC(2023,0,1+d,h));time.push(day.toISOString().slice(0,16));t.push(28+8*Math.sin((d-100)/58)+5*Math.sin((h-9)/3.8));const s=Math.max(0,Math.sin((h-6)/12*Math.PI));ghi.push(800*s);dni.push(600*s);dhi.push(150*s);}
const clim={time,t,ghi,dni,dhi,ws:t.map(()=>3),wd:t.map(()=>0),rh:t.map(()=>50),lat:25,lon:55,utc_offset_s:14400};
const D=computeDesign(p,a),cool=(alt)=>coolingOf(p,alt,D,clim,25).cooling;
const base=cool(a);assert.ok(base>10);assert.equal(base,simulate(energyMasses(D),clim,p,25).cooling,'the same model and figures as Comfort & energy');
b.energy={g_value:.2};assert.ok(cool(b)<base-1,'better glass in the copy needs less cooling');assert.equal(cool(a),base,'the other design is untouched');
p.energy={g_value:.6,ach:.5};assert.deepEqual(energyOf(p,a),{g_value:.6,ach:.5});assert.deepEqual(energyOf(p,b),{g_value:.2,ach:.5});assert.equal(withEnergyOf(p,a),p,'an old project is used as it is');
commitIdeaToProject(p,ENERGY_IDEAS.find(i=>i.id==='better_walls'),.2,a);assert.equal(p.energy.u_wall,undefined);assert.equal(a.energy.u_wall,.2);assert.equal(b.energy.u_wall,undefined);
// study keys
const key=(k,alt=a)=>studyKey(k,'x',p,alt),all=()=>Object.fromEntries(['sun','daylight','radiation','views','noise','wind','utci','energy'].map(k=>[k,key(k)]));
const changed=(f)=>{const was=all();f();const now=all();return Object.keys(was).filter(k=>was[k]!==now[k]);};
assert.deepEqual(changed(()=>{a.energy.g_value=.3;}),['energy']);
assert.deepEqual(changed(()=>{p.analysis.month=p.analysis.month===6?7:6;}),['sun','utci']);
assert.deepEqual(changed(()=>{p.analysis.wind_speed=(p.analysis.wind_speed||3)+1;}),['wind','utci']);
assert.deepEqual(changed(()=>{p.analysis.live=!p.analysis.live;}),[]);
assert.deepEqual(changed(()=>{p.site.villaRoads=[];p.site.villaSubPlots=[];}),[],'looking at another design and back is no change');
assert.equal(changed(()=>{a.masses[0].floors=7;}).length,8);
assert.notEqual(designHash(p,a),designHash(p,b));
console.log('Energy per design: own fabric values, the project as the base, the same model in the comparison, and studies out of date only after a change they read.');
