import {downloadBlob} from "./archive";
import type {StepSolid} from "./stepBoxes";

export const basicFit={profile:0,rim:0,trim:0,passes:1,verification:"sampled",witness:0};
type Fit=typeof basicFit & {gap?:number;optimize?:number};

function validFit(f:Fit) {
  const count=(n:number,lo:number,hi:number)=>Number.isInteger(n)&&n>=lo&&n<=hi;
  return f && Object.keys(f).every(k=>Object.hasOwn(basicFit,k)||k==="gap"||k==="optimize") &&
    (f.gap===undefined||count(f.gap,0,6))&&(f.optimize===undefined||count(f.optimize,0,5)) &&
    count(f.profile,0,12)&&count(f.rim,0,100)&&count(f.trim,0,24)&&count(f.passes,1,3)&&
    ["sampled","intersections","strict"].includes(f.verification)&&Number.isFinite(f.witness)&&f.witness>=0&&f.witness<=1e10;
}

export type Aperture={center:[number,number,number];area:number};
export function resolvePorts(faces:Aperture[], patches:Aperture[]){
  const indices:number[]=[];
  for(const face of faces){
    const hits=patches.flatMap((p,i)=>Math.abs(p.area-face.area)<=1e-6*face.area &&
      Math.hypot(...p.center.map((v,k)=>v-face.center[k]))<1e-5*Math.sqrt(face.area)?[i]:[]);
    if(hits.length!==1||indices.includes(hits[0]))return null;
    indices.push(hits[0]);
  }
  return indices;
}

export type StepSettings = {
  device?:{
    analysis:string;faces:Aperture[];part:number;inlet:string;outlet:string;
    wavelength:number;index:number;mode:number;density:number;viscosity:number;speed:number;
    young:number;poisson:number;traction:number;frequency:number;loss:number;order:number;massDensity:number;
  };
  fit?:Fit;
  spacing:number; curvature:number; tolerance:number; bonds:string;
  heat:boolean; axis:number; start:number; end:number; target:number; levels:number; k:number[];
};

export async function saveStudy(file:File, solids:StepSolid[], materials:string[], settings:StepSettings) {
  const reader=new FileReader();
  reader.onload=()=>{
    // Older readers ignore unknown settings. A new format prevents them
    // opening a strict study and silently running a sampled fit.
    const study={format:settings.device?"optifem-step/3":"optifem-step/2",filename:file.name,source:reader.result,solids,materials,settings};
    downloadBlob(new Blob([JSON.stringify(study)],{type:"application/json"}),"assembly.ofstep");
  };
  reader.readAsDataURL(file);
}

export async function openStudy(file:File, choices:Record<string,string>) {
  if(file.size>12*1024*1024)throw Error("Choose a STEP study up to 12 MiB.");
  const data=JSON.parse(await file.text());
  const s:StepSettings=data?.settings;
  const valid=(n:number,lo:number,hi:number)=>Number.isFinite(n)&&n>=lo&&n<=hi;
  const legacy=data?.format==="optifem-step/1";
  const device=data?.format==="optifem-step/3";
  if((!legacy && !device && data?.format!=="optifem-step/2") || typeof data.source!=="string" || !/^data:[^,]*;base64,/.test(data.source) ||
    typeof data.filename!=="string" || !Array.isArray(data.solids) || !Array.isArray(data.materials) ||
    !s || (legacy ? s.fit!==undefined : !s.fit || !validFit(s.fit)) || !valid(s.spacing,1e-6,1e8) || !Number.isInteger(s.curvature) || !valid(s.curvature,8,96) ||
    !valid(s.tolerance,0.001,25) || typeof s.bonds!=="string" || s.bonds.length>1700 ||
    typeof s.heat!=="boolean" || ![0,1,2].includes(s.axis) || ![1,3,4].includes(s.levels) ||
    !valid(s.start,0,1e6) || !valid(s.end,0,1e6) || !valid(s.target,0.001,25) ||
    !Array.isArray(s.k) || !valid(s.k.length,1,24) || s.k.length!==data.materials.length ||
    s.k.length!==data.solids.length || !s.k.every(k=>valid(k,1e-9,1e9)))throw Error("Invalid STEP study settings.");
  const d=s.device;
  if(device!==!!d || (d && (
    !["ports","flow","static","modes","harmonic"].includes(d.analysis) ||
    ![d.inlet,d.outlet].every(v=>typeof v==="string"&&/^[xyz]_(min|max)$/.test(v)) ||
    !Number.isInteger(d.part)||!valid(d.part,1,s.k.length)||
    !valid(d.wavelength,1e-6,1e8)||!valid(d.index,.01,100)||!Number.isSafeInteger(d.mode)||d.mode<1||
    !valid(d.density,1e-9,1e6)||!valid(d.viscosity,1e-10,1e6)||!valid(d.speed,1e-10,1e3)||
    !valid(d.young,1e-6,1e5)||!valid(d.poisson,-.99,.499)||!valid(d.traction,-1e6,1e6)||
    !valid(d.frequency,1e-6,1e15)||!valid(d.loss,1e-8,1)||!Number.isInteger(d.order)||!valid(d.order,1,8)||
    !valid(d.massDensity,1e-9,1e6)||!Array.isArray(d.faces)||d.faces.length>6||
    !d.faces.every(p=>p&&Number.isFinite(p.area)&&p.area>0&&Array.isArray(p.center)&&p.center.length===3&&p.center.every(Number.isFinite))
  )))throw Error("Invalid STEP physics or aperture settings.");
  const materials:string[]=data.materials.map((name:string)=>{
    const matches=Object.entries(choices).filter(([,label])=>name===label);
    if(matches.length!==1)throw Error("Open a project with the same unique material names first.");
    return matches[0][0];
  });
  const bytes=Uint8Array.from(atob(data.source.slice(data.source.indexOf(",")+1)),c=>c.charCodeAt(0));
  return {file:new File([bytes],data.filename),materials,settings:s,solids:data.solids};
}
