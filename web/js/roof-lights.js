// Deterministic roof tiling: omit aperture rectangles, keeping each remaining face convex.
export function roofPanels(frame,strips,d,point) {
  const surfaces=[],lights=[],w=frame.w/2,cos=Math.cos(d.roof_angle*Math.PI/180);
  const quad=(x0,x1,y0,y1,lift=0)=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]].map(([x,y])=>{const p=point(x,y);return [p[0],p[1],p[2]+lift];});
  for(const [slope,[y0,y1]] of strips.entries()) {
    const gabled=d.roof_aperture_style==='gable_dormer',dormer=gabled||d.roof_aperture_style==='dormer',side=dormer?d.dormer_sides:0,outerWidth=d.roof_light_width+2*side;
    const rise=gabled?outerWidth/2*Math.tan(d.dormer_pitch*Math.PI/180):0;
    const depth=dormer?(.15+d.dormer_height+d.dormer_top+rise)/Math.tan(d.roof_angle*Math.PI/180):d.roof_light_length*cos;
    const holes=[],count=Math.min(100,Math.floor(frame.w/Math.max(d.roof_light_spacing,outerWidth+.4)));
    if(d.roof_lights&&depth<y1-y0-.8)for(let j=0;j<count;j++){
      const x=frame.w*((j+.5)/count-.5),a=x-outerWidth/2,b=x+outerWidth/2;
      const uphill=point(0,y1)[2]>point(0,y0)[2]?1:-1,front=uphill>0?y0+(y1-y0)*.2:y1-(y1-y0)*.2;
      const back=front+uphill*depth,c=dormer?Math.min(front,back):(y0+y1-depth)/2,e=dormer?Math.max(front,back):c+depth;
      if(a<-w+.4||b>w-.4)continue;
      if(c<y0+.4||e>y1-.4)continue;
      const backAt=x=>back;
      const hole={a,b,front:dormer?front:c,uphill:dormer?uphill:1,backAt:dormer?backAt:()=>e,split:gabled?x:null};holes.push(hole);const r=Math.min(.06,d.roof_light_width/4),ry=Math.min(.06*cos,depth/4);
      if(dormer){
        const z0=point(0,front)[2],bottom=z0+.15,top=bottom+d.dormer_height,roofTop=top+d.dormer_top,backBottom=front+uphill*(top-z0)/Math.tan(d.roof_angle*Math.PI/180);
        const world=(x,y,z)=>{const p=point(x,y);return [p[0],p[1],z];};
        const vertical=(x0,x1,z1,z2,offset=0)=>[[x0,z1],[x1,z1],[x1,z2],[x0,z2]].map(([x,z])=>world(x,front-uphill*offset,z));
        const prism=(x0,x1,section)=>{const A=section.map(([y,z])=>world(x0,y,z)),B=section.map(([y,z])=>world(x1,y,z));return [A,B.slice().reverse(),...section.map((_,i)=>{const j=(i+1)%section.length;return [A[i],A[j],B[j],B[i]];})];};
        const left=a+side,right=b-side,cheek=[[front,z0],[front,top],[backBottom,top]];
        let walls=[...prism(a,left,cheek),...prism(right,b,cheek),vertical(left,right,z0,bottom)],cap=prism(a,b,[[front,top],[backBottom,top],[back,roofTop],[front,roofTop]]);
        if(gabled){
          const height=x0=>top+rise*(1-Math.abs(x0-x)/(outerWidth/2)),bottomBack=x0=>front+uphill*(height(x0)-z0)/Math.tan(d.roof_angle*Math.PI/180);
          hole.backAt=x0=>front+uphill*(height(x0)+d.dormer_top-z0)/Math.tan(d.roof_angle*Math.PI/180);
          const loft=(x0,x1,section)=>{const A=section(x0).map(([y,z])=>world(x0,y,z)),B=section(x1).map(([y,z])=>world(x1,y,z));return [A,B.slice().reverse(),...A.map((_,i)=>{const j=(i+1)%A.length;return [A[i],A[j],B[j],B[i]];})];};
          const section=x0=>[[front,height(x0)],[bottomBack(x0),height(x0)],[hole.backAt(x0),height(x0)+d.dormer_top],[front,height(x0)+d.dormer_top]];
          cap=[...loft(a,x,section).filter((_,i)=>i!==1),...loft(x,b,section).filter((_,i)=>i!==0)];
          const cheekAt=x0=>[[front,z0],[front,height(x0)],[bottomBack(x0),height(x0)]];
          walls=[...loft(a,left,cheekAt),...loft(right,b,cheekAt),vertical(left,right,z0,bottom),[[left,top],[right,top],[right,height(right)],[x,height(x)],[left,height(left)]].map(([x0,z])=>world(x0,front,z))];
        }
        lights.push({kind:gabled?'gable_dormer':'dormer',slope,width:d.roof_light_width,length:d.dormer_height,depth,topZ:roofTop+rise,rise,
          glass:vertical(left,right,bottom,top,.02),frames:[vertical(left,left+r,bottom,top,.04),vertical(right-r,right,bottom,top,.04),vertical(left+r,right-r,bottom,bottom+r,.04),vertical(left+r,right-r,top-r,top,.04)],
          walls,cap});
      }else lights.push({kind:'flush',slope,width:b-a,length:d.roof_light_length,glass:quad(a,b,c,e,.02),frames:[quad(a,a+r,c,e,.04),quad(b-r,b,c,e,.04),quad(a+r,b-r,c,c+ry,.04),quad(a+r,b-r,e-ry,e,.04)],walls:[],cap:[]});
    }
    const xs=[...new Set([-w,w,...holes.flatMap(h=>[h.a,h.b,...(h.split==null?[]:[h.split])])])].sort((a,b)=>a-b);
    const face=points=>points.map(([x,y])=>point(x,y));
    for(let i=1;i<xs.length;i++){
      const a=xs[i-1],b=xs[i],hole=holes.find(h=>(a+b)/2>h.a&&(a+b)/2<h.b);
      if(!hole){surfaces.push(quad(a,b,y0,y1));continue;}
      const lowA=hole.uphill>0?hole.front:hole.backAt(a),lowB=hole.uphill>0?hole.front:hole.backAt(b),highA=hole.uphill>0?hole.backAt(a):hole.front,highB=hole.uphill>0?hole.backAt(b):hole.front;
      surfaces.push(face([[a,y0],[b,y0],[b,lowB],[a,lowA]]),face([[a,highA],[b,highB],[b,y1],[a,y1]]));
    }
  }
  return {surfaces,lights};
}
