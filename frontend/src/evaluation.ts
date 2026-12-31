import { triangleArea, type Point, type Result } from "./model";
import type { Finding } from "./checks";
import type { VolumeResult, Vec } from "./solid";
import { cellAt } from "./planarIndex";
import { locate, meshFaces } from "./tetra";
import { assessSolution } from "./quality";
import limits from "../../optifem_studio/limits.json";

export type Solution = Result | VolumeResult;

// Integrate the reported cell constants (2D) or linear nodal interpolant (3D).
export function integrateField(data: Solution, values: number[], label = -1) {
  let bulk = 0,
    measure = 0,
    edge = 0,
    boundary = 0;
  const edges = new Map<number, number[]>();
  if (
    values.length !== ("volumes" in data ? data.points.length : data.cells.length) ||
    !values.every(Number.isFinite)
  )
    throw Error("Field samples do not match this mesh.");
  for (let i = 0; i < data.cells.length; i++) {
    if (label >= 0 && data.labels[i] !== label) continue;
    const nodes = data.cells[i];
    if ("volumes" in data) {
      const size = data.volumes[i];
      measure += size;
      bulk += (size * nodes.reduce((sum, n) => sum + values[n], 0)) / 4;
    } else {
      const size = triangleArea(data, i);
      measure += size;
      bulk += size * values[i];
      for (let j = 0; j < 3; j++) {
        const a = nodes[j],
          b = nodes[(j + 1) % 3];
        const key = Math.min(a, b) * data.points.length + Math.max(a, b);
        if (!edges.delete(key)) edges.set(key, [a, b, i]);
      }
    }
  }
  if (!(measure > 0)) throw Error("Choose a region with positive measure.");
  if ("volumes" in data) {
    for (const [a, b, c] of meshFaces(data, (i) => (label < 0 || data.labels[i] === label ? 1 : -1))) {
      const [x, y, z] = data.points[b].map((v, k) => v - data.points[a][k]);
      const [u, v, w] = data.points[c].map((v, k) => v - data.points[a][k]);
      const area = Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u) / 2;
      boundary += area;
      edge += (area * (values[a] + values[b] + values[c])) / 3;
    }
  } else {
    for (const [a, b, i] of edges.values()) {
      const length = Math.hypot(...data.points[b].map((v, k) => v - data.points[a][k]));
      boundary += length;
      edge += length * values[i];
    }
  }
  return { measure, bulk, mean: bulk / measure, boundary, edge };
}

export function lineReadings(
  data: Solution,
  values: number[],
  start: number[],
  end: number[],
  steps: number,
) {
  const dim = "volumes" in data ? 3 : 2;
  if (
    ![start, end].every((p) => p.length === dim && p.every(Number.isFinite)) ||
    !Number.isInteger(steps) ||
    steps < 1 ||
    steps > 4096
  )
    throw Error("Enter finite coordinates and 1–4096 intervals.");
  const delta = end.map((x, j) => x - start[j]),
    length = Math.hypot(...delta);
  let integral = 0;
  const samples = Array.from({ length: steps + 1 }, (_, i) => {
    const point = start.map((x, j) => x + (delta[j] * i) / steps);
    let value: number | undefined;
    if ("volumes" in data) {
      const hit = locate(data, point as Vec);
      if (hit) value = hit.nodes.reduce((sum, n, j) => sum + hit.weights[j] * values[n], 0);
    } else value = values[cellAt(data, point as Point)];
    if (value === undefined || !Number.isFinite(value))
      throw Error("Probe leaves the mesh at sample " + (i + 1) + ".");
    integral += value * (i === 0 || i === steps ? 0.5 : 1);
    return [(length * i) / steps, ...point, value];
  });
  return { samples, length, integral: (integral * length) / steps };
}

// Cell phasors contain Re(E xyz), Im(E xyz), then the corresponding H components.
export function compareModes(data: Result, a: number, b: number, label: number, wavelengthNm: number) {
  const left = data.phasors?.[a],
    right = data.phasors?.[b];
  if (!left || !right || left.length !== data.cells.length || right.length !== left.length)
    throw Error("Missing modal field samples.");
  let aa = 0,
    bb = 0,
    re = 0,
    im = 0,
    inside = 0,
    x = 0,
    y = 0;
  for (let i = 0; i < left.length; i++) {
    const u = left[i],
      v = right[i],
      area = triangleArea(data, i);
    let weight = 0;
    for (let k = 0; k < 3; k++) {
      weight += area * (u[k] ** 2 + u[k + 3] ** 2);
      bb += area * (v[k] ** 2 + v[k + 3] ** 2);
      re += area * (u[k] * v[k] + u[k + 3] * v[k + 3]);
      im += area * (u[k] * v[k + 3] - u[k + 3] * v[k]);
    }
    aa += weight;
    if (data.labels[i] === label) inside += weight;
    for (const n of data.cells[i]) {
      x += (weight * data.points[n][0]) / 3;
      y += (weight * data.points[n][1]) / 3;
    }
  }
  if (!(aa > 0 && bb > 0) || ![aa, bb, re, im, x, y].every(Number.isFinite))
    throw Error("Both modes need finite nonzero electric fields.");
  const metrics = new Map(data.observables);
  const indices = [a, b].map((i) => metrics.get("Mode " + (i + 1) + " Re(neff)"));
  const gap =
    indices[0] !== undefined && indices[1] !== undefined ? Math.abs(indices[0] - indices[1]) : undefined;
  return {
    overlap: Math.min(
      1,
      (re / Math.sqrt(aa) / Math.sqrt(bb)) ** 2 + (im / Math.sqrt(aa) / Math.sqrt(bb)) ** 2,
    ),
    confinement: inside / aa,
    x: x / aa,
    y: y / aa,
    indices,
    gap,
    beat: gap && wavelengthNm > 0 ? wavelengthNm / 1000 / gap : undefined,
  };
}

