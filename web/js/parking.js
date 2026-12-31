// Basement parking layout: double-loaded aisles with perpendicular bays, a ramp at the road side,
// and the building cores carried down. Counts the bays per level.
import * as P from './poly.js';
import { rampDimensions,rampClearance } from './parking-ramp.js';
import { allocateParking } from './parking-allocation.js';
import { vehicleSettings } from './vehicle-clearance.js';
import { connectRamp } from './ramp-connection.js';
import { unevenNeed, unevenRows } from './parking-uneven.js';

/** Whether the lower end of the ramp opens onto the aisles in use, over its full width. */
function opensOn(ramp, b, aw, served) {
  const r = P.bbox(P.regionPts(ramp)), up = r.y0 - b.y0 < b.y1 - r.y1, end = up ? P.rect(r.x0, r.y1, r.x1, r.y1 + aw) : P.rect(r.x0, r.y0 - aw, r.x1, r.y0);
  return P.regionArea(P.difference(end, served)) < 0.05 * P.regionArea(end);
}
function layoutRows(project, plotRegion, coreRegion, frontMid, options={}) {
  const pk = project.parking;
  const bw = pk.bay_w, bl = pk.bay_l, aw = pk.aisle_w;
  if (![bw, bl, aw].every((v) => Number.isFinite(v) && v > 0)) throw new Error('Parking dimensions must be positive.');
  const area = P.offset(plotRegion, -(options.setback??0.6));
  if (!P.regionArea(area)) return { bays: [], aisles: [], ramp: [], perLevel: 0, region: [],bayTags:[],accessAisles:[],allocation:allocateParking([],pk).summary,rampInfo:pk.ramp_design&&!options.surface?{...rampDimensions(pk),valid:false,issue:'No usable parking area remains for the ramp.'}:null,entry:options.entry?.length?{points:parkingEntry(options.entry),valid:false,issue:'No usable parking area remains after the boundary inset.'}:null };
  const m = P.mrr(P.regionPts(area));
  const c = m.c, a = options.angle==null?m.angle:options.angle*Math.PI/180;
  const toL = (p) => P.rot(p, c, -a), toW = (p) => P.rot(p, c, a);
  const L = P.mapRegion(area, toL);
  const b = P.bbox(P.regionPts(L));
  // ramp: 7 m × 32 m near the road
  let ramp = [],rampWhole=true,rampInfo=null,lowerLanding=[],rampHeading=null;
  const coresL = P.mapRegion(coreRegion || [], toL);
  if (frontMid&&!options.surface) {
    const f = toL(frontMid);
    const dimensions=pk.ramp_design?rampDimensions(pk):{width:7,length:32};
    let rx = Math.max(b.x0 + 1, Math.min(b.x1 - dimensions.width - 1, f[0] - dimensions.width/2));
    const ry = f[1] < (b.y0 + b.y1) / 2 ? b.y0 : b.y1 - dimensions.length;
    if(options.style==='joined'&&!pk.ramp_design){
      // slide the ramp along the road until neither it nor the turning room at its foot meets a core
      if(options.rampAt!=null)rx=b.x0+1+options.rampAt*Math.max(0,b.w-dimensions.width-2);
      const keep=P.offset(coresL,.5),up=ry===b.y0,clear=(x)=>{const r=up?P.rect(x,ry,x+dimensions.width,ry+dimensions.length+aw):P.rect(x,ry-aw,x+dimensions.width,ry+dimensions.length);return P.regionArea(P.intersect(r,keep))<.02&&P.regionArea(P.difference(r,L))<1;};
      if(!clear(rx)){
        let best=null;
        for(let x=b.x0;x+dimensions.width<=b.x1+1e-6;x+=1)if((best===null||Math.abs(x-rx)<Math.abs(best-rx))&&clear(x))best=x;
        if(best!==null)rx=best;
      }
    }
    const candidate=P.rect(rx,ry,rx+dimensions.width,ry+dimensions.length);
    if(pk.ramp_design){
      const fits=P.regionArea(P.difference(candidate,L))<.02,clear=P.regionArea(P.intersect(candidate,P.offset(coresL,.5)))<.02;
      rampInfo={...dimensions,valid:fits&&clear,issue:!fits?'The full ramp and landings do not fit inside the parking boundary.':!clear?'The ramp overlaps a core clearance.':'',origin:toW([rx,ry])};
      ramp=candidate;
      rampHeading=[0,f[1]<(b.y0+b.y1)/2?1:-1];
      lowerLanding=dimensions.landing>0?P.rect(rx,f[1]<(b.y0+b.y1)/2?ry+dimensions.length-dimensions.landing:ry,rx+dimensions.width,f[1]<(b.y0+b.y1)/2?ry+dimensions.length:ry+dimensions.landing):[];
    }else{ramp=P.intersect(candidate,L);rampWhole=P.regionArea(ramp)>=.98*dimensions.width*dimensions.length;}
  }
  if(pk.ramp_design&&!options.surface&&!frontMid)rampInfo={...rampDimensions(pk),valid:false,issue:'Mark a plot edge as a road to locate the ramp.'};
  if(rampInfo)rampInfo.clearance=rampClearance(pk,rampInfo);
  const blocked = P.union(ramp, P.offset(coresL, 0.5));
  const free = P.difference(L, blocked);
  const bays = [], aisles = [];
  const entryPoints=parkingEntry(options.entry||[]),entry=entryPoints.length?{points:entryPoints,valid:true,issue:''}:null;
  let entryRegion=[];
  if(entry){
    const local=entryPoints.map(toL),route=P.strip(local,aw),raw=P.mapRegion(plotRegion,toL);
    if(Math.min(...raw.map(s=>P.ringDist(local[0],s.outer)))>.35)entry.issue='Start the entry route on the parking boundary.';
    else if(P.regionArea(P.difference(route,raw))>.02)entry.issue='The full entry width must fit inside the parking boundary.';
    else if(P.regionArea(P.intersect(route,blocked))>.02)entry.issue='The entry route crosses a building, core or ramp reservation.';
    entry.valid=!entry.issue;
    if(entry.valid){entryRegion=route;aisles.push(...route);}
  }
  const style=options.style||'legacy',spines=[],islands=[],joined=style==='joined';
  // 'joined': every aisle opens onto a cross aisle at both ends of the rows, and the foot of the ramp onto an aisle, so a
  // car can reach every bay that is counted
  let foot=[];
  if(joined) {
    if(Math.floor((b.h+.01)/(2*bl+aw))>1)for(const x of [b.x0,b.x1-aw])spines.push(...P.intersect(P.rect(x,b.y0,x+aw,b.y1),free));
    if(P.regionArea(ramp)>.01){
      const r=P.bbox(P.regionPts(ramp)),up=r.y0-b.y0<b.y1-r.y1;
      // straight on to the first cross aisle in the way; with none, the room to turn off
      foot=P.intersect(up?P.rect(r.x0,r.y1,r.x1,Math.min(b.y1,r.y1+2*bl+aw)):P.rect(r.x0,Math.max(b.y0,r.y0-2*bl-aw),r.x1,r.y0),free);
      spines.push(...foot);
    }
    aisles.push(...spines);
  } else if(style!=='legacy') {
    const spacing=8*bw+aw;
    for(let x=b.x0;x+aw<=b.x1+.001;x+=style==='grid'?spacing:b.w+1){
      spines.push(...P.intersect(P.rect(x,b.y0,x+aw,b.y1),free));
      if(style==='island')islands.push(...P.intersect(P.rect(x+aw,b.y0,x+aw+2,b.y1),free));
    }
    aisles.push(...spines);
  }
  const bayFree=P.difference(free,P.unionAll([spines,islands,entryRegion]));
  const module = 2 * bl + aw;
  // centre the modules in the depth
  const nMod = Math.max(1, Math.floor((b.h + 0.01) / module));
  const y0 = b.y0 + (b.h - nMod * module) / 2;
  if(nMod*Math.ceil(b.w/bw)>25000)throw new Error('Parking layout is too large; reduce the area or increase bay dimensions.');
  const fits = (r) => P.regionArea(P.difference(r, free)) < 0.02;
  // no more than 0.02 m² of a bay lies outside the free floor: seen from its area, and cut only when that is too close to tell
  const bayArea = bw * bl, slack = .002 * (bw + bl) + .002;
  const inFree = (ring) => { const out = bayArea - P.areaWithin(bayFree, ring); return out < .02 - slack || (out < .02 + slack && P.regionArea(P.difference([{ outer: ring, holes: [] }], bayFree)) < .02); };
  for (let k = 0; k < nMod; k++) {
    const yA = y0 + k * module, yAisle = yA + bl, yB = yAisle + aw;
    aisles.push(...P.intersect(P.rect(b.x0, yAisle, b.x1, yB), free));
    for (const yy of [yA, yB]) {
      for (let x = b.x0+(joined&&nMod>1?aw:0)+(options.phase||0)*bw; x + bw <= b.x1 + 1e-6; x += bw) {
        const r = P.rect(x, yy, x + bw, yy + bl);
        const frontage=yy===yA?P.rect(x,yAisle,x+bw,yAisle+.2):P.rect(x,yB-.2,x+bw,yB);
        if (inFree(r[0].outer)&&(!options.checkFrontage||fits(frontage))) bays.push({shape:r[0],frontage});
      }
    }
  }
  let rampConnection=null;
  if(rampInfo?.valid){
    const allowed=P.difference(L,P.union(P.offset(coresL,.5),P.difference(ramp,lowerLanding)));
    const vehicle=pk.ramp_vehicle_route?vehicleSettings(pk):null,vehicleWidth=vehicle?vehicle.width+2*vehicle.margin:0;
    if(rampInfo.width>=Math.max(aw,vehicleWidth)&&rampInfo.landing>0)rampConnection=connectRamp(lowerLanding,allowed,aisles,aw,pk.ramp_vehicle_route?{vehicle:pk,heading:rampHeading,vehicleAllowed:P.union(allowed,ramp)}:{});
    rampInfo.connected=!!rampConnection;
    rampInfo.connectionIssue=rampConnection?'':rampInfo.width<aw?'Ramp width is narrower than the configured aisle width.':rampInfo.width<vehicleWidth?'Ramp width is narrower than the vehicle plus its clearance margin.':!rampInfo.landing?'Add a lower landing before connecting the ramp.':pk.ramp_vehicle_route?'No connector fits the configured vehicle and radius in the tested routes. Adjust the ramp, layout or vehicle assumptions.':'No full-width connection to an aisle fits. Adjust the ramp, boundary or layout.';
    if(rampConnection)aisles.push(...rampConnection.region,...lowerLanding);
  }
  const network=P.union(aisles),components=network.length;
  let served=entry?(entry.valid?network.filter(s=>P.regionArea(P.intersect([s],entryRegion))>.01):[]):style==='legacy'?network:joined&&foot.length?network.filter(s=>P.regionArea(P.intersect([s],foot))>.01):network.slice().sort((a,b)=>P.regionArea([b])-P.regionArea([a])).slice(0,1);
  if(rampInfo)served=rampInfo.valid&&rampInfo.connected?network.filter(s=>P.regionArea(P.intersect([s],lowerLanding))>.01&&(!entry||entry.valid&&P.regionArea(P.intersect([s],entryRegion))>.01)):[];
  let kept=style==='legacy'&&!entry&&!rampInfo?bays:bays.filter(b=>P.regionArea(P.difference(b.frontage,served))<.02&&(!rampConnection||P.regionArea(P.intersect([b.shape],rampConnection.region))<.02));
  if(rampInfo&&!rampInfo.valid)kept=[];
  const allocation=allocateParking(kept.map(b=>b.shape),pk);
  if(rampInfo)rampInfo.servedBays=allocation.bays.length;
  if(entry?.valid&&!kept.length){entry.valid=false;entry.issue='The entry does not serve any generated bays. Extend it to an aisle or adjust the layout.';}
  // leftover strip at the top / bottom: one single-loaded row along a cross aisle is not modelled
  const back = (R) => P.mapRegion(R, toW);
  return {
    rampWhole, rampJoined: !P.regionArea(ramp) || (joined ? P.regionArea(foot) > 1 : style === 'legacy' || opensOn(ramp, b, aw, served)),
    bays: allocation.bays.map(s=>P.mapShape(s,toW)),bayTags:allocation.tags,accessAisles:back(allocation.accessAisles),allocation:allocation.summary,aisles: back(style==='legacy'&&!entry&&!rampInfo?aisles:served), aisleRuns: back(aisles.filter(s=>P.regionArea(P.difference([s],served))<.1)), ramp: back(ramp), cores: coreRegion || [],islands:back(P.difference(islands,network)),entry,
    lowerLanding:back(lowerLanding),rampConnection:rampConnection?{points:rampConnection.points.map(toW),region:back(rampConnection.region),length:rampConnection.length,vehicleDesigned:rampConnection.vehicleDesigned}:null,
    perLevel: allocation.bays.length, region: area,components,unservedBays:bays.length-kept.length,style,angle:a*180/Math.PI,rampInfo,
  };
}

