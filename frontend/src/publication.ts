import {captureScene} from "./camera";
import { runtime, downloadBlob } from "./archive";
import { download, type Project, type Result } from "./model";
import type { Volume, VolumeResult } from "./solid";
import { palettes, fraction, type Palette } from "./fieldScale";

export type FigureScale = {limits: [number,number]; log:boolean; palette:Palette};

const escape = (value: unknown) =>
  String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export async function captureVolume(width:number,height:number,light:boolean) {
  const panels = Array.from(document.querySelectorAll<HTMLElement>(".plots3 > div"));
  if(!panels.length)throw Error("Select a solved plot in Results first.");
  const output=document.createElement("canvas");
  output.width=width;output.height=height;
  const ctx=output.getContext("2d")!, span=width/panels.length;
  const font=Math.max(12,width/70);
  ctx.font=font+"px system-ui";
  ctx.fillStyle=light?"#18334c":"#deedff";
  for(const [index,panel] of panels.entries()){
    const x=index*span;
    const label=panel.querySelector("strong");
    if(label)ctx.fillText(label.textContent??"",x+font,height-font);
    {
      const source=panel.querySelector("canvas");
      if(!source || !source.width || !source.height) throw Error("Wait for the field to render.");
      const scale=Math.min(span/source.width,(height-3*font)/source.height);
      const w=source.width*scale,h=source.height*scale;
      ctx.drawImage(captureScene(source,Math.ceil(Math.max(w,h))),x+(span-w)/2,(height-h)/2-font,w,h);
      const rect=source.getBoundingClientRect();
      for(const tag of panel.querySelectorAll<HTMLElement>(".flow-pin,.axis-label,.iso-tag:not([hidden])")){
        const box=tag.getBoundingClientRect();
        ctx.fillText(tag.textContent??"",x+(span-w)/2+(box.left-rect.left)*w/rect.width,(height-h)/2-font+(box.bottom-rect.top)*h/rect.height);
      }
      const legend=panel.querySelector<HTMLElement>(".flow-scale");
      if(legend){
        const gradient=ctx.createLinearGradient(x+.32*span,0,x+.68*span,0);
        const stops=legend.dataset.stops ? JSON.parse(legend.dataset.stops) as [number,string][] :
          palettes[legend.dataset.palette as Palette].map((c,i,a)=>[i/(a.length-1),c] as [number,string]);
        for(const [t,color] of stops)gradient.addColorStop(t,color);
        ctx.save();
        ctx.fillStyle=gradient;
        ctx.fillRect(x+.32*span,height-2*font,.36*span,font*.6);
        ctx.restore();
        ctx.textAlign="right";
        ctx.fillText(legend.firstElementChild!.textContent!,x+.31*span,height-1.4*font);
        ctx.textAlign="left";
        ctx.fillText(legend.lastElementChild!.textContent!,x+.69*span,height-1.4*font);
      }
    }
  }
  return output.toDataURL();
}

