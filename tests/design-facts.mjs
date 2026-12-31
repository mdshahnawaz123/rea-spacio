// What the Money screen, the checks and the client report say about a design: sources of the limits, what limits it, the parking
// sum, the basement, the shops, the number of buildings, and the buildings a failed check is about.
import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
globalThis.self=globalThis;vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js',import.meta.url),'utf8'));
const {newProject}=await import('../web/js/model.js');const {createBuilding}=await import('../web/js/building.js');const {computeDesign}=await import('../web/js/metrics.js');
const F=await import('../web/js/design-facts.js');const {buildReport,betterThan}=await import('../web/js/client-report.js');const {appraiseOptions,startingRates}=await import('../web/js/appraisal.js');
const {failedInWords}=await import('../web/js/check-words.js');const P=await import('../web/js/poly.js');
const box=(x,y,w,d)=>[[x,y],[x+w,y],[x+w,y+d],[x,y+d]];
const mass=(id,name,ring,use,floors,ftf,base=0,more={})=>({...createBuilding(ring,{use,floors,ftf}),id,name,base,...more});
const make=(masses,plot=box(0,0,90,70))=>{const p=newProject('Facts');Object.assign(p.parking, { visitor_pct: 10, visitor_asked: true });p.site.plot=plot;p.site.frontEdges=[0];const a={id:'a',name:'Design 1',masses};p.alternatives=[a];p.activeAlt='a';return [p,a,computeDesign(p,a)];};
const words=(r)=>r.pages.join(' ').replace(/data:image[^"]+/g,'').replace(/<\/text>/g,' ').replace(/<[^>]*>/g,'').replace(/\s+/g,' ');

// 1. shops below homes: the parking sum adds up to the bays required, kind by kind
let [p,a,D]=make([mass('s','Podium',box(15,15,60,40),'retail',1,5),mass('t','Tower',box(25,22,36,22),'residential',10,3.2,5)]);
let s=F.parkingSum(p,D);
assert.equal(Math.ceil(s.sum-1e-9),D.parking.required);assert.equal(s.required,D.parking.required);
assert.ok(s.rows.some(r=>r.key==='retail'&&Math.abs(r.bays-D.gfaByUse.retail/70)<1e-9)&&s.rows.some(r=>r.key==='visitors'));
assert.ok(s.rows.every(r=>r.key==='visitors'||/starting value/.test(r.source)));p.parking.b1=1.5;s=F.parkingSum(p,computeDesign(p,a));if(D.mix.b1)assert.equal(s.rows.find(r=>r.key==='b1').source,'entered in the brief');delete p.parking.b1;p.parking.b1=1;

// 2. shops: one price for everything is said, their own price is used and said
let shop=F.shopFacts(p,D);assert.equal(shop.gfa,2400);assert.ok(shop.net>0&&!shop.own&&shop.ground);assert.match(F.shopPriceText(p,D),/priced like the homes, at AED 12,000 per m² net/);
const plain=D.feasibility.revenue;p.feasibility.sale_rates={retail:{rate:30000,basis:'per_m2'}};D=computeDesign(p,a);
assert.ok(Math.abs(D.feasibility.revenue-plain-shop.net*18000)<1);assert.match(F.shopPriceText(p,D),/AED 30,000 per m² net, their own price/);
assert.ok(startingRates(p).includes('sale price'),'a price for the shops does not make the price of the homes an entered one');

// 3. where the limits come from
assert.equal(F.limitSource(p,'max_far'),'assumed');p.brief.max_height=60;assert.equal(F.limitSource(p,'max_height'),'entered');
p.quickStart={done:true,limits:{far:{value:4.5,source:'start'},height:{value:60,source:'typed'},coverage:{value:50,source:'papers'},floors:{value:18,source:'start'}}};p.brief.max_floors=18;
assert.deepEqual(['max_far','max_height','max_coverage','max_floors'].map(k=>F.limitSource(p,k)),['assumed','entered','entered','assumed']);
p.brief.max_far=3;assert.equal(F.limitSource(p,'max_far'),'entered','changed by the person afterwards');p.brief.max_far=4.5;
const lim=F.limitsInWords(p);assert.ok(lim.assumed.includes('FAR 4.5')&&lim.entered.includes('height 60 m')&&lim.entered.includes('ground covered 50%'));

// 4. what limits the design
const L=(d)=>F.limitedBy(p,{masses:[1],far:2,height:39.7,storeys:12,coverage:30,...d}).text;
assert.equal(L({far:4.49}),'Limited by FAR 4.5 (assumed), not by height 39.7 m of 60 m.');
assert.match(L({}),/^No planning limit is reached: FAR 2 of 4\.5/);assert.match(L({height:63}),/^Over the limit: height 63 m of 60 m\.$/);

// 5. the report: entered and assumed apart, on the first page too; shops, the parking sum, one efficiency, no "Recommended"
const b={id:'b',name:'Design 2',masses:[mass('x','Block',box(20,15,50,20),'residential',4,3.2)]};p.alternatives.push(b);p.feasibility.sale_price=16000;
const rows=[a,b].map(alt=>({alt,D:computeDesign(p,alt)}));
for(const id of ['a','b']){
 const r=buildReport(p,rows,{recommendedId:id}),t=words(r),first=words({pages:[r.pages[0]]});assert.equal(r.chosenId,id);
 assert.match(first,/Assumed, not confirmed: FAR 4\.5, floors 18/);assert.doesNotMatch(t,/Recommended|limits are those entered/);assert.match(t,/Planning limits entered for this plot: ground covered 50%, height 60 m/);
 const D=rows.find(q=>q.alt.id===id).D,eff=`${Math.round(100*D.efficiency)}% of GFA`;assert.ok(t.includes(eff),eff);assert.doesNotMatch(t,/% of the floor is net area/);
 assert.match(t,/Parking needed/);assert.match(t,/Total rounded up/);
 if(id==='a'){assert.match(t,/Ground floor with shops/);assert.match(first,/Shops 2,400 m² GFA/);assert.match(t,/The shops are priced at AED 30,000/);}
 const hidden=words(buildReport(p,rows,{recommendedId:id,hideFinance:true}));assert.doesNotMatch(hidden,/AED/);
}
const all=appraiseOptions(p,rows),[A,B]=all.options,more=A.r.residualLand>B.r.residualLand?[B,A]:[A,B];
if(more[1].r.reachable){assert.equal(betterThan(all,more[0])?.id,more[1].id);assert.match(words(buildReport(p,rows,{recommendedId:more[0].id})),new RegExp(`${more[1].name} is worth more for the land`));}
assert.equal(betterThan(all,more[1]),null);
assert.match(words(buildReport(p,rows,{recommendedId:'b'})),/the target\)|land free\)/,'a profit share that is only the target is called that');

