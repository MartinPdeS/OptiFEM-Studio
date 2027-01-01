import * as T from "three";
import type {Pose} from "./camera";
import type {Vec} from "./layers";

/** Velocity gradient rows are velocity components, columns are x, y, z.
 * Conventional Q = (||Omega||² - ||S||²) / 2. */
export function velocityInvariants(g:ArrayLike<number>){
  if(g.length!==9)throw RangeError("Expected a 3 by 3 velocity gradient");
  const curl:Vec=[g[7]-g[5],g[2]-g[6],g[3]-g[1]];
  return {curl,vorticity:Math.hypot(...curl),q:-.5*(g[0]**2+g[4]**2+g[8]**2)-g[1]*g[3]-g[2]*g[6]-g[5]*g[7]};
}

/** Symmetric line integral convolution in pixel coordinates. Zero and
 * missing samples terminate the kernel, including at the mesh boundary. */
export function lineConvolution(width:number,height:number,xy:Float32Array,radius=12){
  if(![width,height,radius].every(Number.isInteger)||width<1||height<1||radius<1||radius>64||xy.length!==width*height*2)
    throw RangeError("Invalid LIC grid");
  const bytes=new Uint8Array(width*height*4);
  const noise=new Float32Array(width*height);
  for(let i=0;i<noise.length;i++){
    let seed=(Math.imul(i,747796405)+2891336453)>>>0;
    seed=Math.imul((seed>>>((seed>>>28)+4))^seed,277803737);
    noise[i]=(((seed>>>22)^seed)>>>0)/4294967296;
  }
  for(let i=0;i<noise.length;i++){
    let sum=0,weight=0;
    for(const sign of [-1,1]){
      let x=i%width+.5,y=Math.floor(i/width)+.5;
      for(let j=0;j<=radius;j++){
        if(x<0||x>=width||y<0||y>=height)break;
        const k=Math.floor(x)+Math.floor(y)*width;
        const a=xy[k*2],b=xy[k*2+1],len=Math.hypot(a,b);
        if(!Number.isFinite(len)||!len)break;
        const w=j===0?.5:1-j/(radius+1);
        sum+=w*noise[k];weight+=w;
        x+=sign*a/len;y+=sign*b/len;
      }
    }
    if(weight){
      const v=T.MathUtils.clamp(Math.round(128+650*(sum/weight-.5)),0,255);
      bytes.fill(v,i*4,i*4+3);bytes[i*4+3]=255;
    }
  }
  return bytes;
}

export type SceneKey={time:number; pose:Pose; opacity:number; section:number};
export function sampleScene(keys:SceneKey[],time:number){
  if(!keys.length || !Number.isFinite(time) || keys.some((k,i)=>!Number.isFinite(k.time)||i>0&&k.time<=keys[i-1].time))
    throw RangeError("Expected ordered scene keys");
  const end=keys.findIndex(k=>k.time>=time);
  if(end<1)return keys[end===0?0:keys.length-1];
  const a=keys[end-1],b=keys[end];
  const t=T.MathUtils.smoothstep(time,a.time,b.time);
  const direction=(p:Pose)=>new T.Vector3().copy(p.eye).sub(p.center);
  const orientation=(p:Pose)=>new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(direction(p),new T.Vector3(),new T.Vector3().copy(p.up)));
  const rotation=orientation(a.pose).slerp(orientation(b.pose),t);
  const distance=T.MathUtils.lerp(direction(a.pose).length(),direction(b.pose).length(),t);
  const center=new T.Vector3().copy(a.pose.center).lerp(b.pose.center,t);
  const eye=new T.Vector3(0,0,distance).applyQuaternion(rotation).add(center);
  const up=new T.Vector3(0,1,0).applyQuaternion(rotation);
  return {time,pose:{eye,up,center,projection:a.pose.projection},
    section:T.MathUtils.lerp(a.section,b.section,t),opacity:T.MathUtils.lerp(a.opacity,b.opacity,t)};
}

export const finishes={
  Aluminum:[0xb6c4d2,.73,.33],Titanium:[0x8494a2,.78,.26],Copper:[0xc57948,.78,.36],
  Ceramic:[0xe3e8f4,.04,.48],Glass:[0x9de0f7,.06,.12]
} as const;
export type Finish=keyof typeof finishes;
export const environments=["None","Wind tunnel","Optical laboratory","Electronics laboratory","Thermal chamber","Anechoic chamber","Mechanical test bench","Cleanroom","Publication studio"] as const;
export type Environment=typeof environments[number];

