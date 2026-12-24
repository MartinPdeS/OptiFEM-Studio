import type { PointerEvent as ReactPointerEvent } from "react";
import { clamp } from "./model";

export function resizePanel(e: ReactPointerEvent, edge: "left" | "right", swap: boolean) {
  const root = document.documentElement;
  const move = (event: PointerEvent) => {
    const px = clamp(
      (edge === "left") !== swap ? event.clientX : innerWidth - event.clientX,
      edge === "left" ? 265 : 285,
      innerWidth * 0.32,
    );
    root.style.setProperty("--" + edge, px + "px");
    localStorage.setItem("optifem-" + edge, String(px));
  };
  e.currentTarget.setPointerCapture(e.pointerId);
  e.currentTarget.addEventListener("pointermove", move as EventListener);
  const target = e.currentTarget;
  target.addEventListener(
    "lostpointercapture",
    () => target.removeEventListener("pointermove", move as EventListener),
    {
      once: true,
    },
  );
}
