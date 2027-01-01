import { engineeringHelp, rotationHelp } from "./engineeringHelp";
import { Choice, NumberBox, Check, Group } from "./controls";
import { machineModel, activeControls, analysisDefaults, controlChoices, gasOptions, isRotating, analyses, controls, type AnalysisKind, type Region } from "./physicsRegistry";
import type { Project } from "./model";
import { fittedDomain, planes, type Volume } from "./solid";

type Model = Project | Volume;
function assignments(model: Model) {
  return model.items.map(
    ({ name }) =>
      model.analysis?.regions?.find((r) => r.name === name) ?? {
        name,
        mu: 1,
        winding: 0,
        thermal: 25,
        stator: false,
      },
  );
}

export function PlanarAnalysisChoice({ model, edit }: {
  model: Project;
  edit: (change: (m: Project) => void) => void;
}) {
  const active = model.analysis;
  const choices = Object.fromEntries(
    Object.entries(analyses)
      .filter(
        ([, spec]) => spec.dimension === 2,
      )
      .map(([id, spec]) => [id, spec.title]),
  );
  return (
    <Choice
      label="Analysis model"
      value={active?.kind ?? "standard"}
      choices={{ standard: "Standard physics", ...choices }}
      onChange={(value) =>
        edit((d) => {
          if (value === "standard") {
            delete d.analysis;
            return;
          }
          const kind = value as AnalysisKind;
          const regions = assignments(d);
          d.analysis = analysisDefaults(kind);
          if (analyses[kind].adapter === "magnetic") d.analysis.regions = regions;
          d.physics = { optical: false, electric: "off", heat: false };
        })
      }
    />
  );
}

