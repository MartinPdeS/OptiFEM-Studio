import {resultFields} from "./fieldRegistry";
import { CoupledFields } from "./CoupledFields";
import {FormulaMenu} from "./FormulaMenu";
import { createPortal } from "react-dom";
import { ResultSlot } from "./ResultsPanel";
import { nativePython } from "./nativePython";
import { RunEvidence } from "./RunEvidence";
import { WorkspaceActions } from "../vendor/scientific-studio/components";
import { InspectorCard } from "./InspectorCard";
import { modeLabel } from "./modeLabel";
import { Application } from "./experiment";
import { auditRun } from "./evaluation";
import { Tutorial } from "./Tutorial";
import { engineering, flagships } from "./flagships";
import { VerificationChecks } from "./VerificationChecks";
import { SegmentedControl } from "./StudioControls";
import { Verification, verificationPlan, type VerifiedRun } from "./Verification";
import { useMemo, useImperativeHandle, useEffect, useState } from "react";
import { ShieldCheck, X, FlaskConical, CircleCheck, TriangleAlert, Trash2 } from "lucide-react";
import { Modal, NumberBox } from "./controls";
import { Equations, type Equation } from "./equations";
import { download, type Project, type Result } from "./model";
import { runtime } from "./archive";
import { type Volume, type VolumeResult, type Scalar } from "./solid";
import { checks, type Finding } from "./checks";
import { derive } from "./derived";
import { publish, pythonExport } from "./publication";
import "./inspector.css";
import "./verification.css";

export type InspectorPage = "Coupled fields" | "Experiments" | "Quick verify" | "Checks" | "Equations" | "Runs" | "Publish";
// Keep the results renderer mounted while verification owns the inspector and drawer.
export function useVerificationDock(results: boolean, solved: boolean, reveal: () => void) {
  const [sidebar, attachSidebar] = useState<HTMLDivElement | null>(null);
  const [drawer, attachDrawer] = useState<HTMLDivElement | null>(null);
  const [destination, show] = useState<InspectorPage | "Verification" | null>(null);
  const active = destination === "Verification" && solved && results;
  const page = destination === "Verification" ? (active ? "Checks" : null) : destination;
  const close = () => show(null);
  useEffect(()=>{
    if (destination === "Verification" && !active) show(null);
  },[destination,active]);
  useEffect(() => {
    if (active) {
      const key = (event: KeyboardEvent) => {
        if (event.key === "Escape" && !event.defaultPrevented && sidebar?.closest(".work2,.work3")?.getClientRects().length &&
            !document.querySelector("dialog[open],:popover-open")) close();
      };
      window.addEventListener("keydown",key);
      return () => window.removeEventListener("keydown",key);
    }
  },[active,sidebar]);
  return {page,show,active,close,reveal,sidebar,drawer,attachSidebar,attachDrawer};
}

type Dock = ReturnType<typeof useVerificationDock>;

function InspectorSurface({dock,heading,children,close}: {
  dock: Dock; heading:string; children:React.ReactNode; close:()=>void;
}) {
  if (!dock.active) return <Modal heading={heading} close={close}>{children}</Modal>;
  return dock.sidebar && createPortal(<>
    <div className="verification-header">
      <ShieldCheck size={17}/><strong>Verification</strong>
      <button type="button" aria-label="Close verification" onClick={close}><X size={17}/></button>
    </div>
    {children}
  </>,dock.sidebar);
}

type Props = {
  dock: Dock;
  configurations?: (close: () => void) => React.ReactNode;
  reviewing: boolean;
  earlier?: boolean;
  runId?: number;
  history: {id?:number;run?:number;data:Result|VolumeResult;project:Project|Volume}[];
  showIndicator:(index:number)=>void;
  onRun?: (i: number) => React.ReactNode;
  archive?: () => void;
  verified: (run: VerifiedRun, preview?: boolean) => void;
  canPublish: boolean;
  figureTitle?: string;
  scale?: import("./publication").FigureScale;
  locate: (item: Finding) => void;
  ref: React.Ref<(page: InspectorPage) => void>;
  model: Project | Volume;
  warnings: Finding[];
  data?: Result | VolumeResult | null;
  solved?: Project | Volume;
  field: number;
  busy: boolean;
  coupled: (system?: import("./fieldSystem").FieldSystem) => void;
  equations: (rows?: Equation[]) => void;
  append: (f: Scalar) => void;
  runs: string[];
  current: number;
  restore: (i: number) => void;
  remove: (i: number) => void;
};

