import type { ReactNode, Ref } from "react";
import type { physicsMarks } from "./modes";
import { FolderOpen, Keyboard, Library, Moon, Plus, Save, Sun } from "lucide-react";

type BarProps = {
  home?: boolean;
  physics?: keyof typeof physicsMarks;
  dimension: "2D" | "3D" | "Guided";
  light: boolean;
  onHome: () => void;
  onTheme: () => void;
  onShortcuts?: () => void;
  onNew?: () => void;
  onExamples: () => void;
  onOpen: () => void;
  onSave: () => void;
  disableExamples?: boolean;
  disableSave?: boolean;
  localCopy?: ReactNode;
  actions?: ReactNode;
  mountActions?: Ref<HTMLDivElement>;
  children: ReactNode;
};

export function StudioBar({
  home, dimension, physics, light, onHome, onTheme, onShortcuts, onNew, onExamples, onOpen, onSave,
  disableExamples, disableSave, localCopy, actions, mountActions, children,
}: BarProps) {
  const logo = <img src={"/assets/logo-" + (light ? "light" : "dark") + ".svg"} alt="OptiFEM" />;
  const settings = (
    <>
      {onShortcuts && <button title="Keyboard shortcuts" onClick={onShortcuts}><Keyboard /></button>}
      <button title="Switch theme" aria-label="Switch theme" onClick={onTheme}>{light ? <Moon /> : <Sun />}</button>
    </>
  );
  if (home) return <header className="bar">{logo}<span className="studio-mark">Studio</span><div className="grow" />{settings}</header>;
  return (
    <header className="bar studio-bar" data-physics={physics}>
      <button className="studio-home" title="Workspace home" aria-label="Workspace home" onClick={onHome}>
        {logo}
      </button>
      <div className="project-title">
        <span className="dimension" data-dimension={dimension}>{dimension}</span>
        {children}
      </div>
      <div className="file-actions">
        <button title="Examples" aria-label="Examples" aria-haspopup="dialog" disabled={disableExamples} onClick={onExamples}>
          <Library /><span>Examples</span>
        </button>
        {onNew && <button title="New project" aria-label="New project" onClick={onNew}><Plus /><span>New</span></button>}
        <button title={dimension === "3D" ? "Open 3D project or extrude drawing" : "Open project"} aria-label="Open" onClick={onOpen}>
          <FolderOpen /><span>Open</span>
        </button>
        <button className="save-project" title={dimension === "3D" ? "Save 3D project" : "Save project"}
          aria-label="Save" disabled={disableSave} onClick={onSave}>
          <Save /><span>Save</span>
        </button>
        {localCopy}
      </div>
      <div className="bar-settings">{settings}</div>
      <div className="model-actions" ref={mountActions}>{actions}</div>
    </header>
  );
}
