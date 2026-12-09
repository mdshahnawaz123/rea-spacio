// Building-specific facade stations, measured along the same paths as windows.
export const doorSource = m => m.footprintPreset?.kind || (m.pathDefinition?'path':m.outline?'outline':'custom');
export function doorPlanState(m,paths,heights,slab) {
  const plan=m.doorPlan,doors=[],issues=[];
  if(!plan)return {doors,issues};
  if(!m.details||plan.facadeCount!==paths.length||plan.source!==doorSource(m)||!Array.isArray(plan.doors))return {doors,issues:['Door facade references changed. Remove or recreate the door plan.']};
  const ids=new Set();
  for(const [i,d] of plan.doors.entries()) {
    const path=paths[d.facade],label=`Door ${i+1}`;
    if(!d.id||ids.has(d.id)||!Number.isInteger(d.floor)||d.floor<0||d.floor>=heights.length||!Number.isInteger(d.facade)||!path||![d.distance,d.width,d.height].every(Number.isFinite)||d.width<.7||d.width>4||d.height<1.8||d.height>4||d.height>heights[d.floor]-slab-.1||d.distance-d.width/2<.15||d.distance+d.width/2>path.length-.15){issues.push(`${label}: use a valid floor/facade, width 0.7–4 m, height 1.8–4 m and keep clear of corners and the slab above.`);continue;}
    ids.add(d.id);
    if(doors.some(v=>v.floor===d.floor&&v.facade===d.facade&&Math.abs(v.distance-d.distance)<(v.width+d.width)/2+.05)){issues.push(`${label}: overlaps another door.`);continue;}
    doors.push(d);
  }
  if(plan.doors.length>64)issues.push('Use at most 64 facade doors per building.');
  return {doors,issues};
}
export function setDoorPlan(m,plan,paths,heights,slab) {
  const candidate={...m,doorPlan:plan},state=doorPlanState(candidate,paths,heights,slab);
  if(state.issues.length)throw new Error(state.issues[0]);
  m.doorPlan=structuredClone(plan);return m;
}
