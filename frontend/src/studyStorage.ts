import { resultKeys } from "../../optifem_studio/study_preview.json";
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

// A saved mesh alone cannot restore a deformation or vector plot. Cache
// reuse, playback and rendering must agree about which samples are usable.
export function resolveStudyView(data: StudyData | undefined, view: StudyView, preferStored = false) {
  const requested = view.field || (preferStored && data?.fields[0]?.name) || data?.primaryField;
  const fieldIndex = requested ? data?.fields.findIndex(field => field.name === requested) ?? -1 : 0;
  const field = view.mode === "Field" ? data?.fields[fieldIndex] : undefined;
  let ready = view.mode === "Geometry" || (view.mode === "Mesh" ? !!data : !!field);
  if (field && data && "volumes" in data) {
    if (view.display === "Deformation") ready = !!data.displacementNm?.length;
    if (view.display === "Streamlines") ready = "vectors" in field && !!field.vectors?.length;
  }
  return { requested, fieldIndex, field, ready };
}

// Keep one shared mesh per sample. Profile and verification are supplied by
// the browser after the wire preview is decoded. Never copy a full timeline.
const previewKeys = new Set([...resultKeys, "fields", "profile", "verification"]);

export function projectView(data: StudyData, views: StudyView[]): StudyData {
  const preview = { ...data };
  for (const key of Object.keys(preview)) {
    if (!previewKeys.has(key)) Reflect.deleteProperty(preview, key);
  }
  preview.primaryField = data.primaryField ?? data.fields[0]?.name;
  preview.fieldNames = data.fieldNames ?? data.fields.map(field => field.name);
  const names = new Set<string>();
  for (const view of views) {
    if (view.mode !== "Field") continue;
    const name = view.field || preview.primaryField;
    if (name) names.add(name);
  }
  if ("volumes" in preview) {
    if (!views.some(view => view.display === "Deformation")) delete preview.displacementNm;
    preview.fields = preview.fields.filter(field => names.has(field.name));
  } else {
    const vectors = preview.fields.filter(field => field.planar);
    for (const name of [...names]) {
      const vector = companionVector(vectors, name);
      if (vector) names.add(vector.name);
    }
    preview.fields = preview.fields.filter(field => names.has(field.name));
  }
  return preview;
}

export function viewBytes(data: StudyData) {
  // Estimate numeric payload, excluding browser-specific storage overhead.
  let numbers = data.points.length * (data.points[0]?.length ?? 0) + data.cells.length * ((data.cells[0]?.length ?? 0) + 2);
  numbers += data.temperatureDefects?.length ?? 0;
  if ("volumes" in data) numbers += (data.couplingDefects?.length ?? 0) + 3*(data.displacementNm?.length??0) + data.volumes.length + (data.primitiveBits?.length ?? 0) + (data.sampleIds?.length ?? 0);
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
