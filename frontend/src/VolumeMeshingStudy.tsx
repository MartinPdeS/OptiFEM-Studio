import { controls } from "./physicsRegistry";
import { Propagation } from "./Propagation";
import { FieldSolver } from "./FieldGraph";
import { StudyOverview } from "./StudyOverview";
import studyLimits from "../../optifem_studio/limits.json";
import { useMemo } from "react";
import { fittedDomain, type Volume, type VolumeResult } from "./solid";
import { sphereVolumes } from "./inspection";
import { AccuracyTarget, Check, Choice, NumberBox, Group } from "./controls";
import { MeshQuality } from "./meshPanel";
import { supportsSensitivity } from "./LiveDesign";
import { Experiment } from "./experiment";
import { boundary, contactLayer, contactNames, contacts, faces, largeScalarMesh, namedPlanes } from "./project3";
import { Sizing, Study3, ResourcePanel } from "./panels3";
import { Plus, Trash2 } from "lucide-react";
import { numeric } from "./model";
import type { useVolumeWorkspace } from "./volume";

type Props = ReturnType<typeof useVolumeWorkspace>["VolumeMeshingStudy"];

function SphereVolumes({ model, mesh }: { model: Volume; mesh: VolumeResult }) {
  const rows = useMemo(() => sphereVolumes(model, mesh), [model, mesh]);
  if (!rows.length) return null;
  const measured = rows.some(row => row.comparison);
  return <section className="mesh-block sphere-volumes" aria-label="Sphere volumes">
    <h3>Sphere volumes <span>µm³</span></h3>
    <table data-help="The mesh column sums all physical tetrahedra in each region. The signed difference is relative to the exact sphere volume, 4πr³/3.">
      {measured && <thead><tr><th>Region</th><th>Mesh</th><th>Exact</th><th>Δ (%)</th></tr></thead>}
      <tbody>{rows.map(({ label, name, reason, comparison }) =>
        <tr key={label}>
          <th scope="row">{label} · {name}</th>
          {comparison ? <>
            <td>{numeric(comparison.measured, 5)}</td>
            <td>{numeric(comparison.exact, 5)}</td>
            <td>{comparison.percent > 0 && "+"}{numeric(comparison.percent, 3)}</td>
          </> : <td colSpan={3}>{reason}</td>}
        </tr>)}</tbody>
    </table>
    {measured && <small className="mesh-note">Negative Δ means the mesh underestimates volume. Refine the region and compare again.</small>}
    {rows.some(row => row.reason) && <small className="mesh-note">Only isolated spheres entirely inside the domain can be compared.</small>}
  </section>;
}

function MeshContacts({ draft, mesh }: Props) {
  if (draft.equations) return null;
  const keys = contacts(draft).filter(key => typeof boundary(draft, key) !== "string");
  if (!keys.length) return null;
  return <section className="mesh-block mesh-contacts" aria-label="Boundary assignments">
    <h3>Boundary assignments</h3>
    {keys.map(key => {
      const target = boundary(draft, key);
      if (typeof target === "string") return null;
      const layer = "body" in target && contactLayer(draft, target);
      const invalid = "body" in target
        ? !layer || ("plane" in target && !Object.hasOwn(namedPlanes(layer), target.plane))
        : mesh && target.meshId !== mesh.meshId;
      const label = "body" in target
        ? target.body + ("plane" in target ? " · " + faces[target.plane as keyof typeof faces] : "")
        : "Mesh only";
      const count = "body" in target ? mesh?.selections?.[key]?.length : mesh && target.faces.length;
      return <div key={key} className="contact-summary"
          data-help={"body" in target
            ? "The triangle count follows the current mesh."
            : "This patch uses triangle IDs. Choose a named surface to keep the assignment across meshes."}>
        <span>{contactNames[key]}<small>{label}</small></span>
        {invalid ? <b className="warn">Reselect</b> : count
          ? <b>{count.toLocaleString("en-US")} {count === 1 ? "triangle" : "triangles"}</b>
          : <b>Unverified</b>}
      </div>;
    })}
  </section>;
}

