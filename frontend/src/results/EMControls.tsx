import { useEffect, useMemo, useState } from "react";
import { Download, Pause, Play } from "lucide-react";
import { download, type Point, type Project } from "../model";
import type { Vec, Volume } from "../solid";
import { locate } from "../tetra";
import { cellAt } from "../planarIndex";
import {
  energyMaterials,
  initial,
  modal,
  modeSummary,
  projectField,
  samples,
  waveField,
  type EMData,
  type Selection,
} from "./electromagnetics";

type Model = Project | Volume;
type Snapshot = { project: Model; data: EMData };

function Segments<T extends string>({
  label,
  values,
  active,
  choose,
}: {
  label: string;
  values: readonly T[];
  active: T;
  choose: (v: T) => void;
}) {
  return (
    <div className="em-segments" role="group" aria-label={label}>
      {label === "Mode" && <small>Mode</small>}
      {values.map((value) => (
        <button
          key={value}
          aria-pressed={value === active}
          onClick={() => choose(value)}
          data-help={
            label === "Component" && value === "Total"
              ? "Vector magnitude across all three components."
              : value === "Pol"
              ? "Project onto the incident polarization axis."
              : value === "S"
                ? "Time-averaged power flux ½ Re(E × H*)."
                : value === "Energy"
                  ? "Cycle-averaged electromagnetic energy density for lossless, nondispersive media."
                  : value === "Intensity"
                    ? "Squared electric field magnitude, |E|²."
                    : value === "Phase"
                      ? "Complex argument in radians. A zero phasor is displayed at zero."
                      : undefined
          }
        >
          {label === "Component" && value === "Total" ? "Norm" : value}
        </button>
      ))}
    </div>
  );
}

function Ellipse({ row, probe }: { row: number[]; probe: boolean }) {
  const [x, y, , u, v] = row;
  const radius = Math.hypot(x, y, u, v);
  if (!radius) return null;
  const angle = Math.atan2(2 * (x * y + u * v), x * x + u * u - y * y - v * v) / 2;
  const ratio = Math.max(-1, Math.min(1, (2 * (x * v - y * u)) / (radius * radius)));
  const ellipticity = Math.tan(Math.asin(ratio) / 2);
  return (
    <div
      className="em-ellipse"
      data-help="Transverse E at the sampled cell. Tilt is measured from +x. Ellipticity is the signed minor-to-major axis ratio for exp(−iωt)."
    >
      <svg viewBox="-32 -32 64 64" aria-label="Polarization ellipse" role="img">
        <path d="M-31 0H31 M0 -31V31" stroke="currentColor" opacity=".35" />
        <ellipse
          rx="27"
          ry={Math.max(0.25, 27 * Math.abs(ellipticity))}
          transform={"rotate(" + (-angle * 180) / Math.PI + ")"}
          fill="none"
          stroke="var(--blue)"
          strokeWidth="2"
        />
      </svg>
      <div>
        <b>Polarization · {probe ? "probe" : "peak |E|"}</b>
        <small>
          {Math.abs(ellipticity) > 0.999 ? "Circular" : "Tilt " + ((angle * 180) / Math.PI).toFixed(1) + "°"} · b/a{" "}
          {ellipticity.toFixed(2)}
        </small>
      </div>
    </div>
  );
}

