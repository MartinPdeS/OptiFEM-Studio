import type { Pose } from "../vendor/scientific-renderer";
import { studyInputs, studyMetrics, refined } from "./experiment";
import type { Catalog } from "./devices";
import { devices } from "./analyticalDevices";
import { derive } from "./derived";
import { cellAt } from "./planarIndex";
import { interpolate } from "./tetra";
import { parse, triangleArea, type Project, type Result } from "./model";
import { parseVolume, type Volume, type VolumeResult } from "./solid";
import { prepare, validate } from "./project3";
import { resolve } from "./parameters";
import { planarSolver, volumeSolver, runJob } from "./solver";
import { tolerancePairs } from "./designStudy";

export type Source = Project | Volume | { format: "preset"; id: string; name: string };
export type Axis = {
  key: string;
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  integer?: boolean;
};
export type Range = { key: string; low: number; high: number; count: number; spacing: "Linear" | "Log" };
export const methods = [
  "Sweep",
  "Design grid",
  "Optimize",
  "Sensitivity",
  "Monte Carlo",
  "Mesh convergence",
] as const;
export const previewModes = ["Geometry", "Mesh", "Field"] as const;
export type StudyView = {
  mode: (typeof previewModes)[number];
  camera: string;
  pose?: Pose;
  zoom?: number;
  field: string;
  display: "Slice" | "Surface" | "Clip" | "Isosurface" | "Volume";
  axis: number;
  position: number;
  overlay: boolean;
};
export const defaultView: StudyView = {
  mode: "Geometry",
  camera: "iso",
  field: "",
  display: "Slice",
  axis: 2,
  position: 0.5,
  overlay: false,
};
export type Plan = {
  view?: StudyView;
  version: 1;
  title: string;
  source: Source;
  method: (typeof methods)[number];
  axes: Range[];
  fixed?: Readings;
  metric: string;
  monitors: string[];
  goal: "Minimize" | "Maximize" | "Target";
  target: number;
  field?: {
    expression: string;
    unit: string;
    mode: "Point" | "Mean" | "Minimum" | "Maximum";
    point: [number, number, number];
  };
  constraint: string;
  direction: "≤" | "≥";
  limit: number;
  seed: number;
  draws: number;
};
export type Readings = Record<string, number>;
export type StudyAdapter = {
  axes: Axis[];
  metrics: string[];
  model: (values: Readings) => Source;
  solve: (
    values: Readings,
    signal: AbortSignal,
    status: (text: string) => void,
    monitor: Plan["field"],
    describe: (text: string) => void,
    capture?: (data: Result | VolumeResult) => void,
  ) => Promise<Readings>;
};

