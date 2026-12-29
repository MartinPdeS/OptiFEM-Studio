import { projectField } from "./results/electromagnetics";
import { phaseSamples } from "./fieldScale";
import type { Scalar, Volume, VolumeResult } from "./solid";
import { isosurface } from "./volumeView";

export function waveComponents(fields: Scalar[]) {
  const components = [];
  for (const name of ["Ex","Ey","Ez","Hx","Hy","Hz"]) {
    const real = fields.find(f => f.name === "Re "+name);
    const imag = fields.find(f => f.name === "Im "+name);
    if (!real || !imag || real.unit !== imag.unit || real.values.length !== imag.values.length) continue;
    const peak = real.values.reduce((m,v,i)=>Math.max(m,Math.hypot(v,imag.values[i])),0);
    if (peak > 0) components.push({name, real, imag, peak});
  }
  // Prefer the strongest electric component. E and H have different units.
  return components.sort((a,b)=>a.name[0]===b.name[0] ? b.peak-a.peak : a.name[0]==="E" ? -1 : 1);
}

type Component = ReturnType<typeof waveComponents>[number];

export function signedSurfaces(mesh:VolumeResult, component:Component, degrees:number, fraction:number) {
  const values = phaseSamples(component.real.values,component.imag.values,degrees);
  // One fixed reference over a full cycle, including instants with no crossings.
  return [-1,1].map(sign=>{
    const level = sign*fraction*component.peak;
    return {level,...isosurface(mesh.points,mesh.cells,values,level)};
  });
}

export type WaveSettings = {
  component?: string;
  strength?: boolean;
  scattering?: boolean;
  scatteringFlow?: boolean;
  scatteringCloud?: boolean;
  lineDensity?: number;
  lineWidth?: number;
  flow?: boolean;
  degrees?: number;
  level?: number;
  cutoff?: number;
};

export function validWaveSettings(value: WaveSettings) {
  return !!value && typeof value==="object" && !Array.isArray(value) &&
    (value.component===undefined || typeof value.component==="string" && /^[EH][xyz]$/.test(value.component)) &&
    [value.strength,value.flow,value.scattering,value.scatteringFlow,value.scatteringCloud].every(v=>v===undefined || typeof v==="boolean") &&
    (value.lineDensity===undefined || [4,6,9].includes(value.lineDensity)) &&
    (value.lineWidth===undefined || Number.isInteger(value.lineWidth) && value.lineWidth>=25 && value.lineWidth<=200) &&
    [value.degrees,value.level,value.cutoff].every((v,i)=>v===undefined ||
      Number.isInteger(v) && v>=(i===1?1:0) && v<=(i===0?359:99));
}

// The TEM input is 1 V/m along y at z = -L/2. All lengths here are in µm.
export function temReference(model:Volume, result:VolumeResult) {
  if (model.physics!=="wave" || model.guidedMode) return;
  const beta=2*Math.PI*model.bg.n/model.wavelength;
  if (!Number.isFinite(beta) || beta<=0) return;
  const layers=model.items.filter(item=>item.op==="layer");
  const contrast=layers.map(({mat})=>mat.n!==model.bg.n || mat.loss!==0);
  const homogeneous=!result.labels.some(label=>label>0 && contrast[label-1]);
  // Uniform transverse layers cannot redirect a normally incident TEM wave sideways.
  // Never infer that symmetry from a coarse mesh that may have missed a feature.
  const layered=!homogeneous && model.items.every(item=>item.op==="layer" && item.kind==="box" &&
    !item.angle && !item.edgeFeature && [0,1].every(k=>item.size[k]>=model.size[k]+2*Math.abs(item.center[k])));
  // Peak phasor amplitude 1 V/m, nonmagnetic background. Match OptiFEM's Z₀.
  return {beta, homogeneous, layered, incidentPower:model.bg.n/(2*376.730313668)};
}

// Normalize all three components by the same positive incident flux.
// In a full-width stack the transverse components vanish by symmetry.
// Project onto z before tracing so tiny transverse mesh errors cannot steer lines.
export function redistributedPower(mesh:VolumeResult, rows:number[][], incidentPower:number, layered=false) {
  const total=projectField(mesh,rows,"Power flow",{quantity:"S",axis:"z",display:"Real"},0);
  const factor=100/incidentPower;
  return {
    name:"ΔSz",unit:"%",
    vectors:total.vectors!.map(([x,y,z]):[number,number,number]=>[layered?0:x*factor,layered?0:y*factor,(z-incidentPower)*factor]),
    values:total.values.map(z=>(z-incidentPower)*factor),
  };
}

// Complex reference subtraction at cell centroids, before squaring or
// nodal averaging. Return only E components for the intensity projection.
export function scatteredElectric(mesh:VolumeResult, rows:number[][], beta:number, lengthZ:number) {
  return mesh.cells.map((cell,i)=>{
    const z=cell.reduce((sum,node)=>sum+mesh.points[node][2],0)/4;
    const phase=beta*(z+lengthZ/2);
    const [x,y,zField,u,v,w]=rows[i];
    return [x,y-Math.cos(phase),zField,u,v-Math.sin(phase),w];
  });
}
