import { Options } from "./options";
import { expressions, resolve } from "./parameters";
import { useState, useRef, useEffect } from "react";
import { Play } from "lucide-react";
import type { Project } from "./model";
import { numeric } from "./model";
import type { Volume } from "./solid";
import { prepare } from "./project3";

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
  onError,
}: {
  source: string;
  onError?: (message: string) => void;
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
        let used;
        try {
          used = expressions(source).vars;
        } catch (error) {
          onError?.((error as Error).message);
          return;
        }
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
