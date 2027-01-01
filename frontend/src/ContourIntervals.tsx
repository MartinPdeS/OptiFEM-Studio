import { contourIntervals } from "./fieldScale";

export function ContourIntervals({
  value,
  change,
  surface = false,
}: {
  value?: number;
  change: (count: number) => void;
  surface?: boolean;
}) {
  return (
    <label>
      {surface ? "Surface contours" : "Contour intervals"}
      <select
        value={value ?? (surface ? 0 : 10)}
        onChange={(event) => change(+event.target.value)}
      >
        {surface && <option value={0}>Off</option>}
        {contourIntervals.map((count) => (
          <option key={count} value={count}>
            {count} intervals
          </option>
        ))}
      </select>
    </label>
  );
}
