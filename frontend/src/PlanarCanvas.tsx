import { ChannelPaths } from "./SheathView";
import { Swipe } from "./ResultTools";
import { ScaleRange } from "./ScaleRange";
import { Lab } from "./lab";
import { numeric } from "./model";
import { Drawing } from "./drawing";
import type { usePlanarWorkspace } from "./workspace";

type Props = ReturnType<typeof usePlanarWorkspace>["PlanarCanvas"];

export function PlanarCanvas({ state }: { state: Props }) {
  const {
    message,
    alternate, active, current, result, representation, bounds, p, field, map, compare, swipe, runId, view,
    focus, reference, timeMs, refMs, timeline, timeNs, designListener, referenceFrame, index, cell,
    smoothMap, contourLabels, scaleBar, contours, profile, placingProbe, path, drawPath, mode, setContext,
    ids, pick, edge, choose, highlight, inspect, target, setRegion, measuring, read, node, setDimension, fit, tool,
    snap, light, zoom, other, low, high, useLog, grid, labels, outlines, vectors, texture, flowLines, vector,
    setMeasurement, drawer, openDrawer, zoomTo, point, vertical, overlay, busy, singleSolve, update, probe,
    setTool, previous, limits
  } = state;
  return <>
    {alternate && active && representation==="Paths" && result?.channel?.z && <ChannelPaths cells={result.cells} vertices={result.points} channel={result.channel} frame={index} width={p.w} height={p.h} depth={p.flow!.depth}/>}
    {alternate && active && representation!=="Paths" && current && result && <Lab style={representation==="Phase"?"Phase":"Surface"} limits={current.unit==="rad" || current.name.startsWith("Mode ") ? [low,high] : bounds} p={p} data={result} field={field} map={map} />}
    <div hidden={alternate} className={"plots " + (compare ? swipe?"paired swiping":"paired" : "")}>
      {compare && swipe && <Swipe key={runId}/>}
      {(compare ? [false, true] : [false]).map((ref) => (
        <div key={String(ref)} className="viewport">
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
            selectedCell={cell}
            smoothMap={smoothMap && current?.unit!=="rad"}
            contourLabels={contourLabels}
            scaleBar={scaleBar}
            contours={contours}
            profile={profile}
            placingProbe={placingProbe}
            path={profile ? path : null}
            drawPath={drawPath}
            materialsOnly={mode === "Materials"}
            context={mode === "Geometry" ? (x,y) => setContext([Math.max(0, Math.min(innerWidth-190,x)),Math.max(0, Math.min(innerHeight-210,y))]) : undefined}
            ids={ids}
            pick={pick}
            face={edge}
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
            selectRegion={i=>{
              setMeasurement({run:runId,label:i});
              if(drawer!=="Probes")openDrawer("Integrals");
            }}
            zoomTo={zoomTo}
            paired={compare}
            point={point}
            vertical={vertical}
            showMesh={overlay}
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
