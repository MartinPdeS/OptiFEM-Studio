import type { Project } from "./model";
import { fittedDomain, type Volume } from "./solid";
import { analyses, isRotating, analysisDefaults, type AnalysisKind } from "./physicsRegistry";

type Model = Project | Volume;

export function assignments(model: Model) {
  return model.items.map(
    ({ name }) =>
      model.analysis?.regions?.find((r) => r.name === name) ?? {
        name,
        mu: 1,
        winding: 0,
        thermal: 25,
        stator: false,
      },
  );
}

const families: Record<string, string> = {
  rotating: "Rotating machinery",
  machine: "Machine drives",
  structural: "Structural loads",
  dynamics: "Structural studies",
  wall_flow: "Wall coupling",
  magnetic: "Magnetics",
  acoustics: "Acoustics",
  coupled_devices: "Coupled devices",
  devices: "Devices and transport",
};

export function requiresStandardLoading(solid: NonNullable<Volume["solid"]>) {
  return solid.stop || solid.acceleration !== undefined || solid.drive ||
    solid.modalDensity !== undefined || solid.order === 2;
}

export function hasEngineeringChoice(model: Model) {
  if (model.equations || model.transient) return false;
  if (model.format === 2) return !model.flow && !model.workbench;
  if (model.topology || model.complianceLoad) return false;
  const domain = fittedDomain(model);
  if (model.physics === "fluid") return !domain && (!model.items.length || !!model.analysis);
  return model.physics === "solid" && !!model.solid &&
    (!!model.analysis || !requiresStandardLoading(model.solid)) && (!domain || !!domain.shaft || !!domain.assembly);
}

export function engineeringChoices(model: Model) {
  const planar = model.format === 2;
  const domain = planar ? undefined : fittedDomain(model);
  const flow = !planar && model.physics === "fluid";
  const label = planar ? "Analysis model" : flow ? "Flow model" : "Load model";
  const help = planar
    ? "Standard physics lets you combine fields. Choosing a device replaces the selected fields with its analysis."
    : flow
    ? "Wall coupling requires an empty fluid box with at most 12,000 tetrahedra."
    : "Choose what drives the solid mechanics solve. Standard loading uses surface traction. Active physics lists the calculations used by the selected load model.";
  const groups = new Map<string, { id: string; title: string; description: string }[]>();
  for (const [id, spec] of Object.entries(analyses)) {
    if (spec.dimension !== model.format) continue;
    if (!planar) {
      if (flow) {
        if (spec.adapter !== "wall_flow") continue;
      } else if (spec.adapter === "rotating") {
        if (domain && (!domain.shaft || (!domain.blades && spec.controls.includes("massFlow")))) continue;
      } else if (domain) {
        if (id !== domain.assembly) continue;
      } else if (spec.adapter !== "dynamics" && spec.adapter !== "structural" &&
        !("surfaceDrive" in spec && spec.surfaceDrive)) continue;
    }
    const family = families[spec.adapter] ?? "Other models";
    const choices = groups.get(family) ?? [];
    choices.push({ id, title: spec.title, description: spec.description });
    groups.set(family, choices);
  }
  const standard = planar ? "Standard physics" : flow ? "Standard flow" : "Standard loading";
  return { label, help, standard, groups };
}

// Restrict changes to the same compatible choices that the editor presents.
export function selectEngineeringModel(d: Model, value: string) {
  if (!hasEngineeringChoice(d)) throw Error("This project does not support switching analysis models.");
  if (value !== "standard" && ![...engineeringChoices(d).groups.values()].some(group => group.some(row => row.id === value)))
    throw Error("This analysis is incompatible with the current physics or geometry.");
  if (d.format===3 && (value==="standard" || analyses[value as AnalysisKind].adapter!=="rotating")) delete d.thermalLoad;
  if (value === "standard") {
    delete d.analysis;
    return;
  }
  const kind = value as AnalysisKind;
  if (d.format === 2) {
    const regions = assignments(d);
    d.analysis = analysisDefaults(kind);
    if (analyses[kind].adapter === "magnetic") d.analysis.regions = regions;
    d.physics = { optical: false, electric: "off", heat: false };
    return;
  }
  if(d.analysis && isRotating(d.analysis)) (d.driveHistory ??= {})[d.analysis.kind]=d.analysis;
  const previous = d.driveHistory?.[kind];
  d.analysis = analysisDefaults(kind, previous ? {
    kind,options:{...previous.options,...d.analysis?.options},
  } : d.analysis);
  if (kind === "piezo" && d.solid) {
    if (d.solid.face === "x_min") d.solid.face = "x_max";
    d.solid.clamp = "x_min";
  }
  if (kind === "buckling" && d.solid) d.solid.traction = -Math.abs(d.solid.traction || 1);
  if (d.physics === "fluid" && d.grid[0]*d.grid[1]*d.grid[2] > 2000) d.grid = [10,10,10];
}

export function engineeringIssue(model: Model, cells?: number) {
  const analysis = model.analysis;
  if (!analysis) return;
  const spec = analyses[analysis.kind];
  if (model.format === 2) {
    if (spec.adapter !== "magnetic") return;
    if (model.items.some(item => item.op !== "layer"))
      return {mode: "Geometry", message: "Use material layers for every magnetic region."} as const;
    if (new Set(model.items.map(item => item.name)).size !== model.items.length)
      return {mode: "Geometry", message: "Use unique layer names for winding assignments."} as const;
    if ((analysis.regions?.length ?? 0) !== model.items.length ||
        model.items.some((item, i) => item.name !== analysis.regions?.[i]?.name))
      return {mode: "Physics", message: "Refresh winding assignments after renaming or reordering geometry."} as const;
    return;
  }
  if (analysis.kind === "axialStage" && Math.abs(model.size[0] - model.size[1]) > 1e-5 * Math.abs(model.size[1]) + 1e-8)
    return {mode: "Geometry", item: -1, message: "Guide vanes require equal X and Y domain lengths. Adjust the domain in Geometry or choose inlet swirl to supply the flow directly."} as const;
  if (spec.adapter === "wall_flow") {
    if (model.items.length) return {mode: "Geometry", message: "Wall coupling requires an empty fluid box."} as const;
    if (cells !== undefined && cells > 12000)
      return {mode: "Mesh", message: "Wall coupling supports up to 12,000 tetrahedra. Choose a coarser mesh."} as const;
  }
}
