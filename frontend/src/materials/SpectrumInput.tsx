import { useState, useRef } from "react";
import { parseSpectrum, opticalSample, type Spectrum } from "../spectra";

export function SpectrumInput({ table, nm, apply }: { table?: Spectrum; nm: number; apply: (v?: Spectrum) => void }) {
  const [error, fail] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const rows = table?.rows;
  const low = rows ? Math.min(...rows.map((r) => r[1])) : 0;
  const high = rows ? Math.max(...rows.map((r) => r[1])) : 0;
  return (
    <>
      {rows && (
        <>
          <p>
            {table!.source} · {rows[0][0]}–{rows.at(-1)![0]} nm
          </p>
          <svg viewBox="0 0 240 52" aria-label="Tabulated refractive index">
            <polyline
              stroke="currentColor"
              fill="none"
              points={rows
                .map(([x, n]) =>
                  [
                    (240 * (x - rows[0][0])) / (rows.at(-1)![0] - rows[0][0]),
                    high === low ? 26 : 48 - (44 * (n - low)) / (high - low),
                  ].join(","),
                )
                .join(" ")}
            />
          </svg>
          <p>
            n {low}–{high}
          </p>
        </>
      )}
      <input
        type="file"
        accept=".csv"
        hidden
        ref={input}
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          try {
            if (file.size > 32768) throw Error("Use a CSV smaller than 32 KiB.");
            const spectrum = parseSpectrum(file.name, await file.text());
            opticalSample(spectrum, nm);
            apply(spectrum);
            fail("");
          } catch (e) {
            fail((e as Error).message);
          }
        }}
      />
      <button
        data-help="CSV columns wavelength_nm,n,k. Use 2–256 rows. Studio interpolates n and extinction within this range."
        onClick={() => (table ? apply() : input.current?.click())}
      >
        {table ? "Use constant index" : "Import optical CSV"}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
