import type { ExamplePlot } from "./exampleData";
import type { Project } from "./model";
import type { AnalysisKind } from "./physicsRegistry";
import type { Volume } from "./solid";

type Model = Project | Volume;
type Recommendation = ExamplePlot & { field: string };

const displacement: Recommendation = {
  field: "Displacement",
  display: "Deformation",
  palette: "Marine",
  axis: 1,
};
const mode: Recommendation = {
  ...displacement,
  field: "Mode shape",
  palette: "Ocean",
};
const velocity: Recommendation = {
  field: "Speed",
  display: "Slice",
  palette: "Ocean",
  axis: 1,
  flow: true,
};
const temperature: Recommendation = {
  field: "Temperature",
  display: "Surface",
  palette: "Thermal",
  axis: 2,
};
const flux: Recommendation = {
  field: "Flux density",
  display: "Map",
  palette: "Thermal",
};
const pressure: Recommendation = {
  field: "Acoustic pressure",
  display: "Map",
  palette: "Balance",
};

// Adding a registered analysis requires deciding how to inspect its solution.
export const analysisPlots: Record<AnalysisKind, Recommendation> = {
  carrier: { field: "Current density", display: "Map", palette: "Ocean" },
  motor: flux,
  magnetic: flux,
  resonance: { ...pressure, field: "Pressure mode" },
  acoustic: { ...pressure, field: "Instantaneous pressure" },
  pmDrive: displacement,
  voicecoil: displacement,
  fluxgear: displacement,
  recuperator: displacement,
  chargepad: displacement,
  tunedtower: displacement,
  facemirror: displacement,
  windDrive: displacement,
  mirrorDrive: displacement,
  rotation: displacement,
  swirlDrive: displacement,
  axialStage: displacement,
  modes: mode,
  buckling: mode,
  harmonic: { ...displacement, field: "Displacement amplitude" },
  impact: displacement,
  piezo: displacement,
  sliding: velocity,
  modalWall: velocity,
  sst: velocity,
  electrode: { field: "Lithium filling", display: "Map", palette: "Ocean" },
  induction: { field: "Eddy current", display: "Map", palette: "Balance" },
  darcy: { field: "Darcy speed", display: "Map", palette: "Ocean" },
  radiation: { field: "Panel temperature", display: "Map", palette: "Thermal" },
  peltier: { field: "Leg temperature", display: "Map", palette: "Thermal" },
  junction: { field: "Electric field", display: "Map", palette: "Inferno" },
  sheath: { field: "Electric field", display: "Map", palette: "Ocean" },
  nozzle: { field: "Mach number", display: "Map", palette: "Ocean" },
  sloshing: { ...pressure, field: "Dynamic pressure" },
  ultrasound: pressure,
  sonication: pressure,
  fracture: { field: "Crack damage", display: "Map", palette: "Thermal" },
  plastic: { ...displacement, field: "Plastic strain", palette: "Thermal" },
  fatigue: { ...displacement, field: "Cycle damage", palette: "Inferno" },
  driveTrain: { field: "Rotor stress", display: "Map", palette: "Thermal" },
  pack: { field: "Module temperature", display: "Map", palette: "Thermal" },
};

const volumes: Record<Volume["physics"], Recommendation> = {
  fluid: { ...velocity, display: "Streamlines", density: 6, paths: true },
  solid: displacement,
  heat: temperature,
  joule: { ...temperature, palette: "Inferno" },
  static: {
    field: "Electric field",
    display: "Slice",
    palette: "Inferno",
    axis: 2,
    flow: true,
  },
  current: {
    field: "Current density",
    display: "Slice",
    palette: "Thermal",
    axis: 2,
    flow: true,
  },
  wave: { field: "|E|", display: "Wavefield", palette: "Inferno", axis: 1 },
  scattering: { field: "|E scattered|", display: "Slice", palette: "Inferno" },
};

// For the complex refractive index n + iκ, Re(εr) = n² − κ².
export function metallicScattering(p: Volume) {
  return (
    p.physics === "scattering" &&
    p.irradiance === undefined &&
    !p.equations &&
    (p.items?.some(
      (body) => body.op === "layer" && body.mat.loss > body.mat.n,
    ) || p.fittedRegions?.some((region) => region.mat.loss > region.mat.n)) ===
      true
  );
}

