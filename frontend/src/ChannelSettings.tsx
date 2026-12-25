import { Check, Choice, Group, NumberBox } from "./controls";
import { channelDefaults, type Project } from "./model";

export function ChannelSettings({project, edit, panel}: {project:Project;edit:(change:(p:Project)=>void)=>void;panel:string}) {
  const flow={...channelDefaults,...project.flow!};
  const update=(patch:Partial<typeof flow>)=>edit(p=>Object.assign(p.flow!,patch));
  if(panel==="Materials")return <Group name="Fluid">
    <NumberBox label="Density" value={flow.density} unit="kg/m³" min={1} max={30000} onChange={density=>update({density})}/>
    <NumberBox label="Viscosity" unit="mPa s" value={flow.viscosity} min={.01} max={1000} onChange={viscosity=>update({viscosity})}/>
    {flow.transport!=="none" && <NumberBox label={flow.transport==="heat"?"Thermal diffusivity":"Dye diffusivity"} value={flow.diffusivity} unit="mm²/s" min={.0001} max={10000} onChange={diffusivity=>update({diffusivity})}/>}
  </Group>;
  if(panel==="Study")return <Group name="Fluid flow">
    {!flow.turbulent && <Choice label="Flow regime" value={flow.steps?"startup":"steady"} choices={{steady:"Steady",startup:"Startup"}} onChange={value=>update({steps:value==="steady"?0:12})} help="Startup ramps the inlet from rest to full speed over the first half of the duration."/>}
    {!!flow.steps && <NumberBox label="Time steps" integer min={4} max={40} value={flow.steps} onChange={steps=>update({steps})}/>}
    {(!!flow.steps || !!flow.particles) && <NumberBox label="Duration" unit="ms" help="Observation time for particles and startup. Tracking steps adjust automatically to the solved speed." min={.0001} value={flow.duration} onChange={duration=>update({duration})}/>}
  </Group>;
  return <>
    <Group name="Channel" help="The fluid fills the background. Draw solid obstacles in Geometry. Keep the two ends open.">
      {(flow.turbulent || (!project.items.length && !flow.depth && !flow.steps && flow.transport==="none")) && <Choice label="Flow model" value={flow.turbulent?"turbulent":"laminar"} choices={{laminar:"Laminar",turbulent:"Turbulent"}} help="Turbulent uses a fully developed mean profile in a straight planar channel. Particle tracks exclude turbulent fluctuations." onChange={v=>update({turbulent:v==="turbulent"})}/>}
      {flow.turbulent ? <>
        <NumberBox label="Friction Re" value={flow.frictionRe} min={180} max={5200} help="Friction velocity times half-height divided by kinematic viscosity. This sets wall stress and the mean flow speed." onChange={frictionRe=>update({frictionRe})}/>
        <small>Steady mean flow · Smooth parallel walls</small>
      </> : <>
      <Choice label="Domain" value={flow.depth?"volume":"plane"} choices={{plane:"Planar",volume:"Finite depth"}} help="Sweep the drawing into a 3D duct. Results show the center plane and projected particle paths." onChange={v=>update({depth:v==="volume"?project.h*.6:0})}/>
      {!!flow.depth && <>
        <NumberBox label="Channel depth" unit="µm" min={.001} max={1e5} value={flow.depth} onChange={depth=>update({depth})}/>
        <Choice label="Depth intervals" choices={{2:"2",4:"4",6:"6",8:"8"}} value={String(flow.layers)} onChange={v=>update({layers:+v})}/>
      </>}
      <NumberBox label="Left inlet" help="Peak speed of the parabolic inlet profile." unit="mm/s" min={.001} max={200} value={flow.speed} onChange={speed=>update({speed})}/>
      <small>Right outlet · Free traction</small><br/><small>Walls and solids · No slip</small>
      </>}
    </Group>
    <Group name="Transport">
      {!flow.turbulent && <Choice label="Scalar" value={flow.transport} choices={{none:"None",heat:"Heat",dye:"Dye"}} help="Heat or dye travels with the fluid without changing its properties. Dye enters in the upper half." onChange={transport=>update({transport,diffusivity:transport==="dye"?.012:.143})}/>}
      {flow.transport==="heat" && <>
        <NumberBox label="Inlet temperature" unit="K" value={flow.inlet} min={1} max={5000} onChange={inlet=>update({inlet})}/>
        <NumberBox label="Wall temperature" unit="K" value={flow.wall} min={1} max={5000} onChange={wall=>update({wall})}/>
      </>}
      <Check label="Track particles" value={!!flow.particles} help="Release particles at the inlet. Marker size is illustrative. Set the observation time in Study." onChange={on=>update({particles:on?channelDefaults.particles:0})}/>
      {!!flow.particles && <>
        <NumberBox label="Particles" integer min={1} max={64} value={flow.particles} onChange={particles=>update({particles})}/>
        {flow.particles>1 && <NumberBox label="Band width" help="Percentage of inlet height covered by the sample." unit="%" fixedUnit min={1} max={99} value={flow.spread} onChange={spread=>update({spread})}/>}
        <NumberBox label="Band center" help="Offset from the channel center in percent of inlet height." unit="%" fixedUnit min={-49} max={49} value={flow.offset} onChange={offset=>update({offset})}/>
        <Choice label="Particle model" choices={{tracer:"Tracer",drag:"Stokes drag"}} value={flow.diameter?"drag":"tracer"} onChange={v=>update({diameter:v==="drag"?2:0,brownian:false})}/>
        {!!flow.diameter && <>
          <NumberBox label="Diameter" unit="µm" min={.01} max={100} value={flow.diameter} onChange={diameter=>update({diameter})}/>
          <NumberBox label="Particle density" unit="kg/m³" min={1} max={30000} value={flow.particleDensity} help="Settling includes gravity toward −y and buoyancy. Particle centers stop at walls." onChange={particleDensity=>update({particleDensity})}/>
          <Check label="Brownian motion" value={flow.brownian} help="Reproducible thermal diffusion at 293.15 K. Particles start 1% inside the channel." onChange={brownian=>update({brownian})}/>
        </>}
        {flow.particles>1 && <NumberBox label="Release window" value={flow.release} unit="%" fixedUnit min={0} max={90} help="Distribute releases evenly across this fraction of the observation time." onChange={release=>update({release})}/>}
        <NumberBox label="Detector" value={flow.detector} unit="%" fixedUnit min={2} max={99} help="Count the first downstream crossing at this fraction of channel length." onChange={detector=>update({detector})}/>
      </>}
    </Group>
  </>;
}
