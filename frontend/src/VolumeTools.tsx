import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FieldControls, GeometryTools, MeshMetrics } from "../vendor/scientific-studio/components";
import {
  ScanLine, Waves, X,
} from "lucide-react";
import { contactNames } from "./project3";
import { Choice } from "./controls";
import { defaultMaximumMarker } from "./volumeView";
import type { useVolumeWorkspace } from "./volume";

type Props = ReturnType<typeof useVolumeWorkspace>["VolumeTools"];

export function VolumeTools({ state }: { state: Props }) {
  const {
    mode, hasTools, presentation, current, multi, measuring, tool, measure, changeTool, snap,
    snapping, showAssembly, boundaries, activeContact, layers, scope, quality,
    qualityMode, field, motion, reference, p, flow, view, pick, result, range, logarithm, wave,
    show, options, areaTool, selectArea, setPlacingProbe, traceSegment, displayStyle,
    direction,setDirection,shade,setShade,inspectPart,setInspectPart,setDimensionLabels,dimensionLabels,setDisplayStyle, spread, separate, opacity, fade, cut, clip, signed, configure, min, max, imaginary,
    phase, playPhase, setPhase, companion, method, isolines, delta, pair, surface,
    supportsSampling, diagnostic, quadratic, setSampling, rawField, boxed, useLog, extent
  } = state;
  const bar=useRef<HTMLDivElement>(null);
  const [choices,setChoices]=useState<Element|null>(null);
  // FieldControls owns the scrolling group and the responsive icon layout.
  useLayoutEffect(()=>{
    setChoices(state.canWave ? bar.current?.querySelector(".view-choices") ?? null : null);
  },[state.canWave]);
  return <>
    <div ref={bar} data-wavefield={view==="Wavefield" || undefined} className={mode === "Geometry" || mode === "Mesh" ? "v-tools studio-tool-dock" : mode === "Results" ? "v-tools studio-results-bar" : "v-tools"} data-dock={mode === "Geometry" || mode === "Mesh"} data-results={mode==="Results" || undefined} hidden={!hasTools || (mode==="Geometry"&&presentation)}>
      {mode === "Geometry" && (
        <GeometryTools tool={tool} selected={!!current && multi<0} measuring={measuring}
          disabled={presentation} change={changeTool} measure={measure}
          help={{
            select:"Hide handles. Select a solid to show its move arrows. Shift-click a second layer to combine.",
            translate:"Drag an arrow to move. Click a face and drag to resize. Shift + Ctrl or ⌘ drag extrudes a box face. Alt-drag copies.",
            scale:"Drag a handle or double-click a dimension to type its size.",
            rotate:current && ["box","extrusion"].includes(current.kind) ? "Rotate a box or extrusion around the z axis." : undefined,
            measure:"Pick two points for distance. A third gives the angle at the second point and triangle area. Escape ends measurement."
          }}
          snap={{enabled:snap,toggle:()=>snapping(!snap),
            help:"Align centres and bounding faces with other solids or the domain. Snap measurements to box corners and edge midpoints."}}
          dimensions={{enabled:dimensionLabels,toggle:()=>setDimensionLabels(!dimensionLabels),
            help:"Show selected dimensions. Double-click an unbound value to edit it."}}
          assembly={{open:()=>showAssembly(true),
            help:"Inspect a STEP file, check overlaps, test touching parts or export STEP. Interface tests need the CAD and SciPy extras."}}/>
      )}
      {boundaries && (
        <span>Assign {contactNames[activeContact].toLowerCase()} · {layers[scope - 1]?.name ?? "Domain"}</span>
      )}
      {mode==="Mesh" && <MeshMetrics value={quality} change={qualityMode}/>}
      {mode==="Results" && field && <FieldControls
        view={view}
        capabilities={{vectors:!!flow && !reference,displacement:!!motion && !reference,
          log:min>0 && !signed && (!extent || extent[0]>0),asinh:true,
          oblique:!boxed,contours:method!=="raw",mesh:true,light:state.light,solids:p.items.length>0,
          linked:!companion,maximum:min<max,arrows:!!field.vectors,lines:false,probes:false,
          animate:!(options.mobility&&field.name==="Electric field"),surfaceRange:!field.corner&&!!surface&&p.items.length===1,
          flowName:flow&&(!delta||pair)?flow.name:undefined}}
        limits={state.figure&&min<max?{low:state.figure.bottom,high:state.figure.top,manual:state.manual,set:bounds=>{
          range(!!bounds);
          if(bounds){state.lower(bounds[0]);state.upper(bounds[1])}
        }}:undefined}
        phase={imaginary?{value:phase,set:value=>{playPhase(false);setPhase(value)}}:undefined}
        sampling={supportsSampling&&!diagnostic&&field.cellValues?{method,quadratic:!!quadratic,set:value=>{
          setSampling(value);range(false);logarithm(false);
        }}:undefined}
        appearance={{...options,isolines,showMax:options.showMax??defaultMaximumMarker(view,field.name),mapping:useLog?"log":options.asinh?"asinh":"linear"}}
        change={({mapping,...patch})=>{
          if(mapping) logarithm(mapping==="log");
          configure({...options,...patch,asinh:mapping?mapping==="asinh":options.asinh});
        }}
        select={v=>{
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
        mobility={view==="Streamlines"&&field.name==="Electric field"?{
          value:options.mobility,set:mobility=>configure({...options,mobility})
        }:undefined}
        nodalDifference={!!(supportsSampling&&delta&&!pair&&rawField?.cellValues)}
        actions={<>
          {state.canWave && choices && createPortal(
            <button type="button" aria-label="Wavefield" title="Wavefield" aria-pressed={view==="Wavefield"}
              data-help="Inspect signed field lobes or electric field strength with optional power flow."
              onClick={()=>show("Wavefield")}><Waves aria-hidden="true"/><span>Wavefield</span></button>,choices)}
          {view==="Slice" && !options.cross && <button aria-label="Measure slice region" data-help="Drag a rectangle across the 3D slice to calculate area, mean and integral."
          aria-pressed={areaTool} onClick={()=>{selectArea(!areaTool);setPlacingProbe(false);traceSegment([])}}><ScanLine/></button>}
        </>}/>
      }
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
  </>;
}
