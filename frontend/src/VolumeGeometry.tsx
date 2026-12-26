import { LiveDesign } from "./LiveDesign";
import { bindDimension } from "./geometry";
import { ProfileEditor } from "./ProfileEditor";
import {
  Grid2X2, Plus, ChevronDown, Box, Trash2, ArrowUp, ArrowDown, Copy, CircleDot, Cylinder,
  Triangle,
} from "lucide-react";
import { NumberBox, Choice, Group } from "./controls";
import { Body, cornerProfile, extendEnd } from "./solid";
import type { useVolumeWorkspace } from "./volume";

type Props = ReturnType<typeof useVolumeWorkspace>["VolumeGeometry"];

export function VolumeGeometry({ state }: { state: Props }) {
  const {
    mode, showParameters, adding, addMenu, kinds, create, draft, regions, selected, designListener, solving,
    multi, p, axes, edit, second, current, fail, openArray, duplicate, remove, round, cornerSize,
    setCornerSize, extension, setExtension, snap
  } = state;
  return <>
    {mode === "Geometry" && (
      <>
        <div className="title3">
          <strong>Solids</strong>
          <div onPointerDown={(e) => e.stopPropagation()}>
            <button
              className="parameter-link"
              data-help="Define named lengths and use expressions to drive dimensions."
              onClick={() => showParameters(true)}
            >
              Parameters
            </button>
            <button className="add3" aria-expanded={adding} onClick={() => addMenu(!adding)}>
              <Plus />
              Add
              <ChevronDown />
            </button>
            {adding && (
              <div className="addlist3">
                {Object.entries(kinds).map(([k, name], i) => {
                  const Icon = [Box, Cylinder, CircleDot, Triangle][i];
                  return (
                    <button key={k} onClick={() => create(k as Body["kind"])}>
                      <Icon />
                      {name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        {draft.items.length > 0 && regions}
        <LiveDesign model={draft} selected={selected} listener={designListener} busy={solving}/>
        {multi >= 0 && (
          <Group name={"Combine with " + p.items[multi].name}>
            <div className="segments3">
              {axes.map((axis, i) => (
                <button
                  key={axis}
                  onClick={() => {
                    edit((d) => (d.items[multi].center[i] = d.items[selected].center[i]));
                    second(multi);
                  }}
                >
                  Align {axis}
                </button>
              ))}
            </div>
            <div className="segments3">
              {(["union", "subtract", "intersect"] as const).map((op) => (
                <button
                  key={op}
                  disabled={p.items[multi + 1]?.op !== undefined && p.items[multi + 1].op !== "layer"}
                  onClick={() =>
                    edit(
                      (d) => {
                        const [operand] = d.items.splice(multi, 1);
                        operand.op = op;
                        let at = selected - (multi < selected ? 1 : 0) + 1;
                        while (d.items[at] && d.items[at].op !== "layer") at++;
                        d.items.splice(at, 0, operand);
                      },
                      selected - (multi < selected ? 1 : 0),
                    )
                  }
                >
                  {op}
                </button>
              ))}
            </div>
          </Group>
        )}
        {multi < 0 && <Group name={current ? kinds[current.kind] : draft.items.length ? undefined : "Domain"}>
          {current && (
            <>
              <div className="solid-actions">
                <input
                  aria-label="Solid name"
                  key={selected + current.name}
                  defaultValue={current.name}
                  maxLength={50}
                  onBlur={(e) => {
                    const name = e.target.value.trim();
                    if (!name || draft.items.some((s,i)=>i!==selected && s.name===name)) {
                      e.target.value=current.name;
                      fail("Choose a unique solid name.");
                      return;
                    }
                    if (name !== current.name) edit(d=>{
                      if (current.op==="layer") for (const contact of Object.values(d.contacts??{}))
                        if (typeof contact==="object" && "body" in contact && contact.body===current.name) contact.body=name;
                      d.items[selected].name=name;
                    });
                  }}
                />
                <div className="row">
                  {p.items.length > 1 && [-1, 1].map((offset) => (
                    <button
                      key={offset}
                      title={offset < 0 ? "Move up" : "Move down"}
                      disabled={
                        !p.items[selected + offset] ||
                        (offset === -1 && selected === 1 && current.op !== "layer") ||
                        (offset === 1 && selected === 0 && p.items[1]?.op !== "layer")
                      }
                      onClick={() =>
                        edit((d) => {
                          d.items.splice(selected + offset, 0, ...d.items.splice(selected, 1));
                        }, selected + offset)
                      }
                    >
                      {offset < 0 ? <ArrowUp /> : <ArrowDown />}
                    </button>
                  ))}
                  {current.op === "layer" && (!p.items[selected + 1] || p.items[selected + 1].op === "layer") && <button aria-label="Create array" data-help="Repeat the selected layer in a grid or around a vertical axis."
                    disabled={p.items.length >= 24} onClick={() => openArray(true)}><Grid2X2/></button>}
                  <button aria-label="Duplicate" disabled={p.items.length >= 24} onClick={duplicate}>
                    <Copy />
                  </button>
                  <button aria-label="Delete solid" onClick={() => remove()}>
                    <Trash2 />
                  </button>
                </div>
              </div>
              {selected > 0 && (
                <Choice
                  label="Combine"
                  value={current.op}
                  choices={{ layer: "Layer", union: "Union", subtract: "Subtract", intersect: "Intersect" }}
                  onChange={(s) => edit((d) => (d.items[selected].op = s as Body["op"]))}
                />
              )}
              <fieldset className="geometry-vector">
                <legend>Center</legend>
                {axes.map((a, i) => current.centerBindings?.[i] ? (
                  <div className="metric" key={a}>
                    <span>{a.toUpperCase()} · {current.centerBindings[i]}</span>
                    <b>{current.center[i]} µm</b>
                  </div>
                ) : (
                  <NumberBox
                    key={a}
                    shortLabel={a.toUpperCase()}
                    label={"Center " + a}
                    unit="µm"
                    value={current.center[i]}
                    binding={{parameters:p.parameters ?? "", set:source => edit(d => bindDimension(d, selected, "center", i, source))}}
                    onChange={value => edit(d => { d.items[selected].center[i] = value; })}
                  />
                ))}
              </fieldset>
            </>
          )}
          <fieldset className={round ? "geometry-round" : "geometry-vector"}>
            <legend>Size</legend>
            {axes.map((a, i) => {
              if (round && (i === 1 || (i === 2 && current.kind === "sphere"))) return null;
              const binding = (current ?? p).bindings?.[i];
              if (binding)
                return (
                  <div className="metric" key={a}>
                    <span>
                      {round ? (i === 0 ? "Diameter" : "Depth") : a.toUpperCase()} · {binding}
                    </span>
                    <b>
                      {(current ?? p).size[i]} µm
                    </b>
                  </div>
                );
              return (
                <NumberBox
                  key={a}
                  shortLabel={round ? undefined : a.toUpperCase()}
                  label={round && i === 0 ? "Diameter" : i === 2 ? "Depth" : "Size " + a}
                  unit="µm"
                  value={(current ?? p).size[i]}
                  binding={{
                    parameters: p.parameters ?? "",
                    set: source => edit(d => bindDimension(d, selected, "size", i, source)),
                  }}
                  max={10000}
                  min={0.001}
                  onChange={(v) =>
                    edit((d) => {
                      const size = (d.items[selected] ?? d).size;
                      size[i] = v;
                      if (round && i === 0) {
                        size[1] = v;
                        if (current.kind === "sphere") size[2] = v;
                      }
                    })
                  }
                />
              );
            })}
          </fieldset>
          {current?.kind === "box" && <details>
            <summary>Shape vertical edges</summary>
            <NumberBox label="Corner size" unit="µm" min={0.000001}
              value={cornerSize ?? Math.min(current.size[0],current.size[1])/10} onChange={setCornerSize}/>
            <div className="segments3">{["Chamfer","Round"].map((label,index) => <button key={label}
              data-help="Convert all four vertical corners to an editable extrusion. Rounded corners use five planar segments per arc."
              onClick={() => {
                try {
                  const profile = cornerProfile(current.size,cornerSize ?? Math.min(current.size[0],current.size[1])/10,index===1);
                  edit(d => {d.items[selected].points=profile; d.items[selected].kind="extrusion"});
                  setCornerSize(undefined);
                } catch (error) { fail((error as Error).message); }
              }}>{label}</button>)}</div>
          </details>}
          {current && (current.kind === "box" || current.kind === "extrusion") && (
            <NumberBox
              label="Rotation Z"
              unit="°"
              value={current.angle ?? 0}
              min={-360}
              max={360}
              onChange={(v) => edit((d) => (d.items[selected].angle = v))}
            />
          )}
          {current && current.kind!=="sphere" && !current.bindings?.[2] && !current.centerBindings?.[2] &&
            <details><summary>Extend end face</summary>
              <NumberBox label="Distance" unit="µm" min={.000001} value={extension ?? current.size[2]/10} onChange={setExtension}/>
              <div className="segments3">{([-1,1] as const).map(sign=><button key={sign}
                data-help="Move one end face outward and keep the opposite end fixed."
                onClick={()=>{
                  const distance=extension ?? current.size[2]/10;
                  if (Math.abs(current.center[2]+sign*(current.size[2]/2+distance))>p.size[2]/2+1e-10)
                    return fail("The extended face would leave the domain.");
                  try { edit(d=>extendEnd(d.items[selected],distance,sign)); }
                  catch(error){ fail((error as Error).message); }
                }}>{sign===1?"Extend +Z":"Extend −Z"}</button>)}</div>
            </details>}
          {current?.kind === "extrusion" && <ProfileEditor key={selected} points={current.points} size={current.size} snap={snap}
            fail={fail} commit={points=>edit(d=>d.items[selected].points=points)}/>}
        </Group>}
      </>
    )}
  </>;
}
