import { finishes, type Finish } from "./visualization";
import {brickMaxima} from "./volume";
import * as T from "three";
import { fraction } from "./scale";

export type Vec = [number, number, number];
export type PackedLayer =
  | { type: "segments"; positions: Float32Array; color: string; opacity?: number }
  | { type: "indexed"; positions: Float32Array; indices: Uint16Array | Uint32Array; color: string; opacity?: number };

export type Scale = { stops: [number, string][]; min: number; max: number; unit: string; log: boolean; scaleFactor?:number };
export type Layer =
  | { type: "lines"; directions?:Vec[]; points: Vec[]; line: { color: string | number[]; width: number }; opacity?: number; scale?: Scale }
  | {
      type: "surface";
      points: Vec[];
      triangles: number[][];
      indexed?: boolean;
      /** Reuse packed coordinates and indices across immutable FEM frames. */
      staticMesh?: boolean;
      finish?: Finish;
      // Normalized scalar opacity at each vertex, independent of the color field.
      opacityValues?: Float32Array;
      intensity?: number[];
      perCell?: boolean;
      relief?: boolean;
      scale?: Scale;
      facecolor?: string[];
      vertexcolor?: string[];
      color?: string;
      opacity?: number;
      name?: string;
      meta?: number;
    }
  | { type: "volume"; skipEmpty?:boolean; gradient?:number; quadrature?: Float32Array; samples: Float32Array; dimensions: Vec; scale: Scale; threshold: number; transfer?: Vec; extinction?: number; plane?: [number,number,number,number] };

export function ramp(stops: Scale["stops"], t: number) {
  const i = stops.findIndex(([u]) => u >= t);
  if (i <= 0) return new T.Color(stops[i === 0 ? 0 : stops.length - 1][1]);
  const [a, c] = stops[i - 1],
    [b, d] = stops[i];
  return new T.Color(c).lerp(new T.Color(d), (t - a) / (b - a));
}

