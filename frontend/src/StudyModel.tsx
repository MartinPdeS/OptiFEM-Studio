import { useMemo, useState, useEffect, useRef } from "react";
import { StudioCamera } from "../vendor/scientific-renderer";
import { Cad } from "./cad";
import { Drawing } from "./drawing";
import { Geometry } from "./experiment";
import { automaticPalette, companionVector, palettes, fieldRange } from "./fieldScale";
import { numeric, type Project, type Result } from "./model";
import { SceneView } from "./SceneView";
import type { Volume, VolumeResult } from "./solid";
import { previewModes, type StudyView } from "./studyPlan";
import { displayField } from "./tetra";
import { volumeFigure } from "./volumeView";

const noop = () => {};
const appearance = {
  spread: 0,
  opacity: 1,
  cut: 1,
  paper: false,
  direction: "Z",
  shade: false,
  inspectPart: false,
};
const hidden: number[] = [];

export function StudyModel({
  model,
  camera,
  view,
  update,
  data,
  busy,
  load,
}: {
  model: Project | Volume;
  camera: StudioCamera;
  view: StudyView;
  update: (view: StudyView) => void;
  data?: Result | VolumeResult;
  busy: boolean;
  load: (action: "mesh" | "solve") => void;
}) {
  const [webgl] = useState(
    () => model.format === 3 && !!document.createElement("canvas").getContext("webgl2"),
  );
  const zoom = view.zoom ?? 1;
  const zoomTo = (zoom: number) => update({ ...view, zoom });
  const light = document.documentElement.classList.contains("light");
  const fieldMode = view.mode === "Field";
  const mesh = view.mode === "Mesh";
  const fieldIndex = Math.max(0, data?.fields.findIndex((f) => f.name === view.field) ?? 0);
  const field = fieldMode ? data?.fields[fieldIndex] : undefined;
  const ready = mesh ? !!data : fieldMode ? !!field : true;
  const section = fieldMode && ["Slice", "Clip"].includes(view.display);
  const figure = useMemo(() => {
    if (model.format !== 3 || !webgl || !data || !("volumes" in data) || (!mesh && !field)) return;
    const scalar = field && displayField(data, data.fields[fieldIndex], "raw");
    return volumeFigure(
      model,
      data,
      mesh ? "Mesh" : view.display,
      scalar,
      view.axis,
      view.position,
      0.5,
      light,
      -1,
      {
        frame: true,
        grid: false,
        paths: false,
        local: false,
        revision: 0,
        quality: "wire",
        palette: view.palette ?? "Auto",
        useSelectedPalette: !!view.palette,
        log: false,
        overlay: view.overlay,
        cross: false,
        arrows: view.vectors ? 16 : 0,
      },
      [],
    );
  }, [
    model,
    data,
    webgl,
    field,
    fieldIndex,
    mesh,
    light,
    view.axis,
    view.position,
    view.display,
    view.overlay,
    view.palette,
    view.vectors,
  ]);
  const [low, high] = useMemo(
    () => (field && model.format === 2 ? fieldRange(field.values) : [0, 1]),
    [field, model],
  );
  const palette = view.palette ?? automaticPalette(field?.name ?? "", low < 0 && high > 0);
  return (
    <>
      <div className="study-view-tools">
        <div role="group" aria-label="Model view">
          {previewModes.map((mode) => (
            <button
              key={mode}
              data-help={
                {
                  Geometry: "Inspect the geometry at the selected inputs.",
                  Mesh: "Inspect the finite elements used to solve this sample.",
                  Field: "Inspect a solved field for the selected sample.",
                }[mode]
              }
              aria-pressed={view.mode === mode}
              disabled={model.format === 3 && !webgl && mode !== "Geometry"}
              onClick={() => update({ ...view, mode })}
            >
              {mode}
            </button>
          ))}
        </div>
        {webgl && (
          <div role="group" aria-label="Camera angle">
            {["iso", "x", "y", "z"].map((axis) => (
              <button
                key={axis}
                title={axis === "iso" ? "Reset isometric view" : "Look along " + axis}
                onClick={() => {
                  camera.restore(axis);
                  update({ ...view, camera: axis });
                }}
              >
                {axis === "iso" ? "Iso" : axis.toUpperCase()}
              </button>
            ))}
          </div>
        )}
        {model.format === 2 && (
          <div role="group" aria-label="Magnification">
            <button aria-label="Zoom out" onClick={() => zoomTo(Math.max(0.5, zoom / 1.25))}>
              −
            </button>
            <button title="Reset zoom" onClick={() => zoomTo(1)}>
              {Math.round(zoom * 100)}%
            </button>
            <button aria-label="Zoom in" onClick={() => zoomTo(Math.min(6, zoom * 1.25))}>
              +
            </button>
          </div>
        )}
      </div>
      {fieldMode && (
        <div className="study-view-tools">
          {field && (
            <select
              aria-label="Displayed field"
              value={field.name}
              onChange={(e) => update({ ...view, field: e.target.value })}
            >
              {data!.fields.map((f, i) => (
                <option key={i} value={f.name}>
                  {f.name} {f.unit && "(" + f.unit + ")"}
                </option>
              ))}
            </select>
          )}
          {webgl && (
            <>
              <select
                aria-label="Field display"
                value={view.display}
                onChange={(e) => update({ ...view, display: e.target.value as StudyView["display"] })}
              >
                {["Slice", "Surface", "Clip", "Isosurface", "Volume"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
              {section && (
                <>
                  <select
                    aria-label="Section normal"
                    value={view.axis}
                    onChange={(e) => update({ ...view, axis: +e.target.value })}
                  >
                    {["X", "Y", "Z"].map((a, i) => (
                      <option key={a} value={i}>
                        {a}
                      </option>
                    ))}
                  </select>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    aria-label="Section position"
                    value={view.position}
                    onChange={(e) => update({ ...view, position: +e.target.value })}
                  />
                  {model.format === 3 && (
                    <small>{numeric((view.position - 0.5) * model.size[view.axis], 4)} µm</small>
                  )}
                </>
              )}
            </>
          )}
          <select
            aria-label="Color scale"
            value={view.palette ?? ""}
            onChange={(e) =>
              update({ ...view, palette: (e.target.value || undefined) as StudyView["palette"] })
            }
          >
            <option value="">Auto colors</option>
            {Object.keys(palettes).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          {field &&
            data &&
            ("observables" in data
              ? companionVector(
                  data.fields.filter((f) => f.planar),
                  field.name,
                )?.planar
              : view.display === "Slice" && data.fields[fieldIndex].vectors) && (
              <label>
                <input
                  type="checkbox"
                  checked={!!view.vectors}
                  onChange={(e) => update({ ...view, vectors: e.target.checked })}
                />
                Vector arrows
              </label>
            )}
          {(model.format === 2 || section) && (
            <label>
              <input
                type="checkbox"
                checked={view.overlay}
                onChange={(e) => update({ ...view, overlay: e.target.checked })}
              />{" "}
              Mesh overlay
            </label>
          )}
        </div>
      )}
      {model.format === 3 && !webgl ? (
        <>
          <Geometry model={model} />
          <small>XY projection · Interactive 3D views require WebGL.</small>
        </>
      ) : !ready ? (
        <div className="study-view-empty">
          <strong>{mesh ? "Mesh" : "Field"} for this sample</strong>
          <small>
            {busy
              ? "Waiting for the current calculation…"
              : "Inspect these inputs without replacing your study results."}
          </small>
          <button disabled={busy} onClick={() => load(mesh ? "mesh" : "solve")}>
            {mesh ? "Build mesh" : "Solve for field"}
          </button>
        </div>
      ) : model.format === 2 ? (
        <>
          <div className="variant-preview study-planar">
            <Drawing
              embedded
              active
              project={model}
              view={mesh ? "mesh" : field ? "result" : "design"}
              data={data && "observables" in data && (mesh || field) ? data : null}
              fieldIndex={fieldIndex}
              low={low}
              high={high}
              palette={palette}
              light={light}
              zoom={zoom}
              zoomTo={zoomTo}
              showMesh={view.overlay}
              tool="pan"
              selected="domain"
              outlines
              grid={false}
              snap={false}
              reference={false}
              paired={false}
              busy={false}
              streamlines={false}
              selectedCell={-1}
              path={null}
              profile={false}
              contours={false}
              smoothMap={false}
              contourLabels={false}
              scaleBar={false}
              materialsOnly={view.mode === "Geometry" && !!view.materials}
              ids={hidden}
              face={-1}
              measure={false}
              log={false}
              labels={false}
              vectors={!!view.vectors}
              point={null}
              vertical={false}
              placingProbe={false}
              selectRegion={noop}
              drawPath={noop}
              pick={noop}
              edge={noop}
              inspect={noop}
              distance={noop}
              editDimension={noop}
              preview={noop}
              commit={noop}
              select={noop}
              probe={noop}
              message={noop}
              cancel={noop}
            />
          </div>
          {field && (
            <div className="study-legend">
              <span>{numeric(low, 5)}</span>
              <i style={{ background: "linear-gradient(90deg," + palettes[palette].join(",") + ")" }} />
              <span>
                {numeric(high, 5)} {field.unit}
              </span>
            </div>
          )}
        </>
      ) : (
        <div className="study-cad">
          {figure ? (
            <SceneView fig={figure} rig={camera} />
          ) : (
            <Cad
              p={model}
              r={null}
              mode="Study"
              selected={-1}
              hidden={hidden}
              light={light}
              tool="select"
              snap={false}
              presentation={false}
              dimensionLabels={false}
              appearance={appearance}
              measuring={false}
              rig={camera}
              grid
              frame
              contact="sink"
              scope={-1}
              method={null}
              choose={noop}
              insert={noop}
              assign={noop}
              editContacts={noop}
              preview={noop}
              commit={noop}
              menu={noop}
            />
          )}
        </div>
      )}
      {mesh && data && (
        <small>
          {data.points.length.toLocaleString()} nodes · {data.cells.length.toLocaleString()}{" "}
          {model.format === 2 ? "triangles" : "tetrahedra"}
        </small>
      )}
    </>
  );
}

export function IndependentModel(props: Omit<React.ComponentProps<typeof StudyModel>, "camera">) {
  const { view, update } = props;
  const [camera] = useState(() => new StudioCamera(view.camera, view.pose));
  const latest = useRef({ view, update });
  latest.current = { view, update };
  useEffect(() => camera.dispose, [camera]);
  useEffect(
    () =>
      camera.subscribe((pose, final) => {
        if (final) latest.current.update({ ...latest.current.view, pose });
      }),
    [camera],
  );
  return <StudyModel {...props} camera={camera} update={(next) => update({ ...next, pose: camera.pose })} />;
}
