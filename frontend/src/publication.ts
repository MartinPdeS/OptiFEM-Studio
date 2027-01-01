import { equationRows } from "./physicsEquations";
import { checks } from "./checks";
import { section } from "./tetra";
import { color } from "./model";
import {captureScene} from "../vendor/scientific-renderer";
import { runtime, downloadBlob } from "./archive";
import { download, type Project, type Result } from "./model";
import type { Volume, VolumeResult } from "./solid";
import { fieldRange, palettes, fraction, type Palette } from "./fieldScale";

export type FigureScale = {limits: [number,number]; log:boolean; palette:Palette};

const escape = (value: unknown) =>
  String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export async function captureVolume(width:number,height:number,light:boolean) {
  return volumeFrame(width,height,light).toDataURL();
}

export function volumeFrame(width:number,height:number,light:boolean) {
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
      // The desktop inspector overlays the canvas. Crop its reserved strip
      // when composing an optical panel so the unobscured camera is centered.
      const hidden=panel.classList.contains("wave-plot")?parseFloat(getComputedStyle(panel).getPropertyValue("--wave-reserve"))||0:0;
      const visible=hidden>0 && source.clientWidth>hidden?1-hidden/source.clientWidth:1;
      const scale=Math.min(span/(source.width*visible),(height-3*font)/source.height);
      const w=source.width*scale*visible,h=source.height*scale;
      const image=captureScene(source,Math.ceil(Math.max(w/visible,h)));
      ctx.drawImage(image,0,0,image.width*visible,image.height,x+(span-w)/2,(height-h)/2-font,w,h);
      const rect=source.getBoundingClientRect();
      for(const tag of panel.querySelectorAll<HTMLElement>(".flow-pin,.iso-tag:not([hidden])")){
        const box=tag.getBoundingClientRect();
        ctx.fillText(tag.textContent??"",x+(span-w)/2+(box.left-rect.left)*w/rect.width,(height-h)/2-font+(box.bottom-rect.top)*h/rect.height);
      }
      const key=panel.querySelector<HTMLElement>(".wave-key");
      if(key){
        const scale=key.querySelector<HTMLElement>("[data-ramp]")?.dataset.ramp;
        ctx.save();
        ctx.font=font*1.1+"px system-ui";
        const text=Array.from(key.children,child=>child.getAttribute("data-grid-quality")===null?child.textContent?.trim():null).filter(Boolean).join("   ·   ");
        ctx.fillText(text,x+font,height-.45*font,span-2*font);
        if(scale){
          const gradient=ctx.createLinearGradient(x+font,0,x+span-font,0);
          const colors=scale.split(",");
          colors.forEach((color,i)=>gradient.addColorStop(i/(colors.length-1),color));
          ctx.fillStyle=gradient;
          ctx.fillRect(x+font,height-1.85*font,span-2*font,font*.35);
        }
        ctx.restore();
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
  return output;
}

export function pythonExport(model: Project | Volume, data?: Result | VolumeResult, versions: unknown = null) {
  const record = JSON.stringify({project:model, metrics:data ? ("volumes" in data?data.metrics:data.observables) : [], runtime:versions, solve:data?.runtime??data?.refinement?.versions??null});
  // Encode all project strings as data, including arbitrary user expressions.
  const setup = [
    "import json, sys",
    "from pathlib import Path",
    "import OptiFEM, optifem_studio",
    "from optifem_studio.batch import solve_archive",
    "record = json.loads(" + JSON.stringify(record) + ")",
    'project = record["project"]',
    'print("Export runtime", record["runtime"], "Recorded solve runtime", record["solve"])',
    'print("Current runtime", sys.version.split()[0], OptiFEM.__version__, optifem_studio.__version__)',
  ].join("\n");
  const solve = [
    'output = Path("result.ofem")',
    'counter = 1',
    'while output.exists():',
    '    counter += 1',
    '    output = output.with_name("result-" + str(counter) + ".ofem")',
    'result = solve_archive(project=project, output=output)',
    'print(output.resolve())',
  ].join("\n");
  const compare = !data ? 'print(result["metrics" if project["format"]==3 else "observables"])' : [
    'baseline = dict(record["metrics"])',
    'for metric, value in result["metrics" if project["format"]==3 else "observables"]:',
    '    original = baseline.get(metric)',
    '    delta = value - original if isinstance(value, (int, float)) and isinstance(original, (int, float)) else None',
    '    print(metric, value, "change", delta)',
  ].join("\n");
  const title = !data ? "Solve this Studio model. Geometry inputs use micrometres." : "Reproduce a resolved Studio model. Geometry inputs use micrometres. This reruns the saved mesh settings, without repeating a parameter search.";
  return {title, setup, solve, compare, script: ["# " + title, setup, solve, compare].join("\n\n")+"\n"};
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
  if(format==="tex"){
    const substitutions:Record<string,string>={"\\":"\\textbackslash{}","{":"\\{","}":"\\}","%":"\\%","&":"\\&","#":"\\#","$":"\\$","_":"\\_","^":"\\textasciicircum{}","~":"\\textasciitilde{}"};
    const symbols:Record<string,string>={"∇":"nabla","σ":"sigma","ρ":"rho","α":"alpha","ε":"varepsilon","∂":"partial","Ω":"Omega","Δ":"Delta","→":"rightarrow","₀":"_0","ᵣ":"_r","ₛ":"_s"};
    const tex=(v:unknown)=>String(v).replace(/[\\{}%&#$_^~]/g,c=>substitutions[c]).replace(/[\r\n]/g," ")
      .replace(/[∇σραε∂ΩΔ→₀ᵣₛ]/g,c=>"\\ensuremath{"+(symbols[c].startsWith("_")?"{}":"\\")+symbols[c]+"}");
    const body = [
      "% Compile with LuaLaTeX using a font covering your model's symbols.",
      "\\documentclass{article}","\\usepackage{fontspec,longtable}","\\begin{document}",
      "\\section*{"+tex(model.name)+"}","OptiFEM "+tex(data.engine??"")+" / "+data.points.length+" nodes / "+data.cells.length+" elements",
      "\\subsection*{Governing equations}",...equationRows(model).map(([,label,eq])=>tex(label)+" --- "+tex(eq)+"\\par"),
      "\\subsection*{Study metrics}","\\begin{longtable}{p{.57\\linewidth}p{.32\\linewidth}}",
      ...data.metrics.map(([key,value])=>tex(key)+" & "+tex(value)+" \\\\"),"\\end{longtable}",
      "\\subsection*{Verification}", ...checks(model,data).map(issue=>tex(issue.message)+"\\par"),
    ];
    if(data.refinement)body.push(tex(data.refinement.quantity)+" --- "+tex(data.refinement.reason),
      "\\begin{longtable}{lrrr}Step & Cells & Value & Change (\\%) \\\\",
      ...data.refinement.history.map(row=>[row.step,row.elements,row.value.toPrecision(6),row.change?.toPrecision(3)??"--"].map(tex).join(" & ")+" \\\\"),
      "\\end{longtable}");
    download([...body,"\\end{document}"].join("\n"),name+".tex");
    return;
  }
  if (format === "vtk") {
    const volume = "volumes" in data;
    const lines = ["# vtk DataFile Version 3.0","OptiFEM Studio - coordinates in metres","ASCII","DATASET UNSTRUCTURED_GRID",
      "POINTS "+data.points.length+" double"];
    for(const point of data.points) lines.push([point[0]*1e-6,point[1]*1e-6,(point[2]??0)*1e-6].join(" "));
    lines.push("CELLS "+data.cells.length+" "+data.cells.length*(volume?5:4));
    for(const cell of data.cells)lines.push(cell.length+" "+cell.join(" "));
    lines.push("CELL_TYPES "+data.cells.length,data.cells.map(()=>volume?10:5).join("\n"),
      "CELL_DATA "+data.cells.length,"SCALARS region int 1","LOOKUP_TABLE default",data.labels.join("\n"));
    for(const location of ["cell","point"]) {
      if(location==="point"){
        if(!volume)break;
        lines.push("POINT_DATA "+data.points.length);
      }
      data.fields.forEach((f,i)=>{
        const id="f"+(i+1)+"_"+(f.name+"_"+f.unit).replaceAll("µ","u").replaceAll("²","2").replaceAll("³","3").replace(/[^a-zA-Z0-9_]+/g,"_");
        const values=location==="point" || !volume ? f.values : "cellValues" in f ? f.cellValues : undefined;
        if(values)lines.push("SCALARS "+id+" double 1","LOOKUP_TABLE default",values.join("\n"));
        const vectors="vectors" in f ? f.vectors : "planar" in f ? f.planar : undefined;
        if(location==="cell" && vectors)lines.push("VECTORS "+id+"_vector double",vectors.map(v=>[v[0],v[1],v[2]??0].join(" ")).join("\n"));
      });
    }
    download(lines.join("\n")+"\n",name+".vtk");
    return;
  }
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
  if (format === "py" || format === "ipynb") {
    const {title, setup, solve, compare, script} = pythonExport(model, data, await runtime());
    if (format === "py") {
      download(script,name+".py");
    } else {
      const cells = [title, setup, "Edit project parameters here, then solve.", solve, "Compare matching observables to the selected run.", compare].map((source,index) =>
        index%2 ? {cell_type:"code",metadata:{},source,execution_count:null,outputs:[]} : {cell_type:"markdown",metadata:{},source});
      download(JSON.stringify({nbformat:4,nbformat_minor:4,metadata:{kernelspec:{name:"python3",display_name:"Python 3",language:"python"}},cells},null,2),name+".ipynb");
    }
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
    const [min, max] = limits ?? fieldRange(values);
    const bounds = [0, 1].map((axis) => {
      const x = data.points.map((p) => p[axis]);
      return fieldRange(x);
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
  const image = new Blob([svg], { type: "image/svg+xml" });
  if (format === "panel") return image;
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
  const meta = data.runtime??await runtime();
  const study = data.refinement;
  const findings = checks(model,data);
  const rows = (items:unknown[][])=>items.map(row=>"<tr>"+row.map(v=>"<td>"+escape(v)+"</td>").join("")+"</tr>").join("");
  const verification:unknown[][] = [
    ["Lowest element quality","volumes" in data ? data.quality.minimum : fieldRange(data.quality)[0]],
    ...[["Heat",data.heatImbalance],["Charge",data.chargeImbalance],["Current",data.currentImbalance]].flatMap(([key,value])=>
      typeof value==="number"?[[key+" imbalance",value.toPrecision(4)+"%"]]:[]),
    ...findings.map(f=>[f.severity+" · "+f.mode,f.message]),
  ];
  for(const [name,check] of Object.entries(data.physicalChecks??{}))
    verification.push([name,check.value.toPrecision(5)+" / "+check.limit+" "+check.unit+(check.step?" · step "+check.step:"")]);
  if ("volumes" in data) {
    if(data.electricResidual!==undefined)verification.push(["Electrical free-node residual",data.electricResidual]);
    if(data.thermalResidual!==undefined)verification.push(["Thermal free-node residual (W)",data.thermalResidual]);
  }
  const history=study?.history.map(r=>[r.step,r.elements,+r.value.toPrecision(8),r.change===null?"—":+r.change.toPrecision(4)+"%"])??[];
  const equations=equationRows(model).map(([,label,equation])=>[label,equation]);
  const cut="volumes" in data?section(data,selected.values,2,0,false):null;
  const coordinates=cut?.vertices??data.points;
  const triangles=cut?.triangles??data.cells;
  const [dx,dy]=model.format===3?model.size:[model.w,model.h];
  const canvas=document.createElement("canvas");
  canvas.width=1200;canvas.height=600;
  const pen=canvas.getContext("2d")!, factor=Math.min(1160/dx,560/dy);
  const images=[false,true].map(wire=>{
    pen.fillStyle="#f1f5fa";pen.fillRect(0,0,1200,600);
    triangles.forEach((cell,i)=>{
      const label=data.labels[cut?cut.owners[i]:i];
      pen.beginPath();
      for(const node of cell){
        const [x,y]=coordinates[node];
        pen.lineTo(600+factor*x,300-factor*y);
      }
      pen.closePath();
      pen.fillStyle=label?color(label-1):"#dbe7f0";
      pen.fill();
      pen.strokeStyle=wire?"#28435b":pen.fillStyle;
      pen.lineWidth=wire?0.75:1;
      pen.stroke();
    });
    return canvas.toDataURL();
  });
  const dimensions=model.format===3?model.size:[model.w,model.h];
  const materials=[["Background",model.bg],...model.items.filter(s=>s.op==="layer").map(s=>[s.name,s.mat] as const)] as [string,typeof model.bg][];
  const explorer = format !== "print" && "volumes" in data ? sectionExplorer(data,field) : "";
  const html=`<!doctype html><html lang="en"><meta charset="utf-8"><title>${escape(model.name)}</title>
  <style>body{font:15px/1.5 system-ui;color:#172e44;max-width:950px;margin:4% auto;padding:0 24px}header{border-top:5px solid #087c86;padding-top:16px;color:#087c86}h1{font-size:32px;margin:10px 0}h2{font-size:19px;border-bottom:1px solid #87aaba;padding-bottom:5px;break-after:avoid}
  table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}tr{break-inside:avoid}td,th{text-align:left;padding:6px;border-bottom:1px solid #d5e0ec}th{background:#edf4fa}img{width:49%}svg{width:100%;height:auto;max-height:70vh}figure{margin:0;break-inside:avoid}pre,td{overflow-wrap:anywhere;white-space:pre-wrap}pre{font:12px monospace}small{color:#49637b}@media print{body{margin:0;padding:0;font-size:10pt}details{display:none}svg{max-height:135mm}}</style>
  <header>OptiFEM Studio ${escape(meta.studio)} · ENGINE ${escape(data.engine??meta.engine)} · ${new Date().toISOString()}</header>
  ${data.runtime?.fingerprint?`<p>Simulation environment · ${escape(data.runtime.fingerprint)}</p>`:""}
  <h1>${escape(model.name)}</h1>${model.format}D · ${escape(dimensions.join(" × "))} µm · ${data.points.length} nodes · ${data.cells.length} elements
  <figure>${svg}</figure>${explorer}<h2>Study metrics</h2><table>${rows(data.metrics)}</table>
  <h2>Verification</h2><table>${rows(verification)}</table>
  ${study?`<h2>Mesh sensitivity · ${escape(study.quantity)}</h2><p>${escape(study.reason)} · target ${escape(study.tolerance)}%</p><table><tr><th>Step</th><th>Elements</th><th>Value</th><th>Change</th></tr>${rows(history)}</table>`:"<p>No adaptive mesh history recorded for this run.</p>"}
  <p>Changes between meshes measure sensitivity. Residuals and balance checks alone cannot establish physical accuracy.</p>
  <h2>Material regions and mesh${cut?" · z = 0 µm":""}</h2><figure>${images.map((src,i)=>'<img alt="'+(i?"Mesh":"Regions")+'" src="'+src+'">').join(" ")}</figure>
  <h2>Governing equations</h2><table>${rows(equations)}</table>
  <h2>Material inputs</h2><table><tr><th>Region</th><th>n</th><th>εᵣ</th><th>σ (S/m)</th><th>k (W/m K)</th><th>Q (W/m³)</th></tr>${rows(materials.map(([label,m])=>[label,m.n,m.eps,m.sigma,m.k,m.q]))}</table>
  <h2>Boundary and study inputs</h2><pre>${escape(JSON.stringify(model.format===2?{boundaries:model.bc,study:model.study,transient:model.transient,coupling:model.coupling,feedback:model.feedback}:Object.fromEntries(Object.entries(model).filter(([k])=>!["items","media","bg"].includes(k))),null,2))}</pre>
  <details><summary>Inputs and derived fields</summary><pre>${escape(JSON.stringify({model,fields:data.fields.map(({name,unit,expression})=>({name,unit,expression}))},null,2))}</pre></details></html>`;
  if (format === "print") {
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;left:-200vw;top:0;width:100vw;height:100vh;border:0";
    document.body.appendChild(frame);
    const doc = frame.contentDocument!;
    doc.open();
    doc.write(html);
    doc.close();
    await Promise.all(Array.from(doc.images, img=>img.decode()));
    const printWindow = frame.contentWindow!;
    printWindow.onafterprint = () => frame.remove();
    await new Promise(resolve=>requestAnimationFrame(resolve));
    printWindow.print();
    return;
  }
  downloadBlob(new Blob([html], { type: "text/html" }), name + ".html");
}

// Keep the viewer self-contained so a saved report can run without Studio.
export function sectionExplorer(data: VolumeResult, field: number) {
  const values = data.fields[field];
  const geometry = JSON.stringify([data.points,data.cells,values.values]).replaceAll("<","\\u003c");
  return `<section class="explore"><h2>Explore ${escape(values.name)} (${escape(values.unit)})</h2>
  <label>Normal <select id="normal"><option value="0">X</option><option value="1">Y</option><option value="2" selected>Z</option></select></label>
  <label>Slice <input id="depth" type="range" min="0" max="1000" value="500" style="width:48%"></label>
  <output id="distance"></output>
  <canvas id="cut" width="1200" height="630" style="width:100%;display:block"></canvas>
  <small id="range"></small> · Mean of the interpolated vertices on each cut polygon
  <script>
  (()=>{
    const [nodes,cells,values]=${geometry};
    const normal=document.getElementById("normal"),depth=document.getElementById("depth");
    const ctx=document.getElementById("cut").getContext("2d");
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    let low=Infinity,high=-Infinity;
    nodes.forEach((p,i)=>{
      for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],p[j]);hi[j]=Math.max(hi[j],p[j])}
      low=Math.min(low,values[i]);high=Math.max(high,values[i]);
    });
    document.getElementById("range").textContent="Blue "+low.toPrecision(4)+" → yellow "+high.toPrecision(4);
    let frame;
    function draw(){
      const k=Number(normal.value),a=k===0?1:0,b=k===2?1:2;
      const scale=Math.min(1140/(hi[a]-lo[a]),555/(hi[b]-lo[b]));
      const z=lo[k]+(hi[k]-lo[k])*depth.value/1000;
      document.getElementById("distance").textContent=z.toPrecision(4)+" µm";
      ctx.fillStyle="#101c2a";ctx.fillRect(0,0,1200,630);
      ctx.font="20px system-ui";ctx.fillStyle="#ddd";
      ctx.fillText("Horizontal  "+"XYZ"[a]+"    Vertical  "+"XYZ"[b],20,605);
      for(const cell of cells){
        const cut=[];
        for(let i=0;i<4;i++)for(let j=0;j<i;j++){
          const u=nodes[cell[i]],v=nodes[cell[j]];
          if(z===hi[k] ? (u[k]<z)===(v[k]<z) : (u[k]>z)===(v[k]>z))continue;
          const t=(z-u[k])/(v[k]-u[k]);
          cut.push([600+scale*(u[a]+t*(v[a]-u[a])-(lo[a]+hi[a])/2),
                    290-scale*(u[b]+t*(v[b]-u[b])-(lo[b]+hi[b])/2),
                    values[cell[i]]*(1-t)+values[cell[j]]*t]);
        }
        if(cut.length<3)continue;
        let x=0,y=0,m=0;
        for(const p of cut){x+=p[0]/cut.length;y+=p[1]/cut.length;m+=p[2]/cut.length}
        cut.sort((u,v)=>Math.atan2(u[1]-y,u[0]-x)-Math.atan2(v[1]-y,v[0]-x));
        const f=(m-low)/(high-low||1);
        ctx.fillStyle=ctx.strokeStyle="hsl("+(225-174*f)+",80%,"+(40+19*f)+"%)";
        ctx.beginPath();for(const p of cut)ctx.lineTo(p[0],p[1]);
        ctx.closePath();ctx.fill();ctx.stroke();
      }
    }
    normal.onchange=depth.oninput=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(draw)};
    draw();
  })();
  </script></section>`;
}