// Interpolate the scalar before mapping to color, including on logarithmic scales.
const mapShader = `
 uniform float low,high,scaleFactor;
 uniform bool logarithmic;
 uniform sampler2D palette;
 uniform vec4 sections[6],clipBall;
 uniform int sectionCount;
 vec3 shade(float value){
  float t=high>low?(value-low)/(high-low):.5;
  float floorValue=max(low,high*1.e-6);
  if(logarithmic && high>floorValue && floorValue>0.)
    t=log(max(value,floorValue)/floorValue)/log(high/floorValue);
  if(scaleFactor>0. && high>low)
    t=(asinh(value/scaleFactor)-asinh(low/scaleFactor))/(asinh(high/scaleFactor)-asinh(low/scaleFactor));
  return texture2D(palette,vec2(clamp(t,0.,1.),.5)).rgb;
 }
`;
const rayShader = `
 precision highp sampler3D;
 uniform sampler3D field,bricks;
 uniform bool skipEmpty,customCurve;
 uniform float gradientStrength;
 uniform sampler2D curve;
 uniform sampler2D opaqueDepth;
 uniform bool depthEnabled;
 uniform vec2 depthSize;
 uniform mat4 inverseProjection;
 uniform vec3 span;
 uniform float threshold, extinction;
 uniform vec3 transfer;
 uniform vec4 cutPlane;
 uniform int opticalMode, raySteps;
 uniform float angle, decibels, gain, glow, fronts, brightness;
 uniform sampler3D quadrature;
 varying vec3 local;
 void main(){
  vec3 direction=isOrthographic ? -vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]) : normalize(local-cameraPosition);
  vec3 start=local/span+.5;
  vec3 stepDir=direction/span;
  vec3 distances=(step(.0,stepDir)-start)/(stepDir+vec3(1.e-15));
  distances=mix(vec3(1.e30),distances,greaterThan(abs(direction),vec3(1.e-7)));
  float lengthInside=min(distances.x,min(distances.y,distances.z));
  if(depthEnabled){
    vec2 screenUV=gl_FragCoord.xy/depthSize;
    float depth=texture2D(opaqueDepth,screenUV).x;
    if(depth<1.){
      vec4 hit=inverseProjection*vec4(screenUV*2.-1.,depth*2.-1.,1.);
      float startZ=(viewMatrix*vec4(local,1.)).z;
      float dz=(viewMatrix*vec4(direction,0.)).z;
      lengthInside=min(lengthInside,(hit.z/hit.w-startZ)/dz);
    }
  }
  float entry=dot(cutPlane,vec4(local,1.));
  float rate=dot(direction,cutPlane.xyz);
  if(rate<0.)lengthInside=min(lengthInside,-entry/rate);
  float begin=entry<0. && rate>0.?-entry/rate:0.;
  for(int plane=0;plane<6;plane++){
    if(plane>=sectionCount)break;
    float offset=dot(sections[plane],vec4(local,1.));
    float slope=dot(direction,sections[plane].xyz);
    if(abs(slope)<1.e-12){if(offset<0.)discard;}
    else if(slope<0.)lengthInside=min(lengthInside,-offset/slope);
    else begin=max(begin,-offset/slope);
  }
  if(clipBall.w>0.){
    vec3 q=local-clipBall.xyz;
    float b=dot(q,direction);
    float disc=b*b-dot(q,q)+clipBall.w*clipBall.w;
    if(disc<0.)discard;
    begin=max(begin,-b-sqrt(disc));lengthInside=min(lengthInside,-b+sqrt(disc));
  }
  if(lengthInside<=begin || (entry<0. && rate<=0.))discard;
  vec3 dims=vec3(textureSize(field,0));
  vec4 sum=vec4(0.);
  float stride=(lengthInside-begin)/float(raySteps);
  float distanceAlong=begin;
  float previous=0.;
  for(int i=0;i<raySteps*2;i++){
    if(distanceAlong>=lengthInside) break;
    float ds=min(stride,lengthInside-distanceAlong);
    vec3 p=start+stepDir*(distanceAlong+.5*ds);
    if(dot(cutPlane,vec4((p-.5)*span,1.))<0.){ distanceAlong+=ds; continue; }
    vec3 uv=(p*(dims-1.)+.5)/dims;
    // Advance only by whole sample strides so interpolation stays aligned.
    // Do not skip adaptive half-steps at steep optical transitions.
    bool complexGrid = opticalMode==2 || opticalMode==3;
    if(skipEmpty && (opticalMode==0 || (complexGrid && previous<.079*gain && threshold>0.))){
      vec3 voxel=clamp(p,0.,1.)*(dims-1.);
      ivec3 cell=ivec3(floor(voxel/8.));
      float bound=texelFetch(bricks,cell,0).r;
      float limit=complexGrid ? min(threshold*.99999,.079*gain) : threshold;
      if(bound<limit){
        vec3 velocity=stepDir*(dims-1.);
        vec3 edge=(vec3(cell)+step(vec3(0.),velocity))*8.;
        vec3 delta=mix(vec3(1.e30),(edge-voxel)/(velocity+vec3(1.e-30)),greaterThan(abs(velocity),vec3(1.e-15)));
        float jump=min(delta.x,min(delta.y,delta.z));
        // Leave one sample in the brick to seed the next gradient test.
        float count=floor(jump/stride);
        if(!complexGrid || count>=2.){
          distanceAlong+=stride*max(1.,count-(complexGrid?1.:0.));
          if(complexGrid) previous=0.;
          continue;
        }
      }
    }
    float v=texture(field,uv).r;
    float colorValue=v;
    if(opticalMode==2 || opticalMode==3){
      float im=texture(quadrature,uv).r;
      float instantaneous=v*cos(angle)+im*sin(angle);
      float amplitude=length(vec2(v,im));
      colorValue=opticalMode==2 ? atan(im,v) : instantaneous;
      v=opticalMode==2 ? amplitude : abs(instantaneous);
    }
    // Split intervals at steep transitions. Shorten the integrated path by
    // the same factor so step density does not change optical thickness.
    if(opticalMode>0 && abs(v-previous)>.08*gain && i>0){
      ds*=.5;
      uv=((start+stepDir*(distanceAlong+.5*ds))*(dims-1.)+.5)/dims;
      v=texture(field,uv).r;
      colorValue=v;
      if(opticalMode==2 || opticalMode==3){
        float im=texture(quadrature,uv).r;
        colorValue=opticalMode==2 ? atan(im,v) : v*cos(angle)+im*sin(angle);
        v=opticalMode==2 ? length(vec2(v,im)) : abs(colorValue);
      }
    }
    previous=v;
    distanceAlong+=ds;
    if(v<threshold || (opticalMode>0 && v<=0.)) continue;
    float fraction=clamp((v-threshold)/max((opticalMode>0?gain:high)-threshold,1.e-30),0.,1.);
    if(decibels>0.){
      float db=10.*log(max(v/gain,1.e-30))/log(10.);
      if(db < -decibels)continue;
      fraction=clamp(1.+db/decibels,0.,1.);
      colorValue=fraction*high;
    }
    float weight=fraction<.5 ? mix(transfer.x,transfer.y,2.*fraction) : mix(transfer.y,transfer.z,2.*fraction-1.);
    if(customCurve)weight=texture2D(curve,vec2((fraction*255.+.5)/256.,.5)).r;
    float density=extinction>=0. ? extinction*max(v,0.) :
      8.*weight/(opticalMode>0 ? max(min(span.x,min(span.y,span.z)),.18*max(span.x,max(span.y,span.z))) : max(span.x,max(span.y,span.z)));
    float alpha=1.-exp(-density*ds);
    vec3 rgb=shade(colorValue);
    if(gradientStrength>0.){
      vec3 h=1./dims;
      vec3 g=vec3(texture(field,uv+vec3(h.x,0,0)).r-texture(field,uv-vec3(h.x,0,0)).r,
        texture(field,uv+vec3(0,h.y,0)).r-texture(field,uv-vec3(0,h.y,0)).r,
        texture(field,uv+vec3(0,0,h.z)).r-texture(field,uv-vec3(0,0,h.z)).r)*(dims-1.)/span;
      if(length(g)>0.)rgb*=mix(1.,.35+.65*abs(dot(normalize(g),direction)),gradientStrength);
    }
    if(opticalMode==2){
      rgb*=mix(1.,sqrt(clamp(v/gain,0.,1.)),brightness);
      if(fronts>0.){
        float band=smoothstep(.97,.999,cos(fronts*(colorValue-angle)));
        rgb=mix(rgb,vec3(1.),.78*band);
        alpha=1.-exp(-density*ds*(.18+6.*band));
      }
    }
    sum+=(1.-sum.a)*vec4(rgb*(1.+glow*fraction)*alpha,alpha);
    if(sum.a>.995)break;
  }
  if(sum.a<.001)discard;
  gl_FragColor=vec4(sum.rgb/sum.a,sum.a);
  #include <colorspace_fragment>
 }`;

