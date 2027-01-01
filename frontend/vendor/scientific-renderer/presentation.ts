import * as T from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { mountViewport } from "./index";
import type { Vec } from "./layers";

type View = ReturnType<typeof mountViewport>;
/** Presentation-only shading for solid CAD meshes. Leave quantitative
 * field materials and the solver mesh intact. */
export function studioLighting(
  view: View,
  parts: T.Mesh[],
  size: number,
  options: { metalness?: number; roughness?: number; edgeAngle?: number; floor?: boolean } = {},
) {
  const { scene, gl } = view;
  if (!(size > 0) || parts.some((m) => Array.isArray(m.material) || !(m.material instanceof T.MeshBasicMaterial)))
    throw TypeError("Expected unlit CAD parts and positive size");
  const pmrem = new T.PMREMGenerator(gl);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.06);
  room.dispose();
  pmrem.dispose();
  const old = scene.environment,
    enabled = gl.shadowMap.enabled,
    type = gl.shadowMap.type;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = T.PCFSoftShadowMap;
  scene.environment = environment.texture;
  const key = new T.DirectionalLight(0xfff7e7, 2);
  key.position.set(1, -1.3, 2).multiplyScalar(size);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, {
    left: -size,
    right: size,
    bottom: -size,
    top: size,
    near: size * 0.01,
    far: size * 6,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.001 * size;
  const floor = new T.Mesh(new T.PlaneGeometry(size * 5, size * 5), new T.ShadowMaterial({ opacity: 0.21 }));
  floor.position.z = -size * 0.51;
  floor.receiveShadow = true;
  floor.visible = options.floor !== false;
  scene.add(key, floor);
  const saved = parts.map((mesh) => {
    const original = mesh.material as T.MeshBasicMaterial;
    const material = new T.MeshStandardMaterial({
      color: original.color,
      vertexColors: original.vertexColors,
      metalness: options.metalness ?? 0.23,
      roughness: options.roughness ?? 0.48,
      side: original.side,
      opacity: original.opacity,
      transparent: original.transparent,
      depthWrite: original.depthWrite,
      clippingPlanes: original.clippingPlanes,
    });
    const geometry = mesh.geometry,
      cast = mesh.castShadow,
      receive = mesh.receiveShadow;
    if (!geometry.attributes.normal) {
      mesh.geometry = geometry.clone();
      mesh.geometry.computeVertexNormals();
    }
    mesh.material = material;
    mesh.castShadow = mesh.receiveShadow = true;
    const edges = new T.LineSegments(
      new T.EdgesGeometry(mesh.geometry, options.edgeAngle ?? 32),
      new T.LineBasicMaterial({
        color: 0x172636,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        clippingPlanes: original.clippingPlanes,
      }),
    );
    mesh.add(edges);
    return () => {
      mesh.remove(edges);
      edges.geometry.dispose();
      edges.material.dispose();
      if (mesh.geometry !== geometry) mesh.geometry.dispose();
      mesh.geometry = geometry;
      mesh.material = original;
      material.dispose();
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
    };
  });
  return () => {
    for (const restore of saved) restore();
    scene.remove(key, floor);
    floor.geometry.dispose();
    floor.material.dispose();
    key.shadow.dispose();
    scene.environment = old;
    environment.dispose();
    gl.shadowMap.enabled = enabled;
    gl.shadowMap.type = type;
  };
}
export function clipBox(low: Vec, high: Vec) {
  if (low.some((x, i) => !Number.isFinite(x + high[i]) || high[i] <= x)) throw RangeError("Invalid box");
  return low.flatMap((x, i) => {
    const n = new T.Vector3().setComponent(i, 1);
    return [new T.Plane(n, -x), new T.Plane(n.clone().negate(), high[i])];
  });
}
/** Capture a large image using sub-frusta, with a matching aspect ratio.
 * Caller owns the returned canvas. All live camera settings are restored. */
