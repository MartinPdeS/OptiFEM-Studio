import { useState } from "react";
import { ContextHelp } from "./contextHelp";
import type { Project } from "./model";
import {
  Play, Square, Waves, PanelLeftClose, PanelLeftOpen,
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
  const [compact, setCompact] = useState(() => localStorage.getItem("studio-rail") === "compact");
  const Toggle = compact ? PanelLeftOpen : PanelLeftClose;
  const toggleLabel = compact ? "Expand navigation" : "Collapse navigation";
  return (
    <div data-compact={compact} className="work-modes" role="group" aria-label="Workspace">
      {modes.map((name, i) => {
        const Icon = icons[i];
        return (
          <button
            key={name}
            aria-label={name}
            title={name}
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
            <Icon aria-hidden="true" />
            <span>{name}</span>
          </button>
        );
      })}
      {children}
      <button className="rail-toggle" title={toggleLabel} aria-label={toggleLabel} aria-expanded={!compact}
        onClick={() => {
          localStorage.setItem("studio-rail", compact ? "expanded" : "compact");
          setCompact(!compact);
        }}>
        <Toggle />
      </button>
    </div>
  );
}

export const physicsMarks = {
  scattering: [Waves, "Free-space scattering"],
  wave: [Waves, "Electromagnetics"],
  static: [Zap, "Electrostatics"],
  current: [Cable, "DC conduction"],
  heat: [Flame, "Heat transfer"],
  joule: [Heater, "Joule heating"],
  electrothermal: [RefreshCw, "Electrothermal feedback"],
  coupled: [Layers, "Multiphysics"],
  equations: [Orbit, "Custom equations"],
  flow: [Waves, "Fluid flow"],
  off: [Orbit, "No active physics"],
} as const;
export function physicsKind({
  physics: { optical, heat, electric }, flow,
  coupling,
  feedback,
  equations,
}: Project): keyof typeof physicsMarks {
  if(flow) return "flow";
  if (equations) return "equations";
  if (optical) return heat || electric !== "off" ? "coupled" : "wave";
  if (heat && electric === "current" && coupling?.joule !== false)
    return feedback === undefined ? "joule" : "electrothermal";
  if (heat) return electric === "off" ? "heat" : "coupled";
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

export function StudioFooter({
  mode, kind, status, busy, issue, detail, mesh, elements, idle, notice, noticeHelp, noticeAction, children,
}: {
  mode: Mode;
  kind: keyof typeof physicsMarks;
  status: string;
  busy: boolean;
  issue?: boolean;
  detail?: string;
  mesh?: { points: { length: number }; cells: { length: number } } | null;
  elements: "triangles" | "tetrahedra";
  idle?: string;
  notice?: string;
  noticeHelp?: React.ReactNode;
  noticeAction?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <footer className="studio-footer">
      <span className={"studio-status" + (busy ? " busy" : issue ? " issue" : "")}
        data-help={detail || (busy ? status : undefined)} aria-live="polite">
        <span>{status}</span>
      </span>
      <span className="node-count">{mesh?.points.length.toLocaleString("en-US") ?? "—"} nodes</span>
      <span className="element-count">{mesh?.cells.length.toLocaleString("en-US") ?? "—"} {elements}</span>
      <ContextHelp key={mode} idle={idle} notice={notice} noticeHelp={noticeHelp} noticeAction={noticeAction} />
      {children}
      <PhysicsMark kind={kind} label />
    </footer>
  );
}

export function SolveAction({busy, blocked, label, action, id}: {
  busy: boolean; blocked?: boolean; label: string; action: () => void; id?: string;
}) {
  const hint = busy ? "Stop the current calculation."
    : label === "Run sweep" ? (blocked ? "Choose different start and stop values." : "Solve a copy of the model for each sample.")
    : blocked ? "Resolve model errors or mesh limits before solving."
    : "Build the mesh and solve the active equations.";
  const [verb, ...detail] = (busy ? "Stop" : label).split(" ");
  return <button id={id} disabled={!busy && blocked} className={busy ? "stop" : "primary"} data-help={hint}
    aria-label={busy ? "Stop" : label} onClick={action}>
    {busy ? <Square /> : <Play />}
    <span>{verb}{detail.length > 0 && <span className="solve-detail">{" " + detail.join(" ")}</span>}</span>
  </button>;
}
