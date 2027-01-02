import { profileOptions } from "./plotOptions";
import { fittedDomain } from "./solid";
import { ScientificPlot } from "../vendor/scientific-plot/plots";
import studyLimits from "../../optifem_studio/limits.json";
import { InspectorCard } from "./InspectorCard";
import { LocalRefinement, MeshSlot } from "./StudioInspector";
import { StudyModes, supportsVolumeTime } from "./StudyModes";
import { formatIntegral, formatQuantity } from "./quantities";
import { parameterInputs } from "./parameters";
import { MeshPresets } from "./meshPanel";
import { Options } from "./options";
import { useState, useMemo, useRef, useEffect } from "react";
import { Box, Square, Triangle, Minus, Plus, RotateCcw } from "lucide-react";
import { NumberBox, Choice, Group, Check, HeatCapacity } from "./controls";
import {
  BoundaryTarget,
  FaceMode,
  Volume,
  VolumeSelection,
  VolumeEdit,
  Contact,
  VolumeResult,
  Vec,
  Scalar,
} from "./solid";
import {
  largeScalarMesh,
  prepare,
  exterior,
  boundary,
  contactNames,
  contactSummary,
  contactLayer,
  contacts,
  namedPlanes,
  faces,
  Run,
  meshSeries,
  convergenceRows,
  peakLabel,
  rescaleGrid,
  wavelengthGrid,
  scatteringCheck,
} from "./project3";
import { color, numeric, download } from "./model";
import { interpolate, DisplayField } from "./tetra";
export function Boundaries({
  p,
  r,
  edit,
  contact,
  pick,
  scope,
  method,
  setPicking,
  mark,
}: {
  p: Volume;
  r: VolumeResult | null;
  edit: VolumeEdit;
  contact: Contact;
  pick: (key: Contact) => void;
  scope: number;
  method: FaceMode | null;
  setPicking: (selection: { scope: number; method: FaceMode | null } | null) => void;
  mark: (value: BoundaryTarget) => void;
}) {
  const layers = p.items.filter((s) => s.op === "layer");
  const layer = layers[scope - 1];
  const unique = layer?.name && layers.filter((s) => s.name === layer.name).length === 1;
  const planes = layer ? (unique ? namedPlanes(layer) : {}) : faces;
  const value = boundary(p, contact);
  const side =
    typeof value === "string" ? !layer && value : "plane" in value && layer && contactLayer(p, value) === layer && value.plane;
  const keys = contacts(p);
  const domain = fittedDomain(p);
  return (
    <Group name="Boundary conditions">
      {keys.map((k) => {
        const summary = contactSummary(p, k, r?.meshId);
        const label = (
          <>
            <i style={{ background: { terminal: "#faa954", ground: "#44cbbc", sink: "#599eff" }[k] }} />
            <span>
              {k === "terminal" ? "Terminal bias" : contactNames[k]}
              <small>{summary}</small>
            </span>
          </>
        );
        return (
          <div
            className="bc3"
            data-condition={k}
            data-field={k}
            key={k}
            data-active={keys.length > 1 && contact === k}
            onFocus={(event) => {
              if (event.target.tagName === "INPUT" && contact !== k) pick(k);
            }}
          >
            {keys.length > 1 && (!domain || domain.studies) ? (
              <button
                aria-pressed={contact === k}
                onClick={() => pick(k)}
                data-help={"Choose the surface for " + contactNames[k].toLowerCase() + " below."}
              >
                {label}
              </button>
            ) : (
              <div>{label}</div>
            )}
            {k === "terminal" ? (
              <NumberBox
                label={p.ac ? "Peak voltage" : "Terminal bias"}
                unit="V"
                value={p.voltage}
                help="Set the potential on the terminal relative to ground."
                onChange={(v) =>
                  edit((d) => {
                    d.voltage = v;
                  })
                }
              />
            ) : k === "sink" ? (
              <NumberBox
                label="Heat sink temperature"
                unit="K"
                value={p.temperature}
                min={0}
                help="Hold the selected heat sink surface at this temperature in kelvin."
                onChange={(v) =>
                  edit((d) => {
                    d.temperature = v;
                  })
                }
              />
            ) : (
              <span className="ground-value" data-help="Ground fixes the reference potential at zero volts.">
                0 V
              </span>
            )}
          </div>
        );
      })}
      {domain?.studies && <>
        {keys.includes("terminal") && <Choice label="Terminal surface"
          help="The other surface is grounded. Switching the terminal reverses the bias."
          choices={domain.faces as Record<string,string>} value={String(boundary(p,"terminal"))}
          onChange={terminal => edit(d => {
            d.contacts = {terminal, ground:Object.keys(domain.faces).find(face=>face!==terminal)};
          })}/>}
        {keys.includes("sink") && <Choice label="Heat sink surface"
          choices={domain.faces as Record<string,string>} value={p.sink}
          onChange={face=>edit(d=>{d.sink=face})}/>}
        {p.structural && <Choice label="Fixed face" value={p.structural.clamp}
          help="Hold this surface at zero displacement during thermal expansion. It can differ from the heat sink."
          choices={domain.faces as Record<string,string>}
          onChange={face=>edit(d=>{d.structural!.clamp=face})}/>}
      </>}
      {layers.length > 0 && (
        <Choice
          label="Region"
          value={String(scope)}
          choices={{ 0: "Domain", ...Object.fromEntries(layers.map((s, i) => [i + 1, s.name])) }}
          onChange={(v) => setPicking({ scope: +v, method: layers[+v - 1]?.kind === "sphere" ? null : "flat" })}
        />
      )}
      {!domain && <div className="boundary-options" role="group" aria-label="Apply boundary to">
        <strong>Apply boundary to</strong>
        {layer && (
          <button
            aria-pressed={method === "surface"}
            disabled={!unique}
            data-help="Assign the full boundary of this solid, including interfaces. The selection follows mesh refinement."
            onClick={() => mark({ body: layer.name, surface: true })}
          >
            <Box size={16} />
            Entire surface
          </button>
        )}
        {layer && !unique && <small>Give this solid a unique name to assign its entire surface.</small>}
        {layer?.kind !== "sphere" && (
          <button
            aria-pressed={method === "flat"}
            data-help="Choose a side or click a flat face in the model."
            onClick={() => setPicking({ scope, method: "flat" })}
          >
            <Square size={16} />
            Flat face
          </button>
        )}
        {method === "flat" && Object.keys(planes).length > 0 && (
          <div className="boundary-sides">
            {Object.entries(planes).map(([plane, text]) => (
              <button
                key={plane}
                aria-pressed={side === plane}
                onClick={() => mark(layer ? { body: layer.name, plane } : plane)}
              >
                {text}
              </button>
            ))}
          </div>
        )}
        <button
          disabled={!r}
          aria-pressed={method === "triangles"}
          data-help="Click a triangle on the mesh. Shift-click to add or remove triangles. Reselect after remeshing."
          onClick={() => setPicking({ scope, method: "triangles" })}
        >
          <Triangle size={16} />
          Individual triangles
        </button>
      </div>}
      {!domain && p.contacts && Object.keys(p.contacts).length > 0 && (
        <button
          onClick={() => {
            setPicking(null);
            edit((d) => delete d.contacts);
          }}
        >
          Reset surfaces
        </button>
      )}
    </Group>
  );
}
export function Sizing({
  limit, limitReason,
  adaptiveMetric,
  p,
  edit,
  targets,
  selected,
  select,
  checking,
  notice,
}: VolumeSelection & {
  limit?: number;
  limitReason?: string;
  adaptiveMetric?: string;
  targets?: number[];
  checking: boolean;
  notice: { region?: number; message: React.ReactNode; limited: boolean } | null;
}) {
  const scalable = largeScalarMesh(p);
  const maxIntervals = 2147483647;
  const steps = p.order === 2 ? [3, 4, 5, 6, 8] : [5, 6.5, 8, 10, 12];
  const domain = fittedDomain(p);
  const grids: Vec[] = domain?.levels.map(level => level.grid) ?? (
    p.physics === "scattering"
      ? steps.map((n) => wavelengthGrid(p, n))
      : p.physics === "wave"
        ? [
            [3, 3, 12],
            [5, 5, 20],
            [6, 6, 28],
            [7, 7, 32], [8, 8, 40],
          ]
        : scalable ? [
            [16, 12, 10],
            [24, 18, 16],
            [40, 32, 26],
            [64, 52, 48], [80, 64, 60],
          ] : [
            [8, 6, 6],
            [16, 12, 10],
            [24, 18, 14],
            [28, 22, 18], [32, 28, 22],
          ]);
  const spacing = Math.max(...p.size.map((v, i) => v / p.grid[i]));
  const overrides = p.items.filter((s) => s.meshSize).length;
  const layers = p.items.filter((s) => s.op === "layer");
  return (
    <fieldset className="mesh-sizing" disabled={checking} aria-busy={checking}>
      <InspectorCard className="mesh-block" title="Grid settings">
        <MeshPresets
          setAdaptive={enabled=>edit(d=>{
            if (enabled) {
              d.adaptiveTarget=1;
              d.featureSizing=true;
            } else {
              delete d.adaptiveTarget;
              delete d.featureSizing;
            }
          })}
          adaptiveUnavailable={domain ? "This geometry uses prebuilt meshes. Adaptive refinement requires a generated mesh." : undefined}
          adaptive={!domain && adaptiveMetric ? !!p.adaptiveTarget : undefined}
          active={
            !domain && p.physics === "scattering"
              ? steps.findIndex((n) => p.waveSteps === n)
              : grids.findIndex((grid) => grid.every((n, k) => p.grid[k] === n))
          }
          blocked={grids.map(([x,y,z],i) => {
            const shell = p.physics === "scattering" ? 2*(p.shell ?? 2) : 0;
            const cells = domain?.levels[i].cells ?? (x+shell)*(y+shell)*(z+shell+(p.physics==="wave"?p.pml:0))*6;
            return limit && cells > limit
              ? `Needs ${domain ? "" : "at least "}${cells.toLocaleString("en-US")} tetrahedra. Limit: ${limit.toLocaleString("en-US")}${limitReason ? " ("+limitReason+")" : ""}.`
              : undefined;
          })}
          hints={grids.map((grid, i) => domain ? domain.levels[i].cells.toLocaleString("en-US") + " tetrahedra" :
            p.physics === "scattering"
              ? steps[i] + " intervals per host wavelength."
              : "Use " + grid.join(" × ") + " base intervals. Local spacings scale with the grid.",
          )}
          apply={(i) =>
            edit((d) => {
              rescaleGrid(d, grids[i]);
              if (!domain && d.physics === "scattering") d.waveSteps = steps[i];
            })
          }
        />
        {notice && notice.region === undefined && (
          <MeshSlot presets><small className="mesh-note" role="status">{notice.message}</small></MeshSlot>
        )}
        {!domain && p.physics === "scattering" && (
          <>
            <NumberBox
              label="Steps / host λ"
              help="Track wavelength and background index. Automatic refinement adapts to curvature and material wavelength."
              min={2}
              max={24}
              value={p.waveSteps ?? +(p.wavelength / (p.bg.n * spacing)).toPrecision(4)}
              onChange={(v) => edit((d) => (d.waveSteps = v))}
            />
            {!p.waveSteps && <p>Manual grid.</p>}
          </>
        )}
        {p.adaptiveTarget && <NumberBox label="Maximum meshes" integer min={3} max={studyLimits.refinementMax} value={p.adaptiveLevels ?? 4} onChange={v => edit(d => { d.adaptiveLevels = v; })}/>}
        {p.physics !== "scattering" && <NumberBox label="Available RAM share" unit="%" min={5} max={80}
          help="Sets the memory allowance for one job. Increase mesh density separately to use more elements."
          value={p.ramPercent ?? 40} onChange={v => edit(d => { d.ramPercent = v; })}/>}
        {!domain && <>
        <NumberBox
          label="Target spacing"
          help={p.physics === "wave"
            ? "Reduce spacing and check that reflection and transmission stay stable."
            : "Set the base cell size. Smaller spacing increases the number of elements."}
          unit="µm"
          min={Math.max(...p.size) / maxIntervals}
          value={+spacing.toPrecision(6)}
          onChange={(v) =>
            edit((d) =>
              rescaleGrid(d, d.size.map((s) => Math.min(maxIntervals, Math.max(2, Math.ceil(s / v - 1e-6)))) as Vec),
            )
          }
        />
        {(p.physics === "wave" || p.physics === "scattering") && (
          <p>
            {numeric(p.wavelength / Math.max(p.bg.n, ...p.items.map((s) => s.mat.n)) / spacing, 3)} base steps per
            shortest wavelength
          </p>
        )}
        <fieldset className="geometry-vector mesh-axes">
          <legend>Axis intervals</legend>
          {["x", "y", "z"].map((axis, i) => (
            <NumberBox
              key={axis}
              label={"N" + axis}
              shortLabel={axis.toUpperCase()}
              help={"Number of base intervals along " + axis.toUpperCase() + "."}
              integer
              min={2}
              max={maxIntervals}
              value={p.grid[i]}
              onChange={(v) =>
                edit((d) => {
                  delete d.waveSteps;
                  d.grid[i] = v;
                })
              }
            />
          ))}
        </fieldset>
        </>}
      </InspectorCard>
      {!domain && p.physics !== "wave" && p.physics !== "scattering" && (
        <InspectorCard className="mesh-block" title="Features and layers">
          {!(adaptiveMetric && p.adaptiveTarget) && <Check label="Resolve fine features" value={!!p.featureSizing}
            help="Resolve planar gaps and thin extrusions along their normal. Refine curved interfaces and gaps between spheres. Skip mesh smoothing when wall layers are active."
            onChange={enabled => edit(d => { d.featureSizing = enabled; })} />}
          <Check label="Wall layers" value={!!p.wallLayers}
            help="Stack tetrahedral layers along the wall normal. Each layer grows by 40% toward the interior."
            onChange={enabled => edit(d => {
              if (enabled) d.wallLayers = {face:"z_min",first:+(d.size[2]/d.grid[2]/4).toPrecision(6),count:3};
              else delete d.wallLayers;
            })} />
          {p.wallLayers && <>
            <Choice label="Wall" choices={faces} value={p.wallLayers.face} onChange={face => edit(d => { d.wallLayers!.face = face; })} />
            <NumberBox label="First thickness" unit="µm" min={1e-9} value={p.wallLayers.first}
              onChange={first => edit(d => { d.wallLayers!.first = first; })} />
            <NumberBox label="Layers" integer min={1} max={12} value={p.wallLayers.count}
              onChange={count => edit(d => { d.wallLayers!.count = count; })} />
          </>}
        </InspectorCard>
      )}
      {!domain && <LocalRefinement items={p.items} selected={selected} select={select}>
        {overrides > 0 && <small>{overrides} {overrides === 1 ? "override" : "overrides"}</small>}
          {p.items.map((solid, i) => {
            if (selected !== i) return null;
            // Axis-aligned boxes have no extra automatic target. Start at the base spacing.
            const target = solid.meshSize || targets?.[i] || spacing;
            const pending = !solid.meshSize && targets?.[i] === undefined;
            const coarser = +Math.min(1e4, spacing, target * 1.25).toPrecision(12);
            const finer = +(target / 1.25).toPrecision(12);
            const waiting = pending || checking ? "Waiting for the mesh preview to calculate local spacing." : "";
            const lowerLimit = waiting || (coarser <= target
              ? target >= 1e4 ? "Maximum local spacing reached (10 mm)." : "Already at the base mesh spacing. Choose a coarser base mesh for larger cells."
              : "");
            const upperLimit = waiting || (finer < 1e-6 ? "The next step would go below the minimum spacing of 1 pm."
              : notice?.region === i && notice.limited ? "Mesh budget reached. Coarsen another region or the base grid to allow more refinement." : "");
            return (
              <div className="refinement" role="group" aria-label={solid.name + " refinement"} key={i}>
                <button
                  className="mesh-region"
                  aria-pressed={selected === i}
                  data-help="Highlight this part in the Elements view."
                  onClick={() => select(selected === i ? -1 : i)}
                >
                  {solid.op === "layer" && (
                    <i style={{ background: selected === i ? "#f6b95e" : color(layers.indexOf(solid) * 2) }} />
                  )}
                  {solid.name}
                </button>
                {!!solid.meshSize && (
                  <button
                    aria-label={"Reset " + solid.name + " to automatic sizing"}
                    data-help="Remove the local override and restore automatic sizing."
                    onClick={() =>
                      edit((d) => {
                        delete d.items[i].meshSize;
                      }, i)
                    }
                  >
                    <RotateCcw />
                  </button>
                )}
                <div className="refinement-steps">
                  <button
                    aria-label={"Less refinement for " + solid.name}
                    data-help={lowerLimit || "Increase local spacing by up to 25%, limited by the base spacing."}
                    disabled={!!lowerLimit}
                    onClick={() => edit((d) => (d.items[i].meshSize = coarser), i)}
                  >
                    <Minus />
                  </button>
                  <output className={solid.meshSize ? "manual" : ""}>
                    {!solid.meshSize && <small className={pending ? "" : "mesh-auto"}>Auto</small>}
                    {!pending && <span>{formatQuantity(target,"µm",4)}</span>}
                  </output>
                  <button
                    aria-label={"More refinement for " + solid.name}
                    data-help={upperLimit || "Reduce spacing by up to 20%. Studio checks the mesh budget before applying a change."}
                    disabled={!!upperLimit}
                    onClick={() => edit((d) => (d.items[i].meshSize = finer), i)}
                  >
                    <Plus />
                  </button>
                </div>
                {notice?.region === i && (
                  <small className="mesh-note" role="status">
                    {notice.message}
                  </small>
                )}
              </div>
            );
          })}
      </LocalRefinement>}
    </fieldset>
  );
}
export type StudyKind = "single" | "sweep" | "convergence" | "sensitivity" | "pml" | "optimization";
export type Series = { kind: StudyKind; second?:{key:string;start:number;end:number;count:number}; objective?:string; goal?:"min"|"max"; robust?:boolean; key: string; start: number; end: number; count: number };
export function parameters(p: Volume) {
  const values: Record<string, [number, string]> = {};
  p.equations?.forEach((row, i) => {
    for (const k of ["diffusion", "reaction", "source"] as const) values["eq." + i + "." + k] = [row[k], "SI"];
  });
  if (!p.equations && (p.physics === "wave" || p.physics === "scattering")) values.wavelength = [p.wavelength, "µm"];
  if (!p.equations && p.physics === "scattering" && p.irradiance !== undefined)
    values.irradiance = [p.irradiance, "W/m²"];
  if (!p.equations && contacts(p).includes("terminal")) values.voltage = [p.voltage, "V"];
  if (p.ac) values.frequency = [p.ac.frequency, "Hz"];
  if (p.structural?.pressure !== undefined) values.pressure = [p.structural.pressure, "MPa"];
  if (!p.equations && contacts(p).includes("sink")) values.temperature = [p.temperature, "K"];
  p.items.forEach((s, i) => {
    if (!s.bindings?.[0]) values["size" + i] = [s.size[0], "µm"];
  });
  for (const input of parameterInputs(p)) values[input.key] = [input.value,input.unit];
  return values;
}
export function variants(p: Volume, study: Series):Volume[] {
  const { kind, key, count, start, end } = study;
  if (kind === "single") return [p];
  const domain = fittedDomain(p);
  if (kind === "convergence" && domain)
    return domain.levels.map(({grid}) => ({...structuredClone(p), grid: [...grid] as Vec}));
  if ((kind === "sweep" || kind === "optimization") && (!Number.isInteger(count) || count < 2 || count > studyLimits.sweepMax))
    throw Error(`Choose 2–${studyLimits.sweepMax} samples.`);
  if(kind==="optimization" && study.second){
    const other=study.second;
    if(!Number.isInteger(count) || count<2 || start===end || ![start,end,other.start,other.end].every(Number.isFinite) || other.key===key || !Object.hasOwn(parameters(p),other.key) || !Number.isInteger(other.count) || other.count<2 || count*other.count>studyLimits.sweepMax || other.start===other.end || study.robust)
      throw Error(`Choose two distinct parameters with nonzero ranges and at most ${studyLimits.sweepMax} combinations.`);
    const rows=variants(p,{...other,kind:"sweep"});
    return rows.flatMap(row=>variants(row,{...study,second:undefined}));
  }
  const list =
    kind === "pml"
      ? [4, 8, 12, 16]
      : kind === "convergence"
        ? [0.6, 0.8, 1]
        : Array.from(
            { length: kind === "sensitivity" ? 2 : count },
            (_, i) => start + ((end - start) * i) / (kind === "sensitivity" ? 1 : count - 1),
          );
  return list.map((v) => {
    const d = structuredClone(p);
    delete d.bisections;
    if (kind === "pml") d.pml = v;
    else if (kind === "convergence") {
      // Hold longitudinal spacing fixed if changing it would also change PML thickness.
      if (v !== 1)
        rescaleGrid(
          d,
          p.grid.map((n, i) => (i === 2 && p.physics === "wave" && p.pml ? n : Math.max(2, Math.round(n * v)))) as Vec,
        );
    } else if (key.startsWith("Parameter · ")) {
      const input = parameterInputs(d).find(item => item.key === key);
      if (!input) throw Error("Choose an existing parameter.");
      input.set(d,v);
    } else if (key.startsWith("eq.")) {
      const [, index, coefficient] = key.split(".");
      if (
        !d.equations?.[+index] ||
        !(coefficient === "diffusion" || coefficient === "reaction" || coefficient === "source")
      )
        throw Error("Choose a valid equation term.");
      d.equations[+index][coefficient] = v;
    } else if (key.startsWith("size")) {
      const s = d.items[+key.slice(4)];
      s.size[0] = v;
      if (s.kind === "cylinder" || s.kind === "sphere") s.size[1] = v;
      if (s.kind === "sphere") s.size[2] = v;
    } else if (key === "frequency" && d.ac) d.ac.frequency = v;
    else if (key === "pressure" && d.structural) d.structural.pressure = v;
    else if (key === "wavelength" || key === "voltage" || key === "temperature" || key === "irradiance") d[key] = v;
    return prepare(d);
  });
}

