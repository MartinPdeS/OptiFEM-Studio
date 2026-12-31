import { type ReactNode, useEffect, useState, useRef } from "react";
import { PlaybackBar, usePlayback } from "../vendor/scientific-studio/components";
import { Minus, Plus, Video, Square } from "lucide-react";
import { Group, NumberBox } from "./controls";
import { volumeFrame } from "./publication";
import { numeric, type Project } from "./model";

export function HeatStudy({ p, edit }: { p: Project; edit: (fn: (draft: Project) => void) => void }) {
  const time = p.transient;
  if (!time) return null;
  return (
    <Group name="Time stepping">
      {time && <>
        <NumberBox label="Duration" value={time.duration} unit="ns" min={1e-6} max={1e12}
          onChange={v => edit(d => d.transient!.duration = v)} />
        <div className="option-row" data-help={numeric(time.duration / time.steps) + " ns per step"}>
          Time steps
          <div className="row">
            <button aria-label="Fewer time steps" disabled={time.steps <= 1}
              onClick={() => edit(d => d.transient!.steps = Math.max(1, time.steps - (time.steps > 10 ? 10 : 1)))}><Minus /></button>
            <output>{time.steps}</output>
            <button aria-label="More time steps" disabled={time.steps >= 200}
              onClick={() => edit(d => d.transient!.steps = Math.min(200, time.steps + (time.steps >= 10 ? 10 : 1)))}><Plus /></button>
          </div>
        </div>
      </>}
    </Group>
  );
}

export function Timeline({ playbackControls, allowExport=true, duration, last, index, seek, unit="ns", volume=false, light=false, title="" }: {
  playbackControls?: (playing: boolean, toggle: () => void) => ReactNode;
  allowExport?: boolean; unit?: string; volume?:boolean; light?:boolean; title?:string;
  duration: number; last: number; index: number; seek: (index: number) => void;
}) {
  const controller = usePlayback();
  const {play, backwards} = controller;
  const [recording, setRecording] = useState(false);
  const [failure, warn] = useState("");
  const capture = useRef<HTMLCanvasElement|null>(null);
  const video = useRef<HTMLCanvasElement|null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const supported = typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function";
  useEffect(() => () => {
    const current = recorder.current;
    if (current) {
      current.onstop = null;
      if (current.state !== "inactive") current.stop();
      current.stream.getTracks().forEach(t => t.stop());
    }
  }, []);
  useEffect(() => {
    if (!recording || recorder.current || index !== 0) return;
    const source = volume
      ? strip.current?.closest(".v-center")?.querySelector<HTMLCanvasElement>(".plots3 canvas")
      : strip.current?.closest(".stage")?.querySelector<HTMLCanvasElement>("#canvas");
    if (!source) { setRecording(false); return; }
    const chunks: Blob[] = [];
    // Render the actual triangles at recording resolution instead of enlarging the finished bitmap.
    if(!volume){
      capture.current=source;
      source.dataset.captureRatio=String(Math.min(4,1920/Math.max(source.clientWidth,source.clientHeight,1)));
      source.dispatchEvent(new Event("capture-resolution"));
    }
    if(volume){
      const frame=document.createElement("canvas");
      frame.width=1920;
      frame.height=1080;
      video.current=frame;
    }
    const stream = (video.current??source).captureStream(30);
    try {
      const mimeType=["video/mp4;codecs=avc1.42E028","video/webm;codecs=vp9","video/webm"].find(type=>MediaRecorder.isTypeSupported(type));
      const current = new MediaRecorder(stream,{...(mimeType?{mimeType}:{}),videoBitsPerSecond:8_000_000});
      recorder.current = current;
      current.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      current.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        recorder.current = null;
        video.current = null;
        setRecording(false);
        if (!chunks.length) return warn("Recording unavailable");
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob(chunks,{type:current.mimeType}));
        a.download = "OptiFEM-"+duration+unit+"."+(current.mimeType.includes("mp4") ? "mp4" : "webm");
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href),10000);
      };
      current.start();
      play(true);
    } catch {
      stream.getTracks().forEach(t=>t.stop());
      recorder.current = null;
      setRecording(false);
      warn("Recording unavailable");
    }
  }, [recording,index,duration,volume,unit]);
  useEffect(()=>{
    if(!recording || !volume || !video.current)return;
    const frame=video.current;
    try {
      const pen=frame.getContext("2d")!;
      pen.fillStyle=light?"white":"#101a28";
      pen.fillRect(0,0,1920,1080);
      pen.drawImage(volumeFrame(1920,1010,light),0,70);
      pen.fillStyle=light?"#18334c":"#deedff";
      pen.font="600 32px system-ui";
      pen.fillText(title,36,48,1500);
      pen.textAlign="right";
      pen.fillText(numeric(duration*index/last,6)+" "+unit,1884,48);
      pen.textAlign="left";
    } catch {
      play(false);
      warn("Capture failed");
      if(recorder.current?.state==="recording"){
        recorder.current.ondataavailable=null;
        recorder.current.stop();
      }
    }
  },[recording,volume,index,light,title,duration,last,unit]);
  useEffect(()=>{
    if(!recording)return;
    return ()=>{
      const source=capture.current;
      if(!source)return;
      delete source.dataset.captureRatio;
      source.dispatchEvent(new Event("capture-resolution"));
      capture.current=null;
    };
  },[recording]);
  return (
    <>
    {playbackControls?.(controller.playing, () => {
      if (!controller.playing && index === (controller.reverse ? 0 : last)) seek(controller.reverse ? last : 0);
      play(!controller.playing);
    })}
    <PlaybackBar controller={controller} strip={strip} recording={recording} duration={duration} last={last}
      index={index} seek={seek} unit={unit} onEnd={()=>{
        const current=recorder.current;
        if(current?.state==="recording") setTimeout(()=>{if(current.state==="recording")current.stop();},100);
      }}>
      {failure || (supported && (allowExport || recording) && <button aria-label={recording ? "Stop recording" : "Export animation"}
        data-help="Record one playback of the active field and save it as a video."
        onClick={()=>{
          play(false);
          if(recording) recorder.current?.stop();
          else {backwards(false);seek(0);setRecording(true);}
        }}>{recording ? <Square/> : <Video/>}</button>)}
    </PlaybackBar>
    </>
  );
}
