import { useEffect, useMemo, useRef, useState } from "react";
import { X, ScanSearch } from "lucide-react";
import { GalleryImage } from "./gallery";
import { exampleData } from "./exampleData";
import { project } from "./catalog";
import { preset, type VolumeResult } from "./solid";
import { prepare } from "./project3";
import { type Result } from "./model";
import { planarSolver, volumeSolver, runJob } from "./solver";
import { section } from "./tetra";
import type { Refinement, VerifiedRun } from "./Verification";

const showcases = [
  {
    name: "Hollow-core antiresonant fiber",
    method: "Optics · Capillary walls",
    metric: "Mode 1 Re(neff)",
    axis: 2,
    focus: [4.7, 0],
    zoom: 6,
  },
  {
    name: "Plasmonic bowtie nanoantenna",
    method: "Maxwell · 40 nm gap",
    metric: "Scattering (µm²)",
    axis: 2,
    focus: [0, 0],
    zoom: 5,
  },
  {
    name: "EV battery module busbar",
    method: "DC · Graded wall layers",
    metric: "Resistance (Ω)",
    axis: 1,
    depth: 0.725,
    focus: [1900, 0],
    zoom: 4,
  },
  {
    name: "High-voltage cable termination",
    method: "Electrostatics · Curved screen",
    metric: "Capacitance (pF)",
    axis: 1,
    focus: [850, -700],
    zoom: 5,
  },
  {
    name: "Thermo-optic silicon switch",
    method: "Coupled · Quadratic modes",
    metric: "Mode splitting",
    axis: 2,
    focus: [-0.5, 0.15],
    zoom: 2.4,
  },
].map((item) => ({ ...item, entry: exampleData.find((e) => e.name === item.name)! }));

type Showcase = (typeof showcases)[number];
type Mesh = Result | VolumeResult;
type Reading = Refinement["history"][number];

export function Showcases({ open, hardware }: { hardware: () => void; open: (name: string, volume: boolean) => void }) {
  const [selected, select] = useState<Showcase>();
  return (
    <section className="showcases" aria-label="Engineering showcases">
      <div className="showcase-title">
        <h2>Engineering showcases</h2>
        <button onClick={hardware}>Explore real-world engineering →</button>
      </div>
      <div className="showcase-strip">
        {showcases.map((item) => (
          <article key={item.name}>
            <button onClick={() => open(item.name, item.entry.kind === "volume")}>
              <GalleryImage entry={item.entry} mode="solution" caption="" />
              <strong>{item.name}</strong>
              <small>{item.method}</small>
            </button>
            <button onClick={() => select(item)} aria-label={"Inspect mesh for " + item.name}>
              <ScanSearch size={15} />
              Inspect mesh
            </button>
          </article>
        ))}
      </div>
      {selected && (
        <Inspector
          item={selected}
          close={() => select(undefined)}
          open={() => {
            select(undefined);
            open(selected.name, selected.entry.kind === "volume");
          }}
        />
      )}
    </section>
  );
}

