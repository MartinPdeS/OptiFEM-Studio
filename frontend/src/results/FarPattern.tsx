import { numeric } from "../model";
import type { VolumeResult, Vec } from "../solid";

export function FarPattern({
  rows,
  angles,
  elliptical,
}: {
  elliptical: boolean;
  angles?: Vec;
  rows: NonNullable<VolumeResult["farField"]>;
}) {
  const [a, e] = (angles ?? [0, 0, 0]).map((v) => (v * Math.PI) / 180);
  const direction = [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)];
  const peak = Math.max(...rows.map((row) => row[3]));
  const n = Math.sqrt(rows.length / 2);
  return (
    <>
      <svg
        role="img"
        aria-label="Differential scattering in electric and magnetic planes"
        viewBox="0 0 260 218"
        style={{ width: "100%" }}
      >
        {[30, 60, 90].map((r) => (
          <circle key={r} cx="130" cy="109" r={r} fill="none" stroke="currentColor" opacity=".24" />
        ))}
        <path d="M40 109h180 M130 19v180" stroke="currentColor" opacity=".3" />
        <g fontSize="11" fill="currentColor" textAnchor="middle">
          <text x="237" y="113">
            0°
          </text>
          <text x="19" y="113">
            180°
          </text>
          <text x="130" y="13">
            90°
          </text>
          <text x="130" y="213">
            270°
          </text>
        </g>
        {[0, n / 2].map((offset, i) => {
          const pairs = Array.from({ length: n }, (_, j) => [rows[2 * n * j + offset], rows[2 * n * j + offset + n]]);
          const points = [...pairs.map((pair) => pair[0]), ...pairs.reverse().map((pair) => pair[1])].map((row, j) => {
            const c = Math.max(-1, Math.min(1, row[0] * direction[0] + row[1] * direction[1] + row[2] * direction[2]));
            const radius = peak ? (90 * row[3]) / peak : 0;
            return [130 + radius * c, 109 + (j < n ? -1 : 1) * radius * Math.sqrt(1 - c * c)].join(",");
          });
          return (
            <polygon
              key={offset}
              points={points.join(" ")}
              fill="none"
              stroke={i ? "#48b6bf" : "#ad8df4"}
              strokeWidth="2"
            >
              <title>{elliptical ? (i ? "90° cut" : "0° cut") : i ? "H plane" : "E plane"}</title>
            </polygon>
          );
        })}
      </svg>
      <p>
        <span style={{ color: "#ad8df4" }}>{elliptical ? "0° cut" : "E plane"}</span> ·{" "}
        <span style={{ color: "#48b6bf" }}>{elliptical ? "90° cut" : "H plane"}</span> · 0° forward
        <br />
        Outer ring {numeric(peak, 4)} µm²/sr
      </p>
    </>
  );
}
