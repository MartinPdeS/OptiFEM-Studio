import { Flagships, type FlagshipCatalog } from "./FlagshipStudies";
import { InverseDesign } from "./InverseDesign";
import { labPreviews } from "./labPreviews";
import { Bands } from "./Bands";
import { useEffect, useState } from "react";
import { FlaskConical } from "lucide-react";
import { Laboratory, type Study } from "./Laboratory";
import { RingStudy } from "./RingStudy";
import { Modal } from "./controls";
import { CurvePlot, Matrix } from "./experiment";
import { numeric, download } from "./model";
type Axis = [string, number, number, number];
type Device = [string, string, string, Axis, Axis, string, number];
const devices: Device[] = [
  [
    "mzi",
    "Mach–Zehnder interferometer",
    "Balanced splitters, lossless arms. At what optical path difference does the bright port go dark?",
    ["Optical path difference · µm", 0, 3.1, 1e-6],
    ["Wavelength · nm", 1300, 1800, 1e-9],
    "Through power fraction",
    1,
  ],
  [
    "switch",
    "Thermo-optic switch",
    "One arm heats uniformly at 1550 nm with dn/dT = 0.000186/K. Double its length and find the first switching temperature.",
    ["Temperature rise · K", 0, 60, 1],
    ["Heated length · µm", 100, 500, 1e-6],
    "Cross power fraction",
    1,
  ],
  [
    "cavity",
    "Photonic crystal cavity",
    "Single Lorentzian resonance at 1550 nm. Raise loaded Q to narrow the linewidth. The lattice is represented by its resonance.",
    ["Wavelength · nm", 1545, 1555, 1e-9],
    ["Loaded Q", 500, 6000, 1],
    "Normalized energy",
    1,
  ],
  [
    "grin",
    "Graded-index lens",
    "A parallel paraxial ray enters a parabolic index profile at 50 µm height. Find the first axis crossing.",
    ["Axial position · mm", 0, 20, 1e-3],
    ["Gradient constant · mm⁻¹", 0.1, 0.5, 1000],
    "Ray height · µm",
    1e6,
  ],
  [
    "mixer",
    "Microfluidic mixer",
    "Plug flow in a 100 µm channel. Follow decay of the first transverse concentration harmonic with diffusivity 10⁻⁹ m²/s. Axial diffusion is neglected.",
    ["Distance · mm", 0, 10, 1e-3],
    ["Speed · mm/s", 0.5, 4.5, 1e-3],
    "Mixing index",
    1,
  ],
  [
    "particle",
    "Nanoparticle heating",
    "A sphere absorbs over its geometric cross section. Steady radial conduction into an infinite medium with k = 0.6 W/(m·K).",
    ["Irradiance · MW/m²", 0, 300, 1e6],
    ["Radius · nm", 10, 90, 1e-9],
    "Surface rise · K",
    1,
  ],
  [
    "absorber",
    "Metamaterial absorber",
    "Single-port resonator at 200 THz, external Q = 20. Match internal and external losses to reach critical coupling.",
    ["Frequency · THz", 160, 240, 1e12],
    ["Internal / external decay", 0.2, 1.8, 1],
    "Absorbed fraction",
    1,
  ],
  [
    "bend",
    "Optical fiber bend",
    "Estimate the evanescent barrier from a 4 µm core edge to the outer turning point. A negative clearance flags loss risk. This approximation gives no attenuation in dB.",
    ["Bend radius · mm", 0.5, 10, 1e-3],
    ["Mode index − 1.444", 0.001, 0.005, 1],
    "Clearance · µm",
    1e6,
  ],
  [
    "mems",
    "MEMS actuator",
    "Stable equilibrium of a 100 × 100 µm parallel plate on a 1 N/m spring. Neglect fringing. Try the smallest gap to approach pull-in.",
    ["Bias · V", 0, 5, 1],
    ["Initial gap · µm", 2, 4, 1e-6],
    "Displacement · nm",
    1e9,
  ],
  [
    "coupler",
    "Directional coupler optimization",
    "Find maximum transfer at 1550 nm for two identical guides. Use the difference between the two effective indices from the Directional coupler FEM example.",
    ["Length · µm", 0, 200, 1e-6],
    ["Index splitting", 0.002, 0.018, 1],
    "Cross power fraction",
    1,
  ],
];
export function Devices({ bend }: { bend: () => void }) {
  const [studies, populate] = useState<Record<string, Study>>({});
  const [flagships, setFlagships] = useState<FlagshipCatalog>({});
  const [active, choose] = useState<string>();
  const [materials, setMaterials] = useState(false);
  useEffect(() => {
    const requested = new URLSearchParams(location.search).get("experiment");
    fetch("/api/devices").then(response => response.json()).then(data => {
      const catalog = data.laboratory ?? {};
      populate(catalog);
      setFlagships(data.flagships ?? {});
      setMaterials(Boolean(data.materialResponse));
      if (requested && (requested === "flagships" || requested === "inverse" || Object.prototype.hasOwnProperty.call(catalog, requested))) {
        choose(requested);
        show(true);
      } else {
        choose(catalog.sheath ? "sheath" : Object.keys(catalog)[0]);
      }
    }).catch(() => populate({}));
  }, []);
  const [open, show] = useState(false),
    [index, select] = useState(0);
  return (
    <>
      <button onClick={() => show(true)}>
        <FlaskConical />
        Device experiments
      </button>
      {open && (
        <Modal heading="Device experiments" close={() => show(false)}>
          <div className="study-lab">
            <div>
              <button aria-pressed={active==="flagships"} onClick={()=>choose("flagships")}>Flagship studies</button>
              {Object.keys(labPreviews).some(id=>studies[id]) && <p>Featured studies</p>}
              {Object.entries(labPreviews).map(([id,image])=>studies[id] && <button key={id} aria-pressed={active===id} onClick={()=>choose(id)}>
                <img width="54" height="34" alt="" style={{borderRadius:4}} src={image}/>{studies[id].title}
              </button>)}
              {Object.keys(studies).length > 0 && <p>Digital laboratory</p>}
              <button aria-pressed={active==="inverse"} onClick={()=>choose("inverse")}>Inverse design</button>
              <button aria-pressed={active==="bands"} onClick={()=>choose("bands")}>3D photonic bands</button>
              {Object.entries(studies).filter(([id])=>!labPreviews[id]).map(([id, study]) => (
                <button key={id} aria-pressed={active === id} onClick={() => choose(id)}>{study.title}</button>
              ))}
              <p>Coupled FEM study</p>
              <button aria-pressed={!active && index === -1} onClick={() => {choose(undefined); select(-1)}}>Heated microring</button>
              <p>Analytical models</p>
              {devices.map((d, i) => (
                <button key={d[0]} aria-pressed={!active && i === index} onClick={() => {choose(undefined); select(i)}}>
                  {d[1]}
                </button>
              ))}
            </div>
            {active === "flagships" ? <Flagships catalog={flagships} /> : active === "inverse" ? <InverseDesign available={materials} splitter={()=>choose("splitter")} /> : active === "bands" ? <Bands /> : active ? <Laboratory key={active} id={active} study={studies[active]} /> : index === -1 ? <RingStudy /> : <Response bend={bend} key={index} device={devices[index]} />}
          </div>
        </Modal>
      )}
    </>
  );
}
function Response({ device, bend }: { device: Device; bend: () => void }) {
  const [study, name, hint, x, y, label, factor] = device;
  const [values, set] = useState<number[][]>([]),
    [row, choose] = useState(4),
    [column, pick] = useState(50),
    [error, fail] = useState("");
  const xs = Array.from({ length: 101 }, (_, i) => x[1] + ((x[2] - x[1]) * i) / 100);
  const ys = Array.from({ length: 9 }, (_, i) => y[1] + ((y[2] - y[1]) * i) / 8);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/section/device", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ study, x: xs.map((n) => n * x[3]), y: ys.map((n) => n * y[3]) }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.error) throw Error(data.error);
        set(data.map((line: number[]) => line.map((v) => v * factor)));
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(e.message);
      });
    return () => controller.abort();
  }, []);
  if (!values.length) return <p>{error || "Calculating…"}</p>;
  const all = values.flat(),
    max = all.indexOf(Math.max(...all));
  return (
    <div>
      <h3>{name}</h3>
      <p>{hint}</p>
      {study === "bend" && (
        <button className="primary" onClick={bend}>
          Open fiber FEM study
        </button>
      )}
      {study === "particle" && (
        <button
          className="primary"
          onClick={() => window.open("/?volume&example=Mie%20sphere&heating", "_blank", "noopener")}
        >
          Open 3D FEM heating example ↗
        </button>
      )}
      <strong>
        {label} · {numeric(values[row][column], 6)}
      </strong>
      <small>
        {numeric(xs[0])} → {numeric(xs[100])} · range {numeric(Math.min(...values[row]))} –{" "}
        {numeric(Math.max(...values[row]))}
      </small>
      <CurvePlot values={values[row]} selected={column} pick={pick} />
      <label>
        {x[0]} · {numeric(xs[column])}
        <input type="range" min={0} max={100} value={column} onChange={(e) => pick(+e.target.value)} />
      </label>
      <label>
        {y[0]} · {numeric(ys[row])}
        <input type="range" min={0} max={8} value={row} onChange={(e) => choose(+e.target.value)} />
      </label>
      <details>
        <summary>Response map · rows by {y[0]}</summary>
        <Matrix
          columns={xs.filter((_, i) => i % 20 === 0)}
          rows={ys}
          values={values.flatMap((line) => line.filter((_, i) => i % 20 === 0))}
          selected={column % 20 === 0 ? row * 6 + column / 20 : -1}
          pick={(i) => {
            choose(Math.floor(i / 6));
            pick((i % 6) * 20);
          }}
        />
      </details>
      <button
        onClick={() => {
          choose(Math.floor(max / 101));
          pick(max % 101);
        }}
      >
        Find sampled maximum
      </button>
      <button
        onClick={() =>
          download(
            [
              [x[0], y[0], label].join(","),
              ...values.flatMap((line, j) => line.map((v, i) => [xs[i], ys[j], v].join(","))),
            ].join("\n"),
            study + ".csv",
          )
        }
      >
        Export CSV
      </button>
    </div>
  );
}
