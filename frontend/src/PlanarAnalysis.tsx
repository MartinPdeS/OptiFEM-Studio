import { Evaluate, ModalAnalysis } from "./EvaluationPanels";
import { Distribution, Spectrum } from "./Measurements";
import { ConvergenceHistory } from "./ConvergenceHistory";
import { MeasurementPanel } from "./ResultTools";
import { RegionSummary, Trace } from "./insights";
import { Timeline } from "./transient";
import { Ruler, Copy, ClipboardPaste, Group as Bundle, ArrowUp, ArrowDown } from "lucide-react";
import { Point } from "./model";
import { Profile, PointReading } from "./analysis";
import type { usePlanarWorkspace } from "./workspace";

type Props = ReturnType<typeof usePlanarWorkspace>["PlanarAnalysis"];

export function PlanarAnalysis({ state }: { state: Props }) {
  const {
    message,
    alternate, view, result, current, viewportTools, drawer, openDrawer, path, drawPath, p,
    field, compare, reference, other, point, probe, vertical, direction, pin, setPin, placingProbe,
    setPlacingProbe, timeline, readingCell, index, seek, measurement, runId, setMeasurement,
    channel, active, last, measuring, measure, setTool, read, distance, edit, mode, ids, copySelection,
    paste, locked, open, arrange, multi, extra, changeOrder
  } = state;
  const durationNs = timeline?.duration ?? 0;
  const [timeUnit, nsPerUnit] = durationNs >= 1e9 ? ["s", 1e9] as const
    : durationNs >= 1e6 ? ["ms", 1e6] as const
    : durationNs >= 1e3 ? ["µs", 1e3] as const : ["ns", 1] as const;
  return <>
    {!alternate && view === "result" && result && current && (
      <MeasurementPanel active={drawer} select={openDrawer}
        panels={{
        Evaluate:<Evaluate key={runId+"-"+field} model={p} data={result} index={field}/>,
        "Mode analysis":!!result.phasors?.length && <ModalAnalysis key={runId} model={p} data={result}/>,
        Profile:<Profile
        path={path}
        drawPath={drawPath}
        data={result}
        project={p}
        field={field}
        reference={compare ? reference : null}
        other={other}
        point={point}
        probe={probe}
        vertical={vertical}
        direction={direction}
        pin={pin}
        setPin={setPin}
      />,
      Probes:<PointReading placing={placingProbe} togglePlacement={() => setPlacingProbe(!placingProbe)} data={result} project={p} field={field} reference={compare?reference:null} other={other} point={point} probe={probe}/>,
      Convergence:result.refinement && <ConvergenceHistory study={result.refinement}/>,
        Distribution:<Distribution key={current.name} data={result} field={current}/>,
      Spectrum:(timeline?.samples[field]?.length ?? 0) >= 4 && readingCell>=0 && timeline && <Spectrum samples={timeline.samples[field]} index={readingCell} duration={timeline.duration} unit={current.unit}/>,
      "Time history":timeline?.samples[field] && readingCell>=0 && <Trace samples={timeline.samples[field]} index={readingCell} frame={index}
        duration={timeline.duration} unit={current.unit} seek={seek}/>,
      Integrals:<RegionSummary data={result} project={p} region={measurement.run===runId?measurement.label:-1} field={field} select={label=>setMeasurement({run:runId,label})}/>
    }}/>
    )}
    {!alternate && viewportTools}
    <div className="under" hidden={view !== "design" && !(active && view === "result" && (timeline?.samples[field] || channel))}>
      {active && view==="result" && channel && <Timeline allowExport={false} key={runId+"-particles"} duration={channel.duration} unit="ms" last={last} index={index} seek={seek}/>}
      {active && view === "result" && timeline?.samples[field] && (
        <Timeline allowExport={false} key={runId + "-" + field}
          unit={timeUnit}
          duration={timeline.duration/nsPerUnit}
          last={last} index={index} seek={seek} />
      )}
      {view === "design" && (
        <>
          <button
            aria-label="Measure distance"
            data-help="Drag between two points to measure the distance in µm."
            aria-pressed={measuring}
            onClick={() => {
              measure(!measuring);
              setTool("select");
              read("");
            }}
          >
            <Ruler />
            {measuring ? distance : ""}
          </button>
          <button
            data-help="Add construction guides"
            onClick={() => {
              const input = prompt("Guide intersection x, y (µm)", "0, 0");
              if (!input) return;
              const xy = input.split(",").map(Number);
              if (xy.length === 2 && xy.every(Number.isFinite) && (p.guides?.length ?? 0) < 50)
                edit((d) => (d.guides = [...(d.guides ?? []), xy as Point]));
              else message("Enter two coordinates. Up to 50 guide pairs.");
            }}
          >
            + Guides
          </button>
        </>
      )}
      <div className="grow" />
      {mode === "Geometry" && ids.length > 0 && (
        <div className="context-tools" role="group" aria-label="Selection actions">
          <small>{ids.length} selected</small>
          <button aria-label="Copy" onClick={copySelection}>
            <Copy />
          </button>
          <button aria-label="Paste" onClick={paste}>
            <ClipboardPaste />
          </button>
          <button disabled={locked} onClick={() => open("Array")}>
            Array
          </button>
          <button aria-label="Group or ungroup" disabled={locked} onClick={arrange}>
            <Bundle />
            Group
          </button>
          {ids.length > 1 && (
            <select
              aria-label="Align selection"
              disabled={locked}
              value=""
              onChange={(event) => {
                const [axis, side] = event.target.value.split(":") as ["x" | "y", string];
                const size = axis === "x" ? "w" : "h";
                if (ids.some((i) => p.items[i].bind?.[axis]))
                  return message("Clear the position binding before aligning.");
                if (side === "distribute") {
                  const sorted = [...ids].sort((a, b) => p.items[a][axis] - p.items[b][axis]);
                  const start = p.items[sorted[0]][axis],
                    end = p.items[sorted.at(-1)!][axis];
                  edit((d) =>
                    sorted.forEach(
                      (id, index) => (d.items[id][axis] = start + ((end - start) * index) / (sorted.length - 1)),
                    ),
                  );
                  multi(extra);
                  return;
                }
                const left = Math.min(...ids.map((i) => p.items[i][axis] - p.items[i][size] / 2));
                const right = Math.max(...ids.map((i) => p.items[i][axis] + p.items[i][size] / 2));
                edit((d) => {
                  for (const i of ids) {
                    const s = d.items[i];
                    s[axis] =
                      side === "min"
                        ? left + s[size] / 2
                        : side === "max"
                          ? right - s[size] / 2
                          : (left + right) / 2;
                  }
                });
                multi(extra);
              }}
            >
              <option value="" disabled>
                Align
              </option>
              <option value="x:min">Left</option>
              <option value="x:center">Center x</option>
              <option value="x:max">Right</option>
              <option value="y:min">Bottom</option>
              <option value="y:center">Center y</option>
              <option value="y:max">Top</option>
              <option disabled={ids.length < 3} value="x:distribute">
                Distribute centers X
              </option>
              <option disabled={ids.length < 3} value="y:distribute">
                Distribute centers Y
              </option>
            </select>
          )}
          <button disabled={locked} aria-label="Raise layer" onClick={() => changeOrder(1)}>
            <ArrowUp />
          </button>
          <button disabled={locked} aria-label="Lower layer" onClick={() => changeOrder(-1)}>
            <ArrowDown />
          </button>
        </div>
      )}
      <div className="grow" />
    </div>
  </>;
}
