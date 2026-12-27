import {useEffect, useMemo, useRef, useState} from "react";
import {downloadBlob} from "./archive";
import {NumberBox} from "./controls";
import {color, numeric} from "./model";
import type {Vec} from "./solid";
import type {StepSolid} from "./stepBoxes";
import {meshFaces} from "./tetra";

type Mesh = {
  points:Vec[]; cells:number[][]; labels:number[]; minimum:number;
  contacts:[number,number,number][];
  parts:{cells:number;volume:number;error:number;areaError:number;deviation:number}[];
};

function save(mesh:Mesh, materials:string[]) {
  // Gmsh 2.2 volume elements have one-based node, physical and geometric IDs.
  const groups = materials.map((name,i) => {
    const label = name.replace(/[^\p{L}\p{N} ._()-]/gu," ").slice(0,80);
    return '3 '+(i+1)+' "Solid '+(i+1)+' - '+label+'"';
  });
  const lines = ["$MeshFormat","2.2 0 8","$EndMeshFormat","$PhysicalNames",String(groups.length),...groups,
    "$EndPhysicalNames","$Nodes",String(mesh.points.length)];
  mesh.points.forEach((point,i) => lines.push([i+1,...point].join(" ")));
  lines.push("$EndNodes","$Elements",String(mesh.cells.length));
  mesh.cells.forEach((cell,i) => lines.push([i+1,4,2,mesh.labels[i],mesh.labels[i],...cell.map(v=>v+1)].join(" ")));
  lines.push("$EndElements","");
  downloadBlob(new Blob([lines.join("\n")],{type:"application/octet-stream"}),"step-assembly.msh");
}

function Surface({mesh}:{mesh:Mesh}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [focus,select] = useState(0);
  const [angle,turn] = useState(35);
  const faces = useMemo(()=>meshFaces(mesh,i => focus && mesh.labels[i]!==focus ? -1 : mesh.labels[i]),[mesh,focus]);
  useEffect(()=>{
    const canvas=ref.current!, ctx=canvas.getContext("2d")!;
    const {width:w,height:h}=canvas;
    const c=Math.cos(angle*Math.PI/180), s=Math.sin(angle*Math.PI/180);
    const pts=mesh.points.map(([x,y,z])=>[c*x-s*y,0.5*(s*x+c*y)-0.866*z,0.866*(s*x+c*y)+0.5*z]);
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(const [x,y] of pts) {
      x0=Math.min(x0,x); x1=Math.max(x1,x);
      y0=Math.min(y0,y); y1=Math.max(y1,y);
    }
    const k=Math.min((w-52)/(x1-x0),(h-48)/(y1-y0));
    ctx.clearRect(0,0,w,h);
    const depth=([a,b,d]:number[])=>pts[a][2]+pts[b][2]+pts[d][2];
    ctx.strokeStyle="#102434";ctx.lineWidth=1.3;
    for (const [a,b,d,label] of [...faces].sort((a,b)=>depth(a)-depth(b))) {
      ctx.beginPath();
      for(const i of [a,b,d])ctx.lineTo(w/2+(pts[i][0]-(x0+x1)/2)*k,h/2+(pts[i][1]-(y0+y1)/2)*k);
      ctx.closePath();
      ctx.fillStyle=color(label-1);
      ctx.fill();ctx.stroke();
    }
  },[faces,mesh,angle]);
  return <>
    <canvas aria-label="STEP surface triangles" width="960" height="460" ref={ref}/>
    <label>View<select aria-label="Show STEP solid" value={focus} onChange={e=>select(+e.target.value)}>
      <option value="0">All solids</option>
      {mesh.parts.map((_,i)=><option key={i} value={i+1}>Solid {i+1}</option>)}
    </select></label>
    <label>Rotate<input aria-label="Rotate STEP preview" type="range" min={-180} max={180} value={angle} onChange={e=>turn(+e.target.value)}/></label>
  </>;
}

