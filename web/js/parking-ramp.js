// Concept ramp between the platform and the first basement. Inclination 1:n
// uses horizontal run (not sloping surface length).
export function rampDimensions(parking) {
  const width=parking.ramp_width??7,ratio=parking.ramp_ratio??7,landing=parking.ramp_landing??3,drop=parking.basement_h,transition=parking.ramp_transition??0;
  if(![width,ratio,landing,drop,transition].every(Number.isFinite)||width<=0||ratio<=0||drop<=0||landing<0||transition<0||transition>20)throw new Error('Use positive ramp width, inclination ratio and basement height, with nonnegative landings and transitions up to 20 m.');
  const run=drop*ratio-transition,length=run+2*transition+2*landing;
  if(run<0)throw new Error('The transitions are too long for this drop and inclination.');
  const result={width,ratio,landing,drop,transition,run,slopeRun:run+2*transition,length,grade:100/ratio};
  const xs=[0,landing];
  if(transition){const n=Math.ceil(transition/.25);for(let i=1;i<=n;i++)xs.push(landing+transition*i/n);xs.push(landing+transition+run);for(let i=1;i<=n;i++)xs.push(landing+transition+run+transition*i/n);}else xs.push(landing+run);
  xs.push(length);result.profile=xs.map(x=>[x,rampElevation(result,x)]);
  result.slopeLength=result.profile.slice(1).reduce((s,p,i)=>s+Math.hypot(p[0]-result.profile[i][0],p[1]-result.profile[i][1]),0)-2*landing;
  return result;
}

export function rampElevation(d,x) {
  let s=x-d.landing;const t=d.transition||0,g=1/d.ratio;
  if(s<=0)return 0;
  if(t&&s<t)return -g*s*s/(2*t);
  s-=t;if(s<d.run)return -g*(t/2+s);
  s-=d.run;if(t&&s<t)return -g*(t/2+d.run+s-s*s/(2*t));
  return -d.drop;
}

export function rampClearance(parking,d) {
  if(!parking.ramp_clearance_check)return {enabled:false};
  const length=parking.vehicle_length??4.8,wheelbase=parking.vehicle_wheelbase??2.8,ground=parking.vehicle_ground??.15,margin=parking.vehicle_bottom_margin??.03,height=parking.vehicle_height??1.8,headroom=parking.ramp_headroom??2.4,roofMargin=parking.vehicle_roof_margin??.2;
  if(![length,wheelbase,ground,margin,height,headroom,roofMargin].every(Number.isFinite)||length<2||length>15||wheelbase<1||wheelbase>length||ground<=0||ground>1||margin<0||margin>.5||height<.5||height>5||headroom<=0||headroom>10||roofMargin<0||roofMargin>1)throw new Error('Use a valid body length/wheelbase, ground clearance, height and clearance margins.');
  const step=Math.max(.1,(d.length+length)/3000);let minimum=Infinity,samples=0;
  for(let x=-length/2;x<=d.length+length/2+1e-8;x+=step){
    const rear=rampElevation(d,x-wheelbase/2),front=rampElevation(d,x+wheelbase/2),slope=(front-rear)/wheelbase;
    for(let j=0;j<=Math.ceil(length/.1);j++){const dx=-length/2+length*j/Math.ceil(length/.1),bottom=rear+(dx+wheelbase/2)*slope+ground-margin;minimum=Math.min(minimum,bottom-rampElevation(d,x+dx));}samples++;
  }
  const roofClearance=headroom-height-roofMargin;
  return {enabled:true,samples,step,minimumBottom:minimum,bottomPass:minimum>=-.001,declaredHeadroomPass:roofClearance>=0,roofClearance,headroom,height,wheelbase,ground,margin,roofMargin};
}