type Assessment=ReturnType<typeof auditRun>;

function verdict(status:string){
  switch(status){
    case "Passed": return "Verification passed";
    case "Inconclusive": return "Verification inconclusive";
    case "Review": return "Checks need attention";
    case "Converged with warnings": return "Mesh target met with warnings";
    case "Mesh warning": return "Solved with mesh warnings";
    case "Refine": return "Mesh target not met";
    case "Limited": return "Resource limited";
    case "Mesh unchecked": return "Solved · mesh check pending";
    case "One refinement": return "One mesh comparison";
    default: return "Incomplete evidence";
  }
}

function QualityOverview({assessment,includeMesh=true}:{assessment:Assessment;includeMesh?:boolean}){
  const {checks,missing}=assessment;
  const mesh=checks.find(c=>c.label.startsWith("Refinement ·")||c.label==="Frozen mesh change (pp)");
  const change=assessment.refinement?.history.at(-1)?.change;
  const rows=[
    ["Solver",checks.filter(c=>/residual|solver warnings/i.test(c.label))],
    ["Stability",checks.filter(c=>c.label==="Minimum tangent stiffness")],
    ["Conservation",checks.filter(c=>/imbalance|power defect|excess outgoing|reciprocity/i.test(c.label))],
    ["Field & mesh",checks.filter(c=>/Field samples|Elements below|boundary error/.test(c.label))],
    ["Reference",checks.filter(c=>c.label.includes("against uniform field"))],
    ["Time steps",checks.filter(c=>c.label==="Time step comparison")],
  ] as const;
  return <div className="quality-overview">
    {rows.map(([name,group])=>{
      if(!group.length && !(name==="Solver" && missing.includes("solver residual")) &&
        !(name==="Conservation" && missing.some(m=>m.includes("balance"))) &&
        !(name==="Time steps" && missing.includes("time step comparison")))return null;
      const failure=group.find(c=>!c.pass);
      return <div key={name} data-state={!group.length?"pending":failure?"fail":"pass"}>
        <span>{name}</span><b>{!group.length?"Unreported":failure?"Review":group.length===1?group[0].value:"Passed"}</b>
      </div>
    })}
    {includeMesh && <div data-state={!mesh?"pending":mesh.pass?"pass":"fail"}>
      <span>Mesh change</span><b>{!mesh?"Untested":change!=null?+change.toPrecision(3)+"%":mesh.pass?"Checked":"Review"}</b>
    </div>}
  </div>;
}

export function ResultCheck({data,warnings,open,model,earlier=false}:{
  data:Result|VolumeResult;warnings:Finding[];model:Project|Volume;earlier?:boolean;open:(quick:boolean)=>void
}){
  const assessment=useMemo(()=>auditRun(data,warnings,
    model.format===2?model.workbench:undefined),[data,warnings,model]);
  const plan=verificationPlan(model,data);
  const review=assessment.displayStatus==="Review";
  const attention=assessment.status==="Review" || earlier || assessment.displayStatus==="Limited" || assessment.status==="Inconclusive" || assessment.status==="Refine";
  const quick=!earlier && !review && !data.refinement && !plan.unavailable;
  return <>
    <ResultSlot name="verdict">
      <div className="verification-summary" data-warning={attention}>
        {attention ? <TriangleAlert size={15}/> : <ShieldCheck size={15}/>}
        <span className="result-check">{earlier?"Earlier inputs":verdict(assessment.displayStatus)}</span>
      </div>
    </ResultSlot>
    <InspectorCard title="Solution quality" tone="quality" className="quality-card" expanded={review || earlier}
    >
    <QualityOverview assessment={assessment}/>
    <small>{earlier?"This assessment belongs to an earlier version of the model. Solve again to check your edits." :
      review?warnings.find(w=>!w.refinement && w.severity!=="Tip")?.message ?? assessment.guidance[0] ?? "Open Verification to inspect failed checks." :
      data.refinement?assessment.mesh : plan.unavailable || "Check "+plan.quantity+" against a "+plan.target+"% target on up to "+(model.adaptiveLevels??4)+" meshes."}</small>
    {quick && <button className="verify-link" onClick={()=>open(true)}><ShieldCheck size={15}/>Verify solution</button>}
  </InspectorCard></>;
}

