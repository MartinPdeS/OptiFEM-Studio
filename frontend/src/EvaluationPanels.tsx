import {resultFields} from "./fieldRegistry";
import {FormulaMenu} from "./FormulaMenu";
import { useMemo, useState } from "react";
import { derive } from "./derived";
import { compareModes, integrateField, lineReadings, type Solution } from "./evaluation";
import { download, numeric, type Result } from "./model";
import type { Model } from "./geometry";
import "./evaluation.css";

function Regions({
  model,
  data,
  value,
  onChange,
  whole,
}: {
  model: Model;
  data: Solution;
  value: number;
  onChange: (i: number) => void;
  whole?: boolean;
}) {
  const layers = model.format === 2 ? model.items : model.items.filter((s) => s.op === "layer");
  const labels = useMemo(() => [...new Set(data.labels)].sort((a, b) => a - b), [data.labels]);
  return (
    <label>
      Region
      <select value={value} onChange={(e) => onChange(+e.target.value)}>
        {whole && <option value={-1}>Whole mesh</option>}
        {labels.map((i) => (
          <option key={i} value={i}>
            {i === 0 ? "Background" : (layers[i - 1]?.name ?? "Region " + i)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Evaluate({ model, data, index }: { model: Model; data: Solution; index: number }) {
  const volume = "volumes" in data;
  const [region, select] = useState(-1);
  const [formula, type] = useState("f" + (index + 1));
  const [unit, setUnit] = useState(data.fields[index]?.unit ?? "");
  const [checked, check] = useState(false);
  const [mode, choose] = useState("Integrate");
  const [start, from] = useState(volume ? "0, 0, 0" : "0, 0");
  const [end, to] = useState(volume ? "0.1, 0, 0" : "0.1, 0");
  const [steps, count] = useState(128);
  const [error, warn] = useState("");
  const [output, show] = useState<{ summary: string[][]; csv: string; profile?: number[] } | null>(null);
  const [source, remember] = useState<Solution>();
  const [label, name] = useState("");
  const signature = JSON.stringify([model.format,data.fields.map(f=>[f.name,f.unit]),
    model.items.map(item=>item.name)]);
  const key = "ofem:measurements:"+signature;
  const [revision, refresh] = useState(0);
  const recipe = {formula,unit,checked,mode,start,end,steps,region,label};
  const library = useMemo((): (typeof recipe)[]=>{
    try {
      const recipes = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (Array.isArray(recipes)) return recipes.filter(r=>r && typeof r.label==="string" &&
        typeof r.formula==="string" && typeof r.unit==="string" && typeof r.checked==="boolean" &&
        typeof r.start==="string" && typeof r.end==="string" && Number.isInteger(r.steps) &&
        ["Point","Line","Integrate"].includes(r.mode) && Number.isInteger(r.region));
    } catch { /* The evaluation form also works without browser storage. */ }
    return [];
  },[key,revision]);
  function save(entries:typeof library) {
    try {
      localStorage.setItem(key,JSON.stringify(entries));
      refresh(v=>v+1);
    } catch {warn("Cannot save measurements in this browser.");}
  }
  return (
    <form
      className="evaluation"
      onChange={() => {
        show(null);
        warn("");
      }}
      onSubmit={(e) => {
        e.preventDefault();
        try {
          const result = derive(data.fields, formula, "Derived " + (data.fields.length + 1), unit, checked,volume?data:undefined);
          const {values, unit: outputUnit} = result;
          const summary: string[][] = [];
          let csv = "";
          let profile: number[] | undefined;
          if (mode === "Integrate") {
            const { measure, bulk, mean, boundary, edge } = integrateField(data, values, region);
            const area = volume ? "µm³" : "µm²",
              surface = volume ? "µm²" : "µm",
              prefix = outputUnit && outputUnit !== "1" ? outputUnit + " · " : "";
            summary.push(
              [volume ? "Volume" : "Area", String(measure), area],
              ["Mean", String(mean), outputUnit],
              ["Integral", String(bulk), prefix + area],
              [volume ? "Surface area" : "Perimeter", String(boundary), surface],
              ["Boundary integral", String(edge), prefix + surface],
            );
            csv =
              "quantity,value,unit\n" +
              summary.map((row) => row.map((v) => '"' + v.replaceAll('"', '""') + '"').join(",")).join("\n");
          } else {
            const [a, b] = [start, mode === "Point" ? start : end].map((text) =>
              text.split(",").map((x) => (x.trim() ? Number(x) : NaN)),
            );
            const line = lineReadings(data, values, a, b, mode === "Point" ? 1 : steps);
            summary.push(["Start", String(line.samples[0].at(-1)), outputUnit]);
            if (mode === "Line") profile=line.samples.map(row=>row.at(-1)!);
            if (mode === "Line")
              summary.push(
                ["End", String(line.samples.at(-1)!.at(-1)), outputUnit],
                ["Length", String(line.length), "µm"],
                ["Line integral", String(line.integral), outputUnit + " · µm"],
              );
            csv =
              "distance_um,x_um,y_um," +
              (volume ? "z_um," : "") +
              "value\n" +
              line.samples
                .slice(0, mode === "Point" ? 1 : undefined)
                .map((r) => r.join(","))
                .join("\n");
          }
          show({ summary, csv, profile });
          remember(data);
          warn("");
        } catch (err) {
          show(null);
          warn((err as Error).message);
        }
      }}
    >
      <div>
        <details>
          <summary data-help="Saved in this browser for matching dimensions, field order and region names. Review coordinates and regions after edits.">Measurement library · {library.length}</summary>
          {library.map(r=><div className="spread" key={r.label}>
            <button type="button" onClick={()=>{
              type(r.formula);setUnit(r.unit);check(r.checked);choose(r.mode);from(r.start);to(r.end);
              count(r.steps);select(r.region);name(r.label);show(null);warn("");
            }}>{r.label}</button>
            <button type="button" aria-label={"Delete "+r.label} onClick={()=>save(library.filter(item=>item.label!==r.label))}>×</button>
          </div>)}
          <label>Measurement name<input maxLength={70} value={label} onChange={e=>name(e.target.value)}/></label>
          <button type="button" disabled={!label.trim()} onClick={()=>save([...library.filter(r=>r.label!==label),recipe])}>
            {library.some(r=>r.label===label)?"Update measurement":"Save measurement"}
          </button>
        </details>
        <label>
          Measurement
          <select aria-label="Measurement" value={mode} onChange={(e) => choose(e.target.value)}>
            {["Integrate", "Point", "Line"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Field expression
          <input required maxLength={180} value={formula} onChange={(e) => type(e.target.value)} />
        </label>
        <FormulaMenu volume={volume} count={data.fields.length} choose={type}/>
        <label>
          Output unit
          <input value={unit} maxLength={32} onChange={(e) => setUnit(e.target.value)} />
        </label>
        <label>
          Check dimensions
          <input type="checkbox" checked={checked} onChange={e=>{check(e.target.checked);setUnit("")}}/>
        </label>
        <small>{checked ? "Leave the unit blank to infer SI units, or enter a compatible unit for conversion." : "Manual label only. Enable dimension checks to convert units."}</small>
        <details>
          <summary>Field references</summary>
          {resultFields(model,data.fields).map((f, i) => (
            <div key={i} data-help={f.group}>
              f{i + 1} · {f.name} ({f.unit})
            </div>
          ))}
          <small>Use + − * / ^, sqrt, abs, min(f1), max(f1).</small>
        </details>
      </div>
      <div>
        {mode === "Integrate" ? (
          <Regions model={model} data={data} value={region} onChange={select} whole />
        ) : (
          <>
            <label>
              Start ({volume ? "x, y, z" : "x, y"} in µm)
              <input value={start} onChange={(e) => from(e.target.value)} />
            </label>
            {mode === "Line" && (
              <>
                <label>
                  End (µm)
                  <input value={end} onChange={(e) => to(e.target.value)} />
                </label>
                <label>
                  Intervals
                  <input
                    type="number"
                    min={1}
                    max={4096}
                    required
                    value={steps}
                    onChange={(e) => count(+e.target.value)}
                  />
                </label>
              </>
            )}
          </>
        )}
        <small>
          {volume ? "Linear interpolation of derived nodal samples" : "Cell values"} ·{" "}
          {mode === "Line"
            ? "Trapezoidal sampling. Increase intervals near interfaces."
            : "Coordinates in µm."}
        </small>
        <button className="primary" type="submit">
          Evaluate expression
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {output && source === data && (
        <div aria-live="polite">
          {output.profile && <LineProfile values={output.profile}/>}
          {output.summary.map(([key, v, u]) => (
            <div key={key} className="spread">
              {key}
              <b>
                {numeric(+v, 7)} {u}
              </b>
            </div>
          ))}
          <button type="button" onClick={() => download(output.csv, "measurements.csv")}>
            Export measurements
          </button>
        </div>
      )}
    </form>
  );
}

export function ModalAnalysis({ data, model }: { data: Result; model: Extract<Model, { format: 2 }> }) {
  const [a, first] = useState(0),
    [b, second] = useState(data.phasors!.length > 1 ? 1 : 0);
  const [region, select] = useState(data.labels.includes(1) ? 1 : data.labels[0]);
  const wavelength = model.study.wavelength;
  const result = useMemo(() => {
    try {
      return compareModes(data, a, b, region, wavelength);
    } catch (err) {
      return (err as Error).message;
    }
  }, [data, a, b, region, wavelength]);
  return (
    <section className="evaluation">
      <div>
        {[a, b].map((v, i) => (
          <label key={i}>
            {i ? "Comparison mode" : "Reference mode"}
            <select
              aria-label={i ? "Comparison mode" : "Reference mode"}
              value={v}
              onChange={(e) => (i ? second : first)(+e.target.value)}
            >
              {data.phasors!.map((_, k) => (
                <option key={k} value={k}>
                  Mode {k + 1}
                </option>
              ))}
            </select>
          </label>
        ))}
        <Regions model={model} data={data} value={region} onChange={select} />
      </div>
      {typeof result === "string" ? (
        <p role="alert">{result}</p>
      ) : (
        <>
          <div>
            <strong>
              Mode {a + 1} · {wavelength} nm
            </strong>
            <p>Region share of |E|² · {numeric(result.confinement * 100)}%</p>
            <p>
              Intensity centroid · ({numeric(result.x)}, {numeric(result.y)}) µm
            </p>
            <button
              onClick={() =>
                download(
                  JSON.stringify(
                    { wavelengthNm: wavelength, modes: [a + 1, b + 1], region, ...result },
                    null,
                    2,
                  ),
                  "mode-analysis.json",
                )
              }
            >
              Export mode analysis
            </button>
          </div>
          <div>
            <strong>Electric field overlap · {numeric(result.overlap * 100, 6)}%</strong>
            <p>
              |Δ Re(nₑff)| · {result.gap === undefined ? "Unavailable" : numeric(result.gap, 7)}
              <br />
              Beat length · {result.beat ? numeric(result.beat, 7) + " µm" : "No finite beat"}
            </p>
            <small>
              Squared normalized complex vector overlap across the whole section. Power transfer also depends
              on excitation and losses.
            </small>
          </div>
        </>
      )}
    </section>
  );
}

function LineProfile({values}:{values:number[]}) {
  const lo = Math.min(...values), hi = Math.max(...values);
  return <figure style={{margin:0}}>
    <figcaption>Line profile · {numeric(lo,5)} to {numeric(hi,5)}</figcaption>
    <svg viewBox="0 0 250 80" role="img" aria-label="Sampled value versus distance" style={{width:"100%"}}>
      <path d="M3 3 V77 H247" stroke="var(--line)" fill="none"/>
      <polyline stroke="var(--blue)" strokeWidth="1.5" fill="none"
        points={values.map((v,i)=>[4+242*i/(values.length-1), hi===lo?40:74-68*(v-lo)/(hi-lo)].join(",")).join(" ")}/>
    </svg>
  </figure>;
}
