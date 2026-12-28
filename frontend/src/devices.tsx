import { SystemFigure } from "./SystemFigure";
import { Flagships, type FlagshipCatalog } from "./FlagshipStudies";
import { InverseDesign } from "./InverseDesign";
import { labPreviews } from "./labPreviews";
import { Bands } from "./Bands";
import { Fragment, useEffect, useState } from "react";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Laboratory, type Study } from "./Laboratory";
import { RingStudy } from "./RingStudy";
import { devices,type Device } from "./analyticalDevices";
import { CurvePlot, Matrix } from "./experiment";
import { numeric, download } from "./model";
type Entry = { id: string; name: string; hint: string; group: string; category: string; image?: string };
export type Catalog = { laboratory: Record<string, Study>; flagships: FlagshipCatalog; materialResponse: boolean; projectedDesign?: boolean };
const topics: Record<string, string> = {
  wake: "Fluid flow",
  sorting: "Fluid flow",
  spiral: "Fluid flow",
  flow_trap: "Coupled",
  sheath: "Fluid flow",
  nanothermal: "Coupled",
  gpu: "Thermal",
  bimorph: "Coupled",
  suspension: "Fluid flow",
  equation: "Custom",
  magnet: "Electrical",
  resonance: "Acoustics",
  duct: "Acoustics",
  channel: "Fluid flow",
  pulse: "Propagation",
  mirror: "Coupled",
  separator: "Fluid flow",
  cooler: "Thermal",
  mzi: "Coupled",
  "analytical-absorber": "Metamaterials",
  "analytical-mems": "Electrical",
  "analytical-particle": "Thermal",
  "analytical-mixer": "Fluid flow",
  "analytical-bend": "Fibers",
};
const highlights: Record<string, [string, string]> = {
  router: ["Photonics", "Route two wavelengths into different output modes."],
  phase: ["Coupled", "Follow Joule heating through expansion to optical phase."],
  taper: ["Fibers", "Change the exit radius and compare the local mode indices."],
  particle: ["Thermal", "Check the surface temperature of a laser-heated sphere."],
  flow: ["Fluid flow", "Vary the sheath flow and inspect particle crossings."],
};
export function useExperiments() {
  const [catalog, store] = useState<Catalog>();
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const [active, setActive] = useState(() => new URLSearchParams(location.search).get("experiment") ?? "");
  useEffect(() => {
    const request = new AbortController();
    fetch("/api/devices", { signal: request.signal })
      .then((response) => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then((data) => {
        if (!data.laboratory || !data.flagships) throw Error();
        if (!request.signal.aborted) store(data);
      })
      .catch(() => {
        if (!request.signal.aborted) fail(true);
      });
    return () => request.abort();
  }, [attempt]);
  useEffect(() => {
    const pop = () => setActive(new URLSearchParams(location.search).get("experiment") ?? "");
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  const entries: Entry[] = [];
  if (catalog) {
    entries.push({
      id: "inverse",
      name: "Inverse design",
      group: "Coupled",
      category: "Design",
      hint: "Optimize material placement or fit a model to measurements.",
    });
    for (const [key, item] of Object.entries(catalog.flagships)) {
      const [group, hint] = highlights[key] ?? ["Coupled", item.control];
      entries.push({
        id: "flagship-" + key,
        name: key === "particle" ? item.title + " · verification" : item.title,
        group,
        hint,
        category: "Engineering",
      });
    }
    entries.push({
      id: "bands",
      name: "3D photonic bands",
      group: "Photonics",
      category: "Bands",
      hint: "Inspect eigenfields and dispersion through a periodic cell.",
    });
    for (const [id, study] of Object.entries(catalog.laboratory)) {
      entries.push({
        id,
        name: study.title,
        hint: study.experiment,
        group: topics[id] ?? "Photonics",
        image: labPreviews[id],
        category: "Laboratory",
      });
    }
    entries.push({
      id: "heated-ring",
      name: "Heated microring",
      group: "Coupled",
      category: "Coupled FEM",
      hint: "Tune the heater and optimize the coupling gap.",
    });
    for (const [key, name, hint] of devices) {
      const id = "analytical-" + key;
      entries.push({
        id,
        name,
        hint,
        group: topics[id] ?? "Photonics",
        image: labPreviews[id],
        category: "Analytical",
      });
    }
  }
  const current = entries.find((e) => e.id === (active === "flagships" ? "flagship-phase" : active));
  function choose(id: string) {
    const target = new URL(location.href);
    target.searchParams.delete("editor");
    target.searchParams.delete("example");
    if (id) {
      target.searchParams.delete("gallery");
      target.searchParams.set("experiment", id);
    } else {
      target.searchParams.delete("experiment");
      target.searchParams.set("gallery","experiments");
    }
    if (!active && id) history.pushState({ fromGallery: true }, "", target);
    else if (!id && history.state?.fromGallery) {
      history.back();
      return;
    } else history.replaceState(history.state, "", target);
    setActive(id);
  }
  return {
    catalog,
    entries,
    active,
    current,
    choose,
    failed,
    reload: () => {
      fail(false);
      retry((i) => i + 1);
    },
  };
}

export function Devices({
  lab,
  bend,
  createProject,
}: {
  lab: ReturnType<typeof useExperiments>;
  bend: () => void;
  createProject: import("./TemplateButton").CreateProject;
}) {
  const { catalog, current, choose, active } = lab;
  const device = devices.find(([key]) => "analytical-" + key === active);
  const title = current?.name ?? "Experiments";
  useEffect(() => {
    const original = document.title;
    document.title = title + " · OptiFEM Studio";
    const content = document.querySelector<HTMLElement>(".experiment-content");
    content?.scrollTo(0, 0);
    content?.focus({ preventScroll: true });
    document.querySelector(".experiment-nav button[aria-pressed=true]")?.scrollIntoView({ block: "nearest" });
    return () => {
      document.title = original;
    };
  }, [title]);
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !document.querySelector("dialog[open]") &&
        !(event.target instanceof HTMLSelectElement)
      )
        choose("");
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [choose]);
  return (
    <main className="experiment-page">
      <div className="experiment-top">
        <button onClick={() => choose("")}>
          <ArrowLeft /> Back to gallery
        </button>
        <h1>{title}</h1>
        {current && (
          <a href={location.href} target="_blank" rel="noopener" aria-label="Open experiment in new tab">
            <ExternalLink />
            <span>Open in new tab</span>
          </a>
        )}
      </div>
      {!current || !catalog ? (
        <div className="experiment-notice" role="status">
          {lab.failed ? (
            <>
              <p>Could not load the experiment catalog.</p>
              <button onClick={lab.reload}>Retry</button>
            </>
          ) : catalog ? (
            "This experiment is unavailable. Choose another from the gallery."
          ) : (
            "Loading experiments…"
          )}
        </div>
      ) : (
        <>
          <select
            aria-label="Switch experiment"
            className="experiment-picker"
            value={current.id}
            onChange={(e) => choose(e.target.value)}
          >
            {lab.entries.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name} · {entry.category}
              </option>
            ))}
          </select>
          <div className="study-lab">
            <div className="experiment-nav" role="navigation" aria-label="Experiments">
              {lab.entries.map((entry, i) => (
                <Fragment key={entry.id}>
                  {entry.category !== lab.entries[i - 1]?.category && <p>{entry.category}</p>}
                  <button aria-pressed={entry.id === current.id} onClick={() => choose(entry.id)}>
                    {entry.name}
                  </button>
                </Fragment>
              ))}
            </div>
            <section className="experiment-content" tabIndex={-1} aria-label={title} key={current.id}>
              {current.id !== "inverse" && current.id !== "bands" && <SystemFigure id={current.id} />}
              {current.id.startsWith("flagship-") ? (
                <Flagships
                  createProject={createProject}
                  catalog={catalog.flagships}
                  id={current.id.slice(9)}
                  select={(id) => choose("flagship-" + id)}
                />
              ) : active === "inverse" ? (
                <InverseDesign advanced={catalog.projectedDesign} available={catalog.materialResponse} splitter={() => choose("splitter")} />
              ) : active === "bands" ? (
                <Bands />
              ) : active === "heated-ring" ? (
                <RingStudy />
              ) : device ? (
                <Response bend={bend} device={device} />
              ) : (
                <Laboratory createProject={createProject} id={active} study={catalog.laboratory[active]} />
              )}
            </section>
          </div>
        </>
      )}
    </main>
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
