import * as T from "three";

// Same annular passage and stagger law as stator_passage in rotor.py.
// Each vane fills the gap between adjacent copies of the fluid sector.
export class Stator extends T.Group {
  constructor(domain:number[], angle:number) {
    super();
    const span=domain[0], chord=.165*span, end=-domain[2]*.55-.042*span;
    const pitch=2*Math.PI/18;
    const metal=new T.MeshStandardMaterial({color:0xaebed0,roughness:.48,metalness:.18,side:T.DoubleSide});
    const rim=new T.MeshStandardMaterial({color:0x647991,roughness:.54,metalness:.15,side:T.DoubleSide});
    const vertices:number[]=[], indices:number[]=[];
    for(let i=0;i<=36;i++){
      const t=i/36, u=T.MathUtils.clamp((t-.15)/.6,0,1);
      const turn=.6*(u**3-.5*u**4)+Math.max(t-.75,0);
      const middle=pitch/2+.165*Math.tan(angle*Math.PI/180)*turn/.3745;
      const half=pitch*(.06+.08*(angle/60)*Math.sin(Math.PI*t)**2)/2;
      for(const [r,a] of [[.252,middle-half],[.497,middle-half],[.497,middle+half],[.252,middle+half]]){
        vertices.push(span*r*Math.cos(a),span*r*Math.sin(a),end+chord*(t-1));
      }
      if(i)for(let k=0;k<4;k++){
        const a=4*(i-1)+k,b=4*(i-1)+(k+1)%4;
        indices.push(a,b,b+4,a,b+4,a+4);
      }
    }
    indices.push(0,2,1,0,3,2,144,145,146,144,146,147);
    const geometry=new T.BufferGeometry();
    geometry.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    for(let i=0;i<18;i++){
      const blade=new T.Mesh(geometry,metal);
      blade.rotation.z=i*pitch;
      this.add(blade);
    }
    // Open outer casing to expose the vane passages.
    for(const [inner,outer,z,width] of [[.224,.252,end-chord,chord],[.497,.507,end-chord,.009*span],[.497,.507,end-.009*span,.009*span]]){
      const shape=new T.Shape();
      shape.absarc(0,0,outer*span,0,2*Math.PI,false);
      const hole=new T.Path();
      hole.absarc(0,0,inner*span,0,2*Math.PI,true);
      shape.holes.push(hole);
      const ring=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:width,curveSegments:80,bevelEnabled:false}),rim);
      ring.position.z=z;
      this.add(ring);
    }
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
