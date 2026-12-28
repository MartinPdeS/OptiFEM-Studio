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
  const [mode, choose] = useState("Integrate");
  const [start, from] = useState(volume ? "0, 0, 0" : "0, 0");
  const [end, to] = useState(volume ? "0.1, 0, 0" : "0.1, 0");
  const [steps, count] = useState(128);
  const [error, warn] = useState("");
  const [output, show] = useState<{ summary: string[][]; csv: string } | null>(null);
  const [source, remember] = useState<Solution>();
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
          const values = derive(data.fields, formula, "Derived " + (data.fields.length + 1), unit).values;
          const summary: string[][] = [];
          let csv = "";
          if (mode === "Integrate") {
            const { measure, bulk, mean, boundary, edge } = integrateField(data, values, region);
            const area = volume ? "µm³" : "µm²",
              surface = volume ? "µm²" : "µm",
              prefix = unit && unit !== "1" ? unit + " · " : "";
            summary.push(
              [volume ? "Volume" : "Area", String(measure), area],
              ["Mean", String(mean), unit],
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
            summary.push(["Start", String(line.samples[0].at(-1)), unit]);
            if (mode === "Line")
              summary.push(
                ["End", String(line.samples.at(-1)!.at(-1)), unit],
                ["Length", String(line.length), "µm"],
                ["Line integral", String(line.integral), unit + " · µm"],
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
          show({ summary, csv });
          remember(data);
          warn("");
        } catch (err) {
          show(null);
          warn((err as Error).message);
        }
      }}
    >
      <div>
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
        <label>
          Output unit
          <input value={unit} maxLength={32} onChange={(e) => setUnit(e.target.value)} />
        </label>
        <details>
          <summary>Field references</summary>
          {data.fields.map((f, i) => (
            <div key={i}>
              f{i + 1} · {f.name} ({f.unit})
            </div>
          ))}
          <small>Use + − * / ^, sqrt, abs, min(f1), max(f1). Set the output unit manually.</small>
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
