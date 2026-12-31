// Basement of large crooked plots: moving a corner a little may not make the bays per level jump, and every bay that is
// counted must be reached from the foot of the ramp over aisles of full width.
import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
globalThis.self=globalThis;vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js',import.meta.url),'utf8'));
const P=await import('../web/js/poly.js');const {newProject}=await import('../web/js/model.js');const {basementLayout}=await import('../web/js/parking.js');
const {bandRanges}=await import('../web/js/parking-uneven.js');
const p=newProject('Uneven');assert.equal(p.parking.layout_style,'joined');
const opt={style:'joined',setback:.6};
const block=(x,y)=>P.rect(x,y,x+9,y+8);
const plots={
 'tester 9, 4 ha':{ring:[[-138.61,-33.88],[-39.11,-102.72],[105.81,-71.52],[137,34],[48.49,96.26],[-113.74,77.98]],edge:3,cores:[...block(-60,-40),...block(40,-30),...block(60,30),...block(-60,40)]},
 'five corners, 3 ha':{ring:[[0,0],[190,25],[215,120],[90,190],[-20,110]],edge:0,cores:[...block(50,60),...block(120,90)]},
 'inner corner, 2.6 ha':{ring:[[0,0],[210,10],[200,95],[110,90],[95,185],[-10,170]],edge:0,cores:block(40,60)},
 'long wedge, 2 ha':{ring:[[0,0],[260,30],[250,90],[5,125]],edge:0,cores:[]},
};
const level=(ring,q)=>basementLayout(p,[{outer:P.ccw(ring),holes:[]}],q.cores,[0,1].map(i=>(ring[q.edge][i]+ring[(q.edge+1)%ring.length][i])/2),opt);
function check(L,ring,cores,name){
 assert.ok(P.regionArea(L.ramp)>.99*7*32,`${name}: whole ramp`);
 const net=P.union(L.aisles),road=net.filter(s=>P.regionArea(P.intersect(P.offset(L.ramp,.05),[s]))>.05);
 assert.equal(road.length,1,`${name}: the ramp meets one network of aisles`);
 // an aisle network of full width stays in one piece when 2.9 m is taken from each side
 assert.equal(P.offset(road,-(p.parking.aisle_w/2-.1)).length,1,`${name}: joined over the full width`);
 const near=P.offset(road,.05);
 for(const b of L.bays){assert.ok(P.regionArea(P.intersect([b],near))>.05*2.4,`${name}: a bay without an aisle`);assert.ok(Math.abs(P.shapeArea(b)-13.75)<.05);}
 assert.ok(Math.abs(P.regionArea(P.union(L.bays))-L.perLevel*13.75)<1,`${name}: bays apart`);
 for(const [what,R] of [['aisle',L.aisles],['ramp',L.ramp],['core',cores]])assert.ok(P.regionArea(P.intersect(P.offset(R,-.005),L.bays))<.02,`${name}: bays on a ${what}`);   // shapes are rounded to 1 mm
 assert.ok(P.regionArea(P.difference(P.union([...L.bays,...L.aisles,...L.ramp]),L.region))<.5,`${name}: inside the plot`);
}
let most=0,count=0,slow=0;
for(const [name,q] of Object.entries(plots)){
 for(const corner of q.ring.keys())for(const dir of [0,1]){
  let before=null;
  for(const d of [0,1,2,3,4,6,9]){
   const ring=q.ring.map((v,i)=>i===corner?v.map((x,k)=>x+(k===dir?d:0)):v),t=performance.now(),L=level(ring,q);slow=Math.max(slow,performance.now()-t);count++;
   const area=P.ringArea(ring);
   assert.ok(area/L.perLevel<36,`${name} corner ${corner} +${d}: ${L.perLevel} bays on ${Math.round(area)} m²`);
   if(before){const step=Math.abs(L.perLevel-before.n)/before.n,plot=Math.abs(area-before.area)/before.area;most=Math.max(most,step);
    assert.ok(step<=.04+plot,`${name}, corner ${corner} moved to +${d} m: ${before.n} -> ${L.perLevel} bays`);}
   before={n:L.perLevel,area};
   if(d===3||(!d&&!corner))check(L,ring,q.cores,`${name} corner ${corner} +${d}`);
  }
 }
}
// a plain rectangle keeps the rows it always had
const box=basementLayout(p,P.rect(0,0,200,150),block(90,60),[100,0],opt);assert.ok(!box.uneven);
// a row angle that was entered is kept
const q=plots['tester 9, 4 ha'],turned=basementLayout(p,[{outer:P.ccw(q.ring),holes:[]}],q.cores,[90,65],{...opt,angle:20});assert.ok(turned.uneven);assert.ok(Math.abs(turned.angle-20)<1e-9);
assert.deepEqual(bandRanges([[[0,0],[10,0],[10,10],[0,10]],[[4,3],[4,5],[6,5],[6,3]]],2,6),[[0,4],[6,10]]);
assert.deepEqual(bandRanges([[[0,0],[10,0],[0,10]]],0,5),[[0,5]]);
console.log(`Parking on uneven plots: ${count} levels, largest step ${(100*most).toFixed(1)} %, slowest ${Math.round(slow)} ms; every bay reached from the ramp.`);
