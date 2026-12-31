import { ResultSlot } from "./ResultsPanel";
import { InspectorCard } from "./InspectorCard";
import studyLimits from "../../optifem_studio/limits.json";
import { stages } from "./engineering";
import type { Model } from "./geometry";
import { revealRow } from "../vendor/scientific-studio";
import { MeshPresets, MeshQuality } from "./meshPanel";
import { ContextHelp } from "./contextHelp";
import { QuantityInput as NumberBox } from "./StudioControls";
export { NumberBox };
import { formatQuantity } from "./quantities";
import { Options } from "./options";
import { Promote } from "./bench";
import { bindDimension } from "./geometry";
import { solids } from "./parameters";
import { ReactNode, useEffect, useRef, useState } from "react";
import {
  Crosshair,
  Copy,
  Trash2,
  FlipHorizontal2,
  FlipVertical2,
  AlignCenterHorizontal,
  AlignCenterVertical,
  RotateCw,
  X,
} from "lucide-react";
import { adaptiveQuantity, supportsTime, Project, Selection, Result, Material, faces, title, numeric } from "./model";

export function MaterialSlope({fallback,value,set}:{fallback:number;value?:number;set:(v?:number)=>void}) {
  return <>
    <NumberBox label="Material α" unit="1/K" min={-1} max={1} value={value??fallback}
      help="Override the model resistivity slope at 293.15 K. Zero keeps this material fixed." onChange={set}/>
    {value!==undefined && <button onClick={()=>set()}>Use model slope</button>}
  </>;
}

export function ResistivitySlope({ value, set }: { value: number; set: (value: number) => void }) {
  return (
    <NumberBox
      label="Resistivity slope α"
      help="Default at 293.15 K. Material overrides take precedence. DC and heat iterate to a 0.0001 K cell temperature defect."
      unit="1/K"
      value={value}
      min={-1}
      max={1}
      onChange={set}
    />
  );
}
export function Choice({
  placeholder,
  help,
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: string;
  choices: Record<string, string>;
  placeholder?: string;
  help?: string;
  onChange: (v: string) => void;
}) {
  return (
    <Options help={help} label={label} caption={label} value={value} onPick={onChange}>
      {placeholder && (
        <option disabled value="">
          {placeholder}
        </option>
      )}
      {Object.entries(choices).map(([v, n]) => (
        <option key={v} value={v}>
          {n}
        </option>
      ))}
    </Options>
  );
}
export function HeatCapacity({lumped,set}:{lumped?:boolean;set:(value:boolean)=>void}) {
  return <Choice label="Heat capacity" value={lumped?"lumped":"consistent"}
    choices={{consistent:"Consistent",lumped:"Lumped"}}
    help="Lumping assigns heat capacity to nodes. Try it for transient temperature overshoot or undershoot, then compare refined solutions."
    onChange={v=>set(v==="lumped")}/>;
}