/** Instanced presentation scenery in normalized units. Z is vertical. */
export class Backdrop extends T.Group{
  constructor(name:Environment,domain:Vec,opacity:number){
    super();
    if(name==="None")return;
    const span=Math.max(...domain);
    this.scale.setScalar(span);
    this.position.z=-domain[2]/2-.025*span;
    const boxes=new Map<number,T.Matrix4[]>();
    const block=(color:number,x:number,y:number,z:number,w:number,d:number,h:number)=>{
      if(!boxes.has(color))boxes.set(color,[]);
      boxes.get(color)!.push(new T.Matrix4().makeScale(w,d,h).setPosition(x,y,z));
    };
    const white=name==="Cleanroom"||name==="Publication studio";
    const base=white?0xe1e7ef:0x28394d,metal=white?0xa4b4c6:0x586e85;
    block(base,0,0,-.045,1.64,1.44,.09);
    if(name!=="Publication studio"){
      for(let i=-6;i<=6;i++){
        block(metal,i*.12,0,.001,.002,1.42,.002);
        block(metal,0,i*.108,.001,1.62,.002,.002);
      }
    }
    if(name==="Wind tunnel"){
      for(const x of [-.78,.78]){
        for(const y of [-.63,.63])block(metal,x,y,.59,.065,.065,1.18);
        block(metal,x,0,1.18,.065,1.32,.06);
        for(let i=-5;i<=5;i++)block(0x67c7dd,x,i*.115,.58,.008,.004,1.14);
      }
    }else if(name==="Optical laboratory"){
      for(let x=-15;x<=15;x++)for(let y=-13;y<=13;y++)
        block(0x0b1528,x*.05,y*.05,.004,.013,.013,.006);
      for(const x of [-.665,.665]){
        block(metal,x,0,.18,.04,.04,.36);
        block(0x65c0cf,x,0,.4,.055,.25,.25);
        block(metal,x,0,.032,.17,.22,.06);
      }
    }else if(name==="Mechanical test bench"){
      for(const x of [-.71,.71]){
        block(metal,x,0,.66,.09,.16,1.32);
        for(let i=0;i<=12;i++)block(0xf7b74a,x,-.083,.07+i*.095,.05,.01,.008);
      }
      block(metal,0,0,1.28,1.53,.2,.1);
      block(0xa6bacd,0,0,1.165,.23,.22,.13);
    }else if(name!=="Publication studio"){
      block(base,0,.715,.61,1.64,.04,1.22);
      if(name==="Anechoic chamber"){
        const wedges=new T.InstancedMesh(new T.ConeGeometry(.068,.135,4),new T.MeshStandardMaterial({color:0x495a75,transparent:opacity<1,opacity}),192);
        for(let i=0;i<192;i++)wedges.setMatrixAt(i,new T.Matrix4().makeRotationZ(Math.PI/4).setPosition((i%16-7.5)*.1,.625,(Math.floor(i/16)+.5)*.1));
        this.add(wedges);
      }else if(name==="Electronics laboratory"){
        block(0x146353,0,0,.006,1.5,1.25,.01);
        for(let i=0;i<20;i++){
          block(0xd6a256,(i-9.5)*.068,-.49,.015,.022,.265,.006);
          block(0x0b1c2d,(i-9.5)*.068,.55,.055,.042,.09,.105);
        }
      }else{
        for(let i=-3;i<=3;i++){
          block(metal,i*.224,.685,.61,.006,.02,1.2);
          for(let j=0;j<8;j++)block(white?0xd4eafc:0xed8956,i*.224,.655,.76+j*.045,.17,.018,.019);
        }
      }
    }
    const geometry=new T.BoxGeometry();
    for(const [color,matrices] of boxes){
      const mesh=new T.InstancedMesh(geometry,new T.MeshStandardMaterial({color,transparent:opacity<1,opacity,depthWrite:opacity===1}),matrices.length);
      matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
      mesh.receiveShadow=true;
      this.add(mesh);
    }
    const key=new T.DirectionalLight(0xfffaf0,2.1);
    key.position.set(1,-2,3);
    this.add(key,new T.HemisphereLight(0xd4e7ff,0x94a2b3,1.4));
  }
  dispose(){
    for(const item of this.children)if(item instanceof T.InstancedMesh){
      item.geometry.dispose();(item.material as T.Material).dispose();item.dispose();
    }
    this.removeFromParent();
  }
}
