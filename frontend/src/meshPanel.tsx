import { InspectorCard } from "./InspectorCard";
import { MeshSlot } from "./StudioInspector";
import studyLimits from "../../optifem_studio/limits.json";
import { meshPresets } from "../vendor/scientific-studio";
import { SegmentedControl } from "./StudioControls";
import { solveTiming } from "./solver";
import type { Project } from "./model";
import type { Volume } from "./solid";
import { useMemo, useState } from "react";
import { numeric, type Result } from "./model";
import type { VolumeResult } from "./solid";

const densities = [...meshPresets, {
  name: "Ultra Fine",
  path: "M30 0V30H0" + Array.from({length:9}, (_, i) => {
    const x = i * 30 / 9;
    return `M${x} 0v30M0 ${x}h30M${x} 0L30 ${30-x}M0 ${x}L${30-x} 30`;
  }).join(""),
}];

export function MeshPresets({
  active,
  apply,
  hints,
  blocked = [],
  adaptive,
  adaptiveUnavailable,
  setAdaptive,
}: {
  active: number;
  apply: (index: number) => void;
  hints: string[];
  blocked?: Partial<Record<number,string | undefined>>;
  adaptive?: boolean;
  adaptiveUnavailable?: string;
  setAdaptive?: (enabled:boolean) => void;
}) {
  const available = adaptive !== undefined && !!setAdaptive;
  const help = available
    ? "Start at the selected density. During Solve, refine until the target or mesh limit is reached."
    : adaptiveUnavailable ?? "This physics setup has no adaptive refinement target. Choose a fixed density.";
  return (
    <MeshSlot presets>
      <div className="mesh-section-title">Initial density{active < 0 && <small>Custom</small>}</div>
      <SegmentedControl label="Mesh density" className="mesh-presets" value={String(active)}
        onChange={key => apply(Number(key))}
        options={densities.map(({name,path}, i) => {
          const reason = blocked[i] ?? (i >= hints.length
            ? `${name} needs a prebuilt mesh. This example includes up to ${densities[hints.length - 1].name}.`
            : undefined);
          return {key:String(i), disabled:!!reason, help:reason ?? hints[i], text:<>
            <svg viewBox="-1 -1 32 32" width="19" height="19" aria-hidden="true">
              <path d={path} stroke="currentColor" fill="none"/>
            </svg>{name}</>};
        })}/>
      <button className="mesh-adaptive" type="button" aria-label="Adaptive refinement"
        aria-pressed={!!adaptive} aria-disabled={!available || undefined}
        data-help={help} aria-description={help}
        onClick={() => { if (available) setAdaptive(!adaptive); }}>
        Adaptive refinement <span aria-hidden="true"/>
      </button>
    </MeshSlot>
  );
}

