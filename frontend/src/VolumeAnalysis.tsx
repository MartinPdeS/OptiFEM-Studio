import { PlanePlayer } from "../vendor/scientific-studio/components";
import { useMemo } from "react";
import { Evaluate } from "./EvaluationPanels";
import { Distribution, Spectrum, Polarization } from "./Measurements";
import { Timeline } from "./transient";
import { Trace } from "./insights";
import { formatIntegral, formatQuantity } from "./quantities";
import { ConvergenceHistory, AnalysisDrawer } from "./ResultTools";
import { Options } from "./options";
import { ProbeInput, Integrals, Profile } from "./panels3";
import { Play, Square } from "lucide-react";
import { Group, ProbeActions } from "./controls";
import { download, numeric } from "./model";
import { extremePoint } from "./tetra";
import { interpolate } from "./surfaces";
import type { useVolumeWorkspace } from "./volume";

type Props = ReturnType<typeof useVolumeWorkspace>["VolumeAnalysis"];

export function VolumeAnalysis({ state }: { state: Props }) {
  const {
    viewing, run, timeline, light, p, field, lastFrame, frame, seek, view, seeded, expanded, fieldIndex,
    pick, range, logarithm, result, meshView, motion, cycling, cycle, amplification, trueScale,
    actual, imaginary, playingPhase, playPhase, phase, cutNormal, boxed, axes, axis, orient, configure,
    options, sample, move, level, threshold, levelMin, levelMax, above, drawer, openDrawer, probes, trace,
    min, max, placingProbe, setPlacingProbe, selectArea, outline, traceSegment, inspect, setBounds,
    setProbes, reference, companion, triangle, sliceTotal, areaSelection, region, changeSavedRegion
  } = state;
  const solved=useMemo(()=>{
    if(!run || !state.sourceField || run.data.fields[fieldIndex]===state.sourceField)return run?.data;
    const fields=run.data.fields.slice();
    fields[fieldIndex]=state.sourceField;
    return {...run.data,fields};
  },[run,state.sourceField,fieldIndex]);
  const spatial = viewing && view==="Slice" && !timeline && !cutNormal && !boxed;
  const selectAxis = (i:number) => {
    if(view==="Slice" && options.cross){
      const sections=axes.map((_,k)=>k===axis?sample/1000:options.sections?.[k]??.5);
      move(sections[i]);
      configure({...options,sections,normal:undefined});
    }else configure({ ...options, normal: undefined });
    orient(i);
  };
  return <>
    {viewing && run?.data.timeline && (timeline ?
      <Timeline key={run.id} volume light={light} title={p.name+" · "+field?.name+" ("+field?.unit+")"} duration={timeline.duration} last={lastFrame} index={frame} seek={seek}/> :
      <small className="time-final">Final state · {numeric(run.data.timeline.duration)} ns</small>)}
    {spatial && <div className="plane-controls"><PlanePlayer axis={axis} index={sample} last={1000} increment={10}
      size={p.size[axis]} unit="µm" offset={-p.size[axis]/2} orient={selectAxis} seek={value=>move(value/1000)}/></div>}
    <div className="v-controls" data-mesh={view === "Mesh" || undefined} hidden={spatial && !expanded && !imaginary || view === "Solids" || ((view === "Surface" || view==="Streamlines" && seeded) && !expanded)}>
      {expanded && viewing && (
        <Options
          label="3D field"
          value={fieldIndex}
          onPick={(nextValue) => {
            pick(+nextValue);
            range(false);
            logarithm(false);
          }}
        >
          {result!.fields.map((f, i) => (
            <option key={i} value={i} disabled={view === "Streamlines" && !f.vectors}>
              {f.name} · {f.unit}
            </option>
          ))}
        </Options>
      )}
      {view==="Deformation" && motion && <>
        <button aria-label={cycling?"Stop deformation":"Animate deformation"} aria-pressed={cycling} onClick={()=>cycle(!cycling)}
          data-help="Cycle between the undeformed and solved shapes. This illustrates a static displacement, not a time-dependent vibration.">
          {cycling?<Square/>:<Play/>} Deformation
        </button>
        {amplification>1 && <button aria-pressed={trueScale} onClick={()=>actual(!trueScale)} data-help="Toggle actual displacement and magnification. Colors always show solved values.">
          {trueScale?"True scale":numeric(amplification,3)+"×"}
        </button>}
      </>}
      {imaginary && <button aria-pressed={playingPhase} aria-label={playingPhase?"Pause phase":"Play phase"}
        data-help="Rotate the complex field through one cycle at a fixed color scale. Raw exports retain both solved components."
        onClick={()=>playPhase(!playingPhase)}>{playingPhase?<Square/>:<Play/>} {phase}°</button>}
      {!spatial && (view==="Volume" && cutNormal || !boxed && ["Slice", "Clip"].includes(view) || (view==="Streamlines" && !seeded) || (view === "Mesh" && meshView === "Section")) && (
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
          <input
            aria-label="Plane position"
            data-help="Move the section along the selected normal, or Shift-drag up and down in the viewport."
            type="range"
            min={view === "Clip" || view === "Mesh" ? 1 : 0}
            max={1000}
            value={sample}
            onChange={(e) => move(+e.target.value / 1000)}
          />
          <span>
            {numeric(
              (sample / 1000 - 0.5) *
                (cutNormal ? cutNormal.reduce((sum, n, i) => sum + Math.abs(n) * p.size[i], 0) : p.size[axis]),
            )}{" "}
            µm
          </span>
        </div>
      )}
      {["Isosurface", "Volume"].includes(view) && field && (
        <>
          <span>Level</span>
          <input
            aria-label="Threshold"
            type="range"
            min={0.01}
            max={0.99}
            step={0.01}
            value={level}
            onChange={(e) => threshold(+e.target.value)}
          />
          <span data-nested={view==="Isosurface" && options.nestedLevels || undefined}>
            {view==="Isosurface" && options.nestedLevels ? [-1,0,1].map(offset=>numeric(levelMin+(level+offset*Math.min(level,1-level,0.2))*(levelMax-levelMin))).join(" · ") : numeric(levelMin + level * (levelMax - levelMin))} {field.unit}
          </span>
          {above && <output data-help="Volume at or above the isosurface, using linear interpolation inside each displayed tetrahedron.">
            {numeric(above.volume,4)} µm³ · {numeric(above.percent,4)}%
          </output>}
        </>
      )}
    </div>
    {viewing && field && result && run && <AnalysisDrawer active={drawer} select={openDrawer}
      panels={{
        Convergence:run.data.refinement && <ConvergenceHistory study={run.data.refinement}/>,
        Evaluate:<Evaluate key={run.id+"-"+fieldIndex} model={run.project} data={solved!} index={fieldIndex}/>,
        Distribution:<Distribution key={field.name} data={run.data} field={field}/>,
        Polarization:run.data.ports && <Polarization data={run.data} probe={probes.at(-1)}/>,
        Spectrum:trace && trace.length>=4 && timeline && <Spectrum samples={trace} index={0} duration={timeline.duration} unit="K"/>,
        "Time history":trace && timeline && <section>
          <div className="spread">
            <span>{probes.length?"Probe "+probes.length:"Domain center"} · {numeric(trace[frame][0],6)} K</span>
            <button onClick={()=>download(["time_ns,temperature_K",...trace.map(([t],i)=>[i*timeline.duration/lastFrame,t].join(","))].join("\n"),"temperature-history.csv")}>Export trace</button>
          </div>
          <Trace samples={trace} index={0} frame={frame} duration={timeline.duration} unit="K" seek={seek}/>
        </section>,
        Probes:<section className="measure3">
              {field && <ProbeActions min={min} max={max} active={placingProbe}
                help="Click to place a point or drag a line for a profile. Escape cancels."
                toggle={view === "Streamlines" || view === "Deformation" ? undefined : () => {
                  setPlacingProbe(!placingProbe);
                  selectArea(false);
                  outline(null);
                  traceSegment([]);
                }}
                locate={value => {
                  const at = extremePoint(run.data, field, value);
                  if (!at) return;
                  inspect(at);
                  if (boxed) setBounds(undefined);
                  if (view === "Slice" || view === "Clip") {
                    const n = options.normal;
                    const fraction = n ? n.reduce((sum,v,k) => sum + v*at[k],0) /
                      n.reduce((sum,v,k) => sum + Math.abs(v)*p.size[k],0) : at[axis]/p.size[axis];
                    move(Math.max(view === "Clip" ? 0.001 : 0, Math.min(1, fraction + 0.5)));
                  }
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
                          {numeric(interpolate(result, field.values, probe, field.corner), 6)} {field.unit}
                          {reference && companion && (
                            <small>
                              {" "}
                              · Ref{" "}
                              {numeric(
                                interpolate(reference.data, companion.values, probe, companion.corner),
                                6,
                              )}{" "}
                              {companion.unit}
                            </small>
                          )}
                        </strong>
                      </div>
                    ))}
                  {probes.length === 2 && <div className="metric">Distance
                    <b>{numeric(Math.hypot(...probes[0].map((x,i) => x-probes[1][i])))} µm</b></div>}
        </section>,
        Profile:probes.length>1 && <Profile points={probes} r={result} field={field}/>,
        Integrals:<section className="measure3">
                  {triangle && field && <Group name={"Probes "+(probes.length-2)+" → "+(probes.length-1)+" → "+probes.length}
                    help="Integrate over the triangle formed by the last three probes. The right-hand rule sets the positive flux direction.">
                    <div className="metric">Area <b>{numeric(triangle.area)} µm²</b></div>
                    <div className="metric">Mean <b>{formatQuantity(triangle.integral/triangle.area,field.unit,5)}</b></div>
                    <div className="metric">Integral <b>{formatIntegral(triangle.integral,field.unit,2)}</b></div>
                    {triangle.flux!==undefined && <div className="metric">Signed flux <b>{formatIntegral(triangle.flux,field.unit,2)}</b></div>}
                  </Group>}
                  {sliceTotal && field && <Group name="Full slice" help="The mean uses the displayed triangle samples. Signed flux uses cell vectors dotted with the positive plane normal.">
                    <div className="metric">Area <b>{numeric(sliceTotal.area)} µm²</b></div>
                    <div className="metric">Mean <b>{sliceTotal.area ? formatQuantity(sliceTotal.integral / sliceTotal.area, field.unit, 5) : "—"}</b></div>
                    <div className="metric">Integral <b>{formatIntegral(sliceTotal.integral, field.unit, 2)}</b></div>
                    {sliceTotal.flux !== undefined && <div className="metric">Signed flux
                      <b>{formatIntegral(sliceTotal.flux, field.unit, 2)}</b>
                    </div>}
                  </Group>}
                  {areaSelection && field && <Group name="Slice region" help="Area and integral over the selected rectangle clipped to the displayed slice.">
                    <div className="metric">Area <b>{numeric(areaSelection.area)} µm²</b></div>
                    <div className="metric">Mean <b>{areaSelection.area?numeric(areaSelection.average):"—"} {field.unit}</b></div>
                    <div className="metric">Integral <b>{numeric(areaSelection.integral)} {field.unit} · µm²</b></div>
                    <button onClick={()=>outline(null)}>Clear region</button>
                  </Group>}
                  {field && <Integrals key={"integrals-"+run.id} p={p} r={result} field={field} region={region}
                    select={region=>changeSavedRegion({run:run.id,region})} />}
        </section>
      }}/>}
  </>;
}
