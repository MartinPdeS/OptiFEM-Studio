import { Bindings } from "./bindings";
import { useImperativeHandle, useEffect, useState } from "react";
import { BookOpen, History, FileOutput, CircleCheck, TriangleAlert, Trash2 } from "lucide-react";
import { Modal } from "./controls";
import { Equations, type Equation } from "./equations";
import type { Project, Result } from "./model";
import { type Volume, type VolumeResult, type Scalar } from "./solid";
import { checks, type Finding } from "./bench";
import { derive } from "./derived";
import { publish } from "./publication";
import "./inspector.css";

export type InspectorPage = "Checks" | "Equations" | "Runs" | "Publish" | "Parameters";
type Props = {
  openLibrary: () => void;
  onRun?: (i: number) => React.ReactNode;
  archive?: () => void;
  canPublish: boolean;
  locate: (item: Finding) => void;
  ref: React.Ref<(page: InspectorPage) => void>;
  model: Project | Volume;
  data?: Result | VolumeResult | null;
  solved?: Project | Volume;
  field: number;
  busy: boolean;
  equations: (rows?: Equation[]) => void;
  append: (f: Scalar) => void;
  runs: string[];
  current: number;
  restore: (i: number) => void;
  remove: (i: number) => void;
  bind?: (draft: Volume) => void;
};