export function ResourcePanel({ p, edit, mesh }: { p: Volume; edit: VolumeEdit; mesh: VolumeResult | null }) {
  const stats = mesh?.resources;
  const bricks = p.grid.reduce((v, n) => v * (n + 2 * (p.shell ?? 2)), 1);
  return (
    <Group name="Solve estimate">
      <div className="metric">
        Base cells · incl. PML<b>{bricks.toLocaleString()}</b>
      </div>
      {stats && mesh && (
        <>
          <div className="metric">
            Fitted tetrahedra<b>{mesh.quality.total.toLocaleString()}</b>
          </div>
          <div className="metric">
            Free DOFs · {stats.method}
            <b>{stats.unknowns.toLocaleString()}</b>
          </div>
          <div className="metric">
            Peak / budget
            <b>
              {stats.peakMiB.toLocaleString("en-US")} / {stats.budgetMiB.toLocaleString("en-US")} MiB
            </b>
          </div>
          <div className="memory-track">
            <span
              style={{
                width: Math.min(100, (100 * stats.peakMiB) / Math.max(stats.budgetMiB, 1)) + "%",
                background: stats.peakMiB > stats.budgetMiB ? "#e79144" : "var(--accent)",
              }}
            />
          </div>
          <div className="metric">
            Time per solve
            <b>
              ~
              {stats.seconds < 60
                ? Math.max(1, Math.round(stats.seconds)) + " s"
                : numeric(stats.seconds / 60, 2) + " min"}
            </b>
          </div>
        </>
      )}
      <Group name="Resource limits">
        <NumberBox
          label="Available RAM share"
          help="Allow 5–80% of available RAM per job. The default is 40%. Estimates vary with hardware and convergence."
          unit="%"
          min={5}
          max={80}
          value={p.ramPercent ?? 40}
          onChange={(v) => edit((d) => (d.ramPercent = v))}
        />
        <NumberBox
          label="Time budget"
          help="Set a time limit for the estimate. Zero disables the check. Actual time depends on hardware and convergence."
          unit="min"
          min={0}
          max={1440}
          value={p.maxMinutes ?? 0}
          onChange={(v) => edit((d) => (d.maxMinutes = v))}
        />
        {stats && (
          <p>
            {stats.fallback ? "Assumed" : "Available"} RAM {stats.availableMiB.toLocaleString("en-US")} MiB ·{" "}
            {stats.fallback ? "fallback" : "at preview"}
          </p>
        )}
      </Group>
    </Group>
  );
}
export function Study3({ p, study, setStudy, edit, openDesign, series }: { series:boolean; openDesign:()=>void; edit:(change:(d:Volume)=>void)=>void; p: Volume; study: Series; setStudy: (s: Series) => void }) {
  const objectives = {
    heat:["Peak above sink (K)","Peak temperature (K)"],
    current:["Joule power (W)","Resistance (Ω)"],
    static:["Stored energy (J)"],
    joule:["Peak temperature (K)","Joule power (W)","Resistance (Ω)"],
    fluid:["Peak speed (m/s)","Pressure span (Pa)"],solid:["Peak displacement (nm)","Peak von Mises (MPa)"],
    wave:["Transmission","Reflection"],
    scattering:["Scattering (µm²)","Absorption (µm²)","Extinction (µm²)"],
  }[p.physics];
  const previousTime = useRef(p.transient);
  const timed = supportsVolumeTime(p);
  const params = parameters(p);
  const key = study.key in params ? study.key : Object.keys(params)[0];
  function update(k: string, kind: StudyKind) {
    if (!k || kind === "single") return setStudy({...study, kind:"single", second:undefined, key:k ?? ""});
    const [v] = params[k];
    const delta = Math.abs(v) * (kind === "sensitivity" ? 0.01 : 0.1) || 0.01;
    setStudy({ ...study, second:undefined, key: k, kind, ...(kind==="optimization" && study.kind!==kind ? {objective:objectives[0],goal:p.physics==="heat" || p.physics==="joule"?"min":"max",robust:false,count:5} : {}), start: v - delta, end: v + delta });
  }
  if (!series && !timed) return null;
  return (
    <Group name="Study type" help={series ? "Choose Sweep or Optimize to configure a series of field solutions." : undefined}>
      {(series || timed) && <StudyModes
        value={p.transient ? "time" : study.kind === "pml" ? "sweep" : study.kind === "sensitivity" ? "optimization" : study.kind}
        choices={series ? {sweep:"Sweep", optimization:"Optimize"} : {single:"Steady", time:"Transient"}}
        onChange={k => {
          if(k==="optimization" && p.equations) return openDesign();
          if(k==="time"){
            edit(d=>{d.transient=previousTime.current ?? {duration:1000,steps:20,initial:d.temperature}});
            update(key,"single");
          } else {
            if(p.transient) {
              previousTime.current = p.transient;
              edit(d=>{delete d.transient});
            }
            update(key,k as StudyKind);
          }
        }}
      />}
      {!p.equations && p.physics==="wave" && !p.twoPort && !p.guidedMode && (study.kind==="sweep" || study.kind==="pml") &&
        <Choice label="Vary" value={study.kind} choices={{sweep:"Parameter", pml:"PML layers"}}
          onChange={kind=>update(key,kind as StudyKind)}/>}
      {study.kind==="pml" && <div className="metric">Layers <b>4 · 8 · 12 · 16</b></div>}
      {(study.kind==="optimization" || study.kind==="sensitivity") &&
        <Choice label="Method" value={study.kind} choices={{optimization:"Search", sensitivity:"Slope"}}
          help="Search ranks sampled settings. Slope uses the change between two endpoints."
          onChange={kind=>update(key,kind as StudyKind)}/>}
      {!series && p.transient && <>
        <NumberBox label="Duration" unit="ns" min={1e-6} max={1e12} value={p.transient.duration}
          onChange={v=>edit(d=>{d.transient!.duration=v})}/>
        <NumberBox label="Time steps" min={1} max={200} integer value={p.transient.steps}
          help="Implicit steps of equal length. Refine the time grid to check accuracy."
          onChange={v=>edit(d=>{d.transient!.steps=v})}/>
        <HeatCapacity lumped={p.transient.lumped} set={value=>edit(d=>{d.transient!.lumped=value})}/>
        <NumberBox label="Initial temperature" unit="K" min={0} max={1e6} value={p.transient.initial}
          help="The fixed sink temperature applies from the first frame."
          onChange={v=>edit(d=>{d.transient!.initial=v})}/>
      </>}
      {study.kind==="optimization" && <>
        <Choice label="Objective" value={study.objective??objectives[0]} choices={Object.fromEntries(objectives.map(label=>[label,label]))} onChange={objective=>setStudy({...study,objective})}/>
        <Choice label="Goal" value={study.goal??"max"} choices={{min:"Minimize",max:"Maximize"}} onChange={goal=>setStudy({...study,goal:goal as "min"|"max"})}/>
        {!study.second && <Check label="Include adjacent samples" value={!!study.robust} help="Rank each interior setting by its worst result across itself and both neighbors. Endpoints only provide tolerance samples." onChange={robust=>setStudy({...study,robust,count:Math.max(4,study.count)})}/>}
      </>}
      {["sweep", "sensitivity","optimization"].includes(study.kind) && (
        <>
          <Choice
            label="Parameter"
            value={key}
            choices={Object.fromEntries(
              Object.keys(params).map((k) => [
                k,
                k.startsWith("eq.")
                  ? p.equations![+k.split(".")[1]].name + " · " + k.split(".")[2]
                  : k.startsWith("size")
                    ? p.items[+k.slice(4)].name + " · size X"
                    : k,
              ]),
            )}
            onChange={(k) => update(k, study.kind)}
          />
          <NumberBox
            label="Start"
            unit={params[key][1]}
            scaleWith={study.end} value={study.start}
            onChange={(v) => setStudy({ ...study, start: v })}
          />
          <NumberBox
            label="End"
            unit={params[key][1]}
            scaleWith={study.start} value={study.end}
            onChange={(v) => setStudy({ ...study, end: v })}
          />
          {(study.kind === "sweep" || study.kind==="optimization") && (
            <NumberBox
              label="Samples"
              integer
              min={study.kind==="optimization" && study.robust?4:2}
              max={study.second?Math.floor(studyLimits.sweepMax/study.second.count):studyLimits.sweepMax}
              value={study.count}
              onChange={(v) => setStudy({ ...study, count: v })}
            />
          )}
        </>
      )}
      {study.kind==="optimization" && Object.keys(params).length>1 && <>
        <Choice label="Second parameter" value={study.second?.key??""} choices={Object.fromEntries([["","None"],...Object.keys(params).filter(k=>k!==key).map(k=>[k,k.startsWith("size")?p.items[+k.slice(4)].name+" · size X":k])])}
          onChange={k=>{
            if(!k)return setStudy({...study,second:undefined});
            const base=params[k][0],delta=Math.abs(base)*.05||.01;
            setStudy({...study,robust:false,count:Math.min(8,study.count),second:{key:k,start:base-delta,end:base+delta,count:3}});
          }}/>
        {study.second && <>
          <NumberBox label="Second start" unit={params[study.second.key][1]} value={study.second.start} onChange={start=>setStudy({...study,second:{...study.second!,start}})}/>
          <NumberBox label="Second end" unit={params[study.second.key][1]} value={study.second.end} onChange={end=>setStudy({...study,second:{...study.second!,end}})}/>
          <NumberBox label="Rows" integer min={2} max={Math.floor(studyLimits.sweepMax/study.count)} value={study.second.count} onChange={count=>setStudy({...study,second:{...study.second!,count}})}/>
          <small>{study.count*study.second.count} combinations</small>
        </>}
      </>}
    </Group>
  );
}
export function Profile({ points, r, field, reference, companion }: {
  points: Vec[]; r: VolumeResult; field: DisplayField; reference?: VolumeResult; companion?: DisplayField;
}) {
  const [residual, showResidual] = useState(false);
  const paired = !!(reference && companion && companion.unit === field.unit);
  const line = useMemo(() => {
    if (points.length < 2) return [];
    const [a, b] = points.slice(-2);
    const length = Math.hypot(...a.map((v, k) => b[k] - v));
    return Array.from({ length: 101 }, (_, i) => {
      const position = a.map((v, k) => v + ((b[k] - v) * i) / 100) as Vec;
      const row = [length*i/100, interpolate(r, field.values, position, field.corner)];
      if (paired) row.push(interpolate(reference, companion.values, position, companion.corner));
      return row;
    });
  }, [r, field, points, paired, reference, companion]);
  const chart=useRef<HTMLDivElement>(null);
  const [cursor,mark]=useState<number|null>(null);
  useEffect(()=>{
    const scope=chart.current?.closest(".work3");
    const track=(event:Event)=>{
      const position=(event as CustomEvent).detail.position;
      if(!position)return mark(null);
      const [a,b]=points.slice(-2);
      const delta=b.map((v,i)=>v-a[i]);
      const t=delta.reduce((sum,d,i)=>sum+d*(position[i]-a[i]),0)/(Math.hypot(...delta)**2||1);
      mark(Math.round(Math.min(1,Math.max(0,t))*100));
    };
    scope?.addEventListener("field-sample",track);
    return ()=>{
      scope?.removeEventListener("field-sample",track);
      scope?.dispatchEvent(new CustomEvent("trace-point"));
    };
  },[points]);
  const series=useMemo(()=>{
    const x=line.map(row=>row[0]);
    if(paired && residual)return [{name:"Current − reference", x, y:line.map(row=>row[1]-row[2])}];
    const current={name:field.name,x,y:line.map(row=>row[1])};
    return paired?[current,{name:"Reference",x,y:line.map(row=>row[2]),dashed:true}]:[current];
  },[line,field.name,paired,residual]);
  if (!line.length) return null;
  return (
    <Group name="Last two probes">
      {paired && <button type="button" aria-pressed={residual} onClick={()=>showResidual(!residual)}>Signed difference</button>}
      <div ref={chart} className="profile-chart" style={{minWidth:0}}>
        <ScientificPlot {...profileOptions} horizontal="Distance (µm)" vertical={field.name+" ("+field.unit+")"}
          series={series} cursor={cursor} onSample={sample=>{
            const [a,b]=points.slice(-2);
            const detail=sample && a.map((v,i)=>v+sample.index/100*(b[i]-v));
            chart.current?.closest(".work3")?.dispatchEvent(new CustomEvent("trace-point",{detail}));
          }}/>
      </div>
      <button
        onClick={() =>
          download(
            "distance_um," + field.name + " (" + field.unit + ")" + (paired?",reference ("+field.unit+")":"") +
            "\n" + line.map(row=>row.map(v=>Number.isFinite(v)?v:"").join(",")).join("\n"),
            "profile.csv",
          )
        }
      >
        Export profile
      </button>
    </Group>
  );
}

