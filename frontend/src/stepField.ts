export type Displacements={nodes:number[];real:number[][];imaginary:number[][]};
export type StepView={motion?:Displacements;points:number[][];faces:number[][];field:number[];lo:number;hi:number};

export function projectStepField({points,motion,hi}:StepView, angle:number,w:number,h:number,phase:number,amplitude:number) {
  const c=Math.cos(angle*Math.PI/180), s=Math.sin(angle*Math.PI/180);
  const pts=points.map(([x,y,z])=>[c*x-s*y,0.5*(s*x+c*y)-0.866*z,0.866*(s*x+c*y)+0.5*z]);
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const [x,y] of pts) {
    x0=Math.min(x0,x); x1=Math.max(x1,x);
    y0=Math.min(y0,y); y1=Math.max(y1,y);
  }
  const span=Math.min(x1-x0,y1-y0);
  const margin=motion ? .12*span : 0;
  const k=Math.min((w-52)/(x1-x0+2*margin),(h-48)/(y1-y0+2*margin));
  // Fix framing to the undeformed coordinates through the entire cycle.
  if(motion && amplitude && hi>0){
    const scale=span*amplitude/(100*hi);
    const re=scale*Math.cos(phase), im=-scale*Math.sin(phase);
    motion.nodes.forEach((node,i)=>{
      const [x,y,z]=motion.real[i].map((v,j)=>re*v+im*motion.imaginary[i][j]);
      pts[node][0]+=c*x-s*y;
      pts[node][1]+=.5*(s*x+c*y)-.866*z;
      pts[node][2]+=.866*(s*x+c*y)+.5*z;
    });
  }
  return pts.map(([x,y,z])=>[w/2+(x-(x0+x1)/2)*k,h/2+(y-(y0+y1)/2)*k,z*k]);
}

/** Rasterize the linear nodal field using orthographic depth and barycentric weights. */
export function drawStepField(ctx:CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D, points:number[][], faces:number[][],
  values:number[], lo:number, hi:number) {
  const {width:w,height:h}=ctx.canvas;
  const depth=new Float64Array(w*h).fill(-Infinity);
  const image=ctx.createImageData(w,h);
  const palette=[[45,105,227],[43,199,217],[250,243,173],[249,148,63],[222,48,55]];
  for(const [a,b,c,,,other] of faces){
    if(other!==undefined)continue; // Internal bonded face
    const [x,y,z]=points[a], [x1,y1,z1]=points[b], [x2,y2,z2]=points[c];
    const ux=x1-x, uy=y1-y, vx=x2-x, vy=y2-y;
    const det=ux*vy-uy*vx;
    if(Math.abs(det)<1e-10)continue;
    const nx=uy*(z2-z)-(z1-z)*vy, ny=(z1-z)*vx-ux*(z2-z);
    const shade=0.61+0.39*Math.abs(0.35*nx+0.35*ny+0.868*det)/Math.hypot(nx,ny,det);
    const left=Math.ceil(Math.min(x,x1,x2)), right=Math.floor(Math.max(x,x1,x2));
    const top=Math.ceil(Math.min(y,y1,y2)), bottom=Math.floor(Math.max(y,y1,y2));
    for(let py=top;py<=bottom;py++)for(let px=left;px<=right;px++){
      const u=((px-x)*vy-(py-y)*vx)/det, v=(ux*(py-y)-uy*(px-x))/det;
      if(u<0 || v<0 || u+v>1)continue;
      const i=py*w+px;
      const d=z+u*(z1-z)+v*(z2-z);
      if(d<=depth[i])continue;
      depth[i]=d;
      const value=values[a]+u*(values[b]-values[a])+v*(values[c]-values[a]);
      const t=lo===hi?2:Math.max(0,Math.min(4,4*(value-lo)/(hi-lo)));
      const j=Math.min(3,Math.floor(t));
      for(let k=0;k<3;k++)image.data[4*i+k]=shade*(palette[j][k]*(j+1-t)+palette[j+1][k]*(t-j));
      image.data[4*i+3]=255;
    }
  }
  ctx.putImageData(image,0,0);
}
