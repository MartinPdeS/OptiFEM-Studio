import "./library.css";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BookOpen, Star } from "lucide-react";
import { Modal } from "../controls";
import { formatQuantity } from "../quantities";
import { catalog, opticalRange, sample, unavailable, type Reference, type Study } from "./library";

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace("aluminum", "aluminium")
    .replace(/[₀-₉]/g, (c) => String(c.charCodeAt(0) - 8320))
    .replace(/[^a-z0-9]/g, "");
function Dispersion({ item, nm }: { item: Reference; nm: number }) {
  const [hover, inspect] = useState<number>();
  const range = opticalRange(item);
  if (!range) return null;
  const [low, high] = range;
  const rows =
    item.spectrum?.rows ??
    Array.from({ length: 201 }, (_, i) => {
      const x = i === 200 ? high : low + ((high - low) * i) / 200;
      return [x, sample(item, x)!.n, 0];
    });
  const min = Math.min(...rows.map((r) => r[1]), ...(item.spectrum ? [0] : []));
  const max = Math.max(...rows.flatMap((r) => r.slice(1)));
  const x = (v: number) => 44 + (300 * (v - low)) / (high - low);
  const y = (v: number) => 10 + (86 * (max - v)) / (max - min || 1);
  const position = hover ?? nm;
  const point = position >= low && position <= high ? sample(item, position) : null;
  return (
    <div className="dispersion">
      <div>
        <b>n {point?.n.toFixed(5) ?? "—"}</b>
        {item.spectrum && <b>κ {point?.loss.toFixed(5) ?? "—"}</b>}
        <span>{formatQuantity(position, "nm", 6)}</span>
      </div>
      <svg
        viewBox="0 0 352 119"
        role="img"
        aria-label="Optical constants by wavelength"
        onPointerLeave={() => inspect(undefined)}
        onPointerMove={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          const fraction = (((event.clientX - bounds.left) * 352) / bounds.width - 44) / 300;
          inspect(Math.min(high, Math.max(low, low + fraction * (high - low))));
        }}
      >
        {[min, (max + min) / 2, max].map((v) => (
          <g key={v}>
            <path d={"M44 " + y(v) + "h300"} stroke="var(--line)" />
            <text x="39" y={y(v) + 3} textAnchor="end">
              {+v.toPrecision(4)}
            </text>
          </g>
        ))}
        <text x="44" y="114">
          {low} nm
        </text>
        <text x="344" y="114" textAnchor="end">
          {high} nm
        </text>
        {(item.spectrum ? [1, 2] : [1]).map((i) => (
          <polyline
            key={i}
            points={rows.map((r) => x(r[0]) + "," + y(r[i])).join(" ")}
            fill="none"
            strokeWidth="1.8"
            stroke={i === 1 ? "var(--blue)" : "#d78b38"}
          />
        ))}
        {point && <path d={"M" + x(position) + " 8v90"} stroke="currentColor" strokeDasharray="3 3" />}
      </svg>
    </div>
  );
}

