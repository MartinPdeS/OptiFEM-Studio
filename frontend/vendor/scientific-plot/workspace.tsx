import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  chartConfig,
  defaultPanel,
  formats,
  readDataset,
  themes,
  type ChartConfig,
  type ChartPanel,
} from "./chart.js";
import { operations } from "./scientific-plot.js";
import { ChartPane, type Probe } from "./panel.js";
import { publish } from "./output.js";
import type { PlotProps, PlotSeries } from "./plots.js";

type WorkspaceProps = Pick<
  PlotProps,
  | "series"
  | "horizontal"
  | "vertical"
  | "filename"
  | "onSample"
  | "onSelect"
  | "configuration"
  | "allowStyleSaving"
  | "onConfigure"
>;
const css = `
dialog.sp-work {box-sizing:border-box; width:min(1440px,96vw);height:min(920px,94dvh);max-width:96vw;max-height:94dvh;margin:auto;padding:0;border:1px solid #394655;border-radius:14px;color:#e8eef5;background:#171e27;font:14px/1.45 system-ui;color-scheme:dark;overflow:hidden}
dialog.sp-work::backdrop{background:#020811ad}
.sp-work *{box-sizing:border-box}
.sp-work .sp-bar,.sp-work .sp-row{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.sp-work .sp-bar{padding:10px 14px;border-bottom:1px solid #374351;background:#202936}
.sp-work .sp-bar select {width:auto;min-width:68px}
.sp-work .sp-bar button:last-child{margin-left:7px;background:#35475a}
.sp-work .sp-settings input::file-selector-button{border:0;border-radius:4px;padding:4px 8px;color:#ffbd80;background:#453528;cursor:pointer}
.sp-work .sp-bar strong{font-size:15px;margin-right:auto}
.sp-work .sp-body{display:grid;grid-template-columns: minmax(0,1fr) 284px;min-height:0}
.sp-work .sp-paper{min-width:0;overflow:auto;display:flex;padding:clamp(10px,2vw,34px);background:#101720}
.sp-work .sp-paper svg{display:block;position:static;width:100%;height:auto;flex:none;margin:auto;box-shadow:0 10px 40px #0005;background:white;max-width:none;min-width:500px;aspect-ratio:auto}
.sp-work .sp-settings{overflow:auto;padding:16px;border-left:1px solid #374351}
.sp-work label{display:grid;gap:4px;margin:9px 0;color:#bdcadd;font-size:12px;min-width:0}
.sp-work label:has(input[type=checkbox]){display:flex;align-items:center;gap:8px;font-size:13px}
.sp-work summary{cursor:pointer;padding:12px 0;font-weight:600;color:#e5edf8}
.sp-work details{border-top:1px solid #344250;margin-top:12px}
.sp-work :is(select,input:not([type=checkbox]),button){background:#111821;border:1px solid #405065;color:#eff4fa;padding:6px 9px;border-radius:6px;min-width:0;min-height:31px;max-width:100%;font:13px system-ui}
.sp-work label :is(input:not([type=checkbox]),select){width:100%}
.sp-work input[type=checkbox]{width:15px;height:15px;accent-color:#ffac5e}
.sp-work button{cursor:pointer}
.sp-work button:hover{border-color:#ffac5e}
.sp-work button:disabled{opacity:.42;cursor:default}
.sp-work button[aria-pressed=true]{color:#ffb369;background:#3c3027;border-color:#97663e}
.sp-work .sp-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.sp-work small{display:block;color:#a6bad2;font-size:12px;overflow-wrap:anywhere}
.sp-work [role=alert]{color:#ffc99e}
@media(max-width:820px){.sp-work .sp-body{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(175px,48fr) minmax(120px,52fr)}.sp-work .sp-paper svg{min-width:0}.sp-work .sp-settings{border-top:1px solid #394655}.sp-work .sp-bar{padding:7px;gap:4px}.sp-work .sp-bar strong{width:100%}.sp-work .sp-bar :is(button,select){padding:4px 7px}}
`;

