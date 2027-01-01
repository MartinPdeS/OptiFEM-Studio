import * as T from "three";
import {Transport, type FlowLine, type FlowStyle} from "../vendor/scientific-renderer";
import type { VolumeResult } from "./solid";

type Passage=NonNullable<NonNullable<VolumeResult["rotor"]>["stator"]>;

// Repeat the two solved tracks by the same cyclic symmetry as the stator mesh.
export class RotorFlow extends T.Group {
  private transport?:Transport;
  private rings: {arrows:T.InstancedMesh; path:T.CatmullRomCurve3; seconds:number}[] = [];

  constructor(domain:number[], light:boolean, passage:Passage, style:FlowStyle="Traces", density=96, opacity=1, bandFilter="Both") {
    super();
    const span=domain[0], count=18;
    const lines:FlowLine[]=[];
    const color=light?0xb74e00:0xffae57;
    for(const [band,trace] of passage.traces.entries()){
      if(bandFilter!=="Both" && bandFilter!==(band?"Outer":"Inner"))continue;
      const points=trace.points.map(p=>new T.Vector3(...p));
      const seconds=trace.seconds;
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
      const tube=new T.TubeGeometry(path,64,span*.00114,6,false);
      const paint=new T.MeshBasicMaterial({color,transparent:true,opacity:.68*opacity,depthWrite:false});
      const paths=new T.InstancedMesh(tube,paint,count);
      const arrows=new T.InstancedMesh(new T.ConeGeometry(span*.005,span*.017,10),
        new T.MeshBasicMaterial({color,opacity,transparent:opacity<1}),count);
      for(let i=0;i<count;i++){
        paths.setMatrixAt(i,new T.Matrix4().makeRotationZ(2*Math.PI*i/count));
      }
      arrows.frustumCulled=false;
      this.add(paths,arrows);
      this.rings.push({arrows,path,seconds});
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
