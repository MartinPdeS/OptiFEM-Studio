import { decimalInput, decimalValue } from "./decimal";
import type { Vec } from "./solid";
import { useState } from "react";
export function PlaneControl({ normal, set }: { normal?: Vec; set: (n?: Vec) => void }) {
  const [direction, edit] = useState<Vec>(normal ?? [1, 1, 1]);
  const length = Math.hypot(...direction);
  return (
    <div>
      <label>
        Oblique plane
        <input
          type="checkbox"
          checked={!!normal}
          disabled={!normal && !length}
          onChange={(e) => set(e.target.checked ? (direction.map((n) => n / length) as Vec) : undefined)}
        />
      </label>
      {normal && (
        <>
          <div style={{ display: "flex", gap: 3 }}>
            {direction.map((n, i) => (
              <input
                key={i}
                style={{ width: "31%" }}
                aria-label={"Normal " + "xyz"[i]}
                {...decimalInput}
                defaultValue={n}
                onBlur={(e) => {
                  e.currentTarget.value = String(n);
                }}
                onChange={(e) => {
                  const value = decimalValue(e.currentTarget.value);
                  if (!Number.isFinite(value)) return;
                  const vec = direction.slice() as Vec;
                  vec[i] = value;
                  edit(vec);
                  const norm = Math.hypot(...vec);
                  if (norm && Number.isFinite(norm)) set(vec.map((x) => x / norm) as Vec);
                }}
              />
            ))}
          </div>
          <small>{length ? "Normal x, y, z · drag the position slider" : "Enter a nonzero normal to update."}</small>
        </>
      )}
    </div>
  );
}
