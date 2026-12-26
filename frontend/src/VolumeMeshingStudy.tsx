import type { Volume } from "./solid";
import { AccuracyTarget, Choice, NumberBox, Group } from "./controls";
import { MeshQuality } from "./meshPanel";
import { useState } from "react";
import { supportsSensitivity } from "./LiveDesign";
import { ExperimentControls } from "./bench";
import { ResultCheck } from "./inspector";
import { Experiment } from "./experiment";
import { largeScalarMesh } from "./project3";
import { Sizing, Study3, ResourcePanel, variants, parameters } from "./panels3";
import { Plus, Trash2 } from "lucide-react";
import { numeric } from "./model";
import type { useVolumeWorkspace } from "./volume";

type Props = ReturnType<typeof useVolumeWorkspace>["VolumeMeshingStudy"];

export function VolumeMeshingStudy({ state }: { state: Props }) {
  const {
    mode, adaptiveMetric, p, resizeMesh, checkingSize, solving, mesh, error, sizingNotice, budgetHelp,
    quality, selected, select, qualityMode, draft, scattering, edit, wave, renderedPosition, position,
    figure, meshBoundContacts, calculate, stage, study, setStudy, blocked, replace, fail,
    check, go, runParameter, run, inspector, displayedFindings, stale
  } = state;
  const [lab,openLab]=useState<"mesh"|"design">();
  return <>
    {mode === "Mesh" && (
      <>
        <Sizing
          adaptiveMetric={adaptiveMetric}
          p={p}
          edit={resizeMesh}
          checking={checkingSize || solving || (!mesh && !error)}
          notice={sizingNotice && { ...sizingNotice, message: <>{sizingNotice.message}{budgetHelp(sizingNotice.limit ?? "")}</> }}
          selected={quality === "wire" ? selected : -1}
          select={(i) => {
            select(i);
            qualityMode("wire");
          }}
          targets={mesh?.localTargets}
        />
        {adaptiveMetric && draft.adaptiveTarget && <Group help="Solve on up to four meshes, alternating local refinement and global checks. The target measures successive changes, not an absolute error bound.">
          <small>{draft.physics==="wave"?(draft.guidedMode ? "Reflected and transmitted power" : draft.twoPort ? "Full complex TEM matrix" : "Complex S11 and S21 · incident amplitude"):scattering?"Cross sections and energy balance":adaptiveMetric}</small>
          <AccuracyTarget value={draft.adaptiveTarget} onChange={target=>edit(d=>{d.adaptiveTarget=target;})}/>
          {!!draft.bisections?.length && <button onClick={()=>edit(d=>{d.bisections?.pop();})}>Coarsen one level</button>}
        </Group>}
        {scattering && <ResourcePanel p={p} mesh={mesh} edit={edit} />}
        {mesh?.solverPlan === "Matrix-free GMRES" && <div className="metric">Solver<b>{mesh.solverPlan}</b></div>}
        {mesh?.planningMiB && <div className="metric" data-help="Planning estimate including browser data and solver arrays. Actual memory depends on sparse fill, solver and the number of saved runs.">Estimated working memory<b>{mesh.planningMiB} MiB</b></div>}
        {mesh && !scattering && <div className="metric" data-help="Work per assembly pass relative to the Medium base grid, using actual fitted tetrahedra including absorbing layers. Solver time depends on conditioning and factorization.">
          Assembly vs. medium<b>{numeric(mesh.quality.total/(6*(wave ? 5*5*(20+p.pml) : largeScalarMesh(p) ? 24*18*16 : 16*12*10)),3)}×</b>
        </div>}
        {mesh && <MeshQuality model={draft} result={mesh} busy={checkingSize || solving || renderedPosition !== position}
          highlighted={figure?.flaggedCells.length}
          unavailable={wave || scattering ? "Use region sizing for wave and scattering meshes."
            : quality !== "wire" ? "Choose Elements to see and refine poor cells."
            : !figure?.flaggedCells.length ? "Choose Full mesh to see poor cells outside this view."
            : meshBoundContacts ? "Replace triangle contacts with named boundaries before refining."
            : (draft.bisections?.length ?? 0) >= 8 ? "Eight passes reached. Change the base mesh density to start again."
            : undefined}
          refine={() => {
            if (!figure?.flaggedCells.length) return;
            const cells = figure.flaggedCells.slice();
            if (cells.length > 1500) cells.sort((a, b) => mesh.ratios[a] - mesh.ratios[b]);
            const model = structuredClone(draft);
            (model.bisections ??= []).push({mesh: mesh.meshId, cells: cells.slice(0, 1500)});
            void calculate(false, {sizing: {model}});
          }} />}
        <Group name="Mesh convergence">
          <button className="study-link" disabled={solving || blocked} data-help="Compare 60%, 80% and 100% of the current intervals. Local spacing scales with each grid."
            onClick={()=>calculate(true,{batch:true, convergence:true})}>Compare three grids</button>
          <button className="study-link" onClick={()=>openLab("mesh")} data-help="Choose an observable and stop when successive changes meet your tolerance.">Refine to target ↗</button>
        </Group>
        {!mesh && error && !stage && <button onClick={() => calculate(false)}>Retry mesh</button>}
      </>
    )}
    {mode === "Study" && (
      <>
        <Study3 openDesign={()=>openLab("design")} edit={edit} p={draft} study={study} setStudy={setStudy} />
        {["optimization","sensitivity"].includes(study.kind) &&
          <button className="study-link" onClick={()=>openLab("design")} data-help="Search a design space, compare a grid or sample manufacturing variations.">Design experiments ↗</button>}
        {!p.equations && !(wave && p.guidedMode) && <Group name="Solver settings">
          {!wave && !scattering && (
            <>
              <Choice
                label="Compute"
                help="CPU workers share assembly. Auto keeps double precision. Metal uses mixed precision on Apple hardware. CUDA requires an NVIDIA GPU."
                value={p.compute!}
                choices={{
                  cpu: "CPU · CG",
                  direct: "CPU · LU",
                  auto: "Auto · CG",
                  metal: "Metal GPU",
                  cuda: "CUDA GPU",
                }}
                onChange={(v) => edit((d) => (d.compute = v as Volume["compute"]))}
              />
              <NumberBox
                label="CPU workers"
                help="Choose how many CPU workers can share assembly. A single source may use fewer workers."
                value={p.workers!}
                min={1}
                max={64}
                integer
                onChange={(v) => edit((d) => (d.workers = v))}
              />
            </>
          )}
          {(wave || scattering) && (
            <Choice
              label="Linear solver"
              value={p.linearSolver ?? "auto"}
              choices={{ auto: "Automatic", direct: "Sparse LU", iterative: "GMRES", fgmres: "Flexible GMRES", matrix_free: "Matrix-free GMRES", ...(!scattering || (p.order ?? 1) === 1 ? { auxiliary: "Auxiliary GMRES · SciPy" } : {}) }}
              onChange={(v) => edit((d) => (d.linearSolver = v as Volume["linearSolver"]))}
            />
          )}
        </Group>}
        {mesh?.resources && <Group name="Estimated resources">
          <div className="metric">Unknowns<b>{mesh.resources.unknowns.toLocaleString("en-US")}</b></div>
          <div className="metric">Peak memory<b>{mesh.resources.peakMiB} MiB</b></div>
          <div className="metric">Solve time<b>{numeric(mesh.resources.seconds,3)} s</b></div>
        </Group>}
      </>
    )}
    {mode==="Results" && run && <>
      <ResultCheck data={run.data} warnings={displayedFindings.length} open={()=>inspector.current?.("Checks")}/>
        {!stale && <ExperimentControls
          busy={solving}
          run={runParameter}
          variables={[
            ...Object.entries(parameters(draft)).map(([key, [value, unit]]) => ({
              key: key.startsWith("size")
                ? draft.items[+key.slice(4)].name + " · size X (" + (+key.slice(4) + 1) + ")"
                : key,
              value,
              unit,
              set: (v: number) => {
                try {
                  replace(variants(draft, { kind: "sweep", key, start: v, end: v, count: 2 })[0]);
                } catch (e) {
                  fail((e as Error).message);
                }
              },
            })),
          ]}
        />}
    </>}
    {lab && <Experiment base={draft} refinement={lab==="mesh"} close={()=>openLab(undefined)}
      onSensitivity={supportsSensitivity(draft) ? ()=>{openLab(undefined); go("Geometry"); check(true);} : undefined}
      apply={m=>{if(m.format===3) replace(m,selected)}}/>}
  </>;
}

