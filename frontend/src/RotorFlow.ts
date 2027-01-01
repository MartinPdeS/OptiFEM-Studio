import * as T from "three";
import {Transport, type FlowLine, type FlowStyle} from "../vendor/scientific-renderer";
import type { VolumeResult } from "./solid";

type Passage=NonNullable<VolumeResult["rotor"]>["stator"];

// The stator traces are integrated in the solved velocity field. Extend
// upstream axially and leave the unresolved moving blade passages empty.
export class RotorFlow extends T.Group {
  private transport?:Transport;
  private rings: {arrows:T.InstancedMesh; path:T.CatmullRomCurve3; seconds:number; phase:{value:number}}[] = [];

  constructor(domain:number[], gas:Record<string,number>, rpm:number, light:boolean, passage?:Passage, room=false, style:FlowStyle="Traces", density=96, opacity=1, side="Both", bandFilter="Both") {
    super();
    const span=domain[0], edge=domain[2]*.55;
    const omega=rpm*Math.PI/30;
    const lines:FlowLine[]=[];
    for(const inlet of [true,false]){
      if(side!=="Both" && side!==(inlet?"Inlet":"Exhaust"))continue;
      const axial=(gas.exitSpeed??145)+(inlet ? gas.axialDrop : 0);
      const color=room ? (inlet?0xffa340:0x32e6ff) : inlet ? (light?0xb74e00:0xffae57) : (light?0x00778c:0x50e6f4);
      for(const band of [0,1]){
        if(bandFilter!=="Both" && bandFilter!==(band?"Outer":"Inner"))continue;
        const trace=inlet && passage?.traces[band];
        const count=trace ? 18 : (band ? 16 : 12);
        let points:T.Vector3[], seconds:number;
        if(trace){
          points=trace.points.map(p=>new T.Vector3(...p));
          const dt=trace.seconds/(points.length-1);
          const extension=(room ? .96*span+points[0].z : .155*span)*1e-6/axial;
          const steps=Math.max(1,Math.round(extension/dt));
          const first=points[0];
          for(let i=1;i<=steps;i++){
            const start=first.clone();
            start.z-=i*dt*axial*1e6;
            points.unshift(start);
          }
          // Continue in the measured outlet direction across the short
          // stator–rotor gap, stopping before the blade envelope.
          const last=points[points.length-1];
          // The last tracer step stops at the outlet and can be fractional.
          const delta=points[points.length-2].clone().sub(points[points.length-3]);
          const gap=Math.floor((-edge-last.z)/(axial*dt*1e6));
          const twist=last.x*delta.y-last.y*delta.x;
          const axis=new T.Vector3(0,0,1);
          for(let i=1;i<=gap;i++){
            const point=last.clone().applyAxisAngle(axis,i*twist/(last.x**2+last.y**2));
            point.z+=i*axial*dt*1e6;
            points.push(point);
          }
          seconds=(points.length-1)*dt;
        }else{
          const radius=span*(band ? .45 : .34);
          const swirl=inlet ? gas.swirl??0 : omega*radius*1e-6;
          const slope=swirl/(radius*axial);
          const length=room ? .96*span-edge : Math.min(span*(passage ? .33 : .265),Math.PI/slope);
          const z=inlet ? -edge-length : edge;
          seconds=length*1e-6/axial;
          points=Array.from({length:41},(_,i)=>{
            const u=i/40, a=length*slope*u+.13*band;
            return new T.Vector3(radius*Math.cos(a),radius*Math.sin(a),z+length*u);
          });
        }
        if(style!=="Traces"){
          const times=points.map((_,j)=>seconds*j/(points.length-1));
          const axis=new T.Vector3(0,0,1);
          for(let i=0;i<count;i++){
            const angle=2*Math.PI*i/count;
            lines.push({points:points.map(p=>p.clone().applyAxisAngle(axis,angle).toArray()),seconds:times,colors:[new T.Color(color)]});
          }
          continue;
        }
        const path=new T.CatmullRomCurve3(points);
        const phase={value:0};
        const tube=new T.TubeGeometry(path,room?128:64,span*(room ? .0026:.00114),6,false);
        // Tubes are sampled by distance, but the solved traces use time.
        // Match the streak heads to the arrows even in accelerating passages.
        if(room){
          const uv=tube.getAttribute("uv");
          for(let j=0;j<uv.count;j+=7){
            const time=path.getUtoTmapping(uv.getX(j),0);
            for(let k=0;k<7;k++)uv.setX(j+k,time);
          }
        }
        const paint=room ? new T.ShaderMaterial({
          uniforms:{phase,alpha:{value:opacity},tint:{value:new T.Color(color)}},
          transparent:true,depthWrite:false,
          vertexShader:`
            uniform float phase;
            varying float trail;
            void main(){
              trail=phase+float(gl_InstanceID)*.618+.22-uv.x;
              gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
            }`,
          fragmentShader:`
            uniform vec3 tint;uniform float alpha;
            varying float trail;
            void main(){
              float pulse=pow(1.-fract(trail*4.),3.);
              gl_FragColor=vec4(mix(tint,vec3(1.),pulse*.58),alpha*(.16+.84*pulse));
              #include <colorspace_fragment>
            }`
        }) : new T.MeshBasicMaterial({color,transparent:true,opacity:.68*opacity,depthWrite:false});
        const paths=new T.InstancedMesh(tube,paint,count);
        const arrows=new T.InstancedMesh(new T.ConeGeometry(span*(room ? .009:.005),span*(room ? .028:.017),10),
          new T.MeshBasicMaterial({color,opacity,transparent:opacity<1}),count);
        for(let i=0;i<count;i++){
          paths.setMatrixAt(i,new T.Matrix4().makeRotationZ(2*Math.PI*i/count));
        }
        arrows.frustumCulled=false;
        this.add(paths,arrows);
        this.rings.push({arrows,path,seconds,phase});
      }
    }
    if(style!=="Traces"){
      this.transport=new Transport(lines,style,span,density,opacity);
      this.add(this.transport);
    }
  }

  advance(seconds:number){
    this.transport?.advance(seconds);
    const up=new T.Vector3(0,1,0), marker=new T.Object3D(), rotation=new T.Matrix4();
    for(const ring of this.rings){
      const {arrows,path}=ring;
      ring.phase.value=seconds/ring.seconds%1;
      for(let i=0;i<arrows.count;i++){
        const u=(seconds/ring.seconds+i*.618+.22)%1;
        path.getPoint(u,marker.position);
        marker.quaternion.setFromUnitVectors(up,path.getTangent(u));
        marker.scale.setScalar(Math.min(1,u*12,(1-u)*12));
        marker.updateMatrix();
        rotation.makeRotationZ(2*Math.PI*i/arrows.count);
        arrows.setMatrixAt(i,rotation.multiply(marker.matrix));
      }
      arrows.instanceMatrix.needsUpdate=true;
    }
  }

  dispose(){
    this.transport?.dispose();
    for(const child of this.children){
      if(child instanceof T.InstancedMesh){
        child.geometry.dispose();
        child.material.dispose();
        child.dispose();
      }
    }
    this.removeFromParent();
  }
}
