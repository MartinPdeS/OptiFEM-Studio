import { engineeringIssue } from "./engineeringModel";
import referenceDimensions from "../../optifem_studio/hardware.json";
import { opticalSample } from "./spectra";
import {dimensions} from "./inspection";
import { fittedDomain, type BoundaryTarget, constrainProfile, cornerProfile, validProfile, Body, Volume, VolumeResult, Vec, Medium, Contact, Scalar } from "./solid";
import { resolveGeometry } from "./geometry";
import { indexAt, solids } from "./parameters";
import type { Mode } from "./modes";
import { interpolate } from "./tetra";
export type Run = { id: number; project: Volume; data: VolumeResult; time: string };
export type Issue = { mode: Mode; message: string; item?: number };
export const faces = { x_min: "−X", x_max: "+X", y_min: "−Y", y_max: "+Y", z_min: "−Z", z_max: "+Z" };
export const contactNames = { terminal: "Terminal", ground: "Ground", sink: "Heat sink" };
export const materialRegions = (p: Volume) => p.fittedRegions ?? p.items;
export const materialIndices = (p: Volume) => p.fittedRegions
  ? p.fittedRegions.map((_, i) => i)
  : [-1, ...p.items.flatMap((s, i) => s.op === "layer" ? [i] : [])];
export const materialId = (p: Volume, i: number) => (i < 0 ? p.background : materialRegions(p)[i]?.medium);
export function assign(p: Volume, i: number, id: string) {
  // A local constant starts with the evaluated properties of the current selection.
  if (!id) {
    id = crypto.randomUUID();
    const mat = i < 0 ? p.bg : materialRegions(p)[i].mat;
    p.media!.push({
      id,
      custom: true,
      name: (i < 0 ? "Background" : materialRegions(p)[i].name) + " (custom)",
      mat: { ...mat, q: 0 },
    });
  }
  const source = p.media?.find((m) => m.id === id);
  if (!source) return;
  const mat = i < 0 ? p.bg : materialRegions(p)[i].mat;
  // A volumetric heat source belongs to its region.
  delete mat.alpha;
  delete mat.capacity;
  delete mat.thermalSlope;
  delete mat.transition;
  if ("spectrum" in mat) delete mat.spectrum;
  if ("model" in mat) delete mat.model;
  Object.assign(mat, source.mat, { q: mat.q });
  if (i < 0) p.background = id;
  else materialRegions(p)[i].medium = id;
}
export function wavelengthGrid(p: Volume, steps: number): Vec {
  // Resolve the host on the base grid. The mesher additionally applies
  // material wavelength and curvature limits inside the physical volume.
  return p.size.map((length) => Math.max(2, Math.ceil((length * p.bg.n * steps) / p.wavelength - 1e-10))) as Vec;
}
// Upgrade name-only projects once, before the first edit. Give an unresolved
// contact its own unmatched ID so a later name reuse cannot silently bind it.
export function bindContacts(input: Volume): Volume {
  const p = structuredClone(input);
  for (const target of Object.values(p.contacts ?? {})) {
    if (typeof target === "string" || !("body" in target) || target.bodyId !== undefined) continue;
    const matches = p.items.filter(s => s.op === "layer" && s.name === target.body);
    target.bodyId = matches.length === 1 ? (matches[0].selectionId ??= crypto.randomUUID()) : crypto.randomUUID();
  }
  return p;
}

