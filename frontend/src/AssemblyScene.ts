import * as T from "three";
import type {Analysis} from "./physicsRegistry";

const tau=2*Math.PI;
const steel=0x93afc3, navy=0x294459, gold=0xffad43, copper=0xd8743d;

export function hasAssemblyScene(analysis?:Analysis): analysis is Analysis {
  return !!analysis && ["voicecoil","fluxgear","recuperator","chargepad","tunedtower","facemirror"].includes(analysis.kind);
}

// Context hardware in units of the fitted part width. Response offsets are in µm.
// Only the result surface carries simulated field values.
export class AssemblyScene extends T.Group {
  private drives: ((phase:number, displacement:number, quadrature:number)=>void)[]=[];
  readonly shaft=new T.Group();

  constructor(analysis:Analysis, span:number, response?:number[]) {
    super();
    this.scale.setScalar(span);
    this.add(this.shaft);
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
    const ring=(parent:T.Object3D,color:number,r:number,t:number,z:number)=>{
      const part=new T.Mesh(new T.TorusGeometry(r,t,10,96),new T.MeshStandardMaterial({color,roughness:.36,metalness:.38}));
      part.position.z=z;
      parent.add(part);
      return part;
    };
    const station=(parent:T.Object3D,i:number,n:number)=>{
      const part=new T.Group();
      part.rotation.z=i*tau/n;
      parent.add(part);
      return part;
    };
    if(kind==="voicecoil"){
      // Cutaway cast basket, surround, magnet and copper winding.
      ring(this,navy,.514,.025,.089);
      ring(this,steel,.535,.009,.101);
      cylinder(this,navy,.23,.095,-.263);
      cylinder(this,steel,.243,.021,-.207);
      cylinder(this,steel,.243,.018,-.317);
      const winding=new T.Group();
      this.add(winding);
      for(let j=0;j<10;j++)ring(winding,copper,.128,.0046,-.11-j*.0095);
      this.drives.push((_,gain)=>{winding.position.z=gain*(response?.[0]??0)/span});
      for(let i=0;i<10;i++){
        const part=station(this,i,10);
        cylinder(part,steel,.013,.012,.116).position.x=.515;
        if(i===8||i===9)continue;
        box(part,navy,.42,.055,.024,.355,0,-.07).rotation.y=-.74;
        box(part,steel,.41,.009,.032,.353,0,-.065).rotation.y=-.74;
      }
    }else if(kind==="fluxgear"){
      const input=new T.Group();
      this.add(input);
      cylinder(input,steel,.104,.21,.139);
      cylinder(input,navy,.18,.059,.131);
      cylinder(input,steel,.052,.23,.173);
      box(input,navy,.018,.036,.076,.05,0,.252);
      for(let i=0;i<8;i++)box(station(input,i,8),i%2?0xc44e3a:0x287dc1,.053,.138,.084,.205,0,.143);
      for(let i=0;i<20;i++)box(station(this,i,20),steel,.069,.061,.092,.29,0,.143);
      for(let i=0;i<32;i++)box(station(this.shaft,i,32),i%2?0xe66550:0x438ab2,.074,.065,.096,.387,0,.119);
      ring(this.shaft,navy,.469,.024,.092);
      ring(this,navy,.291,.012,.093);
      this.drives.push(angle=>{input.rotation.z=-4*angle+options.loadAngle*Math.PI/720});
    }else if(kind==="recuperator"){
      cylinder(this.shaft,navy,.206,.109,0);
      cylinder(this.shaft,steel,.123,.14,0);
      cylinder(this.shaft,navy,.08,.157,0);
      for(let i=0;i<6;i++)cylinder(station(this.shaft,i,6),steel,.016,.027,.063).position.x=.165;
      for(let i=0;i<24;i++){
        const part=station(this.shaft,i,24);
        box(part,i%2?0xb75c47:0x3f79a6,.073,.088,.015,.42,0,-.039);
        if(i>14)continue;
        const stator=station(this,i,24);
        box(stator,navy,.148,.096,.095,.457,0,-.112);
        for(let j=0;j<5;j++)ring(stator,copper,.048,.005,-.065-j*.011).position.x=.425;
      }
      for(const i of [1,2,3]){
        const module=station(this,i,24);
        box(module,0xb73228,.15,.142,.065,.458,0,.083);
        box(module,0x762824,.04,.14,.18,.52,0,.004);
        cylinder(module,steel,.019,.016,.12).position.x=.452;
      }
    }else if(kind==="chargepad"){
      const gap=options.padGap*1000/span;
      for(const z of [-.03,-.03-gap]){
        const line=[];
        for(let j=0;j<=640;j++){
          const a=tau*j/40,r=.122+.27*j/640;
          line.push(new T.Vector3(r*Math.cos(a),r*Math.sin(a),z));
        }
        const wire=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(line),640,Math.min(.006,gap*.42),7,false),
          new T.MeshStandardMaterial({color:copper,metalness:.38,roughness:.36}));
        this.add(wire);
      }
      // Partial ferrite backing exposes both winding planes from the underside.
      ring(this,steel,.495,.012,-.066-gap);
      for(let i=0;i<9;i++){
        const rib=station(this,i,16);
        box(rib,navy,.37,.075,.028,.29,0,-.062-gap);
        box(rib,steel,.08,.08,.026,.441,0,-.087-gap);
        cylinder(rib,navy,.019,.012,-.108-gap).position.x=.442;
      }
    }else if(kind==="tunedtower"){
      // Roof-mounted absorber. Complex amplitudes use roof motion as the phase reference.
      cylinder(this,navy,.95,.15,-3.827);
      if(options.massRatio>0){
        const mount=new T.Group(), bob=new T.Group();
        this.add(mount,bob);
        for(let i=0;i<4;i++){
          const post=station(mount,i+.5,4);
          box(post,steel,.052,.052,.92,.57,0,4.2);
        }
        ring(mount,steel,.571,.035,4.65);
        const sphere=new T.Mesh(new T.SphereGeometry(.348,48,32),new T.MeshStandardMaterial({color:gold,metalness:.53,roughness:.35}));
        bob.add(sphere);
        bob.position.z=4.18;
        for(let i=-4;i<=4;i++)ring(bob,copper,Math.sqrt(.348**2-(i*.065)**2),.006,i*.065);
        const cables=Array.from({length:4},(_,i)=>{
          const a=tau*(i+.5)/4;
          const cable=cylinder(this,steel,.009,1,0);
          const top=new T.Vector3(.56*Math.cos(a),.56*Math.sin(a),4.65);
          const end=new T.Vector3(.22*Math.cos(a),.22*Math.sin(a),4.4);
          return {cable,top,end};
        });
        this.drives.push((_,gain,quadrature)=>{
          mount.position.x=gain*(response?.[0]??0)/span;
          bob.position.x=(gain*(response?.[1]??0)-quadrature*(response?.[2]??0))/span;
          for(const {cable,top,end} of cables){
            const a=top.clone().add(mount.position), b=end.clone();
            b.x+=bob.position.x;
            cable.position.lerpVectors(a,b,.5);
            cable.scale.y=a.distanceTo(b);
            cable.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),a.sub(b).normalize());
          }
        });
      }
    }else if(kind==="facemirror"){
      cylinder(this,navy,.525,.042,-.222);
      ring(this,steel,.506,.02,-.198);
      ring(this,navy,.505,.018,-.018);
      for(let i=0;i<12;i++){
        const post=station(this,i,12);
        cylinder(post,steel,.017,.19,-.114).position.x=.49;
        cylinder(post,navy,.027,.026,-.175).position.x=.49;
      }
      for(let i=0;i<16;i++)cylinder(this,i%2?gold:0xede6cb,.055,.01,-.039-i*.01);
    }
    this.advance(0,0);
  }

  advance(angle:number, gain:number, quadrature=0){
    this.shaft.rotation.z=angle;
    for(const drive of this.drives)drive(angle,gain,quadrature);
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
