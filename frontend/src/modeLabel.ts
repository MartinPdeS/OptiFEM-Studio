// Keep the stored editor mode stable for existing projects and diagnostics.
export function modeLabel(mode: string) {
  return mode === "Study" ? "Solver" : mode === "Series" ? "Sweep and inspect fields" : mode;
}

// The first editor opens from the numbered workspace button. Secondary editors
// also have direct shortcuts for users switching frequently between stages.
export const workspaces = [
  { title:"Build", editors:["Geometry","Materials"] },
  { title:"Physics", editors:["Physics"] },
  { title:"Study", editors:["Study","Mesh"] },
  { title:"Results", editors:["Results"] },
] as const;
