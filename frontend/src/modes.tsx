import type { Project } from "./model";
import {
  Waves,
  Zap,
  Flame,
  Cable,
  Heater,
  RefreshCw,
  Layers,
  Box,
  Activity,
  Orbit,
  Triangle,
  SlidersHorizontal,
  ChartSpline,
} from "lucide-react";
export const modes = ["Geometry", "Physics", "Materials", "Mesh", "Study", "Results"] as const;
export type Mode = (typeof modes)[number];
const icons = [Box, Activity, Layers, Triangle, SlidersHorizontal, ChartSpline];
export function Modes({
  mode,
  go,
  busy,
  solved,
  children,
}: {
  children?: React.ReactNode;
  mode: Mode;
  go: (m: Mode) => void;
  busy?: boolean;
  solved: boolean;
}) {
  return (
    <div className="work-modes" role="group" aria-label="Workspace">
      {modes.map((name, i) => {
        const Icon = icons[i];
        return (
          <button
            key={name}
            data-view={name === "Geometry" ? "design" : name === "Results" ? "result" : name.toLowerCase()}
            disabled={busy || (name === "Results" && !solved)}
            data-help={
              {
                Geometry: "Set the domain size and draw or edit regions.",
                Physics: "Choose the equations, coupling and boundary conditions.",
                Materials: "Assign materials to regions. Define their properties in Material library.",
                Mesh: "Set element sizes and inspect the mesh before solving.",
                Study: "Configure a solve or vary parameters across multiple runs.",
                Results: solved ? "Inspect solved fields and measurements." : "Solve or restore a run first.",
              }[name]
            }
            aria-pressed={mode === name}
            onClick={(e) => {
              if (mode !== name) go(name);
              e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
            }}
          >
            <Icon />
            {name}
          </button>
        );
      })}
      {children}
    </div>
  );
}

const physicsMarks = {
  scattering: [Waves, "Free-space scattering"],
  wave: [Waves, "Electromagnetics"],
  static: [Zap, "Electrostatics"],
  current: [Cable, "DC conduction"],
  heat: [Flame, "Heat transfer"],
  joule: [Heater, "Joule heating"],
  electrothermal: [RefreshCw, "Electrothermal feedback"],
  coupled: [Layers, "Multiphysics"],
  equations: [Orbit, "Custom equations"],
  off: [Orbit, "No active physics"],
} as const;
export function physicsKind({
  physics: { optical, heat, electric },
  coupling,
  equations,
}: Project): keyof typeof physicsMarks {
  if (equations) return "equations";
  if (optical) return heat || electric !== "off" ? "coupled" : "wave";
  if (heat)
    return electric === "current" && coupling?.joule !== false ? "joule" : electric !== "off" ? "coupled" : "heat";
  return electric;
}
export function PhysicsMark({ kind, label = false }: { kind: keyof typeof physicsMarks; label?: boolean }) {
  const [Icon, name] = physicsMarks[kind];
  return (
    <span className="physics-mark" title={name} aria-label={name}>
      <Icon aria-hidden="true" />
      {label && name}
    </span>
  );
}
