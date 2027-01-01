import { createPortal } from "react-dom";
import { ViewLibrary } from "../vendor/scientific-studio/components";
import { computedField, opacityField, type BodyView } from "./bodyViews";
import { FieldBoard } from "./FieldBoard";
import { Vector3 } from "three";
import { MotionTransport } from "./MotionControls";
import { useMemo, useState } from "react";
import { finishes, type Finish, type FlowStyle, type SceneKey } from "../vendor/scientific-renderer";
import { Check, Choice } from "./controls";
import { palettes } from "./fieldScale";
import { displayField } from "./tetra";
import { layerField, velocityNames } from "./resultLayers";
import type { useVolumeWorkspace } from "./volume";
import { clipSeconds } from "./motion";
import { formatQuantity } from "./quantities";
import { ResultSlot } from "./ResultsPanel";

export function validateVisual(next:Visual,data:import("./solid").VolumeResult) {
  const labels = Array.from(new Set(data.labels));
  const names = data.fields.map(f=>f.name);
  if (["x","y","z"].every(k=>data.fields.some(f=>f.name==="Velocity "+k && f.unit==="m/s"))) names.push(...velocityNames);
  if (
    !Object.hasOwn(presets, next.preset) ||
    !Object.hasOwn(finishes, next.finish) ||
    !Array.isArray(next.layers) ||
    next.layers.length > 4 ||
    !Array.isArray(next.bodies) ||
    !Array.isArray(next.keys) ||
    next.keys.length > 32 ||
    !Number.isInteger(next.density) ||
    next.density < 1 ||
    next.density > 8192 ||
    next.layers.some(
      (l) =>
        !names.includes(l.field) ||
        (l.region !== undefined && !labels.includes(l.region)) ||
        !Object.hasOwn(palettes, l.palette) ||
        !["Slice", "Surface", "Volume", "Isosurface"].includes(l.kind) ||
        ![0, 1, 2].includes(l.axis),
    ) ||
    next.bodies.some(
      (b) =>
        !labels.includes(b.label) || !["Field", "Hidden", ...Object.keys(finishes)].includes(b.style),
    )
  )
    throw Error("These plot layers are incompatible with this run.");
  for (const layer of next.layers) {
    if (!layerField(data, layer)) throw Error("These plot layers are incompatible with this run.");
  }
  if (next.expression) opacityField(data, next.expression);
}

