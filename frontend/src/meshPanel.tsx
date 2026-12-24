import { useMemo } from "react";
import { numeric, type Result } from "./model";
import type { VolumeResult } from "./solid";

const presets = ["Coarse", "Medium", "Fine", "Extra Fine"].map((name, index) => {
  const count = [2, 3, 5, 7][index];
  const step = 30 / count;
  let path = "M30 0V30H0";
  for (let x = 0; x < count; x++) {
    path += `M${x * step} 0v30M0 ${x * step}h30`;
    for (let y = 0; y < count; y++) path += `M${x * step} ${y * step}l${step} ${step}`;
  }
  return { name, path };
});

export function MeshPresets({
  active,
  apply,
  hints,
}: {
  active: number;
  apply: (index: number) => void;
  hints: string[];
}) {
  return (
    <>
      <h3 className="mesh-heading">Resolution{active < 0 && <span>Custom</span>}</h3>
      <div className="mesh-presets" role="group" aria-label="Mesh density">
        {presets.map(({ name, path }, i) => (
          <button key={name} type="button" data-help={hints[i]} aria-pressed={i === active}
            onClick={() => { if (i !== active) apply(i); }}>
            <svg viewBox="-1 -1 32 32" width="19" height="19" aria-hidden="true">
              <path d={path} stroke="currentColor" fill="none" strokeWidth="1.25" />
            </svg>
            {name}
          </button>
        ))}
      </div>
    </>
  );
}

export function MeshQuality({ result }: { result: Result | VolumeResult }) {
  const quality = useMemo(() => {
    if ("volumes" in result) return result.quality;
    const values = [...result.quality].sort((a, b) => a - b);
    const histogram = Array<number>(10).fill(0);
    for (const value of values) histogram[Math.max(0, Math.min(9, Math.floor(value * 10)))]++;
    const middle = Math.floor(values.length / 2);
    return {
      histogram,
      minimum: values[0],
      median: values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2,
      aspect: undefined,
    };
  }, [result]);
  const peak = Math.max(1, ...quality.histogram);
  const poor = quality.histogram[0];
  const type = "volumes" in result ? "tetrahedra" : "triangles";
  return (
    <section className="mesh-block mesh-quality" aria-label="Mesh quality">
      <h3>Mesh quality</h3>
      <div className="mesh-stats">
        <div>
          {"volumes" in result ? "Tetrahedra" : "Triangles"}<strong>{result.cells.length.toLocaleString("en-US")}</strong>
        </div>
        <div>
          Nodes<strong>{result.points.length.toLocaleString("en-US")}</strong>
        </div>
        <div data-help="Elements with a mean ratio below 0.1.">
          Poor<strong className={poor ? "warn" : "good"}>{poor.toLocaleString("en-US")}</strong>
        </div>
      </div>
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
          {quality.aspect !== undefined && (
            <div className="quality-row">
              <span>Max. aspect ratio</span>
              <b>{numeric(quality.aspect, 3)}</b>
            </div>
          )}
          {poor > 0 && <p className="warn">Check refinement around low-quality {type}.</p>}
        </>
      )}
    </section>
  );
}