export function Library({
  study,
  target,
  assign,
  children,
  editor,
}: {
  study: Study;
  target: string;
  assign: (entry: Reference, selection: Study, elastic: boolean) => void;
  children: ReactNode;
  editor: string;
}) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [page, show] = useState<"Catalog" | "Editor">();
  const [extra, setExtra] = useState<Reference[]>([]);
  useEffect(() => {
    if (page !== "Catalog") return;
    const controller = new AbortController();
    fetch("/api/materials", {signal: controller.signal})
      .then(response => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then(setExtra)
      .catch(() => { if (!controller.signal.aborted) warn("Institutional materials unavailable."); });
    return () => controller.abort();
  }, [page]);
  const [complete, includeAll] = useState("");
  const [elastic, includeElastic] = useState("");
  const [query, search] = useState("");
  const [compatible, restrict] = useState(true);
  const [chosen, pick] = useState("");
  const [error, warn] = useState("");
  const [stars, star] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("catalog-stars") ?? "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const close = () => {
    show(undefined);
    warn("");
    search("");
    pick("");
    restrict(true);
    includeAll("");
    includeElastic("");
  };
  const button = (
    <button
      className="browse-materials"
      ref={anchor}
      onClick={() => show("Catalog")}
      data-help="Browse reference data or manage your own materials."
    >
      <BookOpen />
      Material library
    </button>
  );
  if (!page) return button;

  const term = normalize(query);
  const matches = [...catalog, ...extra].filter((item) =>
    [item.name, item.formula, item.family, item.model ?? ""].some((s) => normalize(s).includes(term)),
  );
  const exact = matches.find((m) => term && (normalize(m.name) === term || normalize(m.formula) === term));
  const eligible = matches.filter((item) => !unavailable(item, study));
  const list = (compatible && !query ? eligible : matches)
    .slice()
    .sort(
      (a, b) =>
        Number(stars.includes(b.name)) - Number(stars.includes(a.name)) ||
        a.family.localeCompare(b.family) ||
        a.name.localeCompare(b.name),
    );
  if (exact) list.splice(0, 0, ...list.splice(list.indexOf(exact), 1));
  const item = list.find((entry) => entry.name === chosen) ?? list[0];
  const fields = [...study.fields];
  if (item) for (const key of ["n","k","sigma","eps"] as const) {
    if (!fields.includes(key) && !unavailable(item, {...study, fields:[key]})) fields.push(key);
  }
  const expanded = fields.length > study.fields.length;
  const selection = complete === item?.name && expanded ? {...study, fields} : study;
  const hasElastic = study.structural && item?.young !== undefined && item.poisson !== undefined && item.expansion !== undefined;
  const reason = item ? unavailable(item, study) : "";
  const portal = anchor.current?.closest(".work2,.work3") ?? document.body;
  return (
    <>
      {button}
      {page &&
        createPortal(
          <Modal heading="Material library" close={close}>
            <div className="catalog-tabs">
              <button aria-pressed={page === "Catalog"} onClick={() => show("Catalog")}>
                Catalog
              </button>
              <button aria-pressed={page === "Editor"} onClick={() => show("Editor")}>
                {editor}
              </button>
            </div>
            {page === "Editor" ? (
              children
            ) : (
              <div className="material-catalog">
                <div className="catalog-left">
                  <input
                    autoFocus type="search"
                    aria-label="Search materials"
                    placeholder="Name, formula or family"
                    value={query}
                    onChange={(e) => {
                      search(e.target.value);
                      pick("");
                      warn("");
                    }}
                  />
                  {!query && (
                    <div className="catalog-filter">
                      <button
                        aria-pressed={compatible}
                        onClick={() => {
                          restrict(true);
    includeAll("");
    includeElastic("");
                          warn("");
                        }}
                      >
                        For this study · {eligible.length}
                      </button>
                      <button
                        aria-pressed={!compatible}
                        onClick={() => {
                          restrict(false);
                          warn("");
                        }}
                      >
                        All · {catalog.length + extra.length}
                      </button>
                    </div>
                  )}
                  {query && <small className="match-count" role="status">{matches.length} found · {eligible.length} suitable for this study</small>}
                  <div className="catalog-list" key={query + compatible}>
                    {!list.length && (
                      <p>
                        {query
                          ? "No matching materials."
                          : "No complete match. Browse all materials or use " + editor + "."}
                      </p>
                    )}
                    {list.map((entry, i) => {
                      const group =
                        entry === exact ? "Exact match" : stars.includes(entry.name) ? "Favorites" : entry.family;
                      const previous = list[i - 1];
                      return (
                        <div key={entry.name}>
                          {(!previous ||
                            previous === exact ||
                            group !== (stars.includes(previous.name) ? "Favorites" : previous.family)) && (
                            <h4>{group}</h4>
                          )}
                          <button
                            aria-pressed={entry === item}
                            onClick={() => {
                              pick(entry.name);
                              warn("");
                            }}
                          >
                            {entry.name}
                            <small>{entry.formula}</small>
                            {study.fields.length > 0 && <span className="property-preview">
                              {study.fields.map(key => {
                                const range = key === "n" && opticalRange(entry);
                                if (range && (study.nm < range[0] || study.nm > range[1])) return null;
                                const value = key === "n" ? sample(entry, study.nm)?.n : entry[key];
                                if (value == null || !Number.isFinite(value)) return null;
                                const [symbol, unit] = {n:["n", ""], k:["k", " W/(m·K)"], sigma:["σ", " S/m"], eps:["εᵣ", ""]}[key];
                                return <span key={key}>{symbol} {Number(value.toPrecision(4))}{unit}</span>;
                              })}
                            </span>}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
                {item && (
                  <div className="catalog-detail">
                    <div className="catalog-data" key={item.name}>
                      <div className="catalog-title">
                        <h3>{item.name}</h3>
                        <button
                          aria-label="Favorite"
                          aria-pressed={stars.includes(item.name)}
                          onClick={() => {
                            const next = stars.includes(item.name)
                              ? stars.filter((n) => n !== item.name)
                              : [...stars, item.name];
                            pick(item.name);
                            star(next);
                            try {
                              localStorage.setItem("catalog-stars", JSON.stringify(next));
                            } catch {
                              warn("Favorites are available for this session only.");
                            }
                          }}
                        >
                          <Star />
                        </button>
                      </div>
                      <small>
                        {item.family}
                        {item.formula && " · " + item.formula}
                      </small>
                      {study.fields.includes("n") ? (
                        <Dispersion item={item} nm={study.nm} />
                      ) : (
                        opticalRange(item) && (
                          <details>
                            <summary>Optical dispersion</summary>
                            <Dispersion item={item} nm={study.nm} />
                          </details>
                        )
                      )}
                      {item.alpha !== undefined && item.alpha !== 0 && <TemperatureCurve slope={item.alpha} property="Resistivity"/>}
                      {item.n !== undefined && (
                        <div>
                          Refractive index <b>{item.n}</b>
                        </div>
                      )}
                      {(
                        [
                          ["k", "Thermal conductivity", "W/m K"],
                          ["rho", "Density", "kg/m³"],
                          ["cp", "Specific heat", "J/kg/K"],
                          ["young", "Young’s modulus [100]", "Pa"],
                          ["poisson", "Poisson ratio [100]", ""],
                          ["expansion", "Thermal expansion", "1/K"],
                          ["c11", "Cubic C₁₁", "Pa"],
                          ["c12", "Cubic C₁₂", "Pa"],
                          ["c44", "Cubic C₄₄", "Pa"],
                          ["capacity", "Volumetric heat capacity", "J/m³/K"],
                          ["sigma", "Electrical conductivity", "S/m"],
                          ["alpha", "Resistivity slope", "1/K"],
                          ["eps", "Relative permittivity", ""],
                        ] as const
                      ).map(
                        ([field, label, unit]) =>
                          item[field] !== undefined && (
                            <div className="catalog-value" key={field}>
                              {label}
                              <b>{formatQuantity(item[field]!, unit, 5)}</b>
                            </div>
                          ),
                      )}
                      <p>
                        {item.n !== undefined
                          ? "Ideal lossless approximation."
                          : "Nominal bulk values near room temperature."}{" "}
                        {item.model ? "Lossless optical fit." : item.spectrum ? "Measured n and κ." : ""}{" "}
                        {item.family === "Semiconductors" ? "Electrical conductivity depends on doping." : ""}
                      </p>
                      {item.tensor && <p>Optical εᵣ tensor {item.tensor.map(row=> "["+row.join(", ")+"]").join(" ")}</p>}
                      {item.stiffnessFit && <p>Cubic stiffness at 300 K. Python fit available for {item.stiffnessFit.openRange[0]} K &lt; T &lt; {item.stiffnessFit.openRange[1]} K.</p>}
                      {item.note && <p>{item.note}</p>}
                      {item.temperature && <p>Reference temperature {item.temperature} K</p>}
                      {Object.entries(item.tables ?? {}).map(([key,rows]) =>
                        <p key={key}>{key} interpolated over {rows[0][0]}–{rows.at(-1)![0]} K</p>)}
                      {item.uncertainty && <p>Absolute uncertainties in SI {Object.entries(item.uncertainty).map(([key,value]) => key + " ± " + value).join(", ")}</p>}
                      {Object.keys(item.sources).length > 0 && (
                        <details>
                          <summary>Sources</summary>
                          <div className="catalog-links">
                            {Object.entries(item.sources).map(([label, url]) => (
                              <a href={url} key={label} target="_blank" rel="noreferrer">
                                {label} ↗
                              </a>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                    <div
                      className="catalog-action"
                      data-help="By default, update the active physics. Heat transfer replaces conductivity and heat capacity and clears custom thermal slopes. Current replaces conductivity and resistivity slope. Region sources stay in place."
                    >
                      {!reason && expanded && <label><input type="checkbox" checked={complete === item.name} onChange={event=>includeAll(event.target.checked ? item.name : "")}/>Include other compatible properties</label>}
                      {!reason && hasElastic && <label><input type="checkbox" checked={elastic === item.name} onChange={event=>includeElastic(event.target.checked ? item.name : "")}/>Use uniform elasticity and expansion for the entire domain (isotropic approximation)</label>}
                      {error && <p role="alert">{error}</p>}
                      {reason ? (
                        <p className="warn">{reason}</p>
                      ) : (
                        <small>
                          Update{" "}
                          {selection.fields
                            .map((field) => ({ n: "optical", k: "thermal", sigma: "DC", eps: "electrostatic" })[field])
                            .join(" and ")}{" "}
                          properties.
                        </small>
                      )}
                      <button
                        className="primary"
                        disabled={!!reason}
                        onClick={() => {
                          try {
                            assign(item, selection, !!hasElastic && elastic === item.name);
                            close();
                          } catch (e) {
                            warn((e as Error).message);
                          }
                        }}
                      >
                        Assign to {target}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </Modal>,
          portal,
        )}
    </>
  );
}


export function TemperatureCurve({slope,property}:{slope:number;property:string}) {
  const [fraction,inspect] = useState(0.5);
  const span = Math.min(20,0.5/Math.abs(slope));
  const delta = span*(2*fraction-1);
  const rise = Math.sign(slope)*24;
  return <figure className="temperature-curve" data-help="Linear material model near 293.15 K. Values are relative to the reference temperature. The preview does not establish a valid operating range.">
    <figcaption>{property} · {(293.15+delta).toFixed(2)} K · {(100*(1+slope*delta)).toFixed(2)}%</figcaption>
    <svg viewBox="0 0 280 90" role="img" aria-label={property+" relative to 293.15 K"}
      onPointerLeave={()=>inspect(.5)} onPointerMove={event=>{
        const bounds=event.currentTarget.getBoundingClientRect();
        inspect(Math.max(0,Math.min(1,((event.clientX-bounds.left)*280/bounds.width-32)/216)));
      }}>
      <path d="M32 36H248M140 4V68" stroke="var(--line)"/>
      <path d={`M32 ${36+rise} L248 ${36-rise}`} stroke="var(--accent)" strokeWidth="2"/>
      <circle cx={32+216*fraction} cy={36-rise*(2*fraction-1)} r="4" fill="var(--accent)"/>
      <text x="32" y="82">{(293.15-span).toFixed(2)} K</text>
      <text x="248" y="82" textAnchor="end">{(293.15+span).toFixed(2)} K</text>
    </svg>
  </figure>;
}
