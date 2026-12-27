import { modeLabel } from "./modeLabel";
import type { Volume, VolumeResult } from "./solid";
import { useRunList, useSolverJob } from "./useSimulation";
import { useRef, useState } from "react";
import { Project, Result, download, numeric, adaptiveQuantity } from "./model";
import type { Finding } from "./checks";
import { Reference } from "./analysis";
import { planarSolver, type Diagnostic } from "./solver";
import { X, Play, Square, ChevronDown, Terminal, ListOrdered, Activity } from "lucide-react";

export function pythonScript(p: Project) {
  const literal = JSON.stringify(p, null, 4).replaceAll("'", "\\u0027");
  download(
    `"""Reproduce the resolved Studio cross section at its saved operating point."""
import csv
import json
from pathlib import Path
from optifem_studio.builder import calculate

# Position and size in µm, vacuum wavelength in nm, Pockels r11 in pm/V.
project = json.loads(r'''${literal}''')
result = calculate(project=project, solve=True)
for label, value in result["metrics"]:
    print(label, value)

output = Path("optifem-fields.csv")
with output.open("w", newline="", encoding="utf-8") as stream:
    writer = csv.writer(stream)
    writer.writerow(["x_um", "y_um", *[field["name"] + " (" + field["unit"] + ")" for field in result["fields"]]])
    for index, cell in enumerate(result["cells"]):
        center = [sum(result["points"][node][axis] for node in cell) / 3 for axis in (0, 1)]
        writer.writerow([*center, *[field["values"][index] for field in result["fields"]]])
print(output.resolve())
`,
    p.name + ".py",
  );
}
export function useStudies(session?: import("./archive").SectionState) {
  const list = useRunList<Reference>(session?.runs ?? [], session?.reference?.run);
  const {runs} = list;
  const seq = useRef(Math.max(0, ...runs.map((r) => r.run)));
  const activity = useActivityQueue(session, async (project:Project, signal, report) => {
    const quantity=project.adaptiveMesh && adaptiveQuantity(project);
    if(quantity)return planarSolver.refine(project,quantity,project.adaptiveTarget??1,signal,report);
    return {model:project,data:await planarSolver.run(project,"solve",signal,report)};
  }, (_,entry,append)=>record(entry.model,entry.data,append));
  const {log} = activity;
  function record(project: Project, data: Result, append = false) {
    const entry = { project, data, run: ++seq.current };
    list.publish([entry], append);
    log("Run " + entry.run + " · " + project.name + " · " + data.seconds.toFixed(3) + " s");
    return entry.run;
  }
  return {...list, ...activity, record};
}

export function useActivityQueue<Model extends Project | Volume, Output>(
  session: {jobs?: Model[]; logs?: string[]} | undefined,
  solve: (model:Model, signal:AbortSignal, report:(text:string)=>void)=>Promise<Output>,
  record: (model:Model, output:Output, append:boolean)=>void,
) {
  const [jobs,queue]=useState<Model[]>(session?.jobs ?? []);
  const [stage,status]=useState("");
  const [logs,write]=useState<string[]>(session?.logs ?? []);
  const [queueError,reportError]=useState("");
  const working=useSolverJob();
  function log(message:string){
    write(previous=>[new Date().toLocaleTimeString()+"  "+message,...previous].slice(0,200));
  }
  function restore(saved?:{jobs?:Model[];logs?:string[]}){
    working.cancel();
    status("");
    queue(saved?.jobs??[]);
    write(saved?.logs??[]);
    reportError("");
  }
  async function start(){
    if(working.current||!jobs.length)return;
    const controller=working.start();
    let completed=0;
    reportError("");
    try {
      for(const [index,model] of jobs.entries()){
        if(controller.signal.aborted)break;
        const report=(message:string)=>{
          if(controller.signal.aborted)return;
          status((index+1)+" / "+jobs.length+" · "+message);
          log(model.name+" · "+message);
        };
        report("Starting");
        try{
          const data=await solve(model,controller.signal,report);
          if(controller.signal.aborted)break;
          record(model,data,completed++>0);
        }catch(error){
          if(controller.signal.aborted)break;
          const message=model.name+" · "+(error as Error).message;
          log(message);
          reportError(message);
        }
        queue(items=>items.slice(1));
      }
    }finally{
      if(working.finish(controller)){
        if(controller.signal.aborted)log("Queue stopped · Unfinished snapshots kept");
        status("");
      }
    }
  }
  return {jobs,queue,stage,start,stop:()=>working.current?.abort(),logs,log,restore,queueError,clearQueueError:()=>reportError("")};
}
const panels = [
  {name: "Console", icon: Terminal, help: "Follow solver progress and review previous runs."},
  {name: "Queue", icon: ListOrdered, help: "Line up model snapshots to solve in sequence."},
  {name: "Diagnostics", icon: Activity, help: "Inspect model issues, mesh quality and solver accuracy."},
];

