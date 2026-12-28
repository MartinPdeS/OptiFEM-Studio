import type { OrthographicCamera } from "three";

// Keep an unobstructed initial frame, independent of any overlay's visibility,
// width or drag position. Orbit and hit testing use the same projection.
export function inspectorInset(root:HTMLElement) {
  if (innerWidth<=900 || root.closest(".paired,.twin") || !root.closest(".float-host")) return 0;
  return Math.min(325,innerWidth*.36);
}

export function frameVolume(host:HTMLElement, camera:OrthographicCamera, size:number) {
  const w=host.clientWidth,h=host.clientHeight;
  if (!w || !h) return;
  const reserve=inspectorInset(host);
  const unit=size*Math.max(.72/h,.82/(w-reserve));
  camera.left=-w*unit;
  camera.right=w*unit;
  camera.top=h*unit;
  camera.bottom=-h*unit;
  // Apply the inspector offset in screen pixels so zoom cannot shift the orbit center.
  camera.setViewOffset(w,h,reserve/2,0,w,h);
}

// Project into the overlay's coordinate system without setting React state
// on every orbit frame. Clamp the controls inside the visible workspace.
export function positionRefinement(root:HTMLElement,x:number,y:number) {
  const local=root.closest(".float-host")?.querySelector<HTMLElement>(".mesh-local");
  if(!local)return;
  local.style.setProperty("--anchor-x",Math.round(x)+"px");
  local.style.setProperty("--anchor-y",Math.round(y)+"px");
}
