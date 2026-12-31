import { useMemo, useState } from "react";
import { download, numeric } from "./model";
import type { Sample } from "./studyAlgorithms";
import type { Axis } from "./studyPlan";
import { compareMeasurements } from "./validation";

export function MeasurementCheck({ rows, axis, metric }: { rows: Sample[]; axis: Axis; metric: string }) {
  const [csv, change] = useState("");
  const [failure, fail] = useState("");
  const result = useMemo(() => {
    if (!csv) return;
    try {
      return compareMeasurements(rows, axis.key, metric, csv);
    } catch (e) {
      return (e as Error).message;
    }
  }, [csv, rows, axis.key, metric]);
  return (
    <details>
      <summary>Compare with measurements · CSV</summary>
      <p>
        Use {axis.label} ({axis.unit || "1"}) for x and {metric} for measured. Optional sigma is an independent
        standard uncertainty in the same units. All samples are used with linear interpolation.
      </p>
      <input
        type="file"
        aria-label="Measurement CSV"
        accept=".csv,text/csv"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          change("");
          fail("");
          if (file.size > 1000000) return fail("Use a CSV below 1 MB.");
          try {
            change(await file.text());
          } catch {
            fail("Could not read the file.");
          }
        }}
      />
      <textarea
        aria-label="Measurement data"
        rows={4}
        maxLength={1000000}
        placeholder="x,measured,sigma"
        value={csv}
        onChange={(e) => {
          fail("");
          change(e.target.value);
        }}
      />
      {(failure || typeof result === "string") && <p role="alert">{failure || String(result)}</p>}
      {result && typeof result !== "string" && (
        <>
          <div className="analysis-line">
            <b>
              {result.readings.length} points · RMSE {numeric(result.rmse, 5)}
            </b>
            <span>
              Add {numeric(result.offset, 5)} to predictions · fitted RMSE {numeric(result.corrected, 5)}
            </span>
            {result.weighted && <span>Reduced χ² {numeric(result.reduced, 5)}</span>}
            <button
              onClick={() =>
                download(
                  [
                    "x,measured,predicted,residual,corrected_residual" + (result.weighted ? ",sigma" : ""),
                    ...result.readings.map((r) =>
                      [
                        r.x,
                        r.measured,
                        r.predicted,
                        r.residual,
                        r.residual - result.offset,
                        ...(result.weighted ? [r.sigma] : []),
                      ].join(","),
                    ),
                  ].join("\n"),
                  "residuals.csv",
                )
              }
            >
              Export residuals
            </button>
          </div>
          <small>
            Residual = measured − predicted. The offset uses these same data and does not change the simulation.
          </small>
          <div style={{ maxHeight: 180, overflow: "auto" }}>
            <table>
              <thead>
                <tr>
                  {["x", "Measured", "Predicted", "Residual", "After offset"].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.readings.slice(0, 100).map((r, i) => (
                  <tr key={i}>
                    {[r.x, r.measured, r.predicted, r.residual, r.residual - result.offset].map((v, j) => (
                      <td key={j}>{numeric(v, 6)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {result.readings.length > 100 && <small>Showing the first 100 measurements.</small>}
          </div>
        </>
      )}
    </details>
  );
}
