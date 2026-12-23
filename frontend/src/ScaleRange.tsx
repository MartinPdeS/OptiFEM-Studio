import { displayQuantity, parseQuantity } from "./quantities";
import { useEffect, useMemo, useRef, useState } from "react";
import { palettes, type Palette, fraction } from "./fieldScale";
import { numeric, clamp } from "./model";
import { RotateCcw } from "lucide-react";

export function ScaleRange({
  values,
  low,
  high,
  palette,
  log,
  set,
  unit,
  reset,
  manual,
  reference,
}: {
  values: number[];
  low: number;
  high: number;
  palette: Palette;
  log: boolean;
  unit: string;
  set: (limits: [number, number]) => void;
  reset: () => void;
  manual: boolean;
  reference?: number[];
}) {
  const marker = useRef<HTMLElement>(null);
  const [editing, edit] = useState(-1);
  const domain = useMemo(() => {
    let min = Infinity,
      max = -Infinity;
    for (const samples of [values, reference ?? []])
      for (const value of samples) {
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
    return [min, max];
  }, [values, reference]);
  const min = Math.min(domain[0], low),
    max = Math.max(domain[1], high);
  const position = (v: number) => clamp(fraction(v, min, max, log), 0, 1);
  const bins = useMemo(() => {
    const counts = new Uint32Array(60);
    for (const value of values) counts[Math.min(59, Math.floor(position(value) * 60))]++;
    const peak = Math.sqrt(Math.max(1, ...counts));
    return Array.from(counts, (count) => Math.sqrt(count) / peak);
  }, [values, min, max, log]);
  useEffect(() => {
    const node = marker.current!;
    const root = node.closest(".work2,.work3")!;
    const track = (event: Event) => {
      const value = (event as CustomEvent).detail.value;
      node.hidden = !Number.isFinite(value);
      if (!node.hidden) node.style.left = 100 * position(value) + "%";
    };
    node.hidden = true;
    root.addEventListener("field-sample", track);
    return () => root.removeEventListener("field-sample", track);
  }, [values, min, max, log]);
  const floor = Math.max(min, max * 1e-6);
  const effectiveLow = log ? Math.max(low, high * 1e-6) : low;
  const a = position(effectiveLow),
    b = position(high);
  const largest = Math.max(Math.abs(low), Math.abs(high));
  const shown = displayQuantity(largest, unit).unit;
  const ends = [effectiveLow, high].map((stored, i) => {
    const value = displayQuantity(stored, unit, largest).value;
    const label = i ? "Maximum" : "Minimum";
    return editing === i ? (
      <input
        key={i}
        className="scale-entry"
        aria-label={label}
        autoFocus
        defaultValue={String(value)}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key === "Escape") edit(-1);
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const v = parseQuantity(e.target.value, shown, unit);
          if (e.target.value.trim() && Number.isFinite(v) && (!log || v > 0) && (i ? v > low : v < high))
            set(i ? [low, v] : [v, high]);
          edit(-1);
        }}
      />
    ) : (
      <button
        key={i}
        aria-label={"Edit " + label.toLowerCase() + " color limit"}
        onClick={() => edit(i)}
        data-help={"Enter the " + label.toLowerCase() + " color limit in " + shown + "."}
      >
        {i ? (high < max ? "≥" : "") : effectiveLow > min ? "≤" : ""}
        {numeric(value)}
      </button>
    );
  });
  return (
    <div className="live-scale" role="group" aria-label="Color limits">
      {ends[0]}
      <div
        className="scale-range"
        onDoubleClick={reset}
        data-help="Drag a handle to adjust contrast. Double-click to reset. Bars show sample counts on a square-root scale."
      >
        <svg viewBox="0 0 240 24" preserveAspectRatio="none" role="img" aria-label="Distribution of field samples">
          {bins.map((h, i) => (
            <rect key={i} x={i * 4} y={18 - h * 18} width="3.3" height={h * 18} fill="currentColor" />
          ))}
        </svg>
        <span
          style={{
            left: a * 100 + "%",
            right: (1 - b) * 100 + "%",
            background:
              high > low
                ? "linear-gradient(90deg," + palettes[palette].join(",") + ")"
                : palettes[palette][Math.floor(palettes[palette].length / 2)],
          }}
        />
        {[a, b].map((p, i) => (
          <input
            key={i}
            type="range"
            min="0"
            max="1000"
            disabled={max <= min}
            aria-label={i ? "Upper color limit" : "Lower color limit"}
            aria-valuetext={numeric(i ? high : effectiveLow) + " " + unit}
            value={Math.round(p * 1000)}
            onChange={(event) => {
              const t = +event.target.value / 1000;
              const v =
                t === 0 ? min : t === 1 ? max : log && floor > 0 ? floor * (max / floor) ** t : min + t * (max - min);
              if (i ? v > low : v < high) set(i ? [low, v] : [v, high]);
            }}
          />
        ))}
        <i ref={marker} hidden />
      </div>
      {ends[1]}
      <small>
        {log ? "log · " : ""}
        {shown}
      </small>
      <button aria-label="Auto range" disabled={!manual} onClick={reset}>
        <RotateCcw />
      </button>
    </div>
  );
}