export function ActivityTabs({tab, open, count, running, issue, hints}: {
  hints?: Record<string, string>;
  tab: string; open: (name: string) => void; count: number; running: boolean; issue: boolean;
}) {
  return (
    <div className="activity-tabs" role="group" aria-label="Solver activity">
      {panels.map(({name, icon: Icon, help}) => (
        <button key={name} aria-expanded={tab === name} data-help={tab === name ? "Minimize this panel and keep the current view." : hints?.[name] ?? help}
          onClick={() => open(tab === name ? "" : name)}>
          <Icon aria-hidden="true" size={15}/>{name}
          {name === "Queue" && (count > 0 || running) && <b>{running ? "Running" : count}</b>}
          {name === "Diagnostics" && issue && <span className="issue-dot" aria-label="Model issues"/>}
        </button>
      ))}
    </div>
  );
}

export function ActivityPanel({tab, open, logs, progress, children}: {
  tab: string;
  open: (tab: string) => void;
  logs: string[];
  progress: string;
  children: React.ReactNode;
}) {
  const [height, size] = useState(Number(localStorage.getItem("console-height")) || 242);
  return (
    <div className="console">
      <div className="grab"
        onPointerDown={(event) => {
          const handle = event.currentTarget;
          handle.setPointerCapture(event.pointerId);
          handle.dataset.bottom = String(handle.parentElement!.getBoundingClientRect().bottom);
        }}
        onPointerMove={(event) => {
          const handle = event.currentTarget;
          if (!handle.hasPointerCapture(event.pointerId)) return;
          const next = Math.max(140, Math.min(innerHeight * 0.48, Number(handle.dataset.bottom) - event.clientY - 36));
          size(next);
          localStorage.setItem("console-height", String(next));
        }}
      />
      <div className="row">
        <strong>{tab}</strong>
        <small>{progress}</small>
        <button aria-label={"Minimize " + tab} onClick={() => open("")}><ChevronDown size={16}/></button>
      </div>
      <div key={tab} role="region" aria-label={tab} className="report" style={{ height }}>
        {tab === "Console" && (logs.length ? (
          <ol className="solver-events">
            {logs.map((entry, index) => {
              const split = entry.indexOf("  ");
              return <li key={logs.length - index}>
                <span>{entry.slice(split < 0 ? 0 : split + 2)}</span>
                {split > 0 && <time>{entry.slice(0, split)}</time>}
              </li>;
            })}
          </ol>
        ) : <p>{progress || "Ready"}</p>)}
        {children}
      </div>
    </div>
  );
}

