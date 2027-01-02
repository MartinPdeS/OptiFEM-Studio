import { indexAt, solids } from "../parameters";
import { opticalSample, type Spectrum } from "../spectra";
import data from "../../../optifem_studio/materials.json";
import type { Material, Project } from "../model";
import type { Volume } from "../solid";
import { assign, materialId } from "../project3";

export type Property = "n" | "k" | "sigma" | "eps";
export type Study = { fields: Property[]; nm: number; lossless?: boolean; planar?: boolean; structural?: boolean };
export type Reference = {
  name: string;
  formula: string;
  family: string;
  model?: string;
  spectrum?: Spectrum;
  tensor?: number[][];
  n?: number;
  k?: number;
  capacity?: number;
  rho?: number;
  cp?: number;
  expansion?: number;
  young?: number;
  poisson?: number;
  stiffnessFit?: {openRange: [number,number]};
  c11?: number;
  c12?: number;
  c44?: number;
  note?: string;
  temperature?: number;
  tables?: Record<string, [number,number][]>;
  uncertainty?: Record<string,number>;
  sigma?: number;
  alpha?: number;
  eps?: number;
  sources: Record<string, string>;
};
export const catalog = data.catalog as unknown as Reference[];

type OpticalData = Pick<Reference, "model" | "spectrum" | "n">;
export function opticalRange(item: OpticalData): [number, number] | undefined {
  if (item.model) return [solids[item.model][1], solids[item.model][2]];
  const rows = item.spectrum?.rows;
  if (rows) return [rows[0][0], rows.at(-1)![0]];
}

export function sample(item: OpticalData, nm: number) {
  if (item.spectrum) return opticalSample(item.spectrum, nm);
  if (item.model) return { n: indexAt(item.model, nm), loss: 0 };
  if (item.n !== undefined) return { n: item.n, loss: 0 };
}

export const propertyNames = {
  n: "Refractive index",
  k: "Thermal conductivity",
  sigma: "Electrical conductivity",
  eps: "Relative permittivity",
};
export function materialStudy(p: Project | Volume, targets: number[]): Study {
  if (p.format === 3) return {
    fields: p.physics === "scattering" || p.physics === "wave"
      ? p.physics === "scattering" && p.irradiance !== undefined ? ["n","k"] : ["n"]
      : p.physics === "joule" ? p.ac ? ["sigma","eps","k"] : ["sigma","k"] : [p.physics === "heat" ? "k" : p.physics === "static" ? "eps" : "sigma"],
    nm: p.wavelength*1000,
    lossless: targets.includes(-1),
    structural: !!p.structural,
  };
  const study: Study = { planar: true, fields: [], nm: p.study.wavelength };
  if (p.physics.optical) study.fields.push("n");
  if (p.physics.heat) study.fields.push("k");
  if (p.physics.electric === "current") study.fields.push("sigma");
  if (p.physics.electric === "static") study.fields.push("eps");
  return study;
}

export function assignmentCommands(p: Project | Volume, targets: number[], apply:(item:Reference,study:Study)=>void) {
  if (p.equations || (p.format===2 && p.flow) || !targets.length ||
      targets.some(index=>index<0 || p.items[index]?.op!=="layer")) return {};
  const study = materialStudy(p,targets);
  const target = targets.length===1 ? p.items[targets[0]].name : targets.length+" regions";
  return Object.fromEntries(catalog.filter(item=>!unavailable(item,study)).map(item=>[
    "Assign "+item.name+" → "+target, () => apply(item,study)
  ]));
}

export function unavailable(item: Reference, study: Study) {
  if (!study.fields.length) return "Enable a physics model to assign properties.";
  for (const key of study.fields) {
    if (key === "n") {
      if (item.tensor) {
        if (!study.planar) return "Optical tensors require a planar mode study.";
        continue;
      }
      const range = opticalRange(item);
      if (range && (study.nm < range[0] || study.nm > range[1])) return "Requires " + range.join("–") + " nm.";
      const optical = sample(item, study.nm);
      if (!optical) return "No optical data.";
      if (study.lossless && optical.loss) return "The background must be lossless.";
    } else if (item[key] === undefined) return propertyNames[key] + " unavailable.";
  }
  return "";
}

// Only change the selected physics. Preserve heat sources and all other region settings.
export function applyReference<T extends Partial<Material> & { thermalSlope?: number; transition?:unknown }>(
  base: T,
  item: Reference,
  study: Study,
): T {
  const reason = unavailable(item, study);
  if (reason) throw Error(reason);
  const next = structuredClone(base);
  if (study.fields.includes("n")) {
    delete next.model;
    delete next.spectrum;
    delete next.tensor;
    if (item.tensor) {
      next.tensor = structuredClone(item.tensor);
      next.loss = 0;
      next.n = Math.sqrt(item.tensor[0][0]);
    } else Object.assign(next, sample(item, study.nm));
    if (item.model) next.model = item.model;
    if (item.spectrum) next.spectrum = structuredClone(item.spectrum);
  }
  if (study.fields.includes("k")) {
    next.k = item.k;
    next.capacity = item.capacity;
    delete next.thermalSlope;
    delete next.transition;
  }
  if (study.fields.includes("sigma")) {
    next.sigma = item.sigma;
    next.alpha = item.alpha;
  }
  if (study.fields.includes("eps")) next.eps = item.eps;
  return next;
}

export function assignVolume(p: Volume, targets: number[], item: Reference, study: Study, elastic = false) {
  if (elastic && p.structural && item.young !== undefined && item.poisson !== undefined && item.expansion !== undefined) {
    Object.assign(p.structural, {young:item.young / 1e9, poisson:item.poisson, expansion:item.expansion * 1e6});
  }
  const media = p.media!;
  const suffix = study.fields
    .map((field) => ({ n: "Optics", k: "Heat", sigma: "DC", eps: "Static" })[field])
    .join(" + ");
  const label = item.name + " · " + suffix;
  for (const i of targets) {
    const previous = media.find((m) => m.id === materialId(p, i))!;
    const { model, spectrum, ...mat } = applyReference(
      { ...previous.mat, model: previous.model, spectrum: previous.spectrum },
      item,
      study,
    );
    let entry = media.find(
      (m) =>
        (m.name === label || m.name.startsWith(label + " · ")) &&
        m.model === model &&
        JSON.stringify(m.spectrum) === JSON.stringify(spectrum) &&
        Object.keys({ ...m.mat, ...mat }).every(
          (key) => m.mat[key as keyof typeof mat] === mat[key as keyof typeof mat],
        ),
    );
    if (!entry) {
      if (media.length >= 100) throw Error("Remove unused project materials before assigning more.");
      let name = label;
      for (let j = 2; media.some((m) => m.name === name); j++) name = label + " · " + j;
      entry = { id: crypto.randomUUID(), name, mat, model, spectrum };
      media.push(entry);
    }
    assign(p, i, entry.id);
  }
}
