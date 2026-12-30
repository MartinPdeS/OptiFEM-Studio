import type { Vec } from "./solid";
export function CropControl({ bounds, size, set }: {
  bounds: import("./tetra").Crop;
  size: Vec;
  set: (bounds: import("./tetra").Crop) => void;
}) {
  return <div className="crop-controls">
    {size.map((length, axis) => (
      <div key={axis}>
        <strong>{"XYZ"[axis]}</strong>
        <span>{+(length*bounds[0][axis]).toPrecision(4)} … {+(length*bounds[1][axis]).toPrecision(4)} µm</span>
        {bounds.map((corner, side) => (
          <input type="range" key={side} aria-label={"XYZ"[axis] + (side ? " maximum" : " minimum")}
            min={-50} max={50} step={1} value={Math.round(100*corner[axis])}
            onChange={event => {
              const next = structuredClone(bounds);
              const value = Number(event.target.value)/100;
              next[side][axis] = side ? Math.max(value, bounds[0][axis]+0.01) : Math.min(value, bounds[1][axis]-0.01);
              set(next);
            }}/>
        ))}
      </div>
    ))}
    <button onClick={()=>set([[-.5,-.5,-.5],[.5,.5,.5]])}>Reset bounds</button>
  </div>;
}
