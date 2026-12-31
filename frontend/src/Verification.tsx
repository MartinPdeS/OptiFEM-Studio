import { NewtonHistory } from "./NewtonHistory";
import { useEffect, useRef, useState } from "react";
import { NumberBox } from "./controls";
import { Options } from "./options";
import { adaptiveQuantity } from "./model";
import type { Project, Result } from "./model";
import type { Volume, VolumeResult } from "./solid";
import { section } from "./tetra";
import { runJob } from "./solver";

export type Refinement = {
  sourceRun?: number;
  quantity: string;
  tolerance: number;
  temporal?: {steps:number; change:number; value:number}[];
  history: { changes?:Record<string,number>; residual?:number; meanSpeed?:number; pathChange?:number; overlap?:number; elements: number; value: number; change: number | null; mismatch?:number; step: string }[];
  reason: string;
  criterion?:string;
  versions?:{engine:string;studio:string};
  passed?:boolean;
};
export type VerifiedRun = { model: Project; data: Result } | { model: Volume; data: VolumeResult };

type Reading = Refinement["history"][number];

export function verificationPlan(model:Project|Volume, data:Result|VolumeResult) {
  const study = data.refinement;
  const target = study?.passed ? Math.max(.001,study.tolerance/2) : study?.tolerance ?? model.adaptiveTarget ?? 1;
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

export function Verification({model,data,complete,disabled,quick,runId,showIndicator,baseline}:{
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
  const maxLevels=model.adaptiveLevels??4;

  const [error,fail]=useState("");
  const [compare,setCompare]=useState(false);
  const [live,update]=useState<Reading[]>([]);
  const active=useRef<AbortController|null>(null);
  const study=data.refinement;
  const interrupted=!!error && live.length>0;
  const history=stage || interrupted ? live : study?.history ?? [];
  const limit=stage || interrupted ? target : study?.tolerance ?? target;
  const changes=history.filter(row=>row.change!=null && Number.isFinite(row.change));
  const top=Math.max(limit,...changes.map(r=>r.change!))*1.18;
  const y=(v:number)=>130-112*v/top;
  const x=(i:number)=>53+390*i/Math.max(1,history.length-1);
  const indicator=data.fields.findIndex(f=>["Flux jump indicator","Traction jump indicator","Refinement indicator"].includes(f.name));
  const monitored=stage || interrupted ? quantity : study?.quantity ?? quantity;
  const baselineValue=("volumes" in data ? data.metrics : data.observables).find(([name])=>name===quantity)?.[1];
  async function start(auxiliary=false){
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
      const inputs=auxiliary && model.format===3 ? {...model,linearSolver:"auxiliary"} :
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
  return <section className="verify-study">
    <div className="verify-setup">
      {!stage && <h4>{study ? "Next mesh study" : "Mesh convergence"}</h4>}
      {unavailable ? <p>{unavailable}</p> : stage ? <>
        <h4 role="status">Verification in progress</h4>
        <strong>{mesh ? "Mesh "+mesh+" of "+maxLevels : "Preparing verification"} · {Math.floor(elapsed/60)}:{String(elapsed%60).padStart(2,"0")} elapsed</strong>
        <small>{stage}</small>
        <progress aria-label="Meshes completed" max={maxLevels} value={Math.max(live.length,mesh-1)||undefined}/>
        <small>Target {target}%{elapsed>=15 && stage.includes("Maxwell") && " · A finer mesh can take much longer. The next reading arrives after the solve."}</small>
        <button onClick={()=>active.current?.abort()}>Cancel verification</button>
        <small>Closing this workspace cancels the running check.</small>
      </> : interrupted ? <>
        <h4 role="alert">Verification stopped at mesh {mesh}</h4>
        <small>{live.length} completed. The original run is unchanged.</small>
        {wave && model.format===3 && model.linearSolver!=="auxiliary" && /matrix_free solve missed tolerance/i.test(error) ?
          <>
            <p>The linear solver reached its iteration limit. Try Auxiliary GMRES with the same mesh settings and target.</p>
            <button className="primary" disabled={disabled} onClick={()=>start(true)}>Retry with Auxiliary GMRES</button>
            <small>Requires SciPy. A successful retry uses this solver for the new run.</small>
            <details><summary>Solver message</summary>{error}</details>
          </> : <p>{error}</p>}
        <button onClick={()=>{fail("");update([])}}>Back to settings</button>
      </> : <>
        <label className="monitor-label">Monitor</label>
        <Options label="Monitor quantity" value={quantity} onPick={select}>
          {quantities.map(name=><option key={name}>{name}</option>)}
        </Options>
        {wave && model.format===3 && <small>{model.portFaces ? "All selected port powers are checked." : model.guidedMode
          ? "Checks reflected and transmitted power." : model.twoPort ? "Checks all four complex TEM coefficients." : "Checks complex S11 and S21 relative to the incident wave."}</small>}
        {scattering && <small>Checks each cross section, energy balance and solver residual.</small>}
        {quantity?.endsWith(" Re(neff)") && <small>Checks every tracked real effective index.</small>}
        {solid && model.format===3 && !model.bisections?.length && <Options label="Mesh refinement" caption="Mesh refinement"
          value={local?"traction":"global"} onPick={v=>setLocal(v==="traction")}>
          <option value="global">Global</option><option value="traction">Traction jumps + global</option>
        </Options>}
        <div className="verify-target" role="group" aria-label="Mesh change target">
          {[2,1,.1].map(t=><button key={t} aria-pressed={t===target} onClick={()=>setTarget(t)}>{t}%</button>)}
        </div>
        <NumberBox label="Change target" min={.001} max={25} unit="%" fixedUnit value={target} onChange={setTarget}/>
        <small>Up to {model.adaptiveLevels??4} meshes. Two successive changes must meet the target. The original run stays in Runs.</small>
        <button className="primary" disabled={disabled} onClick={()=>start()}>{study ? "Run again" : "Start verification"}</button>
        {disabled && <small>Start verification from a current solve with no blocking errors.</small>}
      </>}
      {error && !interrupted && <p role="alert">{error}</p>}
    </div>
    <div className="verify-trend">
      <h4>{interrupted ? "Partial results · target unverified" : history.length ? "Change between meshes" : stage ? "Starting mesh · previous run" : "Starting mesh"}</h4>
      <small>{monitored}{history.length>0 && " · Target "+limit+"%"}</small>
      {!history.length ? <div className="verify-baseline">
        <MeshPreview data={data} label="Current mesh"/>
        <div>{Number.isFinite(baselineValue) && <strong>{+baselineValue!.toPrecision(6)}</strong>}
        <p>{stage ? mesh>1 ? "This solver reports values when verification finishes." : "The first reading arrives after the first mesh solve." :"Check how much this result changes on finer meshes."}</p></div>
      </div> : <>
        {changes.length>0 && <svg viewBox="0 0 500 158" className="verify-chart" role="img" aria-label="Change in percent by mesh level">
          <rect x="48" width="415" y={y(limit)} height={130-y(limit)} fill="currentColor" opacity=".09"/>
          <path d="M48 10V130H463" stroke="var(--line)" fill="none"/>
          <path d={`M48 ${y(limit)}H463`} stroke="currentColor" strokeDasharray="5 4"/>
          <text x="43" y={y(limit)+4} textAnchor="end">{limit}%</text>
          {history.map((r,i)=><g key={i}>
            <text x={x(i)} y="150" textAnchor="middle">{i+1}</text>
            {r.change!=null && <>
              {history[i-1]?.change!=null && <line x1={x(i-1)} y1={y(history[i-1].change!)} x2={x(i)} y2={y(r.change)} stroke="var(--blue)" strokeWidth="2"/>}
              <circle cx={x(i)} cy={y(r.change)} r="4" fill={r.change<=limit?"currentColor":"var(--blue)"}/>
              <text x={x(i)} y={y(r.change)-9} textAnchor="middle">{+r.change.toPrecision(3)}%</text>
            </>}
          </g>)}
        </svg>}
        <div className="verify-table">
          <table>
            <thead>
              <tr>
                <th>Step</th>
                <th>Elements</th>
                <th>Value</th>
                <th>Change</th>{scattering && <th>Balance error</th>}
              </tr>
            </thead>
            <tbody>
              {history.map((row, index) => (
                <tr key={index}>
                  <td>{row.step}
                    {row.meanSpeed !== undefined && <small> · mean {+row.meanSpeed.toPrecision(4)} mm/s</small>}
                    {row.overlap !== undefined && <small> · overlap {+(100 * row.overlap).toPrecision(3)}%</small>}
                    {row.pathChange !== undefined && <small> · paths {+row.pathChange.toPrecision(3)}%</small>}
                  </td>
                  <td>{row.elements.toLocaleString()}</td>
                  <td>{+row.value.toPrecision(6)}</td>
                  <td>{row.change === null ? "—" : +row.change.toPrecision(3) + "%"}
                    {row.changes && <details><summary>Breakdown</summary>
                      {Object.entries(row.changes).map(([name,value])=><div key={name}>{name} · {+value.toPrecision(3)}%</div>)}
                      {row.residual !== undefined && <div>Residual · {+(100*row.residual).toPrecision(3)}%</div>}
                    </details>}</td>
                  {scattering && <td>{row.mismatch===undefined?"—":+row.mismatch.toPrecision(3)+"%"}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!stage && !interrupted && study && <>
          {"volumes" in data && data.failedNewtonHistory && <>
            <strong>Failed refinement attempt</strong>
            <NewtonHistory attempts={data.failedNewtonHistory}/>
          </>}
          <p><b>{study.reason}</b> · {study.criterion ?? "Relative change"} · target {limit}%</p>
          {study.temporal?.map(row=><div key={row.steps}>Time check · {row.steps} steps · {+row.change.toPrecision(3)}%</div>)}
          <details onToggle={e=>setCompare(e.currentTarget.open)}><summary>Inspect mesh {baseline?"comparison":"geometry"}</summary>
            {compare && <div className="verify-meshes">
              {baseline && <MeshPreview data={baseline} label={"Run #"+study.sourceRun}/>}
              <MeshPreview data={data} label="Accepted mesh"/>
            </div>}
          </details>
        </>}
      </>}
      {indicator>=0 && !stage && !interrupted && <div className="verify-indicator">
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
