import { polygonBounds } from "./geometry";
import { blank, item, parse, type Point } from "./model";

// Retain physical dimensions. Reject unsupported geometry rather than silently
// dropping a layer, flattening curves, or assuming a drawing unit.
export async function importLayout(file: File) {
  if (file.size > 2_000_000) throw Error("Use a layout under 2 MB.");
  const parts: { points: Point[]; layer: string; radius?: number }[] = [];
  let scale = 0;
  if (/\.dxf$/i.test(file.name)) {
    const lines = (await file.text())
      .trim()
      .split(/\r?\n/)
      .map((s) => s.trim());
    const units = lines.indexOf("$INSUNITS");
    const factor: Record<number, number> = { 1: 25400, 4: 1000, 5: 10000, 6: 1e6, 12: 0.001, 13: 1 };
    if (units < 1 || lines[units + 1] !== "70" || !(scale = factor[+lines[units + 2]]))
      throw Error("Set DXF drawing units to inches, m, cm, mm, µm or nm.");
    let i = lines.findIndex((v, i) => v === "ENTITIES" && lines[i - 1] === "2" && lines[i - 2] === "SECTION");
    if (i < 0) throw Error("Missing DXF entities.");
    i++;
    while (i < lines.length && lines[i + 1] !== "ENDSEC") {
      const kind = lines[i + 1];
      if (lines[i] !== "0" || !["CIRCLE", "LWPOLYLINE"].includes(kind))
        throw Error("Use only circles and closed straight DXF polylines.");
      i += 2;
      const values = new Map<string, string[]>();
      while (i < lines.length && lines[i] !== "0") {
        const code = lines[i];
        if (!values.has(code)) values.set(code, []);
        values.get(code)!.push(lines[i + 1]);
        i += 2;
      }
      const xs = values.get("10") ?? [],
        ys = values.get("20") ?? [];
      if (
        xs.length !== ys.length ||
        xs.length > 16 ||
        !xs.length ||
        ["42", "210", "220", "30", "38", "39", "40", "41", "43"].some(
          (k) => !(kind === "CIRCLE" && k === "40") && values.get(k)?.some((v) => +v !== 0),
        ) ||
        values.get("230")?.some((v) => +v !== 1)
      )
        throw Error("Use planar XY profiles without bulges, thickness or width.");
      const points = xs.map((x, j) => [+x, +ys[j]] as Point);
      const layer = values.get("8")?.[0] ?? "0";
      if (kind === "CIRCLE") {
        const radius = Number(values.get("40")?.[0]);
        if (!(radius > 0) || xs.length !== 1) throw Error("Invalid circle.");
        parts.push({ points, layer, radius });
      } else {
        if (!(Number(values.get("70")?.[0]) & 1) || Number(values.get("90")?.[0]) !== xs.length)
          throw Error("Close every polyline before importing.");
        parts.push({ points, layer });
      }
    }
    if (lines[i + 1] !== "ENDSEC") throw Error("Incomplete DXF section.");
  } else {
    const data = new DataView(await file.arrayBuffer());
    let structures = 0,
      layer = -1,
      polygon = false,
      ended = false;
    for (let i = 0; i < data.byteLength; ) {
      const size = data.getUint16(i),
        code = data.getUint8(i + 2);
      if (size < 4 || size % 2 || i + size > data.byteLength || ended) throw Error("Invalid GDSII record.");
      if (code === 3 && size === 20) {
        // GDSII base-16 real, second value in metres per database unit.
        const first = data.getUint8(i + 12);
        let mantissa = 0;
        for (let j = 13; j < 20; j++) mantissa = 256 * mantissa + data.getUint8(i + j);
        scale = mantissa * 16 ** (first - 64 - 14) * 1e6;
        if (first >= 128 || !(scale > 0)) throw Error("Invalid GDSII units.");
      } else if (code === 5) structures++;
      else if (code === 8) {
        polygon = true;
        layer = -1;
      } else if (code === 13 && size === 6) layer = data.getUint16(i + 4);
      else if (code === 16) {
        if (!polygon || layer < 0 || (size - 4) % 8 || size > 140)
          throw Error("Use GDSII boundaries with 3–16 corners.");
        const points: Point[] = [];
        for (let j = i + 4; j < i + size; j += 8) points.push([data.getInt32(j), data.getInt32(j + 4)]);
        const last = points.pop();
        if (!points.length || last?.[0] !== points[0][0] || last?.[1] !== points[0][1])
          throw Error("Unclosed GDSII boundary.");
        parts.push({ points, layer: String(layer) });
        polygon = false;
      } else if (code === 4) ended = true;
      else if (![0, 1, 2, 6, 7, 14, 17, 43, 44].includes(code))
        throw Error("Flatten the GDSII layout to a single cell of boundaries.");
      i += size;
    }
    if (!ended || polygon || structures !== 1 || !scale)
      throw Error("Use a single complete GDSII structure with units.");
  }
  if (!parts.length || parts.length > 24) throw Error("Use 1–24 profiles.");
  const model = blank();
  model.name = file.name.slice(0, 64);
  for (const { points, layer, radius = 0 } of parts) {
    const xs = points.map((v) => v[0]),
      ys = points.map((v) => v[1]);
    const w = Math.max(...xs) - Math.min(...xs) + 2 * radius,
      h = Math.max(...ys) - Math.min(...ys) + 2 * radius;
    const x = Math.min(...xs) - radius + w / 2,
      y = Math.min(...ys) - radius + h / 2;
    if (![x, y, w, h, scale].every(Number.isFinite) || Math.min(w, h) * scale < 1e-6)
      throw Error("Invalid layout extent.");
    const normalized: Point[] = radius ? [] : points.map(([u, v]) => [(u - x) / w, (v - y) / h]);
    if (!radius) {
      const signs = new Set<number>();
      normalized.forEach(([a, b], j) => {
        const [c, d] = normalized[(j + 1) % points.length];
        for (const [u, v] of normalized) {
          const cross = (c - a) * (v - b) - (d - b) * (u - a);
          if (Math.abs(cross) > 1e-12) signs.add(Math.sign(cross));
        }
      });
      if (signs.size !== 1 || new Set(points.map((v) => v.join(","))).size !== points.length)
        throw Error("Use convex profiles in perimeter order.");
    }
    const rectangle =
      normalized.length === 4 && normalized.every(([a, b]) => Math.abs(a) === 0.5 && Math.abs(b) === 0.5);
    const shape = item(
      model,
      radius ? "circle" : rectangle ? "rectangle" : "polygon",
      x * scale,
      y * scale,
      w * scale,
      h * scale,
      rectangle ? [] : normalized,
    );
    shape.name = "Layer " + layer.slice(0, 24) + " · " + (model.items.length + 1);
    model.items.push(shape);
  }
  for (const [key, extent] of [
    ["x", "w"],
    ["y", "h"],
  ] as const) {
    const low = Math.min(...model.items.map((s) => s[key] - s[extent] / 2)),
      high = Math.max(...model.items.map((s) => s[key] + s[extent] / 2));
    model[extent] = Math.max(0.001, 1.2 * (high - low));
    for (const shape of model.items) shape[key] -= (high + low) / 2;
  }
  if (Math.max(model.w, model.h) > 1e5) throw Error("Layout exceeds Studio's domain size.");
  return parse(model);
}

