import { WorkspaceNavigation, type NavigationItem } from "../vendor/scientific-studio/components";
import { modeLabel } from "./modeLabel";
import { ActivityTabs } from "./studies";
import { ContextHelp } from "./contextHelp";
import type { Project } from "./model";
import {
  ShieldCheck, Waves,
  Zap,
  Flame,
  Cable,
  Heater,
  RefreshCw,
  Layers,
  Orbit,
} from "lucide-react";
export const modes = ["Geometry", "Physics", "Materials", "Mesh", "Study", "Results"] as const;
export type Mode = (typeof modes)[number] | "Series";
const views = {
  Geometry: {key:"design", icon:"geometry", section:"Model"},
  Physics: {key:"physics", icon:"physics"},
  Materials: {key:"materials", icon:"materials"},
  Mesh: {key:"mesh", icon:"mesh", section:"Compute"},
  Study: {key:"study", icon:"solver"},
  Results: {key:"result", icon:"results", section:"Analyze"},
} as const;
export function Modes({
  mode,
  go,
  busy,
  solved,
  verify,
  children,
}: {
  children?: React.ReactNode;
  mode: Mode;
  go: (m: Mode) => void;
  busy?: boolean;
  solved: boolean;
  verify: () => void;
}) {
  return (
    <WorkspaceNavigation active={mode==="Series"?"":views[mode].key}
        items={modes.map((name):NavigationItem=>({
          ...views[name], label:modeLabel(name),
          disabled:busy || (name==="Results"&&!solved),
          help:{
            Geometry:"Set the domain size and draw or edit regions.",
            Physics:"Choose the equations, coupling and boundary conditions.",
            Materials:"Assign materials to regions. Define their properties in Material library.",
            Mesh:"Set element sizes and inspect the mesh before solving.",
            Study:"Configure the current model. Use Studies to vary parameters across runs.",
            Results:solved?"Inspect solved fields and measurements.":"Solve or restore a run first.",
          }[name],
        }))}
        select={key=>{
          const next=modes.find(name=>views[name].key===key);
          if(next && next!==mode) go(next);
        }}>
      {solved && <button type="button" data-studio-nav="" aria-label="Verification" title="Verification"
        disabled={busy} data-help="Review the solved run, compare meshes and export numerical evidence."
        onClick={()=>{if(mode!=="Results")go("Results");verify()}}>
        <ShieldCheck className="icon" size={17}/><span>Verification</span>
      </button>}
      {children}
    </WorkspaceNavigation>
  );
}

export const physicsMarks = {
  fluid: [Waves, "3D fluid flow"],
  solid: [Layers, "Finite strain and contact"],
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
  mode, kind, status, busy, issue, detail, idle, notice, noticeHelp, noticeAction, activity, children,
}: {
  mode: Mode;
  kind: keyof typeof physicsMarks;
  status: string;
  busy: boolean;
  issue?: boolean;
  detail?: string;
  idle?: string;
  notice?: string;
  noticeHelp?: React.ReactNode;
  noticeAction?: React.ReactNode;
  activity: React.ComponentProps<typeof ActivityTabs>;
  children?: React.ReactNode;
}) {
  return (
    <footer className="studio-footer">
      <span className={"studio-status" + (busy ? " busy" : issue ? " issue" : "")}
        data-help={detail || (busy ? status : undefined)} aria-live="polite">
        <span>{status}</span>
      </span>
      <ContextHelp key={mode} idle={idle} notice={notice} noticeHelp={noticeHelp} noticeAction={noticeAction} />
      <ActivityTabs {...activity} />
      {children}
      <PhysicsMark kind={kind} label />
    </footer>
  );
}

export { SolveAction } from "../vendor/scientific-studio/components";
