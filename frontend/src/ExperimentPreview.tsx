const paths: Record<string, string[]> = {
  "flagship-router": ["M0 60H85C164 60 136 25 216 25H288", "M0 60H85C164 60 136 95 216 95H288"],
  "flagship-phase": ["M0 60H288", "M84 8V42H204V8"],
  "flagship-taper": ["M0 60H288", "M0 20C155 20 130 47 288 47M0 100C155 100 130 73 288 73"],
  "heated-ring": ["M0 100H288", "M144 86a36 36 0 1 1 .01 0Z"],
  bands: ["M16 106Q86 5 144 54T272 32", "M16 16Q80 82 144 81T272 57", "M16 47Q80 10 144 25T272 12"],
  "flagship-flow": Array.from(
    { length: 9 },
    (_, i) => `M0 ${12 * i + 12}C145 ${12 * i + 12} 92 ${3 * i + 48} 208 ${3 * i + 48}H288`,
  ),
};

export function ExperimentPreview({ id }: { id: string }) {
  const traces = paths[id] ?? [];
  const heat = ["flagship-phase", "heated-ring", "flagship-particle"].includes(id);
  const thin = id === "bands" || id === "flagship-flow";
  return (
    <svg className="experiment-art" viewBox="0 0 288 120" aria-hidden="true">
      <defs>
        <pattern id={id + "-grid"} width="18" height="18" patternUnits="userSpaceOnUse">
          <path d="M0 18V0H18" stroke="#90d5ff" strokeOpacity=".2" fill="none" />
        </pattern>
        <radialGradient id={id + "-glow"}>
          <stop stopColor={heat ? "#ffb441" : "#54cffe"} />
          <stop offset=".48" stopColor={heat ? "#e04e2c" : "#146aba"} stopOpacity=".6" />
          <stop offset="1" stopColor="#172547" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="288" height="120" fill="#101f36" />
      <rect width="288" height="120" fill={`url(#${id}-grid)`} />
      <ellipse
        cx="144"
        cy="60"
        rx={id === "flagship-particle" ? 100 : 165}
        ry={id === "flagship-phase" ? 46 : 100}
        fill={`url(#${id}-glow)`}
      />
      {traces.map((d, i) => (
        <g key={i} fill="none" stroke={i % 2 ? "#ffbe68" : "#7ef6ff"}>
          <path d={d} strokeWidth={thin ? 6 : 17} opacity=".22" />
          <path d={d} strokeWidth={thin ? 1.8 : 4} />
        </g>
      ))}
      {id === "flagship-particle" &&
        [25, 37, 52, 71].map((r, i) => (
          <circle key={r} cx="144" cy="60" r={r} fill={i ? "none" : "#ffd68a"} stroke="#fff1bc" opacity={1 / (i + 1)} />
        ))}
      {id === "flagship-flow" &&
        [30, 69, 101, 150, 185, 234, 264].map((x) => <circle key={x} cx={x} cy="60" r="4" fill="#fff" />)}
      {id === "inverse" && (
        <>
          <path d="M0 60H80M208 32H288M208 88H288" stroke="#91efff" strokeWidth="12" />
          {Array.from({ length: 176 }, (_, k) => {
            const x = k % 16,
              y = Math.floor(k / 16);
            const inside = Math.abs(Math.abs(y - 5) - x * 0.23) < 1.3;
            return (
              <rect
                key={k}
                x={80 + x * 8}
                y={16 + y * 8}
                width="7"
                height="7"
                rx="1"
                fill={inside ? "#bafff7" : "#62c2ef"}
                opacity={inside ? 1 : 0.2 + 0.3 * Math.cos(k * k) ** 2}
              />
            );
          })}
        </>
      )}
    </svg>
  );
}
