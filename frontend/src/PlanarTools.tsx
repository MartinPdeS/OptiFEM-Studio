import { StudioTools } from "./StudioBar";
import { dimensionInput, bindDimension } from "./geometry";
import { Options } from "./options";
import {
  X, Wind, MoveUpRight, Map as MapIcon, Mountain, Waves, Grid2X2, Magnet, SlidersHorizontal,
  ScanLine,
} from "lucide-react";
import { Tool, title } from "./model";
import { Palette, palettes } from "./analysis";
import { Check } from "./controls";
import type { usePlanarWorkspace } from "./workspace";

type Props = ReturnType<typeof usePlanarWorkspace>["PlanarTools"];

export function PlanarTools({ state }: { state: Props }) {
  const {
    dimension, node, mode, p, setDimension, message, edit, context, ids, setContext, go, duplicate,
    locked, open, remove, active, toolbar, view, tools, tool, measure, setTool, snap, snapping, result,
    focus, field, setField, compare, surfaceSupport, phaseAvailable, alternate, display, representation,
    vector, current, vectors, arrows, texture, flowLines, showFlow, overlay, setOverlay, setTexture, map,
    palette, recolor, low, high, useLog, setLog, log, outlines, outline, smoothMap, smooth, contours,
    contour, contourLabels, showLabels, scaleBar, showBar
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
    <StudioTools target={active && mode === "Geometry" ? toolbar : null}>
    <div
      className="tools" data-results={view==="result" || undefined} data-geometry={mode === "Geometry"}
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
          <div className="grow" />
          <button
            className={snap ? "active" : ""}
            aria-pressed={snap}
            data-help="Snap to the grid and polygon targets · Hold Alt to bypass"
            onClick={() => snapping(!snap)}
          >
            <Magnet />
            Snap
          </button>
        </>
      ) : view === "mesh" ? null : (
        result && (
          <>
            {focus && (
              <Options
                label="Field"
                id={active ? "field" : undefined}
                value={field}
                onPick={(nextValue) => setField(+nextValue)}
              >
                {result.fields.map((f, i) => (
                  <option key={f.name} value={i}>
                    {f.name}
                  </option>
                ))}
              </Options>
            )}
            {!compare && (surfaceSupport || phaseAvailable || result?.channel?.z) && <div className="result-group view-choices" role="group" aria-label="Field view">
              <button aria-label="Map" aria-pressed={!alternate} data-help="Inspect the solved cells and place probes on the cross section." onClick={()=>display("Map")}><MapIcon/><span>Map</span></button>
              {surfaceSupport && <button aria-label="Surface" aria-pressed={representation==="Surface"} data-help="Plot field values as height. Drag to rotate the surface." onClick={()=>display("Surface")}><Mountain/><span>Surface</span></button>}
              {result?.channel?.z && <button aria-label="3D paths" aria-pressed={representation==="Paths"} data-help="Orbit the channel and follow particle trajectories at the selected time." onClick={()=>display("Paths")}><Wind/><span>3D paths</span></button>}
              {phaseAvailable && <button aria-label="Vectors" aria-pressed={representation==="Phase"} data-help="Animate the selected mode’s transverse electric or magnetic field." onClick={()=>display("Phase")}><Waves/><span>Vectors</span></button>}
            </div>}
            {!alternate && <>
              <div className="result-group overlays" role="group" aria-label="Field overlays">
                {vector && <>
                  <button aria-label={current?.planar?"Arrows":vector.name+" arrows"} aria-pressed={vectors}
                    data-help={"Show "+vector.name.toLowerCase()+" direction and relative strength."} onClick={()=>arrows(!vectors)}>
                    <MoveUpRight/><span>Arrows</span>
                  </button>
                  <button aria-label={texture?"Flow texture":"Streamlines"} aria-pressed={flowLines}
                    data-help={texture?"Show field orientation as a texture.":"Trace the vector field. Motion indicates direction only."} onClick={()=>showFlow(!flowLines)}>
                    <Wind/><span>{texture?"Texture":"Streamlines"}</span>
                  </button>
                </>}
                <button aria-label="Mesh overlay" data-help="Show triangle edges over the field." aria-pressed={overlay} onClick={()=>setOverlay(!overlay)}>
                  <Grid2X2/><span>Mesh</span>
                </button>
              </div>
              <button className="plot-trigger" popoverTarget={active ? "plot-settings" : undefined} aria-label="Plot settings"
                data-help="Set the color scale, interpolation, contours and display style."><SlidersHorizontal /></button>
            </>}
          </>
        )
      )}
    </div>
    </StudioTools>
    {active && view === "result" && current && (
      <div popover="auto" role="dialog" aria-label="Plot settings" id="plot-settings">
        <div className="spread">
          <strong>Plot settings</strong>
          <button popoverTarget="plot-settings" popoverTargetAction="hide" aria-label="Close plot settings">
            <X />
          </button>
        </div>
        {vector && <Options label="Flow style" caption="Flow style" value={texture?"texture":"lines"} onPick={v=>{setTexture(v==="texture");showFlow(true)}}>
          <option value="lines">Lines</option><option value="texture">Texture</option>
        </Options>}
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
            <button
              aria-label="Show material interfaces"
              aria-pressed={outlines}
              onClick={() => outline(!outlines)}
            >
              <ScanLine />
            </button>
          <div data-help="Area-weighted interpolation within each material. Probes and exports retain cell samples.">
            <Check label="Smooth within materials" value={smoothMap} onChange={smooth} />
          </div>
          <Check label={smoothMap ? "Isolines" : "Cell contours"} value={contours} onChange={contour} />
          {smoothMap && contours && <Check label="Label isolines" value={contourLabels} onChange={showLabels}/>}
          <Check label="Scale bar" value={scaleBar} onChange={showBar} />
        </div>
      </div>
    )}
  </>;
}
