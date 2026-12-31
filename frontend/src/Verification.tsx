import { createPortal } from "react-dom";
import { ConvergenceGraph } from "./ConvergenceGraph";
import { Play } from "lucide-react";
import { NewtonHistory } from "./NewtonHistory";
import { useEffect, useRef, useState } from "react";
import { NumberBox } from "./controls";
import { Options } from "./options";
import { adaptiveQuantity } from "./model";
import type { Project, Result } from "./model";
import { fittedDomain, type Volume, type VolumeResult } from "./solid";
import { section } from "./tetra";
import { runJob } from "./solver";

export type Refinement = {
  sourceRun?: number;
  quantity: string;
  tolerance: number;
  temporal?: {steps:number; change:number; value:number}[];
  history: { changes?:Record<string,number>; residual?:number; meanSpeed?:number; pathChange?:number; overlap?:number; elements: number; value: number; change: number | null; mismatch?:number; step: string }[];
  reason: string;
  stopDetail?: string;
  criterion?:string;
  versions?:{engine:string;studio:string};
  passed?:boolean;
};
export type VerifiedRun = { model: Project; data: Result } | { model: Volume; data: VolumeResult };

type Reading = Refinement["history"][number];

export function verificationPlan(model:Project|Volume, data:Result|VolumeResult) {
  const study = data.refinement;
  const target = study?.tolerance ?? model.adaptiveTarget ?? 1;
  const selected = study?.quantity ?? (model.format===2 ? adaptiveQuantity(model) : "");
  const scattering=model.format===3 && model.physics==="scattering";
  const wave=model.format===3 && model.physics==="wave";
  const quantities = ("volumes" in data ? data.metrics : data.observables)
    .map(([name]) => name)
    .filter(name => model.format !== 3 || (model.equations ? name.startsWith("Mean ") :
      model.physics==="fluid" ? ["Pressure span (Pa)","Outflow (m³/s)","Peak viscosity ratio"].includes(name) :
      model.transient ? ["Final peak temperature (K)", "Peak over time (K)"].includes(name) : true))
    .filter(name => model.format !== 2 || !model.flow || ["Pressure drop (Pa)", "Peak speed (mm/s)", "Peak midplane speed (mm/s)", "Drag (µN/m)", "Lift (µN/m)", "Section drag coefficient"].includes(name))
    .filter((name) => (!wave || name==="Transmission") && (!scattering || name==="Scattering (µm²)") && !name.includes("defect") && !name.includes("iterations"));
  if ("reading" in data && data.reading && model.format===2 && model.workbench?.reduction!=="observable" && quantities.at(-1)===data.reading[0]) quantities.pop();
  const quantity = quantities.includes(selected) ? selected :
    quantities.find(name=>/^(Peak above sink|Pressure span|Peak displacement|Stored energy|Joule power|Final peak temperature)/.test(name)) ?? quantities[0];
  const unavailable = model.format===2 && model.workbench?.kind==="ports"
    ? "Use the frozen mesh check in the port design report."
    : model.format===3 && Object.values(model.contacts ?? {}).some(c=>typeof c==="object" && "meshId" in c)
    ? "Replace triangle selections with named surfaces before remeshing."
    : !quantity ? "This run has no supported quantity for mesh verification." : "";
  return {quantities, quantity, target, unavailable, wave, scattering};
}