export function PlotWorkspace({
  series,
  horizontal,
  vertical,
  filename = "plot",
  allowStyleSaving = true,
  configuration,
  onConfigure,
  onSample,
  onSelect,
}: WorkspaceProps) {
  const dialog = useRef<HTMLDialogElement>(null),
    svg = useRef<SVGSVGElement>(null);
  const [open, show] = useState(false),
    [active, activate] = useState(0),
    [focus, inspect] = useState<Probe>(),
    [scale, resize] = useState(3);
  const [extra, importData] = useState<PlotSeries[]>([]),
    [message, notify] = useState("");
  const [local, store] = useState(() => {
    if (configuration) return configuration;
    const initial = chartConfig();
    if (series.length === 2) initial.panels[0].secondary = 1;
    return initial;
  });
  const config = configuration && onConfigure ? configuration : local;
  const [templates, setTemplates] = useState<Record<string, ChartConfig>>(() => {
    if (!allowStyleSaving) return {};
    try {
      return JSON.parse(localStorage.getItem("scientific-plot.templates.v1") || "{}") ?? {};
    } catch {
      return {};
    }
  });
  const [name, rename] = useState("");
  const data = useMemo(() => (extra.length ? [...series, ...extra] : series), [series, extra]);
  const index = Math.min(active, config.panels.length - 1);
  const p = config.panels[index];
  const change = (patch: Partial<ChartConfig>) => {
    const next = { ...config, ...patch };
    store(next);
    onConfigure?.(next);
    inspect(undefined);
    notify("");
  };
  const edit = (patch: Partial<ChartPanel>) =>
    change({ panels: config.panels.map((panel, i) => (i === index ? { ...panel, ...patch } : panel)) });
  const complex = ["Bode", "Nyquist", "Smith"].includes(p.format),
    cart = p.format === "Cartesian";
  const datasets = data.map((s, i) => (
    <option key={i} value={i}>
      {s.name}
    </option>
  ));
  const check = (title: string, value: boolean, update: (value: boolean) => void) => (
    <label>
      <input type="checkbox" checked={value} onChange={(e) => update(e.target.checked)} />
      {title}
    </label>
  );
  const field = (
    title: string,
    k: "title" | "xLabel" | "yLabel" | "rightLabel" | "interval" | "reference" | "note" | "noteX" | "noteY",
    number = false
  ) => (
    <label>
      {title}
      <input
        type={number ? "number" : "text"}
        maxLength={45}
        value={p[k]}
        onChange={(e) => edit({ [k]: e.target.value })}
      />
    </label>
  );
  const choose = (
    title: string,
    value: string | number,
    items: ReactNode,
    update: (value: string) => void
  ) => (
    <label>
      {title}
      <select aria-label={title} value={value} onChange={(e) => update(e.target.value)}>
        {items}
      </select>
    </label>
  );
  const opts = (values: readonly (string | number)[]) => values.map((v) => <option key={v}>{v}</option>);
  const rows = Math.ceil(config.panels.length / config.columns);
  const columns = config.columns;
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  return (
    <>
      <button
        type="button"
        aria-label="Explore plots"
        title="Advanced plots and export"
        onClick={() => show(true)}
      >
        Explore
      </button>
      {open &&
        createPortal(
          <dialog
            className="sp-work"
            aria-label="Plot workspace"
            ref={dialog}
            onClose={() => {
              show(false);
              onSample?.(null);
            }}
            style={{ display: "grid", gridTemplateRows: "auto minmax(0,1fr)" }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <style>{css}</style>
            <div className="sp-bar">
              <strong>Plot workspace</strong>
              <select aria-label="Output resolution" value={scale} onChange={(e) => resize(+e.target.value)}>
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}×
                  </option>
                ))}
              </select>
              {(["SVG", "PNG", "PDF"] as const).map((f) => (
                <button
                  type="button"
                  key={f}
                  title={
                    f === "PDF"
                      ? "High-resolution raster PDF"
                      : f === "SVG"
                      ? "Editable vector output"
                      : "High-resolution image"
                  }
                  onClick={() => {
                    const error = svg.current!.querySelector("[data-chart-error]");
                    if (error) return notify("Resolve the plot error before exporting.");
                    publish(svg.current!, f, scale, filename).catch((e) => notify(e.message));
                  }}
                >
                  {f}
                </button>
              ))}
              <button type="button" aria-label="Close plot workspace" onClick={() => dialog.current?.close()}>
                Close
              </button>
            </div>
            <div className="sp-body">
              <div className="sp-paper">
                <svg
                  ref={svg}
                  role="img"
                  aria-label="Publication preview"
                  viewBox={`0 0 ${760 * columns} ${480 * rows}`}
                  fontFamily={config.font}
                  fontSize={config.size}
                  fill="#17283c"
                  style={{ aspectRatio: (760 * columns) / (480 * rows) }}
                >
                  <rect width="100%" height="100%" fill="white" />
                  {config.panels.map((panel, i) => (
                    <g
                      key={i}
                      transform={`translate(${760 * (i % config.columns)} ${
                        480 * Math.floor(i / config.columns)
                      })`}
                    >
                      <ChartPane
                        data={data}
                        horizontal={horizontal}
                        vertical={vertical}
                        config={config}
                        panel={panel}
                        id={i}
                        focus={focus}
                        inspect={(next, sample, select) => {
                          inspect(next);
                          if (sample && sample.series < series.length) {
                            onSample?.(sample);
                            if (select) onSelect?.(sample);
                          }
                        }}
                      />
                    </g>
                  ))}
                </svg>
              </div>
              <div className="sp-settings">
                <div className="sp-row">
                  {config.panels.map((_, i) => (
                    <button
                      type="button"
                      key={i}
                      aria-label={"Panel " + (i + 1)}
                      aria-pressed={i === index}
                      onClick={() => activate(i)}
                    >
                      {i + 1}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={config.panels.length >= 4}
                    onClick={() => {
                      activate(config.panels.length);
                      change({ panels: [...config.panels, { ...p }] });
                    }}
                  >
                    + Panel
                  </button>
                  {config.panels.length > 1 && (
                    <button
                      type="button"
                      aria-label="Remove panel"
                      onClick={() => {
                        activate(0);
                        change({
                          panels: config.panels.filter((_, i) => i !== index),
                          columns: config.panels.length === 2 ? 1 : config.columns,
                        });
                      }}
                    >
                      −
                    </button>
                  )}
                </div>
                {config.panels.length > 1 && (
                  <>
                    {choose(
                      "Layout",
                      config.columns,
                      <>
                        <option value="1">Stacked</option>
                        <option value="2">Two columns</option>
                      </>,
                      (v) => change({ columns: +v as 1 | 2 })
                    )}
                    {check("Link cursors by source X", config.linked, (linked) => change({ linked }))}
                  </>
                )}
                {choose(
                  "Chart type",
                  p.format,
                  formats.map((f) => (
                    <option
                      disabled={data.length < 2 && ["Waterfall", "Smith", "Bode", "Nyquist"].includes(f)}
                      key={f}
                    >
                      {f}
                    </option>
                  )),
                  (v) =>
                    edit({
                      ...defaultPanel,
                      primary: p.primary,
                      format: v as ChartPanel["format"],
                      secondary: ["Bode", "Nyquist", "Smith"].includes(v)
                        ? data.findIndex(
                            (s, i) =>
                              i !== p.primary &&
                              (s.horizontal ?? horizontal) === (data[p.primary]?.horizontal ?? horizontal)
                          )
                        : -1,
                    })
                )}
                {choose(
                  complex ? "Real part" : p.format === "Waterfall" ? "Match axes with" : "Dataset",
                  p.primary,
                  datasets,
                  (v) => edit({ primary: +v })
                )}
                {(complex || cart) &&
                  choose(
                    complex ? "Imaginary part" : p.operation === "Original" ? "Overlay" : "Reference dataset",
                    p.secondary,
                    <>
                      {!complex && <option value="-1">None</option>}
                      {datasets}
                    </>,
                    (v) => edit({ secondary: +v })
                  )}
                {cart &&
                  p.secondary >= 0 &&
                  p.operation === "Original" &&
                  check("Right Y axis", p.right, (right) => edit({ right }))}
                {complex && (
                  <small>
                    Use paired samples at identical X coordinates.
                    {p.format === "Bode"
                      ? " X is positive frequency, H is a dimensionless transfer ratio."
                      : ""}
                  </small>
                )}
                {p.format === "Smith" && (
                  <>
                    {choose("Smith input", p.smith, opts(["Reflection", "Impedance"]), (v) =>
                      edit({ smith: v as ChartPanel["smith"] })
                    )}
                    {p.smith === "Impedance" &&
                      choose("Reference impedance (Ω)", p.impedance, opts([25, 50, 75, 100]), (v) =>
                        edit({ impedance: +v })
                      )}
                  </>
                )}
                {p.format === "Polar" &&
                  choose("X angle", p.angle, opts(["Degrees", "Radians"]), (v) =>
                    edit({ angle: v as ChartPanel["angle"] })
                  )}
                {cart && (
                  <>
                    {choose(
                      "Transform",
                      p.operation,
                      operations.map((op, i) => (
                        <option key={op} disabled={i >= operations.indexOf("Difference") && p.secondary < 0}>
                          {op}
                        </option>
                      )),
                      (v) =>
                        edit({
                          operation: v as ChartPanel["operation"],
                          yLabel: "",
                          xLabel: "",
                          logY: false,
                          logX: false,
                        })
                    )}
                    {check("Mark peak, width and area", p.showPeaks, (showPeaks) => edit({ showPeaks }))}
                  </>
                )}
                <small>
                  {data[p.primary]?.x.length.toLocaleString()} samples ·{" "}
                  {data[p.primary]?.horizontal ?? horizontal} / {data[p.primary]?.unit ?? vertical}
                </small>
                <label>
                  Import dataset
                  <input
                    type="file"
                    accept=".csv,.txt,.tsv"
                    onChange={async (e) => {
                      e.stopPropagation();
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      try {
                        const dataset = readDataset(await file.text(), file.name.replace(/\.[^.]+$/, ""));
                        importData((old) => [...old, dataset]);
                        if (
                          !complex &&
                          (dataset.horizontal ?? horizontal) !== (data[p.primary]?.horizontal ?? horizontal)
                        )
                          edit({ ...defaultPanel, primary: data.length });
                        else
                          edit({
                            secondary: data.length,
                            right: cart && (dataset.unit ?? vertical) !== (data[p.primary]?.unit ?? vertical),
                          });
                      } catch (e) {
                        notify((e as Error).message);
                      }
                    }}
                  />
                </label>
                <small>CSV columns X, Y and optional ± error. Imported data stays in this session.</small>
                {extra.length > 0 && (
                  <details>
                    <summary>Imported axes</summary>
                    <small>
                      Enter quantities and units as supplied. Editing a label does not convert values.
                    </small>
                    {extra.map((item, i) => (
                      <div key={i}>
                        <strong>{item.name}</strong>
                        {(["horizontal", "unit"] as const).map((key) => (
                          <label key={key}>
                            {key === "horizontal" ? "Source X" : "Source Y"}
                            <input
                              maxLength={45}
                              value={item[key] ?? ""}
                              placeholder={key === "horizontal" ? horizontal : vertical}
                              onChange={(event) => {
                                const label = event.target.value || undefined;
                                importData((old) =>
                                  old.map((s, k) => (k === i ? { ...s, [key]: label } : s))
                                );
                                inspect(undefined);
                              }}
                            />
                          </label>
                        ))}
                      </div>
                    ))}
                  </details>
                )}
                {message && <small role="alert">{message}</small>}
                <details>
                  <summary>Axes &amp; labels</summary>
                  {field("Title", "title")}
                  {field("Horizontal label", "xLabel")}
                  {field("Vertical label", "yLabel")}
                  {(p.format === "Bode" || p.right) && field("Right label", "rightLabel")}
                  {cart && (
                    <>
                      {check("Logarithmic X", p.logX, (logX) => edit({ logX }))}
                      {check("Logarithmic Y", p.logY, (logY) => edit({ logY }))}
                    </>
                  )}
                  {choose("Tick count", config.ticks, opts([3, 4, 5, 6, 7]), (v) => change({ ticks: +v }))}
                </details>
                <details>
                  <summary>Uncertainty &amp; annotations</summary>
                  {cart && (
                    <>
                      {choose("Error display", p.uncertainty, opts(["Off", "Bars", "Band"]), (v) =>
                        edit({ uncertainty: v as ChartPanel["uncertainty"] })
                      )}
                      {field("Interval meaning, e.g. 1 SD", "interval")}
                      {field("Reference Y", "reference", true)}
                    </>
                  )}
                  {field("Annotation", "note")}
                  <div className="sp-two">
                    {field("Anchor X", "noteX", true)}
                    {field("Anchor Y", "noteY", true)}
                  </div>
                  <small>Use plotted coordinates. Leave both blank to label the Cartesian peak.</small>
                </details>
                <details>
                  <summary>Figure style</summary>
                  {choose("Palette", config.palette, opts(Object.keys(themes)), (v) =>
                    change({ palette: v as ChartConfig["palette"] })
                  )}
                  {choose(
                    "Typeface",
                    config.font,
                    opts(["Arial", "Georgia", "Times New Roman", "Courier New"]),
                    (font) => change({ font })
                  )}
                  <div className="sp-two">
                    {choose("Text size", config.size, opts([11, 12, 13, 14, 15, 16]), (v) =>
                      change({ size: +v })
                    )}
                    {choose("Stroke", config.line, opts([1, 2, 3, 4]), (v) => change({ line: +v }))}
                  </div>
                  {check("Show legend", config.legend, (legend) => change({ legend }))}
                  {check("Show grid", config.grid, (grid) => change({ grid }))}
                  {check("Sample markers", p.markers, (markers) => edit({ markers }))}
                </details>
                {allowStyleSaving && <details>
                  <summary>Templates</summary>
                  <label>
                    Template name
                    <input maxLength={60} value={name} onChange={(e) => rename(e.target.value)} />
                  </label>
                  <button
                    type="button"
                    disabled={!name.trim()}
                    onClick={() => {
                      const next = { ...templates, [name.trim()]: config };
                      try {
                        localStorage.setItem("scientific-plot.templates.v1", JSON.stringify(next));
                        setTemplates(next);
                        rename("");
                      } catch {
                        notify("Storage unavailable.");
                      }
                    }}
                  >
                    Save template
                  </button>
                  <small>Stored in this browser without sample data. Dataset slots follow input order.</small>
                  {Object.entries(templates).map(([k, c]) => (
                    <button
                      type="button"
                      key={k}
                      onClick={() => {
                        activate(0);
                        change(c);
                      }}
                    >
                      {k}
                    </button>
                  ))}
                </details>}
              </div>
            </div>
          </dialog>,
          document.fullscreenElement ?? document.body
        )}
    </>
  );
}
