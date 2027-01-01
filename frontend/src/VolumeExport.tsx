import type { ViewExportAction } from "../vendor/scientific-studio";
import {useEffect,useState} from "react";
import {downloadBlob} from "./archive";
import { ExportMenu } from "./ExportMenu";
import { AnimationOptions } from "./AnimationOptions";
import { numeric } from "./model";
import { volumeFrame } from "./publication";
import type { useVolumeWorkspace } from "./volume";

type Props = ReturnType<typeof useVolumeWorkspace>["VolumeCanvas"];

export function VolumeExport({state, png, viewExports}: {state: Props; viewExports: ViewExportAction[]; png: () => Promise<void>}) {
  const {exportIndex, setExportIndex, exportCount, phaseAvailable, viewing, timeline, lastFrame,
    view, motion, light, p, fail, figure, cad} = state;
  const [capture,setCapture]=useState<AbortController>();
  useEffect(()=>()=>capture?.abort(),[capture]);
  const wave = view === "Wavefield" && (!state.options.wavefield?.strength || (state.options.wavefield.optical==="Propagation" || (state.options.wavefield.optical==="Phase" && !!state.options.wavefield.fronts))) && !state.options.wavefield?.scattering;
  const tracks = (view === "Streamlines" || (state.visual.style!=="Traces" && state.visual.style!=="Arrows")) && !state.otherPlot && !!figure?.trajectories.length &&
    (state.options.animate || figure.trajectories.some(track => track.seconds));
  const animated = viewing && (state.sceneTrack || wave || tracks || (state.visual.boundary && !!state.flow && state.options.animate) || (view === "Deformation" && motion && (state.modalPlayback || state.rotorPlayback)) || (view!=="Wavefield" && phaseAvailable) || (timeline && lastFrame > 0));

  const caption = timeline && lastFrame > 0 ? numeric(timeline.duration * state.frame / lastFrame, 5) + " ns"
    : state.sceneTrack && view!=="Deformation" ? "Camera sequence"
    : tracks ? "Trajectory playback"
    : view==="Deformation" && state.result?.rotor ? (state.result.rotor.motion==="torque"?"Start → ":"Prescribed ")+numeric(state.result.rotor.rpm,5)+" rpm"+(state.heldAngle!==undefined?" · Rotor held":"")+" · 1/"+((state.result.rotor.slowdown??2000)/state.rate)+" speed"+(state.airflow && state.result.rotor.stator && state.stageRows!=="rotor" && !state.visual.spread?" · Stator FEM":"")
    : view === "Deformation" ? "Displacement ×" + numeric(state.trueScale ? 1 : state.amplification, 4)
    : numeric((exportIndex ?? 0) * 360 / exportCount) + "°";

  return <ExportMenu exportIndex={exportIndex} exportCount={exportCount} cancel={() => setExportIndex(null)}
    disabled={!(figure || cad || viewExports.length)} png={figure || cad ? png : undefined}>
      {viewing && !["Streamlines","Wavefield"].includes(view) && <div className="scene-sizes" role="group" aria-label="High resolution PNG">{[3840,7680,15360].map(width=><button type="button" key={width}
        disabled={!!capture || width>7680 && (state.cycling || !!state.options.animate && !!(state.visual.boundary || figure?.trajectories.length && state.visual.style!=="Traces"))}
        data-help="Render the primary viewport in tiles without HTML controls or scales."
        onClick={()=>{
          const canvas=state.canvas.current?.querySelector(".scene-view canvas");
          if(!canvas)return fail("Open a 3D result first.");
          const controller=new AbortController();
          if(width>7680)setCapture(controller);
          canvas.dispatchEvent(new CustomEvent("capture-tiles",{detail:{width,fail,signal:controller.signal,finish:()=>setCapture(undefined)}}));
        }}>
        {width===3840?"4K":width===7680?"8K":"16K"} scene <span>PNG</span></button>)}</div>}
      {capture && <button type="button" onClick={()=>capture.abort()}>Cancel 16K export</button>}
      {viewing && view==="Wavefield" && <div className="scene-sizes" role="group" aria-label="High resolution PNG">{[3840,7680].map(width=><button type="button" key={width} onClick={()=>{
        try{
          const frame=volumeFrame(width,width*9/16,light);
          frame.toBlob(blob=>blob?downloadBlob(blob,p.name+"-"+width+".png"):fail("Canvas too large for this browser."));
        }catch(error){fail((error as Error).message);}
      }}>{width===3840?"4K":"8K"} field <span>PNG</span></button>)}</div>}
      {animated && <AnimationOptions highResolution duration={state.exportDuration} frames={state} filename={p.name + "-" + view} fail={fail} capture={(video,w,h) => {
        const width=video?w:900, height=video?h:600;
        const frame = volumeFrame(width,height,light);
        const context = frame.getContext("2d")!;
        context.globalCompositeOperation = "destination-over";
        context.fillStyle = light ? "#ffffff" : "#101a28";
        context.fillRect(0, 0, frame.width, frame.height);
        context.globalCompositeOperation = "source-over";
        context.fillStyle = light ? "#18334c" : "#deedff";
        const scale = frame.width / 900;
        context.scale(scale, scale);
        context.font = "600 15px system-ui";
        context.fillText(p.name + " · " + (wave ? state.options.wavefield?.component ?? state.components[0]?.name ?? view : state.field?.name ?? view), 14, 21, 620);
        context.textAlign = "right";
        context.fillText(caption, 900 - 14, 21, 230);
        return frame;
      }}/>}
      {viewExports.length>0 && <>
        <strong>Viewport with annotations</strong>
        {viewExports.map(({label,title,run})=>
          <button type="button" key={label} title={title} onClick={run}>{label}</button>)}
      </>}
  </ExportMenu>;
}