export function prepare(input: Volume): Volume {
  const p = bindContacts(input);
  resolveGeometry(p);
  for(const body of p.items){
    if(body.edgeFeature){
      if(body.kind!=="extrusion" || body.revolved) throw Error("Use a rectangular extrusion for edge features.");
      body.points=cornerProfile(body.size,body.edgeFeature.radius,body.edgeFeature.rounded,body.edgeFeature.mask);
    }
    if(body.revolved){
      if(body.kind!=="extrusion" || !validProfile(body.points) || body.bindings?.[1]) throw Error("Revolution requires a simple profile and an unbound Y size.");
      body.size[1]=body.size[0];
      body.angle=0;
    }
    constrainProfile(body);
  }
  p.compute ??= "cpu";
  p.workers ??= 6;
  p.media ??= [];
  for (const m of p.media)
    if (m.spectrum) {
      opticalSample(m.spectrum,m.spectrum.rows?.[0]?.[0]);
      const nm=p.wavelength*1000;
      if (nm>=m.spectrum.rows[0][0] && nm<=m.spectrum.rows.at(-1)![0])
        Object.assign(m.mat,opticalSample(m.spectrum,nm));
    } else if (m.model && Object.hasOwn(solids, m.model)) {
      const [, low, high] = solids[m.model];
      if (p.wavelength * 1000 >= low && p.wavelength * 1000 <= high) m.mat.n = indexAt(m.model, p.wavelength * 1000);
    }
  const regions = materialRegions(p);
  for (let i = p.fittedRegions ? 0 : -1; i < regions.length; i++) {
    const mat = i < 0 ? p.bg : regions[i].mat;
    let id = materialId(p, i);
    if (!p.media.find((m) => m.id === id)) {
      id = crypto.randomUUID();
      const {spectrum,model,...constant} = mat as Medium & {spectrum?:import("./spectra").Spectrum; model?:string};
      p.media.push({ id, name: i < 0 ? "Background" : p.fittedRegions?.[i].materialName ?? regions[i].name + " material", mat: { ...constant, q: 0 }, ...(spectrum ? { spectrum } : {}), ...(model ? { model } : {}) });
    }
    assign(p, i, id!);
  }
  if (!p.equations && p.physics === "scattering" && p.waveSteps) p.grid = wavelengthGrid(p, p.waveSteps);
  const assignments = [p.background, ...regions.map((s) => s.medium)];
  p.media = p.media.filter((m) => {
    if (!m.custom) return true;
    const uses = assignments.filter((id) => id === m.id).length;
    if (uses > 1 || m.model) delete m.custom;
    return uses > 0;
  });
  return p;
}

export const meshLimit = (message: string) =>
  /Mesh preview (needs|exceeds)|(?:Motorcycle|Hardware) mesh needs|Solid mesh exceeds|RAM estimate|configured RAM budget|Estimated solve .*budget|Reduce mesh intervals or increase local spacing|Reduce the mesh to .*bricks/.test(
    message,
  );

export function largeScalarMesh(p: Volume) {
  return ["cpu","auto"].includes(p.compute ?? "cpu") && !p.structural && !p.transient && !p.equations &&
    p.feedback === undefined && !["wave", "scattering"].includes(p.physics);
}

export function* meshCandidates(p: Volume) {
  const domain = fittedDomain(p);
  if (domain) {
    for (const {grid} of [...domain.levels].reverse()) {
      if (grid[0]<p.grid[0]) yield {...p,grid};
    }
    return;
  }
  // Probe real meshes because interface planes and local refinements change the final element count.
  const wave = p.physics === "wave";
  const seen = new Set([JSON.stringify([p.grid, p.items.map((s) => s.meshSize)])]);
  for (const [scale, floor] of [
    [1, 0.6],
    [1, 1],
    [0.8, 0],
    [0.8, 1],
    [0.6, 1],
    [0.4, 1],
    [0.25, 1],
    [0.1, 1],
    [0, 1],
  ]) {
    const next = structuredClone(p);
    delete next.bisections;
    delete next.waveSteps;
    next.grid = p.grid.map((n, i) => {
      // Keep PML thickness and port resolution fixed.
      if (wave && i === 2) return n;
      return Math.max(2, Math.floor(n * scale));
    }) as Vec;
    if (validate(next).some((issue) => issue.mode === "Mesh")) continue;
    const spacing = Math.max(...p.size.map((v, i) => v / next.grid[i]));
    for (const body of next.items) {
      if (!floor || (!body.meshSize && body.kind === "box" && !body.angle)) continue;
      body.meshSize = Math.max(body.meshSize || 0, +(spacing * floor).toPrecision(10));
    }
    const key = JSON.stringify([next.grid, next.items.map((s) => s.meshSize)]);
    if (!seen.has(key)) {
      seen.add(key);
      yield next;
    }
  }
}
export function namedPlanes(body: Body): Record<string, string> {
  if ((body.kind === "box" || body.edgeFeature) && !body.angle) return faces;
  if (["cylinder", "extrusion", "box"].includes(body.kind)) return { z_min: faces.z_min, z_max: faces.z_max };
  return {};
}
export function boundary(p: Volume, key: Contact) {
  return p.contacts?.[key] ?? (key === "sink" ? p.sink : p.electrodes + (key === "ground" ? "_max" : "_min"));
}
export function contactSummary(p: Volume, key: Contact, meshId?: string) {
  const target = boundary(p, key);
  if (typeof target === "string")
    return fittedDomain(p)?.faces[target] ?? "Domain · " + faces[target as keyof typeof faces];
  if ("body" in target) {
    if (!contactLayer(p, target)) return "Reselect · " + target.body;
    return target.body + " · " + ("surface" in target ? "Entire surface" : faces[target.plane as keyof typeof faces]);
  }
  if (target.meshId !== meshId) return "Reselect";
  return target.faces.length + (target.faces.length === 1 ? " triangle" : " triangles");
}