export function useEM(
  data: EMData | null | undefined,
  model: Model,
  index: number,
  select: (i: number) => void,
  active: boolean,
  point: Point | Vec | null | undefined,
  reference: Snapshot | null | undefined,
  exportPhase?: number,
) {
  const source = data?.fields[index]?.name ?? "";
  const mode = Number(source.match(modal)?.[1]) || 0;
  const rows = useMemo(() => (data ? samples(data, source) : undefined), [data, source]);
  const magnetic = rows?.[0]?.length === 12;
  const scattering = rows?.[0]?.length === 8;
  const incident = source.match(/^\|E (scattered|total|incident)\|$/)?.[1];
  const media = useMemo(() => (magnetic ? energyMaterials(model) : undefined), [magnetic, model]);
  const [choice, choose] = useState<Selection>();
  // The command palette and reopened studies can select a native component directly.
  useEffect(() => {
    const component = source.match(/^(Re|Im) ([EH])([xyz])$/);
    const axis = source.match(modal)?.[2];
    if (component)
      choose({
        quantity: component[2] as "E" | "H",
        axis: component[3] as Selection["axis"],
        display: component[1] === "Re" ? "Real" : "Imaginary",
      });
    else if (axis) choose({ ...initial, axis: axis as Selection["axis"] });
    else if (source === "|H|" || source === "Power flow")
      choose({ ...initial, quantity: source === "|H|" ? "H" : "S" });
  }, [source]);
  const [degrees, rotate] = useState(0);
  const [playing, play] = useState(false);
  const [speed, rate] = useState(1);
  const selection = useMemo<Selection>(() => {
    if (
      choice &&
      (choice.axis !== "Pol" || scattering) &&
      (magnetic || choice.quantity === "E" || choice.quantity === "Intensity") &&
      (choice.quantity !== "Energy" || media)
    )
      return choice;
    return mode ? { ...initial, quantity: "Intensity" } : initial;
  }, [choice, mode, magnetic, media, scattering]);
  const { quantity, axis, display } = selection;
  const temporal = display === "Real" && !!rows;
  useEffect(() => { rotate(0); }, [data]);
  useEffect(() => { play(false); }, [data, active, source, choice]);
  useEffect(() => {
    if (!playing || !active || !temporal) return;
    const timer = setInterval(() => rotate((old) => (old + 12) % 360), 100 / speed);
    return () => clearInterval(timer);
  }, [playing, active, temporal, speed]);
  const angle = temporal ? exportPhase ?? degrees : 0;
  const field = useMemo(
    () => (data && rows ? projectField(data, rows, source, selection, angle, media) : undefined),
    [data, rows, source, selection, angle, media],
  );
  const prior = useMemo(() => {
    if (!reference || !rows) return;
    const id = reference.data.fields.findIndex((f) => f.name === source);
    if (id < 0) return;
    const values = samples(reference.data, source);
    const materials = energyMaterials(reference.project);
    if (!values || (magnetic && values[0]?.length !== 12) || (quantity === "Energy" && !materials)) return;
    return { id, values, materials, data: reference.data };
  }, [reference, source, rows, magnetic, quantity]);
  const previous = useMemo(
    () => prior && projectField(prior.data, prior.values, source, selection, angle, prior.materials),
    [prior, source, selection, angle],
  );
  const summary = useMemo(() => (data && rows ? modeSummary(data, rows) : undefined), [data, rows]);
  const probe = useMemo(
    () =>
      !point || !data || !rows
        ? -1
        : "volumes" in data
          ? (locate(data, point as Vec)?.cell ?? -1)
          : cellAt(data, point as Point),
    [point, data, rows],
  );
  const panel =
    field && data && rows && summary ? (
      <div className="em-controls">
        {scattering && incident && (
          <Segments
            label="Source"
            active={incident[0].toUpperCase() + incident.slice(1)}
            values={["Scattered", "Total", "Incident"]}
            choose={(v) => {
              select(data.fields.findIndex((f) => f.name === "|E " + v.toLowerCase() + "|"));
            }}
          />
        )}
        {mode > 0 && "phasors" in data && data.phasors && data.phasors.length > 1 && (
          <Segments
            label="Mode"
            values={data.phasors.map((_, i) => String(i + 1))}
            active={String(mode)}
            choose={(v) => {
              select(data.fields.findIndex((f) => f.name === "Mode " + v + " · |E|²"));
            }}
          />
        )}
        <Segments
          label="Quantity"
          active={quantity}
          values={
            magnetic
              ? media
                ? ["E", "H", "S", "Intensity", "Energy"]
                : ["E", "H", "S", "Intensity"]
              : ["E", "Intensity"]
          }
          choose={(q) =>
            choose(
              q === "E" || q === "H"
                ? { ...selection, quantity: q }
                : { ...initial, quantity: q, axis: q === "S" ? axis : "Total" },
            )
          }
        />
        {quantity !== "Intensity" && quantity !== "Energy" && (
          <Segments
            label="Component"
            active={axis}
            values={scattering ? ["Total", "x", "y", "z", "Pol"] : ["Total", "x", "y", "z"]}
            choose={(v) => choose({ ...selection, axis: v, display: v === "Total" ? "Magnitude" : display })}
          />
        )}
        {axis !== "Total" && quantity !== "S" && (
          <Segments
            label="Representation"
            active={display}
            values={["Magnitude", "Real", "Imaginary", "Phase"]}
            choose={(v) => choose({ ...selection, display: v })}
          />
        )}
        {temporal && active && (
          <div className="em-play">
            <button aria-label={playing ? "Pause phase" : "Play phase"} onClick={() => play(!playing)}>
              {playing ? <Pause /> : <Play />}
            </button>
            <input
              type="range"
              min="0"
              max="359"
              aria-label="Field angle"
              value={angle}
              onChange={(event) => {
                play(false);
                rotate(+event.target.value);
              }}
            />
            <output>{angle}°</output>
            <button aria-label="Playback speed" onClick={() => rate(speed === 2 ? 0.5 : speed * 2)}>
              {speed}×
            </button>
          </div>
        )}
        <div className="em-label">
          <span>{field.name}</span>
          <small>{field.unit}</small>
          <button
            aria-label="Export selected field CSV"
            data-help="Export this representation at every cell centroid in µm."
            onClick={() => {
              const values = field.cellValues ?? field.values;
              const lines = data.cells.map((cell, i) =>
                [
                  i,
                  data.labels[i],
                  ...data.points[0].map(
                    (_, d) => cell.reduce((sum, node) => sum + data.points[node][d], 0) / cell.length,
                  ),
                  values[i],
                ].join(","),
              );
              download(
                [
                  "cell,region,x_um,y_um," + ("volumes" in data ? "z_um," : "") + field.name + " (" + field.unit + ")",
                  ...lines,
                ].join("\n"),
                model.name + "-field.csv",
              );
            }}
          >
            <Download />
          </button>
        </div>
        <Ellipse row={rows[probe >= 0 ? probe : summary.cell]} probe={probe >= 0} />
        {mode > 0 && summary.te !== undefined && (
          <div
            className="metric"
            data-help="Area-weighted transverse electric intensity in x and y. These are polarization fractions for propagation along z."
          >
            TE / TM (x / y)
            <b>
              {(100 * summary.te).toFixed(1)} / {(100 * (1 - summary.te)).toFixed(1)} %
            </b>
          </div>
        )}
        {mode > 0 && summary.confinement !== undefined && model.items.length > 0 && (
          <div className="metric" data-help="Fraction of integrated |E|² inside all non-background regions.">
            Confinement<b>{(100 * summary.confinement).toFixed(2)}%</b>
          </div>
        )}
      </div>
    ) : null;
  const hasScattering = data && "volumes" in data && data.fields.some((v) => v.imaginaryVectors);
  const hasWave = data && "volumes" in data && data.fields.some((v) => v.name === "Re Ex");
  const options = data?.fields.flatMap((f, i) => {
    if (hasScattering && (/^\|E (scattered|total|incident)\|$/.test(f.name) || f.name.endsWith(" · pol")))
      return f.name === "|E scattered|" ? [{ index: i, label: "Electric field", active: !!incident }] : [];
    const match = f.name.match(modal);
    if (match && "phasors" in data && data.phasors?.length)
      return match[1] === "1" && match[3] ? [{ index: i, label: "Optical modes", active: !!mode }] : [];
    if (hasWave && waveField.test(f.name))
      return f.name === "|E|" ? [{ index: i, label: "Electromagnetic field", active: waveField.test(source) }] : [];
    return [{ index: i, label: f.name, active: index === i }];
  });
  const vectorField = {
    value: quantity==="H" ? "H" : "E",
    select: (next:string) => choose({...selection,quantity:next==="H"?"H":"E"}),
  };
  return { field, rows, previous, temporal, vectorField, priorIndex: prior?.id, mode, panel, options,
    reset:()=>{ choose(undefined); rotate(0); play(false); }
  };
}
export type EMControls = ReturnType<typeof useEM>;
