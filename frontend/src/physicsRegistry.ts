import catalog from "../../optifem_studio/physics.json";
export type AnalysisKind = keyof typeof catalog.models;
export type Region = { name: string; mu: number; winding: number; thermal: number; stator: boolean };
export type Analysis = { kind: AnalysisKind; options: Record<string, number>; regions?: Region[] };
export const analyses = catalog.models;
export const controls = catalog.controls as unknown as Record<
  string,
  [string, string, number, number, number, boolean?]
>;

export function validateAnalysis(a: Analysis | undefined, dimension: number) {
  if (a === undefined) return;
  if (
    !a ||
    !Object.hasOwn(analyses, a.kind) ||
    analyses[a.kind].dimension !== dimension ||
    !a.options ||
    typeof a.options !== "object" ||
    Array.isArray(a.options)
  )
    throw Error("Invalid analysis settings.");
  for (const [key, value] of Object.entries(a.options)) {
    if (!analyses[a.kind].controls.includes(key)) throw Error("Unknown analysis setting.");
    const [label, , , min, max, integer] = controls[key];
    if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value)))
      throw Error("Check " + label);
  }
  if (
    a.regions !== undefined &&
    (!Array.isArray(a.regions) ||
      a.regions.length > 24 ||
      a.regions.some(
        (r) =>
          !r ||
          typeof r.name !== "string" ||
          ![r.mu, r.winding, r.thermal].every(Number.isFinite) ||
          typeof r.stator !== "boolean",
      ))
  )
    throw Error("Invalid magnetic regions.");
}

export const controlChoices: Record<string,string[]> = catalog.controlChoices;

export function activeControls(analysis: Analysis) {
  const keys = analyses[analysis.kind].controls;
  const conditions = catalog.visibleWhen as unknown as Record<string, [string, number]>;
  return keys.filter(key => {
    if(key==="exitSpeed" && !keys.includes("vaneAngle")) return false;
    const condition = conditions[key];
    if (!condition || !keys.includes(condition[0])) return true;
    const [dependency, expected] = condition;
    return (analysis.options[dependency] ?? controls[dependency][2]) === expected;
  });
}

export function analysisDefaults(kind: AnalysisKind, previous?: Analysis): Analysis {
  const options = Object.fromEntries(analyses[kind].controls.map(key =>
    [key, previous?.options[key] ?? controls[key][2]]));
  return {kind, options};
}

export function isRotating(analysis?: Analysis) {
  return analysis && analyses[analysis.kind].adapter === "rotating";
}

export function gasOptions(analysis?: Analysis) {
  return analysis && isRotating(analysis) && analyses[analysis.kind].controls.includes("massFlow")
    ? analysis.options : undefined;
}

export function machineModel(analysis?: Analysis) {
  return analysis && analyses[analysis.kind].adapter === "machine" ? analysis : undefined;
}

export function analysisSteps(analysis?: Analysis) {
  const spec = analysis && analyses[analysis.kind];
  if (!spec || !("steps" in spec)) return [];
  return spec.steps.map(step => {
    const title = step === "Shaft dynamics" && analysis?.options.prescribeSpeed ? "Fixed speed" : step;
    const [icon, method, equation] = catalog.components[title as keyof typeof catalog.components];
    return [icon, title, method, equation] as const;
  });
}

// Resolve conditional inputs and omitted defaults once for all consumers.
export function analysisInputs(analysis: Analysis) {
  return activeControls(analysis).map(id => {
    const [label, unit, initial, min, max, integer] = controls[id];
    const value = analysis.options[id] ?? initial;
    const choices = controlChoices[id];
    const flag = id === "rigid" || id === "radiating";
    return { id, label, unit, value, min, max, integer, choices, flag };
  });
}

// Shared SI inputs for uniform heating on a rotating solid.
export const thermalControls = [
  ["power","Heat generation","W/m³",0,1e15,"Zero power gives no thermal strain. Surfaces away from the support are insulated."],
  ["conductivity","Conductivity","W/(m·K)",1e-6,1e6,"Uniform isotropic conductivity throughout the rotating solid."],
  ["reference","Reference temperature","K",0,1e5,"The support stays at this stress-free temperature."],
  ["expansion","Expansion","µm/(m·K)",-1e4,1e4,"Linear expansion per kelvin. Zero removes thermal strain while keeping the heat solve."],
] as const;
