import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { checks } from "./checks";
import { StudioFooter, physicsKind } from "./modes";
import { numeric, type Result } from "./model";
import { activePhysics, type VolumeResult } from "./solid";
import { ActivityPanel, NumericalDiagnostics } from "./studies";
import { subscribeQueue, queueSnapshot, type Run } from "./studyRuns";
import type { Sample } from "./studyAlgorithms";
import type { Plan, Source } from "./studyPlan";

export function StudyActivity({
  tab,
  open,
  plan,
  model,
  data,
  rows,
  index,
  pick,
  run,
  total,
  stage,
  notice,
  error,
  warning,
  issue,
  designing,
  managing,
  history,
}: {
  tab: string;
  open: (tab: string) => void;
  plan: Plan;
  model: Source | null;
  data?: Result | VolumeResult;
  rows: Sample[];
  index: number;
  pick: (i: number) => void;
  run?: Run;
  total: number;
  stage: string;
  notice: string;
  error: string;
  warning: string;
  issue: string;
  designing: boolean;
  managing: boolean;
  history: () => void;
}) {
  const queue = useSyncExternalStore(subscribeQueue, queueSnapshot);
  const [logs, write] = useState<string[]>([]);
  const message = error || stage || notice || warning;
  useEffect(() => {
    if (!message) return;
    const entry = new Date().toLocaleTimeString() + "  " + message;
    write((previous) => [entry, ...previous].slice(0, 200));
  }, [message]);
  const source = model ?? plan.source;
  const kind =
    source.format === 2
      ? physicsKind(source)
      : source.format === 3
        ? source.equations
          ? "equations"
          : source.physics === "scattering" && source.irradiance !== undefined
            ? "coupled"
            : activePhysics(source)
        : "coupled";
  const findings = useMemo(
    () =>
      model && model.format !== "preset"
        ? checks(model, data ?? null).filter((f) => f.severity !== "Tip")
        : [],
    [model, data],
  );
  const problems = [issue, error, warning, ...findings.map((f) => f.message)].filter(Boolean);
  const checksEnabled = !!(plan.verify || plan.checks?.length);
  const { failed, unchecked } = useMemo(() => {
    const failed: number[] = [];
    let unchecked = 0;
    rows.forEach(({ metrics }, i) => {
      const mesh = plan.verify ? metrics["Mesh check"] : 1;
      const limits = plan.checks?.length ? metrics["Limits passed"] : 1;
      if (mesh === 0 || limits === 0) failed.push(i);
      else if (mesh !== 1 || limits !== 1) unchecked++;
    });
    return { failed, unchecked };
  }, [rows, plan.verify, plan.checks]);
  const numericalFailures = useMemo(()=>rows.filter(r=>r.metrics["Numerical checks"]===0).length,[rows]);
  const distribution = useMemo(() => {
    if (plan.method !== "Monte Carlo" || rows.length < 2) return;
    let mean = 0, m2 = 0;
    for (const [i, row] of rows.entries()) {
      const value = row.metrics[plan.metric];
      if (!Number.isFinite(value)) return;
      const delta = value - mean;
      mean += delta / (i + 1);
      m2 += delta * (value - mean);
    }
    const sd = Math.sqrt(m2 / (rows.length - 1));
    return Number.isFinite(sd) ? { mean, sd } : undefined;
  }, [plan.method, plan.metric, rows]);
  const attention = !!(problems.length || failed.length || unchecked || numericalFailures);
  const status = stage
    ? stage.split(" · ")[0]
    : problems.length || numericalFailures
      ? "Check study"
      : failed.length
        ? "Failed checks"
        : unchecked
          ? "Unchecked"
          : (run?.state ?? (rows.length ? "Solved" : data ? "Mesh ready" : "Ready"));
  const metrics = rows[index]?.metrics;
  const evidence = rows[index]?.evidence;
  const quality = !data && evidence?.quality;
  const idle =
    stage ||
    (attention
      ? "Open Diagnostics to review study issues and verification results."
      : managing
        ? "Inspect a run, resume a checkpoint or open its dashboard."
        : designing
          ? "Explore charts or select a sample to inspect its measurements."
          : run && !rows.length
            ? "Open Runs for details or view the selected run on the dashboard."
            : rows.length
              ? "Select a sample to inspect its model and readings."
              : "Choose parameters and monitors, then solve one sample or run the study.");
  return (
    <StudioFooter
      mode={designing ? "Results" : "Study"}
      kind={kind}
      status={status}
      busy={!!stage}
      issue={attention}
      idle={idle}
      detail={
        stage ||
        (run
          ? run.plan.title + " · " + run.count + " of " + run.total + " samples"
          : plan.method + " · " + total + " planned samples")
      }
      activity={{
        tab,
        open,
        issue: attention,
        count: queue.length,
        running: queue.some((item) => item.run.state === "Running"),
        hints: {
          Queue: "Review active and waiting studies in this browser tab.",
          Console: "Review this study’s solver progress, errors and completion messages.",
          Diagnostics: "Inspect the selected model, mesh quality and checks across all samples.",
        },
      }}
    >
      {tab && (
        <ActivityPanel tab={tab} open={open} logs={logs} progress={stage || status}>
          {tab === "Queue" && (
            <>
              <div className="row">
                <button onClick={history} data-help="Restore saved readings or compare a completed study.">
                  Open Runs
                </button>
                <small>Start run adds a job to this tab. Jobs run in order.</small>
              </div>
              {run&&<section>
                <strong>{run.plan.title} · {run.state}</strong>
                <p>{run.count} / {run.total} · {run.plan.workers??1} requested workers · {run.reused??0} reused · {numeric(run.elapsed/1000,4)} s elapsed</p>
                {run.error&&<p role="alert">{run.error}</p>}
                {run.timing && <details>
                  <summary>Browser timings · {numeric(run.elapsed / 1000, 4)} s active</summary>
                  <p>Queue and startup {numeric(run.timing.queueMs, 4)} ms ·
                    Lookup {numeric(run.timing.lookupMs, 4)} ms ·
                    Solve round trips {numeric(run.timing.requestMs, 4)} ms ·
                    Checkpoint writes {numeric(run.timing.checkpointMs, 4)} ms</p>
                  <small>Round trips include solver and delivery. Parallel samples overlap. Saved totals exclude the final write.</small>
                </details>}
                {run.performance && <details>
                  <summary>Performance · {run.performance.profiled} profiled samples</summary>
                  <p>Solver {numeric(run.performance.executionMs, 5)} ms ·
                    Reduction {numeric(run.performance.reductionMs, 4)} ms ·
                    Packing {numeric(run.performance.packingMs, 4)} ms ·
                    Decoding {numeric(run.performance.decodeMs, 4)} ms</p>
                  <p>{numeric(run.performance.bytes / 1048576, 4)} MiB received ·
                    Shared meshes {run.performance.sharedMeshes} ·
                    Solver reuse {run.performance.reusedSystems}</p>
                  <small>Totals for new sample solves. Parallel work can overlap. Excludes refinement and replay.</small>
                </details>}
                {!!rows.length&&<details><summary>Recent sample timings</summary>
                  {rows.slice(-50).map(({evidence},j)=>{
                    const i=Math.max(0,rows.length-50)+j;
                    return <button key={i} disabled={!!stage} onClick={()=>pick(i)}>#{i+1} · {evidence?
                      numeric(evidence.profile.executionMs,4)+" ms"+(evidence.profile.workerPeak?" · "+numeric(evidence.profile.workerPeak/1048576,4)+" MiB peak":""):"No profile"}</button>
                  })}
                  <small>Original solve times and worker lifetime peaks, including cached profiles.</small>
                </details>}
              </section>}
              {!queue.length && <p>No studies queued in this tab.</p>}
              {queue.map(({ run: job, controller }) => (
                <div key={job.id} className="row">
                  <strong>{job.plan.title}</strong>
                  <span>
                    {job.state} · {job.count} / {job.total}
                  </span>
                  <button
                    disabled={controller.signal.aborted}
                    onClick={() => controller.abort()}
                    data-help="Stop this job and retain completed samples in Runs."
                  >
                    Pause
                  </button>
                </div>
              ))}
            </>
          )}
          {tab === "Diagnostics" && (
            <>
              {[...new Set(problems)].map((text) => (
                <section className="diagnostic-issue" key={text}>
                  {text}
                </section>
              ))}
              {numericalFailures>0 && <section className="diagnostic-issue">
                Review numerical limits for {numericalFailures} samples. Design limits are checked separately.
              </section>}
              {distribution && <section>
                <strong>Sample spread · {plan.metric}</strong>
                <p>{rows.length} readings · Mean {numeric(distribution.mean, 6)} ·
                  Sample SD {numeric(distribution.sd, 5)}</p>
                {plan.strategy !== "Sobol" && plan.strategy !== "Latin hypercube" &&
                  <p>Standard error of the mean {numeric(distribution.sd / Math.sqrt(rows.length), 5)} assuming independent draws.</p>}
                <small>Describes the sampled inputs. Mesh and model errors are separate.</small>
              </section>}
              {checksEnabled && (
                <section className={failed.length || unchecked ? "diagnostic-issue" : ""}>
                  <strong>Verification</strong>
                  <p>
                    {rows.length - failed.length - unchecked} passed · {failed.length} failed · {unchecked}{" "}
                    unchecked
                  </p>
                  {failed.length > 0 && (
                    <button
                      disabled={!!stage}
                      onClick={() => pick(failed.find((i) => i > index) ?? failed[0])}
                    >
                      Inspect next failed sample
                    </button>
                  )}
                </section>
              )}
              {metrics && (
                <section>
                  <strong>Sample {index + 1}</strong>
                  {Object.entries(metrics)
                    .filter(([name]) =>
                      /residual|imbalance|mesh change|energy mismatch|elements|memory/i.test(name),
                    )
                    .map(([name, value]) => (
                      <p key={name}>
                        {name} · {numeric(value, 6)}
                      </p>
                    ))}
                  {evidence && <>
                    <p>Numerical checks · {evidence.verification.passed ? "Passed" :
                      Object.keys(evidence.verification.checks).length ? "Review" : "Unavailable"}</p>
                    <p>{evidence.profile.mode} · {evidence.profile.bytes.toLocaleString()} bytes · {numeric(evidence.profile.executionMs,4)} ms execution
                      {evidence.profile.shared && " · geometry reused"}</p>
                    {Object.entries(evidence.verification.checks).filter(([,v])=>v.status!=="pass").map(([key,v])=>
                      <p key={key}>{key} · {v.status} · limit {v.limit}</p>)}
                  </>}
                  {plan.verify && (
                    <p>
                      Mesh check ·{" "}
                      {metrics["Mesh check"] === 1
                        ? "Passed"
                        : metrics["Mesh check"] === 0
                          ? "Failed"
                          : "Unchecked"}{" "}
                      · tolerance {plan.verify.tolerance}%
                    </p>
                  )}
                  {!!plan.checks?.length && (
                    <p>
                      Measurement limits ·{" "}
                      {metrics["Limits passed"] === 1
                        ? "Passed"
                        : metrics["Limits passed"] === 0
                          ? "Failed"
                          : "Unchecked"}
                    </p>
                  )}
                </section>
              )}
              {quality && <div className="diagnose"><section>
                {source.format===2?"Triangle":"Tetrahedron"} quality · minimum {numeric(quality.minimum,4)}
                <div className="bins">{quality.histogram.map((n,i)=>
                  <span key={i} style={{height:Math.max(1,n/Math.max(1,...quality.histogram)*100)+"%"}} title={n+" cells"}/>)}</div>
              </section></div>}
              {data ? (
                <NumericalDiagnostics data={data} />
              ) : (
                source.format !== "preset" && (
                  <p>
                    {rows.length
                      ? "Solve the selected sample for the full mesh and solver details."
                      : "Build a mesh or solve a sample for numerical checks."}
                  </p>
                )
              )}
            </>
          )}
        </ActivityPanel>
      )}
    </StudioFooter>
  );
}
