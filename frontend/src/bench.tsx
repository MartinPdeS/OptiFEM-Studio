import { Options } from "./options";
import { expressions, resolve } from "./parameters";
import { useState, useRef, useEffect } from "react";
import { Play } from "lucide-react";
import type { Project, Result } from "./model";
import { numeric } from "./model";
import type { Volume, VolumeResult } from "./solid";
import { prepare, validate, type Issue } from "./project3";
import { checkEquations } from "./equations";

export type Finding = Issue & { severity: "Error" | "Warning" | "Tip"; boundary?: boolean };
export function checks(model: Project | Volume, mesh: Result | VolumeResult | null) {
  const findings: Finding[] = [];
  if (model.format === 3) {
    for (const issue of validate(model, mesh && "volumes" in mesh ? mesh : null))
      findings.push({ ...issue, severity: "Error" });
    if (mesh && "volumes" in mesh && mesh.resources?.warning)
      findings.push({ mode: "Mesh", message: mesh.resources.warning, severity: "Error" });
  } else {
    const { heat, optical, electric } = model.physics;
    if (!model.equations) {
      if (!heat && !optical && electric === "off")
        findings.push({ mode: "Physics", message: "Add at least one field.", severity: "Error" });
      if (heat && !model.transient && !model.bc.heat.some((c) => c.type === "fixed" || (c.type === "film" && c.value > 0)))
        findings.push({
          mode: "Physics",
          boundary: true,
          message: "Set a temperature or convection boundary.",
          severity: "Error",
        });
      if (electric !== "off" && !model.bc.electric.some((c) => c.type === "fixed"))
        findings.push({ mode: "Physics", boundary: true, message: "Set a voltage reference.", severity: "Error" });
      const media = [model.bg, ...model.items.filter((s) => s.op === "layer").map((s) => s.mat)];
      if (optical && heat && model.coupling?.thermal !== false && !media.some((m) => m.dn))
        findings.push({ mode: "Materials", message: "Thermo-optic link has zero dn/dT throughout.", severity: "Tip" });
      if (optical && electric !== "off" && model.coupling?.pockels !== false && !media.some((m) => m.r))
        findings.push({ mode: "Materials", message: "Pockels link has zero response throughout.", severity: "Tip" });
    }
    model.items.forEach((s, item) => {
      if (Math.abs(s.x) + s.w / 2 > model.w / 2 + 1e-10 || Math.abs(s.y) + s.h / 2 > model.h / 2 + 1e-10)
        findings.push({ mode: "Geometry", item, message: s.name + " extends beyond the domain.", severity: "Warning" });
      if (
        !model.equations &&
        s.op === "layer" &&
        ((heat && s.mat.k <= 0) ||
          (electric === "current" && s.mat.sigma <= 0) ||
          (electric === "static" && s.mat.eps <= 0))
      )
        findings.push({ mode: "Materials", item, message: "Check properties of " + s.name + ".", severity: "Error" });
    });
  }
  if (!model.equations) {
    const n = Math.max(model.bg.n, ...model.items.map((s) => s.mat.n));
    const samples =
      model.format === 2
        ? model.physics.optical
          ? ((model.study.wavelength / 1000 / n) * model.study.res) / Math.max(model.w, model.h)
          : Infinity
        : ["wave", "scattering"].includes(model.physics)
          ? model.wavelength / n / Math.max(...model.size.map((v, i) => v / model.grid[i]))
          : Infinity;
    if (samples < 6)
      findings.push({
        mode: "Mesh",
        message: "Under six intervals per shortest wavelength. Check refinement.",
        severity: "Warning",
      });
    if (
      model.format === 3 &&
      model.physics === "wave" &&
      model.pml &&
      (model.pml * model.size[2]) / model.grid[2] < model.wavelength / model.bg.n / 2
    )
      findings.push({ mode: "Mesh", message: "Thin PML. Check an absorber sweep.", severity: "Warning" });
  }
  if (model.equations)
    try {
      checkEquations(model.equations, model.format);
    } catch (e) {
      findings.push({ mode: "Physics", message: (e as Error).message, severity: "Error" });
    }
  if (mesh && (Array.isArray(mesh.quality) ? mesh.quality.some((q) => q < 0.1) : mesh.quality.minimum < 0.1))
    findings.push({ mode: "Mesh", message: "Element quality below 0.1. Inspect the grid.", severity: "Warning" });
  return findings;
}

