import { useSyncExternalStore, type ReactNode, type Ref } from "react";
import type { physicsMarks } from "./modes";
import { FileActions, ThemeButton } from "../vendor/scientific-studio/components";
import { Keyboard } from "lucide-react";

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
  physics?: keyof typeof physicsMarks;
  dimension: "2D" | "3D" | "Guided";
  light: boolean;
  onHome: () => void;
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

export function StudioHome({light, onHome, label = "Workspace home"}: {
  light: boolean;
  onHome: () => void;
  label?: string;
}) {
  return (
      <button className="studio-home" title={label} aria-label={label} onClick={onHome}>
        <picture>
          <source media="(min-width: 1151px)" srcSet={"/assets/logo-" + (light ? "light" : "dark") + ".svg"} />
          <img src="/assets/favicon.svg" alt="OptiFEM" />
        </picture>
        <small>Studio</small>
      </button>
  );
}

export function StudioBar({
  home, dimension, physics, light, onHome, onShortcuts, onNew, onExamples, onOpen, onSave,
  disableExamples, disableSave, localCopy, actions, mountActions, children,
}: BarProps) {
  const logo = <img src={"/assets/logo-" + (light ? "light" : "dark") + ".svg"} alt="OptiFEM" />;
  const settings = (
    <>
      {onShortcuts && <button title="Keyboard shortcuts" onClick={onShortcuts}><Keyboard /></button>}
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
        <FileActions onExamples={onExamples} onNew={onNew} onOpen={onOpen} onSave={onSave}
          disableExamples={disableExamples} disableSave={disableSave} volume={dimension==="3D"} />
        {localCopy}
      </div>
      <div className="bar-settings">{settings}</div>
      <div className="model-actions" ref={mountActions}>{actions}</div>
    </header>
  );
}
