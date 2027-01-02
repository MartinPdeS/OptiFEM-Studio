import studyLimits from "../../optifem_studio/limits.json";
import { pattern } from "./inspection";
import type { Project, Point } from "./model";
import type { Volume } from "./solid";
import { expressions, parseQuantity } from "../vendor/scientific-studio";

export type Model = Project | Volume;
export type Relation = "Equal size" | "Align centers" | "Mirror center" | "Gap";
export const axes = ["x", "y", "z"] as const;
type Property = "size" | "center";
const lengths = ["w", "h"] as const;
const positions = ["x", "y"] as const;

// Geometry is stored in µm in both archive formats. Keep their layouts at this boundary.
export function geometry(model: Model, index: number) {
  const part = model.items[index];
  const round = (model.format===3 && !!model.items[index]?.revolved) || part?.kind === "circle" || part?.kind === "sphere" || part?.kind === "cylinder";
  const available = model.format === 2 ? [0, 1] : [0, 1, 2];
  const sizeAxes = round ? (part.kind === "cylinder" || (model.format===3 && model.items[index]?.revolved) ? [0, 2] : [0]) : available;
  const size = model.format === 2 ? [(model.items[index] ?? model).w, (model.items[index] ?? model).h]
    : (model.items[index] ?? model).size;
  const center = model.format === 2 ? index < 0 ? [0, 0] : [model.items[index].x, model.items[index].y]
    : model.items[index]?.center ?? [0, 0, 0];
  const fields = (["size", "center"] as const).flatMap(property =>
    (property === "size" ? sizeAxes : part ? available : []).map(axis => {
      const label = property === "center" ? "Center " + axes[axis] : round && axis === 0 ? "Diameter" :
        model.format === 2 ? ["Width", "Height"][axis] : "Size " + axes[axis];
      let source;
      if (model.format === 2) {
        const key = property === "size" ? lengths[axis] : positions[axis];
        source = index < 0 ? model.domainBindings?.[lengths[axis]] : model.items[index].bind?.[key];
      } else {
        source = property === "size" ? (model.items[index] ?? model).bindings?.[axis] : model.items[index].centerBindings?.[axis];
      }
      return {property, axis, label, value: (property === "size" ? size : center)[axis], source: source ?? ""};
    }));
  return { fields, size, center };
}