export type Dial = { key: string; value: number; unit: string; set: (value: number) => void };
export function ExperimentControls({
  variables,
  run,
  ready,
  busy,
}: {
  variables: Dial[];
  run: () => void;
  ready: boolean;
  busy: boolean;
}) {
  const [key, select] = useState("");
  const variable = variables.find((v) => v.key === key) ?? variables[0];
  const [live, auto] = useState(false);
  const [release, onRelease] = useState(false);
  const [pending, preview] = useState<number | null>(null);
  const requested = useRef<number | null>(null);
  function apply() {
    if (pending === null || pending === variable.value) return;
    requested.current = live ? pending : null;
    variable.set(pending);
    preview(null);
  }
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    if (requested.current === null) return;
    const target = requested.current;
    requested.current = null;
    if (variable?.value === target && ready && !busy) {
      const timer = window.setTimeout(() => latest.current(), 40);
      return () => clearTimeout(timer);
    }
  }, [variable?.value, ready, busy]);

  if (!variable) return null;
  return (
    <details className="quick-study">
      <summary>Parameter slider</summary>
      <fieldset disabled={busy}>
        <Options
          label="Parameter to vary"
          value={variable.key}
          onPick={(nextValue) => {
            select(nextValue);
            preview(null);
          }}
        >
          {variables.map((v, i) => (
            <option key={i} value={v.key}>
              {v.key}
            </option>
          ))}
        </Options>
        <div>
          <output>
            {numeric(pending ?? variable.value, 6)} {variable.unit}
          </output>
          <small>{variable.value === 0 ? "±0.25 " + variable.unit : "±25%"}</small>
        </div>
        <input
          type="range"
          aria-label="Adjust parameter"
          min={-100}
          max={100}
          value={
            pending === null ? 0 : Math.round(((pending - variable.value) * 400) / (Math.abs(variable.value) || 1))
          }
          onChange={(e) =>
            preview(+(variable.value + (Number(e.target.value) * (Math.abs(variable.value) || 1)) / 400).toPrecision(8))
          }
          onPointerUp={() => {
            if (live && release) apply();
          }}
          onPointerCancel={() => preview(null)}
        />
        <label>
          <input type="checkbox" checked={live} onChange={(e) => auto(e.target.checked)} />
          Solve on apply
        </label>
        {live && (
          <label>
            <input type="checkbox" checked={release} onChange={(e) => onRelease(e.target.checked)} />
            Apply on slider release
          </label>
        )}
        <button disabled={pending === null || pending === variable.value} onClick={apply}>
          <Play />
          {live ? "Apply and solve" : "Apply change"}
        </button>
      </fieldset>
    </details>
  );
}

export function Promote({
  source,
  values,
  apply,
}: {
  source: string;
  values: { axis: number; name: string; value: number }[];
  apply: (source: string, name: string, index: number) => void;
}) {
  if (!values.length) return null;
  return (
    <Options
      caption={values.length <= 2 ? "Make a parameter" : undefined}
      className="promote"
      label="Promote dimension to parameter" help="Give this dimension a name and bind it to a parameter. Edit it in Parameters or vary it in a study."
      value=""
      onPick={(nextValue) => {
        const choice = values[Number(nextValue)];
        const used = expressions(source).vars;
        let name = choice.name;
        for (let i = 2; used.has(name); i++) name = choice.name + i;
        apply((source.trim() ? source.trim() + "\n" : "") + name + " = " + choice.value + " um", name, choice.axis);
      }}
    >
      <option value="" disabled>
        + Make a parameter
      </option>
      {values.map((entry, i) => (
        <option value={i} key={entry.name}>
          {entry.name} · {numeric(entry.value)} µm
        </option>
      ))}
    </Options>
  );
}
export function globalDials<T extends Project | Volume>(
  model: T,
  commit: (model: T) => void,
  fail: (message: string) => void,
): Dial[] {
  const lines = (model.parameters ?? "").split("\n");
  return lines.flatMap((line, index) => {
    const match = line.match(/^\s*(\w+)\s*=\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*(nm|um|µm|mm|m)\s*$/);
    if (!match) return [];
    const [, key, value, unit] = match;
    return [
      {
        key,
        unit,
        value: Number(value),
        set: (v: number) => {
          const next = structuredClone(model);
          next.parameters = lines.map((s, i) => (i === index ? key + " = " + v + " " + unit : s)).join("\n");
          try {
            commit((next.format === 2 ? resolve(next) : prepare(next)) as T);
          } catch (error) {
            fail((error as Error).message);
          }
        },
      },
    ];
  });
}
