import { companionVector } from "./fieldScale";
import type { Result } from "./model";
import type { VolumeResult } from "./solid";
import { layouts } from "./studyAlgorithms";
import type { Plan, StudyView } from "./studyPlan";

export type StudyData = (Result | VolumeResult) & { primaryField?: string; fieldNames?: string[] };

// Match the panels actually mounted by Dashboard, including extended grids.
export function requestedViews(plan: Plan): StudyView[] {
  if (plan.source.format === "preset") return [];
  const visible = plan.plots?.slice(0, plan.layout && plan.layout !== "Grid" ? layouts[plan.layout] : undefined);
  const views = (visible ?? []).flatMap(p =>
    p.widget === "Model" && (p.view ?? plan.view) ? [p.view ?? plan.view!] : []);
  if (!plan.layout && plan.dashboardModel !== false && plan.view) views.push(plan.view);
  return views.filter(v => v.mode !== "Geometry");
}

// Keep one shared mesh per sample. Do not retain time histories, particle
// trajectories or the full solver response in the run list.
export function projectView(data: StudyData, views: StudyView[]): StudyData {
  const primaryField = data.primaryField ?? data.fields[0]?.name;
  const fieldNames = data.fieldNames ?? data.fields.map(f => f.name);
  const names = new Set(views.filter(v => v.mode === "Field").map(v => v.field || primaryField));
  const {labels, peakBytes, currentImbalance, chargeImbalance, heatImbalance, boundaryError, scaledResidual} = data;
  const shared = {physicalChecks:data.physicalChecks, profile:data.profile, verification:data.verification, primaryField, fieldNames, labels, peakBytes, currentImbalance, chargeImbalance,
    heatImbalance, boundaryError, scaledResidual};
  if ("volumes" in data) {
    const {meshId, cells, volumes, ratios, quality, primitiveBits, sampleIds} = data;
    return {...shared, displacementNm:views.some(v=>v.display==="Deformation")?data.displacementNm:undefined, metrics:data.metrics, points:data.points, linearSolve:data.linearSolve, meshId, cells, volumes, ratios, quality, primitiveBits, sampleIds,
      fields: data.fields.filter(f => names.has(f.name))};
  }
  for (const name of [...names]) {
    const vector = companionVector(data.fields.filter(f => f.planar), name);
    if (vector) names.add(vector.name);
  }
  const {cells, observables, quality, seconds} = data;
  return {...shared, metrics:data.metrics, points:data.points, diagnostics:data.diagnostics, cells, observables, quality, seconds,
    fields: data.fields.filter(f => names.has(f.name))};
}

export function viewBytes(data: StudyData) {
  // Estimate numeric payload, excluding browser-specific storage overhead.
  let numbers = data.points.length * (data.points[0]?.length ?? 0) + data.cells.length * ((data.cells[0]?.length ?? 0) + 2);
  if ("volumes" in data) numbers += 3*(data.displacementNm?.length??0) + data.volumes.length + (data.primitiveBits?.length ?? 0) + (data.sampleIds?.length ?? 0);
  for (const field of data.fields) {
    numbers += field.values.length;
    if ("planar" in field) numbers += 2 * (field.planar?.length ?? 0);
    if ("volumes" in data && "cellValues" in field) {
      numbers += (field.cellValues?.length ?? 0) + (field.quadratic?.length ?? 0) + 3 * (field.vectors?.length ?? 0);
      if (field.imaginary) numbers += field.imaginary.values.length + (field.imaginary.cellValues?.length ?? 0);
      numbers += 3 * (field.imaginaryVectors?.length ?? 0);
    }
  }
  return 8 * numbers;
}
