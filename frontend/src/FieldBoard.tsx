import { useEffect, useMemo, useState } from "react";
import { StudioCamera } from "../vendor/scientific-renderer";
import { ViewLibrary } from "../vendor/scientific-studio/components";
import { FigureEditor } from "../vendor/scientific-studio/figures";
import { SceneView } from "./SceneView";
import { volumeFigure } from "./volumeView";
import { displayField, interpolate } from "./tetra";
import type { Volume, VolumeResult, Vec } from "./solid";
import { palettes } from "./fieldScale";
import { formatQuantity } from "./quantities";

type Panel = { index: number; frame: number; view: string };
export function FieldBoard({
  model,
  result,
  initial,
  close,
}: {
  model: Volume;
  result: VolumeResult;
  initial: number;
  close: () => void;
}) {
  const [rigs] = useState(() => Array.from({ length: 4 }, () => new StudioCamera("iso")));
  useEffect(() => {
    let syncing = false;
    const stops = rigs.map((source) =>
      source.subscribe((pose) => {
        if (syncing) return;
        syncing = true;
        try {
          for (const target of rigs) if (target !== source) target.restore("iso", pose);
        } finally {
          syncing = false;
        }
      }),
    );
    return () => {
      stops.forEach((stop) => stop());
      rigs.forEach((rig) => rig.dispose());
    };
  }, [rigs]);
  const [panels, change] = useState<Panel[]>(() => {
    const last = (result.timeline?.samples[initial]?.length ?? 1) - 1;
    return [
      { index: initial, frame: last, view: "Surface" },
      { index: last ? initial : (initial + 1) % result.fields.length, frame: 0, view: last ? "Surface" : "Slice" },
    ];
  });
  const [palette, paint] = useState("Thermal");
  const [axis, orient] = useState(2);
  const [position, move] = useState(0.5);
  const [graph, plot] = useState(false);
  const [linked, link] = useState(true);
  const fields = useMemo(
    () =>
      panels.map(({ index, frame }) => {
        const f = result.fields[index],
          values = result.timeline?.samples[index]?.[frame];
        return displayField(result, values ? { name: f.name, unit: f.unit, values } : f, "nodal");
      }),
    [panels, result],
  );
  const figures = useMemo(
    () =>
      fields.map((f, i) => {
        const matching = fields.filter((g) => g.name === f.name && g.unit === f.unit);
        const range =
          linked && matching.length > 1
            ? [Math.min(...matching.map((g) => g.limits[0])), Math.max(...matching.map((g) => g.limits[1]))]
            : undefined;
        return volumeFigure(
          model,
          result,
          panels[i].view,
          f,
          axis,
          position,
          0.5,
          false,
          -1,
          {
            grid: false,
            frame: false,
            palette,
            range,
            useSelectedPalette: true,
            paths: false,
            local: false,
            revision: 0,
            quality: "",
            log: false,
            overlay: false,
            cross: false,
            arrows: 0,
            showMax: false,
            ghost: false,
          },
          [],
        );
      }),
    [model, result, panels, fields, axis, position, palette, linked],
  );
  const names = panels.map(({ index, frame }, i) => {
    const timeline = result.timeline,
      count = timeline?.samples[index]?.length ?? 0;
    return (
      fields[i].name +
      (timeline && count > 1 ? " · " + formatQuantity((timeline.duration * frame) / (count - 1), "ns", 4) : "")
    );
  });
  const direction = (axis + 1) % 3;
  const curves = useMemo(() => {
    if (!graph) return [];
    const x = Array.from({ length: 257 }, (_, i) => (i / 256 - 0.5) * model.size[direction]);
    return fields.flatMap((f, i) =>
      f.unit !== fields[0].unit
        ? []
        : [
            {
              name: names[i],
              x,
              y: x.map((value) => {
                const pt: Vec = [0, 0, 0];
                pt[axis] = (position - 0.5) * model.size[axis];
                pt[direction] = value;
                const sample = interpolate(result, f.values, pt);
                return Number.isFinite(sample) ? sample : null;
              }),
            },
          ],
    );
  }, [graph, fields, model, result, axis, position, direction]);
  return (
    <dialog
      className="field-board"
      aria-label="Field dashboard"
      ref={(d) => {
        if (d && !d.open) d.showModal();
      }}
      onClose={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <header>
        <strong>Field dashboard</strong>
        <ViewLibrary
          storageKey="optifem.board.1"
          snapshot={() => ({
            panels,
            palette,
            axis,
            position,
            linked,
            pose: rigs[0].pose,
            quantities: panels.map(({ index }) => [result.fields[index].name, result.fields[index].unit]),
          })}
          apply={(raw) => {
            const layout = raw as {
              panels: Panel[];
              palette: string;
              axis: number;
              position: number;
              linked: boolean;
              pose: object;
              quantities: string[][];
            };
            if (
              !Array.isArray(layout.panels) ||
              layout.panels.length < 2 ||
              layout.panels.length > 4 ||
              ![0, 1, 2].includes(layout.axis) ||
              !Object.hasOwn(palettes, layout.palette) ||
              !Number.isFinite(layout.position) ||
              layout.position < 0 ||
              layout.position > 1
            )
              throw Error();
            const restored = layout.panels.map(({ view, frame }, i) => {
              const [name, unit] = layout.quantities[i];
              const index = result.fields.findIndex((f) => f.name === name && f.unit === unit);
              if (
                index < 0 ||
                !["Surface", "Slice", "Clip", "Isosurface"].includes(view) ||
                !Number.isInteger(frame) ||
                frame < 0 ||
                frame >= (result.timeline?.samples[index]?.length ?? 1)
              )
                throw Error();
              return { index, frame, view };
            });
            change(restored);
            paint(layout.palette);
            orient(layout.axis);
            move(layout.position);
            link(layout.linked);
            rigs[0].restore("iso", layout.pose);
          }}
        />
        <select aria-label="Section normal" value={axis} onChange={(e) => orient(+e.target.value)}>
          {["X", "Y", "Z"].map((a, i) => (
            <option key={a} value={i}>
              {a} normal
            </option>
          ))}
        </select>
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={position}
          aria-label="Section position"
          onChange={(e) => move(+e.target.value)}
        />
        <select aria-label="Board palette" value={palette} onChange={(e) => paint(e.target.value)}>
          {Object.keys(palettes).map((key) => (
            <option key={key}>{key}</option>
          ))}
        </select>
        <label>
          <input type="checkbox" checked={linked} onChange={(e) => link(e.target.checked)} /> Match field scales
        </label>
        <button
          type="button"
          disabled={panels.length >= 4}
          onClick={() =>
            change([...panels, { ...panels[panels.length - 2], view: panels.length === 2 ? "Clip" : "Isosurface" }])
          }
        >
          Add view
        </button>
        <button type="button" onClick={() => plot(true)}>
          Design graph
        </button>
        <button type="button" onClick={close}>
          Close dashboard
        </button>
      </header>
      <div className="field-grid" data-count={panels.length}>
        {panels.map(({ index, view, frame }, i) => {
          const patch = (delta: Partial<Panel>) => change(panels.map((p, j) => (i === j ? { ...p, ...delta } : p)));
          const count = result.timeline?.samples[index]?.length ?? 0;
          return (
            <section key={i} aria-label={"Viewport " + (i + 1)}>
              <div>
                <select
                  aria-label="Panel field"
                  value={index}
                  onChange={(e) => patch({ index: +e.target.value, frame: 0 })}
                >
                  {result.fields.map((f, k) => (
                    <option key={k} value={k}>
                      {f.name} ({f.unit})
                    </option>
                  ))}
                </select>
                <select aria-label="Panel plot" value={view} onChange={(e) => patch({ view: e.target.value })}>
                  {["Surface", "Slice", "Clip", "Isosurface"].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
                {count > 1 && (
                  <input
                    type="range"
                    aria-label="Panel frame"
                    value={frame}
                    min={0}
                    max={count - 1}
                    onChange={(e) => patch({ frame: +e.target.value })}
                  />
                )}
                {panels.length > 2 && (
                  <button type="button" onClick={() => change(panels.filter((_, k) => i !== k))}>
                    Remove
                  </button>
                )}
              </div>
              <small>{names[i]}</small>
              <SceneView comparison fig={figures[i]} rig={rigs[i]} />
            </section>
          );
        })}
      </div>
      <footer>
        Linked cameras · nodal values · graph samples 257 positions along {"XYZ"[direction]} through the section
        center at {"XYZ"[axis]} = {formatQuantity((position - 0.5) * model.size[axis], "µm", 4)}. Only fields
        matching the first unit are included.
      </footer>
      {graph && (
        <FigureEditor
          series={curves}
          horizontal={"XYZ"[direction] + " (µm)"}
          vertical={"Field (" + fields[0].unit + ")"}
          close={() => plot(false)}
        />
      )}
    </dialog>
  );
}
