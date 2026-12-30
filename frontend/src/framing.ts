import { fitCamera, type ViewCamera } from "../vendor/scientific-renderer";

// Keep an unobstructed initial frame, independent of any overlay's visibility,
// width or drag position. Orbit and hit testing use the same projection.
export function inspectorInset(root:HTMLElement) {
  if (globalThis.document?.fullscreenElement || innerWidth<=900 || root.closest(".paired,.twin") || !root.closest(".float-host")) return 0;
  return Math.min(325,innerWidth*.36);
}

export function frameVolume(host:HTMLElement, camera:ViewCamera, size:number, padding=1) {
  const w=host.clientWidth,h=host.clientHeight;
  if (!w || !h) return;
  const reserve=inspectorInset(host);
  const unit=size*padding*Math.max(.72/h,.82/(w-reserve));
  fitCamera(camera,size,w,h,unit,reserve);
}

// Project into the overlay's coordinate system without setting React state
// on every orbit frame. Clamp the controls inside the visible workspace.
export function positionRefinement(root:HTMLElement,x:number,y:number) {
  const local=root.closest(".float-host")?.querySelector<HTMLElement>(".mesh-local");
  if(!local)return;
  local.style.setProperty("--anchor-x",Math.round(x)+"px");
  local.style.setProperty("--anchor-y",Math.round(y)+"px");
}