export function parkingEntry(points) {
  if(!Array.isArray(points)||points.length>16||points.length===1||points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))throw new Error('Use 2–16 valid entry-route points, or leave it blank.');
  for(let i=1;i<points.length;i++)if(Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1])<.1)throw new Error('Keep entry-route points at least 0.1 m apart.');
  for(let i=0;i<points.length-1;i++)for(let j=i+2;j<points.length-1;j++)if(P.segIntersect(points[i],points[i+1],points[j],points[j+1]))throw new Error('The entry route must not cross itself.');
  return structuredClone(points);
}

// A layout takes hundreds of milliseconds on a large plot and is asked for again and again with the same inputs
// (dragging, typing, comparing). It depends only on these five, so the last ones are kept; callers get a copy.
const layouts = new Map();
export function basementLayout(project,plotRegion,coreRegion,frontMid,options={}) {
  const key = JSON.stringify([project.parking,plotRegion,coreRegion,frontMid,options], (_, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v));
  let hit = layouts.get(key);
  if (hit) layouts.delete(key);
  else hit = computeLayout(project,plotRegion,coreRegion,frontMid,options);
  layouts.set(key, hit);
  if (layouts.size > 24) layouts.delete(layouts.keys().next().value);
  return structuredClone(hit);
}
/** m2 of basement for one bay: above this a layout has lost most of its bays (a usual one needs 30 to 45). */
const POOR=70;
function computeLayout(project,plotRegion,coreRegion,frontMid,options) {
  parkingEntry(options.entry||[]);
  if(!['legacy','joined','grid','island','optimized'].includes(options.style||'legacy'))throw new Error('Choose an available parking layout style.');
  if(options.angle!=null&&!Number.isFinite(options.angle)||options.setback!=null&&(!Number.isFinite(options.setback)||options.setback<0))throw new Error('Use a finite row angle and nonnegative boundary inset.');
  if(options.style!=='optimized'){
    const plain=layoutRows(project,plotRegion,coreRegion,frontMid,options);
    if(options.style!=='joined'||options.surface||options.entry?.length||project.parking.ramp_design)return plain;
    const need=unevenNeed(plain,frontMid,project.parking.aisle_w),uneven=need&&unevenRows(project,plotRegion,coreRegion,frontMid,options);
    const usual=uneven&&(need==='way'||uneven.perLevel>plain.perLevel)?uneven:plain;
    // on a small plot the ramp can cut the rows off from each other: then the rows are turned and the ramp is moved along the road
    if(options.angle!=null||usual.perLevel*POOR>=P.regionArea(plain.region))return usual;
    // bays count half when the ramp runs into a core: its stairs and lifts could not come down
    const cores=P.offset(coreRegion||[],.5),worth=L=>L.perLevel*(P.regionArea(P.intersect(L.ramp||[],cores))>.02?.5:1);
    let best=usual;
    for(const angle of [plain.angle+90,plain.angle])for(const rampAt of [null,0,1,.25,.75,.12,.88,.4,.6])for(const phase of [0,.5]){
      if(angle===plain.angle&&rampAt===null&&!phase)continue;
      const next=layoutRows(project,plotRegion,coreRegion,frontMid,{...options,angle,rampAt,phase});
      if(next.rampWhole&&next.rampJoined&&worth(next)>worth(best))best=next;
    }
    return best;
  }
  const first=layoutRows(project,plotRegion,coreRegion,frontMid,{...options,style:'island'});
  let best=first;
  const angles=options.angle==null?[first.angle,first.angle+90]:[options.angle];
  for(const angle of angles)for(const phase of [0,.5]){
    const next=layoutRows(project,plotRegion,coreRegion,frontMid,{...options,style:'island',angle,phase});
    const missing=L=>(L.allocation?.missingAccessible||0)+(L.allocation?.missingEV||0);
    if(missing(next)<missing(best)||missing(next)===missing(best)&&next.perLevel>best.perLevel)best=next;
  }
  return {...best,style:'optimized'};
}

export function parkingBoundary(points) {
  if(!Array.isArray(points)||points.length<3||points.length>64||points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite))||!P.isSimple(points)||P.ringArea(points)<4)throw new Error('Use a simple parking boundary of 3–64 corners and at least 4 m².');
  return [{outer:P.ccw(points),holes:[]}];
}
