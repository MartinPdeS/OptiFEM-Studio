import limits from "../../optifem_studio/limits.json";
import { detachObject } from "./fittedObject";
import { dimensions } from "./inspection";
import { assignVolume, catalog, materialStudy, unavailable } from "./materials/library";
import { assign, prepare } from "./project3";
import { body, parseVolume, type Vec, type Volume, type VolumeResult } from "./solid";

export type StepSolid = {
  name:string;
  volume:number;
  faces:number;
  center:Vec;
  box?: {center:Vec; size:Vec} | null;
};

// CAD integration can change the last bits of a centroid across platforms.
// Volume and editable boxes use µm, while inspection reports centroids in m.
export function sameStepSolids(current:StepSolid[], saved:StepSolid[]):boolean {
  const close=(a:number,b:number,scale:number)=>Number.isFinite(a) && Number.isFinite(b) &&
    Math.abs(a-b)<=1e-10*scale+32*Number.EPSILON*Math.max(Math.abs(a),Math.abs(b));
  const vector=(a:Vec,b:Vec,scale:number)=>Array.isArray(a) && Array.isArray(b) &&
    a.length===3 && b.length===3 && a.every((v,i)=>close(v,b[i],scale));
  const matches=(a:StepSolid,b:StepSolid)=>{
    if(!a || !b || a.name!==b.name || a.faces!==b.faces || !(a.volume>0 && b.volume>0) ||
       !close(a.volume,b.volume,a.volume))return false;
    const length=Math.cbrt(a.volume);
    if(!vector(a.center,b.center,length*1e-6))return false;
    if(!a.box || !b.box)return a.box===b.box;
    return vector(a.box.center,b.box.center,length) && vector(a.box.size,b.box.size,length) &&
      a.box.size.every((v,i)=>v>0 && close(v,b.box!.size[i],v));
  };
  // Assignments are positional. Never guess between indistinguishable parts.
  return Array.isArray(current) && Array.isArray(saved) && current.length>0 &&
    current.length<=24 && current.length===saved.length &&
    saved.every((b,i)=>matches(current[i],b) && !current.some((a,j)=>j!==i && matches(a,b)));
}

export function stepMaterials(project:Volume) {
  const study = materialStudy(project, []);
  return {
    ...Object.fromEntries((project.media ?? []).map(m => ["project:"+m.id, "Project · "+m.name])),
    ...Object.fromEntries(catalog.flatMap((m,i) =>
      project.equations || unavailable(m,study) ? [] : [["library:"+i, m.name]])),
  };
}

export function importBoxes(project:Volume, solids:StepSolid[], materials:string[], fit:boolean):Volume {
  if (!solids.length || solids.length + project.items.length > 24)
    throw Error("Keep at most 24 solids in the combined project.");
  if (Object.values(project.contacts ?? {}).some(c => typeof c === "object" && "meshId" in c))
    throw Error("Replace triangle contacts with named surfaces before adding solids.");
  if (fit && (project.items.length || project.bindings?.some(Boolean) || project.deposition))
    throw Error("Fit requires an empty domain without bound dimensions or a power map.");
  const p = prepare(structuredClone(project));
  detachObject(p);
  const study = materialStudy(p, []);
  const available = stepMaterials(p);
  delete p.bisections;
  const extent = [0,0,0] as Vec;
  for (const [i, solid] of solids.entries()) {
    const box = solid.box;
    if (!box || box.size.length !== 3 || box.center.length !== 3 ||
        !box.center.every(Number.isFinite) || !box.size.every(v => Number.isFinite(v) && v >= 1e-6 && v <= limits.maxLengthUm))
      throw Error("Solid "+(i+1)+" is not an editable axis-aligned box within Studio’s size limits.");
    const item = body("box", [...box.size]);
    item.center = [...box.center];
    item.selectionId = crypto.randomUUID();
    const leaf = solid.name.split("/").at(-1)?.trim().slice(0,60);
    const base = !leaf || leaf.startsWith("Open CASCADE STEP translator") ? "STEP box "+(i+1) : leaf;
    item.name = base;
    for (let n=2; p.items.some(other => other.name === item.name); n++) item.name = base+" · "+n;
    for (const other of p.items) {
      const span = dimensions(other);
      if (item.center.every((v,k) => 2*Math.abs(v-other.center[k]) < span[k]+item.size[k] -
          64*Number.EPSILON*Math.max(Math.abs(v),Math.abs(other.center[k]),span[k],item.size[k])))
        throw Error(item.name+" intersects the bounds of "+other.name+". Separate the solids or start with Blank volume.");
    }
    item.center.forEach((v,k) => { extent[k] = Math.max(extent[k], 2*Math.abs(v)+item.size[k]); });
    const selection = materials[i];
    if (!Object.hasOwn(available, selection)) throw Error("Choose a material for each solid.");
    const index = p.items.push(item)-1;
    if (selection.startsWith("project:")) assign(p,index,selection.slice(8));
    else {
      assign(p,index,p.background!);
      assignVolume(p,[index],catalog[Number(selection.slice(8))],study);
    }
  }
  if (fit) p.size = extent.map(v => Math.max(0.001,Math.min(limits.maxLengthUm, v*1.1))) as Vec;
  if (extent.some((v,i) => v > p.size[i]+1e-10 || (p.physics==="scattering" && v>=p.size[i])))
    throw Error("Boxes exceed the domain. Resize it or fit a blank volume.");
  const result = parseVolume(prepare(p));
  if (new Blob([JSON.stringify(result)]).size > 130000) throw Error("The combined project exceeds the model size limit.");
  return result;
}

// Labels count layers, not Boolean operands. Reject any dropped or clipped
// box before committing a single undoable change to the user's project.
export function checkBoxMesh(project:Volume, solids:StepSolid[], mesh:VolumeResult) {
  const first = 1 + project.items.filter(item => item.op === "layer").length;
  const volumes = new Float64Array(solids.length);
  mesh.labels.forEach((label,i) => {
    if (label >= first) volumes[label-first] += mesh.volumes[i];
  });
  solids.forEach(({volume},i) => {
    if (!(volume>0 && Number.isFinite(volume) && Math.abs(volumes[i]-volume) <= 1e-7*volume))
      throw Error("Mesh volume differs from STEP solid "+(i+1)+". Increase resolution and check dimensions.");
  });
}
