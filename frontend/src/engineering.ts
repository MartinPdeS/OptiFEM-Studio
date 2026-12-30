import type { Project, Result } from "./model";
import type { Model } from "./geometry";

export function wakeReading(project: Project, channel: Result["channel"], mesh: Pick<Result,"points"|"cells">) {
  const post = project.items[0];
  if (!project.flow?.wake || project.items.length !== 1 || post.kind !== "circle" || !channel?.frames.length) return;
  // Sample transverse velocity on the wake centerline, up to four diameters downstream.
  const x = post.x + Math.min(4 * post.w, (project.w / 2 - post.x) * .75);
  let nearest = Infinity, at = -1;
  mesh.cells.forEach((cell, i) => {
    const [a,b,c] = cell.map(id => mesh.points[id]);
    const cx = (a[0]+b[0]+c[0])/3, cy = (a[1]+b[1]+c[1])/3;
    const distance = (cx-x)**2 + (cy-post.y)**2;
    if (cx > post.x + post.w/2 && distance < nearest) { nearest = distance; at = i; }
  });
  if(channel.frames.length>1024 || !(channel.duration>0))return;
  const samples = channel.frames.map(frame => frame[0]?.planar?.[at]?.[1] ?? NaN);
  if (!samples.every(Number.isFinite) || nearest > post.w**2) return {warning:"No resolved downstream sample. Check clearance and grid spacing."};
  const mean = samples.reduce((sum,v)=>sum+v,0)/samples.length;
  const crossings: number[] = [];
  for (let i=1;i<samples.length;i++)
    if (samples[i-1] <= mean && samples[i] > mean)
      crossings.push(i-1+(mean-samples[i-1])/(samples[i]-samples[i-1]));
  if (Math.max(...samples)-Math.min(...samples) < project.flow.speed*.01)
    return {warning:"Weak crossflow. Check the inlet speed and whether a wake has developed."};
  if (crossings.length < 3) return {warning:"Fewer than two complete cycles. Try a longer recording."};
  const frames = (crossings.at(-1)!-crossings[0])/(crossings.length-1);
  if (frames < 5) return {warning:"Fewer than five frames per cycle. Shorten the recording to sample faster."};
  if (crossings.slice(1).some((t,i)=>Math.abs(t-crossings[i]-frames)>.2*frames))
    return {warning:"Cycle lengths vary by over 20%. Check the recording window and mesh."};
  const hz = 1000*(samples.length-1)/(frames*channel.duration);
  return {hz, strouhal:hz * post.w / (1000*project.flow.speed), cycles:crossings.length-1};
}

export function resonance(samples: [number,number][], dip?: boolean) {
  const sorted = [...samples].sort((a,b)=>a[0]-b[0]);
  const x = sorted.map(row=>row[0]), power = sorted.map(row=>row[1]);
  if (x.length < 5 || sorted.some(([v,p],i)=> !Number.isFinite(v) || !Number.isFinite(p) || v<=0 || v===x[i-1]))
    return "Use at least five distinct wavelengths to measure a linewidth.";
  const background = (power[0]+power.at(-1)!)/2;
  const minimum = dip ?? (background-Math.min(...power)>Math.max(...power)-background);
  const y = power.map(v=>minimum?-v:v);
  const peak = y.indexOf(Math.max(...y));
  const baseline = (y[0]+y.at(-1)!)/2;
  const height = y[peak]-baseline;
  if (!peak || peak===x.length-1 || height<=1e-6*Math.max(1e-15,...y.map(Math.abs))) return "No interior resonance. Extend the sweep around a peak or dip.";
  if (Math.abs(y[0]-y.at(-1)!) > height*.25) return "Sweep endpoints differ. Extend the range to a flat baseline.";
  const half = baseline + height/2;
  const crossings: number[] = [];
  for (let i=1;i<x.length;i++)
    if ((y[i-1]>half)!==(y[i]>half))
      crossings.push(x[i-1]+(x[i]-x[i-1])*(half-y[i-1])/(y[i]-y[i-1]));
  if (crossings.length!==2) return "Isolate one resonance before estimating Q.";
  const width = crossings[1]-crossings[0];
  if (x.filter(v=>v>=crossings[0] && v<=crossings[1]).length < 3)
    return "Too few samples across the linewidth. Narrow the sweep or add samples.";
  return {center:x[peak],width,q:x[peak]/width,minimum};
}

export type Stage = {index:number; from:string; loop?:boolean};
export function stages(model:Model, fields:{name:string}[]) {
  const path:Stage[]=[];
  if(model.equations) return path;
  const add=(name:string,from:string,loop=false)=>{
    const index=fields.findIndex(f=>f.name===name);
    if(index>=0)path.push({index,from,loop});
  };
  if(model.format===2 && model.flow) return path;
  if(model.format===3 && model.physics==="scattering" && model.irradiance!==undefined){
    add("|E total|","Incident light");
    add("Absorbed power density","Optical loss");
    add("Temperature","Heat transfer");
    add("Displacement","Thermal expansion");
    add("Index shift","Feedback to optical field",true);
  } else {
    const joule = model.format===3 ? model.physics==="joule" :
      model.physics.electric==="current" && model.physics.heat && model.coupling?.joule!==false;
    if(model.format===3 && model.ac) {
      add("Potential amplitude","Peak voltage");
      add("Current density RMS","AC conduction");
      add("Cycle-averaged heating","Conductive and dielectric losses");
    } else if(joule) {
      add("Potential","Applied bias");
      add("Joule heating","Electrical dissipation");
    }
    if(model.format===3 && model.deposition) add("Imported heating","External source");

    const thermal = model.format===3 || model.coupling?.thermal!==false;
    if(joule || thermal) add("Temperature",joule && model.feedback!=null?"Resistivity feedback":"Heat transfer",joule && model.feedback!=null);
    if(model.format===3) {
      add("Displacement",model.structural?.pressure !== undefined ? "Thermal expansion and pressure" : "Thermal expansion");
      add("Von Mises stress","Elastic response");
    }
    if(model.format===2 && model.physics.optical){
      if(model.coupling?.pockels!==false && [model.bg,...model.items.map(s=>s.mat)].some(m=>m.r))
        add("Electric field","Electro-optic input");
      const mode=fields.find(f=>f.name.endsWith("· |E|²"));
      const inputs = [thermal && model.physics.heat && "Thermo-optic", path.some(s=>fields[s.index].name==="Electric field") && "Pockels"].filter(Boolean);
      if(mode && inputs.length) add(mode.name,inputs.join(" + "));
      else if(!joule) return [];
    }
  }
  return path.length>1 ? path : [];
}
