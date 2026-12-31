import { ChannelPaths } from "./SheathView";
import { Swipe } from "./ResultTools";
import { ScaleRange } from "./ScaleRange";
import { Lab } from "./lab";
import { title, numeric } from "./model";
import { Drawing } from "./drawing";
import type { usePlanarWorkspace } from "./workspace";

type Props = ReturnType<typeof usePlanarWorkspace>["PlanarCanvas"];

export function PlanarCanvas({ state }: { state: Props }) {
  const {
    message,
    alternate, active, current, result, representation, bounds, p, field, map, compare, swipe, runId, view,
    focus, reference, timeMs, refMs, timeline, timeNs, designListener, referenceFrame, index, cell,
    mapLayers, smoothMap, contourLabels, scaleBar, contours, profile, placingProbe, path, drawPath, mode, setContext,
    ids, pick, edge, choose, highlight, inspect, target, setRegion, measuring, read, node, setDimension, fit, tool,
    snap, light, zoom, other, low, high, useLog, grid, labels, outlines, vectors, texture, flowLines, vector,
    setMeasurement, drawer, openDrawer, zoomTo, point, vertical, overlay, busy, singleSolve, update, probe,
    locked, tools, measure, setTool, previous, limits
  } = state;
  return <>
    {alternate && active && representation==="Paths" && result?.channel?.z && <ChannelPaths frames={state.frames} name={p.name} fail={message} cells={result.cells} vertices={result.points} channel={result.channel} frame={index} width={p.w} height={p.h} depth={p.flow!.depth}/>}
    {alternate && active && representation!=="Paths" && current && result && <Lab frames={state.frames} animated={state.animated} vectorField={state.vectorField} style={representation==="Phase"?"Phase":"Surface"} limits={current.unit==="rad" || current.name.startsWith("Mode ") ? [low,high] : bounds} p={p} data={result} field={field} map={map} />}
    <div data-result-field={view==="result"?current?.name:undefined} hidden={alternate} className={"plots " + (compare ? swipe?"paired swiping":"paired" : "")}>
      {compare && swipe && <Swipe key={runId}/>}
      {(compare ? [false, true] : [false]).map((ref) => (
        <div key={String(ref)} className="viewport">
          {mode==="Geometry" && !p.items.length && view==="design" && !p.flow && !p.equations && !locked && !busy && tool==="select" && !measuring && (
            <div className="first-region">
              <svg width="66" height="46" viewBox="0 0 66 46" fill="none" stroke="currentColor">
                <rect x="3" y="3" width="60" height="40" rx="4" strokeDasharray="4 3"/>
                <rect x="14" y="13" width="26" height="20" rx="2" fill="currentColor" fillOpacity=".12"/>
                <circle cx="43" cy="23" r="10" fill="currentColor" fillOpacity=".18"/>
              </svg>
              <strong>Draw your first region</strong>
              <span>Choose a shape, then click or drag on the canvas.</span>
              <div>{(["rectangle","circle","polygon"] as const).map(id=>{
                const Icon=tools[id];
                return <button key={id} aria-label={"Draw first " + title(id).toLowerCase()} onClick={()=>{measure(false);setTool(id);message("")}}><Icon size={16}/>{title(id)}</button>
              })}</div>
            </div>
          )}

          {view === "result" && (compare || focus) && (
            <div className="run-label">
              {ref ? "Reference" : "Run"} {ref ? reference!.run : runId}{" "}
              {compare && " · " + (ref ? reference!.project.name : p.name)}
              {compare && timeMs !== undefined && (!ref || refMs !== undefined) && " · " + numeric(ref ? refMs! : timeMs) + " ms"}
              {compare && (ref ? reference?.data.timeline : timeline) && " · " + numeric(ref ? (reference!.timeNs ?? reference!.data.timeline!.duration) : timeNs!) + " ns"}
            </div>
          )}
          <Drawing
            preview={candidate=>designListener.current?.(candidate)}
            channelFrame={ref ? referenceFrame : index}
            meshRegion={view==="mesh" ? target : undefined}
            integralLabel={!ref && view==="result" && drawer==="Integrals" && state.measurement.run===runId
              ? state.measurement.label : undefined}
            selectedCell={cell}
            smoothMap={smoothMap && current?.unit!=="rad"}
            mapLayers={mapLayers}
            contourLabels={contourLabels}
            scaleBar={scaleBar}
            contours={contours}
            profile={profile}
            placingProbe={placingProbe}
            path={profile ? path : null}
            drawPath={drawPath}
            materialsOnly={mode === "Materials"}
            dropMaterial={!busy && !p.equations && !p.flow ? (from,to)=>{
              const material = from===-1 ? p.bg : p.items[from]?.mat;
              if(!material || !p.items[to] || p.items[to].locked) return;
              state.edit(d=>{d.items[to].mat={...structuredClone(material),q:d.items[to].mat.q}});
              pick([to],false);
            } : undefined}
            context={mode === "Geometry" ? (x,y) => setContext([Math.max(0, Math.min(innerWidth-190,x)),Math.max(0, Math.min(innerHeight-210,y))]) : undefined}
            ids={ids}
            pick={pick}
            face={edge}
            revealPhysics={() => state.setPanelOpen(true, "Physics")}
            edge={(i) => {
              if (p.equations || (!p.physics.heat && !p.physics.optical && p.physics.electric === "off")) return;
              choose("boundary");
              if (p.physics.heat || p.physics.electric !== "off") highlight(i);
            }}
            inspect={(i) => {
              inspect(i);
              if (result && i >= 0) setRegion(result.labels[i] - 1);
            }}
            measure={measuring}
            distance={read}
            editDimension={(key,x,y) => {
              if (typeof node === "number") setDimension({index:node,key,x,y});
            }}
            key={fit}
            active={active && !alternate}
            project={ref ? reference!.project : p}
            selected={node}
            view={view}
            tool={tool}
            snap={snap}
            light={light}
            zoom={zoom}
            fieldIndex={ref ? other : field}
            data={ref ? reference!.data : result}
            reference={ref}
            palette={map}
            low={low}
            high={high}
            log={useLog}
            grid={grid}
            labels={labels}
            outlines={outlines}
            vectors={vectors}
            texture={texture}
            streamlines={flowLines && !!vector}
            seeding={state.seeding}
            selectRegion={i=>{
              setMeasurement({run:runId,label:i});
              if(drawer!=="Probes")openDrawer("Integrals");
            }}
            zoomTo={zoomTo}
            paired={compare}
            point={point}
            vertical={vertical}
            showMesh={overlay} {...state.meshStyle}
            busy={busy && !singleSolve.current}
            commit={update}
            select={choose}
            probe={v=>{probe(v);if(!profile)openDrawer("Probes")}}
            message={message}
            cancel={() => setTool("select")}
          />
        </div>
      ))}

    </div>
      {!alternate && view==="result" && current && <ScaleRange key={field} values={current.values} reference={previous?.values}
        low={low} high={high} log={useLog} palette={map} unit={current.unit} set={limits} manual={!!bounds} reset={()=>limits(null)}/>}
  </>;
}
