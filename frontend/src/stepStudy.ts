import {downloadBlob} from "./archive";
import type {StepSolid} from "./stepBoxes";

export type StepSettings = {
  spacing:number; curvature:number; tolerance:number; bonds:string;
  heat:boolean; axis:number; start:number; end:number; target:number; levels:number; k:number[];
};

export async function saveStudy(file:File, solids:StepSolid[], materials:string[], settings:StepSettings) {
  const reader=new FileReader();
  reader.onload=()=>{
    const study={format:"optifem-step/1",filename:file.name,source:reader.result,solids,materials,settings};
    downloadBlob(new Blob([JSON.stringify(study)],{type:"application/json"}),"assembly.ofstep");
  };
  reader.readAsDataURL(file);
}

export async function openStudy(file:File, choices:Record<string,string>) {
  if(file.size>12*1024*1024)throw Error("Choose a STEP study up to 12 MiB.");
  const data=JSON.parse(await file.text());
  const s:StepSettings=data?.settings;
  const valid=(n:number,lo:number,hi:number)=>Number.isFinite(n)&&n>=lo&&n<=hi;
  if(data?.format!=="optifem-step/1" || typeof data.source!=="string" || !/^data:[^,]*;base64,/.test(data.source) ||
    typeof data.filename!=="string" || !Array.isArray(data.solids) || !Array.isArray(data.materials) ||
    !s || !valid(s.spacing,1e-6,1e8) || !Number.isInteger(s.curvature) || !valid(s.curvature,8,96) ||
    !valid(s.tolerance,0.001,25) || typeof s.bonds!=="string" || s.bonds.length>1700 ||
    typeof s.heat!=="boolean" || ![0,1,2].includes(s.axis) || ![1,3,4].includes(s.levels) ||
    !valid(s.start,0,1e6) || !valid(s.end,0,1e6) || !valid(s.target,0.001,25) ||
    !Array.isArray(s.k) || !valid(s.k.length,1,24) || s.k.length!==data.materials.length ||
    s.k.length!==data.solids.length || !s.k.every(k=>valid(k,1e-9,1e9)))throw Error("Invalid STEP study settings.");
  const materials:string[]=data.materials.map((name:string)=>{
    const matches=Object.entries(choices).filter(([,label])=>name===label);
    if(matches.length!==1)throw Error("Open a project with the same unique material names first.");
    return matches[0][0];
  });
  const bytes=Uint8Array.from(atob(data.source.slice(data.source.indexOf(",")+1)),c=>c.charCodeAt(0));
  return {file:new File([bytes],data.filename),materials,settings:s,solids:data.solids};
}
