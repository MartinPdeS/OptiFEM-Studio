import { SystemFigure } from "./SystemFigure";
import { useEffect, useState } from "react";
import { download } from "./model";
import { palettes } from "./fieldScale";

type Spectrum = {
  path: number[]; vectors: number[][]; frequency: number[][];
  fields: Partial<Record<"E" | "H", number[]>>; material: number[]; residual: number;
};
const labels = ["Γ", "X", "M", "Γ", "R", "X"];

export function Bands() {
  const [cell, setCell] = useState("Woodpile");
  const [index, setIndex] = useState(3.4);
  const [cutoff, setCutoff] = useState(1);
  const [point, setPoint] = useState(4);
  const [band, setBand] = useState(1);
  const [plane, setPlane] = useState(11);
  const [axis, setAxis] = useState(2);
  const [field, setField] = useState<"E" | "H">("H");
  const [report, setReport] = useState<Spectrum>();
  const key = JSON.stringify({cell,index,cutoff,point,band});
  const [ready, complete] = useState("");
  const busy = ready !== key;
  const [error, fail] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fail("");

    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/section/bands", {
          method: "POST", headers: {"Content-Type":"application/json"},
          body: key, signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (!controller.signal.aborted) {setReport(data); complete(key)}
      } catch (reason) {
        if (!controller.signal.aborted) fail(String(reason));
      }
    }, 100);
    return () => {clearTimeout(timer); controller.abort()};
  }, [key]);
  const top = report ? Math.ceil(Math.max(...report.frequency.flat()) * 10) / 10 : 1;
  const x = (i:number) => 46 + 486 * report!.path[i] / report!.path.at(-1)!;
  const y = (v:number) => 195 - 180 * v / top;
  const values = busy ? undefined : report?.fields[field];
  const peak = values ? Math.max(...values) : 0;
  const frequency = report?.frequency[point][band] ?? 0;
  const gaps = report?.frequency[0].slice(1).map((_,i) => [
    Math.max(...report.frequency.map(row=>row[i])), Math.min(...report.frequency.map(row=>row[i+1]))
  ]).filter(([a,b]) => b-a > 1e-6);
  return <section className="bands">
    <SystemFigure id={cell}/>
    <div className="spread"><strong>3D Bloch bands</strong><small>Cubic cell · 1 µm</small></div>
    <div className="band-controls">
      <select aria-label="Periodic cell" value={cell} onChange={e=>setCell(e.target.value)}>
        {["Woodpile","Sphere","Air pore"].map(v=><option key={v}>{v}</option>)}
      </select>
      <label>Index {index.toFixed(1)}<input type="range" min="1" max="5" step=".1" value={index} onChange={e=>setIndex(+e.target.value)}/></label>
      <button aria-pressed={cutoff===2} onClick={()=>setCutoff(cutoff===1?2:1)}>Fine basis</button>
    </div>
    {error ? <p role="alert">{error}</p> : !report ? <p role="status">Solving periodic cell…</p> : <>
      <div className="spread"><small>Frequency · a/λ</small>
        <button onClick={()=>download(["kx,ky,kz,"+report.frequency[0].map((_,i)=>"band_"+(i+1)+"_a_over_lambda").join(","),
          ...report.frequency.map((row,i)=>[...report.vectors[i],...row].join(","))].join("\n"),"bands.csv")}>Export CSV</button>
      </div>
      <svg viewBox="0 0 550 226" aria-label="Photonic band diagram">
        {gaps?.map(([a,b],i)=><rect key={i} x="46" width="486" y={y(b)} height={y(a)-y(b)} fill="#4adead" opacity=".22"/>)}
        {labels.map((v,i)=><g key={i}><path d={"M"+x(4*i)+" 15v180"} stroke="var(--line)"/>
          <text x={x(4*i)} y="217" textAnchor="middle">{v}</text></g>)}
        {[0,1,2,3,4].map(i=><g key={i}><path d={"M46 "+y(top*i/4)+"h486"} stroke="var(--line)"/>
          <text x="39" y={y(top*i/4)+4} textAnchor="end">{(top*i/4).toFixed(2)}</text></g>)}
        {report.frequency[0].map((_,b)=><polyline key={b} points={report.frequency.map((row,i)=>[x(i),y(row[b])].join(",")).join(" ")}
          fill="none" stroke={b===band?"#f9a449":"var(--blue)"} opacity={b===band?1:.6} strokeWidth={b===band?3:1.5}/>)}
        {report.frequency.map((row,i)=>row.map((v,b)=><circle key={i+"-"+b} cx={x(i)} cy={y(v)} r={point===i && band===b?6:3}
          fill={point===i && band===b?"#f9a449":"var(--blue)"} stroke="transparent" strokeWidth="8" style={{cursor:"pointer"}}
          onClick={()=>{setPoint(i);setBand(b)}}><title>Band {b+1} · {v.toFixed(5)}</title></circle>))}
      </svg>
      <div className="spread"><small>{gaps?.length ? "Sampled path gaps · "+gaps.map(([a,b])=>a.toFixed(3)+"–"+b.toFixed(3)).join(", ") : "No sampled path gap"}</small>
      <small>Residual {report.residual.toExponential(1)}</small></div>
      <div className="band-mode" aria-busy={busy}>
        <svg viewBox="0 0 24 24" aria-label="Mode slice" shapeRendering="crispEdges">
          {Array.from({length:576},(_,i)=>{
            const column=i%24, row=23-Math.floor(i/24);
            const id=axis===2?(column*24+row)*24+plane:axis===1?(column*24+plane)*24+row:(plane*24+column)*24+row;
            return <rect key={i} x={column} y={23-row} width="1" height="1" stroke={report.material[id]?"#ffffff42":"none"} strokeWidth=".04"
              fill={values && peak ? palettes.Inferno[Math.round(values[id]/peak*8)] : report.material[id]?"#55bcbc":"#162332"}>
              <title>{values?.[id].toPrecision(4)} · n = {report.material[id]?index:1}</title></rect>
          })}
        </svg>
        <div>
          <div className="spread"><select aria-label="Band" value={band} onChange={e=>setBand(+e.target.value)}>{report.frequency[0].map((_,i)=><option key={i} value={i}>Band {i+1}</option>)}</select>
            <strong>{frequency ? (1000/frequency).toFixed(1)+" nm" : "Static"}</strong></div>
          <label>k · ({report.vectors[point].join(", ")})<input aria-label="Wavevector" type="range" min="0" max="20" value={point} onChange={e=>setPoint(+e.target.value)}/></label>
          {values ? <div className="spread">{(["E","H"] as const).map(v=><button key={v} aria-pressed={field===v} onClick={()=>setField(v)}>|{v}|</button>)}
            <small>0 – {peak.toPrecision(4)} {field==="E"?"V/m":"A/m"}</small></div> : <small>{busy ? "Updating fields…" : "Static Γ limit · geometry only"}</small>}
          <div className="spread">{["YZ","XZ","XY"].map((v,i)=><button key={v} aria-pressed={axis===i} onClick={()=>setAxis(i)}>{v}</button>)}</div>
          <label>{"xyz"[axis]} = {((plane+.5)/24).toFixed(3)} µm<input aria-label="Mode slice position" type="range" min="0" max="23" value={plane} onChange={e=>setPlane(+e.target.value)}/></label>
        </div>
      </div>
    </>}
  </section>
}
