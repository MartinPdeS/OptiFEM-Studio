import { bodySurfaces, opacityField } from "./bodyViews";
import {fieldOverlays} from "./resultLayers";
import {initialVisual} from "./Visualization";
import { gasOptions } from "./physicsRegistry";
import { assign, materialId } from "./project3";
import { ViewDivider } from "../vendor/scientific-studio/views";
import { Wavefield } from "./Wavefield";
import { type ViewExportAction, bindView, planeDrag, viewportDefaults } from "../vendor/scientific-studio";
import { useMemo, cloneElement, useEffect, useRef, useState } from "react";
import { ViewportToolbar } from "./StudioControls";
import { VolumeExport } from "./VolumeExport";
import { OrientationAxes } from "./CameraTools";
import { formatQuantity } from "./quantities";
import { Swipe } from "./ResultTools";
import { locate } from "./tetra";
import { captureVolume } from "./publication";
import { ScaleRange } from "./ScaleRange";
import { SectionMap } from "./SectionMap";
import { FlowScene } from "./FlowScene";
import { captureScene, StudioCamera } from "../vendor/scientific-renderer";
import { Cad } from "./cad";
import { BoxSelect, TriangleDashed, PanelsLeftRight, Ellipsis, SlidersHorizontal } from "lucide-react";
import { SceneView } from "./SceneView";
import { numeric } from "./model";
import { defaultMeshView, physicsChoices, activePhysics } from "./solid";
import type { useVolumeWorkspace } from "./volume";

type Props = ReturnType<typeof useVolumeWorkspace>["VolumeCanvas"];

