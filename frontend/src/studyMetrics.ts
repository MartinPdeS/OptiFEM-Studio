import type { Project } from "./model";
import type { Volume } from "./solid";
import { analyses } from "./physicsRegistry";

export function studyMetrics(base: Project | Volume) {
  const extra=base.fieldSystem?.stages.flat().map(row=>"Mean "+row.name+" ("+row.unit+")")??[];
  if(base.analysis)return [...analyses[base.analysis.kind].metrics,...extra, ...(base.format===3 && base.thermalLoad ? ["Peak temperature (K)"] : [])];
  if(base.format===3&&base.topology)return [...extra,"Compliance reduction (%)","Material fraction (%)","Seed gradient max absolute error",
    ...(base.physics==="heat"?["Peak temperature (K)","Thermal compliance (W K)"]:["Peak displacement (nm)","Compliance (J)"])];
  const known: string[] = [];
  if (base.equations) {
    for (const eq of base.equations) {
      known.push(`Mean ${eq.name} (${eq.unit})`);
      if (base.format === 3 && eq.drift[0] > 0) known.push(`Peak ${eq.name} at +X (${eq.unit})`);
    }
  }
  else if (base.format === 3) {
    if (base.physics === "wave"&&!base.guidedMode) known.push("Transmission", "Reflection", "Unreturned power (%)");
    if (base.physics === "wave"&&base.guidedMode) known.push("Transmission", "Reflection", ...(base.portFaces??[]).map(face=>"Outgoing "+face+" (W)"));
    if (base.physics === "fluid") known.push("Peak speed (m/s)", "Pressure span (Pa)", "Peak viscosity ratio", ...(base.fluid?.outlet ? ["Inflow (m³/s)","Outflow (m³/s)","Flux imbalance (%)"]:[]));
    if(base.physics==="fluid"&&base.fluid?.timeTolerance)known.push("Accepted steps","Maximum local velocity defect");
    if(base.physics==="fluid"&&base.fluid?.buoyancy)known.push("Coupling residual","Coupling iterations");
    if(base.physics==="solid"&&base.solid?.modalDensity)known.push("Prestressed frequency (Hz)",...(base.solid.traction<0?["Buckling load factor"]:[]));
    if (base.physics === "solid" && base.solid?.drive) known.push("Drive travel (nm)", ...(base.solid.drive.gauge ? ["Jaw closure (nm)", "Travel gain"] : []));
    if (base.physics === "solid") known.push("Peak displacement (nm)", "Peak von Mises (MPa)", "Clamp reaction (N)", ...(base.solid?.stop?["Stop reaction (N)","Penetration (nm)"]:[]));
    if (base.physics === "scattering") {
      if (base.irradiance !== undefined) known.push("Peak temperature (K)", "Absorbed power (W)");
      known.push("Scattering (µm²)", "Absorption (µm²)", "Extinction (µm²)");
    }
    if (base.transient) {
      known.push("Final peak temperature (K)", "Peak over time (K)", "Top surface peak (K)");
      if (base.physics === "heat") known.push("Volumetric source power (W)");
      if(base.media?.some(m=>m.mat.transition)) known.push("Peak liquid fraction");
    } else if (base.physics === "joule" || base.physics === "heat") known.push("Peak temperature (K)");
    if (base.ac) known.push("Active power (W)", "Reactive power (var)", "Terminal current RMS (A)");
    else if (base.physics === "joule" || base.physics === "current") known.push("Joule power (W)", "Terminal current (A)");
    if (base.structural?.pressure !== undefined) known.push("Clamp reaction (N)");
    if (base.structural) known.push("Peak displacement (nm)", "Peak von Mises (MPa)");
    if (base.physics === "static") known.push("Peak |Electric field| (V/m)", "Peak electric field (V/m)", "Stored energy (J)", "Capacitance (pF)");
  } else {
    if (base.physics.optical) {
      if (base.bend) known.push("Mode 1 attenuation (dB/m)");
      if (base.study.count === 2 && base.items.length === 2 && base.items.every((item) => item.op === "layer"))
        known.push("Ideal transfer at 50 µm");
      known.push("Mode 1 Re(neff)");
    }
    if (base.flow?.bodyForces) known.push("Drag (µN/m)", "Lift (µN/m)", "Section drag coefficient", "Pressure drop (Pa)");
    if (base.flow?.focusing) {
      known.push("Outlet flow (nL/s)", "Maximum inlet drop (Pa)", "Pressure drop (Pa)", "Flux mismatch (%)", "Sheath flow (nL/s)");
      if(base.flow.particles) known.push("Detector count");
      if(base.flow.particles>1) known.push("Tracer span (µm)", "Band center (µm)", "Center error (µm)");
    }
    if (base.flow?.transport==="dye")known.push("Outlet dye deviation","Outlet dye mean","Pressure drop (Pa)","Flux mismatch (%)");
    if (base.flow?.turbulent && base.flow.wallHeating) known.push("Outlet bulk temperature (K)", "Outlet wall temperature (K)", "Nusselt number");
    if (base.physics.heat) known.push("Peak temperature (K)");
    if (base.physics.heat&&!base.transient&&base.bc.heat.map(w=>w.type).join()==="fixed,fixed,free,free")known.push("Background RMS distortion (K)");
    if (base.physics.electric === "current") known.push("Joule power (W/m)");
    if (base.physics.electric !== "off") known.push("Peak electric field (V/m)");
  }
  return [...known,...extra];
}
