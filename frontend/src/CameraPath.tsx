import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Film, X } from "lucide-react";
import { Matrix4, Quaternion, Vector3 } from "three";
import type { Pose, StudioCamera } from "../vendor/scientific-renderer";

function keyframe(pose: Pose) {
  const center = new Vector3().copy(pose.center);
  const eye = new Vector3().copy(pose.eye);
  const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(eye, center, new Vector3().copy(pose.up)));
  return { center, rotation, radius: eye.distanceTo(center) };
}

export function CameraPath({rig, canvas}: {rig:StudioCamera; canvas:RefObject<HTMLElement|null>}) {
  const id = useId();
  const [views, setViews] = useState<Pose[]>([]);
  const [seconds, duration] = useState(2);
  const [playing, play] = useState(false);
  const [error, fail] = useState("");
  const cancel = useRef(()=>{});
  useEffect(()=>()=>cancel.current(),[rig]);
  const mimeType = typeof MediaRecorder !== "undefined" && ["video/webm","video/mp4"].find(type=>MediaRecorder.isTypeSupported(type));
  function run(record:boolean) {
    fail("");
    const scene = canvas.current?.querySelector<HTMLCanvasElement>("canvas");
    if (!scene) return fail("Open a 3D view first.");
    const keys = views.map(keyframe);
    let frame = 0, stream:MediaStream|undefined, recorder:MediaRecorder|undefined;
    let discard = false;
    function finish(abort=false) {
      discard = abort;
      cancelAnimationFrame(frame);
      if (recorder?.state === "recording") recorder.stop();
      stream?.getTracks().forEach(track=>track.stop());
      cancel.current = ()=>{};
      play(false);
    }
    cancel.current = ()=>finish(true);
    rig.restore("iso",views[0]);
    if (record && mimeType) {
      try {
        stream = scene.captureStream(30);
        recorder = new MediaRecorder(stream,{mimeType, videoBitsPerSecond:12000000});
        const chunks: Blob[] = [];
        recorder.ondataavailable = e=>{if(e.data.size) chunks.push(e.data)};
        recorder.onerror = ()=>{finish(true); fail("Video recording failed.")};
        recorder.onstop = ()=>{
          if (discard) return;
          if (!chunks.length) return fail("No frames recorded.");
          const link=document.createElement("a");
          link.href=URL.createObjectURL(new Blob(chunks,{type:mimeType}));
          link.download="OptiFEM-camera."+mimeType.split("/")[1];
          link.click();
          setTimeout(()=>URL.revokeObjectURL(link.href),30000);
        };
        recorder.start();
      } catch {
        finish(true);
        return fail("Video capture unavailable in this browser.");
      }
    }
    play(true);
    let start:number|undefined;
    function tick(now:number) {
      start ??= now;
      const progress = Math.min(keys.length-1,(now-start)/(seconds*1000));
      const i = Math.min(keys.length-2,Math.floor(progress));
      const a = keys[i], b = keys[i+1], t = progress-i, ease = t*t*(3-2*t);
      const rotation = a.rotation.clone().slerp(b.rotation,ease);
      const center = a.center.clone().lerp(b.center,ease);
      const radius = a.radius * (b.radius/a.radius)**ease;
      const eye = new Vector3(0,0,radius).applyQuaternion(rotation).add(center);
      const up = new Vector3(0,1,0).applyQuaternion(rotation);
      rig.restore("iso",{eye:{...eye},center:{...center},up:{...up}});
      if(progress<keys.length-1) frame = requestAnimationFrame(tick);
      else frame = requestAnimationFrame(()=>finish());
    }
    frame = requestAnimationFrame(tick);
  }
  return <>
    <button aria-label="Camera path" popoverTarget={id} data-help="Save views and animate the camera between them."><Film/></button>
    {createPortal(<div id={id} popover="auto" className="camera-path" role="dialog" aria-label="Camera path">
      <div className="spread"><strong>Camera path</strong><button popoverTarget={id} aria-label="Close camera path"><X/></button></div>
      <div className="path-views">
        {views.map((view,i)=><button key={i} disabled={playing} onClick={()=>rig.restore("iso",view)}>View {i+1}</button>)}
        <button disabled={playing || views.length>=8} onClick={()=>setViews([...views,structuredClone(rig.pose)])}>Add view</button>
        {!!views.length && <button disabled={playing} onClick={()=>setViews(views.slice(0,-1))}>Remove last</button>}
      </div>
      {views.length>=2 && <>
        <label>Per move <input type="range" min="1" max="8" value={seconds} disabled={playing} onChange={e=>duration(Number(e.target.value))}/> {seconds} s</label>
        {playing ? <button onClick={()=>cancel.current()}>Stop</button> : <>
          <button onClick={()=>run(false)}>Preview</button>
          {mimeType && <button onClick={()=>run(true)}>Export video</button>}
        </>}
      </>}
      {error && <p role="alert">{error}</p>}
    </div>,document.body)}
  </>;
}