export function NumericalDiagnostics({data, inspect}: {data: Result | VolumeResult; inspect?: () => void}) {
  const volume = data && "volumes" in data ? data : null;
  const residuals = "volumes" in data ? data.linearSolve?.residualHistory ?? [] : data?.diagnostics?.residuals ?? [];
  const bins:number[]=volume?.quality.histogram??Array(10).fill(0);
  if(!("volumes" in data))for (const q of data.quality) bins[Math.min(9, Math.floor(q * 10))]++;
  const logValues = residuals.map((v) => Math.log10(Math.max(v, 1e-16)));
  const lo = logValues.reduce((a,b)=>Math.min(a,b),Infinity),
    hi = logValues.reduce((a,b)=>Math.max(a,b),-Infinity);
  return (
            <div className="diagnose">
              {"volumes" in data ? <>
                <section>
                  {data.cells.length.toLocaleString("en-US")} tetrahedra · {data.points.length.toLocaleString("en-US")} nodes
                  {data.linearSolve && <p>{data.linearSolve.method} · {data.linearSolve.iterations} iterations</p>}
                  {data.peakBytes!==undefined && <p>{(data.peakBytes/1048576).toFixed(1)} MiB peak worker RSS</p>}
                  {data.heatImbalance!==undefined && <p>Heat imbalance · {numeric(data.heatImbalance,4)}%</p>}
                  {data.chargeImbalance!==undefined && <p>Charge imbalance · {numeric(data.chargeImbalance,4)}%</p>}
                  {data.currentImbalance!==undefined && <p>Current imbalance · {numeric(data.currentImbalance,4)}%</p>}
                  {data.metrics.filter(([name])=>/residual/i.test(name)).map(([name,value])=><p key={name}>{name} · {numeric(value,4)}</p>)}
                </section>
              </> : <>
              <section>
                {data.volumeCounts
                  ? data.volumeCounts.tetrahedra + " tetrahedra · " + data.volumeCounts.nodes + " nodes"
                  : data.cells.length + " triangles · " + data.points.length + " nodes"}
                <p>
                  {data.diagnostics?.unknowns !== undefined && data.diagnostics.unknowns + " optical unknowns · "}{data.seconds.toFixed(3)} s
                </p>
                <p>
                  {data.peakBytes
                    ? (data.peakBytes / 1048576).toFixed(1) + " MiB peak worker RSS"
                    : "Peak worker RSS unavailable"}
                </p>
                {data.quality.reduce((a,b)=>Math.min(a,b), Infinity) < 0.05 && (
                  <p className="warn">Thin triangles · Check narrow gaps or refine the mesh.</p>
                )}
              </section>
              </>}
              <section>
                {"volumes" in data
                  ? "Tetrahedron quality · minimum "+numeric(data.quality.minimum,4)+" · median "+numeric(data.quality.median,4)
                  : "Triangle quality · minimum "+numeric(data.quality.reduce((a,b)=>Math.min(a,b),Infinity),4)}
                <div className="bins">
                  {bins.map((count,i) => (
                    <span key={i} style={{height:Math.max(1,count/Math.max(1,...bins)*100)+"%"}}
                      title={i/bins.length+"–"+(i+1)/bins.length+" · "+count+" cells"}/>
                  ))}
                </div>
                <div className="spread">0 <span>1</span></div>
                {volume && inspect && <button onClick={inspect}>Inspect mesh quality</button>}
              </section>
              {residuals.length > 0 && (
                <section>
                  {volume?"Solver residual":"Maximum relative residual"} · log₁₀
                  <svg viewBox="0 0 280 84">
                    <polyline
                      stroke="var(--blue)"
                      fill="none"
                      strokeWidth="2"
                      points={logValues
                        .map((v, i) =>
                          [
                            3 + (274 * i) / Math.max(1, residuals.length - 1),
                            5 + (74 * (hi - v)) / (hi - lo || 1),
                          ].join(","),
                        )
                        .join(" ")}
                    />
                  </svg>
                  {residuals.length === 1 ? "Final only" : residuals.length + " iterations"} ·{" "}
                  {numeric(residuals.at(-1)!)}
                </section>
              )}
            </div>
  );
}