export async function publish(
  model: Project | Volume,
  data: Result | VolumeResult,
  field: number,
  format: string,
  font: number,
  width: number,
  display?: FigureScale,
  layout = "field",
  transparent = false,
  figureTitle?: string,
) {
  const selected = data.fields[field],
    name = model.name + "-" + selected.name;
  const samples =
    "volumes" in data
      ? data.points
      : data.cells.map((cell) => [0, 1].map((axis) => cell.reduce((s, j) => s + data.points[j][axis], 0) / 3));
  if (format === "csv") {
    const headers = [
      ...(model.format === 3 ? ["x_um", "y_um", "z_um"] : ["x_um", "y_um"]),
      ...data.fields.map((f) => f.name + " (" + f.unit + ")"),
    ];
    const csv = [
      headers.map((h) => '"' + h.replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"').join(","),
      ...samples.map((p, i) => [...p, ...data.fields.map((f) => f.values[i])].join(",")),
    ];
    download(csv.join("\n"), name + ".csv");
    return;
  }
  if (format === "py") {
    const json = JSON.stringify(JSON.stringify(model));
    download(
      '"""Reproduce the selected Studio dataset using SI conversion in the builder."""\n\nimport json\nfrom optifem_studio.builder import calculate\n\nproject = json.loads(' +
        json +
        ')\nresult = calculate(project=project, solve=True)\nfor metric, value in result["metrics"]:\n    print(metric, value)\n',
      name + ".py",
    );
    return;
  }
  const height = Math.round(width * (layout === "paired" && !("volumes" in data) ? 0.49 : 0.7));
  let picture: string;
  if ("volumes" in data) {
    const src = await captureVolume(width,height,true);
    picture = '<image y="' + font * 2 + '" width="' + width + '" height="' + height + '" href="' + src + '"/>';
  } else {
    const { values } = selected;
    const limits = display?.limits, log = display?.log ?? false;
    const min = limits?.[0] ?? Math.min(...values),
      max = limits?.[1] ?? Math.max(...values);
    const bounds = [0, 1].map((axis) => {
      const x = data.points.map((p) => p[axis]);
      return [Math.min(...x), Math.max(...x)];
    });
    const [dx, dy] = bounds.map(([a, b]) => b - a);
    const scale = Math.min((width - 12 * font) / dx, (height - 6 * font) / dy);
    const pts = data.points.map(([x, y]) =>
      [
        (width - 9 * font) / 2 + (x - bounds[0][0] - dx / 2) * scale,
        height / 2 - (y - bounds[1][0] - dy / 2) * scale,
      ].join(","),
    );
    const colors = palettes[display?.palette ?? "Viridis"];
    picture = data.cells
      .map((c, i) => {
        const t = Math.max(0, Math.min(1, fraction(values[i], min, max, log))) * (colors.length - 1);
        const a = Math.floor(t),
          b = Math.ceil(t);
        const rgb = [1, 3, 5].map((k) =>
          Math.round(
            parseInt(colors[a].slice(k, k + 2), 16) * (1 - t + a) + parseInt(colors[b].slice(k, k + 2), 16) * (t - a),
          ),
        );
        return '<polygon points="' + c.map((j) => pts[j]).join(" ") + '" fill="rgb(' + rgb.join(",") + ')"/>';
      })
      .join("");
    if (layout === "overlay") picture = '<g stroke="#cfdce6" stroke-width="0.45">' + picture + "</g>";
    if (layout === "paired") {
      const mesh = data.cells
        .map((cell) => '<polygon points="' + cell.map((index) => pts[index]).join(" ") + '"/>')
        .join("");
      const scale = (width - 10 * font) / (2 * (width - 9 * font));
      const offset = (height * (1 - scale)) / 2;
      picture =
        '<g transform="translate(0 ' +
        offset +
        ") scale(" +
        scale +
        ')" fill="none" stroke="#264869" stroke-width="1">' +
        mesh +
        '</g><g transform="translate(' +
        (width / 2 - 4 * font) +
        " " +
        offset +
        ") scale(" +
        scale +
        ')">' +
        picture +
        '</g><text x="' +
        font +
        '" y="' +
        offset +
        '">A · Mesh (' +
        data.cells.length +
        ' cells)</text><text x="' +
        (width / 2 - 3 * font) +
        '" y="' +
        offset +
        '">B · Field</text>';
    }
    picture +=
      '<defs><linearGradient id="bar" x2="0" y2="100%">' +
      colors
        .slice()
        .reverse()
        .map((c, i) => '<stop offset="' + i / (colors.length - 1) + '" stop-color="' + c + '"/>')
        .join("") +
      '</linearGradient></defs><rect x="' +
      (width - 9 * font) +
      '" y="' +
      height * 0.2 +
      '" width="' +
      font +
      '" height="' +
      height * 0.6 +
      '" fill="url(#bar)"/>';
    for (let i = 0; i < 5; i++)
      picture +=
        '<text x="' +
        (width - 7.5 * font) +
        '" y="' +
        height * (0.2 + 0.15 * i) +
        '">' +
        (log && max>min ? max*(Math.max(min/max,1e-6)**(i/4)) : max - ((max - min) * i) / 4).toPrecision(4) +
        "</text>";
    picture +=
      '<text x="' +
      font +
      '" y="' +
      height +
      '">' +
      dx.toPrecision(4) +
      " × " +
      dy.toPrecision(4) +
      " µm · cell samples" + (log ? " · log" : "") + "</text>";
  }
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    '" height="' +
    (height + 2 * font) +
    '" viewBox="0 0 ' +
    width +
    " " +
    (height + 2 * font) +
    '" font-family="Arial,sans-serif" font-size="' +
    font +
    '" fill="#173454">' + (transparent && ["png","svg"].includes(format) ? "" : '<rect width="100%" height="100%" fill="white"/>') +
    picture +
    '<text x="' +
    font +
    '" y="' +
    1.5 * font +
    '" font-weight="bold">' +
    escape(figureTitle ?? selected.name) +
    " (" +
    escape(selected.unit) +
    ")</text></svg>";
  if (format === "print") {
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;left:-200vw;top:0;width:100vw;height:100vh;border:0";
    document.body.appendChild(frame);
    const doc = frame.contentDocument!;
    doc.body.innerHTML = "<style>@page{size:landscape;margin:10mm}body{margin:0}svg{width:100%;height:95vh}</style>" + svg;
    const printWindow = frame.contentWindow!;
    printWindow.onafterprint = () => frame.remove();
    await new Promise(resolve=>requestAnimationFrame(resolve));
    printWindow.print();
    return;
  }
  const image = new Blob([svg], { type: "image/svg+xml" });
  if (format === "svg") {
    downloadBlob(image, name + ".svg");
    return;
  }
  if (format === "png") {
    const url = URL.createObjectURL(image);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height + 2 * font;
      canvas.getContext("2d")!.drawImage(img, 0, 0);
      const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
      if (!png) throw Error("Cannot encode image");
      downloadBlob(png, name + ".png");
    } finally {
      URL.revokeObjectURL(url);
    }
    return;
  }
  const meta = await runtime();
  const html =
    '<!doctype html><meta charset="utf-8"><title>' +
    escape(model.name) +
    "</title><style>body{font:16px system-ui;color:#163051;margin:4% auto;max-width:960px}svg{width:100%;height:auto}td{padding:7px;border-bottom:1px solid #ccd}pre{white-space:pre-wrap}</style><h1>" +
    escape(model.name) +
    "</h1><p>OptiFEM " +
    escape(data.engine ?? meta.engine) +
    " · Studio " +
    escape(meta.studio) +
    " · " +
    new Date().toISOString() +
    "</p><p>" +
    data.points.length +
    " nodes · " +
    data.cells.length +
    " elements</p>" +
    svg +
    "<h2>Study metrics</h2><table>" +
    data.metrics.map(([k, v]) => "<tr><td>" + escape(k) + "</td><td>" + escape(v) + "</td></tr>").join("") +
    "</table><h2>Inputs and derived fields</h2><pre>" +
    escape(
      JSON.stringify(
        {
          model,
          fields: data.fields.map(({ values, ...f }) => ({ name: f.name, unit: f.unit, expression: f.expression })),
        },
        null,
        2,
      ),
    ) +
    "</pre>";
  downloadBlob(new Blob([html], { type: "text/html" }), name + ".html");
}
