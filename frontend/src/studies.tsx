import { useEffect, useRef, useState } from "react";
import { Project, Result, download, numeric } from "./model";
import type { Finding } from "./checks";
import { Reference } from "./analysis";
import { run, type Diagnostic } from "./solver";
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
export function useRunList<T extends Reference | {id: number}>(initial: T[], pinned = 0) {
  const [{runs, keptId}, update] = useState({runs: initial, keptId: pinned});
  const id = (entry: T) => "run" in entry ? entry.run : entry.id;
  return {
    runs, keptId,
    set: (change: (previous: T[]) => T[]) => update(state => ({...state, runs: change(state.runs)})),
    reset: (runs: T[], keptId = 0) => update({runs, keptId}),
    // Keep only the explicit reference when replacing a solve or starting a new batch.
    publish: (entries: T[], append = false) => update(state => ({
      ...state, runs: [...entries, ...state.runs.filter(entry => append || id(entry) === state.keptId)],
    })),
    pin: (keptId: number, current: number) => update(state => ({
      keptId, runs: state.runs.filter(entry => id(entry) !== state.keptId || id(entry) === current || id(entry) === keptId),
    })),
  };
}

export function useStudies(session?: import("./archive").SectionState) {
  const list = useRunList<Reference>(session?.runs ?? [], session?.reference?.run);
  const {runs} = list;
  const [jobs, queue] = useState<Project[]>(session?.jobs ?? []),
    [stage, status] = useState(""),
    [logs, write] = useState<string[]>(session?.logs ?? []);
  const seq = useRef(Math.max(0, ...runs.map((r) => r.run))),
    working = useRef<AbortController | null>(null);
  function log(msg: string) {
    write((prev) => [new Date().toLocaleTimeString() + "  " + msg, ...prev].slice(0, 200));
  }
  function record(project: Project, data: Result, append = false) {
    const entry = { project, data, run: ++seq.current };
    list.publish([entry], append);
    log("Run " + entry.run + " · " + project.name + " · " + data.seconds.toFixed(3) + " s");
    return entry.run;
  }
  useEffect(
    () => () => {
      working.current?.abort();
      working.current = null;
    },
    [],
  );
  async function start() {
    if (working.current) return;
    const batch = jobs.slice();
    const controller = new AbortController();
    working.current = controller;
    let completed = 0;
    for (const [i, p] of batch.entries()) {
      if (controller.signal.aborted) break;
      queue((items) => items.slice(1));
      const report = (s: string) => {
        status(i + 1 + " / " + batch.length + " · " + s);
        log(p.name + " · " + s);
      };
      report("Starting");
      try {
        const data = await run(p, "solve", controller.signal, report);
        if (!controller.signal.aborted) record(p, data, completed++ > 0);
      } catch (e) {
        log((e as Error).message);
      }
    }
    working.current = null;
    status("");
  }
  return { ...list, record, jobs, queue, stage, start, stop: () => working.current?.abort(), log, logs };
}
const panels = [
  {name: "Console", icon: Terminal, help: "Follow solver progress and review previous runs."},
  {name: "Queue", icon: ListOrdered, help: "Line up model snapshots to solve in sequence."},
  {name: "Diagnostics", icon: Activity, help: "Inspect model issues, mesh quality and solver accuracy."},
];

export function ActivityTabs({tab, open, count, running, issue}: {
  tab: string; open: (name: string) => void; count: number; running: boolean; issue: boolean;
}) {
  return (
    <div className="activity-tabs" role="group" aria-label="Solver activity">
      {panels.map(({name, icon: Icon, help}) => (
        <button key={name} aria-expanded={tab === name} data-help={tab === name ? "Minimize this panel and keep the current view." : help}
          onClick={() => open(tab === name ? "" : name)}>
          <Icon aria-hidden="true" size={15}/>{name}
          {name === "Queue" && (count > 0 || running) && <b>{running ? "Running" : count}</b>}
          {name === "Diagnostics" && issue && <span className="issue-dot" aria-label="Model issues"/>}
        </button>
      ))}
    </div>
  );
}

