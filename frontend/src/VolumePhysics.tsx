import { inspectBoundary } from "./boundaryTools";
import { physicsPlan } from "./physicsPlan";
import { useState } from "react";
import {thermalControls} from "./physicsRegistry";
import {LibraryRows} from "./LibraryRows";
import {domainKey} from "./workspaceLibrary";
import {boundary, contactNames, contactLayer} from "./project3";
import { hasEngineeringChoice } from "./engineeringModel";
import { formatQuantity } from "./quantities";
import { coolingModel } from "./hardware";
import { EngineeringControls, EngineeringModelChoice } from "./EngineeringControls";
import { CouplingGraph } from "./CouplingGraph";
import { expansion } from "./physicsLinks";
import { Materials3 } from "./materials/volume";
import { ModelEquations, PhysicsSections } from "./guide";
import { contacts } from "./project3";
import { Boundaries } from "./panels3";
import { Check, NumberBox, Choice, Group } from "./controls";
import { DevicePhysics, DeviceMaterials } from "./DevicePhysics";
import { fittedDomain, planes, selectPhysics } from "./solid";
import type { useVolumeWorkspace } from "./volume";

type Props = ReturnType<typeof useVolumeWorkspace>["VolumePhysics"];

export function VolumePhysics({ state }: { state: Props }) {
  const {
    mode, selected, p, edit, choose, wave, scattering, boundaries, setEditingFaces, inspector, count, mesh,
    activeContact, chooseContact, setPicking, scope, faceMode, mark, draft, powerNotice
  } = state;
  const domain = fittedDomain(p);
  const device = !p.equations && (p.physics==="solid" || p.physics==="fluid");

  const engineering = mode === "Physics" && device && !p.topology && !p.complianceLoad;
  const [loads,showLoads]=useState(false);
  const plan=engineering&&p.analysis ? physicsPlan(p) : null;
  const ports = p.portFaces ?? ["z_min","z_max"];
  return <>
    {mode==="Materials" && device && <DeviceMaterials p={p} edit={edit}/>}
    {mode === "Materials" && !device && <Materials3 key={selected} p={p} edit={edit} selected={selected} select={choose} />}
    {mode === "Physics" && !device && !p.equations && !wave && !scattering && (
      <PhysicsSections boundaries={boundaries} select={setEditingFaces} />
    )}
    {plan&&<div className="physics-shortcuts">
      <div className="workspace-sections" role="group" aria-label="Physics navigation">
        <button type="button" onClick={event=>{
          showLoads(false);
          event.currentTarget.closest(".inspector-scroll")?.scrollTo(0,0);
        }}>Model</button>
        {plan.conditions.length>0&&<button type="button" aria-expanded={loads}
          onClick={()=>showLoads(!loads)}>Loads · {plan.conditions.length}</button>}
        <button type="button" onClick={event=>{
          showLoads(false);
          const group=event.currentTarget.closest(".inspector-scroll")?.querySelector<HTMLDetailsElement>(".engineering-inputs");
          if (group) {
            group.open=true;
            group.querySelector("summary")?.focus({preventScroll:true});
            group.scrollIntoView({block:"start"});
          }
        }}>Inputs</button>
      </div>
      {loads&&<div className="load-list">{plan.conditions.map((row,i)=>
        <button type="button" key={i} onClick={event=>{
          const host=event.currentTarget.closest(".work3");
          showLoads(false);
          requestAnimationFrame(()=>inspectBoundary(host,row.field??row.label));
        }}>{row.label}<small>{row.target} · {row.value}</small></button>
      )}</div>}
    </div>}
    {mode === "Physics" && !boundaries && hasEngineeringChoice(p) &&
      <EngineeringModelChoice model={p} edit={edit} />}
    {mode === "Physics" && (
      <ModelEquations
        model={p}
        editor={
          boundaries
            ? undefined
            : {
                dimension: 3,
                custom: () => inspector.current?.("Equations"),
                select: (kind) =>
                  edit((d) => {
                    selectPhysics(d, kind);
                    if (kind === "scattering" && !d.waveSteps && count > 512)
                      d.waveSteps = d.order === 2 ? 4 : 6.5;
                    if (kind === "wave" && count > 1500) d.grid = [6, 6, 20];
                  }),
              }
        }
      >
        {!boundaries && <CouplingGraph model={p} edit={edit}/>}
      </ModelEquations>
    )}
    {mode==="Physics"&&p.physics==="heat"&&p.complianceLoad&&
      <Group name="Surface heating">
        <Choice label="Heated face" choices={planes} value={p.complianceLoad.face} onChange={v=>edit(d=>{d.complianceLoad!.face=v})}/>
        <NumberBox label="Inward heat flux" unit="W/m²" min={1e-8} value={p.complianceLoad.flux} onChange={v=>edit(d=>{d.complianceLoad!.flux=v})}/>
      </Group>}
    {engineering && p.thermalLoad && p.solid && <Group name="Thermal load">
      <p className="reading">Uniform heating throughout the solid. {domain?.faces[p.solid.clamp] ?? planes[p.solid.clamp as keyof typeof planes]} is held at the stress-free temperature.</p>
      {thermalControls.map(([key,label,unit,min,max,help])=>
        <NumberBox key={key} label={label} unit={unit} min={min} max={max} help={help}
          value={p.thermalLoad![key]} onChange={v=>edit(d=>{d.thermalLoad![key]=v})}/>)}
    </Group>}
    {engineering && <EngineeringControls model={p} edit={edit} />}
    {mode==="Physics" && device && !p.analysis && <DevicePhysics p={p} edit={edit}/>}
    {mode==="Physics" && !boundaries && !p.equations && p.deposition && ["heat","joule"].includes(p.physics) &&
      <Group name="Heat source"><NumberBox label="Imported heating" unit="W" min={0} max={1e9} value={p.deposition.watts}
        help="Total absorbed power from the imported spatial map. Added to material heating. Set to zero to disable."
        onChange={watts=>edit(d=>{d.deposition!.watts=watts})}/></Group>}
    {boundaries && (
      <>
      <Boundaries
        p={p}
        edit={edit}
        r={mesh}
        contact={activeContact}
        pick={(key) => {
          chooseContact(key);
          setPicking(null);
        }}
        scope={scope}
        method={faceMode}
        setPicking={setPicking}
        mark={mark}
      />
      {(!domain || domain.studies) && <Group name="Named surfaces" help="Save the selected boundary and reuse it for another condition or study. Triangle patches require the original mesh.">
        <p className="reading">Assign to {contactNames[activeContact].toLowerCase()}</p>
        <LibraryRows label="surface" rows={state.shelf.surfaces} busy={false}
          help="Save the current surface by name. Named solid faces follow remeshing."
          capture={name=>({name,target:structuredClone(boundary(p,activeContact)),domain:domainKey(p)})}
          store={surfaces=>state.saveShelf({...state.shelf,surfaces})}
          apply={entry=>{
            if(entry.domain!==domainKey(p)) throw Error("This surface belongs to another geometry.");
            const target=structuredClone(entry.target);
            if(typeof target==="object" && "meshId" in target && target.meshId!==mesh?.meshId)
              throw Error("Mesh changed. Select these triangles again.");
            if(typeof target==="object" && "body" in target){
              const match=target.bodyId && p.items.find(item=>item.selectionId===target.bodyId);
              if(match) target.body=match.name;
              if(!contactLayer(p,target))throw Error("The original solid is missing or ambiguous.");
            }
            if(domain && typeof target==="string"){
              if(!Object.hasOwn(domain.faces,target))throw Error("This surface is unavailable.");
              edit(d=>{
                if(activeContact==="sink") d.sink=target;
                else {
                  const other=Object.keys(domain.faces).find(face=>face!==target);
                  d.contacts=activeContact==="terminal" ? {terminal:target,ground:other}:{ground:target,terminal:other};
                }
              });
            } else mark(target);
          }}/>
      </Group>}
      </>
    )}
    {mode === "Physics" && !boundaries && !p.equations && (
      <>
        {p.turbofan && <>
          <Group name="Gas and coolant temperatures">
            <p className="reading">Hot gas heats the liner and blades (orange). Coolant in 28 blade passages and the fixed shaft remove heat (blue). The solver uses prescribed fluid temperatures.</p>
            {([["inlet","Air inlet"],["discharge","Compressor exit"],["combustor","Combustor gas"],
               ["turbine","Turbine inlet"],["exhaust","Turbine exit"],["coolant","Blade coolant"]] as const).map(([key,label])=>
              <NumberBox key={key} label={label} unit="K" fixedUnit min={1} max={3000} value={p.turbofan![key]}
                help={key==="inlet" || key==="discharge" ? "The three compressor rows use the mean air temperature across each of three equal temperature rises." :
                  "Prescribed bulk fluid temperature. The solver calculates the metal temperature from conduction and surface convection."}
                onChange={value=>edit(d=>{d.turbofan![key]=value})}/>)}
          </Group>
          <Group name="Film coefficients" help="Heat flux into the metal equals the film coefficient times the fluid-to-wall temperature difference.">
            {([["airFilm","Compressor"],["gasFilm","Hot gas"],["coolantFilm","Passages"]] as const).map(([key,label])=>
              <NumberBox key={key} label={label} unit="W/(m²·K)" min={0.1} max={1e5} value={p.turbofan![key]}
                onChange={value=>edit(d=>{d.turbofan![key]=value})}/>)}
          </Group>
        </>}
        {scattering && p.irradiance !== undefined && (
          <Group name="Optical heating">
            <NumberBox
              label="Irradiance"
              help="Set thermal conductivity k in Materials. Optical fields stay normalized to 1 V/m."
              unit="W/m²"
              min={0}
              max={1e16}
              value={p.irradiance}
              onChange={(v) => edit((d) => (d.irradiance = v))}
            />
            <NumberBox
              label="All outer walls"
              unit="K"
              min={0}
              value={p.temperature}
              onChange={(v) => edit((d) => (d.temperature = v))}
            />
          </Group>
        )}
        {scattering && p.opticalFeedback && <Group name="Optical feedback">
          <NumberBox label="dn/dT" unit="10⁻⁶/K" help="Index slope of every inclusion relative to the wall temperature. The background index stays fixed." min={-1e5} max={1e5} value={p.opticalFeedback.slope} onChange={v => edit(d => d.opticalFeedback!.slope = v)}/>
          {p.opticalFeedback.expansion !== undefined && <>
            <Check label="Move optical mesh" value={!!p.opticalFeedback.moving} help="Update the optical field on displaced interior vertices. Absorber boundaries stay fixed." onChange={v=>edit(d=>{d.opticalFeedback!.moving=v})}/>
            <NumberBox label="Expansion" unit="10⁻⁶/K" help="The physical domain is a solid clamped at −Z." min={-1e4} max={1e4} value={p.opticalFeedback.expansion} onChange={v => edit(d => d.opticalFeedback!.expansion = v)}/>
            <NumberBox label="Index / strain" help="Change of inclusion index per unit volumetric strain." min={-100} max={100} value={p.opticalFeedback.strain!} onChange={v => edit(d => d.opticalFeedback!.strain = v)}/>
            <NumberBox label="Young modulus" unit="GPa" min={1e-6} max={1e5} value={p.opticalFeedback.young!} onChange={v => edit(d => d.opticalFeedback!.young = v)}/>
            <NumberBox label="Poisson ratio" min={-0.99} max={0.499} value={p.opticalFeedback.poisson!} onChange={v => edit(d => d.opticalFeedback!.poisson = v)}/>
          </>}
        </Group>}
        {(scattering || wave) && (
          <Group name="Excitation">
            <NumberBox
              label="Vacuum wavelength"
              help="Wavelength in free space. A wider guide or shorter wavelength can allow additional wave patterns."
              unit="µm"
              min={0.001}
              value={p.wavelength}
              onChange={(v) => edit((d) => (d.wavelength = v))}
            />
            {scattering ? (
              <>
                {p.items.filter(item=>item.op==="layer").length>1 && <Check label="Forces by particle" value={!!p.particleForces} help="Maxwell stress per unit irradiance. Use isolated bodies with a full host layer and check mesh convergence." onChange={v=>edit(d=>{d.particleForces=v})}/>}
                {["Azimuth", "Elevation", "Polarization"].map((label, i) => (
                  <NumberBox
                    key={label}
                    label={label}
                    help={["Direction from +X toward +Y.", "Angle toward +Z.", "Rotation of the electric field about the wave vector."][i]}
                    unit="°"
                    min={-360}
                    max={360}
                    value={p.angles?.[i] ?? 0}
                    onChange={(v) =>
                      edit((d) => {
                        d.angles ??= [0, 0, 0];
                        d.angles[i] = v;
                      })
                    }
                  />
                ))}
                <NumberBox
                  label="Ellipticity"
                  help="0° is linear polarization. ±45° is circular."
                  unit="°"
                  min={-45}
                  max={45}
                  value={p.ellipticity ?? 0}
                  onChange={(v) => edit((d) => (d.ellipticity = v))}
                />
                <p>Incident field · 1 V/m</p>
                <Choice
                  label="PML per side"
                  value={String(p.shell ?? 2)}
                  choices={{ 2: "2 layers", 3: "3 layers", 4: "4 layers", 5: "5 layers", 6: "6 layers" }}
                  onChange={(v) => edit((d) => (d.shell = Number(v)))}
                />
                <Choice
                  label="Nédélec"
                  help="Local second order adds detail on scatterer edges and faces. The mesh allowance depends on available memory."
                  value={p.hp && draft.adaptiveTarget ? "hp" : String(p.order ?? 1)}
                  choices={{ 1: "First order", 2: "Local second order", ...(draft.adaptiveTarget ? {hp:"Adaptive h/p"} : {}) }}
                  onChange={(v) =>
                    edit((d) => {
                      d.hp = v === "hp";
                      d.order = d.hp ? 1 : Number(v);
                      if ((d.hp || d.order === 2) && d.linearSolver === "auxiliary") d.linearSolver = "auto";
                      if (d.waveSteps) d.waveSteps = d.order === 2 ? 4 : 6.5;
                    })
                  }
                />
              </>
            ) : (
              <>
                <Choice label="Ports" value={p.guidedMode ? "guided" : p.twoPort ? "both" : "tem"}
                  help="TEM uses electric and magnetic sidewalls. Guided modes use conducting sidewalls. Each end can contain lossless dielectrics with a constant cross-section along the port."
                  choices={{tem:"TEM", both:"TEM · two-port matrix", guided:"TE/TM · conducting walls"}}
                  onChange={choice => edit(d => {
                    d.twoPort = choice === "both";
                    if (choice !== "tem") d.pml = 0;
                    if (choice === "guided") d.guidedMode = 1;
                    else { delete d.guidedMode; delete d.portFaces; delete d.portPatches; delete d.portSweep; delete d.modeMix; }
                  })} />
                {p.guidedMode ? (
                  <>
                    <Check label="Choose port faces" value={!!p.portFaces}
                      onChange={v=>edit(d=>{delete d.portPatches; d.portFaces=v?["z_min","z_max"]:undefined; if(v) delete d.portSweep;})}/>
                    {p.portFaces && <>
                      <p className="reading">Choose a whole face or its intersection with a named solid. Use straight, lossless leads. The other walls and port rims are conducting.</p>
                      {ports.map((face,i)=><div key={face}><Choice label={i?"Output "+i:"Launch face"} value={face}
                        choices={{...planes,...(i>0 && ports.length>2?{remove:"Remove"}:{})}}
                        onChange={v=>edit(d=>{
                          const next=[...ports], j=ports.indexOf(v);
                          if(v==="remove") next.splice(i,1);
                          else {if(j>=0)next[j]=face; next[i]=v;}
                          d.portFaces=next;
                          if(d.portPatches&&!next.includes(face))delete d.portPatches[face];
                        })}/>
                         {!!p.items.length&&<label>Port aperture
                          <select aria-label={"Aperture on "+face} value={p.portPatches?.[face]??""}
                            onChange={e=>{const name=e.target.value;edit(d=>{
                             if(name)(d.portPatches??={})[face]=name;
                             else if(d.portPatches)delete d.portPatches[face];
                            })}}>
                            <option value="">Entire face</option>
                            {p.items.map((s,k)=>s.op==="layer"&&<option key={k} value={s.name}>{s.name}</option>)}
                          </select>
                         </label>}
                        </div>)}
                      {ports.length<6 && <button onClick={()=>edit(d=>{d.portFaces=[...ports,Object.keys(planes).find(k=>!ports.includes(k))!]})}>Add output port</button>}
                    </>}
                    <NumberBox label="Input mode" integer min={1} max={1200} value={p.guidedMode}
                      help="One watt total. Modes are sorted by decreasing propagation constant at the launch face. Use straight, uniform leads."
                      onChange={v => edit(d => { d.guidedMode = v; })} />
                    {!p.portFaces && <Check label="Track modes across wavelengths" value={!!p.portSweep} onChange={v=>edit(d=>{d.portSweep=v?{stop:p.wavelength*1.02,count:7}:undefined})}/>}
                    {p.portSweep&&<>
                      <NumberBox label="Stop wavelength" unit="µm" min={p.wavelength} value={p.portSweep.stop} onChange={v=>edit(d=>{d.portSweep!.stop=v})}/>
                      <NumberBox label="Samples" integer min={3} max={101} value={p.portSweep.count} help="Starts at the excitation wavelength. Material indices stay fixed. Each sample solves every propagating channel." onChange={v=>edit(d=>{d.portSweep!.count=v})}/>
                    </>}
                    <Check label="Mix a second mode" value={!!p.modeMix}
                      onChange={enabled => edit(d => { d.modeMix = enabled ? {mode:d.guidedMode === 1 ? 2 : 1, amplitude:1, phase:0} : undefined; })} />
                    {p.modeMix && <>
                      <NumberBox label="Second mode" integer min={1} max={1200} value={p.modeMix.mode} onChange={v => edit(d => { d.modeMix!.mode=v; })} />
                      <NumberBox label="Amplitude ratio" min={0} max={100} value={p.modeMix.amplitude} onChange={v => edit(d => { d.modeMix!.amplitude=v; })} />
                      <NumberBox label="Relative phase" unit="°" min={-360} max={360} value={p.modeMix.phase} onChange={v => edit(d => { d.modeMix!.phase=v; })} />
                    </>}
                  </>
                ) : p.twoPort ? (
                  <p>Matched ends · fields show the +Z launch. Both directions are solved.</p>
                ) : <>
                <Choice
                  label="Output"
                  help="Matched uses the input wave’s impedance. A perfectly matched layer (PML) absorbs outgoing waves beyond the +Z end. The number sets its thickness in mesh cells."
                  value={String(p.pml)}
                  choices={{ 0: "Matched", 4: "PML · 4", 8: "PML · 8", 12: "PML · 12", 16: "PML · 16" }}
                  onChange={(s) => edit((d) => {
                    d.pml = Number(s);
                    if (d.pml) delete d.twoPort;
                  })}
                />
                <p
                  tabIndex={0}
                  data-help="Both TEM fields point across the guide. The ±Y walls are perfect electric conductors and the ±X walls are perfect magnetic conductors."
                >
                  The wave travels along +Z. The electric field points along Y (1 V/m).
                </p>
                </>}
                {powerNotice}
              </>
            )}
          </Group>
        )}

        {!domain?.studies && p.physics === "joule" && !p.transient && p.feedback === undefined && (
          <Group name="Electrical excitation">
            <Check label="AC heating" value={!!p.ac} onChange={enabled => edit(d => {
              if (enabled) d.ac = {frequency: 1e6, lossTangent: 0};
              else delete d.ac;
            })}/>
            {p.ac && <>
              <NumberBox label="Frequency" unit="Hz" min={1e-12} value={p.ac.frequency} onChange={v => edit(d => d.ac!.frequency = v)}/>
              <NumberBox label="Loss tangent" min={0} value={p.ac.lossTangent} onChange={v => edit(d => d.ac!.lossTangent = v)}/>
              <p className="reading">Use peak voltage on opposite planes. Set relative permittivity in Materials. The loss tangent applies to all regions. This steady model neglects magnetic induction and wave propagation.</p>
            </>}
          </Group>
        )}
        {!p.transient && ["heat","joule"].includes(p.physics) && (p.structural || p.topology) && (
          <Group name="Mechanical settings" help="Elastic stiffness is uniform. Expansion can differ inside drawn regions. The sink temperature is stress-free. One face is fixed. Small strains only. Larger models use matrix-free elasticity.">
            {p.topology && <Check label="Thermal expansion" value={!!p.structural} onChange={enabled => edit(d => {
              expansion(d,enabled);
            })}/>}
            {p.structural && <>
              {!domain?.studies && <Choice label="Fixed face" value={p.structural.clamp} choices={domain ? {[p.structural.clamp]:domain.faces[p.structural.clamp] ?? p.structural.clamp} : planes} onChange={v => edit(d => d.structural!.clamp = v)}/>}
              <NumberBox label="Young’s modulus" unit="GPa" value={p.structural.young} onChange={v => edit(d => d.structural!.young = v)}/>
              <NumberBox label="Poisson ratio" value={p.structural.poisson} onChange={v => edit(d => d.structural!.poisson = v)}/>
              <NumberBox label="Expansion" unit="µm/(m·K)" value={p.structural.expansion} onChange={v => edit(d => d.structural!.expansion = v)}/>
              {p.items.length > 0 && <>
                <Check label="Separate region expansion" value={p.structural.regionExpansion !== undefined}
                  onChange={enabled=>edit(d=>{
                    if (enabled) d.structural!.regionExpansion=d.structural!.expansion;
                    else delete d.structural!.regionExpansion;
                  })}/>
                {p.structural.regionExpansion !== undefined && <NumberBox label="Region expansion" unit="µm/(m·K)"
                  value={p.structural.regionExpansion} onChange={v=>edit(d=>d.structural!.regionExpansion=v)}/>}
              </>}
              {!domain && <Check label="Face pressure" value={p.structural.pressure !== undefined} onChange={enabled => edit(d => {
                const solid = d.structural!;
                if (enabled) {
                  solid.pressure = 1;
                  solid.loadedFace = solid.clamp[0] + (solid.clamp.endsWith("min") ? "_max" : "_min");
                } else {
                  delete solid.pressure;
                  delete solid.loadedFace;
                }
              })}/>}
              {p.structural.pressure !== undefined && <>
                <Choice label="Loaded face" value={p.structural.loadedFace!} choices={{x_min:"−X",x_max:"+X",y_min:"−Y",y_max:"+Y",z_min:"−Z",z_max:"+Z"}} onChange={v => edit(d => d.structural!.loadedFace = v)}/>
                <NumberBox label="Pressure" unit="MPa" min={-1e6} max={1e6} help="Positive pressure acts inward. Negative pressure pulls outward." value={p.structural.pressure} onChange={v => edit(d => d.structural!.pressure = v)}/>
              </>}
            </>}
          </Group>
        )}
        {!p.turbofan && contacts(p).includes("sink") && (
          <Group name="Heat generation" help="Set the heat released per unit volume in each region.">
            {mesh && !p.items.length && !!p.bg.q && <div className="metric">Total internal heating<b>{formatQuantity((mesh.heatedVolume ?? mesh.volumes.reduce((a,b)=>a+b,0)) * p.bg.q * 1e-18,"W",5)}</b></div>}
            {[-1, ...p.items.flatMap((s, i) => (s.op === "layer" ? [i] : []))].map((i) => (
              <NumberBox
                key={i}
                label={p.items[i]?.name ?? coolingModel(p.hardware)?.source ?? domain?.title ?? "Background"}
                value={(p.items[i]?.mat ?? p.bg).q}
                unit="W/m³"
                onChange={(v) => edit((d) => ((d.items[i]?.mat ?? d.bg).q = v))}
              />
            ))}
          </Group>
        )}

      </>
    )}
  </>;
}
