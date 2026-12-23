import { useEffect, useRef, useState } from "react";
import { Choice, Modal, NumberBox } from "./controls";
import { pattern } from "./inspection";
import type { Body, Volume } from "./solid";

export function PatternDialog({
  model,
  index,
  create,
  close,
}: {
  model: Volume;
  index: number;
  create: (copies: Body[]) => void;
  close: () => void;
}) {
  const source = model.items[index];
  const [circular, setCircular] = useState(false),
    [columns, setColumns] = useState(2),
    [rows, setRows] = useState(1);
  const [dx, setDx] = useState((source.center[0] > 0 ? -1 : 1) * source.size[0] * 1.2);
  const [dy, setDy] = useState((source.center[1] > 0 ? -1 : 1) * source.size[1] * 1.2);
  const [cx, setCx] = useState(0),
    [cy, setCy] = useState(0);
  const { copies, error } = pattern(model, index, columns, rows, dx, dy, circular, [cx, cy]);
  const [w, h] = model.size;
  return (
    <Modal heading="Create array" close={close}>
      <div className="pattern-form">
        <Choice
          label="Pattern"
          value={circular ? "circle" : "grid"}
          choices={{ grid: "Rectangular", circle: "Circular" }}
          onChange={(v) => setCircular(v === "circle")}
        />
        <svg role="img" aria-label="Array preview from above" viewBox={[-w / 2, -h / 2, w, h].join(" ")}>
          <rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            fill="var(--area)"
            stroke="var(--line)"
            vectorEffect="non-scaling-stroke"
          />
          <g transform="scale(1 -1)">
            {[source, ...copies].map((s, i) => (
              <g
                key={i}
                transform={`translate(${s.center[0]},${s.center[1]}) rotate(${s.angle ?? 0})`}
                fill={i ? "var(--blue)" : "#ffb75a"}
                opacity={i ? 0.56 : 1}
              >
                {s.kind === "box" ? (
                  <rect x={-s.size[0] / 2} y={-s.size[1] / 2} width={s.size[0]} height={s.size[1]} />
                ) : s.kind === "extrusion" ? (
                  <polygon points={s.points.map(([x, y]) => x * s.size[0] + "," + y * s.size[1]).join(" ")} />
                ) : (
                  <circle r={s.size[0] / 2} />
                )}
              </g>
            ))}
            {circular && <circle cx={cx} cy={cy} r={Math.max(w, h) / 90} fill="currentColor" />}
          </g>
        </svg>
        <NumberBox
          label={circular ? "Instances" : "Columns"}
          value={columns}
          onChange={setColumns}
          min={1}
          max={24}
          integer
        />
        {circular ? (
          <>
            <NumberBox label="Axis X" unit="µm" value={cx} onChange={setCx} />
            <NumberBox label="Axis Y" unit="µm" value={cy} onChange={setCy} />
          </>
        ) : (
          <>
            <NumberBox label="Rows" value={rows} onChange={setRows} min={1} max={24} integer />
            <NumberBox label="X pitch" unit="µm" value={dx} onChange={setDx} />
            <NumberBox label="Y pitch" unit="µm" value={dy} onChange={setDy} />
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button
          className="primary"
          disabled={!!error}
          onClick={() => {
            create(copies);
            close();
          }}
        >
          Add {copies.length} {copies.length === 1 ? "copy" : "copies"}
        </button>
      </div>
    </Modal>
  );
}

export function Commands({ actions, close }: { actions: Record<string, () => void>; close: () => void }) {
  const [query, search] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const matches = Object.keys(actions).filter((key) => key.toLowerCase().includes(query.trim().toLowerCase()));
  const run = (name: string) => {
    close();
    actions[name]();
  };
  return (
    <Modal heading="Commands" close={close}>
      <input
        className="command-search"
        aria-label="Search commands"
        placeholder="Search commands…"
        ref={input}
        value={query}
        onChange={(e) => search(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && matches.length) {
            e.preventDefault();
            run(matches[0]);
          }
        }}
      />
      <div className="commands">
        {matches.map((name) => (
          <button key={name} onClick={() => run(name)}>
            {name}
          </button>
        ))}
        {!matches.length && <p>No matching commands</p>}
      </div>
    </Modal>
  );
}