export function tiledImage(view: View, width: number, tile = 2048, strip?:{start:number;rows:number}) {
  if (!Number.isInteger(width) || width < 1 || width > 16384 || !Number.isInteger(tile) || tile < 1 || tile > 4096)
    throw RangeError("Invalid export size");
  const { gl, camera, draw } = view;
  const size = gl.getSize(new T.Vector2()),
    ratio = gl.getPixelRatio(),
    aspect = camera instanceof T.PerspectiveCamera ? camera.aspect : null;
  const prior = camera.view ? { ...camera.view } : null;
  const height = Math.round((width * size.y) / size.x);
  const start=strip?.start??0,rows=strip?.rows??height;
  if(!Number.isInteger(start)||!Number.isInteger(rows)||start<0||rows<1||start+rows>height)throw RangeError("Invalid image strip");
  if (!(height > 0 && height <= 16384 && width * rows <= 67108864))
    throw RangeError("Export exceeds 64 megapixels");
  const out = document.createElement("canvas");
  out.width = width;
  out.height = rows;
  const pen = out.getContext("2d")!;
  const full = prior?.enabled
    ? prior
    : { fullWidth: width, fullHeight: height, offsetX: 0, offsetY: 0, width, height };
  try {
    for (let y = start; y < start+rows; y += tile)
      for (let x = 0; x < width; x += tile) {
        const w = Math.min(tile, width - x),
          h = Math.min(tile, start+rows - y);
        camera.setViewOffset(
          full.fullWidth,
          full.fullHeight,
          full.offsetX + (full.width * x) / width,
          full.offsetY + (full.height * y) / height,
          (full.width * w) / width,
          (full.height * h) / height,
        );
        gl.setDrawingBufferSize(w, h, 1);
        draw();
        pen.drawImage(gl.domElement, x, y-start);
      }
  } finally {
    camera.view = prior;
    if (camera instanceof T.PerspectiveCamera && aspect !== null) camera.aspect = aspect;
    camera.updateProjectionMatrix();
    gl.setDrawingBufferSize(size.x, size.y, ratio);
    draw();
  }
  return out;
}
/** Normalized label coordinates keep text editable in the SVG. */
export function figureSVG(
  panels: { image: HTMLCanvasElement; labels: { x: number; y: number; text: string }[] }[],
  dpi = 300,
  fontPt = 9,
) {
  if (!panels.length || !(dpi > 0 && fontPt > 0)) throw RangeError("Missing panels or invalid print scale");
  const width = panels.reduce((s, p) => s + p.image.width, 0),
    height = Math.max(...panels.map((p) => p.image.height));
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", width / dpi + "in");
  svg.setAttribute("height", height / dpi + "in");
  svg.setAttribute("viewBox", "0 0 " + width + " " + height);
  let offset = 0;
  for (const { image, labels } of panels) {
    const node = document.createElementNS(svg.namespaceURI, "image");
    node.setAttribute("href", image.toDataURL());
    node.setAttribute("x", String(offset));
    node.setAttribute("width", String(image.width));
    node.setAttribute("height", String(image.height));
    svg.append(node);
    for (const label of labels) {
      const text = document.createElementNS(svg.namespaceURI, "text");
      text.setAttribute("x", String(offset + label.x * image.width));
      text.setAttribute("y", String(label.y * image.height));
      text.setAttribute("font-size", String((fontPt * dpi) / 72));
      text.setAttribute("font-family", "sans-serif");
      text.textContent = label.text;
      svg.append(text);
    }
    offset += image.width;
  }
  return new XMLSerializer().serializeToString(svg);
}

/** Capture a timed sequence with browser-supported codecs. */
export async function recordView(
  view: View,
  seconds: number,
  frame: (fraction: number) => void,
  format: "webm" | "mp4" = "webm",
  fps = 30,
) {
  const mimeType = "video/" + format;
  if (
    !Number.isFinite(seconds) ||
    seconds <= 0 ||
    fps <= 0 ||
    !Number.isFinite(fps) ||
    !MediaRecorder.isTypeSupported(mimeType)
  )
    throw RangeError("Invalid duration, frame rate or unavailable codec");
  const stream = view.canvas.captureStream(fps);
  try {
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks: Blob[] = [];
    return await new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = (event) => chunks.push(event.data);
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      recorder.onerror = () => reject(Error("Recording failed"));
      const start = performance.now();
      function tick() {
        if (recorder.state !== "recording") return;
        try {
          const t = Math.min(1, (performance.now() - start) / (seconds * 1000));
          frame(t);
          view.draw();
          if (t < 1) requestAnimationFrame(tick);
          else recorder.stop();
        } catch (error) {
          reject(error);
          recorder.stop();
        }
      }
      recorder.start();
      tick();
    });
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}

