import { AnimationOptions, type ExportFrames } from "./AnimationOptions";
import { ExportMenu } from "./ExportMenu";
import { downloadCanvas } from "../vendor/scientific-studio";
import { ViewportToolbar } from "../vendor/scientific-studio/components";
import {formatQuantity} from "./quantities";
import {NumberBox} from "./controls";
import { useMemo, useEffect, useRef, useState } from "react";
import * as T from "three";
import {OrbitControls} from "three/examples/jsm/controls/OrbitControls.js";
import {download,numeric} from "./model";

export type FocusReport={
  points:[number,number,number][][];
  time:number[];
  stops:(number|null)[];
  signal:number[];
  electrons?:number[];
  expected?:number[];
  crossings:number[];
  positions:number[][];
  ids:number[];
  widths:(number|null)[];
};

export function SheathView({channel}:{channel:FocusReport}){
  const last=channel.time.length-1;
  const [frame,seek]=useState(()=>channel.signal.indexOf(Math.max(...channel.signal)));
  const [playing,play]=useState(false);
  useEffect(()=>{
    if(!playing)return;
    const timer=setInterval(()=>seek(i=>(i+1)%(last+1)),45);
    return ()=>clearInterval(timer);
  },[playing,last]);
  const peak=Math.max(...channel.signal,1e-12);
  return <>
    <TrajectoryScene channel={channel} frame={frame}/>
    <div className="lab-scale" style={{display:"flex",gap:12,marginTop:6,justifyContent:"center"}}>
      <small>Teal · sheath ports</small><small>Gold · detector at 225 µm</small>
    </div>
    <div className="lab-toolbar">
      <button onClick={()=>play(!playing)}>{playing?"Pause":"Play"}</button>
      <input aria-label="Particle time" style={{width:"42%"}} type="range" min={0} max={last} value={frame} onChange={event=>{play(false);seek(+event.target.value)}}/>
      <output>{numeric(channel.time[frame])} ms · {channel.crossings.filter(t=>t<=channel.time[frame]).length} detected</output>
    </div>
    <svg viewBox="0 0 400 66" style={{width:"100%",display:"block"}} role="img" aria-label={channel.electrons?"Collected power versus time":"Gaussian overlap versus time"}>
      <path d="M0 64H400" stroke="var(--line)"/>
      <polyline fill="none" stroke="#eba241" strokeWidth="2" points={channel.signal.map((s,i)=>[400*i/last,64-60*s/peak].join(",")).join(" ")}/>
      <path stroke="var(--ink)" d={"M"+400*frame/last+" 0v64"}/>
    </svg>
    <div className="lab-toolbar">
      <small>{channel.electrons?"Power":"Overlap"} · {channel.electrons?formatQuantity(channel.signal[frame]*1e-9,"W",4):numeric(channel.signal[frame],4)+" a.u."}</small>
      {channel.electrons && <button onClick={()=>download(["start_ms,end_ms,start_nW,end_nW,expected_electrons,electrons",...channel.electrons!.map((n,i)=>[channel.time[i],channel.time[i+1],channel.signal[i],channel.signal[i+1],channel.expected![i],n].join(","))].join("\n"),"acquisition.csv")}>Signal CSV</button>}
      <button onClick={()=>download(["particle,time_ms,x_um,y_um,z_um",...channel.ids.map((id,i)=>[id+1,channel.crossings[i],...channel.positions[i]].join(","))].join("\n"),"crossings.csv")}>Crossings CSV</button>
    </div>
  </>;
}

export function FocusDesign({sample,apply}:{sample:number;apply:(lower:number,upper:number)=>void}){
  const [limit,change]=useState(2);
  const [target,aim]=useState(50);
  const [status,notify]=useState("");
  const [busy,wait]=useState(false);
  const [pair,offer]=useState<number[]>();
  async function optimize(){
    offer(undefined);
    wait(true);
    notify("Comparing nine flow pairs…");
    try {
      const response=await fetch("/api/section/focus",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sample,limit,target})});
      const data=await response.json();
      if(!response.ok)throw Error(data.error);
      if(data.best===null){notify("No complete detection within budget.");return;}
      const winner=data.scores[data.best];
      offer(winner.rates.map((rate:number)=>Math.round(rate*1e12)));
      notify("Predicted radius "+numeric(winner.radius*1e6,4)+" µm at "+numeric(winner.drop,4)+" Pa. Check the fine mesh after applying.");
    } catch(error){notify(String(error));}
    finally{wait(false);}
  }
  return <details>
    <summary style={{cursor:"pointer"}}>Optimize sheath flow</summary>
    <fieldset disabled={busy}>
      <NumberBox label="Max drop" value={limit} unit="Pa" min={.1} max={10} onChange={v=>{offer(undefined);notify("");change(v)}}/>
      <NumberBox label="Target y" value={target} unit="µm" min={0} max={100} onChange={v=>{offer(undefined);notify("");aim(v)}}/>
      <div className="lab-toolbar">
        <button onClick={optimize}>Find rates</button>
        {pair && <button onClick={()=>apply(pair[0],pair[1])}>Apply {pair.join(" / ")} nL/s</button>}
      </div>
      <small role="status">{status}</small>
    </fieldset>
  </details>;
}

