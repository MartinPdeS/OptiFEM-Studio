import { useMemo, useState } from "react";
import { indexAt, solids } from "../parameters";
import { formatQuantity } from "../quantities";
import { opticalRange, sample, type Reference } from "./library";

export function Dispersion({ item, nm, inspector }: { item: Pick<Reference,"model"|"spectrum">; nm: number; inspector?: boolean }) {
  const [hover, inspect] = useState<number>();
  const range = opticalRange(item);
  const model = item.model;
  const samples = useMemo(() => {
    if (!model) return [];
    const [, start, end] = solids[model];
    return Array.from({ length: 201 }, (_, i) => {
      const wavelength = i === 200 ? end : start + (end - start) * i / 200;
      return [wavelength, indexAt(model, wavelength), 0];
    });
  }, [model]);
  if (!range) return null;
  const [low, high] = range;
  const rows = item.spectrum?.rows ?? samples;
  const min = Math.min(...rows.map((r) => r[1]), ...(item.spectrum ? [0] : []));
  const max = Math.max(...rows.flatMap((r) => r.slice(1)));
  const x = (v: number) => 44 + (300 * (v - low)) / (high - low);
  const y = (v: number) => 10 + (86 * (max - v)) / (max - min || 1);
  const position = hover === undefined ? nm : hover === 1 ? high : low + hover * (high - low);
  const source = item.spectrum?.source ?? (model && solids[model][0]);
  const point = position >= low && position <= high ? sample(item, position) : null;
  return (
    <div className="dispersion" data-inspector={inspector}>
      {inspector ? <>
        <div className="optical-source"><strong>{source}</strong><span>{+position.toPrecision(6)} nm</span></div>
        <div className="metric"><i/>Refractive index n<b>{point ? +point.n.toPrecision(7) : "—"}</b></div>
        {item.spectrum && <div className="metric"><i/>Extinction κ<b>{point ? +point.loss.toPrecision(7) : "—"}</b></div>}
        {(nm < low || nm > high) && <small className="warn">Index unavailable at {nm} nm.</small>}
      </> : <div>
        <b>n {point?.n.toFixed(5) ?? "—"}</b>
        {item.spectrum && <b>κ {point?.loss.toFixed(5) ?? "—"}</b>}
        <span>{formatQuantity(position, "nm", 6)}</span>
      </div>}
      <svg
        viewBox="0 0 352 119"
        role="img"
        aria-label="Optical constants by wavelength"
        tabIndex={0}
        aria-description="Use the arrow keys to inspect wavelengths. Escape restores the study wavelength."
        onBlur={() => inspect(undefined)}
        onKeyDown={event=>{
          if(event.key==="Escape") inspect(undefined);
          else if(event.key==="ArrowLeft" || event.key==="ArrowRight"){
            event.preventDefault();
            event.stopPropagation();
            const step = event.key==="ArrowLeft" ? -0.01 : 0.01;
            inspect(Math.max(0, Math.min(1, (position-low)/(high-low) + step)));
          }
        }}
        onPointerLeave={() => inspect(undefined)}
        onPointerMove={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          const fraction = (((event.clientX - bounds.left) * 352) / bounds.width - 44) / 300;
          inspect(Math.min(1, Math.max(0, fraction)));
        }}
      >
        {[min, (max + min) / 2, max].map((v,i) => (
          <g key={i}>
            <path d={"M44 " + y(v) + "h300"} stroke="var(--line)" />
            <text x="39" y={y(v) + 3} textAnchor="end">
              {+v.toPrecision(4)}
            </text>
          </g>
        ))}
        <text x="44" y="114">
          {low} nm
        </text>
        <text x="344" y="114" textAnchor="end">
          {high} nm
        </text>
        {(item.spectrum ? [1, 2] : [1]).map((i) => (
          <polyline
            key={i}
            points={rows.map((r) => x(r[0]) + "," + y(r[i])).join(" ")}
            fill="none"
            strokeWidth="1.8"
            stroke={i === 1 ? "var(--index-color, var(--blue))" : "var(--loss-color, #d78b38)"}
          />
        ))}
        {inspector && <text x="194" y="114" textAnchor="middle">Wavelength</text>}
        {inspector && point && <>
          <circle cx={x(position)} cy={y(point.n)} r="3" fill="var(--index-color)"/>
          {item.spectrum && <circle cx={x(position)} cy={y(point.loss)} r="3" fill="var(--loss-color)"/>}
        </>}
        {point && <path d={"M" + x(position) + " 8v90"} stroke="currentColor" strokeDasharray="3 3" />}
      </svg>
    </div>
  );
}