export type Overlay = {
  formula?: string;
  frame?: number;
  region?: number;
  fade: string;
  clip: string;
  extent: number;
  field: string;
  kind: string;
  palette: string;
  axis: number;
  offset: number;
  level: number;
  alpha: number;
  visible: boolean;
};
export type Visual = {
  bodies: BodyView[];
  expression: string;
  stress: string;
  preset: string;
  style: FlowStyle;
  density: number;
  flowOpacity: number;
  band: string;
  finish: Finish;
  effects: number;
  lighting: boolean;
  housing: number;
  alpha: number;
  clip: string;
  offset: number;
  layers: Overlay[];
  glyphs: boolean;
  ellipses: string;
  peel: boolean;
  gpu: boolean;
  cores: boolean;
  boundary: boolean;
  lic: boolean;
  licAxis: number;
  licOffset: number;
  keys: SceneKey[];
  sequence: boolean;
  spread: number;
};
export const initialVisual: Visual = {
  bodies: [],
  expression: "",
  stress: "Off",
  preset: "Scientific",
  style: "Traces",
  density: 96,
  flowOpacity: 1,
  band: "Both",
  finish: "Aluminum",
  effects: 0,
  lighting: false,
  housing: 0,
  alpha: 1,
  clip: "Off",
  offset: 0.5,
  layers: [],
  glyphs: false,
  ellipses: "Off",
  peel: false,
  gpu: false,
  cores: false,
  boundary: false,
  lic: false,
  licAxis: 2,
  licOffset: 0.5,
  keys: [],
  sequence: false,
  spread: 0,
};
const presets: Record<string, Partial<Visual>> = {
  Scientific: {},
  Engineering: { style: "Arrows", housing: 0.14, lighting: true },
  Cinematic: { style: "Smoke", effects: 0.7, lighting: true, housing: 0.18, finish: "Titanium", density: 192 },
  Flow: { style: "Particles", alpha: 0.28, density: 192 },
  "X-ray": { style: "Ribbons", alpha: 0.22, finish: "Glass", housing: 0.09 },
  Publication: { style: "Ribbons", lighting: true },
  Performance: { style: "Particles", density: 16 },
};
function choices(items: readonly string[]) {
  return Object.fromEntries(items.map((item) => [item, item]));
}
function Slider({
  label,
  value,
  change,
  min = 0,
  max = 1,
  step = 0.01,
}: {
  label: string;
  value: number;
  change: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <label className="visual-slider">
      <span>{label}</span>
      <output>{max === 1 ? Math.round(value * 100) + "%" : value}</output>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => change(e.currentTarget.valueAsNumber)}
      />
    </label>
  );
}
type Props = ReturnType<typeof useVolumeWorkspace>["VolumeTools"];
export function Visualization({ state }: { state: Props }) {
  const { visual: v, setVisual, view, result, rig, clock, field, p, flow, figure } = state;
  const [board, openBoard] = useState(false);
  const [formula, typeFormula] = useState("f1");
  const [formulaError, setFormulaError] = useState("");
  const [draft, edit] = useState("f1");
  const [issue, warn] = useState("");
  const labels = useMemo(() => Array.from(new Set(result?.labels)).sort((a, b) => a - b), [result?.labels]);
  const data = state.inspectorData ?? result;
  const opacity = useMemo(() => {
    if (!data || !v.expression || view !== "Surface") return;
    try {
      const { low, high, unit } = opacityField(data, v.expression);
      return "Opacity 0–100% over " + low.toPrecision(4) + " to " + high.toPrecision(4) + " " + unit;
    } catch {
      return "Constant or invalid frame. Showing uniform opacity.";
    }
  }, [data, v.expression, view]);
  const [saved, save] = useState<{ visual: Visual; airflow: boolean }>();
  const complex = useMemo(
    () =>
      result?.fields
        .filter((f) => f.vectors && f.imaginaryVectors?.length === result.cells.length)
        .map((f) => f.name) ?? [],
    [result],
  );
  if (!result || !field || !figure || !data) return null;
  const dashboard = (
    <>
      <button type="button" onClick={() => openBoard(true)}>
        Open field dashboard
      </button>
      {board &&
        createPortal(
          <FieldBoard
            model={p}
            result={result}
            initial={Math.max(
              0,
              result.fields.findIndex((f) => f.name === field.name),
            )}
            close={() => openBoard(false)}
          />,
          document.body,
        )}
    </>
  );
  if (view === "Wavefield") return <ResultSlot name="studio">{dashboard}</ResultSlot>;
  const tube = view === "Streamlines";
  const turbine = view === "Deformation" && !!result.rotor?.stator?.traces.length;
  const rotorOnly = turbine && state.stageRows==="rotor";
  const vectors = !!flow?.vectors;
  const transport = turbine || tube || !!figure.trajectories.length;
  const update = (patch: Partial<Visual>) => setVisual({ ...v, ...patch });
  const velocity = ["x", "y", "z"].every((k) =>
    result.fields.some((f) => f.name === "Velocity " + k && f.unit === "m/s"),
  );
  const names = data.fields.map((f) => f.name);
  if (velocity) names.push(...velocityNames);
  const regions = p.fittedRegions ?? state.layers;
  const signature = JSON.stringify([
    p.physics,
    view,
    data.fields.map((f) => [f.name, f.unit]),
    labels.map((id) => [id, regions[id - 1]?.name]),
    data.timeline?.samples.map((rows) => rows?.length),
  ]);
  const add = (formula?: string) =>
    update({
      layers: [
        ...v.layers,
        {
          formula,
          fade: "Constant",
          clip: "Shared",
          extent: 0.5,
          field: names.find((n) => n !== field.name) ?? names[0],
          kind: "Slice",
          axis: 2,
          offset: 0.5,
          level: 0.55,
          palette: "Inferno",
          alpha: 0.75,
          visible: true,
        },
      ],
    });
  const canSequence = !tube;
  return (
    <ResultSlot name="studio">
      <details className="visual-panel">
        <summary>Visualization studio</summary>
        <div className="visual-controls">
          {dashboard}
          <ViewLibrary
            storageKey="optifem.views.1"
            snapshot={() => ({ signature, visual: v, camera: rig.pose })}
            apply={(raw) => {
              const entry = raw as { signature: string; visual: Visual; camera: object };
              const next = entry.visual;
              if (entry.signature !== signature) throw Error();
              validateVisual(next,data);
              edit(next.expression || "f1");
              rig.restore("iso", entry.camera);
              setVisual({ ...next, sequence: false });
            }}
          />
          <Choice
            label="Scene preset"
            choices={choices(Object.keys(presets))}
            value={v.preset}
            onChange={(preset) => {
              const next = {
                ...initialVisual,
                preset,
                ...presets[preset],
                bodies: v.bodies,
                expression: v.expression,
                stress: v.stress,
                layers: v.layers,
                keys: v.keys,
              };
              if (turbine && !rotorOnly) state.setAirflow(true);
              setVisual(next);
            }}
          />
          <div className="visual-actions">
            <button type="button" onClick={() => save({ visual: v, airflow: state.airflow })}>
              Save look
            </button>
            <button
              type="button"
              disabled={!saved}
              onClick={() => {
                if (saved) {
                  setVisual(saved.visual);
                  if (turbine && !rotorOnly) state.setAirflow(saved.airflow);
                }
              }}
            >
              Recall
            </button>
            <button
              type="button"
              onClick={() => {
                setVisual(initialVisual);
                if (turbine && !rotorOnly) state.setAirflow(true);
              }}
            >
              Reset
            </button>
          </div>
          {transport && (
            <details className="scene-section">
              <summary>Flow paths</summary>
              <fieldset className="visual-controls" disabled={rotorOnly} aria-label="Flow paths">
              <Choice
                label="Flow display"
                choices={choices(["Traces", "Particles", "Smoke", "Ribbons", "Arrows"])}
                value={v.style}
                onChange={(style) =>
                  update({
                    style: style as FlowStyle,
                    density: style === "Smoke" ? Math.min(v.density, 512) : v.density,
                  })
                }
              />
              {turbine && (
                <>
                  <Choice
                    label="Seed rings"
                    choices={choices(["Both", "Inner", "Outer"])}
                    value={v.band}
                    onChange={(band) => update({ band })}
                  />
                </>
              )}
              {["Particles", "Smoke"].includes(v.style) && (
                <Slider
                  label="Particles per path"
                  value={v.density}
                  min={16}
                  max={v.style === "Particles" ? 8192 : 512}
                  step={16}
                  change={(density) => update({ density })}
                />
              )}
              {(v.style !== "Traces" || turbine) && (
                <Slider
                  label="Flow opacity"
                  value={v.flowOpacity}
                  change={(flowOpacity) => update({ flowOpacity })}
                />
              )}
              {v.style === "Smoke" && (
                <small>Smoke width is illustrative. It does not measure concentration.</small>
              )}
              {v.style === "Ribbons" && (
                <small>
                  Ribbon orientation follows the path frame. Use velocity derivatives to assess rotation.
                </small>
              )}
              {!turbine && (
                <small>
                  {figure.trajectories.length} paths ·{" "}
                  {figure.trajectories.some((t) => t.seconds)
                    ? "Timed trajectories"
                    : v.style !== "Traces" && figure.trajectories.every((t) => t.transit)
                      ? "Steady velocity · relative transit times"
                      : "Direction preview"}
                </small>
              )}
              </fieldset>
            </details>
          )}
          {!tube && (
            <>
              <details className="scene-section">
              <summary>Geometry and materials</summary>
              <div className="visual-controls">
              <small>
                Primary · {view} · {field.name} ({field.unit})
              </small>
              {view === "Surface" && !state.reference && (
                <>
                  <details>
                    <summary>Body materials ({labels.length})</summary>
                    <small>Uses mesh boundaries. The field scale applies to colored regions only.</small>
                    {labels.map((label) => {
                      const name = label === 0 ? "Background" : (regions[label - 1]?.name ?? "Region " + label);
                      const body =
                        v.bodies.find((b) => b.label === label) ??
                        ({
                          label,
                          style: label === 0 && labels.length > 1 ? "Hidden" : "Field",
                          alpha: 1,
                        } as BodyView);
                      const patch = (delta: Partial<BodyView>) =>
                        update({
                          bodies: [...v.bodies.filter((b) => b.label !== label), { ...body, ...delta }],
                          lighting: v.lighting || !!(delta.style && Object.hasOwn(finishes, delta.style)),
                        });
                      return (
                        <div key={label} className="visual-layer">
                          <Choice
                            label={name + " finish"}
                            value={body.style}
                            choices={choices(["Field", ...Object.keys(finishes), "Hidden"])}
                            onChange={(style) => patch({ style: style as BodyView["style"] })}
                          />
                          {body.style !== "Hidden" && (
                            <Slider
                              label={name + " opacity"}
                              value={body.alpha}
                              change={(alpha) => patch({ alpha })}
                            />
                          )}
                        </div>
                      );
                    })}
                    <button type="button" onClick={() => update({ bodies: [] })}>
                      Restore body fields
                    </button>
                  </details>
                  <details>
                    <summary>Opacity expression</summary>
                    <div className="visual-controls">
                      <small>
                        {data.fields
                          .map((f, i) => "f" + (i + 1) + " = " + f.name + " (" + f.unit + ")")
                          .join(" · ")}
                      </small>
                      <input
                        aria-label="Opacity formula"
                        maxLength={180}
                        value={draft}
                        onChange={(e) => {
                          edit(e.target.value);
                          warn("");
                        }}
                      />
                      <div className="visual-actions">
                        <button
                          type="button"
                          onClick={() => {
                            try {
                              opacityField(data, draft);
                              update({ expression: draft });
                              warn("");
                            } catch (error) {
                              warn((error as Error).message);
                            }
                          }}
                        >
                          Apply opacity
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            update({ expression: "" });
                            warn("");
                          }}
                        >
                          Clear opacity
                        </button>
                      </div>
                      {issue && <small role="alert">{issue}</small>}
                      {opacity && (
                        <small>
                          {v.expression} · {opacity} · normalized per frame
                        </small>
                      )}
                    </div>
                  </details>
                </>
              )}
              {result.principalMPa && view !== "Deformation" && !state.timeline && (
                <>
                  <Choice
                    label="Principal stress axes"
                    choices={{ Off: "Off", All: "All axes", "1": "Maximum", "2": "Intermediate", "3": "Minimum" }}
                    value={v.stress}
                    onChange={(stress) => update({ stress })}
                  />
                  {v.stress !== "Off" && (
                    <small>
                      {result.principalMPa.length} sampled cells · orange tension · blue compression · length
                      relative to{" "}
                      {Math.max(
                        ...result.principalMPa.map((r) => Math.max(Math.abs(r[1]), Math.abs(r[3]))),
                      ).toPrecision(4)}{" "}
                      MPa. Repeated axes omitted. Glyphs visible through the surface.
                    </small>
                  )}
                </>
              )}
              </div>
              </details>
              <details className="scene-section">
              <summary>Field layers{v.layers.length>0 && <span> · {v.layers.length}</span>}</summary>
              <div className="visual-controls">
              {view !== "Volume" && (
                <Slider label="Primary opacity" value={v.alpha} change={(alpha) => update({ alpha })} />
              )}
              {v.layers.map((item, i) => {
                const patch = (change: Partial<Overlay>) =>
                  update({ layers: v.layers.map((l, j) => (i === j ? { ...l, ...change } : l)) });
                let scalar;
                try {
                  scalar = layerField(data, item);
                } catch {
                  /* A formula can be singular at one time step. */
                }
                if (!scalar)
                  return (
                    <div key={i} className="visual-layer">
                      <small role="alert">{item.formula ?? item.field} unavailable for this frame</small>
                      <button type="button" onClick={() => update({ layers: v.layers.filter((_, j) => i !== j) })}>
                        Remove
                      </button>
                    </div>
                  );
                const [low, high] = displayField(result, scalar, "nodal").limits;
                const count =
                  (!item.formula &&
                    data.timeline?.samples[data.fields.findIndex((f) => f.name === item.field)]?.length) ||
                  0;
                return (
                  <div key={i} className="visual-layer">
                    <div className="visual-actions">
                      <Check
                        label={"Layer " + (i + 1)}
                        value={item.visible}
                        onChange={(visible) => patch({ visible })}
                      />
                      <button
                        type="button"
                        aria-label={"Move layer " + (i + 1) + " up"}
                        disabled={!i}
                        onClick={() => {
                          const layers = [...v.layers];
                          layers.splice(i, 1);
                          layers.splice(i - 1, 0, item);
                          update({ layers });
                        }}
                      >
                        ↑
                      </button>
                      <button type="button" onClick={() => update({ layers: v.layers.filter((_, j) => i !== j) })}>
                        Remove
                      </button>
                    </div>
                    <details open={item.visible}>
                      <summary>
                        {item.kind} · {item.formula ?? item.field}
                      </summary>
                      {!item.formula && (
                        <Choice
                          label="Overlay field"
                          choices={choices(names)}
                          value={item.field}
                          onChange={(field) => patch({ field, frame: undefined })}
                        />
                      )}
                      {count > 1 && (
                        <>
                          <Check
                            label="Pin layer frame"
                            value={item.frame !== undefined}
                            onChange={(fixed) => patch({ frame: fixed ? 0 : undefined })}
                          />
                          {item.frame !== undefined && (
                            <>
                              <Slider
                                label="Layer frame"
                                value={item.frame}
                                max={count - 1}
                                step={1}
                                change={(frame) => patch({ frame })}
                              />
                              <small>
                                Fixed at{" "}
                                {formatQuantity((data.timeline!.duration * item.frame) / (count - 1), "ns", 4)}
                              </small>
                            </>
                          )}
                        </>
                      )}
                      <Choice
                        label="Representation"
                        choices={choices([
                          "Slice",
                          "Isosurface",
                          "Surface",
                          ...(view !== "Volume" && !v.layers.some((l, j) => j !== i && l.kind === "Volume")
                            ? ["Volume"]
                            : []),
                        ])}
                        value={item.kind}
                        onChange={(kind) => patch({ kind, region: undefined })}
                      />
                      {item.kind === "Surface" && labels.length > 1 && (
                        <>
                          <Choice
                            label="Layer region"
                            value={String(item.region ?? "All")}
                            choices={{
                              All: "All bodies",
                              ...Object.fromEntries(
                                labels.map((id) => [
                                  id,
                                  id === 0 ? "Background" : (regions[id - 1]?.name ?? "Region " + id),
                                ]),
                              ),
                            }}
                            onChange={(value) => patch({ region: value === "All" ? undefined : +value })}
                          />
                          {item.region !== undefined && (
                            <small>
                              Region surfaces use the solved mesh. Hide the same body in the primary surface to see
                              only this layer.
                            </small>
                          )}
                        </>
                      )}
                      <Choice
                        label="Layer palette"
                        choices={choices(Object.keys(palettes))}
                        value={item.palette}
                        onChange={(palette) => patch({ palette })}
                      />
                      <i
                        style={{
                          width: "100%",
                          display: "block",
                          height: 6,
                          borderRadius: 3,
                          background:
                            "linear-gradient(90deg," +
                            palettes[item.palette as keyof typeof palettes].join(",") +
                            ")",
                        }}
                      />
                      <small>
                        {formatQuantity(low, scalar.unit, 4)} to {formatQuantity(high, scalar.unit, 4)}
                      </small>
                      {item.kind === "Slice" ? (
                        <>
                          <Choice
                            label="Section axis"
                            choices={choices(["X", "Y", "Z"])}
                            value={"XYZ"[item.axis]}
                            onChange={(a) => patch({ axis: "XYZ".indexOf(a) })}
                          />
                          <Slider
                            label="Layer position"
                            value={item.offset}
                            change={(offset) => patch({ offset })}
                          />
                        </>
                      ) : (
                        item.kind !== "Surface" && (
                          <>
                            <Slider
                              label="Layer threshold"
                              value={item.level}
                              change={(level) => patch({ level })}
                            />
                            <small>{formatQuantity(low + (high - low) * item.level, scalar.unit, 5)}</small>
                          </>
                        )
                      )}
                      <Choice
                        label="Layer animation"
                        value={item.fade}
                        choices={choices(["Constant", "Fade in", "Fade out", "Pulse"])}
                        onChange={(fade) => patch({ fade })}
                      />
                      {item.fade !== "Constant" && !v.sequence && (
                        <small>Enable Animate scene on the timeline below to play this transition.</small>
                      )}
                      <Choice
                        label="Layer clipping"
                        choices={choices(["Shared", "Off", "X", "Y", "Z", "Box", "Sphere"])}
                        value={item.clip}
                        onChange={(clip) => patch({ clip })}
                      />
                      {!["Off", "Shared"].includes(item.clip) && (
                        <Slider
                          label="Layer extent"
                          min={0.01}
                          value={item.extent}
                          change={(extent) => patch({ extent })}
                        />
                      )}
                      <Slider label="Layer opacity" value={item.alpha} change={(alpha) => patch({ alpha })} />
                    </details>
                  </div>
                );
              })}
              <button type="button" disabled={v.layers.length >= 4} onClick={() => add()}>
                + Add field layer
              </button>
              <details>
                <summary>Expression layer</summary>
                <div className="visual-controls">
                  <small>
                    {data.fields.map((f, i) => "f" + (i + 1) + " = " + f.name + " (" + f.unit + ")").join(" · ")}
                  </small>
                  <input
                    aria-label="Layer formula"
                    maxLength={180}
                    value={formula}
                    onChange={(e) => {
                      typeFormula(e.target.value);
                      setFormulaError("");
                    }}
                  />
                  <button
                    type="button"
                    disabled={v.layers.length >= 4}
                    onClick={() => {
                      try {
                        computedField(data, formula);
                        add(formula);
                        setFormulaError("");
                      } catch (error) {
                        setFormulaError((error as Error).message);
                      }
                    }}
                  >
                    Add expression
                  </button>
                  {formulaError && <small role="alert">{formulaError}</small>}
                </div>
              </details>
              {v.layers.length > 0 && (
                <small>
                  Overlays use the reference mesh. Probes and exports of numeric data follow the primary field.
                </small>
              )}
              {v.layers.length > 0 && (
                <Check
                  label="Depth peeling"
                  value={v.peel}
                  onChange={(peel) => update({ peel })}
                  help="Resolve four overlapping translucent field layers per pixel. Above four megapixels, use ordinary transparency."
                />
              )}
              </div>
              </details>
              <details className="scene-section">
              <summary>{vectors || complex.length || velocity ? "Vectors and clipping" : "Clipping"}</summary>
              <div className="visual-controls">
              {complex.length > 0 && (
                <Choice
                  label="Polarization ellipses"
                  choices={choices(["Off", ...complex])}
                  value={v.ellipses}
                  onChange={(ellipses) => update({ ellipses })}
                />
              )}
              {velocity && (
                <>
                  <Check label="Vortex cores" value={v.cores} onChange={(cores) => update({ cores })} />
                  {v.cores && (
                    <small>
                      Magenta segments mark local swirl axes in linear tetrahedra. Inspect with reduced primary
                      opacity.
                    </small>
                  )}
                </>
              )}
              {vectors && (
                <>
                  <Check label="Vector glyphs" value={v.glyphs} onChange={(glyphs) => update({ glyphs })} />
                  {v.glyphs && <small>{flow?.name} · arrow length relative to the peak magnitude</small>}
                  <Check label="Surface streaks" value={v.boundary} onChange={(boundary) => update({ boundary })} />
                  {v.boundary && (
                    <small>
                      Gold streaks show the tangential component of {flow?.name} in adjacent cells. Motion indicates
                      direction.
                    </small>
                  )}
                  <Check label="Flow texture (LIC)" value={v.lic} onChange={(lic) => update({ lic })} />
                  {v.lic && (
                    <>
                      <Check
                        label="WebGPU texture"
                        value={v.gpu}
                        onChange={(gpu) => update({ gpu })}
                        help="Use GPU convolution when available. Fall back to the CPU when unsupported."
                      />

                      <small>Projected {flow?.name} · direction only</small>
                    </>
                  )}
                </>
              )}
              {(v.lic || v.glyphs || v.ellipses !== "Off") && (
                <>
                  <Choice
                    label="Vector plane"
                    choices={{ 0: "YZ", 1: "ZX", 2: "XY" }}
                    value={String(v.licAxis)}
                    onChange={(s) => update({ licAxis: +s })}
                  />
                  <Slider
                    label="Vector position"
                    value={v.licOffset}
                    change={(licOffset) => update({ licOffset })}
                  />
                </>
              )}
              <Choice
                label="Field clipping"
                choices={choices(["Off", "X", "Y", "Z", "Box", "Sphere"])}
                value={v.clip}
                onChange={(clip) => update({ clip })}
              />
              {v.clip !== "Off" && (
                <Slider label="Clip extent" value={v.offset} min={0.01} change={(offset) => update({ offset })} />
              )}
              </div>
              </details>
            </>
          )}
          {!tube && <details className="scene-section"><summary>Lighting and finish</summary>
          <div className="visual-controls">
          {turbine && (
            <>
              <Slider label="Casing opacity" value={v.housing} change={(housing) => update({ housing })} />
              <Slider label="Separate components" value={v.spread} change={(spread) => update({ spread })} />
              {v.spread > 0 && (
                <small>Exploded assembly · paths hidden to preserve their physical positions.</small>
              )}
              <Choice
                label="Hardware finish"
                choices={choices(Object.keys(finishes))}
                value={v.finish}
                onChange={(finish) => update({ finish: finish as Finish })}
              />
            </>
          )}
          {!tube && (
            <>
              <Check label="Studio lighting" value={v.lighting} onChange={(lighting) => update({ lighting })} />
              {v.lighting && turbine && (
                <Slider
                  label="Contact shading and reflections"
                  value={v.effects}
                  change={(effects) => update({ effects })}
                />
              )}
              <small>Lighting leaves the field color scale unchanged.</small>
            </>
          )}
          </div></details>}
          {canSequence && (
            <details className="scene-section">
              <summary>Scene timeline</summary>
              <div className="visual-controls">
              <small>Set a camera, clipping extent and opacity. Capture positions across one motion cycle.</small>
              <div className="visual-actions">
                {[0, 0.5, 1].map((t) => (
                  <button
                    type="button"
                    key={t}
                    aria-pressed={v.keys.some((k) => k.time === t * clipSeconds)}
                    onClick={() => {
                      const time = t * clipSeconds;
                      update({
                        keys: [
                          ...v.keys.filter((k) => k.time !== time),
                          { time, pose: structuredClone(rig.pose), opacity: v.alpha, section: v.offset },
                        ].sort((a, b) => a.time - b.time),
                        sequence: false,
                      });
                    }}
                  >
                    Set {t * clipSeconds} s
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  const pose = structuredClone(rig.pose),
                    center = new Vector3().copy(pose.center);
                  const up = new Vector3().copy(pose.up).normalize();
                  const keys = Array.from({ length: 13 }, (_, i) => {
                    const eye = new Vector3()
                      .copy(pose.eye)
                      .sub(center)
                      .applyAxisAngle(up, (i * Math.PI) / 6)
                      .add(center);
                    return {
                      pose: { ...pose, eye },
                      section: v.offset,
                      opacity: v.alpha,
                      time: (i * clipSeconds) / 12,
                    };
                  });
                  clock.seek(0);
                  update({ sequence: true, keys });
                }}
              >
                Create 360° orbit
              </button>
              {v.keys.length > 1 && (
                <Check
                  label="Animate scene"
                  value={v.sequence}
                  onChange={(sequence) => {
                    clock.seek(0);
                    update({ sequence });
                  }}
                />
              )}
              {v.sequence && !state.timeline && view !== "Deformation" && (
                <>
                  <button type="button" onClick={() => state.playback.cycle(!state.playback.cycling)}>
                    {state.playback.cycling ? "Pause scene" : "Play scene"}
                  </button>
                  <MotionTransport playback={state.playback} pause={false} />
                </>
              )}
              {v.sequence && state.timeline && <small>Scene keys follow the recorded time range.</small>}
              {!!v.keys.length && (
                <button type="button" onClick={() => update({ keys: [], sequence: false })}>
                  Clear keys
                </button>
              )}
              </div>
            </details>
          )}
        </div>
      </details>
    </ResultSlot>
  );
}
