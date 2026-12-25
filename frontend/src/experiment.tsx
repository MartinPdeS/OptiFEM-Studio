import { designCases, scoreDesign, nextDesign, rankDesigns, tolerancePairs } from "./designStudy";
import { Options } from "./options";
import { useEffect, useRef, useState } from "react";
import { Modal, NumberBox } from "./controls";
import { download, numeric, type Project, type Result } from "./model";
import type { Volume, VolumeResult, Vec } from "./solid";
import { largeScalarMesh, prepare, rescaleGrid, validate } from "./project3";
import { parameters, variants } from "./panels3";
import { parameterList, runJob } from "./solver";
import { resolve } from "./parameters";
type Model = Project | Volume;
type Sample = { cases:Record<string,number>[]; model: Model; x: number; y: number; values: Record<string, number>; cells: number; seconds: number };
type Axis = { key: string; unit: string; value: number; set: (p: Model, n: number) => void };
export function changePercent(a: number, b: number) {
  return a === b ? 0 : a === 0 ? Infinity : 100 * Math.abs((b - a) / a);
}
export function refined(base: Model, step: number) {
  const model = structuredClone(base);
  if (model.format === 2) model.study.res = Math.min(256, Math.max(4, Math.round(model.study.res * step)));
  else {
    delete model.bisections;
    rescaleGrid(
      model,
      model.grid.map((n, i) =>
        i === 2 && model.physics === "wave" && model.pml ? n : Math.min(largeScalarMesh(model) ? 72 : 48, Math.max(2, Math.round(n * step))),
      ) as Vec,
    );
  }
  return model;
}
export function Matrix({
  rows,
  columns,
  values,
  pick,
  selected,
}: {
  rows: number[];
  columns: number[];
  values: number[];
  pick: (i: number) => void;
  selected: number;
}) {
  const low = Math.min(...values),
    high = Math.max(...values);
  return (
    <div className="matrix" style={{ gridTemplateColumns: "auto repeat(" + columns.length + ",minmax(44px,1fr))" }}>
      {rows.map((row, j) => (
        <div key={j} style={{ display: "contents" }}>
          <small>{numeric(row, 4)}</small>
          {columns.map((col, i) => {
            const k = j * columns.length + i,
              v = values[k];
            const scale = high === low ? 0.5 : (v - low) / (high - low);
            return (
              <button
                key={i}
                disabled={v === undefined}
                aria-pressed={selected === k}
                title={v === undefined ? "Pending" : [col, row, v].join(" · ")}
                onClick={() => pick(k)}
                style={
                  v === undefined
                    ? {}
                    : {
                        background: "hsl(" + (235 - 195 * scale) + " 65% " + (31 + scale * 36) + "%)",
                        color: scale > 0.55 ? "#081426" : "white",
                      }
                }
              >
                {v === undefined ? "…" : numeric(v, 3)}
              </button>
            );
          })}
        </div>
      ))}
      <span />
      {columns.map((x, i) => (
        <small key={i}>{numeric(x, 4)}</small>
      ))}
    </div>
  );
}
export function CurvePlot({
  values,
  selected,
  pick,
}: {
  values: number[];
  selected: number;
  pick: (i: number) => void;
}) {
  const min = Math.min(...values),
    max = Math.max(...values);
  const points = values.map((v, i) => [
    12 + (476 * i) / Math.max(values.length - 1, 1),
    max === min ? 80 : 146 - (132 * (v - min)) / (max - min),
  ]);
  return (
    <svg
      className="response-chart"
      viewBox="0 0 500 160"
      aria-label="Response curve"
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        pick(
          Math.max(
            0,
            Math.min(
              values.length - 1,
              Math.round(((((e.clientX - box.left) * 500) / box.width - 12) / 476) * (values.length - 1)),
            ),
          ),
        );
      }}
    >
      {[14, 80, 146].map((y) => (
        <path key={y} d={"M12 " + y + "h476"} stroke="var(--line)" />
      ))}
      <polyline points={points.map((p) => p.join(",")).join(" ")} fill="none" stroke="var(--blue)" strokeWidth="2.5" />
      {points.map(([x, y], i) => (
        <circle
          key={i}
          cx={x}
          cy={y}
          r={i === selected ? 6 : values.length > 30 ? 1 : 3.5}
          fill={i === selected ? "#f6af59" : "var(--blue)"}
        >
          <title>{values[i]}</title>
        </circle>
      ))}
    </svg>
  );
}
function Geometry({ model }: { model: Model }) {
  const [width, height] = model.format === 2 ? [model.w, model.h] : model.size;
  return (
    <svg
      className="variant-preview"
      viewBox={[-width / 2, -height / 2, width, height].join(" ")}
      aria-label="XY geometry preview"
    >
      <rect x={-width / 2} y={-height / 2} width={width} height={height} fill="#122840" />
      {model.items.map((s, i) => {
        const [x, y] = "center" in s ? s.center : [s.x, s.y],
          [w, h] = "size" in s ? s.size : [s.w, s.h];
        return (
          <g
            key={i}
            fill={s.op === "subtract" ? "#122840" : i % 2 ? "#ecae57" : "#42a6c8"}
            opacity=".8"
            transform={"translate(" + x + " " + -y + ") rotate(" + ("angle" in s ? -(s.angle ?? 0) : 0) + ")"}
          >
            {s.kind === "box" || s.kind === "rectangle" ? (
              <rect x={-w / 2} y={-h / 2} width={w} height={h} />
            ) : s.kind === "polygon" || s.kind === "extrusion" ? (
              <polygon points={s.points.map(([u, v]) => [u * w, -v * h].join(",")).join(" ")} />
            ) : (
              <ellipse rx={w / 2} ry={h / 2} />
            )}
          </g>
        );
      })}
    </svg>
  );
}
export function Experiment({ base, apply }: { base: Model; apply: (v: Model) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="experiment-open" onClick={() => setOpen(true)}>
        Optimization & analysis ↗
      </button>
      {open && (
        <Modal heading="Optimization & analysis" close={() => setOpen(false)}>
          <StudyLab
            base={base}
            apply={(m) => {
              apply(m);
              setOpen(false);
            }}
          />
        </Modal>
      )}
    </>
  );
}
function StudyLab({ base, apply }: { base: Model; apply: (v: Model) => void }) {
  const axes: Axis[] =
    base.format === 2
      ? parameterList(base).map((axis) => ({ ...axis, set: (p, n) => axis.set(p as Project, n) }))
      : Object.entries(parameters(base)).map(([key, [value, unit]]) => ({
          key: key.startsWith("size") ? base.items[+key.slice(4)].name+(["sphere","cylinder"].includes(base.items[+key.slice(4)].kind)?" · diameter":" · X") : key,
          unit,
          value,
          set: (p, n) => Object.assign(p, variants(p as Volume, { kind: "sweep", key, start: n, end: n, count: 2 })[0]),
        }));
  if (
    base.format === 2 &&
    base.items.length === 2 &&
    base.items.every((s) => s.kind === "rectangle" && !s.bind) &&
    base.items[0].w === base.items[1].w &&
    base.items[0].x === -base.items[1].x &&
    base.items[0].x < 0
  ) {
    const [left, right] = base.items;
    axes.unshift(
      {
        key: "Pair width",
        unit: "µm",
        value: left.w,
        set: (m, v) => {
          const [a, b] = (m as Project).items;
          const half = (b.x - a.x - a.w + v) / 2;
          a.w = b.w = v;
          a.x = -half;
          b.x = half;
        },
      },
      {
        key: "Pair gap",
        unit: "µm",
        value: right.x - left.x - left.w,
        set: (m, v) => {
          const [a, b] = (m as Project).items;
          a.x = -(a.w + v) / 2;
          b.x = -a.x;
        },
      },
    );
  }
  if (base.format===3) base.items.forEach((item,i)=>{
    for (const axis of [1,2]) {
      if (item.bindings?.[axis] || item.kind==="sphere" || (axis===1 && item.kind==="cylinder")) continue;
      axes.push({key:item.name+" · "+"XYZ"[axis],unit:"µm",value:item.size[axis],
        set:(model,v)=>{(model as Volume).items[i].size[axis]=v}});
    }
  });
  const [study, chooseStudy] = useState(axes.length?"Optimize":"Refine mesh");
  const search=study==="Optimize", random=study==="Monte Carlo", grid=study!=="Refine mesh";
  const [target,setTarget]=useState(0), [margin,setMargin]=useState(0);
  const [seed, reseed] = useState(42),
    [draws, setDraws] = useState(16), [bound, constrain] = useState(""),
    [side, direction] = useState("≤"), [threshold, setThreshold] = useState(0);
  const [count, size] = useState(3),
    [tolerance, limit] = useState(1),
    [samples, save] = useState<Sample[]>([]),
    [metric, measure] = useState(""),
    [goal, optimize] = useState("Maximize"),
    [selected, pick] = useState(0),
    [stage, status] = useState(""),
    [error, fail] = useState(""),
    [indices, choose] = useState([0, 1]),
    [span, range] = useState([10, 10]),
    [position, drag] = useState([0, 0]);
  const worker = useRef<AbortController | null>(null);
  useEffect(() => () => worker.current?.abort(), []);
  const [single,fixSecond]=useState(false);
  const one=search && (single || axes.length===1);
  const active = indices.map((i) => axes[i]);
  const duplicateWidth =
    !one && active.some((a) => a?.key === "Pair width") &&
    active.some((a) => a?.key.endsWith(" width") && a.key !== "Pair width");
  const lists = active.map((a, i) => one && i===1 ? [0,0] :
    Array.from(
      { length: count },
      (_, j) => (a?.value ?? 0) + ((Math.abs(a?.value ?? 0) || 1) * ((2 * j) / (count - 1) - 1) * span[i]) / 100,
    ),
  );
  const known: string[] = [];
  if (base.equations) known.push(...base.equations.map((eq) => "Mean " + eq.name + " (" + eq.unit + ")"));
  else if (base.format === 3) {
    if (base.physics === "wave") known.push("Transmission", "Reflection");
    if (base.physics === "scattering") {
      if (base.irradiance !== undefined) known.push("Peak temperature (K)", "Absorbed power (W)");
      known.push("Scattering (µm²)", "Absorption (µm²)", "Extinction (µm²)");
    }
    if (base.physics === "joule" || base.physics === "heat") known.push("Peak temperature (K)");
    if (base.physics === "joule" || base.physics === "current") known.push("Joule power (W)");
    if (base.structural) known.push("Peak displacement (nm)", "Peak von Mises (MPa)");
    if (base.physics === "static") known.push("Peak |Electric field| (V/m)");
  } else {
    if (base.physics.optical) {
      if (base.bend) known.push("Mode 1 attenuation (dB/m)");
      if (base.study.count === 2 && base.items.length === 2 && base.items.every((item) => item.op === "layer"))
        known.push("Ideal transfer at 50 µm");
      known.push("Mode 1 Re(neff)");
    }
    if (base.physics.heat) known.push("Peak temperature (K)");
    if (base.physics.electric === "current") known.push("Joule power (W/m)");
    if (base.physics.electric !== "off") known.push("Peak electric field (V/m)");
  }
  const offsets = active.map((a,i)=>search && margin && !(one && i===1) ? (Math.abs(a?.value ?? 0)||1)*margin/100 : 0);
  const caseCount=designCases(0,0,offsets).length;
  const labels = samples.length
    ? Object.keys(samples[0].values).filter((key) => samples.every((s) => s.cases.every(row=>Number.isFinite(row[key]))))
    : [...new Set([...known, ...(metric ? [metric] : [])])];
  const label = metric || known[0] || labels[0] || "";
  const values = samples.map((s) => s.values[label]);
  const unitOf=(key:string)=>key.match(/\(([^()]*)\)$/)?.[1] ?? "";
  const constrained = !!bound && labels.includes(bound) && bound!==label;
  function ranking(rows:Sample[], objective:string) {
    const scores=rows.map(s=>scoreDesign(s.cases,objective,goal,target));
    const limits=constrained?rows.map(s=>scoreDesign(s.cases,bound,side==="≤"?"Minimize":"Maximize",0)):[];
    return {...rankDesigns(scores,goal==="Maximize",limits,side==="≤",threshold),scores,limits};
  }
  const {available,frontier,scores} = ranking(samples,label);
  const best = available[0];
  const sampleCount = random || search ? draws : count**2;
  const mean = values.reduce((sum,v)=>sum+v,0)/Math.max(1,values.length);
  const spread = Math.sqrt(values.reduce((sum,v)=>sum+(v-mean)**2,0)/Math.max(1,values.length-1));
  const sample = samples[selected];
  const differences = values.slice(1).map((v, i) => changePercent(values[i], v));
  const stable = differences.length >= 2 && differences.slice(-2).every((v) => v <= tolerance);
  function variant(x: number, y: number) {
    if (duplicateWidth) throw Error("Choose independent dimensions.");
    const model = structuredClone(base);
    if (model.format===3) delete model.bisections;
    active[0].set(model, x);
    if (!one) active[1].set(model, y);
    return model.format === 2 ? resolve(model) : prepare(model);
  }
  let preview = base,
    invalid = "";
  if (grid && !sample)
    try {
      preview = variant(
        ...(active.map((a, i) => one && i===1 ? 0 : a.value + ((Math.abs(a.value) || 1) * position[i]) / 100) as [number, number]),
      );
    } catch (e) {
      invalid = (e as Error).message;
    }
  function reset() {
    save([]);
    fail("");
    pick(0);
  }
  async function execute() {
    reset();
    const controller = new AbortController();
    worker.current = controller;
    const rows: Sample[] = [];
    let objective = label;
    const plan = grid
      ? search ? [nextDesign(lists,[],0)] : random ? tolerancePairs(lists,draws,seed) : lists[1].flatMap((y) => lists[0].map((x) => [x, y]))
      : [0.5, 0.7, 0.85, 1, 1.2, 1.45, 1.75, 2.1].map((x) => [x, 0]);
    const seen = new Set<string>();
    try {
      for (const [x, y] of plan) {
        const model = grid ? variant(x, y) : refined(base, x);
        if (!grid) {
          const key = JSON.stringify(model.format === 2 ? model.study.res : model.grid);
          if (seen.has(key)) continue;
          seen.add(key);
        }
        const start = performance.now();
        const cases:Record<string,number>[]=[];
        let cells=0;
        for (const [a,b] of designCases(x,y,offsets)) {
          const candidate=cases.length ? variant(a,b) : model;
          if (candidate.format === 3) {
            const warnings = validate(candidate);
            if (warnings.length) throw Error(warnings[0].message);
          }
          const prefix = rows.length + 1 + " / " + (grid && search ? draws : plan.length) + " · "+(caseCount>1?"Case "+(cases.length+1)+"/"+caseCount+" · ":"");
          status(prefix + "Solving");

          const data = await runJob<Result | VolumeResult>(candidate, "solve", controller.signal, (msg) =>
            status(prefix + msg),
          );
          if (controller.signal.aborted) return;
          const metrics: Record<string, number> = Object.fromEntries(
            "observables" in data
              ? data.observables
              : data.metrics.filter(
                  ([key]) =>
                    ![
                      "Free edges",
                      "Relative residual",
                      "Min. steps / λ",
                      "Feedback iterations",
                      "Temperature defect (K)",
                    ].includes(key),
                ),
          );
          for (const f of data.fields)
            metrics["Peak |" + f.name + "| (" + f.unit + ")"] = (("cellValues" in f && f.cellValues) || f.values).reduce(
              (a, v) => Math.max(a, Math.abs(v)),
              0,
            );
          if(!cases.length)cells=data.cells.length;
          cases.push(metrics);
        }
        const metrics=cases[0];
        if (!objective) objective = Object.keys(metrics)[0];
        if (!cases.every(row=>Number.isFinite(row[objective]))) throw Error("Observable unavailable. Choose another quantity.");

        if (!grid && rows.at(-1)?.cells === cells) continue;
        rows.push({ cases, model, x, y, cells, values: metrics, seconds: (performance.now() - start) / 1000 });
        save([...rows]);
        if (grid && search) {
          const {limits,available:feasible}=ranking(rows,objective);
          if (!limits.every(Number.isFinite)) throw Error("Constraint unavailable for this design.");

          const centre = feasible[0] ?? limits.indexOf(side==="≤" ? Math.min(...limits) : Math.max(...limits));
          const next = nextDesign(lists,rows,centre);
          if (rows.length<draws && next.length) plan.push(next);
          pick(rows.length===plan.length ? centre : rows.length-1);
        } else pick(rows.length - 1);
        if (
          !grid &&
          rows.length >= 3 &&
          rows
            .slice(-2)
            .every(
              (s, i) => changePercent(rows[rows.length - 3 + i].values[objective], s.values[objective]) <= tolerance,
            )
        )
          break;
      }
    } catch (e) {
      fail(controller.signal.aborted ? "Stopped. Completed samples retained." : (e as Error).message);
    } finally {
      worker.current = null;
      status("");
    }
  }
  return (
    <div className="study-lab">
      <div>
        {stage ? (
          <button onClick={() => worker.current?.abort()}>Stop</button>
        ) : (
          <button className="primary" onClick={execute}>
            {grid ? "Run " + sampleCount + " designs" : "Run refinement"}
          </button>
        )}
        {stage && grid && samples.length > 0 && (
          <small>
            About{" "}
            {Math.ceil(((sampleCount - samples.length) * samples.reduce((a, s) => a + s.seconds, 0)) / samples.length)} s
            left at observed speed
          </small>
        )}
        <fieldset disabled={!!stage}>
          <div className="design-methods">
            {["Optimize","Design grid","Monte Carlo","Refine mesh"].map(text=>
              <button key={text} disabled={text==="Optimize" ? !axes.length : text!=="Refine mesh" && axes.length<2}
                aria-pressed={study===text} onClick={()=>{chooseStudy(text);reset()}}>{text}</button>)}
          </div>
          {grid ? (
            <>
              {search && axes.length>1 && <Options caption="Vary" label="Variable count" value={one?"1":"2"} onPick={v=>{fixSecond(v==="1");reset()}}>
                <option value="1">One input</option><option value="2">Two inputs</option>
              </Options>}
              {active.slice(0,one?1:2).map((a, i) => (
                <div key={i}>
                  <Options
                    caption={random || search ? "Input "+(i+1) : i ? "Rows" : "Columns"}
                    label={i ? "Row parameter" : "Column parameter"}
                    value={indices[i]}
                    onPick={(nextValue) => {
                      choose(indices.map((v, k) => (k === i ? +nextValue : v===+nextValue ? indices[i] : v)));
                      reset();
                    }}
                  >
                    {axes.map((axis, j) => (
                      <option key={j} value={j} disabled={!one && indices[1 - i] === j}>
                        {axis.key}{axis.unit && " · " + axis.unit}
                      </option>
                    ))}
                  </Options>
                  <NumberBox
                    label="Half range"
                    unit="%"
                    min={0.1}
                    max={90}
                    value={span[i]}
                    onChange={(v) => {
                      range(span.map((n, k) => (i === k ? v : n)));
                      drag([0, 0]);
                      reset();
                    }}
                  />
                  <label>
                    Preview · {numeric(a.value + ((Math.abs(a.value) || 1) * position[i]) / 100)} {a.unit}
                    <input
                      type="range"
                      min={-span[i]}
                      max={span[i]}
                      step="any"
                      value={position[i]}
                      onChange={(e) => {
                        drag(position.map((v, k) => (i === k ? +e.target.value : v)));
                        reset();
                      }}
                    />
                  </label>
                </div>
              ))}
              {search ? <>
                <NumberBox label="Design budget" min={3} max={100} integer value={draws} onChange={v=>{setDraws(v);reset()}}/>
                <NumberBox label="Input tolerance" unit="%" min={0} max={50} value={margin} help="Check all four corners around each design. Offsets use the original input magnitudes or one unit at zero." onChange={v=>{setMargin(v);reset()}}/>
                {margin>0 && <small>{caseCount*draws} solves maximum · worst sampled outcome</small>}
              </> : random ? <>
                <NumberBox label="Samples" min={2} max={100} integer value={draws} onChange={v=>{setDraws(v);reset()}}/>
                <NumberBox label="Seed" min={0} max={4294967295} integer value={seed} onChange={v=>{reseed(v);reset()}}/>
                <p>Independent uniform variation inside each range.</p>
              </> : <NumberBox
                label="Points per axis"
                min={2}
                max={7}
                integer
                value={count}
                onChange={(v) => {
                  size(v);
                  reset();
                }}
              />}

            </>
          ) : (
            <>
              <NumberBox label="Tolerance" unit="%" value={tolerance} min={0.001} max={100} onChange={limit} />
              <p>
                Stop after two successive changes meet tolerance, or at the mesh limit. Start at half resolution. Mode
                numbers follow solver rank.
              </p>
            </>
          )}
          {labels.length > 0 && (
            <Options caption="Observable" label="Observable" value={label} onPick={(nextValue) => measure(nextValue)}>
              {labels.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </Options>
          )}
          {grid && (
            <Options label="Objective" value={goal} onPick={(nextValue) => optimize(nextValue)}>
              <option>Maximize</option>
              <option>Minimize</option><option>Target</option>
            </Options>
          )}
          {grid && goal==="Target" && <NumberBox label="Target value" unit={unitOf(label)} value={target} onChange={setTarget}/>}
          {grid && (search || samples.length>0) && labels.length>1 && <>
            <Options caption="Constraint" label="Constraint" value={constrained?bound:""} onPick={v=>{constrain(v);setThreshold(samples[0]?.values[v]??0)}}>
              <option value="">None</option>
              {labels.filter(k=>k!==label).map(k=><option key={k} value={k}>{k}</option>)}
            </Options>
            {constrained && <>
              <Options label="Constraint direction" value={side} onPick={direction}><option>≤</option><option>≥</option></Options>
              <NumberBox label="Limit" unit={unitOf(bound)} value={threshold} onChange={setThreshold}/>
            </>}
          </>}
        </fieldset>

        {error && <p role="alert">{error}</p>}
        <p role="status">{stage}</p>
      </div>
      <div>
        {!sample ? (
          <>
            <Geometry model={preview} />
            <p>{invalid || "XY projection · " + base.name}</p>
            {grid && (
              <button disabled={!!invalid || !!stage} onClick={() => apply(preview)}>
                Use preview
              </button>
            )}
            {!grid && <p>Select the observable before refining. After a run, inspect any additional field peaks.</p>}
          </>
        ) : (
          <>
            <strong>
              {label} · {numeric(values[selected], 7)}
            </strong>
            {label.startsWith("Ideal transfer") && (
              <p>
                Two-mode estimate for identical, lossless guides with even and odd supermodes. Verify mode character
                before interpreting.
              </p>
            )}
            {grid ? (
              search ? <><Geometry model={sample.model}/>{(margin>0 || goal==="Target") && <p>{margin>0?"Worst sampled ":""}{goal==="Target"?"absolute error":"value"} · {numeric(scores[selected],6)}</p>}<CurvePlot values={scores} selected={selected} pick={pick} /></> : random ? <p>Mean {numeric(mean,6)} · sample SD {values.length>1?numeric(spread,5):"—"} · {values.length} samples</p> :
              <Matrix columns={lists[0]} rows={lists[1]} values={values} pick={pick} selected={selected} />
            ) : (
              <>
                <CurvePlot values={values} selected={selected} pick={pick} />
                <p>
                  {stable ? "Within tolerance" : stage ? "Refining" : "Tolerance not established"} · observed mesh
                  sensitivity, not an error bound.
                </p>
              </>
            )}
            {grid && constrained && <p>{available.length} of {samples.length} meet the limit · {frontier.size} Pareto designs</p>}
            {grid && best!==undefined && (
              <button disabled={!!stage} onClick={() => pick(best)}>
                {goal === "Target" ? "Closest sample · error" : goal === "Maximize" ? "Highest sample" : "Lowest sample"} · {numeric(scores[best], 6)}
              </button>
            )}
            <div className="sample-list">
              {samples.map((s, i) => (
                <button key={i} aria-pressed={i === selected} onClick={() => pick(i)}>
                  {grid && constrained && (frontier.has(i)?"Pareto · ":available.includes(i)?"":"Outside · ")}
                  {grid ? numeric(s.x) + (one?"":" × " + numeric(s.y)) : s.cells + " cells"} · {numeric(values[i], 6)}{" "}
                  {grid || !i
                    ? ""
                    : Number.isFinite(differences[i - 1])
                      ? " · Δ " + numeric(differences[i - 1], 3) + "%"
                      : " · zero baseline"}{" "}
                  · {s.seconds.toFixed(2)} s
                </button>
              ))}
            </div>
            <button disabled={!!stage || (grid && constrained && !available.includes(selected))} onClick={() => apply(sample.model)}>
              Use selected inputs
            </button>
            <button
              onClick={() =>
                download(
                  [
                    [
                      grid ? active[0].key + " (" + active[0].unit + ")" : "resolution factor",
                      grid && !one ? active[1].key + " (" + active[1].unit + ")" : "unused",
                      "case",
                      "nominal elements",
                      "design seconds",
                      ...Object.keys(sample.values),
                    ]
                      .map((header) => '"' + header.replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"')
                      .join(","),
                    ...samples.flatMap(s=>designCases(s.x,s.y,offsets).map(([a,b],i)=>[a,b,i,s.cells,s.seconds,...Object.keys(sample.values).map(key=>s.cases[i][key])].join(","))),
                  ].join("\n"),
                  "study.csv",
                )
              }
            >
              Export CSV
            </button>
          </>
        )}
      </div>
    </div>
  );
}