export function contacts(p: Volume): Contact[] {
  const keys: Contact[] = [];
  if (["joule", "current", "static"].includes(p.physics)) keys.push("terminal", "ground");
  if (["joule", "heat"].includes(p.physics)) keys.push("sink");
  return keys;
}
export function contactLayer(p: Volume, target: Extract<BoundaryTarget, {body: string}>) {
  const matches = p.items.filter(item => item.op === "layer" && item.name === target.body);
  if (matches.length !== 1) return;
  if (target.bodyId !== undefined && (matches[0].selectionId !== target.bodyId ||
      p.items.filter(item => item.selectionId === target.bodyId).length !== 1)) return;
  return matches[0];
}

export function validate(p: Volume, r?: VolumeResult | null) {
  if (p.equations) p = { ...p, physics: "heat", contacts: {} };
  const issues: Issue[] = [];
  const issue = engineeringIssue(p, r?.cells.length);
  if (issue) issues.push(issue);
  const cavity=p.physics==="fluid" && !p.analysis && p.fluid?.buoyancy;
  if (cavity) {
    const difference=cavity.hot-cavity.cold;
    const variation=cavity.expansion*difference;
    if (difference<=0) issues.push({mode:"Physics",message:"Natural convection requires the hot wall to be warmer than the cold wall."});
    else if (variation>0.1) issues.push({mode:"Physics",
      message:`Natural convection requires β ΔT ≤ 0.1. The current value is ${variation.toPrecision(4)}. Reduce the wall temperature difference to ${Number((0.1/cavity.expansion).toPrecision(6))} K or less, or check thermal expansion.`});
  }
  if (p.ac && (!(p.ac.frequency > 0) || !(p.ac.lossTangent >= 0) || p.physics !== "joule" || p.transient || p.feedback !== undefined))
    issues.push({mode:"Physics",message:"Use steady Joule heating, positive frequency and a nonnegative loss tangent."});
  if (p.ac) {
    const source = boundary(p,"terminal"), ground = boundary(p,"ground");
    if (typeof source !== "string" || typeof ground !== "string" || source[0] !== ground[0] || source === ground)
      issues.push({mode:"Physics",message:"Use opposite bounding planes for AC electrodes."});
  }
  if (p.ac && r && r.cells.length > 120000)
    issues.push({mode:"Mesh",message:"Coarsen to 120,000 tetrahedra or fewer for AC conduction."});
  if (p.structural?.pressure !== undefined && (!p.structural.loadedFace || p.structural.loadedFace === p.structural.clamp))
    issues.push({mode:"Physics",message:"Choose a pressure face different from the fixed face."});
  if (p.structural && !p.turbofan && r && r.cells.length > 120000)
    issues.push({mode:"Mesh",message:"Thermal expansion supports 120,000 tetrahedra. Coarsen the mesh or disable expansion."});
  if (p.structural && (!(p.structural.young>=1e-6 && p.structural.young<=1e5) ||
      !(p.structural.poisson>=-0.99 && p.structural.poisson<=0.499) || Math.abs(p.structural.expansion)>1e4))
    issues.push({mode:"Physics",message:"Check elastic properties. Use a positive modulus and a Poisson ratio from −0.99 to 0.499."});
  const original = p.hardware && referenceDimensions[p.hardware].size.map(x => x * (p.physics === "scattering" ? 1 : fittedDomain(p)?.engineeringScale ?? 1));
  if (original && p.size.some((v,i)=>v < original[i]/4 || v > 4*original[i]))
    issues.push({mode:"Geometry",message:"Keep each fitted dimension within 25–400% of the original.", item:-1});
  if (p.size.some((v) => v < 0.001 || v > (p.hardware ? 1372000 : 10000)))
    issues.push({ mode: "Geometry", message: "Check domain dimensions.", item: -1 });
  if (p.items.length && p.items[0].op !== "layer")
    issues.push({ mode: "Geometry", message: "Start with a material layer.", item: 0 });
  p.items.forEach((s, i) => {
    const dims=dimensions(s);
    if (s.center.some((v, k) => Math.abs(v) * 2 + dims[k] > p.size[k] + 1e-10))
      issues.push({ mode: "Geometry", message: s.name + " exceeds domain.", item: i });
    else if (p.physics === "scattering" && s.center.some((v, k) => Math.abs(v) * 2 + dims[k] >= p.size[k]))
      issues.push({ mode: "Geometry", message: "Leave background around " + s.name + " on all six sides.", item: i });
  });
  for (const i of materialIndices(p)) {
    const m = p.media?.find((m) => m.id === materialId(p, i));
    if (!m) continue;
    const model = m.model && Object.hasOwn(solids, m.model) ? solids[m.model] : null;
    if (
      (p.physics === "wave" || p.physics === "scattering") &&
      model &&
      (p.wavelength * 1000 < model[1] || p.wavelength * 1000 > model[2])
    )
      issues.push({ mode: "Materials", message: m.name + " needs " + model[1] + "–" + model[2] + " nm. Change the wavelength (" + p.wavelength*1000 + " nm) or material.", item: i });
    if (m.spectrum && (p.physics==="wave" || p.physics==="scattering") &&
        (p.wavelength*1000<m.spectrum.rows[0][0] || p.wavelength*1000>m.spectrum.rows.at(-1)![0]))
      issues.push({mode:"Materials",message:m.name+" has no data at "+p.wavelength*1000+" nm. Choose "+m.spectrum.rows[0][0]+"–"+m.spectrum.rows.at(-1)![0]+" nm or another material.",item:i});
    const required: Exclude<keyof Medium,"alpha"|"capacity"|"thermalSlope"|"transition">[] =
      p.physics === "fluid" || p.physics === "solid" ? [] : p.physics === "joule"
        ? p.ac ? ["k","sigma","eps"] : ["k", "sigma"]
        : p.physics === "heat"
          ? ["k"]
          : p.physics === "wave" || p.physics === "scattering"
            ? p.physics === "scattering" && p.irradiance !== undefined
              ? ["n", "k"]
              : ["n"]
            : p.physics === "static"
              ? ["eps"]
              : ["sigma"];
    if (required.some((k) => p.ac && k === "sigma" ? m.mat[k] < 0 : m.mat[k] <= 0))
      issues.push({ mode: "Materials", message: "Check " + m.name + " properties.", item: i });
  }
  if (p.physics === "scattering") {
    if (p.bg.loss !== 0)
      issues.push({ mode: "Materials", message: "Scattering needs a lossless background.", item: -1 });
  }
  if (p.physics === "wave" && p.bg.loss !== 0)
    issues.push({ mode: "Materials", message: "Ports need a lossless background.", item: -1 });
  for (const key of contacts(p)) {
    const b = boundary(p, key);
    if (typeof b !== "string" && "body" in b) {
      const layer = contactLayer(p, b);
      if (!layer || ("plane" in b && !(b.plane in namedPlanes(layer))))
        issues.push({
          mode: "Physics",
          message: "Reassign " + contactNames[key] + " in Boundaries. Check the original solid “" + b.body + "” and its face.",
        });
    } else if (r && typeof b !== "string" && b.meshId !== r.meshId)
      issues.push({ mode: "Physics", message: "Reselect " + contactNames[key] + " after remeshing." });
  }
  const domain = fittedDomain(p);
  if (domain?.studies) {
    if (!domain.studies.includes(p.physics) || contacts(p).some(key=>!Object.hasOwn(domain.faces,String(boundary(p,key)))) ||
        (contacts(p).includes("terminal") && boundary(p,"terminal") === boundary(p,"ground")))
      issues.push({mode:"Physics",message:"Choose a compatible study and assign distinct electrodes on the fitted surfaces."});
  } else if (
    contacts(p).includes("terminal") &&
    typeof boundary(p, "terminal") === "string" &&
    typeof boundary(p, "ground") === "string" &&
    (boundary(p, "terminal") === boundary(p, "ground") ||
      String(boundary(p, "terminal"))[0] !== String(boundary(p, "ground"))[0])
  )
    issues.push({ mode: "Physics", message: "Biased and grounded planes share an edge." });
  return issues;
}
export type Comparison = "diff" | "absolute" | "pointwise" | "ratio" | "aligned";
export function difference(
  current: Run, reference: Run, f: Scalar, relative = false,
  other = reference.data.fields.find(g => g.name === f.name && g.unit === f.unit),
  operation: Comparison = "diff", floorPercent = 1,
): Scalar | undefined {
  if (!other || f.unit!==other.unit || current.project.size.some((s,k)=>s!==reference.project.size[k])) return;
  const same = !!current.data.meshId && current.data.meshId === reference.data.meshId && f.values.length===other.values.length;
  const phase = f.unit==="rad";
  // A wrapped phase cannot be linearly interpolated across the branch cut.
  const cos = phase && !same ? other.values.map(Math.cos) : undefined;
  const sin = phase && !same ? other.values.map(Math.sin) : undefined;
  const ref = same ? other.values : current.data.points.map(pt=>{
    if(!cos || !sin)return interpolate(reference.data,other.values,pt);
    const re=interpolate(reference.data,cos,pt), im=interpolate(reference.data,sin,pt);
    return Math.hypot(re,im)>1e-10 ? Math.atan2(im,re) : NaN;
  });
  const values = f.values.map((v,i)=>v-ref[i]);
  if(values.some(v=>!Number.isFinite(v)))return;
  if(phase){
    let shift=0;
    if(operation==="aligned"){
      let re=0, im=0;
      for(const v of values){re+=Math.cos(v);im+=Math.sin(v);}
      if(Math.hypot(re,im)<=values.length*1e-10)return;
      shift=Math.atan2(im,re);
    }
    values.forEach((v,i)=>{values[i]=Math.atan2(Math.sin(v-shift),Math.cos(v-shift));});
    if(operation==="aligned")return {name:"Δ "+f.name+" · removed "+shift.toPrecision(4)+" rad",unit:"rad",values};
  }
  if(operation==="absolute" && !relative)return {name:"|Δ "+f.name+"|",unit:f.unit,values:values.map(Math.abs)};
  if(relative || (!phase && (operation==="ratio" || operation==="pointwise"))){
    const peak=other.values.reduce((m,v)=>Math.max(m,Math.abs(v)),0);
    if(!peak)return;
    if(relative)return {name:"Δ "+f.name+" / peak |ref|",unit:"%",values:values.map(v=>100*v/peak)};
    const floor=peak*floorPercent/100;
    if(!(floor>0 && floor<=peak))return;
    if(operation==="ratio")return {
      name:f.name+" / ref · regularized "+floorPercent+"%",unit:"1",
      // Exact division above the floor. Taper linearly through zero below it
      // so reference nodes near a sign change cannot produce a singularity.
      values:f.values.map((v,i)=>Math.abs(ref[i])>=floor ? v/ref[i] : (v/floor)*(ref[i]/floor)),
    };
    return {name:"Δ "+f.name+" / |ref| · floor "+floorPercent+"%",unit:"%",
      values:values.map((v,i)=>100*v/Math.max(floor,Math.abs(ref[i])))};
  }
  return { name:"Δ "+f.name, unit:f.unit, values };
}
export function exterior(r: VolumeResult, label: number, all = label === 0) {
  const table = new Map<number, Vec>();
  const n = r.points.length;
  r.cells.forEach((tet, i) => {
    if (!all && r.labels[i] !== label) return;
    for (let d = 0; d < 4; d++) {
      const face = tet.filter((_, k) => k !== d).sort((a, b) => a - b) as Vec;
      const key = (face[0] * n + face[1]) * n + face[2];
      if (!table.delete(key)) table.set(key, face);
    }
  });
  return [...table.values()];
}

