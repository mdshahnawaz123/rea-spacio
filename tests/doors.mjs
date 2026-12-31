import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self=globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js',import.meta.url),'utf8'));
const P=await import('../web/js/poly.js');
const {newProject}=await import('../web/js/model.js');
const {createBuilding}=await import('../web/js/building.js');
const {DETAIL_DEFAULTS,buildingParts,setFloorOverrides,floorBase}=await import('../web/js/parametric.js');
const {setOutline,transformBuilding}=await import('../web/js/curves.js');
const {applyShapePreset}=await import('../web/js/shape-presets.js');
const {ifcFacades,ifcFacadeSummary}=await import('../web/js/ifc-facades.js');
const {inspectIFC,assertIFC}=await import('../web/js/ifc-validate.js');
const {computeDesign}=await import('../web/js/metrics.js');
const {toIFC}=await import('../web/js/exports.js');
const close=(a,b,tol=.0002)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
const ids=s=>[...s.matchAll(/#(\d+)/g)].map(m=>Number(m[1]));
const vector=s=>s.slice(1,-1).split(',').map(Number);
const normal=v=>{const n=Math.hypot(...v);return v.map(x=>x/n);};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function productCenter(records,product) {
  const get=s=>records.get(ids(s)[0]),identity={o:[0,0,0],axes:[[1,0,0],[0,1,0],[0,0,1]]};
  const transform=(f,p)=>f.o.map((v,i)=>v+f.axes.reduce((t,a,j)=>t+a[i]*(p[j]||0),0));
  const frame=token=>{if(token==='$')return identity;const pl=get(token),parent=frame(pl.args[0]),ax=get(pl.args[1]),o=vector(get(ax.args[0]).args[0]);
    const z=ax.args[1]==='$'?[0,0,1]:normal(vector(get(ax.args[1]).args[0])),xx=ax.args[2]==='$'?[1,0,0]:normal(vector(get(ax.args[2]).args[0])),yy=cross(z,xx);
    return {o:transform(parent,o),axes:[xx,yy,z].map(a=>parent.axes[0].map((_,i)=>parent.axes.reduce((t,b,j)=>t+b[i]*a[j],0)))};
  };
  const shape=get(product.args[6]),rep=get(shape.args[2]),solid=get(rep.args[3]),profile=get(solid.args[0]),curve=get(profile.args[2]);
  const polygon=ids(curve.args[0]).map(id=>vector(records.get(id).args[0]));polygon.pop();
  const c=P.centroid(polygon),position=get(solid.args[1]),o=vector(get(position.args[0]).args[0]);
  return {center:transform(frame(product.args[5]),[c[0]+o[0],c[1]+o[1],o[2]+Number(solid.args[3])/2]),height:Number(solid.args[3])};
}

const {doorSource,doorPlanState,setDoorPlan}=await import('../web/js/doors.js');
const {facadePaths}=await import('../web/js/curves.js');
const {detailedBuilding}=await import('../web/js/building-view.js');
const THREE=await import('three');
const p=newProject('Door tests'),m=createBuilding([[10,10],[40,10],[40,30],[10,30]],{use:'residential',floors:3,ftf:3.2,details:{...DETAIL_DEFAULTS,balconies:false,cornices:false}});
const heights=()=>Array.from({length:m.floors},(_,k)=>k===0?4:3.2);
const apply=doors=>setDoorPlan(m,{facadeCount:facadePaths(m).length,source:doorSource(m),doors},facadePaths(m),heights(),.2);
const door={id:'entry',floor:0,facade:0,distance:13.5,width:1.2,height:2.2};
const old=buildingParts(m).windows.length;apply([door]);
assert.equal(buildingParts(m).doors.length,1);assert.equal(buildingParts(m).windows.length,old-1);
for(const bad of [{...door,width:0},{...door,floor:3},{...door,distance:0},{...door,height:4},{...door,distance:NaN}])assert.throws(()=>apply([bad]));
assert.throws(()=>apply([door,{...door,id:'overlap'}]));assert.equal(m.doorPlan.doors.length,1,'failed validation is atomic');
function verify(m){
 const parts=buildingParts(m),D=computeDesign(p,{masses:[m]}),text=toIFC(p,D),report=assertIFC(text),faces=ifcFacades(m);
 // every home also has its own entrance door with an opening
 const home=[...report.records.values()].filter(r=>r.type==='IFCDOOR'&&/^'Home entrance door/.test(r.args[2])).length;assert.equal(home+(text.match(/Not modelled: no 0\.9 m/g)||[]).length,D.units,'each home has its entrance door, or says why it has none');
 const inner=[...report.records.values()].filter(r=>r.type==='IFCDOOR'&&/^'Inner door/.test(r.args[2])).length;
 assert.equal(report.counts.IFCDOOR-home-inner,parts.doors.length);assert.equal(report.counts.IFCOPENINGELEMENT-home-inner,parts.windows.length+parts.doors.length);
 assert.equal(ifcFacadeSummary(D).doors,parts.doors.length);
 for(const product of report.records.values())if(product.type==='IFCDOOR'&&!/^'(Home entrance|Inner) door/.test(product.args[2])){
  const match=product.args[2].match(/L(\d+) F(\d+)-(\d+)/),f=faces.find(f=>f.floor===Number(match[1])&&f.index===Number(match[2])-1),w=[...f.windows,...f.doors][Number(match[3])-1];
  const actual=productCenter(report.records,product);close(actual.center[0],w.source.x,.005);close(actual.center[1],w.source.y,.005);close(actual.center[2],w.source.z,.005);close(Number(product.args[8]),w.height);close(Number(product.args[9]),w.width);
 }
 return {text,report,D};
}
const first=verify(m);
const {buildSheets,levels,sheetSVG}=await import('../web/js/drawings.js');
assert.ok(buildSheets(p,first.D).map(sheetSVG).join('').includes('Door 1.2 m'));
const same=structuredClone(m);same.details.ground_height=3.2;assert.equal(levels(computeDesign(p,{masses:[same]})).groups.length,2,'door floor is not grouped with doorless floors');
const dark=structuredClone(m);dark.details.windows=false;assert.equal(verify(dark).report.counts.IFCWINDOW||0,0);
const court=structuredClone(m);applyShapePreset(court,{kind:'courtyard',width:40,depth:40,wing:8,center:[25,25],angle:0});court.doorPlan={source:doorSource(court),facadeCount:facadePaths(court).length,doors:[{...door,facade:4,distance:10}]};verify(court);

assert.ok(!inspectIFC(first.text.replace(/(IFCDOOR\([^;]+),2\.2,1\.2,/, '$1,-2.2,1.2,')).valid);
const group=detailedBuilding(m,null);group.updateMatrixWorld(true);
const ray=new THREE.Raycaster(new THREE.Vector3(23.5,1,0),new THREE.Vector3(0,0,-1),0,11);
const hits=ray.intersectObjects(group.children,true);assert.ok(hits.length,'door panel ray hit');
assert.ok(hits.every(h=>h.object.isInstancedMesh),'wall is cut behind the door panel');
transformBuilding(m,p=>[-p[1]+70,p[0]+5],Math.PI/2);verify(m);assert.equal(m.doorPlan.doors[0].distance,13.5);
const curved=structuredClone(m);setOutline(curved,{points:[[10,10],[40,10],[40,30],[10,30]],bows:[3,0,0,0]});
curved.doorPlan={facadeCount:4,source:doorSource(curved),doors:[door]};verify(curved);
const broken=structuredClone(m);broken.doorPlan.facadeCount=99;assert.ok(doorPlanState(broken,facadePaths(broken),heights(),.2).issues.length);assert.equal(buildingParts(broken).doors.length,0);assert.throws(()=>toIFC(p,computeDesign(p,{masses:[broken]})),/references changed/);
const short=structuredClone(m);short.floorOverrides={0:{height:2.4}};assert.equal(buildingParts(short).doors.length,0);
if(process.argv.includes('--write-fixture'))fs.writeFileSync(new URL('../docs/ifc-verification/doors.ifc',import.meta.url),first.text);
console.log('Doors: validation, overlapping-window suppression, wall aperture ray, rotated/curved IFC placements, relationships and invalid-reference export blocking passed.');
