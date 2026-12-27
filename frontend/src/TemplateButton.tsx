import { preset, type Volume } from "./solid";
import { project } from "./catalog";
import { blank, channelDefaults, item, studyDefaults, type Project } from "./model";

export type CreateProject = (model: Project | Volume) => void;

const scope: Record<string, string> = {
  particle:
    "Open a 3D Maxwell and heat model at this irradiance. The finite water domain and mesh change the response. Check refinement before interpreting it.",
  flow: "Explore a straight outlet at the combined flow rate. The sheath junction and optical detector stay in the experiment.",
  router: "Rebuild the wavelength targets on an editable mesh. Optimization restarts from the seed.",
  splitter: "Keep both power targets and constraints. The drawn region is remeshed before optimization.",
  phase: "Open the longitudinal DC and heat model at this bias. Expansion and phase are excluded.",
  taper: "Open the exit cross section for a local mode solve. This excludes longitudinal propagation.",
  mzi: "Explore a coupled heater cross section at this bias. The circuit response stays in the experiment.",
};

export function TemplateButton({
  id,
  inputs,
  createProject,
}: {
  id: string;
  inputs: Record<string, number>;
  createProject: CreateProject;
}) {
  if (!Object.hasOwn(scope, id)) return null;
  return (
    <div className="template-action">
      <button
        onClick={() => {
          if (id === "particle") {
            const p = preset("Mie sphere");
            p.name = "Nanoparticle in water";
            p.size = [0.24, 0.24, 0.24];
            p.waveSteps = 10;
            p.wavelength = 0.532;
            p.irradiance = inputs.value * 1e9;
            Object.assign(p.bg, { n: 1.33, k: 0.6 });
            p.items[0].size = [0.03, 0.03, 0.03];
            // Complex index for εr = −5.3 + 2.6i at 532 nm. Assume k = 300 W/(m K).
            Object.assign(p.items[0].mat, {
              n: 0.5492671741776385,
              loss: 2.3667898995536314,
              k: 300,
            });
            createProject(p);
          } else if (id === "flow") {
            const p = blank();
            p.name = "Cytometer outlet";
            p.w = 300;
            p.h = 100;
            p.study.res = 16;
            p.physics = { electric: "off", heat: false, optical: false };
            // The product of two parabolic profiles has mean 4/9 of the peak.
            const speed = ((2 + 2 * inputs.value) * 1000 * 9) / (4 * p.h * 60);
            p.flow = {
              ...channelDefaults,
              depth: 60,
              speed,
              particles: 27,
              diameter: 1,
            };
            createProject(p);
          } else if (id === "taper") {
            const p = project("Step-index fiber");
            p.name = "Taper exit";
            p.items[0].w = p.items[0].h = 2 * inputs.value;
            p.study.wavelength = 1550;
            p.items[0].mat.n = Math.hypot(1.444, 0.14);
            p.w = p.h = 64;
            createProject(p);
          } else if (id === "mzi") {
            const p = project("Heated strip");
            p.bc.electric[0].value = inputs.voltage;
            createProject(p);
          } else if (id === "phase") {
            const p = blank();
            p.name = "Phase shifter · electrothermal arm";
            p.w = 20;
            p.h = 2;
            p.physics = { electric: "current", heat: true, optical: false };
            p.coupling = { joule: true, thermal: false, pockels: false };
            Object.assign(p.bg, { sigma: 1e4, k: 100, n: 2.4, dn: 1.86e-4 });
            p.bc.electric[0].value = inputs.value;
            p.bc.heat.forEach((bc, i) => {
              bc.type = i < 2 ? "fixed" : "free";
              bc.value = 293.15;
            });
            p.workbench = {
              ...studyDefaults,
              kind: "search",
              axis: "Left voltage",
              low: 0,
              high: inputs.value,
              goal: "match",
              target: 295,
              reduction: "observable",
              observable: "Peak temperature (K)",
            };
            createProject(p);
          } else {
            const p = blank(),
              dual = id === "router";
            p.name = dual ? "Wavelength router" : "Two-mode splitter";
            p.w = 2;
            p.h = 1.2;
            p.bg.n = 1;
            p.study.res = 24;
            p.study.wavelength = dual ? 920 : 1000;
            const region = item(p, "rectangle", 0, dual ? 0 : 0.225, dual ? 1.28 : 0.9, dual ? 1.2 : 0.75);
            region.name = "Design region";
            region.mat.n = Math.sqrt(dual ? 3 : 2);
            p.items.push(region);
            p.workbench = {
              ...studyDefaults,
              kind: "ports",
              region: region.name,
              first: dual ? 100 : inputs.target,
              last: 0,
              samples: dual ? 2 : 1,
              steps: dual ? inputs.value : inputs.steps,
              meshLimit: dual ? inputs.target : 5,
              offset: dual ? 0.03 : inputs.tolerance,
              fill: dual ? 60 : inputs.fill,
              radius: dual ? 130 : inputs.smoothing,
            };
            createProject(p);
          }
        }}
      >
        Open as editable project
      </button>
      <small>{scope[id]}</small>
    </div>
  );
}
