import { InspectorCard } from "./InspectorCard";
import { assignments, engineeringChoices, selectEngineeringModel, requiresStandardLoading } from "./engineeringModel";
import { engineeringHelp, rotationHelp } from "./engineeringHelp";
import { Choice, NumberBox, Check, Group } from "./controls";
import { machineModel, analysisInputs, gasOptions, isRotating, analyses, type Region } from "./physicsRegistry";
import type { Project } from "./model";
import { fittedDomain, planes, type Volume } from "./solid";

type Model = Project | Volume;
export function EngineeringModelChoice<M extends Model>({ model, edit }: {
  model: M;
  edit: (change: (m: M) => void) => void;
}) {
  const { label, help, standard, groups } = engineeringChoices(model);
  const description = model.analysis ? analyses[model.analysis.kind].description : help;
  return (
    <InspectorCard title={label} className="model-choice" help={help}
      status={model.analysis ? analyses[model.analysis.kind].title : standard}>
      <select data-field={label} aria-label={label} data-help={description} aria-description={description} value={model.analysis?.kind ?? "standard"}
        onChange={event => {
          const value = event.currentTarget.value;
          edit(d => selectEngineeringModel(d, value));
        }}>
        <option value="standard">{standard}</option>
        {[...groups].map(([family, choices]) => (
          <optgroup key={family} label={family}>
            {choices.map(({ id, title, description }) =>
              <option key={id} value={id} title={description}>{title}</option>)}
          </optgroup>
        ))}
      </select>
    </InspectorCard>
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
  if (!active && solid && requiresStandardLoading(solid))
    return (
      <Group name="Analysis">
        <p>
          To choose another load model, use first-order elements and remove contact, prestress, modal density
          and separate drives.
        </p>
      </Group>
    );
  if (!active) return null;
  const rotating = isRotating(active);
  const machine = machineModel(active);
  const spec = analyses[active.kind];
  const magnetic = spec.adapter === "magnetic";
  const load = "surfaceLoad" in spec ? spec : undefined;
  return (
    <InspectorCard className="group engineering-inputs" title={model.format === 2 ? "Model parameters" : spec.title} help={spec.description}>
      {machine && !domain && <p className="reading">Equivalent torque acts on the loaded face about Z. Centrifugal loading uses the mesh and rotor density.</p>}
      {solid && domain && load && <p className="reading" tabIndex={0} data-condition="surface-load" data-field="surface-load"
        data-help="This equivalent mechanical load acts on the highlighted mesh faces. Its magnitude is calculated from the drive settings.">
        {load.surfaceLoad} · {gasOptions(active) ? "Blade surfaces" : domain.faces[solid.face]}
      </p>}
      {analysisInputs(active).map(({ id: key, label, unit, value, min, max, integer, choices, flag }) => {
        if (active.kind === "modes" && (key === "modeCount" || key === "mode")) return null;
        const help = key === "rpm" && gasOptions(active)
          ? "Fixed shaft speed for the solve. Doubling RPM quadruples centrifugal force. Above the free-running speed, gas torque can reverse. At zero RPM, gas loads can still bend the blades."
          : key === "axialDrop" && active.kind === "axialStage"
          ? "Thrust equals mass flow times this speed loss. At fixed exit speed, a larger drop also raises stator inlet speed and changes swirl."
          : key === "mode" && active.kind === "buckling"
          ? "Select the buckling shape by order. The solver allows up to 2,000 displacement unknowns. Shapes show instability patterns only."
          : engineeringHelp[key as keyof typeof engineeringHelp];
        if (choices) return <div key={key}>
          <Choice label={label} help={help} choices={Object.fromEntries(choices.entries())}
          optionHelp={key === "prescribeSpeed" ? Object.fromEntries(rotationHelp.entries()) : undefined}
          value={String(value)}
          onChange={value => edit(d => { d.analysis!.options[key] = Number(value); })}/>
          {key === "prescribeSpeed" && <p className="reading">{active.options[key]
            ? "Fixed RPM sets centrifugal loads and changes gas torque. Startup and shaft drag are skipped."
            : "Gas torque and shaft drag determine the final RPM used for stress and displacement."}</p>}
        </div>;
        if (flag) return (
          <Check key={key} label={label} value={!!value}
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
            value={value}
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
          {active.kind==="piezo" ? <p className="reading" data-field="Clamp" tabIndex={0}>
            Clamp · {planes[solid.clamp as keyof typeof planes]} · Fixed by the bimorph model
          </p> : <Choice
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
    </InspectorCard>
  );
}
