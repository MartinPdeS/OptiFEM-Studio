import { GeometryShell, type Shell } from "./geometryShell";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DependencyList } from "react";
import { Play, Pause } from "lucide-react";
import { InspectorCard } from "./InspectorCard";
import { frameVolume } from "./framing";
import type { VolumeState } from "./archive";
import type { Dispatch, SetStateAction } from "react";
import * as T from "three";
import { buildLayer, mountViewport, streamTube, type StudioCamera } from "../vendor/scientific-renderer";
import { projectField } from "./results/electromagnetics";
import { palettes } from "./fieldScale";
import { Check, Choice } from "./controls";
import { formatQuantity } from "./quantities";
import type { Vec, Volume, VolumeResult } from "./solid";
import { displayField } from "./tetra";
import { volumeFigure } from "./volumeView";
import { scatteredElectric, redistributedPower, type temReference, signedSurfaces, type waveComponents, type WaveSettings } from "./waveLayers";
import "./wavefield.css";

type Viewport = ReturnType<typeof mountViewport>;
type TEM = ReturnType<typeof temReference>;
type Components = ReturnType<typeof waveComponents>;

const figureDefaults = {
  grid:false, frame:false, palette:"Inferno", paths:false, local:false, revision:0,
  quality:"", log:false, overlay:false, cross:false, arrows:0, showMax:false
};
const diverging=["#297dff","#30ceff","#566782","#ffb142","#ff581b"];
const redistributionRamp=diverging.map((color,i)=>color+" "+[0,40,50,60,100][i]+"%").join(",");
const colors = ["#397fff","#ff424f"];


// Retain the other GPU layers while the optical phase or a single slider changes.
function useLayer(view:Viewport | null, build:(group:T.Group,viewport:Viewport)=>void, deps:DependencyList) {
  useLayoutEffect(()=>{
    if (!view) return;
    const group = new T.Group();
    build(group,view);
    view.scene.add(group);
    return ()=>{
      view.scene.remove(group);
      group.traverse(object=>{
        if (object instanceof T.Mesh || object instanceof T.Line) {
          object.geometry.dispose();
          object.material.dispose();
        }
      });
    };
  },[view,...deps]);
}

function geometry(points:Vec[],triangles:number[][]) {
  const mesh = new T.BufferGeometry();
  mesh.setAttribute("position",new T.Float32BufferAttribute(points.flat(),3));
  mesh.setIndex(triangles.flatMap(([a,b,c])=>[a,b,c]));
  return mesh;
}

