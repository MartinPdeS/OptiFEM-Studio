import { InspectorCard } from "../InspectorCard";
import { Library, TemperatureCurve } from "./MaterialBrowser";
import { assignVolume, materialStudy } from "./library";
import { SpectrumInput } from "./SpectrumInput";
import { formatQuantity } from "../quantities";
import { useState } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { MaterialRegions, RegionCoefficients } from "./regions";
import { Check, Group, Choice, NumberBox, MaterialSlope } from "../controls";
import { assign, materialId, materialRegions, materialIndices } from "../project3";
import { indexAt, solids } from "../parameters";
import { materialColor, numeric } from "../model";
import { transitionDefaults } from "../solid";
import type { Medium, VolumeSelection } from "../solid";

const labels: Record<Exclude<keyof Medium,"alpha"|"capacity"|"thermalSlope"|"transition">, [string, string]> = {
  n: ["Refractive index", ""],
  loss: ["Extinction κ", ""],
  eps: ["Relative ε", ""],
  sigma: ["Electrical σ", "S/m"],
  k: ["Thermal k", "W/m K"],
  q: ["Heat source", "W/m³"],
};
export function Materials3({ p, selected: current, select, edit }: VolumeSelection) {
  const selected = p.fittedRegions && !p.fittedRegions[current] ? 0 : current;
  const [extra, setExtra] = useState<number[]>([]);
  const items = materialIndices(p);

  const entry = p.media!.find((m) => m.id === materialId(p, selected))!;
  const optical = entry.model && Object.hasOwn(solids, entry.model) ? solids[entry.model] : null;
  const targets = [selected, ...extra.filter((i) => i !== selected && items.includes(i))];
  const shared = items.filter(i => materialId(p, i) === entry.id).length;
  const mixed = targets.some((i) => materialId(p, i) !== entry.id);
  const study = materialStudy(p,targets);
  const canAssign = p.media!.length > 1;
  const fields: Exclude<keyof Medium,"alpha"|"capacity"|"thermalSlope"|"transition">[] =
    p.physics === "wave" || p.physics === "scattering"
      ? p.physics === "scattering" && p.irradiance !== undefined
        ? ["n", "loss", "k"]
        : ["n", "loss"]
      : p.physics === "joule"
        ? p.ac ? ["sigma","eps","k"] : ["sigma", "k"]
        : p.physics === "heat"
          ? ["k"]
          : p.physics === "static"
            ? ["eps"]
            : ["sigma"];
  return (
    <>
      <InspectorCard title="Material regions" className="region-card">
      <MaterialRegions
        caption={p.equations ? undefined : "Material"}
        select={(id, append) => {
          if (append && id !== selected)
            setExtra((old) => (old.includes(id) ? old.filter((i) => i !== id) : [...old, id]));
          else {
            setExtra([]);
            select(id);
          }
        }}
        regions={items.map((i) => {
          const index = p.media!.findIndex((m) => m.id === materialId(p, i));
          const material = p.media![index];
          return {
            id: i,
            name: materialRegions(p)[i]?.name ?? (items.length === 1 && !canAssign ? entry.name : "Domain"),
            description: material.name,
            material: p.equations ? undefined : String(material.id),
            active: targets.includes(i),
            tint: materialColor(index),
          };
        })}
      />
      </InspectorCard>
      {(canAssign || !p.equations) && <InspectorCard title="Material assignment" status={targets.length>1 ? targets.length+" regions" : undefined}>
      {canAssign && <div className="region-editor material-list assignment-list" role="group" aria-label="Assigned material"
        data-help="Assign a project material to the selected regions. Shared materials update together.">
        {p.media!.map((material, index) => {
          const field = fields[0];
          const [, unit] = labels[field];
          return <button key={material.id} type="button" aria-label={material.name}
            aria-pressed={!mixed && entry.id === material.id}
            onClick={() => {
              if (!mixed && material.id === entry.id) return;
              edit(d => {
                for (const i of targets) {
                  const previous = d.media!.find(m => m.id === materialId(d, i));
                  if (previous) delete previous.custom;
                  assign(d, i, material.id);
                }
              });
            }}>
            <span><i style={{ background: materialColor(index) }}/>{material.name}</span>
            <small>{field === "sigma" ? "σ" : field === "eps" ? "ε" : field} {formatQuantity(material.mat[field], unit)}</small>
          </button>;
        })}
      </div>}
      {!p.equations && <Library study={study} editor="Project materials"
        target={targets.length>1 ? targets.length+" regions" : materialRegions(p)[selected]?.name ?? "Domain"}
        assign={(item,selection,elastic)=>edit(d=>assignVolume(d,targets,item,selection,elastic))}>
        <ProjectMaterials p={p} selected={selected} edit={edit}/>
      </Library>}
      </InspectorCard>}
      {mixed ? null : p.equations ? (
        <RegionCoefficients rows={p.equations} region={items.indexOf(selected)} />
      ) : (
        <InspectorCard title="Material properties" className="group">
          {items.length > 1 && !canAssign && <h3>{entry.name}</h3>}
          <fieldset aria-label="Active properties" className="material-values" key={entry.id}>
            {shared > 1 && <small data-help="Edits apply to all regions using this project material. Duplicate it in Project materials for separate values.">Shared by {shared} regions</small>}
            {fields.map(k => {
              if (k === "n" && optical && (p.wavelength * 1000 < optical[1] || p.wavelength * 1000 > optical[2]))
                return <p className="warn" key={k}>Index unavailable at {p.wavelength} µm.</p>;
              if ((k === "n" && optical) || (entry.spectrum && (k === "n" || k === "loss")))
                return <div className="metric" key={k}>{labels[k][0]}<b>{formatQuantity(entry.mat[k], labels[k][1])}</b></div>;
              return <NumberBox key={k} label={labels[k][0]} unit={labels[k][1]} min={k === "loss" ? 0 : 1e-12}
                value={entry.mat[k]} onChange={v => edit(d => { d.media!.find(m => m.id === entry.id)!.mat[k] = v; })} />;
            })}
            {fields.includes("n") && (optical || entry.spectrum) && <button type="button"
              data-help="Replace the wavelength model with editable constants at the current wavelength. Undo restores the model."
              onClick={() => edit(d => {
                const material = d.media!.find(m => m.id === entry.id)!;
                delete material.model;
                delete material.spectrum;
              })}>Use constant values</button>}
            {p.transient && fields.includes("k") && <NumberBox label="Heat capacity" unit="J/m³ K" min={1} max={1e12}
              value={entry.mat.capacity ?? 2e6} onChange={v => edit(d => { d.media!.find(m => m.id === entry.id)!.mat.capacity = v; })} />}
            {p.transient && fields.includes("k") && <Transition value={entry.mat.transition} change={value=>edit(d=>{
              const mat=d.media!.find(m=>m.id===entry.id)!.mat;
              if(value) mat.transition=value; else delete mat.transition;
            })}/>}
          </fieldset>
        </InspectorCard>
      )}
    </>
  );
}
function ProjectMaterials({ p, selected, edit }: Omit<VolumeSelection, "select">) {
  const [chosen, pick] = useState(materialId(p, selected));
  const [query, filter] = useState("");
  const items = materialIndices(p);
  const id = chosen && p.media!.some((m) => m.id === chosen) ? chosen : materialId(p, selected);
  const entry = p.media!.find((m) => m.id === id)!;
  const assigned = items.filter((i) => materialId(p, i) === entry.id);
  function property(k: Exclude<keyof Medium,"alpha"|"capacity"|"thermalSlope"|"transition">) {
    return (
      <NumberBox
        key={k}
        label={labels[k][0]}
        unit={labels[k][1]}
        min={k === "loss" ? 0 : 1e-12}
        value={entry.mat[k]}
        onChange={(v) => edit((d) => (d.media!.find((m) => m.id === entry.id)!.mat[k] = v))}
      />
    );
  }
  function add(copy: boolean) {
    if (p.media!.length >= 100) return;
    const id = crypto.randomUUID();
    const base = copy ? entry.name.slice(0, 35) + " copy" : "Material";
    let name = base;
    for (let n = 2; p.media!.some((m) => m.name === name); n++) name = base + " " + n;
    edit((d) => {
      d.media!.push({
        ...structuredClone(entry),
        custom: undefined,
        id,
        name,
        model: copy ? entry.model : undefined,
        spectrum: copy ? entry.spectrum : undefined,
        mat: copy ? { ...entry.mat } : { n: 1, loss: 0, k: 1, sigma: 1, eps: 1, q: 0 },
      });
    });
    pick(id);
  }
  const model = entry.model && Object.hasOwn(solids, entry.model) ? solids[entry.model] : null;
  const curve = model
    ? Array.from({ length: 80 }, (_, i) => indexAt(entry.model!, model[1] + ((model[2] - model[1]) * i) / 79))
    : [];
  return (
    <div className="material-manager">
      <div>
        <button
          className="open-materials"
          disabled={p.media!.length >= 100}
          onClick={() => {
            filter("");
            add(false);
          }}
        >
          <Plus />
          New material
        </button>
        <input
          type="search"
          placeholder="Find material"
          aria-label="Find material"
          value={query}
          onChange={(e) => filter(e.target.value)}
        />
        <div className="rows3">
          {p.media!.map((m, j) => {
            if (!m.name.toLowerCase().includes(query.toLowerCase())) return null;
            const matches = items.filter((i) => materialId(p, i) === m.id);
            return (
              <button key={m.id} aria-pressed={entry === m} onClick={() => pick(m.id)}>
                <i style={{ background: materialColor(j) }} />
                {m.name}
                <small>{matches.length || "Unused"}</small>
              </button>
            );
          })}
        </div>
        {!p.media!.some((m) => m.name.toLowerCase().includes(query.toLowerCase())) && <p>No matching materials.</p>}
        <Group
          name="Used by"
          help={assigned.length
            ? "Changes update every listed region. Duplicate first for a separate definition."
            : "Assign this material in the Materials tab."}
        >
          <p>{assigned.length ? assigned.map((i) => materialRegions(p)[i]?.name ?? "Domain").join(", ") : "Unassigned"}</p>
        </Group>
      </div>
      <div key={id}>
        <Group name="Material name">
          <div className="row">
            <input
              aria-label="Material name"
              key={entry.id + entry.name}
              defaultValue={entry.name}
              maxLength={45}
              onBlur={(e) => {
                const name = e.target.value.trim();
                if (!name || p.media!.some((m) => m.id !== id && m.name === name)) {
                  e.target.value = entry.name;
                  return;
                }
                if (name !== entry.name)
                  edit((d) => {
                    const material = d.media!.find((m) => m.id === entry.id)!;
                    material.name = name;
                    delete material.custom;
                  });
              }}
            />
            <button
              title="Duplicate material"
              disabled={p.media!.length >= 100}
              onClick={() => {
                filter("");
                add(true);
              }}
            >
              <Copy />
            </button>
            <button
              title="Remove unused material"
              disabled={assigned.length > 0 || p.background === entry.id}
              onClick={() => edit((d) => (d.media = d.media!.filter((m) => m.id !== entry.id)))}
            >
              <Trash2 />
            </button>
          </div>
        </Group>
        <Group name="Optical properties">
          {!model && <SpectrumInput table={entry.spectrum} nm={p.wavelength*1000} apply={table=>edit(d=>{
            d.media!.find(m=>m.id===entry.id)!.spectrum=table;
          })}/>}
          {!entry.spectrum && <Choice
            label="Optical model"
            help="A dispersive model changes only the real part of the refractive index with wavelength. Extinction is set separately."
            value={entry.model ?? ""}
            choices={{ "": "Constant n", ...Object.fromEntries(Object.entries(solids).map(([k, v]) => [k, v[0]])) }}
            onChange={(v) => edit((d) => (d.media!.find((m) => m.id === entry.id)!.model = v || undefined))}
          />}
          {model && (
            <>
              <svg viewBox="0 0 240 52" className="spark">
                <polyline
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  points={curve
                    .map((v, i) =>
                      [i * 3, 48 - (44 * (v - Math.min(...curve))) / (Math.max(...curve) - Math.min(...curve))].join(
                        ",",
                      ),
                    )
                    .join(" ")}
                />
              </svg>
              <p>
                {model[1]}–{model[2]} nm ·{" "}
                {p.wavelength * 1000 >= model[1] && p.wavelength * 1000 <= model[2]
                  ? "n = " + numeric(entry.mat.n, 6) + " at " + p.wavelength + " µm"
                  : "Wavelength out of range"}
              </p>
            </>
          )}
          {entry.spectrum ? <p>n = {numeric(entry.mat.n,6)} · κ = {numeric(entry.mat.loss,6)} at {p.wavelength} µm</p> : (["n", "loss"] as const).map((k) => (model && k === "n" ? null : property(k)))}
        </Group>
        <Group name="Electrical properties">
          {property("eps")}
          {property("sigma")}
          {p.feedback!==undefined && <MaterialSlope fallback={p.feedback} value={entry.mat.alpha}
            set={alpha=>edit(d=>{d.media!.find(m=>m.id===entry.id)!.mat.alpha=alpha})}/>}
        </Group>
        <Group name="Thermal properties">
          {property("k")}
          {p.transient && <>
            <NumberBox label="Heat capacity" unit="J/m³ K" min={1} max={1e12} value={entry.mat.capacity ?? 2e6}
              help="Volumetric heat capacity for time-dependent studies."
              onChange={v=>edit(d=>{d.media!.find(m=>m.id===entry.id)!.mat.capacity=v})}/>
            {!!entry.mat.thermalSlope && <TemperatureCurve property="Thermal conductivity" slope={entry.mat.thermalSlope}/>}
            <NumberBox label="Conductivity slope" unit="1/K" min={-1} max={1} value={entry.mat.thermalSlope ?? 0}
              help="Time-dependent heat transfer uses k(T) = k₀ [1 + β (T − 293.15 K)]. Enter the fractional slope β."
              onChange={v=>edit(d=>{d.media!.find(m=>m.id===entry.id)!.mat.thermalSlope=v})}/>
            <Transition value={entry.mat.transition} change={value=>edit(d=>{
              const mat=d.media!.find(m=>m.id===entry.id)!.mat;
              if(value) mat.transition=value; else delete mat.transition;
            })}/>
          </>}
        </Group>
      </div>
    </div>
  );
}


