import { useEffect, useState, useId, useRef, type ReactNode } from "react";
import { Eye, EyeOff, PanelLeft, Maximize, Minimize, PanelsTopLeft, X } from "lucide-react";
import { createPortal } from "react-dom";

export type ViewLayer = {
  label: string;
  visible: boolean;
  toggle: (show: boolean) => void;
  opacity?: number;
  fade?: (opacity: number) => void;
};

export type GridCropOptions = { bounds?: number[]; steps: number; set: (bounds: number[] | undefined, steps: number) => void };

export function GridCrop({crop}:{crop:GridCropOptions}) {
  return <details style={{ marginBottom: 8 }}>
    <summary style={{ cursor: "pointer" }}>Clipping box &amp; sampling</summary>
    <label>
      <input
        type="checkbox"
        checked={!!crop.bounds}
        onChange={(e) =>
          crop.set(e.target.checked ? [0.1, 0.1, 0.1, 0.9, 0.9, 0.9] : undefined, crop.steps)
        }
      />{" "}
      Crop scalar grid
    </label>
    {crop.bounds?.map((v, i) => {
      const name = "XYZ"[i % 3] + (i < 3 ? " min" : " max");
      return (
        <label
          key={i}
          style={{ display: "grid", alignItems: "center", gridTemplateColumns: "48px 1fr 38px", gap: 4 }}
        >
          {name}
          <input
            aria-label={"Crop " + name}
            type="range"
            min={i < 3 ? 0 : Math.round(crop.bounds![i - 3] * 100) + 1}
            max={i < 3 ? Math.round(crop.bounds![i + 3] * 100) - 1 : 100}
            style={{ width: "100%" }}
            value={Math.round(100 * v)}
            onChange={(e) =>
              crop.set(
                crop.bounds!.map((n, j) => (j === i ? e.target.valueAsNumber / 100 : n)),
                crop.steps,
              )
            }
          />
          {Math.round(v * 100)}%
        </label>
      );
    })}
    <select
      aria-label="Ray sampling"
      value={crop.steps}
      onChange={(e) => crop.set(crop.bounds, +e.target.value)}
    >
      <option value="64">Preview · 64 steps</option>
      <option value="112">Standard · 112 steps</option>
      <option value="224">Fine · 224 steps</option>
    </select>
  </details>;
}

export function ViewMenu({
  added,
  change,
  layers,
  crop,
  children,
}: {
  added: boolean;
  change: (active: boolean) => void;
  layers: ViewLayer[];
  crop?: GridCropOptions;
  children?: ReactNode;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  return (
    <>
      <button
        type="button"
        ref={trigger}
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
          <button
            type="button"
            style={{ width: "100%", marginTop: 6 }}
            onClick={() => {
              panel.current?.hidePopover();
              trigger.current?.dispatchEvent(new CustomEvent("studio-view-options", { bubbles: true }));
            }}
          >
            Camera, probes &amp; export
          </button>
          <div style={{ borderTop: "1px solid var(--line)", margin: "12px 0 6px", paddingTop: 10 }}>
            <b>Layers</b>
          </div>
          {crop && <GridCrop crop={crop}/>}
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

export function WorkspaceDisplay() {
  const [compact, collapse] = useState(() => {
    try { return localStorage.getItem("studio.compact") === "1" } catch { return false }
  });
  const [presenting, present] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("studio-compact", compact);
    return () => root.classList.remove("studio-compact");
  }, [compact]);
  useEffect(() => {
    const root = document.documentElement;
    const fullscreen = () => {
      if (!document.fullscreenElement) present(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || document.querySelector("dialog[open],:popover-open")) return;
      if (event.key === "Escape") present(false);
      if (event.altKey && event.key === "Enter") {
        event.preventDefault();
        present(active => !active);
      }
    };
    document.addEventListener("keydown", key);
    document.addEventListener("fullscreenchange", fullscreen);
    const enter = presenting && !document.fullscreenElement;
    let cancelled=false;
    if (enter) root.requestFullscreen?.().then(()=>{
      if(cancelled && document.fullscreenElement===root && !root.classList.contains("studio-present")) document.exitFullscreen().catch(()=>{});
    }).catch(() => {});
    root.classList.toggle("studio-present", presenting);
    return () => {
      cancelled=true;
      document.removeEventListener("keydown", key);
      document.removeEventListener("fullscreenchange", fullscreen);
      root.classList.remove("studio-present");
      if (enter && document.fullscreenElement === root) document.exitFullscreen().catch(() => {});
    };
  }, [presenting]);
  return <>
    <button type="button" aria-pressed={compact} onClick={() => {
      collapse(!compact);
      try { localStorage.setItem("studio.compact", compact ? "0" : "1") } catch { /* Session only */ }
    }}><PanelLeft/>Compact navigation</button>
    <button type="button" aria-keyshortcuts="Alt+Enter" title="Presentation mode (Alt + Enter)" onClick={() => present(true)}>
      <Maximize/>Presentation mode
    </button>
    {presenting && createPortal(<button type="button" className="studio-exit" aria-label="Exit presentation"
      title="Exit presentation (Esc)" onClick={event => { event.stopPropagation(); present(false) }}><Minimize size={16}/></button>,document.body)}
  </>;
}

export function LayerControl({label, visible, toggle, opacity, fade, opacityLabel, minimum=0, maximum=1, step=.01, children}:ViewLayer & {
  opacityLabel?:string; minimum?:number; maximum?:number; step?:number; children?:ReactNode;
}) {
  return <>
    <label className="plot-layer-toggle"><span>{visible?<Eye size={15} aria-hidden/>:<EyeOff size={15} aria-hidden/>}{label}</span>
      <input type="checkbox" checked={visible} onChange={event=>toggle(event.target.checked)}/></label>
    {visible && fade && <label><span>{opacityLabel ?? label+" opacity"} · {Math.round((opacity??1)*100)}%</span><input type="range" min={minimum} max={maximum}
      aria-label={opacityLabel ?? label+" opacity"} step={step} value={opacity} onChange={event=>fade(event.target.valueAsNumber)}/></label>}
    {visible && children}
  </>;
}
