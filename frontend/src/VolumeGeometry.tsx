import { embeddedName, detachObject } from "./fittedObject";
import { Eye, EyeOff, CircleMinus, CirclePlus, Plane, Bike, Replace } from "lucide-react";
import studyLimits from "../../optifem_studio/limits.json";
import { machineModel, analysisDefaults, type AnalysisKind } from "./physicsRegistry";
import referenceDimensions from "../../optifem_studio/hardware.json";
import { exampleData } from "./exampleData";
import { InspectorCard } from "./InspectorCard";
import { LiveDesign } from "./LiveDesign";
import { bindDimension } from "./geometry";
import { ProfileEditor } from "./ProfileEditor";
import {
  Grid2X2, Plus, ChevronDown, Box, Trash2, ArrowUp, ArrowDown, Copy, CircleDot, Cylinder,
  Triangle,
} from "lucide-react";
import { NumberBox, Choice, Group } from "./controls";
import { hardware, type Hardware } from "./hardware";
import { selectPhysics, type BodyInstance, type Volume, type Vec, Body, cornerProfile, extendEnd, fittedDomain } from "./solid";
import type { useVolumeWorkspace } from "./volume";

type Props = ReturnType<typeof useVolumeWorkspace>["VolumeGeometry"];

export function VolumeGeometry({ state }: { state: Props }) {
  const {
    mode, showParameters, adding, addMenu, kinds, create, draft, regions, selected, designListener, solving, sensitivity, check,
    multi, p, axes, edit, second, current, fail, openArray, duplicate, remove, round, cornerSize,
    setCornerSize, extension, setExtension, snap
  } = state;
  const domain = fittedDomain(draft);
  const referenceSize = p.hardware && referenceDimensions[p.hardware].size.map(x => x * (domain?.referenceScale ?? 1));
  const maxStretch = referenceSize && machineModel(p.analysis)
    ? Math.min(4, studyLimits.maxLengthUm / Math.max(...referenceSize)) : 4;
  const object = embeddedName(draft);
  const excluded = draft.excludedObject;
  const name = object ?? (excluded && (excluded.windTunnel ? "Motorcycle" : "Aircraft"));
  const count = draft.items.length + Number(!!domain && !object);
  const invisible = state.hidden?.includes(-1);
  const canRestore = excluded && !domain && !count && draft.physics===excluded.physics &&
    draft.size.every((v,i)=>v===excluded.size[i]) && !draft.equations && !draft.analysis &&
    !draft.wallLayers && !draft.featureSizing && !draft.contacts;
  const instances:BodyInstance[] = draft.bodyInstances ?? excluded?.bodyInstances ?? [{scale:1,angle:0,offset:[0,0,0]}];
  const ObjectIcon = name==="Motorcycle" ? Bike : Plane;
  return <>
    {mode === "Geometry" && (
      <>
        <InspectorCard title={name ? "Objects" : "Solids"} status={object ? (instances.length===1 ? "1 fitted body" : instances.length+" fitted bodies") : count===1 ? "1 body" : count+" bodies"} className="geometry-card">
        <div className="title3">
          <div onPointerDown={(e) => e.stopPropagation()}>
            <button
              className="parameter-link"
              data-help="Define named lengths and use expressions to drive dimensions."
              onClick={() => showParameters(true)}
            >
              Parameters
            </button>
            {!object && <button disabled={!!domain} title={domain && "The fitted mesh fixes the geometry."} className="add3" aria-expanded={adding} onClick={() => addMenu(!adding)}>
              <Plus />
              Add
              <ChevronDown />
            </button>}
            {!object && adding && (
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
        {!name && !count && !draft.wallObjects && !draft.equations && !draft.analysis && !draft.contacts && !draft.topology && !draft.bindings && !draft.complianceLoad && !draft.deposition &&
          <Choice label="Fitted solid" value="" placeholder="Choose geometry…"
            help="Start a mechanical model from a fitted mesh. This sets the domain, support, material defaults and compatible loads. Edit them in Physics and Materials, or undo to restore the previous domain."
            choices={Object.fromEntries(Object.entries(referenceDimensions)
              .filter(([,spec])=>spec.physics==="solid" && spec.faces.length===2)
              .map(([id])=>[id,hardware[id as Hardware].title]))}
            onChange={id=>edit(d=>{
              const spec=referenceDimensions[id as Hardware];
              d.hardware=id as Hardware;
              // Fitted meshes retain their authoring units. Use the gallery's
              // matching dimensions, stiffness and drive settings as a set.
              const nominal = "referenceScale" in spec
                ? exampleData.find(entry => entry.kind === "volume" && (entry.model as Volume).hardware === id)?.model as Volume | undefined
                : undefined;
              d.size=[...(nominal?.size ?? spec.size)] as Vec;
              d.grid=[10,10,10];
              selectPhysics(d,"solid");
              delete d.featureSizing;
              delete d.wallLayers;
              delete d.fluid;
              d.solid={young:205,poisson:.3,contrast:1,clamp:"y_min",face:"z_min",traction:0,stop:null,gap:.3,penalty:50,steps:2};
              if (nominal?.solid && nominal.analysis) {
                d.solid = structuredClone(nominal.solid);
                d.analysis = structuredClone(nominal.analysis);
              } else if("assembly" in spec)d.analysis=analysisDefaults(spec.assembly as AnalysisKind);
              else if("bladeRoot" in spec)d.analysis=analysisDefaults("axialStage");
              else if("shaft" in spec)d.analysis=analysisDefaults("rotation");
              else d.solid.traction=1;
            },-1)}/>}
        {regions}
        {name && <div className="fitted-object" onPointerDown={event=>event.stopPropagation()}>
          <div className="object-line">
            <ObjectIcon size={16}/><strong>{name}{instances.length>1 ? " × "+instances.length : ""}</strong>
            {excluded ? <small>Excluded</small> :
              <button aria-label={(invisible?"Show ":"Hide ")+name} aria-pressed={invisible}
                data-help="Visibility in Geometry only. The body stays in the simulation."
                onClick={()=>state.hide(invisible ? state.hidden.filter(i=>i!==-1) : [...state.hidden,-1])}>
                {invisible ? <EyeOff/> : <Eye/>}
              </button>}
          </div>
          <div className="object-actions">
            {object && <button aria-expanded={adding} onClick={()=>addMenu(!adding)}><Replace/>Replace</button>}
            {excluded ? <button disabled={!canRestore} onClick={()=>edit(d=>{
              d.hardware=excluded.hardware;
              d.windTunnel=excluded.windTunnel;
              d.grid=excluded.grid;
              d.bodyInstances=excluded.bodyInstances;
              d.fittedRegions=excluded.fittedRegions;
              d.analysis=excluded.analysis;
              d.savedDrive=excluded.savedDrive;
              d.airframeHeating=excluded.airframeHeating;
              d.solid=excluded.solid;
              delete d.bisections;
              delete d.excludedObject;
              delete d.wallObjects;
            },-1)}><CirclePlus/>Include</button> :
              <button data-help="Rebuild without this body. Include restores its fitted mesh."
                onClick={()=>{addMenu(false);edit(d=>detachObject(d,true),-1)}}><CircleMinus/>Exclude</button>}
            <button data-help="Remove this object and its fitted mesh. Undo restores it."
              onClick={()=>{addMenu(false);edit(d=>{
                if (excluded) delete d.excludedObject;
                else detachObject(d);
              },-1)}}><Trash2/>{instances.length>1 ? "Remove all" : "Remove"}</button>
          </div>
          {excluded && !canRestore && <small>To include this body, restore the original empty domain and physics.</small>}
          {object && adding && <div className="replacement-options">
            <small>Replace with an editable solid</small>
            {Object.entries(kinds).map(([id,label],i)=>{
              const Icon=[Box,Cylinder,CircleDot,Triangle][i];
              return <button key={id} onClick={()=>create(id as Body["kind"],true)}><Icon/>{label}</button>;
            })}
            <button onClick={()=>{addMenu(false);state.showAssembly(true)}}>Import STEP boxes…</button>
          </div>}
        </div>}
        {object && (p.physics==="scattering" || p.physics==="fluid") && <details className="advanced-settings fitted-transforms">
          <summary>Transform and duplicate</summary>
          <small>Edits rebuild the air mesh with Gmsh. Copies share material and physics.</small>
          {instances.map((instance,i)=>{
            const update=(apply:(item:BodyInstance)=>void)=>edit(d=>{
              const list=d.bodyInstances ??= structuredClone(instances);
              apply(list[i]);
            },-1);
            return <div key={i} className="fitted-transform">
              {instances.length>1 && <div className="object-line">
                <strong>{object} {i+1}</strong>
                <button aria-label={"Delete "+object+" "+(i+1)} onClick={()=>edit(d=>d.bodyInstances!.splice(i,1),-1)}><Trash2 size={14}/></button>
              </div>}
              <fieldset className="geometry-vector">
                <legend>Offset</legend>
                {axes.map((a,j)=><NumberBox key={a} label={"Offset "+a} shortLabel={a.toUpperCase()} unit="µm"
                  value={instance.offset[j]} min={-p.size[j]/2} max={p.size[j]/2}
                  onChange={v=>update(item=>{item.offset[j]=v})}/>)}
              </fieldset>
              <NumberBox label="Rotation about Z" unit="°" min={-360} max={360} value={instance.angle}
                onChange={v=>update(item=>{item.angle=v})}/>
              <NumberBox label="Scale" unit="%" min={10} max={300} value={instance.scale*100}
                onChange={v=>update(item=>{item.scale=v/100})}/>
              {instances.length<4 && <button className="duplicate-instance" onClick={()=>edit(d=>{
                const list=d.bodyInstances ??= structuredClone(instances);
                const copy=structuredClone(list[i]);
                if(!draft.bodyInstances){
                  list[i].scale=copy.scale=.45;
                  list[i].offset[1]=-.24*p.size[1];
                  copy.offset[1]=.24*p.size[1];
                } else {
                  const axis=instances.length>1 ? 2 : 1;
                  copy.offset[axis]=instance.offset[axis] ? -instance.offset[axis] : .27*p.size[axis];
                }
                list.push(copy);
              },-1)}><Copy size={14}/>{draft.bodyInstances ? "Duplicate" : "Duplicate as a pair at 45%"}</button>}
            </div>;
          })}
          {draft.bodyInstances && <button onClick={()=>edit(d=>{delete d.bodyInstances},-1)}>Reset to original object</button>}
        </details>}
        {p.wallObjects && p.physics==="fluid" && <small>Solids form no-slip walls in the air domain.</small>}
        </InspectorCard>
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
        {multi < 0 && <Group name={current ? kinds[current.kind] : "Domain dimensions"}>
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
                        if (typeof contact==="object" && "body" in contact && contact.body===current.name && contact.bodyId===current.selectionId) contact.body=name;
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
          <fieldset disabled={!!domain && !p.hardware} className={round ? "geometry-round" : "geometry-vector"}>
            <legend>Size</legend>
            {axes.map((a, i) => {
              if ((current?.revolved && i===1) || round && (i === 1 || (i === 2 && current.kind === "sphere"))) return null;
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
                  shortLabel={round || current?.revolved ? undefined : a.toUpperCase()}
                  label={(round || current?.revolved) && i === 0 ? "Diameter" : i === 2 ? "Depth" : "Size " + a}
                  unit="µm"
                  value={(current ?? p).size[i]}
                  binding={{
                    parameters: p.parameters ?? "",
                    set: source => edit(d => bindDimension(d, selected, "size", i, source)),
                  }}
                  max={referenceSize ? Math.min(studyLimits.maxLengthUm, referenceSize[i] * maxStretch) : studyLimits.maxLengthUm}
                  min={referenceSize ? referenceSize[i] / 4 : 0.001}
                  onChange={(v) =>
                    edit((d) => {
                      const size = (d.items[selected] ?? d).size;
                      if(d.hardware && machineModel(d.analysis)){
                        const scale=v/size[i];
                        for(let j=0;j<3;j++)size[j]*=scale;
                        return;
                      }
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
          {current && <details className="advanced-settings" key={selected}>
            <summary>Transform and combine <small>{current.op!=="layer" ? current.op : ""}</small></summary>
              {selected > 0 && (
                <Choice
                  label="Combine"
                  value={current.op}
                  choices={{ layer: "Layer", union: "Union", subtract: "Subtract", intersect: "Intersect" }}
                  onChange={(s) => edit((d) => (d.items[selected].op = s as Body["op"]))}
                />
              )}
          {current?.kind === "box" && <details>
            <summary>Shape vertical edges</summary>
            <NumberBox label="Corner size" unit="µm" min={0.000001}
              value={cornerSize ?? Math.min(current.size[0],current.size[1])/10} onChange={setCornerSize}/>
            <div className="segments3">{["Chamfer","Round"].map((label,index) => <button key={label}
              data-help="Convert all four vertical corners to an editable extrusion. Rounded corners use five planar segments per arc."
              onClick={() => {
                try {
                  const profile = cornerProfile(current.size,cornerSize ?? Math.min(current.size[0],current.size[1])/10,index===1);
                  edit(d => {d.items[selected].edgeFeature={radius:cornerSize ?? Math.min(current.size[0],current.size[1])/10,rounded:index===1}; d.items[selected].points=profile; d.items[selected].kind="extrusion"});
                  setCornerSize(undefined);
                } catch (error) { fail((error as Error).message); }
              }}>{label}</button>)}</div>
          </details>}
          {current?.edgeFeature && <Group name="Vertical edges">
            <div role="group" aria-label="Box corners" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:4}}>
              {[1,0,2,3].map(i=>{
                const mask=current.edgeFeature?.mask??15;
                return <button key={i} aria-pressed={!!(mask&(1<<i))} disabled={mask===(1<<i)} data-help="Toggle this upright edge in the local XY plane." onClick={()=>edit(d=>{d.items[selected].edgeFeature!.mask=mask^(1<<i)})}>{["+X +Y","−X +Y","−X −Y","+X −Y"][i]}</button>
              })}
            </div>
            <Choice label="Finish" choices={{round:"Fillet",cut:"Chamfer",none:"Sharp"}} value={current.edgeFeature.rounded?"round":"cut"} onChange={choice=>edit(d=>{
              const body=d.items[selected];
              if(choice==="none"){delete body.edgeFeature;body.kind="box";body.points=[]}
              else body.edgeFeature!.rounded=choice==="round"
            })}/>
            <NumberBox label={current.edgeFeature.rounded?"Radius":"Setback"} unit="µm" min={1e-6} max={Math.min(...current.size.slice(0,2))*.499999}
              value={current.edgeFeature.radius} onChange={radius=>edit(d=>{d.items[selected].edgeFeature!.radius=radius})}/>
          </Group>}
          {current && !current.revolved && (current.kind === "box" || current.kind === "extrusion") && (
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
          </details>}
          {current?.kind==="extrusion" && !current.edgeFeature && <>
            {!current.bindings?.[1] && <Choice label="Profile operation" choices={{extrude:"Extrude",revolve:"Revolve"}} value={current.revolved?"revolve":"extrude"}
              help="Revolve a radius–height sketch 360° around local Z. The left edge is the axis."
              onChange={op=>edit(d=>{
                const part=d.items[selected];
                if(op==="revolve"){
                  if(!part.revolved) Object.assign(part,{originalY:part.size[1],originalAngle:part.angle??0});
                  part.revolved=true;
                }else{
                  part.size[1]=part.originalY??part.size[1];part.angle=part.originalAngle??0;
                  delete part.revolved;delete part.originalY;delete part.originalAngle;
                }
              })}/>}
            <ProfileEditor key={selected} points={current.points} size={current.revolved?[current.size[0]/2,current.size[2],current.size[2]]:current.size} snap={snap}
            lengths={current.edgeLengths} dimension={(i,v)=>edit(d=>{
              const part=d.items[selected];
              part.edgeLengths??=part.points.map(()=>null);
              part.edgeLengths[i]=v;
              if(!part.edgeLengths.some(Boolean))delete part.edgeLengths;
            })}
            radial={!!current.revolved} orthogonal={!!current.lockAxes} lock={enabled=>edit(d=>{d.items[selected].lockAxes=enabled})}
            fail={fail} commit={points=>edit(d=>d.items[selected].points=points)}/></>}
        </Group>}
        {sensitivity && <LiveDesign stop={()=>check(false)} model={draft} selected={selected} listener={designListener} busy={solving}/>}
      </>
    )}
  </>;
}