export function Dock<Model extends Project | Volume>({
  issues,
  failure,
  review,
  tab,
  open,
  studies,
  p,
  data,
  undo = [],
  rewind,
  progress,
}: {
  issues: Finding[];
  failure?: Diagnostic;
  review: (issue: Finding, field?: string) => void;
  tab: string;
  open: (s: string) => void;
  studies: ReturnType<typeof useActivityQueue<Model, unknown>>;
  p: Model;
  data: Result | VolumeResult | null;
  undo?: Project[];
  rewind?: (i: number) => void;
  progress: string;
}) {
  const { queue, jobs, stage, start, stop, logs } = studies;
  const target = failure?.parameter && ({
    duration: {mode:"Study", field:"Duration"},
    resolution: {mode:"Mesh", field:"Resolution"},
    model: {mode:"Physics", field:"Flow model"},
  } as const)[failure.parameter];
  return (
    <ActivityPanel tab={tab} open={open} logs={logs} progress={stage || progress}>
        {tab === "Queue" && (
          <>
            <div className="row">
              <button onClick={() => queue((v) => [...v, structuredClone(p)])}>+ Add current model</button>
              {stage ? (
                <button onClick={stop}>
                  <Square />
                  Stop queue
                </button>
              ) : (
                <button className="primary" disabled={!jobs.length||!!progress} onClick={start}>
                  <Play />
                  Start queue
                </button>
              )}
              <small>Snapshots run in sequence. Results appear in Runs.</small>
            </div>
            {jobs.map((j, i) => (
              <div className="row" key={i}>
                {i + 1} · {j.name} · {j.format===3 ? j.physics+" · "+j.grid.join(" × ") : j.study.wavelength+" nm · Resolution "+j.study.res}
                <button aria-label={"Remove " + j.name} disabled={!!stage} onClick={() => queue((v) => v.filter((_, k) => k !== i))}>
                  <X />
                </button>
              </div>
            ))}
          </>
        )}
        {tab === "Diagnostics" && studies.queueError && <section className="diagnostic-issue" role="alert">
          <strong>Queued solve failed</strong><p>{studies.queueError}</p>
          <button onClick={studies.clearQueueError}>Dismiss</button>
        </section>}
        {tab === "Diagnostics" && failure && (
          <section className="diagnostic-issue" role="alert">
            <strong>{failure.title}</strong>
            <p>{failure.advice || failure.detail}</p>
            {target && <button data-help="Focus this setting without changing its value."
              onClick={() => review({mode:target.mode, message:failure.detail, severity:"Error"},target.field)}>
              {modeLabel(target.mode)} → {target.field}
            </button>}
            {failure.advice && <details>
              <summary>Numerical details</summary>
              <p>{failure.detail}</p>
            </details>}
          </section>
        )}
        {tab === "Diagnostics" && issues.filter(item => item.message !== failure?.detail).map((item, index) => (
          <section key={index} className="diagnostic-issue">
            <strong>{item.severity}</strong>
            <p>{item.message}</p>
            <button onClick={() => review(item)}>Review {modeLabel(item.mode)}</button>
          </section>
        ))}
        {tab === "Diagnostics" &&
          (data ? (
            <NumericalDiagnostics data={data} inspect={()=>review({mode:"Mesh",message:"Inspect mesh quality",severity:"Tip"})}/>
          ) : (
            !failure && !studies.queueError && !issues.length && <p>No model issues found. Build a mesh or solve for numerical checks.</p>
          ))}
        {tab === "Undo history" &&
          (!undo.length ? (
            <p>No edits yet.</p>
          ) : (
            undo
              .map((d, i) => (
                <button key={i} onClick={() => rewind?.(i)}>
                  {i + 1} · {d.name} · {d.items.length} regions · {d.study.wavelength} nm · Restore
                </button>
              ))
              .reverse()
          ))}
    </ActivityPanel>
  );
}