type Paths=Pick<FocusReport,"points"|"stops"|"time"> & {detector?:number;release?:number[];walls?:number[];sampleCount?:number};
export function ChannelPaths({channel,frame,width,height,depth,cells,vertices, ...output}:{name:string;frames:ExportFrames;fail:(text:string)=>void;cells:number[][];vertices:number[][];channel:NonNullable<import("./model").Result["channel"]>;frame:number;width:number;height:number;depth:number}){
  const walls=useMemo(()=>{
    const boundary=new Map<number,[number,number]>();
    for(const triangle of cells)for(let k=0;k<3;k++){
      const i=triangle[k],j=triangle[(k+1)%3],key=Math.min(i,j)*vertices.length+Math.max(i,j);
      if(!boundary.delete(key))boundary.set(key,[i,j]);
    }
    const result:number[]=[];
    for(const [a,b] of boundary.values()){
      const [x,y]=vertices[a],[u,v]=vertices[b],z=depth/2;
      if(Math.abs(x-u)<1e-8 && Math.abs(Math.abs(x)-width/2)<1e-8)continue;
      if(channel.sheath && Math.abs(y-v)<1e-8 && Math.abs(Math.abs(y)-height/2)<1e-8)continue;
      result.push(x,y,-z,u,v,-z,u,v,z,x,y,-z,u,v,z,x,y,z);
    }
    return result;
  },[vertices,cells,depth,width,height,channel.sheath]);
  const paths=useMemo<Paths>(()=>({
    walls,
    sampleCount:channel.sheath ? channel.positions![0].length : undefined,
    points:channel.positions!.map((row,k)=>row.map<[number,number,number]>(([x,y],i)=>[x,y,channel.z![k][i]]).concat(channel.sheath?.[k]??[])),
    time:channel.positions!.map((_,k)=>k*channel.duration/channel.last),
    stops:channel.stops??channel.exits??channel.positions![0].map(()=>null),
    detector:channel.detector,release:channel.release
  }),[channel,walls]);
  const domain=useMemo<[number,number,number]>(()=>[width,height,depth],[width,height,depth]);
  return <div className="field-lab"><TrajectoryScene output={output} channel={paths} domain={domain} frame={Math.min(frame,channel.last)}/>
    <small className="field-caption">Particle paths · {numeric(depth)} µm deep · {channel.sheath ? "Gold sample · Teal sheath" : "Color by injection depth"} · Gold detector</small></div>
}