export function Integrals({ r, p, field, region, select }: {
  r: VolumeResult; p: Volume; field: Scalar; region: number; select: (region: number) => void;
}) {
  const layers = p.fittedRegions ?? p.items.filter((item) => item.op === "layer");
  const [surface,pickSurface]=useState("all");
  const total = useMemo(() => {
    let volume = 0,
      area = 0,
      bulk = 0,
      border = 0;
    r.cells.forEach((tet, i) => {
      if (region >= 0 && r.labels[i] !== region) return;
      volume += r.volumes[i];
      bulk += r.volumes[i] * (field.cellValues?.[i] ?? tet.reduce((v, j) => v + field.values[j] / 4, 0));
    });
    const selected=surface.startsWith("contact:")?r.selections?.[surface.slice(8) as Contact]:undefined;
    const axis="xyz".indexOf(surface[0]);
    const level=axis<0?0:p.size[axis]*(surface.endsWith("min")?-.5:.5);
    for (const [a, b, c] of selected??exterior(r, region, region<0)) {
      if(axis>=0 && [a,b,c].some(j=>Math.abs(r.points[j][axis]-level)>1e-7*p.size[axis]))continue;
      const u = r.points[a].map((v, k) => v - r.points[c][k]),
        v = r.points[b].map((x, k) => x - r.points[c][k]);
      const measure = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
      area += measure;
      border += (measure * (field.values[a] + field.values[b] + field.values[c])) / 3;
    }
    return { volume, area, bulk, border };
  }, [region, field, r, surface,p.size]);
  return (
    <div className="volume-integrals" data-help="Integrals use fitted triangles and nodal interpolation.">
      <div role="group" aria-label="Volume" className="integral-measure">
        {layers.length > 0 ? (
          <Choice
            label="Region"
            value={String(region)}
            choices={{ "-1": "Domain", ...Object.fromEntries([...new Set(r.labels)].map(label=>[label,layers[label-1]?.name??"Background"])) }}
            onChange={(s) => select(+s)}
          />
        ) : <div className="metric">Region <b>Domain</b></div>}
        <div className="metric">Volume <b>{formatQuantity(total.volume,"µm³",6)}</b></div>
        <div className="metric">Mean <b>{total.volume ? formatQuantity(total.bulk / total.volume, field.unit, 6) : "—"}</b></div>
        <div className="metric">Integral <b>{formatIntegral(total.bulk, field.unit, 3)}</b></div>
      </div>
      <div role="group" aria-label="Surface" className="integral-measure">
        <Choice label="Surface selection" value={surface} choices={{
          all:"Region boundary",
          ...Object.fromEntries(["x","y","z"].flatMap(a=>["min","max"].map(side=>[a+"_"+side,"Domain "+(side==="min"?"−":"+")+a.toUpperCase()]))),
          ...Object.fromEntries(Object.keys(r.selections??{}).map(k=>["contact:"+k,"Contact · "+k])),
        }} onChange={pickSurface}/>
        <div className="metric">Surface area <b>{formatQuantity(total.area,"µm²",6)}</b></div>
        <div className="metric">Integral <b>{formatIntegral(total.border, field.unit, 2)}</b></div>
      </div>
    </div>
  );
}

