import { Download } from "lucide-react";
import { formatQuantity } from "./quantities";
import { Composition } from "./Composition";
import { Propagation } from "./Propagation";
import { FieldSolver } from "./FieldGraph";
import { StudyOverview } from "./StudyOverview";
import { ResultSlot, ResultsPanel } from "./ResultsPanel";
import { hasEngineeringChoice } from "./engineeringModel";
import { EngineeringControls, EngineeringModelChoice } from "./EngineeringControls";
import { StreamlineControls } from "./StreamlineControls";
import { CouplingGraph } from "./CouplingGraph";
import { LocalRefinement } from "./StudioInspector";
import { useState, useRef, useEffect } from "react";
import { ResultCheck } from "./inspector";
import { LiveDesign, supportsSensitivity } from "./LiveDesign";
import { StudyModes } from "./StudyModes";
import { ChannelSettings } from "./ChannelSettings";
import { adaptiveQuantity, download, channelDefaults, supportsTime, referenceSamples, triangleArea, faces, numeric } from "./model";
import { peakMagnitude } from "./fieldScale";
import { RegionCoefficients } from "./materials/regions";
import { SectionAssignment, SectionRegions } from "./materials/section";
import { HeatStudy } from "./transient";
import { Properties } from "./controls";
import { InspectorCard } from "./InspectorCard";
import { RunInputs } from "./RunInputs";
import { Experiment } from "./experiment";
import { ModelEquations, PhysicsSections } from "./guide";
import { Plus, Minus, Camera } from "lucide-react";
import { Results } from "./analysis";
import { Sweep } from "./scan";
import type { usePlanarWorkspace } from "./workspace";

type Props = ReturnType<typeof usePlanarWorkspace>["PlanarInspector"];