export function WavefieldControls({components,tem,options,configure,strengthAvailable,powerAvailable}:{
  components:Components; tem?:TEM; options:VolumeState["options"];
  configure:Dispatch<SetStateAction<VolumeState["options"]>>;
  strengthAvailable:boolean; powerAvailable:boolean;
}) {
  const {component,level=28,cutoff=30,degrees=0,flow=false,strength=false,scatteringFlow=true,scatteringCloud=false,lineDensity=4,lineWidth=100}=options.wavefield ?? {};
  const scattering=!!tem && !!options.wavefield?.scattering;
  const volume=!scattering && strength && strengthAvailable;
  const [playing,play]=useState(false);
  const change=(patch:WaveSettings)=>configure(old=>({...old,wavefield:{...old.wavefield,...patch}}));
  useEffect(()=>{
    if (!playing || volume || scattering) return;
    const timer=setInterval(()=>configure(old=>({...old,wavefield:{
      ...old.wavefield,degrees:((old.wavefield?.degrees ?? 0)+12)%360
    }})),125);
    return ()=>clearInterval(timer);
  },[playing,volume,scattering,configure]);
  return <InspectorCard title="Wavefield" className="group wave-controls">
    {strengthAvailable && <div role="group" aria-label="Display" className="direct-options wave-modes">
      {["Signed field","Field strength",...(tem?["Scattering"]:[])].map((name,i)=>
        <button key={name} aria-pressed={i===(scattering?2:volume?1:0)}
          onClick={()=>{play(false);change({strength:i===1,scattering:i===2})}}>{name}</button>)}
    </div>}
    {scattering ? (tem.homogeneous ? <small role="note">No optical contrast. Only the numerical residual is shown.</small> : <>
      <Choice label="Show" value={!scatteringFlow?"field":scatteringCloud?"both":"lines"}
        choices={{lines:"Lines",field:"Field",both:"Both"}}
        onChange={v=>change({scatteringFlow:v!=="field",scatteringCloud:v!=="lines"})}/>
      {scatteringFlow && <>
        <Choice label="Density" value={String(lineDensity)} choices={{4:"Low",6:"Medium",9:"High"}}
          onChange={v=>change({lineDensity:+v})}/>
        <label>Width · {lineWidth}%<input aria-label="Line width" type="range" min="25" max="200" step="5"
          value={lineWidth} onChange={e=>change({lineWidth:+e.target.value})}/></label>
        <small>{tem.layered ? "Full-width layers show only the axial change in power flow." : "Lines trace changes in power flow."} Blue means less forward power, orange means more. Below −100%, net flow reverses along z.</small>
      </>}
    </>) : volume ? <label data-help="Hide values below this percentage of peak |E|².">
      Cutoff · {cutoff}%<input aria-label="Volume cutoff" type="range" min="0" max="99"
        value={cutoff} onChange={e=>change({cutoff:+e.target.value})}/>
    </label> : <>
      <Choice label="Component" value={components.find(c=>c.name===component)?.name ?? components[0].name}
        choices={Object.fromEntries(components.map(c=>[c.name,c.name]))}
        onChange={component=>change({component})}/>
      <label data-help="Red and blue mark ±% of peak. Near 0% they approach the same zero crossing.">
        Level · {level}%<input aria-label="Isosurface level" type="range" min="1" max="99"
          value={level} onChange={e=>change({level:+e.target.value})}/>
      </label>
      <div className="wave-cycle">
        <button aria-label={playing?"Pause cycle":"Play cycle"} aria-pressed={playing}
          onClick={()=>play(!playing)}>{playing?<Pause/>:<Play/>}</button>
        <span>{degrees}°</span>
        <input aria-label="Cycle angle" type="range" min="0" max="359" value={degrees}
          onChange={e=>{play(false);change({degrees:+e.target.value})}}/>
      </div>
    </>}
    {!scattering && powerAvailable && <Check label="Power flow" value={flow} onChange={flow=>change({flow})}
      help="Overlay the time-averaged Poynting vector. Arrowheads show the direction of power flow."/>}
  </InspectorCard>;
}

