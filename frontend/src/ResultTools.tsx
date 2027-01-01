import {ChartColumn, Crosshair, Activity, Calculator, ChartSpline, Sigma, Waves, Route, CircleDot, ScanLine} from "lucide-react";
import {ResultSlot} from "./ResultsPanel";
import {useResultsDock} from "./resultsDock";
import { AnalysisTabs } from "../vendor/scientific-studio/components";
import { usePrecision } from "./displayPrecision";
import { formatQuantity } from "./quantities";
import { useMemo, useRef, useState, useLayoutEffect, type ReactNode } from "react";
import { numeric, triangleArea, type Result } from "./model";
import type { VolumeResult } from "./solid";

export function sampleAt(host: Element, text = "", value?: number, position?: number[]) {
  host.closest(".work2,.work3,.study-builder")?.dispatchEvent(
    new CustomEvent("field-sample", {
      detail: { text, value, position },
    }),
  );
}

export function Swipe() {
  const handle = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const parent = handle.current!.parentElement!.parentElement!;
    parent.style.setProperty("--split", "50%");
    return () => {
      parent.style.removeProperty("--split");
    };
  }, []);
  return (
    <label className="split-line">
      <input
        ref={handle}
        type="range"
        min={0}
        max={100}
        defaultValue={50}
        aria-label="Comparison divider"
        onChange={(event) => {
          event.target.parentElement!.parentElement!.style.setProperty("--split", event.target.value + "%");
        }}
      />
    </label>
  );
}

const measurementIcons:Record<string,typeof Calculator>={
  Evaluate:Calculator, Distribution:ChartColumn, Probes:Crosshair, Integrals:Sigma,
  Profile:Route, Convergence:ChartSpline, Spectrum:Activity, "Time history":Activity,
  Polarization:CircleDot, "Mode analysis":Waves,
};

export function MeasurementPanel({
  panels,
  active,
  select,
}: {
  panels: Record<string, ReactNode>;
  active: string;
  select: (name: string) => void;
}) {
  const visible = Object.keys(panels).filter((key) => panels[key]);
  const docked=useResultsDock();
  const [height,resize]=useState(270);
  const drag=useRef(0);
  return (
    <section className="results-drawer">
      {docked ? <>
        <ResultSlot name="measureTools"><div className="measure-tools" role="group" aria-label="Measurements">
          {visible.map(name=>{
            const Icon=measurementIcons[name]??ScanLine;
            return <button type="button" key={name} aria-expanded={name===active}
            onClick={()=>select(name===active?"":name)}><Icon size={16}/>{name}</button>})}
        </div></ResultSlot>
        {visible.includes(active) && <><div className="chart-grip" role="separator" aria-label="Resize measurements" aria-orientation="horizontal"
          tabIndex={0} aria-valuemin={120} aria-valuemax={720} aria-valuenow={height}
          onPointerDown={e=>{
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current=e.clientY+(e.currentTarget.parentElement?.querySelector(".drawer-body")?.clientHeight??height);
          }}
          onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))resize(Math.min(720,Math.max(120,drag.current-e.clientY))) }}
          onDoubleClick={()=>resize(270)}
          onKeyDown={e=>{
            if(e.key!=="ArrowUp"&&e.key!=="ArrowDown")return;
            e.preventDefault();
            resize(Math.min(720,Math.max(120,height+(e.key==="ArrowUp"?24:-24))));
          }}/>
          <div className="drawer-bar"><h3>{active}</h3>
          <button type="button" aria-label="Collapse results" onClick={()=>select("")}>×</button></div></>}
      </> : <AnalysisTabs items={visible} active={visible.includes(active)?active:""} select={select}/>}
      {visible.includes(active) && (
        <div className="drawer-body" key={active} style={docked?{height:"min("+height+"px, 46dvh)",maxHeight:"none"}:undefined}>
          {panels[active]}
        </div>
      )}
    </section>
  );
}

export function MeasurementSummary({
  data, field, min, max,
}: {
  data: Result | VolumeResult; min:number; max:number;
  field: { name: string; unit: string; values: number[]; cellValues?: number[] };
}) {
  const digits=usePrecision();
  const mean = useMemo(() => {
    let weight = 0,
      sum = 0;
    for (let i = 0; i < data.cells.length; i++) {
      const volume = "volumes" in data;
      const w = volume ? data.volumes[i] : triangleArea(data, i);
      const value = volume
        ? (field.cellValues?.[i] ?? data.cells[i].reduce((s, j) => s + field.values[j] / 4, 0))
        : field.values[i];
      weight += w;
      sum += w * value;
    }
    return weight>0 ? sum/weight : NaN;
  }, [data, field]);
  return <section className="field-summary" aria-label="Field statistics">
    <strong>{field.name}</strong>
    {max>min && Number.isFinite(mean) && <div className="mean-position" aria-hidden="true"
      data-help="The marker locates the weighted mean between the minimum and maximum.">
      <i style={{left:100*Math.min(1,Math.max(0,(mean-min)/(max-min)))+"%"}}/>
    </div>}
    <dl className="domain-range" title={"volumes" in data ? "Volume-weighted mean" : "Area-weighted mean"}>
      {([["Minimum",min],["Maximum",max],["Mean",mean]] as const).map(([label,value])=>
        <div key={label}><dt>{label}</dt><dd>{Number.isFinite(value)?formatQuantity(value,field.unit,digits):"—"}</dd></div>)}
    </dl>
  </section>;
}

export function ConvergenceHistory({study}: {study: NonNullable<Result["refinement"]>}) {
  const scale = Math.max(study.tolerance,...study.history.map(row=>row.change ?? 0));
  return <section className="convergence-history">
    <div className="spread"><strong>{study.quantity}</strong><span>{study.reason} · target {study.tolerance}%</span></div>
    {study.history.map((row,index)=><div className="refinement-row" key={index}>
      <span>{row.step}</span><span>{row.elements.toLocaleString("en-US")} elements</span>
      <b>{numeric(row.value,7)}</b>
      <div className="change-scale">
        <span style={{width:100*(row.change ?? 0)/scale+"%"}}/>
        <i style={{left:100*study.tolerance/scale+"%"}}/>
      </div>
      <span>{row.change == null ? "—" : numeric(row.change,3)+"%"}</span>
    </div>)}
    <small>{study.criterion} · vertical line marks the target</small>
    {study.temporal?.map(row=><div key={row.steps}>Time check · {row.steps} steps · {numeric(row.change,3)}%</div>)}
  </section>;
}
