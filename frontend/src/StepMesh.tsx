import { formatQuantity } from "./quantities";
import { StepPreflight, type Preflight } from "./StepPreflight";
import {useEffect, useMemo, useRef, useState} from "react";
import {downloadBlob} from "./archive";
import {basicFit,saveStudy,resolvePorts,type Aperture,type StepSettings} from "./stepStudy";
import {Check,NumberBox} from "./controls";
import {color, numeric} from "./model";
import {planes,type Vec} from "./solid";
import {sameStepSolids, type StepSolid} from "./stepBoxes";
import {drawStepField,projectStepField,type StepView} from "./stepField";
import {meshFaces} from "./tetra";

type Attempt={spacing:number;curvature:number;cells:number;geometry:number;deviation:number;bound:number|null};
type Level = {passes:number;intersections:boolean;bound:number|null;spacing:number; curvature:number; cells:number; nodes:number; minimum:number; geometry:number; heat:number; imbalance:number; change:number|null; resistance:number};
type Patch={center:Vec;area:number;count:number};
type Mesh = {
  patches?:Patch[];
  solution?:{nodes?:number[];real?:number[][];imaginary?:number[][];name:string;unit:string;part?:number;values:number[];metrics:[string,number][];network?:{passed:boolean};matrix?:number[][][];counts?:number[]};
  attempts:Attempt[]; intersections:boolean; limit:number;
  thermal?:{values:number[]; activeNodes:number[]; status:string; history:Level[]; heat:number; resistance:number; imbalance:number};
  points:Vec[]; cells:number[][]; labels:number[]; minimum:number;
  contacts:[number,number,number][];
  parts:{cells:number;volume:number;error:number;areaError:number;deviation:number;bound:number|null}[];
};

function saveHistory(rows:Level[]) {
  const csv=["level,spacing_um,segments_per_circle,cells,nodes,minimum_mean_ratio,worst_geometry_error_percent,resistance_K_W,change_percent,heat_W,relative_imbalance,fit_passes,intersections_checked,trimmed_face_bound_nm"];
  rows.forEach((v,i)=>csv.push([i+1,v.spacing,v.curvature,v.cells,v.nodes,v.minimum,v.geometry,v.resistance,v.change,v.heat,v.imbalance,v.passes,v.intersections,v.bound].join(",")));
  downloadBlob(new Blob([csv.join("\n")+"\n"],{type:"text/csv"}),"step-convergence.csv");
}

function save(mesh:Pick<Mesh,"points"|"cells"|"labels"|"thermal">, materials:string[], element=4) {
  // Gmsh 2.2 volume elements have one-based node, physical and geometric IDs.
  const groups = materials.map((name,i) => {
    const label = name.replace(/[^\p{L}\p{N} ._()-]/gu," ").slice(0,80);
    return '3 '+(i+1)+' "Solid '+(i+1)+' - '+label+'"';
  });
  const lines = ["$MeshFormat","2.2 0 8","$EndMeshFormat","$PhysicalNames",String(groups.length),...groups,
    "$EndPhysicalNames","$Nodes",String(mesh.points.length)];
  mesh.points.forEach((point,i) => lines.push([i+1,...point].join(" ")));
  lines.push("$EndNodes","$Elements",String(mesh.cells.length));
  mesh.cells.forEach((cell,i) => lines.push([i+1,element,2,mesh.labels[i],mesh.labels[i],...cell.map(v=>v+1)].join(" ")));
  lines.push("$EndElements");
  if(mesh.thermal){
    lines.push("$NodeData","1",'"Temperature (K)"',"1","0","3","0","1",String(mesh.points.length));
    mesh.thermal.values.forEach((v,i)=>lines.push((i+1)+" "+v));
    lines.push("$EndNodeData");
  }
  lines.push("");
  downloadBlob(new Blob([lines.join("\n")],{type:"application/octet-stream"}),"step-assembly.msh");
}

