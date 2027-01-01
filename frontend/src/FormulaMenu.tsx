const templates = [
  ["hypot","Complex magnitude · real, imaginary",2],
  ["phase","Phase in radians · real, imaginary",2],
  ["norm","Vector magnitude · x, y, z",3],
  ["dot","Dot product · ax, ay, az, bx, by, bz",6],
  ["mises","Von Mises · xx, yy, zz, xy, yz, zx",6],
] as const;

export function FormulaMenu({count,choose,volume}:{count:number;volume:boolean;choose:(expression:string)=>void}) {
  return <label>Formula
    <select value="" onChange={event=>choose(event.target.value)} style={{minWidth:0,maxWidth:"100%"}}>
      <option disabled value="">Replace expression…</option>
      {templates.map(([name,label,size])=><option key={name} disabled={size>count}
        value={name+"("+Array.from({length:size},(_,i)=>"f"+(i+1)).join(", ")+")"}>
        {label}
      </option>)}
      {volume&&<optgroup label="Linear tetrahedra · per metre">
        <option value="grad(f1)">Gradient magnitude</option>
        {["x","y","z"].map(axis=><option key={axis} value={"d"+axis+"(f1)"}>Derivative along {axis}</option>)}
        <option disabled={count<3} value="div(f1, f2, f3)">Divergence</option>
        {["x","y","z"].map(axis=><option disabled={count<3} key={axis} value={"curl"+axis+"(f1, f2, f3)"}>Curl along {axis}</option>)}
      </optgroup>}
    </select>
  </label>
}
