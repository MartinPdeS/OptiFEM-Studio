import { ResultSlot, ResultsPanel } from "./ResultsPanel";
import { ComparisonSummary, ComparisonViews, FieldReadout, Measurements, MetricChanges } from "./ResultReadings";
import {FieldLab} from "../vendor/scientific-studio/figures";
import { NewtonHistory } from "./NewtonHistory";
import { WavefieldControls } from "./Wavefield";
import { StreamlineControls } from "./StreamlineControls";
import { InspectorCard } from "./InspectorCard";
import { RunInputs } from "./RunInputs";
import { ResultCheck } from "./inspector";
import { PortAnalysis } from "./PortAnalysis";
import { FarPattern } from "./results/FarPattern";
import { formatQuantity } from "./quantities";
import { MeasurementSummary } from "./ResultTools";
import { fieldRange } from "./fieldScale";
import { ModelEquations } from "./guide";
import { CropControl } from "./plane";
import { Convergence } from "./panels3";
import { Download, Trash2, Camera } from "lucide-react";
import { Check, Choice, Group, ResultFields } from "./controls";
import { download, numeric } from "./model";
import { VolumeResult } from "./solid";
import type { useVolumeWorkspace } from "./volume";

type Props = ReturnType<typeof useVolumeWorkspace>["VolumeResults"];