export function Configurations({state,close}:{state:Props; close:()=>void}) {
  const {configName, titleConfig, configs, saveConfigs, draft, study, replace, setStudy, setPicking, hide, go} = state;
  return (
        <Group name="Configurations" help="Keep and restore study inputs for this tab.">
          <div className="row">
            <input
              aria-label="Configuration name"
              placeholder="Name"
              value={configName}
              maxLength={45}
              onChange={(e) => titleConfig(e.target.value)}
            />
            <button
              title="Keep study inputs"
              disabled={configs.length >= 12 || !configName.trim()}
              onClick={() => {
                saveConfigs([...configs, { name: configName.trim(), project: draft, study }]);
                titleConfig("");
              }}
            >
              <Plus />
            </button>
          </div>
          {configs.map((config, i) => (
            <div className="config3" key={i}>
              <button
                title="Restore study inputs"
                onClick={() => {
                  replace(config.project, -1);
                  setStudy(config.study);
                  setPicking(null);
                  hide([]);
                  go("Study");
                  close();
                }}
              >
                {config.name}
                <small>{config.study.kind}</small>
              </button>
              <button title="Remove configuration" onClick={() => saveConfigs(configs.filter((_, k) => k !== i))}>
                <Trash2 />
              </button>
            </div>
          ))}
        </Group>
  );
}
