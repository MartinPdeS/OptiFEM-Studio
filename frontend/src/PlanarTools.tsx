import { PlotIcon, PlotRange } from "./PlotGallery";
import { ContourIntervals } from "./ContourIntervals";
import { RotateCcw } from "lucide-react";
import { PlotChoice, ResultSlot } from "./ResultsPanel";
import { LayerControl } from "../vendor/scientific-studio/views";
import { GeometryButton } from "../vendor/scientific-studio/components";
import { MeshStyleEditor } from "./MeshStyle";
import { dimensionInput, bindDimension } from "./geometry";
import { Options } from "./options";
import {
  Wind, MoveUpRight, ScanLine, Grid2X2,

} from "lucide-react";
import { Tool, title } from "./model";
import { Palette, palettes } from "./analysis";
import { Check } from "./controls";
import type { usePlanarWorkspace } from "./workspace";

type Props = ReturnType<typeof usePlanarWorkspace>["PlanarTools"];

export function PlanarTools({ state }: { state: Props }) {
  const {
    dimension, node, mode, p, setDimension, message, edit, context, ids, setContext, go, duplicate,
    locked, open, remove, active, view, tools, tool, measure, setTool, snap, snapping, result,
    compare, surfaceSupport, phaseAvailable, alternate, display, representation,
    vector, current, vectors, arrows, texture, flowLines, showFlow, overlay, setOverlay, setTexture, map,
    palette, recolor, low, high, useLog, setLog, log, outlines, outline, smoothMap, smooth, contours,
    mapLayers, styleLayers, contour, contourLabels, showLabels, scaleBar, showBar
  } = state;
  return <>
    {dimension && node === dimension.index && mode === "Geometry" && p.items[dimension.index] &&
      <label className="dimension-editor" style={{left:Math.max(4,Math.min(innerWidth-162,dimension.x-72)),top:Math.max(4,Math.min(innerHeight-44,dimension.y-20))}}>
        <input autoFocus aria-label="Edit dimension" defaultValue={p.items[dimension.index][dimension.key]}
          onFocus={e=>e.target.select()} onBlur={()=>setDimension(null)}
          onKeyDown={e=>{
            e.stopPropagation();
            if (e.key==="Escape") setDimension(null);
            if (e.key!=="Enter") return;
            let input;
            try {
              input = dimensionInput(e.currentTarget.value, p.parameters);
            } catch (error) {
              message((error as Error).message);
              return;
            }
            const { value, source } = input;
            const shape=p.items[dimension.index];
            const horizontal = p.w-2*Math.abs(shape.x), vertical = p.h-2*Math.abs(shape.y);
            const limit = shape.kind==="circle" ? Math.min(horizontal,vertical) : dimension.key==="w" ? horizontal : vertical;
            if (!(value>=1e-6 && value<=limit)) {
              message("Enter a positive length inside the domain.");
              return;
            }
            edit(d=>{
              const item=d.items[dimension.index];
              if (source) bindDimension(d, dimension.index, "size", dimension.key === "w" ? 0 : 1, source);
              item[dimension.key]=value;
              if(item.kind==="circle")item.h=value;
            });
            setDimension(null);
          }}/>µm
      </label>}
    {context && mode === "Geometry" && ids.length > 0 && <div className="region-menu" role="group" aria-label="Region actions"
      style={{left:context[0],top:context[1]}}
      onBlur={e=>{if (!e.currentTarget.contains(e.relatedTarget)) setContext(null)}}
      onKeyDown={e=>{if(e.key==="Escape"){e.stopPropagation();setContext(null)}}}>
      <button autoFocus onClick={()=>{setContext(null);go("Materials")}}>Assign material</button>
      <button onClick={()=>{setContext(null);go("Mesh")}}>Local refinement</button>
      <button onClick={()=>{setContext(null);duplicate()}}>Duplicate</button>
      <button disabled={locked} onClick={()=>{setContext(null);open("Array")}}>Create array</button>
      <button disabled={locked} onClick={()=>{setContext(null);remove()}}>Delete</button>
    </div>}
    <ResultSlot name="display"><div
      className={mode === "Geometry" ? "tools studio-tool-dock" : view === "result" ? "tools result-modes" : "tools"} data-results={view==="result" || undefined} data-dock={mode === "Geometry"}
      hidden={view === "mesh" || (view === "design" && mode !== "Geometry")}
      role="group"
      aria-label="Canvas tools"
    >
      {view === "design" && mode !== "Geometry" ? null : view === "design" ? (
        <>
          {(Object.keys(tools) as Tool[]).map((id, i) => {
            const Icon = tools[id];
            return (
              <button
                key={id}
                data-action={id}
                data-help={
                  title(id) +
                  " (" +
                  "VRCEPH"[i] +
                  ") · " +
                  (id === "select"
                    ? "Click a region to edit it. Shift-click to extend the selection."
                    : id === "polygon"
                      ? "Click vertices, then click the first point to close."
                      : id === "pan"
                        ? "Drag the canvas to pan."
                        : "Drag to draw or click once to place.")
                }
                aria-label={title(id)}
                className={(tool === id ? "active " : "") + id}
                onClick={() => {
                  measure(false);
                  setTool(id);
                  message("");
                }}
              >
                <Icon />
                {id !== "pan" && <span>{title(id)}</span>}
              </button>
            );
          })}
          <GeometryButton name="Snap" pressed={snap} onClick={() => snapping(!snap)}
            help="Snap to the grid and polygon targets · Hold Alt to bypass" />
        </>
      ) : view === "mesh" ? null : (
        result && (
          <>
            <div className="result-group view-choices" role="group" aria-label="Field view">
              <PlotChoice label="Map" icon={<PlotIcon label="Map" palette={map}/>} active={!alternate}
                help="Inspect solved cells and place probes on the cross section."
                select={()=>display("Map")}/>
              <PlotChoice label="Surface" icon={<PlotIcon label="Surface" palette={map}/>} active={!compare && representation==="Surface"}
                unavailable={compare ? "Exit comparison to use a surface." : !surfaceSupport ? "Surface plots require WebGL 2." : undefined}
                help="Plot field values as height. Drag to rotate the surface." select={()=>display("Surface")}/>
              <PlotChoice label="3D paths" icon={<PlotIcon label="3D paths" palette={map}/>} active={!compare && representation==="Paths"}
                unavailable={compare ? "Exit comparison to view paths." : !result.channel?.z ? "Requires particle trajectories with depth data." : undefined}
                help="Orbit the channel and follow particle trajectories." select={()=>display("Paths")}/>
              <PlotChoice label="Vectors" icon={<PlotIcon label="Vectors" palette={map}/>} active={!compare && representation==="Phase"}
                unavailable={compare ? "Exit comparison to view vectors." : !phaseAvailable ? "Requires an optical mode with transverse field components." : undefined}
                help="Animate the selected mode’s transverse field." select={()=>display("Phase")}/>
            </div>
            {!alternate && <ResultSlot name="overlays">
              <div className="result-group overlays" role="group" aria-label="Field overlays">
                {vector && <>
                  <button aria-label={current?.planar?"Arrows":vector.name+" arrows"} aria-pressed={vectors}
                    data-help={"Show "+vector.name.toLowerCase()+" direction and relative strength."} onClick={()=>arrows(!vectors)}>
                    <MoveUpRight/><span>Arrows</span>
                  </button>
                  <button aria-label={texture?"Flow texture":"Streamlines"} aria-pressed={flowLines}
                    data-help={texture?"Show field orientation as a texture.":"Trace the vector field. Motion indicates direction only."} onClick={()=>{if (!flowLines && !texture) arrows(false); showFlow(!flowLines)}}>
                    <Wind/><span>{texture?"Texture":"Streamlines"}</span>
                  </button>
                </>}
                <button aria-label="Contours" aria-pressed={contours} onClick={()=>contour(!contours)}>
                  <ScanLine/><span>Contours</span>
                </button>
                <button aria-label="Mesh overlay" data-help="Show triangle edges over the field." aria-pressed={overlay} onClick={()=>setOverlay(!overlay)}>
                  <Grid2X2/><span>Mesh</span>
                </button>
              </div>
            </ResultSlot>}
          </>
        )
      )}
    </div></ResultSlot>
    {active && view==="result" && current && !compare && <ResultSlot name="reset">
      <button type="button" className="plot-reset" onClick={state.resetPhysicsPlot}
        data-help="Show the recommended field and color scale for this physics."><RotateCcw size={14}/>Physics defaults</button>
    </ResultSlot>}
    {active && view === "result" && current && !alternate && (
      <ResultSlot name="appearance"><div id="plot-settings">
        <details className="plot-colors"><summary>
          <PlotRange name={current.name} unit={current.unit} palette={map} low={low} high={high}
            manual={!!state.bounds} mapping={useLog?"Log":"Linear"}/>
        </summary>
        <div className="group color-controls">
            <label
              className="palette-picker"
              data-help="Auto chooses a palette for the field. Signed values use a balanced scale."
            >
              <span
                aria-hidden="true"
                style={{ background: "linear-gradient(90deg, " + palettes[map].join(",") + ")" }}
              />
              <select
                className="palette"
                aria-label="Color map"
                value={palette}
                onChange={(e) => recolor(e.target.value as Palette | "Auto")}
              >
                {["Auto", ...Object.keys(palettes)].map((k) => (
                  <option value={k} key={k}>
                    {k === "Auto" ? "Auto · " + map : k}
                  </option>
                ))}
              </select>
            </label>
            <button
              disabled={low < 0 || low === high}
              aria-pressed={useLog}
              aria-label="Logarithmic color scale · six decades"
              onClick={() => setLog(!log)}
            >
              Log
            </button>
          <div data-help="Area-weighted interpolation within each material. Probes and exports retain cell samples.">
            <Check label="Smooth within materials" value={smoothMap} onChange={smooth} />
          </div>
          <Check label="Scale bar" value={scaleBar} onChange={showBar} />
        </div>
        </details>
          <details className="map-layers"><summary>Layers
            <small>{[outlines && "Interfaces",contours && "Contours",overlay && "Mesh"].filter(Boolean).join(" · ") || "Off"}</small>
          </summary>
            <LayerControl label="Material interfaces" visible={outlines} toggle={outline}
              opacityLabel="Interface opacity" opacity={mapLayers.interfaces} fade={interfaces=>styleLayers({...mapLayers,interfaces})}/>
            <LayerControl label={smoothMap?"Isolines":"Cell contours"} visible={contours} toggle={contour}
              opacityLabel="Contour opacity" opacity={mapLayers.contours} fade={contours=>styleLayers({...mapLayers,contours})}>
              <ContourIntervals value={mapLayers.intervals} change={intervals=>styleLayers({...mapLayers,intervals})}/>
              {smoothMap && <Check label="Label isolines" value={contourLabels} onChange={showLabels}/>}
            </LayerControl>
            {outlines && contours && <label>On top<select value={mapLayers.contoursFirst?"interfaces":"contours"}
              onChange={event=>styleLayers({...mapLayers,contoursFirst:event.target.value==="interfaces"})}>
              <option value="interfaces">Interfaces</option><option value="contours">Contours</option>
            </select></label>}
            {overlay && <MeshStyleEditor planar value={state.meshStyle} change={state.styleMesh}/>}
            {vector && <Options label="Flow style" caption="Flow style" value={texture?"texture":"lines"} onPick={v=>{setTexture(v==="texture");if(v==="lines") arrows(false);showFlow(true)}}>
              <option value="lines">Lines</option><option value="texture">Texture</option>
            </Options>}
          </details>
      </div></ResultSlot>
    )}
  </>;
}
