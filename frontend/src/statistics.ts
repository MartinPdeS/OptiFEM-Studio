import { triangleArea, type Result } from "./model";
import type { VolumeResult } from "./solid";

// One-sided Fourier amplitudes for uniformly spaced probe histories in ns.
// Keep the Nyquist bin single-sided and remove DC before windowing.
export function spectrum(samples:number[],duration:number) {
  const count=samples.length;
  if(count<4 || !(duration>0)) return [];
  const mean=samples.reduce((sum,v)=>sum+v,0)/count;
  const signal=samples.map((v,i)=>(v-mean)*(1-Math.cos(2*Math.PI*i/count)));
  return Array.from({length:Math.floor(count/2)},(_,i)=>{
    const bin=i+1;
    let real=0,imag=0;
    for(let j=0;j<count;j++){
      const angle=2*Math.PI*j*bin/count;
      real+=signal[j]*Math.cos(angle);
      imag-=signal[j]*Math.sin(angle);
    }
    return {frequency:bin*(count-1)/(count*duration),amplitude:Math.hypot(real,imag)*(2*bin===count?1:2)/count};
  });
}

export function distribution(data:Result|VolumeResult,field:{values:number[];cellValues?:number[]}, count:16|32|64=32) {
  const values=new Float64Array(data.cells.length);
  const weights=new Float64Array(values.length);
  let min=Infinity,max=-Infinity,peak=0,total=0,square=0;
  for(let i=0;i<values.length;i++) {
    const sample="volumes" in data ? field.cellValues?.[i] ?? data.cells[i].reduce((sum,node)=>sum+field.values[node]/4,0) : field.values[i];
    const weight="volumes" in data ? data.volumes[i] : triangleArea(data,i);
    if(!Number.isFinite(sample) || !(weight>0)) continue;
    if(sample>max) {max=sample;peak=i}
    min=Math.min(min,sample);
    values[i]=sample;
    weights[i]=weight;
    total+=weight;
    square+=weight*sample*sample;
  }
  if(!total) return;
  const cell=data.cells[peak];
  const position=data.points[cell[0]].map((_,axis)=>cell.reduce<number>((sum,node)=>sum+data.points[node][axis]/cell.length,0));
  const bins=Array<number>(min===max?1:count).fill(0);
  for(let i=0;i<values.length;i++) if(weights[i]){
    const index=min===max?0:Math.min(bins.length-1,Math.floor((values[i]-min)/(max-min)*bins.length));
    bins[index]+=weights[i]/total;
  }
  // Weighted empirical quantiles use the first value reaching each mass fraction.
  const order=Uint32Array.from(values,(_,i)=>i).sort((a,b)=>values[a]-values[b]);
  const quantiles:number[]=[];
  const levels=[.05,.5,.95];
  let sum=0;
  for(const i of order) {
    sum+=weights[i];
    while(quantiles.length<levels.length && sum>=levels[quantiles.length]*total) quantiles.push(values[i]);
    if(quantiles.length===levels.length) break;
  }
  return {min,max,rms:Math.sqrt(square/total),position,bins,quantiles,total,values,weights};
}

// exp(-i omega t) with ordered x,y axes. Positive S3 rotates x toward y.
export function polarization(xr:number,xi:number,yr:number,yi:number) {
  const xx=xr*xr+xi*xi, yy=yr*yr+yi*yi;
  const intensity=xx+yy;
  if(!intensity)return;
  const q=(xx-yy)/intensity, u=2*(xr*yr+xi*yi)/intensity, v=2*(xr*yi-xi*yr)/intensity;
  const azimuth=Math.hypot(q,u)<1e-10 ? undefined : Math.atan2(u,q)*90/Math.PI;
  const ellipticity=Math.asin(Math.max(-1,Math.min(1,v)))*90/Math.PI;
  const orbit=Array.from({length:97},(_,i)=>{
    const phase=i*Math.PI/48;
    return [xr*Math.cos(phase)+xi*Math.sin(phase),yr*Math.cos(phase)+yi*Math.sin(phase)];
  });
  return {orbit,azimuth,ellipticity,q,u,v,intensity};
}