function Surface({mesh,marks}:{mesh:Mesh;marks:Patch[]}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [focus,select] = useState(mesh.solution?.part??0);
  const [angle,turn] = useState(35);
  const [node,pick]=useState(1);
  const field=mesh.thermal?.values??mesh.solution?.values;
  const unit=mesh.solution?.unit??"K";
  const [lo,hi]=useMemo(()=>field ? field.reduce(([a,b],v)=>[Math.min(a,v),Math.max(b,v)],[Infinity,-Infinity]):[0,1],[field]);
  const faces = useMemo(()=>meshFaces(mesh,i => focus && mesh.labels[i]!==focus ? -1 : mesh.labels[i]),[mesh,focus]);
  const solution=mesh.solution;
  const motion=useMemo(()=>solution?.nodes&&solution.real&&solution.imaginary
    ? {nodes:solution.nodes,real:solution.real,imaginary:solution.imaginary}:undefined,[solution]);
  const view=useMemo<StepView|undefined>(()=>field?{points:mesh.points,faces,field,lo,hi,motion}:undefined,[mesh,faces,field,lo,hi,motion]);
  const [playing,play]=useState(false),[phase,seek]=useState(0),[amplitude,scale]=useState(0);
  useEffect(()=>{
    if(!playing)return;
    const start=performance.now();
    const timer=setInterval(()=>seek((phase+(performance.now()-start)*Math.PI/1000)%(2*Math.PI)),50);
    return ()=>clearInterval(timer);
  },[playing]);
  const worker=useRef<Worker|null>(null);
  const pending=useRef<{angle:number;phase:number;amplitude:number}|null>(null);
  const drawing=useRef(false);
  const [fallback,disableWorker]=useState(false);
  const [caption,annotate]=useState("");
  useEffect(()=>{
    if(!view||fallback||typeof OffscreenCanvas==="undefined"||typeof Worker==="undefined")return;
    try {
      const job=worker.current=new Worker("/assets/stepWorker.js");
      job.onmessage=({data})=>{
        const ctx=ref.current?.getContext("2d");
        ctx?.clearRect(0,0,960,460);
        ctx?.drawImage(data.frame,0,0);
        if(pending.current){
          job.postMessage(pending.current);
          pending.current=null;
        }else drawing.current=false;
        data.frame.close();
      };
      job.onerror=()=>disableWorker(true);
      drawing.current=false;pending.current=null;
      job.postMessage({view});
      return ()=>{job.terminate();worker.current=null};
    } catch {worker.current?.terminate();worker.current=null;disableWorker(true)}
  },[view,fallback]);
  useEffect(()=>{
    const canvas=ref.current!, ctx=canvas.getContext("2d")!;
    const {width:w,height:h}=canvas;
    if(view){
      if(worker.current){
        const frame=requestAnimationFrame(()=>{
          if(drawing.current)pending.current={angle,phase,amplitude};
          else {drawing.current=true;worker.current?.postMessage({angle,phase,amplitude})}
        });
        return ()=>cancelAnimationFrame(frame);
      }
      drawStepField(ctx,projectStepField(view,angle,w,h,phase,amplitude),faces,view.field,lo,hi);
      return;
    }
    const c=Math.cos(angle*Math.PI/180), s=Math.sin(angle*Math.PI/180);
    const pts=mesh.points.map(([x,y,z])=>[c*x-s*y,0.5*(s*x+c*y)-0.866*z,0.866*(s*x+c*y)+0.5*z]);
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(const [x,y] of pts) {
      x0=Math.min(x0,x); x1=Math.max(x1,x);
      y0=Math.min(y0,y); y1=Math.max(y1,y);
    }
    const k=Math.min((w-52)/(x1-x0),(h-48)/(y1-y0));
    ctx.clearRect(0,0,w,h);
    const depth=([a,b,d]:number[])=>pts[a][2]+pts[b][2]+pts[d][2];
    ctx.strokeStyle="#102434";ctx.lineWidth=1.3;
    for (const [a,b,d,label] of [...faces].sort((a,b)=>depth(a)-depth(b))) {
      ctx.beginPath();
      for(const i of [a,b,d])ctx.lineTo(w/2+(pts[i][0]-(x0+x1)/2)*k,h/2+(pts[i][1]-(y0+y1)/2)*k);
      ctx.closePath();
      ctx.fillStyle=color(label-1);
      ctx.fill();ctx.stroke();
    }
    marks.forEach((face,i)=>{
      const [x,y,z]=face.center.map(v=>v*1e-6);
      const px=w/2+(c*x-s*y-(x0+x1)/2)*k, py=h/2+(.5*(s*x+c*y)-.866*z-(y0+y1)/2)*k;
      ctx.fillStyle=i?"#62dcec":"#ffb360";ctx.beginPath();ctx.arc(px,py,19,0,Math.PI*2);ctx.fill();
      ctx.fillStyle="#101620";ctx.font="bold 23px sans-serif";ctx.textAlign="center";ctx.fillText(String(i+1),px,py+8);
    });
  },[faces,mesh,angle,view,lo,hi,marks,fallback,phase,amplitude]);
  return <>
    <canvas aria-label="STEP surface triangles" width="960" height="460" ref={ref}/>
    {field && <>
      <small className="step-scale">{formatQuantity(lo,unit,6)} <i/> {formatQuantity(hi,unit,6)}</small>
      {motion&&hi>0&&<>
        <div className="cad-actions">
          <button aria-pressed={playing} onClick={()=>{if(!amplitude)scale(6);play(!playing)}}>{playing?"Pause deformation":"Play deformation"}</button>
          <button onClick={()=>{play(false);seek(0);scale(0)}}>Undeformed</button>
        </div>
        <label>Visual scale · {amplitude}%<input type="range" min={0} max={10} value={amplitude}
          onChange={event=>{const value=+event.target.value;scale(value);if(!value)play(false)}}/></label>
        <small>Peak motion as a percentage of the shorter view span. Colors show the original magnitude. {solution?.name==="Displacement"?"Static load shown as an illustrative cycle.":"Playback at 0.5 cycles/s."}</small>
      </>}
      {view&&<details><summary>Export field figure</summary>
        <label>Caption<input maxLength={70} value={caption} onChange={event=>annotate(event.target.value)}/></label>
        <button onClick={()=>{
          const canvas=document.createElement("canvas");
          canvas.width=2400;canvas.height=1320;
          const ctx=canvas.getContext("2d")!;
          drawStepField(ctx,projectStepField(view,angle,2400,1120,phase,amplitude),faces,view.field,lo,hi);
          ctx.globalCompositeOperation="destination-over";ctx.fillStyle="white";ctx.fillRect(0,0,2400,1320);
          ctx.globalCompositeOperation="source-over";ctx.fillStyle="#132637";ctx.font="bold 44px sans-serif";
          ctx.fillText(caption||mesh.solution?.name||"Temperature",60,1190,amplitude?1500:2200);
          if(amplitude)ctx.fillText("Visual scale "+amplitude+"% · "+Math.round(phase*180/Math.PI)+"°",1600,1190,730);
          const gradient=ctx.createLinearGradient(650,0,1750,0);
          ["#2d69e3","#2bc7d9","#faf3ad","#f9943f","#de3037"].forEach((color,i)=>gradient.addColorStop(i/4,color));
          ctx.fillStyle=lo===hi?"#faf3ad":gradient;ctx.fillRect(650,1240,1100,24);
          ctx.fillStyle="#132637";ctx.font="38px sans-serif";ctx.textAlign="right";
          ctx.fillText(formatQuantity(lo,unit,6),620,1266,560);
          ctx.textAlign="left";ctx.fillText(formatQuantity(hi,unit,6),1780,1266,560);
          canvas.toBlob(blob=>{if(blob)downloadBlob(blob,"step-field.png")});
        }}>Save PNG · 2400 × 1320</button>
      </details>}
      <NumberBox label="Probe node" integer min={1} max={field.length} value={node} onChange={pick}/>
      <small>Node {node} · {formatQuantity(field[node-1],unit,8)} at ({mesh.points[node-1].map(x=>numeric(x*1e6,5)).join(", ")}) µm</small>
    </>}
    <label>View<select disabled={!!mesh.solution?.part} aria-label="Show STEP solid" value={focus} onChange={e=>select(+e.target.value)}>
      <option value="0">All solids</option>
      {mesh.parts.map((_,i)=><option key={i} value={i+1}>Solid {i+1}</option>)}
    </select></label>
    <label>Rotate<input aria-label="Rotate STEP preview" type="range" min={-180} max={180} value={angle} onChange={e=>turn(+e.target.value)}/></label>
  </>;
}

