import { useState } from "react";
import { NumberBox } from "./controls";
import { download } from "./model";

type Report = {
  section: {r:number[]; z:number[]; rise:number[]; triangles:number[][]};
  wavelength: number[]; transmission: number[]; baseline: number[];
  quality: number; cold: number; hot: number; linewidth: number; rise: number;
  optimal_gap: number; worst_power: number; tetrahedra: number; radial_expansion: number;
};

export function RingStudy() {
  const [inputs, update] = useState({ radius: 5, width: 450, gap: 200, power: 0.2, tolerance: 10 });
  const [report, show] = useState<Report>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [sample, pick] = useState(0);
  const [grid, setGrid] = useState(true);
  const [zoom, focus] = useState(false);
  async function solve() {
    wait(true);
    fail("");
    try {
      const response = await fetch("/api/section/ring", {
        method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify(inputs)
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
      show(result);
      pick(result.wavelength.indexOf(result.hot));
    } catch (reason) { fail(String(reason)); }
    finally { wait(false); }
  }
  const cut = report?.section;
  const peak = cut ? Math.max(...cut.rise) : 0;
  const waves = report?.wavelength ?? [];
  const low = report && zoom ? report.hot - 2*report.linewidth : waves[0];
  const high = report && zoom ? report.hot + 2*report.linewidth : waves[waves.length-1];
  const x = (w: number) => 16 + 468 * (w-low)/(high-low);
  const track = 120 * inputs.width / (inputs.radius*2000+inputs.width);
  const bus = 68 + 60 + track/2 + inputs.gap*track/inputs.width;
  const settings = [
    ["radius","Radius","µm",2,30], ["width","Width","nm",200,900],
    ["gap","Gap","nm",50,600], ["power","Deposited heat","mW",0,2],
    ["tolerance","Gap tolerance","nm",0,45]
  ] as const;
  return <div className="ring-study">
    <h3>Heated microring</h3>
    <p>3D annular heat conduction · single-mode optical transfer · free thermal expansion</p>
    <fieldset disabled={busy}>
      <div className="ring-inputs">
        <svg viewBox="0 0 200 178" role="img" aria-label="Ring and straight bus geometry">
          <circle cx="100" cy="68" r={60-track/2} fill="none" stroke="#38bfb0" strokeWidth={track}/>
          <path d={"M 4 "+bus+" H 196"} stroke="#e8a845" strokeWidth={track}/>
          <text x="100" y="71" textAnchor="middle" fill="currentColor" fontSize="12">{inputs.radius} µm</text>
        </svg>
        <div>{settings.map(([key,label,unit,min,max]) =>
          <NumberBox key={key} label={label} unit={unit} min={min} max={max} fixedUnit value={inputs[key]}
            onChange={v => {update({...inputs,[key]:v}); show(undefined); fail("");}} />)}</div>
      </div>
      {!report && <button className="primary" onClick={solve}>{busy ? "Solving…" : "Solve spectrum"}</button>}
    </fieldset>
    {error && <p role="alert">{error}</p>}
    {report && <>
      {cut && <figure style={{margin:0}}>
        <svg viewBox="0 0 500 144" role="img" aria-label="Temperature rise across oxide and core">
          {cut.triangles.map((nodes,i)=>{
            const mean = nodes.reduce((sum,node)=>sum+cut.rise[node],0)/3;
            const points = nodes.map(node=>(16+(cut.z[node]*1e6+2)*200)+","+(64+(cut.r[node]*1e6-inputs.radius)*200)).join(" ");
            const color = "hsl("+(216-184*mean/(peak||1))+" 80% 56%)";
            return <polygon key={i} points={points} fill={color} stroke={grid?"#091831":color} strokeWidth=".7">
              <title>{mean.toFixed(3)} K mean rise</title></polygon>;
          })}
          <text x="16" y="136" fill="currentColor">Sink · 0 K rise</text>
          <text x="460" y="136" textAnchor="end" fill="currentColor">Core · {peak.toFixed(2)} K peak rise</text>
        </svg>
        <figcaption><label><input type="checkbox" checked={grid} onChange={event=>setGrid(event.target.checked)}/> Mesh</label> · Radial section · {report.tetrahedra.toLocaleString("en-US")} tetrahedra in 3D</figcaption>
      </figure>}
      <div className="metric">Mean core rise <b>{report.rise.toFixed(2)} K</b></div>
      <div className="metric">Radius change <b>{(report.radial_expansion*1e9).toFixed(3)} nm</b></div>
      <div className="metric">Resonance shift <b>{((report.hot-report.cold)*1e9).toFixed(3)} nm</b></div>
      <div className="metric">Loaded Q <b>{Math.round(report.quality)}</b></div>
      <svg viewBox="0 0 500 180" role="img" aria-label="Cold and heated through power">
        <path d="M16 20 V148 H484" fill="none" stroke="currentColor" opacity=".3"/>
        {[report.baseline,report.transmission].map((curve,i)=>
          <polyline key={i} points={waves.map((w,j)=>x(w)+","+(148-128*curve[j])).join(" ")}
            fill="none" stroke={i ? "#e8a845" : "#38bfb0"} strokeWidth="2"/>)}
        <path d={"M"+x(waves[sample])+" 20 v128"} stroke="currentColor" strokeDasharray="3 4"/>
        <text x="16" y="166" fill="currentColor">{(low*1e9).toFixed(2)} nm</text>
        <text x="484" y="166" textAnchor="end" fill="currentColor">{(high*1e9).toFixed(2)} nm</text>
      </svg>
      <label>{(waves[sample]*1e9).toFixed(3)} nm · Cold {(report.baseline[sample]*100).toFixed(1)}% · Heated {(report.transmission[sample]*100).toFixed(1)}%
        <input aria-label="Probe wavelength" type="range" min={zoom ? waves.findIndex(w=>w>=low) : 0} max={zoom ? waves.length-1-[...waves].reverse().findIndex(w=>w<=high) : waves.length-1} value={sample} onChange={e=>pick(+e.target.value)}/>
      </label>
      <button onClick={()=>{focus(!zoom);pick(waves.indexOf(report.hot));}}>{zoom ? "Full spectrum" : "Zoom to resonance"}</button>
      <p>Coupler model · 36% power coupling at zero gap, 80 nm decay length. Optical indices stay fixed when width changes.</p>
      <p>Best gap {(report.optimal_gap*1e9).toFixed(1)} nm · worst resonant leakage {(report.worst_power*100).toFixed(2)}% within ±{inputs.tolerance} nm</p>
      <button onClick={()=>{update({...inputs,gap:+(report.optimal_gap*1e9).toFixed(2)});show(undefined);}}>Apply optimized gap</button>
      <button onClick={()=>download(JSON.stringify(report,null,2),"microring.json")}>Export report</button>
    </>}
  </div>;
}
