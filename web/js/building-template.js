import * as P from './poly.js';
import { transformBuilding } from './curves.js';

export function saveBuildingTemplate(m,id,name) {
  if(!name.trim()||!id)throw new Error('Give the template a name.');
  const building=structuredClone(m),center=P.regionCentroid(building.shapes);
  transformBuilding(building,p=>[p[0]-center[0],p[1]-center[1]]);
  delete building.id;delete building.typeId;delete building.templateId;delete building.templatePlacement;
  return {id,name:name.trim(),building};
}

export function placeBuildingTemplate(template,center,id,linked=false) {
  if(!id||center.length!==2||!center.every(Number.isFinite))throw new Error('Choose a valid placement point.');
  const building=structuredClone(template.building);
  building.id=id;building.name=template.name;delete building.typeId;
  transformBuilding(building,p=>[p[0]+center[0],p[1]+center[1]]);
  if(linked){building.templateId=template.id;building.templatePlacement={center:center.slice(),angle:0};}
  return building;
}

export function linkBuildingTemplate(m,template) {
  delete m.typeId;
  m.templateId=template.id;m.templatePlacement={center:P.regionCentroid(m.shapes),angle:0};
}

// Publishing is explicit: moving an instance never changes its siblings.
export function updateLinkedTemplate(project,source) {
  const template=project.buildingTemplates.find(t=>t.id===source.templateId),placement=source.templatePlacement;
  if(!template||!placement)throw new Error('This building is not linked to a saved template.');
  const building=structuredClone(source),angle=placement.angle,center=placement.center;
  delete building.templateId;delete building.templatePlacement;delete building.id;delete building.typeId;
  transformBuilding(building,p=>P.rot([p[0]-center[0],p[1]-center[1]],[0,0],-angle));
  const replacements=[];
  for(const alt of project.alternatives||[])for(const m of alt.masses||[]){
    if(m.templateId!==template.id)continue;
    if(!m.templatePlacement)throw new Error('A linked building has no placement.');
    const next=structuredClone(building),at=m.templatePlacement;
    transformBuilding(next,p=>{const q=P.rot(p,[0,0],at.angle);return [q[0]+at.center[0],q[1]+at.center[1]];});
    for(const key of ['id','name','base','autoBase','templateId','templatePlacement'])if(Object.hasOwn(m,key))next[key]=structuredClone(m[key]);
    replacements.push([m,next]);
  }
  template.building=building;
  for(const [m,next]of replacements){for(const key of Object.keys(m))delete m[key];Object.assign(m,next);}
  return replacements.length;
}