export function Inspector({
  openLibrary,
  ref,
  locate,
  model,
  data,
  solved,
  field,
  busy,
  canPublish,
  onRun,
  archive,
  equations,
  append,
  runs,
  current,
  restore,
  remove,
  bind,
}: Props) {
  const [page, show] = useState<InspectorPage | null>(null),
    [playing, play] = useState(false);
  const [error, fail] = useState(""),
    [layout, setLayout] = useState("field"),
    [font, resize] = useState(20),
    [width, size] = useState(1400),
    [formula, write] = useState("f1 * 2");
  function open(next: InspectorPage | null) {
    fail("");
    play(false);
    show(next);
  }
  useImperativeHandle(ref, () => open, []);
  useEffect(() => {
    if (!playing || busy || page !== "Runs" || runs.length < 2) return;
    const id = setTimeout(() => restore(current <= 0 ? runs.length - 1 : current - 1), 950);
    return () => clearTimeout(id);
  }, [current, playing, busy, page, runs.length, restore]);
  const mesh =
    data && ("volumes" in data ? data.quality.minimum : data.quality.reduce((min, q) => Math.min(min, q), Infinity));
  const warnings = checks(model, data ?? null);
  const groups = new Map<string, Finding[]>();
  for (const warning of warnings) {
    const target = [warning.mode, warning.item, warning.boundary].join("/");
    const group = groups.get(target);
    if (group) group.push(warning);
    else groups.set(target, [warning]);
  }
  const solvedField = data?.fields[field];
  return (
    <>
      <div className="workspace-actions">
        <button
          data-action="library"
          aria-label="Material library"
          title="Material library"
          disabled={busy}
          onClick={openLibrary}
        >
          <BookOpen />
          <span>Material library</span>
        </button>
        <button
          data-action="checks"
          aria-label="Checks"
          title="Model checks"
          className={warnings.length ? "has-findings" : ""}
          onClick={() => open("Checks")}
        >
          {warnings.length ? <TriangleAlert /> : <CircleCheck />}
          <span>Checks</span>
          {warnings.length > 0 && <b>{warnings.length}</b>}
        </button>
        {runs.length > 0 && (
          <button
            aria-label="Runs"
            title="Run history and derived fields"
            data-action="runs"
            onClick={() => open("Runs")}
          >
            <History />
            <span>Runs</span>
          </button>
        )}
        {canPublish && solvedField && (
          <button aria-label="Publish" title="Publish" data-action="publish" onClick={() => open("Publish")}>
            <FileOutput />
            <span>Publish</span>
          </button>
        )}
      </div>
      {page && (
        <Modal heading={page === "Runs" ? "Run history" : page} close={() => open(null)}>
          <section
            className="inspector-panel"
            aria-label={page}
            onKeyDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <fieldset disabled={busy}>
              {page === "Parameters" && model.format === 3 && bind && (
                <Bindings
                  model={model}
                  apply={(next) => {
                    bind(next);
                    open(null);
                  }}
                />
              )}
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
                  <h4>Preflight · {model.format}D</h4>
                  {warnings.length ? (
                    Array.from(groups, ([target, group]) => (
                      <button
                        key={target}
                        className="issue"
                        onClick={() => {
                          open(null);
                          locate(group[0]);
                        }}
                      >
                        <TriangleAlert />
                        <span>
                          {group.map((w, i) => (
                            <span key={i}>
                              <strong>
                                {w.severity} · {w.boundary ? "Boundaries" : w.mode}
                              </strong>
                              {w.message}
                            </span>
                          ))}
                        </span>
                      </button>
                    ))
                  ) : (
                    <p>
                      <CircleCheck /> No issues in preliminary checks
                    </p>
                  )}
                  <p>Engine validation also runs during mesh generation and solution.</p>

                  {data && (
                    <>
                      <p>
                        {data.points.length.toLocaleString()} nodes · {data.cells.length.toLocaleString()} elements
                      </p>
                      {"heatImbalance" in data && data.heatImbalance !== undefined && (
                        <p>
                          Heat imbalance · {data.heatImbalance.toPrecision(3)}%
                          {data.heatImbalance > 1 ? " · check sink and resolution" : ""}
                        </p>
                      )}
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
                      {model.equations && (
                        <p>{data.points.length * model.equations.length} scalar unknowns before constraints</p>
                      )}
                      {"diagnostics" in data && data.diagnostics && <p>System size · {data.diagnostics.unknowns}</p>}
                      {data.peakBytes && <p>Measured peak {(data.peakBytes / 1048576).toFixed(1)} MiB</p>}
                      {data.metrics.map(([key, val], i) => (
                        <p key={i}>
                          {key} · {val}
                        </p>
                      ))}
                    </>
                  )}
                  <p>
                    Mesh sensitivity · use Study → Design &amp; convergence. Check domain sensitivity separately by
                    moving the outer walls.
                  </p>
                </>
              )}
              {page === "Runs" && (
                <>
                  {archive && <button onClick={archive}>Download run archive</button>}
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
                      {onRun?.(i)}
                      <button disabled={i === current || playing} aria-label={"Delete " + r} onClick={() => remove(i)}>
                        <Trash2 />
                      </button>
                    </div>
                  ))}
                  {!solvedField ? (
                    <p>Solve or restore a run to derive a field.</p>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const inputs = new FormData(e.currentTarget);
                        try {
                          append(derive(data!.fields, formula, String(inputs.get("name")), String(inputs.get("unit"))));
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
                        <input name="unit" required defaultValue={solvedField.unit} />
                      </label>
                      <input
                        aria-label="Field expression"
                        required
                        value={formula}
                        onChange={(e) => write(e.target.value)}
                      />
                      <p>
                        + − * / ^ · sqrt, abs, exp, log, sin, cos. Check units manually.{" "}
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
                  {solvedField ? (
                    <>
                      <h4>
                        {solvedField.name} · {solvedField.unit}
                      </h4>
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
                      <label>
                        Image width
                        <input
                          type="number"
                          min={800}
                          max={4096}
                          value={width}
                          onChange={(e) => size(+e.target.value)}
                        />
                      </label>
                      <label>
                        Font size
                        <input type="number" min={12} max={36} value={font} onChange={(e) => resize(+e.target.value)} />
                      </label>
                      <p>
                        {model.format === 3
                          ? "Image exports embed the current WebGL view as pixels."
                          : "Vector polygons use raw cell values with a linear Viridis scale."}{" "}
                        CSV and Python use the selected run. Derived fields are listed in the report.
                      </p>
                      {["HTML report", "SVG", "PNG", "CSV", "Python"].map((item, i) => (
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
                              ["html", "svg", "png", "csv", "py"][i],
                              font,
                              width,
                              undefined,
                              layout,
                            ).catch((err) => fail(err.message));
                          }}
                        >
                          {item} ↓
                        </button>
                      ))}
                    </>
                  ) : (
                    <p>Choose a solved dataset to publish.</p>
                  )}
                </>
              )}
              {error && <p role="alert">{error}</p>}
            </fieldset>
          </section>
        </Modal>
      )}
    </>
  );
}