// 6. buildings: a stepped building in parts is one; a house stays a house; two apart are two
const n=(ms)=>F.buildingsOf(ms).length,m=(id,r,base=0,floors=3,more={})=>mass(id,id,r,'residential',floors,3,base,more);
assert.equal(n([m('a',box(0,0,40,20)),m('b',box(5,2,30,16),9)]),1);assert.equal(n([m('a',box(0,0,20,20)),m('b',box(20,0,20,20),0,6)]),1,'two parts side by side');
assert.equal(n([m('a',box(0,0,20,20)),m('b',box(30,0,20,20))]),2);assert.equal(n([m('a',box(0,0,20,20)),m('b',box(0,0,20,20),20)]),2,'floating, not standing on it');
assert.equal(n([m('a',box(0,0,8,12),0,2,{wholeHome:true}),m('b',box(8,0,8,12),0,2,{wholeHome:true})]),2);assert.equal(n([m('a',box(0,0,20,20)),m('b',box(10,0,20,20))]),2,'overlapping by mistake');

// 7. overlapping buildings are named, two with one name told apart; checks name the building they are about
[p,a,D]=make([mass('1','Tower',box(10,10,30,18),'residential',5,3.2),mass('2','Slab',box(35,10,30,18),'residential',5,3.2),mass('3','Slab',box(10,45,30,18),'residential',40,3.2)]);
const check=(r)=>D.checks.find(c=>c.rule===r),said=failedInWords(D).map(c=>c.text);
assert.equal(check('Overlapping volumes').where,'Tower + Slab');assert.equal(check('Building height').where,'Slab (2)');assert.ok(said.some(t=>/^Buildings overlap by 90 m² \(Tower \+ Slab\)$/.test(t)),said.join('\n'));
assert.match(check('Overlapping volumes').note,/counted in both/);assert.ok(!check('Floor area ratio').where);
for(const c of D.checks.filter(c=>c.status==='fail'&&['Columns clear of the homes','Distance between stairs','Cores on the column grid'].includes(c.rule)))assert.ok(c.where,c.rule);

// 8. the basement line
[p,a,D]=make([mass('1','Small',box(40,40,30,18),'residential',4,3.2)],box(0,0,150,120));
const base=F.basementFacts(p,D),txt=F.basementText(p,D);
if(base){assert.equal(base.extra,D.parking.provided-D.parking.required);assert.ok(Math.abs(base.cost-base.area*2200)<1);assert.ok(base.large);assert.match(txt,/^Basement: 1 level over the whole plot, [\d,]+ m², AED [\d.]+ M; [\d,]+ bays more than required\.$/);
 p.parking.basement_boundary=box(20,2,90,60);const E=computeDesign(p,a);assert.ok(E.feasibility.basementArea<base.area/1.9);assert.match(F.basementText(p,E),/inside the outline you set/);}
else assert.fail('this design needs a basement');
console.log('Design facts: limits and their sources, parking sum, shops, basement, buildings counted once, checks with names, and the report about the chosen design.');
