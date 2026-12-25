import { useEffect, useState, useRef } from "react";
import { Minus, Pause, Play, Plus, Video, Square, StepBack, StepForward, Repeat, Rewind } from "lucide-react";
import { Choice, Group, NumberBox } from "./controls";
import { volumeFrame } from "./publication";
import { numeric, type Project } from "./model";

export function HeatStudy({ p, edit }: { p: Project; edit: (fn: (draft: Project) => void) => void }) {
  const time = p.transient;
  const previous = useRef(time);
  return (
    <Group>
      <Choice label="Type" value={time ? "time" : "steady"} choices={{ steady: "Stationary", time: "Time dependent" }}
        onChange={type => {
          if ((type === "time") === !!time) return;
          if (time) previous.current = time;
          edit(d => {
            if (type === "steady") delete d.transient;
            else d.transient = previous.current ?? { duration: 20, steps: 40, initial: 293.15, profile: "uniform" };
          });
        }} />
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

export function Timeline({ allowExport=true, duration, last, index, seek, unit="ns", volume=false, light=false, title="" }: {
  allowExport?: boolean; unit?: string; volume?:boolean; light?:boolean; title?:string;
  duration: number; last: number; index: number; seek: (index: number) => void;
}) {
  const [playing, play] = useState(false);
  const [reverse, backwards] = useState(false);
  const [loop, repeat] = useState(false);
  const [speed, setSpeed] = useState(1);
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
  useEffect(() => {
    if (!playing) return;
    const end = reverse ? 0 : last;
    if (index === end && (!loop || recording)) {
      play(false);
      if (recorder.current?.state === "recording") {
        const current=recorder.current;
        setTimeout(()=>{if(current.state==="recording")current.stop();},100);
      }
      return;
    }
    const timer = setTimeout(() => seek(index === end ? last - end : index + (reverse ? -1 : 1)), Math.max(60, Math.min(300, 5000 / last)) / speed);
    return () => clearTimeout(timer);
  }, [playing, index, last, seek, speed, reverse, loop, recording]);
  return (
    <div ref={strip} className="time-strip">
      <button disabled={recording || !index} aria-label="Previous frame" onClick={()=>{play(false);seek(index-1)}}><StepBack/></button>
      <button disabled={recording} aria-label={playing ? "Pause" : "Play"} onClick={() => {
        if (!playing && index === (reverse ? 0 : last)) seek(reverse ? last : 0);
        play(!playing);
      }}>{playing ? <Pause /> : <Play />}</button>
      <button disabled={recording || index>=last} aria-label="Next frame" onClick={()=>{play(false);seek(index+1)}}><StepForward/></button>
      <button disabled={recording} aria-label="Reverse playback" aria-pressed={reverse} onClick={()=>backwards(!reverse)}><Rewind/></button>
      <button disabled={recording} aria-label="Loop playback" aria-pressed={loop} onClick={()=>repeat(!loop)}><Repeat/></button>
      <button disabled={recording} aria-label="Playback speed" data-help="Cycle between 1×, 2× and half speed."
        onClick={()=>setSpeed(speed === 2 ? 0.5 : speed*2)}>{speed}×</button>
      <input disabled={recording} aria-label="Time frame" type="range" min={0} max={last} value={index}
        aria-valuetext={numeric(duration * index / last) + " "+unit}
        onChange={e => {play(false); seek(+e.target.value)}} />
      <output>{numeric(duration * index / last)} / {numeric(duration)} {unit}</output>
      {failure || (supported && (allowExport || recording) && <button aria-label={recording ? "Stop recording" : "Export animation"}
        data-help="Record one playback of the active field and save it as a video."
        onClick={()=>{
          play(false);
          if(recording) recorder.current?.stop();
          else {backwards(false);seek(0);setRecording(true);}
        }}>{recording ? <Square/> : <Video/>}</button>)}
    </div>
  );
}
