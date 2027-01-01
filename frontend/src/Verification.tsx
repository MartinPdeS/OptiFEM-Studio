import studyLimits from "../../optifem_studio/limits.json";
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
  estimate?: {limit?:number|null; correction?:number|null; gciPercent?:number; orders?:number[]; reason:string};
  history: { dofs?:number; reused?:boolean; solver?:string; changes?:Record<string,number>; residual?:number; meanSpeed?:number; pathChange?:number; overlap?:number; elements: number; value: number; change: number | null; mismatch?:number; step: string }[];
  reason: string;
  stopDetail?: string;
  criterion?:string;
  versions?:{engine:string;studio:string};
  passed?:boolean;
};
export type VerifiedRun = { model: Project; data: Result } | { model: Volume; data: VolumeResult };

type Reading = Refinement["history"][number];
type Frame = {model?: Project|Volume; data?: Result|VolumeResult};
// Only live worker responses can supply executable inputs. Never replay arbitrary archive data.
const frames = new WeakMap<Refinement,Frame[]>();
const sourceStudy = new WeakMap<object,number>();

function uniformEligible(model:Project|Volume) {
  if(model.items.length || model.analysis || model.equations || model.transient || model.adaptiveTarget)return false;
  return model.format===3 ? ["heat","current","static"].includes(model.physics) && !model.hardware &&
    !model.windTunnel && !model.ac && !model.structural && !model.bisections && model.feedback==null :
    !model.adaptiveMesh && !model.layerGrading && !model.qualityPasses && !model.adaptiveStrips &&
    !model.composition && !model.flow && !model.physics.optical && !!model.physics.heat!==(model.physics.electric!=="off");
}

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

