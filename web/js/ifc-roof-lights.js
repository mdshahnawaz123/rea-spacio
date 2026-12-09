// Closed concept opening around a flush roof light, along its slope normal.
// The host's visible roof faces already omit this aperture.
export function roofLightOpening(light,depth=.3) {
  const [a,b,,d]=light.glass,u=b.map((v,i)=>v-a[i]),v=d.map((q,i)=>q-a[i]);
  let n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],length=Math.hypot(...n);
  if(!length||!Number.isFinite(depth)||depth<=0)throw new Error('Roof opening needs a valid face and positive depth.');
  n=n.map(q=>q/length*(n[2]<0?-1:1));
  const bottom=light.glass.map(p=>p.map((q,i)=>q-n[i]*depth/2)),top=light.glass.map(p=>p.map((q,i)=>q+n[i]*depth/2));
  return [bottom.slice().reverse(),top,...bottom.map((p,i)=>{const j=(i+1)%bottom.length;return [p,bottom[j],top[j],top[i]];})];
}
