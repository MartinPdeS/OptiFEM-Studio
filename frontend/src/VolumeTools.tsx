import {
  Ruler, ScanLine, SlidersHorizontal, X, MousePointer2, Move3d, Scaling, RotateCw, Magnet, Box,
  Waypoints, BetweenHorizontalStart,
} from "lucide-react";
import { MeshStyleEditor } from "./MeshStyle";
import { palettes } from "./fieldScale";
import { PlaneControl } from "./plane";
import { contactNames } from "./project3";
import { Check, NumberBox, Choice } from "./controls";
import { defaultMaximumMarker, views } from "./volumeView";
import type { useVolumeWorkspace } from "./volume";

type Props = ReturnType<typeof useVolumeWorkspace>["VolumeTools"];

export function VolumeTools({ state }: { state: Props }) {
  const {
    mode, hasTools, presentation, current, multi, measuring, tool, measure, changeTool, snap,
    snapping, showAssembly, boundaries, activeContact, layers, scope, meshDisplays, quality,
    qualityMode, field, motion, reference, p, flow, fieldViews, view, pick, result, range, logarithm, wave,
    show, viewing, options, areaTool, selectArea, setPlacingProbe, traceSegment, displayStyle,
    direction,setDirection,shade,setShade,inspectPart,setInspectPart,setDimensionLabels,dimensionLabels,setDisplayStyle, spread, separate, opacity, fade, cut, clip, signed, configure, min, max, imaginary,
    phase, playPhase, setPhase, companion, method, isolines, delta, pair, hasLines, probes, seeded, surface,
    supportsSampling, diagnostic, quadratic, setSampling, rawField, boxed, useLog, extent
  } = state;
  return <>
    <div className="v-tools" data-dock={mode === "Geometry" || mode === "Mesh"} data-results={mode==="Results" || undefined} hidden={!hasTools || (mode==="Geometry"&&presentation)}>
      {mode === "Geometry" && (
        <fieldset className="cad-tools" disabled={presentation}>
          {(["select", "translate", "scale", "rotate"] as const).map((t, i) => {
            if (i > 0 && (!current || multi >= 0 || (i === 3 && !["box", "extrusion"].includes(current.kind)))) return null;
            const Icon = [MousePointer2, Move3d, Scaling, RotateCw][i];
            return (
              <button
                key={t}
                aria-label={["Select", "Move", "Scale", "Rotate Z"][i]}
                data-help={
                  [
                    "Hide the handles. Select a solid to show its move arrows. Shift-click a second layer to combine.",
                    "Drag an arrow to move. Click a face and drag to resize. Shift + Ctrl or ⌘ drag extrudes a box face. Alt-drag copies.",
                    "Drag a handle or double-click a dimension to type its size.",
                    "Rotate a box or extrusion around the z axis.",
                  ][i]
                }
                aria-pressed={!measuring&&tool === t}
                onClick={() => {measure(false);changeTool(t)}}
              >
                <Icon />
                {["Select", "Move", "Scale", "Rotate Z"][i]}
              </button>
            );
          })}
          <button
            aria-pressed={snap}
            data-help="Align centres and bounding faces with other solids or the domain. Snap measurements to box corners and edge midpoints."
            onClick={() => snapping(!snap)}
          >
            <Magnet />
            Snap
          </button>
          {current && <button aria-label="Show dimensions" aria-pressed={dimensionLabels} data-help="Show selected dimensions. Double-click an unbound value to edit it." onClick={()=>setDimensionLabels(!dimensionLabels)}><BetweenHorizontalStart/></button>}
          <button aria-pressed={measuring} data-help="Pick two points for distance. A third gives the angle at the second point and triangle area. Escape ends measurement."
            onClick={()=>measure(!measuring)}><Ruler/>Measure</button>
          <button data-help="Inspect a STEP file, check overlaps, test touching parts or export STEP. Interface tests need the CAD and SciPy extras." onClick={()=>showAssembly(true)}><Box/>Assembly</button>
        </fieldset>
      )}
      {boundaries && (
        <span>Assign {contactNames[activeContact].toLowerCase()} · {layers[scope - 1]?.name ?? "Domain"}</span>
      )}
      {mode === "Mesh" &&
        (Object.keys(meshDisplays) as (keyof typeof meshDisplays)[]).map((key) => (
          <button key={key} aria-pressed={quality === key} onClick={() => qualityMode(key)}>
            {meshDisplays[key]}
          </button>
        ))}
      {mode === "Results" &&
        field && <div className="result-group view-choices" role="group" aria-label="Field view">{views
          .slice(2)
          .filter((v) => (v !== "Deformation" || (motion && !reference)) && (v !== "Streamlines" || (flow && !reference)))
          .map((v) => {
            const [Icon,help] = fieldViews[v];
            return (
            <button
              key={v} aria-label={v} data-help={help}
              aria-pressed={view === v}
              onClick={() => {
                if (v==="Deformation") {
                  pick(result!.fields.findIndex(f=>f.name==="Displacement"));
                  range(false);
                  logarithm(false);
                }
                if (v === "Streamlines" && !field.vectors) {
                  const vector = wave
                    ? (result!.fields.find((f) => f.name === "Power flow" && f.vectors) ?? flow)
                    : flow;
                  pick(result!.fields.indexOf(vector!));
                  range(false);
                  logarithm(false);
                }
                show(v);
              }}
            >
              <Icon/><span>{v}</span>
            </button>
            );
          })}</div>}
        {mode==="Results" && viewing && view==="Slice" && !options.cross && <button aria-label="Measure slice region" data-help="Drag a rectangle across the 3D slice to calculate area, mean and integral."
          aria-pressed={areaTool} onClick={()=>{selectArea(!areaTool);setPlacingProbe(false);traceSegment([])}}><ScanLine/></button>}
      <span className="grow" />
      {viewing && field && (
        <button
          className="plot-trigger"
          popoverTarget="plot-settings"
          aria-label="Plot settings"
          data-help="Adjust the color scale and options for this view."
        >
          <SlidersHorizontal />
        </button>
      )}
    </div>
    {mode==="Geometry"&&presentation&&<div className="display-tools" popover="auto" id="assembly-display" role="dialog" aria-label="Assembly appearance">
      <div className="spread"><strong>Assembly appearance</strong><button popoverTarget="assembly-display" aria-label="Close appearance"><X/></button></div>
      <Choice label="Style" choices={{Presentation:"Presentation",Publication:"Publication"}} value={displayStyle} onChange={setDisplayStyle}/>
      {layers.length>1&&<label>Explode<input type="range" min={0} max={1} step={.01} value={spread} onChange={e=>separate(+e.target.value)}/></label>}
      {layers.length>1&&spread>0&&<Choice label="Explosion direction" value={direction} choices={{X:"X",Y:"Y",Z:"Z",Radial:"Radial"}} onChange={setDirection}/>}
      <label>Opacity<input type="range" min={.1} max={1} step={.01} value={opacity} onChange={e=>fade(+e.target.value)}/></label>
      {current&&layers.length>1&&<label><input type="checkbox" checked={inspectPart} onChange={e=>setInspectPart(e.target.checked)}/>Isolate selection</label>}
      <label data-help="Ambient occlusion adds shadows near contacting surfaces on supported GPUs."><input type="checkbox" checked={shade} onChange={e=>setShade(e.target.checked)}/>Contact shadows</label>
      <label>Cut Z<input type="range" min={0} max={1} step={.01} value={cut} onChange={e=>clip(+e.target.value)}/></label>
    </div>}
    {viewing && field && (
      <div popover="auto" role="dialog" aria-label="Plot settings" id="plot-settings">
        <div className="spread">
          <strong>Plot settings</strong>
          <button popoverTarget="plot-settings" popoverTargetAction="hide" aria-label="Close plot settings">
            <X />
          </button>
        </div>
        <div className="group">
          <label>Figure legend<input aria-label="Figure legend" maxLength={70} placeholder={field.name} value={options.legendField===field.name ? options.legendTitle??"" : ""} onChange={e=>configure({...options,legendTitle:e.target.value,legendField:field.name})}/></label>
          {!signed && (
            <label>
              Color scale
              <select
                aria-label="Color scale"
                value={options.palette}
                onChange={(e) => configure({ ...options, palette: e.target.value })}
              >
                {["Auto", ...Object.keys(palettes)].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          )}
          {view !== "Streamlines" && view !== "Deformation" && min < max && <label>Domain maximum
            <input type="checkbox" checked={options.showMax ?? defaultMaximumMarker(view, field.name)} onChange={e=>configure({...options,showMax:e.target.checked})}/>
          </label>}
          {imaginary && <label>Phase · {phase}°<input aria-label="Phase angle" type="range" min="0" max="359" value={phase}
              onChange={event=>{playPhase(false);setPhase(+event.target.value)}}/></label>}
          {view === "Slice" && <>
            {!companion && <label data-help="Inspect the same cutting plane face-on. Shift-drag to move both views.">
              Linked section<input type="checkbox" checked={!!options.linked} onChange={e=>configure({...options,linked:e.target.checked})}/>
            </label>}
            {method !== "raw" && <label>Isolines<input type="checkbox" checked={isolines} onChange={e=>configure({...options,isolines:e.target.checked})}/></label>}
            {isolines && <label>Label isolines<input type="checkbox" checked={!!options.contourLabels} onChange={e=>configure({...options,contourLabels:e.target.checked})}/></label>}
            {flow && (!delta || pair) && <label>{flow.name} lines<input type="checkbox" checked={!!options.sliceFlow} onChange={e=>configure({...options,sliceFlow:e.target.checked})}/></label>}
          </>}
          {view==="Volume" && <>
            <div className="spread"><strong>Opacity weights</strong><button onClick={()=>configure({...options,transfer:undefined})}>Reset</button></div>
            {["Low","Middle","High"].map((label,i)=><label key={label} data-help="Adjust relative opacity at the threshold, midpoint and upper limit. Colors follow the selected field palette.">
              {label}<input type="range" min={0} max={1} step={.01} value={(options.transfer??[0,.5,1])[i]}
                onChange={event=>{const transfer:[number,number,number]=[...(options.transfer??[0,.5,1])];transfer[i]=+event.target.value;configure({...options,transfer})}}/>
            </label>)}
          </>}
          {view === "Streamlines" && <>
            {field?.name==="Electric field" && <>
              <Check label="Trace positive charges" value={!!options.mobility}
                help="Steady drift from seeds at mobility × field. No inertia, diffusion or space charge. Playback is rescaled."
                onChange={enabled=>configure({...options,mobility:enabled?1e-4:undefined})}/>
              {options.mobility && <NumberBox label="Mobility" unit="m²/(V s)" fixedUnit min={1e-12} max={1e4} value={options.mobility}
                onChange={mobility=>configure({...options,mobility})}/>}
            </>}
            {!(options.mobility && field?.name==="Electric field") && <label data-help="Moving markers show direction only. Their speed has no physical meaning.">Animate direction
              <input type="checkbox" checked={!!options.animate} onChange={e=>configure({...options,animate:e.target.checked})}/>
            </label>}
          </>}
          {view==="Isosurface" && <label data-help="Display two neighboring transparent surfaces around the measured level. Volume statistics use the center threshold.">Three levels<input type="checkbox" checked={!!options.nestedLevels} onChange={e=>configure({...options,nestedLevels:e.target.checked})}/></label>}
          {["Slice","Streamlines","Isosurface"].includes(view) && options.ghost && p.items.length>0 && <label>Shell opacity
            <input aria-label="Shell opacity" type="range" min={0.01} max={0.95} step={0.01} value={options.shellOpacity??(view==="Streamlines" ? 0.18 : 0.16)} onChange={event=>configure({...options,shellOpacity:+event.target.value})}/>
          </label>}
          {["Streamlines","Isosurface"].includes(view) && <label>Transparent solids<input type="checkbox" checked={!!options.ghost} onChange={e=>configure({...options,ghost:e.target.checked})}/></label>}
          {hasLines && !!probes.length && <label data-help="Trace in both directions from each saved probe instead of a uniform seed grid.">
            Seed at probes<input type="checkbox" checked={seeded} onChange={e=>configure({...options,probeSeeds:e.target.checked})}/>
          </label>}
          {hasLines && !seeded &&
            <Choice label="Line density" choices={{4:"Low",6:"Medium",9:"High"}} value={String(options.density??6)}
              onChange={v=>configure({...options,density:+v})}/>}
          {view === "Surface" && !field?.corner && surface && p.items.length === 1 && (
            <button
              aria-pressed={options.local}
              onClick={() => configure({ ...options, local: !options.local })}
              title="Fit color limits to interpolated surface values"
            >
              Surface range
            </button>
          )}
          {view === "Surface" && flow && (!delta || pair) && (
            <button
              aria-pressed={options.paths}
              title={flow.name + " streamlines"}
              onClick={() => configure({ ...options, paths: !options.paths })}
            >
              <Waypoints />
              {flow.name} lines
            </button>
          )}
          {supportsSampling && !diagnostic && field.cellValues && (
            <Choice
              label="Sampling"
              value={method}
              choices={{
                ...(quadratic ? { quadratic: "Quadratic · by material" } : {}),
                material: "By material",
                raw: "Raw elements",
                nodal: "Smooth across all",
              }}
              onChange={(value) => {
                setSampling(value);
                range(false);
                logarithm(false);
              }}
            />
          )}
          {supportsSampling && delta && !pair && rawField?.cellValues && <p>Subtract compares nodal averages.</p>}
          {view === "Slice" && (
            <>
              <label>
                Three planes
                <input
                  type="checkbox"
                  checked={options.cross}
                  disabled={!!options.normal}
                  onChange={(e) => configure({ ...options, cross: e.target.checked })}
                />
              </label>
              {field.vectors && (
                <Choice
                  label="Direction arrows"
                  value={String(options.arrows)}
                  choices={{ 0: "Off", 6: "Sparse", 12: "Normal", 18: "Dense" }}
                  onChange={(v) => configure({ ...options, arrows: +v })}
                />
              )}
            </>
          )}
          {!boxed && ["Slice", "Clip","Volume"].includes(view) && (
            <PlaneControl
              normal={options.normal}
              set={(normal) => configure({ ...options, normal, cross: false })}
            />
          )}
          {["Slice", "Clip", "Surface", "Deformation"].includes(view) && (
            <>
              {view === "Slice" && (
                <label className="check">
                  Transparent solids
                  <input
                    type="checkbox"
                    checked={!!options.ghost}
                    onChange={(event) => configure({ ...options, ghost: event.target.checked })}
                  />
                </label>
              )}
              <label>
                Mesh overlay
                <input
                  type="checkbox"
                  checked={options.overlay}
                  onChange={(e) => configure({ ...options, overlay: e.target.checked })}
                />
              </label>
              {options.overlay && <MeshStyleEditor light={state.light} value={{meshColor:options.meshColor,meshOpacity:options.meshOpacity}}
                change={({meshColor,meshOpacity})=>configure({...options,meshColor,meshOpacity})}/>}
            </>
          )}
          {min > 0 && !signed && (
            <label>
              Log colors
              <input type="checkbox" checked={useLog} disabled={!!extent && extent[0]<=0} onChange={(e) => logarithm(e.target.checked)} />
            </label>
          )}
        </div>
      </div>
    )}
  </>;
}
