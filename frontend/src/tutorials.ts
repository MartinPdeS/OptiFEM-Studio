import { engineering, flagships, windTunnels } from "./flagships";
import { project } from "./catalog";
import { preset, type VolumeResult } from "./solid";
import { metals } from "./materials/metals";
import { opticalSample } from "./spectra";
import { prepare } from "./project3";
import { resolve } from "./parameters";
import { runJob } from "./solver";
import type { Result } from "./model";
import type { VerifiedRun } from "./Verification";

// Each x coordinate is an executable input in the editor units below.
// Values are rounded references for the supplied presets, never user runs.
type Lesson = {
  title: string;
  axis: string;
  quantity: string;
  points: [number, number][];
  expected: string;
  labels?: string[];
};
const scattering = "Scattering (µm²)";
export const tutorials: Record<string, Lesson[]> = {
  "Plasmonic nanorod dimer": [
    { title: "Narrow the gap", axis: "Gap (nm)", quantity: "Center |E total| (V/m)",
      points: [[20,10.644],[40,9.632]],
      expected: "Bring the tips closer at 800 nm. The center field rises even though the total scattered power falls. Inspect |E total| on a Y slice and refine before trusting a peak." },
    { title: "Rotate polarization", axis: "Polarization (°)", quantity: scattering,
      points: [[0,.003572],[90,.26963]], labels: ["0° · Across","90° · Along"],
      expected: "Driving along the rods separates charge at their ends. Rotate across them to suppress this response." },
    { title: "Find the resonance", axis: "Wavelength (nm)", quantity: scattering,
      points: [[700,.11313],[750,.18294],[800,.26963],[850,.27556],[900,.18605]],
      expected: "Gold dispersion changes with wavelength. The strongest of these five samples is near 850 nm. A finer sweep and a mesh check are needed to locate the peak." },
    { title: "Change metal", axis: "Metal at 800 nm", quantity: scattering,
      points: [[0,.26963],[1,.30654]], labels: ["Gold","Silver"],
      expected: "Switch both rods to the Johnson & Christy silver table. At this wavelength scattering increases. Compare absorption too before choosing a metal." },
    { title: "Refine the rods", axis: "Local spacing (nm)", quantity: scattering,
      points: [[70,.15222],[45,.22026],[30,.26963],[20,.26274]],
      expected: "The last step changes scattering by about 2.6%. A stable far field does not establish convergence in the narrow gap." },
  ],
  "Photonic crystal cavity": [
    { title:"Detune the cavity", axis:"Wavelength (nm)", quantity:"Transmission",
      points:[[1000,.99625],[1100,.38504]], expected:"The defect passes light near 1 µm. Detuning moves the drive away from the transmission peak." },
    { title:"Resolve the mirrors", axis:"Z intervals", quantity:"Transmission",
      points:[[24,.99941],[36,.99737],[48,.99625]], expected:"Compare with ideal unity transmission. Here finer meshes move slightly away from that ideal." },
  ],
  "Transient microheater": [
    { title:"Resolve the warm-up", axis:"Time steps", quantity:"Rise at 100 ns (K)",
      points:[[24,2.16383],[48,2.1717],[96,2.17564]], expected:"Shorter steps resolve the initial heating more closely. Play the temperature history and compare the final rise." },
  ],
  "Microchip cooling": [
    { title:"Test the spreader", axis:"Plate conductivity (W/m K)", quantity:"Peak above sink (K)",
      points:[[1.4,18.00758],[130,8.19262]], labels:["Host · 1.4","Spreader · 130"],
      expected:"Making the plate as conductive as the host removes its spreading advantage. Look for a hotter core above the plate." },
  ],
  "Comb capacitor": [
    { title:"Resolve fringing", axis:"X intervals", quantity:"Capacitance (fF)",
      points:[[20,.73507],[24,.64778],[28,.63742]], expected:"Refine all three axes and compare 2U/V². The sharp tip field can keep changing after capacitance stabilizes." },
    { title:"Halve the voltage", axis:"Voltage (V)", quantity:"Stored energy (fJ)",
      points:[[.5,.09188],[1,.36753]], expected:"A linear dielectric stores energy proportional to V². Half the voltage should leave a quarter of the energy." },
  ],
  "Graded-index fiber": [
    { title:"Resolve the mode", axis:"Resolution", quantity:"Mode 1 Re(neff)",
      points:[[24,1.45796973],[36,1.45797022],[48,1.45797024]], expected:"The mode stays concentrated at the high-index center. The six-shell approximation remains fixed as resolution increases." },
  ],
  "Ring-heated guide": [
    { title:"Measure thermal tuning", axis:"Resolution", quantity:"Hot − cold effective index",
      points:[[18,.0022876],[24,.0022912],[36,.0022948]], expected:"Solve a cold reference and the powered ring on the same grid. The positive thermo-optic coefficient should raise the effective index." },
  ],
  "Mie sphere": [
    { title:"Approach the Mie reference", axis:"Intervals per axis", quantity:scattering,
      points:[[5,.0084391],[6,.0088381],[8,.0088572]], expected:"Compare with 0.0088216 µm² from the Mie series. Error can change sign. Check the absorbing shell independently." },
  ],
};

