import { analyses, controls, machineModel, isRotating } from "./physicsRegistry";
import { Choice, Group, NumberBox, Check } from "./controls";
import { fittedDomain, closures, planes, type Volume } from "./solid";

type Editor = { p: Volume; edit: (change: (d: Volume) => void) => void };

export function DevicePhysics({ p, edit }: Editor) {
  const domain = fittedDomain(p);
  const f = p.fluid,
    s = p.solid;
  if (p.physics === "fluid" && f) {
    const les = f.model === "wale" || f.model === "smagorinsky";
    const sst = f.model === "sst";
    const lid = f.outlet === null;
    const t = f.buoyancy;
    return (
      <>
        <Group name="Thermal coupling">
          <Check
            label="Natural convection"
            value={!!t}
            onChange={(v) =>
              edit((d) => {
                if (v) delete d.fluid!.timeTolerance;
                if (v)
                  Object.assign(d.fluid!, {
                    model: "newtonian",
                    drag: 0,
                    duration: 0,
                    outlet: null,
                    steps: 1,
                    buoyancy: {
                      hot: 301,
                      cold: 300,
                      expansion: 0.0002,
                      conductivity: 0.6,
                      capacity: 4.18e6,
                      tolerance: 1e-5,
                    },
                  });
                else delete d.fluid!.buoyancy;
              })
            }
          />
          {t && (
            <>
              <p className="reading">
                Closed cavity · hot −X, cold +X, gravity −Z. All other walls are insulated. Use β ΔT ≤ 0.1.
              </p>
              {(
                [
                  ["hot", "Hot wall", "K", 1, 1e5, 301],
                  ["cold", "Cold wall", "K", 1, 1e5, 300],
                  ["expansion", "Thermal expansion", "1/K", 0, 1, .0002],
                  ["conductivity", "Conductivity", "W/(m K)", 1e-8, 1e6, .6],
                  ["capacity", "Volumetric capacity", "J/(m³ K)", 1e-8, 1e12, 4.18e6],
                  ["tolerance", "Coupling tolerance", "", 1e-9, .1, 1e-5],
                ] as const
              ).map(([k, label, unit, min, max, initial]) => (
                <NumberBox
                  key={k}
                  label={label}
                  unit={unit}
                  min={min} max={max} initial={initial}
                  value={t[k]}
                  onChange={(v) =>
                    edit((d) => {
                      d.fluid!.buoyancy![k] = v;
                    })
                  }
                />
              ))}
            </>
          )}
        </Group>
        {!t && (
          <>
            <Group name="Flow boundaries">
              <Choice
                label="Drive"
                choices={{ open: "Inlet and outlet", lid: "Moving lid" }}
                value={lid ? "lid" : "open"}
                onChange={(v) =>
                  edit((d) => {
                    d.fluid!.outlet =
                      v === "lid" ? null : f.inlet[0] + (f.inlet.endsWith("max") ? "_min" : "_max");
                  })
                }
              />
              <Choice
                label={lid ? "Moving wall" : "Inlet"}
                choices={planes}
                value={f.inlet}
                onChange={(v) =>
                  edit((d) => {
                    if (v === f.outlet) d.fluid!.outlet = f.inlet;
                    d.fluid!.inlet = v;
                  })
                }
              />
              {f.outlet && (
                <Choice
                  label="Outlet"
                  value={f.outlet}
                  choices={Object.fromEntries(Object.entries(planes).filter(([k]) => k !== f.inlet))}
                  onChange={(v) =>
                    edit((d) => {
                      d.fluid!.outlet = v;
                    })
                  }
                />
              )}
              <NumberBox
                label="Drive speed"
                initial={.05} value={f.speed}
                min={1e-10}
                max={1000}
                unit="m/s"
                onChange={(v) =>
                  edit((d) => {
                    d.fluid!.speed = v;
                  })
                }
              />
              <p className="reading">
                {lid
                  ? "Lid moves along +" + { x: "Y", y: "Z", z: "X" }[f.inlet[0]]
                  : "Normal inflow and a traction-free outlet"}
                . Speed tapers to zero at the edges. Other walls are stationary.
              </p>
            </Group>
            <Group name="Flow model">
              <Choice
                label="Closure"
                help={sst ? "Rectangular boxes only. Fixed steps use lagged viscosity and a turbulence length of 7% of the shortest span. Check near-wall and time resolution."
                  : les ? "Check mesh and time resolution before interpreting turbulent fluctuations." : undefined}
                value={f.model}
                choices={closures}
                onChange={(v) =>
                  edit((d) => {
                    const flow = d.fluid!;
                    flow.model = v as keyof typeof closures;
                    flow.scale = v === "wale" ? 0.5 : 0.1;
                    if (v === "sst") {
                      flow.scale = 0.05;
                      delete flow.timeTolerance;
                    }
                    if ((v === "sst" || v === "wale" || v === "smagorinsky") && !flow.duration) {
                      flow.duration = 10;
                      flow.steps = 5;
                    }
                  })
                }
              />
              {f.model !== "newtonian" && (
                <NumberBox
                  max={sst ? 1 : undefined}
                  label={sst ? "Turbulence intensity" : les ? "LES constant" : "Mixing length"}
                  unit={sst ? "fraction" : les ? "" : "µm"}
                  min={1e-8}
                  value={f.scale}
                  onChange={(v) =>
                    edit((d) => {
                      d.fluid!.scale = v;
                    })
                  }
                />
              )}
              {!les && !sst && (
                <Check
                  label="Transient"
                  value={!!f.duration}
                  onChange={(v) =>
                    edit((d) => {
                      d.fluid!.duration = v ? 10 : 0;
                      d.fluid!.steps = v ? 5 : 1;
                      if (!v) delete d.fluid!.timeTolerance;
                    })
                  }
                />
              )}
              {!!f.duration && (
                <>
                  <NumberBox
                    label="Duration" help="Flow starts from rest. Results show the last step."
                    unit="µs"
                    min={1e-8}
                    value={f.duration}
                    onChange={(v) =>
                      edit((d) => {
                        d.fluid!.duration = v;
                      })
                    }
                  />
                  <NumberBox
                    label="Time steps"
                    min={1}
                    max={100}
                    integer
                    value={f.steps}
                    onChange={(v) =>
                      edit((d) => {
                        d.fluid!.steps = v;
                      })
                    }
                  />
                  {!sst && <Check
                    label="Adaptive time steps"
                    value={!!f.timeTolerance}
                    onChange={(v) =>
                      edit((d) => {
                        d.fluid!.timeTolerance = v ? 0.001 : undefined;
                      })
                    }
                  />}
                  {!!f.timeTolerance && (
                    <NumberBox
                      label="Local velocity tolerance"
                      min={1e-8}
                      max={0.1}
                      value={f.timeTolerance}
                      help="Compare one backward Euler step with two half steps. The initial step is duration divided by time steps. Error is RMS velocity change divided by drive speed."
                      onChange={(v) =>
                        edit((d) => {
                          d.fluid!.timeTolerance = v;
                        })
                      }
                    />
                  )}
                </>
              )}
            </Group>
          </>
        )}
      </>
    );
  }
  if (p.physics !== "solid" || !s) return null;
  const bodies = p.items.filter(item => item.op === "layer").map(item => item.name);
  const regions = Object.fromEntries(bodies.map(name => [name, name]));
  const free = Object.fromEntries(Object.entries(planes).filter(([k]) => k !== s.clamp));
  return (
    <>
      <Group name="Mechanical analysis">
        {!(p.topology || p.complianceLoad) && (bodies.length > 0 || s.freestanding || (p.hardware && !p.analysis && s.modalDensity === undefined)) &&
          <Check label={p.hardware ? "Small-strain elasticity" : "Freestanding parts"} value={!!s.freestanding}
            help={p.hardware ? "Solve linear elasticity on the fitted solid using its existing support and load patches." : "Use small-strain elasticity on the drawn parts. Gaps are empty and touching faces are bonded."}
            onChange={enabled => edit(d => {
              const solid = d.solid!;
              solid.freestanding = enabled;
              if (!enabled) delete solid.airspeed;
              if (enabled) {
                solid.stop = null;
                delete solid.modalDensity;
              } else {
                delete solid.drive;
                delete solid.acceleration;
                delete solid.density;
              }
            })}/>}
        {s.freestanding && !p.hardware && <Choice label="Loading" value={s.drive ? "drive" : s.acceleration !== undefined ? "base" : "traction"}
          choices={{traction:"Face traction",drive:"Body force",base:"Base acceleration"}}
          onChange={kind=>edit(d=>{
            const solid=d.solid!;
            delete solid.drive;
            delete solid.acceleration;
            delete solid.density;
            if (kind==="drive") solid.drive={body:bodies[0] ?? "",force:1};
            if (kind==="base") Object.assign(solid,{acceleration:9.80665,density:2330});
          })}/>}
        {!domain && !s.freestanding && (!(p.topology || p.complianceLoad) || s.modalDensity !== undefined) && (
          <Check
            label="Linear prestress and modes" help="Small strain, up to 2,000 displacement unknowns. Compression can cause buckling."
            value={s.modalDensity !== undefined}
            onChange={(v) =>
              edit((d) => {
                if (v) {
                  d.solid!.modalDensity = 1000;
                  d.solid!.stop = null;
                } else delete d.solid!.modalDensity;
              })
            }
          />
        )}
        {s.modalDensity !== undefined && (
          <>
            <NumberBox
              label="Mass density"
              unit="kg/m³"
              min={1e-9}
              value={s.modalDensity}
              onChange={(v) =>
                edit((d) => {
                  d.solid!.modalDensity = v;
                })
              }
            />
          </>
        )}
        <Choice
          label="Clamp"
          value={s.clamp}
          choices={domain ? {[s.clamp]:domain.faces[s.clamp] ?? s.clamp} : planes}
          onChange={(v) =>
            edit((d) => {
              if (v === s.face) d.solid!.face = s.clamp;
              if (v === s.stop) d.solid!.stop = null;
              d.solid!.clamp = v;
            })
          }
        />
        {domain?.embeddedBody && s.freestanding && <Choice label="Loading"
          choices={{traction:"Wing traction",air:"Airflow"}} value={s.airspeed === undefined ? "traction" : "air"}
          onChange={value=>edit(d=>{
            if (value === "air") d.solid!.airspeed = d.fluid?.speed ?? .01 * 12000 / d.size[0];
            else delete d.solid!.airspeed;
          })}/>}
        {s.airspeed !== undefined ? <>
          <NumberBox label="Inlet speed" unit="m/s" min={1e-10} max={1e3} value={s.airspeed}
            onChange={v=>edit(d=>d.solid!.airspeed=v)}/>
          <p className="reading">Steady laminar air flows along +X. Pressure and shear load the airframe once. Deflection does not change the flow.</p>
          <p className="reading">Air · 1.225 kg/m³ · 18.1 µPa·s</p>
        </> : <>
        <Choice
          label={s.drive || s.acceleration !== undefined ? "Direction" : "Loaded face"}
          value={s.face}
          choices={domain ? {[s.face]:domain.faces[s.face] ?? s.face} : free}
          onChange={(v) =>
            edit((d) => {
              d.solid!.face = v;
            })
          }
        />
        {s.drive ? <>
          <Choice label="Driven body" choices={regions} value={s.drive.body} onChange={v=>edit(d=>d.solid!.drive!.body=v)}/>
          <NumberBox label="Drive force" unit="mN" value={s.drive.force} onChange={v=>edit(d=>d.solid!.drive!.force=v)}
            help="Distribute this force uniformly over the driven body. Negative values reverse the selected direction."/>
          {bodies.length>=2 && <Check label="Measure jaw closure" value={!!s.drive.gauge}
            help="Project relative mean travel onto the line between the two initial jaw centers."
            onChange={v=>edit(d=>{if(v)d.solid!.drive!.gauge=bodies.slice(0,2);else delete d.solid!.drive!.gauge;})}/>}
          {s.drive.gauge?.map((body,i)=><Choice key={i} label={"Jaw "+(i+1)} choices={regions} value={body}
            onChange={v=>edit(d=>d.solid!.drive!.gauge![i]=v)}/>)}
        </> : s.acceleration !== undefined ? <>
          <NumberBox label="Acceleration" unit="m/s²" value={s.acceleration} onChange={v=>edit(d=>d.solid!.acceleration=v)}
            help="The equivalent static inertial load opposes the imposed base acceleration."/>
          <NumberBox label="Mass density" unit="kg/m³" min={1e-9} value={s.density!} onChange={v=>edit(d=>d.solid!.density=v)}/>
        </> : <NumberBox
          label="Traction"
          unit="MPa"
          value={s.traction}
          help="Positive pulls outward. Negative compresses. Load direction and area follow the undeformed face."
          onChange={(v) =>
            edit((d) => {
              d.solid!.traction = v;
            })
          }
        />}
        </>}
        {!s.freestanding && !(p.topology || p.complianceLoad) && s.modalDensity === undefined && (
          <>
          <Choice label="Continuation" help="Automatic switches to arc length after a failed load step. Arc length can follow a turning point. Check stability separately." value={s.continuation ?? "auto"}
            choices={{auto:"Automatic",load:"Adaptive load",arc:"Arc length"}}
            onChange={v=>edit(d=>{d.solid!.continuation=v as "auto"|"load"|"arc";})}/>
          <NumberBox
            label="Load steps"
            help="Initial number of equal increments. The solver can reduce a step and recover after convergence."
            min={1}
            max={100}
            integer
            value={s.steps}
            onChange={(v) =>
              edit((d) => {
                d.solid!.steps = v;
              })
            }
          />
          </>
        )}
      </Group>
      {!domain && !s.freestanding && (!(p.topology || p.complianceLoad) || !!s.stop) && s.modalDensity === undefined && (
        <Group name="Frictionless contact">
          <Choice
            label="Rigid stop"
            choices={{ off: "None", ...free }}
            value={s.stop ?? "off"}
            onChange={(v) =>
              edit((d) => {
                d.solid!.stop = v === "off" ? null : v;
              })
            }
          />
          {s.stop && (
            <>
              <NumberBox
                label="Clearance"
                unit="µm"
                min={0}
                value={s.gap}
                onChange={(v) =>
                  edit((d) => {
                    d.solid!.gap = v;
                  })
                }
              />
              <NumberBox
                label="Penalty" help="The stop lies outside the selected face. Check penetration and reaction as you increase the penalty."
                unit="MPa/µm"
                min={1e-12}
                value={s.penalty}
                onChange={(v) =>
                  edit((d) => {
                    d.solid!.penalty = v;
                  })
                }
              />
            </>
          )}
        </Group>
      )}
    </>
  );
}

