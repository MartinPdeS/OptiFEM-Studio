import {useEffect, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import * as T from "three/webgpu";
import {OrbitControls} from "three/examples/jsm/controls/OrbitControls.js";

type Field = {label:string; unit:string; location:string; shape:number[]};
type Inventory = {fields:Record<string,Field>; mesh:{points?:number[]}};
const pageSize = 65536;
const stops = ["#440154","#3b528b","#21918c","#5ec962","#fde725"];

// Load only the requested nodal windows. The same renderer, camera and vertex
// buffers survive field changes. No full-size mesh or connectivity is fetched.
function ResultViewer() {
  const host = useRef<HTMLDivElement>(null);
  const [inventory, setInventory] = useState<Inventory>();
  const [field, select] = useState("");
  const [detail, setDetail] = useState(8192);
  const [page, setPage] = useState(-1);
  const [error, fail] = useState("");
  const [status, report] = useState("Opening result…");
  const [backend, showBackend] = useState("");
  const [windowData, receive] = useState<Float64Array>();
  const [range, setRange] = useState<number[]>();
  const [scene, attach] = useState<{cloud:T.Mesh; draw:()=>void; controls:OrbitControls}>();
  const total = inventory?.mesh.points?.[0] ?? 0;
  const stride = page < 0 ? Math.max(1, Math.ceil(total / detail)) : 1;
  const start = page < 0 ? 0 : page * pageSize;
  const count = Math.min(pageSize, Math.ceil((total-start)/stride));
  const unit = inventory?.fields[field]?.unit;

  useEffect(()=>{
    const controller = new AbortController();
    fetch("/api/result",{signal:controller.signal}).then(async response=>{
      if(!response.ok) throw Error("Set OPTIFEM_RESULT_FILE to a saved HDF5 result before starting Studio.");
      const info:Inventory = await response.json();
      const shape = info.mesh.points;
      info.fields = Object.fromEntries(Object.entries(info.fields).filter(([,f])=>
        shape?.[1]===3 && f.location==="node" && f.shape.length===1 && f.shape[0]===shape[0]));
      const first=Object.keys(info.fields)[0];
      if(!first) throw Error("This result has no scalar fields on 3D nodes.");
      setInventory(info);
      select(first);
    }).catch(e=>{if(!controller.signal.aborted)fail(e.message)});
    return ()=>controller.abort();
  },[]);

  useEffect(()=>{
    if(!field) return;
    const controller=new AbortController();
    receive(undefined);
    setRange(undefined);
    report("Reading samples…");
    (async()=>{
      const values=new Float64Array(count*4);
      // The server bounds both returned bytes and the span of each disk read.
      const step=Math.min(stride,4096);
      if(step!==stride)throw Error("Choose a larger sample size or a contiguous page.");
      const chunk=Math.min(16384,Math.floor(1048576/step));
      for(let i=0;i<count;i+=chunk){
        const query=new URLSearchParams({start:String(start+i*step),count:String(Math.min(chunk,count-i)),stride:String(step)});
        const response=await fetch("/api/result/nodes/"+encodeURIComponent(field)+"?"+query,{signal:controller.signal});
        if(!response.ok)throw Error("Could not read the selected field.");
        const data=new Float64Array(await response.arrayBuffer());
        if(data.length!==4*Math.min(chunk,count-i))throw Error("Incomplete node window.");
        values.set(data,i*4);
      }
      if(controller.signal.aborted)return;
      if(!values.every(Number.isFinite))throw Error("The selected window contains non-finite values.");
      receive(values);
      report(page<0 ? count.toLocaleString()+" of "+total.toLocaleString()+" nodes · stride "+stride :
        "Nodes "+(start+1).toLocaleString()+"–"+(start+count).toLocaleString()+" of "+total.toLocaleString());
    })().catch(e=>{if(!controller.signal.aborted)report(e.message)});
    return ()=>controller.abort();
  },[field,count,stride,start,page,total]);

  useEffect(()=>{
    const root=host.current!;
    const renderer=new T.WebGPURenderer({antialias:true});
    const camera=new T.PerspectiveCamera(36,1,.01,100);
    camera.position.set(1.7,1.3,2.1);
    const controls=new OrbitControls(camera,renderer.domElement);
    controls.minDistance=.05;
    controls.maxDistance=30;
    controls.update();
    const world=new T.Scene();
    world.background=new T.Color("#0b1019");
    // A single indexed draw also works on software adapters where fetching
    // large arrays of instance transforms can dominate a page change.
    const geometry=new T.BufferGeometry();
    geometry.setAttribute("position",new T.BufferAttribute(new Float32Array(pageSize*18),3));
    geometry.setAttribute("color",new T.BufferAttribute(new Float32Array(pageSize*18),3));
    const indices=new Uint32Array(pageSize*24);
    for(let i=0;i<pageSize;i++){
      const offset=6*i;
      for(let j=0;j<4;j++){
        const a=offset+j,b=offset+(j+1)%4;
        indices.set([a,b,offset+4,b,a,offset+5],24*i+6*j);
      }
    }
    geometry.setIndex(new T.BufferAttribute(indices,1));
    geometry.setDrawRange(0,0);
    const cloud=new T.Mesh(geometry,new T.MeshBasicMaterial({vertexColors:true}));
    cloud.frustumCulled=false;
    world.add(cloud);
    let active=true,frame=0;
    const draw=()=>{
      if(!frame && active)frame=requestAnimationFrame(()=>{
        frame=0;
        renderer.render(world,camera);
      });
    };
    const observer=new ResizeObserver(()=>{
      const w=root.clientWidth,h=root.clientHeight;
      if(!w||!h)return;
      renderer.setSize(w,h);
      camera.aspect=w/h;
      camera.updateProjectionMatrix();
      draw();
    });
    renderer.init().then(()=>{
      if(!active){renderer.dispose();return;}
      renderer.setPixelRatio(Math.min(2,devicePixelRatio));
      renderer.domElement.setAttribute("aria-label","Saved 3D node field");
      root.append(renderer.domElement);
      observer.observe(root);
      controls.addEventListener("change",draw);
      showBackend("isWebGPUBackend" in renderer.backend ? "WebGPU" : "WebGL 2");
      attach({cloud,draw,controls});
    }).catch(()=>{if(active)fail("A WebGPU or WebGL 2 browser is required.")});
    return ()=>{
      active=false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      cloud.geometry.dispose();
      (cloud.material as T.Material).dispose();
      if(renderer.domElement.parentNode){renderer.domElement.remove();renderer.dispose();}
    };
  },[]);

  useEffect(()=>{
    if(!scene)return;
    const {cloud,draw}=scene;
    cloud.geometry.setDrawRange(0,0);
    if(!windowData){draw();return;}
    const box=new T.Box3(),point=new T.Vector3();
    const palette=stops.map(color=>new T.Color(color));
    const tint=new T.Color();
    let low=Infinity,high=-Infinity;
    for(let i=0;i<windowData.length;i+=4){
      box.expandByPoint(point.fromArray(windowData,i));
      low=Math.min(low,windowData[i+3]);high=Math.max(high,windowData[i+3]);
    }
    const center=box.getCenter(new T.Vector3());
    const span=box.getSize(new T.Vector3()).length()||1;
    const count=windowData.length/4;
    const {position,color}=cloud.geometry.attributes;
    const offsets=[[1,0,0],[0,1,0],[-1,0,0],[0,-1,0],[0,0,1],[0,0,-1]];
    cloud.geometry.setDrawRange(0,24*count);
    const radius=Math.min(.04,.22/Math.cbrt(count));
    for(let i=0;i<count;i++){
      point.fromArray(windowData,4*i).sub(center).multiplyScalar(1.5/span);
      const v=high===low?2:4*(windowData[4*i+3]-low)/(high-low);
      const k=Math.min(3,Math.floor(v));
      tint.lerpColors(palette[k],palette[k+1],v-k);
      for(let j=0;j<6;j++){
        const offset=offsets[j];
        position.setXYZ(i*6+j,point.x+radius*offset[0],point.y+radius*offset[1],point.z+radius*offset[2]);
        color.setXYZ(i*6+j,tint.r,tint.g,tint.b);
      }
    }
    position.needsUpdate=color.needsUpdate=true;
    setRange([low,high]);
    draw();
  },[scene,windowData]);

  return <main className="saved-result">
    <header><a href="/">OptiFEM Studio</a><strong>Saved result</strong>
      {inventory && <>
        <select aria-label="Nodal field" value={field} onChange={e=>select(e.target.value)}>
          {Object.entries(inventory.fields).map(([id,f])=><option key={id} value={id}>{f.label} ({f.unit})</option>)}
        </select>
        <select aria-label="Node sampling" value={page>=0?0:detail} onChange={e=>{
          const next=Number(e.target.value); setPage(next?-1:0);if(next)setDetail(next);
        }}>
          <option value="8192">Overview · 8k</option><option value="65536">Detail · 65k</option>
          <option value="0">Contiguous pages</option>
        </select>
        {page>=0 && <><button disabled={!page} onClick={()=>setPage(page-1)}>Previous</button>
          <button disabled={start+count>=total} onClick={()=>setPage(page+1)}>Next</button></>}
        <button onClick={()=>scene?.controls.reset()}>Reset camera</button>
      </>}
    </header>
    <div ref={host} className="node-cloud"/>
    <footer>
      {error?<span role="alert">{error}</span>:<>
        <span role="status">{status}</span>
        {range && <span>Displayed range · {range[0].toPrecision(4)} <i style={{background:"linear-gradient(90deg,"+stops.join(",")+")"}}/> {range[1].toPrecision(4)} {unit}</span>}
        <span>{backend} · Drag to orbit · Scroll to zoom</span>
      </>}
    </footer>
  </main>;
}

createRoot(document.getElementById("root")!).render(<ResultViewer/>);