for (const [name, levels] of windTunnels) {
  tutorials[name] = [
    { title: "Resolve obstacle drag", axis: "Resolution", quantity: "Drag (µN/m)",
      points: levels.map(row => [row.resolution, row.drag]),
      expected: "Keep inlet speed fixed. Compare the total downstream force across three meshes." },
    { title: "Check transverse force", axis: "Resolution", quantity: "Lift (µN/m)",
      points: levels.map(row => [row.resolution, row.lift]),
      expected: "Positive lift acts upwards. Compare signed values before interpreting a small force." },
  ];
}

for (const [name, {quantity, levels}] of engineering) {
  tutorials[name] = [{
    title: "Check mesh sensitivity",
    axis: "Mesh intervals",
    quantity,
    points: levels.map((row, i) => [i + 1, row.value]),
    labels: levels.map(row => row.grid.join(" × ")),
    expected: flagships.get(name)!.interpretation
  }];
}

export async function experiment(name:string, lesson:number, input:number, signal:AbortSignal, progress:(stage:string)=>void):
  Promise<{run:VerifiedRun; value:number}> {
  const definition = tutorials[name][lesson];
  if (!definition.points.some(([x])=>x===input)) throw Error("Unknown experiment setting.");
  const grid = engineering.get(name)?.levels[input - 1]?.grid;
  if (grid?.length === 3) {
    const model = prepare(preset(name));
    model.grid = [grid[0], grid[1], grid[2]];
    const data = await runJob<VolumeResult>(model, "solve", signal, progress);
    return {run:{model,data}, value:Object.fromEntries(data.metrics)[definition.quantity]};
  }
  if (grid || windTunnels.has(name)) {
    const model = resolve(project(name));
    model.study.res = grid?.[0] ?? input;
    const data = await runJob<Result>(model, "solve", signal, progress);
    return {run:{model,data}, value:Object.fromEntries(data.observables)[definition.quantity]};
  }
  if (name==="Ring-heated guide" || name==="Graded-index fiber") {
    const model = resolve(project(name));
    model.study.res = input;
    let cold = 0;
    if (name==="Ring-heated guide") {
      const off = structuredClone(model);
      off.items[0].mat.q = 0;
      const reference = await runJob<Result>(off,"solve",signal,s=>progress("Cold · "+s));
      cold = Object.fromEntries(reference.observables)["Mode 1 Re(neff)"];
    }
    const data = await runJob<Result>(model,"solve",signal,progress);
    return {run:{model,data},value:Object.fromEntries(data.observables)["Mode 1 Re(neff)"]-cold};
  }
  const p = preset(name);
  if (name==="Plasmonic nanorod dimer") {
    delete p.waveSteps;
    if (lesson===1) p.angles![2]=input;
    if (lesson===2) p.wavelength=input/1000;
    for (const rod of p.items) {
      if (lesson===0) rod.center[2]=Math.sign(rod.center[2])*(140+input)/2000;
      if (lesson===4) rod.meshSize=input/1000;
      const symbol=lesson===3 && input===1 ? "Ag" : "Au";
      const spectrum={source:symbol+" · Johnson & Christy",rows:metals[symbol]};
      Object.assign(rod.mat,opticalSample(spectrum,p.wavelength*1000),{spectrum});
    }
  } else if (name==="Photonic crystal cavity") {
    if (lesson===0) p.wavelength=input/1000;
    else p.grid[2]=input;
  } else if (name==="Microchip cooling") p.items[0].mat.k=input;
  else if (name==="Comb capacitor") {
    if (lesson===1) p.voltage=input;
    else if (input!==20) p.grid=[input,3*input/4,input/2];
  } else if (name==="Transient microheater") p.transient!.steps=input;
  else if (name==="Mie sphere") {
    delete p.waveSteps;
    p.grid=[input,input,input];
  }
  const model=prepare(p);
  const data=await runJob<VolumeResult>(model,"solve",signal,progress);
  const metrics=Object.fromEntries(data.metrics);
  let value=metrics[definition.quantity];
  if (name==="Transient microheater") value=metrics["Final peak temperature (K)"]-model.temperature;
  if (name==="Comb capacitor") value=metrics["Stored energy (J)"]*1e15*(lesson===1?1:2/model.voltage**2);
  if (name==="Plasmonic nanorod dimer" && lesson===0) {
    const center=data.points.findIndex(point=>Math.hypot(...point)<1e-9);
    if (center<0) throw Error("The mesh did not sample the gap center.");
    value=data.fields.find(f=>f.name==="|E total|")!.values[center];
  }
  return {run:{model,data},value};
}
