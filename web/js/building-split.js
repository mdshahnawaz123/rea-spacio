import { sliceEdits,setPlanEdits } from './plan-edits.js';
import { sliceRoomPlans } from './room-choice.js';
import { cutHouse } from './villa-plan.js';
import { sliceFacade } from './facade-rules.js';
import { floorBase,storeyHeight,setFloorOverrides } from './parametric.js';

export function splitBuildingAtFloor(source,floor,id) {
  if(!Number.isInteger(floor)||floor<1||floor>=source.floors)throw new Error('Choose a split floor above ground and below the top floor count.');
  if(!id||id===source.id)throw new Error('The upper volume needs a unique identifier.');
  const lower=structuredClone(source),upper=structuredClone(source),name=source.name||'Building';
  lower.floors=floor;lower.name=name+' · lower';upper.id=id;upper.floors=source.floors-floor;upper.name=name+' · upper';upper.base=floorBase(source,floor);upper.autoBase=false;
  if(lower.details){lower.details.roof='flat';lower.details.roof_lights=false;lower.details.core_roof_access=false;upper.details.ground_height=storeyHeight(source,floor);}
  for(const [m,start,end]of [[lower,0,floor],[upper,floor,source.floors]]){
    if(m===lower)delete m.roof;      // the roof stays on top
    delete m.typeId;delete m.templateId;delete m.templatePlacement;
    setPlanEdits(m,sliceEdits(source,start,end));
    if(source.roomPlans){const kept=sliceRoomPlans(source,start,end);if(kept.length)m.roomPlans=kept;else delete m.roomPlans;}
    if(source.facade)m.facade=sliceFacade(source.facade,start,end);
    const overrides={};for(let k=start;k<end;k++)if(source.floorOverrides?.[k])overrides[k-start]=structuredClone(source.floorOverrides[k]);setFloorOverrides(m,overrides);
    if(m.doorPlan){m.doorPlan.doors=m.doorPlan.doors.filter(d=>d.floor>=start&&d.floor<end).map(d=>({...d,floor:d.floor-start}));if(!m.doorPlan.doors.some(d=>d.id===m.entryDoorId))delete m.entryDoorId;}
    if(m.corePlan){
      const partition=items=>items.filter(v=>v.from<end&&(v.to??source.floors-1)>=start).map(v=>({...v,from:Math.max(start,v.from)-start,to:v.to==null?null:Math.min(end-1,v.to)-start}));
      m.corePlan.cores=partition(m.corePlan.cores);m.corePlan.routes=partition(m.corePlan.routes);
    }
  }
  cutHouse(source,lower,upper,floor);
  return {lower,upper};
}