export function auditRun(data: Solution, issues: number | readonly Finding[] = 0, plan?: import("./model").Project["workbench"]) {
  // Quality and convergence have dedicated rows. Do not count their editor messages twice.
  const editor = typeof issues==="number" ? [] : issues.filter(w=>!w.refinement && !w.meshQuality && w.severity!=="Tip");
  const findings = typeof issues==="number" ? issues : editor.length;
  const meshWarnings = editor.filter(w=>w.mode==="Mesh" && w.severity==="Warning").length;
  const quality = "volumes" in data ? data.ratios : data.quality;
  const fields = data.fields.map((field) => ({
    name: field.name,
    unit: field.unit,
    count: field.values.length,
    valid:
      field.values.length === ("volumes" in data ? data.points.length : data.cells.length) &&
      field.values.every(Number.isFinite),
  }));
  const poor = quality.reduce((n, q) => n + Number(!Number.isFinite(q) || q < limits.poorQuality), 0);
  const validQuality = quality.length===data.cells.length && data.cells.length>0 && quality.every(q=>Number.isFinite(q) && q>0);
  const assessment = assessSolution(data, findings, plan);
  // Merge the engine limit with the corresponding Studio check. Preserve a failure from either.
  const numerical = new Map(assessment.checks.map(check=>[check.label,check]));
  for(const [name,test] of Object.entries(data.verification?.checks ?? {})){
    if(name==="unconverged" || (test.status==="pass" && !name.includes("against uniform field")))continue;
    const aliases:Record<string,string>={
      "relative residual":"Relative residual",reverseResidual:"Reverse residual",
      "boundary K":"Temperature boundary error","boundary V":"Potential boundary error",
      heatImbalance:"Heat imbalance",currentImbalance:"Current imbalance",chargeImbalance:"Charge imbalance",
      "Energy mismatch (%)":"Energy imbalance","Flux mismatch (%)":"Flow imbalance",
      reciprocity:"Port reciprocity",defect:"Coherent power defect",excess:"Excess outgoing power",
    };
    const label=aliases[name]??name;
    const prior=numerical.get(label);
    numerical.set(label,{label,value:test.value.toPrecision(3)+" / "+test.limit,pass:test.status==="pass" && prior?.pass!==false});
  }
  const checks = [
    ...(findings ? [{ label: "Editor findings", value: String(findings), pass: false }] : []),
    {
      label: "Field samples",
      value: fields.filter((f) => f.valid).length + " / " + fields.length,
      pass: !!fields.length && fields.every((f) => f.valid),
    },
    {
      label: "Elements below " + limits.poorQuality,
      value: poor + " / " + data.cells.length,
      pass: validQuality && !poor,
    },
    ...numerical.values(),
  ];
  // Keep the strict audit for exports. A mesh advisory is different from a
  // failed solver, invalid field, missing quality data or editor error.
  const failed = checks.filter(c=>!c.pass && !c.label.startsWith("Refinement ·"));
  const onlyMeshWarnings = failed.length>0 && failed.every(c=>
    c.label==="Editor findings" ? meshWarnings===findings : c.label.startsWith("Elements below ") && validQuality);
  const status = failed.length ? "Review" : assessment.status;
  const meshCheck = checks.find(c=>c.label.startsWith("Refinement ·"));
  let displayStatus = status;
  if (onlyMeshWarnings) {
    displayStatus = meshCheck?.pass ? "Converged with warnings" : "Mesh warning";
    if (meshCheck && !meshCheck.pass) {
      displayStatus = data.refinement!.history.length<3 ? "Inconclusive" : "Refine";
    }
  }
  if ((!failed.length || onlyMeshWarnings) && data.refinement && !data.refinement.passed &&
      ["Mesh limit reached","Time check exceeds budget","Axis limit reached","Resolution limit reached","Absorber resolution limit reached"].includes(data.refinement.reason)) {
    displayStatus = "Limited";
  }
  return {
    ...assessment,
    checks,
    fields,
    status,
    displayStatus,
    engine: data.engine,
    refinement: data.refinement,
    poorElements: poor,
    points: data.points.length,
    elements: data.cells.length,
  };
}
