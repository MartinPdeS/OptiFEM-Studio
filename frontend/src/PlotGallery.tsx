import { useId } from "react";
import { palettes, type Palette } from "./fieldScale";
import { formatQuantity } from "./quantities";
import { usePrecision } from "./displayPrecision";

// Schematic examples of each representation. Use the same palette as the active field.
export function PlotIcon({ label, palette }: { label: string; palette: Palette }) {
  const id = useId().replace(/:/g, "");
  const colors = palettes[palette];
  const fill = "url(#" + id + ")";
  const radial = "url(#" + id + "r)";
  const cube = <path stroke="currentColor" opacity=".65" d="M7 16 32 4 57 16 57 39 32 52 7 39Z M7 16 32 29 57 16 M32 29V52"/>;
  const stops = colors.map((_, i) => <stop key={i} offset={i / (colors.length - 1)} stopColor={colors[colors.length - 1 - i]}/>);
  return <svg className="plot-icon" aria-hidden="true" viewBox="0 0 64 56" fill="none" strokeLinejoin="round" strokeLinecap="round">
    <defs>
      <linearGradient id={id} x2="0" y2="1">{stops}</linearGradient>
      <radialGradient id={id+"r"}>{stops}</radialGradient>
    </defs>
    {label==="Far field" && <>
      <path d="M5 33H60M26 5V51" stroke="currentColor" opacity=".45"/>
      <path d="M26 33C-1 48 4 14 26 33C28 4 61 4 58 22C55 38 39 42 26 33Z" fill={radial} stroke="#fff9"/>
      <path d="M26 33Q52 2 58 22M26 33Q55 38 58 22M35 14Q51 19 47 36" stroke="#fff9"/>
    </>}
    {label==="Surface" && <>
      <path fill={fill} d="M7 16 32 4 57 16 57 39 32 52 7 39Z"/>
      <path fill={colors.at(-1)} d="M7 16 32 4 57 16 32 29Z"/>
      <path fill="#160d32" opacity=".24" d="M32 29 57 16 57 39 32 52Z"/>
      <path stroke="#fff9" d="M7 23 32 36 57 23M7 30 32 43 57 30"/>
    </>}
    {label==="Slice" && <>{cube}
      <path fill={radial} stroke="#fffc" d="M4 28 32 14 60 28 32 42Z"/>
      <path stroke="#fffd" d="M10 31Q30 12 55 31M16 34Q30 21 49 34M21 37Q30 28 42 37"/>
    </>}
    {label==="Clip" && <>
      <path fill={fill} d="M7 16 32 4 57 16V39L45 46V22L32 16 20 23V46L7 39Z"/>
      <path fill={colors.at(-1)} d="M7 16 32 4 57 16 45 22 32 16 20 23Z"/>
      <path fill={fill} d="M20 23 32 16 32 40 20 46Z"/>
      <path fill={fill} opacity=".55" d="M32 16 45 22 45 46 32 40Z"/>
    </>}
    {label==="Isosurface" && <>
      <path fill={fill} d="M10 34C4 25 15 13 27 19S44 0 52 18 42 45 37 39 21 52 10 34Z"/>
      <path stroke="#fff9" d="M12 29C15 16 32 33 38 20S53 16 51 24M15 37C22 23 29 38 42 26"/>
    </>}
    {label==="Volume" && <>
      <ellipse cx="32" cy="28" rx="26" ry="23" fill={radial} opacity=".65"/>
      <circle cx="37" cy="21" r="19" fill={radial} opacity=".85"/>{cube}
    </>}
    {label==="Map" && <>
      <rect x="6" y="7" width="52" height="42" rx="3" fill={radial}/>
      {[7,14,21].map(r=><ellipse key={r} cx="32" cy="28" rx={r*1.14} ry={r*.86} stroke="#fffa"/>)}
    </>}
    {label==="Vectors" && [13,32,51].map((x,i)=>[12,28,44].map((y,j)=>
      <path key={y} transform={`translate(${x} ${y}) rotate(${(i+j)*22-50})`} stroke={colors.at(-2-i%2)} strokeWidth="2" d="M-7 0H7M3 -4 7 0 3 4"/>))}
    {(label==="Streamlines"||label==="3D paths") && <>{cube}
      {[0,1,2,3,4,5].map(i=><path key={i} transform={"translate(0 "+(i*4)+")"} stroke={fill} strokeWidth="2" d="M6 22 C21 29 26 -6 56 13"/>)}
    </>}
    {label==="Deformation" && [0,1,2,3,4].map(i=><path key={i} transform={"translate(0 "+(i*3)+")"} stroke={fill} strokeWidth="1.7" d="M7 17 Q30 37 57 11 L47 25 Q28 46 7 17"/>)}
    {label==="Wavefield" && [0,1,2,3,4].map(i=><path key={i} transform={"translate(0 "+(i*6)+")"} stroke={fill} strokeWidth="1.8" d="M6 16 Q12 2 19 16 T32 16 T45 16 T58 16"/>)}
  </svg>;
}

export function PlotRange({ name, unit, low, high, palette, manual, mapping }: {
  name:string; unit:string; low:number; high:number; palette:Palette; manual:boolean; mapping:string;
}) {
  const precision = usePrecision();
  return <span className="range-summary">
    <span><strong>{name} range</strong><small>{manual ? "Manual" : "Auto"} · {mapping}</small></span>
    <span className="range-gradient" style={{ background:"linear-gradient(90deg,"+palettes[palette].join(",")+")" }}/>
    <span><span>{formatQuantity(low,unit,precision)}</span><span>{formatQuantity(high,unit,precision)}</span></span>
  </span>;
}