export function VolumeMeshingStudy({ state }: { state: Props }) {
  const {
    mode, adaptiveMetric, p, resizeMesh, checkingSize, solving, mesh, error, sizingNotice, budgetHelp,
    quality, selected, select, qualityMode, draft, scattering, edit, wave, renderedPosition, position,
    figure, meshBoundContacts, calculate, stage, study, setStudy, blocked, replace,
    check, go
  } = state;
  const {lab,openLab}=state.book;
  const domain = fittedDomain(p);
  const monitored = draft.analysis?.options.mode ?? 1;
  const modeCount = Math.max(monitored, draft.analysis?.options.modeCount ?? controls.modeCount[2]);
  const nonlinear = !p.analysis && p.physics==="solid" && p.solid && !p.solid.freestanding &&
    p.solid.modalDensity===undefined && !p.topology && !p.complianceLoad;
  return <>
    {mode === "Mesh" && (
      <>
        <Sizing
          limit={mesh?.tetrahedronLimit} limitReason={mesh?.limitReason}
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
        {!domain && nonlinear && <Group name="Solid elements">
          <Choice label="Displacement basis" value={String(p.solid!.order ?? 1)}
            choices={{1:"P1 · Linear",2:"P2 · Quadratic"}}
            help="P2 adds a displacement node on each edge. Mesh counts still refer to the original tetrahedra."
            onChange={v=>edit(d=>{d.solid!.order=v==="2"?2:1;})}/>
          <Check label="Smooth solid mesh" value={!!p.solid!.smooth}
            help="Optimize the fitted base mesh before element refinement. Changing this setting clears previous subdivisions."
            onChange={v=>edit(d=>{d.solid!.smooth=v;delete d.bisections;})}/>
          {draft.adaptiveTarget && <small>Adaptive refinement alternates local traction jumps with global checks.</small>}
        </Group>}
        <MeshContacts {...state} />
        {mesh && <SphereVolumes model={draft} mesh={mesh} />}
        {adaptiveMetric && draft.adaptiveTarget && <Group name="Refinement target" help="Compare up to four meshes. Transient and custom equation studies refine globally. The target measures successive changes.">
          <small>{draft.physics==="wave"?(draft.guidedMode ? "Reflected and transmitted power" : draft.twoPort ? "Full complex TEM matrix" : "Complex S11 and S21 · incident amplitude"):scattering?"Cross sections and energy balance":adaptiveMetric}</small>
          <AccuracyTarget value={draft.adaptiveTarget} onChange={target=>edit(d=>{d.adaptiveTarget=target;})}/>
          {!!draft.bisections?.length && <button onClick={()=>edit(d=>{d.bisections?.pop();})}>Coarsen one level</button>}
        </Group>}
        {scattering && <ResourcePanel p={p} mesh={mesh} edit={edit} />}
        {mesh?.limitReason && (!scattering || mesh.limitReason !== "available RAM") &&
          <div className="metric" data-help="The mesh limit uses available memory at preview time. Solver and server limits can cap it even when you increase the RAM share.">
            {mesh.limitReason === "available RAM" ? "RAM budget" : "Limited by"}
            <b>{mesh.limitReason === "available RAM" ? mesh.budgetMiB?.toLocaleString("en-US") + " MiB" : mesh.limitReason}</b>
          </div>}
        {mesh && (!scattering || mesh.planningMiB || mesh.solverPlan === "Matrix-free GMRES") && <Group name="Mesh cost">
        {(mesh?.solverPlan === "Matrix-free GMRES" || (nonlinear && mesh.solverPlan)) && <div className="metric">Solver<b>{mesh.solverPlan}</b></div>}
        {mesh?.planningMiB && <div className="metric" data-help="Planning estimate including browser data and solver arrays. Actual memory depends on sparse fill, solver and the number of saved runs.">Estimated working memory<b>{mesh.planningMiB} MiB</b></div>}
        {mesh && !scattering && <div className="metric" data-help="Work per assembly pass relative to the Medium base grid, using actual fitted tetrahedra including absorbing layers. Solver time depends on conditioning and factorization.">
          Assembly vs. medium<b>{numeric(mesh.quality.total/(domain?.levels[1].cells ?? 6*(wave ? 5*5*(20+p.pml) : largeScalarMesh(p) ? 24*18*16 : 16*12*10)),3)}×</b>
        </div>}
        </Group>}
        {mesh && <MeshQuality model={draft} result={mesh} busy={checkingSize || solving || renderedPosition !== position}
          highlighted={figure?.flaggedCells.length}
          unavailable={domain ? "Choose a supplied surface resolution." : wave || scattering ? "Use region sizing for wave and scattering meshes."
            : quality !== "wire" ? "Choose Elements to see and refine poor cells."
            : !figure?.flaggedCells.length ? "Choose Full mesh to see poor cells outside this view."
            : meshBoundContacts ? "Replace triangle contacts with named boundaries before refining."
            : (draft.bisections?.length ?? 0) >= studyLimits.refinementMax - 1 ? "Refinement limit reached. Change the base mesh density to start again."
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
          <button className="study-link" disabled={solving || blocked} data-help={domain ? "Compare the three supplied meshes at the current settings." : "Compare 60%, 80% and 100% of the current intervals. Local spacing scales with each grid."}
            onClick={()=>calculate(true,{batch:true, convergence:true})}>Compare three grids</button>
          <button className="study-link" onClick={()=>openLab("mesh")} data-help="Choose an observable and stop when successive changes meet your tolerance.">Refine to target ↗</button>
        </Group>
        {!mesh && error && !stage && <button onClick={() => calculate(false)}>Retry mesh</button>}
      </>
    )}
    {(mode === "Series" || (mode === "Study" && draft.analysis?.kind!=="modes")) && (
      <Study3 series={mode === "Series"} openDesign={()=>openLab("design")} edit={edit} p={draft}
        study={mode === "Series" ? study : {...study, kind:"single", second:undefined}} setStudy={setStudy} />
    )}
    {mode === "Study" && (
      <>
        {draft.analysis?.kind==="modes" && <Group name="Vibration modes">
          <NumberBox label="Eigenmodes" integer min={1} max={controls.modeCount[4]} value={modeCount}
            help="Compute the lowest frequencies together. Choose a shape in Results without solving again."
            onChange={value=>edit(d=>{
              d.analysis!.options.modeCount=value;
              if(monitored>value)d.analysis!.options.mode=value;
            })}/>
          {modeCount>1 && <Choice label="Monitor mode" value={String(monitored)}
            help="The initial shape and natural frequency used for studies and mesh checks."
            choices={Object.fromEntries(Array.from({length:modeCount},(_,i)=>[String(i+1),"Mode "+(i+1)]))}
            onChange={value=>edit(d=>{d.analysis!.options.mode=Number(value);d.analysis!.options.modeCount=modeCount})}/>}
        </Group>}
        {!!draft.equations?.length && !draft.equations.some(row=>row.expression) && <Group name="Field coupling">
          <FieldSolver rows={draft.equations} update={rows=>edit(d=>{d.equations=rows})}/>
        </Group>}
        <StudyOverview stage={stage} model={draft} preview={mesh} findings={state.findings} busy={solving || checkingSize}
          metric={!domain && !draft.analysis && !draft.topology && !draft.complianceLoad ? adaptiveMetric : undefined}
          target={draft.adaptiveTarget}
          change={target=>edit(d=>{
            if(target) d.adaptiveTarget=target;
            else delete d.adaptiveTarget;
          })}
          failure={error}/>
        {(wave || scattering) && !p.equations && <Propagation/>}
        {nonlinear && <Group name="Finite-strain solver">
          <Choice label="Tangent solver" value={p.solid!.tangentSolver ?? "direct"}
            choices={{direct:"Sparse LU",gmres:"Schwarz GMRES"}}
            onChange={v=>edit(d=>{d.solid!.tangentSolver=v==="gmres"?"gmres":"direct";})}/>
          <Check label="Monitor stability" value={!!p.solid!.stability}
            help="Compute the lowest tangent stiffness eigenvalue after each converged step. This adds a sparse factorization per step."
            onChange={v=>edit(d=>{d.solid!.stability=v;})}/>
          <small>GMRES and stability monitoring require SciPy. A nonpositive stiffness flags a possible instability.</small>
        </Group>}
        {p.physics!=="solid" && p.physics!=="fluid" && !p.equations && !(wave && p.guidedMode) && <Group name="Solver settings">
          {((wave || scattering) ? (p.linearSolver ?? "auto") : p.compute) !== "auto" &&
            <button type="button" className="solver-auto" disabled={solving} onClick={()=>edit(d=>{
              if(wave || scattering) d.linearSolver="auto";
              else d.compute="auto";
            })} data-help="Use the engine’s automatic solver selection. Manual choices remain available below.">
              Use automatic solver
            </button>}
          {!wave && !scattering && (
            <>
              <Choice
                label="Compute"
                help="Schwarz CG splits the assembled system into overlapping regions with a global correction. Auto keeps double precision. Metal uses mixed precision on Apple hardware. CUDA requires an NVIDIA GPU."
                value={p.compute!}
                choices={{
                  cpu: "CPU · CG",
                  ...(!p.transient && p.feedback === undefined ? {schwarz: "CPU · Two-level Schwarz CG"} : {}),
                  direct: "CPU · LU",
                  auto: "Automatic · CG",
                  metal: "Metal GPU",
                  cuda: "CUDA GPU",
                }}
                onChange={(v) => edit((d) => (d.compute = v as Volume["compute"]))}
              />
              <details className="advanced-settings">
                <summary>Advanced settings <small><span>CPU workers</span> · {p.workers}</small></summary>
                <NumberBox
                  label="Worker count"
                  help="Choose how many CPU workers can share assembly. A single source may use fewer workers."
                  value={p.workers!}
                  min={1}
                  max={64}
                  integer
                  onChange={(v) => edit((d) => (d.workers = v))}
                />
              </details>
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
      </>
    )}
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
                  go(config.study.kind === "single" ? "Study" : "Series");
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
