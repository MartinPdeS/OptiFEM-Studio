import * as T from "three";
import {ramp, type Scale} from "./layers";
import { appearance } from "./appearance";
import type { Vec } from "./layers";

/** One instance per tetrahedron. Moving the plane only updates a uniform.
 * The quad uses perimeter coordinates so its fill diagonal is never an edge.
 */
export function metricSection(points:Vec[],nodes:ArrayLike<number>,bins:ArrayLike<number>,colors:string[],field?:{values:ArrayLike<number>,scale:Scale}){
  const count=nodes.length/4;
  if(!Number.isInteger(count)||!count||count!==bins.length||count>1000000)return;
  const geometry=new T.InstancedBufferGeometry();
  geometry.instanceCount=count;
  geometry.setAttribute("position",new T.BufferAttribute(new Float32Array(18),3));
  for(let k=0;k<4;k++){
    const xyz=new Float32Array(count*3);
    for(let i=0;i<count;i++)xyz.set(points[nodes[i*4+k]],3*i);
    geometry.setAttribute("corner"+k,new T.InstancedBufferAttribute(xyz,3));
  }
  if(field){
    if(field.values.length!==points.length||!(field.scale.max>field.scale.min)||field.scale.log||field.scale.scaleFactor)throw RangeError("Expected nodal values and linear range");
    const nodal=Float32Array.from(nodes,j=>field.values[j]);
    geometry.setAttribute("nodal",new T.InstancedBufferAttribute(nodal,4));
  }
  const palette=colors.map(color=>new T.Color(color));
  const rgb=new Float32Array(count*3);
  for(let i=0;i<count;i++)palette[bins[i]].toArray(rgb,3*i);
  geometry.setAttribute("tint",new T.InstancedBufferAttribute(rgb,3));
  const lut=new Uint8Array(256*4);
  if(field)for(let i=0;i<256;i++){
    const c=ramp(field.scale.stops,i/255);
    lut.set([255*c.r,255*c.g,255*c.b,255],4*i);
  }
  const lookup=new T.DataTexture(lut,256,1);
  lookup.magFilter=lookup.minFilter=T.LinearFilter;
  lookup.needsUpdate=true;
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,
    defines:field?{NODAL:1}:{},
    uniforms:{iso:{value:false},level:{value:0},lookup:{value:lookup},limits:{value:new T.Vector2(field?.scale.min,field?.scale.max)},cut:{value:new T.Vector4()},wire:{value:true}},
    vertexShader:`attribute vec3 corner0,corner1,corner2,corner3,tint;
      uniform vec4 cut;
      #ifdef NODAL
      attribute vec4 nodal;
      uniform bool iso;
      uniform float level;
      varying float scalar;
      #endif
      varying vec3 colorValue;
      varying vec4 perimeter;
      void main(){
        vec3 p[4]=vec3[4](corner0,corner1,corner2,corner3);
        int above[4],below[4];
        int n=0,m=0;
        float d[4];
        for(int i=0;i<4;i++){
          d[i]=dot(vec4(p[i],1.),cut);
          #ifdef NODAL
          if(iso)d[i]=nodal[i]-level;
          #endif
          if(d[i]>0.){above[n]=i;n++;}else{below[m]=i;m++;}
        }
        colorValue=tint;
        perimeter=vec4(1.);
        gl_Position=vec4(2.,2.,2.,1.);
        if(n==0||m==0||(n!=2&&gl_VertexID>=3))return;
        int j=gl_VertexID;
        int a,b;
        if(n==2){
          // Index the crossing edges 00, 01, 11, 00, 11, 10.
          int u=(j==2||j>=4)?1:0;
          int v=(j==1||j==2||j==4)?1:0;
          a=above[u];b=below[v];
          perimeter=vec4(float(u),float(v),float(1-u),float(1-v));
        }else{
          a=above[n==1?0:j];b=below[m==1?0:j];
          perimeter.xyz=vec3(j==0,j==1,j==2);
        }
        vec3 point=mix(p[a],p[b],d[a]/(d[a]-d[b]));
        #ifdef NODAL
        scalar=mix(nodal[a],nodal[b],d[a]/(d[a]-d[b]));
        #endif
        gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
      }`,
    fragmentShader:`varying vec3 colorValue;
      varying vec4 perimeter;
      uniform bool wire;
      #ifdef NODAL
      varying float scalar;
      uniform sampler2D lookup;
      uniform vec2 limits;
      #endif
      void main(){
        vec4 px=perimeter/max(fwidth(perimeter),vec4(1.e-7));
        float distancePx=min(min(px.x,px.y),min(px.z,px.w));
        gl_FragColor=vec4(colorValue,1.);
        #ifdef NODAL
        float t=clamp((scalar-limits.x)/(limits.y-limits.x),0.,1.);
        gl_FragColor.rgb=texture2D(lookup,vec2((255.*t+.5)/256.,.5)).rgb;
        #endif
        #include <colorspace_fragment>
        if(wire){
          vec3 ink=dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722))<.32?vec3(.9):vec3(.07);
          gl_FragColor.rgb=mix(gl_FragColor.rgb,ink,.65*(1.-smoothstep(.0,.8,distancePx)));
        }
      }`
  });
  material.addEventListener("dispose",()=>lookup.dispose());
  const mesh=new T.Mesh(geometry,material);
  mesh.frustumCulled=false;
  mesh.raycast=()=>{};
  mesh.onBeforeRender=()=>{material.uniforms.wire.value=appearance.wire};
  return mesh;
}
