import * as T from "three";
import type {mountViewport} from "./index";

/** Resolve up to four transparent field fragments per pixel, nearest first.
 * Only scalar surfaces with the renderer's palette shader participate.
 * At large sizes use ordinary blending to bound transient memory. */
export function peelFields(view:ReturnType<typeof mountViewport>,meshes:T.Mesh<T.BufferGeometry,T.ShaderMaterial>[]){
  const {scene,gl,passes,camera,depthUniforms}=view;
  if(!meshes.length)return;
  const targets=Array.from({length:4},()=>new T.WebGLRenderTarget(1,1,{
    minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthTexture:new T.DepthTexture(1,1)
  }));
  const size=new T.Vector2();
  const prior={value:null as T.DepthTexture|null},first={value:true};
  const stack=new T.Scene();
  const parts=meshes.map(mesh=>{
    const source=mesh.material;
    const material=new T.ShaderMaterial({
      uniforms:{...source.uniforms,...depthUniforms,prior,first},
      vertexShader:source.vertexShader,side:T.DoubleSide,
      fragmentShader:`uniform sampler2D opaqueDepth,prior;uniform bool depthEnabled,first;
        uniform vec2 depthSize;\n`+source.fragmentShader.replace("void main(){",`void main(){
        vec2 screen=gl_FragCoord.xy/depthSize;
        if(depthEnabled && gl_FragCoord.z>texture2D(opaqueDepth,screen).x)discard;
        if(!first && gl_FragCoord.z<=texture2D(prior,screen).x+1.e-7)discard;
        if(surfaceAlpha<=0.)discard;`)
    });
    const copy=new T.Mesh(mesh.geometry,material);
    copy.matrixAutoUpdate=false;
    stack.add(copy);
    return copy;
  });
  const result=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthTest:false,depthWrite:false,transparent:true,
    uniforms:{layers:{value:targets.map(target=>target.texture)}},
    vertexShader:`varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`uniform sampler2D layers[4];varying vec2 coord;
    void main(){
      vec4 c=vec4(0.);
      ${targets.map((_,i)=>`{vec4 p=texture2D(layers[${i}],coord);c+=(1.-c.a)*vec4(p.rgb*p.a,p.a);}`).join("\n")}
      gl_FragColor=vec4(c.rgb/max(1.e-7,c.a),c.a);
      #include <colorspace_fragment>
    }`
  }));
  result.frustumCulled=false;result.renderOrder=8;result.visible=false;scene.add(result);
  const prepare=()=>{
    gl.getDrawingBufferSize(size);
    result.visible=size.x>0&&size.y>0&&size.x*size.y<=4194304;
    meshes.forEach((mesh,i)=>{
      mesh.visible=!result.visible;
      mesh.updateWorldMatrix(true,false);parts[i].matrix.copy(mesh.matrixWorld);
      parts[i].matrixWorldNeedsUpdate=true;
    });
    if(!result.visible)return;
    const previous=gl.getRenderTarget(),alpha=gl.getClearAlpha(),color=gl.getClearColor(new T.Color());
    try{
      gl.setClearColor(0,0);
      for(let i=0;i<targets.length;i++){
        const target=targets[i];
        target.setSize(size.x,size.y);
        prior.value=i?targets[i-1].depthTexture:null;first.value=!i;
        gl.setRenderTarget(target);gl.clear();gl.render(stack,camera);
      }
    }finally{
      gl.setRenderTarget(previous);gl.setClearColor(color,alpha);
    }
  };
  passes.add(prepare);
  return ()=>{
    passes.delete(prepare);result.removeFromParent();
    meshes.forEach(mesh=>mesh.visible=true);
    result.geometry.dispose();result.material.dispose();
    for(const target of targets)target.dispose();
    for(const part of parts)part.material.dispose();
  };
}
