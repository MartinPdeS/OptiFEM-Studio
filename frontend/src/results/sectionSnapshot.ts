import { title, type View } from "../model";
import type { Reference } from "../analysis";

export function saveSectionSnapshot(
  name: string, view: View, field: string | undefined, runId: number, reference: Reference | null,
) {
  const canvases = Array.from(
    document.querySelectorAll<HTMLCanvasElement>(".workspace:not([hidden]) .viewport canvas:not(.stream-overlay)"),
  );
  const image = document.createElement("canvas");
  image.width = canvases.reduce((v, c) => v + c.width, 0);
  const header = Math.round(42 * devicePixelRatio);
  image.height = header + Math.max(...canvases.map((c) => c.height));
  const ctx = image.getContext("2d")!,
    style = getComputedStyle(document.documentElement);
  ctx.fillStyle = style.getPropertyValue("--area");
  ctx.fillRect(0, 0, image.width, image.height);
  ctx.fillStyle = style.getPropertyValue("--ink");
  ctx.font = 14 * devicePixelRatio + "px sans-serif";
  let x = 0;
  canvases.forEach((canvas, i) => {
    const label = i && reference ? reference.project.name : name;
    ctx.fillText(
      label +
        " · " +
        (field && view === "result" ? "Run " + (i && reference ? reference.run : runId) + " · " + field : title(view)),
      x + 14 * devicePixelRatio,
      header * 0.69,
      canvas.width - 28 * devicePixelRatio,
    );
    ctx.drawImage(canvas, x, header);
    const stream=canvas.parentElement?.querySelector<HTMLCanvasElement>(".stream-overlay");
    if(stream)ctx.drawImage(stream,x,header,canvas.width,canvas.height);
    x += canvas.width;
  });
  const link = document.createElement("a");
  link.download = name + "-" + view + ".png";
  link.href = image.toDataURL();
  link.click();
}
