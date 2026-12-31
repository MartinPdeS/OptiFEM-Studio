import { appearance, pixelRatio } from "./appearance";
/** A scalar grid is ordered [x,y,z] with z varying fastest, in physical units. */
export type GridField = {shape:number[];values:number[] | Float32Array};
export type GridPlot = {
  field:GridField; size:number[]; view:"Surface"|"Clip"|"Slice"|"Volume"|"Isosurface";
  camera:{right:number[];down:number[];ray:number[];center:number[];scale:number;perspective:number};
  low:number;high:number;colors:string[];mapping:"linear"|"log"|"asinh";factor:number;
  signed?:boolean;exponent?:number;planes?:number[];axis?:number;oblique?:boolean;cut?:number[];
  bounds?:number[];steps?:64|112|224;levels?:number[];transfer?:number[];isolines?:boolean;
};
export class GridRenderer {
  readonly gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private locations=new Map<string,WebGLUniformLocation|null>();
  private loaded?:GridField;
  private plot?:GridPlot;

  /** Visible plane or boundary in normalized grid coordinates. Integrated
   * volume views use the sample face. Isosurfaces use the first crossing. */
  pick(x:number,y:number) {
    if(!this.plot)return;
    const {view,size,camera,axis=-1,planes=[.5,.5,.5],cut=[0,0,1,0],oblique}=this.plot;
    const u=(x-camera.center[0])/camera.scale, v=(y-camera.center[1])/camera.scale;
    const origin=size.map((_,i)=>u*camera.right[i]+v*camera.down[i]);
    const ray=origin.map((o,i)=>camera.ray[i]+camera.perspective*o);
    const {bounds=[0,0,0,1,1,1],steps=112}=this.plot;
    let start=-Infinity,end=Infinity;
    for(let i=0;i<3;i++){
      if(Math.abs(ray[i])<1e-8){
        if(origin[i]<(bounds[i]-.5)*size[i] || origin[i]>(bounds[i+3]-.5)*size[i])return;
        continue;
      }
      const a=((bounds[i]-.5)*size[i]-origin[i])/ray[i],b=((bounds[i+3]-.5)*size[i]-origin[i])/ray[i];
      start=Math.max(start,Math.min(a,b));end=Math.min(end,Math.max(a,b));
    }
    if(end<start)return;
    let hit=start;
    if(view==="Clip" || view==="Slice" && oblique){
      const speed=ray.reduce((sum,d,i)=>sum+d*cut[i],0);
      const side=origin.reduce((sum,o,i)=>sum+o*cut[i],-cut[3]);
      if(view==="Slice"){
        if(Math.abs(speed)<1e-8)return;
        hit=-side/speed;
      }else if(side+speed*start<0){
        if(speed<=1e-8)return;
        hit=-side/speed;
      }
    }else if(view==="Slice"){
      hit=Infinity;
      for(let i=0;i<3;i++){
        if((axis>=0 && axis!==i)||Math.abs(ray[i])<1e-8)continue;
        const t=((planes[i]-.5)*size[i]-origin[i])/ray[i];
        if(t>=start-1e-9)hit=Math.min(hit,t);
      }
    }else if(view==="Isosurface"){
      // Match the fragment shader's ray steps and trilinear texture samples.
      const {field:{shape,values},levels=[]}=this.plot;
      if(!levels.length || end<=start)return;
      const step=(end-start)/steps;
      let previous=0;
      hit=Infinity;
      for(let j=0;j<=steps;j++){
        const t=start+j*step;
        const q=origin.map((o,i)=>Math.min(1,Math.max(0,.5+(o+t*ray[i])/size[i]))*(shape[i]-1));
        const cell=q.map(Math.floor);
        let value=0;
        for(let vertex=0;vertex<8;vertex++){
          let weight=1,index=0;
          for(let axis=0;axis<3;axis++){
            const upper=(vertex>>axis)&1;
            const f=q[axis]-cell[axis];
            weight*=upper?f:1-f;
            index=index*shape[axis]+Math.min(shape[axis]-1,cell[axis]+upper);
          }
          value+=weight*values[index];
        }
        if(j && value!==previous){
          for(const level of levels){
            const u=(level-previous)/(value-previous);
            if(u>=0 && u<=1)hit=Math.min(hit,t-(1-u)*step);
          }
          if(Number.isFinite(hit))break;
        }
        previous=value;
      }
    }else if(view==="Volume"){
      if(Math.abs(ray[2])<1e-8)return;
      hit=((bounds[2]-.5)*size[2]-origin[2])/ray[2];
      if(oblique && ray.reduce((s,v,i)=>s+(origin[i]+v*hit)*cut[i],-cut[3])<0)return;
    }
    if(hit<start-1e-9 || hit>end+1e-9)return;
    return origin.map((o,i)=>Math.min(1,Math.max(0,.5+(o+hit*ray[i])/size[i])));
  }