// Called on a private model draft by both solvers, the preview and the editors.
export function resolveGeometry(model: Model) {
  if (model.parameters !== undefined && (typeof model.parameters !== "string" || model.parameters.length > 4096))
    throw Error("Invalid parameter definitions.");
  const {length} = expressions(model.parameters ?? "");
  for (let index = -1; index < model.items.length; index++) {
    const item = model.items[index];
    if (model.format === 3) {
      const body = model.items[index];
      const bindings = (body ?? model).bindings;
      const centers = body?.centerBindings;
      for (const links of [bindings, centers]) {
        if (links !== undefined && (!Array.isArray(links) || links.length !== 3 || !links.every(s => typeof s === "string")))
          throw Error("Invalid geometry bindings.");
      }
      if (!bindings && !centers) continue;
    } else if (!(index < 0 ? model.domainBindings : model.items[index].bind)) {
      if (item?.kind === "circle") item.h = item.w;
      continue;
    }
    for (const {property, axis, source} of geometry(model, index).fields) {
      if (!source.trim()) continue;
      const value = length(source);
      if (model.format === 3) {
        if (property === "size" && (value < 0.001 || value > studyLimits.maxLengthUm)) throw Error("Enter a size from 1 nm to 2 km.");
        const part = model.items[index];
        const vector = property === "size" ? (part ?? model).size : part.center;
        vector[axis] = value;
      } else if (index < 0) {
        if (value < 0.001 || value > studyLimits.maxLengthUm) throw Error("Domain dimensions must be 1 nm to 2 km.");
        model[lengths[axis]] = value;
      } else {
        if (property === "size" && value <= 0) throw Error("Lengths must be positive");
        model.items[index][property === "size" ? lengths[axis] : positions[axis]] = value;
      }
    }
    if (item?.kind === "circle") item.h = item.w;
    if (item?.kind === "cylinder" || item?.kind === "sphere") {
      item.size[1] = item.size[0];
      if (item.kind === "sphere") item.size[2] = item.size[0];
    }
  }
  if(model.format!==3 || model.patterns===undefined) return;
  if(!Array.isArray(model.patterns)||model.patterns.length>23) throw Error("Invalid array history.");
  const consumed = new Set<string>();
  for (const feature of model.patterns) {
    const {seed,members,columns,rows,dx,dy,circular,cx,cy,mirror} = feature;
    if(typeof seed!=="string" || !Array.isArray(members) || !members.length || members.length>23 ||
       members.some(id=>typeof id!=="string"||consumed.has(id)) || new Set([seed,...members]).size!==members.length+1 ||
       typeof circular!=="boolean" || ![columns,rows].every(n=>Number.isInteger(n)&&n>=1&&n<=24) ||
       ![dx,dy,cx,cy].every(Number.isFinite) || (mirror!==undefined && (!mirror||![0,1,2].includes(mirror.axis)||!Number.isFinite(mirror.offset))))
      throw Error("Invalid linked array parameters.");
    const targets = [seed,...members].map(id=>{
      const matches=model.items.filter(body=>body.selectionId===id);
      if(matches.length!==1) throw Error("Detach the linked array in Feature history before deleting a member.");
      return matches[0];
    });
    const [source,...copies]=targets;
    const items=model.items.filter(item=>!copies.includes(item));
    const result=pattern({...model,items},items.indexOf(source),columns,rows,dx,dy,circular,[cx,cy],mirror);
    if(result.error||result.copies.length!==members.length) throw Error(result.error||"Invalid linked array count.");
    consumed.add(seed);
    copies.forEach((body,i)=>{
      consumed.add(members[i]);
      const {name,selectionId,mat,medium,folder,op,meshSize}=body;
      model.items[model.items.indexOf(body)]={...result.copies[i],name,selectionId,mat,medium,folder,op,meshSize};
    });
  }
}

export function stretchFace(center: number, size: number, sign: number, travel: number, domain: number, minimum: number, limit = Infinity) {
  const anchor = center - sign * size / 2;
  const maximum = Math.min(domain / 2 - sign * anchor, limit);
  if (maximum <= 0) return {size, center};
  const extent = Math.min(maximum, Math.max(minimum, size + travel));
  return {size: extent, center: anchor + sign * extent / 2};
}

export function bindDimension(model: Model, index: number, property: Property, axis: number, source: string) {
  if (!Number.isInteger(axis) || axis < 0 || axis >= model.format ||
      (index !== -1 && !model.items[index]) || (index === -1 && property === "center"))
    throw Error("Choose a valid geometry dimension.");
  if (model.format === 2) {
    if (index < 0) (model.domainBindings ??= {})[lengths[axis]] = source;
    else (model.items[index].bind ??= {})[property === "size" ? lengths[axis] : positions[axis]] = source;
  } else if (property === "size") {
    ((model.items[index] ?? model).bindings ??= ["", "", ""])[axis] = source;
  } else (model.items[index].centerBindings ??= ["", "", ""])[axis] = source;
}

export function dimensionInput(text: string, parameters = "") {
  const source = text.trim();
  const literal = parseQuantity(source, "µm", "µm");
  if (Number.isFinite(literal)) return {value: literal, source: ""};
  return {value: expressions(parameters).length(source), source};
}

