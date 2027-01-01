import { MotionPanel } from "./MotionPanel";
import { SegmentedControl } from "./StudioControls";
import { machineModel, gasOptions } from "./physicsRegistry";
import { useState } from "react";
import { ResultSlot } from "./ResultsPanel";
import { PlaneOffset, ThresholdSlider } from "../vendor/scientific-studio/components";
import { Evaluate } from "./EvaluationPanels";
import { Distribution, Spectrum, Polarization } from "./Measurements";
import { Timeline } from "./transient";
import { Trace } from "./insights";
import { formatIntegral, formatQuantity } from "./quantities";
import { ConvergenceHistory } from "./ConvergenceHistory";
import { MeasurementPanel } from "./ResultTools";
import { ProbeInput, Integrals, Profile } from "./panels3";
import { Pause, Play, Square } from "lucide-react";
import { Check, Group, ProbeActions } from "./controls";
import { download, numeric } from "./model";

import { interpolate } from "./surfaces";
import type { useVolumeWorkspace } from "./volume";

type Props = ReturnType<typeof useVolumeWorkspace>["VolumeAnalysis"];

export function VolumeAnalysis({ state }: { state: Props }) {
  const {
    viewing, run, timeline, light, p, field, lastFrame, frame, seek, view, seedPlane, fieldIndex,
    pick, range, logarithm, result, meshView, motion, amplification, trueScale,
    actual, imaginary, playingPhase, playPhase, phase, cutNormal, boxed, axes, axis, orient, configure,
    options, sample, move, level, threshold, levelMin, levelMax, above, drawer, openDrawer, probes, trace,
    placingProbe, setPlacingProbe, selectArea, outline, traceSegment, inspect,
    setProbes, reference, companion, triangle, sliceTotal, areaSelection, region, changeSavedRegion
  } = state;
  const [bookmarks,save]=useState<{run:number;name:string;points:typeof probes}[]>([]);
  const [name,rename]=useState("");
  const saved=bookmarks.filter(item=>item.run===run?.id);
  const selectAxis = (i:number) => {
    if(view==="Slice" && options.cross){
      const sections=axes.map((_,k)=>k===axis?sample/1000:options.sections?.[k]??.5);
      move(sections[i]);
      configure({...options,sections,normal:undefined});
    }else configure({ ...options, normal: undefined });
    orient(i);
  };
  const rotor=run?.data.rotor;
  const assembly=machineModel(run?.project.analysis);
  const gas=gasOptions(run?.project.analysis);
  const statorOnly=!!rotor?.stator && state.stageRows==="stator";
  const exitSpeed=gas?.exitSpeed??145;
  const deformation = view === "Deformation" && !!motion;
  const scale=amplification>1 && !trueScale ? numeric(amplification,3)+"×" : "True";
  const shape=timeline?"Recorded":state.modalPlayback?"Mode shape":"Static";
  return <>
    {deformation && <ResultSlot name="playback">
      {!statorOnly && <section className="shape-controls">
        <div className="motion-heading"><strong>Deformation</strong><span>{shape}</span></div>
        {amplification>1 && <div className="shape-scale">Scale
          <div role="group" aria-label="Deformation scale">
            <button type="button" aria-label="True scale" aria-pressed={trueScale} onClick={()=>actual(true)}>True</button>
            <button type="button" aria-pressed={!trueScale} onClick={()=>actual(false)}>{numeric(amplification,3)}×</button>
          </div>
        </div>}
      </section>}
      {assembly && <>
        {assembly.kind==="mirrorDrive" && run?.data.scanTilt!==undefined &&
          <small>Beam deflection · {numeric(run.data.scanTilt*360/Math.PI,4)}°</small>}
        <Check label={assembly.kind==="windDrive"?"Wind paths":assembly.kind==="pmDrive"?"Flux guides":"Laser beam"}
          value={state.airflow} onChange={state.setAirflow}
          help={assembly.kind==="windDrive"?"Illustrative inlet and wake · Blade colors show the solved field.":
          assembly.kind==="pmDrive"?"Illustrative flux paths · The stator stays fixed.":
          "Beam follows the displayed tilt. Measured angles use true scale."}/>
      </>}
      {rotor && <div style={{display:"grid",gap:6,fontVariantNumeric:"tabular-nums"}}>
        {rotor.stator && <SegmentedControl className="direct-options" label="Visible components"
          value={state.stageRows} options={[{key:"both",text:"Stage"},{key:"stator",text:"Stator"},{key:"rotor",text:"Rotor"}]}
          onChange={state.setStageRows}/>}
        {gas && <>
        <Check label="Turbine room" value={state.turbineRoom} onChange={state.setTurbineRoom}
          help="Show a cutaway test cell with extended flow paths. The room and ducts are illustrative."/>
        {state.turbineRoom && <small>Illustrative test cell · Flow through moving blades is unresolved.</small>}
        <Check label="Airflow" value={state.airflow} onChange={state.setAirflow}
          help="Orange traces follow the incoming gas. Cyan shows the assumed exhaust velocity. The flow inside the rotating blades is unresolved."/>
        {state.airflow && gas && <small>
          <span style={{color:light?"#b74e00":"#ffae57"}}>●</span> Inlet {numeric(exitSpeed+gas.axialDrop,4)} m/s ·{" "}
          <span style={{color:light?"#00778c":"#50e6f4"}}>●</span> Exit {numeric(exitSpeed,4)} m/s
          <br/>{rotor.stator ? "3D stator flow · Modelled exhaust" : "Illustrative flow paths"}
          {rotor.stator && <><br/>Rotor inlet swirl · {numeric(rotor.swirl!,4)} m/s</>}
        </small>}
        {rotor.stator && statorOnly && <small>{rotor.stator.cells.toLocaleString()} tetrahedra per passage · {numeric(rotor.stator.flux,4)} m³/s total</small>}
        </>}
      </div>}
    </ResultSlot>}
    {deformation && !timeline && (rotor || state.modalPlayback) &&
      <ResultSlot name="motion"><MotionPanel state={state} scale={scale} shape={shape}/></ResultSlot>}
    {viewing && run?.data.timeline && (timeline ?
      <Timeline playbackControls={deformation ? (playing,toggle)=><ResultSlot name="motion">
        <div className="motion-heading"><strong>Recorded displacement</strong><span>{scale}</span></div>
        <div className="deformation-controls"><button type="button" onClick={toggle}>
          {playing?<Pause/>:<Play/>}{playing?"Pause deformation":"Play deformation"}
        </button></div>
      </ResultSlot> : undefined} allowExport={false} key={run.id+"-"+fieldIndex} volume light={light} title={p.name+" · "+field?.name+" ("+field?.unit+")"} duration={timeline.duration} last={lastFrame} index={frame} seek={seek}/> :
      <small className="time-final">Final state · {formatQuantity(run.data.timeline.duration,"ns",5)}
        <button onClick={()=>{pick(0);range(false);logarithm(false);if(view==="Streamlines")state.show("Slice");}}>
          Show {run.data.fields[0].name} playback
        </button>
      </small>)}
    <ResultSlot name="plane"><div className="v-controls" data-mesh={view === "Mesh" || undefined} hidden={(deformation && !imaginary) || view === "Solids" || ((view === "Surface" || view==="Streamlines") && !seedPlane && !imaginary)}>
      {imaginary && <button aria-pressed={playingPhase} aria-label={playingPhase?"Pause phase":"Play phase"}
        data-help="Rotate the complex field through one cycle at a fixed color scale. Raw exports retain both solved components."
        onClick={()=>playPhase(!playingPhase)}>{playingPhase?<Square/>:<Play/>} {phase}°</button>}
      {(view==="Volume" && cutNormal || !boxed && ["Slice", "Clip"].includes(view) || ((view==="Streamlines" || view==="Surface") && seedPlane) || (view === "Mesh" && meshView === "Section")) && (
        <div className={view === "Mesh" ? "studio-mesh-section" : "plane-controls"}>
          {view!=="Volume" && axes.map((a, i) => (
            <button
              aria-pressed={!cutNormal && axis === i}
              key={a}
              onClick={() => {
                selectAxis(i);
              }}
            >
              {a.toUpperCase()}
            </button>
          ))}
          <PlaneOffset position={sample/1000} move={move} minimum={view==="Clip"||view==="Mesh"?1:0}
            span={cutNormal?cutNormal.reduce((sum,n,i)=>sum+Math.abs(n)*p.size[i],0):p.size[axis]} unit="µm"/>
        </div>
      )}
      {["Isosurface", "Volume"].includes(view) && field && (
        <>
          <span>Level</span>
          <ThresholdSlider value={level} change={threshold}/>
          <span data-nested={view==="Isosurface" && options.nestedLevels || undefined}>
            {view==="Isosurface" && options.nestedLevels ? [-1,0,1].map(offset=>formatQuantity(levelMin+(level+offset*Math.min(level,1-level,0.2))*(levelMax-levelMin),field.unit,5)).join(" · ") : formatQuantity(levelMin + level * (levelMax - levelMin),field.unit,5)}
          </span>
          {above && <output data-help="Volume at or above the isosurface, using linear interpolation inside each displayed tetrahedron.">
            {formatQuantity(above.volume,"µm³",4)} · {numeric(above.percent,4)}%
          </output>}
        </>
      )}
    </div></ResultSlot>
    {viewing && field && result && run && <ResultSlot name="measureTools">
      <section className="probe-shelf" aria-label="Saved probes">
        {view!=="Streamlines" && view!=="Deformation" && <button type="button" aria-pressed={placingProbe}
          onClick={()=>{setPlacingProbe(!placingProbe);selectArea(false);outline(null);traceSegment([])}}>
          {placingProbe?"Cancel placement":"Place point or draw profile"}
        </button>}
        {!!probes.length && <div>
          <input aria-label="Probe set name" placeholder={"Probe set "+(saved.length+1)} value={name}
            maxLength={60} onChange={event=>rename(event.target.value)}/>
          <button type="button" onClick={()=>{
            save([...bookmarks,{run:run.id,name:name.trim()||"Probe set "+(saved.length+1),points:probes}]);
            rename("");
          }}>Save {probes.length} {probes.length===1?"point":"points"}</button>
        </div>}
        {saved.map((item,i)=>{
          const visible=item.points===probes;
          return <div key={i}>
            <button type="button" aria-pressed={visible} title={(visible?"Hide ":"Show ")+item.name}
              onClick={()=>{
                setPlacingProbe(false);selectArea(false);outline(null);traceSegment([]);
                setProbes(visible?[]:item.points);
                openDrawer(visible?"":item.points.length>1?"Profile":"Probes");
              }}>{item.name} · {item.points.length}</button>
            <button type="button" aria-label={"Remove "+item.name} onClick={()=>save(bookmarks.filter(entry=>entry!==item))}>×</button>
          </div>;
        })}
      </section>
    </ResultSlot>}
    {viewing && field && result && run && <MeasurementPanel active={drawer} select={openDrawer}
      panels={{
        Convergence:run.data.refinement && <ConvergenceHistory study={run.data.refinement}/>,
        Evaluate:<Evaluate key={run.id+"-"+fieldIndex} model={run.project} data={state.inspectorData!} index={fieldIndex}/>,
        Distribution:<Distribution key={field.name} data={run.data} field={field}/>,
        Polarization:run.data.ports && <Polarization data={run.data} probe={probes.at(-1)}/>,
        Spectrum:trace && trace.length>=4 && timeline && <Spectrum samples={trace} index={0} duration={timeline.duration} unit={field.unit}/>,
        "Time history":trace && timeline && <section>
          <div className="spread">
            <span>{probes.length?"Probe "+probes.length:"Domain center"} · {formatQuantity(trace[frame][0],field.unit,6)}</span>
            <button onClick={()=>download([`time_ns,${field.name.toLowerCase()}_${field.unit}`,...trace.map(([t],i)=>[i*timeline.duration/lastFrame,t].join(","))].join("\n"),`${field.name.toLowerCase()}-history.csv`)}>Export trace</button>
          </div>
          <Trace samples={trace} index={0} frame={frame} duration={timeline.duration} unit={field.unit} seek={seek}/>
        </section>,
        Probes:<section className="measure3">
              {field && <ProbeActions active={placingProbe}
                help="Click to place a point or drag a line for a profile. Escape cancels."
                toggle={view === "Streamlines" || view === "Deformation" ? undefined : () => {
                  setPlacingProbe(!placingProbe);
                  selectArea(false);
                  outline(null);
                  traceSegment([]);
                }}
              />}
                  {field && <ProbeInput key={"probe-"+run.id} size={p.size} add={inspect} />}
                  {field &&
                    probes.map((probe, i) => (
                      <div className="v-probe" key={i}>
                        <div className="spread">
                          <span className="probe-id">{i + 1}</span>
                          <code>{probe.map((v) => numeric(v, 4)).join(", ")} µm</code>
                          <button
                            aria-label={"Remove probe " + (i + 1)}
                            onClick={() => setProbes(probes.filter((_, k) => k !== i))}
                          >
                            ×
                          </button>
                        </div>
                        <strong>
                          {formatQuantity(interpolate(result, field.values, probe, field.corner),field.unit,6)}
                          {reference && companion && (
                            <small>
                              {" "}
                              · Ref{" "}
                              {formatQuantity(interpolate(reference.data, companion.values, probe, companion.corner),companion.unit,6)}
                            </small>
                          )}
                        </strong>
                      </div>
                    ))}
                  {probes.length === 2 && <div className="metric">Distance
                    <b>{formatQuantity(Math.hypot(...probes[0].map((x,i) => x-probes[1][i])),"µm",5)}</b></div>}
        </section>,
        Profile:probes.length>1 && <Profile points={probes} r={result} field={field} reference={reference?.data} companion={companion}/>,
        Integrals:<section className="measure3">
                  {triangle && field && <Group name={"Probes "+(probes.length-2)+" → "+(probes.length-1)+" → "+probes.length}
                    help="Integrate over the triangle formed by the last three probes. The right-hand rule sets the positive flux direction.">
                    <div className="metric">Area <b>{formatQuantity(triangle.area,"µm²",5)}</b></div>
                    <div className="metric">Mean <b>{formatQuantity(triangle.integral/triangle.area,field.unit,5)}</b></div>
                    <div className="metric">Integral <b>{formatIntegral(triangle.integral,field.unit,2)}</b></div>
                    {triangle.flux!==undefined && <div className="metric">Signed flux <b>{formatIntegral(triangle.flux,field.unit,2)}</b></div>}
                  </Group>}
                  {sliceTotal && field && <Group name="Full slice" help="The mean uses the displayed triangle samples. Signed flux uses cell vectors dotted with the positive plane normal.">
                    <div className="metric">Area <b>{formatQuantity(sliceTotal.area,"µm²",5)}</b></div>
                    <div className="metric">Mean <b>{sliceTotal.area ? formatQuantity(sliceTotal.integral / sliceTotal.area, field.unit, 5) : "—"}</b></div>
                    <div className="metric">Integral <b>{formatIntegral(sliceTotal.integral, field.unit, 2)}</b></div>
                    {sliceTotal.flux !== undefined && <div className="metric">Signed flux
                      <b>{formatIntegral(sliceTotal.flux, field.unit, 2)}</b>
                    </div>}
                  </Group>}
                  {areaSelection && field && <Group name="Slice region" help="Area and integral over the selected rectangle clipped to the displayed slice.">
                    <div className="metric">Area <b>{formatQuantity(areaSelection.area,"µm²",5)}</b></div>
                    <div className="metric">Mean <b>{areaSelection.area?formatQuantity(areaSelection.average,field.unit,5):"—"}</b></div>
                    <div className="metric">Integral <b>{formatIntegral(areaSelection.integral,field.unit,2)}</b></div>
                    <button onClick={()=>outline(null)}>Clear region</button>
                  </Group>}
                  {field && <Integrals key={"integrals-"+run.id} p={p} r={result} field={field} region={region}
                    select={region=>changeSavedRegion({run:run.id,region})} />}
        </section>
      }}/>}
  </>;
}