function TrajectoryScene({channel,frame,domain,output}:{output?:{name:string;frames:ExportFrames;fail:(text:string)=>void};channel:Paths;frame:number;domain?:[number,number,number]}){
  const mount=useRef<HTMLDivElement>(null);
  const focus=useRef<(key:string)=>void>(()=>{});
  const paint=useRef<(frame:number)=>void>(()=>{});
  useEffect(()=>{
    const host=mount.current!;
    const gl=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:!!domain});
    gl.setPixelRatio(Math.min(2,window.devicePixelRatio));
    gl.setClearColor(0x0b1628);
    gl.domElement.setAttribute("aria-label","Rotate the flow cell");
    gl.domElement.style.cssText="position:static;display:block;width:100%;height:100%;border-radius:8px;touch-action:none";
    host.appendChild(gl.domElement);
    const scene=new T.Scene();
    const camera=new T.OrthographicCamera(-180,180,90,-90,1,1600);
    camera.position.set(260,-290,520);
    camera.up.set(0,0,1);
    const controls=new OrbitControls(camera,gl.domElement);
    if(!domain) controls.target.set(150,50,30);
    controls.enablePan=false;
    controls.minZoom=.65;
    controls.maxZoom=6;
    controls.update();
    const render=()=>gl.render(scene,camera);
    controls.addEventListener("change",render);
    controls.saveState();
    focus.current=key=>{
      controls.reset();
      if(key!=="iso"){
        const distance=camera.position.distanceTo(controls.target);
        camera.position.set(key==="x"?distance:0,key==="y"?-distance:0,key==="z"?distance:0);
        controls.update();
      }
      render();
    };
    const observer=new ResizeObserver(()=>{
      const {clientWidth:w,clientHeight:h}=host;
      if(!w||!h)return;
      gl.setSize(w,h,false);
      camera.right=Math.max(186,102*w/h);
      camera.left=-camera.right;
      camera.top=camera.right*h/w;
      camera.bottom=-camera.top;
      camera.updateProjectionMatrix();
      render();
    });
    observer.observe(host);
    const scale=domain?300/Math.max(...domain):1;
    const box=new T.BoxGeometry(...(domain??[300,100,60]));
    if(domain)scene.scale.setScalar(scale);
    const outline=new T.LineSegments(new T.EdgesGeometry(box),new T.LineBasicMaterial({color:0x527a9d}));
    box.dispose();
    outline.position.copy(controls.target);
    scene.add(outline);
    if(channel.walls){
      const geometry=new T.BufferGeometry();
      geometry.setAttribute("position",new T.Float32BufferAttribute(channel.walls,3));
      const surface=new T.Mesh(geometry,new T.MeshBasicMaterial({color:0x55b8e3,side:T.DoubleSide,transparent:true,opacity:.18,depthWrite:false}));
      scene.add(surface);
      scene.add(new T.LineSegments(new T.EdgesGeometry(geometry,18),new T.LineBasicMaterial({color:0x5298c3,transparent:true,opacity:.8})));
    }
    if(domain && channel.detector!==undefined){
      const detector=new T.Mesh(new T.PlaneGeometry(domain[2],domain[1]),new T.MeshBasicMaterial({color:0xfab852,transparent:true,opacity:.2,side:T.DoubleSide,depthWrite:false}));
      detector.rotation.y=Math.PI/2;
      detector.position.x=channel.detector;
      scene.add(detector);
    }
    if(!domain) for(const [x,y,w,h,color] of [[225,50,100,60,0xfab852],[75,0,75,60,0x24e4d7],[75,100,75,60,0x24e4d7]]){
      const plane=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color,transparent:true,opacity:.22,side:T.DoubleSide,depthWrite:false}));
      plane.rotation.order="ZXY";
      plane.rotation.x=Math.PI/2;
      if(x===225)plane.rotation.z=Math.PI/2;
      plane.position.set(x,y,30);
      scene.add(plane);
    }
    const dots=new T.InstancedMesh(new T.SphereGeometry(2.1/scale,12,8),new T.MeshBasicMaterial({color:0xffe6aa}),channel.points[0].length);
    dots.frustumCulled=false;
    scene.add(dots);
    const matrix=new T.Matrix4();
    const traces=channel.points[0].map((seed,i)=>{
      const vertices=channel.points.map(row=>new T.Vector3(...row[i]));
      const line=new T.Line(new T.BufferGeometry().setFromPoints(vertices),new T.LineBasicMaterial({color:channel.sampleCount!==undefined ? (i<channel.sampleCount?0xffbb51:0x2de4d8) : seed[2]<(domain?-domain[2]*.08:25)?0x46dfce:seed[2]>(domain?domain[2]*.08:35)?0xc292ff:0x54b8ff,transparent:true,opacity:.72}));
      scene.add(line);
      return line;
    });
    paint.current=index=>{
      dots.count=0;
      traces.forEach((line,i)=>{
        const start=channel.release?.[i]??0;
        line.geometry.setDrawRange(start,Math.max(0,index+1-start));
        if(index<start)return;
        if(domain && channel.sampleCount!==undefined && i>=channel.sampleCount && channel.points[index][i][0]>=domain[0]/2-1e-8)return;
        if((channel.stops[i]??Infinity)>channel.time[index])dots.setMatrixAt(dots.count++,matrix.makeTranslation(...channel.points[index][i]));
      });
      dots.instanceMatrix.needsUpdate=true;
      render();
    };
    return ()=>{
      observer.disconnect();
      controls.dispose();
      for(const item of scene.children){
        if(item instanceof T.Mesh || item instanceof T.Line){item.geometry.dispose();item.material.dispose();}
      }
      dots.dispose();
      gl.dispose();
      gl.domElement.remove();
    };
  },[channel,domain]);
  useEffect(()=>paint.current(frame),[frame,channel]);
  return <>
    {domain && output && <ViewportToolbar focus={key=>focus.current(key)}>
      <ExportMenu exportIndex={output.frames.exportIndex} exportCount={output.frames.exportCount}
        cancel={()=>output.frames.setExportIndex(null)}
        png={()=>downloadCanvas(mount.current!.querySelector("canvas")!, output.name+"-paths.png")}>
        <AnimationOptions frames={output.frames} filename={output.name+"-paths"} fail={output.fail}
          capture={()=>mount.current!.querySelector("canvas")!}/>
      </ExportMenu>
    </ViewportToolbar>}
    <div style={domain?{flex:1,minHeight:0,position:"relative"}:{height:220}} ref={mount}/>
  </>;
}
