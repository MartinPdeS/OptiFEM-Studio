// A decorative triangular surface. Build the paths once, outside the gallery's search render loop.
const rows = Array.from({ length: 28 }, (_, j) =>
  Array.from({ length: 81 }, (_, i) => {
    const x = i * 14 + (j % 2) * 7 - 55 + j * 3;
    const crest = Math.exp(-(((x - 610 - 6 * j) / 121) ** 2 + ((j - 12) / 10) ** 2));
    const swell = Math.exp(-(((x - 352 + 4 * j) / 128) ** 2 + ((j - 7) / 10) ** 2));
    const y = 110 + 4.9 * j - 118 * crest - 69 * swell + 26 * Math.sin(x / 79 + j / 5);
    return `${x},${y.toFixed(1)}`;
  })
);

export const welcomeMesh = (
  <svg className="welcome-mesh" viewBox="0 0 1000 220" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="mesh-spectrum" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="26" y2="214">
        <stop stopColor="#fff5a9" />
        <stop offset=".23" stopColor="#ffae3c" />
        <stop offset=".48" stopColor="#ff603f" />
        <stop offset=".72" stopColor="#ad55ef" />
        <stop offset="1" stopColor="#376cfa" />
      </linearGradient>
    </defs>
    {rows.slice(1).map((row, j) => (
      <g key={j} stroke="url(#mesh-spectrum)" strokeWidth=".85">
        <path d={`M${rows[j].join(" ")} L${row.slice().reverse().join(" ")}Z`} fill="var(--area)" />
        <path d={`M${row.map((p, i) => j % 2 ? p + " " + rows[j][i] : rows[j][i] + " " + p).join(" ")}`}
          fill="none" strokeOpacity=".64" />
        {j % 4 === 0 && row.map((p, i) => (i + j) % 7 === 0 &&
          <path key={i} d={`M${p}h.1`} strokeWidth="3" strokeLinecap="round" />)}
      </g>
    ))}
  </svg>
);