export function ProbeInput({ size, add }: { size: Vec; add: (pt: Vec) => void }) {
  const [point, setPoint] = useState<Vec>([0, 0, 0]);
  return (
    <section className="point-input">
      <h3>Point probe</h3>
      <div className="probe-grid">
        {["X", "Y", "Z"].map((k, i) => (
          <NumberBox
            key={k}
            label={"Probe " + k}
            shortLabel={k}
            unit="µm"
            min={-size[i] / 2}
            max={size[i] / 2}
            value={point[i]}
            onChange={(v) => setPoint((pt) => pt.map((x, j) => (j === i ? v : x)) as Vec)}
          />
        ))}
        <button
          aria-label="Add probe"
          data-help="Add a measurement at these coordinates. Two or more probes form a line profile."
          onClick={() => add(point)}
        >
          <Plus />
        </button>
      </div>
    </section>
  );
}

export function Convergence({ runs, run }: { runs: Run[]; run: Run }) {
  const series = useMemo(() => meshSeries(runs, run), [runs, run]);
  const [selected, select] = useState("");
  const choices = [
    ...run.data.metrics
      .map(([name]) => name)
      .filter((name) => !name.includes("phase") && !["Free edges", "Min. steps / λ"].includes(name)),
    ...run.data.fields.map(peakLabel),
  ];
  const quantity = choices.includes(selected) ? selected : choices[0];
  const rows = useMemo(() => (series.length > 1 ? convergenceRows(series, quantity) : []), [series, quantity]);
  if (!rows.length) return null;
  const check = run.project.physics === "scattering" ? scatteringCheck(series) : undefined;
  const low = Math.min(...rows.map((r) => r.value)),
    high = Math.max(...rows.map((r) => r.value));
  const first = rows[0],
    last = rows.at(-1)!;
  const plot = rows.map((r) => [
    6 + (228 * (r.count - first.count)) / (last.count - first.count || 1),
    high === low ? 27 : 48 - (42 * (r.value - low)) / (high - low),
  ]);
  return (
    <Group name="Mesh convergence">
      {check && (
        <p className={check.stable ? "" : "warn"}>
          {check.stable ? "Stable within 3%" : "Refinement needed"} · three finest meshes
          <br />
          Largest area changes {check.changes.map((v) => numeric(v, 3) + "%").join(" → ")}
          <br />
          Final energy mismatch {numeric(check.mismatch, 3)}%
        </p>
      )}
      <Options label="Convergence quantity" value={quantity} onPick={(nextValue) => select(nextValue)}>
        {choices.map((q) => (
          <option key={q}>{q}</option>
        ))}
      </Options>
      {last.count !== first.count && (
        <svg viewBox="0 0 240 54" className="spark" aria-label={quantity + " by tetrahedron count"}>
          <polyline
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            points={plot.map((pt) => pt.join(",")).join(" ")}
          />
          {plot.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={rows[i].id === run.id ? 4 : 2.5} fill="currentColor">
              <title>
                {rows[i].count.toLocaleString()} cells · {numeric(rows[i].value, 7)}
              </title>
            </circle>
          ))}
        </svg>
      )}
      <table className="convergence3">
        <thead>
          <tr>
            <th>Run</th>
            <th>Tets</th>
            <th>Value</th>
            <th>Change</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} aria-current={r.id === run.id}>
              <td>#{r.id}</td>
              <td>{r.count.toLocaleString()}</td>
              <td title={String(r.value)}>{numeric(r.value, 5)}</td>
              <td title={r.change === undefined ? "" : "Absolute change " + numeric(r.change, 6)}>
                {r.change === undefined
                  ? "—"
                  : r.percent === undefined
                    ? "Δ " + numeric(r.change, 3)
                    : numeric(r.percent, 3) + "%"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>Change from previous row · {quantity.startsWith("Peak") ? "unsmoothed peak" : "solver metric"}</p>
    </Group>
  );
}