/** Link normalized camera poses without sharing a canvas or renderer. */
export function linkViews(views: View[]) {
  const syncing = () => {};
  const unregister = views.map((view) =>
    view.rig.subscribe((pose) => {
      if (busy) return;
      busy = true;
      try {
        for (const other of views) if (other.rig !== view.rig) other.rig.orbit(pose, syncing);
      } finally {
        busy = false;
      }
    }),
  );
  let busy = false;
  return () => unregister.forEach((stop) => stop());
}

// PNG chunks use big-endian lengths and CRCs over their type and payload.
function pngChunk(name:string,data:Uint8Array){
  const bytes=new Uint8Array(12+data.byteLength);
  const words=new DataView(bytes.buffer);
  words.setUint32(0,data.byteLength);
  bytes.set(new TextEncoder().encode(name),4);
  bytes.set(data,8);
  let crc=-1;
  for(let i=4;i<bytes.length-4;i++){
    crc^=bytes[i];
    for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  words.setUint32(bytes.length-4,~crc);
  return bytes;
}

/** Assemble a large static PNG in horizontal strips. Only one strip and the
 * compressed output are retained. The caller must pause animation first. */
export async function publicationPNG(view:View,width:number,signal?:AbortSignal){
  const {gl,camera}=view;
  const size=gl.getSize(new T.Vector2());
  const height=Math.round(width*size.y/size.x);
  if(!Number.isInteger(width)||width<1||width>16384||!(height>=1&&height<=16384))
    throw RangeError("Export dimensions exceed 16384 pixels");
  const header=new Uint8Array(13),meta=new DataView(header.buffer);
  meta.setUint32(0,width);meta.setUint32(4,height);
  header[8]=8;header[9]=6;
  const stream=new CompressionStream("deflate");
  const writer=stream.writable.getWriter();
  const output=new Response(stream.readable).blob();
  const first=camera.matrixWorld.clone(),projection=camera.projectionMatrix.clone();
  const content=view.objects.slice();
  try{
    for(let y=0;y<height;y+=256){
      signal?.throwIfAborted();
      if(!first.equals(camera.matrixWorld)||!projection.equals(camera.projectionMatrix)||
        !size.equals(gl.getSize(new T.Vector2()))||view.objects.length!==content.length||content.some((o,i)=>o!==view.objects[i]))
        throw Error("View changed during export. Pause playback and keep the view still.");
      const h=Math.min(256,height-y);
      const canvas=tiledImage(view,width,2048,{start:y,rows:h});
      const image=canvas.getContext("2d")!.getImageData(0,0,width,h);
      const stride=width*4;
      const pixels=new Uint8Array((stride+1)*h);
      for(let j=0;j<h;j++)pixels.set(image.data.subarray(j*stride,(j+1)*stride),j*(stride+1)+1);
      canvas.width=canvas.height=1;
      await writer.write(pixels);
    }
    await writer.close();
    const data=new Uint8Array(await (await output).arrayBuffer());
    const parts:BlobPart[]=[new Uint8Array([137,80,78,71,13,10,26,10]),pngChunk("IHDR",header)];
    for(let i=0;i<data.length;i+=1048576)parts.push(pngChunk("IDAT",data.subarray(i,i+1048576)));
    parts.push(pngChunk("IEND",new Uint8Array()));
    return new Blob(parts,{type:"image/png"});
  }catch(error){
    await writer.abort().catch(()=>{});
    await output.catch(()=>{});
    throw error;
  }
}
