import { describeFailure, guidanceText } from "./diagnostics";
import type {SampleEvidence} from "./delivery";
import { parseDocument, stringify } from "yaml";
import { palettes, type Palette } from "./fieldScale";
import type { Pose } from "../vendor/scientific-renderer";
import { studyMetrics } from "./studyMetrics";
import { studyInputs, refined } from "./experiment";
import type { Catalog } from "./devices";
import { devices } from "./analyticalDevices";
import { derive } from "./derived";
import { cellAt } from "./planarIndex";
import { sliceIntegral } from "./inspection";
import { interpolate, section } from "./tetra";
import { pathSample, parse, triangleArea, type Project, type Result } from "./model";
import { fittedDomain, parseVolume, type Volume, type VolumeResult } from "./solid";
import { checks } from "./checks";
import { prepare } from "./project3";
import { resolve } from "./parameters";
import { planarSolver, volumeSolver, runJob } from "./solver";
import { budget, checkSettings, linkInputs, samples, sequential, type Settings } from "./studyAlgorithms";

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
export type Range = {
  key: string;
  low: number;
  high: number;
  count: number;
  spacing: "Linear" | "Log" | "Custom";
  values?: number[];
  distribution?: "Uniform" | "Triangular" | "Log uniform";
};
export const methods = [
  "Sweep",
  "Design grid",
  "Optimize",
  "Topology optimization",
  "Port optimization",
  "Sensitivity",
  "Monte Carlo",
  "Mesh convergence",
] as const;
export const previewModes = ["Geometry", "Mesh", "Field"] as const;
export type StudyView = {
  showMax?: boolean;
  range?: [number, number];
  palette?: Palette;
  vectors?: boolean;
  materials?: boolean;
  mode: (typeof previewModes)[number];
  camera: string;
  pose?: Pose;
  zoom?: number;
  field: string;
  display: "Slice" | "Surface" | "Clip" | "Isosurface" | "Volume" | "Streamlines" | "Deformation";
  level?: number;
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
export type Plan = Settings & {
  view?: StudyView;
  topology?: {fill:number; radius:number; face:string; flux:number};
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
    mode:
      | "Point"
      | "Mean"
      | "Minimum"
      | "Maximum"
      | "Integral"
      | "Standard deviation"
      | "Line integral"
      | "Surface integral"
      | "Flux"
      | "Scalar overlap";
    end?: [number, number];
    normal?: number;
    reference?: number;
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
  model: (values: Readings, forSolver?:boolean) => Source;
  solve: (
    values: Readings,
    signal: AbortSignal,
    status: (text: string) => void,
    monitor: Plan["field"],
    describe: (text: string) => void,
    capture?: (data: Result | VolumeResult) => void,
    views?: StudyView[],
    previous?: Result | VolumeResult,
    collect?: (evidence:SampleEvidence)=>void,
  ) => Promise<Readings>;
};

export function supportsTopology(p: Source) {
  return p.format === 3 && !p.items.length && !p.equations && !p.transient && !p.deposition &&
    ((p.physics==="solid" && !!p.solid && !p.solid.stop && p.solid.modalDensity===undefined) ||
     (p.physics==="heat" && !p.bg.q && !p.contacts && !p.structural));
}

export function studyAdapter(source: Source, catalog?: Catalog, plan?: Plan): StudyAdapter {
  const topology=plan?.topology;
  const portDesign=plan?.method==="Port optimization";
  const design=!!topology || portDesign;
  if (source.format !== "preset") {
    const inputs = studyInputs(source);
    if (source.format === 2 && source.workbench?.kind === "ports") {
      for (const [key, label, unit] of [
        ["fill", "Fill cap", "%"],
        ["first", "Mode A target", "%"],
        ["radius", "Filter radius", "nm"],
        ["offset", "Permittivity offset", ""],
      ] as const) {
        inputs.push({
          key: label,
          unit,
          value: source.workbench[key],
          set: (p, n) => {
            if (p.format === 2) p.workbench![key] = n;
          },
        });
      }
    }
    if (!source.equations && !source.analysis) {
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
            if (source.background !== medium.id && !(source.fittedRegions ?? source.items).some((body) => body.medium === medium.id))
              return;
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
    if(source.format===2 && !source.equations && !source.flow){
      if(source.physics.electric==="static")
        [source.bg,...source.items.map(i=>i.mat)].forEach((mat,i)=>inputs.push({
          key:(i?i+" · "+source.items[i-1].name:"Background")+" · Relative permittivity",unit:"1",value:mat.eps,
          set:(p,n)=>{if(p.format===2)(i?p.items[i-1].mat:p.bg).eps=n;}
        }));
      if(source.physics.heat)source.bc.heat.forEach((bc,i)=>{
        if(bc.type==="fixed") inputs.push({key:["Left","Right","Bottom","Top"][i]+" temperature",unit:"K",value:bc.value,
          set:(p,n)=>{if(p.format===2)p.bc.heat[i].value=n;}});
      });
    }
    const axes: Axis[] = inputs.map(({ key, unit, value }, i) => ({
      key: inputs.filter((a) => a.key === key).length > 1 ? key + " #" + (i + 1) : key,
      label: key,
      unit,
      value,
      min: -1e18,
      max: 1e18,
    }));
    axes.forEach((a) => (a.label = a.key));
    if (source.format===3 && fittedDomain(source)) {
      axes.push({key:"$mesh",label:"Mesh level",unit:"",value:2,min:1,max:3,integer:true});
    } else axes.push({ key: "$mesh", label: "Resolution factor", unit: "×", value: 1, min: 0.1, max: 4 });
    if (design) axes.push({key:"Iteration budget",label:"Iteration budget",unit:"",value:0,min:0,max:portDesign?24:40,integer:true});
    const model = (values: Readings,forSolver=false) => {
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
      // Resolve iteration settings only for the solver and exported replay.
      if(forSolver && topology && copy.format===3) copy.topology={...topology,iterations:values["Iteration budget"]};
      if(forSolver && portDesign && copy.format===2 && copy.workbench?.kind==="ports") Object.assign(copy.workbench,{steps:values["Iteration budget"],designSample:true});
      return copy.format === 2 ? resolve(copy) : prepare(copy);
    };
    return {
      axes,
      metrics:
        source.format === 2 && source.workbench?.kind === "ports"
          ? !portDesign && !source.workbench.steps
            ? [`Mode ${source.workbench.modeA} power (%)`, `Mode ${source.workbench.modeB} power (%)`, "Power defect"]
            : ["Worst target miss (pp)", "Initial loss", "Final loss", "Mean fill (%)", "Seed gradient max absolute error"]
          : topology && source.format===3
          ? studyMetrics({...source,topology:{...topology,iterations:1}}).filter(k=>!k.startsWith("Seed gradient")).concat("Accepted design steps")
          : studyMetrics(source),
      model,
      async solve(values, signal, status, monitor, describe, capture, views, previous, collect) {
        const p = model(values,true);
        const issue = checks(p, null).find((f) => f.severity === "Error");
        if (issue) throw Error(issue.message);
        if (p.format === 2 && (p.w <= 0 || p.h <= 0 || p.items.some((item) => item.w <= 0 || item.h <= 0)))
          throw Error("Choose positive model dimensions.");
        const failedSample=(error:unknown):never=>{
          if (signal.aborted) throw error;
          throw Error(guidanceText(describeFailure(p,"solve",error)),{cause:error});
        };
        if (views && !monitor && !(p.format === 2 && p.workbench)) {
          const response = await runJob<SampleEvidence & {
            readings: Readings;
            view?: Result | VolumeResult;
          }>(p, "solve", signal, status, undefined, {
            delivery: views.length ? "preview" : "metrics",
            previousMesh: previous?.profile?.geometry,
            fields: views.filter(v=>v.mode==="Field").map(v=>v.field),
          }).catch(failedSample);
          const {readings, verification, profile, view} = response;
          if (!readings) throw Error("Restart Studio to enable compact study results.");
          if (view && profile.shared) {
            if (!previous || !profile.geometry || profile.geometry !== previous.profile?.geometry)
              throw Error("Missing geometry for the selected preview.");
            Object.assign(view,{points:previous.points,cells:previous.cells});
          }
          if (view) capture?.({...view, verification, profile});
          readings["Numerical checks"] = Object.keys(verification.checks).length ? Number(verification.passed) : -1;
          collect?.({verification,profile,quality:response.quality});
          return readings;
        }
        const data =
          p.format === 2
            ? await planarSolver.run(p, "solve", signal, status).catch(failedSample)
            : await volumeSolver.run(p, "solve", signal, status).catch(failedSample);
        const readings: Readings = Object.fromEntries(
          "observables" in data ? data.observables : data.metrics,
        );
        if("observables" in data && data.reading) readings["Workbench measurement"]=data.reading[1];
        for (const field of data.fields) {
          const samples = ("cellValues" in field && field.cellValues) || field.values;
          readings["Peak |" + field.name + "| (" + field.unit + ")"] = samples.reduce(
            (a, v) => Math.max(a, Math.abs(v)),
            0,
          );
        }
        describe(data.fields.map((f, i) => "f" + (i + 1) + " = " + f.name + " (" + f.unit + ")").join(" · "));
        if (monitor) {
          const field = derive(data.fields, monitor.expression, "Study expression", monitor.unit,false,"volumes" in data?data:undefined);
          const samples = field.values;
          let result = 0;
          if (monitor.mode === "Point") {
            const [x, y] = monitor.point;
            result =
              "volumes" in data ? interpolate(data, samples, monitor.point) : samples[cellAt(data, [x, y])];
          } else if (monitor.mode === "Line integral" && !("volumes" in data)) {
            const path = pathSample({ ...data, fields: [field] }, 0, [
              [monitor.point[0], monitor.point[1]],
              monitor.end!,
            ]);
            let length = 0;
            for (const [a, b, v] of path.segments) {
              length += b - a;
              result += v * (b - a);
            }
            if (!path.length || Math.abs(length - path.length) > 1e-6 * path.length)
              throw Error("Keep the full line inside the model.");
          } else if (["Surface integral", "Flux"].includes(monitor.mode) && "volumes" in data) {
            const axis = monitor.normal ?? 2;
            const cut = section(data, samples, axis, monitor.point[axis], false);
            const exact = /^f([1-9]\d*)$/.exec(monitor.expression.trim());
            const vectors = exact ? data.fields[+exact[1] - 1]?.vectors : undefined;
            const reading = sliceIntegral(cut, [+(axis === 0), +(axis === 1), +(axis === 2)], vectors);
            if (!reading.area) throw Error("Choose a plane through the interior of the mesh.");
            if (monitor.mode === "Flux" && reading.flux === undefined)
              throw Error("Select a single vector field, e.g. f2.");
            result = monitor.mode === "Flux" ? reading.flux! : reading.integral;
          } else if (monitor.mode === "Scalar overlap") {
            const ref = data.fields[(monitor.reference ?? 1) - 1];
            if (!ref) throw Error("Select a valid reference field index.");
            let aa = 0,
              bb = 0,
              ab = 0;
            for (let i = 0; i < data.cells.length; i++) {
              if ("volumes" in data) {
                const a = data.cells[i].map((j) => samples[j]),
                  b = data.cells[i].map((j) => ref.values[j]);
                const inner = (x: number[], y: number[]) =>
                  (data.volumes[i] / 20) *
                  (x.reduce((s, v) => s + v, 0) * y.reduce((s, v) => s + v, 0) +
                    x.reduce((s, v, j) => s + v * y[j], 0));
                aa += inner(a, a);
                bb += inner(b, b);
                ab += inner(a, b);
              } else {
                const w = triangleArea(data, i);
                aa += samples[i] ** 2 * w;
                bb += ref.values[i] ** 2 * w;
                ab += samples[i] * ref.values[i] * w;
              }
            }
            result = ab ** 2 / (aa * bb);
          } else if (["Mean", "Integral", "Standard deviation"].includes(monitor.mode)) {
            let weight = 0;
            for (let i = 0; i < data.cells.length; i++) {
              const size = "volumes" in data ? data.volumes[i] : triangleArea(data, i);
              const value =
                "volumes" in data
                  ? data.cells[i].reduce((total, j) => total + samples[j], 0) / 4
                  : samples[i];
              result += size * value;
              weight += size;
            }
            if (monitor.mode !== "Integral") result /= weight;
            if (monitor.mode === "Standard deviation") {
              let variance = 0;
              for (let i = 0; i < data.cells.length; i++) {
                if ("volumes" in data) {
                  const delta = data.cells[i].map((j) => samples[j] - result);
                  variance +=
                    (data.volumes[i] *
                      (delta.reduce((a, b) => a + b, 0) ** 2 + delta.reduce((a, b) => a + b * b, 0))) /
                    20;
                } else variance += triangleArea(data, i) * (samples[i] - result) ** 2;
              }
              result = Math.sqrt(variance / weight);
            }
          } else
            result = samples.reduce((a, b) => (monitor.mode === "Minimum" ? Math.min(a, b) : Math.max(a, b)));
          if (!Number.isFinite(result)) throw Error("Check the field expression and probe location.");
          readings["Field monitor"] = result;
        }
        for (const [key, value] of Object.entries(data.scaledResidual ?? {}))
          readings[key + " residual"] = value;
        for (const [key, value] of Object.entries({
          Heat: data.heatImbalance,
          Charge: data.chargeImbalance,
          Current: data.currentImbalance,
        }))
          if (value !== undefined) readings[key + " imbalance (%)"] = value;
        if ("modal" in data && data.modal) {
          const { left, outgoing } = data.modal;
          outgoing.forEach(
            ([re, im], i) =>
              (readings[
                (i < left ? "Reflected" : "Transmitted") +
                  " mode " +
                  (i < left ? i + 1 : i - left + 1) +
                  " power"
              ] = re ** 2 + im ** 2),
          );
        }
        if (data.peakBytes) readings["Peak process memory (MiB)"] = data.peakBytes / 1048576;
        if ("resources" in data && data.resources)
          readings["Estimated memory (MiB)"] = data.resources.peakMiB;
        readings["Elements"] = data.cells.length;
        if (data.verification && data.profile) {
          readings["Numerical checks"] = Object.keys(data.verification.checks).length ? Number(data.verification.passed) : -1;
          collect?.({verification:data.verification, profile:data.profile});
        }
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
    if (catalog?.projectedDesign) axes.push(
      { key: "feedback", label: "Heater feedback", unit: "%/K", value: 0, min: 0, max: 100, integer: true },
      { key: "sharpness", label: "Projection sharpness", unit: "", value: 1, min: 1, max: 4, integer: true },
    );
    metrics.push("Final response (K)", "Initial response (K)", "Refined rise (K)", "Heater power (W)");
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
                  {
                    kind: "thermal",
                    fill: inputs.fill,
                    feedback: inputs.feedback,
                    sharpness: inputs.sharpness,
                    margin: 1,
                    radius: 1,
                    bias: 10,
                    iterations: 8,
                    target: 3,
                  },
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
      if (id === "inverse") return { [metrics[0]]: result.final, [metrics[1]]: result.initial, [metrics[2]]: result.refined, [metrics[3]]: result.controller?.power ?? 1 };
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
  return {
    key: axis.key,
    low,
    high,
    count: axis.integer ? Math.min(5, high - low + 1) : 5,
    spacing: "Linear",
  };
}

export function newPlan(source: Source, adapter: StudyAdapter): Plan {
  const first = adapter.axes[0];
  return {
    version: 1,
    title: source.name,
    source,
    method: first.key === "$mesh" ? "Mesh convergence" : "Sweep",
    axes: [defaultRange(first)],
    fixed:
      source.format === "preset" ? Object.fromEntries(adapter.axes.map((a) => [a.key, a.value])) : undefined,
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

// The forward snapshot stays independent of per-sample solver requests.
export function designPlan(input: Source, steps = 10): Plan {
  if (input.format==="preset") throw Error("Choose a 2D port model or a 3D design box.");
  const source=structuredClone(input);
  const ports=source.format===2;
  const thermal=source.format===3 && source.physics==="heat";
  // Per-sample solver controls must never become part of a new source model.
  if (source.format === 3) delete source.topology;
  if(source.format===2 && source.workbench) source.workbench.steps=0;
  const load=source.format===3 ? source.complianceLoad : undefined;
  const method=ports?"Port optimization":"Topology optimization";
  return {
    ...newPlan(source,studyAdapter(source)),
    title:(source.name+" · "+method).slice(0,100),method,
    topology:source.format===3 ? {
      fill:40,radius:Math.min(...source.size)*.35,
      face:load?.face??(source.sink==="z_max"?"z_min":"z_max"),flux:load?.flux??1e6
    }:undefined,
    axes:[{key:"Iteration budget",low:0,high:steps,count:steps+1,spacing:"Linear"}],
    metric:ports?"Final loss":thermal?"Thermal compliance (W K)":"Compliance (J)",
    monitors:ports?["Mean fill (%)","Worst target miss (pp)"]:["Material fraction (%)","Compliance reduction (%)","Accepted design steps"],
    view:{...defaultView,mode:"Field",field:ports?"Design fill":"Material fraction",display:"Surface"},
  };
}

export function checkView(view:StudyView|undefined){
    if (
      view !== undefined &&
      (!view ||
        (view.palette !== undefined &&
          (typeof view.palette !== "string" || !Object.hasOwn(palettes, view.palette))) ||
        [view.vectors, view.materials, view.showMax].some((v) => v !== undefined && typeof v !== "boolean") ||
        (view.range !== undefined && (!Array.isArray(view.range) || view.range.length !== 2 ||
          !view.range.every(Number.isFinite) || view.range[0] >= view.range[1])) ||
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
        !["Slice", "Surface", "Clip", "Isosurface", "Volume", "Streamlines", "Deformation"].includes(view.display) ||
        (view.level!==undefined && !(Number.isFinite(view.level)&&view.level>=0&&view.level<=1)) ||
        ![0, 1, 2].includes(view.axis) ||
        !Number.isFinite(view.position) ||
        view.position < 0 ||
        view.position > 1 ||
        typeof view.field !== "string" ||
        view.field.length > 256 ||
        typeof view.overlay !== "boolean")
    )
      throw Error("Invalid model view.");
}

export function studyPoints(plan: Plan, adapter: StudyAdapter): Readings[] {
  checkSettings(plan);
  const { method, axes, draws, seed, field } = plan;
  for (const view of [plan.view, ...(plan.plots ?? []).map((p) => p.view)])
    checkView(view);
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
      ![
        "Point",
        "Mean",
        "Minimum",
        "Maximum",
        "Integral",
        "Standard deviation",
        "Line integral",
        "Surface integral",
        "Flux",
        "Scalar overlap",
      ].includes(field.mode) ||
      (field.mode === "Line integral" &&
        (plan.source.format !== 2 ||
          !Array.isArray(field.end) ||
          field.end.length !== 2 ||
          !field.end.every(Number.isFinite))) ||
      (["Surface integral", "Flux"].includes(field.mode) &&
        (plan.source.format !== 3 || ![0, 1, 2].includes(field.normal ?? 2))) ||
      (field.mode === "Scalar overlap" &&
        (!Number.isInteger(field.reference ?? 1) || (field.reference ?? 1) < 1)) ||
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
    draws > budget ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 4294967295
  )
    throw Error("Check the study name and settings.");
  if (
    !Array.isArray(axes) ||
    axes.length < 1 ||
    axes.length > adapter.axes.length ||
    new Set(axes.map((a) => a.key)).size !== axes.length ||
    (method === "Design grid" && axes.length < 2) ||
    (!["Design grid", "Optimize", "Monte Carlo"].includes(method) && axes.length !== 1)
  )
    throw Error("Choose distinct inputs for each axis.");
  if ((method==="Topology optimization") !== (plan.topology!==undefined)) throw Error("Topology controls require a topology study.");
  if(method==="Topology optimization" || method==="Port optimization"){
    const a=axes[0], t=plan.topology, p=plan.source;
    if(a.key!=="Iteration budget" || a.spacing!=="Linear" || a.low!==0 || a.count!==a.high+1 || plan.links?.length || plan.verify || plan.strategy)
      throw Error("Design samples must cover each iteration budget starting at zero.");
    if(method==="Topology optimization"){
      if(!t || !supportsTopology(p) || p.format!==3 || typeof t.face!=="string" || ![t.fill,t.radius,t.flux].every(Number.isFinite) ||
        t.fill<1||t.fill>99||t.radius<1e-8||t.radius>1e5||t.flux<1e-8||t.flux>1e15||
        !/^[xyz]_(min|max)$/.test(t.face) || (p.physics==="heat" && p.sink===t.face))
        throw Error("Check the steady homogeneous box, material budget, radius and loaded face.");
    } else if(p.format!==2 || p.workbench?.kind!=="ports") throw Error("Choose a port model.");
  }
  const lists = axes.map((a) => {
    const axis = adapter.axes.find((item) => item.key === a.key);
    if (
      !axis ||
      (method === "Mesh convergence") !== (a.key === "$mesh") ||
      !["Linear", "Log", "Custom"].includes(a.spacing) ||
      (a.distribution !== undefined && !["Uniform", "Triangular", "Log uniform"].includes(a.distribution)) ||
      !Number.isInteger(a.count) ||
      a.count < 2 ||
      a.count > budget ||
      ![a.low, a.high].every(Number.isFinite) ||
      a.low >= a.high ||
      a.low < axis.min ||
      a.high > axis.max ||
      (axis.integer && (!Number.isInteger(a.low) || !Number.isInteger(a.high)))
    )
      throw Error("Choose valid bounds with minimum below maximum.");
    if (sequential(plan) && (axis.integer || a.spacing !== "Linear" || !plan.metric))
      throw Error("Adaptive searches require continuous linear axes and a monitor.");
    if (method === "Monte Carlo" || (sequential(plan) && method === "Optimize")) return [];
    if (a.spacing === "Custom" && method !== "Sensitivity") {
      if (
        !Array.isArray(a.values) ||
        a.values.length !== a.count ||
        a.values[0] !== a.low ||
        a.values.at(-1) !== a.high ||
        a.values.some(
          (v, i, list) =>
            !Number.isFinite(v) || (axis.integer && !Number.isInteger(v)) || (i > 0 && v <= list[i - 1]),
        )
      )
        throw Error("Check custom samples.");
      return a.values;
    }
    if (a.spacing === "Log" && a.low <= 0) throw Error("Log spacing requires positive bounds.");
    const n = method === "Sensitivity" ? 2 : a.count;
    const points = Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1);
      const v =
        i === 0
          ? a.low
          : i === n - 1
            ? a.high
            : a.spacing === "Log"
              ? Math.exp(Math.log(a.low) * (1 - t) + Math.log(a.high) * t)
              : a.low + (a.high - a.low) * t;
      return axis.integer ? Math.round(v) : v;
    });
    if (new Set(points).size !== n) throw Error("Reduce samples to avoid repeated settings.");
    return points;
  });
  let points: Readings[] = [{}];
  if (method === "Monte Carlo" || (sequential(plan) && method === "Optimize")) {
    points = samples(
      plan,
      adapter.axes,
      method === "Monte Carlo" ? draws : Math.min(draws, Math.max(3, axes.length + 1)),
    );
  } else {
    if (lists.reduce((n, list) => n * list.length, 1) > budget)
      throw Error("Choose at most 10,000 combinations.");
    lists.forEach((list, i) => {
      points = list.flatMap((v) => points.map((point) => ({ ...point, [axes[i].key]: v })));
    });
  }
  if (sequential(plan) && (draws <= points.length || draws > 500))
    throw Error("Choose a budget above the initial sample count and at most 500.");
  return points.map((point) => linkInputs(plan, adapter.axes, point));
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
  studyPoints(plan, studyAdapter(plan.source, catalog,plan));
  return plan;
}

export function exportStudyYaml(plan: Plan): string {
  return stringify(plan,{lineWidth:100, aliasDuplicateObjects:false});
}

export function importStudyYaml(text:string,catalog?:Catalog): Plan {
  if(new Blob([text]).size>4000000) throw Error("Study exceeds 4 MB.");
  const document=parseDocument(text,{schema:"core",strict:true,uniqueKeys:true,stringKeys:true});
  if(document.errors.length || document.warnings.length) throw Error("Invalid study YAML. Use one document with unique keys and standard values.");
  const value=document.toJS({maxAliasCount:0});
  const plan=value?.plan && value.source ? {...value.plan,source:value.source} : value;
  if(!plan?.source) throw Error("Include the source model in the YAML study.");
  return readPlan(JSON.stringify(plan),catalog);
}
