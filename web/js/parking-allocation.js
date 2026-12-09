import * as P from './poly.js';

export function allocationSettings(p) {
  const accessible=p.accessible_bays??0,ev=p.ev_bays??0,width=p.accessible_width??3.6,aisle=p.accessible_aisle??1.2;
  if(![accessible,ev].every(v=>Number.isInteger(v)&&v>=0&&v<=500)||!Number.isFinite(width)||width<(accessible?(p.bay_w||2.5):.5)||width>8||!Number.isFinite(aisle)||aisle<.9||aisle>4)throw new Error('Use 0–500 bays per target, accessible width at least the regular bay width (up to 8 m), and side access aisle 0.9–4 m.');
  return {accessible,ev,width,aisle};
}

// Replace contiguous regular slots, never paint a wider bay over its neighbours.
// Input bays are in the packing frame, with X along each row.
export function allocateParking(shapes,settings) {
  const target=allocationSettings(settings),used=new Set(),special=[],accessAisles=[],rows=new Map();
  shapes.forEach((shape,i)=>{const b=P.bbox(shape.outer),key=`${b.y0.toFixed(3)}:${b.h.toFixed(3)}`;if(!rows.has(key))rows.set(key,[]);rows.get(key).push({i,b});});
  for(const row of rows.values()){
    row.sort((a,b)=>a.b.x0-b.b.x0);
    for(let at=0;at<row.length&&special.length<target.accessible;at++){
      if(used.has(row[at].i))continue;
      let end=at,span=row[at].b.w;
      while(span<target.width+target.aisle-.001&&end+1<row.length&&!used.has(row[end+1].i)&&Math.abs(row[end].b.x1-row[end+1].b.x0)<.01){end++;span=row[end].b.x1-row[at].b.x0;}
      if(span<target.width+target.aisle-.001)continue;
      const b=row[at].b,bay=P.rect(b.x0,b.y0,b.x0+target.width,b.y1),access=P.rect(b.x0+target.width,b.y0,b.x0+target.width+target.aisle,b.y1),slots=P.union(row.slice(at,end+1).map(r=>shapes[r.i]));
      if(P.regionArea(P.difference(P.union(bay,access),slots))>.02)continue;
      for(let i=at;i<=end;i++)used.add(row[i].i);
      special.push(bay[0]);accessAisles.push(access[0]);
    }
  }
  const regular=shapes.filter((_,i)=>!used.has(i)),bays=[...special,...regular],tags=bays.map((_,i)=>({kind:i<special.length?'accessible':'regular',ev:false}));
  const ev=Math.min(target.ev,regular.length);for(let i=0;i<ev;i++)tags[special.length+i]={kind:'ev',ev:true};
  return {bays,tags,accessAisles,summary:{accessible:special.length,ev,accessibleTarget:target.accessible,evTarget:target.ev,missingAccessible:target.accessible-special.length,missingEV:target.ev-ev,capacityLost:shapes.length-bays.length}};
}

export function allocationCSV(layout) {
  const multi=!!layout.bayLotNames;const rows=[['Bay','Category','Area_m2','Centre_X_m','Centre_Y_m',...(multi?['Area']:[])]];const name=v=>'"'+String(v).replace(/^(\s*[=+@-]|[\t\r\n])/,"'$1").replaceAll('"','""')+'"';
  layout.bays.forEach((s,i)=>{const c=P.regionCentroid([s]);rows.push([i+1,layout.bayTags?.[i]?.kind||'regular',P.regionArea([s]).toFixed(2),c[0].toFixed(3),c[1].toFixed(3),...(multi?[name(layout.bayLotNames[i])]:[])]);});
  return rows.map(r=>r.join(',')).join('\r\n');
}
