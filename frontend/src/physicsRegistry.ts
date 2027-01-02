import { assessParameter, supportedRange, type ParameterRule } from "./parameterRules";
import catalog from "../../optifem_studio/physics.json";
export type AnalysisKind = keyof typeof catalog.models;
export type Region = { name: string; mu: number; winding: number; thermal: number; stator: boolean };
export type Analysis = { kind: AnalysisKind; options: Record<string, number>; regions?: Region[] };
export const analyses = catalog.models;
export const rotationScreeningRatio = catalog.rotationScreeningRatio;
export const impactSamples = catalog.impactSamples;
export const controls = catalog.controls as unknown as Record<
  string,
  [string, string, number, number, number, boolean?]
>;

const rules: Record<string, ParameterRule> = catalog.parameterRules;

// Input, review, archive validation and study execution share one contract.
// Missing recommendations mean the adapter only declares its supported range.
export function parameterPolicy(id: string) {
  const [label,unit,initial,min,max,integer] = controls[id];
  const rule = rules[id];
  return {...rule,label,unit,initial,min,max,integer};
}

export function parameterIssue(id: string, value: number) {
  const {label,unit,min,max,integer,recommended,caution,reason} = parameterPolicy(id);
  const issue=assessParameter(value,{min,max,integer,recommended});
  if (issue && issue!=="advisory") {
    const range = [supportedRange(min,max), unit].filter(Boolean).join(" ");
    return {severity:"Error" as const, message:label+" requires "+(integer?"a whole number in ":"a value in ")+range+". "+(reason??"")};
  }
  if (issue==="advisory" && recommended) {
    return {severity:"Warning" as const, message:label+" is outside the recommended range of "+
      recommended.join(" to ")+" "+unit+". "+caution};
  }
}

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
    const issue = parameterIssue(key,value);
    if(issue?.severity==="Error") throw Error(issue.message);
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
  if (!spec) return [];
  return spec.steps.map(step => {
    const title = step === "Shaft dynamics" && analysis?.options.prescribeSpeed ? "Fixed speed" : step;
    const [icon, method, equation] = catalog.components[title as keyof typeof catalog.components];
    return [icon, title, method, equation] as const;
  });
}

// Resolve conditional inputs and omitted defaults once for all consumers.
export function analysisInputs(analysis: Analysis) {
  return activeControls(analysis).map(id => {
    const policy = parameterPolicy(id);
    const value = analysis.options[id] ?? policy.initial;
    const choices = controlChoices[id];
    const flag = id === "rigid" || id === "radiating";
    return { id, ...policy, value, choices, flag, issue:parameterIssue(id,value) };
  });
}

// Shared SI inputs for uniform heating on a rotating solid.
export const thermalControls = [
  ["power","Heat generation","W/m³",0,1e15,"Zero power gives no thermal strain. Surfaces away from the support are insulated."],
  ["conductivity","Conductivity","W/(m·K)",1e-6,1e6,"Uniform isotropic conductivity throughout the rotating solid."],
  ["reference","Reference temperature","K",0,1e5,"The support stays at this stress-free temperature."],
  ["expansion","Expansion","µm/(m·K)",-1e4,1e4,"Linear expansion per kelvin. Zero removes thermal strain while keeping the heat solve."],
] as const;
