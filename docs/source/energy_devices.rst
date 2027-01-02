Energy and device studies
=========================

Open **Engineering models** inside **Physics → Active physics** to
select a planar device. For piezoelectricity, yielding or fatigue, choose
**Solid mechanics** in a 3D volume, then open **Change physics →
Engineering models**. Results use SI units unless the
label gives a scale. Enter geometry in micrometres. The analysis controls
specify the coefficients used by each demonstration.

These studies need an OptiFEM installation containing the **energy_devices**,
**field_devices**, **structural_response** and **coupled_devices** modules.
When developing locally, install the matching sibling engine checkout in
the same environment as Studio.

Three connected systems
-----------------------

Cooled induction drive
~~~~~~~~~~~~~~~~~~~~~~

The aluminium rotor has an axle bore and eight passages. It rotates in a
two-pole magnetic field imposed at the outer boundary. The solver works
in the rotor frame. Slip frequency in Hz equals supply frequency minus
rotor speed in rpm divided by 60. The eddy currents produce mean body
forces and losses. Conductivity decreases with temperature. Both end
faces exchange heat with a coolant at the specified ambient temperature.

Inspect **Rotor stress**, then switch to **Joule heating**. Increase the
cooling coefficient and compare temperature, torque and stress. The
extruded solid is bonded at its rear plane. The stress map takes the
maximum through the stack and shows zero outside the rotor. Body loads
include centrifugal acceleration. The modal solve uses unstressed
stiffness. The model omits bearings, end effects, iron losses and resolved
coolant flow. Shaft power is electromagnetic torque times angular speed.

Open **Induction rotor at slip** for a simpler experiment. Its 11-point
sweep crosses synchronous speed at 3,000 rpm for a 50 Hz drive. At
synchronism eddy currents vanish. Above synchronism torque reverses.
Playback represents one slip period in the rotor frame.

Twelve-cell cooling jacket
~~~~~~~~~~~~~~~~~~~~~~~~~~

Each drawn layer identifies one parallel cell. Use separate, nonoverlapping
regions. A common bus supplies the specified current. The terminal voltage
comes from a linear open-circuit voltage law, temperature-dependent
resistance and the updated cell charge. Ohmic loss heats the cell regions.
The surrounding material conducts heat to a convective perimeter.

Run the default 900 s charge. The mean charge increases from 20 percent
to 53.33 percent. Compare the temperature history at a central cell and
an outside cell. **Cell current** and **Capacity loss indicator** show
the final state. The indicator scales with absolute charge throughput
and doubles every 10 K above 298.15 K. Its reference rate is illustrative.
It does not alter capacity during the pass. The model checks bus current
and the balance of generated, stored and removed heat.

For electrochemistry inside one electrode, open **Lithium insertion under
load**. The right edge receives a constant ionic flux. The inclusions
change diffusivity. The solution uses backward Euler, symmetric
Butler–Volmer kinetics with fixed exchange current and an areal heat
balance. Check the inventory error and the maximum local filling. The
solver stops if the filling leaves the physical range. This study covers
one electrode and does not predict full-cell voltage.

Piezoelectric focusing tank
~~~~~~~~~~~~~~~~~~~~~~~~~~~

Voltage excites a segmented array of thickness oscillators at the left
wall. Each piston has a prescribed mechanical resonance and quality
factor. A surface impedance couples piston velocity to the fluid
pressure. Focusing delays steer the pressure wave. The remaining walls
reflect. Acoustic absorption heats the fluid with the perimeter held at
ambient temperature.

Use **Acoustic pressure** to play one period, **Pressure amplitude** to
locate the focus, and **Temperature** to inspect steady heating. Double
the voltage at fixed frequency. The linear model predicts twice the
pressure and four times the deposited power. The energy check compares
net input power with integrated absorption per metre of depth.

The simpler **Steered ultrasound array** directly prescribes pressure.
Resolve every element with at least two boundary nodes, then refine the
mesh until peak pressure and focal position stabilize. These examples
represent a planar tank with a homogeneous fluid.

Additional studies
------------------

.. list-table::
   :header-rows: 1
   :widths: 31 69

   * - Example
     - Model and suggested comparison
   * - Silicon junction at equilibrium
     - Draw n-type layers in a p-type background. Compare the built-in
       voltage with the voltage drop across the depletion region. Both
       carrier populations obey Boltzmann statistics at equilibrium.
   * - Electron drift through a constriction
     - Change mobility in the patterned layers. Inspect electron
       concentration and current density under a prescribed linear bias.
       This single-carrier model excludes recombination and field feedback.
   * - Plasma sheath at a biased wall
     - Change the negative electrode bias. Inspect electrostatic screening
       with Boltzmann electrons and a fixed ion density. Ion acceleration
       and discharge kinetics are excluded.
   * - Porous filter cartridge
     - Compare Darcy discharge per unit depth and pressure drop as the
       inclusion permeability changes. The side walls block normal flow.
   * - Peltier cooling leg
     - Sweep current density to compare Peltier cooling and Joule heating
       in a constant-property leg with a prescribed cold load.
   * - Spacecraft radiator panel
     - Draw heat sources on a grey panel with one emitting face. Compare
       absorbed and radiated power at steady state.
   * - Normal shock in a nozzle
     - Inspect the pressure rise and Mach drop in choked ideal air.
       The quasi-one-dimensional solution uses a parabolic area profile
       and a prescribed shock position. The plot spans normalized duct
       height. Outlet pressure follows from the shock and area relations.
   * - Liquid tank sloshing
     - Change the standing-wave mode and compare the gravity-wave period.
       Playback shows linear dynamic pressure on a fixed rectangular mesh.
       Small amplitudes are required. Breaking waves are excluded.
   * - Notched shear fracture
     - Increase transverse displacement and examine the irreversible
       mode III damage field. Resolve the phase-field length scale. The
       reported area integrates damage across the section.
   * - Piezoelectric bimorph
     - Reverse the voltage on two oppositely strained layers clamped at
       the left face. The imposed thickness field drives transverse
       strain through the converse piezoelectric coefficient.
   * - Metal beyond yield
     - Inspect the reduced section of a tensile coupon under increasing
       load. J2 plasticity with linear isotropic hardening uses a radial
       return at each increment.
   * - Cyclic fatigue assessment
     - Inspect the blade root under fully reversed elastic loading. The
       Basquin life and linear damage ratio depend on the assumed strength,
       exponent and mesh. No mean stress correction is applied.

The structural gallery animations cycle the displayed displacement for
inspection. The colours show the solved field at the specified load.
For quantitative comparisons, check mesh convergence, input properties
and boundary assumptions independently of the numerical balance checks.
