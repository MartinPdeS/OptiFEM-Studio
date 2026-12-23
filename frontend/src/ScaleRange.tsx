import { useId } from "react";
import { palettes, type Palette, fraction } from "./fieldScale";
import { numeric } from "./model";

export function ScaleRange({
  values,
  low,
  high,
  palette,
  log,
  set,
}: {
  values: number[];
  low: number;
  high: number;
  palette: Palette;
  log: boolean;
  set: (limits: [number, number]) => void;
}) {
  const gradient = useId();
  if (!(high > low) || !values.length) return null;
  let min = low,
    max = high,
    clipped = 0;
  for (const value of values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
    if (value < low || value > high) clipped++;
  }
  const bins = new Uint32Array(60);
  const position = (v: number) => fraction(v, min, max, log);
  for (const value of values) bins[Math.min(59, Math.floor(position(value) * 60))]++;
  const peak = Math.sqrt(Math.max(...bins));
  const a = position(low),
    b = position(high);
  const floor = Math.max(min, max * 1e-6);
  const colors = palettes[palette];
  return (
    <div
      className="scale-range"
      data-help="Sample counts by value. Drag either end of the scale to adjust contrast. Measurements stay unchanged."
    >
      <svg viewBox="0 0 240 53" preserveAspectRatio="none" role="img" aria-label="Distribution of field samples">
        <defs>
          <linearGradient id={gradient}>
            {colors.map((c, i) => (
              <stop key={i} offset={i / (colors.length - 1)} stopColor={c} />
            ))}
          </linearGradient>
        </defs>
        {Array.from(bins, (count, i) => {
          const h = (Math.sqrt(count) / peak) * 36;
          return (
            <rect
              key={i}
              x={i * 4}
              y={38 - h}
              width="3.3"
              height={h}
              fill="currentColor"
              opacity={i / 60 < a || i / 60 > b ? 0.23 : 0.68}
            />
          );
        })}
        <rect x={240 * a} y="43" width={240 * (b - a)} height="7" rx="2" fill={"url(#" + gradient + ")"} />
      </svg>
      {[a, b].map((p, i) => (
        <input
          key={i}
          type="range"
          min="0"
          max="1000"
          step="1"
          aria-label={i ? "Upper color limit" : "Lower color limit"}
          aria-valuetext={numeric(i ? high : low)}
          value={Math.round(p * 1000)}
          onChange={(event) => {
            const t = +event.target.value / 1000;
            const v =
              t === 0 ? min : t === 1 ? max : log && floor > 0 ? floor * (max / floor) ** t : min + t * (max - min);
            if (i ? v > low : v < high) set(i ? [low, v] : [v, high]);
          }}
        />
      ))}
      {clipped > 0 && <small>{((100 * clipped) / values.length).toPrecision(3)}% outside scale</small>}
    </div>
  );
}