export function Wavefield({model,result,rows,components,tem,rig,perspective,grid,frame,shell,settings={}}:{
  model:Volume; result:VolumeResult; rows?:number[][]; components:Components; tem?:TEM;
  rig:StudioCamera; perspective:boolean; grid:boolean; frame:boolean; shell?:Shell; settings?:WaveSettings;
}) {
  const host=useRef<HTMLDivElement>(null);
  const [view,setView]=useState<Viewport|null>(null);
  const component=components.find(c=>c.name===settings.component) ?? components[0];
  const {degrees=0,level=28,cutoff=30}=settings;
  const reference=settings.scattering && rows?.[0]?.length===12 ? tem : undefined;
  const flow=reference ? (settings.scatteringFlow ?? true) : settings.flow;
  const volume=!!reference || (settings.strength && rows?.[0]?.length===12);
  const signed=!volume;
  const showStrength=volume && (!reference || !flow || reference.homogeneous || settings.scatteringCloud);
  const density=reference ? settings.lineDensity ?? 4 : 4;
  const radius=reference ? .003*(settings.lineWidth ?? 100)/100 : .0024;
  const {size} = model;
  const length = Math.max(...size);
  const power=useMemo(()=>{
    if (!flow) return;
    if (reference && rows) return reference.homogeneous ? undefined : redistributedPower(result,rows,reference.incidentPower,reference.layered);
    return result.fields.find(f=>f.name==="Power flow" && f.vectors);
  },[reference,result,rows,flow]);
  const threshold=reference ? 23 : cutoff;
  const strength = useMemo(()=>{
    if (!showStrength || !rows) return;
    const electric=reference ? scatteredElectric(result,rows,reference.beta,size[2]) : rows;
    const intensity=projectField(result,electric,"|E|",{quantity:"Intensity",axis:"Total",display:"Magnitude"},0);
    return displayField(result,intensity,"nodal");
  },[showStrength,rows,result,reference,size]);


  useLayoutEffect(()=>{
    const root=host.current!;
    const viewport=mountViewport(root,{size:length,label:"3D wavefield",rig,perspective});
    const framing=new ResizeObserver(()=>{
      frameVolume(root,viewport.camera,length,1.18);
      viewport.draw();
    });
    framing.observe(root);
    viewport.scene.background=new T.Color(0x0b1019);
    viewport.scene.add(new T.HemisphereLight(0xffffff,0x809bd2,1.5));
    const key = new T.DirectionalLight(0xffffff,2);
    key.position.set(-1,-2,3);
    viewport.scene.add(key);
    setView(viewport);
    return ()=>{framing.disconnect();viewport.dispose()};
  },[length,rig,perspective]);

  useLayer(view,group=>{
    if (frame) {
      const box=new T.BoxGeometry(...size);
      group.add(new T.LineSegments(new T.EdgesGeometry(box),new T.LineBasicMaterial({
        color:0x8298ab,transparent:true,opacity:.38,depthWrite:!signed
      })));
      box.dispose();
    }
    if (grid) {
      const floor=new T.GridHelper(length,12,0x8298ab,0x8298ab);
      floor.rotation.x=Math.PI/2;
      floor.position.z=-size[2]/2;
      floor.material.transparent=true;
      floor.material.opacity=reference ? .07 : .2;
      floor.material.depthWrite=!signed;
      group.add(floor);
    }
  },[frame,grid,size,length,signed,reference]);

  useLayer(view,group=>{
    if (shell) group.add(new GeometryShell(shell,!!reference));
  },[shell?.points,shell?.triangles,shell?.light,shell?.opacity,!!reference]);

  const surfaces=useMemo(()=>signed ? signedSurfaces(result,component,degrees,level/100) : [],[signed,result,component,degrees,level]);
  useLayer(view,group=>{
    // A folded wave can put either sign in front within the same frame.
    // Find the closest fragment per pixel, then blend it over the deeper field.
    group.renderOrder=1;
    surfaces.forEach(({points,triangles},i)=>{
      if (!triangles.length) return;
      const mesh=geometry(points,triangles);
      const style={color:colors[i],emissive:colors[i],emissiveIntensity:.3,
        flatShading:true,side:T.DoubleSide,transparent:true,
        depthWrite:false,shininess:30};
      const passes=[
        new T.MeshBasicMaterial({side:T.DoubleSide,transparent:true,colorWrite:false,depthWrite:true}),
        new T.MeshPhongMaterial({...style,depthFunc:T.GreaterDepth,opacity:.42}),
        new T.MeshPhongMaterial({...style,depthFunc:T.EqualDepth,opacity:.54}),
      ];
      passes.forEach((material,order)=>{
        material.forceSinglePass=true;
        const layer=new T.Mesh(mesh,material);
        // Keep deeper folds stable when the two mesh centers swap depth.
        layer.renderOrder=2*order+i;
        group.add(layer);
      });
    });
  },[surfaces]);

  const paths=useMemo(()=>{
    if (!power) return [];
    const {trajectories}=volumeFigure(model,result,"Streamlines",displayField(result,power,"nodal"),
      2,.5,0,false,-1,{...figureDefaults,ghost:false,density,seeding:reference ? {minimum:.06} : undefined},[]);
    return reference ? trajectories.filter(path=>path.points.length>=4) : trajectories;
  },[model,result,reference,power,density]);
  const span=useMemo(()=>reference ? Math.ceil(paths.reduce((peak,path)=>
    path.values.reduce((max,v)=>Math.max(max,Math.abs(v)),peak),1)) : 0,[reference,paths]);
  useLayer(view,group=>{
    const stops=diverging.map(c=>new T.Color(c).convertLinearToSRGB());
    for (const {points,values} of paths) {
      const {geometry:tube}=streamTube(points,length*radius,"samples");
      const style={color:0x39e6ed,transparent:true,depthWrite:false,opacity:.9};
      if (reference) {
        const uv=tube.getAttribute("uv");
        const colors=new T.BufferAttribute(new Float32Array(uv.count*3),3);
        const color=new T.Color();
        for (let i=0;i<uv.count;i++) {
          const value=values[Math.round(uv.getX(i)*(values.length-1))];
          const offset=Math.abs(value)/span;
          const sign=value<0 ? -1 : 1;
          // Match the legend's sRGB stops, with extra contrast around zero.
          if (offset<=.2) color.copy(stops[2]).lerp(stops[2+sign],offset/.2);
          else color.copy(stops[2+sign]).lerp(stops[2+2*sign],(offset-.2)/.8);
          color.convertSRGBToLinear();
          colors.setXYZ(i,color.r,color.g,color.b);
        }
        tube.setAttribute("color",colors);
        group.add(new T.Mesh(tube,new T.MeshBasicMaterial({vertexColors:true})));
        continue;
      }
      group.add(new T.Mesh(tube,new T.MeshBasicMaterial(style)));
      const i=Math.floor((points.length-1)*.52);
      const at=new T.Vector3(...points[i]);
      const tangent=new T.Vector3(...points[i+1]).sub(at).normalize();
      const arrow=new T.Mesh(new T.ConeGeometry(length*.008,length*.026,10),new T.MeshBasicMaterial({...style,color:0xe3ffff}));
      arrow.position.copy(at);
      arrow.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),tangent);
      group.add(arrow);
    }
  },[paths,length,reference,span,radius]);

  const cloud=useMemo(()=>volume && !reference?.homogeneous && strength && strength.limits[1]>0 ?
    volumeFigure(model,result,"Volume",strength,2,.5,0,false,-1,
      {...figureDefaults,range:[0,strength.limits[1]]},[]).data.find(l=>l.type==="volume") : undefined,[volume,strength,model,result,reference]);
  const volumeMaterial=useRef<T.ShaderMaterial|null>(null);
  useLayer(view,(group,viewport)=>{
    volumeMaterial.current=null;
    if (!cloud) return;
    const layer=buildLayer(cloud,size,viewport.gl.extensions.has("OES_texture_float_linear"));
    if (layer.material instanceof T.ShaderMaterial) volumeMaterial.current=layer.material;
    // An axial camera can leave a tiny negative direction cosine. A parallel
    // slab cannot limit the ray, even when the renderer adds a division epsilon.
    layer.material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace("float lengthInside=min(",
        "distances=mix(vec3(1.e30),distances,greaterThan(abs(direction),vec3(1.e-7)));\n  float lengthInside=min(");
    };
    group.add(layer);
  },[cloud,size]);

  // Keep the 3D texture resident during transfer edits. Draw once after all
  // layer effects have run.
  useLayoutEffect(()=>{
    const uniforms=volumeMaterial.current?.uniforms;
    if (cloud && uniforms) {
      uniforms.threshold.value=cloud.scale.max*threshold/100;
      uniforms.transfer.value.set(0,.95,.95);
    }
    view?.draw();
  });

  return <div className="wave-plot" ref={host}>
    <div className="wave-key">
      {signed && <div>{component.name} · {degrees}°
        {surfaces.map(({level},i)=><span key={i}><i style={{background:colors[i]}}/>{level>0?"+":"−"}{formatQuantity(Math.abs(level),component.real.unit,3)}</span>)}
      </div>}
      {reference && power && (paths.length ? <div><span className="flux-label">ΔS<sub>z</sub> / S<sub>inc</sub></span> −{span}% <b style={{background:"linear-gradient(90deg,"+redistributionRamp+")"}}/> +{span}%</div>
        : <div>No redistribution paths resolved</div>)}
      {volume && strength && cloud && <div>{reference ? "Scattered |E|²" : "|E|²"} · 0 <b style={{background:"linear-gradient(90deg,"+palettes.Inferno.join(",")+")"}}/> {formatQuantity(strength.limits[1],"V²/m²",3)}</div>}
      {reference?.homogeneous && strength && <div>Peak residual |E|² · {formatQuantity(strength.limits[1],"V²/m²",3)}</div>}
      {reference && showStrength && !reference.homogeneous && !cloud && <div>No scattered electric field</div>}
      {!reference && power && <div><i style={{background:"#39e6ed"}}/>Net power flow · {paths.length} paths</div>}
      {signed && !surfaces.some(s=>s.triangles.length) && <div>No crossing. Lower the level or change the cycle angle.</div>}
    </div>
  </div>;
}
