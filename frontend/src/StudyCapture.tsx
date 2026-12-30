import { useEffect, useRef, useState } from "react";
import { downloadBlob } from "./archive";

// Render into one fixed-size canvas. The renderer can replace its own canvas
// between samples, particularly when a saved mesh is read asynchronously.
export function StudyCapture({index, count, playing, play, name}: {
  index:number; count:number; playing:boolean; play:(value:boolean)=>void; name:string;
}) {
  const toolbar = useRef<HTMLDivElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const [recording, record] = useState(false);
  const [error, fail] = useState("");
  const mime = typeof MediaRecorder !== "undefined" && ["video/webm","video/mp4"].find(type => MediaRecorder.isTypeSupported(type));
  const filename = name.replace(/[^\p{L}\p{N} _.-]/gu,"-");
  const frame = useRef({index,name});
  frame.current = {index,name};
  useEffect(() => () => {
    const current = recorder.current;
    if (current?.state === "recording") {
      current.onstop = null;
      current.stop();
      current.stream.getTracks().forEach(t => t.stop());
    }
  }, []);
  useEffect(() => {
    if (!playing && recorder.current?.state === "recording") recorder.current.stop();
  },[playing]);

  function capture(video:boolean) {
    fail("");
    const host = toolbar.current!.closest(".board-model")!;
    const first = host.querySelector("canvas");
    if (!first?.width || !first.height) return fail("Wait for the view to finish loading.");
    const canvas = document.createElement("canvas");
    canvas.width = first.width + first.width%2;
    canvas.height = first.height + first.height%2 + 40;
    const context = canvas.getContext("2d")!;
    function draw() {
      const source = host.querySelector("canvas");
      if (!source?.width || !source.height) return;
      context.fillStyle = document.documentElement.classList.contains("light") ? "#fff" : "#101418";
      context.fillRect(0,0,canvas.width,canvas.height);
      context.drawImage(source,0,0,canvas.width,canvas.height-40);
      context.fillStyle = "#202732";
      context.fillRect(0,canvas.height-40,canvas.width,40);
      context.fillStyle = "#fff";
      context.font = "14px sans-serif";
      const legend = host.querySelector(".study-legend");
      const limits = legend ? " · " + [...legend.querySelectorAll("span")].map(s=>s.textContent).join(" – ") : "";
      context.fillText("#"+(frame.current.index+1)+" · "+frame.current.name+limits,12,canvas.height-15,canvas.width-24);
    }
    draw();
    if (!video) {
      canvas.toBlob(blob => blob ? downloadBlob(blob,filename+"-"+(index+1)+".png") : fail("PNG export failed."));
      return;
    }
    if (!mime) return;
    let stream:MediaStream | undefined;
    try {
      stream = canvas.captureStream(12);
      const current = new MediaRecorder(stream,{mimeType:mime});
      const chunks: Blob[] = [];
      current.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      current.onerror = () => fail("Recording failed.");
      current.onstop = () => {
        record(false);
        if (chunks.length) downloadBlob(new Blob(chunks,{type:mime}),filename+"."+mime.split("/")[1]);
        else fail("No frames captured.");
      };
      current.start();
      const timer = window.setInterval(draw, 80);
      current.addEventListener("stop", () => {
        clearInterval(timer);
        current.stream.getTracks().forEach(t => t.stop());
      });
      recorder.current = current;
      record(true);
      play(true);
    } catch {
      stream?.getTracks().forEach(t=>t.stop());
      fail("Recording unavailable in this browser.");
    }
  }
  return <div ref={toolbar} className="study-view-tools">
    <button onClick={()=>capture(false)}>Save PNG</button>
    {count>1 && mime && typeof HTMLCanvasElement.prototype.captureStream === "function" &&
      <button onClick={()=> recording ? play(false) : capture(true)}>
        {recording ? "Stop and save" : "Record playback"}
      </button>}
    {error && <small role="alert">{error}</small>}
  </div>;
}
