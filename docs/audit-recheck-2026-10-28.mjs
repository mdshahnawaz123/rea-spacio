import fs from 'node:fs';
import vm from 'node:vm';
import { performance } from 'node:perf_hooks';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject, upgrade } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { buildable } = await import('../web/js/sitecalc.js');
const { generateAll } = await import('../web/js/generate.js');
const { ResidentialGenerator: G } = await import('../web/js/residential-generator.js');
const { FloorPlanGenerator: F } = await import('../web/js/floor-plans.js');
const { detectDXFPlots } = await import('../web/js/geo.js');
const { ResidentialWorkflow: W } = await import('../web/js/residential-workflow.js');
const result = { date: '2026-10-28', cases: {} };
const project = newProject('Independent full application audit');
const utility = [[40,0],[60,0],[60,80],[40,80]];
project.site.exclusions = [{plot:utility, layer:'UTILITY_CORRIDOR'}];
const mass = {id:'probe',name:'Inside utility corridor',use:'residential',floors:2,ftf:3.2,base:0,shapes:[{outer:[[45,30],[55,30],[55,50],[45,50]],holes:[]}]};
const D = computeDesign(project,{masses:[mass]});
result.cases.mainUtilityChecks = {
  actualOverlap: P.regionArea(P.intersect(mass.shapes,[{outer:utility,holes:[]}])) ,
  setbackCheck: D.checks.find(c=>c.rule==='Setbacks'),
  constraintChecks: D.checks.filter(c=>/util|easement|exclusion/i.test(c.rule)),
  utilityAreaStillInBuildable:P.regionArea(P.intersect(D.buildable,[{outer:utility,holes:[]}]))
};
const input=JSON.parse(fs.readFileSync(new URL('../output/parcel-review/concept-input.json',import.meta.url)));
const generated=G.generate(input.plot,{targetHomes:10,maxFloors:6,exclusions:[{plot:input.utility}]});
project.site.plot=input.plot;
project.site.exclusions=[{plot:input.utility}];
result.cases.residentialVersusMainMetrics=generated.options.map(o=>{
  const t=performance.now();const d=computeDesign(project,o);
  return {id:o.id,comparisonHomes:o.counts.homes,mainHomes:d.units,floorViewerHomes:o.masses.reduce((n,m)=>n+(F.generateLayout(m).reconciliation?.homesPerBuilding||0),0),comparisonParking:o.counts.parkingBays,mainSurfaceBays:d.parking.surfaceBays,mainAutomaticBasements:d.parking.basements,comparisonGFA:o.counts.residentialGfa,mainGFA:d.gfa,elapsedMs:Math.round(performance.now()-t)};
});
result.cases.invalidProjectLoads=[];
for(const [name,patch] of Object.entries({emptyPlot:{site:{plot:[]}},badFrontEdges:{site:{frontEdges:{bad:true}}},badAlternatives:{alternatives:[{id:'bad',masses:[{id:'bad',use:'residential',floors:2,base:0,ftf:3.2}]}]}})){
  try{const p=upgrade({...newProject(name),...patch});computeDesign(p,p.alternatives[0]||{masses:[]});result.cases.invalidProjectLoads.push({name,crashed:false});}
  catch(e){result.cases.invalidProjectLoads.push({name,crashed:true,error:e.message});}
}
const trial=newProject('Optimizer setback probe');
const trialB=buildable(trial.site,trial.brief);
const optContext={plot:[{outer:trial.site.plot,holes:[]}],B:trialB.length?trialB:[{outer:trial.site.plot,holes:[]}],plotArea:P.ringArea(trial.site.plot),brief:trial.brief};
result.cases.optimizerBuildableShape={buildableReturnKeys:Object.keys(trialB),selectedPlotInsteadOfSetback:optContext.B[0].outer===trial.site.plot,options:generateAll(optContext).map(o=>({name:o.name,outsideSetbacks:P.regionArea(P.difference(P.unionAll(o.masses.map(m=>m.shapes)),trialB.region))}))};
const cadT=performance.now();
const original=detectDXFPlots(fs.readFileSync(new URL('../output/parcel-review/cad-output/masterplan.dxf',import.meta.url),'utf8'),null,{allowCurved:true});
const sourceParcel=original.candidates.find(c=>c.handle==='27B348');
const parsedUtility=sourceParcel?.exclusions?.find(c=>c.handle==='26117A');
result.cases.originalCAD={parseMs:Math.round(performance.now()-cadT),parcelFound:!!sourceParcel,parcelArea:sourceParcel?.area,utilityFound:!!parsedUtility,utilityArea:parsedUtility?.area};
if(parsedUtility){
 const offset=input.source_origin.map((v,i)=>v-sourceParcel.offset[i]);
 const trueU=[{outer:input.utility.map(p=>p.map((v,i)=>v+offset[i])),holes:[]}];
 const parsedU=[{outer:parsedUtility.plot,holes:[]}];
 result.cases.originalCAD.utilitySymmetricDifference=P.regionArea(P.difference(trueU,parsedU))+P.regionArea(P.difference(parsedU,trueU));
 const g=G.generate(sourceParcel.plot,{exclusions:sourceParcel.exclusions});
 result.cases.originalCAD.optionOverlapWithIndependentUtility=g.options.map(o=>({id:o.id,reportedOverlap:o.checks.utilityOverlap,independentOverlap:P.regionArea(P.intersect(P.unionAll([o.residential,o.parking,o.gardens,o.amenities?.pool||[],o.amenities?.play||[]]),trueU))}));
}
const notched=[[0,0],[30,0],[30,22],[25,22],[25,27],[0,27]];
const nl=F.generateLayout({shapes:[{outer:notched,holes:[]}],floors:4});
result.cases.notchedFloor={supported:nl.supported,actualArea:P.ringArea(notched),rectangularDrawingArea:nl.dimensions.width*nl.dimensions.depth,reportedGross:nl.dimensions.grossArea};
result.cases.floorRenderer=[18,30,70].map(width=>{const l=F.generateLayout({width,depth:27,floors:6});return{width,declaredTypical:l.reconciliation.homesTypical,renderedTypical:(F.renderSVG(l).match(/HOME \d/g)||[]).length,labelNetArea:l.aptNetArea,renderedRoomAreaScale:l.reconciliation.homesTypical===2?2:l.reconciliation.homesTypical===6?2/3:1};});
const appSource=fs.readFileSync(new URL('../web/js/app.js',import.meta.url),'utf8');
const fn=appSource.slice(appSource.indexOf('async function runAnalysis('),appSource.indexOf('function windWorker('));
let finish;
const sandbox={S:{altId:'original',hash:'original-hash',analysis:{},project:{analysis:{month:3,day:21},site:{context:{}}},D:{}},masses:()=>[{}],ANALYSES:[['sun','Sun']],setBusy:()=>{},performance,analysisCtx:()=>({bvh:null,ms:[]}),lat:()=>25,A:{buildSamples:()=>[{kind:'ground',inPlot:true}],sunHours:()=>new Promise(resolve=>{finish=resolve;})},showOverlay:()=>{},refresh:()=>{},console,toast:()=>{},structuredClone};
vm.createContext(sandbox);
const job=vm.runInContext('let running=null;'+fn+';runAnalysis("sun",true)',sandbox);
sandbox.S.altId='different-alternative';sandbox.S.hash='different-geometry-hash';
finish({vals:[4],maxPossible:12});await job;
result.cases.analysisRace={startedAlternative:'original',startedHash:'original-hash',storedAlternative:sandbox.S.analysis.sun?.alt,storedHash:sandbox.S.analysis.sun?.hash,stale:sandbox.S.analysis.sun?.result?.stale};
const undoCode=appSource.slice(appSource.indexOf('const snap = ()'),appSource.indexOf('function analysisSummary()'));
const undoSandbox={S:{project:newProject('Undo probe'),altId:'before',sel:null,undo:[],redo:[],panel:'design'},commit:()=>{},renderLeft:()=>{}};
undoSandbox.S.project.alternatives=[{id:'before',masses:[]}];
undoSandbox.alt=()=>undoSandbox.S.project.alternatives.find(a=>a.id===undoSandbox.S.altId);
vm.createContext(undoSandbox);vm.runInContext(undoCode+';pushUndo();',undoSandbox);
undoSandbox.S.project.site.plot=[[0,0],[40,0],[40,40],[0,40]];
undoSandbox.S.project.alternatives.push({id:'after',masses:[]});undoSandbox.S.altId='after';
vm.runInContext('undo()',undoSandbox);
result.cases.undoGeneration={restoredAlternativeIds:undoSandbox.S.project.alternatives.map(a=>a.id),activeAlternativeId:undoSandbox.S.altId,activeAlternativeExists:!!undoSandbox.alt(),sitePlotRestored:undoSandbox.S.project.site.plot[1][0]===110};
const frame={origin:[0,0],u:[1,0],v:[0,1]};
result.cases.parkingNarrowStrip=G.layoutParkingStalls?G.layoutParkingStalls(P.rect(0,0,100,7),P.rect(0,0,100,7),frame):{methodUnavailable:true};
const wp=newProject('Workflow export probe');
const wa={project:wp,activeAltId:generated.options[0].id};
const w=new W(wa);w.currentParcel={plot:input.plot,exclusions:[{plot:input.utility}]};w.generatedData=generated;
w.populateSpacioProject(generated);
wp.alternatives[0].editMarker='preserve';
w.populateSpacioProject(generated);
result.cases.latestWorkflow={editedAlternativePreserved:wp.alternatives.some(a=>a.editMarker==='preserve'),ids:wp.alternatives.map(a=>a.id),activeId:wa.activeAltId};
try{w.exportConceptSheet();result.cases.latestWorkflow.conceptSheetError=null;}catch(e){result.cases.latestWorkflow.conceptSheetError=e.message;}
let blob;
const oldCreate=URL.createObjectURL;const oldDocument=globalThis.document;
try{
 URL.createObjectURL=b=>{blob=b;return 'blob:audit';};globalThis.document={createElement:()=>({click(){}})};
 w.exportLayeredDXF();const text=await blob.text();
 result.cases.latestWorkflow.exportedLayers=['REA_HOMES','REA_PARKING','REA_GARDEN'].map(layer=>({layer,present:text.includes(layer)}));
}finally{URL.createObjectURL=oldCreate;globalThis.document=oldDocument;}
fs.writeFileSync(new URL('./audit-recheck-2026-10-28.json',import.meta.url),JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
