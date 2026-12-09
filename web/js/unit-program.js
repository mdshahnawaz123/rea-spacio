// Project-wide concept unit targets. Bounds guide planning; measured results remain explicit.
export function unitBounds(row) {
  return {share:row.share,area:row.area,minShare:row.minShare??0,maxShare:row.maxShare??100,
    minArea:row.minArea??row.area*.75,maxArea:row.maxArea??row.area*1.35};
}
export function validateUnitMix(mix) {
  let total=0;
  for(const row of Object.values(mix)) {
    const v=unitBounds(row);
    if(!Object.values(v).every(Number.isFinite))throw new Error('Enter finite unit sizes and percentages.');
    if(v.minShare<0||v.maxShare>100||v.minShare>v.share||v.share>v.maxShare)throw new Error('Use 0 ≤ minimum share ≤ target share ≤ maximum share ≤ 100.');
    if(v.minArea<10||v.maxArea>1000||v.minArea>v.area||v.area>v.maxArea)throw new Error('Use 10 ≤ minimum size ≤ target size ≤ maximum size ≤ 1,000 m².');
    total+=v.share;
  }
  if(Math.abs(total-100)>.0001)throw new Error(`Target shares must total 100% (currently ${Math.round(total*100)/100}%).`);
  return mix;
}
export const hasUnitBounds=mix=>Object.values(mix).some(v=>['minShare','maxShare','minArea','maxArea'].some(k=>v[k]!=null));
export function unitProgramReport(D,mix) {
  const homes=[];
  for(const x of D.masses) {
    if(x.floorData)for(const f of x.floorData){if(f.use==='residential')homes.push(...f.layout.units);}
    else if(x.m.use==='residential')for(let k=0;k<x.m.floors;k++)homes.push(...x.layout.units);
  }
  const total=homes.length,targetTotal=Object.values(mix).reduce((t,v)=>t+v.share,0)||1;
  const rows=Object.entries(mix).map(([key,row])=>{
    const b=unitBounds(row),units=homes.filter(u=>u.type===key),count=units.length,share=total?100*count/total:0;
    return {key,...b,target:100*b.share/targetTotal,count,actualShare:share,
      averageArea:count?units.reduce((t,u)=>t+u.area,0)/count:null,
      outsideSize:units.filter(u=>u.area<b.minArea-1e-6||u.area>b.maxArea+1e-6).length,
      shareOK:total?share>=b.minShare-1e-6&&share<=b.maxShare+1e-6:null};
  });
  return {total,rows,configured:hasUnitBounds(mix),outsideSize:rows.reduce((t,r)=>t+r.outsideSize,0),outsideShare:rows.filter(r=>r.shareOK===false).length};
}
