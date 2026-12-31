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
