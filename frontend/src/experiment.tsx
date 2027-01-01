import {fittedDomain} from "./solid";
import { machineModel, activeControls, isRotating, analyses, controls } from "./physicsRegistry";
import { studyScale, studyLabels } from "./studyScale";
import studyLimits from "../../optifem_studio/limits.json";
import {openArchive, runtime} from "./archive";
import { designCases, scoreDesign, nextDesign, rankDesigns, tolerancePairs } from "./designStudy";
import { Options } from "./options";
import { useEffect, useRef, useState } from "react";
import { Modal, NumberBox } from "./controls";
import { parseVolume } from "./solid";
import { download, numeric, parse, channelDefaults, type Project, type Result } from "./model";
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
  const domain = model.format === 3 ? fittedDomain(model) : undefined;
  if (model.format === 2) model.study.res = Math.min(model.physics.optical && !model.equations ? studyLimits.opticalResolutionMax : studyLimits.scalarResolutionMax, Math.max(4, Math.round(model.study.res * step)));
  else if(domain) {
    if(!Number.isInteger(step) || step<1 || step>3) throw Error("Choose mesh level 1, 2 or 3.");
    model.grid=[...domain.levels[step-1].grid];
  } else {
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
  const {fraction} = studyScale(values);
  const rowLabels = studyLabels(rows, 4), columnLabels = studyLabels(columns, 4);
  return (
    <div className="matrix" style={{ gridTemplateColumns: "max-content repeat(" + columns.length + ",minmax(max-content,1fr))" }}>
      {rows.map((row, j) => (
        <div key={j} style={{ display: "contents" }}>
          <small>{rowLabels[j]}</small>
          {columns.map((col, i) => {
            const k = j * columns.length + i,
              v = values[k];
            const scale = fraction(v);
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
      {columnLabels.map((label, i) => (
        <small key={i}>{label}</small>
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
  const {fraction} = studyScale(values);
  const points = values.map((v, i) => [
    12 + (476 * i) / Math.max(values.length - 1, 1),
    146 - 132 * fraction(v),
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
export function Geometry({ model }: { model: Model }) {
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
type LabProps = {
  base: Model;
  apply: (v: Model) => void;
  refinement?: boolean;
  onSensitivity?: () => void;
};

export function Experiment({ close, ...props }: LabProps & { close: () => void }) {
  return (
    <Modal heading={props.refinement ? "Mesh convergence" : "Optimize design"} close={close}>
      <StudyLab {...props} apply={model => { props.apply(model); close(); }} />
    </Modal>
  );
}

export function studyInputs(base: Model) {
  const analysis=base.analysis;
  if (analysis) {
    const inputs=activeControls(analysis).flatMap((id):Axis[]=>{
      const [key,unit,initial,,,integer]=controls[id];
      if(integer)return [];
      return [{key,unit,value:analysis.options[id]??initial,set:(p,n)=>{p.analysis!.options[id]=n}}];
    });
    if(base.format===3 && base.physics==="solid"){
      inputs.push({key:"Young modulus",unit:"GPa",value:base.solid!.young,set:(p,v)=>{if(p.format===3)p.solid!.young=v}});
      if(!machineModel(analysis) && !isRotating(analysis) && analysis.kind!=="modes" && analysis.kind!=="piezo") inputs.push({key:"Traction",unit:"MPa",value:base.solid!.traction,set:(p,v)=>{if(p.format===3)p.solid!.traction=v}});
    }
    return inputs;
  }
  if(base.format===3&&base.topology){
    const design=base.topology;
    return (["fill","radius"] as const).map((key):Axis=>({key:key==="fill"?"Material budget":"Filter radius",
      value:design[key],unit:key==="fill"?"%":"µm",set:(p,n)=>{(p as Volume).topology![key]=n}}));
  }
  const axes: Axis[] =
    base.format === 2
      ? parameterList(base).map((axis) => ({ ...axis, set: (p, n) => axis.set(p as Project, n) }))
      : Object.entries(parameters(base)).map(([key, [value, unit]]) => ({
          key: key.startsWith("size") ? base.items[+key.slice(4)].name+(["sphere","cylinder"].includes(base.items[+key.slice(4)].kind)?" · diameter":" · X") : key,
          unit,
          value,
          set: (p, n) => Object.assign(p, variants(p as Volume, { kind: "sweep", key, start: n, end: n, count: 2 })[0]),
        }));
  if (base.format===3 && !base.equations && base.physics==="fluid" && base.fluid) {
    const t=base.fluid.buoyancy;
    if(t)for(const [key,label,unit] of [["hot","Hot wall","K"],["cold","Cold wall","K"],["expansion","Thermal expansion","1/K"],["conductivity","Conductivity","W/(m K)"],["capacity","Volumetric capacity","J/(m³ K)"]] as const)
      axes.push({key:label,unit,value:t[key],set:(p,n)=>{(p as Volume).fluid!.buoyancy![key]=n}});
    for(const [key,label,unit] of [["speed","Drive speed","m/s"],["viscosity","Viscosity","Pa·s"],["density","Density","kg/m³"],["scale","Closure scale",base.fluid.model==="mixing_length"?"µm":""],["duration","Duration","µs"],["drag","Region drag","Pa·s/m²"]] as const){
      if(t&&key!=="density"&&key!=="viscosity")continue;
      if ((key==="duration" && !base.fluid.duration) || (key==="scale" && base.fluid.model==="newtonian") || (key==="drag" && !base.items.length)) continue;
      axes.push({key:label,unit,value:base.fluid[key],set:(p,n)=>{(p as Volume).fluid![key]=n}});
    }
  }
  if (base.format===3 && !base.equations && ["heat", "joule"].includes(base.physics) && base.bg.q)
    axes.unshift({key:"Internal heating",unit:"W/m³",value:base.bg.q,set:(p,n)=>{(p as Volume).bg.q=n}});
  if (base.format===3 && base.structural?.regionExpansion !== undefined)
    axes.push({key:"Region expansion",unit:"µm/(m·K)",value:base.structural.regionExpansion,set:(p,n)=>{(p as Volume).structural!.regionExpansion=n}});
  if (base.format===3 && !base.equations && base.physics==="solid" && base.solid) {
    if (base.solid.drive) axes.push({key:"Drive force",unit:"mN",value:base.solid.drive.force,set:(p,n)=>{(p as Volume).solid!.drive!.force=n}});
    if (base.solid.acceleration !== undefined) axes.push({key:"Acceleration",unit:"m/s²",value:base.solid.acceleration,set:(p,n)=>{(p as Volume).solid!.acceleration=n}});
    for(const [key,label,unit] of [["traction","Traction","MPa"],["young","Young modulus","GPa"],["poisson","Poisson ratio",""],["gap","Clearance","µm"],["penalty","Penalty","MPa/µm"],["contrast","Region stiffness ratio",""]] as const){
      if (key==="traction" && (base.solid.drive || base.solid.acceleration!==undefined)) continue;
      if (key==="contrast" && base.solid.freestanding) continue;
      if ((!base.solid.stop && (key==="gap"||key==="penalty")) || (key==="contrast" && !base.items.length)) continue;
      axes.push({key:label,unit,value:base.solid[key],set:(p,n)=>{(p as Volume).solid![key]=n}});
    }
  }
  if (base.format===3) base.items.forEach((item,i)=>{
    for (const axis of [1,2]) {
      if (item.bindings?.[axis] || item.kind==="sphere" || (axis===1 && (item.kind==="cylinder" || item.revolved))) continue;
      axes.push({key:item.name+" · "+"XYZ"[axis],unit:"µm",value:item.size[axis],
        set:(model,v)=>{(model as Volume).items[i].size[axis]=v}});
    }
  });
  if(base.equations){
    if(base.equations[0].evolution) axes.push({key:"Integration duration",unit:"s",value:base.equations[0].evolution.duration,set:(p,v)=>{p.equations![0].evolution!.duration=v}});
    base.equations.forEach((eq,i)=>{
      if(base.equations![0].evolution) axes.push({key:eq.name+" · storage",unit:"SI",value:eq.storage??1,set:(p,v)=>{p.equations![i].storage=v}});
      eq.faces.forEach((face,j)=>{
        if(face.kind==="exchange") axes.push({key:eq.name+" · transfer "+["−X","+X","−Y","+Y","−Z","+Z"][j],unit:"SI",value:face.transfer!,set:(p,v)=>{p.equations![i].faces[j].transfer=v}});
      });
    });
  }
  if(base.format===3 && base.transient) base.media?.forEach((m,i)=>{
    const law=m.mat.transition;
    if(!law) return;
    for(const [key,label,unit] of [["latent_heat","Latent heat","J/m³"],["midpoint","Transition centre","K"],["hot_ratio","Liquid k / solid k",""]] as const){
      axes.push({key:m.name+" · "+label,unit,value:law[key],set:(p,v)=>{
        const model=p as Volume;
        model.media![i].mat.transition![key]=v;
        if(model.background===m.id) model.bg.transition![key]=v;
        model.items.forEach(item=>{if(item.medium===m.id) item.mat.transition![key]=v});
      }});
    }
  });
  if(base.format===2 && base.flow){
    const flow={...channelDefaults,...base.flow};
    if(flow.focusing){
      for(const [key,label] of [["sampleRate","Sample flow"],["lowerSheath","Lower sheath"],["upperSheath","Upper sheath"]] as const)
        axes.push({key:label,unit:"nL/s",value:flow[key],set:(p,n)=>{(p as Project).flow![key]=n}});
    }
    if(flow.turbulent && flow.wallHeating){
      for(const [key,label,unit] of [["wallFlux","Wall flux","W/m²"],["eddyPr","Turbulent Pr",""],["fluidK","Fluid conductivity","W/m K"]] as const)
        axes.push({key:label,unit,value:flow[key],set:(p,v)=>{(p as Project).flow![key]=v}});
    }
    const settings=[["speed","Inlet speed","mm/s"],["duration","Duration","ms"],["diameter","Particle diameter","µm"],["detector","Detector position","%"],["viscosity","Viscosity","mPa s"],["depth","Channel depth","µm"],["frictionRe","Friction Reynolds number",""]] as const;
    for(const [key,label,unit] of settings){
      if((key==="speed" && (flow.turbulent || flow.focusing))||(key==="frictionRe"&&!flow.turbulent)||(key==="depth"&&!flow.depth)||(["detector","diameter"].includes(key)&&!flow.particles)) continue;
      axes.push({key:label,unit,value:flow[key],set:(p,n)=>{(p as Project).flow![key]=n}});
    }
  }
  return axes;
}

export function studyMetrics(base: Model) {
  if(base.analysis)return [...analyses[base.analysis.kind].metrics];
  if(base.format===3&&base.topology)return ["Compliance reduction (%)","Material fraction (%)","Seed gradient max absolute error",
    ...(base.physics==="heat"?["Peak temperature (K)","Thermal compliance (W K)"]:["Peak displacement (nm)","Compliance (J)"])];
  const known: string[] = [];
  if (base.equations) {
    for (const eq of base.equations) {
      known.push(`Mean ${eq.name} (${eq.unit})`);
      if (base.format === 3 && eq.drift[0] > 0) known.push(`Peak ${eq.name} at +X (${eq.unit})`);
    }
  }
  else if (base.format === 3) {
    if (base.physics === "wave"&&!base.guidedMode) known.push("Transmission", "Reflection", "Unreturned power (%)");
    if (base.physics === "wave"&&base.guidedMode) known.push("Transmission", "Reflection", ...(base.portFaces??[]).map(face=>"Outgoing "+face+" (W)"));
    if (base.physics === "fluid") known.push("Peak speed (m/s)", "Pressure span (Pa)", "Peak viscosity ratio", ...(base.fluid?.outlet ? ["Inflow (m³/s)","Outflow (m³/s)","Flux imbalance (%)"]:[]));
    if(base.physics==="fluid"&&base.fluid?.timeTolerance)known.push("Accepted steps","Maximum local velocity defect");
    if(base.physics==="fluid"&&base.fluid?.buoyancy)known.push("Coupling residual","Coupling iterations");
    if(base.physics==="solid"&&base.solid?.modalDensity)known.push("Prestressed frequency (Hz)",...(base.solid.traction<0?["Buckling load factor"]:[]));
    if (base.physics === "solid" && base.solid?.drive) known.push("Drive travel (nm)", ...(base.solid.drive.gauge ? ["Jaw closure (nm)", "Travel gain"] : []));
    if (base.physics === "solid") known.push("Peak displacement (nm)", "Peak von Mises (MPa)", "Clamp reaction (N)", ...(base.solid?.stop?["Stop reaction (N)","Penetration (nm)"]:[]));
    if (base.physics === "scattering") {
      if (base.irradiance !== undefined) known.push("Peak temperature (K)", "Absorbed power (W)");
      known.push("Scattering (µm²)", "Absorption (µm²)", "Extinction (µm²)");
    }
    if (base.transient) {
      known.push("Final peak temperature (K)", "Peak over time (K)", "Top surface peak (K)");
      if (base.physics === "heat") known.push("Volumetric source power (W)");
      if(base.media?.some(m=>m.mat.transition)) known.push("Peak liquid fraction");
    } else if (base.physics === "joule" || base.physics === "heat") known.push("Peak temperature (K)");
    if (base.ac) known.push("Active power (W)", "Reactive power (var)", "Terminal current RMS (A)");
    else if (base.physics === "joule" || base.physics === "current") known.push("Joule power (W)", "Terminal current (A)");
    if (base.structural?.pressure !== undefined) known.push("Clamp reaction (N)");
    if (base.structural) known.push("Peak displacement (nm)", "Peak von Mises (MPa)");
    if (base.physics === "static") known.push("Peak |Electric field| (V/m)", "Peak electric field (V/m)", "Stored energy (J)", "Capacitance (pF)");
  } else {
    if (base.physics.optical) {
      if (base.bend) known.push("Mode 1 attenuation (dB/m)");
      if (base.study.count === 2 && base.items.length === 2 && base.items.every((item) => item.op === "layer"))
        known.push("Ideal transfer at 50 µm");
      known.push("Mode 1 Re(neff)");
    }
    if (base.flow?.bodyForces) known.push("Drag (µN/m)", "Lift (µN/m)", "Section drag coefficient", "Pressure drop (Pa)");
    if (base.flow?.focusing) {
      known.push("Outlet flow (nL/s)", "Maximum inlet drop (Pa)", "Pressure drop (Pa)", "Flux mismatch (%)", "Sheath flow (nL/s)");
      if(base.flow.particles) known.push("Detector count");
      if(base.flow.particles>1) known.push("Tracer span (µm)", "Band center (µm)", "Center error (µm)");
    }
    if (base.flow?.transport==="dye")known.push("Outlet dye deviation","Outlet dye mean","Pressure drop (Pa)","Flux mismatch (%)");
    if (base.flow?.turbulent && base.flow.wallHeating) known.push("Outlet bulk temperature (K)", "Outlet wall temperature (K)", "Nusselt number");
    if (base.physics.heat) known.push("Peak temperature (K)");
    if (base.physics.heat&&!base.transient&&base.bc.heat.map(w=>w.type).join()==="fixed,fixed,free,free")known.push("Background RMS distortion (K)");
    if (base.physics.electric === "current") known.push("Joule power (W/m)");
    if (base.physics.electric !== "off") known.push("Peak electric field (V/m)");
  }
  return known;
}

function StudyLab({ base, apply, refinement, onSensitivity }: LabProps) {
  const axes=studyInputs(base);
  const fitted=base.format===3 && !!fittedDomain(base);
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
  const [study, chooseStudy] = useState(refinement ? "Refine mesh" : "Optimize");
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
  const known = studyMetrics(base);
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
      : (fitted ? [1,2,3] : [0.5, 0.7, 0.85, 1, 1.2, 1.45, 1.75, 2.1]).map((x) => [x, 0]);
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
          {grid && <div className="design-methods">
            {(axes.length > 1 ? ["Optimize", "Design grid", "Monte Carlo"] : ["Optimize"]).map(text =>
              <button key={text} aria-pressed={study===text} onClick={()=>{chooseStudy(text);reset()}}>{text}</button>)}
            {onSensitivity && <button onClick={onSensitivity} data-help="Return to Geometry to compare coarse solves as dimensions change.">Sensitivity ↗</button>}
          </div>}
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
                Stop after two successive changes meet tolerance, or at the mesh limit. {fitted ? "Use the three supplied meshes." : "Start at half resolution."} Mode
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
                      grid ? active[0].key + " (" + active[0].unit + ")" : fitted ? "mesh level" : "resolution factor",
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

type InputSpec={key:string;label:string;low:number;high:number};
export type MiniApp={version:1;title:string;model:Model;inputs:InputSpec[];outputs?:string[];variants?:{name:string;values:number[]}[]};

export async function readApplication(file:File):Promise<MiniApp>{
  if(file.size>2_000_000) throw Error("Application exceeds 2 MB.");
  const app:MiniApp=JSON.parse(await file.text());
  if(app.version!==1 || typeof app.title!=="string" || !Array.isArray(app.inputs) || !app.inputs.length || app.inputs.length>64) throw Error("Invalid Studio application.");
  app.model=app.model.format===3?prepare(parseVolume(app.model)):parse(app.model);
  const available=studyInputs(app.model);
  const used=new Set<string>();
  for(const entry of app.inputs){
    const axis=available.find(input=>input.key===entry.key);
    if(!axis || used.has(entry.key) || typeof entry.label!=="string" || !entry.label.trim() || ![entry.low,entry.high].every(Number.isFinite) || !(entry.low<entry.high && entry.low<=axis.value && axis.value<=entry.high)) throw Error("Check application input limits.");
    used.add(entry.key);
  }
  if(app.outputs!==undefined && (!Array.isArray(app.outputs)||!app.outputs.length||app.outputs.some(v=>typeof v!=="string")))throw Error("Check application outputs.");
  if(app.variants!==undefined && (!Array.isArray(app.variants)||app.variants.length>32||app.variants.some(v=>!v||typeof v.name!=="string"||!Array.isArray(v.values)||v.values.length!==app.inputs.length||v.values.some((n,i)=>!Number.isFinite(n)||n<app.inputs[i].low||n>app.inputs[i].high))))throw Error("Check application variants.");
  return app;
}

export function Application({initial,author=false,close}:{initial:MiniApp;author?:boolean;close:()=>void}){
  const [app,set]=useState(initial),[editing,edit]=useState(author);
  const [values,change]=useState<Record<string,number>>({});
  const [stage,status]=useState(""),[error,fail]=useState(""),[readings,report]=useState<[string,string|number][]>([]);
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  const axes=studyInputs(app.model);
  const [revision,nameRevision]=useState("");
  const [changes,compare]=useState<string[]>([]);
  const current=app.inputs.map(v=>values[v.key]??axes.find(a=>a.key===v.key)!.value);
  const visible=readings.filter(([key])=>!app.outputs||app.outputs.includes(key));
  const selectVariant=(index:number)=>{
    const selected=app.variants?.[index];
    change(selected?Object.fromEntries(app.inputs.map((v,i)=>[v.key,selected.values[i]])):{});
    report([]);fail("");
  };
  async function compareRevision(file:File){
    try{
      const previous=await openArchive(file);
      if(previous.kind==="guided"||previous.model.format!==app.model.format)throw Error("Choose a project of the same dimension.");
      const differences:string[]=[];
      const visit=(path:string,left:unknown,right:unknown)=>{
        if(differences.length>=100)return;
        if(left&&right&&typeof left==="object"&&typeof right==="object"){
          for(const k of new Set([...Object.keys(left),...Object.keys(right)])){
            visit(path?path+"."+k:k,Reflect.get(left,k),Reflect.get(right,k));
          }
        }else if(left!==right)differences.push(path+" · "+JSON.stringify(left)?.slice(0,60)+" → "+JSON.stringify(right)?.slice(0,60));
      };
      visit("",previous.model,app.model);
      compare([file.name+" → "+app.model.name,...(differences.length?differences:["Identical inputs"]),...(differences.length===100?["Showing first 100 differences"]:[])]);
    }catch(error){compare([(error as Error).message])}
  }
  async function exportReport(){
    try{
      const meta=await runtime();
      const rows=[...app.inputs.map((v,i)=>[v.label,current[i]+" "+axes.find(a=>a.key===v.key)!.unit]),...visible];
      const escape=(value:unknown)=>String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
      download('<!doctype html><meta charset="utf-8"><title>'+escape(app.title)+'</title><style>body{max-width:48rem;margin:auto;font:16px/1.6 system-ui}table{width:100%}td{border-bottom:1px solid #ccc}td+td{text-align:right}pre{white-space:pre-wrap}</style><h1>'+escape(app.title)+'</h1><p>OptiFEM · '+escape(new Date().toISOString())+'</p><table>'+rows.map(([label,value],i)=>(i===app.inputs.length?'<tr><th>Results</th></tr>':'')+'<tr><td>'+escape(label)+'</td><td>'+escape(value)+'</td></tr>').join("")+'</table><h2>Runtime</h2><pre>'+escape(JSON.stringify(meta,null,2))+'</pre>',app.title+".html");
    }catch(e){fail((e as Error).message)}
  }
  const invalid=app.outputs?.length===0 || !app.title.trim() || !app.inputs.length || app.inputs.length>64 || app.inputs.some(input=>{
    const v=axes.find(a=>a.key===input.key)!.value;
    return !input.label.trim() || !(input.low<input.high && input.low<=v && v<=input.high);
  });
  async function run(){
    const job=controller.current=new AbortController();
    report([]);fail("");status("Solving…");
    try{
      const model=structuredClone(app.model);
      if(model.format===3) delete model.bisections;
      for(const entry of app.inputs){
        const axis=axes.find(a=>a.key===entry.key)!;
        const value=values[entry.key]??axis.value;
        if(!Number.isFinite(value)||value<entry.low||value>entry.high) throw Error("Check "+entry.label);
        axis.set(model,value);
      }
      const ready=model.format===2?resolve(model):prepare(model);
      if(ready.format===3){
        const problems=validate(ready);
        if(problems.length)throw Error(problems[0].message);
      }
      const result=await runJob<Result|VolumeResult>(ready,"solve",job.signal,status);
      if(!job.signal.aborted)report([...result.metrics,...result.fields.map(f=>[f.name+" · peak",numeric(f.values.reduce((a,b)=>Math.max(a,b),-Infinity),6)+" "+f.unit] as [string,string])]);
    }catch(e){if(!job.signal.aborted)fail((e as Error).message)}
    finally{status("");controller.current=null}
  }
  return <Modal heading={editing?"Build simulation app":app.title} close={close}>
    <section className="mini-app">
      {editing?<><input aria-label="App title" value={app.title} maxLength={90} onChange={e=>set({...app,title:e.target.value})}/>
        <small>Preview to choose outputs and keep variants. Editing input definitions clears variants.</small>{app.outputs && <button onClick={()=>set({...app,outputs:undefined})}>Restore all outputs</button>}
        <details><summary>Compare project revisions</summary>
          <input type="file" aria-label="Previous project" accept=".ofem" onChange={e=>{const file=e.target.files?.[0];if(file)void compareRevision(file)}}/>
          {changes.map((text,i)=><p key={i} style={{overflowWrap:"anywhere"}}>{text}</p>)}
        </details>
        {axes.map(axis=>{
          const selected=app.inputs.find(e=>e.key===axis.key);
          const span=Math.abs(axis.value)*.25||1;
          const update=(patch:Partial<InputSpec>)=>set({...app,variants:[],inputs:app.inputs.map(v=>v===selected?{...v,...patch}:v)});
          return <div key={axis.key}>
            <label><input type="checkbox" checked={!!selected} onChange={()=>set({...app,variants:[],inputs:selected?app.inputs.filter(e=>e!==selected):[...app.inputs,{key:axis.key,label:axis.key,low:axis.value-span,high:axis.value+span}]})}/>{axis.key}<small>{numeric(axis.value,5)} {axis.unit}</small></label>
            {selected && <div className="mini-bounds"><input aria-label={axis.key+" label"} value={selected.label} onChange={e=>update({label:e.target.value})}/>
              <NumberBox label="Min" unit={axis.unit} value={selected.low} onChange={low=>update({low})}/>
              <NumberBox label="Max" unit={axis.unit} value={selected.high} onChange={high=>update({high})}/></div>}
          </div>
        })}</>:<>
        {!!app.variants?.length && <fieldset disabled={!!stage}><button onClick={()=>selectVariant(-1)}>Original</button>{app.variants.map((v,i)=><button key={i} onClick={()=>selectVariant(i)}>{v.name}</button>)}</fieldset>}
        {app.inputs.map(entry=>{
          const axis=axes.find(a=>a.key===entry.key)!;
          return <fieldset key={entry.key} disabled={!!stage}><NumberBox label={entry.label} help={entry.low+" – "+entry.high+" "+axis.unit} unit={axis.unit} min={entry.low} max={entry.high} value={values[entry.key]??axis.value}
            onChange={n=>{report([]);fail("");change({...values,[entry.key]:n})}}/></fieldset>
        })}
        {author && <fieldset disabled={!!stage}><input aria-label="Variant name" placeholder="Variant name" value={revision} maxLength={60} onChange={e=>nameRevision(e.target.value)}/>
          <button disabled={!revision.trim()||(app.variants?.length??0)>=32||app.variants?.some(v=>v.name===revision.trim())} onClick={()=>{set({...app,variants:[...app.variants??[],{name:revision.trim(),values:current}]});nameRevision("")}}>Keep variant</button></fieldset>}
        {(author?readings:visible).map(([label,value],i)=><div className="metric" key={i}><span>{author && <input type="checkbox" aria-label={"Show "+label} checked={!app.outputs||app.outputs.includes(label)} onChange={e=>set({...app,outputs:e.target.checked?[...app.outputs??[],label]:visible.map(([name])=>name).filter(name=>name!==label)})}/>}{label}</span><b>{typeof value==="number"?numeric(value,6):value}</b></div>)}
        {!!visible.length && <button onClick={exportReport}>Report HTML</button>}
        {!!readings.length&&!visible.length && <small>No selected outputs available for this solve.</small>}
        {error && <div role="alert">{error}</div>}
      </>}
      <div className="mini-actions">
        {author && <button disabled={(editing&&invalid)||!!stage} onClick={()=>{edit(!editing);change({});report([]);fail("")}}>{editing?"Preview":"Edit inputs"}</button>}
        {author && <button disabled={invalid||!!stage} onClick={()=>download(JSON.stringify(app),app.title+".ofapp")}>Save app</button>}
        {!editing && (stage?<button onClick={()=>controller.current?.abort()}>{stage} · Cancel</button>:<button className="primary" onClick={run}>Run simulation</button>)}
      </div>
    </section>
  </Modal>
}
