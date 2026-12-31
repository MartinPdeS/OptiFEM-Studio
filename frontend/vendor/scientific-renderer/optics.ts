import { appearance } from "./appearance";
import * as T from "three";
import type { mountViewport } from "./index";

export const renderModes = {
  Interactive: 80,
  Balanced: 160,
  Scientific: 320,
  Publication: 512,
  Presentation: 224,
};
export type RenderMode = keyof typeof renderModes;

/** Tune the next moving frame from the last observed animation interval. */
export function previewSteps(previous: number, interval: number, maximum: number) {
  const scale = interval > 24 ? 0.75 : interval < 18 ? 1.12 : 1;
  return Math.max(24, Math.min(maximum, Math.round(previous * scale)));
}

/** Use the reduced budget only during camera moves. Settle in two passes. */
export function refineVolume(
  view: ReturnType<typeof mountViewport>,
  material: T.ShaderMaterial,
  mode: RenderMode,
) {
  const { canvas, gl, draw } = view;
  const steps = material.uniforms.raySteps;
  const maximum = renderModes[mode];
  let ratio = gl.getPixelRatio();
  let stamp = 0,
    frame = 0,
    settle = 0,
    finish = 0,
    budget = 64;
  steps.value = appearance.quality==="Interactive"?Math.min(80,maximum):maximum;
  const moving = (event: PointerEvent | WheelEvent) => {
    if(appearance.quality!=="Automatic")return;
    if (event.type === "pointermove" && !event.buttons) return;
    if (!frame)
      frame = requestAnimationFrame((time) => {
        const elapsed = time - stamp;
        if (stamp && elapsed > 0 && elapsed < 250) budget = previewSteps(budget, elapsed, Math.min(112, maximum));
        stamp = time;
        frame = 0;
        steps.value = budget;
        const desired = Math.min(ratio, budget <= 32 ? 0.75 : 1);
        if (gl.getPixelRatio() !== desired) {
          gl.setPixelRatio(desired);
          draw();
        }
      });
    clearTimeout(settle);
    clearTimeout(finish);
    settle = window.setTimeout(() => {
      stamp = 0;
      if (gl.getPixelRatio() !== ratio) gl.setPixelRatio(ratio);
      steps.value = Math.min(maximum, 128);
      draw();
      if (maximum > 128)
        finish = window.setTimeout(() => {
          steps.value = maximum;
          draw();
        }, 130);
    }, 125);
  };
  const update=()=>{
    clearTimeout(settle);clearTimeout(finish);cancelAnimationFrame(frame);frame=0;
    ratio=gl.getPixelRatio();
    steps.value=appearance.quality==="Interactive"?Math.min(80,maximum):maximum;
    draw();
  };
  window.addEventListener("studio-render",update);
  canvas.addEventListener("pointermove", moving, true);
  canvas.addEventListener("wheel", moving, true);
  draw();
  return () => {
    clearTimeout(settle);
    clearTimeout(finish);
    cancelAnimationFrame(frame);
    window.removeEventListener("studio-render",update);
    canvas.removeEventListener("pointermove", moving, true);
    canvas.removeEventListener("wheel", moving, true);
    if (gl.getPixelRatio() !== ratio) gl.setPixelRatio(ratio);
  };
}

/** Weighted blended transparency for a group of intersecting isosurfaces.
 * RGB stores weighted radiance, A accumulates optical thickness. The resolve
 * is independent of triangle order. Depth weighting approximates occlusion.
 * Volumetric integration and quantitative scalar maps stay on separate paths.
 */