export function EngineeringControls<M extends Model>({
  model,
  edit,
}: {
  model: M;
  edit: (change: (m: M) => void) => void;
}) {
  const active = model.analysis;
  const domain = model.format === 3 ? fittedDomain(model) : undefined;
  const solid = model.format === 3 && model.physics === "solid" ? model.solid : undefined;
  if (
    !active &&
    solid &&
    (solid.stop ||
      solid.acceleration !== undefined ||
      solid.drive ||
      solid.modalDensity !== undefined ||
      solid.order === 2)
  )
    return (
      <Group name="Analysis">
        <p>
          For linear vibration, pulse and buckling studies, use first-order elements and remove contact, prestress
          and separate drives.
        </p>
      </Group>
    );
  const rotating = isRotating(active);
  const machine = machineModel(active);
  const wallFlow = model.format === 3 && model.physics === "fluid" && !domain && (!model.items.length || !!active);
  const canChooseLoad = wallFlow || (!!solid && (!domain || domain.shaft || domain.assembly));
  const selector = canChooseLoad && (
    <Choice
      label={wallFlow ? "Flow model" : "Load model"}
      help={wallFlow ? "Wall coupling requires an empty fluid box with at most 12,000 tetrahedra." :
        "Choose the load applied to this mesh. Standard loading uses surface traction. Other choices couple compatible drive models to solid mechanics."}
      value={active?.kind ?? "standard"}
      choices={{
        standard: wallFlow ? "Standard flow" : "Standard loading",
        ...Object.fromEntries(Object.entries(analyses)
          .filter(([id, spec]) => {
            if (wallFlow) return spec.adapter === "wall_flow";
            if (spec.adapter === "rotating")
              return !domain || domain.shaft && (domain.blades || !spec.controls.includes("massFlow"));
            if (domain) return id === domain.assembly;
            return spec.adapter === "dynamics" || spec.adapter === "structural" ||
              ("surfaceDrive" in spec && spec.surfaceDrive);
          })
          .map(([id, spec]) => [id, spec.title])),
      }}
      onChange={value => edit(d => {
        if (value === "standard") delete d.analysis;
        else {
          d.analysis = analysisDefaults(value as AnalysisKind, active);
          if (d.format !== 3) return;
          if (value==="piezo" && d.solid) {
            if(d.solid.face==="x_min")d.solid.face="x_max";
            d.solid.clamp="x_min";
          }
          if (value==="buckling" && d.solid) d.solid.traction=-Math.abs(d.solid.traction || 1);
          if (wallFlow && d.grid[0]*d.grid[1]*d.grid[2]>2000) d.grid=[10,10,10];
        }
      })}
    />
  );
  if (!active) return selector ? <Group name={wallFlow ? "Flow" : "Loading"}>{selector}</Group> : null;
  const spec = analyses[active.kind];
  const magnetic = spec.adapter === "magnetic";
  const load = "surfaceLoad" in spec ? spec : undefined;
  return (
    <Group name={wallFlow ? "Flow" : selector ? "Loading" : analyses[active.kind].title}>
      {selector}
      <p>{analyses[active.kind].description}</p>
      {machine && !domain && <p className="reading">Equivalent torque acts on the loaded face about Z. Centrifugal loading uses the mesh and rotor density.</p>}
      {solid && domain && load && <p className="reading" tabIndex={0} data-condition="surface-load"
        data-help="This equivalent mechanical load acts on the highlighted mesh faces. Its magnitude is calculated from the drive settings.">
        {load.surfaceLoad} · {gasOptions(active) ? "Blade surfaces" : domain.faces[solid.face]}
      </p>}
      {activeControls(active).map((key) => {
        if (active.kind === "modes" && (key === "modeCount" || key === "mode")) return null;
        const [label, unit, initial, min, max, integer] = controls[key];
        const help = key === "rpm" && gasOptions(active)
          ? "Fixed shaft speed for the solve. Doubling RPM quadruples centrifugal force. Above the free-running speed, gas torque can reverse. At zero RPM, gas loads can still bend the blades."
          : key === "axialDrop" && active.kind === "axialStage"
          ? "Thrust equals mass flow times this speed loss. At fixed exit speed, a larger drop also raises stator inlet speed and changes swirl."
          : key === "mode" && active.kind === "buckling"
          ? "Select the buckling shape by order. The solver allows up to 2,000 displacement unknowns. Shapes show instability patterns only."
          : engineeringHelp[key as keyof typeof engineeringHelp];
        const choices = controlChoices[key];
        if (choices) return <div key={key}>
          <Choice label={label} help={help} choices={Object.fromEntries(choices.entries())}
          optionHelp={key === "prescribeSpeed" ? Object.fromEntries(rotationHelp.entries()) : undefined}
          value={String(active.options[key] ?? initial)}
          onChange={value => edit(d => { d.analysis!.options[key] = Number(value); })}/>
          {key === "prescribeSpeed" && <p className="reading">{active.options[key]
            ? "Fixed RPM sets centrifugal loads and changes gas torque. Startup and shaft drag are skipped."
            : "Gas torque and shaft drag determine the final RPM used for stress and displacement."}</p>}
        </div>;
        if (key === "rigid" || key === "radiating") return (
          <Check key={key} label={label} value={!!active.options[key]}
            help={help}
            onChange={enabled => edit(d => { d.analysis!.options[key] = Number(enabled); })} />
        );
        const condition = load?.loadControls.includes(key) ? "surface-load" :
          solid && domain && (key==="rotorDensity" || key==="rpm") ? "body-load" : undefined;
        const input = (
          <NumberBox
            key={key}
            help={help}
            label={label}
            unit={unit}
            min={min}
            max={max}
            integer={integer}
            value={active.options[key] ?? initial}
            onChange={(v) =>
              edit((d) => {
                d.analysis!.options[key] = v;
              })
            }
          />
        );
        return condition ? <div key={key} data-condition={condition}>{input}</div> : input;
      })}
      {solid && (
        <>
          {active.kind!=="piezo" && <Choice
            label="Clamp" help="Fixes displacement on this face. For rotating solids the support turns with the shaft. Its reaction balances the applied loads."
            choices={domain ? {[solid.clamp]:domain.faces[solid.clamp] ?? solid.clamp} : planes}
            value={solid.clamp}
            onChange={(v) =>
              edit((d) => {
                if (d.format !== 3) return;
                if (d.solid!.face === v) d.solid!.face = d.solid!.clamp;
                d.solid!.clamp = v;
              })
            }
          />}
          {(!machine || !domain) && active.kind !== "modes" && active.kind !== "piezo" && (!rotating || (!domain && gasOptions(active))) && (
            <>
              <Choice
                label="Loaded face" help="Applies the surface load here. Choose a face distinct from the clamp. Gas models distribute the momentum load across this face."
                choices={Object.fromEntries(Object.entries(planes).filter(([face]) => face !== solid.clamp))}
                value={solid.face}
                onChange={(v) =>
                  edit((d) => {
                    if (d.format === 3) d.solid!.face = v;
                  })
                }
              />
              {!rotating && !machine && <NumberBox
                label="Traction" min={-1e6} max={1e6}
                help={active.kind === "buckling"
                  ? "Use a strictly negative compressive traction. The buckling factor multiplies its magnitude to give the critical traction."
                  : "Force per unit area applied to the loaded face. At fixed traction, a larger face receives more total force."}
                unit="MPa"
                value={solid.traction}
                onChange={(v) =>
                  edit((d) => {
                    if (d.format === 3) d.solid!.traction = v;
                  })
                }
              />}
            </>
          )}
          {!domain && <Check
            label="Freestanding parts" help="Use only the drawn solids. Each part needs a connection to the clamp to prevent unconstrained rigid motion."
            value={!!solid.freestanding}
            onChange={(v) =>
              edit((d) => {
                if (d.format === 3) d.solid!.freestanding = v;
              })
            }
          />}
        </>
      )}
      {magnetic && (
        <>
          <p>Region settings follow unique layer names. A negative multiplier reverses the current.</p>
          <button
            onClick={() =>
              edit((d) => {
                d.analysis!.regions = assignments(d);
              })
            }
          >
            Refresh assignments
          </button>
          {active.regions?.map((row, i) => {
            const update = (patch: Partial<Region>) =>
              edit((d) => {
                Object.assign(d.analysis!.regions![i], patch);
              });
            return (
              <details key={i}>
                <summary>
                  {row.name} · {row.winding}×
                </summary>
                <NumberBox
                  label="Relative permeability" help="Scales magnetic permeability relative to vacuum. Higher values concentrate magnetic flux in this region."
                  min={0.01}
                  max={1e6}
                  value={row.mu}
                  onChange={(mu) => update({ mu })}
                />
                <NumberBox
                  label="Current multiplier" help="Scales excitation in this winding. Zero removes the source and a negative value reverses current direction."
                  min={-100}
                  max={100}
                  value={row.winding}
                  onChange={(winding) => update({ winding })}
                />
                {active.kind === "motor" && (
                  <>
                    <NumberBox
                      label="Thermal conductivity" help="Controls how readily heat spreads through this region. Higher values reduce gradients for a given heat flux."
                      unit="W/(m·K)"
                      min={0.001} max={1e5}
                      value={row.thermal}
                      onChange={(thermal) => update({ thermal })}
                    />
                    <Check
                      label="Bonded stator" help="Include the region in the bonded stator for the structural response to thermal expansion."
                      value={row.stator}
                      onChange={(stator) => update({ stator })}
                    />
                  </>
                )}
              </details>
            );
          })}
        </>
      )}
    </Group>
  );
}
