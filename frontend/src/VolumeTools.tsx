import { StreamlineControls } from "./StreamlineControls";
import { PlotIcon, PlotRange } from "./PlotGallery";
import { allowStyleSaving } from "./plotOptions";
import { ContourIntervals } from "./ContourIntervals";
import {Visualization} from "./Visualization";
import { densityHistogram, transferEditor } from "../vendor/scientific-renderer";
import { RotateCcw } from "lucide-react";
import { PlotChoice, ResultSlot } from "./ResultsPanel";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FieldControls, GeometryTools, MeshMetrics } from "../vendor/scientific-studio/components";
import {
  ScanLine, Grid2X2, Crosshair, X,
} from "lucide-react";
import studyLimits from "../../optifem_studio/limits.json";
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
  const beforeInspection = useRef<typeof state.rig.pose | null>(null);
  useLayoutEffect(() => {
    if (mode === "Mesh" && state.meshView === "Section") return;
    if (beforeInspection.current) {
      state.rig.restore("iso", beforeInspection.current);
      beforeInspection.current = null;
    }
  }, [mode, state.meshView, state.rig]);
  const streamControls = state.hasLines && <StreamlineControls
    settings={{source:options.probeSeeds && state.probes.length ? "probes" : "domain",
      ...options.seeding,density:options.density}}
    probes={state.probes.length} count={state.figure?.trajectories.length} tubes={view==="Streamlines"} inline={view==="Streamlines"}
    change={({density,...seeding})=>configure({...options,probeSeeds:false,density,seeding})}/>;
  const [bar,setBar]=useState<HTMLDivElement|null>(null);
  const [settings,setSettings]=useState<HTMLDivElement|null>(null);
  const [histogram, setHistogram]=useState<HTMLDivElement|null>(null);
  const volume=mode==="Results" && view==="Volume" ? state.figure?.data.find(layer=>layer.type==="volume") : undefined;
  const knots=options.opacityKnots;
  const editor=useRef<{last?: [number,number][];options:typeof options}>({options});
  editor.current.options=options;
  const ownEdit=knots!==undefined && knots===editor.current.last;
  const external=useRef(knots);
  if(!ownEdit)external.current=knots;
  const initial=external.current;
  const samples=volume?.samples, low=volume?.threshold, high=volume?.scale.max;
  useLayoutEffect(()=>{
    if(!histogram||!initial||!samples||low===undefined||high===undefined||!(high>low))return;
    const counts=densityHistogram(samples,low,high);
    let ready=false;
    const dispose=transferEditor(histogram,counts,editor.current.options.opacityKnots??initial,points=>{
      if(!ready)return;
      editor.current.last=points;
      configure({...editor.current.options,opacityKnots:points});
    });
    ready=true;
    return dispose;
  },[histogram,initial,samples,low,high,configure]);
  const palette = state.figure?.palette ?? "Viridis";
  const meshView = ["Surface","Slice","Clip","Deformation"].includes(view);
  const surfaceContours = view==="Surface" || view==="Clip";
  const maximum = options.showMax ?? defaultMaximumMarker(view, field?.name ?? "");
  const contours = surfaceContours ? !!options.surfaceIntervals : isolines;
  const previousIntervals = useRef(10);
  const [choices,setChoices]=useState<Element|null>(null);
  useLayoutEffect(()=>{
    setChoices(bar?.querySelector(".view-choices") ?? null);
  },[bar,mode,field]);
  return <>
    <ResultSlot name="display"><div ref={setBar} data-wavefield={view==="Wavefield" || undefined} className={mode === "Geometry" || mode === "Mesh" ? "v-tools studio-tool-dock" : mode === "Results" ? "result-modes" : "v-tools"} data-dock={mode === "Geometry" || mode === "Mesh"} data-results={mode==="Results" || undefined} hidden={!hasTools || (mode==="Geometry"&&presentation)}>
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
      {mode==="Mesh" && <MeshMetrics value={quality} change={qualityMode} hints={{
        wire:"Inspect real element edges and material boundaries.",
        quality:"Color by tetrahedron mean ratio. Lower values indicate poorer shapes.",
        size:"Color by the cube root of each tetrahedron’s volume."
      }}/>}
      {mode==="Mesh" && result && result.quality.minimum < studyLimits.poorQuality && <>
        {quality==="wire" && state.meshView!=="Section" && !!state.figure?.flaggedCells.length &&
          <button type="button" aria-pressed={state.revealPoor}
            data-help="Show red low-quality cells through opaque solids. Refinement includes hidden cells in this view."
            onClick={()=>state.setRevealPoor(!state.revealPoor)}>Reveal poor cells</button>}
        <button type="button" data-help="Cut through the centroid of the lowest-quality tetrahedron in the entire domain."
          onClick={()=>{
            const worst=result.ratios.reduce((best,q,i)=>q<result.ratios[best]?i:best,0);
            const nodes=result.cells[worst].map(i=>result.points[i]);
            const spans=p.size.map((_,k)=>Math.max(...nodes.map(v=>v[k]))-Math.min(...nodes.map(v=>v[k])));
            const axis=spans.indexOf(Math.max(...spans));
            const center=p.size.map((_,k)=>nodes.reduce((sum,v)=>sum+v[k],0)/4);
            state.orient(axis);
            state.move(.5+center[axis]/p.size[axis]);
            state.setMeshView("Section");
            qualityMode("wire");
            beforeInspection.current ??= state.rig.pose;
            state.rig.restore(["x","y","z"][axis]);
            state.rig.framePoint(center,Math.max(...p.size),5*Math.max(...spans));
          }}>Worst cell</button>
      </>}
      {mode==="Results" && field && <FieldControls inline allowStyleSaving={allowStyleSaving} settingsHost={settings ?? undefined}
        view={view}
        streamlineSettings={view==="Streamlines" ? {controls:streamControls, count:state.figure?.trajectories.length} : undefined}
        gallery={{
          icon:label=><PlotIcon label={label} palette={palette}/>,
          range:state.figure && <PlotRange name={field.name} unit={field.unit} palette={palette}
            low={state.figure.bottom} high={state.figure.top} manual={state.manual}
            mapping={useLog?"Log":options.asinh?"Asinh":"Linear"}/>,
          shortcuts:<div className="plot-shortcuts">
            {meshView && <button type="button" aria-pressed={!!options.overlay}
              onClick={()=>configure({...options,overlay:!options.overlay})}><Grid2X2/>Mesh</button>}
            {(surfaceContours || view==="Slice") && method!=="raw" &&
              <button type="button" aria-pressed={contours} onClick={()=>{
                if(surfaceContours && options.surfaceIntervals)previousIntervals.current=options.surfaceIntervals;
                configure({...options,...(surfaceContours ? {surfaceIntervals:contours?0:previousIntervals.current} : {isolines:!contours})});
              }}><ScanLine/>Contours</button>}
            {view!=="Streamlines" && view!=="Deformation" && min<max &&
              <button type="button" aria-pressed={!!maximum}
                onClick={()=>configure({...options,showMax:!maximum})}><Crosshair/>Maximum</button>}
          </div>
        }}
        capabilities={{vectors:!!flow && !reference,displacement:!!motion && !reference,
          log:min>0 && !signed && (!extent || extent[0]>0),asinh:true,
          oblique:!boxed,contours:method!=="raw",mesh:true,light:state.light,solids:p.items.length>0,
          linked:!companion,maximum:min<max,arrows:!!field.vectors,lines:false,probes:false,
          animate:!(options.mobility&&field.name==="Electric field"),surfaceRange:!field.corner&&!!surface&&p.items.length===1,
          flowName:flow&&(!delta||pair)?flow.name:undefined}}
        phase={imaginary?{value:phase,set:value=>{playPhase(false);setPhase(value)}}:undefined}
        sampling={supportsSampling&&!diagnostic&&field.cellValues?{method,quadratic:!!quadratic,set:value=>{
          setSampling(value);range(false);logarithm(false);
        }}:undefined}
        appearance={{...options,isolines,showMax:options.showMax??defaultMaximumMarker(view,field.name),mapping:useLog?"log":options.asinh?"asinh":"linear"}}
        change={({mapping,...patch})=>{
          if(mapping) logarithm(mapping==="log");
          configure({...options,...patch,...("transfer" in patch?{opacityKnots:undefined}:{}),asinh:mapping?mapping==="asinh":options.asinh});
        }}
        select={v=>{
                if (v==="Deformation") {
                  const displacement = result!.fields.findIndex(f=>f.name==="Displacement");
                  // These studies use the deformed shape to locate accumulated damage or strain.
                  if (p.analysis?.kind !== "fatigue" && p.analysis?.kind !== "plastic")
                    pick(displacement < 0 ? 0 : displacement);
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
        colorOptions={<>
          {view==="Slice" && isolines && <ContourIntervals value={options.intervals}
            change={intervals=>configure({...options,intervals})}/>}
          {(view==="Surface" || view==="Clip") && method!=="raw" &&
            <ContourIntervals surface value={options.surfaceIntervals}
              change={surfaceIntervals=>configure({...options,surfaceIntervals})}/>}
        </>}
        nodalDifference={!!(supportsSampling&&delta&&!pair&&rawField?.cellValues)}
        actions={<>
          {choices && createPortal(<>
            {(!flow || reference) && <PlotChoice label="Streamlines" icon={<PlotIcon label="Streamlines" palette={palette}/>}
              unavailable={reference ? "Exit comparison to trace streamlines." : "Requires a vector field."}/>}
            {(!motion || reference) && <PlotChoice label="Deformation" icon={<PlotIcon label="Deformation" palette={palette}/>}
              unavailable={reference ? "Exit comparison to view deformation." : "Requires a solved displacement field."}/>}
            <PlotChoice label="Wavefield" icon={<PlotIcon label="Wavefield" palette={palette}/>} active={view==="Wavefield"}
              unavailable={state.canWave ? undefined : "Requires complex optical fields and 3D rendering."}
              help="Choose propagation, intensity, phase or a signed component of the optical field."
              select={()=>show("Wavefield")}/>
            {!!result?.farField?.length && <PlotChoice label="Far field" icon={<PlotIcon label="Far field" palette="Inferno"/>}
              active={view==="Far field"} unavailable={reference ? "Exit comparison to inspect the angular pattern." : undefined}
              help="Inspect differential scattering by direction and compare the two principal cuts."
              select={()=>show("Far field")}/>}
          </>,choices)}
          {view==="Slice" && !options.cross && <ResultSlot name="measureTools"><button aria-label="Measure slice region" data-help="Drag a rectangle across the 3D slice to calculate area, mean and integral."
          aria-pressed={areaTool} onClick={()=>{selectArea(!areaTool);setPlacingProbe(false);traceSegment([])}}><ScanLine/> Measure slice region</button></ResultSlot>}
        </>}/>
      }
    </div></ResultSlot>
    {mode==="Results" && field && view!=="Far field" && <Visualization key={state.result?.meshId} state={state}/>}
    {mode==="Results" && field && <ResultSlot name="reset">
      {!reference && <button type="button" className="plot-reset" onClick={state.resetPhysicsPlot}
        data-help="Restore the recommended field, view, plane and color scale. Keeps your added layers and camera keys."><RotateCcw size={14}/>Physics defaults</button>}
    </ResultSlot>}
    {mode==="Results" && field && view!=="Far field" && <ResultSlot name="appearance">
      <div id="plot-settings" hidden={view==="Wavefield"} ref={setSettings}/>
      {view!=="Streamlines" && streamControls}
      {volume && <details className="volume-curve">
        <summary>Volume detail</summary>
        <label>Gradient shading
          <input type="range" min={0} max={1} step={.01} value={options.volumeGradient??0}
            onChange={event=>configure({...options,volumeGradient:+event.target.value})}/>
        </label>
        <label><input type="checkbox" checked={!!knots} disabled={!(volume.scale.max>volume.threshold)}
          onChange={event=>{
            const [a,b,c]=options.transfer??[0,.5,1];
            configure({...options,opacityKnots:event.target.checked?[[0,a],[.5,b],[1,c]]:undefined});
          }}/> Custom opacity curve</label>
        {knots && volume.scale.max>volume.threshold && <>
          <div ref={setHistogram} style={{background:"#101d2b",borderRadius:6}}/>
          <small>Log counts from threshold to maximum. Drag handles or double-click to add or remove one.
            Changing Low, Middle or High returns to three weights.</small>
        </>}
      </details>}
    </ResultSlot>}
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
