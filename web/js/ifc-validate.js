// Dependency-free checks for REA's IFC facade export. This is not a full EXPRESS/MVD validator.
function split(text,separator) {
  const parts=[];let start=0,depth=0,quoted=false;
  for(let i=0;i<text.length;i++) {
    if(text[i]==="'"){if(quoted&&text[i+1]==="'"){i++;continue;}quoted=!quoted;continue;}
    if(quoted)continue;
    if(text[i]==='(')depth++;if(text[i]===')')depth--;
    if(depth<0)throw new Error('Unbalanced STEP parentheses.');
    if(text[i]===separator&&depth===0){parts.push(text.slice(start,i).trim());start=i+1;}
  }
  if(quoted||depth)throw new Error('Unterminated STEP string or list.');
  if(text.slice(start).trim())parts.push(text.slice(start).trim());return parts;
}
const refs=text=>[...text.replace(/'(?:[^']|'')*'/g,"''").matchAll(/#(\d+)/g)].map(m=>Number(m[1]));
export function inspectIFC(text) {
  const records=new Map(),errors=[],statements=split(text,';');let data=false,schema=false;
  for(const line of statements){if(/^FILE_SCHEMA\(\('IFC4'\)\)$/i.test(line))schema=true;if(line==='DATA'){data=true;continue;}if(line==='ENDSEC'){data=false;continue;}if(!data)continue;
    const m=line.match(/^#(\d+)\s*=\s*(\w+)\s*\(([\s\S]*)\)$/);if(!m){errors.push('Malformed DATA record.');continue;}
    const id=Number(m[1]);if(records.has(id))errors.push(`Duplicate #${id}.`);records.set(id,{id,type:m[2].toUpperCase(),args:split(m[3],','),body:m[3]});
  }
  if(statements[0]!=='ISO-10303-21'||!statements.includes('END-ISO-10303-21')||data)errors.push('Incomplete STEP envelope/DATA section.');
  if(!schema)errors.push('Expected IFC4 schema.');if(!records.size)errors.push('No IFC records.');
  const all=type=>[...records.values()].filter(r=>r.type===type),ref=(token,type)=>{const id=refs(token||'')[0],r=records.get(id);if(!r||(type&&r.type!==type)){errors.push(`Expected ${type||'record'} at ${token}.`);return null;}return r;};
  const counts={};for(const r of records.values()){counts[r.type]=(counts[r.type]||0)+1;for(const id of refs(r.body))if(!records.has(id))errors.push(`Missing reference #${id} from #${r.id}.`);}
  const arity={IFCWALL:9,IFCDOOR:13,IFCWINDOW:13,IFCOPENINGELEMENT:9,IFCCIVILELEMENT:8,IFCGEOGRAPHICELEMENT:9,IFCRELVOIDSELEMENT:6,IFCRELFILLSELEMENT:6,IFCLOCALPLACEMENT:2,IFCAXIS2PLACEMENT3D:3,IFCEXTRUDEDAREASOLID:4,IFCRELCONTAINEDINSPATIALSTRUCTURE:6,IFCGRID:11,IFCGRIDAXIS:3,IFCZONE:6,IFCRELASSIGNSTOGROUP:7};
  for(const r of records.values())if(arity[r.type]&&r.args.length!==arity[r.type])errors.push(`Wrong attribute count for ${r.type} #${r.id}.`);
  for(const r of all('IFCEXTRUDEDAREASOLID'))if(!(Number(r.args[3])>0&&Number.isFinite(Number(r.args[3]))))errors.push(`Invalid extrusion depth #${r.id}.`);
  for(const type of ['IFCCARTESIANPOINT','IFCDIRECTION'])for(const r of all(type)) {
    const values=r.args[0]?.match(/^\((.*)\)$/)?.[1].split(',').map(Number)||[];
    if(![2,3].includes(values.length)||!values.every(Number.isFinite)||(type==='IFCDIRECTION'&&!values.some(v=>v!==0)))errors.push(`Invalid coordinates/direction #${r.id}.`);
  }
  const roots=new Set(['IFCPROJECT','IFCSITE','IFCBUILDING','IFCBUILDINGSTOREY','IFCWALL','IFCSLAB','IFCSPACE','IFCROOF','IFCDOOR','IFCWINDOW','IFCOPENINGELEMENT','IFCCIVILELEMENT','IFCGEOGRAPHICELEMENT','IFCPROPERTYSET','IFCRELAGGREGATES','IFCRELDEFINESBYPROPERTIES','IFCRELCONTAINEDINSPATIALSTRUCTURE','IFCRELVOIDSELEMENT','IFCRELFILLSELEMENT','IFCCOLUMN','IFCSTAIR','IFCTRANSPORTELEMENT','IFCGRID','IFCZONE','IFCRELASSIGNSTOGROUP']),guids=new Set();
  for(const r of records.values())if(roots.has(r.type)){const guid=r.args[0];if(!/^'[0-3][0-9A-Za-z_$]{21}'$/.test(guid)||guids.has(guid))errors.push(`Invalid/duplicate GlobalId #${r.id}.`);guids.add(guid);}
  const contained=new Map();
  for(const r of all('IFCRELCONTAINEDINSPATIALSTRUCTURE')){const st=ref(r.args[5]);if(st&&!['IFCBUILDINGSTOREY','IFCSITE'].includes(st.type))errors.push(`Expected IFCBUILDINGSTOREY or IFCSITE at ${r.args[5]}.`);for(const id of refs(r.args[4]||'')){if(!contained.has(id))contained.set(id,[]);contained.get(id).push(st?.id);}}
  const voids=all('IFCRELVOIDSELEMENT'),fills=all('IFCRELFILLSELEMENT');
  const group=(rows,index)=>{const map=new Map();for(const r of rows){const key=r.args[index];if(!map.has(key))map.set(key,[]);map.get(key).push(r);}return map;};
  const voidByOpening=group(voids,5),fillByOpening=group(fills,4),fillByWindow=group(fills,5);
  const openingHost=token=>{const host=ref(token);if(host&&!['IFCWALL','IFCROOF'].includes(host.type))errors.push('Opening host must be an exported wall or roof.');return host;};
  for(const r of voids){openingHost(r.args[4]);ref(r.args[5],'IFCOPENINGELEMENT');}
  for(const r of fills){ref(r.args[4],'IFCOPENINGELEMENT');const product=ref(r.args[5]);if(product&&!['IFCWINDOW','IFCDOOR'].includes(product.type))errors.push('Opening filling must be a window or door.');}
  for(const opening of all('IFCOPENINGELEMENT')) {
    const hosts=voidByOpening.get(`#${opening.id}`)||[],fill=fillByOpening.get(`#${opening.id}`)||[];
    if(hosts.length!==1)errors.push(`Opening #${opening.id} needs one wall or roof host.`);
    if(fill.length!==1)errors.push(`Opening #${opening.id} needs one window/door filling.`);
    if(contained.has(opening.id))errors.push(`Opening #${opening.id} must not be spatially contained.`);
    const host=hosts[0]&&openingHost(hosts[0].args[4]),pl=ref(opening.args[5],'IFCLOCALPLACEMENT');
    if(host&&pl&&pl.args[0]!==host.args[5])errors.push(`Opening #${opening.id} placement must follow its host.`);
  }
  for(const win of [...all('IFCWINDOW'),...all('IFCDOOR')]) {
    if(![win.args[8],win.args[9]].every(v=>Number(v)>0&&Number.isFinite(Number(v))))errors.push(`${win.type==='IFCDOOR'?'Door':'Window'} #${win.id} needs positive height/width.`);
    const fill=fillByWindow.get(`#${win.id}`)||[];if(fill.length!==1){errors.push(`${win.type==='IFCDOOR'?'Door':'Window'} #${win.id} needs one filling relationship.`);continue;}
    const opening=ref(fill[0].args[4],'IFCOPENINGELEMENT'),pl=ref(win.args[5],'IFCLOCALPLACEMENT');
    if(opening&&pl&&pl.args[0]!==opening.args[5])errors.push(`${win.type==='IFCDOOR'?'Door':'Window'} #${win.id} placement must follow its opening.`);
    const hostRel=opening&&voidByOpening.get(`#${opening.id}`)?.[0],host=hostRel&&openingHost(hostRel.args[4]);
    if(contained.get(win.id)?.length!==1||!host||contained.get(host.id)?.length!==1||contained.get(win.id)?.[0]!==contained.get(host.id)?.[0])errors.push(`${win.type==='IFCDOOR'?'Door':'Window'} #${win.id} and its host need the same single storey.`);
  }
  for(const pl of all('IFCLOCALPLACEMENT')){const seen=new Set([pl.id]);let parent=pl.args[0];while(parent&&parent!=='$'){const next=ref(parent,'IFCLOCALPLACEMENT');if(!next)break;if(seen.has(next.id)){errors.push(`Placement cycle at #${pl.id}.`);break;}seen.add(next.id);parent=next.args[0];}}
  return {valid:errors.length===0,errors:[...new Set(errors)],counts,records};
}
export function assertIFC(text) {const report=inspectIFC(text);if(!report.valid)throw new Error('IFC export check failed: '+report.errors.slice(0,3).join(' '));return report;}
