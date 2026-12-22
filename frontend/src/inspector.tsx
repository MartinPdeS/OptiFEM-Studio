import { Bindings } from "./bindings";
import { useEffect, useRef, useState } from "react";
import { Workflow, X, Eye, EyeOff, CircleCheck, TriangleAlert, ChevronRight, Trash2 } from "lucide-react";
import { type Mode, modes } from "./modes";
import { Equations, checkEquations, type Equation } from "./equations";
import type { Project, Result } from "./model";
import { physics as labels, type Volume, type VolumeResult, type Scalar } from "./solid";
import { validate } from "./project3";
import { derive } from "./derived";
import { publish } from "./publication";
import "./inspector.css";

type Props = {
  model: Project | Volume;
  data?: Result | VolumeResult | null;
  solved?: Project | Volume;
  field: number;
  mode: Mode;
  busy: boolean;
  navigate: (m: Mode, item?: number) => void;
  setField: (i: number) => void;
  hidden: number[];
  toggle: (i: number) => void;
  equations: (rows?: Equation[]) => void;
  append: (f: Scalar) => void;
  runs: string[];
  current: number;
  restore: (i: number) => void;
  remove: (i: number) => void;
  bind?: (draft: Volume) => void;
  parameters: () => void;
};
const pages = ["Model", "Equations", "Checks", "Datasets", "Publish"] as const;
export function Inspector({
  model,
  data,
  solved,
  field,
  mode,
  busy,
  navigate,
  setField,
  hidden,
  toggle,
  equations,
  append,
  runs,
  current,
  restore,
  remove,
  bind,
  parameters,
}: Props) {
  const [page, show] = useState<(typeof pages)[number]>("Model"),
    [opened, open] = useState(false),
    [playing, play] = useState(false);
  const [error, fail] = useState(""),
    [layout, setLayout] = useState("field"),
    [font, resize] = useState(20),
    [width, size] = useState(1400),
    [formula, write] = useState("f1 * 2");
  const button = useRef<HTMLButtonElement>(null);
  const [top, setTop] = useState(95);
  useEffect(() => {
    if (!opened) return;
    const sync = () => setTop(button.current?.parentElement?.getBoundingClientRect().bottom ?? 95);
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, [opened]);
  useEffect(() => {
    if (!playing || busy || !opened || page !== "Datasets" || runs.length < 2) return;
    const id = setTimeout(() => restore(current <= 0 ? runs.length - 1 : current - 1), 950);
    return () => clearTimeout(id);
  }, [current, playing, busy, opened, page, runs.length, restore]);
  const warnings =
    model.format === 3 ? validate(model, data && "volumes" in data ? data : null).map((i) => i.message) : [];
  if (model.format === 2) {
    if (!model.equations && !model.physics.heat && !model.physics.optical && model.physics.electric === "off")
      warnings.push("Enable a physics model.");
    for (const s of model.items)
      if (Math.abs(s.x) + s.w / 2 > model.w / 2 || Math.abs(s.y) + s.h / 2 > model.h / 2)
        warnings.push(s.name + " exceeds domain.");
    if (!model.equations)
      for (const key of ["electric", "heat"] as const) {
        const enabled = key === "heat" ? model.physics.heat : model.physics.electric !== "off";
        if (
          enabled &&
          !model.bc[key].some((c) => c.type === "fixed" || (key === "heat" && c.type === "film" && c.value > 0))
        )
          warnings.push(
            key === "heat"
              ? "Set a temperature or positive film coefficient on an outer edge."
              : "Fix the voltage on an outer edge to set the electrical reference.",
          );
      }
  }
  if (model.equations)
    try {
      checkEquations(model.equations, model.format);
    } catch (e) {
      warnings.push((e as Error).message);
    }
  if (!model.equations) {
    const n = Math.max(model.bg.n, ...model.items.map((s) => s.mat.n));
    if (
      model.format === 2 &&
      model.physics.optical &&
      ((model.study.wavelength / 1000 / n) * model.study.res) / Math.max(model.w, model.h) < 6
    )
      warnings.push("Coarse nominal spacing for the shortest wavelength. Check mesh convergence.");
    if (model.format === 3 && (model.physics === "wave" || model.physics === "scattering")) {
      const steps = model.wavelength / n / Math.max(...model.size.map((v, i) => v / model.grid[i]));
      if (steps < 6)
        warnings.push("Base grid " + steps.toFixed(1) + " intervals per shortest wavelength. Check local resolution.");
      if (
        model.physics === "wave" &&
        model.pml &&
        (model.pml * model.size[2]) / model.grid[2] < model.wavelength / model.bg.n / 2
      )
        warnings.push("PML thinner than half a background wavelength. Run an absorber sweep.");
    }
  }
  const mesh = data && ("volumes" in data ? data.quality.minimum : Math.min(...data.quality));
  if (mesh != null && mesh < 0.1) warnings.push("Low quality cells. Inspect local sizing.");
  if (data && "volumes" in data && data.resources?.warning) warnings.push(data.resources.warning);
  const physics =
    model.equations?.map((r) => r.name) ??
    (model.format === 3
      ? [labels[model.physics]]
      : [
          model.physics.electric !== "off" ? model.physics.electric : "",
          model.physics.heat ? "Heat transfer" : "",
          model.physics.optical ? "Optical modes" : "",
        ].filter(Boolean));
  const go = (m: Mode, item?: number) => {
    navigate(m, item);
    if (window.innerWidth < 1100) open(false);
  };
  const solvedField = data?.fields[field];
  return (
    <>
      <button
        className="inspect-button"
        aria-label="Model tree"
        ref={button}
        aria-expanded={opened}
        onClick={() => open(!opened)}
      >
        <Workflow />
        <span>Model tree</span>
        {warnings.length > 0 && <TriangleAlert className="badge" />}
      </button>
      {opened && (
        <section
          className="inspector-panel"
          aria-label="Model explorer"
          style={{ top }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") open(false);
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <header>
            <b>{model.name}</b>
            <button aria-label="Close model tree" onClick={() => open(false)}>
              <X />
            </button>
          </header>
          <div className="tools">
            {pages.map((key) => (
              <button
                key={key}
                aria-pressed={key === page}
                onClick={() => {
                  fail("");
                  show(key);
                  play(false);
                }}
              >
                {key}
                {key === "Checks" && warnings.length ? " · " + warnings.length : ""}
              </button>
            ))}
          </div>
          <fieldset disabled={busy}>
            {page === "Model" && (
              <>
                {model.format === 3 && bind && <Bindings key={JSON.stringify(model)} model={model} apply={bind} />}
                <button onClick={parameters}>
                  <ChevronRight />
                  {model.format === 2 ? "Global parameters" : "Study parameters"}
                </button>
                {modes.map((m) => (
                  <details key={m} open={m === mode || m === "Geometry" || m === "Physics"}>
                    <summary>
                      <span>{m}</span>
                      <button
                        aria-label={"Edit " + m}
                        onClick={(e) => {
                          e.preventDefault();
                          go(m);
                        }}
                      >
                        Edit
                      </button>
                    </summary>
                    {m === "Geometry" && <button onClick={() => go(m, -1)}>Domain · {model.format}D</button>}
                    {(m === "Geometry" || m === "Materials") &&
                      model.items.map((s, i) => (
                        <div className="branch" key={i}>
                          <button onClick={() => go(m, i)}>
                            {s.name}{" "}
                            <small>{m === "Geometry" ? s.kind : s.op === "layer" ? "n = " + s.mat.n : s.op}</small>
                          </button>
                          {m === "Geometry" && (
                            <button aria-label={"Toggle " + s.name} onClick={() => toggle(i)}>
                              {hidden.includes(i) ? <EyeOff /> : <Eye />}
                            </button>
                          )}
                        </div>
                      ))}
                    {m === "Materials" && <button onClick={() => go(m, -1)}>Background · n = {model.bg.n}</button>}
                    {m === "Physics" && (
                      <>
                        {physics.map((name) => (
                          <button key={name} onClick={() => (model.equations ? show("Equations") : go(m))}>
                            {name}
                          </button>
                        ))}
                        {!model.equations &&
                          model.format === 3 &&
                          model.physics === "scattering" &&
                          model.irradiance !== undefined && (
                            <button onClick={() => go(m)}>Absorption → temperature</button>
                          )}
                        <button onClick={() => show("Equations")}>Weak form editor</button>
                        {!model.equations &&
                          (model.format === 3
                            ? model.physics === "joule"
                            : model.physics.heat &&
                              model.physics.electric === "current" &&
                              model.coupling?.joule !== false) && (
                            <button onClick={() => go(m)}>DC → Joule heating</button>
                          )}
                        {!model.equations &&
                          model.format === 2 &&
                          model.physics.heat &&
                          model.physics.optical &&
                          model.coupling?.thermal !== false && (
                            <button onClick={() => go(m)}>Thermal → optical index</button>
                          )}
                      </>
                    )}
                    {m === "Mesh" && (
                      <button onClick={() => go(m)}>
                        {data ? data.cells.length.toLocaleString() + " elements" : "Generate preview"}
                      </button>
                    )}
                    {m === "Study" && <button onClick={() => show("Checks")}>Validate inputs</button>}
                    {m === "Results" && (
                      <>
                        <button onClick={() => show("Datasets")}>{runs.length} saved runs</button>
                        {data?.fields.map((f, i) => (
                          <button
                            key={i}
                            onClick={() => {
                              go(m);
                              setField(i);
                            }}
                          >
                            {f.name} · {f.unit}
                          </button>
                        ))}
                      </>
                    )}
                  </details>
                ))}
              </>
            )}
            {page === "Equations" && (
              <Equations
                initial={model.equations}
                dimension={model.format}
                regions={["Background", ...model.items.filter((s) => s.op === "layer").map((s) => s.name)]}
                apply={(rows) => {
                  equations(rows);
                  show("Model");
                }}
              />
            )}
            {page === "Checks" && (
              <>
                <h4>Preflight · {model.format}D</h4>
                {warnings.length ? (
                  warnings.map((w, i) => (
                    <p key={i} className="issue">
                      <TriangleAlert />
                      {w}
                    </p>
                  ))
                ) : (
                  <p>
                    <CircleCheck /> No issues in preliminary checks
                  </p>
                )}
                <p>Engine validation also runs during mesh generation and solution.</p>
                <button onClick={() => go("Mesh")}>Inspect mesh</button>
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
                  Mesh sensitivity · use Study → Design &amp; convergence. Check domain sensitivity separately by moving
                  the outer walls.
                </p>
              </>
            )}
            {page === "Datasets" && (
              <>
                <h4>Run history · {runs.length}</h4>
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
                      aria-pressed={i === current}
                      onClick={() => {
                        play(false);
                        restore(i);
                      }}
                    >
                      {r}
                    </button>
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
                        fail("");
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
                      <input type="number" min={800} max={4096} value={width} onChange={(e) => size(+e.target.value)} />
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
      )}
    </>
  );
}