export function VolumeCanvas({ state }: { state: Props }) {
  const [perspective, project] = useState<boolean>(viewportDefaults.perspective);
  const {
    canvas, boxed, view, cutNormal, options, axis, configure, move, position, areaTool, measuring, mode,
    wave, scattering, p, boundaries, placingProbe, faceMode, current, webgl, cad, designListener, draft,
    mesh, selected, hidden, light, tool, snap, rig, appearance, dimensionLabels,assignSurface, presentation, gridVisible,
    activeContact, scope, choose, chooseContact, setPicking, setEditingFaces, edit, menu, mark, figure,
    otherPlot, swipe, linked, result, field, useLog, probes, runId, timeline, frame, lastFrame, motion,
    trueScale, amplification, viewing, layers, inspectionLine, setProbes, outline, selectArea,
    openDrawer, traceSegment, inspect, setPlacingProbe, changeSavedRegion, drawer, isolines, refId, refTime,
    error, stage, run, measure,
    present, setDesignGrid, flow, fail, meshView, setMeshView
  } = state;
  const {visual,inspectorData}=state;
  const styled=useMemo(()=>{
    if (!figure || !result || !field || view!=="Surface" || otherPlot ||
      (!visual.bodies.length && !visual.expression)) return figure;
    const primary=figure.data.find(layer=>layer.type==="surface" && layer.scale);
    if(primary?.type!=="surface" || !primary.scale) return figure;
    let weights:Float32Array|undefined;
    if(visual.expression && inspectorData){
      try { weights=opacityField(inspectorData,visual.expression).weights; }
      catch { /* The editor reports invalid and constant frames. */ }
    }
    const surfaces=bodySurfaces(result,field,primary.scale,visual.bodies,weights);
    return {...figure,contextShell:undefined,data:[...surfaces,...figure.data.filter(layer=>layer.type==="lines" && layer===figure.flowLayer)]};
  },[figure,result,field,view,otherPlot,visual.bodies,visual.expression,inspectorData]);
  const overlays=useMemo(()=>!inspectorData||!visual.layers.length || view==="Streamlines"||view==="Wavefield" ? []
    :fieldOverlays(p,inspectorData,visual.layers.filter(layer=>view!=="Volume" || layer.kind!=="Volume")),
    [p,inspectorData,visual.layers,view]);
  const progress=state.exportIndex===null || view==="Deformation"?undefined:state.exportIndex/state.exportCount;
  const composition=useMemo(()=>mode==="Results" && figure && result && visual!==initialVisual ? {
    visual,overlays,result,flow,flowLayer:figure.flowLayer,trajectories:figure.trajectories,light,animate:!!options.animate,
    progress:view==="Deformation"?undefined:progress,clock:(view==="Deformation" || state.sceneTrack) && !timeline?state.clock:undefined,
    time:timeline && lastFrame ? frame/lastFrame : undefined,rotating:view==="Deformation"
  }:undefined,[mode,figure,result,visual,overlays,flow,light,options.animate,progress,view,timeline,state.clock,state.sceneTrack,lastFrame,frame]);
  const [materialMesh, showMaterialMesh] = useState(true);
  const [isolated, isolate] = useState(false);
  const [extra, setExtra] = useState(false);
  const [sync, setSync] = useState(false);
  const [width, setWidth] = useState(55);
  const [secondary] = useState(() => new StudioCamera("z"));
  const modelView = cad || (mode === "Mesh" && !figure);
  const canSplit = modelView || (!!figure && !otherPlot && !linked &&
    ["Mesh", "Surface", "Slice", "Clip", "Isosurface", "Volume"].includes(view));
  const split = canSplit && extra;
  useEffect(() => {
    if (split) return secondary.dispose;
  }, [secondary, split]);
  useEffect(() => {
    if (linked || otherPlot) setExtra(false);
  }, [linked, !!otherPlot]);
  const layout = {extra:split, sync, width};
  const deformationFactor = trueScale ? 1 : amplification;
  const activeView=()=>({
    renderControls:["style","quality","diagnostics",
      ...(modelView?["edges","silhouette","labels","transparency","ao"]:
          mode==="Mesh"?["wire","labels"]:view==="Wavefield"||view==="Isosurface"?
          ["transparency","ao","edges","labels"]:["labels","edges"])],
    owner:rig, scope:"optifem."+view, pose:{camera:rig.pose,perspective},
    settings:{options,position,layout:{...layout,camera:secondary.pose}}, capture:captureScene,
    plane:!boxed&&["Slice","Clip"].includes(view),
    fit:()=>current&&!viewing?rig.framePoint(current.center,Math.max(...p.size),Math.max(...current.size)):rig.focus("iso"),
    restore:(pose:{camera:typeof rig.pose,perspective:boolean},saved?:{options:typeof options,position:number,layout?:typeof layout & {camera:typeof rig.pose}})=>{
      project(pose.perspective);
      rig.restore("iso",pose.camera);
      if(saved){
        configure(saved.options);
        move(saved.position);
        setExtra(!!saved.layout?.extra);
        if(saved.layout){
          setSync(saved.layout.sync);
          setWidth(saved.layout.width);
          secondary.restore("z", saved.layout.camera);
        }
      }
    }
  });
  const [viewExports,setViewExports]=useState<ViewExportAction[]>([]);
  const adapter=useRef(activeView);
  adapter.current=activeView;
  useEffect(()=>{
    if(canvas.current)return bindView(canvas.current,()=>adapter.current(),undefined,setViewExports);
  },[canvas]);
  const primaryStyle = split ? {flex:"0 0 calc("+width+"% - 3.5px)"} : undefined;
  const model = modelView ? <Cad perspective={perspective} materialMesh={materialMesh} isolated={isolated}
          drive={!stage && draft.solid?.drive ? force=>edit(d=>{if(d.solid?.drive)d.solid.drive.force=force}) : undefined}
          preview={(i,body)=>designListener.current?.(body ? {...draft,items:draft.items.map((s,k)=>k===i?body:s)} : undefined)}
          p={draft}
          dropMaterial={!state.solving && !draft.equations && !["solid","fluid"].includes(draft.physics) ? (from,to)=>{
            const id=materialId(draft,from);
            if(!id || id===materialId(draft,to)) return;
            edit(d=>{
              const previous=d.media?.find(m=>m.id===materialId(d,to));
              if(previous) delete previous.custom;
              assign(d,to,id);
            },to);
          } : undefined}
          r={mode==="Physics" || (mode==="Materials" && p.fittedRegions) || (mode!=="Geometry" && p.items.some(s=>s.op!=="layer")) ? mesh : null}
          mode={mode}
          selected={selected}
          hidden={hidden}
          light={light}
          tool={tool}
          snap={snap}
          rig={rig}
          appearance={appearance} dimensionLabels={dimensionLabels}
          measuring={measuring&&mode==="Geometry"}
          assign={(target,x,y)=>assignSurface({target,x:Math.max(0,Math.min(x,innerWidth-220)),y:Math.max(0,Math.min(y,innerHeight-172))})}
          presentation={mode==="Geometry" && presentation}
          grid={gridVisible && !(mode==="Geometry" && presentation)}
          frame={options.frame}
          contact={activeContact}
          scope={boundaries && (scope > 0 || faceMode === "triangles") ? scope : -1}
          method={faceMode}
          choose={choose}
          revealPhysics={() => {state.toggleLeft(true, "Physics"); if(p.turbofan)setEditingFaces(false);}}
          editContacts={key => { state.toggleLeft(true, "Physics"); chooseContact(key); setPicking(null); setEditingFaces(true); }}
          insert={body => {
            delete body.selectionId;
            if (draft.items.length < 24) edit(d => d.items.push(body),draft.items.length);
          }}
          commit={(i, s) => edit((d) => (d.items[i] = s), i)}
          menu={(id, x, y) => {
            choose(id);
            menu([Math.min(x, innerWidth - 190), Math.min(y, innerHeight - 175)]);
          }}
          mark={boundaries && (faceMode === "flat" || faceMode === "triangles") ? mark : undefined}
        /> : null;
  const secondView = split && <>
            <ViewDivider percent={width} change={setWidth}/>
            <div className="secondary-scene" aria-label="Second 3D view" role="region">
              {model ? cloneElement(model, {rig:sync?rig:secondary,comparison:true}) : figure &&
              <SceneView comparison perspective={perspective} fig={figure} rig={sync?rig:secondary}
                click={({x,y,z})=>{if(placingProbe)inspect([x,y,z])}}/>}
              <div className="secondary-controls">
                {!sync && ["iso","x","y","z"].map(axis=><button key={axis} type="button"
                  aria-label={"Second camera "+axis} onClick={()=>secondary.focus(axis)}>{axis.toUpperCase()}</button>)}
                {!sync && <button type="button" title="Copy the main camera once and continue orbiting independently"
                  onClick={()=>secondary.restore("iso",rig.pose)}>Match view</button>}
                <button type="button" aria-pressed={sync} onClick={()=>{
                  if(sync)secondary.restore("iso",rig.pose);
                  setSync(!sync);
                }}>Link cameras</button>
                <button type="button" aria-label="Close second view" onClick={()=>setExtra(false)}>×</button>
              </div>
            </div>
          </>;
  return <>
    <div
      ref={canvas}
      className="v-canvas"
      data-studio-stage={viewing ? undefined : "geometry"}
      data-result-field={viewing?field?.name:undefined}
      onPointerDownCapture={e => {
        if(view==="Streamlines" && options.seeding?.source==="plane" && e.shiftKey && e.button===0 && (e.target as Element).closest(".flow-scene")){
          planeDrag(e.nativeEvent,e.currentTarget,[0,1,2].map(i=>Number(i===axis)),position,()=>{},move);
          return;
        }
        if (boxed || !(e.shiftKey || e.altKey) || e.button !== 0 || !(["Clip","Slice"].includes(view) || view==="Volume" && (e.altKey || cutNormal)) || !(e.target as Element).closest(".plots3")) return;
        planeDrag(e.nativeEvent,e.currentTarget,options.normal??[0,1,2].map(i=>Number(i===axis)),position,
          n=>configure({...options,cross:false,normal:[n[0],n[1],n[2]]}),
          value=>move(Math.max(view==="Clip"?.001:0,value)));
      }}
      data-help={
        areaTool?"Drag diagonally across the 3D slice to measure a region.":measuring?"Pick two points for distance, then a third for angle and area. Escape ends measurement.":
        mode==="Physics"&&scattering?"Orange shows the incoming wave direction. Cyan shows polarization. Select the incident wave to edit the excitation.":
        mode==="Physics"&&p.hardware&&p.physics==="solid"?"Blue marks supports. Hover a label to reveal its faces through the solid.":
        mode==="Physics"&&p.hardware?"Labels mark the boundary conditions on the fitted mesh. Drag to rotate.":
        mode==="Physics"&&p.physics==="fluid"&&p.fluid?.buoyancy?"Orange marks the hot wall. Cyan marks the cold wall.":
        mode==="Physics"&&p.physics==="fluid"?"Orange marks the drive. Set the drive and any outlet in Physics.":
        mode==="Physics"&&p.physics==="solid"?"Orange marks the loaded face. Cyan marks the fixed support.":
        mode==="Physics"&&!wave&&!scattering&&!p.equations&&!boundaries?"Right-click a solid or a domain face to assign a boundary condition.":
        view !== "Solids"
          ? placingProbe ? "Click to place a point or drag a line for a profile. Escape cancels." : !boxed && ["Slice","Clip","Volume"].includes(view) ? "Shift-drag to move the plane. Option-drag (Alt on Windows) to rotate it." : undefined
          : boundaries
            ? faceMode === "triangles"
              ? "Click a triangle. Shift-click to add or remove triangles."
              : faceMode === "flat"
                ? "Click a flat face in the model."
                : faceMode === "surface"
                  ? "The highlighted surface follows the solid when you remesh."
                  : "Choose how much of the region to select."
            : mode === "Materials"
              ? "Select a solid to assign a material. Drag to orbit and scroll to zoom."
              : mode === "Geometry"
                ? current
                  ? current.kind === "box" && !current.angle
                    ? "Drag an arrow to move. Click a face, then drag it to resize. Shift-drag a face to add a pad."
                    : "Drag an arrow to move. Command-click for Scale handles (Ctrl on Windows or Linux)."
                  : "Click a highlighted face, then drag it to resize. Drag empty space to orbit."
                : undefined
      }
    >
      {!webgl ? (
        <p>Enable WebGL 2 for 3D rendering. Solves and exports remain available.</p>
      ) : modelView ? (
        <div className={split?"model-views twin":"model-views"}>
          <div style={primaryStyle}>{model}</div>
          {secondView}
        </div>
      ) : figure ? (
        <div className={otherPlot && swipe?"plots3 swiping":otherPlot || linked || split ? "plots3 twin" : "plots3"} data-probing={placingProbe||areaTool}>
          {otherPlot && swipe && <Swipe/>}
          {view==="Wavefield" && result && state.components.length>0
            ? <Wavefield exporting={state.exportIndex !== null} configure={configure} key={String(perspective)} model={run?.project ?? p} result={result} rows={state.waveRows}
                components={state.components} tem={state.tem} rig={rig} perspective={perspective}
                grid={gridVisible} frame={options.frame} shell={figure.contextShell} settings={state.exportIndex === null ? options.wavefield :
                  {...options.wavefield, degrees: state.exportIndex * 360 / state.exportCount}}/>
            : view==="Streamlines" && result && field && !otherPlot
            ? <FlowScene visual={visual} progress={state.exportIndex === null ? undefined : state.exportIndex/state.exportCount} perspective={perspective} rig={rig} figure={figure} options={options} size={p.size} light={light} unit={field.unit} log={useLog} probes={probes}/>
            : <div style={primaryStyle}>
            {otherPlot && <strong>#{runId}{timeline && " · " + formatQuantity(timeline.duration * frame / lastFrame,"ns",5)}</strong>}
            <SceneView composition={composition} perspective={perspective}
              meshAnchor={mode==="Mesh" ? p.items[selected]?.center : undefined}
              fig={styled ?? figure}
              deformation={view==="Deformation" && motion ? {vectors:motion,factor:deformationFactor,
                assembly:state.assemblyContext && run?.project.hardware && !refId ? run?.project.analysis : undefined, response:result?.assemblyResponse,
                shaft:result?.rotor, modal:state.modalPlayback,
                heldAngle:state.heldAngle,gas:gasOptions(run?.project.analysis), light, airflow:state.airflow,
                stator:result?.rotor?.stator, rows:state.stageRows,
                shapeClock:state.shapeClock,clock:state.timeline ? undefined : state.clock}:undefined}
              rig={rig}
              interaction={viewing?{
                region:point=>{
                  if(!result)return "";
                  const hit=locate(result,point);
                  return hit?(p.fittedRegions ?? layers)[result.labels[hit.cell]-1]?.name??"Background":"";
                },
                outline:inspectionLine,
                clipRegion:areaTool,
                move:(i,point)=>setProbes(old=>old.map((v,k)=>i===k?point:v)),
                draw:areaTool ? (a,b,done)=>{
                  outline(a===b?null:[a,b]);
                  if(done){selectArea(false);openDrawer("Integrals")}
                }:placingProbe?(a,b,done)=>{
                  if(!done){traceSegment(a===b?[]:[a,b]);return}
                  traceSegment([]);
                  if(Math.hypot(...a.map((v,k)=>v-b[k]))<Math.max(...p.size)*.002)inspect(b);
                  else {openDrawer("Profile");setPlacingProbe(false);setProbes(old=>[...old,a,b].slice(-12))}
                }:undefined,
              }:undefined}
              click={({ x, y, z, data }) => {
                if(viewing && result && !placingProbe && !areaTool && data?.type!=="lines"){
                  const hit=locate(result,[x,y,z]);
                  if(hit){
                    const id=result.labels[hit.cell];
                    changeSavedRegion({run:runId,region:id});
                    if(drawer!=="Probes")openDrawer("Integrals");
                  }
                  return;
                }
                if (mode === "Mesh" && typeof data?.meta === "number") {
                  choose(data.meta);
                  return;
                }
                if (
                  viewing && placingProbe &&
                  typeof z === "number" &&
                  [x, y, z].every(Number.isFinite) &&
                  data?.type !== "lines"
                ) {
                  inspect([x, y, z]);
                }
              }}
            />
          </div>}
          {secondView}
          {linked && <SectionMap domain={p.size} figure={figure} axis={axis} normal={options.normal}
            probes={probes} place={placingProbe ? inspect : undefined}
            overlay={options.overlay} meshOpacity={options.meshOpacity} meshColor={options.meshColor} contours={isolines} intervals={options.intervals} log={useLog}/>}
          {otherPlot && (
            <div>
              <strong>#{refId}{refTime !== undefined && " · " + formatQuantity(refTime,"ns",5)}</strong>
              <SceneView composition={composition} perspective={perspective} comparison
                fig={otherPlot}
                rig={rig}
                click={({ x, y, z, data }) => {
                  if (placingProbe && typeof z === "number" && [x, y, z].every(Number.isFinite) && data?.type !== "lines") {
                    inspect([x, y, z]);
                  }
                }}
              />
            </div>
          )}
        </div>
      ) : (
        <p>
          {error
            ? "Adjust the model to rebuild the mesh."
            : stage ||
              (mode === "Results" && !run ? "Choose Solve to compute the first solution." : "Updating geometry")}
        </p>
      )}
      {viewing && !boxed && (view==="Clip" || view==="Slice") && <button className="plane-grip"
        role="slider" aria-orientation="vertical" aria-valuemin={0} aria-valuemax={100} aria-valuenow={+(100*position).toFixed(2)} aria-valuetext={numeric(figure?.plane??0,5)+" µm"} aria-label="Drag cutting plane" data-help="Drag vertically to move the plane. Use arrow keys for fine steps or Shift + arrow for 5%."
        style={{top:(85-position*65)+"%"}}
        onKeyDown={e=>{
          if(e.key==="ArrowUp"||e.key==="ArrowDown"){
            e.preventDefault();
            move(Math.max(view==="Clip"?.001:0,Math.min(1,position+(e.key==="ArrowUp"?1:-1)*(e.shiftKey?.05:.001))));
          }
        }}
        onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={e=>{
          if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
          const rect=e.currentTarget.parentElement!.getBoundingClientRect();
          move(Math.max(view==="Clip"?.001:0,Math.min(1,(.85-(e.clientY-rect.top)/rect.height)/.65)));
        }}>↕</button>}

      {(figure || cad) && webgl && (
        <>
          {viewing && field && (view === "Surface" || view === "Streamlines") && (
            <div className="view-corner result-caption">
              <span>
                {view === "Surface"
                  ? field.corner
                    ? "Fitted faces · " + field.unit
                    : "Interpolated on boundary"
                  : figure?.lineSource ? figure.lineSource+" lines · Color by "+field.name
                  : options.mobility && field.name==="Electric field" ? "Drift window · "+formatQuantity(figure!.trajectories.reduce((max,t)=>Math.max(max,t.seconds?.at(-1)??0),0),"s",4) : options.animate ? "Direction markers · illustrative speed" : "Interpolated trajectories"}
              </span>
            </div>
          )}
        </>
      )}
    </div>
      {webgl && (cad || figure) && !(mode==="Geometry" && presentation) && <OrientationAxes rig={rig}/>}
      {(webgl || view === "Mesh") && (
        <ViewportToolbar floating
          perspective={{active:perspective,run:()=>project(!perspective)}}
          mesh={view === "Mesh" ? {
            camera: !!webgl,
            choices: [
              ["Full mesh", "Inspect the complete tetrahedral mesh."],
              ...(defaultMeshView(p) === "Object" ? [["Object", "Inspect the object wall triangles."]] : defaultMeshView(p) === "Solids" ? [["Solids", "Show only the meshed solids."]] : []),
              ["Section", "Inspect the mesh on a movable section plane."],
            ].map(([label, help]) => ({label, help, active: meshView === label, run: () => setMeshView(label)})),
          } : undefined} focus={key=>rig.focus(key)}
          floor={{disabled:mode==="Geometry" && presentation,active:gridVisible,
            run:() => mode === "Geometry" ? setDesignGrid(!gridVisible) : configure({ ...options, [viewing?"resultGrid":"grid"]: !gridVisible })}}
          frame={{disabled:mode==="Geometry" && presentation,active:options.frame,
            run:()=>configure({ ...options, frame: !options.frame })}}
          presentation={mode==="Geometry" ? {active:presentation,
            help:"Orbit and export shaded geometry without handles, edges or axes. Switch off to edit.",
            run:()=>{measure(false);present(!presentation)}} : undefined}
        >
          {mode==="Materials" && p.physics!=="fluid" && p.fittedRegions && <>
            <button type="button" aria-label="Material mesh edges" aria-pressed={materialMesh}
              data-help="Show triangle edges on the fitted material surfaces." onClick={()=>showMaterialMesh(!materialMesh)}><TriangleDashed/></button>
            <button type="button" aria-label="Isolate selected region" aria-pressed={isolated}
              data-help="Show only the selected region. Select another region in the list to inspect it." onClick={()=>isolate(!isolated)}><BoxSelect/></button>
          </>}
          {mode==="Geometry" && presentation && <button aria-label="Assembly appearance" popoverTarget="assembly-display" data-help="Explode, isolate, fade or section the assembly."><SlidersHorizontal/></button>}
          {canSplit && !split && <button type="button" aria-label="Add 3D view" title="Add 3D view"
            onClick={()=>setExtra(true)}><PanelsLeftRight/></button>}
          {canSplit && <button type="button" aria-label="Camera and annotations" title="Camera and annotations (Shift+V)"
            onClick={event=>event.currentTarget.dispatchEvent(new CustomEvent("studio-view-options",{bubbles:true}))}>
            <Ellipsis/>
          </button>}
          <VolumeExport state={state} viewExports={viewExports} png={async () => {
            const design = canvas.current?.querySelector<HTMLCanvasElement>(".cad canvas");
            if (design) {
              const a = document.createElement("a");
              a.href = captureScene(design,appearance.paper?3000:2160).toDataURL();
              a.download = p.name + (view==="Wavefield" ? "-wavefield.png" : ".png");
              a.click();
              return;
            }
            if (figure)
              try {
                const plot = new Image();
                plot.src = await captureVolume(3600,2520,light);
                await plot.decode();
                const sheet = document.createElement("canvas");
                sheet.width = 3600;
                sheet.height = 2700;
                const pen = sheet.getContext("2d")!;
                pen.fillStyle = light ? "#ffffff" : "#101a28";
                pen.fillRect(0, 0, sheet.width, sheet.height);
                pen.scale(2, 2);
                pen.fillStyle = light ? "#152535" : "#e0eaf8";
                pen.font = "600 30px system-ui";
                pen.fillText(p.name + "  ·  " + (boxed ? "Clipping box" : view), 42, 48, 1650);
                pen.font = "22px system-ui";
                pen.fillStyle = light ? "#435972" : "#a8c6df";
                const quantity = view==="Wavefield" ? "λ₀ "+p.wavelength+" µm · "+p.size.join(" × ")+" µm" : viewing && field ? field.name + " (" + field.unit + ")" : p.size.join(" × ") + " µm";
                const extra = view==="Deformation" ? " · Displacement ×"+numeric(trueScale?1:amplification,4)
                  : timeline ? " · "+numeric(timeline.duration*frame/lastFrame,6)+" ns"
                  : view === "Surface" && options.paths && flow ? "  ·  " + flow.name + " lines" : "";
                pen.fillText(
                  (p.equations ? "Custom equations" : physicsChoices[activePhysics(p)]) +
                    "  ·  " +
                    quantity +
                    extra,
                  42,
                  85,
                  1650,
                );
                pen.drawImage(plot, 0, 90, 1800, 1260);
                const anchor = document.createElement("a");
                anchor.href = sheet.toDataURL("image/png");
                anchor.download = p.name + "-" + (view==="Wavefield"?"wavefield":view) + ".png";
                anchor.click();
              } catch {
                fail("Could not export this plot.");
              }
          }}/>
        </ViewportToolbar>
      )}
  </>;
}

export function VolumeScale({state}:{state:Props}) {
  const {viewing,field,figure,fieldIndex,method,companion,range,manual,lower,upper,useLog}=state;
  if(state.view==="Deformation" && state.result?.rotor?.stator && state.stageRows==="stator")return null;
  return state.view!=="Wavefield" && viewing && field && figure ? <ScaleRange key={fieldIndex}
        values={method==="raw" && field.cellValues ? field.cellValues : method==="quadratic" && field.quadratic ? field.quadratic : field.values}
        reference={companion?.values} low={figure.bottom} high={figure.top} palette={figure.palette} scaleFactor={figure.scaleFactor}
        unit={field.unit} log={useLog} reset={()=>range(false)} manual={manual}
        set={([a,b])=>{range(true);lower(a);upper(b);}}/> : null;
}
