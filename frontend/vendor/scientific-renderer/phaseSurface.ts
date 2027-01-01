import * as T from "three";
import type { Vec } from "./layers";

/** Two triangles per tetrahedron and sign. Collapse unused triangles in the
 * vertex shader. Only angle changes during playback; exported geometry still
 * uses the application's double precision CPU contourer. */
export function phaseSurface(points: Vec[], cells: number[][], real: number[], imag: number[],
  level: number, angle: { value: number }, colors: string[]) {
  const geo = new T.InstancedBufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(new Float32Array(12 * 3), 3));
  geo.instanceCount = cells.length;
  for (let k=0;k<4;k++) {
    const corners = new Float32Array(4*cells.length);
    for(let i=0;i<cells.length;i++) {
      const node = cells[i][k];
      corners.set(points[node],4*i);
      corners[4*i+3]=real[node];
    }
    geo.setAttribute("corner"+k,new T.InstancedBufferAttribute(corners,4));
  }
  const quadrature = new Float32Array(4*cells.length);
  for(let i=0;i<cells.length;i++) for(let k=0;k<4;k++) quadrature[4*i+k]=imag[cells[i][k]];
  geo.setAttribute("quadrature",new T.InstancedBufferAttribute(quadrature,4));
  const material = new T.ShaderMaterial({
    uniforms:{ angle, level:{value:level}, negative:{value:new T.Color(colors[0])}, positive:{value:new T.Color(colors[1])} },
    side:T.DoubleSide, transparent:true, depthWrite:false,
    vertexShader:`
      attribute vec4 corner0,corner1,corner2,corner3,quadrature;
      uniform float angle,level;
      uniform vec3 negative,positive;
      varying vec3 tint,eye;
      void main(){
        bool plus=gl_VertexID>=6;
        float cutoff=plus?level:-level;
        vec4 p[4]=vec4[4](corner0,corner1,corner2,corner3);
        int hi[4],lo[4],nh=0,nl=0;
        for(int k=0;k<4;k++){
          p[k].w=p[k].w*cos(angle)+quadrature[k]*sin(angle);
          if(p[k].w>=cutoff){hi[nh]=k;nh++;}
          else{lo[nl]=k;nl++;}
        }
        int vertex=gl_VertexID%6;
        if(nh==0 || nl==0 || (vertex>=3 && nh!=2)){
          gl_Position=vec4(2.,2.,2.,1.);return;
        }
        int edge=vertex<3?vertex:(vertex==3?2:(vertex==4?1:3));
        vec4 a=p[hi[edge/nl]], b=p[lo[edge%nl]];
        vec3 point=mix(a.xyz,b.xyz,(cutoff-a.w)/(b.w-a.w));
        eye=(modelViewMatrix*vec4(point,1.)).xyz;
        gl_Position=projectionMatrix*vec4(eye,1.);
        tint=plus?positive:negative;
      }`,
    fragmentShader:`
      varying vec3 tint,eye;
      void main(){
        vec3 normal=normalize(cross(dFdx(eye),dFdy(eye)));
        gl_FragColor=vec4(tint*(.48+.52*abs(normal.z)),.48);
        #include <colorspace_fragment>
      }`
  });
  material.forceSinglePass=true;
  const mesh=new T.Mesh(geo,material);
  mesh.frustumCulled=false;
  return mesh;
}