async function streamResult(response:Response, update:(row:Level)=>void) {
  const reader=response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer="";
  for(;;){
    const {value,done}=await reader.read();
    if(done)throw Error("Study ended without a final result.");
    buffer+=value;
    if(!value.includes("\n"))continue;
    const lines=buffer.split("\n");
    buffer=lines.pop()!;
    for(const line of lines){
      const event=JSON.parse(line);
      if(!event.level)return event;
      update(event.level);
    }
  }
}

type Props={preflight?:Preflight; file:File; solids:StepSolid[]; materials:string[]; settings?:StepSettings; conductivity:(number|undefined)[]};

export function StepMesh({preflight,file,solids,materials,settings,conductivity}:Props) {
  const nominal=Math.cbrt(solids.reduce((sum,s)=>sum+s.volume,0))/6;
  const budget=(preflight?.minSpacing??0)*1.01;
  const edge=preflight?.shortestEdge;
  const suggested=+Math.max(1e-6,budget,Math.min(nominal,(edge??Infinity)/3)).toPrecision(6);
  const [spacing,space]=useState(settings?.spacing??+Math.max(1e-6,budget,nominal).toPrecision(5));
  const [curvature,segments]=useState(settings?.curvature??32);
  const [tolerance,limit]=useState(settings?.tolerance??2);
  const [fit,configure]=useState<NonNullable<StepSettings["fit"]>>(settings?.fit??basicFit);
  const strict=fit.verification==="strict";
  const validWitness=!strict || (fit.witness>0 && fit.witness<spacing*250);
  const [bonds,pairs]=useState(settings?.bonds??"");
  const narrowest=Math.min(...(preflight?.gaps??[]).map(([, ,width])=>width));
  const gapLimit=Math.floor(32*narrowest/spacing);
  const unsafeGap=(fit.gap??0)>gapLimit;
  const [heat,enable]=useState(settings?.heat??false);
  const [axis,direct]=useState(settings?.axis??2);
  const [start,first]=useState(settings?.start??300);
  const [end,last]=useState(settings?.end??310);
  const [levels,refine]=useState(settings?.levels??1);
  const [target,aim]=useState(settings?.target??1);
  const [k,assign]=useState(settings?.k??conductivity.map(v=>v||1));
  const [history,record]=useState<Level[]>([]);
  const thermal={axis,start,end,k,target,levels};
  const [busy,working]=useState(false);
  const [error,fail]=useState("");
  const [mesh,show]=useState<Mesh>();
  const result=mesh?.thermal;
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  const previous=useRef(materials);
  useEffect(()=>{
    const last=previous.current;
    previous.current=materials;
    if(materials.some((m,i)=>m!==last[i])){
      controller.current?.abort();
      show(undefined);record([]);fail("");
      assign(old=>old.map((v,i)=>materials[i]===last[i]?v:conductivity[i]||1));
    }
  },[materials,conductivity]);
  const saved=settings?.device;
  const [anchors,remember]=useState<Aperture[]>(saved?.faces??[]);
  const [analysis,selectAnalysis]=useState(saved?.analysis??"ports");
  const [wavelength,wave]=useState(saved?.wavelength??1.55),[index,optical]=useState(saved?.index??1),[mode,launch]=useState(saved?.mode??1);
  const [ports,selectPorts]=useState<number[]>([]);
  const [part,region]=useState(saved?.part??1),[inlet,drive]=useState(saved?.inlet??"x_min"),[outlet,exit]=useState(saved?.outlet??"x_max");
  const [density,rho]=useState(saved?.density??1000),[viscosity,mu]=useState(saved?.viscosity??.001),[speed,velocity]=useState(saved?.speed??.001);
  const [young,setYoung]=useState(saved?.young??210),[poisson,setPoisson]=useState(saved?.poisson??.3),[traction,setTraction]=useState(saved?.traction??1);
  const [frequency,setFrequency]=useState(saved?.frequency??1000),[loss,setLoss]=useState(saved?.loss??.01),[order,setOrder]=useState(saved?.order??1);
  const [massDensity,setMassDensity]=useState(saved?.massDensity??7800);
  const patches=mesh?.patches??[];
  const selected=useMemo(()=>analysis==="ports"?ports.map(i=>mesh?.patches?.[i]).filter((p):p is Patch=>!!p):[],[ports,mesh,analysis]);
  function invalidateMesh(){
    show(undefined);
    record([]);
    fail("");
    selectPorts([]);
  }
  const [zRatio,stretch]=useState(1),[rows,layer]=useState(0),[firstRow,thickness]=useState(spacing/5),[growth,grade]=useState(1.2);
  const [exported,note]=useState("");
  async function generate(solve=false,kind?:"tet10"|"hex8"){
    working(true);fail("");note("");
    if(!kind)record([]);
    if(!solve&&!kind){show(undefined);selectPorts([])}
    try {
      const links=bonds.trim()?bonds.split(",").map(pair=>{
        if(!/^\s*\d+\s*-\s*\d+\s*$/.test(pair)) throw Error("Enter solid pairs such as 1-2, 1-3.");
        return pair.split("-").map(Number);
      }):[];
      controller.current=new AbortController();
      const physics=solve?(analysis==="ports"?{kind:analysis,faces:selected,wavelength,index,mode}:
        analysis==="flow"?{kind:analysis,part,inlet,outlet,speed,viscosity,density}:
        {kind:analysis,part,inlet,outlet,young,poisson,traction,frequency,loss,mode:order,density:massDensity}):undefined;
      const extra=kind==="hex8"?{kind,zRatio,rows,first:firstRow,growth}:kind?{kind}:undefined;
      const response=await fetch(heat?"/api/cad/heat-step":"/api/cad/mesh-step", {method:"POST",body:file,signal:controller.current.signal,
        headers:{"Content-Type":"model/step","X-Step-Options":JSON.stringify({spacing,curvature,tolerance,fit:kind==="hex8"?undefined:fit,export:extra,bonds:links,analysis:physics,thermal:heat?thermal:undefined})}});
      const data=heat && response.ok ? await streamResult(response,row=>record(rows=>[...rows,row])) : await response.json();
      if(!response.ok || !(kind?data.export:data.mesh))throw Error(data.error||"Update Studio and the OptiFEM CAD extra.");
      if(!sameStepSolids(data.solids,solids))throw Error("STEP solids changed. Inspect the file again before assigning materials.");
      if(kind){
        save(data.export,materials,data.export.element);
        note(data.export.cells.length.toLocaleString("en-US")+" "+kind+" elements · minimum Jacobian "+numeric(data.export.minimum,5)+" m³");
        return;
      }
      if(!heat&&anchors.length){
        const matched=resolvePorts(anchors,data.mesh.patches??[]);
        selectPorts(matched??[]);
        if(!matched){
          remember([]);
          fail("Saved apertures changed or are ambiguous. Select the ports again.");
          delete data.mesh.solution;
        }
      }
      show(data.mesh);
    } catch(e) {fail(controller.current?.signal.aborted?"Job cancelled.":(e as Error).message);}
    finally {working(false);}
  }
  return <section className="step-mesh" aria-label="STEP tetrahedral mesh">
    <strong>Mesh STEP solids</strong>
    <small>Export up to 75,000 linear tetrahedra without changing your project. The surface deviation limit is ¼ of the requested spacing.</small>
    <fieldset className="step-import" disabled={busy} onChangeCapture={invalidateMesh}>
      <NumberBox label="Target spacing" unit="µm" fixedUnit min={1e-6} max={1e8} value={spacing} onChange={space}/>
      {edge!==undefined&&<details>
        <summary>Edge resolution · {numeric(edge/spacing,3)} nominal intervals</summary>
        <small>Shortest CAD edge on solid {preflight?.edgeSolid} · {formatQuantity(edge,"µm",5)}. This estimate uses global spacing. Small trim edges may have little physical significance.</small>
        <button type="button" onClick={()=>{
          invalidateMesh(); space(suggested);
          configure({...fit,passes:3,optimize:Math.max(fit.optimize??0,2),verification:strict?"strict":"intersections"});
        }}>Use {formatQuantity(suggested,"µm",5)} with mesh checks</button>
        <small>{suggested>edge/3*1.00001?"Three intervals would exceed the global mesh budget. Consider local sizing.":"Targets at least three intervals with up to three fit attempts."}</small>
      </details>}
      <NumberBox label="Segments per circle" integer min={8} max={96} value={curvature} onChange={segments}/>
      <NumberBox label="Volume and face area tolerance" unit="%" min={0.001} max={25} value={tolerance} onChange={limit}/>
      <details className="step-fit" open={settings?.fit && JSON.stringify(settings.fit)!==JSON.stringify(basicFit)}>
        <summary>Local sizing and verification</summary>
        <div className="step-import">
          <button type="button" onClick={()=>{
            invalidateMesh();
            configure({...fit,passes:3,optimize:Math.max(fit.optimize??0,2),
              verification:strict?"strict":"intersections",
              gap:Number.isFinite(narrowest)?Math.min(3,gapLimit):fit.gap});
          }}>Use assembly settings</button>
          <small>Allow three fit attempts, at least two quality passes and intersection checks. For measured gaps, request up to three intervals within the sizing budget.</small>
          <small>Zero disables a local field. Higher interval counts request smaller elements.</small>
          <NumberBox label="Profile intervals" integer min={0} max={12} value={fit.profile} onChange={profile=>configure({...fit,profile})}/>
          <NumberBox label="Trim intervals" integer min={0} max={24} value={fit.trim} onChange={trim=>configure({...fit,trim})}/>
          <NumberBox label="Rim ratio" integer min={0} max={100} value={fit.rim} onChange={rim=>configure({...fit,rim})}/>
          <small>Profiles follow cones and surfaces of revolution. Trims refine curved outlines on planes. Smaller positive rim ratios tighten sizing along narrow planar rims.</small>
          <NumberBox label="Gap intervals" integer min={0} max={6} value={fit.gap??0} onChange={gap=>configure({...fit,gap})}/>
          <small>Refine facing surfaces using the gap width divided by this count. Empty gaps remain unmeshed.</small>
          <NumberBox label="Quality passes" integer min={0} max={5} value={fit.optimize??0} onChange={optimize=>configure({...fit,optimize})}/>
          <small>Improve tetrahedra with interior smoothing and face flips before verification.</small>
          <NumberBox label="Maximum fit passes" integer min={1} max={3} value={fit.passes} onChange={passes=>configure({...fit,passes})}/>
          <small>Allow two or three passes to retry a failed fit with profile or curvature refinement. Each heat level has its own budget.</small>
          <label>Verification<select aria-label="STEP verification" value={fit.verification} onChange={e=>configure({...fit,verification:e.target.value})}>
            <option value="sampled">Sampled distances</option>
            <option value="intersections">Sampled + intersections</option>
            <option value="strict">Strict + intersections</option>
          </select></label>
          {fit.verification!=="sampled" && <small>Global cell intersection checks can be slow. Start with a coarse mesh.</small>}
          {strict && <>
            <NumberBox label="CAD error allowance" unit="nm" fixedUnit min={0} max={1e10} value={fit.witness} onChange={witness=>configure({...fit,witness})}/>
            <small>Supply an independently justified allowance for CAD evaluation, classification and unit conversion. The bound runs from all triangle points to their own trimmed face, in one direction.</small>
          </>}
        </div>
      </details>
      {!validWitness && <small role="alert">Enter a positive CAD error allowance below {formatQuantity(spacing*250,"nm",6)} under local sizing and verification.</small>}
      {unsafeGap && <small role="alert">This gap target is below 1/32 of the spacing. Use at most {gapLimit} gap intervals or decrease spacing.</small>}
      {preflight && <StepPreflight report={preflight} spacing={spacing} bonds={bonds} apply={value=>{
        pairs(value);invalidateMesh();
      }}/>}
      {solids.length>1 && <>
        <label>Bonded faces<input aria-label="Bonded faces" value={bonds} maxLength={1700} placeholder="None" onChange={e=>pairs(e.target.value)}/></label>
        <small>List every bonded pair by solid number, e.g. 1-2, 1-3. Leave empty for separated solids.</small>
      </>}
      <Check label="Steady heat conduction" value={heat} onChange={enable}/>
      {heat && <>
        <small>Set constant conductivity in W/(m·K). Each connected part must span both end planes. All other faces are insulated.</small>
        {materials.map((m,i)=><section key={i}>
          <NumberBox label={"k"+(i+1)+" · "+(m||"Choose material")} min={1e-9} max={1e9} value={k[i]} onChange={v=>assign(k.map((old,j)=>j===i?v:old))}/>
          {!conductivity[i] && <small>Verify k manually. No material default available.</small>}
        </section>)}
        <label>Heat axis<select aria-label="Heat axis" value={axis} onChange={e=>direct(+e.target.value)}>
          {["X","Y","Z"].map((a,i)=><option key={i} value={i}>{a}</option>)}
        </select></label>
        <NumberBox label="Lower plane" unit="K" fixedUnit min={0} max={1e6} value={start} onChange={first}/>
        <NumberBox label="Upper plane" unit="K" fixedUnit min={0} max={1e6} value={end} onChange={last}/>
        <Check label="Refine to resistance target" value={levels>1} onChange={v=>refine(v?4:1)}/>
        {levels>1 && <>
          <NumberBox label="Resistance change" unit="%" min={0.001} max={25} value={target} onChange={aim}/>
          <NumberBox label="Maximum levels" integer min={3} max={4} value={levels} onChange={refine}/>
          <small>Require two consecutive changes within target on larger meshes. Absolute error may be greater.</small>
        </>}
      </>}
      <button className="primary" disabled={!materials.every(Boolean)||!validWitness||unsafeGap||spacing<(preflight?.minSpacing??0)} onClick={()=>generate()}>{heat?(busy?"Solving heat…":"Solve STEP heat"):(busy?"Meshing…":"Generate tetrahedra")}</button>
      <button disabled={!materials.every(Boolean)||!validWitness} onClick={()=>saveStudy(file,solids,materials,{spacing,curvature,tolerance,bonds,heat,fit,...thermal,
        device:heat||(!anchors.length&&analysis==="ports"&&wavelength===1.55&&index===1&&mode===1)?undefined:
          {analysis,faces:anchors,part,inlet,outlet,wavelength,index,mode,density,viscosity,speed,young,poisson,traction,frequency,loss,order,massDensity}})}>Save STEP study</button>
    </fieldset>
    {!heat&&<details className="step-fit">
      <summary>Advanced mesh export</summary>
      <fieldset className="step-import" disabled={busy||!materials.every(Boolean)} onChangeCapture={()=>note("")}>
        <small>Export only · Gmsh 2.2 in metres. Uses the target spacing and declared contacts. The solver above uses linear tetrahedra.</small>
        <button disabled={!validWitness||unsafeGap||fit.passes!==1||!!fit.optimize} onClick={()=>generate(false,"tet10")}>Download curved Tet10</button>
        <small>Quadratic tetrahedra require one fit pass and zero quality passes. The engine checks curved Jacobians, face areas and volumes.</small>
        {solids.every(s=>s.box)?<>
          <strong>Swept Hex8</strong>
          <small>Axis-aligned boxes must fill a rectangular block. XY uses the global spacing. Z spacing uses the ratio below. Tetrahedral fit controls do not apply.</small>
          <NumberBox label="Z / XY spacing" value={zRatio} min={.05} max={20} onChange={stretch}/>
          <NumberBox label="Lower Z wall rows" integer value={rows} min={0} max={30} onChange={layer}/>
          {rows>0&&<>
            <NumberBox label="First wall row" unit="µm" fixedUnit value={firstRow} min={1e-6} max={1e8} onChange={thickness}/>
            <NumberBox label="Row growth" min={1} max={1.5} value={growth} onChange={grade}/>
          </>}
          <button onClick={()=>generate(false,"hex8")}>Download swept Hex8</button>
        </>:<small>Swept Hex8 is available for axis-aligned box assemblies.</small>}
        {exported&&<small role="status">Last export · {exported}</small>}
      </fieldset>
    </details>}
    {busy && <button onClick={()=>controller.current?.abort()}>Cancel job</button>}
    {busy && heat && <progress aria-label="Completed levels" max={levels} value={history.length}/>}
    {result && <strong role="status">{result.status}</strong>}
    {history.map((row,i)=><section key={i} className="step-level">
      <b>{i+1} · {numeric(row.resistance,7)} K/W{row.change!==null && " · Δ "+numeric(row.change,4)+"%"}</b>
      <small>{row.cells} cells · {row.nodes} nodes · {formatQuantity(row.spacing,"µm",4)} · {row.curvature} seg/circle · {row.passes} fit {row.passes===1?"pass":"passes"}</small>
      {row.bound!==null && <small>Trimmed face bound {formatQuantity(row.bound,"nm",5)}</small>}
      <small>Min mean ratio {numeric(row.minimum,3)} · Worst area or volume error {numeric(row.geometry,3)}%</small>
    </section>)}
    {result && <>
      <div className="metric">Through heat<b>{formatQuantity(result.heat,"W",6)}</b></div>
      <small>Relative imbalance {numeric(result.imbalance,3)} · End nodes {result.activeNodes.join(" / ")}</small>
    </>}
    {error && <p role="alert">{error}</p>}
    {mesh && <>
      <strong role="status">{mesh.cells.length.toLocaleString("en-US")} tetrahedra · {mesh.points.length.toLocaleString("en-US")} nodes</strong>
      {mesh.attempts.length>1 && <section className="step-level" aria-label="Geometry fit history">
        <b>Geometry fit · {mesh.attempts.length} passes</b>
        {mesh.attempts.map((a,i)=><small key={i}>
          {i+1} · {i+1===mesh.attempts.length?"Accepted":"Retry"} · {formatQuantity(a.spacing,"µm",5)} · {a.curvature} seg/circle · {a.cells} cells<br/>
          {numeric(a.geometry,4)}% worst area or volume error · {a.bound===null ? numeric(a.deviation,5)+" nm sampled" : numeric(a.bound,6)+" nm bound"}
        </small>)}
      </section>}
      {mesh.intersections && <strong>Global cell intersection checks passed</strong>}
      <details>
        <summary>Verification · {result?.status==="Resistance target met"?"Resistance stabilized":"Convergence unconfirmed"}</summary>
        <small>Worst volume or area error · {numeric(Math.max(...mesh.parts.map(p=>Math.max(p.error,p.areaError))),4)}%</small>
        <small>{mesh.intersections?"Global intersections checked.":"Global intersection check omitted."} {mesh.parts.every(p=>p.bound!==null)?"Trimmed surfaces bounded.":"Surface deviation based on sampling."}</small>
        {result?<small>{result.status==="Resistance target met"?"Two consecutive resistance changes met the target. Local field accuracy remains unverified.":"Enable refinement or inspect the level history before relying on resistance."} Relative heat imbalance · {numeric(result.imbalance,4)}</small>:<small>Mesh checks alone cannot establish field accuracy.</small>}
      </details>
      <Surface key={mesh.solution?.name} mesh={mesh} marks={selected}/>
      {!heat&&mesh.patches&&<fieldset className="step-import" disabled={busy}
        onChangeCapture={()=>{if(mesh.solution)show({...mesh,solution:undefined});fail("")}}>
        <label>Physics on STEP mesh<select aria-label="STEP physics" value={analysis} onChange={e=>selectAnalysis(e.target.value)}>
          <option value="ports">Guided ports</option><option value="flow">Fluid volume</option>
          <option value="static">Static load</option><option value="modes">Vibration modes</option>
          <option value="harmonic">Harmonic response</option>
        </select></label>
        {analysis==="ports"?<>
          <small>Select planar apertures in launch order. Orange launches 1 W. Centers in µm and areas in µm². The other walls are conducting. Use uniform lossless leads.</small>
          {Array.from({length:Math.min(6,Math.max(2,ports.length+1),patches.length)},(_,i)=>
            <label key={i}>Port {i+1}
              <select aria-label={"STEP port "+(i+1)} value={ports[i]??""} disabled={i>ports.length}
                onChange={e=>{const next=ports.slice();if(e.target.value==="")next.splice(i,1);else next[i]=+e.target.value;selectPorts(next);remember(next.map(j=>({center:patches[j].center,area:patches[j].area})))}}>
                <option value="">{ports[i]===undefined?"Choose face…":"Remove"}</option>
                {patches.map((face,j)=><option key={j} value={j} disabled={ports.includes(j)&&ports[i]!==j}>
                  {face.center.map(x=>numeric(x,5)).join(", ")} · {numeric(face.area,5)}
                </option>)}
              </select>
            </label>)}
          <NumberBox label="STEP wavelength" unit="µm" fixedUnit min={1e-6} value={wavelength} onChange={wave}/>
          <NumberBox label="Uniform refractive index" min={.01} max={100} value={index} onChange={optical}/>
          <NumberBox label="Launch mode" min={1} integer value={mode} onChange={launch}/>
          {mesh.cells.length>6000&&<small>Use at most 6,000 tetrahedra for guided ports.</small>}
        </>:<>
          <small>{analysis==="flow"?"Use planar inlet and outlet faces. Remaining walls have no slip.":
            "One isolated solid. Clamp and normal loads use flat faces on its bounding planes. Other faces are free."}</small>
          <label>{analysis==="flow"?"Fluid volume":"Solid body"}<select value={part} onChange={e=>region(+e.target.value)}>
            {mesh.parts.map((_,i)=><option key={i} value={i+1}>Solid {i+1}</option>)}
          </select></label>
          {(analysis==="flow"?["Inlet","Outlet"]:analysis==="modes"?["Clamp"]:["Clamp","Loaded face"]).map((item,i)=><label key={item}>{item}<select aria-label={"STEP "+item} value={i?outlet:inlet}
            onChange={e=>(i?exit:drive)(e.target.value)}>{Object.entries(planes).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>)}
          {analysis==="flow"?<><NumberBox label="Inlet speed" unit="m/s" min={1e-10} value={speed} onChange={velocity}/>
          <NumberBox label="Density" unit="kg/m³" min={1e-9} value={density} onChange={rho}/>
          <NumberBox label="Dynamic viscosity" unit="Pa·s" min={1e-10} value={viscosity} onChange={mu}/></>:<>
            <NumberBox label="Young’s modulus" unit="GPa" min={1e-6} value={young} onChange={setYoung}/>
            <NumberBox label="Poisson ratio" min={-.99} max={.499} value={poisson} onChange={setPoisson}/>
            {analysis!=="static"&&<NumberBox label="Solid density" unit="kg/m³" min={1e-9} value={massDensity} onChange={setMassDensity}/>}
            {analysis==="modes"?<NumberBox label="Mode number" integer min={1} max={8} value={order} onChange={setOrder}/>:
              <NumberBox label="Normal traction" unit="MPa" value={traction} onChange={setTraction}/>}
            {analysis==="harmonic"&&<>
              <NumberBox label="Frequency" unit="Hz" min={1e-6} value={frequency} onChange={setFrequency}/>
              <NumberBox label="Loss factor" min={1e-8} max={1} value={loss} onChange={setLoss}/>
            </>}
          </>}
        </>}
        <button disabled={analysis==="ports"?selected.length<2||mesh.cells.length>6000:analysis!=="modes"&&inlet===outlet} onClick={()=>generate(true)}>
          {analysis==="ports"?"Solve STEP ports":analysis==="flow"?"Solve STEP flow":"Solve STEP solid"}</button>
        {mesh.solution&&<>
          <strong>{mesh.solution.name} ({mesh.solution.unit})</strong>
          {mesh.solution.metrics.map(([name,v])=><div key={name} className="metric">{name}<b>{numeric(v,6)}</b></div>)}
          {mesh.solution.network&&<small>Power and reciprocity · {mesh.solution.network.passed?"PASS":"FAIL"}</small>}
          <button onClick={()=>downloadBlob(new Blob([JSON.stringify(mesh)],{type:"application/json"}),"step-fields.json")}>Export STEP fields</button>
        </>}
      </fieldset>}
      {!heat&&mesh.cells.length>12000&&<small>Use at most 12,000 tetrahedra for STEP flow or 6,000 for guided ports.</small>}
      <div className="metric">Minimum mean ratio<b>{numeric(mesh.minimum,4)}</b></div>
      {mesh.parts.map((p,i)=><section key={i}>
        <b style={{color:color(i)}}>{i+1} · {materials[i]}</b> · {p.cells} cells · {formatQuantity(p.volume,"µm³",6)}
        <br/><small>Volume error {numeric(p.error,3)}% · Worst face area error {numeric(p.areaError,3)}% · Sampled deviation {formatQuantity(p.deviation,"nm",3)}</small>
        {p.bound!==null && <><br/><small>Trimmed face bound {formatQuantity(p.bound,"nm",6)} · Limit {formatQuantity(mesh.limit,"nm",6)} · Assumed CAD error ≤ {formatQuantity(fit.witness,"nm",6)}</small></>}
      </section>)}
      {mesh.contacts.map(([a,b,area])=><small key={a+"-"+b}>Bond {a}–{b} · {formatQuantity(area,"µm²",5)}</small>)}
      {result && <button onClick={()=>saveHistory(result.history)}>Download convergence CSV</button>}
      <button className="primary" onClick={()=>save(mesh,materials)}>Download Gmsh mesh</button>
      <small>MSH 2.2 · metres · {result && "nodal temperature (K) · "} linear tetrahedra with named material groups. No property values or boundary conditions.</small>
    </>}
  </section>;
}
