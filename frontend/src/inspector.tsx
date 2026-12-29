import { nativePython } from "./nativePython";
import { RunEvidence } from "./RunEvidence";
import { WorkspaceActions } from "../vendor/scientific-studio/components";
import { InspectorCard } from "./InspectorCard";
import { modeLabel } from "./modeLabel";
import { Application } from "./experiment";
import { auditRun } from "./evaluation";
import { Tutorial } from "./Tutorial";
import { flagships } from "./flagships";
import { Verification, type VerifiedRun } from "./Verification";
import { useMemo, useImperativeHandle, useEffect, useState } from "react";
import { FlaskConical, CircleCheck, TriangleAlert, Trash2 } from "lucide-react";
import { Modal, NumberBox } from "./controls";
import { Equations, type Equation } from "./equations";
import { download, type Project, type Result } from "./model";
import { runtime } from "./archive";
import { type Volume, type VolumeResult, type Scalar } from "./solid";
import type { Finding } from "./checks";
import { derive } from "./derived";
import { publish, pythonExport } from "./publication";
import "./inspector.css";

export type InspectorPage = "Experiments" | "Checks" | "Equations" | "Runs" | "Publish";
type Props = {
  configurations?: (close: () => void) => React.ReactNode;
  reviewing: boolean;
  onRun?: (i: number) => React.ReactNode;
  archive?: () => void;
  verified: (run: VerifiedRun) => void;
  canPublish: boolean;
  figureTitle?: string;
  scale?: import("./publication").FigureScale;
  locate: (item: Finding) => void;
  ref: React.Ref<(page: InspectorPage) => void>;
  model: Project | Volume;
  warnings: Finding[];
  data?: Result | VolumeResult | null;
  solved?: Project | Volume;
  field: number;
  busy: boolean;
  equations: (rows?: Equation[]) => void;
  append: (f: Scalar) => void;
  runs: string[];
  current: number;
  restore: (i: number) => void;
  remove: (i: number) => void;
};

export function ResultCheck({data, warnings, open, plan}: {plan?:Project["workbench"]; data: Result | VolumeResult; warnings: number; open: () => void}) {
  const assessment = useMemo(()=>auditRun(data,warnings,plan),[data,warnings,plan]);
  return (
    <InspectorCard title="Solution quality" expanded={false} tone="quality"
      status={<button className="result-check" data-action="checks" aria-label="Checks"
        data-help="Open verification and refinement for this run."
        onClick={(event) => { event.preventDefault(); open(); }}>{assessment.status}</button>}>
      <p>{assessment.mesh}</p>
      {assessment.checks.map(({label, value, pass}) => (
        <div className="metric" key={label}>
          <span>{pass ? "✓" : "✕"} {label}</span><b>{value}</b>
        </div>
      ))}
      <button className="study-link" onClick={open}>Inspect checks and refinement ↗</button>
    </InspectorCard>
  );
}

