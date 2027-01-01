import { ramp } from "../vendor/scientific-renderer/layers";
import { usePrecision } from "./displayPrecision";
import { ScaleRange as FieldScale } from "../vendor/scientific-studio/components";
import { fraction, palettes, type Palette } from "./fieldScale";
import {
  useMemo,
  useState,
  type ComponentProps,
  type PointerEvent,
} from "react";
import { ResultSlot } from "./ResultsPanel";
import { formatQuantity } from "./quantities";
import {
  plotHistogram,
  percentileRange,
  type Interval,
} from "./plotDistribution";

type ScaleProps = Omit<ComponentProps<typeof FieldScale>, "colors"> & {
  palette: Palette;
};

export function ScaleRange({ palette, ...props }: ScaleProps) {
  const [open, expand] = useState(false);
  const [selection, select] = useState<Interval>();
  const [cursor, locate] = useState<number>();
  const [collapsed, warn] = useState(false);
  const {
    values,
    reference,
    low,
    high,
    log,
    scaleFactor,
    manual,
    set,
    reset,
    unit,
  } = props;
  const digits = usePrecision();
  const stats = useMemo(
    () => (open ? plotHistogram(values, reference) : undefined),
    [open, values, reference],
  );
  const clipped = useMemo(() => {
    let count = 0;
    if (stats && manual)
      for (const series of [values, reference ?? []])
        for (const v of series) {
          if (Number.isFinite(v) && (v < low || v > high)) count++;
        }
    return count;
  }, [values, reference, stats, manual, low, high]);
  const position = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  };
  const at = (t: number) =>
    stats ? stats.min + t * (stats.max - stats.min) : 0;
  const interval = selection
    ? [...selection].sort((a, b) => a - b).map(at)
    : [low, high];
  const colors = palettes[palette];
  const stops = colors.map((color, i): [number, string] => [
    i / (colors.length - 1),
    color,
  ]);
  const index =
    cursor === undefined ? undefined : Math.min(95, Math.floor(96 * cursor));
  return (
    <>
      <FieldScale {...props} digits={digits} colors={colors} />
      <ResultSlot name="appearance">
        <details
          className="plot-distribution"
          open={open}
          onToggle={(e) => expand(e.currentTarget.open)}
        >
          <summary>Color distribution</summary>
          {open &&
            (stats ? (
              <>
                <div className="plot-axis">
                  <span>{formatQuantity(stats.min, unit, 4)}</span>
                  <span>{formatQuantity(stats.max, unit, 4)}</span>
                </div>
                <svg
                  viewBox="0 0 288 76"
                  preserveAspectRatio="none"
                  role="img"
                  aria-label="Sample histogram. Drag to select color limits."
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    const t = position(e);
                    select([t, t]);
                    locate(t);
                    warn(false);
                  }}
                  onPointerMove={(e) => {
                    const t = position(e);
                    locate(t);
                    if (selection) select([selection[0], t]);
                  }}
                  onPointerUp={(e) => {
                    if (selection) {
                      const t = position(e);
                      if (Math.abs(t - selection[0]) > 0.01) {
                        const a = at(Math.min(selection[0], t)),
                          b = at(Math.max(selection[0], t));
                        if (b > a && (!log || b > 0)) set([a, b]);
                      }
                    }
                    select(undefined);
                    locate(undefined);
                  }}
                  onLostPointerCapture={() => select(undefined)}
                  onPointerLeave={() => locate(undefined)}
                >
                  {Array.from(stats.bins, (count, i) => {
                    const sample = at((i + 0.5) / 96);
                    const height = 59 * Math.sqrt(count / stats.peak);
                    const f = Math.max(
                      0,
                      Math.min(
                        1,
                        fraction(sample, low, high, log, scaleFactor),
                      ),
                    );
                    const color = "#" + ramp(stops, f).getHexString();
                    return (
                      <g
                        key={i}
                        opacity={
                          sample < interval[0] || sample > interval[1]
                            ? 0.26
                            : 1
                        }
                      >
                        <rect
                          x={3 * i}
                          width="2.6"
                          y={62 - height}
                          height={height}
                          fill={color}
                        />
                        <rect
                          x={3 * i}
                          width="3.1"
                          y="66"
                          height="7"
                          fill={color}
                        />
                      </g>
                    );
                  })}
                  {stats.min < 0 && stats.max > 0 && (
                    <path
                      d={`M${(288 * -stats.min) / (stats.max - stats.min)} 0v75`}
                      stroke="white"
                      strokeDasharray="3 3"
                    />
                  )}
                  {cursor !== undefined && (
                    <path d={`M${cursor * 288} 0v75`} stroke="white" />
                  )}
                </svg>
                <output>
                  {selection
                    ? interval
                        .map((v) => formatQuantity(v, unit, digits))
                        .join(" – ")
                    : index !== undefined && cursor !== undefined
                      ? formatQuantity(at(cursor), unit, digits) +
                        " · " +
                        stats.bins[index].toLocaleString() +
                        " in bin"
                      : stats.count.toLocaleString() +
                        " samples · " +
                        clipped.toLocaleString() +
                        " outside limits"}
                </output>
                <div className="contrast-tools">
                  <button
                    type="button"
                    onClick={() => {
                      reset();
                      warn(false);
                    }}
                  >
                    Auto
                  </button>
                  <button
                    type="button"
                    data-help="Use the 2nd and 98th percentiles of the displayed samples."
                    onClick={() => {
                      const range = percentileRange(values, reference);
                      warn(!range);
                      if (range) set(range);
                    }}
                  >
                    2–98%
                  </button>
                  <button
                    type="button"
                    disabled={log}
                    onClick={() => {
                      const peak = Math.max(Math.abs(low), Math.abs(high));
                      if (peak > 0) set([-peak, peak]);
                      warn(false);
                    }}
                  >
                    Center zero
                  </button>
                </div>
                <small>
                  {collapsed
                    ? "Both percentiles coincide. Drag to choose a range."
                    : "Drag to adjust contrast. Linear bins · √count" +
                      (reference ? " · both runs" : "")}
                </small>
              </>
            ) : (
              <small>One value or no finite samples.</small>
            ))}
        </details>
      </ResultSlot>
    </>
  );
}