export function studyAdapter(source: Source, catalog?: Catalog): StudyAdapter {
  if (source.format !== "preset") {
    const inputs = studyInputs(source);
    if (!source.equations) {
      const optical =
        source.format === 2
          ? source.physics.optical
          : source.physics === "wave" || source.physics === "scattering";
      const heating =
        source.format === 2 ? source.physics.heat : source.physics === "heat" || source.physics === "joule";
      const conduction =
        source.format === 2
          ? source.physics.electric === "current"
          : source.physics === "current" || source.physics === "joule";
      const fields = [
        ["n", "Refractive index", "", optical],
        ["k", "Thermal conductivity", "W/(m·K)", heating],
        ["sigma", "Conductivity", "S/m", conduction],
      ] as const;
      for (const [key, label, unit, enabled] of fields) {
        if (!enabled) continue;
        if (source.format === 2) {
          [source.bg, ...source.items.map((body) => body.mat)].forEach((mat, i) => {
            if (key === "n" && (mat.model || mat.spectrum || mat.tensor)) return;
            inputs.push({
              key: (i ? i + " · " + source.items[i - 1].name : "Background") + " · " + label,
              unit,
              value: mat[key],
              set: (p, n) => {
                if (p.format === 2) (i ? p.items[i - 1].mat : p.bg)[key] = n;
              },
            });
          });
        } else
          source.media?.forEach((medium) => {
            if (key === "n" && (medium.model || medium.spectrum)) return;
            if (source.background !== medium.id && !source.items.some((body) => body.medium === medium.id)) return;
            inputs.push({
              key: medium.name + " · " + label,
              unit,
              value: medium.mat[key],
              set: (p, n) => {
                if (p.format === 3) p.media!.find((m) => m.id === medium.id)!.mat[key] = n;
              },
            });
          });
      }
      if (heating)
        source.items.forEach((item, i) =>
          inputs.push({
            key: i + 1 + " · " + item.name + " · Heat source",
            unit: "W/m³",
            value: item.mat.q,
            set: (p, v) => {
              p.items[i].mat.q = v;
            },
          }),
        );
    }
    const axes = inputs.map(({ key, unit, value }, i) => ({
      key: inputs.filter((a) => a.key === key).length > 1 ? key + " #" + (i + 1) : key,
      label: key,
      unit,
      value,
      min: -1e18,
      max: 1e18,
    }));
    axes.forEach((a) => (a.label = a.key));
    axes.push({ key: "$mesh", label: "Resolution factor", unit: "×", value: 1, min: 0.1, max: 4 });
    const model = (values: Readings) => {
      if (values.$mesh !== undefined) {
        const mesh = refined(source, values.$mesh);
        if (mesh.format === 3 && mesh.physics === "scattering") delete mesh.waveSteps;
        return mesh;
      }
      const copy = structuredClone(source);
      if (copy.format === 3 && Object.keys(values).length) delete copy.bisections;
      inputs.forEach((axis, i) => {
        const v = values[axes[i].key];
        if (v !== undefined) axis.set(copy, v);
      });
      return copy.format === 2 ? resolve(copy) : prepare(copy);
    };
    return {
      axes,
      metrics: studyMetrics(source),
      model,
      async solve(values, signal, status, monitor, describe, capture) {
        const p = model(values);
        if (p.format === 3) {
          const issues = validate(p);
          if (issues.length) throw Error(issues[0].message);
        }
        const data =
          p.format === 2
            ? await planarSolver.run(p, "solve", signal, status)
            : await volumeSolver.run(p, "solve", signal, status);
        const readings: Readings = Object.fromEntries("observables" in data ? data.observables : data.metrics);
        for (const field of data.fields) {
          const samples = ("cellValues" in field && field.cellValues) || field.values;
          readings["Peak |" + field.name + "| (" + field.unit + ")"] = samples.reduce(
            (a, v) => Math.max(a, Math.abs(v)),
            0,
          );
        }
        describe(data.fields.map((f, i) => "f" + (i + 1) + " = " + f.name + " (" + f.unit + ")").join(" · "));
        if (monitor) {
          const field = derive(data.fields, monitor.expression, "Study expression", monitor.unit);
          const samples = field.values;
          let result = 0;
          if (monitor.mode === "Point") {
            const [x, y] = monitor.point;
            result = "volumes" in data ? interpolate(data, samples, monitor.point) : samples[cellAt(data, [x, y])];
          } else if (monitor.mode === "Mean") {
            let weight = 0;
            for (let i = 0; i < data.cells.length; i++) {
              const size = "volumes" in data ? data.volumes[i] : triangleArea(data, i);
              const value =
                "volumes" in data ? data.cells[i].reduce((total, j) => total + samples[j], 0) / 4 : samples[i];
              result += size * value;
              weight += size;
            }
            result /= weight;
          } else result = samples.reduce((a, b) => (monitor.mode === "Minimum" ? Math.min(a, b) : Math.max(a, b)));
          if (!Number.isFinite(result)) throw Error("Check the field expression and probe location.");
          readings["Field monitor"] = result;
        }
        readings["Elements"] = data.cells.length;
        capture?.(data);
        return readings;
      },
    };
  }
  const id = source.id;
  const lab = catalog?.laboratory[id];
  const flagship =
    id.startsWith("flagship-") && catalog && Object.hasOwn(catalog.flagships, id.slice(9))
      ? catalog?.flagships[id.slice(9)]
      : undefined;
  const device = devices.find((d) => "analytical-" + d[0] === id);
  const metrics: string[] = [];
  let axes: Axis[] = [];
  if (lab && Object.hasOwn(catalog!.laboratory, id)) {
    axes = Object.entries(lab.controls).map(([key, [label, unit, min, max, step, value]]) => ({
      key,
      label,
      unit,
      min,
      max,
      value,
      integer: !unit && step === 1,
    }));
  } else if (flagship) {
    axes = [
      {
        key: "value",
        label: flagship.control,
        unit: "",
        value: flagship.default,
        min: flagship.low,
        max: flagship.high,
      },
    ];
    metrics.push(flagship.observable + " (" + flagship.unit + ")");
  } else if (device) {
    axes = [device[3], device[4]].map(([label, min, max], i) => ({
      key: i ? "y" : "x",
      label,
      min,
      max,
      value: (min + max) / 2,
      unit: "",
    }));
    metrics.push(device[5]);
  } else if (id === "heated-ring") {
    axes = [
      { key: "radius", label: "Radius", unit: "µm", value: 5, min: 2, max: 30 },
      { key: "width", label: "Width", unit: "nm", value: 450, min: 200, max: 900 },
      { key: "gap", label: "Gap", unit: "nm", value: 200, min: 50, max: 600 },
      { key: "power", label: "Deposited heat", unit: "mW", value: 0.2, min: 0, max: 2 },
      { key: "tolerance", label: "Gap tolerance", unit: "nm", value: 10, min: 0, max: 45 },
    ];
    metrics.push("Resonance shift (nm)", "Loaded Q", "Temperature rise (K)");
  } else if (id === "bands") {
    axes = [{ key: "index", label: "Woodpile index", unit: "", value: 3.4, min: 1, max: 5 }];
    metrics.push("Band 1 at X (a/λ)", "Residual");
  } else if (id === "inverse") {
    axes = [
      { key: "fill", label: "Heat spreader material", unit: "%", value: 40, min: 10, max: 90, integer: true },
    ];
    metrics.push("Final response (K)", "Initial response (K)");
  } else throw Error("This study needs a compatible solver catalog.");
  return {
    axes,
    metrics,
    model: () => source,
    async solve(values, signal, status) {
      const inputs = { ...Object.fromEntries(axes.map((a) => [a.key, a.value])), ...values };
      if (flagship) {
        const report = await runJob<{ metrics: Readings; levels: { value: number }[] }>(
          { study: id.slice(9), value: inputs.value, target: flagship.target },
          "flagship",
          signal,
          status,
          () => status("Optimizing wavelengths…"),
        );
        return { ...report.metrics, [metrics[0]]: report.levels.at(-1)!.value };
      }
      const [route, body] = lab
        ? ["laboratory", { study: id, parameters: inputs }]
        : device
          ? ["device", { study: device[0], x: [inputs.x * device[3][3]], y: [inputs.y * device[4][3]] }]
          : id === "bands"
            ? ["bands", { cell: "Woodpile", index: inputs.index, cutoff: 1, point: 4, band: 1 }]
            : id === "inverse"
              ? [
                  "inverse",
                  { kind: "thermal", fill: inputs.fill, margin: 1, radius: 1, bias: 10, iterations: 8, target: 3 },
                ]
              : ["ring", inputs];
      const response = await fetch("/api/section/" + route, {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "Solve failed.");
      if (lab) return result.metrics;
      if (device) return { [metrics[0]]: result[0][0] * device[6] };
      if (id === "bands") return { [metrics[0]]: result.frequency[4][0], [metrics[1]]: result.residual };
      if (id === "inverse") return { [metrics[0]]: result.final, [metrics[1]]: result.initial };
      return {
        [metrics[0]]: (result.hot - result.cold) * 1e9,
        [metrics[1]]: result.quality,
        [metrics[2]]: result.rise,
      };
    },
  };
}

export function defaultRange(axis: Axis): Range {
  const delta = axis.integer
    ? Math.max(2, Math.round(Math.abs(axis.value) * 0.2))
    : Math.abs(axis.value) * 0.1 || 1;
  const low = Math.max(axis.min, axis.value - delta),
    high = Math.min(axis.max, axis.value + delta);
  return { key: axis.key, low, high, count: axis.integer ? Math.min(5, high - low + 1) : 5, spacing: "Linear" };
}

export function newPlan(source: Source, adapter: StudyAdapter): Plan {
  const first = adapter.axes[0];
  return {
    version: 1,
    title: source.name,
    source,
    method: first.key === "$mesh" ? "Mesh convergence" : "Sweep",
    axes: [defaultRange(first)],
    fixed: source.format === "preset" ? Object.fromEntries(adapter.axes.map((a) => [a.key, a.value])) : undefined,
    metric: adapter.metrics[0] ?? "",
    monitors: [],
    goal: "Minimize",
    target: 0,
    constraint: "",
    direction: "≤",
    limit: 0,
    seed: 42,
    draws: 12,
  };
}

export function studyPoints(plan: Plan, adapter: StudyAdapter): Readings[] {
  const { method, axes, draws, seed, field, view } = plan;
  if (
    view !== undefined &&
    (!view ||
      !previewModes.includes(view.mode) ||
      (view.zoom !== undefined && (!Number.isFinite(view.zoom) || view.zoom < 0.5 || view.zoom > 6)) ||
      (view.pose !== undefined &&
        (!view.pose ||
          ![view.pose.eye, view.pose.center, view.pose.up].every(
            (p) => p && [p.x, p.y, p.z].every((v) => Number.isFinite(v) && Math.abs(v) < 1e6),
          ) ||
          Math.hypot(
            view.pose.eye.x - view.pose.center.x,
            view.pose.eye.y - view.pose.center.y,
            view.pose.eye.z - view.pose.center.z,
          ) < 1e-6 ||
          Math.hypot(view.pose.up.x, view.pose.up.y, view.pose.up.z) < 1e-6)) ||
      !["iso", "x", "y", "z"].includes(view.camera) ||
      !["Slice", "Surface", "Clip", "Isosurface", "Volume"].includes(view.display) ||
      ![0, 1, 2].includes(view.axis) ||
      !Number.isFinite(view.position) ||
      view.position < 0 ||
      view.position > 1 ||
      typeof view.field !== "string" ||
      view.field.length > 256 ||
      typeof view.overlay !== "boolean")
  )
    throw Error("Invalid model view.");
  if (plan.fixed !== undefined) {
    if (
      plan.source.format !== "preset" ||
      !plan.fixed ||
      typeof plan.fixed !== "object" ||
      Array.isArray(plan.fixed)
    )
      throw Error("Invalid preset inputs.");
    for (const [key, value] of Object.entries(plan.fixed)) {
      const axis = adapter.axes.find((a) => a.key === key);
      if (
        !axis ||
        !Number.isFinite(value) ||
        value < axis.min ||
        value > axis.max ||
        (axis.integer && !Number.isInteger(value))
      )
        throw Error("Check preset input " + key + ".");
    }
  }
  if (
    field !== undefined &&
    (!field ||
      plan.source.format === "preset" ||
      typeof field.expression !== "string" ||
      !field.expression.trim() ||
      field.expression.length > 180 ||
      typeof field.unit !== "string" ||
      field.unit.length > 32 ||
      !["Point", "Mean", "Minimum", "Maximum"].includes(field.mode) ||
      !Array.isArray(field.point) ||
      field.point.length !== 3 ||
      !field.point.every(Number.isFinite))
  )
    throw Error("Check field monitor settings.");
  if (
    plan.version !== 1 ||
    !methods.includes(method) ||
    typeof plan.title !== "string" ||
    !plan.title.trim() ||
    plan.title.length > 100 ||
    !["Minimize", "Maximize", "Target"].includes(plan.goal) ||
    !["≤", "≥"].includes(plan.direction) ||
    ![plan.limit, plan.target].every(Number.isFinite) ||
    !Array.isArray(plan.monitors) ||
    plan.monitors.length > 64 ||
    ![plan.metric, plan.constraint, ...plan.monitors].every((k) => typeof k === "string" && k.length < 256) ||
    !Number.isInteger(draws) ||
    draws < 2 ||
    draws > 100 ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 4294967295
  )
    throw Error("Check the study name and settings.");
  if (
    !Array.isArray(axes) ||
    axes.length < 1 ||
    axes.length > 2 ||
    new Set(axes.map((a) => a.key)).size !== axes.length ||
    (method === "Design grid" && axes.length !== 2) ||
    (!["Design grid", "Optimize", "Monte Carlo"].includes(method) && axes.length !== 1)
  )
    throw Error("Choose distinct inputs for each axis.");
  const lists = axes.map((a) => {
    const axis = adapter.axes.find((item) => item.key === a.key);
    if (
      !axis ||
      (method === "Mesh convergence") !== (a.key === "$mesh") ||
      !["Linear", "Log"].includes(a.spacing) ||
      !Number.isInteger(a.count) ||
      a.count < 2 ||
      a.count > 100 ||
      ![a.low, a.high].every(Number.isFinite) ||
      a.low >= a.high ||
      a.low < axis.min ||
      a.high > axis.max ||
      (axis.integer && (!Number.isInteger(a.low) || !Number.isInteger(a.high)))
    )
      throw Error("Choose valid bounds with minimum below maximum.");
    if (method !== "Monte Carlo" && a.spacing === "Log" && a.low <= 0)
      throw Error("Log spacing requires positive bounds.");
    const n = method === "Sensitivity" ? 2 : a.count;
    const points = Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1);
      const v =
        i === 0
          ? a.low
          : i === n - 1
            ? a.high
            : method !== "Monte Carlo" && a.spacing === "Log"
              ? Math.exp(Math.log(a.low) * (1 - t) + Math.log(a.high) * t)
              : a.low + (a.high - a.low) * t;
      return axis.integer ? Math.round(v) : v;
    });
    if (method !== "Monte Carlo" && new Set(points).size !== n)
      throw Error("Reduce samples to avoid repeated settings.");
    return points;
  });
  if (method === "Monte Carlo")
    return tolerancePairs(
      axes.map(() => [0, 1]),
      draws,
      seed,
    ).map((pair) =>
      Object.fromEntries(
        axes.map((a, i) => [
          a.key,
          adapter.axes.find((axis) => axis.key === a.key)?.integer
            ? a.low + Math.floor(pair[i] * (a.high - a.low + 1))
            : a.low + pair[i] * (a.high - a.low),
        ]),
      ),
    );
  if (lists[0].length * (lists[1]?.length ?? 1) > 100) throw Error("Choose at most 100 combinations.");
  return (lists[1] ?? [0]).flatMap((y) =>
    lists[0].map((x) => (axes.length === 2 ? { [axes[0].key]: x, [axes[1].key]: y } : { [axes[0].key]: x })),
  );
}

export function readPlan(text: string, catalog?: Catalog): Plan {
  if (new Blob([text]).size > 4000000) throw Error("Study exceeds 4 MB.");
  const plan: Plan = JSON.parse(text);
  const p = plan.source;
  if (p.format === "preset" && !catalog) throw Error("Open a study created from a 2D or 3D editor model.");
  if (typeof p.name !== "string") throw Error("Invalid study model name.");
  if (p.format === 2) plan.source = parse(p);
  else if (p.format === 3) plan.source = prepare(parseVolume(p));
  else if (
    p.format !== "preset" ||
    typeof p.name !== "string" ||
    typeof p.id !== "string" ||
    !/^[-a-z0-9_]+$/.test(p.id)
  )
    throw Error("Unknown study model.");
  studyPoints(plan, studyAdapter(plan.source, catalog));
  return plan;
}