// Compile relationships to ordinary named dimensions so sweeps, extrusion and saved
// projects all use the same expressions, without references to mutable item indices.
export function constrain<T extends Model>(model: T, target: number, reference: number, axis: number, relation: Relation, gap = "") {
  const next = structuredClone(model);
  resolveGeometry(next);
  const part = next.items[target], other = next.items[reference];
  if (!part || !other || target === reference || !Number.isInteger(axis) || axis < 0 || axis >= model.format)
    throw Error("Choose two different parts and an available axis.");
  if (("locked" in part && part.locked) || ("locked" in other && other.locked)) throw Error("Unlock the parts first.");
  if (relation === "Gap" && [part, other].some(item => ("angle" in item && item.angle) || item.op !== "layer"))
    throw Error("Gap needs unrotated layers.");
  const vars = expressions(next.parameters ?? "");
  const used = new Set(vars.vars.keys());
  function link(index: number, property: Property) {
    const fields = geometry(next, index).fields;
    const field = fields.find(f => f.property === property && f.axis === axis) ?? fields[0];
    if (field.source.trim()) return "(" + field.source + ")";
    const base = property + "XYZ"[field.axis] + "_" + (index + 1);
    let name = base;
    for (let n = 2; used.has(name); n++) name = base + "_" + n;
    used.add(name);
    next.parameters = ((next.parameters ?? "").trim() + "\n" + name + " = " + field.value + " µm").trim();
    bindDimension(next, index, property, field.axis, name);
    return name;
  }
  const property = relation === "Equal size" ? "size" : "center";
  const fields = geometry(next, target).fields;
  const field = fields.find(f => f.property === property && f.axis === axis) ?? fields[0];
  if (field.source.trim()) throw Error("Clear the existing " + field.label + " expression first.");
  let source = link(reference, property);
  if (relation === "Mirror center") source = "-" + source;
  if (relation === "Gap") {
    const distance = dimensionInput(gap, next.parameters);
    if (distance.value < 0) throw Error("Enter a nonnegative gap.");
    const offset = distance.source || distance.value + " µm";
    const side = geometry(next, target).center[axis] < geometry(next, reference).center[axis] ? "-" : "+";
    source += " " + side + " ((" + link(reference, "size") + " + " + link(target, "size") + ") / 2 + (" + offset + "))";
  }
  if (source.length > 180 || (next.parameters?.length ?? 0) > 4096) throw Error("Shorten the expressions before linking.");
  bindDimension(next, target, property, field.axis, source);
  return next;
}

export { EditHistory } from "../vendor/scientific-studio";

// Recompute the footprint after dragging a vertex or edge in world coordinates.
// Retain the perimeter order so edge-based selections keep their identity.
export function polygonBounds(vertices:Point[]){
  const xs=vertices.map(v=>v[0]),ys=vertices.map(v=>v[1]);
  const w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys);
  const x=Math.min(...xs)+w/2,y=Math.min(...ys)+h/2;
  if(!w||!h||new Set(vertices.map(String)).size!==vertices.length)return;
  const points=vertices.map(([u,v])=>[(u-x)/w,(v-y)/h] as Point);
  let side=0;
  for(let i=0;i<points.length;i++){
    const [a,b]=points[i],[c,d]=points[(i+1)%points.length];
    for(const [u,v] of points){
      const cross=(c-a)*(v-b)-(d-b)*(u-a);
      if(Math.abs(cross)<1e-12)continue;
      if(side&&side!==Math.sign(cross))return;
      side=Math.sign(cross);
    }
  }
  if(side)return {x,y,w,h,points};
}


// Resolve an existing selection only when the target is unambiguous.
export function restoredSelection(previous:Model,next:Model,selected:number){
  const before=previous.items[selected];
  if(!before)return -1;
  const matches=next.items.flatMap((item,i)=>item.name===before.name&&item.kind===before.kind?[i]:[]);
  return matches.length===1?matches[0]:-1;
}

// Resolve on a private copy. Frozen ordinals keep bindings stable when parts are reordered.
export function selectionDraft(model:Model, members:number[], name:string, dimension:string, formula:string){
  const next=structuredClone(model);
  const title=name.trim();
  if(!title || title.length>100 || !members.length || new Set(members).size!==members.length)
    throw Error("Name the selection and choose at least one part.");
  for(const [ordinal,i] of members.entries()){
    const item=next.items[i];
    if(!item) throw Error("Choose existing parts.");
    item.folder=title;
    if(!dimension)continue;
    if("locked" in item && item.locked)throw Error("Unlock "+item.name+" before binding dimensions.");
    const field=geometry(next,i).fields.find(f=>f.property+f.axis===dimension);
    if(!field || !formula.trim())throw Error("Choose a shared dimension and enter a length expression.");
    bindDimension(next,i,field.property,field.axis,formula.replaceAll("$i",String(ordinal)));
  }
  resolveGeometry(next);
  return next;
}
