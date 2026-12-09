import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self=globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js',import.meta.url),'utf8'));
const P=await import('../web/js/poly.js');
const {setOutline,splitOutlineEdge,extrudeOutlineSegment}=await import('../web/js/curves.js');
const outline={points:[[0,0],[20,0],[20,15],[0,15]],bows:[0,0,0,0]};
const mass=()=>({shapes:[{outer:outline.points,holes:[]}],details:{roof:'flat'}});
assert.deepEqual(splitOutlineEdge(outline,0,3).points[1],[3,0]);
assert.deepEqual(splitOutlineEdge(outline,0).points[1],[10,0]);
for(const depth of [4,-4]){
 const m=mass();setOutline(m,extrudeOutlineSegment(outline,0,5,12,depth));
 assert.ok(Math.abs(P.regionArea(m.shapes)-(300+7*depth))<.01);
}
const curved=structuredClone(outline);curved.bows[2]=2;
assert.equal(extrudeOutlineSegment(curved,0,5,12,3).bows[6],2);
assert.throws(()=>extrudeOutlineSegment(curved,2,2,10,3),/straight/);
assert.throws(()=>splitOutlineEdge(outline,0,20),/0.1/);
assert.throws(()=>extrudeOutlineSegment(outline,0,12,5,3),/0.1/);
const m=mass(),before=JSON.stringify(m);
assert.throws(()=>setOutline(m,extrudeOutlineSegment(outline,0,5,12,-20)),/cross/);
assert.equal(JSON.stringify(m),before);assert.equal(outline.points.length,4);
console.log('Face segment tests passed');
