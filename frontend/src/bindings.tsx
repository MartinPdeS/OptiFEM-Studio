import { sliderBounds } from "../vendor/scientific-studio";
import { useState, useEffect } from "react";
import { Promote } from "./bench";
import { Options } from "./options";
import { axes, bindDimension, constrain, geometry, type Model, type Relation } from "./geometry";
import { numeric } from "./model";
import { expressions, parameterInputs, resolve } from "./parameters";
import { Modal } from "./controls";
import { prepare, validate } from "./project3";
import { formatQuantity } from "./quantities";

function Preview({model, selected, choose}: {model: Model; selected: number; choose: (index: number) => void}) {
  const [plane, orient] = useState("XY");
  const a = plane === "YZ" ? 1 : 0, b = plane === "XY" ? 1 : 2;
  const {size} = geometry(model, -1);
  const scale = Math.min(308 / size[a], 178 / size[b]);
  const target = geometry(model, selected);
  return (
    <div className="cad-preview">
      <div className="cad-line">
        <strong>{model.format === 2 ? "Sketch" : "Projection"}</strong>
        {model.format === 3 && <div role="group" aria-label="Projection plane">
          {["XY","XZ","YZ"].map(key => <button key={key} aria-pressed={plane === key} onClick={() => orient(key)}>{key}</button>)}
        </div>}
      </div>
      <svg viewBox="-168 -102 336 204" aria-label="Geometry preview"
        data-help="Select a part to edit its dimensions. This preview shows the individual shapes before Boolean operations.">
        <rect x={-size[a]*scale/2} y={-size[b]*scale/2} width={size[a]*scale} height={size[b]*scale}
          className="preview-domain" onClick={() => choose(-1)}/>
        {model.items.map((item, index) => {
          const {size, center} = geometry(model, index);
          const angle = "angle" in item ? item.angle ?? 0 : 0;
          const circular = item.kind === "circle" || item.kind === "ellipse" || item.kind === "sphere" ||
            (item.kind === "cylinder" && plane === "XY");
          const vertices = item.kind === "polygon" || item.kind === "extrusion" ? item.points : [];
          let width = size[a] * scale;
          const height = size[b] * scale;
          if (b === 2 && angle) {
            const radians = angle * Math.PI / 180;
            width = (Math.abs(Math.cos(radians)) * size[a] + Math.abs(Math.sin(radians)) * size[1-a]) * scale;
          }
          return <g key={index} data-selected={selected === index} onClick={() => choose(index)}
            transform={"translate(" + center[a]*scale + " " + -center[b]*scale + ") rotate(" + (b === 1 ? -angle : 0) + ")"}>
            <title>{item.name}</title>
            {circular ? <ellipse rx={width/2} ry={height/2}/> : vertices.length && b === 1
              ? <polygon points={vertices.map(([x,y]) => [x*width,-y*height].join(",")).join(" ")}/>
              : <rect x={-width/2} y={-height/2} width={width} height={height}/>}
          </g>;
        })}
      </svg>
      <div className="cad-line"><span>{model.items[selected]?.name ?? "Domain"}</span>
        <output>{target.size.map(value => numeric(value, 5)).join(" × ")} µm</output>
      </div>
    </div>
  );
}

function Slider({name, value, unit, set}: {name: string; value: number; unit: string; set: (value: number) => void}) {
  const [origin, reset] = useState(value);
  const bounds = sliderBounds(origin);
  useEffect(() => {
    if (value < bounds.min - 1e-12 || value > bounds.max + 1e-12) reset(value);
  }, [bounds.min, bounds.max, value]);
  return <label className="cad-slider">
    <span>{name}</span>
    <input type="range" aria-label={"Vary " + name} {...bounds}
      value={value} onBlur={() => reset(value)}
      onChange={event => set(+Number(event.target.value).toPrecision(10))}/>
    <output>{value} {unit}</output>
  </label>;
}

