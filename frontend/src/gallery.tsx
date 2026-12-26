import { useState } from "react";
import { Search, ArrowUpRight, X } from "lucide-react";
import { previews, captions } from "./examplePreviews";

type Entry<Name extends string> = readonly [Name, string, string];
export function exampleTopics(name: string, group: string): string[] {
  const topics = [group];
  if (["Split-ring metamaterial", "Asymmetric metasurface", "Fishnet metamaterial", "Crossed bilayer grating", "Thermal cloak", "Thermal concentrator"].includes(name))
    topics.push("Metamaterials");
  if (name.startsWith("Photonic crystal ")) topics.push("Photonic crystals");
  if (group === "Maxwell" && name !== "Empty TEM guide") topics.push("Photonics");
  return topics;
}

export function Gallery<Name extends string>({
  open,
  catalog,
  additions = [],
  note,
}: {
  open: (name: Name) => void;
  catalog: readonly Entry<Name>[];
  additions?: readonly Entry<Name>[];
  note: string;
}) {
  const [category, filter] = useState("All"),
    [query, search] = useState("");
  const visible = (category === "New" ? additions : catalog).filter(
    (entry) =>
      (category === "All" || category === "New" || exampleTopics(entry[0], entry[1]).includes(category)) &&
      [...entry, ...exampleTopics(entry[0], entry[1]), captions[entry[0]]].join(" ").toLowerCase().includes(query.toLowerCase().trim().replace(/meta[ -]+material/g, "metamaterial")),
  );
  return (
    <div className="gallery">
      <div className="filters">
        <div className="categories">
          {["All", ...(additions.length ? ["New"] : []), ...new Set(catalog.flatMap(([name, group]) => exampleTopics(name, group)))].map((group) => (
            <button key={group} aria-pressed={category === group} onClick={() => filter(group)}>
              {group}
            </button>
          ))}
        </div>
        <div className="search">
          <Search />
          <input
            placeholder="Find an example"
            aria-label="Find an example"
            type="search"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </div>
      </div>
      <div className="models" key={category + ":" + query}>
        {visible.map(([name, group, hint]) => (
          <div className="example-entry" key={name}>
              <button className="model" onClick={() => open(name)}>
            <img src={previews[name]} alt="" />
            <span className="caption">
              {group} · {captions[name]}
            </span>
            <strong>
              {name}
              <ArrowUpRight />
            </strong>
            <span>{hint}</span>
          </button>
              <Benchmark name={name}/>
            </div>
        ))}
        {!visible.length && (
          <div className="no-match">
            No matching examples
            <button
              onClick={() => {
                search("");
                filter("All");
              }}
            >
              <X /> Clear filters
            </button>
          </div>
        )}
      </div>
      <div className="gallery-note">
        {visible.length} of {catalog.length} · {note} · Individual color scales
      </div>
    </div>
  );
}

const benchmarks:Record<string,[string,string]>={
  "Layered capacitor":["A07","Layered capacitor charge"],
  "Thermal barrier":["A01","Slab heat flux"],
  "Heat spreader":["A01","Slab heat flux"],
  "Convection cooling":["A02","Convective wall rise"],
  "Buried heat source":["A03","Internal heating"],
  "Buried heater":["A03","Internal heating"],
  "Annular heater":["A03","Internal heating"],
  "Annular microheater":["A03","Internal heating"],
  "Conducting via":["A08","Resistor power"],
  "Via array":["A08","Resistor power"],
  "Resistive plug":["A08","Resistor power"],
  "Two-mode interference":["A15","PEC guide second mode"],
  "Empty TEM guide":["A17","TEM transmission"],
  "Dielectric slab":["A17","TEM transmission"],
  "Bragg reflector":["A16","Bragg X band edge"],
  "Serpentine heater":["M01","Joule heating"],
  "Current bottleneck":["M01","Joule heating"],
  "Heated strip":["M01","Joule heating"],
  "Fuse link":["M01","Joule heating"],
  "Transient microheater":["M01","Joule heating"],
  "Perforated bridge":["M01","Joule heating"],
  "Ring-heated guide":["M04","Heated ring shift"],
  "Thermal crosstalk":["M05","Thermo-optic switch"],
  "Thermo-optic pair":["M05","Thermo-optic switch"],
  "Step-index fiber":["X01","Fiber LP01 against PyFiberModes"],
  "Mie sphere":["X02","Sphere against PyMieSim"],
  "Particle flow cell":["M06","Shear-flow tracer"],
  "Channel startup":["X10","Rectangular duct flow"],
  "Heated microchannel":["X10","Rectangular duct flow"],
};
export function Benchmark({name}:{name:string}){
  const match=benchmarks[name];
  if(!match)return null;
  const [id,title]=match;
  return <a className="benchmark-link" target="_blank" rel="noopener noreferrer"
    title={"Related reference problem · "+title+" · Example parameters may differ"}
    aria-label={"Related benchmark "+id+" · "+title}
    href={"https://martinpdes.github.io/OptiFEM-Benchmarks/#"+id}>Related benchmark · {id} ↗</a>;
}
