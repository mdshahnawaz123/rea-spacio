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
const p=newProject("IFC 'quoted' #123 ; DATA; project"),m=createBuilding([[10,10],[40,10],[40,30],[10,30]],{use:'residential',floors:3,ftf:3.2,details:{...DETAIL_DEFAULTS}});m.base=2.375;
setFloorOverrides(m,{0:{use:'retail',height:5},1:{height:2.4},2:{use:'office',height:4}});
const verify=m=>{
  const D=computeDesign(p,{masses:[m]}),facades=ifcFacades(m),expected=buildingParts(m).windows,text=toIFC(p,D),report=assertIFC(text);
  // every home has an entrance door and the doors between its rooms, each with its own opening, so openings = facade windows + doors
  const homeDoors=[...report.records.values()].filter(r=>r.type==='IFCDOOR'&&/^'(Home entrance|Inner) door/.test(r.args[2])).length;assert.equal(report.counts.IFCDOOR||0,homeDoors);
  assert.equal(report.counts.IFCWINDOW||0,expected.length);assert.equal(report.counts.IFCOPENINGELEMENT||0,expected.length+homeDoors);
  assert.equal(report.counts.IFCRELVOIDSELEMENT||0,expected.length+homeDoors);assert.equal(report.counts.IFCRELFILLSELEMENT||0,expected.length+homeDoors);
  assert.equal([...report.records.values()].filter(r=>r.type==='IFCWALL'&&/^'Facade wall/.test(r.args[2])).length,facades.length);assert.equal(report.counts.IFCWALL-facades.length,[...report.records.values()].filter(r=>r.type==='IFCWALL'&&/^'((Party|Corridor|Core|Basement[^']*) wall|Partition B)/.test(r.args[2])).length);assert.equal(ifcFacadeSummary(D).windows,expected.length);
  for(const product of report.records.values())if(product.type==='IFCWINDOW') {
    const match=product.args[2].match(/L(\d+) F(\d+)-(\d+)/),f=facades.find(f=>f.floor===Number(match[1])&&f.index===Number(match[2])-1),w=f.windows[Number(match[3])-1];
    const actual=productCenter(report.records,product);close(actual.center[0],w.source.x,.005);close(actual.center[1],w.source.y,.005);close(actual.center[2],w.source.z,.005);close(actual.height,w.source.h);close(Number(product.args[8]),w.height);close(Number(product.args[9]),w.width);
  }
  for(const f of facades)for(const w of f.windows){
    close(P.ringArea(w.glass),w.width*w.source.d);assert.ok(P.isSimple(w.opening));
    const center=P.centroid(w.glass),world=[f.origin[0]+center[0]*f.axis[0]-center[1]*f.axis[1],f.origin[1]+center[0]*f.axis[1]+center[1]*f.axis[0]];
    close(world[0],w.source.x);close(world[1],w.source.y);close(f.base+w.bottom+w.height/2,w.source.z);
    assert.ok(f.base+w.bottom>=floorBase(m,f.floor));assert.ok(f.base+w.bottom+w.height<=floorBase(m,f.floor+1)+.0001);
    if(!f.curved){close(P.regionArea(P.intersect([{outer:w.opening,holes:[]}],[{outer:f.wall,holes:[]}])),w.width*f.thickness);}
  }
  return {D,text,report};
};
const straight=verify(m);assert.ok(straight.report.counts.IFCWINDOW>0);
transformBuilding(m,q=>P.rot(q,[25,20],Math.PI/5));verify(m);
const courtyard=structuredClone(m);applyShapePreset(courtyard,{kind:'courtyard',width:45,depth:35,wing:9,angle:.2,center:[40,30]});
assert.ok(ifcFacades(courtyard).some(f=>f.courtyard));verify(courtyard);
const curved=structuredClone(m);setOutline(curved,{points:[[10,10],[40,10],[40,30],[10,30]],bows:[4,0,0,0]});assert.ok(ifcFacades(curved).some(f=>f.curved));verify(curved);
const off=structuredClone(m);off.details.windows=false;assert.equal(verify(off).report.counts.IFCWINDOW,undefined);
const short=structuredClone(m);short.details.sill=3;short.details.ground_height=2.4;setFloorOverrides(short,{0:{height:2.4},1:{height:2.4},2:{height:2.4}});assert.equal(verify(short).report.counts.IFCWINDOW,undefined);
// A massing with no facade of its own now gets the windows its elevations draw (facade-rhythm.js): same count and size.
const legacy=structuredClone(m);delete legacy.details;
{const D=computeDesign(p,{masses:[legacy]}),report=assertIFC(toIFC(p,D)),{rhythmWindows}=await import('../web/js/facade-rhythm.js'),{facadePaths}=await import('../web/js/curves.js'),{storeyHeight,floorUse}=await import('../web/js/parametric.js');
  let n=0;for(const path of facadePaths(legacy))for(let k=0;k<legacy.floors;k++)if(floorUse(legacy,k)!=='parking')n+=rhythmWindows(path.length,storeyHeight(legacy,k),p.units.wwr/100).length;
  assert.ok(n>0);assert.equal(report.counts.IFCWINDOW,n);assert.equal(report.counts.IFCOPENINGELEMENT-(report.counts.IFCDOOR||0),n);}
const sharp=createBuilding([[0,0],[1,0],[1,10],[0,10]],{use:'residential',floors:1,ftf:3,details:{...DETAIL_DEFAULTS,wall:1}});setOutline(sharp,{points:[[0,0],[1,0],[1,10],[0,10]],bows:[.6,0,0,0]});assert.throws(()=>ifcFacades(sharp),/crosses itself/);
const records=straight.report.records,one=type=>[...records.values()].find(r=>r.type===type),replace=(r,body)=>straight.text.replace(`#${r.id}=${r.type}(${r.body});`,()=>`#${r.id}=${r.type}(${body});`);
const opening=one('IFCOPENINGELEMENT'),voidRel=one('IFCRELVOIDSELEMENT'),fillRel=one('IFCRELFILLSELEMENT'),window=one('IFCWINDOW');
assert.equal(inspectIFC(straight.text.replace(`#${voidRel.id}=${voidRel.type}(${voidRel.body});`,'')).valid,false);
assert.equal(inspectIFC(straight.text.replace(`#${fillRel.id}=${fillRel.type}(${fillRel.body});`,'')).valid,false);
const negative=window.args.slice();negative[8]='-1.';assert.equal(inspectIFC(replace(window,negative.join(','))).valid,false);
const dangling=voidRel.args.slice();dangling[4]='#99999999';assert.equal(inspectIFC(replace(voidRel,dangling.join(','))).valid,false);
const pl=records.get(Number(opening.args[5].slice(1))),cycle=pl.args.slice();cycle[0]=`#${pl.id}`;assert.equal(inspectIFC(replace(pl,cycle.join(','))).valid,false);
const containment=one('IFCRELCONTAINEDINSPATIALSTRUCTURE'),contained=containment.args.slice();contained[4]=contained[4].slice(0,-1)+`,#${opening.id})`;assert.equal(inspectIFC(replace(containment,contained.join(','))).valid,false);
assert.throws(()=>inspectIFC("DATA;#1=IFCWALL('unfinished);"));
assert.equal(inspectIFC(straight.text.replace('END-ISO-10303-21;','')).valid,false);
if(process.argv.includes('--write-fixtures')) {
  fs.mkdirSync(new URL('../docs/ifc-verification/',import.meta.url),{recursive:true});
  for(const [name,mass] of [['straight',m],['curved',curved],['courtyard',courtyard]])fs.writeFileSync(new URL(`../docs/ifc-verification/${name}.ifc`,import.meta.url),toIFC(p,computeDesign(p,{masses:[mass]})));
}
console.log('Semantic IFC windows/openings: shared geometry, counts, rotated/curved/courtyard facades, mixed heights/base levels, legacy/disabled/short floors, STEP references, void/fill/containment/placement checks and corrupt-file rejection passed.');
