/** Rasterize the linear nodal field using orthographic depth and barycentric weights. */
export function drawStepField(ctx:CanvasRenderingContext2D, points:number[][], faces:number[][],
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
      const t=Math.max(0,Math.min(4,4*(value-lo)/(hi-lo)));
      const j=Math.min(3,Math.floor(t));
      for(let k=0;k<3;k++)image.data[4*i+k]=shade*(palette[j][k]*(j+1-t)+palette[j+1][k]*(t-j));
      image.data[4*i+3]=255;
    }
  }
  ctx.putImageData(image,0,0);
}
