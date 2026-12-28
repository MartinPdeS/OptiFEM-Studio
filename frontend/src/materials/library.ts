import { indexAt, solids } from "../parameters";
import { opticalSample, type Spectrum } from "../spectra";
import { metals } from "./metals";
import type { Material, Project } from "../model";
import type { Volume } from "../solid";
import { assign, materialId } from "../project3";

export type Property = "n" | "k" | "sigma" | "eps";
export type Study = { fields: Property[]; nm: number; lossless?: boolean };
export type Reference = {
  name: string;
  formula: string;
  family: string;
  model?: string;
  spectrum?: Spectrum;
  n?: number;
  k?: number;
  capacity?: number;
  sigma?: number;
  alpha?: number;
  eps?: number;
  sources: Record<string, string>;
};
const permittivity = "https://en.wikipedia.org/wiki/Relative_permittivity";
const electrical = "https://en.wikipedia.org/wiki/Electrical_resistivity_and_conductivity";
const tables = "https://matmake.com/properties/";
const optics = "https://refractiveindex.info/?shelf=main&book=";

// Bulk values near room temperature. Empty cells mean no data, never zero.
// Symbol, name, W/(m K), kg/m³, J/(kg K), MS/m, resistivity slope in 10⁻³/K.
const conductors: [string, string, number, number, number, number?, number?][] = [
  ["Al", "Aluminium", 237, 2700, 897, 35.5, 3.9],
  ["Cr", "Chromium", 93.7, 7150, 449],
  ["Co", "Cobalt", 100, 8900, 421, 16, 7],
  ["Cu", "Copper", 401, 8960, 385, 59.6, 4.04],
  ["Au", "Gold", 317, 19320, 129, 41.1, 3.4],
  ["Fe", "Iron", 80.2, 7874, 449, 10.3, 5],
  ["Pb", "Lead", 35.3, 11350, 130, 4.55, 3.9],
  ["Mo", "Molybdenum", 138, 10220, 251],
  ["Ni", "Nickel", 90.7, 8900, 444, 14.3, 6],
  ["Pd", "Palladium", 71.8, 12020, 244],
  ["Pt", "Platinum", 71.6, 21450, 133, 9.43, 3.92],
  ["Ag", "Silver", 429, 10490, 235, 63, 3.8],
  ["Sn", "Tin", 66.6, 7290, 227, 9.17, 4.5],
  ["Ti", "Titanium", 21.9, 4506, 524, 2.38, 3.8],
  ["W", "Tungsten", 174, 19300, 132, 17.9, 4.5],
  ["Zn", "Zinc", 116, 7140, 388, 16.9, 3.7],
];
const semiconductors: [string, string, number, number, number, number, string?][] = [
  ["Si", "Silicon", 130, 2329, 700, 11.7, "silicon"],
  ["GaAs", "Gallium arsenide", 55, 5320, 330, 12.9, "GaAs"],
  ["InP", "Indium phosphide", 68, 4810, 310, 12.5, "InP"],
  ["Ge", "Germanium", 58, 5323.4, 310, 16.2, "Ge"],
  ["GaN", "Gallium nitride · wurtzite", 130, 6150, 490, 8.9],
];
const insulators: [string, string, number][] = [
  ["PTFE", "Teflon", 2.1],
  ["PE", "Polyethylene", 2.25],
  ["PI", "Polyimide", 3.4],
  ["PP", "Polypropylene", 2.28],
  ["PS", "Polystyrene", 2.55],
  ["Pyrex", "Borosilicate glass", 4.7],
];
export const catalog: Reference[] = [
  { name: "Vacuum", formula: "", family: "Ideal media", n: 1, eps: 1, sources: {} },
  {
    name: "Air",
    formula: "",
    family: "Fluids",
    n: 1,
    eps: 1.00059,
    k: 0.0263,
    capacity: 1.1614 * 1007,
    sources: {
      Permittivity: permittivity,
      "Thermal · 300 K": "https://ntaconf.org/publicdataweb/Thermodynamics/ThermodynamicTables2020.pdf#page=104",
    },
  },
  {
    name: "Fused silica",
    formula: "SiO2",
    family: "Dielectrics",
    model: "silica",
    eps: 3.9,
    k: 1.38,
    capacity: 2203 * 703,
    sources: { Thermal: "https://www.crystran.com/optical-materials/fused-silica-sio2/", Permittivity: permittivity },
  },
  {
    name: "Silicon nitride",
    formula: "Si3N4",
    family: "Dielectrics",
    model: "nitride",
    eps: 7.5,
    sources: { Permittivity: permittivity },
  },
  ...insulators.map(([formula, name, eps]) => ({
    name,
    formula,
    eps,
    family: "Dielectrics",
    sources: { Permittivity: permittivity },
  })),
  ...semiconductors.map(([formula, name, k, rho, cp, eps, model]) => {
    const url = "https://www.ioffe.ru/SVA/NSM/Semicond/" + formula + "/";
    return {
      name,
      formula,
      k,
      capacity: rho * cp,
      eps,
      model,
      family: "Semiconductors",
      sources: { "Ioffe · basic": url + "basic.html", Thermal: url + "thermal.html" },
    };
  }),
  ...conductors.map(([formula, name, k, rho, cp, sigma, alpha]) => {
    const sources: Record<string, string> = {
      Thermal: tables + "thermal-conductivity-of-metals.html",
      Density: tables + "density-of-metals.html",
      "Heat capacity": tables + "specific-heat-capacity-of-metals.html",
    };
    if (sigma) sources.Electrical = electrical;
    const spectrum = metals[formula] ? { source: formula + " · Johnson & Christy", rows: metals[formula] } : undefined;
    return {
      name,
      formula,
      k,
      capacity: rho * cp,
      sigma: sigma && sigma * 1e6,
      alpha: alpha && alpha / 1000,
      spectrum,
      family: "Metals",
      sources,
    };
  }),
  {
    name: "Water · 20 °C",
    formula: "H2O",
    family: "Fluids",
    model: "H2O",
    k: 0.598,
    capacity: 998.2 * 4182,
    sources: {
      "Thermal · Appendix G": "https://www.academia.edu/181544596/BASIC_APPLIED_AND_THERMAL_ENGINEERING_TEXTBOOK",
    },
  },
  ...["Al2O3", "BaF2", "CaF2", "LiF", "MgF2", "NaCl", "ZnSe"].map((model) => ({
    name: solids[model][0],
    formula: model,
    model,
    family: "Optical crystals",
    sources: {},
  })),
];
for (const item of catalog) {
  if (item.model) item.sources.Optics = optics + solids[item.model][5];
  if (item.spectrum) item.sources["Johnson & Christy"] = optics + item.formula + "&page=Johnson";
}

export function opticalRange(item: Reference): [number, number] | undefined {
  if (item.model) return [solids[item.model][1], solids[item.model][2]];
  const rows = item.spectrum?.rows;
  if (rows) return [rows[0][0], rows.at(-1)![0]];
}

export function sample(item: Reference, nm: number) {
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
  };
  const study: Study = { fields: [], nm: p.study.wavelength };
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
    Object.assign(next, sample(item, study.nm));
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

export function assignVolume(p: Volume, targets: number[], item: Reference, study: Study) {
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
