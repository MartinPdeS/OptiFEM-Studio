import { useState } from "react";
import { Choice, Modal, NumberBox } from "./controls";
import { download, numeric } from "./model";
import { readNetwork, writeNetwork, type Spectrum } from "./network";
import type { VolumeResult } from "./solid";

type Circuit = { poles: number[][]; quality: number[]; relativeError: number };
export function PortAnalysis({
  modal,
  launch,
}: {
  modal: Pick<NonNullable<VolumeResult["modal"]>, "names" | "matrix" | "left" | "sweep" | "frequency">;
  launch?: (mode: number) => void;
}) {
  const [open, show] = useState(false);
  const [imported, load] = useState<Spectrum>();
  const [index, select] = useState(0);
  const [entry, pick] = useState([0, 0]);
  const [quantity, plot] = useState("power");
  const [count, order] = useState(1);
  const [fit, model] = useState<Circuit>();
  const [intrinsic, loss] = useState<Record<number, number>>({});
  const [error, fail] = useState("");
  const [busy, working] = useState(false);
  if (!open) return <button onClick={() => show(true)}>Scattering matrix</button>;
  const data: Spectrum = imported ?? modal.sweep ?? { frequency: [modal.frequency], matrices: [modal.matrix] };
  const matrix = data.matrices[index],
    [out, input] = entry;
  const label = (i: number) => (imported ? "P" + (i + 1) : modal.names?.[i] ?? (i < modal.left ? "L" + (i + 1) : "R" + (i - modal.left + 1)));
  const curve = data.matrices.map((m) => Math.hypot(...m[out][input]) ** 2);
  const samples =
    quantity === "velocity" && data.velocity
      ? data.velocity.map((row) => row[input])
      : quantity === "dispersion" && data.beta2
        ? data.beta2.map((row) => row[input] * 1e24)
        : curve.map((value) => value * 100);
  const low = quantity === "power" ? 0 : samples.reduce((a, b) => Math.min(a, b));
  const high = samples.reduce((a, b) => Math.max(a, b));
  const y = (value: number) => (high === low ? 40 : 71 - (62 * (value - low)) / (high - low));
  const x = (i: number) => 70 + (i * 322) / Math.max(1, curve.length - 1);
  const wavelength = (i: number) => numeric(299792458e9 / data.frequency[i], 6) + " nm";
  function reset(next?: Spectrum) {
    load(next);
    model(undefined);
    order(1);
    plot("power");
    loss({});
    select(0);
    pick([0, 0]);
    fail("");
  }
  return (
    <Modal heading="Scattering matrix" close={() => show(false)}>
      <section className="network-study">
        <small>
          {imported ? "Imported · " + data.resistance + " Ω" : modal.names ? "Face · mode number" : "L = lower Z · R = upper Z"} · Rows receive, columns
          launch · |S| and phase
        </small>
        <div style={{ overflow: "auto", maxHeight: "38vh" }}>
          <table>
            <thead>
              <tr>
                <th>↓ / →</th>
                {matrix.map((_, j) => (
                  <th key={j}>{label(j)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.map((row, i) => (
                <tr key={i}>
                  <th>{label(i)}</th>
                  {row.map(([a, b], j) => (
                    <td key={j}>
                      <button
                        aria-pressed={i === out && j === input}
                        onClick={() => pick([i, j])}
                        style={{ backgroundColor: "rgba(45,155,204," + Math.min(1, Math.hypot(a, b)) + ")" }}
                      >
                        {numeric(Math.hypot(a, b), 4)}
                        <small>{numeric((Math.atan2(b, a) * 180) / Math.PI, 4)}°</small>
                      </button>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <strong>
          {label(input)} → {label(out)} · {numeric(curve[index] * 100, 5)}% power · {wavelength(index)} ·{" "}
          {numeric(data.frequency[index] / 1e12, 7)} THz
        </strong>
        {curve.length > 1 && (
          <>
            {data.velocity && (
              <Choice
                label="Plot"
                value={quantity}
                choices={{ power: "Power (%)", velocity: "Group velocity (m/s)", dispersion: "β₂ (ps²/m)" }}
                onChange={plot}
              />
            )}
            <svg
              viewBox="0 0 400 94"
              role="img"
              aria-label={quantity + " by sample"}
              style={{ fontSize: 10, fill: "currentColor" }}
            >
              <path d="M70 9V71H392" stroke="currentColor" opacity=".35" fill="none" />
              <text x="64" y={high === low ? 43 : 12} textAnchor="end">
                {numeric(high, 4)}
              </text>
              {high !== low && (
                <text x="64" y="74" textAnchor="end">
                  {numeric(low, 4)}
                </text>
              )}
              <text x="70" y="89">
                {wavelength(0)}
              </text>
              <text x="392" y="89" textAnchor="end">
                {wavelength(curve.length - 1)}
              </text>
              <polyline
                stroke="currentColor"
                fill="none"
                points={samples.map((v, i) => [x(i), y(v)].join(",")).join(" ")}
              />
              <circle cx={x(index)} cy={y(samples[index])} r="4" fill="var(--blue,currentColor)" />
            </svg>
            <input
              aria-label="Network sample"
              type="range"
              min="0"
              max={curve.length - 1}
              value={index}
              onChange={(e) => select(+e.target.value)}
            />
          </>
        )}
        {data.velocity && data.beta2 && (
          <small>
            {label(input)} · vᵍ {numeric(data.velocity[index][input], 5)} m/s · β₂{" "}
            {numeric(data.beta2[index][input] * 1e24, 5)} ps²/m · Fixed material indices
          </small>
        )}
        {launch && !imported && input < modal.left && (
          <button
            onClick={() => {
              show(false);
              launch(input + 1);
            }}
          >
            Set {label(input)} as sole input for next solve
          </button>
        )}
        <div className="network-actions">
          <button disabled={busy} onClick={() => document.getElementById("load-network")?.click()}>
            Import Touchstone
          </button>
          <input
            hidden
            id="load-network"
            type="file"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try {
                if (file.size > 2e6) throw Error("Use a file below 2 MB.");
                reset(readNetwork(file.name, await file.text()));
              } catch (e) {
                fail((e as Error).message);
              }
            }}
          />
          <button onClick={() => download(writeNetwork(data), "network.s" + matrix.length + "p")}>
            Export .s{matrix.length}p
          </button>
          {imported && (
            <button disabled={busy} onClick={() => reset()}>
              Return to simulation
            </button>
          )}
        </div>
        {curve.length >= 4 && (
          <details>
            <summary>Extract circuit & resonance Q</summary>
            <fieldset disabled={busy} style={{ padding: 0, border: 0 }}>
              <NumberBox
                label="Resonances"
                integer
                min={1}
                max={Math.min(8, Math.floor((curve.length - 2) / 2))}
                value={count}
                onChange={(v) => {
                  order(v);
                  model(undefined);
                  loss({});
                }}
              />
              <button
                disabled={busy}
                onClick={async () => {
                  working(true);
                  fail("");
                  model(undefined);
                  try {
                    const response = await fetch("/api/section/fit", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ count, frequency: data.frequency, matrices: data.matrices }),
                    });
                    const result = await response.json();
                    if (!response.ok) throw Error(result.error);
                    model(result);
                  } catch (e) {
                    fail((e as Error).message);
                  } finally {
                    working(false);
                  }
                }}
              >
                Fit shared poles
              </button>
            </fieldset>
            {fit && (
              <>
                <p>Relative fit error {numeric(fit.relativeError, 4)} · Check passivity before reuse.</p>
                {fit.quality.map((q, i) => (
                  <section key={i}>
                    <strong>
                      {numeric(fit.poles[i][0] / 1e12, 7)} THz · Loaded Q {numeric(q, 5)}
                    </strong>
                    <NumberBox
                      label="Independent intrinsic Q"
                      min={0}
                      value={intrinsic[i] ?? 0}
                      onChange={(v) => loss({ ...intrinsic, [i]: v })}
                    />
                    <small>
                      {intrinsic[i] > q
                        ? "External Q " + numeric(1 / (1 / q - 1 / intrinsic[i]), 5)
                        : "Enter an independently measured intrinsic Q above loaded Q to separate coupling loss."}
                    </small>
                  </section>
                ))}
                <button
                  onClick={() =>
                    download(JSON.stringify({ ...fit, referenceOhms: data.resistance ?? 50 }, null, 2), "circuit.json")
                  }
                >
                  Export circuit JSON
                </button>
              </>
            )}
          </details>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    </Modal>
  );
}
