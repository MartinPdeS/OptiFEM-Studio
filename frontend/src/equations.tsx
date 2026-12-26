import { decimalInput, decimalValue } from "./decimal";
import { Options } from "./options";
import { useState } from "react";
type Coefficients = { diffusion: number; reaction: number; source: number };
export type Equation = Coefficients & {
  expression?:string;
  rate?:number;
  initial?:number;
  name: string;
  unit: string;
  regions: Record<string, Coefficients>;
  drift: number[];
  coupling: number[];
  faces: { kind: "fixed" | "flux"; value: number }[];
};
function equation(d: number, n: number): Equation {
  return {
    name: ["u", "v", "w", "s"][n - 1],
    unit: "1",
    diffusion: 1,
    reaction: 0,
    source: 0,
    drift: Array(d).fill(0),
    coupling: Array(n).fill(0),
    regions: {},
    faces: Array.from({ length: 2 * d }, (_, i) => ({ kind: i < 2 ? "fixed" : "flux", value: i === 1 ? 1 : 0 })),
  };
}
export function checkEquations(rows: Equation[], dimension: number) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 4 || new Set(rows.map((r) => r.name)).size !== rows.length)
    throw Error("Use 1–4 unique variable names.");
  for (const [index, row] of rows.entries()) {
    if(rows.some(r=>r.expression) && (row.unit!=="1" || !Number.isFinite(row.rate??1)|| !Number.isFinite(row.initial??0)||typeof (row.expression??"")!=="string"||(row.expression?.length??0)>200))
      throw Error("Use unit 1 for all nonlinear fields and enter finite rates.");
    if (typeof row.name !== "string" || !/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(row.name) || typeof row.unit !== "string")
      throw Error("Use a letter first, then letters, numbers or underscores.");
    if (
      row.faces.length !== dimension * 2 ||
      row.drift.length !== dimension ||
      row.coupling.length !== rows.length ||
      row.coupling[index] !== 0 ||
      ![...row.drift, ...row.coupling].every(Number.isFinite)
    )
      throw Error("Check coefficient dimensions.");
    for (const c of [row, ...Object.values(row.regions)])
      if (![c.diffusion, c.reaction, c.source].every(Number.isFinite) || c.diffusion <= 0)
        throw Error("Use positive diffusion and finite SI coefficients.");
    for (const [i, f] of row.faces.entries()) {
      if (!["fixed", "flux"].includes(f.kind) || !Number.isFinite(f.value)) throw Error("Enter finite boundary data.");
      if (
        f.kind === "fixed" &&
        row.faces.some((g, j) => g.kind === "fixed" && g.value !== f.value && Math.floor(i / 2) !== Math.floor(j / 2))
      )
        throw Error("Conflicting fixed values at a shared corner.");
    }
    if (
      !row.faces.some((f) => f.kind === "fixed") &&
      !row.reaction &&
      !row.coupling.some(Boolean) &&
      !Object.values(row.regions).some((c) => c.reaction)
    )
      throw Error("Add a reference value or reaction to avoid a constant nullspace.");
  }
}
export function Equations({
  initial,
  dimension,
  regions,
  apply,
}: {
  initial?: Equation[];
  dimension: number;
  regions: string[];
  apply: (rows?: Equation[]) => void;
}) {
  const [rows, set] = useState<Equation[]>(initial ?? [equation(dimension, 1)]),
    [index, select] = useState(0),
    [area, choose] = useState(""),
    [error, fail] = useState("");
  const row = rows[index];
  const change = (fn: (r: Equation) => void) => {
    const copy = structuredClone(rows);
    fn(copy[index]);
    set(copy);
    fail("");
  };
  const c = row.regions[area] ?? row;
  const directions = ["−X", "+X", "−Y", "+Y", "−Z", "+Z"];
  const number = (label: string, value: number, edit: (v: number) => void) => (
    <label key={label}>
      {label}
      <input {...decimalInput} required defaultValue={value} onChange={(e) => edit(decimalValue(e.target.value))} />
    </label>
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        try {
          checkEquations(rows, dimension);
          apply(rows);
        } catch (err) {
          fail((err as Error).message);
        }
      }}
    >
      <p>Steady weak form · SI coefficients · {dimension}D</p>
      <div className="formula">
        ∫ D ∇t·∇{row.name} + t (b·∇{row.name} + a {row.name}{" "}
        {rows.map((other, j) => (j !== index && row.coupling[j] ? " + " + row.coupling[j] + " " + other.name : ""))}) =
        ∫ t f {row.expression && " + ∫ t ("+row.expression+")"} + ∮ t g
      </div>
      <div className="tools">
        {rows.map((r, i) => (
          <button
            type="button"
            key={i}
            aria-pressed={i === index}
            onClick={() => {
              select(i);
              choose("");
            }}
          >
            {r.name || "?"}
          </button>
        ))}
        <button
          type="button"
          disabled={rows.length === 4}
          onClick={() => {
            set([...rows.map((r) => ({ ...r, coupling: [...r.coupling, 0] })), equation(dimension, rows.length + 1)]);
            select(rows.length);
            choose("");
          }}
        >
          + Field
        </button>
        <button
          type="button"
          disabled={rows.length === 1}
          onClick={() => {
            set(
              rows
                .filter((_, i) => i !== index)
                .map((r) => ({ ...r, coupling: r.coupling.filter((_, i) => i !== index) })),
            );
            select(0);
            choose("");
          }}
        >
          Remove
        </button>
      </div>
      <div key={index + "-" + rows.length}>
        <label>
          Variable
          <input required value={row.name} onChange={(e) => change((r) => (r.name = e.target.value))} />
        </label>
        <label>
          Unit
          <input value={row.unit} onChange={(e) => change((r) => (r.unit = e.target.value))} />
        </label>
        <details open={!!row.expression||undefined}>
          <summary>Nonlinear source</summary>
          <label data-help="Use dimensionless fields, the rates k1 through k4 and powers **1 to **8. The result must be in inverse seconds.">Source (1/s)
            <input maxLength={200} aria-label="Nonlinear source" placeholder={"-k"+(index+1)+"*"+row.name+"**2"} value={row.expression??""} onChange={e=>change(r=>r.expression=e.target.value)}/>
          </label>
          {number("k"+(index+1)+" (1/s)",row.rate??1,v=>change(r=>r.rate=v))}
          {number("Initial guess",row.initial??0,v=>change(r=>r.initial=v))}
        </details>
        <Options label="Material" caption="Material" value={area} onPick={(nextValue) => choose(nextValue)}>
          <option value="">All regions</option>
          {regions.map((name, i) => (
            <option key={i} value={i}>
              {name}
              {row.regions[i] ? " •" : ""}
            </option>
          ))}
        </Options>
        <div key={area + !!row.regions[area]}>
          {(["diffusion", "reaction", "source"] as const).map((key, i) =>
            number(["D · diffusion", "a · reaction", "f · source"][i], c[key], (v) =>
              change((r) => {
                const target = area
                  ? (r.regions[area] ??= { diffusion: r.diffusion, reaction: r.reaction, source: r.source })
                  : r;
                target[key] = v;
              }),
            ),
          )}
        </div>
        {Object.keys(row.regions).some((key) => +key >= regions.length) && (
          <button
            type="button"
            onClick={() =>
              change((r) => {
                for (const key of Object.keys(r.regions)) if (+key >= regions.length) delete r.regions[key];
              })
            }
          >
            Remove missing region overrides
          </button>
        )}
        {row.regions[area] && (
          <button type="button" onClick={() => change((r) => delete r.regions[area])}>
            Clear override
          </button>
        )}
        <h4>Transport and coupling</h4>
        {row.drift.map((v, i) => number("Drift b" + "xyz"[i], v, (x) => change((r) => (r.drift[i] = x))))}
        {rows.map(
          (other, i) =>
            i !== index &&
            number("Coefficient of " + other.name, row.coupling[i], (x) => change((r) => (r.coupling[i] = x))),
        )}
        <h4>Boundary conditions</h4>
        <p>Flux g = D ∇{row.name}·n with outward normal n.</p>
        {row.faces.map((f, i) => (
          <div className="equation-face" key={i}>
            <span>{directions[i]}</span>
            <Options
              label={"Boundary condition " + directions[i]}
              value={f.kind}
              onPick={(nextValue) => change((r) => (r.faces[i].kind = nextValue as "fixed" | "flux"))}
            >
              <option value="fixed">Fixed</option>
              <option value="flux">Flux</option>
            </Options>
            <input
              required
              {...decimalInput}
              aria-label={"Boundary value " + directions[i]}
              defaultValue={f.value}
              onChange={(e) => change((r) => (r.faces[i].value = decimalValue(e.target.value)))}
            />
          </div>
        ))}
      </div>
      <p>Applying replaces the active built-in study. Geometry and mesh remain editable.</p>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="primary">
        Apply equations
      </button>{" "}
      {initial && (
        <button type="button" onClick={() => apply()}>
          Use built-in physics
        </button>
      )}
    </form>
  );
}
