import { useMemo, useState, useEffect, useRef } from "react";
import { StudioCamera } from "../vendor/scientific-renderer";
import { Cad } from "./cad";
import { Drawing } from "./drawing";
import { Geometry } from "./experiment";
import { automaticPalette, companionVector, palettes, fieldRange } from "./fieldScale";
import { numeric, type Project } from "./model";
import { SceneView } from "./SceneView";
import type { Volume } from "./solid";
import type { StudyData } from "./studyStorage";
import { checkView, previewModes, type StudyView } from "./studyPlan";
import { displayField } from "./tetra";
import { defaultMaximumMarker, volumeFigure } from "./volumeView";

const noop = () => {};
const appearance = {
  spread: 0,
  opacity: 1,
  cut: 1,
  paper: false,
  direction: "Z",
  shade: false,
  inspectPart: false,
};
const hidden: number[] = [];

export function StudyModel({
  model,
  camera,
  sharedRange,
  view,
  update,
  data,
  busy,
  load,
  panel,
  loading,
  sample,
  preview,
}: {
  model: Project | Volume;
  camera: StudioCamera;
  sharedRange?:[number,number];
  view: StudyView;
  update: (view: StudyView) => void;
  data?: StudyData;
  busy: boolean;
  panel?: "settings" | "display";
  loading?: boolean;
  sample?: boolean;
  preview?: boolean;
  load: (action: "mesh" | "solve") => void;
}) {
  const [webgl] = useState(
    () => model.format === 3 && !!document.createElement("canvas").getContext("webgl2"),
  );
  const zoom = view.zoom ?? 1;
  const zoomTo = (zoom: number) => update({ ...view, zoom });
  const light = document.documentElement.classList.contains("light");
  const fieldMode = view.mode === "Field";
  const mesh = view.mode === "Mesh";
  const requested = view.field || (!panel && data?.fields[0]?.name) || data?.primaryField;
  const fieldIndex = requested ? data?.fields.findIndex((f) => f.name === requested) ?? -1 : 0;
  const field = fieldMode ? data?.fields[fieldIndex] : undefined;
  const motion=data&&"volumes" in data?data.displacementNm:undefined;
  const vectors=!!(field&&"vectors" in field&&field.vectors);
  const supported=view.display==="Streamlines"?vectors:view.display==="Deformation"?!!motion:true;
  const ready = mesh ? !!data : fieldMode ? !!field&&supported : true;
  const section = fieldMode && ["Slice", "Clip"].includes(view.display);
  const figure = useMemo(() => {
    if (model.format !== 3 || !webgl || !data || !("volumes" in data) || (!mesh && (!field||!supported))) return;
    const scalar = field && displayField(data, data.fields[fieldIndex], "raw");
    return volumeFigure(
      model,
      data,
      mesh ? "Mesh" : view.display,
      scalar,
      view.axis,
      view.position,
      view.level??0.5,
      light,
      -1,
      {
        frame: true,
        grid: false,
        paths: false,
        local: false,
        revision: 0,
        quality: "wire",
        range: view.range??sharedRange,
        showMax: view.showMax,
        palette: view.palette ?? "Auto",
        useSelectedPalette: !!view.palette,
        log: false,
        overlay: view.overlay,
        cross: false,
        arrows: view.vectors ? 16 : 0,
      },
      [],
    );
  }, [
    model,
    data,
    webgl,
    field,
    fieldIndex,
    mesh,
    light,
    view.axis,
    view.position,
    view.display,
    supported,view.level,
    view.overlay,
    view.range,sharedRange,
    view.showMax,
    view.palette,
    view.vectors,
  ]);
  const [low, high] = useMemo(() => {
    if (view.range) return view.range;
    if(sharedRange)return sharedRange;
    if (!field) return [0,1];
    return fieldRange(("cellValues" in field && field.cellValues) || field.values);
  }, [field, view.range,sharedRange]);
  const palette = view.palette ?? automaticPalette(field?.name ?? "", low < 0 && high > 0);
  return (
    <>
      {panel !== "display" && <>
      <PlotLibrary dimension={model.format} view={view} apply={next=>{camera.restore(next.camera,next.pose);update(next)}} pose={()=>camera.pose}/>
      <div className="study-view-tools">
        {!panel && <select aria-label="Model view" value={view.mode}
          onChange={event => update({...view, mode: event.target.value as StudyView["mode"]})}>
          {previewModes.map(mode => <option key={mode} disabled={model.format === 3 && !webgl && mode !== "Geometry"}>{mode}</option>)}
        </select>}
        {webgl && (
          <div role="group" aria-label="Camera angle">
            {["iso", "x", "y", "z"].map((axis) => (
              <button
                key={axis}
                title={axis === "iso" ? "Reset isometric view" : "Look along " + axis}
                onClick={() => {
                  camera.restore(axis);
                  update({ ...view, camera: axis });
                }}
              >
                {axis === "iso" ? "Iso" : axis.toUpperCase()}
              </button>
            ))}
          </div>
        )}
        {model.format === 2 && (
          <div role="group" aria-label="Magnification">
            <button aria-label="Zoom out" onClick={() => zoomTo(Math.max(0.5, zoom / 1.25))}>
              −
            </button>
            <button title="Reset zoom" onClick={() => zoomTo(1)}>
              {Math.round(zoom * 100)}%
            </button>
            <button aria-label="Zoom in" onClick={() => zoomTo(Math.min(6, zoom * 1.25))}>
              +
            </button>
          </div>
        )}
      </div>
      {fieldMode && (
        <div className="study-view-tools">
          {!!(data?.fieldNames?.length || data?.fields.length) && (
            <select
              aria-label="Displayed field"
              value={field?.name ?? requested ?? ""}
              onChange={(e) => update({ ...view, field: e.target.value, display:view.display==="Streamlines"?"Slice":view.display, range: undefined, showMax: undefined })}
            >
              {!field && !requested && <option value="" disabled>Choose field</option>}
              {data!.fields.map((f, i) => (
                <option key={i} value={f.name}>
                  {f.name} {f.unit && "(" + f.unit + ")"}
                </option>
              ))}
              {data?.fieldNames?.filter(name => !data.fields.some(f => f.name===name)).map(name =>
                <option key={name} value={name}>{name} · not saved</option>)}
            </select>
          )}
          {webgl && (
            <>
              <select
                aria-label="Field display"
                value={view.display}
                onChange={(e) => update({ ...view, display: e.target.value as StudyView["display"] })}
              >
                {["Slice", "Surface", "Clip", "Isosurface", "Volume",...(vectors||view.display==="Streamlines"?["Streamlines"]:[]),...(motion||view.display==="Deformation"?["Deformation"]:[])].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
              {view.display==="Isosurface"&&<label>Level {Math.round(100*(view.level??0.5))}%
                <input aria-label="Isosurface level" type="range" min="0" max="1" step="0.01" value={view.level??0.5} onChange={e=>update({...view,level:+e.target.value})}/></label>}
              {section && (
                <>
                  <select
                    aria-label="Section normal"
                    value={view.axis}
                    onChange={(e) => update({ ...view, axis: +e.target.value })}
                  >
                    {["X", "Y", "Z"].map((a, i) => (
                      <option key={a} value={i}>
                        {a}
                      </option>
                    ))}
                  </select>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    aria-label="Section position"
                    value={view.position}
                    onChange={(e) => update({ ...view, position: +e.target.value })}
                  />
                  {model.format === 3 && (
                    <small>{numeric((view.position - 0.5) * model.size[view.axis], 4)} µm</small>
                  )}
                </>
              )}
            </>
          )}
          <select
            aria-label="Color scale"
            value={view.palette ?? ""}
            onChange={(e) =>
              update({ ...view, palette: (e.target.value || undefined) as StudyView["palette"] })
            }
          >
            <option value="">Auto colors</option>
            {Object.keys(palettes).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          {webgl && field && (
            <label>
              <input type="checkbox" checked={view.showMax ?? defaultMaximumMarker(view.display, field.name)}
                onChange={e => update({...view, showMax: e.target.checked})} />
              Domain maximum
            </label>
          )}
          {field && <label><input type="checkbox" checked={!!view.range}
            onChange={e => update({...view, range:e.target.checked ? [low,high > low ? high : low+1] : undefined})}/>
            Fixed range</label>}
          {view.range && field && (["Minimum","Maximum"] as const).map((name,i) => (
            <input key={name+view.range!.join(",")} aria-label={"Color "+name.toLowerCase()}
              type="number" step="any" defaultValue={view.range![i]}
              onKeyDown={e => { if (e.key==="Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
              onBlur={e => {
                const value = e.currentTarget.valueAsNumber;
                const range: [number,number] = [low,high];
                range[i] = value;
                if (Number.isFinite(value) && range[0] < range[1]) update({...view,range});
                else e.currentTarget.value = String(view.range![i]);
              }}/>
          ))}
          {field &&
            data &&
            ("observables" in data
              ? companionVector(
                  data.fields.filter((f) => f.planar),
                  field.name,
                )?.planar
              : view.display === "Slice" && data.fields[fieldIndex].vectors) && (
              <label>
                <input
                  type="checkbox"
                  checked={!!view.vectors}
                  onChange={(e) => update({ ...view, vectors: e.target.checked })}
                />
                Vector arrows
              </label>
            )}
          {(model.format === 2 || section) && (
            <label>
              <input
                type="checkbox"
                checked={view.overlay}
                onChange={(e) => update({ ...view, overlay: e.target.checked })}
              />{" "}
              Mesh overlay
            </label>
          )}
        </div>
      )}
      </>}
      {model.format === 3 && !webgl ? (
        <>
          <Geometry model={model} />
          <small>XY projection · Interactive 3D views require WebGL.</small>
        </>
      ) : !ready ? (
        <div className="study-view-empty">
          <strong>{mesh ? "Mesh" : view.field || "Solved field"}</strong>
          <small>{field&&!supported?"Choose a field compatible with this display.":loading ? "Loading saved sample…" : busy ? "Waiting for results…" :
            sample ? "This view was not saved for this sample." :
            preview ? "Preview once to configure this plot, or use the default when you run." :
            "Appears automatically when samples finish."}</small>
          {!busy && !loading && (preview || sample) && (
            <button onClick={() => load(mesh ? "mesh" : "solve")}>
              {sample ? mesh ? "Compute missing mesh" : "Compute missing field" :
                mesh ? "Preview mesh" : "Preview fields"}
            </button>
          )}
        </div>
      ) : model.format === 2 ? (
        <>
          <div className="variant-preview study-planar">
            <Drawing
              embedded
              active
              project={model}
              view={mesh ? "mesh" : field ? "result" : "design"}
              data={data && "observables" in data && (mesh || field) ? data : null}
              fieldIndex={fieldIndex}
              low={low}
              high={high}
              palette={palette}
              light={light}
              zoom={zoom}
              zoomTo={zoomTo}
              showMesh={view.overlay}
              tool="pan"
              selected="domain"
              outlines
              grid={false}
              snap={false}
              reference={false}
              paired={false}
              busy={false}
              streamlines={false}
              selectedCell={-1}
              path={null}
              profile={false}
              contours={false}
              smoothMap={false}
              contourLabels={false}
              scaleBar={false}
              materialsOnly={view.mode === "Geometry" && !!view.materials}
              ids={hidden}
              face={-1}
              measure={false}
              log={false}
              labels={false}
              vectors={!!view.vectors}
              point={null}
              vertical={false}
              placingProbe={false}
              selectRegion={noop}
              drawPath={noop}
              pick={noop}
              edge={noop}
              inspect={noop}
              distance={noop}
              editDimension={noop}
              preview={noop}
              commit={noop}
              select={noop}
              probe={noop}
              message={noop}
              cancel={noop}
            />
          </div>
          {field && (
            <div className="study-legend">
              <span>{numeric(low, 5)}</span>
              <i style={{ background: "linear-gradient(90deg," + palettes[palette].join(",") + ")" }} />
              <span>
                {numeric(high, 5)} {field.unit}
              </span>
            </div>
          )}
        </>
      ) : (
        <div className="study-cad">
          {figure ? (
            <SceneView fig={figure} rig={camera} deformation={fieldMode&&view.display==="Deformation"&&motion?{vectors:motion,factor:1,playing:false}:undefined} />
          ) : (
            <Cad
              p={model}
              r={null}
              mode="Study"
              selected={-1}
              hidden={hidden}
              light={light}
              tool="select"
              snap={false}
              presentation={false}
              dimensionLabels={false}
              appearance={appearance}
              measuring={false}
              rig={camera}
              grid
              frame
              contact="sink"
              scope={-1}
              method={null}
              choose={noop}
              insert={noop}
              assign={noop}
              editContacts={noop}
              preview={noop}
              commit={noop}
              menu={noop}
            />
          )}
        </div>
      )}
      {mesh && data && (
        <small>
          {data.points.length.toLocaleString()} nodes · {data.cells.length.toLocaleString()}{" "}
          {model.format === 2 ? "triangles" : "tetrahedra"}
        </small>
      )}
    </>
  );
}

export function IndependentModel({linked, ...props}: Omit<React.ComponentProps<typeof StudyModel>, "camera"> & {linked?: StudioCamera}) {
  const { view, update } = props;
  const [camera] = useState(() => new StudioCamera(view.camera, view.pose));
  const latest = useRef({ view, update });
  latest.current = { view, update };
  useEffect(() => camera.dispose, [camera]);
  // Share the pose, not the WebGL renderer. Each panel owns its canvas.
  useEffect(() => {
    if (!linked) return camera.subscribe((pose, final) => {
      if (final) latest.current.update({ ...latest.current.view, pose });
    });
    const receive = (pose: StudioCamera["pose"]) => camera.orbit(pose,send);
    const send = (pose: StudioCamera["pose"]) => linked.orbit(pose,receive);
    receive(linked.pose);
    const stopReceiving = linked.subscribe(receive);
    const stopSending = camera.subscribe(send);
    return () => { stopReceiving(); stopSending(); };
  },[camera,linked]);
  return <StudyModel {...props} camera={camera} update={(next) => update({ ...next, pose: camera.pose })} />;
}

function PlotLibrary({dimension,view,pose,apply}:{dimension:number;view:StudyView;pose:()=>StudioCamera["pose"];apply:(v:StudyView)=>void}){
  const key="studio.plots."+dimension;
  const [message,report]=useState("");
  const [plots,list]=useState<{name:string;view:StudyView}[]>([]);
  useEffect(()=>{
    function refresh(){
      try{
        const saved=JSON.parse(localStorage.getItem(key)??"[]");
        if(!Array.isArray(saved)||saved.length>50)throw Error();
        for(const p of saved){
          if(!p?.view||typeof p.name!=="string")throw Error();
          checkView(p.view);
        }
        list(saved);
      }catch{report("Cannot read saved plots.")}
    }
    refresh();
    window.addEventListener("storage",refresh);
    window.addEventListener("studio-plots",refresh);
    return ()=>{window.removeEventListener("storage",refresh);window.removeEventListener("studio-plots",refresh)};
  },[key]);
  function save(next:typeof plots){
    try{
      if(next.length>50)throw Error();
      next.forEach(p=>checkView(p.view));
      localStorage.setItem(key,JSON.stringify(next));
      window.dispatchEvent(new Event("studio-plots"));
      report("");
    }catch{report("Unable to store plot. Check storage or remove a saved plot.")}
  }
  return <div className="study-view-tools">
   <select aria-label="Plot library" value="" onChange={e=>{
     const action=e.target.value;
     if(action==="save"){
       const name=prompt("Save plot as",view.field||view.mode)?.trim();
       if(!name||plots.some(p=>p.name===name)&&!confirm("Replace "+name+"?"))return;
       save([...plots.filter(p=>p.name!==name),{name,view:{...view,pose:dimension===3?pose():undefined}}]);
     }else if(action==="remove"){
       const name=prompt("Name of plot to remove");
       if(name)save(plots.filter(p=>p.name!==name));
     }else if(action)apply(plots[Number(action)].view);
   }}>
     <option value="" disabled>Plot library</option>
     <option value="save">Save current plot…</option>
     {plots.map((p,i)=><option value={i} key={i}>{p.name}</option>)}
     {!!plots.length&&<option value="remove">Remove plot…</option>}
   </select>{message&&<small>{message}</small>}
  </div>
}