export function Dock({
  issues,
  failure,
  review,
  tab,
  open,
  studies,
  p,
  data,
  undo,
  rewind,
  progress,
}: {
  issues: Finding[];
  failure?: Diagnostic;
  review: (issue: Finding, field?: string) => void;
  tab: string;
  open: (s: string) => void;
  studies: ReturnType<typeof useStudies>;
  p: Project;
  data: Result | null;
  undo: Project[];
  rewind: (i: number) => void;
  progress: string;
}) {
  const { queue, jobs, stage, start, stop, logs } = studies;
  const [height, size] = useState(Number(localStorage.getItem("console-height")) || 242);
  const target = failure?.parameter && ({
    duration: {mode:"Study", field:"Duration"},
    resolution: {mode:"Mesh", field:"Resolution"},
    model: {mode:"Physics", field:"Flow model"},
  } as const)[failure.parameter];
  const residuals = data?.diagnostics?.residuals ?? [];
  const bins = Array(10).fill(0);
  for (const q of data?.quality ?? []) bins[Math.min(9, Math.floor(q * 10))]++;
  const logValues = residuals.map((v) => Math.log10(Math.max(v, 1e-16)));
  const lo = Math.min(...logValues),
    hi = Math.max(...logValues);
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
        <small>{stage || progress}</small>
        <button aria-label={"Minimize " + tab} onClick={() => open("")}><ChevronDown size={16}/></button>
      </div>
      <div key={tab} role="region" aria-label={tab} className="report" style={{ height }}>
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
                <button className="primary" disabled={!jobs.length} onClick={start}>
                  <Play />
                  Start queue
                </button>
              )}
              <small>Snapshots run in sequence. Results appear in Runs.</small>
            </div>
            {jobs.map((j, i) => (
              <div className="row" key={i}>
                {i + 1} · {j.name} · {j.study.wavelength} nm · Resolution {j.study.res}
                <button aria-label={"Remove " + j.name} disabled={!!stage} onClick={() => queue((v) => v.filter((_, k) => k !== i))}>
                  <X />
                </button>
              </div>
            ))}
          </>
        )}
        {tab === "Diagnostics" && failure && (
          <section className="diagnostic-issue" role="alert">
            <strong>{failure.title}</strong>
            <p>{failure.advice || failure.detail}</p>
            {target && <button data-help="Focus this setting without changing its value."
              onClick={() => review({mode:target.mode, message:failure.detail, severity:"Error"},target.field)}>
              {target.mode} → {target.field}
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
            <button onClick={() => review(item)}>Review {item.mode}</button>
          </section>
        ))}
        {tab === "Diagnostics" &&
          (data ? (
            <div className="diagnose">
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
              <section>
                Triangle quality · minimum {numeric(data.quality.reduce((a,b)=>Math.min(a,b), Infinity), 4)}
                <div className="bins">
                  {bins.map((n, i) => (
                    <span
                      key={i}
                      style={{ height: Math.max(1, (n / Math.max(...bins)) * 68) }}
                      title={i / 10 + "–" + (i + 1) / 10 + " · " + n + " cells"}
                    />
                  ))}
                </div>
                <div className="spread">
                  0 <span>1</span>
                </div>
              </section>
              {residuals.length > 0 && (
                <section>
                  Maximum relative residual · log₁₀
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
          ) : (
            !failure && !issues.length && <p>No model issues found. Build a mesh or solve for numerical checks.</p>
          ))}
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
        {tab === "Undo history" &&
          (!undo.length ? (
            <p>No edits yet.</p>
          ) : (
            undo
              .map((d, i) => (
                <button key={i} onClick={() => rewind(i)}>
                  {i + 1} · {d.name} · {d.items.length} regions · {d.study.wavelength} nm · Restore
                </button>
              ))
              .reverse()
          ))}
      </div>
    </div>
  );
}
