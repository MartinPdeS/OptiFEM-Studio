import { pixelRatio, fitCamera, type ViewCamera } from "../vendor/scientific-renderer";

// Reserve only the portion of a floating panel that covers the canvas.
// A drawer in normal layout has already reduced the canvas height.
export function inspectorInset(root:HTMLElement) {
  if (root.closest(".paired,.twin") || globalThis.document?.fullscreenElement ||
      globalThis.document?.documentElement.matches("[data-capture-hardware],.studio-present")) return 0;
  const panel = root.closest(".float-host")?.querySelector<HTMLElement>(".studio-inspector");
  if (!panel?.offsetWidth) return 0;
  const box = root.getBoundingClientRect(), side = panel.getBoundingClientRect();
  return Math.max(0, Math.min(box.width - 180, Math.min(box.right,side.right)-Math.max(box.left,side.left)));
}

export function drawerInset(root:HTMLElement) {
  const drawer = root.closest(".float-host")?.querySelector<HTMLElement>(".results-drawer");
  if (!drawer?.offsetHeight || root.closest(".paired,.twin")) return 0;
  const box = root.getBoundingClientRect();
  return Math.max(0, Math.min(box.height-160,box.bottom-drawer.getBoundingClientRect().top));
}

export function observeFrame(root:HTMLElement, observer:ResizeObserver) {
  observer.observe(root);
  root.closest(".float-host")?.querySelectorAll(".studio-inspector,.results-drawer")
    .forEach(panel => observer.observe(panel));
}

export function displayRatio(root:HTMLElement) {
  const pixels = Math.max(1,root.clientWidth*root.clientHeight);
  return pixelRatio(root.clientWidth,root.clientHeight,Math.max(1,Math.min(2,Math.max(1.35,devicePixelRatio),Math.sqrt(6000000/pixels))));
}

export function frameVolume(host:HTMLElement, camera:ViewCamera, size:number, padding=1, dock=0) {
  const w=host.clientWidth,h=host.clientHeight;
  if (!w || !h) return;
  const reserve=inspectorInset(host);
  const bottom=drawerInset(host)+dock;
  const unit=size*padding*Math.max(.72/Math.max(1,h-bottom),.82/(w-reserve));
  const offset = host.closest(".float-host")?.querySelector('.studio-inspector[data-left=true]') ? -reserve : reserve;
  fitCamera(camera,size,w,h,unit,offset);
  if (bottom) camera.setViewOffset(w,h,offset/2,bottom/2,w,h);
}

// Project into the overlay's coordinate system without setting React state
// on every orbit frame. Clamp the controls inside the visible workspace.
export function positionRefinement(root:HTMLElement,x:number,y:number) {
  const local=root.closest(".float-host")?.querySelector<HTMLElement>(".mesh-local");
  if(!local)return;
  local.style.setProperty("--anchor-x",Math.round(x)+"px");
  local.style.setProperty("--anchor-y",Math.round(y)+"px");
}