export function physicsKey(p: Model): string {
  if (p.equations?.length)
    return JSON.stringify(p.equations.map((e) => e.name));
  if (p.analysis) return p.analysis.kind;
  if (p.format === 3)
    return [
      p.physics,
      !!p.guidedMode,
      p.irradiance !== undefined,
      metallicScattering(p),
      !!p.structural,
      !!p.fluid?.buoyancy,
      !!p.solid?.modalDensity,
    ].join("/");
  if (p.flow) return "channel/" + p.flow.transport + "/" + p.flow.wake;
  if (p.workbench?.kind === "ports") return "ports";
  return [p.physics.heat, p.physics.electric, p.physics.optical].join("/");
}

export function recommendedPlot(p: Model): Recommendation {
  if (p.equations?.length)
    return {
      field: p.equations[0].name,
      display: p.format === 3 ? "Slice" : "Map",
      palette: "Auto",
    };
  if (p.analysis) return analysisPlots[p.analysis.kind];
  if (p.format === 3) {
    if (metallicScattering(p))
      return { ...volumes.scattering, display: "Wavefield" };
    if (p.physics === "scattering" && p.irradiance !== undefined)
      return temperature;
    if (p.physics === "wave" && p.guidedMode)
      return { ...volumes.wave, display: "Slice" };
    if (p.physics === "fluid" && p.fluid?.buoyancy)
      return { ...temperature, axis: 1, flow: true };
    if (p.physics === "solid" && p.solid?.modalDensity)
      return {
        field: "First mode amplitude",
        display: "Surface",
        palette: "Magma",
        axis: 1,
      };
    if (p.structural) return temperature;
    return volumes[p.physics];
  }
  if (p.flow) {
    if (p.flow.wake)
      return { field: "Vorticity", display: "Map", palette: "Balance" };
    if (p.flow.transport === "dye")
      return { field: "Dye fraction", display: "Map", palette: "Viridis" };
    if (p.flow.transport === "heat") return { ...temperature, display: "Map" };
    return { field: "Speed", display: "Map", palette: "Ocean" };
  }
  if (p.workbench?.kind === "ports")
    return { field: "|Ez|", display: "Map", palette: "Inferno" };
  if (p.physics.heat) return { ...temperature, display: "Map" };
  if (p.physics.electric === "static")
    return { field: "Electric field", display: "Map", palette: "Inferno" };
  if (p.physics.electric === "current")
    return { field: "Current density", display: "Map", palette: "Thermal" };
  return { field: "Mode 1 · |E|²", display: "Map", palette: "Inferno" };
}

// Archived and reduced results may omit a field, displacement or vector data.
export function physicsPlot(
  p: Model,
  data: {
    fields: { name: string; vectors?: unknown }[];
    displacementNm?: unknown;
    timeline?: unknown;
  },
): ExamplePlot {
  const preferred = recommendedPlot(p);
  const field = data.fields.find((f) => f.name === preferred.field);
  if (!field)
    return {
      field: data.fields[0]?.name,
      display: p.format === 3 ? "Slice" : "Map",
      palette: "Auto",
    };
  if (p.format === 2) return preferred;
  const plot = { ...preferred };
  if (plot.display === "Deformation" && !data.displacementNm)
    plot.display = "Surface";
  if (plot.display === "Streamlines" && (!field.vectors || data.timeline))
    plot.display = "Slice";
  if (!field.vectors) plot.flow = false;
  if (p.physics === "scattering" && !p.equations) {
    const [azimuth, elevation] = (p.angles ?? [0, 0, 0]).map(
      (v) => (v * Math.PI) / 180,
    );
    plot.axis =
      Math.abs(Math.sin(elevation)) < 0.5
        ? 2
        : Math.abs(Math.cos(azimuth)) > Math.abs(Math.sin(azimuth))
          ? 1
          : 0;
    plot.camera = ["x", "y", "z"][plot.axis];
  }
  return plot;
}
