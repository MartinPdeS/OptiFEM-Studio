// Keep material references in the originating workspace. Never deserialize
// material records or region indices from files or other browser windows.
const type = "application/x-optifem-material";
const sources = new WeakMap<Element,number>();

export function startMaterialDrag(row: HTMLElement, transfer: DataTransfer, index: number) {
  const workspace = row.closest(".work2,.work3");
  if (!workspace) return;
  sources.set(workspace,index);
  transfer.effectAllowed="copy";
  transfer.setData(type,"region");
}

export function endMaterialDrag(row: HTMLElement) {
  const workspace=row.closest(".work2,.work3");
  if (workspace) sources.delete(workspace);
}

export function bindMaterialDrop(canvas: HTMLCanvasElement, hit:(event:DragEvent)=>number|undefined, apply:(from:number,to:number)=>void) {
  const workspace=canvas.closest(".work2,.work3");
  if (!workspace) return;
  const controller = new AbortController();
  for (const name of ["dragover","drop"] as const) {
    canvas.addEventListener(name, event=>{
      const from=sources.get(workspace);
      if (from===undefined || !event.dataTransfer?.types.includes(type)) return;
      event.preventDefault();
      const to=hit(event);
      event.dataTransfer.dropEffect=to===undefined || to===from ? "none" : "copy";
      if(name==="drop" && to!==undefined && to!==from) {
        sources.delete(workspace);
        apply(from,to);
      }
    },{signal:controller.signal});
  }
  return ()=>controller.abort();
}