  constructor(private volume:HTMLCanvasElement) {
    const gl = this.volume.getContext("webgl2", { alpha: true, premultipliedAlpha: true });
    if (!gl?.getExtension("OES_texture_float_linear"))
      throw Error("GPU volume rendering requires WebGL 2 with floating-point filtering.");
    const program = gl.createProgram()!;
    for (const [type, src] of [
      [
        gl.VERTEX_SHADER,
        `#version 300 es
 void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}`,
      ],
      [
        gl.FRAGMENT_SHADER,
        `#version 300 es
 precision highp float;
 uniform highp sampler3D field;
 uniform vec3 rightAxis,downAxis,ray,size;
 uniform vec2 screen,limits;uniform float perspectiveFactor;
 uniform float scale;
 uniform vec3 planes,boxLow,boxHigh;
 uniform int steps;
 uniform bool flatLight;
 uniform int sliceAxis;
 uniform bool oblique,logarithmic,compress,diverging,slices,outerFace,clip,contours;
 uniform vec3 transfer;
 uniform vec4 cut;
 uniform float exponent;
 uniform int stopCount;
 uniform int surfaceCount;
 uniform float levels[8],factor;
 uniform vec3 colors[16];
 float mapped(float value){
 if(logarithmic)return log(max(value,1.e-37));
 if(compress)return asinh(value/factor);
 return value;
 }
 out vec4 pixel;
 vec3 palette(float f){
 float t=clamp(f,0.,1.)*float(stopCount-1);int i=min(stopCount-2,int(t));return mix(colors[i],colors[i+1],t-float(i));}
 void main(){
 vec2 uv=(gl_FragCoord.xy-screen*.5)/scale;
 vec3 origin=(uv.x*rightAxis-uv.y*downAxis)/size+.5;
 vec3 direction=(ray+perspectiveFactor*(uv.x*rightAxis-uv.y*downAxis))/size;
 vec3 inv=1./mix(direction,vec3(1.e-8),lessThan(abs(direction),vec3(1.e-8)));
 vec3 a=(boxLow-origin)*inv,b=(boxHigh-origin)*inv;
 vec3 near=min(a,b),far=max(a,b);
 float start=max(max(near.x,near.y),near.z),end=min(min(far.x,far.y),far.z);
 if(end<=start)discard;
 vec3 nodes=vec3(textureSize(field,0));
 float low=mapped(limits.x),span=max(1.e-20,mapped(limits.y)-low);
 // Intersect in normalized space. A plane is given in model coordinates.
 if(clip || (oblique && (slices || surfaceCount==0 && !outerFace))){
   float speed=dot(direction*size,cut.xyz);
   float side=dot((origin-.5)*size,cut.xyz)-cut.w;
   if(slices){
     if(abs(speed)<1.e-8)discard;
     float t=-side/speed;
     if(t<start || t>end)discard;
     start=t;
   }
   else if(abs(speed)<1.e-8){if(side<0.)discard;}
   else if(speed>0.)start=max(start,-side/speed);
   else end=min(end,-side/speed);
   if(!slices && end<=start)discard;
 }
 if(outerFace || clip || slices){

   float hit=slices && !oblique?end:start;
   bool visible=!slices || oblique;
   for(int axis=0;axis<3;axis++){
     if(!slices || oblique)break;
     if(sliceAxis>=0 && axis!=sliceAxis)continue;
     if(abs(direction[axis])<1.e-8)continue;
     float t=(planes[axis]-origin[axis])/direction[axis];
     if(t>=start && t<=hit){hit=t;visible=true;}
   }
   if(!visible)discard;
   vec3 p=origin+direction*hit;
   float value=texture(field,(p.zyx*(nodes-1.)+.5)/nodes).r;
   float t=(mapped(value)-low)/span;
   vec3 color=palette(t);
   float edge=abs(fract(t*10.+.5)-.5);
   if(contours && t>.05 && t<.95)color*=mix(.45,1.,smoothstep(0.,max(.001,fwidth(t)*9.),edge));
   pixel=vec4(color,1.);
   return;
 }
 float stepSize=(end-start)/float(steps);
 vec4 sum=vec4(0.);
 float previous=0.;
 for(int i=0;i<=steps;i++){
   if(surfaceCount==0 && i==steps)break;
   vec3 p=origin+direction*(start+(float(i)+(surfaceCount==0?.5:0.))*stepSize);
   vec3 q=(p.zyx*(nodes-1.)+.5)/nodes;
   float value=texture(field,q).r;
   float f=clamp((mapped(value)-low)/span,0.,1.);
   if(surfaceCount>0){
     if(i>0 && value!=previous){
       // Composite crossed levels front to back even when one ray step
       // spans several levels near a concentrated source.
       for(int j=0;j<8;j++){
         if(j>=surfaceCount)break;
         float level=levels[value>previous?j:surfaceCount-1-j];
         float u=(level-previous)/(value-previous);
         if(u>1. || u<0. || (u==0. && i>1))continue;
         vec3 point=p-direction*((1.-u)*stepSize);
         vec3 coord=(point.zyx*(nodes-1.)+.5)/nodes;
         vec3 d=1./nodes;
         vec3 gradient=vec3(
           texture(field,coord+vec3(d.x,0,0)).r-texture(field,coord-vec3(d.x,0,0)).r,
           texture(field,coord+vec3(0,d.y,0)).r-texture(field,coord-vec3(0,d.y,0)).r,
           texture(field,coord+vec3(0,0,d.z)).r-texture(field,coord-vec3(0,0,d.z)).r);
         vec3 normal=gradient.zyx*(nodes.zyx-1.)/size;
         float shade=flatLight?1.:.48+.52*abs(dot(normal/max(length(normal),1.e-20),normalize(ray+vec3(.3,-.4,.15))));
         float alpha=surfaceCount==1?1.:.28;
         sum+=(1.-sum.a)*alpha*vec4(palette((mapped(level)-low)/span)*shade,1.);
       }
     }
     if(sum.a>.995)break;
     previous=value;
     continue;
   }
 float strength=diverging?abs(2.*f-1.):max(0.,f);
 if(diverging && limits.y==0.)strength=0.;
 vec3 color=palette(f);


 // Fixed volume extinction per sample diagonal, independent of geometry opacity.
 float weight=strength<.5?mix(transfer.x,transfer.y,2.*strength):mix(transfer.y,transfer.z,2.*strength-1.);
 float alpha=1.-exp(-16.*stepSize*length(direction*size)/length(size)*pow(weight,exponent));
 sum+=(1.-sum.a)*alpha*vec4(color,1.);
 if(sum.a>.995)break;
 }
 pixel=sum;
 }`,
      ],
    ] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh) ?? "Shader compilation failed");
      gl.attachShader(program, sh);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program) ?? "Shader linking failed");
    gl.useProgram(program);
    gl.bindTexture(gl.TEXTURE_3D, gl.createTexture());
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(gl.TEXTURE_3D, key, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    this.gl = gl;
    this.program = program;
  }

  draw(w:number,h:number,plot:GridPlot) {
    const {field,view,camera,colors,levels=[],size}=plot;
    if(colors.length<2 || colors.length>16 || levels.length>8) throw RangeError("Invalid color or level count");
    const gl = this.gl,
      loc = (key:string) => {
        if(!this.locations.has(key))this.locations.set(key,gl.getUniformLocation(this.program,key));
        return this.locations.get(key)!;
      };
    const {bounds=[0,0,0,1,1,1],steps=112}=plot;
    if(bounds.length!==6 || bounds.some((v,i)=>!Number.isFinite(v)||v<0||v>1||(i<3&&v>=bounds[i+3])))throw RangeError("Invalid grid bounds");
    if(![64,112,224].includes(steps))throw RangeError("Invalid sampling density");
    gl.uniform3fv(loc("boxLow"),bounds.slice(0,3));
    gl.uniform3fv(loc("boxHigh"),bounds.slice(3));
    gl.uniform1i(loc("steps"),steps);
    const ratio=pixelRatio(w,h,1);
    const originalHeight=h;
    w = Math.round(w*ratio);
    h = Math.round(h*ratio);
    gl.uniform1i(loc("flatLight"),+(appearance.style==="Scientific"));
    if (this.volume.width !== w || this.volume.height !== h) {
      this.volume.width = w;
      this.volume.height = h;
    }
    gl.viewport(0, 0, w, h);
    if (this.loaded !== field) {
      const [nx, ny, nz] = field.shape;
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.R32F, nz, ny, nx, 0, gl.RED, gl.FLOAT, field.values instanceof Float32Array?field.values:new Float32Array(field.values));
      this.loaded = field;
    }

    gl.uniform1i(loc("compress"), +(plot.mapping==="asinh"));
    gl.uniform1i(loc("logarithmic"), +(plot.mapping==="log"));
    gl.uniform1i(loc("diverging"), +!!plot.signed);
    gl.uniform1f(loc("exponent"),plot.exponent ?? 1);
    gl.uniform1f(loc("perspectiveFactor"),camera.perspective);
    gl.uniform1f(loc("scale"),ratio*camera.scale);
    gl.uniform2f(loc("screen"),2*ratio*camera.center[0],2*ratio*(originalHeight-camera.center[1]));
    gl.uniform1i(loc("oblique"),+!!plot.oblique);
    gl.uniform1i(loc("slices"),+(view==="Slice"));
    gl.uniform1i(loc("outerFace"),+(view==="Surface"));
    gl.uniform1i(loc("clip"),+(view==="Clip"));
    gl.uniform1i(loc("contours"),+!!plot.isolines);
    gl.uniform4fv(loc("cut"),plot.cut??[0,0,1,0]);
    gl.uniform3fv(loc("transfer"),plot.transfer??[0,.5,1]);
    gl.uniform1i(loc("sliceAxis"),plot.axis??-1);
    gl.uniform3fv(loc("planes"),plot.planes??[.5,.5,.5]);
    gl.uniform1i(loc("surfaceCount"),levels.length);
    if(levels.length)gl.uniform1fv(loc("levels[0]"),levels);
    gl.uniform1i(loc("stopCount"),colors.length);
    gl.uniform3fv(loc("colors[0]"),colors.flatMap(s=>s.match(/[a-f0-9]{2}/gi)!.map(c=>parseInt(c,16)/255)));
    gl.uniform2f(loc("limits"),plot.low,plot.high);
    gl.uniform1f(loc("factor"),plot.factor);
    gl.uniform3fv(loc("size"),size);
    gl.uniform3fv(loc("rightAxis"),camera.right);
    gl.uniform3fv(loc("downAxis"),camera.down);
    gl.uniform3fv(loc("ray"),camera.ray);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES,0,3);
    this.plot=plot;
  }
}