const coordinates = new WeakMap<Vec[],Float32Array>();
const connectivity = new WeakMap<number[][],{vertices:number;ids:Uint16Array|Uint32Array}>();

export function buildLayer(layer: Layer | PackedLayer, domain: Vec, linearFloat: boolean) {
  if(layer.type==="volume"){
    if(layer.dimensions.some(n=>!Number.isInteger(n)||n<1) || layer.samples.length!==layer.dimensions.reduce((a,b)=>a*b,1))
      throw RangeError("Volume samples must match the grid");
    if(layer.quadrature && layer.quadrature.length!==layer.samples.length) throw RangeError("Mismatched complex grids");
    if(layer.transfer && (layer.transfer.length!==3 || !layer.transfer.every(v=>Number.isFinite(v) && v>=0 && v<=1)))
      throw RangeError("Use three opacity weights in [0,1]");
    if(layer.extinction!==undefined && (!Number.isFinite(layer.extinction)||layer.extinction<0))
      throw RangeError("Expected finite nonnegative extinction");
  }
  const geometry = layer.type === "volume" ? new T.BoxGeometry(...domain) : new T.BufferGeometry();
  if (layer.type === "segments" || layer.type === "indexed") {
    if (layer.positions.length % (layer.type === "segments" ? 6 : 3)) throw Error("Incomplete XYZ coordinates");
    geometry.setAttribute("position", new T.BufferAttribute(layer.positions, 3));
    const opacity = layer.opacity ?? 1;
    const style = { color: layer.color, opacity, transparent: opacity < 1, depthWrite: opacity === 1 };
    if (layer.type === "segments") return new T.LineSegments(geometry, new T.LineBasicMaterial(style));
    if (layer.indices.length % 3) throw Error("Incomplete triangle indices");
    geometry.setIndex(new T.BufferAttribute(layer.indices, 1));
    return new T.Mesh(geometry, new T.MeshBasicMaterial({ ...style, side: T.DoubleSide }));
  }
  if (layer.type === "lines") {
    if(layer.directions){
      // Project each vector into the camera plane. Pixel offsets keep the wings
      // legible through zoom and preserve foreshortening of the shaft.
      const positions:number[]=[],directions:number[]=[],glyph:number[]=[];
      layer.points.forEach((point,i)=>{
        for(const [x,y] of [[-8,0],[8,0],[8,0],[3,3],[8,0],[3,-3]]){
          positions.push(...point);
          directions.push(...layer.directions![i]);
          glyph.push(x,y);
        }
      });
      geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
      geometry.setAttribute("direction",new T.Float32BufferAttribute(directions,3));
      geometry.setAttribute("glyph",new T.Float32BufferAttribute(glyph,2));
      const size=new T.Vector2();
      const material=new T.ShaderMaterial({
        uniforms:{size:{value:size}},depthWrite:false,transparent:true,
        vertexShader:`
          attribute vec3 direction;
          attribute vec2 glyph;
          uniform vec2 size;
          void main(){
            vec2 dir=(mat3(modelViewMatrix)*direction).xy;
            vec2 side=vec2(-dir.y,dir.x);
            gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
            gl_Position.xy+=2.*(dir*glyph.x+side*glyph.y)/size*gl_Position.w;
            gl_Position.z-=.00005;
          }`,
        fragmentShader:"void main(){gl_FragColor=vec4(1.);}"
      });
      const lines=new T.LineSegments(geometry,material);
      lines.onBeforeRender=renderer=>{renderer.getSize(size)};
      lines.renderOrder=5;
      return lines;
    }
    const points: number[] = [],
      colors: number[] = [];
    const color = layer.line.color;
    for (let i = 1; i < layer.points.length; i++) {
      if (!Number.isFinite(layer.points[i - 1][0]) || !Number.isFinite(layer.points[i][0])) continue;
      for (const j of [i - 1, i]) {
        points.push(...layer.points[j]);
        if (typeof color !== "string" && layer.scale) {
          const { stops, min, max, log } = layer.scale;
          colors.push(...ramp(stops, fraction(color[j], min, max, log, layer.scale.scaleFactor)).toArray());
        }
      }
    }
    geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    if (colors.length) geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    return new T.LineSegments(
      geometry,
      new T.LineBasicMaterial({
        color: typeof color === "string" ? color : "#ffffff",
        vertexColors: !!colors.length,
        opacity: layer.opacity ?? 1,
        transparent: true,
        depthWrite: false,
        linewidth: layer.line.width,
      }),
    );
  }
  if (layer.type === "surface") {
    const shared = layer.indexed && !layer.perCell && !layer.facecolor;
    const count = shared ? layer.points.length : layer.triangles.length * 3;
    const reuse = shared && layer.staticMesh;
    const packed = reuse ? coordinates.get(layer.points) : undefined;
    const positions = packed ?? new Float32Array(count * 3);
    const weights = layer.opacityValues && new Float32Array(count);
    if (weights && layer.opacityValues!.length !== layer.points.length)
      throw RangeError("Expected one opacity per surface vertex");
    const samples = layer.intensity && new Float32Array(count);
    const colors = !layer.scale && (layer.facecolor || layer.vertexcolor) ? new Float32Array(count * 3) : undefined;
    const tint = new T.Color();
    if(shared){
      const previous = reuse ? connectivity.get(layer.triangles) : undefined;
      if (previous && previous.vertices===count) {
        geometry.setIndex(new T.BufferAttribute(previous.ids,1));
      } else {
        const ids = count>65535 ? new Uint32Array(3*layer.triangles.length) : new Uint16Array(3*layer.triangles.length);
        layer.triangles.forEach((face,i)=>{
          // Additional entries are FEM region and boundary tags.
          for(let k=0;k<3;k++){
            const j=face[k];
            if(!Number.isInteger(j)||j<0||j>=count)throw RangeError("Invalid surface triangle");
            ids[3*i+k]=j;
          }
        });
        geometry.setIndex(new T.BufferAttribute(ids,1));
        if(reuse)connectivity.set(layer.triangles,{vertices:count,ids});
      }
      if (!packed) {
        layer.points.forEach((point,i)=>positions.set(point,i*3));
        if (reuse) coordinates.set(layer.points,positions);
      }
      if(weights)weights.set(layer.opacityValues!);
      if(samples)samples.set(layer.intensity!.length>count ? layer.intensity!.slice(0,count) : layer.intensity!);
      if(colors)layer.points.forEach((_,i)=>tint.set(layer.vertexcolor![i]).toArray(colors,i*3));
    }else layer.triangles.forEach((face, i) => {
      for (let k = 0; k < 3; k++) {
        const j = face[k], offset = i * 3 + k;
        positions.set(layer.points[j], offset * 3);
        if(weights)weights[offset]=layer.opacityValues![j];
        if (samples && layer.intensity) samples[offset] = layer.intensity[layer.perCell ? i : j];
        if (colors) tint.set(layer.facecolor?.[i] ?? layer.vertexcolor?.[j] ?? "#ffffff").toArray(colors, offset * 3);
      }
    });
    geometry.setAttribute("position", new T.BufferAttribute(positions, 3));
    if (weights) geometry.setAttribute("weight", new T.BufferAttribute(weights, 1));
    if (layer.finish && !layer.scale) {
      const [color, metalness, roughness] = finishes[layer.finish];
      const glass = layer.finish === "Glass";
      geometry.computeVertexNormals();
      const mesh = new T.Mesh(geometry, new T.MeshPhysicalMaterial({
        color, metalness, roughness, side: T.DoubleSide,
        opacity: layer.opacity ?? 1, transparent: (layer.opacity ?? 1) < 1,
        depthWrite: (layer.opacity ?? 1) === 1,
        transmission: glass ? 0.88 : 0, ior: 1.48,
        thickness: glass ? Math.max(...domain) * 0.015 : 0,
        clearcoat: layer.finish === "Ceramic" ? 0.6 : 0,
        anisotropy: metalness > 0.5 ? 0.45 : 0,
      }));
      mesh.castShadow = !glass;
      mesh.receiveShadow = true;
      return mesh;
    }
    if (samples) geometry.setAttribute("scalar", new T.BufferAttribute(samples, 1).setUsage(T.DynamicDrawUsage));
    if (!layer.scale) {
      if (colors) geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
      return new T.Mesh(
        geometry,
        new T.MeshBasicMaterial({
          color: layer.color ?? "#ffffff",
          vertexColors: !!colors,
          side: T.DoubleSide,
          transparent: (layer.opacity ?? 1) < 1,
          opacity: layer.opacity ?? 1,
          depthWrite: (layer.opacity ?? 1) === 1,
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1,
        }),
      );
    }
  }
  const { min, max, log, stops } = layer.scale!;
  const buffer = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    const c = ramp(stops, i / 255);
    buffer.set([c.r * 255, c.g * 255, c.b * 255, 255], i * 4);
  }
  const palette = new T.DataTexture(buffer, 256, 1);
  palette.minFilter = palette.magFilter = T.LinearFilter;
  palette.needsUpdate = true;
  const volume = layer.type === "volume";
  const field = volume ? new T.Data3DTexture(layer.samples, ...layer.dimensions) : null;
  const quadrature = volume && layer.quadrature ? new T.Data3DTexture(layer.quadrature, ...layer.dimensions) : null;
  for (const texture of [field, quadrature]) if (texture) {
    texture.format = T.RedFormat;
    texture.type = T.FloatType;
    texture.magFilter = texture.minFilter = linearFloat ? T.LinearFilter : T.NearestFilter;
    texture.needsUpdate = true;
  }
  const grid = volume && (layer.skipEmpty ?? (!layer.quadrature && layer.samples.length >= 128**3 && layer.threshold > 0))
    ? brickMaxima(layer.samples, layer.dimensions, layer.quadrature) : null;
  const bricks=grid?new T.Data3DTexture(grid.maxima,...grid.shape):null;
  if(bricks){bricks.format=T.RedFormat;bricks.type=T.FloatType;bricks.needsUpdate=true}
  const curve=volume?new T.DataTexture(new Uint8Array(256),256,1,T.RedFormat):null;
  if(curve){curve.minFilter=curve.magFilter=T.LinearFilter;curve.needsUpdate=true}
  const weighted = !!geometry.getAttribute("weight");
  const alpha = layer.type === "surface" ? layer.opacity ?? 1 : 1;
  const material = new T.ShaderMaterial({
    side: volume ? T.FrontSide : T.DoubleSide,
    transparent: volume || weighted || alpha < 1,
    depthWrite: !volume && !weighted && alpha === 1,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    uniforms: {
      sections:{value:Array.from({length:6},()=>new T.Vector4())},
      sectionCount:{value:0},clipBall:{value:new T.Vector4(0,0,0,0)},
      surfaceAlpha: { value: alpha },
      relief: { value: layer.type === "surface" && !!layer.relief },
      palette: { value: palette },
      low: { value: min },
      high: { value: max },
      logarithmic: { value: log },
      scaleFactor: { value: layer.scale!.scaleFactor??0 },
      span: { value: new T.Vector3(...domain) },
      field: { value: field },
      bricks:{value:bricks??field},skipEmpty:{value:!!bricks},
      gradientStrength:{value:volume?Math.max(0,Math.min(1,layer.gradient??0)):0},
      curve:{value:curve},customCurve:{value:false},
      quadrature: { value: quadrature ?? field },
      fronts:{value:0}, brightness:{value:0}, opticalMode: { value: 0 }, raySteps: { value: 128 },
      angle: { value: 0 }, gain: { value: max }, decibels: { value: 0 }, glow: { value: 0 },
      cutPlane: { value: new T.Vector4(...(volume && layer.plane || [0,0,0,1])) },
      extinction: { value: volume ? layer.extinction ?? -1 : -1 },
      transfer: { value: new T.Vector3(...(volume && layer.transfer || [0,.5,1])) },
      threshold: { value: volume ? layer.threshold : 0 },
    },
    vertexShader: volume
      ? `varying vec3 local;void main(){local=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
      : `${weighted ? "attribute float weight;" : ""} varying float coverage;attribute float scalar;varying vec3 eyePosition,localPoint;varying float value;void main(){coverage=${weighted ? "weight" : "1."};localPoint=position;eyePosition=(modelViewMatrix*vec4(position,1.)).xyz;value=scalar;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:
      mapShader +
      (volume
        ? rayShader
        : `varying vec3 eyePosition,localPoint;uniform bool relief;varying float coverage;uniform float surfaceAlpha;varying float value;void main(){
    for(int i=0;i<6;i++){
      if(i>=sectionCount)break;
      if(dot(sections[i],vec4(localPoint,1.))<0.)discard;
    }
    if(clipBall.w>0.&&distance(localPoint,clipBall.xyz)>clipBall.w)discard;
    vec3 rgb=shade(value);
    if(relief){
       vec3 n=normalize(cross(dFdx(eyePosition),dFdy(eyePosition)));
       rgb*=.48+.65*max(dot(n,normalize(vec3(-.5,.75,1.))),0.);
    }
    gl_FragColor=vec4(rgb,surfaceAlpha*clamp(coverage,0.,1.));
    #include <colorspace_fragment>
   }`),
  });
  material.userData.volume=volume;
  material.addEventListener("dispose", () => {
    palette.dispose();
    bricks?.dispose();curve?.dispose();
    field?.dispose();
    quadrature?.dispose();
  });
  return new T.Mesh(geometry, material);
}
