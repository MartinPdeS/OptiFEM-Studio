import * as T from "three";
import type {Vec} from "./layers";

export type FlowLine = {
  points: Vec[];
  colors: T.Color[];
  seconds?: number[];
};
export type FlowStyle = "Traces" | "Particles" | "Smoke" | "Ribbons" | "Arrows";

/** Resample nonuniform time series once. Continuous emitters wrap each path
 * independently. Untimed paths use sample order for direction only. */
export function transportSamples(line: FlowLine, count: number) {
  const {points,colors,seconds}=line;
  const n=points.length;
  if(n<2 || !Number.isInteger(count) || count<2 || count>4096 ||
    (colors.length!==1 && colors.length!==n) ||
    (seconds && (seconds.length!==n || seconds.some((v,i)=>!Number.isFinite(v) || (i>0 && v<=seconds[i-1])))))
    throw RangeError("Invalid trajectory samples");
  const duration=seconds ? seconds[n-1]-seconds[0] : 1;
  let j=0;
  const samples=new Float32Array(count*6);
  for(let i=0;i<count;i++){
    const u=i/(count-1);
    let f=u*(n-1);
    if(seconds){
      const t=seconds[0]+u*duration;
      while(j<n-2 && seconds[j+1]<t)j++;
      f=(t-seconds[j])/(seconds[j+1]-seconds[j]);
    }else{
      j=Math.min(n-2,Math.floor(f)); f-=j;
    }
    const a=points[j],b=points[j+1];
    for(let k=0;k<3;k++)samples[i*6+k]=a[k]+(b[k]-a[k])*f;
    const c=colors.length===1 ? colors[0] : colors[j].clone().lerp(colors[j+1],f);
    c.toArray(samples,i*6+3);
  }
  return {samples,duration};
}