export function rescaleGrid(p: Volume, grid: Vec) {
  const factor = Math.cbrt(p.grid.reduce((v, n, i) => (v * n) / grid[i], 1));
  if (factor !== 1)
    for (const item of p.items)
      if (item.meshSize) item.meshSize = Math.min(1e4, +(item.meshSize * factor).toPrecision(12));
  delete p.bisections;
  delete p.waveSteps;
  p.grid = grid;
}

export function meshSeries(runs: Run[], selected: Run) {
  const key = (run: Run) =>
    JSON.stringify(run.project, (k, v) => {
      if (k === "grid" && run.project.physics === "wave" && run.project.pml) return v[2];
      return k === "grid" || k === "waveSteps" || k === "ramPercent" || k === "maxMinutes" || k === "meshSize"
        ? undefined
        : v;
    });
  const target = key(selected);
  const unique = new Map<string, Run>();
  for (const run of [...runs, selected])
    if (key(run) === target && (!unique.has(run.data.meshId) || run === selected)) unique.set(run.data.meshId, run);
  return [...unique.values()].sort((a, b) => a.data.cells.length - b.data.cells.length);
}
export const peakLabel = (field: Scalar) =>
  "Peak " + (field.name.startsWith("|") ? field.name : "|" + field.name + "|") + " (" + field.unit + ")";
