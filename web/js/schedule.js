import { hasFacadeSystem } from './facade-system.js';
import * as P from './poly.js';
import { buildingParts, floorBase, floorUse, floorLayout } from './parametric.js';

export const PIN_METRICS = {
  gfa:['GFA','m²',0],gia:['GIA estimate','m²',0],nia:['NIA','m²',0],
  far:['FAR','',2],coverage:['Coverage','%',1],height:['Height','m',1],
  units:['Homes','',0],parking:['Parking required','',0],profit:['Surplus / deficit','AED',0],
};
export function cleanPins(pins) {
  return [...new Set((Array.isArray(pins)?pins:['gfa','gia','nia']).filter(k=>Object.hasOwn(PIN_METRICS,k)))].slice(0,4);
}
export function pinValue(D,key) {
  if(key==='parking')return D.parking.required;
  if(key==='profit')return D.feasibility.profit;
  return D[key];
}
export function scheduleLevels(D) {
  return [...new Set(D.masses.flatMap(x=>Array.from({length:x.m.floors},(_,k)=>Math.round(floorBase(x.m,k)*100)/100)))].sort((a,b)=>a-b);
}

export function buildingSchedule(D,types=[],options={}) {
  const rows=[],query=String(options.query||'').trim().toLowerCase();
  for(const x of D.masses) {
    const m=x.m,type=types.find(t=>t.id===m.typeId)?.name||'Independent';
    if(options.selectedOnly&&m.id!==options.selectedId)continue;
    if(query&&!`${m.name||'Building'} ${Array.from({length:m.floors},(_,k)=>floorUse(m,k)).join(' ')} ${type}`.toLowerCase().includes(query))continue;
    const floors=Array.from({length:m.floors},(_,k)=>k).filter(k=>(!options.use||floorUse(m,k)===options.use)&&(options.level==null||options.level==='all'||Math.abs(floorBase(m,k)-Number(options.level))<.005));
    if(!floors.length)continue;
    const parts=m.details||hasFacadeSystem(m)?buildingParts(m):null;
    const sum=key=>floors.reduce((t,k)=>t+(x.floorData?.[k]?.[key]??x[key]/m.floors),0);
    const units=use=>floors.filter(k=>floorUse(m,k)===use).reduce((t,k)=>t+floorLayout(x,k).units.length,0);
    const onFloor=part=>floors.some(k=>part.z>=floorBase(m,k)-.001&&part.z<floorBase(m,k+1)-.001);
    rows.push({id:m.id,name:m.name||'Building',use:[...new Set(floors.map(k=>floorUse(m,k)))].join(' / '),type,levels:floors.length,totalLevels:m.floors,
      floorLabels:floors.map(k=>`L${k} (${floorBase(m,k)>=0?'+':''}${floorBase(m,k).toFixed(2)} m; ${floorUse(m,k)})`).join('; '),
      footprint:x.area,gfa:sum('gfa'),gia:sum('gia'),nia:sum('nia'),
      efficiency:sum('gfa')?100*sum('nia')/sum('gfa'):null,base:m.base,top:x.top,
      homes:units('residential'),keys:units('hotel'),
      coreSpaces:floors.reduce((t,k)=>t+floorLayout(x,k).cores.length,0),windows:parts?parts.windows.filter(onFloor).length:null,
      balconies:parts?parts.balconies.filter(onFloor).length:null});
  }
  const sort=['name','gfa','nia','top'].includes(options.sort)?options.sort:'name',direction=options.desc?-1:1;
  rows.sort((a,b)=>direction*(sort==='name'?a.name.localeCompare(b.name):a[sort]-b[sort])||a.id.localeCompare(b.id));
  const sum=key=>rows.reduce((s,r)=>s+r[key],0),knownSum=key=>rows.length&&rows.every(r=>r[key]!=null)?sum(key):null;
  const ids=new Set(rows.map(r=>r.id));
  const totals={buildings:rows.length,gfa:sum('gfa'),gia:sum('gia'),nia:sum('nia'),homes:sum('homes'),keys:sum('keys'),
    coreSpaces:sum('coreSpaces'),windows:knownSum('windows'),balconies:knownSum('balconies'),
    footprint:P.regionArea(P.unionAll(D.masses.filter(x=>ids.has(x.m.id)).map(x=>x.m.shapes)))};
  totals.efficiency=totals.gfa?100*totals.nia/totals.gfa:null;
  return {rows,totals};
}

export const SCHEDULE_COLUMNS = [
  ['name','Building'],['use','Use'],['type','Parameter type'],['levels','Included floors'],['floorLabels','Floor levels'],
  ['footprint','Footprint (m²)'],['gfa','GFA (m²)'],['gia','GIA estimate (m²)'],['nia','NIA (m²)'],['efficiency','NIA / GFA (%)'],
  ['homes','Homes'],['keys','Hotel keys'],['coreSpaces','Core spaces across floors'],['windows','Generated windows'],['balconies','Generated balconies'],['base','Base (m)'],['top','Overall top (m)'],
];
export function scheduleMatrix(schedule,context={}) {
  return [['Project',context.project||''],['Design',context.design||''],['Scope',context.scope||'All floors'],
    ['Measurement','Concept estimates. Unknown element counts are blank. Footprint total is a union; floor areas sum.'],[],
    SCHEDULE_COLUMNS.map(c=>c[1]),...schedule.rows.map(row=>SCHEDULE_COLUMNS.map(([k])=>row[k]==null?'':typeof row[k]==='number'?Math.round(row[k]*100)/100:row[k])),[],
    ['Filtered totals'],...Object.entries(schedule.totals).map(([k,v])=>[k,v==null?'':v])];
}
export function spreadsheetText(value) {
  return typeof value==='string'&&/^[\s]*[=+\-@]/.test(value)?"'"+value:value;
}
export function scheduleCSV(schedule,context) {
  const cell=v=>'"'+String(spreadsheetText(v)).replace(/"/g,'""')+'"';
  return '\uFEFF'+scheduleMatrix(schedule,context).map(row=>row.map(cell).join(',')).join('\r\n');
}