export function Check({
  label,
  value,
  onChange,
  help,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  help?: string;
}) {
  return (
    <label data-field={label} className="check" data-help={help}>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
export function Group({ name, children, help }: { name?: string; children: ReactNode; help?: string }) {
  return name ? (
    <InspectorCard className="group" title={name} help={help}>{children}</InspectorCard>
  ) : <section className="group" data-help={help}>{children}</section>;
}
export function Modal({ close, heading, children }: { close: () => void; heading: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const withHelp = ["Parameters", "Material library", "Equations", "Publish"].includes(heading);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal">
        <header>
          <h2>{heading}</h2>
          <button aria-label="Close dialog" onClick={close}>
            <X />
          </button>
        </header>
        {withHelp ? (
          <>
            <div className="dialog-content">{children}</div>
            <ContextHelp />
          </>
        ) : children}
      </div>
    </dialog>
  );
}
type Scalar = Exclude<keyof Material, "tensor" | "model" | "spectrum">;
export function PermittivityTensor({ tensor, change }: { tensor: number[][]; change: (next: number[][]) => void }) {
  const [error, warn] = useState("");
  return (
    <>
      <div className="tensor-components" data-help="Relative permittivity in the lab frame. Off-diagonal entries change both symmetric components.">
        {[[0, 0], [0, 1], [1, 1], [0, 2], [2, 2], [1, 2]].map(([i, j]) => {
          const label = "ε" + "xyz"[i] + "xyz"[j];
          return <NumberBox key={label} label={label} value={tensor[i][j]}
            help={i === j ? "Relative permittivity along " + "xyz"[i] + "." : "Also sets ε" + "xyz"[j] + "xyz"[i] + " to preserve symmetry."}
            onChange={(value) => {
              const next = structuredClone(tensor);
              next[i][j] = next[j][i] = value;
              const [[a, b, c], [, d, e], [, , f]] = next;
              // Positive leading principal minors are necessary and sufficient for a real symmetric tensor.
              if (!(a > 0 && a*d > b*b && a*(d*f-e*e) - b*(b*f-c*e) + c*(b*e-c*d) > 0)) {
                warn(label + " was restored. The tensor must stay positive definite.");
                return;
              }
              warn("");
              change(next);
            }} />;
        })}
      </div>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

function Medium({ mat, project, change }: { mat: Material; project: Project; change: (patch: Partial<Material>) => void }) {
  const { electric, heat, optical } = project.physics;
  function value(k: Scalar, label: string, unit: string) {
    if ((k === "n" && mat.model) || (mat.spectrum && (k === "n" || k === "loss")))
      return <div className="metric">{label}<b>{formatQuantity(mat[k] ?? 0, unit)}</b></div>;
    return <NumberBox label={label} unit={unit} value={mat[k] ?? (k === "capacity" ? 2e6 : 0)}
      min={k === "capacity" ? 1 : k === "loss" ? 0 : ["n", "k", "eps", "sigma"].includes(k) ? 1e-12 : undefined}
      onChange={v => change({ [k]: v })} />;
  }
  return (
    <>
      {optical && (
        <Group name="Optical properties">
          {mat.tensor ? (
            <PermittivityTensor tensor={mat.tensor} change={tensor => change({tensor})} />
          ) : (
            <>
              {mat.model && <p>{solids[mat.model]?.[0]}</p>}
              {value("n", "Refractive index", "")}
              {value("loss", "Extinction κ", "")}
              {(mat.model || mat.spectrum) && <button type="button"
                data-help="Replace the wavelength model with editable constants at the current wavelength. Undo restores the model."
                onClick={() => change({model: undefined, spectrum: undefined})}>Use constant values</button>}
            </>
          )}
        </Group>
      )}
      {electric !== "off" && (
        <Group name="Electrical properties">
          {electric === "static" && value("eps", "Permittivity", "εᵣ")}
          {electric === "current" && value("sigma", "Conductivity", "S/m")}
          {optical && value("r", "Pockels r₁₁", "pm/V")}
        </Group>
      )}
      {heat && (
        <Group name="Thermal properties">
          {value("k", "Thermal k", "W/m/K")}
          {(project.transient || project.composition?.duration!==undefined && project.composition.duration>0) && value("capacity", "Heat capacity", "J/m³/K")}
          {value("q", "Heat source", "W/m³")}
          {optical && value("dn", "dn/dT", "1/K")}
        </Group>
      )}
      {project.composition && <Group name="Coupled properties">
        <NumberBox label="Heat conversion" min={0} max={1} value={mat.conversion??1}
          help="Fraction of absorbed power deposited as heat here. Zero excludes the region from optical heat deposition."
          onChange={conversion=>change({conversion})}/>
        {project.composition.mechanics && <>
          <NumberBox label="Young modulus" unit="GPa" min={.000001} max={1e5} value={mat.young??70} onChange={young=>change({young})}/>
          <NumberBox label="Poisson ratio" min={-.99} max={.499} value={mat.poisson??.2} onChange={poisson=>change({poisson})}/>
          <NumberBox label="Thermal expansion" unit="µ/K" fixedUnit min={-1e5} max={1e5} value={mat.expansion??12} onChange={expansion=>change({expansion})}/>
        </>}
      </Group>}
      {!heat && !optical && electric === "off" && <p>Choose physics to see its material properties.</p>}
    </>
  );
}
type Edit = (fn: (p: Project) => void) => void;
type Props = {
  materialsOnly?: boolean;
  edge: number;
  p: Project;
  node: Selection;
  edit: Edit;
  remove: () => void;
  duplicate: () => void;
  result: Result | null;
};
export function Properties({ materialsOnly, edge, p, node, edit, remove, duplicate, result }: Props) {
  const physics = p.physics,
    study = p.study;
  if (materialsOnly) {
    const selected = (model: Project) => typeof node === "number" ? model.items[node].mat : model.bg;
    return <Medium project={p} mat={selected(p)} change={patch => edit(d => { Object.assign(selected(d), patch); })} />;
  }
  if (node === "domain")
    return (
      <Group name={p.items.length ? "Dimensions" : "Domain"}>
        {(["w", "h"] as const).map((k) => (
          <NumberBox
            key={k}
            label={k === "w" ? "Width" : "Height"}
            help="The domain is centered at (0, 0) and filled by the background. Enter a length such as 500 nm or 1 µm / 2."
            unit="µm"
            min={0.001}
            max={1e5}
            value={p[k]}
            binding={{parameters:p.parameters ?? "", set:source => edit(d => bindDimension(d, -1, "size", k === "w" ? 0 : 1, source))}}
            onChange={(v) => edit((d) => {
              if (d.domainBindings) delete d.domainBindings[k];
              d[k] = v;
            })}
          />
        ))}
      </Group>
    );
  if (typeof node === "number") {
    const s = p.items[node];
    if (!s) return null;
    const keys = s.kind === "circle" ? (["x", "y", "w"] as const) : (["x", "y", "w", "h"] as const);
    const labels = { x: "Center x", y: "Center y", w: s.kind === "circle" ? "Diameter" : "Width", h: "Height" };
    const bind = (draft: Project, key: typeof keys[number], source: string) =>
      bindDimension(draft, node, key === "x" || key === "y" ? "center" : "size", key === "x" || key === "w" ? 0 : 1, source);
    return (
      <>
        <Group name={title(s.kind)}>
          <input
            key={s.name}
            maxLength={40}
            aria-label="Object name"
            defaultValue={s.name}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            onBlur={(e) => {
              const value = e.target.value.trim();
              if (value && value !== s.name) edit((d) => (d.items[node].name = value));
            }}
          />
          {keys.map((k) =>
            s.bind?.[k] ? (
              <div key={k} className="metric">
                <span>{labels[k]} · {s.bind[k]}</span>
                <b>{formatQuantity(s[k], "µm")}</b>
              </div>
            ) : (
              <NumberBox
                key={k}
                label={labels[k]}
                value={s[k]}
                binding={{
                  parameters: p.parameters ?? "",
                  set: source => edit(d => bind(d, k, source)),
                }}
                unit="µm"
                min={k === "w" || k === "h" ? 0.000001 : -1e5}
                max={1e5}
                onChange={(v) =>
                  edit((d) => {
                    d.items[node][k] = v;
                    if (k === "w" && s.kind === "circle") d.items[node].h = v;
                  })
                }
              />
            ),
          )}
          <details className="advanced-settings" key={node}>
            <summary>Transform and combine <small>{s.op!=="layer" ? title(s.op) : ""}</small></summary>
          <div className="arrange">
            <button aria-label="Center horizontally" onClick={() => edit((d) => (d.items[node].x = 0))}>
              <AlignCenterHorizontal />
            </button>
            <button aria-label="Center vertically" onClick={() => edit((d) => (d.items[node].y = 0))}>
              <AlignCenterVertical />
            </button>
            <button
              aria-label="Reflect across y axis"
              onClick={() =>
                edit((d) => {
                  const a = d.items[node];
                  a.x = -a.x;
                  a.points = a.points.map(([x, y]) => [-x, y]);
                })
              }
            >
              <FlipHorizontal2 />
            </button>
            <button
              aria-label="Reflect across x axis"
              onClick={() =>
                edit((d) => {
                  const a = d.items[node];
                  a.y = -a.y;
                  a.points = a.points.map(([x, y]) => [x, -y]);
                })
              }
            >
              <FlipVertical2 />
            </button>
            <button
              aria-label="Rotate 90° clockwise"
              disabled={s.h + 2 * Math.abs(s.x) > p.w || s.w + 2 * Math.abs(s.y) > p.h || s.kind === "circle"}
              onClick={() =>
                edit((d) => {
                  const a = d.items[node];
                  [a.w, a.h] = [a.h, a.w];
                  a.points = a.points.map(([x, y]) => [y, -x]);
                })
              }
            >
              <RotateCw />
            </button>
          </div>
          <Promote
            source={p.parameters ?? ""}
            values={keys
              .map((k, axis) => ({
                axis,
                value: s[k],
                name: { w: "width", h: "height", x: "centerX", y: "centerY" }[k],
              }))
              .filter((v) => !s.bind?.[keys[v.axis]])}
            apply={(text, name, index) =>
              edit((d) => {
                d.parameters = text;
                bind(d, keys[index], name);
              })
            }
          />
          {node > 0 && (
            <Choice
              label="Combine"
              value={s.op}
              choices={{ layer: "New layer", union: "Union", subtract: "Subtract", intersect: "Intersect" }}
              onChange={(v) => edit((d) => (d.items[node].op = v as typeof s.op))}
            />
          )}
          </details>
          <div className="row">
            <button onClick={duplicate}>
              <Copy />
              Duplicate
            </button>
            <button onClick={remove}>
              <Trash2 />
              Delete
            </button>
          </div>
        </Group>
        {s.op !== "layer" && (
          <Group name="Combined region">
            <p>This shape modifies the preceding layer and shares its material.</p>
          </Group>
        )}
      </>
    );
  }
  if (p.equations && (node === "physics" || node === "boundary")) return null;
  if (node === "physics") return p.transient ? (
    <Group name="Initial temperature">
      <HeatCapacity lumped={p.transient.lumped} set={value=>edit(d=>{d.transient!.lumped=value})}/>
      <Choice label="Profile" value={p.transient.profile} choices={{uniform: "Uniform", pulses: "Two pulses"}}
        help="Two Gaussian spots add 100 K and 60 K to the base temperature at the start."
        onChange={v => edit(d => d.transient!.profile = v === "pulses" ? "pulses" : "uniform")} />
      <NumberBox label={p.transient.profile === "uniform" ? "Temperature" : "Base temperature"}
        unit="K" min={0} value={p.transient.initial} onChange={v => edit(d => d.transient!.initial = v)} />
    </Group>
  ) : null;
  if (node === "boundary")
    return (
      <>
        {(["electric", "heat"] as const).map((key) => {
          const heat = key === "heat";
          if (heat ? !physics.heat : physics.electric === "off") return null;
          return (
            <Group key={key} name={heat ? "Heat transfer" : "Electrical"}>
              {p.bc[key].map((c, i) => (
                <div data-condition={key+"-"+i} data-field={key+"-"+i} className={edge === i ? "face selected-face" : "face"} key={i} hidden={edge >= 0 && edge !== i}>
                  <Choice
                    label={faces[i]}
                    choices={{
                      free: "Insulated",
                      fixed: heat ? "Temperature" : "Potential",
                      flux: "Inward flux",
                      ...(heat ? { film: "Convection" } : {}),
                    }}
                    value={c.type}
                    onChange={(v) =>
                      edit((d) => {
                        const b = d.bc[key][i];
                        b.type = v as typeof c.type;
                        if (v === "film" && b.value <= 0) b.value = 10;
                        if (v === "fixed" && heat && !b.value) b.value = 293.15;
                      })
                    }
                  />
                  {c.type !== "free" && (
                    <NumberBox
                      help={c.type==="flux"?"Drag the orange edge arrows inward to increase flux. Drag outward to decrease or reverse it.":undefined}
                      label={c.type === "film" ? "Film h" : c.type === "fixed" ? "Value" : "Flux"}
                      value={c.value}
                      unit={
                        c.type === "film"
                          ? "W/m²/K"
                          : c.type === "fixed"
                            ? heat
                              ? "K"
                              : "V"
                            : heat
                              ? "W/m²"
                              : physics.electric === "static"
                                ? "C/m²"
                                : "A/m²"
                      }
                      onChange={(v) => edit((d) => (d.bc[key][i].value = v))}
                    />
                  )}
                  {c.type === "film" && (
                    <NumberBox
                      label="Ambient"
                      unit="K"
                      value={c.ambient}
                      min={0}
                      onChange={(v) => edit((d) => (d.bc[key][i].ambient = v))}
                    />
                  )}
                </div>
              ))}
            </Group>
          );
        })}
        {physics.optical && (
          <Group name="Optical walls" help="The right and top walls are fixed as perfect electric conductors.">
            {(["left", "bottom"] as const).map((k) => (
              <Choice
                key={k}
                label={title(k)}
                choices={{ pec: "Electric", magnetic: "Magnetic" }}
                value={p.bc[k] ?? "pec"}
                onChange={(v) => edit((d) => (d.bc[k] = v === "pec" ? null : "magnetic"))}
              />
            ))}
          </Group>
        )}
      </>
    );
  if (node === "mesh") {
    const subdivisions = p.adaptiveMesh && adaptiveQuantity(p) ? Math.max(2, p.featureResolution ?? 1) : p.featureResolution ?? 1;
    const optical = p.physics.optical && !p.equations;
    const budget = result?.opticalBudget;
    const canGrade = optical && p.items.every(item => item.kind === "rectangle" && item.op === "layer");
    const localSizing = p.items.some(item => (item.refinement ?? 1) > 1);
    const grading = p.layerGrading;
    const grid = result?.layerMesh;
    const resolutions = optical
      ? study.order === 3 ? [8, 16, 24, 36, 48] : study.order === 2 ? [12, 24, 36, 56, 80] : [24, 48, 80, 120, 160]
      : p.flow?.depth ? [12, 24, 40, 64, 96] : p.flow ? [24, 48, 96, 160, 224] : [24, 64, 128, 256, 384];
    return (
      <>
        <InspectorCard title="Grid settings" className="mesh-block group">
          <MeshPresets
            setAdaptive={enabled=>edit(d=>{
              delete d.qualityPasses;
              delete d.adaptiveStrips;
              if (enabled) {
                delete d.layerGrading;
                d.adaptiveMesh = true;
              } else delete d.adaptiveMesh;
            })}
            adaptive={adaptiveQuantity(p) ? !!p.adaptiveMesh : undefined}
            active={resolutions.indexOf(study.res)}
            blocked={resolutions.map(value => {
              const limit = result?.triangleLimit;
              const short = Math.min(p.w,p.h) / Math.max(p.w,p.h);
              const base = 2 * value * Math.max(4,Math.round(value * short));
              return limit && base > limit && value !== study.res
                ? `Base grid needs about ${base.toLocaleString("en-US")} triangles. Current limit is ${limit.toLocaleString("en-US")}.`
                : undefined;
            })}
            hints={resolutions.map((value) => "Set resolution to " + value + ".")}
            apply={(i) => edit((d) => {
              delete d.qualityPasses; delete d.adaptiveStrips;
              d.study.res = resolutions[i];
            })}
          />
          {p.adaptiveMesh && adaptiveQuantity(p) && <div data-help="Compare successive meshes. Track modes by overlap, check deterministic paths and detector times, and test transient results on finer time steps.">
            <small>{adaptiveQuantity(p)}</small>
            <NumberBox label="Maximum meshes" integer min={3} max={studyLimits.refinementMax} value={p.adaptiveLevels ?? 4} onChange={v => edit(d => { d.adaptiveLevels = v; })}/>
            <AccuracyTarget value={p.adaptiveTarget ?? 1} onChange={target => edit(d => { d.adaptiveTarget = target; })}/>
          </div>}
          <NumberBox
            label="Resolution"
            help={p.flow?.wake ? "Sets the number of intervals along the channel. A finer grid resolves smaller gaps and requires more time steps." : "Increase resolution for a finer mesh. Red cells have quality below 0.1."}
            integer
            min={4}
            max={optical ? studyLimits.opticalResolutionMax : studyLimits.scalarResolutionMax}
            value={study.res}
            onChange={(v) => edit((d) => { delete d.adaptiveMesh; delete d.qualityPasses; delete d.adaptiveStrips; d.study.res = v; })}
          />
          {!grading && <Choice
            label="Feature spacing"
            help={`Allow at least ${subdivisions} interval(s) between projected edges and curve anchors. Red cells have quality below 0.1.`}
            value={String(subdivisions)}
            choices={{ 1: "Standard", 2: "Fine", 3: "Extra fine" }}
            onChange={(v) => edit((d) => { delete d.qualityPasses; delete d.adaptiveStrips; if (+v === 1) delete d.adaptiveMesh; d.featureResolution = +v; })}
          />}
          {(grading || (canGrade && !localSizing)) && <Check
            label="Grade horizontal layers"
            help="Use a fixed grid with thinner rows at both walls and each horizontal interface. Replaces adaptive refinement and feature spacing."
            value={!!grading}
            onChange={enabled => edit(d => {
              if (enabled) {
                delete d.qualityPasses;
                delete d.adaptiveStrips;
                delete d.adaptiveMesh;
                delete d.featureResolution;
                d.layerGrading = {growth: 1.3, layers: 4};
              } else delete d.layerGrading;
            })}
          />}
          {canGrade && localSizing && !grading && <p>Reset local refinement to 1× to grade horizontal layers.</p>}
          {grading && (!canGrade || localSizing) && <p className="warn">Turn off grading or use optical modes with rectangular layers and no local refinement.</p>}
          {grading && <>
            <NumberBox label="Row growth" min={1} max={2} value={grading.growth}
              help="Ratio between successive row heights toward the middle of each layer. Use 1 for uniform rows within each layer."
              onChange={v => edit(d => { d.layerGrading!.growth = v; })}/>
            <NumberBox label="Steps per side" integer min={1} max={8} value={grading.layers}
              help="Maximum growth steps from each face. Short layers stop growing when the two sides meet."
              onChange={v => edit(d => { d.layerGrading!.layers = v; })}/>
            {grid && <>
              <div className="metric">Intervals (X × Y)<b>{grid.shape.join(" × ")}</b></div>
              <div className="metric" data-help="Smallest and largest row heights measured on the generated mesh.">
                Row heights<b>{numeric(grid.minNm, 3)} – {numeric(grid.maxNm, 3)} nm</b>
              </div>
            </>}
          </>}
        </InspectorCard>
        {(
          <Group name="Resource limits">
            {result?.scalarBudget && <>
              <div className="metric">Scalar unknowns<b>{result.scalarBudget.unknowns.toLocaleString("en-US")}</b></div>
              <div className="metric">Estimated RAM<b>{result.scalarBudget.estimatedMiB.toLocaleString("en-US")} / {result.scalarBudget.limitMiB.toLocaleString("en-US")} MiB</b></div>
              <div className="metric">Triangle budget<b>{result.triangleLimit?.toLocaleString("en-US")}</b></div>
              {result.scalarBudget.fallback && <p>RAM unavailable. Assuming 2 GiB.</p>}
            </>}
            {budget && <>
              <div className="metric" data-help="Estimated peak memory per job, including room for the solver and field data.">
                Estimated RAM <b>{budget.estimatedMiB.toLocaleString("en-US")} / {budget.limitMiB.toLocaleString("en-US")} MiB</b>
              </div>
              {budget.seconds != null && <div className="metric" data-help="Approximate single-thread optical solve time based on a silicon strip benchmark. Geometry, convergence and hardware affect runtime.">
                Estimated solve <b>{budget.seconds < 1 ? "<1 s" : budget.seconds < 60 ? Math.round(budget.seconds) + " s" : numeric(budget.seconds / 60, 2) + " min"}</b>
              </div>}
              <div className="metric">Triangle budget <b>{result?.triangleLimit?.toLocaleString("en-US")}</b></div>
              {budget.estimatedMiB >= budget.limitMiB * 0.85 && <p role="status">Near the memory budget. Close other jobs before solving.</p>}
              {budget.fallback && <p>RAM unavailable. Assuming 2 GiB.</p>}
            </>}
            <NumberBox label="Available RAM share" unit="%" min={5} max={80} value={p.ramPercent ?? 40}
              help={"Use 5–80% of available RAM per job. Default 40%." + (budget ? " At preview: " + budget.availableMiB.toLocaleString("en-US") + " MiB available." : "")}
              onChange={value => edit(d => { if (value === 40) delete d.ramPercent; else d.ramPercent = value; })} />
          </Group>
        )}
        {result && <MeshQuality model={p} result={result}
          unavailable={grading ? "Reduce row growth or increase resolution to improve slender triangles." : (p.qualityPasses ?? 0) >= 8 ? "Eight passes reached. Change the base mesh density to start again." : undefined}
          refine={() => edit(d => { d.qualityPasses = (d.qualityPasses ?? 0) + 1; })} />}
        {result?.refinement && <div className="metric" data-help={result.refinement.quantity + " · target " + result.refinement.tolerance + "% over two refinements"}>
          {result.refinement.history.length} meshes<b>{result.refinement.reason}</b>
        </div>}
      </>
    );
  }
  if (node === "study" && supportsTime(p)) return null;
  if (node === "study")
    return (
      <>
      <Group name={physics.optical ? "Mode search" : "Solver settings"}>
        {physics.optical ? (
          <>
            <NumberBox
              label="Wavelength"
              unit="nm"
              min={1}
              value={study.wavelength}
              onChange={(v) => edit((d) => (d.study.wavelength = v))}
            />
            {!p.composition && <Check
              label="Bent guide with PML"
              help="The bend faces +X. Vary the domain size and absorbing layer (PML) thickness to check attenuation."
              value={!!p.bend}
              onChange={(v) =>
                edit((d) => {
                  if (v) d.bend = { radius: 5, absorber: Math.min(p.w, p.h) * 0.15 };
                  else delete d.bend;
                })
              }
            />}
            {p.bend && (
              <>
                <NumberBox
                  label="Bend radius"
                  unit="mm"
                  min={0.001}
                  value={p.bend.radius}
                  onChange={(v) => edit((d) => (d.bend!.radius = v))}
                />
                <NumberBox
                  label="PML thickness"
                  unit="µm"
                  min={0.0001}
                  value={p.bend.absorber}
                  onChange={(v) => edit((d) => (d.bend!.absorber = v))}
                />
              </>
            )}
            <NumberBox
              label="Modes"
              min={1}
              max={studyLimits.modeMax}
              integer
              value={study.count}
              onChange={(v) => edit((d) => (d.study.count = v))}
            />
            <details className="advanced-settings">
              <summary>Advanced settings <small>{["", "Linear", "Quadratic", "Cubic"][study.order]} order</small></summary>
              <NumberBox
                label="Target index"
                help="Set the index near the desired mode. Zero uses 97% of the largest active index."
                min={0}
                max={100}
                value={study.target}
                onChange={(v) => edit((d) => (d.study.target = v))}
              />
              <Choice
                label="Field order"
                help="Higher orders resolve smoother fields with more unknowns per triangle. Check mode splitting on successive meshes."
                choices={result?.opticalOrders?.includes(3) || study.order===3 ? {1:"Linear",2:"Quadratic",3:"Cubic"} : {1:"Linear",2:"Quadratic"}}
                value={String(study.order)}
                onChange={(v) => edit((d) => (d.study.order = Number(v)))}
              />
            </details>
          </>
        ) : (
          <div className="metric">Solution <b>Stationary</b></div>
        )}
      </Group>
      </>
    );
  return null;
}

type Quantity = { name: string; unit: string };
export function ProbeActions({min, max, locate, active, toggle, help}: {
  min: number;
  max: number;
  locate?: (value: number) => void;
  active: boolean;
  toggle?: () => void;
  help?: string;
}) {
  if (!toggle && !locate) return null;
  return <div className="probe-actions">
    {toggle && <button aria-pressed={active} onClick={toggle}
      data-help={help ?? "Pick one point on the field. Press Escape to cancel."}>
      <Crosshair /> Place probe
    </button>}
    {locate && [min, max].map((value, i) => (
      <button key={i} onClick={() => locate(value)} data-help="Place a probe at this extreme of the displayed field across the full domain.">
        {i ? "Probe maximum" : "Probe minimum"}
      </button>
    ))}
  </div>;
}

export function ResultFields({
  optics,
  model, points, cells, balances,
  fields,
  label,
  run,
  index,
  select,
  field,
  min,
  max,
}: {
  model: Model;
  balances: import("./model").Result | import("./solid").VolumeResult;
  points: number[][];
  cells: number[][];
  optics: import("./results/EMControls").EMControls;
  fields: Quantity[];
  label: string;
  run: number;
  index: number;
  select: (next: number) => void;
  field: Quantity & {values:number[]};
  min: number;
  max: number;
}) {
  const [diagram, toggle] = useState(false);
  const options = optics.options ?? [];
  const [query, search] = useState("");
  useEffect(() => search(""), [run]);
  const searchable = options.length > 5;
  const term = searchable ? query.trim().toLowerCase() : "";
  const visible = term ? options.filter(({index, label}) =>
    [label, fields[index].name, fields[index].unit].some(value => value?.toLowerCase().includes(term))
  ) : options;
  const links = stages(model,fields);
  const workflow = diagram && links.length>0;
  const defects=balances.temperatureDefects ?? ("couplingDefects" in balances ? balances.couplingDefects : undefined);
  const power=workflow && balances.metrics.find(([name])=>/^(Joule power|Absorbed power)( |$)/.test(name));
  const [playingPath,playPath]=useState(false);
  const stepIndex=links.findIndex(link=>link.index===index);
  const nextField=links[stepIndex+1]?.index;
  const chooseField=useRef(select);
  chooseField.current=select;
  useEffect(()=>playPath(false),[workflow,run]);
  useEffect(()=>{
    if(!playingPath || !workflow)return;
    const timer=setTimeout(()=>{
      if(nextField===undefined)playPath(false);
      else chooseField.current(nextField);
    },1800);
    return ()=>clearTimeout(timer);
  },[playingPath,workflow,nextField,index,run]);
  const temperature = field.name==="Temperature" && field.unit==="K";
  const hottest = temperature && min!==max ? field.values.indexOf(max) : -1;
  const position = hottest<0 ? undefined : model.format===3 ? points[hottest] :
    cells[hottest]?.reduce((sum,id)=>[sum[0]+points[id][0]/3,sum[1]+points[id][1]/3],[0,0]);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = list.current;
    const active = box?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (!box || !active) return;
    revealRow(box, active);
  }, [index, run, workflow, term]);
  return (
    <>
    <ResultSlot name="field">
      <label className="plot-field">
        <span>Field <small>Run {run}</small></span>
        <select aria-label={label} value={options.find(option=>option.active)?.index??index}
          onChange={event=>{toggle(false);search("");select(Number(event.target.value))}}>
          {!options.some(option=>option.active||option.index===index)&&<option value={index}>{field.name}</option>}
          {options.map(option=><option key={option.index} value={option.index}>
            {option.label}{fields[option.index].unit && option.label===fields[option.index].name?" · "+fields[option.index].unit:""}
          </option>)}
        </select>
      </label>
      {optics.panel}
    </ResultSlot>
    {(links.length>0 || searchable) && <InspectorCard expanded={false} className="result-fields" tone="field" title={links.length ? "Fields and coupling" : "Browse fields"} status={options.length}>
      {links.length > 0 && <span className="path-choice">
          <button aria-pressed={!workflow} onClick={()=>toggle(false)}>Fields</button>
          <button aria-pressed={workflow} onClick={()=>toggle(true)} data-help="Inspect the fields passed between physics models in this run.">Coupling</button>
      </span>}
      {workflow ? <>
        <button className="play-coupling" onClick={()=>{
          if(!playingPath)select(links[0].index);
          playPath(!playingPath);
        }} title="Step through saved fields in transfer order. This is not a time simulation.">
          {playingPath?"Stop playback":"Play solved fields"} · {stepIndex+1}/{links.length}
        </button>
        {power && <small>{power[0]} · {typeof power[1]==="number"?numeric(power[1],5):power[1]}</small>}
        {!!defects?.length && <details className="feedback-history">
          <summary>{defects.length} feedback iterations · {defects[defects.length-1].toExponential(2)}{balances.temperatureDefects?" K":""}</summary>
          <small>{balances.temperatureDefects?"Temperature defect (K)":"Refractive index change"} per iteration</small>
          <ol>{defects.map((value,i)=><li key={i}>{value.toExponential(4)}</li>)}</ol>
        </details>}
        {balances.heatImbalance!==undefined && <small>Heat imbalance · {balances.heatImbalance.toPrecision(3)}%</small>}
        {balances.currentImbalance!==undefined && <small>Current imbalance · {balances.currentImbalance.toPrecision(3)}%</small>}
        <div className="physics-path" role="group" aria-label="Coupled fields">
        {links.map(({index:i,from,loop},step)=><button key={i} aria-pressed={index===i} onClick={()=>{playPath(false);select(i)}}
          data-help={from+" · Show "+fields[i].name+" in the viewport."}>
          <span aria-hidden="true">{loop?"↺":step===0?"●":from==="Electro-optic input" || from==="External source"?"＋":"↓"}</span>
          <span><small>{from}</small>{fields[i].name}</span>
        </button>)}
      </div></> : <>
      {searchable && <div className="field-search">
        <input type="search" aria-label="Filter fields" placeholder="Find a field or unit" value={query}
          onChange={event => search(event.target.value)} />
        <small role="status">{visible.length} / {options.length}</small>
      </div>}
      {!visible.length && term && <p>No matching fields. Showing {field.name}.</p>}
      {(!optics.panel || options.length>1) && <div ref={list} className="field-list" role="group" aria-label={label}>
        {visible.map(({index:i,label:title,active}) => {
          const quantity=fields[i];
          const content = (
            <>
              <span>{title}</span>
              <small>{title===quantity.name ? quantity.unit : ""}</small>
            </>
          );
          return fields.length === 1 ? (
            <div key={i}>{content}</div>
          ) : (
            <button
              key={i}
              aria-pressed={active}
              data-help={quantity.name === "Flux jump indicator" ? "Normal flux mismatch relative to the strongest element on this mesh. This is a refinement guide, not an error percentage." : undefined}
              onClick={() => {
                if (index !== i) select(i);
              }}
            >
              {content}
            </button>
          );
        })}
      </div>}
      </>}
      {workflow && !links.some(link=>link.index===index) && <strong>{field.name}</strong>}
      </InspectorCard>}
      {field.name !== fields[index]?.name && field.name !== optics.field?.name && (
        <strong className="difference-name">
          {field.name} · {field.unit}
        </strong>
      )}
      {position && <small className="reading" data-help="Coordinates locate the hottest displayed cell center in 2D or vertex in 3D.">
        Hotspot · {position.map(v=>numeric(v,4)).join(", ")} µm
      </small>}
      {temperature && min<0 && <p className="reading" role="alert">Below absolute zero. Check temperature units, sources and boundary conditions.</p>}
    </>
  );
}

export function AccuracyTarget({value,onChange}:{value:number;onChange:(target:number)=>void}) {
  return <>
    <div className="accuracy-target" role="group" aria-label="Accuracy presets">
      {Object.entries({Preview:5,Standard:1,High:0.1,Research:0.01}).map(([name,target])=>
        <button key={name} aria-pressed={target===value} data-help={"Target "+target+"% over two mesh changes. Edit Change target for a custom value."} onClick={()=>onChange(target)}>{name}</button>)}
    </div>
    <NumberBox label="Change target" min={0.001} max={25} unit="%" fixedUnit value={value} onChange={onChange}/>
  </>;
}
