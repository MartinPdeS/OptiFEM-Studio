import { Check, Choice, Group, NumberBox } from "./controls";
import { channelDefaults, type Project } from "./model";

export function ChannelSettings({project, edit, panel}: {project:Project;edit:(change:(p:Project)=>void)=>void;panel:string}) {
  const flow={...channelDefaults,...project.flow!};
  const update=(patch:Partial<typeof flow>)=>edit(p=>{
    const next=Object.assign(p.flow!,patch);
    if(next.wake || next.turbulent || next.depth || next.steps || next.focusing) next.bodyForces=false;
    if(next.wake || next.turbulent || (["smagorinsky","wale"].includes(next.closure) && (!next.steps || !next.depth))) next.closure="newtonian";
  });
  if(panel==="Materials")return <Group name="Fluid">
    <NumberBox label="Density" help="Mass per unit volume. At fixed viscosity and speed, a denser fluid has a higher Reynolds number." value={flow.density} unit="kg/m³" min={1} max={30000} onChange={density=>update({density})}/>
    <NumberBox label={flow.closure==="carreau"?"Zero-shear viscosity":"Viscosity"} help="Dynamic viscosity measures resistance to shear. Higher viscosity damps velocity differences and can suppress vortices." unit="mPa s" value={flow.viscosity} min={.01} max={1000} onChange={viscosity=>update({viscosity})}/>
    {!flow.wake && !flow.turbulent && <>
      <Choice label="Viscosity model" value={flow.closure} choices={{newtonian:"Constant",carreau:"Carreau",mixing_length:"Mixing length",...(flow.depth && flow.steps?{smagorinsky:"LES · Smagorinsky",wale:"LES · WALE"}:{})}} help="Carreau models shear thinning. Mixing length estimates turbulent mean stress. LES requires finite depth and startup time steps." onChange={closure=>update({closure})}/>
      {flow.closure==="carreau" && <>
        <NumberBox label="Relaxation time" unit="ms" min={.001} max={1e6} value={flow.relaxation} onChange={relaxation=>update({relaxation})}/>
        <NumberBox label="Flow index" min={.01} max={1} value={flow.index} help="One gives constant viscosity. Smaller values increase shear thinning. The high-shear viscosity limit is zero." onChange={index=>update({index})}/>
      </>}
      {flow.closure==="mixing_length" && <NumberBox label="Mixing length" unit="µm" min={.001} max={1e5} value={flow.mixLength} onChange={mixLength=>update({mixLength})}/>}
      {flow.closure==="wale" && <NumberBox label="WALE constant" min={.001} max={1} value={flow.wale} help="Wall-adapting local eddy viscosity uses the full velocity gradient. Refine both mesh and time step to check resolved flow." onChange={wale=>update({wale})}/>}
      {flow.closure==="smagorinsky" && <NumberBox label="Smagorinsky constant" min={.001} max={1} value={flow.smagorinsky} onChange={smagorinsky=>update({smagorinsky})}/>}
    </>}
    {flow.transport!=="none" && <NumberBox label={flow.transport==="heat"?"Thermal diffusivity":"Dye diffusivity"} value={flow.diffusivity} unit="mm²/s" min={.0001} max={10000} onChange={diffusivity=>update({diffusivity})}/>}
  </Group>;
  if(panel==="Study")return <Group name="Fluid flow">
    {!flow.focusing && !flow.turbulent && !flow.wake && <Choice label="Flow regime" value={flow.steps?"startup":"steady"} choices={{steady:"Steady",startup:"Startup"}} onChange={value=>update({steps:value==="steady"?0:12})} help="Startup ramps the inlet from rest to full speed over the first half of the duration."/>}
    {!!flow.steps && <NumberBox label="Time steps" integer min={4} max={40} value={flow.steps} onChange={steps=>update({steps})}/>}
    {(flow.wake || !!flow.steps || !!flow.particles) && <NumberBox label="Duration" unit="ms" help={flow.wake?"Sets the time span of 25 saved frames after warm-up. Longer windows show more cycles with less detail per cycle.":"Observation time for particles and startup. Tracking steps adjust automatically to the solved speed."} min={.0001} value={flow.duration} onChange={duration=>update({duration})}/>}
  </Group>;
  return <>
    <Group name="Channel" help={flow.turbulent ? "Mean flow assumes smooth parallel walls and no obstacles. Choose Wake for changing vortices around solids." : "The fluid fills the background. Draw solid obstacles in Geometry. Keep the two ends open."}>
      {!flow.depth && !flow.steps && flow.transport==="none" && <Choice label="Flow model"
        value={flow.wake?"wake":flow.turbulent?"turbulent":"laminar"}
        choices={project.items.length && !flow.turbulent ? {laminar:"Finite element",wake:"Wake"} : {laminar:"Finite element",turbulent:"Turbulent mean",wake:"Wake"}}
        help="Wake resolves changing vortices on a planar lattice. Turbulent mean uses a steady profile in an empty channel."
        onChange={v=>update({turbulent:v==="turbulent",wake:v==="wake"})}/>}
      {flow.turbulent ? <>
        <Choice label="Turbulence" value={flow.turbulence} choices={{cess:"Cess",sst:"k–ω SST"}} help="SST solves the kinetic energy and specific dissipation profiles across a fully developed channel." onChange={turbulence=>update({turbulence})}/>
        <NumberBox label="Friction Re" value={flow.frictionRe} min={180} max={5200} help="Friction velocity times half-height divided by kinematic viscosity. This sets wall stress and the mean flow speed." onChange={frictionRe=>update({frictionRe})}/>
        <small>Steady mean flow · No instantaneous eddies</small>
      </> : <>
      {!flow.wake && !flow.focusing && <Choice label="Domain" value={flow.depth?"volume":"plane"} choices={{plane:"Planar",volume:"Finite depth"}} help="Sweep the drawing into a 3D duct. Results show the center plane and projected particle paths." onChange={v=>update({depth:v==="volume"?project.h*.6:0})}/>}
      {!!flow.depth && <>
        <NumberBox label="Channel depth" unit="µm" min={.001} max={1e5} value={flow.depth} onChange={depth=>update({depth})}/>
        <Choice label="Depth intervals" choices={{2:"2",4:"4",6:"6",8:"8"}} value={String(flow.layers)} onChange={v=>update({layers:+v})}/>
      </>}
      {!flow.wake && !flow.depth && !flow.steps && !flow.focusing && <Check label="Measure drag and lift"
        value={flow.bodyForces} onChange={bodyForces=>update({bodyForces})}
        help="Total force on all enclosed solids per metre of span. Positive lift points up. The section drag coefficient uses peak inlet speed and overall obstacle height. Keep a gap to every wall."/>}
      {!flow.wake && <Check label="Sheath focusing" value={flow.focusing}
        help="Use finite depth and steady flow. Leave one opening on each edge for the sample, opposed sheath streams and outlet."
        onChange={on=>update(on ? {focusing:true,depth:flow.depth||50,steps:0,transport:"none",
          sampleRate:flow.sampleRate,lowerSheath:flow.lowerSheath,upperSheath:flow.upperSheath} : {focusing:false})}/>}
      {flow.focusing ? <>
        <NumberBox label="Sample flow" value={flow.sampleRate} unit="nL/s" min={.001} max={1000} onChange={sampleRate=>update({sampleRate})}/>
        <NumberBox label="Upper sheath" value={flow.upperSheath} unit="nL/s" min={0} max={1000} onChange={upperSheath=>update({upperSheath})}/>
        <NumberBox label="Lower sheath" value={flow.lowerSheath} unit="nL/s" min={0} max={1000} onChange={lowerSheath=>update({lowerSheath})}/>
        <small>Left sample · Teal sheath paths · Right outlet</small>
        <small>Expected outlet {(flow.sampleRate+flow.upperSheath+flow.lowerSheath).toPrecision(4)} nL/s</small>
      </> : <NumberBox label="Left inlet" help="Speed at the channel center. It falls to zero at both walls. Increasing it raises the Reynolds number." unit="mm/s" min={.001} max={200} value={flow.speed} onChange={speed=>update({speed})}/>}
      <small data-field="Right outlet">{flow.wake ? "2D wake · Extrapolated outlet" : "Right outlet · Free traction"}</small><br/><small>Walls and solids · No slip</small>
      </>}
    </Group>
    <Group name="Transport">
      {flow.turbulent && <>
        <Check label="Wall heat transfer" value={flow.wallHeating} help="Thermally developed mean flow with equal heat flux on both walls. Properties stay constant." onChange={wallHeating=>update({wallHeating})}/>
        {flow.wallHeating && <>
          <NumberBox label="Inlet bulk" unit="K" value={flow.inlet} min={1} max={5000} onChange={inlet=>update({inlet})}/>
          <NumberBox label="Wall flux" unit="W/m²" value={flow.wallFlux} min={-1e9} max={1e9} help="Positive heats the fluid. Negative cools it." onChange={wallFlux=>update({wallFlux})}/>
          <NumberBox label="Specific heat" unit="J/kg K" value={flow.specificHeat} min={1} max={1e6} onChange={specificHeat=>update({specificHeat})}/>
          <NumberBox label="Conductivity" unit="W/m K" value={flow.fluidK} min={.001} max={1e4} onChange={fluidK=>update({fluidK})}/>
          <NumberBox label="Turbulent Pr" value={flow.eddyPr} min={.1} max={5} onChange={eddyPr=>update({eddyPr})}/>
          <small>Compare the outlet wall and bulk temperatures in Results. Nusselt uses twice the full gap as hydraulic diameter.</small>
        </>}
      </>}
      {!flow.focusing && !flow.turbulent && !flow.wake && <Choice label="Scalar" value={flow.transport} choices={{none:"None",heat:"Heat",dye:"Dye"}} help="Heat or dye travels with the fluid without changing its properties. Dye enters in the upper half." onChange={transport=>update({transport,diffusivity:transport==="dye"?.012:.143})}/>}
      {flow.transport==="heat" && <>
        <NumberBox label="Inlet temperature" unit="K" value={flow.inlet} min={1} max={5000} onChange={inlet=>update({inlet})}/>
        <NumberBox label="Wall temperature" unit="K" value={flow.wall} min={1} max={5000} onChange={wall=>update({wall})}/>
      </>}
      {flow.focusing && <small>At least two sample particles must all reach the detector to report span and center. Extend Duration if crossings are missing.</small>}
      <Check label="Track particles" value={!!flow.particles} help="Release particles at the inlet. Marker size is illustrative. Set the observation time in Study." onChange={on=>update({particles:on?channelDefaults.particles:0})}/>
      {!!flow.particles && <>
        <NumberBox label="Particles" help="More particles sample more paths without changing the solved fluid velocity." integer min={1} max={64} value={flow.particles} onChange={particles=>update({particles})}/>
        {flow.particles>1 && <NumberBox label="Band width" help="Percentage of inlet height covered by the sample." unit="%" fixedUnit min={1} max={99} value={flow.spread} onChange={spread=>update({spread})}/>}
        {!!flow.depth && flow.particles>1 && <NumberBox label="Depth spread" unit="%" fixedUnit min={0} max={99} value={flow.depthSpread} help="Distribute releases across the channel depth. Zero injects at the midplane." onChange={depthSpread=>update({depthSpread})}/>}
        <NumberBox label="Band center" help="Offset from the channel center in percent of inlet height." unit="%" fixedUnit min={-49} max={49} value={flow.offset} onChange={offset=>update({offset})}/>
        <Choice label="Particle model" choices={{tracer:"Tracer",drag:"Stokes drag"}} value={flow.diameter?"drag":"tracer"} onChange={v=>update({diameter:v==="drag"?2:0,brownian:false})}/>
        {!!flow.diameter && <>
          <NumberBox label="Diameter" unit="µm" min={.01} max={100} value={flow.diameter} onChange={diameter=>update({diameter})}/>
          {flow.particles>1 && <NumberBox label="Diameter CV" unit="%" fixedUnit min={0} max={80} help="Coefficient of variation of a reproducible lognormal sample. Diameter is the population mean." value={flow.diameterCV} onChange={diameterCV=>update({diameterCV})}/>}
          <Choice label="Manipulation" value={flow.forcing} choices={{none:"None",acoustic:"Standing wave",dep:"DEP gradient",helmholtz:"Acoustic field",electrodes:"DEP electrodes"}} onChange={forcing=>update({forcing})}/>
          {flow.forcing==="acoustic" && <>
            <NumberBox label="Acoustic energy" unit="J/m³" min={0} max={10000} value={flow.energy} onChange={energy=>update({energy})}/>
            <NumberBox label="Contrast" min={-2} max={2} value={flow.contrast} help="Positive contrast focuses particles at the center pressure node of a transverse half-wave." onChange={contrast=>update({contrast})}/>
          </>}
          {flow.forcing==="helmholtz" && <>
            <NumberBox label="Frequency" unit="MHz" min={.001} max={100} value={flow.frequency} onChange={frequency=>update({frequency})}/>
            <NumberBox label="Sound speed" unit="m/s" min={100} max={5000} value={flow.sound} onChange={sound=>update({sound})}/>
            <NumberBox label="Pressure" help="Peak pressure on the lower wall. Other walls are rigid. Match particle and fluid densities." unit="kPa" min={0} max={10000} value={flow.drivePressure} onChange={drivePressure=>update({drivePressure})}/>
            <NumberBox label="Compressibility contrast" min={-2} max={1} value={flow.compressibility} onChange={compressibility=>update({compressibility})}/>
          </>}
          {flow.forcing==="electrodes" && <NumberBox label="RMS voltage" help="Lower center pad against a grounded top wall. Refine near pad edges." unit="V" min={0} max={1000} value={flow.driveVoltage} onChange={driveVoltage=>update({driveVoltage})}/>}
          {(flow.forcing==="dep"||flow.forcing==="electrodes") && <>
            {flow.forcing==="dep" && <NumberBox label="Gradient of E²" unit="V²/m³" value={flow.gradient} help="Prescribed signed Y gradient of squared RMS field. This does not solve the electrodes." onChange={gradient=>update({gradient})}/> }
            <NumberBox label="Relative permittivity" value={flow.relativeEps} min={1} max={1000} onChange={relativeEps=>update({relativeEps})}/>
            <NumberBox label="CM factor" value={flow.factor} min={-.5} max={1} help="Real part of the Clausius–Mossotti factor at the drive frequency." onChange={factor=>update({factor})}/>
          </>}
          <NumberBox label="Particle density" unit="kg/m³" min={1} max={30000} value={flow.particleDensity} help="Settling includes gravity toward −y and buoyancy. Particle centers stop at walls." onChange={particleDensity=>update({particleDensity})}/>
          <Check label="Brownian motion" value={flow.brownian} help="Reproducible thermal diffusion at 293.15 K. Particles start 1% inside the channel." onChange={brownian=>update({brownian})}/>
        </>}
        {flow.particles>1 && <NumberBox label="Release window" value={flow.release} unit="%" fixedUnit min={0} max={90} help="Distribute releases evenly across this fraction of the observation time." onChange={release=>update({release})}/>}
        <NumberBox label="Detector" value={flow.detector} unit="%" fixedUnit min={2} max={99} help="Count the first downstream crossing at this fraction of channel length." onChange={detector=>update({detector})}/>
      </>}
    </Group>
  </>;
}
