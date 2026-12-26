import { channelDefaults, blank, example, item, Project, Kind, Material, Point } from "./model";
import { resolve } from "./parameters";
export const additions = [
  ["Thermal cloak", "Thermal", "Remove the conducting shell and compare the distortion of isotherms around an insulating core."],
  ["Thermal concentrator", "Thermal", "Compare the temperature drop across the center with and without twelve conducting wedges."],
  ["SSH waveguide chain", "Photonics", "Swap strong and weak spacings in a dimerized array and inspect the supermodes."],
  ["Octagonal holey fiber", "Fibers", "Resize two staggered rings of eight air holes and inspect confinement in the doped core."],
  ["Cylinder wake", "Fluid flow", "Watch a von Kármán vortex street form behind a post and follow particles in the time-resolved flow."],
  ["Turbulent channel", "Fluid flow", "Explore time-averaged flow, wall shear and eddy viscosity in a clear channel."],
  ["Particle flow cell", "Fluid flow", "Track a sample band through a narrow interrogation region."],
  ["Flow past a cylinder", "Fluid flow", "Follow a laminar stream as it divides around a post."],
  ["Heated microchannel", "Fluid flow", "Compare thermal development along a hot wall at different speeds."],
  ["Two-stream mixer", "Fluid flow", "Explore diffusion across two streams between staggered baffles."],
  ["Tesla valve bypass", "Fluid flow", "Inspect the split around a tapered deflector and its curved return passage."],
  ["Channel startup", "Fluid flow", "Watch a parabolic inlet ramp up from rest."],
  ["Serpentine heater", "Coupled", "Compare Joule heating at the bends with the temperature peak near the lead."],
  ["Heat capacity race", "Thermal", "Play the first 80 ns of two identical heaters with different heat capacities."],
  ["Reactive screen", "Transport", "Trace two plumes through gaps in an absorbing screen."],
  ["Defect lattice", "Photonics", "Narrow the central rail from 500 to 320 nm and compare confinement."],
  ["Heat pulses", "Thermal", "Play 20 ns of diffusion and see which hot spot cools faster."],
  ["Three-guide array", "Photonics", "Vary the pitch and find the mode with a dark center."],
  ["Air-hole fiber", "Fibers", "Change the diameter of six holes around a doped core."],
  ["Thermal crosstalk", "Coupled", "Heat one rail and compare both optical modes."],
  ["Current bottleneck", "Coupled", "Locate Joule heating where a conducting bridge narrows."],
  ["Heat spreader", "Thermal", "Reduce the plate conductivity and watch the peak rise."],
  ["Dielectric dimer", "Electrical", "Close the gap between two high-permittivity rods."],
  ["Rib waveguide", "Photonics", "Vary the slab thickness under a raised silicon ridge."],
  ["Nitride at 780 nm", "Photonics", "Change wavelength with dispersive nitride and silica."],
  ["Trapezoidal strip", "Photonics", "Inspect confinement between sloping etched sidewalls."],
  ["Lossy overlay", "Photonics", "Set the film extinction to zero and compare Im(nₑff)."],
  ["Biaxial guide", "Photonics", "Vary the xy tensor entry and inspect polarization."],
  ["Elliptical fiber", "Fibers", "Compare two polarizations as the core becomes circular."],
  ["Graded-index fiber", "Fibers", "Find the fundamental mode of a graded-index optical fiber with six shells."],
  ["Seven-core fiber", "Fibers", "Compare collective modes of a hexagonal core cluster."],
  ["Trench-assisted fiber", "Fibers", "Raise the depressed annulus index to remove the trench."],
  ["Push-pull modulator", "Coupled", "Reverse the bias on rails with opposite Pockels signs."],
  ["Ring-heated guide", "Coupled", "Measure the index shift of a thermally tuned waveguide with a ring heater."],
  ["Resistive plug", "Coupled", "Compare voltage drop and heating across a resistive plug."],
  ["Thermal barrier", "Thermal", "Probe the gradient across a low-conductivity film."],
  ["Annular heater", "Thermal", "Compare the ring and center under symmetric cooling."],
  ["Convection cooling", "Thermal", "Change the top film coefficient above three hot spots."],
  ["Layered capacitor", "Electrical", "Compare voltage drops across three dielectric layers."],
  ["Dielectric shell", "Electrical", "Probe the cavity inside a high-permittivity ring."],
  ["Tilted inclusion", "Electrical", "Inspect field concentration at the tips of a diamond."],
  ["Drifting plume", "Transport", "Follow a tracer as a current carries it away from a small injector."],
  ["Diffusion relay", "Transport", "See two localized pumps feed a broader signal."],
  ["Dielectric bowtie", "Electrical", "Find the electric field hot spot between two pointed tips."],
] as const;
export const catalog = [
  ["Directional coupler", "Photonics", "Compare the two supermodes across a 200 nm gap."],
  ["Heated strip", "Coupled", "Follow Joule heating into the optical mode at 2 V."],
  ["Ring-core fiber", "Fibers", "Explore confinement in a high-index annulus."],
  ["Slot waveguide", "Photonics", "Inspect the electric field in a 100 nm silica slot."],
  ["Twin-core fiber", "Fibers", "Compare the two modes of a pair of silica cores."],
  ["Pockels strip", "Coupled", "Reverse the bias and compare the effective index."],
  ["Buried heater", "Thermal", "Trace heat from a narrow source to a cooled base."],
  ["Silicon strip", "Photonics", "Start with a 500 × 220 nm silicon core."],
  ["Dielectric inclusion", "Electrical", "Inspect field distortion around a high-ε cylinder."],
  ["Step-index fiber", "Fibers", "Probe the fundamental mode of an 8.2 µm core."],
  ["Twin heaters", "Thermal", "Compare the hot spots from two unequal sources."],
  ...additions,
  ["EME cavity", "Propagation", "Sweep cavity length and compare port powers."],
] as const;
export type ExampleName = (typeof catalog)[number][0];
export function project(name: Exclude<ExampleName, "EME cavity">): Project {
  switch (name) {
    case "Cylinder wake":
    case "Turbulent channel":
    case "Particle flow cell":
    case "Flow past a cylinder":
    case "Heated microchannel":
    case "Two-stream mixer":
    case "Tesla valve bypass":
    case "Channel startup": {
      const p=blank();
      p.name=name;
      p.w=400;
      p.h=100;
      p.physics={heat:false,optical:false,electric:"off"};
      p.flow={...channelDefaults};
      p.study.res=name==="Channel startup"?32:48;
      if(name==="Cylinder wake"){
        p.w=32000;
        p.h=10000;
        p.study.res=120;
        p.items.push({...item(p,"circle",-8500,0,2000,2000),name:"Cylinder"});
        Object.assign(p.flow,{wake:true,speed:150,duration:210,particles:25,spread:78,release:30});
      } else if(name==="Turbulent channel"){
        p.w=40000;
        p.h=10000;
        p.study.res=160;
        Object.assign(p.flow,{turbulent:true,duration:25,spread:95,particles:25,release:25});
      } else if(name==="Particle flow cell"){
        for(const sign of [-1,1]){
          const shape=item(p,"polygon",0,sign*36,220,28,[[-.5,sign*.5],[-.2,-sign*.5],[.2,-sign*.5],[.5,sign*.5]]);
          shape.name=sign>0?"Upper taper":"Lower taper";
          p.items.push(shape);
        }
      } else if(name==="Tesla valve bypass"){
        p.items.push({...item(p,"polygon",0,10,170,42,[[-.5,-.5],[.5,-.5],[.29,.17],[.12,.5],[-.12,.5],[-.38,.2]]),name:"Flow divider"});
        p.items.push({...item(p,"polygon",0,-39,300,22,[[-.5,-.5],[.5,-.5],[.36,.5],[-.36,.5]]),name:"Lower wall"});
        p.items.push({...item(p,"polygon",-112,31,104,38,[[-.5,.5],[.5,.5],[.23,-.5],[-.16,-.32]]),name:"Return lip"});
        p.items.push({...item(p,"polygon",115,31,90,38,[[-.5,.5],[.5,.5],[.28,-.35],[-.05,-.5]]),name:"Bypass entrance"});
        p.flow.spread=90;
        p.flow.particles=19;
      } else if(name==="Flow past a cylinder"){
        p.items.push({...item(p,"circle",-35,0,32,32),name:"Post"});
      } else if(name==="Heated microchannel"){
        Object.assign(p.flow,{transport:"heat",speed:12,duration:50,particles:0});
      } else if(name==="Two-stream mixer"){
        Object.assign(p.flow,{transport:"dye",diffusivity:.012,particles:0});
        for(const sign of [-1,1])p.items.push({...item(p,"rectangle",sign*60,sign*30,24,40),name:sign>0?"Upper baffle":"Lower baffle"});
      } else p.flow.steps=12;
      return p;
    }
    case "Heat pulses": {
      const p = blank();
      p.name = name;
      p.w = 6;
      p.study.res = 64;
      p.bg.k = 10;
      p.bg.capacity = 2e6;
      p.physics = { heat: true, optical: false, electric: "off" };
      p.bc.heat.forEach(face => face.type = "free");
      p.transient = { duration: 20, steps: 40, initial: 293.15, profile: "pulses" };
      return p;
    }
    case "Slot waveguide": {
      const p = example("Directional coupler");
      p.name = name;
      p.items.forEach((s, i) => {
        s.w = 0.24;
        s.x = i ? 0.17 : -0.17;
      });
      Object.assign(p.study, { target: 1.9, count: 1, res: 36 });
      return p;
    }
    case "Ring-core fiber":
    case "Twin-core fiber": {
      const p = example("Step-index fiber"),
        ring = name === "Ring-core fiber";
      p.name = name;
      p.w = p.h = 32;
      p.items = (ring ? [0, 0] : [-4, 4]).map((x, i) => {
        const diameter = ring ? (i ? 6 : 11) : 6;
        const core = item(p, "circle", x, 0, diameter, diameter);
        core.name = ring ? (i ? "Center" : "Annulus") : i ? "Right core" : "Left core";
        core.mat.n = ring ? (i ? 1.444 : 1.47) : 1.452;
        return core;
      });
      Object.assign(p.study, { target: ring ? 1.46 : 1.448, count: ring ? 1 : 2, res: 28 });
      return p;
    }
    case "Buried heater":
    case "Twin heaters": {
      const p = blank();
      p.name = name;
      p.physics = { optical: false, electric: "off", heat: true };
      p.w = 6;
      p.study.res = 128;
      p.items = (name === "Twin heaters" ? [-1.45, 1.45] : [0]).map((x, i) => {
        const heater = item(p, "rectangle", x, 0.68, 0.8, 0.28);
        heater.name = "Heater " + (i + 1);
        heater.mat.q = i ? 6e13 : 1.2e14;
        return heater;
      });
      return p;
    }
    case "Dielectric inclusion": {
      const p = blank();
      p.name = name;
      p.physics = { optical: false, electric: "static", heat: false };
      p.bg.eps = 1;
      const rod = item(p, "circle", 0, 0, 1.45, 1.45);
      rod.name = "Dielectric";
      rod.mat.eps = 9;
      p.items = [rod];
      p.study.res = 128;
      return p;
    }
    case "Directional coupler":
    case "Step-index fiber":
    case "Heated strip":
    case "Pockels strip":
    case "Silicon strip":
      return example(name);
    default:
      return experiment(name);
  }
}
function experiment(name: ExampleName): Project {
  const p = blank();
  p.name = name;
  p.study.res = 24;
  p.study.order = 2;
  const region = (
    label: string,
    kind: Kind,
    x: number,
    y: number,
    w: number,
    h: number,
    properties: Partial<Material>,
    points: Point[] = [],
  ) => {
    const s = item(p, kind, x, y, w, h, points);
    s.name = label;
    Object.assign(s.mat, properties);
    p.items.push(s);
    return s;
  };
  const rect = (label: string, x: number, y: number, w: number, h: number, properties: Partial<Material>) =>
    region(label, "rectangle", x, y, w, h, properties);
  const disk = (label: string, x: number, y: number, d: number, properties: Partial<Material>) =>
    region(label, "circle", x, y, d, d, properties);
  const ring = (label: string, pitch: number, d: number, n: number) => {
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI) / 3;
      disk(label + " " + (i + 1), pitch * Math.cos(angle), pitch * Math.sin(angle), d, { n });
    }
  };
  const category = catalog.find(([key]) => key === name)![1];
  if (category === "Fibers") {
    p.w = p.h = 32;
    p.bg.n = 1.444;
    p.study.target = 1.45;
    p.study.count = 2;
    p.study.order = 1;
    p.study.res = 36;
  } else if (category === "Thermal" || category === "Electrical") {
    p.physics = {
      optical: false,
      electric: category === "Electrical" ? "static" : "off",
      heat: category === "Thermal",
    };
    p.study.res = 128;
    p.bg.eps = 1;
  } else {
    p.w = 3.2;
    p.h = 2;
    p.study.target = 2.5;
  }
  switch (name) {
    case "Thermal cloak":
    case "Thermal concentrator": {
      p.w = 6;
      p.h = 3;
      p.bg.k = 10;
      p.bc.heat[2].type = "free";
      Object.assign(p.bc.heat[0], { type: "fixed", value: 353.15 });
      Object.assign(p.bc.heat[1], { type: "fixed", value: 293.15 });
      if (name === "Thermal cloak") {
        // For an insulating core, k_shell/k_host = (b²+a²)/(b²-a²).
        disk("Conducting shell", 0, 0, 2, { k: 21.25 });
        disk("Insulating core", 0, 0, 1.2, { k: 0.01 });
      } else {
        for (let i = 0; i < 12; i++) {
          const points: Point[] = [];
          for (const [radius, side] of [[1, -1], [1, 1], [0.4, 1], [0.4, -1]]) {
            const angle = (4 * i + side) * Math.PI / 24;
            points.push([radius * Math.cos(angle) / 2, radius * Math.sin(angle) / 2]);
          }
          region("Fin " + (i + 1), "polygon", 0, 0, 2.4, 2.4, { k: 200 }, points);
        }
      }
      break;
    }
    case "SSH waveguide chain": {
      p.w = 6;
      p.h = 2.6;
      p.parameters = "short = 480 nm\nlong = 720 nm";
      for (let i = -4; i <= 4; i++) {
        const distance = Math.abs(i);
        rect("Guide " + (i + 5), 0, 0, 0.36, 0.22, {}).bind = {
          x: (i < 0 ? "-" : "") + "(" + Math.ceil(distance / 2) + " * long + " + Math.floor(distance / 2) + " * short)",
        };
      }
      Object.assign(p.study, { res: 34, count: 4, target: 2.2 });
      break;
    }
    case "Octagonal holey fiber":
      p.w = p.h = 24;
      p.parameters = "diameter = 2 µm";
      for (const radius of [4, 7]) {
        for (let i = 0; i < 8; i++) {
          const angle = (i + (radius === 4 ? 0 : 0.5)) * Math.PI / 4;
          disk("Hole " + (p.items.length + 1), radius * Math.cos(angle), radius * Math.sin(angle), 2, { n: 1 }).bind = { w: "diameter" };
        }
      }
      disk("Doped core", 0, 0, 5, { n: 1.46 });
      break;
    case "Heat capacity race":
      p.w = 6;
      p.transient = { duration: 80, steps: 40, initial: 293.15, profile: "uniform" };
      for (const sign of [-1, 1])
        disk(sign < 0 ? "Low capacity" : "High capacity", sign * 1.4, 0, 1.2, {
          k: 3, q: 8e14, capacity: sign < 0 ? 1e6 : 4e6,
        });
      break;
    case "Serpentine heater": {
      p.w = 6;
      p.h = 3;
      p.physics = { optical: false, electric: "current", heat: true };
      p.study.res = 60;
      p.bg.sigma = 0.001;
      p.bc.electric[0].value = 4;
      const trace = { sigma: 600, k: 8 };
      // Only the two leads touch the voltage boundaries.
      rect("Input", -2.5, 0.9, 1, 0.3, trace);
      for (let i = 0; i < 5; i++) {
        const x = i - 2;
        rect("Leg " + (i + 1), x, 0, 0.3, 2.1, trace);
        if (i < 4) rect("Bend " + (i + 1), x + 0.5, i % 2 ? 0.9 : -0.9, 0.7, 0.3, trace);
      }
      rect("Output", 2.5, -0.9, 1, 0.3, trace);
      break;
    }
    case "Reactive screen": {
      p.w = 6;
      p.h = 3;
      p.physics = { optical: false, electric: "off", heat: false };
      p.study.res = 60;
      p.study.order = 1;
      rect("Feed", -2.4, 0, 0.4, 2.4, {});
      rect("Middle absorber", -0.5, 0, 0.5, 0.8, {});
      for (const sign of [-1, 1])
        rect(sign < 0 ? "Lower absorber" : "Upper absorber", -0.5, sign * 1.2, 0.5, 0.6, {});
      const absorber = { diffusion: 1e-9, reaction: 90000, source: 0 };
      p.equations = [{
        name: "Tracer", unit: "1", diffusion: 1e-9, reaction: 500, source: 0,
        drift: [0.012, 0], coupling: [0],
        regions: {
          1: { diffusion: 1e-9, reaction: 500, source: 30000 },
          2: absorber, 3: { ...absorber }, 4: { ...absorber },
        },
        faces: Array.from({ length: 4 }, () => ({ kind: "fixed", value: 0 })),
      }];
      break;
    }
    case "Defect lattice":
      p.w = 5;
      p.h = 2.4;
      p.parameters = "defect = 500 nm";
      for (let i = -3; i <= 3; i++) {
        const rail = rect(i ? "Rail " + (i + 4) : "Defect", 0.64 * i, 0, i ? 0.32 : 0.5, 0.22, {});
        if (!i) rail.bind = { w: "defect" };
      }
      Object.assign(p.study, { res: 32, count: 3, target: 2.45 });
      break;
    case "Drifting plume":
    case "Diffusion relay": {
      const relay = name === "Diffusion relay";
      p.w = 6;
      p.h = 3;
      p.physics = { optical: false, electric: "off", heat: false };
      p.study.res = 60;
      p.study.order = 1;
      const reaction = relay ? 30000 : 800;
      const source = { diffusion: 1e-9, reaction, source: relay ? 50000 : 10000 };
      disk(relay ? "Left pump" : "Injector", relay ? -1.05 : -1.6, 0, 0.48, {});
      if (relay) disk("Right pump", 1.05, 0, 0.48, {});
      p.equations = [
        {
          name: relay ? "Pump" : "Tracer",
          unit: "1",
          diffusion: 1e-9,
          reaction,
          source: 0,
          drift: relay ? [0, 0] : [0.008, 0.001],
          coupling: relay ? [0, 0] : [0],
          regions: relay ? { 1: source, 2: { ...source } } : { 1: source },
          faces: Array.from({ length: 4 }, () => ({ kind: "fixed", value: 0 })),
        },
      ];
      if (relay)
        p.equations.push({
          name: "Signal",
          unit: "1",
          diffusion: 2e-9,
          reaction: 1700,
          source: 0,
          drift: [0, 0],
          coupling: [-22000, 0],
          regions: {},
          faces: Array.from({ length: 4 }, () => ({ kind: "fixed", value: 0 })),
        });
      break;
    }
    case "Dielectric bowtie":
      p.w = 4;
      p.h = 2;
      p.study.res = 60;
      for (const sign of [-1, 1]) {
        region(sign < 0 ? "Left tip" : "Right tip", "polygon", sign * 0.81, 0, 1.5, 1.7, { eps: 50 }, [
          [sign * 0.5, -sign * 0.5],
          [sign * 0.5, sign * 0.5],
          [-sign * 0.5, 0],
        ]);
      }
      break;
    case "Three-guide array":
      p.parameters = "width = 450 nm\ngap = 160 nm\npitch = width + gap";
      for (const i of [-1, 0, 1]) {
        rect("Rail " + (i + 2), 0, 0, 0.45, 0.22, {}).bind = {
          x: i === 0 ? "0 nm" : i < 0 ? "-pitch" : "pitch",
          w: "width",
        };
      }
      p.study.count = 3;
      p.study.target = 2.35;
      break;
    case "Rib waveguide":
      p.parameters = "slab = 90 nm\nheight = 220 nm";
      rect("Slab", 0, 0, p.w, 0.09, {}).bind = { y: "slab/2 - height/2", h: "slab" };
      rect("Ridge", 0, 0, 0.55, 0.22, {}).bind = { h: "height" };
      p.study.target = 2.65;
      break;
    case "Nitride at 780 nm":
      p.bg.model = "silica";
      rect("Silicon nitride", 0, 0, 0.6, 0.32, { model: "nitride" });
      Object.assign(p.study, { wavelength: 780, target: 1.85, res: 32 });
      break;
    case "Trapezoidal strip":
      region("Etched core", "polygon", 0, 0, 0.64, 0.24, {}, [
        [-0.5, -0.5],
        [0.5, -0.5],
        [0.32, 0.5],
        [-0.32, 0.5],
      ]);
      break;
    case "Lossy overlay":
      rect("Guide", 0, 0, 0.5, 0.22, {});
      rect("Absorbing film", 0, 0.14, 0.5, 0.06, { n: 2, loss: 0.035 });
      break;
    case "Biaxial guide":
      rect("Crystal", 0, 0, 0.75, 0.6, {
        n: 2.2,
        tensor: [
          [4.84, 0.26, 0],
          [0.26, 4.62, 0],
          [0, 0, 4.41],
        ],
      });
      Object.assign(p.study, { count: 2, target: 2 });
      break;
    case "Air-hole fiber":
      p.w = p.h = 22;
      p.parameters = "diameter = 2.4 µm";
      ring("Air hole", 4, 2.4, 1);
      for (const hole of p.items) hole.bind = { w: "diameter" };
      disk("Doped core", 0, 0, 4, { n: 1.47 });
      p.study.target = 1.46;
      break;
    case "Elliptical fiber":
      region("Oval core", "ellipse", 0, 0, 10, 5, { n: 1.457 });
      p.study.order = 2;
      p.study.res = 26;
      break;
    case "Graded-index fiber":
      for (let j = 6; j >= 1; j--) {
        const fraction = (j - 0.5) / 6;
        disk("Shell " + j, 0, 0, 2 * j, { n: 1.444 + 0.021 * (1 - fraction ** 2) });
      }
      p.study.target = 1.46;
      break;
    case "Seven-core fiber":
      disk("Center", 0, 0, 4.4, { n: 1.459 });
      ring("Satellite", 6, 4.4, 1.459);
      p.study.count = 4;
      p.study.target = 1.455;
      break;
    case "Trench-assisted fiber":
      disk("Depressed trench", 0, 0, 18, { n: 1.434 });
      disk("Inner cladding", 0, 0, 11, { n: 1.444 });
      disk("Core", 0, 0, 8.2, { n: 1.4507 });
      p.study.target = 1.4475;
      break;
    case "Thermal crosstalk":
      p.physics.heat = true;
      for (const x of [-0.48, 0.48])
        rect(x < 0 ? "Heated rail" : "Passive rail", x, 0, 0.5, 0.22, { q: x < 0 ? 4e14 : 0 });
      p.study.count = 2;
      break;
    case "Push-pull modulator":
      p.physics.electric = "static";
      p.bc.electric[0].value = 8;
      for (const x of [-0.57, 0.57])
        rect(x < 0 ? "Positive domain" : "Negative domain", x, 0, 0.8, 0.4, { n: 2.2, eps: 28, r: x < 0 ? 30 : -30 });
      Object.assign(p.study, { count: 2, target: 1.95 });
      break;
    case "Ring-heated guide":
      p.w = p.h = 3;
      p.physics.heat = true;
      disk("Heater", 0, 0, 1.8, { n: 1.44, q: 6e13 });
      disk("Spacer", 0, 0, 1.36, { ...p.bg });
      disk("Core", 0, 0, 0.72, { n: 2.2, dn: 0.00015 });
      p.study.target = 1.9;
      break;
    case "Current bottleneck":
    case "Resistive plug":
      p.physics = { optical: false, electric: "current", heat: true };
      p.study.res = 128;
      p.bg.sigma = 0.01;
      for (const x of [-1, 1]) rect(x < 0 ? "Left contact" : "Right contact", x, 0, 1.2, 1.2, { sigma: 150 });
      rect(name === "Resistive plug" ? "Plug" : "Neck", 0, 0, 0.8, name === "Resistive plug" ? 1.2 : 0.25, {
        sigma: name === "Resistive plug" ? 8 : 150,
      });
      break;
    case "Heat spreader":
      rect("Spreader", 0, 0.35, 3.5, 0.25, { k: 120 });
      rect("Hot spot", 0, 0.625, 0.55, 0.3, { q: 2e14 });
      break;
    case "Thermal barrier":
      rect("Barrier", 0, -0.25, p.w, 0.25, { k: 0.12 });
      rect("Source", 0, 0.6, 1.6, 0.3, { q: 1e14 });
      break;
    case "Annular heater":
      p.w = p.h = 3;
      for (const face of p.bc.heat) Object.assign(face, { type: "fixed", value: 293.15 });
      disk("Heater", 0, 0, 1.9, { q: 1e14 });
      disk("Center", 0, 0, 1.25, { ...p.bg });
      break;
    case "Convection cooling":
      Object.assign(p.bc.heat[3], { type: "film", value: 1e6 });
      for (const x of [-1, 0, 1]) disk("Source " + (x + 2), x, 0.65, 0.45, { q: x === 0 ? 2e14 : 1e14 });
      break;
    case "Dielectric dimer":
      p.parameters = "diameter = 1.2 µm\ngap = 120 nm";
      for (const side of [-1, 1])
        disk(side < 0 ? "Left rod" : "Right rod", 0, 0, 1.2, { eps: 18 }).bind = {
          x: side < 0 ? "-(gap+diameter)/2" : "(gap+diameter)/2",
          w: "diameter",
        };
      break;
    case "Layered capacitor":
      rect("Oxide", -1.3, 0, 1.4, p.h, { eps: 3.9 });
      rect("High ε film", 0, 0, 1.2, p.h, { eps: 20 });
      rect("Polymer", 1.3, 0, 1.4, p.h, { eps: 2.2 });
      break;
    case "Dielectric shell":
      disk("Shell", 0, 0, 2.25, { eps: 30 });
      disk("Cavity", 0, 0, 1.65, { eps: 1 });
      break;
    case "Tilted inclusion":
      region("Diamond", "polygon", 0, 0, 2.4, 1.6, { eps: 15 }, [
        [-0.5, -0.2],
        [0, -0.5],
        [0.5, 0.2],
        [0, 0.5],
      ]);
      break;
    default:
      throw Error("Unknown example " + name);
  }
  return resolve(p);
}
