import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { StudioCamera } from "../vendor/scientific-renderer";
import { Modal } from "./controls";
import { fieldRange } from "./fieldScale";
import type { Project } from "./model";
import type { Volume } from "./solid";
import { IndependentModel } from "./StudyModel";
import { defaultView, type StudyView } from "./studyPlan";
import type { StudyData } from "./studyStorage";
export type Snapshot = { project: Project | Volume; data: StudyData; title: string };

export function CompareModels({
  model,
  runs,
  close,
}: {
  model: Project | Volume;
  runs: Snapshot[];
  close: () => void;
}) {
  const [left, a] = useState(0),
    [right, b] = useState(runs.length > 1 ? 1 : -2);
  const [view, set] = useState<StudyView>({ ...defaultView, mode: "Field" });
  const [camera] = useState(() => new StudioCamera("iso"));
  useEffect(() => camera.dispose, [camera]);
  const pair = [runs[left], runs[right]];
  const first = pair[0]?.data,
    second = pair[1]?.data;
  const field = view.field || first?.fields[0]?.name;
  const f = first?.fields.find((x) => x.name === field),
    g = second?.fields.find((x) => x.name === field);
  const shared = useMemo(() => {
    if (!f || !g || f.unit !== g.unit) return;
    const [[lo, hi], [min, max]] = [f, g].map((s) => fieldRange(("cellValues" in s && s.cellValues) || s.values));
    const range: [number, number] = [Math.min(lo, min), Math.max(hi, max)];
    return range[0] < range[1] ? range : undefined;
  }, [f, g]);
  const [sync, link] = useState(true);
  const [difference, diff] = useState("Original");
  const comparable = useMemo(
    () =>
      !!(
        first &&
        second &&
        f &&
        g &&
        f.unit === g.unit &&
        f.values.length === g.values.length &&
        JSON.stringify(first.points) === JSON.stringify(second.points) &&
        JSON.stringify(first.cells) === JSON.stringify(second.cells)
      ),
    [first, second, f, g],
  );
  const delta = useMemo(() => {
    if (!comparable || !f || !g || !second || difference === "Original") return;
    const percent = difference === "Relative";
    const scale = Math.max(...fieldRange(("cellValues" in f && f.cellValues) || f.values).map(Math.abs));
    if (percent && !scale) return;
    const values = g.values.map((y, i) => (percent ? (100 * Math.abs(y - f.values[i])) / scale : y - f.values[i]));
    const name = percent ? "|B − A| / max |A|" : "Δ " + field;
    const cellValues =
      "cellValues" in f && "cellValues" in g && f.cellValues && g.cellValues
        ? g.cellValues.map((y, i) =>
            percent ? (100 * Math.abs(y - f.cellValues![i])) / scale : y - f.cellValues![i],
          )
        : undefined;
    return { ...second, fields: [{ name, unit: percent ? "%" : f.unit, values, cellValues }] } as StudyData;
  }, [comparable, f, g, second, difference, field]);
  return createPortal(
    <Modal heading="Compare models and fields" close={close}>
      <div className="compare-models" data-single={right === -2}>
        <div>
          <select
            aria-label="Comparison view"
            value={view.mode}
            onChange={(e) => set({ ...view, mode: e.target.value as StudyView["mode"] })}
          >
            <option>Geometry</option>
            <option disabled={!first || right === -1}>Mesh</option>
            <option disabled={!first || right === -1}>Field</option>
          </select>
          {view.mode === "Field" && right !== -2 && (
            <>
              <label>
                <input
                  type="checkbox"
                  disabled={difference !== "Original" || !!view.range}
                  checked={difference === "Original" && (sync || !!view.range)}
                  onChange={(e) => link(e.target.checked)}
                />{" "}
                Shared scale
              </label>
              <select
                aria-label="Comparison quantity"
                value={difference}
                onChange={(e) => {
                  diff(e.target.value);
                  if (view.display === "Streamlines") set({ ...view, display: "Slice" });
                }}
              >
                <option>Original</option>
                <option disabled={!comparable}>Difference</option>
                <option disabled={!comparable}>Relative</option>
              </select>
              {!comparable && <small>Difference requires identical meshes, fields and units.</small>}
              {difference === "Relative" && <small>Absolute difference as % of peak |A|</small>}
            </>
          )}
        </div>
        {pair.map((run, i) => {
          const derived = i === 1 && view.mode === "Field" && difference !== "Original";
          const range =
            sync && difference === "Original" && view.mode === "Field" ? (view.range ?? shared) : view.range;
          return (
            <section key={i}>
              <select
                aria-label={"Model " + (i ? "B" : "A")}
                value={i ? right : left}
                onChange={(e) => {
                  const index = Number(e.target.value);
                  (i ? b : a)(index);
                  diff("Original");
                  set({ ...view, field: "", range: undefined, mode: index === -1 ? "Geometry" : view.mode });
                }}
              >
                {i === 1 && <option value={-2}>Single plot · choose a comparison</option>}
                <option value={-1}>Current geometry</option>
                {runs.map((r, j) => (
                  <option value={j} key={j}>
                    {r.title}
                  </option>
                ))}
              </select>
              {i === 1 && right === -2 ? null : derived && !delta ? (
                <p>Choose compatible runs with a nonzero reference for relative error.</p>
              ) : (
                <IndependentModel
                  linked={camera}
                  model={run?.project ?? model}
                  panel={i ? "display" : "settings"}
                  sharedRange={derived ? undefined : range}
                  view={{
                    ...view,
                    range: derived ? undefined : view.range,
                    field: derived ? delta!.fields[0].name : (field ?? ""),
                    palette: derived ? undefined : view.palette,
                  }}
                  update={(next) => {
                    if (i) return;
                    if (next.mode !== "Geometry" && (!first || right === -1)) return;
                    if (next.field !== field) diff("Original");
                    set(next);
                  }}
                  data={derived ? delta : run?.data}
                  busy={false}
                  load={() => {}}
                />
              )}
            </section>
          );
        })}
      </div>
    </Modal>,
    document.body,
  );
}
