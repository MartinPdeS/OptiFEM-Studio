import { useState } from "react";
import type { Equation } from "./equations";
import { decimalInput, decimalValue } from "./decimal";

type Props = {
  rows: Equation[];
  area: string;
  target: number;
  source?: number;
  edit: (target: number, source?: number) => void;
  update: (rows: Equation[]) => void;
};

export function FieldGraph({ rows, area, target, source, edit, update }: Props) {
  const [pending, start] = useState<number>();
  const [conductance, setConductance] = useState(1e12);
  const links = rows.flatMap((row, to) =>
    (row.regions[area]?.coupling ?? row.coupling).flatMap((value, from) => (value ? [{ from, to, value }] : [])),
  );
  const selected = pending ?? source;

  // Transitive reachability detects indirect feedback across any number of fields.
  const paths = rows.map((_,from)=>rows.map((_,to)=>links.some(link=>link.from===from && link.to===to)));
  for (let k=0;k<rows.length;k++)
    for (let i=0;i<rows.length;i++)
      for (let j=0;j<rows.length;j++) paths[i][j] ||= paths[i][k] && paths[k][j];
  const cycles = rows.flatMap((_,i)=>{
    if (!paths[i][i]) return [];
    const group = rows.filter((_,j)=>paths[i][j] && paths[j][i]);
    return group[0]===rows[i] ? [group.map(row=>row.name).join(" · ")] : [];
  });
  return (
    <>
      <small>Choose an output on the left, then its receiving equation.</small>
      <div className="field-graph">
        <div>
          {rows.map((row, i) => (
            <button
              type="button"
              key={i}
              title={row.name + " · " + row.unit}
              aria-label={"Output " + row.name}
              aria-pressed={i === selected}
              onClick={() => start(i === pending ? undefined : i)}
            >
              {row.name} · {row.unit}
            </button>
          ))}
        </div>
        <svg aria-hidden="true" viewBox={"0 0 100 " + 40 * rows.length} preserveAspectRatio="none">
          {links.map(({ from, to }) => {
            const y = from * 40 + 20,
              end = to * 40 + 20;
            return (
              <g key={from + "-" + to} opacity={selected === undefined || selected === from ? 1 : 0.23}>
                <path
                  d={`M0 ${y} C46 ${y} 54 ${end} 94 ${end}`}
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                />
                <path d={`M100 ${end} l-10 -5 v10 Z`} fill="currentColor" />
              </g>
            );
          })}
        </svg>
        <div>
          {rows.map((row, i) => (
            <button
              key={i}
              type="button"
              disabled={pending === i}
              aria-label={"Equation " + row.name}
              aria-pressed={i === target}
              title={row.name}
              onClick={() => {
                edit(i, pending);
                start(undefined);
              }}
            >
              {row.name}
            </button>
          ))}
        </div>
      </div>
      <div className="field-edges">
        {links.map(({ from, to, value }) => (
          <button
            key={from + "-" + to}
            type="button"
            aria-pressed={source === from && target === to}
            aria-label={"Connect " + rows[from].name + " to " + rows[to].name}
            onClick={() => {
              start(undefined);
              edit(to, from);
            }}
          >
            {rows[from].name} → {rows[to].name} · {value}
          </button>
        ))}
      </div>
      {cycles.map(group=><small key={group}>Feedback group · {group}</small>)}
      {!!links.length && !cycles.length && <small>Valid evaluation order · {rows.map((row,i)=>({name:row.name,upstream:paths.filter(path=>path[i]).length})).sort((a,b)=>a.upstream-b.upstream).map(row=>row.name).join(", ")}</small>}
      {source !== undefined && source !== target && rows[source].unit === "K" && rows[target].unit === "K" && (
        <details>
          <summary>Balanced heat exchange</summary>
          <label>
            Added conductance (W/m³/K)
            <input
              {...decimalInput}
              defaultValue={conductance}
              onChange={(e) => setConductance(decimalValue(e.target.value))}
            />
          </label>
          <small>
            Add equal and opposite heat sources G(T₂ − T₁) to the selected pair. Existing terms are retained.
          </small>
          <button
            type="button"
            disabled={!(conductance > 0 && conductance <= 1e18)}
            onClick={() => {
              const next = structuredClone(rows);
              for (const [to, from] of [
                [target, source],
                [source, target],
              ]) {
                const r = next[to];
                const local = area
                  ? (r.regions[area] ??= { diffusion: r.diffusion, reaction: r.reaction, source: r.source })
                  : r;
                local.reaction += conductance;
                (local.coupling ??= [...r.coupling])[from] -= conductance;
              }
              update(next);
            }}
          >
            Add exchange
          </button>
        </details>
      )}
      <FieldSolver rows={rows} update={update} />
    </>
  );
}

export function FieldSolver({rows,update}: Pick<Props,"rows"|"update">) {
  const iteration = rows[0].iteration;
  return <>
      {!rows.some((r) => r.expression) && (
        <>
          <label>
            Coupled solver
            <select
              value={iteration?.method ?? "direct"}
              onChange={(e) => {
                const next = structuredClone(rows);
                const method = e.target.value;
                if (method === "anderson" || method === "segregated" || method === "newton_krylov")
                  next[0].iteration = { tolerance: 1e-10, iterations: 80, relaxation: 1, ...iteration, method };
                else delete next[0].iteration;
                update(next);
              }}
            >
              <option value="direct">Direct · all fields</option>
              <option value="segregated">Segregated</option>
              <option value="anderson">Anderson acceleration</option>
              <option value="newton_krylov">Newton–Krylov</option>
            </select>
          </label>
          {iteration && (
            <details>
              <summary>Iteration settings</summary>
              <small>
                Each field needs its own solvable boundary and reaction terms. Check the full residual after
                convergence.
              </small>
              <small>Refine selected fields by one edge bisection. Coupled values use nodal interpolation. Plots use the base mesh.</small>
              {rows.map(({name})=><label key={name}>
                <input type="checkbox" checked={iteration.refined?.includes(name)??false}
                  onChange={e=>{
                    const next=structuredClone(rows);
                    const selected=new Set(iteration.refined);
                    if(e.target.checked)selected.add(name);else selected.delete(name);
                    next[0].iteration!.refined=rows.map(r=>r.name).filter(n=>selected.has(n));
                    update(next);
                  }}/>
                Refine {name}
              </label>)}
              {(["tolerance", "iterations", "relaxation"] as const).map((key, i) => (
                <label key={key}>
                  {["Relative tolerance", "Maximum iterations", "Relaxation"][i]}
                  <input
                    {...decimalInput}
                    defaultValue={iteration[key]}
                    onChange={(e) => {
                      const next = structuredClone(rows);
                      next[0].iteration![key] = decimalValue(e.target.value);
                      update(next);
                    }}
                  />
                </label>
              ))}
            </details>
          )}
        </>
      )}
    </>;
}
