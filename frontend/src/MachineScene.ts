import * as T from "three";
import type {Analysis} from "./physicsRegistry";

const tau=2*Math.PI;
const steel=0x93afc3, navy=0x294459, gold=0xffad43, copper=0xd8743d;

// Illustrative fixed hardware and motion cues, in units of assembly width.
// Only the result surface carries simulated field values.
export class MachineScene extends T.Group {
  private drives: ((phase:number, displacement:number)=>void)[]=[];
  readonly shaft=new T.Group();
  readonly guides=new T.Group();

  constructor(analysis:Analysis, span:number, tilt=0) {
    super();
    this.scale.setScalar(span);
    this.add(this.shaft,this.guides);
    const {kind,options}=analysis;
    const box=(parent:T.Object3D,color:number,w:number,h:number,d:number,x:number,y:number,z:number)=>{
      const part=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color,roughness:.48,metalness:.22}));
      part.position.set(x,y,z);
      parent.add(part);
      return part;
    };
    const cylinder=(parent:T.Object3D,color:number,r:number,d:number,z:number)=>{
      const part=new T.Mesh(new T.CylinderGeometry(r,r,d,64),new T.MeshStandardMaterial({color,metalness:.28,roughness:.43}));
      part.rotation.x=Math.PI/2;
      part.position.z=z;
      parent.add(part);
      return part;
    };
    const curve=(parent:T.Object3D,points:T.Vector3[],color:number,r:number,lit=false)=>{
      const path=new T.CatmullRomCurve3(points);
      const material=lit?new T.MeshStandardMaterial({color,metalness:.3,roughness:.41}):new T.MeshBasicMaterial({color});
      parent.add(new T.Mesh(new T.TubeGeometry(path,60,r,6,false),material));
      return path;
    };
    if(kind==="pmDrive"){
      cylinder(this.shaft,steel,.134,1.08,0);
      cylinder(this.shaft,navy,.092,.012,.54);
      box(this.shaft,navy,.055,.04,.22,0,.127,.434);
      const pairs=options.polePairs;
      for(let i=0;i<2*pairs;i++){
        const pole=new T.Group();
        pole.rotation.z=i*Math.PI/pairs;
        this.shaft.add(pole);
        box(pole,i%2?0x438ab2:0xde644d,.048,Math.min(.21,.82/pairs),.008,.449,0,.288);
      }
      // Cut away the near quadrant to reveal the air gap and winding returns.
      for(let i=0;i<36;i++){
        if(i>=28 && i<=34)continue;
        const slot=new T.Group();
        slot.rotation.z=i*tau/36;
        this.add(slot);
        box(slot,steel,.168,.045,.53,.61,0,0);
        box(slot,navy,.076,.128,.55,.724,0,0);
        box(slot,steel,.06,.02,.56,.792,0,0);
        for(let j=0;j<3;j++){
          const x=.554+j*.048;
          const path=[];
          for(let k=0;k<=40;k++){
            const t=tau*k/40;
            path.push(new T.Vector3(x,.044*Math.tanh(5*Math.sin(t)),.336*Math.tanh(3*Math.cos(t))));
          }
          curve(slot,path,copper,.016,true);
        }
      }
      for(const z of [-.26,.26]){
        for(let i=0;i<24;i++){
          if(i>=19 && i<=23)continue;
          const rim=new T.Group();
          rim.rotation.z=tau*i/24;
          this.add(rim);
          box(rim,steel,.038,.206,.055,.774,0,z);
          cylinder(rim,navy,.014,.066,0).position.set(.773,0,z);
        }
      }
      // Synchronous flux guides rotate with the shaft.
      const field=new T.Group();
      this.guides.add(field);
      for(let i=0;i<2*pairs;i++){
        const points=[];
        for(let k=0;k<=32;k++){
          const t=k/32, a=(i+t)*Math.PI/pairs;
          const r=.445+.144*Math.sin(Math.PI*t);
          points.push(new T.Vector3(r*Math.cos(a),r*Math.sin(a),.31+.118*Math.sin(Math.PI*t)));
        }
        curve(field,points,i%2?0x6ee4ff:0xffbb5b,.003);
      }
      this.drives.push(angle=>{field.rotation.z=angle});
    }else if(kind==="windDrive"){
      const tower=new T.Mesh(new T.CylinderGeometry(.021,.042,.66,36),new T.MeshStandardMaterial({color:0xe4edf0}));
      tower.position.set(0,-.335,-.108);
      this.add(tower);
      cylinder(this,steel,.047,.235,-.15);
      cylinder(this,navy,.049,.016,-.05);
      cylinder(this.shaft,0xe3ecf1,.073,.102,0);
      const cone=new T.Mesh(new T.SphereGeometry(.073,36,24),new T.MeshStandardMaterial({color:0xf7fbff}));
      cone.position.z=.051;
      cone.scale.z=1.36;
      this.shaft.add(cone);
      for(let i=0;i<3;i++){
        const root=new T.Group();
        root.rotation.z=i*tau/3;
        this.shaft.add(root);
        const sleeve=cylinder(root,steel,.041,.046,0);
        sleeve.rotation.z=Math.PI/2;
        sleeve.position.x=.072;
        box(root,gold,.021,.015,.008,.036,0,.144);
      }
      for(let i=0;i<4;i++){
        const band=new T.Mesh(new T.CylinderGeometry(.045,.045,.039,32),new T.MeshStandardMaterial({color:i%2?navy:gold}));
        band.position.set(0,-.61-i*.039,-.108);
        this.add(band);
      }
      for(let i=0;i<12;i++){
        const a=tau*i/12;
        const r=i%2?.385:.265;
        for(const inlet of [true,false]){
          const points=[];
          for(let j=0;j<=32;j++){
            const t=j/32, angle=a-(inlet?0:1.55*t);
            const radius=r*(inlet?1:1+.18*t);
            points.push(new T.Vector3(radius*Math.cos(angle),radius*Math.sin(angle),inlet?.46-.42*t:-.04-.54*t));
          }
          const color=inlet?0xf9aa53:0x50cde6;
          const path=curve(this.guides,points,color,.00085);
          const marker=new T.Mesh(new T.ConeGeometry(.006,.021,8),new T.MeshBasicMaterial({color}));
          this.guides.add(marker);
          const up=new T.Vector3(0,1,0);
          this.drives.push(angle=>{
            const t=(angle/options.tipRatio*(inlet?1.19:.68)+i*.38197)%1;
            path.getPoint(t,marker.position);
            marker.quaternion.setFromUnitVectors(up,path.getTangent(t));
          });
        }
      }
    }else if(kind==="mirrorDrive"){
      for(const sign of [-1,1]){
        box(this,navy,.102,.69,.095,.535*sign,0,-.028);
        box(this,steel,.11,.13,.035,.54*sign,0,.029);
        box(this,navy,1.17,.063,.095,0,.354*sign,-.028);
        box(this,gold,.092,.085,.009,.54*sign,0,.051);
        for(const y of [-.26,.26]){
          cylinder(this,steel,.03,.02,.026).position.set(.538*sign,y,.026);
          box(this,navy,.039,.006,.003,.538*sign,y,.037);
        }
      }
      box(this,copper,.482,.233,.009,0,.125,-.013-options.electrodeGap/span);
      box(this,navy,.49,.024,.185,0,.46,.31);
      box(this,steel,.445,.007,.148,0,.445,.31);
      const emitter=cylinder(this,navy,.043,.155,0);
      emitter.position.set(0,-.414,.281);
      emitter.rotation.x=.975;
      const source=emitter.position.clone();
      curve(this.guides,[source,source.clone().multiplyScalar(.5),new T.Vector3()],0xff5353,.003);
      const beam=cylinder(this.guides,0xff4848,.003,1,0);
      beam.material.emissive.setHex(0xff3030);
      const spot=new T.Mesh(new T.SphereGeometry(.013,16,12),new T.MeshBasicMaterial({color:0xffed86}));
      this.guides.add(spot);
      const incoming=source.clone().normalize().negate();
      this.drives.push((_,gain)=>{
        const angle=tilt*gain;
        const ray=incoming.clone().reflect(new T.Vector3(0,Math.sin(angle),Math.cos(angle)));
        const length=.44/ray.y;
        spot.position.copy(ray).multiplyScalar(length);
        beam.position.copy(spot.position).multiplyScalar(.5);
        beam.scale.y=length;
        beam.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),ray);
      });
    }
    this.advance(0,0);
  }

  advance(angle:number, gain:number, guidePhase=angle){
    this.shaft.rotation.z=angle;
    for(const drive of this.drives)drive(guidePhase,gain);
  }

  dispose(){
    this.traverse(part=>{
      if(part instanceof T.Mesh){
        part.geometry.dispose();
        part.material.dispose();
      }
    });
    this.removeFromParent();
  }
}
