import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import { useResultsDock } from "./ResultsPanel";
import { Film, Video } from "lucide-react";
import { GIFEncoder, applyPalette, quantize } from "gifenc";
import { downloadBlob } from "./archive";

function AnimationExport({start, duration, format = "GIF"}: {
  duration: number;
  start: (fps: number) => void;
  format?: "GIF" | "MP4" | "WebM";
}) {
  const gif = format === "GIF";
  const [fps, setFps] = useState(10);
  return <div className="animation-export">
    <button type="button" onClick={() => start(fps)}>
      {gif ? <Film/> : <Video/>} {gif ? "Animated GIF" : "Video " + format}
    </button>
    <select aria-label={gif ? "GIF frame rate" : "Video frame rate"} value={fps} onChange={event => setFps(Number(event.target.value))}
      data-help={`Frames per second for a ${duration} s animation. Higher rates can make motion smoother and files larger.`}>
      {[5, 10, 15, 20, 25, 30].map(rate => <option key={rate} value={rate}>{rate} fps</option>)}
    </select>
  </div>;
}

const videoType = typeof MediaRecorder !== "undefined" &&
  typeof HTMLCanvasElement.prototype.captureStream === "function" &&
  ["video/mp4;codecs=avc1.42E028", "video/mp4", "video/webm;codecs=vp9", "video/webm"]
    .find(type => MediaRecorder.isTypeSupported(type));
const standardVideo = {codec: "avc1.420028", width: 1440, height: 960, bitrate: 8_000_000, latencyMode: "realtime"} as const;


export type ExportFrames = {
  exportIndex: number | null;
  exportCount: number;
  setExportIndex: (index: number | null) => void;
  setExportCount: (count: number) => void;
};

