import { WorkspaceNavigation, type NavigationItem } from "../vendor/scientific-studio/components";
import { modeLabel, workspaces } from "./modeLabel";
import "./workspaces.css";
import { ActivityTabs } from "./studies";
import { ContextHelp } from "./contextHelp";
import type { Project } from "./model";
import {
  ShieldCheck, Waves, Network,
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
// Keep the editor keys stable for saved projects, diagnostics and deep links.
const views = {
  Geometry: {key:"design", icon:"geometry"},
  Materials: {key:"materials", icon:"materials"},
  Physics: {key:"physics", icon:"physics"},
  Study: {key:"study", icon:"solver"},
  Mesh: {key:"mesh", icon:"mesh"},
  Results: {key:"result", icon:"results"},
} as const;
const destinations=workspaces.flatMap(({title,editors})=>
  editors.map((mode,index)=>({mode,label:index===0?title:modeLabel(mode)})));
export function Modes({
  tree, toggleTree,
  mode,
  go,
  busy,
  solved,
  verify, verifying,
  reveal,
  children,
}: {
  tree?:boolean; toggleTree?:()=>void;
  children?: React.ReactNode;
  mode: Mode;
  go: (m: Mode) => void;
  busy?: boolean;
  solved: boolean;
  verify?: () => void;
  verifying?: boolean;
  reveal?: (destination: Mode) => void;
}) {
  return (
    <WorkspaceNavigation active={verifying || mode==="Series"?"":views[mode].key}
        items={destinations.map(({mode:name,label}):NavigationItem=>({
          ...views[name], label,
          disabled:busy || (name==="Results"&&!solved),
          help:{
            Geometry:"Build geometry. Set the domain size and draw or edit regions.",
            Physics:"Choose the equations, coupling and boundary conditions.",
            Materials:"Assign materials to regions. Define their properties in Material library.",
            Mesh:"Set element sizes and inspect the mesh before solving.",
            Study:"Configure the current model. Use Studies to vary parameters across runs.",
            Results:solved?"Inspect solved fields and measurements.":"Solve or restore a run first.",
          }[name],
        }))}
        select={key=>{
          const next=modes.find(name=>views[name].key===key);
          if (!next) return;
          reveal?.(next);
          if (next !== mode) go(next);
        }}>
      {toggleTree && <button type="button" data-studio-nav="" aria-label="Model tree" aria-pressed={tree}
        data-help="Search the model, save study setups and reuse plot groups." onClick={toggleTree}>
        <Network className="icon" size={17}/><span>Model tree</span>
      </button>}
      {solved && verify && <button type="button" data-studio-nav="" data-view="verification" aria-label="Verification" aria-pressed={!!verifying} title="Verification"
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
  solid: [Layers, "Solid mechanics"],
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
  magnetic: [Orbit, "Magnetostatics"],
  induction: [Orbit, "Electromagnetic induction"],
  electrode: [Zap, "Electrochemistry"],
  junction: [Zap, "Semiconductors"],
  sheath: [Zap, "Plasma"],
  fracture: [Layers,"Fracture mechanics"],
  acoustic: [Waves, "Acoustics"],
  off: [Orbit, "No active physics"],
} as const;
export function physicsKind({
  physics: { optical, heat, electric }, flow,
  coupling, analysis,
  feedback,
  equations,
}: Project): keyof typeof physicsMarks {
  if(analysis) {
    switch(analysis.kind){
      case "induction": case "magnetic": case "electrode": case "junction": case "sheath": case "fracture": return analysis.kind;
      case "ultrasound": case "acoustic": case "resonance": return "acoustic";
      case "carrier": return "junction";
      case "nozzle": case "sloshing": case "darcy": return "flow";
      case "radiation": return "heat";
      case "peltier": return "electrothermal";
      default: return "coupled";
    }
  }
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
  mode, kind, elements, seconds, status, busy, issue, detail, idle, notice, noticeHelp, noticeAction, activity, children,
}: {
  mode: Mode;
  kind: keyof typeof physicsMarks;
  elements?:number;
  seconds?:number;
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
      {!busy && !!elements && <span className="solve-stats">{elements.toLocaleString()} elements
        {seconds!==undefined && seconds>0 && " · "+Number(seconds.toPrecision(3))+" s"}</span>}
      <ContextHelp key={mode} idle={idle} notice={notice} noticeHelp={noticeHelp} noticeAction={noticeAction} />
      <ActivityTabs {...activity} />
      {children}
      <PhysicsMark kind={kind} label />
    </footer>
  );
}

export { SolveAction } from "../vendor/scientific-studio/components";
