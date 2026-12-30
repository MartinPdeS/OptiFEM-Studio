import { useId, useRef, type ReactNode } from "react";
import { PanelsTopLeft, X } from "lucide-react";
import { createPortal } from "react-dom";

export type ViewLayer = {
  label: string;
  visible: boolean;
  toggle: (show: boolean) => void;
  opacity?: number;
  fade?: (opacity: number) => void;
};

export function ViewMenu({
  added,
  change,
  layers,
  children,
}: {
  added: boolean;
  change: (active: boolean) => void;
  layers: ViewLayer[];
  children?: ReactNode;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  return (
    <>
      <button
        type="button"
        aria-label="Views and layers"
        title="Views and layers"
        popoverTarget={id}
        aria-pressed={added}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const style = panel.current!.style;
          style.left = Math.max(8, Math.min(innerWidth - 262, rect.left - 90)) + "px";
          style.top = Math.max(8, Math.min(innerHeight - 320, rect.bottom + 10)) + "px";
        }}
      >
        <PanelsTopLeft />
      </button>
      {createPortal(
        <div
          ref={panel}
          id={id}
          popover="auto"
          role="group"
          aria-label="Views and layers"
          style={{
            position: "fixed",
            margin: 0,
            right: "auto",
            bottom: "auto",
            boxSizing: "border-box",
            width: "min(254px,96vw)",
            maxHeight: "min(304px,95dvh)",
            overflow: "auto",
            padding: 14,
            background: "var(--panel,#202832)",
            color: "var(--ink,#eee)",
            border: "1px solid var(--line,#506070)",
            borderRadius: 12,
            boxShadow: "0 10px 32px #0003",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <b>Views</b>
            <button type="button" aria-label="Close views and layers" onClick={() => panel.current?.hidePopover()}>
              <X size={15} />
            </button>
          </div>
          <button type="button" style={{ width: "100%" }} onClick={() => change(!added)}>
            {added ? "Remove second view" : "Add 3D view"}
          </button>
          {added && children}
          <div style={{ borderTop: "1px solid var(--line)", margin: "12px 0 6px", paddingTop: 10 }}>
            <b>Layers</b>
          </div>
          {layers.map((layer) => (
            <div key={layer.label} style={{ display: "flex", alignItems: "center", minHeight: 30, gap: 8 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6, flex: 1, fontSize: 13 }}>
                <input type="checkbox" checked={layer.visible} onChange={(e) => layer.toggle(e.target.checked)} />
                {layer.label}
              </label>
              {layer.visible && layer.fade && (
                <input
                  type="range"
                  min=".05"
                  max="1"
                  step=".01"
                  style={{ width: 80 }}
                  aria-label={layer.label + " opacity"}
                  value={layer.opacity ?? 1}
                  onChange={(e) => layer.fade!(e.target.valueAsNumber)}
                />
              )}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}

// A sibling between two flex items keeps the primary canvas mounted throughout a split.
export function ViewDivider({ percent, change }: { percent: number; change: (value: number) => void }) {
  const clamp = (n: number) => change(Math.max(25, Math.min(75, Math.round(n))));
  return (
    <span
      tabIndex={0}
      role="separator"
      aria-label="Resize views"
      aria-valuenow={percent}
      aria-valuemin={25}
      aria-valuemax={75}
      className="studio-view-divider"
      style={{ flex: "0 0 7px", touchAction: "none", background: "var(--line)", zIndex: 2 }}
      onDoubleClick={() => change(50)}
      onKeyDown={(e) => {
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
        e.preventDefault();
        clamp(percent + (["ArrowUp", "ArrowLeft"].includes(e.key) ? -5 : 5));
      }}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const host = e.currentTarget.parentElement!;
        const box = host.getBoundingClientRect();
        clamp(
          100 *
            (getComputedStyle(host).flexDirection === "column"
              ? (e.clientY - box.top) / box.height
              : (e.clientX - box.left) / box.width),
        );
      }}
    />
  );
}
