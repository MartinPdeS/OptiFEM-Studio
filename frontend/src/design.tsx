import { useState } from "react";
import type { Project } from "./model";
import { NumberBox } from "./controls";

export function ArrayTool({ p, ids, apply }: { p: Project; ids: number[]; apply: (p: Project) => void }) {
  const [cols, c] = useState(2),
    [rows, r] = useState(1),
    [dx, x] = useState(p.items[ids[0]].w * 1.25),
    [dy, y] = useState(p.items[ids[0]].h * 1.25),
    [radial, toggle] = useState(false);
  const next = structuredClone(p);
  for (let i = 1; i < cols * (radial ? 1 : rows) && next.items.length <= 24; i++)
    for (const id of ids) {
      const s = structuredClone(p.items[id]),
        angle = (2 * Math.PI * i) / cols;
      if (radial) {
        const a = s.x - dx,
          b = s.y - dy;
        s.x = dx + a * Math.cos(angle) - b * Math.sin(angle);
        s.y = dy + a * Math.sin(angle) + b * Math.cos(angle);
      } else {
        s.x += (i % cols) * dx;
        s.y += Math.floor(i / cols) * dy;
      }
      delete s.bind;
      delete s.group;
      s.name = (s.name + " " + (i + 1)).slice(0, 40);
      next.items.push(s);
    }
  const invalid =
    next.items.length > 24 ||
    next.items.some((s) => 2 * Math.abs(s.x) + s.w > p.w + 1e-10 || 2 * Math.abs(s.y) + s.h > p.h + 1e-10);
  return (
    <div className="group">
      <div className="row">
        <button className={!radial ? "active" : ""} onClick={() => toggle(false)}>
          Rectangular
        </button>
        <button className={radial ? "active" : ""} onClick={() => toggle(true)}>
          Circular
        </button>
      </div>
      <NumberBox label={radial ? "Instances" : "Columns"} integer min={1} max={24} value={cols} onChange={c} />
      {!radial && <NumberBox label="Rows" integer min={1} max={24} value={rows} onChange={r} />}
      <NumberBox label={radial ? "Pivot x" : "Pitch x"} unit="µm" value={dx} onChange={x} />
      <NumberBox label={radial ? "Pivot y" : "Pitch y"} unit="µm" value={dy} onChange={y} />
      <svg className="array-preview" viewBox={[-p.w / 2, -p.h / 2, p.w, p.h].join(" ")}>
        {next.items.map((s, i) => (
          <rect
            key={i}
            x={s.x - s.w / 2}
            y={-s.y - s.h / 2}
            width={s.w}
            height={s.h}
            fill={i < p.items.length ? "var(--axis)" : "var(--blue)"}
          />
        ))}
      </svg>
      <p>
        {invalid
          ? "Fit up to 24 regions within the domain."
          : "Bounding boxes · Copies keep orientation and use fixed dimensions."}
      </p>
      <button
        className="primary"
        disabled={invalid || next.items.length === p.items.length}
        onClick={() => apply(next)}
      >
        Create array
      </button>
    </div>
  );
}