export function StepMesh({file,solids,materials}:{file:File; solids:StepSolid[]; materials:string[]}) {
  const [spacing,space]=useState(+Math.max(1e-6,Math.cbrt(solids.reduce((sum,s)=>sum+s.volume,0))/6).toPrecision(4));
  const [curvature,segments]=useState(32);
  const [tolerance,limit]=useState(2);
  const [bonds,pairs]=useState("");
  const [busy,working]=useState(false);
  const [error,fail]=useState("");
  const [mesh,show]=useState<Mesh>();
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  async function generate(){
    working(true);fail("");show(undefined);
    try {
      const links=bonds.trim()?bonds.split(",").map(pair=>{
        if(!/^\s*\d+\s*-\s*\d+\s*$/.test(pair)) throw Error("Enter solid pairs such as 1-2, 1-3.");
        return pair.split("-").map(Number);
      }):[];
      controller.current=new AbortController();
      const response=await fetch("/api/cad/mesh-step", {method:"POST",body:file,signal:controller.current.signal,
        headers:{"Content-Type":"model/step","X-Step-Options":JSON.stringify({spacing,curvature,tolerance,bonds:links})}});
      const data=await response.json();
      if(!response.ok || !data.mesh)throw Error(data.error||"Update Studio and the OptiFEM CAD extra.");
      if(JSON.stringify(data.solids)!==JSON.stringify(solids))throw Error("STEP solids changed. Inspect the file again before assigning materials.");
      show(data.mesh);
    } catch(e) {fail((e as Error).message);}
    finally {working(false);}
  }
  return <section className="step-mesh" aria-label="STEP tetrahedral mesh">
    <strong>Mesh STEP solids</strong>
    <small>Export up to 75,000 linear tetrahedra without changing your project. Sampled surface deviation must stay below a quarter of the target spacing.</small>
    <fieldset className="step-import" disabled={busy} onChangeCapture={()=>{show(undefined);fail("");}}>
      <NumberBox label="Target spacing" unit="µm" fixedUnit min={1e-6} max={1e8} value={spacing} onChange={space}/>
      <NumberBox label="Segments per circle" integer min={8} max={96} value={curvature} onChange={segments}/>
      <NumberBox label="Volume and face area tolerance" unit="%" min={0.001} max={25} value={tolerance} onChange={limit}/>
      {solids.length>1 && <>
        <label>Bonded faces<input aria-label="Bonded faces" value={bonds} maxLength={1700} placeholder="None" onChange={e=>pairs(e.target.value)}/></label>
        <small>List every bonded pair by solid number, e.g. 1-2, 1-3. Leave empty for separated solids.</small>
      </>}
      <button className="primary" disabled={!materials.every(Boolean)} onClick={generate}>{busy?"Meshing…":"Generate tetrahedra"}</button>
    </fieldset>
    {error && <p role="alert">{error}</p>}
    {mesh && <>
      <strong role="status">{mesh.cells.length.toLocaleString("en-US")} tetrahedra · {mesh.points.length.toLocaleString("en-US")} nodes</strong>
      <Surface mesh={mesh}/>
      <div className="metric">Minimum mean ratio<b>{numeric(mesh.minimum,4)}</b></div>
      {mesh.parts.map((p,i)=><section key={i}>
        <b style={{color:color(i)}}>{i+1} · {materials[i]}</b> · {p.cells} cells · {numeric(p.volume,6)} µm³
        <br/><small>Volume error {numeric(p.error,3)}% · Worst face area error {numeric(p.areaError,3)}% · Sampled deviation {numeric(p.deviation,3)} nm</small>
      </section>)}
      {mesh.contacts.map(([a,b,area])=><small key={a+"-"+b}>Bond {a}–{b} · {numeric(area,5)} µm²</small>)}
      <button className="primary" onClick={()=>save(mesh,materials)}>Download Gmsh mesh</button>
      <small>MSH 2.2 · metres · linear tetrahedra with named material groups. No property values or boundary conditions.</small>
    </>}
  </section>;
}