export function AnimationOptions({frames, filename, capture, fail, duration=3, highResolution=false}: {
  highResolution?:boolean;
  duration?: number;
  frames: ExportFrames;
  filename: string;
  capture: (video: boolean, width:number, height:number) => HTMLCanvasElement | Promise<HTMLCanvasElement>;
  fail: (message: string) => void;
}) {
  const {exportIndex, setExportIndex, exportCount, setExportCount} = frames;
  const docked=useResultsDock();
  const snapshot = useEffectEvent(capture);
  const [gifFps, setGifFps] = useState(10);
  const encoder = useRef<ReturnType<typeof GIFEncoder> | null>(null);
  const [exactMp4, setExactMp4] = useState(false);
  const [uhd,setUhd]=useState(false);
  const [canUhd,setCanUhd]=useState(false);
  const avc=uhd && exactMp4 && highResolution
    ? {...standardVideo,codec:"avc1.640033",width:3840,height:2160,bitrate:36_000_000} : standardVideo;
  useEffect(() => {
    if (typeof VideoEncoder !== "undefined") {
      if(highResolution)void VideoEncoder.isConfigSupported({...standardVideo,codec:"avc1.640033",width:3840,height:2160,bitrate:36_000_000,framerate:30})
        .then(result=>setCanUhd(!!result.supported)).catch(()=>setCanUhd(false));
      void VideoEncoder.isConfigSupported({...standardVideo, framerate: 30})
        .then(result => setExactMp4(!!result.supported)).catch(() => setExactMp4(false));
    }
  }, [highResolution]);
  const format = exactMp4 || (videoType && videoType.startsWith("video/mp4")) ? "MP4" : videoType ? "WebM" : null;
  const video = useRef<
    {encoder: VideoEncoder; muxer: Muxer<ArrayBufferTarget>; fps: number} |
    {canvas: HTMLCanvasElement; recorder: MediaRecorder; start?: number} | null
  >(null);
  const exporting = exportIndex !== null;
  useEffect(() => () => setExportIndex(null), [setExportIndex]);
  // Discard partial files on cancellation, navigation or a change of result.
  useEffect(() => {
    if (!exporting) return;
    return () => {
      const current = video.current;
      video.current = null;
      if (!current) return;
      if ("encoder" in current) {
        if (current.encoder.state !== "closed") current.encoder.close();
        return;
      }
      current.recorder.onstop = null;
      current.recorder.onerror = null;
      if (current.recorder.state !== "inactive") current.recorder.stop();
      current.recorder.stream.getTracks().forEach(track => track.stop());
    };
  }, [exporting]);

  // Both formats use the same solved frames, scale and captions.
  useEffect(() => {
    if (exportIndex === null) {
      encoder.current = null;
      return;
    }
    let cancelled = false;
    let timer: number | undefined;
    const request = requestAnimationFrame(async () => {
      const current = video.current;
      try {
        let frame = await snapshot(!!current,avc.width,avc.height);
        if (cancelled) return;
        if (current && (frame.width !== avc.width || frame.height !== avc.height)) {
          const output = document.createElement("canvas");
          output.width = avc.width;
          output.height = avc.height;
          const context = output.getContext("2d")!;
          const scale = Math.min(output.width / frame.width, output.height / frame.height);
          const w = frame.width * scale, h = frame.height * scale;
          context.drawImage(frame, (output.width-w)/2, (output.height-h)/2, w, h);
          frame = output;
        }
        if (current && "encoder" in current) {
          const {encoder, muxer, fps} = current;
          const timestamp = Math.round(exportIndex * 1_000_000 / fps);
          const duration = Math.round((exportIndex + 1) * 1_000_000 / fps) - timestamp;
          const sample = new VideoFrame(frame, {timestamp, duration});
          try {
            encoder.encode(sample, {keyFrame: exportIndex % fps === 0});
          } finally {
            sample.close();
          }
          if (exportIndex + 1 < exportCount) {
            setExportIndex(exportIndex + 1);
            return;
          }
          await encoder.flush();
          if (video.current !== current) return;
          muxer.finalize();
          downloadBlob(new Blob([muxer.target.buffer], {type: "video/mp4"}), filename + ".mp4");
          setExportIndex(null);
          return;
        }
        if (current) {
          const {canvas, recorder} = current;
          if (recorder.state === "inactive") recorder.start();
          canvas.getContext("2d")!.drawImage(frame, 0, 0);
          // Pace the MediaRecorder fallback against one clock, including render time.
          current.start ??= performance.now();
          const deadline = current.start + (exportIndex + 1) * duration * 1000 / exportCount;
          timer = window.setTimeout(() => {
            if (recorder.state !== "recording") return;
            if (exportIndex + 1 < exportCount) setExportIndex(exportIndex + 1);
            else recorder.stop();
          }, Math.max(0, deadline - performance.now()));
          return;
        }
        const gif = encoder.current ??= GIFEncoder();
        let context = frame.getContext("2d");
        if (!context) {
          // A WebGL plot needs a separate canvas for pixel readback.
          const copy = document.createElement("canvas");
          copy.width = frame.width;
          copy.height = frame.height;
          context = copy.getContext("2d")!;
          context.drawImage(frame, 0, 0);
        }
        const pixels = context.getImageData(0, 0, frame.width, frame.height).data;
        const palette = quantize(pixels, 256);
        // Round boundaries in centiseconds so fractional delays never accumulate drift.
        const delay = Math.round((exportIndex + 1) * 100 / gifFps) - Math.round(exportIndex * 100 / gifFps);
        gif.writeFrame(applyPalette(pixels, palette), frame.width, frame.height, {palette, repeat: 0, delay: delay * 10});
        if (exportIndex + 1 < exportCount) {
          setExportIndex(exportIndex + 1);
          return;
        }
        gif.finish();
        downloadBlob(new Blob([gif.bytes()], {type: "image/gif"}), filename + ".gif");
      } catch {
        if (cancelled || current !== video.current) return;
        fail("Could not export the animation. Wait for the plot to load and try again.");
      }
      setExportIndex(null);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(request);
      clearTimeout(timer);
    };
  }, [exportIndex, exportCount, gifFps, filename, setExportIndex, fail, duration]);

  return <>
      {docked && <div className="animation-heading"><strong>Animation</strong><span>{Number(duration.toFixed(2))} s</span></div>}
      <AnimationExport duration={duration} start={fps => {
        setGifFps(fps);
        setExportCount(Math.round(duration * fps));
        setExportIndex(0);
      }}/>
      {highResolution && exactMp4 && canUhd && <label>Video size
        <select aria-label="Video size" value={uhd?"4k":"standard"} disabled={exporting}
          onChange={event=>setUhd(event.target.value==="4k")}>
          <option value="standard">1440 × 960</option>
          <option value="4k">4K · 3840 × 2160</option>
        </select>
      </label>}
      {format && <AnimationExport duration={duration} format={format} start={fps => {
        if (exactMp4) {
          const muxer = new Muxer({
            target: new ArrayBufferTarget(), fastStart: "in-memory",
            video: {codec: "avc", width: avc.width, height: avc.height, frameRate: fps},
          });
          const encoder = new VideoEncoder({
            output: (chunk, metadata) => muxer.addVideoChunk(chunk, metadata),
            error: () => {
              if (video.current && "encoder" in video.current && video.current.encoder === encoder) {
                setExactMp4(false);
                setExportIndex(null);
                fail("MP4 encoding failed. Try exporting again with the browser recorder.");
              }
            },
          });
          encoder.configure({...avc, framerate: fps});
          video.current = {encoder, muxer, fps};
          setExportCount(Math.round(duration * fps));
          setExportIndex(0);
          return;
        }
        if (!videoType) return;
        const canvas = document.createElement("canvas");
        canvas.width = 1440;
        canvas.height = 960;
        let stream: MediaStream | undefined;
        try {
          stream = canvas.captureStream(fps);
          const recorder = new MediaRecorder(stream, {mimeType: videoType, videoBitsPerSecond: 8_000_000});
          const chunks: Blob[] = [];
          recorder.ondataavailable = event => {
            if (event.data.size) chunks.push(event.data);
          };
          recorder.onerror = () => {
            recorder.onstop = null;
            fail("Video recording failed. Try exporting a GIF.");
            setExportIndex(null);
          };
          recorder.onstop = () => {
            if (chunks.length) {
              downloadBlob(new Blob(chunks, {type: recorder.mimeType}), filename + "." + format.toLowerCase());
            } else fail("No video frames were recorded.");
            setExportIndex(null);
          };
          video.current = {canvas, recorder};
          setExportCount(Math.round(duration * fps));
          setExportIndex(0);
        } catch {
          stream?.getTracks().forEach(track => track.stop());
          fail("Video recording is unavailable. Try exporting a GIF.");
        }
      }}/>}
  </>;
}
