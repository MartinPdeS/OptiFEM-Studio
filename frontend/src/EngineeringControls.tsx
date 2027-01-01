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
  const canRotate = !!solid && (!active || rotating) && (!domain || domain.shaft);
  const selector = canRotate && (
    <Choice
      label="Load model"
      value={active?.kind ?? "standard"}
      choices={{
        standard: "Standard loading",
        ...Object.fromEntries(Object.entries(analyses)
          .filter(([, spec]) => spec.adapter === "rotating" &&
            (!domain || domain.blades || !spec.controls.includes("massFlow")))
          .map(([id, spec]) => [id, spec.title])),
      }}
      onChange={value => edit(d => {
        if (value === "standard") delete d.analysis;
        else d.analysis = analysisDefaults(value as AnalysisKind, active);
      })}
    />
  );
  if (!active) return selector ? <Group name="Loading">{selector}</Group> : null;
  const magnetic = analyses[active.kind].adapter === "magnetic";
  return (
    <Group name={selector ? "Loading" : analyses[active.kind].title}>
      {selector}
      <p>{analyses[active.kind].description}</p>
      {activeControls(active).map((key) => {
        if (active.kind === "modes" && (key === "modeCount" || key === "mode")) return null;
        const [label, unit, initial, min, max, integer] = controls[key];
        const choices = controlChoices[key];
        if (choices) return <Choice key={key} label={label} choices={Object.fromEntries(choices.entries())}
          value={String(active.options[key] ?? initial)}
          onChange={value => edit(d => { d.analysis!.options[key] = Number(value); })}/>;
        if (key === "rigid" || key === "radiating") return (
          <Check key={key} label={label} value={!!active.options[key]}
            help={key === "radiating" ? "Apply first-order outgoing radiation at +X. Best for waves near normal incidence." : undefined}
            onChange={enabled => edit(d => { d.analysis!.options[key] = Number(enabled); })} />
        );
        return (
          <NumberBox
            key={key}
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
      })}
      {solid && (
        <>
          {active.kind!=="piezo" && <Choice
            label="Clamp"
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
          {!machineModel(active) && active.kind !== "modes" && active.kind !== "piezo" && (!rotating || (!domain && gasOptions(active))) && (
            <>
              <Choice
                label="Loaded face"
                choices={Object.fromEntries(Object.entries(planes).filter(([face]) => face !== solid.clamp))}
                value={solid.face}
                onChange={(v) =>
                  edit((d) => {
                    if (d.format === 3) d.solid!.face = v;
                  })
                }
              />
              {!rotating && <NumberBox
                label="Traction"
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
            label="Freestanding parts"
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
                  label="Relative permeability"
                  min={0.01}
                  max={1e6}
                  value={row.mu}
                  onChange={(mu) => update({ mu })}
                />
                <NumberBox
                  label="Current multiplier"
                  min={-100}
                  max={100}
                  value={row.winding}
                  onChange={(winding) => update({ winding })}
                />
                {active.kind === "motor" && (
                  <>
                    <NumberBox
                      label="Thermal conductivity"
                      unit="W/(m·K)"
                      min={0.001}
                      value={row.thermal}
                      onChange={(thermal) => update({ thermal })}
                    />
                    <Check
                      label="Bonded stator"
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
