import * as T from "three";

// Cutaway test cell. All scenery is illustrative and outside the FEM layers.
// Coordinates are in rotor diameters, with gas travelling along +Z.
export class TurbineRoom extends T.Group {
  constructor(span:number) {
    super();
    this.scale.setScalar(span);
    const steel = new T.MeshStandardMaterial({color:0x70869e,roughness:.48,metalness:.25});
    const slate = new T.MeshStandardMaterial({color:0x30445b,roughness:.74});
    const deep = new T.MeshStandardMaterial({color:0x172637,roughness:.8});
    const amber = new T.MeshStandardMaterial({color:0xffae33,roughness:.55});
    const strip = new T.MeshBasicMaterial({color:0xd9f8ff});
    const cube = new T.BoxGeometry();
    const boxes = new Map<T.Material,T.Matrix4[]>();
    const block=(material:T.Material,x:number,y:number,z:number,w:number,h:number,l:number)=>{
      if(!boxes.has(material))boxes.set(material,[]);
      boxes.get(material)!.push(new T.Matrix4().makeScale(w,h,l).setPosition(x,y,z));
    };
    block(deep,0,-.75,0,1.8,.08,2.52);
    for(let i=0;i<6;i++)for(let j=0;j<8;j++){
      block(slate,(i-2.5)*.30,-.708,(j-3.5)*.315,.296,.016,.311);
    }
    for(const side of [-1,1]){
      block(steel,side*.88,-.741,0,.035,.092,2.52);
      block(amber,side*.758,-.697,0,.018,.006,2.45);
      block(deep,0,-.731,side*1.25,1.75,.065,.016);
      for(let i=-8;i<=8;i++)block(steel,side*.81,-.697,i*.14,.04,.005,.009);
    }
    // Acoustic wall, recessed service vents and strip lighting.
    for(let i=0;i<6;i++){
      const z=(i-2.5)*.42;
      block(deep,.85,-.03,z,.06,1.34,.414);
      block(slate,.81,-.025,z,.025,1.21,.38);
      block(steel,.79,.05,z-.19,.045,1.19,.016);
      block(strip,.786,.532,z,.014,.017,.32);
      block(deep,.79,.30,z,.018,.26,.267);
      for(let j=0;j<7;j++)block(steel,.777,.196+.034*j,z,.025,.011,.255);
    }
    block(steel,.843,.646,0,.11,.028,2.52);
    for(const y of [-.38,-.27,-.16]){
      const pipe=new T.Mesh(new T.CylinderGeometry(.032,.032,2.48,20),y===-.27?amber:steel);
      pipe.rotation.x=Math.PI/2;
      pipe.position.set(.695,y,0);
      this.add(pipe);
      for(let i=-2;i<=2;i++)block(deep,.715,y,i*.5,.13,.084,.03);
    }
    // Two flanged duct openings with bolted feet and an exposed stage.
    const bolt=new T.CylinderGeometry(.011,.011,.071,6).rotateX(Math.PI/2);
    const bolts=new T.InstancedMesh(bolt,steel,48);
    this.add(bolts);
    for(const side of [-1,1]){
      const z=side*.944;
      for(const x of [-.32,.32]){
        block(slate,x,-.525,z,.118,.3,.16);
        block(steel,x,-.679,z,.21,.041,.27);
        block(amber,x,-.585,z,.12,.028,.162);
      }
      for(const [inner,outer,offset,width,material] of [
        [.505,.546,0,.21,slate],[.50,.579,-.106,.054,deep],[.505,.567,.104,.038,steel],
        [.534,.55,-.052,.014,amber],[.534,.55,.055,.014,steel]
      ] as const){
        const shape=new T.Shape(), hole=new T.Path();
        shape.absarc(0,0,outer,0,Math.PI*2,false);
        hole.absarc(0,0,inner,0,Math.PI*2,true);
        shape.holes.push(hole);
        const flange=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:width,curveSegments:48,bevelEnabled:false}),material);
        flange.position.z=z+side*offset-width/2;
        this.add(flange);
      }
      for(let i=0;i<24;i++){
        const a=i*Math.PI/12;
        bolts.setMatrixAt(i+(side>0?24:0),new T.Matrix4().makeTranslation(.544*Math.cos(a),.544*Math.sin(a),z-side*.106));
      }
    }
    block(deep,0,-.676,-.08,.94,.045,.58);
    for(const x of [-.32,.32]){
      block(steel,x,-.557,-.08,.10,.20,.365);
      block(slate,x,-.633,-.08,.22,.05,.47);
    }
    for(const [material,matrices] of boxes){
      const parts=new T.InstancedMesh(cube,material,matrices.length);
      matrices.forEach((m,i)=>parts.setMatrixAt(i,m));
      this.add(parts);
    }
    const key=new T.DirectionalLight(0xfff1de,2.3);
    key.position.set(-2,3,1);
    this.add(key,new T.HemisphereLight(0xe4f6ff,0xa0b9da,1.6));
  }

  dispose(){
    const shapes=new Set<T.BufferGeometry>(), paints=new Set<T.Material>();
    for(const part of this.children){
      if(part instanceof T.Mesh){
        shapes.add(part.geometry);
        paints.add(part.material);
        if(part instanceof T.InstancedMesh)part.dispose();
      }
    }
    shapes.forEach(shape=>shape.dispose());
    paints.forEach(paint=>paint.dispose());
    this.removeFromParent();
  }
}
