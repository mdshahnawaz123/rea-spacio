import * as P from './poly.js';
import { basementLayout,parkingBoundary } from './parking.js';
import { vehicleClearance } from './vehicle-clearance.js';
import { pedestrianRoute } from './pedestrian-route.js';
import { surfaceSettings } from './parking-settings.js';

const empty=()=>({bays:[],bayTags:[],accessAisles:[],aisles:[],islands:[],ramp:[],region:[],perLevel:0,components:0,unservedBays:0,allocation:null});

export function surfaceParkingLots(project,plot,obstacles,options) {
  const pk=project.parking,extra=pk.surface_lots||[],ids=new Set(['primary']);
  if(!Array.isArray(extra)||extra.length>20)throw new Error('Use at most 20 additional surface areas.');
  for(const lot of extra){if(!lot.id||ids.has(lot.id)||typeof lot.name!=='string'||!lot.name.trim()||lot.name.length>80)throw new Error('Surface areas need unique identifiers and names of 1–80 characters.');ids.add(lot.id);}
  const definitions=[{id:'primary',name:'Main surface area',boundary:pk.surface_boundary,entry:pk.surface_entry,pedestrian:pk.surface_pedestrian,settings:pk.surface_settings,enabled:pk.surface_primary_enabled!==false,primary:true},...extra];
  let covered=[];
  const lots=definitions.map(lot=>{
    const settings=surfaceSettings(pk,lot.settings);
    const enabled=!!pk.surface_enabled&&lot.enabled!==false;
    const raw=enabled?P.intersect(plot,lot.boundary?.length?parkingBoundary(lot.boundary):lot.primary?plot:[]):[];
    const overlap=P.regionArea(P.intersect(raw,covered)),available=P.difference(raw,covered);
    if(enabled)covered=P.union(covered,raw);
    const layout=enabled?basementLayout({...project,parking:settings},available,obstacles,null,{...options,style:settings.layout_style||'legacy',angle:settings.layout_angle,setback:settings.boundary_setback,surface:true,checkFrontage:true,entry:lot.entry||[]}):empty();
    layout.bayLotNames=layout.bays.map(()=>lot.name);layout.vehicle=vehicleClearance(layout,pk);
    return {id:lot.id,name:lot.name,enabled,overlap,layout,settings};
  });
  const aggregate=empty(),keys=['accessible','ev','accessibleTarget','evTarget','missingAccessible','missingEV','capacityLost'];
  aggregate.allocation=Object.fromEntries(keys.map(k=>[k,0]));aggregate.entries=[];aggregate.bayLotNames=[];
  for(const lot of lots){const L=lot.layout;for(const k of ['bays','bayTags','accessAisles','aisles','islands','ramp','region','bayLotNames'])aggregate[k].push(...(L[k]||[]));aggregate.perLevel+=L.perLevel;aggregate.components+=L.components||0;aggregate.unservedBays+=L.unservedBays||0;for(const k of keys)aggregate.allocation[k]+=L.allocation?.[k]||0;if(L.entry)aggregate.entries.push({...L.entry,name:lot.name});}
  const active=lots.filter(l=>l.enabled);if(active.length===1)aggregate.entry=active[0].layout.entry;
  aggregate.pedestrianRoutes=[];
  lots.forEach((lot,i)=>{if(lot.enabled){lot.layout.pedestrian=pedestrianRoute(definitions[i].pedestrian,lot.layout,plot,obstacles,aggregate.bays,aggregate.aisles);if(lot.layout.pedestrian)aggregate.pedestrianRoutes.push({...lot.layout.pedestrian,name:lot.name});}});
  const reports=lots.map(l=>l.layout.vehicle),routes=lots.flatMap(l=>(l.layout.vehicle.routes||[]).map(r=>({...r,name:lots.filter(l=>l.enabled).length>1?`${l.name} — ${r.name}`:r.name})));
  aggregate.vehicle={...reports[0],routes,pinch:reports.some(r=>r.pinch),passed:routes.length?routes.every(r=>r.passed)&&!reports.some(r=>r.pinch):null};
  return {lots,aggregate};
}
