// Keep the stored editor mode stable for existing projects and diagnostics.
export function modeLabel(mode: string) {
  return mode === "Study" ? "Solver" : mode === "Series" ? "Sweep and inspect fields" : mode;
}
