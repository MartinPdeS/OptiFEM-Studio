import {physicsPlan} from "./physicsPlan";
import { SolverHistory } from "./SolverHistory";
import { StatusIndicator } from "./StudioControls";
import { solveTiming } from "./solver";
import { download, numeric, type Project, type Result } from "./model";
import type { Volume, VolumeResult } from "./solid";
import type { Finding } from "./checks";

type Props = {
  model: Project | Volume;
  preview?: Result | VolumeResult | null;
  findings: Finding[];
  metric?: string;
  target?: number;
  change: (target?:number) => void;
  busy: boolean;
  failure?: string;
  stage?: string;
};

export function StudyOverview({model,preview,findings,metric,target,change,busy,failure,stage}: Props) {
  const volume = preview && "volumes" in preview ? preview : undefined;
  const section = preview && !("volumes" in preview) ? preview : undefined;
  const plan = volume?.resources;
  const memory = plan?.peakMiB ?? volume?.planningMiB ?? section?.opticalBudget?.estimatedMiB ?? section?.scalarBudget?.estimatedMiB;
  const unknowns = plan?.unknowns ?? section?.diagnostics?.unknowns ?? section?.scalarBudget?.unknowns;
  const budget = plan?.budgetMiB ?? volume?.budgetMiB ?? section?.opticalBudget?.limitMiB ?? section?.scalarBudget?.limitMiB;
  const fraction = budget && memory!=null ? memory/budget : undefined;
  const method = volume?.linearSolve?.method ?? volume?.solverPlan ?? plan?.method;
  const attempts = volume?.failedNewtonHistory ?? volume?.newtonHistory;
  const residuals = volume?.linearSolve?.residualHistory ?? section?.diagnostics?.residuals;
  const warnings = volume?.linearSolve?.warnings ?? [];
  const diagnostics = preview?.metrics?.filter(([key])=>/residual|imbalance|iteration|defect|mismatch/i.test(key)) ?? [];
  const count = volume?.quality.total ?? section?.cells.length;
  const timing = count ? solveTiming(model,count) : undefined;
  const seconds = timing?.seconds ?? plan?.seconds ?? section?.opticalBudget?.seconds;
  const issue = findings.find(f=>f.severity==="Error") ?? findings.find(f=>f.severity==="Warning");
  const message = failure || plan?.warning || issue?.message || warnings[0];
  const calculations=physicsPlan(model);
  const solved = !!preview?.fields?.length;
  const status = busy ? stage || "Computing…" : failure ? "Stopped" : message ? "Review" : solved ? "Results available" : count ? "Ready" : "Awaiting mesh";
  return <section className="study-overview" aria-label="Study overview">
    <header className="solver-heading"><strong>Solver plan</strong><span role="status">{status}</span></header>
    {calculations.equations.length>0&&<details className="solve-sequence" open={!!model.analysis}>
      <summary>What will run</summary>
      <ol>{calculations.equations.map(({field,formula},i)=><li data-help={formula} key={i}>{field}</li>)}</ol>
      {calculations.measurements.length>0&&<details>
        <summary>Expected measurements · {calculations.measurements.length}</summary>
        {calculations.measurements.map(({label,source})=><div key={label}>{label}{source&&<small> · {source}</small>}</div>)}
      </details>}
    </details>}
    {method && <div className="metric">{volume?.linearSolve ? "Method used" : "Planned method"}<b>{method}</b></div>}
    {!!metric && <div className="accuracy-plan">
      <strong>Refinement</strong>
      <div role="group" aria-label="Study accuracy">
        {([["Fixed",undefined],["Preview",5],["Standard",1],["High",0.1]] as const).map(([label,value])=>
          <button type="button" key={label} disabled={busy} aria-pressed={target===value}
            data-help={value ? "Compare "+metric+" across successive meshes. Target "+value+"% change." : "Solve once on the current mesh."}
            onClick={()=>{if(value!==target)change(value)}}>{label}</button>)}
      </div>
      <small>{target ? metric+" · "+target+"% change target" : "Use the current mesh"}</small>
    </div>}
    {count!=null && <div className="metric">Mesh<b>{count.toLocaleString("en-US")}{volume?" tetrahedra":" triangles"}</b></div>}
    {unknowns!=null && <div className="metric">Unknowns<b>{unknowns.toLocaleString("en-US")}</b></div>}
    {memory!=null && <div className="metric" data-help="Working memory estimate for the current mesh. Refinement can increase memory use.">Estimated RAM<b>{memory.toLocaleString("en-US")} MiB</b></div>}
    {fraction!=null && budget!=null && <div className="solver-budget" data-warning={fraction>=.85}>
      <progress aria-label="Estimated memory use" max={1} value={Math.min(1,fraction)}/>
      <small>{numeric(100*fraction,3)}% of {budget.toLocaleString("en-US")} MiB budget</small>
      {fraction>=.85 && <small>{fraction>1?"Over budget. Reduce mesh density.":"Little space for further refinement."}</small>}
    </div>}
    {volume?.peakBytes!=null && <div className="metric">Peak worker RAM<b>{numeric(volume.peakBytes/1048576,4)} MiB</b></div>}
    {seconds!=null && <div className="metric">{timing?.measured?"Last solve":"Estimated solve"}<b>{numeric(seconds,3)} s</b></div>}
    <div className="study-status" data-warning={!!message}>
      <StatusIndicator warning={!!message}>{message?"Check solver inputs":"Input checks passed"}</StatusIndicator>
    </div>
    {message && <small>{message}</small>}
    {warnings.filter(item=>item!==message).map((text,i)=><small key={i}>{text}</small>)}
    <SolverHistory attempts={attempts} residuals={residuals}/>
    {diagnostics.length>0 && <details className="solver-diagnostics">
      <summary>Numerical checks ({diagnostics.length})</summary>
      {diagnostics.map(([name,value],i)=><div className="metric" key={i}>{name}<b>{value}</b></div>)}
    </details>}
    {preview && <button className="overview-link" type="button" disabled={busy} onClick={()=>download(JSON.stringify({
      model, elements:count, unknowns, estimatedMiB:memory, budgetMiB:budget, peakBytes:volume?.peakBytes,
      method, timing:timing ?? {seconds,measured:false}, findings, failure, warnings, diagnostics,
      coupled:section?.coupled, residuals, newtonHistory:volume?.newtonHistory, failedNewtonHistory:volume?.failedNewtonHistory,
      refinement:target ? {metric,targetPercent:target} : undefined
    },null,2),model.name+"-solver.json")}>Export solver report</button>}
  </section>;
}