export function DeviceMaterials({ p, edit }: Editor) {
  const f = p.fluid,
    s = p.solid;
  if (p.physics === "fluid" && p.analysis && analyses[p.analysis.kind].adapter==="wall_flow") {
    const analysis=p.analysis;
    return <Group name="Incompressible fluid">
      {["fluidDensity","viscosity"].map(key=>{
        const [label,unit,initial,min,max]=controls[key];
        return <NumberBox key={key} label={label} unit={unit} min={min} max={max}
          initial={initial} value={analysis.options[key]??initial}
          help="Uses the same fluid property as the coupled wall model in Physics."
          onChange={value=>edit(d=>{d.analysis!.options[key]=value})}/>;
      })}
    </Group>;
  }
  if (p.physics === "fluid" && f)
    return (
      <Group name="Incompressible fluid">
        <NumberBox
          label="Density"
          unit="kg/m³"
          min={1e-9}
          initial={1000} max={1e6} value={f.density}
          onChange={(v) =>
            edit((d) => {
              d.fluid!.density = v;
            })
          }
        />
        <NumberBox
          label="Viscosity"
          unit="Pa·s"
          min={1e-10}
          initial={.001} max={1e6} value={f.viscosity}
          onChange={(v) =>
            edit((d) => {
              d.fluid!.viscosity = v;
            })
          }
        />
        {!f.buoyancy && !p.wallObjects && !fittedDomain(p) && (
          <NumberBox
            label="Region drag" help="Fluid fills the domain. Added bodies act as porous regions with linear drag. Zero drag gives unobstructed flow."
            unit="Pa·s/m²"
            min={0}
            value={f.drag}
            onChange={(v) =>
              edit((d) => {
                d.fluid!.drag = v;
              })
            }
          />
        )}
      </Group>
    );
  if (!s) return null;
  const adapter = p.analysis && analyses[p.analysis.kind].adapter;
  const structuralStudy = adapter === "dynamics" || adapter === "structural";
  return (
    <Group help={s.freestanding && !p.hardware ? "One elastic material fills the drawn parts. Leave gaps for free travel. Each part must connect to the clamp through bonded faces." : undefined}
      name={p.analysis?.kind==="plastic" ? "Elastoplastic solid" : s.freestanding || s.modalDensity || machineModel(p.analysis) || isRotating(p.analysis) || structuralStudy || (p.topology || p.complianceLoad) ? "Linear elastic solid" : "Compressible neo-Hookean solid"}>
      <NumberBox
        label="Young modulus" max={structuralStudy ? 1e5 : 1e6}
        help="Elastic stiffness. Under the same force, a stiffer solid generally deforms less. This value does not set the yield strength."
        unit="GPa"
        initial={.001} value={s.young}
        min={structuralStudy ? 1e-6 : 1e-9}
        onChange={(v) =>
          edit((d) => {
            d.solid!.young = v;
          })
        }
      />
      <NumberBox
        label="Poisson ratio" help="Controls lateral strain when stretched. Values close to 0.5 approach incompressibility and can make low-order elements artificially stiff."
        initial={.25} value={s.poisson}
        min={-0.99}
        max={0.49}
        onChange={(v) =>
          edit((d) => {
            d.solid!.poisson = v;
          })
        }
      />
      {(!s.freestanding || p.hardware) && !!p.items.length && <>
      <NumberBox
        label="Region stiffness ratio" max={structuralStudy ? 1e9 : 1e6} help="Multiplies the base modulus inside bonded regions. Use one for equal stiffness, below one for softer inclusions. Near incompressibility can cause locking."
        initial={1} value={s.contrast}
        min={structuralStudy ? 1e-9 : 1e-6}
        onChange={(v) =>
          edit((d) => {
            d.solid!.contrast = v;
          })
        }
      />
      </>}
    </Group>
  );
}
