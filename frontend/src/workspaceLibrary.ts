import {palettes} from "./fieldScale";
import { parse, type Project } from "./model";
import { parseVolume, type BoundaryTarget, type Volume } from "./solid";
import type { SectionState, VolumeState } from "./archive";

type Model = Project | Volume;
const common = ["physics","analysis","equations","fieldSystem","transient","feedback","ramPercent","adaptiveLevels","adaptiveTarget"];
const section = [...common,"study","bc","composition","flow","coupling","bend","qualityPasses","adaptiveMesh","featureResolution","layerGrading","workbench"];
const volume = [...common,"savedDrive","driveHistory","solid","fluid","thermalLoad","structural","contacts","voltage","temperature","sink","electrodes",
  "grid","workers","compute","linearSolver","order","ac","irradiance","opticalFeedback","topology","complianceLoad","maxMinutes",
  "angles","waveSteps","ellipticity","shell","pml","twoPort","guidedMode","portSweep","portFaces","portPatches","modeMix","wavelength",
  "particleForces","featureSizing","wallLayers","hp","turbofan"];

export type Setup = {name:string; format:2|3; domain:string; inputs:Record<string,unknown>};
export type PlotGroup = {name:string; field:string; unit:string} & (
  {format:2; palette:SectionState["palette"]; overlay:boolean; contours:boolean; outlines:boolean; vectors:boolean;
    smooth:boolean; flow:boolean; texture:boolean; log:boolean; bounds:SectionState["bounds"]} |
  {format:3; visual:import("./Visualization").Visual; stageRows:string; airflow:boolean; view:string; axis:number; position:number; level:number; options:VolumeState["options"];
    manual:boolean; low:number; high:number; log:boolean; crop:VolumeState["crop"]});
export type Surface = {name:string; target:BoundaryTarget; domain:string};
export type Rule = {name:string; property:"name"|"kind"|"folder"|"op"; match:string};
export function members(model:Model,rule:Rule) {
  return model.items.flatMap((item,i)=>{
    const value=item[rule.property] ?? "";
    return (rule.property==="name" ? value.toLowerCase().includes(rule.match.toLowerCase()) : value===rule.match) ? [i] : [];
  });
}
export type WorkspaceLibrary = {rules:Rule[];setups:Setup[]; plots:PlotGroup[]; surfaces:Surface[]};
export const emptyLibrary:WorkspaceLibrary = {rules:[],setups:[], plots:[], surfaces:[]};

export function domainKey(model:Model) {
  return model.format===2 ? "section" : model.hardware ?? model.windTunnel ?? "volume";
}

// Retain live geometry and materials. Copy only explicitly study-owned properties.
export function captureSetup(model:Model, name:string):Setup {
  const keys = model.format===2 ? section : volume;
  const inputs = Object.fromEntries(Object.entries(model).filter(([key])=>keys.includes(key)));
  return {name,format:model.format,domain:domainKey(model),inputs:structuredClone(inputs)};
}

export function applySetup(model:Model, setup:Setup):Model {
  if (setup.format!==model.format || setup.domain!==domainKey(model)) throw Error("The study belongs to another geometry.");
  const draft = structuredClone(model);
  for (const key of model.format===2 ? section : volume) {
    if (Object.hasOwn(setup.inputs,key)) Object.assign(draft,{[key]:structuredClone(setup.inputs[key])});
    else Reflect.deleteProperty(draft,key);
  }
  if (draft.format===2) {
    delete draft.adaptiveStrips;
    return parse(draft);
  }
  delete draft.bisections;
  for (const target of Object.values(draft.contacts ?? {})) {
    if (typeof target==="object" && "body" in target && target.bodyId) {
      const match = draft.items.find(item=>item.selectionId===target.bodyId);
      if (match) target.body=match.name;
    }
  }
  return parseVolume(draft);
}

export function checkLibrary(library:WorkspaceLibrary, model:Model) {
  for (const rows of [library.setups,library.plots,library.surfaces,library.rules]) {
    if (!Array.isArray(rows) || rows.length>24 || rows.some(row=>!row || typeof row.name!=="string" || !row.name.trim() || row.name.length>64) ||
      new Set(rows.map(row=>row.name)).size!==rows.length) throw Error("Invalid workspace library.");
  }
  for(const entry of library.rules) {
    if(!["kind","name","folder","op"].includes(entry.property) || typeof entry.match!=="string" || !entry.match.trim())
      throw Error("Invalid selection rule.");
  }
  for(const entry of library.setups) {
    if (entry.format!==model.format || typeof entry.domain!=="string" || !entry.inputs || typeof entry.inputs!=="object" ||
        !Object.hasOwn(entry.inputs,"physics") || Object.keys(entry.inputs).some(key=>!(model.format===2 ? section : volume).includes(key)))
      throw Error("Invalid study setup.");
  }
  for (const entry of library.surfaces) {
    if (model.format!==3 || typeof entry.domain!=="string" || !entry.target) throw Error("Invalid named surface.");
    parseVolume({...model,contacts:{sink:entry.target}});
  }
  for(const plot of library.plots) {
    if (plot.format!==model.format || typeof plot.field!=="string" || typeof plot.unit!=="string" ||
      (plot.format===2 && ((plot.palette!=="Auto" && !Object.hasOwn(palettes,plot.palette)) ||
        (plot.bounds && (!Array.isArray(plot.bounds) || plot.bounds.length!==2 || !plot.bounds.every(Number.isFinite) || plot.bounds[1]<=plot.bounds[0])))) ||
      (plot.format===3 && (!plot.visual || !plot.options || ![0,1,2].includes(plot.axis) || ![plot.position,plot.level].every(Number.isFinite) ||
        !["Surface","Slice","Clip","Isosurface","Volume","Streamlines","Deformation","Wavefield"].includes(plot.view))))
      throw Error("Invalid plot group.");
  }
}
