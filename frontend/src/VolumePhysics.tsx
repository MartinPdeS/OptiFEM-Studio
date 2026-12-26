import { Materials3 } from "./materials/volume";
import { ModelEquations, PhysicsSections } from "./guide";
import { contacts } from "./project3";
import { Boundaries } from "./panels3";
import { ResistivitySlope, Check, NumberBox, Choice, Group } from "./controls";
import { Volume, selectPhysics } from "./solid";
import type { useVolumeWorkspace } from "./volume";

type Props = ReturnType<typeof useVolumeWorkspace>["VolumePhysics"];

export function VolumePhysics({ state }: { state: Props }) {
  const {
    mode, selected, p, edit, choose, wave, scattering, boundaries, setEditingFaces, inspector, count, mesh,
    activeContact, chooseContact, setPicking, scope, faceMode, mark, draft, powerNotice
  } = state;
  return <>
    {mode === "Materials" && <Materials3 key={selected} p={p} edit={edit} selected={selected} select={choose} />}
    {mode === "Physics" && !p.equations && !wave && !scattering && (
      <PhysicsSections boundaries={boundaries} select={setEditingFaces} />
    )}
    {mode === "Physics" && (
      <ModelEquations
        model={p}
        editor={
          boundaries
            ? undefined
            : {
                dimension: 3,
                custom: () => inspector.current?.("Equations"),
                select: (kind) =>
                  edit((d) => {
                    selectPhysics(d, kind);
                    if (kind === "scattering" && !d.waveSteps && count > 512)
                      d.waveSteps = d.order === 2 ? 4 : 6.5;
                    if (kind === "wave" && count > 1500) d.grid = [6, 6, 20];
                  }),
              }
        }
      />
    )}
    {mode==="Physics" && !boundaries && !p.equations && p.deposition && ["heat","joule"].includes(p.physics) &&
      <NumberBox label="Imported heating" unit="W" min={0} max={1e9} value={p.deposition.watts}
        help="Total absorbed power from the imported spatial map. Added to material heating. Set to zero to disable."
        onChange={watts=>edit(d=>{d.deposition!.watts=watts})}/>}
    {boundaries && (
      <Boundaries
        p={p}
        edit={edit}
        r={mesh}
        contact={activeContact}
        pick={(key) => {
          chooseContact(key);
          setPicking(null);
        }}
        scope={scope}
        method={faceMode}
        setPicking={setPicking}
        mark={mark}
      />
    )}
    {mode === "Physics" && !boundaries && !p.equations && (
      <>
        {(scattering || wave) && (
          <Group name="Excitation">
            <NumberBox
              label="Vacuum wavelength"
              help="Wavelength in free space. A wider guide or shorter wavelength can allow additional wave patterns."
              unit="µm"
              min={0.001}
              value={p.wavelength}
              onChange={(v) => edit((d) => (d.wavelength = v))}
            />
            {scattering ? (
              <>
                {p.items.filter(item=>item.op==="layer").length>1 && <Check label="Forces by particle" value={!!p.particleForces} help="Maxwell stress per unit irradiance. Use isolated bodies with a full host layer and check mesh convergence." onChange={v=>edit(d=>{d.particleForces=v})}/>}
                <Choice label="Optical coupling"
                  help="Heating transfers absorbed power once. Feedback repeats Maxwell and heat solves until the refractive index settles."
                  value={p.irradiance === undefined ? "off" : !p.opticalFeedback ? "heat" : p.opticalFeedback.expansion === undefined ? "index" : "strain"}
                  choices={{off:"Optics only",heat:"Optical heating",index:"Index feedback",strain:"Expansion feedback"}}
                  onChange={v => edit(d => {
                    if (v === "off") delete d.irradiance;
                    else d.irradiance ??= 1e9;
                    const slope = d.opticalFeedback?.slope ?? 100;
                    if (v === "strain") d.opticalFeedback = {slope,expansion:12,strain:-0.5,young:70,poisson:0.2};
                    else if (v === "index") d.opticalFeedback = {slope};
                    else delete d.opticalFeedback;
                  })}/>
                {p.opticalFeedback && <>
                  <NumberBox label="dn/dT" unit="10⁻⁶/K" help="Index slope of every inclusion relative to the wall temperature. The background index stays fixed." min={-1e5} max={1e5} value={p.opticalFeedback.slope} onChange={v => edit(d => d.opticalFeedback!.slope = v)}/>
                  {p.opticalFeedback.expansion !== undefined && <>
                    <Check label="Move optical mesh" value={!!p.opticalFeedback.moving} help="Update the optical field on displaced interior vertices. Absorber boundaries stay fixed." onChange={v=>edit(d=>{d.opticalFeedback!.moving=v})}/>
                    <NumberBox label="Expansion" unit="10⁻⁶/K" help="The physical domain is a solid clamped at −Z." min={-1e4} max={1e4} value={p.opticalFeedback.expansion} onChange={v => edit(d => d.opticalFeedback!.expansion = v)}/>
                    <NumberBox label="Index / strain" help="Change of inclusion index per unit volumetric strain." min={-100} max={100} value={p.opticalFeedback.strain!} onChange={v => edit(d => d.opticalFeedback!.strain = v)}/>
                    <NumberBox label="Young modulus" unit="GPa" min={1e-6} max={1e5} value={p.opticalFeedback.young!} onChange={v => edit(d => d.opticalFeedback!.young = v)}/>
                    <NumberBox label="Poisson ratio" min={-0.99} max={0.499} value={p.opticalFeedback.poisson!} onChange={v => edit(d => d.opticalFeedback!.poisson = v)}/>
                  </>}
                </>}
                {p.irradiance !== undefined && (
                  <>
                    <NumberBox
                      label="Irradiance"
                      help="Set thermal conductivity k in Materials. Optical fields stay normalized to 1 V/m."
                      unit="W/m²"
                      min={0}
                      max={1e16}
                      value={p.irradiance}
                      onChange={(v) => edit((d) => (d.irradiance = v))}
                    />
                    <NumberBox
                      label="All outer walls"
                      unit="K"
                      min={0}
                      value={p.temperature}
                      onChange={(v) => edit((d) => (d.temperature = v))}
                    />
                  </>
                )}
                {["Azimuth", "Elevation", "Polarization"].map((label, i) => (
                  <NumberBox
                    key={label}
                    label={label}
                    help={["Direction from +X toward +Y.", "Angle toward +Z.", "Rotation of the electric field about the wave vector."][i]}
                    unit="°"
                    min={-360}
                    max={360}
                    value={p.angles?.[i] ?? 0}
                    onChange={(v) =>
                      edit((d) => {
                        d.angles ??= [0, 0, 0];
                        d.angles[i] = v;
                      })
                    }
                  />
                ))}
                <NumberBox
                  label="Ellipticity"
                  help="0° is linear polarization. ±45° is circular."
                  unit="°"
                  min={-45}
                  max={45}
                  value={p.ellipticity ?? 0}
                  onChange={(v) => edit((d) => (d.ellipticity = v))}
                />
                <p>Incident field · 1 V/m</p>
                <Choice
                  label="PML per side"
                  value={String(p.shell ?? 2)}
                  choices={{ 2: "2 layers", 3: "3 layers", 4: "4 layers", 5: "5 layers", 6: "6 layers" }}
                  onChange={(v) => edit((d) => (d.shell = Number(v)))}
                />
                <Choice
                  label="Nédélec"
                  help="Local second order adds detail on scatterer edges and faces. The mesh allowance depends on available memory."
                  value={p.hp && draft.adaptiveTarget ? "hp" : String(p.order ?? 1)}
                  choices={{ 1: "First order", 2: "Local second order", ...(draft.adaptiveTarget ? {hp:"Adaptive h/p"} : {}) }}
                  onChange={(v) =>
                    edit((d) => {
                      d.hp = v === "hp";
                      d.order = d.hp ? 1 : Number(v);
                      if ((d.hp || d.order === 2) && d.linearSolver === "auxiliary") d.linearSolver = "auto";
                      if (d.waveSteps) d.waveSteps = d.order === 2 ? 4 : 6.5;
                    })
                  }
                />
              </>
            ) : (
              <>
                <Choice label="Ports" value={p.guidedMode ? "guided" : p.twoPort ? "both" : "tem"}
                  help="TEM uses electric and magnetic sidewalls. Guided modes use conducting sidewalls. Each end can contain lossless dielectrics with a constant cross-section along the port."
                  choices={{tem:"TEM", both:"TEM · two-port matrix", guided:"TE/TM · conducting walls"}}
                  onChange={choice => edit(d => {
                    d.twoPort = choice === "both";
                    if (choice !== "tem") d.pml = 0;
                    if (choice === "guided") d.guidedMode = 1;
                    else { delete d.guidedMode; delete d.portSweep; delete d.modeMix; }
                  })} />
                {p.guidedMode ? (
                  <>
                    <NumberBox label="Input mode" integer min={1} max={1200} value={p.guidedMode}
                      help="One watt total. Modes are sorted by decreasing propagation constant at the lower Z end. Use straight, uniform leads."
                      onChange={v => edit(d => { d.guidedMode = v; })} />
                    <Check label="Track modes across wavelengths" value={!!p.portSweep} onChange={v=>edit(d=>{d.portSweep=v?{stop:p.wavelength*1.02,count:7}:undefined})}/>
                    {p.portSweep&&<>
                      <NumberBox label="Stop wavelength" unit="µm" min={p.wavelength} value={p.portSweep.stop} onChange={v=>edit(d=>{d.portSweep!.stop=v})}/>
                      <NumberBox label="Samples" integer min={3} max={101} value={p.portSweep.count} help="Starts at the excitation wavelength. Material indices stay fixed. Each sample solves every propagating channel." onChange={v=>edit(d=>{d.portSweep!.count=v})}/>
                    </>}
                    <Check label="Mix a second mode" value={!!p.modeMix}
                      onChange={enabled => edit(d => { d.modeMix = enabled ? {mode:d.guidedMode === 1 ? 2 : 1, amplitude:1, phase:0} : undefined; })} />
                    {p.modeMix && <>
                      <NumberBox label="Second mode" integer min={1} max={1200} value={p.modeMix.mode} onChange={v => edit(d => { d.modeMix!.mode=v; })} />
                      <NumberBox label="Amplitude ratio" min={0} max={100} value={p.modeMix.amplitude} onChange={v => edit(d => { d.modeMix!.amplitude=v; })} />
                      <NumberBox label="Relative phase" unit="°" min={-360} max={360} value={p.modeMix.phase} onChange={v => edit(d => { d.modeMix!.phase=v; })} />
                    </>}
                  </>
                ) : p.twoPort ? (
                  <p>Matched ends · fields show the +Z launch. Both directions are solved.</p>
                ) : <>
                <Choice
                  label="Output"
                  help="Matched uses the input wave’s impedance. A perfectly matched layer (PML) absorbs outgoing waves beyond the +Z end. The number sets its thickness in mesh cells."
                  value={String(p.pml)}
                  choices={{ 0: "Matched", 4: "PML · 4", 8: "PML · 8", 12: "PML · 12", 16: "PML · 16" }}
                  onChange={(s) => edit((d) => {
                    d.pml = Number(s);
                    if (d.pml) delete d.twoPort;
                  })}
                />
                <p
                  tabIndex={0}
                  data-help="In a transverse electromagnetic (TEM) wave, both fields point across the guide. The walls at ±Y are perfect electric conductors. The walls at ±X are perfect magnetic conductors."
                >
                  The wave travels along +Z. The electric field points along Y (1 V/m).
                </p>
                </>}
                {powerNotice}
              </>
            )}
          </Group>
        )}

        {!p.transient && ["heat","joule"].includes(p.physics) && (
          <Group help="One uniform elastic material covers the full domain. The sink temperature is stress-free. One face is fixed. Small strains only. Larger models use matrix-free elasticity.">
            <Check label="Thermal expansion" value={!!p.structural} onChange={enabled => edit(d => {
              if (enabled) d.structural = {young: 70, poisson: 0.33, expansion: 23, clamp: "z_min"};
              else delete d.structural;
            })}/>
            {p.structural && <>
              <Choice label="Fixed face" value={p.structural.clamp} choices={{x_min:"−X",x_max:"+X",y_min:"−Y",y_max:"+Y",z_min:"−Z",z_max:"+Z"}} onChange={v => edit(d => d.structural!.clamp = v)}/>
              <NumberBox label="Young’s modulus" unit="GPa" value={p.structural.young} onChange={v => edit(d => d.structural!.young = v)}/>
              <NumberBox label="Poisson ratio" value={p.structural.poisson} onChange={v => edit(d => d.structural!.poisson = v)}/>
              <NumberBox label="Expansion" unit="µm/(m·K)" value={p.structural.expansion} onChange={v => edit(d => d.structural!.expansion = v)}/>
            </>}
          </Group>
        )}
        {p.physics === "joule" && p.feedback !== undefined && (
          <Group name="Resistivity">
            <ResistivitySlope
              value={p.feedback}
              set={(value) =>
                edit((d) => {
                  d.feedback = value;
                })
              }
            />
          </Group>
        )}
        {contacts(p).includes("sink") && (
          <Group name="Heat generation" help="Set the heat released per unit volume in each region.">
            {[-1, ...p.items.flatMap((s, i) => (s.op === "layer" ? [i] : []))].map((i) => (
              <NumberBox
                key={i}
                label={p.items[i]?.name ?? "Background"}
                value={(p.items[i]?.mat ?? p.bg).q}
                unit="W/m³"
                onChange={(v) => edit((d) => ((d.items[i]?.mat ?? d.bg).q = v))}
              />
            ))}
          </Group>
        )}
        {!(wave && p.guidedMode) && <Group name="Solver settings">
          {!wave && !scattering && (
            <>
              <Choice
                label="Compute"
                help="Select the solver and hardware. Auto keeps double precision. Choose Metal explicitly on a Mac."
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
              <details className="computeGuide">
                <summary>CPU vs GPU</summary>
                <div className="computeBody">
                  <p>
                    <b>Multicore CPU</b> shares assembly across workers. A single source may use fewer than six.
                  </p>
                  <p>
                    <b>GPU</b> can help on large meshes. Apple Metal uses mixed precision. NVIDIA CUDA uses double
                    precision.
                  </p>
                  <p>
                    <b>Auto</b> keeps double precision. On a Mac, choose Metal to use the GPU.
                  </p>
                  <div className="computeSample">
                    <strong>Example · six sources</strong>
                    <div>
                      CPU · 6 workers <b>44.5 ms</b>
                    </div>
                    <div>
                      GPU · Metal <b>94.5 ms</b>
                    </div>
                    <small>13,824 nodes · Apple Silicon · median of three warm diffusion solves.</small>
                  </div>
                </div>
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
  </>;
}
