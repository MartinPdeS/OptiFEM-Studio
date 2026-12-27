import type { ReactNode } from "react";
import "./systemFigure.css";

const aqua = "#62e7ea",
  amber = "#ffb15e",
  blue = "#48789c",
  glass = "#1b405b";
type Setup = [string, string, string, ReactNode];
const steps = Array.from({ length: 11 }, (_, i) => i);
function line(d: string, stroke = aqua, strokeWidth = 3) {
  return <path {...{ d, stroke, strokeWidth }} />;
}
function block(x: number, y: number, width: number, height: number, stroke = aqua, fill = glass) {
  return <rect {...{ x, y, width, height, stroke, fill }} rx="2" />;
}
function bead(x: number, y: number, r: number, fill = amber) {
  return <circle cx={x} cy={y} r={r} fill={fill} stroke="none" />;
}
function arrow(x: number, y: number, length: number, angle = 0, color = amber) {
  return <g transform={`translate(${x} ${y}) rotate(${angle})`}>{line(`M0 0 H${length}m-6 -4 6 4 -6 4`, color, 2)}</g>;
}
const tube = (
  <>
    {block(20, 21, 280, 62, aqua, "#142d44")}
    {arrow(35, 52, 39)}
  </>
);
const sphere = (
  <>
    {[32, 24, 16].map((r) => (
      <circle key={r} cx="174" cy="52" r={r} stroke={aqua} opacity={16 / r} />
    ))}
    {bead(174, 52, 12, aqua)}
    {[45, 52, 59].map((y) => (
      <g key={y}>{arrow(30, y, 124)}</g>
    ))}
  </>
);
const focus = (
  <>
    <path d="M119 10 160 52 201 10ZM119 94 160 52 201 94Z" fill={amber} opacity=".35" />
    {line("M119 10 201 94M201 10 119 94", amber, 1.5)}
    {bead(160, 52, 10, aqua)}
  </>
);
const sheath = (
  <>
    {block(16, 12, 288, 80, blue, "#142d44")}
    {[-1, 1].map((s) => (
      <g key={s} transform={`translate(0 52) scale(1 ${s})`}>
        {line("M20 22H72C125 22 107 7 172 7H300")}
        {line("M20 34H67C129 34 113 22 180 22H300", blue, 2)}
      </g>
    ))}
    {[35, 70, 111, 135, 175, 216, 248, 283].map((x, i) => (
      <g key={x}>{bead(x, 52 + (i % 2 ? 1 : -1) * (i < 3 ? 10 : 2), 3.5)}</g>
    ))}
  </>
);
const ring = (
  <>
    {line("M16 86H304", aqua, 6)}
    <circle cx="160" cy="45" r="32" stroke={aqua} strokeWidth="6" />
    {line("M134 45a26 26 0 0 1 52 0", amber, 6)}
    {arrow(30, 75, 46, 0, aqua)}
  </>
);
const arms = (
  <>
    {line("M16 58H64Q80 58 92 34H228Q240 58 256 58H304M64 58Q80 58 92 82H228Q240 58 256 58", aqua, 5)}
    {line("M108 34H212", amber, 5)}
  </>
);
const crystal = (
  <>
    {line("M18 52H302", aqua, 10)}
    {steps
      .filter((i) => i !== 5)
      .map((i) => (
        <g key={i}>
          {bead(40 + i * 24, 52, 7, glass)}
          <circle cx={40 + i * 24} cy="52" r="7" stroke={aqua} />
        </g>
      ))}
    {bead(160, 52, 13)}
  </>
);
const guide = (
  <>
    {block(12, 21, 296, 62, aqua, "#142d44")}
    {steps.map((i) => (
      <g key={i}>{block(100 + i * 11, i % 2 ? 30 : 47, 7, i % 3 ? 27 : 16, blue)}</g>
    ))}
  </>
);
const phased = (
  <>
    {line("M22 66H298", aqua, 9)}
    {block(90, 36, 140, 12, amber, "#9d5736")}
    {[95, 225].map((x) => (
      <g key={x}>{line(`M${x} 16V35`, amber)}</g>
    ))}
    {arrow(32, 53, 35, 0, aqua)}
  </>
);
const specimen = (
  <>
    {block(89, 16, 142, 72)}
    {steps.map((i) => (
      <g key={i}>{line(`M${101 + 12 * i} 17V87`, blue, 1)}</g>
    ))}
    {steps.slice(1, 6).map((i) => (
      <g key={i}>{line(`M90 ${16 + 12 * i}H230`, blue, 1)}</g>
    ))}
  </>
);
const plate = (
  <>
    {specimen}
    {line("M89 14V90", aqua, 6)}
  </>
);
const cube = (
  <>
    {block(111, 31, 76, 64)}
    {line("M111 31 137 9H213V73L187 95M187 31 213 9", aqua, 1.5)}
  </>
);
const prism = (
  <>
    {block(90, 26, 140, 58)}
    {line("M90 26 116 10H256V68L230 84M230 26 256 10", aqua, 1.5)}
  </>
);
const setups: Record<string, Setup> = {
  thermal: [
    "Spreader",
    "Heat input",
    "Heat enters the upper right edge and flows toward the fixed temperature on the left.",
    <>
      {plate}
      {arrow(276, 25, 40, 180)}
      {arrow(276, 42, 40, 180)}
    </>,
  ],
  electric: [
    "Conductor",
    "Current input",
    "Current enters the upper half of the right edge. The left edge sets the reference potential.",
    <>
      {plate}
      {arrow(276, 25, 40, 180)}
      {arrow(276, 42, 40, 180)}
    </>,
  ],
  elastic: [
    "Cantilever",
    "Load",
    "The left face is clamped. A downward load bends the free end.",
    <>
      {plate}
      {arrow(244, 20, 66, 90)}
    </>,
  ],
  "inverse-duct": [
    "Duct section",
    "Axial flow",
    "A pressure gradient drives flow through the section. Velocity vanishes at the walls.",
    <>
      {specimen}
      <circle cx="160" cy="52" r="19" stroke={amber} />
      {bead(160, 52, 5)}
    </>,
  ],
  Woodpile: [
    "Rod layers",
    "Cross layer",
    "Stacked rods alternate direction in a repeating three-dimensional cell.",
    <>
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          {line(`M${56 + 26 * i} ${58 - 13 * i}l110 34`, aqua, 9)}
          {line(`M${65 + 33 * i} ${52 + 10 * i}l83 -44`, amber, 8)}
        </g>
      ))}
    </>,
  ],
  Sphere: [
    "Periodic cell",
    "Dielectric sphere",
    "A dielectric sphere repeats at each lattice site.",
    <>
      {cube}
      {bead(162, 52, 24)}
    </>,
  ],
  "Air pore": [
    "Dielectric cell",
    "Air pore",
    "An air inclusion repeats in a dielectric host.",
    <>
      {cube}
      <circle cx="162" cy="52" r="24" fill="#0c1b2d" stroke={amber} strokeWidth="3" />
    </>,
  ],
  "flagship-phase": [
    "Optical guide",
    "Resistive heater",
    "The biased heater changes the temperature and optical path of the guide.",
    phased,
  ],
  "flagship-router": [
    "Input guide",
    "Wavelength paths",
    "The design region directs two wavelengths toward different output modes.",
    <>
      {guide}
      {arrow(22, 52, 64, 0, aqua)}
      {line("M90 52C190 52 170 36 291 36M90 52C190 52 170 68 291 68", amber)}
    </>,
  ],
  "flagship-taper": [
    "Fiber boundary",
    "Guided light",
    "The cross section narrows along the fiber. Local modes are evaluated at successive radii.",
    <>
      {line("M20 12C170 12 141 38 300 38M20 92C170 92 141 66 300 66")}
      {arrow(34, 52, 253)}
    </>,
  ],
  "flagship-particle": [
    "Sphere and medium",
    "Laser",
    "The heated sphere conducts energy into its surroundings. Surface temperature provides a reference check.",
    sphere,
  ],
  "flagship-flow": [
    "Sheath streams",
    "Sample particles",
    "The outer streams confine the sample before it reaches the counting plane.",
    <>
      {sheath}
      {line("M240 12V92", amber, 2)}
    </>,
  ],
  wake: [
    "Channel",
    "Cylinder",
    "Fluid passes a cylinder. The wake forms downstream of the obstacle.",
    <>
      {tube}
      {bead(105, 52, 19)}
      {line("M114 32C157 30 180 86 210 52S257 29 292 57M114 72C148 72 170 29 205 58S256 76 292 47", aqua, 2)}
    </>,
  ],
  spiral: [
    "Spiral channel",
    "Beads",
    "Fluid follows the curved channel. Bead size affects lateral motion in the secondary flow.",
    <g transform="translate(155 52) scale(2 1)">
      {line("M77 -42H0a42 42 0 1 0 0 84a32 32 0 1 0 0 -64a22 22 0 1 0 0 44a12 12 0 1 0 0 -24", aqua, 6)}
      {bead(32, 10, 3)}
      {bead(-42, 0, 3)}
    </g>,
  ],
  sorting: [
    "Channel",
    "Electrodes",
    "A nonuniform electric field deflects cells according to their dielectric contrast.",
    <>
      {tube}
      {[90, 128, 166, 204].map((x) => (
        <g key={x}>{block(x, 74, 23, 10, amber, amber)}</g>
      ))}
      {line("M75 52Q186 51 295 29M75 52Q186 51 295 70", aqua, 2)}
    </>,
  ],
  flow_trap: [
    "Trapped bead",
    "Light and flow",
    "Fluid drag competes with the optical force near the beam focus.",
    <>
      {tube}
      {focus}
    </>,
  ],
  nanothermal: [
    "Nanoparticle",
    "Illumination",
    "Absorbed light warms the particle and drives radial heat flow into the medium.",
    sphere,
  ],
  gpu: [
    "Coolant flow",
    "Heat input",
    "A central heat load warms the cold plate. Coolant carries the heat downstream.",
    <>
      {block(42, 44, 236, 13, amber, "#934a27")}
      {block(111, 28, 98, 16, amber, amber)}
      {block(42, 58, 236, 30)}
      {[123, 160, 197].map((x) => (
        <g key={x}>{arrow(x, 8, 15, 90)}</g>
      ))}
      {[17, 119, 221].map((x) => (
        <g key={x}>{arrow(x, 73, 82, 0, aqua)}</g>
      ))}
    </>,
  ],
  biosensor: [
    "Crystal",
    "Sensing defect",
    "A change in the analyte index shifts the resonance of the localized mode.",
    crystal,
  ],
  bimorph: [
    "Mirror layers",
    "Heated layer",
    "Unequal thermal expansion bends the layered cantilever and tilts its tip.",
    <>
      {block(51, 25, 14, 66)}
      {line("M65 72Q190 72 268 27", aqua, 8)}
      {line("M65 63Q190 63 264 19", amber, 7)}
    </>,
  ],
  suspension: [
    "Closed fluid cell",
    "Driven spheres",
    "Three spheres exert forces on the surrounding fluid inside a closed cube.",
    <>
      {cube}
      {[0, 1, 2].map((i) => (
        <g key={i}>
          {bead(127 + i * 22, 52 + 14 * (i % 2), 6)}
          {arrow(127 + i * 22, 44 + 14 * (i % 2), 19, -90)}
        </g>
      ))}
    </>,
  ],
  equation: [
    "Spatial domain",
    "Local field",
    "Reaction changes the field locally while diffusion spreads it across the domain.",
    <>
      {block(44, 14, 232, 76)}
      {line("M52 81C142 81 126 23 160 23S178 81 268 81", amber)}
      {arrow(137, 43, 53, 180, aqua)}
      {arrow(183, 43, 53, 0, aqua)}
    </>,
  ],
  sheath: [
    "Sheath flow",
    "Sample and detector",
    "Sheath streams focus the sample. The transverse line marks the detector plane.",
    <>
      {sheath}
      {line("M240 12V92", amber, 2)}
    </>,
  ],
  resonance: [
    "Cavity",
    "Pressure mode",
    "The cavity length sets the frequencies of its standing pressure modes.",
    <>
      {block(20, 21, 280, 62)}
      {line("M20 29q23 0 23 23t23 23 23 -23 23 -23 23 23 23 23 23 -23 23 -23 23 23 23 23 23 -23 23 -23", amber)}
    </>,
  ],
  magnet: [
    "Magnetic path",
    "Opposed currents",
    "Opposite current directions generate a magnetic field through the central region.",
    <>
      {block(38, 42, 244, 20)}
      {[85, 125, 165, 205].map((x) => (
        <g key={x}>
          {bead(x, 25, 10)}
          {bead(x, 79, 10)}
          {bead(x, 25, 3, glass)}
          {line(`M${x - 4} 75l8 8m-8 0 8 -8`, glass, 2)}
        </g>
      ))}
    </>,
  ],
  pulse: [
    "Periodic domain",
    "Pulse",
    "The initial pulse splits into waves traveling in opposite directions across periodic boundaries.",
    <>
      {line("M28 16V88H292V16", aqua, 2)}
      {line("M28 83H119C148 83 145 20 160 20S172 83 201 83H292", amber)}
      {arrow(124, 48, 57, 180, aqua)}
      {arrow(196, 48, 57, 0, aqua)}
    </>,
  ],
  duct: [
    "Rigid termination",
    "Acoustic drive",
    "A source drives the tube from the left. Sound reflects from the closed right end.",
    <>
      {tube}
      {line("M300 18V86", aqua, 8)}
      {line("M22 26V78", amber, 7)}
      {line("M24 52Q188 31 294 31", amber, 2)}
    </>,
  ],
  channel: [
    "Channel walls",
    "Axial velocity",
    "The fully developed profile peaks at the center and vanishes at the walls.",
    <>
      {block(20, 12, 280, 80)}
      {steps.slice(1, 10).map((i) => (
        <g key={i}>{arrow(80, 12 + 8 * i, 6 * i * (10 - i))}</g>
      ))}
    </>,
  ],
  trap: [
    "Particle",
    "Focused beam",
    "The light intensity gradient draws a dielectric particle toward the focus.",
    focus,
  ],
  splitter: [
    "Design region",
    "Output modes",
    "The patterned region redistributes power between two modes of a single output guide.",
    <>
      {guide}
      {arrow(25, 52, 58, 0, aqua)}
      {line("M238 31Q273 52 238 73M275 31Q303 41 275 52T275 73", amber)}
    </>,
  ],
  ring: ["Bus and ring", "Heater", "The nearby bus couples light into the ring. Heating shifts its resonance.", ring],
  ensemble: [
    "Particles",
    "Incident light",
    "Light arrives perpendicular to the array. The pitch sets the distance between neighboring particles.",
    <>
      {[0, 1].map((row) => (
        <g key={row} transform={`translate(${115 + 40 * row} ${87 - row * 22})`}>
          {[-1, 0, 1].map((column) => (
            <g key={column}>{bead(column * 51, 0, 9, aqua)}</g>
          ))}
        </g>
      ))}
      {[104, 155, 206].map((x) => (
        <g key={x}>{arrow(x, 9, 40, 90)}</g>
      ))}
    </>,
  ],
  cavity: ["Periodic mirrors", "Cavity", "Periodic reflectors confine light around a defect in the guide.", crystal],
  grating: [
    "Chip grating",
    "Fiber beam",
    "A tilted beam illuminates the grating. The grooves couple light into a guided mode.",
    <>
      {line("M35 79H285", aqua, 8)}
      {steps.map((i) => (
        <g key={i}>{block(110 + i * 10, 66, 5, 10, aqua, aqua)}</g>
      ))}
      {line("M112 6 146 55", amber, 14)}
      {arrow(136, 14, 55, 55)}
      {arrow(225, 64, 53, 0, aqua)}
    </>,
  ],
  mirror: [
    "Membrane",
    "Electrode",
    "Electrostatic attraction bows the clamped reflective membrane toward the electrode.",
    <>
      {block(51, 78, 218, 10, amber, amber)}
      {line("M50 20Q160 74 270 20", aqua, 6)}
      {arrow(160, 51, 21, 90)}
      {line("M50 12V42M270 12V42", blue, 9)}
    </>,
  ],
  separator: [
    "Flow channel",
    "Bead paths",
    "The acoustic standing wave moves different bead sizes toward the pressure node at different rates.",
    <>
      {tube}
      {line("M43 32Q180 34 287 52M43 32Q180 32 287 38", amber, 2)}
      {bead(287, 52, 6)}
      {bead(287, 38, 3)}
    </>,
  ],
  converter: [
    "Planar guide",
    "Coherent inputs",
    "Two incident modes combine with a controlled phase before scattering in the structured guide.",
    <>
      {guide}
      {arrow(22, 40, 56)}
      {arrow(22, 64, 56)}
    </>,
  ],
  mzi: [
    "Interferometer",
    "Heated arm",
    "Resistive heating changes one optical path. The two arms recombine at the output.",
    <>
      {arms}
      {line("M115 10V22H205V10", amber, 4)}
    </>,
  ],
  waveplate: [
    "Optical plate",
    "Polarization",
    "The fast and slow axes introduce a relative phase delay between polarization components.",
    <>
      {block(124, 11, 72, 82)}
      {arrow(28, 52, 80, 0, aqua)}
      {arrow(206, 52, 80, 0, aqua)}
      {arrow(68, 78, 52, -90)}
      <ellipse cx="244" cy="52" rx="14" ry="31" stroke={amber} transform="rotate(32 244 52)" />
    </>,
  ],
  circuit: [
    "Interferometer",
    "Ring resonator",
    "A resonator coupled to one arm modifies its phase before recombination.",
    <>
      {arms}
      <circle cx="160" cy="16" r="12" stroke={amber} strokeWidth="3" />
    </>,
  ],
  add_drop: [
    "Bus guides",
    "Resonator",
    "The ring transfers resonant light between the input and drop guides.",
    <>
      {line("M24 13H296M24 91H296", aqua, 5)}
      <circle cx="160" cy="52" r="31" stroke={amber} strokeWidth="5" />
      {arrow(31, 26, 40, 0, aqua)}
      {arrow(80, 77, 40, 180, aqua)}
    </>,
  ],
  cooler: [
    "Cooled chip",
    "Heat source",
    "Heat spreads from a distributed source toward six faces held at fixed temperature.",
    <>
      {prism}
      {[12, 23, 33].map((r) => (
        <ellipse key={r} cx="160" cy="55" rx={r * 1.6} ry={r * 0.7} stroke={amber} />
      ))}
    </>,
  ],
  "heated-ring": [
    "Bus and ring",
    "Heater",
    "Heat diffuses through the oxide into the optical core and shifts the transmission dips.",
    ring,
  ],
  "analytical-mzi": [
    "Interferometer",
    "Variable path",
    "Light splits between two arms. The optical path difference determines the output powers.",
    arms,
  ],
  "analytical-switch": [
    "Interferometer",
    "Heated path",
    "A temperature change in one arm switches the interference at the output.",
    arms,
  ],
  "analytical-cavity": [
    "Crystal lattice",
    "Defect mode",
    "A single localized resonance models the spectral response of a photonic crystal cavity.",
    crystal,
  ],
  "analytical-grin": [
    "Index profile",
    "Paraxial ray",
    "A graded index deflects the entering ray toward the optical axis.",
    <>
      {block(35, 12, 250, 80)}
      {line("M35 52H285", aqua, 1)}
      {line("M12 23H35C122 23 180 81 267 81H303", amber)}
    </>,
  ],
  "analytical-mixer": [
    "Channel",
    "Diffusing solute",
    "A transverse concentration variation smooths out as liquid moves along the channel.",
    <>
      {tube}
      {steps.map((i) => (
        <g key={i} opacity={1 - i * 0.065}>
          {block(90 + 18 * i, 24, 17, 28, amber, amber)}
        </g>
      ))}
    </>,
  ],
  "analytical-particle": [
    "Sphere and medium",
    "Laser",
    "Absorbed power leaves the illuminated sphere by conduction into the surrounding medium.",
    sphere,
  ],
  "analytical-absorber": [
    "Resonant surface",
    "Incident wave",
    "A single radiating port exchanges energy with a lossy resonator.",
    <>
      {line("M50 86H270", aqua, 6)}
      {[70, 120, 170, 220].map((x) => (
        <g key={x}>
          {block(x, 60, 30, 9, aqua, aqua)}
          {arrow(x + 15, 10, 39, 90)}
        </g>
      ))}
    </>,
  ],
  "analytical-bend": [
    "Bent fiber",
    "Guided light",
    "The curved core changes the barrier for light escaping through the outer cladding.",
    <>
      {line("M30 88H100Q216 88 216 4M30 46H100Q174 46 174 4")}
      {line("M30 67H100Q195 67 195 4", amber, 6)}
    </>,
  ],
  "analytical-mems": [
    "Moving plate",
    "Fixed electrode",
    "A spring supports the upper plate against electrostatic attraction across the air gap.",
    <>
      {line("M113 8H207M160 8V14L146 19 174 26 146 33 160 39V46")}
      {block(72, 46, 176, 9, aqua, aqua)}
      {block(72, 83, 176, 9, amber, amber)}
      {arrow(160, 60, 18, 90)}
    </>,
  ],
  "analytical-coupler": [
    "Waveguides",
    "Power transfer",
    "Two nearby guides exchange optical power over the interaction length.",
    <>
      {line(
        "M20 12H55C98 12 89 40 127 40H193C231 40 222 12 265 12H300M20 92H55C98 92 89 64 127 64H193C231 64 222 92 265 92H300",
        aqua,
        7,
      )}
      {arrow(160, 43, 18, 90)}
    </>,
  ],
};

export function SystemFigure({ id }: { id: string }) {
  const setup = setups[id];
  if (!setup) return null;
  const [first, second, description, geometry] = setup;
  return (
    <figure className="system-figure">
      <svg
        viewBox="0 0 320 104"
        role="img"
        aria-label={first + " · " + second}
        fill="none"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {geometry}
      </svg>
      <figcaption>
        <small>System schematic · not to scale</small>
        <div>
          <b>{first}</b>
          <b>{second}</b>
        </div>
        {description}
      </figcaption>
    </figure>
  );
}