/** GPU playback of integrated paths. No per-particle position uploads. */
export class Transport extends T.Group {
  private phase={value:0};
  private texture?:T.DataTexture;
  constructor(lines:FlowLine[],style:Exclude<FlowStyle,"Traces">,span:number,density:number,alpha=1){
    super();
    if(!lines.length)return;
    if(lines.length>2048 || !(span>0) || !Number.isFinite(density) || density<1 || density>8192)
      throw RangeError("Invalid transport dimensions");
    const width=192;
    const paths=lines.map(line=>transportSamples(line,width));
    if(style==="Ribbons" || style==="Arrows"){
      const positions:number[]=[], colors:number[]=[], times:number[]=[], indices:number[]=[];
      const arrows=style==="Arrows";
      const mesh=arrows?new T.InstancedMesh(new T.ConeGeometry(.004*span,.018*span,8),
        new T.MeshBasicMaterial({transparent:alpha<1,opacity:alpha}),lines.length*8):null;
      const marker=new T.Object3D(),up=new T.Vector3(0,1,0);
      let used=0;
      for(const {samples,duration} of paths){
        const pts=Array.from({length:width},(_,i)=>new T.Vector3().fromArray(samples,6*i));
        if(mesh){
          for(let i=10;i<width-1;i+=24){
            const tangent=pts[i+1].clone().sub(pts[i-1]);
            if(!tangent.lengthSq())continue;
            marker.position.copy(pts[i]);
            marker.quaternion.setFromUnitVectors(up,tangent.normalize());
            marker.updateMatrix();
            mesh.setMatrixAt(used,marker.matrix);
            mesh.setColorAt(used++,new T.Color().fromArray(samples,6*i+3));
          }
        }else{
          const path=new T.CatmullRomCurve3(pts);
          const frames=path.computeFrenetFrames(width-1,false);
          for(let i=0;i<width;i++){
            const start=positions.length/3;
            const fraction=i/(width-1);
            for(const sign of [-1,1]){
              const half=span*.006*sign;
              const lateral=frames.normals[i].clone().multiplyScalar(half);
              positions.push(...path.getPointAt(fraction).add(lateral).toArray());
              const t=path.getUtoTmapping(fraction,0);
              const j=6*Math.round(t*(width-1));
              colors.push(samples[j+3],samples[j+4],samples[j+5]);
              times.push(t,1/duration);
            }
            if(i)indices.push(start-2,start-1,start,start,start-1,start+1);
          }
        }
      }
      if(mesh){mesh.count=used;this.add(mesh);return;}
      const g=new T.BufferGeometry();
      g.setAttribute("position",new T.Float32BufferAttribute(positions,3));
      g.setAttribute("color",new T.Float32BufferAttribute(colors,3));
      g.setAttribute("timing",new T.Float32BufferAttribute(times,2));
      g.setIndex(indices);
      this.add(new T.Mesh(g,new T.ShaderMaterial({
        uniforms:{clock:this.phase,alpha:{value:alpha}},side:T.DoubleSide,transparent:true,depthWrite:false,
        vertexShader:`attribute vec2 timing; attribute vec3 color; varying vec3 tint; varying vec2 uvTime;
          void main(){tint=color;uvTime=timing;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`varying vec3 tint;varying vec2 uvTime;uniform float clock,alpha;
          void main(){
            float beam=pow(1.-fract((clock*uvTime.y-uvTime.x)*6.),3.);
            gl_FragColor=vec4(tint,alpha*(.38+.62*beam));
            #include <colorspace_fragment>
          }`
      })));
      return;
    }
    const data=new Float32Array(width*lines.length*8);
    paths.forEach(({samples,duration},row)=>{
      for(let i=0;i<width;i++){
        const k=(row*width+i)*8;
        data.set(samples.subarray(i*6,i*6+3),k);
        data[k+3]=1/duration;
        data.set(samples.subarray(i*6+3,i*6+6),k+4);
      }
    });
    this.texture=new T.DataTexture(data,width*2,lines.length,T.RGBAFormat,T.FloatType);
    this.texture.needsUpdate=true;
    const n=Math.min(524288,Math.round(density)*lines.length);
    const geo=new T.BufferGeometry();
    geo.setAttribute("position",new T.BufferAttribute(new Float32Array(n*3),3));
    const smoke=style==="Smoke";
    const paint=new T.ShaderMaterial({
      depthWrite:false,transparent:true,
      uniforms:{paths:{value:this.texture},clock:this.phase,span:{value:span},alpha:{value:alpha},mist:{value:smoke}},
      vertexShader:`
        uniform highp sampler2D paths; uniform float clock,span; uniform bool mist;
        varying vec3 tint; varying float weight;
        float noise1(float x){return fract(sin(x)*43758.5453);}
        void main(){
          ivec2 dims=textureSize(paths,0);
          int row=gl_VertexID%dims.y; float id=float(gl_VertexID);
          float t=fract(clock*texelFetch(paths,ivec2(0,row),0).w+fract(float(gl_VertexID/dims.y)*.618034+float(row)*.38197));
          float sampleIndex=t*float(dims.x/2-1);
          int k=int(floor(sampleIndex))*2; float f=fract(sampleIndex);
          vec3 center=mix(texelFetch(paths,ivec2(k,row),0),texelFetch(paths,ivec2(k+2,row),0),f).xyz;
          tint=mix(texelFetch(paths,ivec2(k+1,row),0),texelFetch(paths,ivec2(k+3,row),0),f).rgb;
          if(mist)center+=span*(.005+.028*t)*(vec3(noise1(id),noise1(id+4.),noise1(id+8.))-.5);
          weight=smoothstep(0.,.04,min(t,1.-t));
          gl_Position=projectionMatrix*modelViewMatrix*vec4(center,1.);
          gl_PointSize=mist ? 16.+t*20. : 3.8;
        }`,
      fragmentShader:`varying vec3 tint; varying float weight; uniform bool mist; uniform float alpha;
        void main(){
          vec2 d=gl_PointCoord*2.-1.;float r=dot(d,d); if(r>1.)discard;
          gl_FragColor=vec4(tint,alpha*weight*(mist?.072*exp(-3.8*r):1.-smoothstep(.42,1.,r)));
          #include <colorspace_fragment>
        }`
    });
    const cloud=new T.Points(geo,paint);
    cloud.frustumCulled=false;
    this.add(cloud);
  }
  advance(seconds:number){this.phase.value=seconds;}
  dispose(){
    this.texture?.dispose();
    for(const obj of this.children){
      if(obj instanceof T.Mesh || obj instanceof T.Points){
        obj.geometry.dispose();
        obj.material.dispose();
        if(obj instanceof T.InstancedMesh)obj.dispose();
      }
    }
    this.removeFromParent();
  }
}
