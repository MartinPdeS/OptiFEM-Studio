import {hasIndex} from "./spatial";
import * as T from "three";

export const appearance = {style:"Engineering", quality:"Automatic", labels:"X-ray", edges:true,
  silhouette:true, transparency:"Automatic", ao:true, wire:true, diagnostics:false};
if(typeof window!=="undefined"){
  try { Object.assign(appearance,JSON.parse(localStorage.getItem("studio.render.1")||"{}")); } catch {}
  window.addEventListener("studio-render",event=>Object.assign(appearance,(event as CustomEvent).detail));
}

export function pixelRatio(width:number,height:number,normal:number){
  const high=appearance.quality==="Supersample" || (appearance.quality==="Automatic" && appearance.style==="Publication");
  if(high)return Math.min(3,Math.max(2,normal*1.5),Math.sqrt(12000000/Math.max(1,width*height)),8192/Math.max(1,width,height));
  return appearance.quality==="Interactive"?Math.min(normal,1):normal;
}

export function positionLabel(camera:T.Camera, at:T.Vector3, node:HTMLElement, surfaces:T.Object3D[], scale:number){
  node.style.opacity="";
  node.removeAttribute("data-occluded");
  if(appearance.labels==="Always visible" || !surfaces.length)return;
  const projected=at.clone().project(camera);
  if(projected.z < -1 || projected.z > 1){node.hidden=true;return}
  // Bound CPU picking work during navigation on large meshes.
  let vertices=0;
  for(const s of surfaces)if(s instanceof T.Mesh&&!hasIndex(s))vertices+=s.geometry.index?.count??s.geometry.attributes.position?.count??0;
  if(vertices>300000)return;
  const ray=new T.Raycaster();
  ray.setFromCamera(new T.Vector2(projected.x,projected.y),camera);
  ray.far=ray.ray.origin.distanceTo(at)-scale*.0002;
  for(const mesh of surfaces){
    if(!(mesh instanceof T.Mesh)||!mesh.visible||mesh.material.transparent||!mesh.material.depthWrite)continue;
    mesh.updateWorldMatrix(true,false);
    if(ray.intersectObject(mesh,false).length){
      node.dataset.occluded="true";
      if(appearance.labels==="Visible only")node.hidden=true;
      else node.style.opacity=".4";
      break;
    }
  }
}

export function meshEdges(material:T.Material,shade:boolean){
  material.polygonOffset = false;
  const weight={value:1};
  material.userData.edgeWeight=weight;
  material.customProgramCacheKey = () => shade ? "mesh-lit" : "mesh-flat";
  material.onBeforeCompile = shader => {
    shader.uniforms.edgeWeight=weight;
    const varyings = "uniform float edgeWeight; varying vec3 meshBary; varying vec3 meshEye;\n";
    shader.vertexShader = varyings + shader.vertexShader.replace(/void main\s*\(\s*\)\s*\{/, `
      void main() {
        meshBary = vec3(gl_VertexID % 3 == 0, gl_VertexID % 3 == 1, gl_VertexID % 3 == 2);
        meshEye = (modelViewMatrix * vec4(position, 1.)).xyz;
    `);
    shader.fragmentShader = varyings + shader.fragmentShader.replace("#include <colorspace_fragment>", `
      ${shade ? `vec3 meshNormal = normalize(cross(dFdx(meshEye), dFdy(meshEye)));
        gl_FragColor.rgb *= .48 + .72 * max(0., dot(meshNormal, normalize(vec3(-.4,.65,1.))));` : ""}
      vec3 dxBary = dFdx(meshBary), dyBary = dFdy(meshBary);
      vec3 gradient = max(sqrt(dxBary*dxBary + dyBary*dyBary), vec3(1e-7));
      vec3 pixels = meshBary / gradient;
      float radius = 1. / dot(gradient, vec3(1.));
      float edge = 1. - smoothstep(.05, .95, min(pixels.x, min(pixels.y, pixels.z)));
      #include <colorspace_fragment>
      vec3 ink=dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722))<.32?vec3(.86,.91,.98):vec3(.035,.085,.15);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, ink, edgeWeight * edge * (.21 + .55 * smoothstep(.35, 2.2, radius)));
    `);
  };
}

/** Deterministic equal-mass strata. A concentrated sample seeds at most one path. */
export function weightedSeeds(weights:ArrayLike<number>, count:number){
  const indices:number[]=[];
  let total=0;
  for(let i=0;i<weights.length;i++)if(Number.isFinite(weights[i])&&weights[i]>0)total+=weights[i];
  if(!(total>0 && Number.isFinite(total)))return indices;
  let mass=0,bin=0;
  for(let i=0;i<weights.length && bin<count;i++){
    if(!Number.isFinite(weights[i]) || weights[i]<=0)continue;
    mass+=weights[i];
    if(mass>=(bin+.5)*total/count){
      indices.push(i);
      bin=Math.max(bin+1,Math.floor(mass*count/total+.5));
    }
  }
  return indices;
}
