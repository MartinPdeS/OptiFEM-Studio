import { WorkspaceDisplay } from "../vendor/scientific-studio/views";
import { precisions, setPrecision, usePrecision } from "./displayPrecision";
import { About } from "./About";
import { useId, useSyncExternalStore, type ReactNode, type Ref } from "react";
import type { physicsMarks } from "./modes";
import { StudioLogo, ThemeButton } from "../vendor/scientific-studio/components";
import { Ellipsis, FolderOpen, Keyboard, Plus, Save, Search } from "lucide-react";

const desktop = matchMedia("(min-width: 901px)");
function subscribeDesktop(notify: () => void) {
  desktop.addEventListener("change", notify);
  return () => desktop.removeEventListener("change", notify);
}

export function useDesktop() {
  return useSyncExternalStore(subscribeDesktop, () => desktop.matches);
}

type BarProps = {
  home?: boolean;
  requested?: string;
  actual?: string;
  physics?: keyof typeof physicsMarks;
  dimension: "2D" | "3D" | "Guided";
  light: boolean;
  onHome: () => void;
  onCommands?: () => void;
  onShortcuts?: () => void;
  onNew?: () => void;
  onOpen: () => void;
  onSave: () => void;
  disableNew?: boolean;
  disableSave?: boolean;
  localCopy?: ReactNode;
  actions?: ReactNode;
  mountActions?: Ref<HTMLDivElement>;
  children: ReactNode;
};

export function StudioHome({light, onHome, label = "Workspace home"}: {
  light: boolean;
  onHome: () => void;
  label?: string;
}) {
  return (
      <button className="studio-home" title={label} aria-label={label} onClick={onHome}>
        <StudioLogo name="OptiFEM" assets="/assets/" icon="favicon.svg" light={light} />
      </button>
  );
}

export function StudioBar({
  home, requested, actual, dimension, physics, light, onHome, onCommands, onShortcuts, onNew, onOpen, onSave,
  disableNew, disableSave, localCopy, actions, mountActions, children,
}: BarProps) {
  const menu = useId();
  const digits=usePrecision();
  const logo = <img src={"/assets/logo-" + (light ? "light" : "dark") + ".svg"} alt="OptiFEM" />;
  const settings = (
    <>
      {onShortcuts && <button title="Keyboard shortcuts" onClick={onShortcuts}><Keyboard />{!home && "Keyboard shortcuts"}</button>}
      <About requested={requested} actual={actual} />
      <ThemeButton />
    </>
  );
  if (home) return <header className="bar">{logo}<span className="studio-mark">Studio</span><div className="grow" />{settings}</header>;
  return (
    <header className="bar studio-bar" data-physics={physics}>
      <StudioHome light={light} onHome={onHome} />
      <div className="project-title">
        <span className="dimension" data-dimension={dimension}>{dimension}</span>
        {children}
      </div>
      <div className="file-actions">
        {onNew && (
          <button data-studio-file="" className="new" disabled={disableNew} title="New project" aria-label="New project" onClick={onNew}>
            <Plus className="icon" size={16} /><span>New</span>
          </button>
        )}
        <button data-studio-file="" className="open" aria-label="Open" onClick={onOpen}
          title={dimension === "3D" ? "Open 3D project or extrude drawing" : "Open project"}>
          <FolderOpen className="icon" size={16} /><span>Open</span>
        </button>
        <button data-studio-file="" className="save-project" title={dimension === "3D" ? "Save 3D project" : "Save project"}
          aria-label="Save" disabled={disableSave} onClick={onSave}>
          <Save className="icon" size={16} /><span>Save</span>
        </button>
        {localCopy}
        {onCommands && <button aria-label="Search model commands" title="Search commands (⌘ / Ctrl + K)" aria-keyshortcuts="Control+k Meta+k" onClick={onCommands}><Search /></button>}
      </div>
      <div className="bar-settings">
        <button popoverTarget={menu} title="Studio settings" aria-label="Studio settings"
          onClick={event=>{
            const rect=event.currentTarget.getBoundingClientRect();
            const style=document.getElementById(menu)!.style;
            style.top=rect.bottom+6+"px";
            style.right=Math.max(8,innerWidth-rect.right)+"px";
          }}><Ellipsis /></button>
        <div id={menu} className="studio-preferences" popover="auto"
          onClick={event=>{if ((event.target as Element).closest("button")) event.currentTarget.hidePopover()}}>
          {settings}
          {dimension !== "Guided" && <WorkspaceDisplay/>}
          <label title="Significant digits for field extrema, probe history and color limits">
            Field precision
            <select value={digits} onChange={event=>setPrecision(Number(event.target.value))}>
              {precisions.map(n=><option key={n} value={n}>{n} digits</option>)}
            </select>
          </label>
        </div>
      </div>
      <div className="model-actions" ref={mountActions}>{actions}</div>
    </header>
  );
}
