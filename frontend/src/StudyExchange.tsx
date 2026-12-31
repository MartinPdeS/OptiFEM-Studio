import { BackgroundStudies } from "./BackgroundStudies";
import { useState } from "react";
import contract from "../../optifem_studio/archive.json";
import { download } from "./model";
import { sequential, type Sample } from "./studyAlgorithms";
import { studyAdapter, type Plan, type StudyAdapter, type Readings } from "./studyPlan";
import { importTable, measured, verifySample, type Run } from "./studyRuns";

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
    (plan.source.format === 2 && plan.source.workbench?.kind === "ports");
  if (unsupported)
    return (
      <>
      <BackgroundStudies />
      <p>
        Python export needs a fixed set of 2D or 3D models. Run adaptive searches, presets, port designs,
        and field expressions inside Studio.
      </p>
      </>
    );
  const count = 1 + (plan.verify?.levels ?? 0);
  const casesFor = (point: Readings) => {
    const model = adapter.model({...plan.fixed, ...point});
    const cases = [{point:count>1 ? {...point,$mesh:1} : point, model}];
    if (count > 1) {
      const finer = studyAdapter(model);
      for (let level=1;level<count;level++) {
        const $mesh = 1.5**level;
        cases.push({point:{...point,$mesh}, model:finer.model({$mesh},true)});
      }
    }
    return cases;
  };
  const serialize = (background = false) => {
    let bytes = 0;
    const cases = points.flatMap(base=>casesFor(base).map(({point,model:resolved})=>{
      if (new Blob([JSON.stringify(resolved)]).size > contract.modelBytes)
        throw Error("A resolved model exceeds 128 KiB. Reduce the model size.");
      const row = JSON.stringify({point,model:resolved});
      bytes += new Blob([row]).size+1;
      if (bytes>limit-1024) throw Error("Design exceeds 64 MiB. Reduce the sample count.");
      return row;
    }));
    const header = JSON.stringify({schema: "studio-design/1", title: plan.title, setup: background ? plan : undefined});
    if (new Blob([header]).size + bytes + 12 > limit) throw Error("Design exceeds 64 MiB. Reduce the sample count.");
    return header.slice(0, -1) + ',"cases":[' + cases.join(",") + ']}';
  };
  const inspect = async (file: File) => {
    report("");
    pending(true);
    try {
      if (file.size > limit) throw Error("Result exceeds 64 MiB.");
      const table = JSON.parse(await file.text());
      if (
        table?.schema !== "studio-table/1" ||
        !Array.isArray(table.cases) ||
        !Array.isArray(table.rows) ||
        table.cases.length !== points.length*count ||
        table.rows.length !== points.length*count ||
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
      const rows: Sample[] = [];
      const signal = new AbortController().signal;
      for (const [i,point] of points.entries()) {
        const [base,...levels] = casesFor(point).map((expected,level)=>{
          const index = i*count+level;
          const row = table.rows[index];
          if (canonical(table.cases[index]) !== canonical(expected) || canonical(row?.point) !== canonical(expected.point))
            throw Error("Inputs differ at sample " + (i + 1) + ". Open the original study definition.");
          if (!row.metrics || Array.isArray(row.metrics) || typeof row.metrics !== "object" ||
              !Object.values(row.metrics).every(Number.isFinite))
            throw Error("Invalid readings at sample " + (i + 1));
          return row.metrics as Readings;
        });
        const metrics = measured(base, plan);
        for (const key of [
          plan.metric,
          ...plan.monitors,
          plan.constraint,
          plan.objective?.key,
          ...(plan.checks?.map((c) => c.key) ?? []),
        ])
          if (key && !Number.isFinite(metrics[key])) throw Error("Sample " + (i + 1) + " lacks " + key);
        await verifySample(adapter,plan,point,metrics,plan.metric || Object.keys(metrics)[0],signal,()=>{},levels);
        rows.push({point,metrics});
      }
      const metadata = Object.fromEntries(Object.entries(table.runtime).filter(
        (item): item is [string, string] => typeof item[1] === "string" && item[1].length <= 128,
      ));
      const run = await importTable(plan, rows, metadata, table.seconds);
      accept(run, rows);
    } catch (error) {
      report((error as Error).message);
    } finally {
      pending(false);
    }
  };
  return (
    <div className="exchange-steps">
      <BackgroundStudies design={() => serialize(true)} inspect={inspect} />
      {message && <p role="alert">{message}</p>}
      <strong>1 · Export {points.length * count} resolved models</strong>
      <p>Each sample includes the exact geometry and material inputs. Treat the download as project data.</p>
      {count>1 && <p>Python runs all {count} meshes per point. Import results here to apply the selected convergence rule in order.</p>}
      {["design.json","study.py","study.ipynb"].map(file=><button key={file} onClick={()=>{
        try {
          const design = serialize();
          if (file==="design.json") {
            download(design,file);
            report("");
            return;
          }
          const code = [
            'import json\nfrom pathlib import Path\nfrom optifem_studio.automation import run_design, write_table',
            '# Resolved geometry in µm. Edit the cases before starting a fresh run.\ndesign = json.loads('+JSON.stringify(design)+')',
            'directory = Path("run")\ntable = run_design(design, directory, resume=True)\nfor row in table["rows"]:\n    print(row["point"], row["metrics"])',
            'for extension in ("json", "csv", "npz"):\n    output = directory / ("results." + extension)\n    if not output.exists():\n        write_table(table, output)\n    print(output.resolve())'
          ];
          download(file==="study.py" ? code.join("\n\n")+"\n" :
            JSON.stringify({nbformat:4,nbformat_minor:4,metadata:{kernelspec:{name:"python3",display_name:"Python 3",language:"python"}},
              cells:code.map(source=>({cell_type:"code",metadata:{},source,execution_count:null,outputs:[]}))}),file);
          report("");
        } catch(e) { report((e as Error).message); }
      }}>Download {file}</button>)}
      <small>The script and notebook include resolved inputs and resume in the run folder. Use a fresh folder after edits. Reimport the table to evaluate Studio formulas and limits.</small>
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
          await inspect(file);
        }}
      />

    </div>
  );
}
