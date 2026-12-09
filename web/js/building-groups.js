import * as P from './poly.js';
import { transformBuilding } from './curves.js';

export const buildingGroup=(alternative,id)=>(alternative.buildingGroups||[]).find(g=>g.members.includes(id));

export function saveBuildingGroup(alternative,id,name,members) {
  const available=new Set(alternative.masses.map(m=>m.id)),groups=alternative.buildingGroups||[];
  if(!id||typeof name!=='string'||!name.trim()||name.trim().length>80)throw new Error('Give the group a name of 1–80 characters.');
  if(!Array.isArray(members)||members.length<2||members.length>100||new Set(members).size!==members.length||members.some(v=>!available.has(v)))throw new Error('Select 2–100 different buildings in this design.');
  if(groups.some(g=>g.id!==id&&g.members.some(v=>members.includes(v))))throw new Error('Remove a building from its existing group before adding it here.');
  return {...alternative,buildingGroups:[...groups.filter(g=>g.id!==id),{id,name:name.trim(),members:members.slice()}]};
}

export function pruneBuildingGroups(alternative) {
  const ids=new Set(alternative.masses.map(m=>m.id));
  return {...alternative,buildingGroups:(alternative.buildingGroups||[]).map(g=>({...g,members:[...new Set(g.members.filter(id=>ids.has(id)))]})).filter(g=>g.members.length>=2)};
}

export function replaceGroupMember(alternative,id,replacements) {
  const next={...alternative,buildingGroups:(alternative.buildingGroups||[]).map(g=>({...g,members:g.members.flatMap(v=>v===id?replacements:[v])}))};
  if(next.buildingGroups.some(g=>g.members.length>100))throw new Error('The split would exceed 100 buildings in a group.');
  return pruneBuildingGroups(next);
}

// Include group peers and supported volumes; a visited set handles shared support.
export function groupTransformIds(alternative,id,riders=()=>[]) {
  const ids=new Set(),pending=[id],available=new Map(alternative.masses.map(m=>[m.id,m]));
  while(pending.length){const current=pending.pop(),m=available.get(current);if(!m||ids.has(current))continue;ids.add(current);pending.push(...(buildingGroup(alternative,current)?.members||[]),...riders(m).map(v=>v.id));}
  return ids;
}

export function groupCentre(alternative,ids) {
  return P.regionCentroid(P.unionAll(alternative.masses.filter(m=>ids.has(m.id)).map(m=>m.shapes)));
}

export function transformBuildingGroup(alternative,id,dx,dy,degrees,riders) {
  if(!buildingGroup(alternative,id))throw new Error('Select a grouped building.');
  if(![dx,dy,degrees].every(Number.isFinite)||Math.abs(dx)>100000||Math.abs(dy)>100000||Math.abs(degrees)>360)throw new Error('Use movement within ±100,000 m and rotation within ±360°.');
  const ids=groupTransformIds(alternative,id,riders),center=groupCentre(alternative,ids),angle=degrees*Math.PI/180;
  const next=structuredClone(alternative);
  next.masses.filter(m=>ids.has(m.id)).forEach(m=>transformBuilding(m,p=>{const q=P.rot(p,center,angle);return [q[0]+dx,q[1]+dy];}));
  return next;
}