export function Verification({tab,children,onSettings,drawer,passed,model,data,complete,disabled,quick,runId,showIndicator,baseline}:{
  tab:string; children:React.ReactNode; onSettings:()=>void; drawer:HTMLElement|null; passed:boolean;
  model:Project|Volume; data:Result|VolumeResult; complete:(run:VerifiedRun)=>void;
  disabled:boolean; quick:boolean; runId?:number; showIndicator:(index:number)=>void;
  baseline?:Result|VolumeResult;
}) {
  const plan=verificationPlan(model,data);
  const {quantities,wave,scattering,unavailable}=plan;
  const [quantity,select]=useState(plan.quantity);
  const [target,setTarget]=useState(plan.target);
  const solid=model.format===3 && model.physics==="solid" && model.solid && !model.solid.freestanding &&
    model.solid.modalDensity===undefined && !model.topology && !model.complianceLoad;
  const [local,setLocal]=useState(!!model.adaptiveTarget);
  const [stage,show]=useState("");
  const [mesh,setMesh]=useState(0);
  const [elapsed,setElapsed]=useState(0);
  const started=useRef(0);
  const running=!!stage;
  useEffect(()=>{
    if(!running)return;
    const timer=window.setInterval(()=>setElapsed(Math.floor((performance.now()-started.current)/1000)),1000);
    return ()=>window.clearInterval(timer);
  },[running]);
  const levels=model.format===3 ? fittedDomain(model)?.levels : undefined;
  const maxLevels=Math.min(model.adaptiveLevels??4,levels?.length??Infinity);
  // A supplied domain cannot refine beyond its last file. Include earlier
  // levels when the current grid leaves too few comparisons for a verdict.
  const startGrid=model.format===3 && levels && levels.slice(-2).some(level=>level.grid.every((n,i)=>n===model.grid[i]))
    ? levels[levels.length-maxLevels].grid : undefined;

  const [error,fail]=useState("");
  const [compare,setCompare]=useState(false);
  const [live,update]=useState<Reading[]>([]);
  const active=useRef<AbortController|null>(null);
  const study=data.refinement;
  const interrupted=!!error && live.length>0;
  const history=stage || interrupted ? live : study?.history ?? [];
  const limit=stage || interrupted ? target : study?.tolerance ?? target;
  const last=history.at(-1);
  const [custom,setCustom]=useState(![2,1,.1].includes(plan.target));
  const indicator=data.fields.findIndex(f=>["Flux jump indicator","Traction jump indicator","Refinement indicator"].includes(f.name));
  const monitored=stage || interrupted ? quantity : study?.quantity ?? quantity;
  const baselineValue=("volumes" in data ? data.metrics : data.observables).find(([name])=>name===quantity)?.[1];
  const retryGMRES=scattering && model.format===3 && model.linearSolver==="direct" &&
    study?.reason==="Mesh limit reached" && study.stopDetail?.includes("Choose GMRES");
  async function start(solver?:"iterative"|"auxiliary"){
    if(active.current || disabled || unavailable)return;
    const job=new AbortController();
    active.current=job;
    started.current=performance.now();
    setElapsed(0);
    setMesh(0);
    show("Preparing meshes");
    fail("");
    update([]);
    try {
      const inputs=startGrid && model.format===3 ? {...model,grid:startGrid} : solver && model.format===3 ? {...model,linearSolver:solver} :
        solid && model.format===3 ? {...model,adaptiveTarget:local?target:undefined} : model;
      const run=await runJob<VerifiedRun,Reading>({model:inputs,quantity,tolerance:target,streamLevels:true},
        "refine",job.signal,message=>{
          // Earlier workers report mesh stages but only return measurements at the end.
          const level=/^Mesh (\d+)\/\d+ · (.+)$/.exec(message);
          if(level)setMesh(Number(level[1]));
          show(level?.[2] ?? message);
        },row=>{
          if (!Number.isSafeInteger(row.elements) || row.elements<1 || !Number.isFinite(row.value) ||
              typeof row.step!=="string" || (row.change!==null && !Number.isFinite(row.change)))
            throw Error("Invalid mesh measurement.");
          update(old=>[...old,row]);
        });
      if(!job.signal.aborted){
        if(run.data.refinement)run.data.refinement.sourceRun=runId;
        complete(run);
      }
    } catch(e) {
      if(job.signal.aborted)update([]);
      fail(job.signal.aborted?"Verification cancelled. The original run is unchanged.":(e as Error).message);
    } finally {active.current=null;show("");}
  }
  useEffect(()=>{
    // Defer the explicit quick action until the workspace has mounted.
    const timer=quick ? setTimeout(start,0) : undefined;
    return ()=>{clearTimeout(timer);active.current?.abort()};
  },[]);
  const runButton=<button type="button" className={passed && tab==="Checks"?"verify-again":"primary"} disabled={disabled}
    onClick={()=>start(retryGMRES?"iterative":undefined)}>
    <Play size={15}/>{retryGMRES?"Retry with GMRES":startGrid?"Verify from coarser mesh":study?"Run mesh check again":"Run mesh check"}
  </button>;
  return <section className="verify-study">
    {tab==="Checks" && !running && !interrupted && <div className="verify-home">
      {!unavailable && <div className="mesh-action">
        {runButton}
        {disabled ? <small>Solve the current model and resolve blocking errors first.</small> :
          <small>{quantity} · {target}% target · up to {maxLevels} meshes</small>}
        {retryGMRES && <small>Uses an iterative solver for this check to reduce memory use.</small>}
        {error && <p role="alert">{error}</p>}
      </div>}
      {children}
      {unavailable && <small>{unavailable}</small>}
    </div>}
    {(tab==="Settings" || running || interrupted) && <div className="verify-setup">
      <div className="verify-title"><h4>Mesh convergence</h4>
        <span data-state={stage?"running":interrupted?"partial":passed?"pass":study?"review":"pending"}>
          {stage?"Running":interrupted?"Partial":passed?"Target met":study && !study.passed && history.length<3?"Inconclusive":study?study.passed?"Review":"Target not met":unavailable?"Unavailable":"Untested"}
        </span>
      </div>
      {unavailable ? <p>{unavailable}</p> : stage ? <>
        <h4 role="status">Verification in progress</h4>
        <strong>{mesh ? "Mesh "+mesh+" of "+maxLevels : "Preparing verification"} · {Math.floor(elapsed/60)}:{String(elapsed%60).padStart(2,"0")} elapsed</strong>
        <small>{stage}</small>
        <progress aria-label="Meshes completed" max={maxLevels} value={Math.max(live.length,mesh-1)||undefined}/>
        <small>Target {target}%{elapsed>=15 && stage.includes("Maxwell") && " · A finer mesh can take much longer. The next reading arrives after the solve."}</small>
        <button onClick={()=>active.current?.abort()}>Cancel verification</button>
        <small>Leaving Verification cancels this check.</small>
      </> : interrupted ? <>
        <h4 role="alert">Verification stopped at mesh {mesh}</h4>
        <small>{live.length} completed. The original run is unchanged.</small>
        {wave && model.format===3 && model.linearSolver!=="auxiliary" && /matrix_free solve missed tolerance/i.test(error) ?
          <>
            <p>The linear solver reached its iteration limit. Try Auxiliary GMRES with the same mesh settings and target.</p>
            <button className="primary" disabled={disabled} onClick={()=>start("auxiliary")}>Retry with Auxiliary GMRES</button>
            <small>Requires SciPy. A successful retry uses this solver for the new run.</small>
            <details><summary>Solver message</summary>{error}</details>
          </> : <p>{error}</p>}
        <button onClick={()=>{fail("");update([]);onSettings()}}>Back to settings</button>
      </> : <>
        {study && <small>Settings for the next study</small>}
        <label className="monitor-label">Monitor</label>
        <Options label="Monitor quantity" value={quantity} onPick={select}>
          {quantities.map(name=><option key={name}>{name}</option>)}
        </Options>
        {Number.isFinite(baselineValue) && <div className="verify-value"><small>{startGrid?"Current value":"Starting value"}</small>
          <strong>{+baselineValue!.toPrecision(6)} {quantity.match(/ \(([^()]+)\)$/)?.[1]}</strong></div>}
        {wave && model.format===3 && <small>{model.portFaces ? "All selected port powers are checked." : model.guidedMode
          ? "Checks reflected and transmitted power." : model.twoPort ? "Checks all four complex TEM coefficients." : "Checks complex S11 and S21 relative to the incident wave."}</small>}
        {scattering && <small>Checks each cross section, energy balance and solver residual.</small>}
        {quantity?.endsWith(" Re(neff)") && <small>Checks every tracked real effective index.</small>}
        {solid && model.format===3 && !model.bisections?.length && <Options label="Mesh refinement" caption="Mesh refinement"
          value={local?"traction":"global"} onPick={v=>setLocal(v==="traction")}>
          <option value="global">Global</option><option value="traction">Traction jumps + global</option>
        </Options>}
        <span className="monitor-label">Change target</span>
        <div className="verify-target" role="group" aria-label="Mesh change target">
          {[2,1,.1].map(t=><button key={t} aria-pressed={!custom && t===target} onClick={()=>{setCustom(false);setTarget(t)}}>{t}%</button>)}
          <button aria-pressed={custom} onClick={()=>setCustom(true)}>Custom</button>
        </div>
        {custom && <NumberBox label="Change target" min={.001} max={25} unit="%" fixedUnit value={target} onChange={setTarget}/>}
        <small>{startGrid ? "Starts on a coarser mesh and checks up to "+maxLevels+" supplied meshes. The current run stays in Runs."
          : "Up to "+maxLevels+" meshes. Two successive changes must meet the target. The original run stays in Runs."}</small>
        {runButton}
        {disabled && <small>Start verification from a current solve with no blocking errors.</small>}
      </>}
      {error && !interrupted && <p role="alert">{error}</p>}
    </div>}
    <div className="verify-trend">
      {drawer && !unavailable && createPortal(<ConvergenceGraph history={history} quantity={monitored} limit={limit}
        running={running} partial={interrupted} scattering={scattering}/>,drawer)}
      {tab==="History" && !history.length && !stage && <p>No refinement history for this run.</p>}
      {tab==="History" && study && !stage && !interrupted && <>
        <h4>{study.quantity}</h4>
        {history.map((row,index)=><div className="mesh-reading" key={index}>
          <div>{index+1} · {row.step}<small>{row.elements.toLocaleString()} elements</small></div>
          <div>{Number(row.value.toPrecision(6))}<small>{row.change==null?"Baseline":Number(row.change.toPrecision(3))+"% change"}</small></div>
        </div>)}
      </>}
      {tab==="History" && !history.length && !stage && <details onToggle={e=>setCompare(e.currentTarget.open)}>
        <summary>Starting mesh</summary>
        {compare && <MeshPreview data={data} label="Current mesh"/>}
      </details>}
      {stage && !history.length && <small>{mesh>1 ? "This solver reports values when verification finishes." : "The first reading arrives after the first mesh solve."}</small>}
      {history.length>0 && (stage || interrupted || tab==="History") && <>
        {last && (stage || interrupted) && <small className="latest-reading">{history.length} {history.length===1?"mesh":"meshes"} · Latest value {+last.value.toPrecision(6)}
          {last.change!=null && " · "+Number(last.change.toPrecision(3))+"% change"}</small>}
        {!stage && !interrupted && study && <>
          {"volumes" in data && data.failedNewtonHistory && <>
            <strong>Failed refinement attempt</strong>
            <NewtonHistory attempts={data.failedNewtonHistory}/>
          </>}
          <p><b>{study.reason}</b> · {study.criterion ?? "Relative change"} · target {limit}%</p>
          {study.stopDetail && <p>{study.stopDetail}</p>}
          {study.temporal?.map(row=><div key={row.steps}>Time check · {row.steps} steps · {+row.change.toPrecision(3)}%</div>)}
          <details onToggle={e=>setCompare(e.currentTarget.open)}><summary>Inspect mesh {baseline && baseline.cells.length!==data.cells.length?"comparison":"geometry"}</summary>
            {compare && <div className="verify-meshes">
              {baseline && baseline.cells.length!==data.cells.length && <MeshPreview data={baseline} label={"Run #"+study.sourceRun}/>}
              <MeshPreview data={data} label="Accepted mesh"/>
            </div>}
          </details>
        </>}
      </>}
      {tab==="History" && indicator>=0 && !stage && !interrupted && <div className="verify-indicator">
        <button onClick={()=>showIndicator(indicator)}>Show refinement indicator →</button>
        <small>Highlights where to refine. Values are relative to the strongest indicator. They cannot estimate the error in the result.</small>
      </div>}
    </div>
  </section>;
}

