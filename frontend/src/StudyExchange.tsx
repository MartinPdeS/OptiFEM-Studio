import { useState } from "react";
import contract from "../../optifem_studio/archive.json";
import { download } from "./model";
import { passes, sequential, type Sample } from "./studyAlgorithms";
import { type Plan, type StudyAdapter, type Readings } from "./studyPlan";
import { importTable, measured, type Run } from "./studyRuns";

const limit = 64 * 1024 ** 2;
function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
}

export function StudyExchange({
  plan,
  adapter,
  points,
  accept,
}: {
  plan: Plan;
  adapter: StudyAdapter;
  points: Readings[];
  accept: (run: Run, rows: Sample[]) => void;
}) {
  const [message, report] = useState("");
  const [loading, pending] = useState(false);
  const unsupported =
    plan.source.format === "preset" ||
    plan.topology || sequential(plan) ||
    plan.field ||
    plan.verify ||
    (plan.source.format === 2 && plan.source.workbench?.kind === "ports");
  if (unsupported)
    return (
      <p>
        Python export needs a fixed set of 2D or 3D models. Run adaptive searches, presets, port designs,
        field expressions and per-sample verification inside Studio.
      </p>
    );
  const model = (point: Readings) => adapter.model({ ...plan.fixed, ...point });
  return (
    <div className="exchange-steps">
      <strong>1 · Export {points.length} resolved models</strong>
      <p>Each sample includes the exact geometry and material inputs. Treat the download as project data.</p>
      <button
        onClick={() => {
          try {
            let bytes = 0;
            const cases = points.map((point) => {
              const resolved = model(point);
              if (new Blob([JSON.stringify(resolved)]).size > contract.modelBytes)
                throw Error("A resolved model exceeds 128 KiB. Reduce the model size.");
              const row = JSON.stringify({ point, model: resolved });
              bytes += new Blob([row]).size + 1;
              if (bytes > limit - 1024) throw Error("Design exceeds 64 MiB. Reduce the sample count.");
              return row;
            });
            download(
              '{"schema":"studio-design/1","title":' +
                JSON.stringify(plan.title) +
                ',"cases":[' +
                cases.join(",") +
                "]}",
              "design.json",
            );
            report("");
          } catch (e) {
            report((e as Error).message);
          }
        }}
      >
        Download design.json
      </button>
      <strong>2 · Run in the Studio Python environment</strong>
      <pre>python -m optifem_studio.automation design.json run --resume</pre>
      <p>
        Keep the run folder to resume interrupted work. It contains individual .ofem files, CSV, NumPy and
        JSON results.
      </p>
      <strong>3 · Import run/results.json</strong>
      <p>
        Use a trusted output file. Studio checks the inputs and recalculates derived measurements. Imported
        readings are labeled in Runs and excluded from solver reuse.
      </p>
      <input
        type="file"
        aria-label="Import Python results"
        disabled={loading}
        accept=".json"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          pending(true);
          try {
            if (file.size > limit) throw Error("Result exceeds 64 MiB.");
            const table = JSON.parse(await file.text());
            if (
              table?.schema !== "studio-table/1" ||
              !Array.isArray(table.cases) ||
              !Array.isArray(table.rows) ||
              table.cases.length !== points.length ||
              table.rows.length !== points.length ||
              !Number.isFinite(table.seconds) ||
              table.seconds < 0 ||
              !["engine", "studio", "python"].every(
                (k) =>
                  typeof table.runtime?.[k] === "string" &&
                  table.runtime[k].length > 0 &&
                  table.runtime[k].length < 100,
              )
            )
              throw Error("Expected a complete Python results.json for this study.");
            const rows = points.map((point, i) => {
              const row = table.rows[i];
              if (
                canonical(table.cases[i]) !== canonical({ point, model: model(point) }) ||
                canonical(row?.point) !== canonical(point)
              )
                throw Error("Inputs differ at sample " + (i + 1) + ". Open the original study definition.");
              if (
                !row.metrics ||
                Array.isArray(row.metrics) ||
                typeof row.metrics !== "object" ||
                !Object.values(row.metrics).every(Number.isFinite)
              )
                throw Error("Invalid readings at sample " + (i + 1));
              const metrics = measured(row.metrics, plan);
              for (const key of [
                plan.metric,
                ...plan.monitors,
                plan.constraint,
                plan.objective?.key,
                ...(plan.checks?.map((c) => c.key) ?? []),
              ])
                if (key && !Number.isFinite(metrics[key])) throw Error("Sample " + (i + 1) + " lacks " + key);
              if (plan.checks?.length) metrics["Limits passed"] = Number(passes(plan, metrics));
              return { point, metrics };
            });
            const { engine, studio, python } = table.runtime;
            const run = await importTable(plan, rows, { engine, studio, python }, table.seconds);
            accept(run, rows);
          } catch (error) {
            report((error as Error).message);
          } finally {
            pending(false);
          }
        }}
      />
      {message && <p role="alert">{message}</p>}
    </div>
  );
}