export function Inspector({
  dock, configurations, reviewing, runId, history, showIndicator, earlier=false,
  verified,
  ref,
  locate,
  model,
  warnings,
  data,
  solved,
  field,
  busy,
  canPublish,
  scale,
  figureTitle,
  onRun,
  archive,
  equations,
  coupled,
  append,
  runs,
  current,
  restore,
  remove,
}: Props) {
  const [python, setPython] = useState("");
  const [author, setAuthor] = useState(false);
  const {page, show} = dock;
  const [playing, play] = useState(false);
  const [error, fail] = useState(""),
    [layout, setLayout] = useState("field"),
    [font, resize] = useState(20),
    [width, size] = useState(1600),
    [transparent, clear] = useState(false),
    [formula, write] = useState("f1 * 2");
  const [verificationTab,setVerificationTab]=useState("Checks");
  const [quick,setQuick]=useState(false);
  function open(next: InspectorPage | null) {
    const verify = (next==="Checks" || next==="Quick verify") && !!data?.fields.length;
    if (verify) { dock.reveal(); setVerificationTab("Checks"); }
    setQuick(next==="Quick verify");
    fail("");
    play(false);
    show(verify ? "Verification" : next==="Quick verify" ? "Checks" : next);
  }
  useImperativeHandle(ref, () => open);
  useEffect(() => {
    if (!playing || busy || page !== "Runs" || runs.length < 2) return;
    const id = setTimeout(() => restore(current <= 0 ? runs.length - 1 : current - 1), 950);
    return () => clearTimeout(id);
  }, [current, playing, busy, page, runs.length, restore]);
  const mesh = useMemo(() =>
    data && ("volumes" in data ? data.quality.minimum : data.quality.reduce((min, q) => Math.min(min, q), Infinity)),
    [data]);
  const inspected = solved ?? model;
  const benchmark = flagships.get(inspected.name);
  const blocked = warnings.some((item) => item.severity === "Error");
  const groups = new Map<string, Finding[]>();
  for (const warning of warnings) {
    if ((warning.refinement && data?.refinement) || (warning.meshQuality && data?.fields.length)) continue;
    const target = [warning.mode, warning.item, warning.boundary, warning.resolveGap].join("/");
    const group = groups.get(target);
    if (group) group.push(warning);
    else groups.set(target, [warning]);
  }
  const [panels,compose]=useState<{image:string;title:string;legend:string}[]>([]);
  const [columns,layoutColumns]=useState(2);
  const solvedField = data?.fields[field];
  const channel = data && 'channel' in data ? data.channel : undefined;
  const plan=inspected.format===2?inspected.workbench:undefined;
  const assessment=useMemo(()=>data?.fields.length ? auditRun(data,warnings,plan) : null,[data,warnings,plan]);
  const dashboard=page==="Checks" && !!assessment;
  const sourceId=data?.refinement?.sourceRun;
  const baseline=sourceId===undefined ? undefined : history.find(r=>(r.id??r.run)===sourceId)?.data;
  return (
    <>
      <WorkspaceActions
        checks={reviewing ? undefined : {
          open: () => open("Checks"), blocked, count: warnings.length, label: assessment?.displayStatus,
          review: assessment?.displayStatus === "Review",
          help: assessment ? "Solution quality · "+assessment.displayStatus+". Open for measured checks and refinement."
            : blocked ? "Resolve errors before solving." : warnings.length ? "Review model and numerical warnings."
            : "No model checks flagged. Check convergence before relying on a result.",
        }}
        runs={{
          open: () => open("Runs"),
          disabled: !configurations && !runs.length,
          title: configurations ? "Configurations and run history" : runs.length ? "Run history and derived fields" : "Solve the model to view run history.",
        }}
        python={() => setPython(pythonExport(model).script)} publish={() => open("Publish")}
        publishHelp={channel?.positions ? "Download particle paths, detector crossings, fields or figures." : "Build a simulation app or export figures, data, code and reports."}>
        {DEMO_TESTS && benchmark && <button aria-label="Experiments" data-help="Run guided experiments with the original example and compare computed values." onClick={()=>open("Experiments")}>
          <FlaskConical/><span>Experiments</span>
        </button>}
      </WorkspaceActions>
      {python && <Modal heading="Python" close={() => setPython("")}>
        <button onClick={() => download(python, model.name+".py")}>Download .py</button>
        <pre className="python-preview">{python}</pre>
      </Modal>}
      {author && <Application initial={{version:1,model,title:model.name,inputs:[]}} author close={()=>setAuthor(false)}/>}
      {page && (
        <InspectorSurface dock={dock} heading={dashboard ? "Verification" : page === "Runs" ? "Run history" : page} close={() => open(null)}>
          <section
            className={"inspector-panel"+(dashboard?" verification-workspace":"")}
            aria-label={page}
            onKeyDown={(e) => {if (dock.active && e.key==="Escape") open(null); e.stopPropagation();}}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <fieldset disabled={busy} data-verification-tab={dashboard?verificationTab:undefined}>
              {DEMO_TESTS && page==="Experiments" && benchmark && <Tutorial key={inspected.name} name={inspected.name}
                open={entry=>{verified(entry);open(null)}}/>}
              {page === "Coupled fields" && <CoupledFields model={model}
                save={system=>{coupled(system);open(null)}}/>}
              {page === "Equations" && (
                <Equations
                  initial={model.equations}
                  dimension={model.format}
                  regions={["Background", ...model.items.filter((s) => s.op === "layer").map((s) => s.name)]}
                  apply={(rows) => {
                    equations(rows);
                    open(null);
                  }}
                />
              )}
              {page === "Checks" && (
                <>
                  {assessment && data ? (
                    <>
                    <section className="verify-heading" aria-label="Solution quality" data-status={earlier?"Earlier":assessment.displayStatus}>
                      <small>{inspected.name} · Run #{runId} · {model.format}D</small>
                      <strong className="verify-verdict" role="status">
                        {earlier?"Earlier inputs":verdict(assessment.displayStatus)}
                      </strong>
                      {earlier && <p>Solve the edited model before checking it.</p>}
                      <SegmentedControl label="Verification views" className="verify-target" value={verificationTab}
                        options={[
                          {key:"Checks",text:"Checks",help:"Review solver residuals, mesh quality and convergence for this run."},
                          {key:"History",text:"History",help:"Compare mesh levels and changes in the monitored quantity."},
                          {key:"Settings",text:"Settings",help:"Choose the quantity and change target for the next mesh check. The current run stays in Runs."},
                        ]} onChange={setVerificationTab}/>
                    </section>
                      <Verification restoreRun={id=>{
                        const index=history.findIndex(entry=>(entry.id??entry.run)===id);
                        if(index>=0)restore(index);
                        else fail("This verification run is no longer in Runs.");
                      }} tab={verificationTab} drawer={dock.drawer}
                        passed={assessment.checks.some(c=>c.label.startsWith("Refinement ·") && c.pass)} key={runId} model={inspected} data={data} disabled={busy || blocked || earlier}
                        quick={quick} runId={runId} baseline={baseline}
                        showIndicator={index=>{showIndicator(index);open(null)}}
                        complete={(next,preview)=>{setQuick(false);setVerificationTab("Checks");verified(next,preview)}} onSettings={()=>setVerificationTab("Settings")}>
                        <VerificationChecks assessment={assessment} ports={plan?.kind==="ports"}/>
                      </Verification>
                    </>
                  ) : <h4>Preflight · {model.format}D</h4>}
                  {groups.size ? (
                    Array.from(groups, ([target, group]) => (
                      <div key={target}>
                      <div className="issue">
                        <TriangleAlert />
                        <span>
                          {group.map((w, i) => (
                            <span key={i}>
                              <strong>
                                {w.severity} · {w.boundary ? "Boundaries" : modeLabel(w.mode)}
                              </strong>
                              {w.message}
                            </span>
                          ))}
                        </span>
                      </div>
                      {group[0].canFitDomain && !earlier && model.format===2 && group[0].item!==undefined &&
                        (!solved || JSON.stringify(solved)===JSON.stringify(model)) && <button disabled={busy}
                          title="Expand the centered domain to include this region. Boundaries move with the domain."
                          onClick={()=>{open(null);locate({...group[0],fitDomain:true})}}>Expand domain to fit {model.items[group[0].item].name}</button>}
                      </div>
                    ))
                  ) : !assessment && <p><CircleCheck /> No model checks flagged</p>}
                  {benchmark && (
                    <details className="example-reference">
                      <summary>Original example · {inspected.name}</summary>
                      <strong>{benchmark.quantity}</strong>
                      <p>{benchmark.settings}</p>
                      <b>{benchmark.values}</b>
                      {engineering.has(inspected.name) ? (
                        <Tutorial key={inspected.name} name={inspected.name}
                          open={entry => { verified(entry); open(null); }} />
                      ) : <p>{benchmark.interpretation}</p>}
                    </details>
                  )}
                  {data && (
                    <>
                      <div className="verification-tools">
                        <span>{data.points.length.toLocaleString()} nodes<br/>{data.cells.length.toLocaleString()} elements</span>
                      {data.fields.length>0 && <button data-help="Download inputs, model checks, mesh quality, observables, available balance checks and refinement history." onClick={async()=>{
                        try {
                          const report={
                            assessment,
                            schema:"optifem-verification/1",
                            exported:new Date().toISOString(),
                            exportRuntime:await runtime(),
                            solveRuntime:data.runtime??data.refinement?.versions??null,
                            physicalChecks:data.physicalChecks??null,
                            inputs:inspected,
                            currentEditorFindings:warnings,
                            mesh:{nodes:data.points.length,elements:data.cells.length,minimumQuality:mesh,...("volumes" in data?{id:data.meshId,statistics:data.quality}:{})},
                            observables:"volumes" in data?data.metrics:data.observables,
                            fields:data.fields.map(f=>({name:f.name,unit:f.unit})),
                            balancesPercent:{current:data.currentImbalance??null,charge:data.chargeImbalance??null,heat:data.heatImbalance??null},
                            numericalEvidence:data.verification??null, performance:data.profile??null,
                            refinement:data.refinement??null,
                            optimization:"volumes" in data?data.optimization??null:null,
                            solver:"volumes" in data?{linear:data.linearSolve,thermalResidual:data.thermalResidual,electricResidual:data.electricResidual,ports:data.ports,modal:data.modal,networkCheck:data.networkCheck}:undefined
                          };
                          download(JSON.stringify(report,null,2),"verification.json");
                        } catch(reason){fail(String(reason))}
                      }}>Export verification</button>}
                      </div>
                      {assessment && <div className="verify-details">
                        <details className="quality-summary">
                          <summary data-help="Mesh change measures sensitivity. It does not bound the error.">Check details</summary>
                          {assessment.guidance.map(text=><p key={text}>{text}</p>)}
                          {assessment.checks.map(check=><div className="verify-row" key={check.label} data-state={check.pass?"pass":"fail"}>
                            <span>{check.label}</span><b>{check.value}</b><span>{check.pass?"Pass":"Review"}</span>
                          </div>)}
                          {assessment.missing.length>0 && <p>Unreported · {assessment.missing.join(", ")}</p>}
                          <details><summary>Field coverage</summary>{assessment.fields.map((f,i)=><div key={i}>{f.name} · {f.count} samples · {f.valid?"Finite":"Review"}</div>)}</details>
                          <details><summary>Thresholds</summary>{plan?.kind==="ports"?
                            "Port targets and mesh limits use percentage points. The nominal power defect limit is 0.01%." :
                            "Residual ≤ 10⁻⁶. Balance error ≤ 1%. Prescribed temperature or potential within 10⁻⁸ K or V. Network defects ≤ 0.001."}</details>
                        </details>
                        <details><summary>Reference and solver data</summary>
                          <RunEvidence key={runId} data={data} model={inspected}/>
                        </details>
                      </div>}
                      <details className="verify-raw"><summary data-help="Check domain sensitivity separately by moving the outer walls.">Solver details and measurements</summary>
                      {"ports" in data && data.ports && model.format === 3 && (
                        <p>
                          1 − R − T ·{" "}
                          {(
                            100 *
                            (1 - Math.hypot(...data.ports.S11) ** 2 - Math.hypot(...data.ports.S21) ** 2)
                          ).toPrecision(4)}
                          % · Check losses, higher modes and termination.
                        </p>
                      )}
                      {"thermalResidual" in data && data.thermalResidual !== undefined && (
                        <p>Thermal free-node residual · {data.thermalResidual.toExponential(2)} W</p>
                      )}
                      {"electricResidual" in data && data.electricResidual !== undefined && (
                        <p>Electrical free-node residual · {data.electricResidual.toExponential(2)}</p>
                      )}
                      <p>Minimum quality {mesh?.toPrecision(3)}</p>
                      {"resources" in data && data.resources && (
                        <p>
                          {data.resources.unknowns} unknowns · {data.resources.peakMiB} MiB ·{" "}
                          {data.resources.seconds.toPrecision(3)} s estimated
                        </p>
                      )}
                      {inspected.equations && (
                        <p>{data.points.length * inspected.equations.length} scalar unknowns before constraints</p>
                      )}
                      {"diagnostics" in data && data.diagnostics && <p>System size · {data.diagnostics.unknowns}</p>}
                      {data.peakBytes && <p>Worker lifetime peak {(data.peakBytes / 1048576).toFixed(1)} MiB</p>}
                      {data.metrics.map(([key, val], i) => (
                        <p key={i}>
                          {key} · {val}
                        </p>
                      ))}
                      </details>
                    </>
                  )}
                </>
              )}
              {page === "Runs" && (
                <>
                  {configurations?.(() => open(null))}
                  {runs.length > 0 && archive && <button onClick={archive}>Download run archive</button>}
                  {runs.length > 1 && (
                    <>
                      <input
                        aria-label="Run timeline"
                        type="range"
                        min="0"
                        max={runs.length - 1}
                        value={runs.length - 1 - Math.max(0, current)}
                        onChange={(e) => restore(runs.length - 1 - Number(e.target.value))}
                      />
                      <button onClick={() => play(!playing)}>{playing ? "Pause" : "Play runs"}</button>
                    </>
                  )}
                  {runs.map((r, i) => (
                    <div key={i} className="branch">
                      <button
                        disabled={i === current && canPublish}
                        aria-pressed={i === current}
                        onClick={() => {
                          play(false);
                          restore(i);
                          open(null);
                        }}
                      >
                        {r}
                      </button>
                      {history[i] && <RunStatus entry={history[i]}/>}
                      {onRun?.(i)}
                      <button disabled={i === current || playing} aria-label={"Delete " + r} onClick={() => remove(i)}>
                        <Trash2 />
                      </button>
                    </div>
                  ))}
                  {!runs.length ? null : !solvedField ? (
                    <p>Solve or restore a run to derive a field.</p>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const inputs = new FormData(e.currentTarget);
                        try {
                          append(derive(data!.fields, formula, String(inputs.get("name")), String(inputs.get("unit")), inputs.has("dimensional"),data && "volumes" in data ? data : undefined));
                          open(null);
                        } catch (err) {
                          fail((err as Error).message);
                        }
                      }}
                    >
                      <h4>Derived field</h4>
                      {data!.fields.map((f, i) => (
                        <button key={i} type="button" onClick={() => write(formula + "f" + (i + 1))}>
                          f{i + 1} · {f.name} ({f.unit})
                        </button>
                      ))}
                      <label>
                        Name
                        <input name="name" required defaultValue="Derived" />
                      </label>
                      <label>
                        Unit
                        <input name="unit" defaultValue={solvedField.unit} />
                      </label>
                      <label>
                        Check dimensions
                        <input type="checkbox" name="dimensional" />
                      </label>
                      <input
                        aria-label="Field expression"
                        required
                        value={formula}
                        onChange={(e) => write(e.target.value)}
                      />
                      <FormulaMenu volume={model.format===3} count={data!.fields.length} choose={write}/>
                      <p>
                        + − * / ^ · sqrt, abs, exp, log, sin, cos. Enable dimension checks and clear Unit to infer SI units.{" "}
                        {model.format === 3 ? "Uses nodal values." : "Uses cell samples."}
                      </p>
                      <button type="submit" className="primary">
                        Add field
                      </button>
                    </form>
                  )}
                </>
              )}
              {page === "Publish" && (
                <>
                  <button className="experiment-open" onClick={()=>{open(null);setAuthor(true)}}>Build simulation app ↗</button>
                  {solvedField ? (
                    <>
                      <h4>
                        {solvedField.name} · {solvedField.unit}
                      </h4>
                      <details className="compose-figure">
                        <summary>Figure panels · {panels.length}/6</summary>
                        {panels.map((panel,i)=><div className="spread" key={i}>
                          <img alt={"Panel "+(i+1)} src={panel.image} width={66}/>
                          <div><input aria-label={"Panel "+(i+1)+" title"} value={panel.title} onChange={e=>compose(panels.map((v,j)=>j===i?{...v,title:e.target.value}:v))}/>
                          <input aria-label={"Panel "+(i+1)+" legend"} placeholder="Legend" value={panel.legend} onChange={e=>compose(panels.map((v,j)=>j===i?{...v,legend:e.target.value}:v))}/></div>
                          {i>0 && <button aria-label={"Move panel "+(i+1)+" earlier"} onClick={()=>{
                            const next=panels.slice();
                            [next[i-1],next[i]]=[next[i],next[i-1]];
                            compose(next);
                          }}>↑</button>}
                          <button aria-label={"Remove panel "+(i+1)} onClick={()=>compose(panels.filter((_,j)=>j!==i))}><Trash2/></button>
                        </div>)}
                        <button disabled={panels.length>=6} onClick={async()=>{
                          try{
                            const blob=await publish(solved??model,data!,field,"panel",22,1800,scale,layout,false,figureTitle);
                            if(!(blob instanceof Blob))throw Error("Select a solved field.");
                            const image=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(blob)});
                            compose(old=>old.length<6?[...old,{image,title:figureTitle||solvedField.name,legend:""}]:old);
                          }catch(e){fail((e as Error).message)}
                        }}>Capture panel</button>
                        {panels.length>1 && <>
                          <label>Columns<select value={columns} onChange={e=>layoutColumns(+e.target.value)}>{[1,2,3].map(n=><option key={n}>{n}</option>)}</select></label>
                          <button onClick={async()=>{
                            try{
                              const canvas=document.createElement("canvas");
                              const cols=Math.min(columns,panels.length);
                              canvas.width=1800*cols;canvas.height=1320*Math.ceil(panels.length/cols);
                              const ctx=canvas.getContext("2d")!;
                              ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);
                              ctx.fillStyle="#132437";ctx.font="bold 38px system-ui";
                              for(const [i,panel] of panels.entries()){
                                const image=new Image();image.src=panel.image;await image.decode();
                                const x=i%cols*1800,y=Math.floor(i/cols)*1320;
                                const ratio=Math.min(1750/image.width,(panel.legend?1130:1210)/image.height);
                                ctx.fillText(String.fromCharCode(65+i)+"   "+panel.title,x+28,y+54,1730);
                                ctx.drawImage(image,x+900-image.width*ratio/2,y+(panel.legend?646:686)-image.height*ratio/2,image.width*ratio,image.height*ratio);
                                if(panel.legend){ctx.save();ctx.font="32px system-ui";ctx.fillText(panel.legend,x+28,y+1280,1730);ctx.restore()}
                              }
                              const link=document.createElement("a");link.download="OptiFEM-panels.png";link.href=canvas.toDataURL();link.click();
                            }catch(e){fail((e as Error).message)}
                          }}>Export panels PNG</button>
                        </>}
                      </details>
                      {(channel?.positions || channel?.events) && <div className="particle-exports" role="group" aria-label="Particle data">
                        {channel?.positions && <button data-help="Export one row per particle and time sample through its last position." onClick={()=>{
                          const rows=[channel.z?"particle,time_ms,x_um,y_um,z_um,status":"particle,time_ms,x_um,y_um,status"];
                          channel.positions!.forEach((frame,k)=>frame.forEach(([x,y],i)=>{
                            if(k<(channel.release?.[i]??0))return;
                            const time=k*channel.duration/channel.last;
                            const stop=channel.stops?.[i]??channel.exits?.[i];
                            if(stop!=null && k>0 && (k-1)*channel.duration/channel.last>=stop)return;
                            const stopped=stop!=null && time>=stop;
                            rows.push([i+1,stopped?stop:time,x,y,...(channel.z?[channel.z[k][i]]:[]),stopped?channel.exits?.[i]!=null?"exit":"wall":"moving"].join(","));
                          }));
                          if(channel.diameters) rows.forEach((row,i)=>rows[i]=row+","+(i?channel.diameters![Number(row.split(",")[0])-1]:"diameter_um"));
                          download(rows.join("\n"),"particle-paths.csv");
                        }}>Paths CSV ↓</button>}
                        {channel?.events && <button data-help="Export first downstream crossing times, positions and segment velocities." onClick={()=>download([channel.z?"particle,time_ms,x_um,y_um,z_um,vx_mm_s,vy_mm_s,vz_mm_s":"particle,time_ms,x_um,y_um,vx_mm_s,vy_mm_s",...channel.events!.map(row=>row.join(","))].join("\n"),"detector.csv")}>Detector CSV ↓</button>}
                      </div>}
                      {model.format === 2 && (
                        <label>
                          Figure layout
                          <select value={layout} onChange={(event) => setLayout(event.target.value)}>
                            <option value="field">Field only</option>
                            <option value="overlay">Mesh overlay</option>
                            <option value="paired">Mesh and field</option>
                          </select>
                        </label>
                      )}
                      <div className="spread" role="group" aria-label="Figure presets">
                        <button title="2400 px, 24 px text, transparent background" onClick={()=>{size(2400);resize(24);clear(true)}}>Paper</button>
                        <button title="1920 px, 36 px text, solid background" onClick={()=>{size(1920);resize(36);clear(false)}}>Slides</button>
                        <button title="3840 px, 36 px text, solid background" onClick={()=>{size(3840);resize(36);clear(false)}}>4K</button>
                      </div>
                      <label data-help="Use a transparent background for SVG and PNG figures.">
                        Transparent background<input type="checkbox" checked={transparent} onChange={event=>clear(event.target.checked)}/>
                      </label>
                      <NumberBox label="Image width" unit="px" min={800} max={4096} integer value={width} onChange={size} />
                      <NumberBox label="Font size" unit="px" min={12} max={36} integer value={font} onChange={resize} />
                      <p>
                        {model.format === 3
                          ? "Image exports embed the current WebGL view as pixels."
                          : "Vector polygons use the selected color scale and raw cell samples."}{" "}
                        Data and code exports use the selected run. Derived fields are listed in the report.
                      </p>
                      {data&&<details><summary>Run fields · {data.fields.length}</summary>
                        {resultFields(inspected,data.fields).map((f,i)=><div key={i} data-help={f.group}>{f.name} · {f.unit}</div>)}
                      </details>}
                      {inspected.format===2 && !inspected.flow && !inspected.equations && !inspected.fieldSystem && !inspected.workbench &&
                        !inspected.physics.optical && !inspected.adaptiveMesh && !inspected.adaptiveStrips &&
                        !inspected.qualityPasses && !inspected.layerGrading && inspected.feedback===undefined &&
                        !inspected.transient && <button
                          data-help="Rebuild the steady planar geometry, apply boundary conditions and solve with NumPy and OptiFEM alone."
                          onClick={()=>download(nativePython(inspected), "native-optifem.py")}>Native OptiFEM Python</button>}
                      {["HTML report", "SVG", "PNG", "CSV", "Python", "Print / PDF", "VTK", "LaTeX", "Jupyter notebook"].map((item, i) => (
                        <button
                          key={item}
                          onClick={() => {
                            fail("");
                            if (width < 800 || width > 4096 || font < 12 || font > 36)
                              return fail("Use 800–4096 px and 12–36 px text.");
                            publish(
                              solved ?? model,
                              data!,
                              field,
                              ["html", "svg", "png", "csv", "py", "print", "vtk", "tex", "ipynb"][i],
                              font,
                              width,
                              scale,
                              layout,
                              transparent,
                              figureTitle,
                            ).catch((err) => fail(err.message));
                          }}
                        >
                          {item}{item==="Print / PDF" ? "" : " ↓"}
                        </button>
                      ))}
                    </>
                  ) : (
                    <p>Solve to export figures, data and reports.</p>
                  )}
                </>
              )}
              {error && <p role="alert">{error}</p>}
            </fieldset>
          </section>
        </InspectorSurface>
      )}
    </>
  );
}

function RunStatus({entry}:{entry:Props["history"][number]}){
  const status=useMemo(()=>auditRun(entry.data,checks(entry.project,entry.data),entry.project.format===2?entry.project.workbench:undefined).displayStatus,[entry]);
  return <small className="verification-state" data-status={status}>{verdict(status)}</small>;
}