function Transition({value,change}:{value?:typeof transitionDefaults;change:(v?:typeof transitionDefaults)=>void}) {
  const inputs = [
    ["midpoint","Transition centre","K",1,1e6],["width","Transition width","K",.01,1e6],
    ["latent_heat","Latent heat","J/m³",0,1e12],["hot_ratio","Liquid k / solid k","",.001,1000],
    ["relaxation_time","Relaxation time","ns",0,1e12],["relaxed_ratio","Aged k / initial k","",.001,1000]
  ] as const;
  return <>
    <Check label="Thermal transition" value={!!value} onChange={on=>change(on?{...transitionDefaults}:undefined)}
      help="Store latent heat across a temperature interval and relax conductivity exponentially over time."/>
    {value && <>
      <svg viewBox="0 0 240 76" role="img" aria-label="Liquid fraction versus temperature" style={{width:"100%"}}>
        <path d="M12 52H228M12 10H228" stroke="currentColor" opacity=".22"/>
        <path d="M12 52H44C95 52 145 10 196 10H228" stroke="#ffac70" strokeWidth="2.5" fill="none"/>
        <g fill="currentColor" fontSize="11"><text x="12" y="43">Solid</text><text x="228" y="26" textAnchor="end">Liquid</text>
          <text x="44" y="69" textAnchor="middle">{numeric(value.midpoint-value.width/2,5)} K</text>
          <text x="196" y="69" textAnchor="middle">{numeric(value.midpoint+value.width/2,5)} K</text></g>
      </svg>
      {inputs.map(([key,label,unit,min,max])=>(key!=="relaxed_ratio"||value.relaxation_time>0) &&
        <NumberBox key={key} label={label} unit={unit} min={min} max={max} value={value[key]}
          onChange={v=>change({...value,[key]:v,...(key==="relaxation_time" && !v?{relaxed_ratio:1}:{})})}/>)}
      <small>Zero latent heat disables storage during melting. Zero relaxation time disables ageing.</small>
    </>}
  </>
}
