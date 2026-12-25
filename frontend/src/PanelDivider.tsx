import { ChevronRight } from "lucide-react";
import type { PointerEventHandler } from "react";

export function PanelDivider({ collapsed, toggle, resize, panel, mode }: {
  collapsed: boolean;
  toggle: () => void;
  resize: PointerEventHandler<HTMLDivElement>;
  panel: string;
  mode: string;
}) {
  const action = collapsed ? "Show panel" : "Minimize panel";
  return (
    <div className="splitter panel-divider" onPointerDown={event => {
      if (!collapsed && event.button === 0 && event.currentTarget === event.target) resize(event);
    }}>
      <button type="button" aria-expanded={!collapsed} aria-controls={panel}
        aria-label={action} aria-keyshortcuts="Shift+F"
        title={action + " · Shift+F"} onClick={toggle}
        data-help={action + " · Shift+F. Keeps the current view and selection."}>
        <ChevronRight size={17} aria-hidden="true"/>
        <span>{action} · {mode}</span>
      </button>
    </div>
  );
}