export function transparentShells(
  view: Pick<ReturnType<typeof mountViewport>,"gl"|"scene"|"camera"|"passes"|"depthUniforms">,
  surfaces: { geometry: T.BufferGeometry; color: string; opacity: number; source?:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial> }[],
) {
  const { gl, camera, scene, passes } = view;
  if (appearance.transparency==="Standard" || !gl.extensions.has("EXT_color_buffer_float")) return;
  const target = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthBuffer: false,
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
  });
  // Preserve the frontmost sign even when many folds overlap behind it.
  const front = target.clone();
  front.depthBuffer = true;
  const shells = new T.Scene();
  const instances:T.Mesh[]=[];
  const materials = surfaces.map(({ geometry, color, opacity, source }) => {
    const shader = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      transparent: true,
      side: T.DoubleSide,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      uniforms: {
        ...view.depthUniforms,
        flatLight:{value:false},
        nearest: { value: false },
        tint: { value: new T.Color(color) },
        opacity: { value: opacity },
        sceneScale: { value: camera.far / 100 },
      },
      vertexShader: `varying vec3 eye;
        void main(){eye=(modelViewMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*vec4(eye,1.);}`,
      fragmentShader: `varying vec3 eye;
        uniform bool nearest,depthEnabled,flatLight;
        uniform sampler2D opaqueDepth;
        uniform vec2 depthSize;
        uniform vec3 tint;
        uniform float opacity,sceneScale;
        void main(){
          if(depthEnabled && gl_FragCoord.z>texture2D(opaqueDepth,gl_FragCoord.xy/depthSize).x)discard;
          vec3 n=normalize(cross(dFdx(eye),dFdy(eye)));
          float shade=flatLight?1.:.56+.44*max(0.,dot(n,normalize(vec3(-.4,.6,.8))));
          if(nearest){
            gl_FragColor=vec4(tint*shade,-eye.z/sceneScale);
            return;
          }
          float a=clamp(opacity+.25*pow(1.-abs(n.z),2.),.001,.97);
          float weight=-log(1.-a)*clamp(pow(4./max(.1,-eye.z/sceneScale),3.),.4,2.);
          gl_FragColor=vec4(tint*shade*weight,weight);
        }`,
    });
    shader.forceSinglePass = true;
    const mesh=new T.Mesh(geometry,shader);
    if(source)mesh.matrixAutoUpdate=false;
    instances.push(mesh);
    shells.add(mesh);
    return shader;
  });
  const composite = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      transparent: true,
      uniforms: { aoEnabled:{value:true}, accum: { value: target.texture }, nearestLayer: { value: front.texture } },
      vertexShader: `varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `uniform bool aoEnabled;
    uniform sampler2D accum,nearestLayer;varying vec2 coord;
    void main(){
      vec4 v=texture2D(accum,coord);
      if(v.a<.00001)discard;
      vec4 front=texture2D(nearestLayer,coord);
      vec2 texel=1./vec2(textureSize(nearestLayer,0));
      float ao=0.;
      if(aoEnabled)for(int i=0;i<8;i++){
        float theta=float(i)*.785398;
        vec2 delta=vec2(cos(theta),sin(theta))*texel*4.;
        float diff=front.a-texture2D(nearestLayer,coord+delta).a;
        ao+=smoothstep(.005,.03,diff)*(1.-smoothstep(.04,.12,diff));
      }
      vec3 rgb=mix(v.rgb/v.a,front.rgb,.47)*(1.-.035*ao);
      gl_FragColor=vec4(rgb,1.-exp(-v.a));
      #include <colorspace_fragment>
    }`,
    }),
  );
  composite.frustumCulled = false;
  composite.renderOrder = 1;
  scene.add(composite);
  const size = new T.Vector2(),
    background = new T.Color();
  const prepare = () => {
    surfaces.forEach(({source},i)=>{
      if(!source)return;
      source.updateWorldMatrix(true,false);
      instances[i].matrix.copy(source.matrixWorld);
      instances[i].matrixWorldNeedsUpdate=true;
      materials[i].uniforms.tint.value.copy(source.material.color);
      materials[i].uniforms.opacity.value=source.material.opacity;
    });
    composite.material.uniforms.aoEnabled.value=appearance.ao && appearance.style!=="Scientific";
    gl.getDrawingBufferSize(size);
    target.setSize(size.x, size.y);
    front.setSize(size.x, size.y);
    const previous = gl.getRenderTarget(),
      alpha = gl.getClearAlpha();
    gl.getClearColor(background);
    try {
      gl.setClearColor(0, 0);
      gl.setRenderTarget(front);
      for (const shader of materials) {
        shader.uniforms.flatLight.value=appearance.style==="Scientific";
        shader.uniforms.nearest.value = true;
        shader.blending = T.NoBlending;
        shader.depthWrite = shader.depthTest = true;
      }
      gl.render(shells, camera);
      for (const shader of materials) {
        shader.uniforms.nearest.value = false;
        shader.blending = T.CustomBlending;
        shader.depthWrite = shader.depthTest = false;
      }
      gl.setRenderTarget(target);
      gl.render(shells, camera);
    } finally {
      gl.setRenderTarget(previous);
      gl.setClearColor(background, alpha);
    }
  };
  passes.add(prepare);
  return () => {
    passes.delete(prepare);
    scene.remove(composite);
    composite.material.dispose();
    composite.geometry.dispose();
    front.dispose();
    target.dispose();
    materials.forEach((m) => m.dispose());
  };
}
