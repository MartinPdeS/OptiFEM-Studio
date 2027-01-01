import * as T from "three";
import type {mountViewport} from "./index";

/** Screen-space lighting for opaque hardware only. Sample a separate
 * prepass, keeping scalar shaders and the field lookup table unchanged. */
export function hardwareEffects(view:ReturnType<typeof mountViewport>,span:number,amount:number){
  const {scene,gl,passes,camera}=view;
  const target=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1)});
  const size=new T.Vector2();
  const uniforms={
    cellColor:{value:null as T.Texture|null},cellDepth:{value:null as T.DepthTexture|null},
    cellSize:{value:size},cellStrength:{value:0},cellSpan:{value:span},
    cellProjection:{value:camera.projectionMatrix},cellInverse:{value:camera.projectionMatrixInverse}
  };
  const changed=new Map<T.MeshStandardMaterial,{compile:T.Material["onBeforeCompile"];key:T.Material["customProgramCacheKey"]}>();
  scene.traverse(part=>{
    if(!(part instanceof T.Mesh)||!(part.material instanceof T.MeshStandardMaterial)||part.material.transparent)return;
    const paint=part.material;
    if(changed.has(paint))return;
    const compile=paint.onBeforeCompile,key=paint.customProgramCacheKey,base=key.call(paint);
    changed.set(paint,{compile,key});
    paint.customProgramCacheKey=()=>base+"-hardware-effects";
    paint.onBeforeCompile=(shader,renderer)=>{
      compile.call(paint,shader,renderer);
      Object.assign(shader.uniforms,uniforms);
      shader.fragmentShader=`
        uniform sampler2D cellColor,cellDepth;
        uniform vec2 cellSize;
        uniform float cellStrength,cellSpan;
        uniform mat4 cellProjection,cellInverse;
        vec3 cellPoint(vec2 p){
          vec4 h=cellInverse*vec4(p*2.-1.,texture2D(cellDepth,p).x*2.-1.,1.);
          return h.xyz/h.w;
        }
      `+shader.fragmentShader.replace("#include <opaque_fragment>",`
        if(cellStrength>0.){
          vec2 uvCell=gl_FragCoord.xy/cellSize;
          vec3 here=-vViewPosition;
          vec3 halo=vec3(0.);
          float shade=0.;
          for(int i=0;i<12;i++){
            float a=float(i)*2.39996;
            vec2 tap=uvCell+vec2(cos(a),sin(a))*(2.+float(i)*1.4)/cellSize;
            vec3 diff=cellPoint(tap)-here;
            float distanceToTap=length(diff)/cellSpan;
            shade+=max(0.,dot(normal,diff)/max(length(diff),.000001*cellSpan)-.08)*(1.-smoothstep(.005,.08,distanceToTap));
            vec3 neighbor=texture2D(cellColor,tap).rgb;
            halo+=neighbor*smoothstep(.76,1.,dot(neighbor,vec3(.2126,.7152,.0722)));
          }
          vec3 styled=outgoingLight*(1.-min(.46,shade*.10))+halo*.017;
          vec3 incident=isOrthographic?vec3(0.,0.,-1.):normalize(here);
          vec3 ray=reflect(incident,normal);
          float priorGap=-1.;
          for(int i=1;i<=24;i++){
            vec3 pointOnRay=here+normal*.002*cellSpan+ray*(cellSpan*.024*float(i));
            vec4 clipCell=cellProjection*vec4(pointOnRay,1.);
            if(clipCell.w<=0.)break;
            vec2 st=.5+.5*clipCell.xy/clipCell.w;
            if(any(lessThan(st,vec2(0.)))||any(greaterThan(st,vec2(1.))))break;
            float gap=(cellPoint(st).z-pointOnRay.z)/cellSpan;
            if(gap>0. && gap<.038 && priorGap<=0.){
              vec2 edge=min(st,1.-st);
              float amount=(.06+.23*metalnessFactor)*smoothstep(0.,.12,min(edge.x,edge.y));
              styled=mix(styled,texture2D(cellColor,st).rgb,amount);
              break;
            }
            priorGap=gap;
          }
          outgoingLight=mix(outgoingLight,styled,cellStrength);
        }
        #include <opaque_fragment>
      `);
    };
    paint.needsUpdate=true;
  });
  const prepare=()=>{
    gl.getDrawingBufferSize(size);
    uniforms.cellStrength.value=0;
    if(!changed.size||!size.x||!size.y||size.x*size.y>8388608)return;
    const initial=gl.getRenderTarget();
    uniforms.cellColor.value=uniforms.cellDepth.value=null;
    target.setSize(size.x,size.y);
    try{
      gl.setRenderTarget(target);gl.render(scene,camera);
    }finally{
      gl.setRenderTarget(initial);
      uniforms.cellColor.value=target.texture;uniforms.cellDepth.value=target.depthTexture;
      uniforms.cellStrength.value=T.MathUtils.clamp(amount,0,1);
    }
  };
  passes.add(prepare);
  return ()=>{
    passes.delete(prepare);target.dispose();
    for(const [paint,{compile,key}] of changed){
      paint.onBeforeCompile=compile;paint.customProgramCacheKey=key;paint.needsUpdate=true;
    }
  };
}