export function convergenceRows(runs: Run[], quantity: string) {
  let previous: number | undefined;
  return runs
    .filter(
      (run) =>
        run.data.fields.some((f) => peakLabel(f) === quantity) || run.data.metrics.some(([key]) => key === quantity),
    )
    .map((run) => {
      const f = run.data.fields.find((f) => peakLabel(f) === quantity);
      const value = f
        ? (f.cellValues ?? f.values).reduce((a, v) => Math.max(a, Math.abs(v)), 0)
        : run.data.metrics.find(([name]) => name === quantity)![1];
      const change = previous === undefined ? undefined : Math.abs(value - previous);
      const percent = previous === undefined || previous === 0 ? undefined : (100 * change!) / Math.abs(previous);
      previous = value;
      return { id: run.id, count: run.data.cells.length, value, change, percent };
    });
}

// Test both refinement steps and all three independently computed areas.
// Stability of a single quantity can hide unresolved absorption or radiation.
export function scatteringCheck(series: Run[]) {
  if (series.length < 3) return;
  const recent = series.slice(-3);
  const areas = recent.map((run) => run.data.metrics.slice(0, 4).map(([, value]) => value));
  if (areas.some((row) => row.length !== 4)) return;
  const changes = areas.slice(1).map((row, i) =>
    Math.max(
      ...row.slice(0, 3).map((v, j) => {
        const previous = areas[i][j];
        if (previous === v) return 0;
        return previous === 0 ? 100 : (100 * Math.abs(v - previous)) / Math.abs(previous);
      }),
    ),
  );
  const mismatch = areas[2][3];
  const distinct =
    recent[0].data.cells.length < recent[1].data.cells.length &&
    recent[1].data.cells.length < recent[2].data.cells.length;
  return { changes, mismatch, stable: distinct && Math.max(...changes, mismatch) <= 3 };
}