export function Inspector({
  configurations, reviewing,
  verified,
  ref,
  locate,
  model,
  warnings,
  data,
  solved,
  field,
  busy,
  canPublish,
  scale,
  figureTitle,
  onRun,
  archive,
  equations,
  append,
  runs,
  current,
  restore,
  remove,
}: Props) {
  const [python, setPython] = useState("");
  const [author, setAuthor] = useState(false);
  const [page, show] = useState<InspectorPage | null>(null),
    [playing, play] = useState(false);
  const [error, fail] = useState(""),
    [layout, setLayout] = useState("field"),
    [font, resize] = useState(20),
    [width, size] = useState(1600),
    [transparent, clear] = useState(false),
    [formula, write] = useState("f1 * 2");
  function open(next: InspectorPage | null) {
    fail("");
    play(false);
    show(next);
  }
  useImperativeHandle(ref, () => open, []);
  useEffect(() => {
    if (!playing || busy || page !== "Runs" || runs.length < 2) return;
    const id = setTimeout(() => restore(current <= 0 ? runs.length - 1 : current - 1), 950);
    return () => clearTimeout(id);
  }, [current, playing, busy, page, runs.length, restore]);
  const mesh = useMemo(() =>
    data && ("volumes" in data ? data.quality.minimum : data.quality.reduce((min, q) => Math.min(min, q), Infinity)),
    [data]);
  const inspected = solved ?? model;
  const benchmark = flagships.get(inspected.name);
  const blocked = warnings.some((item) => item.severity === "Error");
  const groups = new Map<string, Finding[]>();
  for (const warning of warnings) {
    const target = [warning.mode, warning.item, warning.boundary, warning.resolveGap].join("/");
    const group = groups.get(target);
    if (group) group.push(warning);
    else groups.set(target, [warning]);
  }
  const [panels,compose]=useState<{image:string;title:string;legend:string}[]>([]);
  const [columns,layoutColumns]=useState(2);
  const solvedField = data?.fields[field];
  const channel = data && 'channel' in data ? data.channel : undefined;
  const plan=inspected.format===2?inspected.workbench:undefined;
  const assessment=useMemo(()=>data?.fields.length ? auditRun(data,warnings.length,plan) : null,[data,warnings.length,plan]);
  return (
    <>
      <WorkspaceActions
        checks={reviewing ? undefined : {
          open: () => open("Checks"), blocked, count: warnings.length, label: assessment?.status,
          review: assessment?.status === "Review",
          help: assessment ? "Solution quality · "+assessment.status+". Open for measured checks and refinement."
            : blocked ? "Resolve errors before solving." : warnings.length ? "Review model and numerical warnings."
            : "No model checks flagged. Check convergence before relying on a result.",
        }}
        runs={{
          open: () => open("Runs"),
          disabled: !configurations && !runs.length,
          title: configurations ? "Configurations and run history" : runs.length ? "Run history and derived fields" : "Solve the model to view run history.",
        }}
        python={() => setPython(pythonExport(model).script)} publish={() => open("Publish")}
        publishHelp={channel?.positions ? "Download particle paths, detector crossings, fields or figures." : "Build a simulation app or export figures, data, code and reports."}>
        {DEMO_TESTS && benchmark && <button aria-label="Experiments" data-help="Run guided experiments with the original example and compare computed values." onClick={()=>open("Experiments")}>
          <FlaskConical/><span>Experiments</span>
        </button>}
      </WorkspaceActions>
      {python && <Modal heading="Python" close={() => setPython("")}>
        <button onClick={() => download(python, model.name+".py")}>Download .py</button>
        <pre className="python-preview">{python}</pre>
      </Modal>}
      {author && <Application initial={{version:1,model,title:model.name,inputs:[]}} author close={()=>setAuthor(false)}/>}
      {page && (
        <Modal heading={page === "Runs" ? "Run history" : page} close={() => open(null)}>
          <section
            className="inspector-panel"
            aria-label={page}
            onKeyDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <fieldset disabled={busy}>
              {DEMO_TESTS && page==="Experiments" && benchmark && <Tutorial key={inspected.name} name={inspected.name}
                open={entry=>{verified(entry);open(null)}}/>}
              {page === "Equations" && (
                <Equations
                  initial={model.equations}
                  dimension={model.format}
                  regions={["Background", ...model.items.filter((s) => s.op === "layer").map((s) => s.name)]}
                  apply={(rows) => {
                    equations(rows);
                    open(null);
                  }}
                />
              )}
              {page === "Checks" && (
                <>
                  <h4>{data?.fields.length ? "Solution checks" : "Preflight"} · {model.format}D</h4>
                  {warnings.length ? (
                    Array.from(groups, ([target, group]) => (
                      <button
                        key={target}
                        className="issue"
                        disabled={!!group[0].resolveGap && busy}
                        onClick={() => {
                          open(null);
                          locate(group[0]);
                        }}
                      >
                        <TriangleAlert />
                        <span>
                          {group.map((w, i) => (
                            <span key={i}>
                              <strong>
                                {w.severity} · {w.boundary ? "Boundaries" : modeLabel(w.mode)}
                              </strong>
                              {w.message}
                              {w.resolveGap && <strong>{inspected === model || JSON.stringify(inspected) === JSON.stringify(model) ? "Resolve fine features →" : "Review current mesh →"}</strong>}
                            </span>
                          ))}
                        </span>
                      </button>
                    ))
                  ) : (
                    <p>
                      <CircleCheck /> No model checks flagged
                    </p>
                  )}
                  {benchmark && (
                    <details className="example-reference">
                      <summary>Original example · {inspected.name}</summary>
                      <strong>{benchmark.quantity}</strong>
                      <p>{benchmark.settings}</p>
                      <b>{benchmark.values}</b>
                      <p>{benchmark.interpretation}</p>
                    </details>
                  )}
                  {data && (
                    <>
                      <p>
                        {data.points.length.toLocaleString()} nodes · {data.cells.length.toLocaleString()} elements
                      </p>
                      {data.fields.length>0 && <RunEvidence key={current} data={data}/>}
                      {data.fields.length>0 && <button data-help="Download inputs, model checks, mesh quality, observables, available balance checks and refinement history." onClick={async()=>{
                        try {
                          const report={
                            assessment,
                            schema:"optifem-verification/1",
                            exported:new Date().toISOString(),
                            exportRuntime:await runtime(),
                            solveRuntime:data.refinement?.versions??null,
                            inputs:inspected,
                            currentEditorFindings:warnings,
                            mesh:{nodes:data.points.length,elements:data.cells.length,minimumQuality:mesh,...("volumes" in data?{id:data.meshId,statistics:data.quality}:{})},
                            observables:"volumes" in data?data.metrics:data.observables,
                            fields:data.fields.map(f=>({name:f.name,unit:f.unit})),
                            balancesPercent:{current:data.currentImbalance??null,charge:data.chargeImbalance??null,heat:data.heatImbalance??null},
                            numericalEvidence:data.verification??null, performance:data.profile??null,
                            refinement:data.refinement??null,
                            optimization:"volumes" in data?data.optimization??null:null,
                            solver:"volumes" in data?{linear:data.linearSolve,thermalResidual:data.thermalResidual,electricResidual:data.electricResidual,ports:data.ports,modal:data.modal,networkCheck:data.networkCheck}:undefined
                          };
                          download(JSON.stringify(report,null,2),"verification.json");
                        } catch(reason){fail(String(reason))}
                      }}>Export verification</button>}
                      {assessment && <section className="quality-summary" aria-label="Solution quality">
                        <h4>Solution quality · {assessment.status}</h4>
                        <div className="audit-stats">
                          <strong>{assessment.checks.filter(row=>row.pass).length} / {assessment.checks.length} checks passed</strong>
                          <progress aria-label="Passed checks" max={assessment.checks.length} value={assessment.checks.filter(row=>row.pass).length}/>
                          <details><summary>Field coverage</summary>{assessment.fields.map((f,i)=><div key={i}>{f.name} · {f.count} samples · {f.valid?"Finite":"Review"}</div>)}</details>
                        </div>
                        <table><tbody>{assessment.checks.map(check=><tr key={check.label}>
                          <td>{check.label}</td><td>{check.value}</td><td>{check.pass?"Pass":"Review"}</td>
                        </tr>)}</tbody></table>
                        {assessment.guidance.map(text=><p key={text}>{text}</p>)}
                        <p>{assessment.mesh}</p>
                        {assessment.missing.length > 0 && <small>Unreported checks · {assessment.missing.join(", ")}</small>}
                        <small>Mesh change measures sensitivity. It does not bound the error.</small>
                        {inspected.format===2 && inspected.workbench?.kind==="ports" ?
                          <small>Port target and mesh limits are in percentage points. The nominal power defect limit is 0.01%.</small> :
                        <details><summary>Thresholds</summary>Residual ≤ 10⁻⁶ (scalar free-node maximum divided by total absolute reactions, or solver relative residual). Balance error ≤ 1%. Fixed values within 10⁻⁸ K or V. Refinement uses the selected target.</details>}
                      </section>}
                      {data.fields.length > 0 && <Verification key={current} model={inspected} data={data} disabled={busy || blocked}
                        complete={next=>{verified(next);open(null)}}/>}
                      {"ports" in data && data.ports && model.format === 3 && (
                        <p>
                          1 − R − T ·{" "}
                          {(
                            100 *
                            (1 - Math.hypot(...data.ports.S11) ** 2 - Math.hypot(...data.ports.S21) ** 2)
                          ).toPrecision(4)}
                          % · Check losses, higher modes and termination.
                        </p>
                      )}
                      {"thermalResidual" in data && data.thermalResidual !== undefined && (
                        <p>Thermal free-node residual · {data.thermalResidual.toExponential(2)} W</p>
                      )}
                      {"electricResidual" in data && data.electricResidual !== undefined && (
                        <p>Electrical free-node residual · {data.electricResidual.toExponential(2)}</p>
                      )}
                      <p>Minimum quality {mesh?.toPrecision(3)}</p>
                      {"resources" in data && data.resources && (
                        <p>
                          {data.resources.unknowns} unknowns · {data.resources.peakMiB} MiB ·{" "}
                          {data.resources.seconds.toPrecision(3)} s estimated
                        </p>
                      )}
                      {inspected.equations && (
                        <p>{data.points.length * inspected.equations.length} scalar unknowns before constraints</p>
                      )}
                      {"diagnostics" in data && data.diagnostics && <p>System size · {data.diagnostics.unknowns}</p>}
                      {data.peakBytes && <p>Worker lifetime peak {(data.peakBytes / 1048576).toFixed(1)} MiB</p>}
                      {data.metrics.map(([key, val], i) => (
                        <p key={i}>
                          {key} · {val}
                        </p>
                      ))}
                    </>
                  )}
                  <p>Check domain sensitivity separately by moving the outer walls.</p>
                </>
              )}
              {page === "Runs" && (
                <>
                  {configurations?.(() => open(null))}
                  {runs.length > 0 && archive && <button onClick={archive}>Download run archive</button>}
                  {runs.length > 1 && (
                    <>
                      <input
                        aria-label="Run timeline"
                        type="range"
                        min="0"
                        max={runs.length - 1}
                        value={runs.length - 1 - Math.max(0, current)}
                        onChange={(e) => restore(runs.length - 1 - Number(e.target.value))}
                      />
                      <button onClick={() => play(!playing)}>{playing ? "Pause" : "Play runs"}</button>
                    </>
                  )}
                  {runs.map((r, i) => (
                    <div key={i} className="branch">
                      <button
                        disabled={i === current && canPublish}
                        aria-pressed={i === current}
                        onClick={() => {
                          play(false);
                          restore(i);
                          open(null);
                        }}
                      >
                        {r}
                      </button>
                      {onRun?.(i)}
                      <button disabled={i === current || playing} aria-label={"Delete " + r} onClick={() => remove(i)}>
                        <Trash2 />
                      </button>
                    </div>
                  ))}
                  {!runs.length ? null : !solvedField ? (
                    <p>Solve or restore a run to derive a field.</p>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const inputs = new FormData(e.currentTarget);
                        try {
                          append(derive(data!.fields, formula, String(inputs.get("name")), String(inputs.get("unit")), inputs.has("dimensional")));
                          open(null);
                        } catch (err) {
                          fail((err as Error).message);
                        }
                      }}
                    >
                      <h4>Derived field</h4>
                      {data!.fields.map((f, i) => (
                        <button key={i} type="button" onClick={() => write(formula + "f" + (i + 1))}>
                          f{i + 1} · {f.name} ({f.unit})
                        </button>
                      ))}
                      <label>
                        Name
                        <input name="name" required defaultValue="Derived" />
                      </label>
                      <label>
                        Unit
                        <input name="unit" defaultValue={solvedField.unit} />
                      </label>
                      <label>
                        Check dimensions
                        <input type="checkbox" name="dimensional" />
                      </label>
                      <input
                        aria-label="Field expression"
                        required
                        value={formula}
                        onChange={(e) => write(e.target.value)}
                      />
                      <p>
                        + − * / ^ · sqrt, abs, exp, log, sin, cos. Enable dimension checks and clear Unit to infer SI units.{" "}
                        {model.format === 3 ? "Uses nodal values." : "Uses cell samples."}
                      </p>
                      <button type="submit" className="primary">
                        Add field
                      </button>
                    </form>
                  )}
                </>
              )}
              {page === "Publish" && (
                <>
                  <button className="experiment-open" onClick={()=>{open(null);setAuthor(true)}}>Build simulation app ↗</button>
                  {solvedField ? (
                    <>
                      <h4>
                        {solvedField.name} · {solvedField.unit}
                      </h4>
                      <details className="compose-figure">
                        <summary>Figure panels · {panels.length}/6</summary>
                        {panels.map((panel,i)=><div className="spread" key={i}>
                          <img alt={"Panel "+(i+1)} src={panel.image} width={66}/>
                          <div><input aria-label={"Panel "+(i+1)+" title"} value={panel.title} onChange={e=>compose(panels.map((v,j)=>j===i?{...v,title:e.target.value}:v))}/>
                          <input aria-label={"Panel "+(i+1)+" legend"} placeholder="Legend" value={panel.legend} onChange={e=>compose(panels.map((v,j)=>j===i?{...v,legend:e.target.value}:v))}/></div>
                          <button aria-label={"Remove panel "+(i+1)} onClick={()=>compose(panels.filter((_,j)=>j!==i))}><Trash2/></button>
                        </div>)}
                        <button disabled={panels.length>=6} onClick={async()=>{
                          try{
                            const blob=await publish(solved??model,data!,field,"panel",22,1800,scale,layout,false,figureTitle);
                            if(!(blob instanceof Blob))throw Error("Select a solved field.");
                            const image=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(blob)});
                            compose(old=>old.length<6?[...old,{image,title:figureTitle||solvedField.name,legend:""}]:old);
                          }catch(e){fail((e as Error).message)}
                        }}>Capture panel</button>
                        {panels.length>1 && <>
                          <label>Columns<select value={columns} onChange={e=>layoutColumns(+e.target.value)}>{[1,2,3].map(n=><option key={n}>{n}</option>)}</select></label>
                          <button onClick={async()=>{
                            try{
                              const canvas=document.createElement("canvas");
                              const cols=Math.min(columns,panels.length);
                              canvas.width=1800*cols;canvas.height=1320*Math.ceil(panels.length/cols);
                              const ctx=canvas.getContext("2d")!;
                              ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);
                              ctx.fillStyle="#132437";ctx.font="bold 38px system-ui";
                              for(const [i,panel] of panels.entries()){
                                const image=new Image();image.src=panel.image;await image.decode();
                                const x=i%cols*1800,y=Math.floor(i/cols)*1320;
                                const ratio=Math.min(1750/image.width,(panel.legend?1130:1210)/image.height);
                                ctx.fillText(String.fromCharCode(65+i)+"   "+panel.title,x+28,y+54,1730);
                                ctx.drawImage(image,x+900-image.width*ratio/2,y+(panel.legend?646:686)-image.height*ratio/2,image.width*ratio,image.height*ratio);
                                if(panel.legend){ctx.save();ctx.font="32px system-ui";ctx.fillText(panel.legend,x+28,y+1280,1730);ctx.restore()}
                              }
                              const link=document.createElement("a");link.download="OptiFEM-panels.png";link.href=canvas.toDataURL();link.click();
                            }catch(e){fail((e as Error).message)}
                          }}>Export panels PNG</button>
                        </>}
                      </details>
                      {(channel?.positions || channel?.events) && <div className="particle-exports" role="group" aria-label="Particle data">
                        {channel?.positions && <button data-help="Export one row per particle and time sample through its last position." onClick={()=>{
                          const rows=[channel.z?"particle,time_ms,x_um,y_um,z_um,status":"particle,time_ms,x_um,y_um,status"];
                          channel.positions!.forEach((frame,k)=>frame.forEach(([x,y],i)=>{
                            if(k<(channel.release?.[i]??0))return;
                            const time=k*channel.duration/channel.last;
                            const stop=channel.stops?.[i]??channel.exits?.[i];
                            if(stop!=null && k>0 && (k-1)*channel.duration/channel.last>=stop)return;
                            const stopped=stop!=null && time>=stop;
                            rows.push([i+1,stopped?stop:time,x,y,...(channel.z?[channel.z[k][i]]:[]),stopped?channel.exits?.[i]!=null?"exit":"wall":"moving"].join(","));
                          }));
                          if(channel.diameters) rows.forEach((row,i)=>rows[i]=row+","+(i?channel.diameters![Number(row.split(",")[0])-1]:"diameter_um"));
                          download(rows.join("\n"),"particle-paths.csv");
                        }}>Paths CSV ↓</button>}
                        {channel?.events && <button data-help="Export first downstream crossing times, positions and segment velocities." onClick={()=>download([channel.z?"particle,time_ms,x_um,y_um,z_um,vx_mm_s,vy_mm_s,vz_mm_s":"particle,time_ms,x_um,y_um,vx_mm_s,vy_mm_s",...channel.events!.map(row=>row.join(","))].join("\n"),"detector.csv")}>Detector CSV ↓</button>}
                      </div>}
                      {model.format === 2 && (
                        <label>
                          Figure layout
                          <select value={layout} onChange={(event) => setLayout(event.target.value)}>
                            <option value="field">Field only</option>
                            <option value="overlay">Mesh overlay</option>
                            <option value="paired">Mesh and field</option>
                          </select>
                        </label>
                      )}
                      <label data-help="Use a transparent background for SVG and PNG figures.">
                        Transparent background<input type="checkbox" checked={transparent} onChange={event=>clear(event.target.checked)}/>
                      </label>
                      <NumberBox label="Image width" unit="px" min={800} max={4096} integer value={width} onChange={size} />
                      <NumberBox label="Font size" unit="px" min={12} max={36} integer value={font} onChange={resize} />
                      <p>
                        {model.format === 3
                          ? "Image exports embed the current WebGL view as pixels."
                          : "Vector polygons use the selected color scale and raw cell samples."}{" "}
                        Data and code exports use the selected run. Derived fields are listed in the report.
                      </p>
                      {inspected.format===2 && !inspected.flow && !inspected.equations && !inspected.workbench &&
                        !inspected.physics.optical && !inspected.adaptiveMesh && !inspected.adaptiveStrips &&
                        !inspected.qualityPasses && !inspected.layerGrading && inspected.feedback===undefined &&
                        !inspected.transient && <button
                          data-help="Rebuild the steady planar geometry, apply boundary conditions and solve with NumPy and OptiFEM alone."
                          onClick={()=>download(nativePython(inspected), "native-optifem.py")}>Native OptiFEM Python</button>}
                      {["HTML report", "SVG", "PNG", "CSV", "Python", "Print / PDF", "VTK", "LaTeX", "Jupyter notebook"].map((item, i) => (
                        <button
                          key={item}
                          onClick={() => {
                            fail("");
                            if (width < 800 || width > 4096 || font < 12 || font > 36)
                              return fail("Use 800–4096 px and 12–36 px text.");
                            publish(
                              solved ?? model,
                              data!,
                              field,
                              ["html", "svg", "png", "csv", "py", "print", "vtk", "tex", "ipynb"][i],
                              font,
                              width,
                              scale,
                              layout,
                              transparent,
                              figureTitle,
                            ).catch((err) => fail(err.message));
                          }}
                        >
                          {item}{item==="Print / PDF" ? "" : " ↓"}
                        </button>
                      ))}
                    </>
                  ) : (
                    <p>Solve to export figures, data and reports.</p>
                  )}
                </>
              )}
              {error && <p role="alert">{error}</p>}
            </fieldset>
          </section>
        </Modal>
      )}
    </>
  );
}