export function PlanarInspector({ state }: { state: Props }) {
  const {
    optics, message, target, setRegion, go, findings,
    active, mode, p, node, choose, edge, highlight, edit, inspector, ids, pick, open, regions,
    designListener, busy, reference, keep, locked, multi, extra, result, current, previous, solution, timeMs,
    timeline, field, index, last, refMs, setSolution, studies, runId, pair, setField, limits, swipe, split,
    timeNs, compare, other, sweep, setSweep, scan, sizeMesh, cell, error, failure, calculate, duplicate,
    remove, update
  } = state;
  const {lab, openLab} = state.book;
  const [sensitivity, check] = useState(false);
  const refinement = p.items[target]?.refinement ?? 1;
  const previousTime = useRef(p.transient);
  const solved = studies.runs.find(r => r.run === runId)?.project ?? p;
  useEffect(() => { if (mode !== "Geometry") check(false); }, [mode]);
  const time = supportsTime(p);

  return <>
  <div className="model2 dock inspector-scroll" id={active ? "section-panel" : undefined} key={mode}>
    <nav>
      {mode === "Physics" &&
        !p.equations &&
        (node === "boundary" || p.physics.heat || p.physics.optical || p.physics.electric !== "off") && (
          <PhysicsSections
            boundaries={node === "boundary"}
            select={(show) => choose(show ? "boundary" : "physics")}
          />
        )}
      {node === "boundary" && !p.equations && (p.physics.heat || p.physics.electric !== "off") && (
        <div className="edge-options" role="group" aria-label="Domain edge">
          {["All", ...faces].map((face, i) => (
            <button key={face} aria-pressed={edge === i - 1} onClick={() => highlight(i - 1)}>
              {face}
            </button>
          ))}
        </div>
      )}
      {node === "physics" && hasEngineeringChoice(p) && (
        <EngineeringModelChoice model={p} edit={edit} />
      )}
      {(node === "physics" || node === "boundary") && (
        <ModelEquations
          model={p}
          editor={
            node === "boundary"
              ? undefined
              : {
                  dimension: 2,
                  custom: () => inspector.current?.("Equations"),
                  toggle: (kind) =>
                    edit((d) => {
                      if (kind==="flow") {
                        if(d.flow)delete d.flow;
                        else {
                          d.flow={...channelDefaults,duration:d.w*.8};
                          d.physics={optical:false,electric:"off",heat:false};
                          delete d.feedback;
                          delete d.coupling;
                          delete d.bend;
                        }
                      } else if (kind === "wave") d.physics.optical = !d.physics.optical;
                      else if (kind === "heat") d.physics.heat = !d.physics.heat;
                      else d.physics.electric = d.physics.electric === kind ? "off" : kind;
                    }),
                }
          }
        >
          {node === "physics" && !p.analysis && !p.flow && <CouplingGraph model={p} edit={edit}/>}
        </ModelEquations>
      )}
      {p.composition && (node==="physics" || node==="study" || node==="mesh") && !p.analysis && !p.equations &&
        <Composition p={p} panel={node} result={result} edit={edit}/>}
      {node === "physics" && p.analysis && <EngineeringControls model={p} edit={edit} />}
      {mode === "Materials" && !p.flow && (
        <InspectorCard title="Material regions" className="region-card">
        <SectionRegions p={p} ids={ids} select={(id, append) => id === -1 ? choose("domain") : pick([id], append)} />
        </InspectorCard>
      )}
      {mode === "Geometry" && (
        <InspectorCard title="Regions" status={p.items.length===1 ? "1 shape" : p.items.length+" shapes"} className="geometry-card">
          <div className="dock-title">
            <button
              className="parameter-link"
              data-help="Define named lengths and use expressions to drive dimensions."
              onClick={() => open("Parameters")}
            >
              Parameters
            </button>
          </div>
          {p.items.length > 0 && <div className="tree">{regions}</div>}
        </InspectorCard>
      )}
      {mode === "Study" && !p.flow && time && (
        <InspectorCard title="Study type" className="study-choice">
          <StudyModes choices={{single: "Steady", time: "Transient"}} value={p.transient ? "time" : "single"}
          onChange={value => {
            if ((value === "time") !== !!p.transient) {
              if (p.transient) previousTime.current = p.transient;
              const next = structuredClone(p);
              if (value === "time") next.transient = previousTime.current ?? {duration:20,steps:40,initial:293.15,profile:"uniform"};
              else delete next.transient;
              update(next, "study");
            } else choose("study");
          }}/>
        </InspectorCard>
      )}
      {node==="study" && p.equations?.length && !p.equations.some(row=>row.expression) ? <InspectorCard title="Field coupling">
        <FieldSolver rows={p.equations} update={rows=>edit(d=>{d.equations=rows})}/>
      </InspectorCard> : null}
      {node==="study" && <StudyOverview stage={state.progress} model={p} preview={result} findings={findings} busy={busy}
        metric={!p.analysis && !p.layerGrading ? adaptiveQuantity(p) : undefined}
        target={p.adaptiveMesh ? p.adaptiveTarget ?? 1 : undefined}
        change={target=>edit(d=>{
          if (target) {d.adaptiveMesh=true; d.adaptiveTarget=target;}
          else {delete d.adaptiveMesh; delete d.adaptiveTarget;}
          delete d.adaptiveStrips;
          delete d.qualityPasses;
        })}
        failure={failure?.title}/>}
      {reference && mode !== "Results" && (
        <div className="stored">
          <Camera />
          Run {reference.run} kept
          <button title="Clear stored run" onClick={() => keep(null)}>
            ×
          </button>
        </div>
      )}
    </nav>
    <aside>
      {mode === "Materials" && !p.flow && (!p.equations || locked) && (
        <InspectorCard title="Material assignment">
        <div className="region-editor">

          {locked ? (
            <p>Unlock the selection in Geometry to assign materials.</p>
          ) : (
            !p.equations && (
              <SectionAssignment
                p={p}
                targets={ids.length ? ids : [-1]}
                apply={(values) => {
                  edit((d) => {
                    if (ids.length) ids.forEach((id, i) => (d.items[id].mat = structuredClone(values[i])));
                    else d.bg = structuredClone(values[0]);
                  });
                  multi(extra);
                }}
              />
            )
          )}
        </div>
        </InspectorCard>
      )}
      {node==="study" && p.physics.optical && !p.equations && !p.flow && <Propagation/>}
      {node === "study" && supportsTime(p) && <HeatStudy p={p} edit={edit} />}
      {node === "result" && result && current ? (
        <>
          <ResultsPanel run={runId}>
          <Results optics={optics}
            series={state.readingCell>=0 ? timeline?.samples[field]?.map(row=>row[state.readingCell]) : undefined}
            frame={index} probe={state.point?"Probe":undefined}
            history={()=>{state.display("Map");state.openDrawer("Time history")}}
            streamlineControls={state.flowLines && !state.texture && !state.alternate && state.vector?.planar &&
              <StreamlineControls settings={state.seeding} change={state.setSeeding} probes={state.point?1:0}
                planar={{name:state.vector.name,unit:state.vector.unit,
                  peak:state.vector.planar.reduce((max,v)=>Math.max(max,Math.hypot(...v)),0)}}/>}
            difference={relative => {
              if (!previous || !solution || !reference) return;
              try {
                const peak = peakMagnitude(previous.values);
                if (relative && !peak) return message("The reference peak is zero.");
                const baseline = referenceSamples(result, reference.data, previous.values);
                const values = current.values.map((v,i)=>(v-baseline[i])*(relative ? 100/peak : 1));
                if (!values.every(Number.isFinite)) return message("Difference outside numerical range.");
                const instant = timeMs !== undefined ? " at "+numeric(timeMs)+" ms" : timeline?.samples[field] ? " at "+numeric(timeline.duration*index/last)+" ns" : "";
                const refTime = reference.timeNs ?? reference.data.timeline?.duration;
                const name = "Δ "+current.name+instant+" − run "+reference.run+
                  (refMs !== undefined ? " at "+numeric(refMs)+" ms" : refTime !== undefined ? " at "+numeric(refTime)+" ns" : "")+(relative ? " (%)" : "");
                if(current.unit==="rad" && !relative) values.forEach((v,i)=>{values[i]=Math.atan2(Math.sin(v),Math.cos(v));});
                const nextField = {name,unit:relative ? "%" : current.unit,values};
                const fields = [...solution.fields];
                const found = fields.findIndex(f=>f.name===name);
                const nextIndex = found < 0 ? fields.length : found;
                fields[nextIndex] = nextField;
                const next = {...solution,fields};
                setSolution(next);
                studies.set(old=>old.map(r=>r.run===runId ? {...r,data:next} : r));
                pair(false);
                setField(nextIndex);
                limits(null);
              } catch(e) {message((e as Error).message);}
            }}
            localDifference={()=>open("Local difference")}
            swipe={swipe} split={split}
            current={{ project: solved, data: result, run: runId, timeNs }}
            reference={reference}
            store={(r) => {
              keep(r && solution?.phasors ? {...r,data:solution} : r);
              pair(true);
            }}
            compare={compare}
            toggle={pair}
            field={field}
            select={setField}
            other={other}
          />
          <ResultSlot name="measure"><ResultCheck model={solved} data={result} warnings={findings} open={quick=>inspector.current?.(quick?"Quick verify":"Checks")} />
          <RunInputs project={solved} run={runId} />
          <InspectorCard title="Solver diagnostics" expanded={false}>
            <div className="metric">Nodes<b>{result.points.length.toLocaleString()}</b></div>
            <div className="metric">Triangles<b>{result.cells.length.toLocaleString()}</b></div>
            {result.metrics.filter(([key])=>/residual|imbalance|error|mismatch/i.test(key)).map(([key,v])=>
              <div className="metric" key={key}>{key}<b>{v}</b></div>)}
          </InspectorCard>
          <InspectorCard title="Governing equations" expanded={false}><ModelEquations model={solved}/></InspectorCard>
          </ResultSlot><ResultSlot name="export">
            <button className="fields-export" onClick={()=>download(JSON.stringify({project:solved,...result}), solved.name+"-fields.json")}><Download size={15}/>Export fields <span>JSON</span></button>
          </ResultSlot></ResultsPanel>
        </>
      ) : node === "sweep" && sweep ? (
        <Sweep project={p} plan={sweep} change={setSweep} scan={scan} busy={busy} />
      ) : (
        <>
          {node === "mesh" && !p.layerGrading && (
            <LocalRefinement items={p.items} selected={target} select={setRegion}>
            {target >= 0 && (
            <section className="mesh-block group" data-help="Click a triangle to select its region. Refine the grid strips spanning this shape.">
              <h3>{p.items[target].name}</h3>
              <div className="option-row">Refinement
                <div className="row refinement-steps">
                  <button aria-label="Less local refinement" disabled={busy || refinement <= 1}
                    data-help={refinement <= 1 ? "Minimum refinement reached (1×). Choose a coarser base mesh for larger cells." :
                      busy ? "Wait for the current calculation to finish." : "Reduce refinement to " + (refinement - 1) + "× in the grid strips crossing this region."}
                    onClick={() => sizeMesh(d => { const s = d.items[target]; if (s.refinement === 2) delete s.refinement; else s.refinement = (s.refinement ?? 2) - 1; })}><Minus/></button>
                  <output>{refinement}×</output>
                  <button aria-label="More local refinement" disabled={busy || refinement >= 4}
                    data-help={refinement >= 4 ? "Maximum local refinement reached (4×). Choose a finer base mesh for smaller cells." :
                      busy ? "Wait for the current calculation to finish." : "Increase refinement to " + (refinement + 1) + "× in the grid strips crossing this region."}
                    onClick={() => sizeMesh(d => d.items[target].refinement = (d.items[target].refinement ?? 1) + 1)}><Plus/></button>
                </div>
              </div>
            </section>)}
            </LocalRefinement>
          )}
          {node === "mesh" && result && cell >= 0 && result.cells[cell] && (
            <InspectorCard className="group" title={"Triangle " + cell}>
              <p>Nodes · {result.cells[cell].join(", ")}</p>
              <p>Area · {formatQuantity(triangleArea(result, cell),"µm²",5)}</p>
              <p>
                Quality {result.quality[cell].toFixed(5)}
                {target !== result.labels[cell] - 1 && " · " + (p.items[result.labels[cell] - 1]?.name ?? "Background")}
              </p>
            </InspectorCard>
          )}
          {node === "mesh" && !result && (error || failure) && !busy && (
            <button onClick={() => calculate("mesh")}>Retry mesh</button>
          )}
          <fieldset disabled={locked || (mode === "Mesh" && busy)} className="inspector">
            {p.analysis && mode==="Physics" ? null : p.flow && (mode==="Physics" || mode==="Study" || mode==="Materials") ? (
              <ChannelSettings project={p} panel={mode} edit={edit}/>
            ) : mode === "Materials" && ids.length > 1 ? (
              <p>Select one region to inspect its properties.</p>
            ) : mode === "Materials" && p.equations ? (
              <RegionCoefficients
                rows={p.equations}
                region={
                  typeof node === "number"
                    ? p.items.slice(0, node + 1).filter((item) => item.op === "layer").length
                    : 0
                }
              />
            ) : (
              <Properties
                materialsOnly={mode === "Materials"}
                edge={edge}
                key={node}
                node={node}
                p={p}
                edit={mode === "Mesh" ? sizeMesh : edit}
                duplicate={duplicate}
                remove={remove}
                result={result}
              />
            )}
          </fieldset>
        </>
      )}
      {mode === "Geometry" && active && sensitivity && <LiveDesign stop={()=>check(false)} model={p} selected={typeof node==="number"?node:-1} listener={designListener} busy={busy}/>}
      {mode === "Mesh" && !p.flow && <InspectorCard title="Mesh convergence" className="group">
        <button className="study-link" onClick={()=>openLab("mesh")} data-help="Compare an observable across progressively finer grids.">Refine to target ↗</button>
      </InspectorCard>}
      {lab && <Experiment base={p} refinement={lab==="mesh"} close={()=>openLab(undefined)}
        onSensitivity={supportsSensitivity(p) ? ()=>{openLab(undefined); go("Geometry"); check(true);} : undefined}
        apply={m=>{if(m.format===2) update(m, lab==="mesh" ? "mesh" : "study")}}/>}
    </aside>
  </div>
  </>;
}