export function MeshQuality({ model, result, refine, unavailable, busy, highlighted }: {
  model: Project | Volume;
  result: Result | VolumeResult;
  refine: () => void;
  unavailable?: string;
  busy?: boolean;
  highlighted?: number;
}) {
  const timing = solveTiming(model,result.cells.length);
  const quality = useMemo(() => {
    if ("volumes" in result) return result.quality;
    const values = [...result.quality].sort((a, b) => a - b);
    const histogram = Array<number>(10).fill(0);
    for (const value of values) histogram[Math.max(0, Math.min(9, Math.floor(value * 10)))]++;
    const percentile = (fraction: number) => {
      const rank = (values.length - 1) * fraction;
      const lo = Math.floor(rank);
      return values[lo] + (rank - lo) * (values[Math.ceil(rank)] - values[lo]);
    };
    return {
      histogram,
      minimum: values[0],
      median: percentile(0.5),
      p1: percentile(0.01),
      p5: percentile(0.05),
      mean: values.reduce((sum, value) => sum + value, 0) / values.length,
      aspect: undefined,
    };
  }, [result]);
  const peak = Math.max(1, ...quality.histogram);
  const poor = useMemo(() => ("volumes" in result ? result.ratios : result.quality)
    .reduce((n, ratio) => n + Number(ratio < studyLimits.poorQuality), 0), [result]);
  const passes = model.format === 2 ? model.qualityPasses ?? 0 : model.bisections?.length ?? 0;
  const [before, remember] = useState<{pass: number; minimum: number}>();

  const type = "volumes" in result ? "tetrahedra" : "triangles";
  return (
    <section className="mesh-block mesh-quality" tabIndex={-1} aria-label="Mesh quality">
      {timing && <div className="metric timing-estimate" data-help="Wall time including transfer and queueing. Based on this session's single solves for the same model. Estimates interpolate between measured element counts.">
        {timing.measured ? "Last solve at this size" : "Estimated solve time"}<b>{numeric(timing.seconds, 3)} s</b>
      </div>}
      <InspectorCard title="Mesh quality" tone="quality">
      <div className="mesh-stats">
        <div>
          {"volumes" in result ? "Tetrahedra" : "Triangles"}<strong>{result.cells.length.toLocaleString("en-US")}</strong>
        </div>
        <div>
          Nodes<strong>{result.points.length.toLocaleString("en-US")}</strong>
        </div>
        <div data-help={`Elements with a mean ratio below ${studyLimits.poorQuality}.`}>
          Poor<strong className={poor ? "warn" : "good"}>{poor.toLocaleString("en-US")}</strong>
        </div>
      </div>
      {poor > 0 && (unavailable ? <p className="warn">{unavailable}</p> :
        <button className="refine-poor" disabled={busy} onClick={() => {
          remember({pass: passes + 1, minimum: quality.minimum});
          refine();
        }}
          data-help={`Split the longest edges of red cells below ${studyLimits.poorQuality} and match neighbouring faces. Check quality again after refinement. Undo restores the previous mesh.`}>
          <span aria-hidden="true" />
          {highlighted && highlighted > 1500 ? "Refine worst 1,500" : "Refine highlighted"}
          {highlighted && highlighted < poor && highlighted <= 1500 ? " (" + highlighted + ")" : null}
        </button>)}
      {result.cells.length > 0 && (
        <>
          <div
            className="quality-bars"
            role="img"
            aria-label={
              "Mean ratio distribution. " +
              quality.histogram.join(", ") +
              " " +
              type +
              " in successive bins of width 0.1."
            }
          >
            {quality.histogram.map((n, i) => (
              <span key={i} data-help={i / 10 + "–" + (i + 1) / 10 + " · " + n.toLocaleString("en-US") + " " + type}>
                <i style={{ height: Math.max(n ? 2 : 0, (100 * n) / peak) + "%" }} />
              </span>
            ))}
          </div>
          <div className="quality-row">
            <span>0</span>
            <span>Mean ratio</span>
            <span>1</span>
          </div>
          <div className="quality-row">
            <span>Minimum / median</span>
            <b>
              {numeric(quality.minimum, 3)} / {numeric(quality.median, 3)}
            </b>
          </div>
          {quality.p1 !== undefined && quality.p5 !== undefined && (
            <div className="quality-row" data-help="Mean-ratio values at the first and fifth percentiles. Low values indicate a tail of poorly shaped elements.">
              <span>1st / 5th percentile</span>
              <b>{numeric(quality.p1, 3)} / {numeric(quality.p5, 3)}</b>
            </div>
          )}
          {quality.mean !== undefined && <div className="quality-row">
            <span>Mean quality</span><b>{numeric(quality.mean, 3)}</b>
          </div>}
          {before?.pass === passes && <div role="status" className="quality-row"
            data-help="Lower values mean worse element shapes. Undo the pass if needed. Shape quality does not measure solution accuracy.">
            Minimum change
            <b className={quality.minimum < before.minimum ? "warn" : ""}>
              {numeric(before.minimum, 4)} → {numeric(quality.minimum, 4)}
            </b>
          </div>}
          {quality.aspect !== undefined && (
            <div className="quality-row">
              <span>Max. aspect ratio</span>
              <b>{numeric(quality.aspect, 3)}</b>
            </div>
          )}
        </>
      )}
      </InspectorCard>
    </section>
  );
}
