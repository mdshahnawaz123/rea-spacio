import { transformBuilding } from './curves.js';

// A fixed placement array. Each copy remains an independently editable building.
export function buildingArray(source,columns,rows,spacingX,spacingY,id) {
  if(!Number.isInteger(columns)||!Number.isInteger(rows)||columns<1||rows<1||columns*rows>100)throw new Error('Use 1–100 total buildings, including the original.');
  if(![spacingX,spacingY].every(Number.isFinite)||(columns>1&&Math.abs(spacingX)<.1)||(rows>1&&Math.abs(spacingY)<.1))throw new Error('Use at least 0.1 m spacing in each repeated direction.');
  const copies=[],ids=new Set([source.id]);
  for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
    if(!x&&!y)continue;
    const copy=structuredClone(source);copy.id=id();
    if(!copy.id||ids.has(copy.id))throw new Error('Each building needs a unique identifier.');
    ids.add(copy.id);copy.name=(source.name||'Building')+` · ${x+1},${y+1}`;
    transformBuilding(copy,p=>[p[0]+x*spacingX,p[1]+y*spacingY]);copies.push(copy);
  }
  return copies;
}

// A saved grid references its source and member IDs within one alternative.
// Regeneration is explicit so intermediate source edits never overwrite copies.
export function regenerateBuildingArray(alternative,sourceId,settings,id) {
  const source=alternative.masses.find(m=>m.id===sourceId);
  if(!source)throw new Error('The array source building no longer exists.');
  const groups=alternative.buildingArrays||[],previous=groups.find(g=>g.sourceId===sourceId);
  if(groups.some(g=>g.sourceId!==sourceId&&g.members.some(m=>m.id===sourceId)))throw new Error('Detach this array before using a member as another array source.');
  const {columns,rows,spacingX,spacingY}=settings,oldIds=new Set(previous?.members.map(m=>m.id)||[]),others=alternative.masses.filter(m=>!oldIds.has(m.id)),occupied=new Set(others.map(m=>m.id));
  let x=0,y=0;
  const copies=buildingArray(source,columns,rows,spacingX,spacingY,()=>{
    x++;if(x===columns){x=0;y++;}
    const existing=previous?.members.find(m=>m.x===x&&m.y===y),next=existing?.id||id();
    if(occupied.has(next))throw new Error('Array identifiers conflict with another building.');
    occupied.add(next);return next;
  });
  const members=copies.map((m,i)=>{const slot=i+1;return {id:m.id,x:slot%columns,y:Math.floor(slot/columns)};}),group={sourceId,columns,rows,spacingX,spacingY,members};
  return {...alternative,masses:[...others,...copies],buildingArrays:[...groups.filter(g=>g!==previous),group]};
}

export function detachBuildingArray(alternative,sourceId) {
  return {...alternative,buildingArrays:(alternative.buildingArrays||[]).filter(g=>g.sourceId!==sourceId)};
}