export function VolumeResults({ state }: { state: Props }) {
  const {
    inspector, displayedFindings, optics, mode, run, field, fieldIndex, pick, range, logarithm, view, show, min, max, boxed, setBounds, bounds, p,
    keptId, pin, refId, compareTo, stale, replace, go, runs, split, paired, reference, companion, delta,
    relative, pair, swipe, percent, result, wave, balance, powerNotice, displayRun, report
  } = state;
  const angular=field?.unit==="rad";
  const operation=state.options.comparison??"diff";
  const comparison=angular && ["pointwise","ratio"].includes(operation) || !angular && operation==="aligned" ? "diff" : operation;
  const attempts = result?.newtonHistory;
  const last = attempts?.at(-1);
  const unstable = attempts?.find(a=>a.accepted && a.lowestStiffness!==undefined && a.lowestStiffness<=0);
  return <>
    {mode === "Results" && (
      <>
        {!run ? (
          <>
            <p>Run a study to inspect fields and measurements.</p>
          </>
        ) : (
          <>
            {unstable && <div className="adaptive-outcome" role="alert">
              <strong>Stability warning</strong>
              <small>At {numeric(100*unstable.load,5)}% load, the lowest tangent stiffness was {unstable.lowestStiffness!.toExponential(3)} N/m.
                Review the load path before relying on this equilibrium.</small>
            </div>}
            {run.data.refinement && <div className="adaptive-outcome" role="status"
              data-help={run.data.refinement.quantity + " · Target " + run.data.refinement.tolerance + "% over two changes. See Checks for every mesh."}>
              <strong>{run.data.refinement.reason}</strong>
              <span>{run.data.refinement.history.length} meshes</span>
              {run.data.refinement.history.at(-1)?.change!=null &&
                <small>Last change {numeric(run.data.refinement.history.at(-1)!.change!,3)}%</small>}
              <small>{(run.project.physics==="wave"?(run.project.guidedMode ? "Port powers" : run.project.twoPort ? "Full TEM matrix" : "S11 and S21"):run.data.refinement.quantity.replace(/ \([^)]+\)$/, ""))} · {run.data.refinement.tolerance}% target</small>
            </div>}
            <ResultsPanel run={run.id} onMotion={state.onMotion}>
            {run.data.eigenmodes && <ResultSlot name="field">
              <label className="plot-field"><span>Eigenmode</span>
                <select aria-label="Eigenmode" value={run.data.activeMode}
                  onChange={event=>state.selectMode(Number(event.target.value))}>
                  {run.data.eigenmodes.map(({frequency},i)=><option key={i} value={i+1}>
                    Mode {i+1} · {numeric(frequency,6)} Hz
                  </option>)}
                </select>
                {run.data.activeMode!==(run.project.analysis?.options.mode??1) &&
                  <small>Study frequency tracks mode {run.project.analysis?.options.mode??1}.</small>}
              </label>
            </ResultSlot>}
            {runs.length>1 && <ResultSlot name="field">
              <label className="plot-field"><span>Solution</span>
                <select aria-label="Active solution" value={run.id} onChange={event=>{
                  const next=runs.find(item=>item.id===Number(event.target.value));
                  if(next)displayRun(next);
                }}>
                  {runs.map(item=><option key={item.id} value={item.id}>Run {item.id} · {item.time}</option>)}
                </select>
              </label>
            </ResultSlot>}
            {field && view!=="Wavefield" && <><ResultSlot name="measure"><FieldReadout field={field}
              series={field.name===run.data.fields[fieldIndex]?.name ? state.trace?.map(row=>row[0]) : undefined}
              frame={state.frame} probe={state.probes.length?"Probe "+state.probes.length:undefined}
              history={()=>state.openDrawer("Time history")}/>
              </ResultSlot><ResultSlot name="overview"><MeasurementSummary data={run.data} field={field} min={min} max={max}/></ResultSlot></>}
            {view==="Wavefield" && state.components.length ? (
              <WavefieldControls model={run.project} key={run.id} components={state.components} tem={state.tem} options={state.options}
                configure={state.configure} strengthAvailable={!!state.waveRows}
                powerAvailable={run.data.fields.some(f=>f.name==="Power flow" && f.vectors)}/>
            ) : field && (
              <ResultFields balances={run.data} optics={optics} model={run.project} points={run.data.points} cells={run.data.cells}
                label="3D field"
                scope={view==="Deformation" && run.data.rotor?.stator ? "Rotor" : undefined}
                hiddenField={view==="Deformation" && !!run.data.rotor?.stator && state.stageRows==="stator"}
                fields={run.data.fields}
                run={run.id}
                index={fieldIndex}
                select={pick}
                field={field}
                min={min}
                max={max}
              />
            )}
          {state.canDerive&&state.activeField&&<div className="field-calculator"><FieldLab key={run.id+"-"+fieldIndex} fields={[state.activeField,...run.data.fields.filter(f=>f!==state.activeField && f.values.length===state.activeField?.values.length)]}
            active={state.calculated?.name} apply={field=>{range(false);state.setDerived({base:state.activeField,field})}} reset={()=>{range(false);state.setDerived(undefined)}}/></div>}
          {state.hasLines && <StreamlineControls
            settings={{source:state.options.probeSeeds && state.probes.length ? "probes" : "domain",
              ...state.options.seeding,density:state.options.density}}
            probes={state.probes.length} count={state.figure?.trajectories.length} tubes={view==="Streamlines"}
            change={({density,...seeding})=>state.configure({...state.options,probeSeeds:false,density,seeding})}/>}
          {view === "Clip" && <Group>
            <Check label="Clipping box" value={boxed}
              help="Trim both ends of each axis. The six faces sample the field inside the retained box."
              onChange={enabled=>setBounds(enabled ? [[-.35,-.35,-.35],[.35,.35,.35]] : undefined)}/>
            {bounds && <CropControl bounds={bounds} size={p.size} set={setBounds}/>}
          </Group>}
            <ResultSlot name="measure">
            {result && <Measurements className="reading3" rows={result.metrics.filter(([key])=>!(field?.name==="Temperature" && ["Peak temperature (K)","Peak over time (K)"].includes(key))).map(([key, value]) => {
                    const baseline = reference?.data.metrics.find(([name]) => name === key)?.[1];
                    const unit = key.match(/\(([^)]+)\)$/)?.[1] ?? "";
                    const change = baseline === undefined ? undefined : value - baseline;
                    return {key,source:result.metricSources?.[key],label:key.replace(/ \([^)]+\)$/, ""),display:formatQuantity(value,unit,6),baseline,change,
                      difference:change===undefined?undefined:formatQuantity(change,unit,5)};
                  })}>
            {run.data.spectrumReading && <div className="reading" data-help="Apparent Q uses the sampled center wavelength divided by the interpolated half-depth width relative to the endpoint average. Repeat with finer spacing.">
              <small>{run.data.spectrumReading.metric} · sweep</small><br/>
              {typeof run.data.spectrumReading.estimate==="string" ? run.data.spectrumReading.estimate :
                <>{run.data.spectrumReading.estimate.minimum?"Dip":"Peak"} · λ ≈ {formatQuantity(run.data.spectrumReading.estimate.center,"nm",5)} · Q ≈ {numeric(run.data.spectrumReading.estimate.q,3)}
                <br/>Width ≈ {formatQuantity(run.data.spectrumReading.estimate.width,"nm",4)}</>}
            </div>}
                  {result.modal && (
                    <Group name="Outgoing modes" help="Each row shows the amplitude in square root watts and phase in degrees for a 1 W total input. Mode numbers restart at each port.">
                      {result.modal.frequency && <PortAnalysis key={run.id} modal={result.modal} launch={mode=>{state.edit(d=>{d.guidedMode=mode; delete d.modeMix});go("Physics")}}/>}
                      {result.modal.outgoing.map(([re, im], i) => {
                        const split = result.modal!.left;
                        return <div key={i} className="metric">
                          <span>{result.modal!.names?.[i] ?? (i < split ? "Reflected "+(i+1) : "Transmitted "+(i-split+1))}</span>
                          <b>{numeric(Math.hypot(re,im),5)} √W · {numeric(Math.atan2(im,re)*180/Math.PI,4)}°</b>
                        </div>;
                      })}
                    </Group>
                  )}
                  {wave && result.ports && (
                    <>
                      <div className="metric" tabIndex={0} data-help="Sum of the reflected and transmitted fractions of input power in the transverse electromagnetic (TEM) mode, |S₁₁|² + |S₂₁|².">
                        Reflected + transmitted<b>{numeric(balance, 6)}</b>
                      </div>
                      {result.ports.S12&&<PortAnalysis key={run.id} modal={{left:1,frequency:299792458/(run.project.wavelength*1e-6),matrix:[[result.ports.S11,result.ports.S12],[result.ports.S21,result.ports.S22]]}}/>}
                      {powerNotice}
                    </>
                  )}
            </Measurements>}
            </ResultSlot>
            <ResultSlot name="compare">
            <ComparisonSummary run={run.id} field={field?.name} reference={reference?.id} saved={keptId} more={runs.length>1}/>
            <section className="capture">
              {keptId ? <>
                <div className="spread">
                  {keptId !== run.id ? <button className="replace" onClick={() => {
                    pin(run.id, run.id);
                    compareTo(0);
                  }}>Replace with run {run.id}</button> : <span>Saved as reference</span>}
                  <button title="Clear reference" onClick={() => {
                    pin(0, run.id);
                    if (refId === keptId) compareTo(0);
                  }}><Trash2 /></button>
                </div>
              </> : <button className="outline" onClick={() => pin(run.id, run.id)}>
                <Camera /> Keep as reference
              </button>}
            </section>
            </ResultSlot>
            <ResultSlot name="measure">
            <ResultCheck model={run.project} earlier={stale} data={run.data} warnings={displayedFindings} open={quick=>inspector.current?.(quick?"Quick verify":"Checks")}/>
            <RunInputs project={run.project} run={run.id}/>
            {result && <InspectorCard title="Solver diagnostics" expanded={false} className="reading3">
                  <div className="metric">
                    Solved at<b>{run.time}</b>
                  </div>
                  {result.solidDofs!==undefined && <>
                    <div className="metric">Solid solver<b>{result.solverPlan}</b></div>
                    <div className="metric">Displacement DOFs<b>{result.solidDofs.toLocaleString()}</b></div>
                    {run.project.solid?.order===2 && <small>Peak displacement includes edge nodes. The viewport samples corner nodes. Cell stress uses the quadrature average.</small>}
                  </>}
                  {attempts && last && <>
                    <div className="metric">Final relative residual<b>{last.residuals.at(-1)?.toExponential(2)}</b></div>
                    <div className="metric">Newton updates<b>{attempts.reduce((sum,a)=>sum+a.damping.length,0)}</b></div>
                    <div className="metric">Retried increments<b>{attempts.filter(a=>!a.accepted).length}</b></div>
                    {attempts.some(a=>a.accepted && a.load<a.start && a.method==="arc") &&
                      <p>Load decreased along the equilibrium path. Check for a turning point before assuming stability.</p>}
                    <NewtonHistory attempts={attempts}/>
                  </>}
                  {result.resources?.elapsedSeconds !== undefined && (
                    <div className="metric">
                      Solve time<b>{numeric(result.resources.elapsedSeconds, 3)} s</b>
                    </div>
                  )}
                  {result.studySeconds !== undefined && (
                    <div className="metric">
                      Study time<b>{numeric(result.studySeconds, 3)} s</b>
                    </div>
                  )}
                  {result.electricResidual !== undefined && (
                    <div className="metric">
                      Free-node imbalance
                      <b>
                        {result.electricResidual.toExponential(2)} {p.physics === "static" ? "C" : "A"}
                      </b>
                    </div>
                  )}
                  {result.heatImbalance !== undefined && (
                    <div className="metric">
                      Heat imbalance<b>{result.heatImbalance.toPrecision(3)}%</b>
                    </div>
                  )}
                  {result.thermalResidual !== undefined && (
                    <div className="metric">
                      Heat residual<b>{result.thermalResidual.toExponential(2)} W</b>
                    </div>
                  )}
                  {result.peakBytes && (
                    <div className="metric">
                      Worker lifetime peak<b>{Math.ceil(result.peakBytes / 1048576).toLocaleString()} MiB</b>
                    </div>
                  )}
                  {result.linearSolve && (
                    <p>
                      {["iterative", "fgmres", "matrix_free", "auxiliary"].includes(result.linearSolve.method)
                        ? (result.linearSolve.method === "fgmres" ? "FGMRES" : result.linearSolve.method === "auxiliary" ? "Auxiliary GMRES" : result.linearSolve.method === "matrix_free" ? "Matrix-free GMRES" : "GMRES") +
                          " · " +
                          result.linearSolve.iterations +
                          " iterations"
                        : result.linearSolve.method === "zero"
                          ? "Zero source"
                          : "Sparse LU"}
                    </p>
                  )}
                  {result.reusedThermalSystem && <div>Reused thermal system</div>}
                  {result.compute && <div>Compute · {result.compute}</div>}
            </InspectorCard>}
            <InspectorCard title="Governing equations" expanded={false}><ModelEquations model={run.project}/></InspectorCard>
            </ResultSlot>
            <ResultSlot name="export">
              <button className="fields-export" onClick={()=>download(JSON.stringify({project:run.project,...run.data}),run.project.name+"-fields.json")}>
                <Download /> Export fields <span>JSON</span>
              </button>
            </ResultSlot>
            {stale && (
              <div className="stale3">
                Viewing saved inputs{" "}
                <button
                  onClick={() => {
                    replace(run.project, -1);
                    go("Geometry");
                  }}
                >
                  Restore
                </button>
              </div>
            )}
            <ResultSlot name="compare">
            {runs.length > 1 && (
              <Choice
                label="Compare with"
                value={String(refId)}
                choices={{
                  0: "None",
                  ...Object.fromEntries(
                    runs.filter((r) => r !== run).map((o) => [o.id, "#" + o.id + " · " + o.time]),
                  ),
                }}
                onChange={(v) => {
                  compareTo(+v);split(false);
                  paired(true);
                  range(false);
                  if (view === "Streamlines" || view==="Deformation" || view==="Wavefield") show("Slice");
                }}
              />
            )}
            {reference && (companion || delta || relative || !pair) && (<>
              <ComparisonViews value={pair ? swipe?"swipe":"pair" : "diff"} onChange={v=>{
                paired(v!=="diff");
                split(v==="swipe");
                range(false);
                logarithm(false);
              }}/>
              {!pair && <Choice
                label="Difference"
                value={relative ? "percent" : comparison}
                choices={{diff:"Subtract", absolute:"Absolute error",
                  ...(angular?{aligned:"Align phase and subtract"}:{percent:"Δ / peak |ref| (%)",pointwise:"Local relative error (%)",ratio:"Regularized ratio"}) }}
                onChange={v=>{
                  percent(v==="percent");
                  state.configure(old=>({...old,comparison:v==="percent"?"diff":v as typeof operation}));
                  range(false);
                  logarithm(false);
                }}
              />}
              {!pair && !relative && <>
                <small>{run.data.meshId && run.data.meshId===reference.data.meshId?"Matching nodes":"Reference interpolated at current nodes"}{angular?" · circular phase":""}</small>
                {comparison==="aligned" && <small>{delta?.name??"No unique phase offset"} · circular mean over current nodes</small>}
                {["ratio","pointwise"].includes(comparison) && <>
                  <label>Reference floor · {state.options.floorPercent??1}% of peak
                    <input type="range" min={0.1} max={10} step={0.1} value={state.options.floorPercent??1}
                      onChange={event=>state.configure({...state.options,floorPercent:+event.target.value})}/>
                  </label>
                  <small>{comparison==="ratio"?"A/B above floor, A·B/floor² below":"100·(A − B) / max(|B|, floor)"} · B is the reference</small>
                </>}
              </>}
            </>)}
            {reference && <MetricChanges readings={run.data.metrics} reference={reference.data.metrics}/>}
            {reference && !companion && !delta && (
              <p className="warn">
                Use matching fields and domains, with a nonzero reference for percentages. Showing original.
              </p>
            )}
            </ResultSlot>
            {result?.fields.length ? (
              <>
                  {field && min === max && (
                    <p className="warn">{view === "Slice" ? "Constant field." : "Constant field. Use Slice."}</p>
                  )}


                <ResultSlot name="measure">
                {result.farField && (
                  <Group name="Far field · µm²/sr" help="Check convergence in Mesh. Vary PML thickness separately.">
                    <FarPattern rows={result.farField} angles={p.angles} elliptical={!!p.ellipticity} />
                    <button
                      className="soft"
                      onClick={() =>
                        download(
                          [
                            "sx,sy,sz,differential_um2_per_sr,weight_sr",
                            ...result.farField!.map((row) => row.join(",")),
                          ].join("\n"),
                          p.name + "-far-field.csv",
                        )
                      }
                    >
                      Export angular data
                    </button>
                  </Group>
                )}
                {run.data.optimization && <SampledDesign data={run.data.optimization} selected={run.id} available={runs.map(r=>r.id)} open={id=>displayRun(runs.find(r=>r.id===id)!)}/>}
                <Convergence runs={runs} run={run} />
                {report.length > 0 && (
                  <Group name="Study series">
                    {report.map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                  </Group>
                )}

                </ResultSlot>
              </>
            ) : null}
            </ResultsPanel>
          </>
        )}
      </>
    )}
  </>;
}