function Inspector({ item, close, open }: { item: Showcase; close: () => void; open: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const active = useRef<AbortController | null>(null);
  const [mesh, setMesh] = useState<Mesh>();
  const [stage, report] = useState("Building mesh");
  const [error, fail] = useState("");
  const [axis, setAxis] = useState(item.axis);
  const [depth, setDepth] = useState(item.depth ?? 0.5);
  const [zoom, setZoom] = useState(1);
  const [center, pan] = useState([0, 0]);
  const [quality, color] = useState(true);
  const [opacity, fade] = useState(0.85);
  const [rows, record] = useState<Reading[]>([]);
  const [reason, finish] = useState("");
  const model = useMemo(() => (item.entry.kind === "volume" ? prepare(preset(item.name)) : project(item.name)), [item]);
  const size = model.format === 3 ? model.size : [model.w, model.h];
  const u = axis === 0 ? 1 : 0,
    v = axis === 2 ? 1 : 2;
  const scale = Math.min(930 / size[u], 530 / size[v]) * zoom;
  const plane = (depth - 0.5) * (size[axis] ?? 0);

  useEffect(() => {
    dialog.current!.showModal();
    const job = (active.current = new AbortController());
    const result =
      model.format === 3
        ? volumeSolver.run(model, "mesh", job.signal, report)
        : planarSolver.run(model, "mesh", job.signal, report);
    result
      .then((data) => {
        if (!job.signal.aborted) setMesh(data);
      })
      .catch((e) => {
        if (!job.signal.aborted) fail(e.message);
      })
      .finally(() => {
        if (!job.signal.aborted) report("");
      });
    return () => active.current?.abort();
  }, [model]);

  const cut = useMemo(
    () => (mesh && "volumes" in mesh ? section(mesh, [], axis, plane, false) : null),
    [mesh, axis, plane],
  );
  const stats = useMemo(() => {
    if (!mesh) return;
    const scores = ("volumes" in mesh ? mesh.ratios : mesh.quality).slice().sort((a, b) => a - b);
    return [0, 0.05, 0.5].map((p) => scores[Math.floor((scores.length - 1) * p)].toPrecision(3));
  }, [mesh]);
  useEffect(() => {
    if (!mesh || !canvas.current) return;
    const ctx = canvas.current.getContext("2d")!;
    ctx.clearRect(0, 0, 960, 560);
    const points = cut?.vertices ?? mesh.points;
    const scores = "volumes" in mesh ? mesh.ratios : mesh.quality;
    const x = (p: number[]) => 480 + (p[u] - center[0]) * scale;
    const y = (p: number[]) => 280 - (p[v] - center[1]) * scale;
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = "#daeaff99";
    ctx.globalAlpha = opacity;
    (cut?.triangles ?? mesh.cells).forEach(([a, b, c], i) => {
      const owner = cut?.owners[i] ?? i;
      ctx.beginPath();
      ctx.moveTo(x(points[a]), y(points[a]));
      ctx.lineTo(x(points[b]), y(points[b]));
      ctx.lineTo(x(points[c]), y(points[c]));
      ctx.closePath();
      ctx.fillStyle = quality ? "hsl(" + scores[owner] * 180 + " 80% 47%)" : mesh.labels[owner] ? "#287fc0" : "#22364c";
      ctx.fill();
      if (!cut) ctx.stroke();
    });
    if (cut) {
      ctx.beginPath();
      let start = true;
      for (const p of cut.wire) {
        if (!Number.isFinite(p[0])) {
          start = true;
          continue;
        }
        if (start) ctx.moveTo(x(p), y(p));
        else ctx.lineTo(x(p), y(p));
        start = false;
      }
      ctx.stroke();
    }
    const decade = 10 ** Math.floor(Math.log10(150 / scale));
    const length = [5, 2, 1].find((n) => n * decade * scale <= 150)! * decade;
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#081524d9";
    ctx.fillRect(12, 510, 176, 42);
    ctx.fillStyle = "#fff";
    ctx.font = "16px system-ui";
    ctx.fillText(length < 1 ? +(length * 1000).toPrecision(3) + " nm" : +length.toPrecision(3) + " µm", 24, 531);
    ctx.fillRect(24, 539, length * scale, 3);
  }, [mesh, cut, quality, opacity, center, scale, u, v]);

  async function compare() {
    const job = (active.current = new AbortController());
    record([]);
    finish("");
    fail("");
    report("Starting refinement");
    const { metric } = item;
    try {
      const draft = structuredClone(model);
      if (draft.format === 3 && draft.physics === "scattering") {
        // Hold the incident wave and physical absorbing shell fixed while resolving the tips.
        let previous: number | undefined;
        for (const nm of [32, 28, 24]) {
          for (const body of draft.items) body.meshSize = nm / 1000;
          const data = await volumeSolver.run(draft, "solve", job.signal, (s) => report(nm + " nm · " + s));
          const value = Number(data.metrics.find(([name]) => name === metric)?.[1]);
          if (!Number.isFinite(value)) throw Error("Missing scattering measurement");
          const change = previous === undefined || !value ? null : 100 * Math.abs((value - previous) / value);
          record((old) => [...old, { value, change, elements: data.cells.length, step: nm + " nm" }]);
          previous = value;
        }
        finish("Local spacing sweep complete. Check the gap field independently.");
      } else {
        draft.adaptiveLevels = 3;
        if (draft.format === 3) {
          if (draft.physics === "static") {
            draft.grid = [14, 14, 24];
            for (const body of draft.items) body.meshSize = 190;
          } else draft.adaptiveTarget = 1;
        } else if (draft.layerGrading) draft.study.res = 32;
        const result = await runJob<VerifiedRun, Reading>(
          { model: draft, quantity: metric, tolerance: 1, streamLevels: true },
          "refine",
          job.signal,
          report,
          (row) => record((old) => [...old, row]),
        );
        const study = result.data.refinement!;
        record(study.history);
        finish(study.reason);
      }
    } catch (e) {
      if (!job.signal.aborted) fail((e as Error).message);
    } finally {
      if (active.current === job) report("");
    }
  }

  return (
    <dialog ref={dialog} className="mesh-inspector" aria-label={item.name} onCancel={close}>
      <header>
        <h2>{item.name}</h2>
        <button aria-label="Close mesh inspector" onClick={close}>
          <X size={18} />
        </button>
      </header>
      <p>{item.entry.description}</p>
      {mesh && (
        <>
          <div className="mesh-tools">
            {model.format === 3 && (
              <>
                <select
                  aria-label="Section normal"
                  value={axis}
                  onChange={(e) => {
                    setAxis(+e.target.value);
                    pan([0, 0]);
                    setDepth(0.5);
                  }}
                >
                  {["X", "Y", "Z"].map((a, i) => (
                    <option value={i} key={a}>
                      {a} cut
                    </option>
                  ))}
                </select>
                <label>
                  Depth{" "}
                  <input
                    type="range"
                    min=".01"
                    max=".99"
                    step=".005"
                    value={depth}
                    onChange={(e) => setDepth(+e.target.value)}
                  />
                  {+plane.toPrecision(4)} µm
                </label>
              </>
            )}
            <button
              onClick={() => {
                setAxis(item.axis);
                setDepth(item.depth ?? 0.5);
                pan(item.focus);
                setZoom(item.zoom);
              }}
            >
              Feature close-up
            </button>
            <button
              onClick={() => {
                pan([0, 0]);
                setZoom(1);
              }}
            >
              Fit
            </button>
            <label>
              Zoom{" "}
              <input type="range" min="1" max="16" step=".1" value={zoom} onChange={(e) => setZoom(+e.target.value)} />
            </label>
            <label>
              Opacity{" "}
              <input type="range" min=".1" max="1" step=".05" value={opacity} onChange={(e) => fade(+e.target.value)} />
            </label>
            <label>
              <input type="checkbox" checked={quality} onChange={(e) => color(e.target.checked)} /> Quality
            </label>
          </div>
          <canvas
            width="960"
            height="560"
            ref={canvas}
            aria-label="Finite element mesh"
            title="Click to center"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              pan([
                center[0] + (((e.clientX - rect.left) / rect.width - 0.5) * 960) / scale,
                center[1] - (((e.clientY - rect.top) / rect.height - 0.5) * 560) / scale,
              ]);
            }}
          />
          <div className="mesh-tools">
            <b>
              {mesh.cells.length.toLocaleString()} {cut ? "physical tetrahedra" : "triangles"}
            </b>
            {quality && (
              <span>
                0 <i /> 1
              </span>
            )}
            <span>
              Min {stats?.[0]} · 5th percentile {stats?.[1]} · Median {stats?.[2]}
            </span>
          </div>
        </>
      )}
      {mesh && (
        <p>Click to recenter. Quality covers the full physical mesh. The convergence table reports separate solves.</p>
      )}
      <p role="status">{stage || reason}</p>
      {error && <p role="alert">{error}</p>}
      {!!rows.length && (
        <table>
          <thead>
            <tr>
              <th>Step</th>
              <th>Elements</th>
              <th>{item.metric}</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{r.step}</td>
                <td>{r.elements.toLocaleString()}</td>
                <td>{r.value.toPrecision(7)}</td>
                <td>{r.change == null ? "—" : r.change.toPrecision(3) + "%"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <footer>
        {stage ? (
          <button
            onClick={() => {
              if (!mesh) {
                close();
                return;
              }
              active.current?.abort();
              report("");
              finish("Cancelled");
            }}
          >
            Cancel
          </button>
        ) : (
          <button onClick={compare}>Run convergence</button>
        )}
        <small>
          {item.metric} ·{" "}
          {model.format === 3 && model.physics === "scattering" ? "32 → 28 → 24 nm" : "Up to 3 meshes · 1% target"}
        </small>
        <button onClick={open}>Open model</button>
      </footer>
    </dialog>
  );
}