export function ParameterDialog<T extends Model>({model, apply, initial, close, busy = false}: {
  model: T; apply: (next: T) => void; initial: number; close: () => void; busy?: boolean;
}) {
  const [draft, setDraft] = useState(model);
  const [selected, choose] = useState(model.items[initial] ? initial : -1);
  const [reference, pick] = useState(0);
  const [relation, link] = useState<Relation>("Equal size");
  const [axis, orient] = useState(0);
  const [gap, space] = useState("100 nm");
  const [error, fail] = useState("");
  const other = reference === selected ? (selected === 0 ? 1 : 0) : reference;
  const item = draft.items[selected];
  const locked = item && "locked" in item && item.locked;
  let preview: T | undefined, issue = "";
  let vars: [string, [number, number]][] = [];
  try {
    vars = [...expressions(draft.parameters ?? "").vars];
    const input: Model = draft;
    const result = input.format === 2 ? resolve(structuredClone(input)) : prepare(input);
    preview = result as T;
    if (result.format === 3) issue = validate(result).find(item => item.mode === "Geometry")?.message ?? "";
    if (result.format === 2 && result.items.some(shape =>
      2 * Math.abs(shape.x) + shape.w > result.w + 1e-9 || 2 * Math.abs(shape.y) + shape.h > result.h + 1e-9))
      issue = "A shape extends beyond the domain. Increase the domain or adjust the shape.";
  } catch (e) {
    issue = (e as Error).message;
  }
  const fields = geometry(preview ?? draft, selected).fields;
  const sliders = parameterInputs(draft).filter(input => Number.isFinite(input.value));
  function change(next: T) {
    fail("");
    setDraft(next);
  }
  return (
    <Modal heading="Parameters" close={close}>
      <div className="cad-parameters" inert={busy}>
        <div className="cad-columns">
          <div>
            <Preview model={preview ?? model} selected={selected} choose={index => {choose(index);fail("");}}/>
            <h4>Named values</h4>
            <textarea aria-label={model.format === 2 ? "Parameters" : "Volume parameters"}
              data-help="Define one value per line. Use nm, µm, mm or m. A formula can refer to another named value."
              placeholder={"width = 500 nm\ngap = 150 nm\npitch = width + gap"} rows={4} maxLength={4096}
              value={draft.parameters ?? ""} onChange={event => change({...draft, parameters: event.target.value})}/>
            {sliders.map(slider => {
              const name = slider.key.slice("Parameter · ".length);
              return <Slider key={name + slider.unit} name={name} value={slider.value} unit={slider.unit} set={value => {
                const next = {...draft};
                slider.set(next, value);
                change(next);
              }}/>;
            })}
            {vars.map(([key,[value,power]]) => sliders.some(s => s.key === "Parameter · " + key) ? null :
              <div className="cad-line" key={key}>{key}<output>{numeric(value, 7)} {power === 1 ? "µm" : power ? "µm^" + power : ""}</output></div>)}
          </div>
          <div>
            <h4>Dimensions</h4>
            <Options label="Binding target" value={selected} onPick={value => {choose(+value);fail("");}}>
              <option value={-1}>Domain</option>
              {draft.items.map((part,index) => <option value={index} key={index}>{part.name}</option>)}
            </Options>
            {fields.map(field => (
              <label key={field.label} className="cad-expression" data-help="Enter a named length or a formula. Clear it to release the dimension.">
                <span>{field.label}</span>
                <input aria-label={(field.property === "size" ? "Size" : "Center") + " expression " + axes[field.axis]}
                  disabled={!!locked} placeholder={numeric(field.value, 7) + " µm"} maxLength={180} value={field.source}
                  onChange={event => {
                    const next = structuredClone(draft);
                    bindDimension(next, selected, field.property, field.axis, event.target.value);
                    change(next);
                  }}/>
                {field.source && preview && <output>{formatQuantity(field.value,"µm",5)}</output>}
              </label>
            ))}
            {!locked && <Promote values={fields.filter(f => f.property === "size" && !f.source).map(f => ({
              value:f.value, axis:f.axis, name:f.label === "Diameter" ? "diameter" : "size" + "XYZ"[f.axis],
            }))} source={draft.parameters ?? ""} onError={fail} apply={(text, name, index) => {
              const next = structuredClone(draft);
              next.parameters = text;
              bindDimension(next, selected, "size", index, name);
              change(next);
            }}/>}
            {item && draft.items.length > 1 && !locked && <div className="cad-relations">
              <h4>Link to another part</h4>
              <Options label="Reference part" value={other} onPick={value => {pick(+value);fail("");}}>
                {draft.items.map((part, i) => i === selected ? null : <option key={i} value={i}>{part.name}</option>)}
              </Options>
              <div className="cad-line">
                <Options label="Constraint" value={relation} onPick={value => {link(value as Relation);fail("");}}>
                  {["Equal size","Align centers","Mirror center","Gap"].map(name => <option key={name} value={name}>{name}</option>)}
                </Options>
                <div role="group" aria-label="Constraint axis">
                  {axes.slice(0, model.format).map((name,i) => <button key={i} aria-pressed={i === axis} onClick={() => {orient(i);fail("");}}>{name.toUpperCase()}</button>)}
                </div>
              </div>
              {relation === "Gap" && <label className="cad-line">Gap<input aria-label="Gap" value={gap} onChange={event => {space(event.target.value);fail("");}}/></label>}
              <button disabled={!!issue} data-help="Create a formula for the selected part. Linked dimensions become named parameters."
                onClick={() => {
                  try { change(constrain(draft, selected, other, axis, relation, gap)); }
                  catch (e) { fail((e as Error).message); }
                }}>Add constraint</button>
            </div>}
          </div>
        </div>
        <div className="cad-apply">
          {(issue || error) && <p role="alert">{issue || error}</p>}
          <button className="primary" disabled={!preview || !!issue || !!error} onClick={() => {
            if (!preview) return;
            if (preview.format === 3) delete preview.bisections;
            else delete preview.adaptiveStrips;
            apply(preview);
            close();
          }}>Apply parameters</button>
        </div>
      </div>
    </Modal>
  );
}
