import type { ReactNode } from "react";
import { Minus, Orbit, Plus } from "lucide-react";

export function CameraTools({ focus, children }: { focus: (key:string)=>void; children?: ReactNode }) {
  return (
    <div className="viewport-tools" role="group" aria-label="Viewport controls">
      {["iso","x","y","z"].map((key) => (
        <button
          key={key}
          data-axis={key}
          aria-label={key === "iso" ? "Reset isometric view" : "Look along " + key}
          onClick={() => focus(key)}
        >
          {key === "iso" ? <Orbit /> : key.toUpperCase()}
        </button>
      ))}
      {children}
    </div>
  );
}

export function ZoomButtons({ zoom, zoomTo, fitView }: { zoom:number; zoomTo:(value:number)=>void; fitView:()=>void }) {
  return (
    <>
      <button aria-label="Zoom out" onClick={() => zoomTo(Math.max(0.5, zoom / 1.25))}>
        <Minus />
      </button>
      <button aria-label="Fit view" onClick={fitView} data-help="Fit view">
        {Math.round(zoom * 100)}%
      </button>
      <button aria-label="Zoom in" onClick={() => zoomTo(Math.min(6, zoom * 1.25))}>
        <Plus />
      </button>
    </>
  );
}
