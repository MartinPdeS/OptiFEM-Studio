import { useState } from "react";
import { Project, numeric } from "./model";
import { expressions, resolve } from "./parameters";
import { NumberBox } from "./controls";

export function Parameters({ p, apply }: { p: Project; apply: (v: Project) => void }) {
  const [draft, set] = useState(() => structuredClone(p));
  const [error, warn] = useState("");
  let vars: [string, [number, number]][] = [];
  let issue = "";
  try {
    vars = [...expressions(draft.parameters ?? "").vars];
    resolve(structuredClone(draft));
  } catch (e) {
    issue = (e as Error).message;
  }
  return (
    <div className="settings">
      <textarea
        aria-label="Parameters" data-help="Define one value per line. Units include nm, µm, mm and m."
        maxLength={4096}
        rows={5}
        value={draft.parameters ?? ""}
        onChange={(e) => set({ ...draft, parameters: e.target.value })}
        placeholder={"width = 500 nm\ngap = 150 nm\npitch = width + gap"}
      />
      {vars.map(([key, [v, d]]) => (
        <div key={key} className="metric">
          {key}
          <b>
            {numeric(v, 8)} {d === 1 ? "µm" : d ? "µm^" + d : ""}
          </b>
        </div>
      ))}
      <div className="bindings" data-help="Use a name or expression like −pitch / 2. Clear the binding to edit the dimension directly.">
        <fieldset>
          <legend>Domain</legend>
          {(["w","h"] as const).map(key => (
            <label key={key}>{key === "w" ? "Width" : "Height"}
              <input aria-label={"Domain expression " + key} maxLength={180}
                placeholder={draft[key] + " µm"} value={draft.domainBindings?.[key] ?? ""}
                onChange={event => set({...draft, domainBindings:{...draft.domainBindings,[key]:event.target.value}})}/>
            </label>
          ))}
        </fieldset>
        {draft.items.map((s, i) => (
          <fieldset key={i}>
            <legend>{s.name}</legend>
            {(["x", "y", "w", "h"] as const).map((k) =>
              s.kind === "circle" && k === "h" ? null : (
                <label key={k}>
                  {{ x: "Center x", y: "Center y", w: s.kind === "circle" ? "Diameter" : "Width", h: "Height" }[k]}
                  <input
                    aria-label={s.name + " " + k}
                    maxLength={100}
                    value={s.bind?.[k] ?? ""}
                    placeholder={numeric(s[k], 10) + " µm"}
                    onChange={(e) => {
                      const next = structuredClone(draft);
                      next.items[i].bind = { ...s.bind, [k]: e.target.value };
                      set(next);
                    }}
                  />
                </label>
              ),
            )}
          </fieldset>
        ))}
      </div>
      {(issue || error) && <p role="alert">{issue || error}</p>}
      <button
        className="primary"
        disabled={!!issue}
        onClick={() => {
          try {
            apply(resolve(structuredClone(draft)));
          } catch (e) {
            warn((e as Error).message);
          }
        }}
      >
        Apply parameters
      </button>
    </div>
  );
}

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