// Single-structure GDSII boundaries. Keep the same supported subset as the importer.
export function exportLayout(model:ReturnType<typeof blank>) {
  const bytes:number[]=[];
  function record(type:number,format:number,data:number[]=[]){
    const length=data.length+4;
    bytes.push(length>>8,length&255,type,format,...data);
  }
  function real(value:number){
    const exponent=Math.floor(Math.log(value)/Math.log(16))+1;
    let fraction=value/16**exponent;
    const result=[64+exponent];
    for(let i=0;i<7;i++){
      fraction*=256;
      result.push(Math.floor(fraction));
      fraction-=Math.floor(fraction);
    }
    return result;
  }
  const now=new Date();
  const timestamp=[now.getUTCFullYear(),now.getUTCMonth()+1,now.getUTCDate(),now.getUTCHours(),now.getUTCMinutes(),now.getUTCSeconds()].flatMap(n=>[n>>8,n&255]);
  record(0,2,[2,88]);
  record(1,2,[...timestamp,...timestamp]);
  record(2,6,[...new TextEncoder().encode("OPTIFEM\0")]);
  record(3,5,[...real(.001),...real(1e-9)]);
  record(5,2,[...timestamp,...timestamp]);
  record(6,6,[...new TextEncoder().encode("MAIN")]);
  if(!model.items.length||model.items.length>24)throw Error("Export 1–24 profiles.");
  model.items.forEach((shape,i)=>{
    if(shape.hidden||shape.op!=="layer"||!["rectangle","polygon"].includes(shape.kind))
      throw Error("GDSII export needs visible, independent rectangles or straight polygons.");
    const layer=Number(shape.name.match(/^Layer (\d+) ·/)?.[1]??i+1);
    if(layer>65535)throw Error("GDSII layer outside 0–65535.");
    const outline=shape.kind==="polygon"?shape.points:[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
    const points=outline.map(([u,v])=>[Math.round(1000*(shape.x+u*shape.w)),Math.round(1000*(shape.y+v*shape.h))]);
    if(!polygonBounds(points as Point[]))throw Error("Use distinct convex boundaries on the 1 nm GDSII grid.");
    record(8,0); record(13,2,[layer>>8,layer&255]); record(14,2,[0,0]);
    record(16,3,[...points,points[0]].flat().flatMap(v=>{
      if(!Number.isSafeInteger(v)||v< -2147483648||v>2147483647)throw Error("Coordinates outside GDSII range.");
      return [v>>>24,v>>>16&255,v>>>8&255,v&255];
    }));
    record(17,0);
  });
  record(7,0); record(4,0);
  return new Uint8Array(bytes);
}
