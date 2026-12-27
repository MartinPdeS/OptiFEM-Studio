import { useMemo } from "react";
import { sequential } from "./studyAlgorithms";
import { studyLabels } from "./studyScale";
import type { Axis, Plan, Readings } from "./studyPlan";
import type { Result } from "./model";
import type { VolumeResult } from "./solid";
import "./studySampling.css";

export function StudySampling({
  plan,
  axes,
  points,
  metrics,
  data,
  previewMs,
}: {
  plan: Plan;
  axes: Axis[];
  points: Readings[];
  metrics?: Readings;
  data?: Result | VolumeResult;
  previewMs?: number;
}) {
  const distributions = useMemo(
    () =>
      plan.axes.map(({ key, low, high, spacing }) => {
        const values = points.map((p) => p[key]);
        const distinct = new Set(values).size;
        // Equal-width bins in physical coordinates reveal clustering, including log spacing.
        const grid = plan.method !== "Monte Carlo" && !(plan.method === "Optimize" && sequential(plan));
        const count =
          grid && spacing === "Linear" && distinct <= 32
            ? Math.max(2, distinct)
            : Math.min(32, Math.max(8, Math.ceil(Math.sqrt(distinct) * 2)));
        const bins = Array<number>(count).fill(0);
        for (const v of values) {
          const bin = Math.floor(((v - low) / (high - low)) * count);
          bins[Math.max(0, Math.min(count - 1, bin))]++;
        }
        return {
          bins,
          peak: Math.max(...bins),
          distinct,
          edges: studyLabels(
            Array.from({ length: count + 1 }, (_, i) =>
              i === count ? high : low + (high - low) * (i / count),
            ),
          ),
        };
      }),
    [plan, points],
  );
  if (!points.length) return null;
  const adaptive = sequential(plan);
  const total = adaptive ? plan.draws : points.length;
  const workers = adaptive ? 1 : (plan.workers ?? 1);
  const levels = plan.verify?.levels ?? 0;
  const maxSolves = total * (levels + 1);
  const optical = data && "opticalBudget" in data ? data.opticalBudget : undefined;
  const volume = data && "resources" in data ? data.resources : undefined;
  const memory =
    metrics?.["Peak process memory (MiB)"] ??
    metrics?.["Estimated memory (MiB)"] ??
    volume?.peakMiB ??
    optical?.estimatedMiB;
  const measured = previewMs !== undefined && previewMs > 0;
  const seconds = measured ? previewMs / 1000 : (volume?.seconds ?? optical?.seconds ?? 0);
  const duration = Math.ceil(total / workers) * seconds;
  const steps =
    plan.source.format === 2 && plan.source.workbench?.kind === "ports" ? plan.source.workbench.steps : 0;
  return (
    <div className="study-sampling" role="group" aria-label="Sampling preview">
      <strong>{adaptive ? "Initial distribution" : "Sample distribution"}</strong>
      <div className="sampling-histograms">
        {axes.map((axis, i) => {
          const { bins, peak, distinct, edges } = distributions[i];
          return (
            <div className="sampling-axis" key={axis.key}>
              <div>
                <span title={axis.label}>{axis.label}</span>
                <small>
                  {distinct} {distinct === 1 ? "value" : "values"}
                </small>
              </div>
              <svg
                role="img"
                aria-label={
                  axis.label +
                  " distribution, " +
                  points.length +
                  " samples, " +
                  distinct +
                  " distinct values"
                }
                viewBox={"0 0 " + 10 * bins.length + " 36"}
                preserveAspectRatio="none"
              >
                {bins.map((n, j) => {
                  const height = n ? Math.max(1, (n / peak) * 36) : 0;
                  return (
                    <g key={j}>
                      <title>
                        {edges[j]} – {edges[j + 1]} {axis.unit} · {n} {n === 1 ? "sample" : "samples"}
                      </title>
                      <rect x={j * 10} width="10" height="36" fill="transparent" />
                      <rect
                        x={j * 10 + 0.6}
                        y={36 - height}
                        width="8.8"
                        height={height}
                        rx="0.8"
                        fill="currentColor"
                      />
                    </g>
                  );
                })}
              </svg>
              <div className="sampling-bounds">
                <small title={edges[0]}>{edges[0]}</small>
                <small>{axis.unit}</small>
                <small title={edges.at(-1)}>{edges.at(-1)}</small>
              </div>
            </div>
          );
        })}
      </div>
      {adaptive && (
        <small>
          {points.length} initial samples · {total - points.length} chosen during the run
        </small>
      )}
      <strong>Estimated work</strong>
      <div className="sampling-cost">
        <div>
          <small>Samples</small>
          <b>{total}</b>
        </div>
        <div>
          <small>{levels || plan.reuse ? "Max solves" : "Solves"}</small>
          <b>{maxSolves}</b>
        </div>
        <div>
          <small>Workers</small>
          <b>{workers}</b>
        </div>
        {duration > 0 && (
          <div>
            <small>{!measured && levels ? "Base time" : "Run time"}</small>
            <b>
              ≈{" "}
              {duration < 60
                ? Math.ceil(duration) + " s"
                : duration < 3600
                  ? +(duration / 60).toFixed(1) + " min"
                  : +(duration / 3600).toFixed(1) + " h"}
            </b>
          </div>
        )}
        {memory !== undefined && memory > 0 && (
          <div>
            <small>Worker RAM</small>
            <b>≈ {memory >= 1024 ? +(memory / 1024).toFixed(1) + " GiB" : Math.ceil(memory) + " MiB"}</b>
          </div>
        )}
      </div>
      {levels > 0 && (
        <small>
          Up to {levels} extra {levels === 1 ? "solve" : "solves"} per sample for mesh checks.
        </small>
      )}
      {steps > 0 && <small>Each solve includes {steps} adjoint design steps.</small>}
      <small>
        {measured
          ? "Based on one timed sample."
          : seconds > 0
            ? "Based on the current mesh estimate, excluding refinement."
            : "Solve one sample to estimate run time."}
        {seconds > 0 && workers > 1 && " Assumes both workers run concurrently."}
        {seconds > 0 && " Mesh changes and reuse can affect timing."}
      </small>
    </div>
  );
}