export function Verification({tab,children,restoreRun,onSettings,drawer,passed,model,data,complete,disabled,quick,runId,showIndicator,baseline}:{
  tab:string; restoreRun:(id:number)=>void; children:React.ReactNode; onSettings:()=>void; drawer:HTMLElement|null; passed:boolean;
  model:Project|Volume; data:Result|VolumeResult; complete:(run:VerifiedRun,preview?:boolean)=>void;
  disabled:boolean; quick:boolean; runId?:number; showIndicator:(index:number)=>void;
  baseline?:Result|VolumeResult;
}) {
  const plan=verificationPlan(model,data);
  const {quantities,wave,scattering,unavailable}=plan;
  const [quantity,select]=useState(plan.quantity);
  const [target,setTarget]=useState(plan.target);
  const solid=model.format===3 && !model.analysis && model.physics==="solid" && model.solid && !model.solid.freestanding &&
    model.solid.modalDensity===undefined && !model.topology && !model.complianceLoad;
  const [local,setLocal]=useState(!!model.adaptiveTarget);
  const repairable=model.format===2 && model.items.length>0 && !model.layerGrading && (model.qualityPasses??0)<8 &&
    !("volumes" in data) && data.quality.some(q=>q<studyLimits.poorQuality);
  const [repair,setRepair]=useState(true);
  const [uniform,setUniform]=useState(false);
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
  const maxLevels=uniform?4:Math.min(model.adaptiveLevels??levels?.length??4,levels?.length??Infinity);
  // A supplied domain cannot refine beyond its last file. Include earlier
  // levels when the current grid leaves too few comparisons for a verdict.
  const firstLevel = levels && model.format===3 ?
    Math.max(0,Math.min(levels.length-maxLevels,levels.findIndex(l=>l.grid.every((n,i)=>n===model.grid[i])))) : 0;
  const uniformGrid=uniform && model.format===3 && Math.max(...model.grid)>6 ?
    model.grid.map(n=>Math.max(3,Math.round(n*6/Math.max(...model.grid)))) as Volume["grid"] : undefined;
  const startRes=uniform && model.format===2 && model.study.res*8>studyLimits.scalarResolutionMax ? Math.floor(studyLimits.scalarResolutionMax/8) : undefined;
  const startGrid=uniformGrid ?? (model.format===3 && levels && levels[firstLevel].grid[0]!==model.grid[0] ? levels[firstLevel].grid : undefined);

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
  const snapshots=study && frames.get(study);
  const parentRun=sourceStudy.get(data.cells);
  const [opening,setOpening]=useState(false);
  async function inspect(index:number) {
    const frame=snapshots?.[index];
    if(!frame?.model || active.current || disabled || opening)return;
    const job=new AbortController();
    active.current=job;
    setOpening(true);
    fail("");
    try {
      const result=frame.data ?? await runJob<Result|VolumeResult>(frame.model,"solve",job.signal,()=>{});
      if(job.signal.aborted)return;
      if(result.cells.length!==study?.history[index].elements)throw Error("The recreated mesh differs from the original.");
      if(runId!=null)sourceStudy.set(result.cells,runId);
      complete({model:frame.model,data:result} as VerifiedRun, true);
    } catch(e) {
      if(!job.signal.aborted)fail((e as Error).message);
    } finally {active.current=null;setOpening(false)}
  }
  const memory="volumes" in data?data.resources?.peakMiB??data.planningMiB:data.scalarBudget?.estimatedMiB??data.opticalBudget?.estimatedMiB;
  const seconds=data.profile?.executionMs!=null ? data.profile.executionMs/1000 :
    "volumes" in data ? data.resources?.seconds : data.opticalBudget?.seconds;
  // Base the preview on measured cost and available fitted counts. The worker
  // rechecks the assembled system before allocating each solve.
  const budget="volumes" in data ? data.resources?.budgetMiB??data.budgetMiB : data.scalarBudget?.limitMiB??data.opticalBudget?.limitMiB;
  const sizeRatios=Array.from({length:maxLevels},(_,i)=>levels ? levels[firstLevel+i].cells/data.cells.length :
    (uniformGrid && model.format===3 ? uniformGrid.reduce((r,n,j)=>r*n/model.grid[j],1) :
      startRes && model.format===2 ? (startRes/model.study.res)**2 : 1) * Math.pow(uniform?2:model.format===2?1.4:scattering?1.5:1.25,model.format*i));
  const projectedMemory=memory && Math.ceil(memory*Math.max(...sizeRatios));
  const projectedTime=seconds && sizeRatios.reduce((sum,r)=>sum+seconds*r,0);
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
      const inputs=repairable && repair && model.format===2 ? {...model,qualityPasses:Math.min(8,(model.qualityPasses??0)+2)} :
        startRes && model.format===2 ? {...model,study:{...model.study,res:startRes}} : startGrid && model.format===3 ? {...model,grid:startGrid} : solver && model.format===3 ? {...model,linearSolver:solver} :
        solid && model.format===3 ? {...model,adaptiveTarget:local?target:undefined} : model;
      const configured=uniform || (levels && maxLevels!==4) ? {...inputs,adaptiveLevels:maxLevels} : inputs;
      const run=await runJob<VerifiedRun & {frames?:Frame[]},Reading>({model:configured,quantity,tolerance:target,streamLevels:true,automatic:true,uniform},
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
        if(run.data.refinement){
          run.data.refinement.sourceRun=runId;
          if(run.frames)frames.set(run.data.refinement,run.frames);
        }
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
  const runButton=<button type="button" className={passed && tab==="Checks"?"verify-again":"primary"} disabled={disabled || opening}
    onClick={()=>start(retryGMRES?"iterative":undefined)}>
    <Play size={15}/>{retryGMRES?"Retry with GMRES":startGrid||startRes?"Verify from coarser mesh":study?"Run mesh check again":"Run mesh check"}
  </button>;
  return <section className="verify-study">
    {tab==="Checks" && !running && !interrupted && <div className="verify-home">
      {parentRun!=null && <button className="verify-again" onClick={()=>restoreRun(parentRun)}>← Return to study · Run {parentRun}</button>}
      {!unavailable && <div className="mesh-action">
        {Number.isFinite(baselineValue) && <div className="verify-value"><small>{quantity}</small><strong>{+baselineValue!.toPrecision(6)}</strong></div>}
        {repairable && <label className="verify-repair">
          <input type="checkbox" checked={repair} onChange={event=>setRepair(event.target.checked)}/>
          Try repairing flagged triangles before checking
        </label>}
        {uniform && <small>Uniform study · {uniformGrid?.join(" × ") ?? startRes ?? "current grid"} to start</small>}
        {runButton}
        {disabled ? <small>Solve the current model and resolve blocking errors first.</small> :
          <small>{target}% target · up to {maxLevels} meshes</small>}
        {(projectedMemory || projectedTime) && <details className="verification-cost">
          <summary>Cost estimate <b>{[projectedTime?Math.ceil(projectedTime)+" s":"",projectedMemory?projectedMemory.toLocaleString()+" MiB":""].filter(Boolean).join(" · ")}</b></summary>
          <small>Full sequence at current cost per element. Local refinement, early convergence and solver memory can change this substantially.
            {budget?" RAM budget "+budget.toLocaleString()+" MiB.":""} Each level is checked separately.</small>
        </details>}
        {opening && <small role="status">Opening selected mesh…</small>}
        {retryGMRES && <small>Uses an iterative solver for this check to reduce memory use.</small>}
        {error && <p role="alert">{error}</p>}
      </div>}
      {children}
      {indicator>=0 && <button className="verify-again" onClick={()=>showIndicator(indicator)}>Show refinement indicator →</button>}
      {study?.estimate && <div className="check-body">
        <strong>Grid uncertainty</strong>
        {study.estimate.limit!=null ? <>
          <p>Richardson limit · {Number(study.estimate.limit.toPrecision(7))} ({study.quantity})</p>
          <p>Observed order · {study.estimate.orders?.map(n=>n.toFixed(2)).join(" → ")}</p>
          {study.estimate.gciPercent!=null && <p>Fine grid GCI · {Number(study.estimate.gciPercent.toPrecision(3))}%</p>}
          <small>Spatial discretization only. Safety factor 1.25. Excludes model and input uncertainty.</small>
        </> : <p>{study.estimate.reason}</p>}
      </div>}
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
        {uniformEligible(model) && <label><input type="checkbox" checked={uniform} onChange={e=>setUniform(e.target.checked)}/> Uniform grid uncertainty study</label>}
        {uniform && <small>Four grids, doubling intervals per axis. The solver checks memory before each solve.</small>}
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
        running={running} partial={interrupted} scattering={scattering}
        estimate={running||interrupted?undefined:study?.estimate}
        inspect={inspect} available={i=>!running && !interrupted && !disabled && !opening && !!snapshots?.[i]?.model}/>,drawer)}
      {tab==="History" && !history.length && !stage && <p>No refinement history for this run.</p>}
      {tab==="History" && study && !stage && !interrupted && <>
        {!!snapshots?.length && <small>Open a level in Runs from the graph or table. Large meshes are solved again on demand.</small>}
        <h4>{study.quantity}</h4>
        {history.map((row,index)=><div className="mesh-reading" key={index}>
          <div>{index+1} · {row.step}<small>{row.elements.toLocaleString()} elements{row.reused?" · Reused":""}{row.solver?" · "+row.solver:""}</small></div>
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
