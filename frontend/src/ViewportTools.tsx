import { bindCommands } from "../vendor/scientific-studio";
import { useEffect, useRef, useState } from "react";
import { Choice, Modal, NumberBox } from "./controls";
import { pattern } from "./inspection";
import type { ArrayFeature, Body, Volume } from "./solid";

export function PatternDialog({
  model,
  index,
  create,
  close,
}: {
  model: Volume;
  index: number;
  create: (copies: Body[], feature?:ArrayFeature) => void;
  close: () => void;
}) {
  const source = model.items[index];
  const [linked,link]=useState(false);
  const [mode,setMode]=useState("grid");
  const [axis,setAxis]=useState(0);
  const [offset,setOffset]=useState(0);
  const circular=mode==="circle", mirror=mode==="mirror";
  const [columns, setColumns] = useState(2),
    [rows, setRows] = useState(1);
  const [dx, setDx] = useState((source.center[0] > 0 ? -1 : 1) * source.size[0] * 1.2);
  const [dy, setDy] = useState((source.center[1] > 0 ? -1 : 1) * source.size[1] * 1.2);
  const [cx, setCx] = useState(0),
    [cy, setCy] = useState(0);
  const { copies, error } = pattern(model, index, columns, rows, dx, dy, circular, [cx, cy],mirror?{axis,offset}:undefined);
  const [w, h] = model.size;
  return (
    <Modal heading="Create array" close={close}>
      <div className="pattern-form">
        <div className="direct-options" role="group" aria-label="Pattern">
          {Object.entries({grid:"Rectangular",circle:"Circular",mirror:"Mirror"}).map(([key,title])=>
            <button type="button" key={key} aria-pressed={mode===key} onClick={()=>setMode(key)}>{title}</button>)}
        </div>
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
            {mirror && axis!==2 && <path d={axis===0?"M"+offset+" "+(-h/2)+"v"+h:"M"+(-w/2)+" "+offset+"h"+w} stroke="currentColor" vectorEffect="non-scaling-stroke" strokeDasharray="4 3"/>}
            {circular && <circle cx={cx} cy={cy} r={Math.max(w, h) / 90} fill="currentColor" />}
          </g>
        </svg>
        {mirror ? <>
          <Choice label="Mirror plane" value={String(axis)} choices={{0:"YZ",1:"XZ",2:"XY"}} onChange={v=>setAxis(+v)}/>
          <NumberBox label={"Plane "+"XYZ"[axis]} unit="µm" value={offset} onChange={setOffset}/>
          {axis===2 && <small>Copy Z · {copies[0]?.center[2]} µm</small>}
        </> : <>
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
        </>}
        <label><input type="checkbox" checked={linked} onChange={event=>link(event.target.checked)}/> Link geometry to original</label>
        {linked && <small>Edit the original to rebuild copies. Detach in Feature history to edit copies separately.</small>}
        {error && <p role="alert">{error}</p>}
        <button
          className="primary"
          disabled={!!error}
          onClick={() => {
            const feature = linked ? {
              seed:source.selectionId??crypto.randomUUID(),
              members:copies.map(copy=>copy.selectionId=crypto.randomUUID()),
              columns,rows,dx,dy,circular,cx,cy,mirror:mirror?{axis,offset}:undefined
            } : undefined;
            create(copies,feature);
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
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const latest = useRef(actions);
  latest.current = actions;
  useEffect(() => {
    const labels = Object.keys(latest.current);
    return bindCommands(input.current!, list.current!, labels, index => {
      close();
      latest.current[labels[index]]?.();
    });
  }, []);
  return (
    <Modal heading="Commands" close={close}>
      <input className="command-search" aria-label="Search commands" placeholder="Search actions, objects and fields…" ref={input} />
      <div className="commands" id="workspace-commands" aria-label="Commands" ref={list} />
    </Modal>
  );
}