function MeshPreview({data,label}:{data:Result|VolumeResult;label:string}){
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const canvas=ref.current!,ctx=canvas.getContext("2d")!;
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(const point of data.points)for(let k=0;k<point.length;k++){
      lo[k]=Math.min(lo[k],point[k]);hi[k]=Math.max(hi[k],point[k]);
    }
    const scale=Math.min(450/(hi[0]-lo[0]),220/(hi[1]-lo[1]));
    ctx.setTransform(scale,0,0,-scale,240-scale*(lo[0]+hi[0])/2,125+scale*(lo[1]+hi[1])/2);
    ctx.strokeStyle="#81d4f5";ctx.lineWidth=1.3/scale;
    ctx.beginPath();
    if("volumes" in data){
      const cut=section(data,data.fields[0].values,2,(lo[2]+hi[2])/2,false);
      let start=true;
      for(const [x,y] of cut.wire){
        if(!Number.isFinite(x)){start=true;continue;}
        if(start)ctx.moveTo(x,y);else ctx.lineTo(x,y);
        start=false;
      }
    }else{
      for(const [a,b,c] of data.cells){
        ctx.moveTo(...data.points[a]);ctx.lineTo(...data.points[b]);ctx.lineTo(...data.points[c]);ctx.closePath();
      }
    }
    ctx.stroke();
  },[data]);
  return <figure><canvas width={480} height={250} ref={ref} aria-label={label}/>
    <figcaption>{label} · {data.cells.length.toLocaleString()} elements{"volumes" in data?" · mid-z slice":""}</figcaption>
  </figure>;
}
