import {downloadBlob} from "./archive";
import { ExportMenu } from "./ExportMenu";
import { AnimationOptions } from "./AnimationOptions";
import { numeric } from "./model";
import { volumeFrame } from "./publication";
import type { useVolumeWorkspace } from "./volume";

type Props = ReturnType<typeof useVolumeWorkspace>["VolumeCanvas"];

export function VolumeExport({state, png}: {state: Props; png: () => Promise<void>}) {
  const {exportIndex, setExportIndex, exportCount, phaseAvailable, viewing, timeline, lastFrame,
    view, motion, light, p, fail, figure, cad} = state;
  const wave = view === "Wavefield" && (!state.options.wavefield?.strength || (state.options.wavefield.optical==="Propagation" || (state.options.wavefield.optical==="Phase" && !!state.options.wavefield.fronts))) && !state.options.wavefield?.scattering;
  const tracks = view === "Streamlines" && !state.otherPlot && !!figure?.trajectories.length &&
    (state.options.animate || figure.trajectories.some(track => track.seconds));
  const animated = viewing && (wave || tracks || (view === "Deformation" && motion) || (view!=="Wavefield" && phaseAvailable) || (timeline && lastFrame > 0));

  const caption = timeline && lastFrame > 0 ? numeric(timeline.duration * state.frame / lastFrame, 5) + " ns"
    : tracks ? "Trajectory playback"
    : view === "Deformation" ? "Displacement ×" + numeric(state.trueScale ? 1 : state.amplification, 4)
    : numeric((exportIndex ?? 0) * 360 / exportCount) + "°";

  return <ExportMenu exportIndex={exportIndex} exportCount={exportCount} cancel={() => setExportIndex(null)}
    disabled={!(figure || cad)} png={png}>
      {viewing && view==="Wavefield" && [3840,7680].map(width=><button type="button" key={width} onClick={()=>{
        try{
          const frame=volumeFrame(width,width*9/16,light);
          frame.toBlob(blob=>blob?downloadBlob(blob,p.name+"-"+width+".png"):fail("Canvas too large for this browser."));
        }catch(error){fail((error as Error).message);}
      }}>{width===3840?"4K":"8K"} field <span>PNG</span></button>)}
      {animated && <AnimationOptions frames={state} filename={p.name + "-" + view} fail={fail} capture={video => {
        const frame = volumeFrame(video ? 1440 : 900, video ? 960 : 600, light);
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
  </ExportMenu>;
}