function SampledDesign({data,selected,available,open}:{data:NonNullable<VolumeResult["optimization"]>;selected:number;available:number[];open:(id:number)=>void}) {
  const {settings,unit,values,scores,ids,best,robust,parameter,objective}=data;
  const other=data.second;
  const [minimum, maximum] = fieldRange(values), span = maximum - minimum;
  const points=values.map((v,i)=>[10+240*i/(values.length-1),span?77-65*(v-minimum)/span:44]);
  return <Group name="Optimization">
    <strong>{data.goal==="min"?"Minimum":"Maximum"} · {objective}</strong>
    <p>{parameter} · {formatQuantity(settings[best],unit,6)}</p>
    {other ? <>
      <p>{other.parameter} · {formatQuantity(other.values[best],other.unit,6)}</p>
      <strong>{numeric(values[best],6)}</strong>
      <div role="group" aria-label="Objective map" style={{display:"grid",gap:2,gridTemplateColumns:"repeat("+other.columns+",1fr)"}}>
        {values.map((v,i)=>{
          const label=numeric(settings[i],5)+" "+unit+" × "+numeric(other.values[i],5)+" "+other.unit+" → "+numeric(v,6);
          return <button key={i} style={{padding:0,minWidth:0,height:28,background:"hsl("+(220-180*(span?(v-minimum)/span:0))+" 65% 40%)",outline:ids[i]===selected?"2px solid currentColor":"none"}} aria-label={label} data-help={label} disabled={!available.includes(ids[i])} onClick={()=>open(ids[i])}>{i===best?"★":""}</button>;
        })}
      </div>
      <p>{parameter} → · {other.parameter} ↓</p>
    </> : <>
    <svg role="img" aria-label="Sampled objective" viewBox="0 0 260 90" style={{width:"100%"}}>
      <polyline points={points.map(p=>p.join(",")).join(" ")} fill="none" stroke="var(--blue)" strokeWidth="1.5"/>
      {points.map(([x,y],i)=><circle key={i} cx={x} cy={y} r={i===best?5:3} fill={i===best?"#ffbb51":"var(--blue)"} stroke={ids[i]===selected?"currentColor":"none"}/>)}
    </svg>
    <small>{robust?"Worst of three adjacent samples":"Best sampled value"} · {numeric(scores[best]!,6)}</small>
    <div style={{maxHeight:175,overflowY:"auto"}}>{values.map((v,i)=>
      <button key={i} disabled={!available.includes(ids[i])} aria-pressed={selected===ids[i]} style={{width:"100%",justifyContent:"space-between"}} onClick={()=>open(ids[i])}>
        <span>{i===best?"★ ":""}{formatQuantity(settings[i],unit,5)}</span><span>{numeric(v,6)}</span>
      </button>)}</div>
    </>}
  </Group>;
}
