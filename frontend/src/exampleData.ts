import { physicsKey } from "./physicsPlots";
import type { Project } from "./model";
import type { Volume } from "./solid";
import type { Palette } from "./fieldScale";
import type { Plan } from "./studyPlan";
export type ExamplePlot = {
  field?: string;
  display: "Map" | "Streamlines" | "Slice" | "Surface" | "Clip" | "Isosurface" | "Deformation" | "Wavefield" | "Profile";
  line_width?: number;
  axis?: number;
  position?: number;
  camera?: string;
  direction?: [number, number, number];
  up?: "x" | "y" | "z";
  zoom?: number;
  deformation_scale?: number;
  opacity?: number;
  mesh?: boolean;
  mesh_opacity?: number;
  cross?: boolean;
  density?: 4 | 6 | 9;
  paths?: boolean;
  flow?: boolean;
  level?: number;
  palette?: Palette | "Auto";
  range?: [number, number];
};
export type CatalogStudy = { id: string; hint: string; order: number; plan: Omit<Plan, "source">; image?: string };
import generated from "./generated-examples.json";
export type Example = {
  name: string;
  category: string;
  description: string;
  kind: string;
  catalog_order: number;
  new: boolean;
  model: unknown;
  visualization: { default: string; plots: Record<string, ExamplePlot> };
  studies: CatalogStudy[];
  images: Record<string, string>;
  validation: {metrics?:{name:string;expected:number;tolerance:number}[]};
  verified?: boolean;
  failure?: string;
  image: string;
  thumbnail_caption: string;
  refinement?: {quantity: string; levels: {grid: number[]; cells: number; value: number}[]};
  mesh_reference?: {resolution:number;triangles:number;drag:number;lift:number}[];
  motion?: "redistribution" | "wavefield" | "deformation" | "timeline" | "streamlines" | "orbit" | "surface" | "directions" | null;
};
export const exampleData = Object.values(generated) as unknown as Example[];
exampleData.sort((a, b) => a.catalog_order - b.catalog_order);
export function loadExample(name: string, kind: string): unknown {
  const entry = exampleData.find((item) => item.name === name && item.kind === kind);
  if (!entry) throw Error("Unknown example: " + name);
  const model = structuredClone(entry.model) as {ramPercent?:number};
  if (kind!=="guided") applyPreviewResources(model);
  return model;
}

export function applyPreviewResources(model:{ramPercent?:number}) {
  if (typeof location==="undefined") return;
  const params = new URLSearchParams(location.search);
  const share = Number(params.get("previewRam"));
  if (params.has("galleryCapture") && Number.isInteger(share) && share>=5 && share<=80)
    model.ramPercent ??= share;
}

export function defaultPlot(model: Project | Volume) {
  const entry = exampleData.find(item => item.name === model.name);
  const original = entry?.model as Project | Volume | undefined;
  if (!entry || original?.format !== model.format || physicsKey(original) !== physicsKey(model)) return;
  return entry.visualization.plots[entry.visualization.default];
}

export function attachedStudies(model: Plan["source"]): Plan[] {
  return (
    exampleData
      .find((item) => item.name === model.name)
      ?.studies.map(({ plan }) => structuredClone({ ...plan, source: model })) ?? []
  );
}
