import { Promote } from "./bench";
import { Options } from "./options";
import { useState } from "react";
import { prepare } from "./project3";
import type { Volume } from "./solid";

export function Bindings({ model, apply, initial = -1 }: { initial?: number; model: Volume; apply: (v: Volume) => void }) {
  const [draft, set] = useState(() => structuredClone(model)),
    [error, fail] = useState("");
  const [selected, choose] = useState(model.items[initial] ? initial : -1);
  const item = draft.items[selected],
    target = item ?? draft;
  const round = item && (item.kind === "sphere" || item.kind === "cylinder");
  return (
    <>
      <textarea
        aria-label="Volume parameters" data-help="Define one length per line. Use names or expressions to drive dimensions."
        placeholder={"pitch = 500 nm\nwidth = pitch / 2"}
        rows={4}
        maxLength={4096}
        value={draft.parameters ?? ""}
        onChange={(e) => set({ ...draft, parameters: e.target.value })}
      />
      <Options label="Binding target" value={selected} onPick={(nextValue) => choose(Number(nextValue))}>
        <option value={-1}>Domain</option>
        {draft.items.map((body, i) => (
          <option key={i} value={i}>
            {body.name}
          </option>
        ))}
      </Options>
      {["x", "y", "z"].map((axis, i) =>
        round && (i === 1 || (i === 2 && item.kind === "sphere")) ? null : (
          <label key={axis} data-help="Use a name or expression to drive this size. Clear the binding to edit the value directly.">
            {round && i === 0 ? "Diameter" : "Size " + axis}
            <input
              aria-label={"Size expression " + axis}
              placeholder={target.size[i] + " µm"}
              value={target.bindings?.[i] ?? ""}
              maxLength={180}
              onChange={(e) => {
                const next = structuredClone(draft);
                const body = next.items[selected] ?? next;
                (body.bindings ??= ["", "", ""])[i] = e.target.value;
                set(next);
              }}
            />
          </label>
        ),
      )}
      {item && ["x", "y", "z"].map((axis,i) => (
        <label key={axis}>Center {axis}
          <input aria-label={"Center expression " + axis} maxLength={180} placeholder={item.center[i] + " µm"}
            value={item.centerBindings?.[i] ?? ""} onChange={event => {
              const next = structuredClone(draft);
              (next.items[selected].centerBindings ??= ["", "", ""])[i] = event.target.value;
              set(next);
            }}/>
        </label>
      ))}
      <Promote
        values={target.size.map((value, axis) => ({
          value, axis, name: round ? (axis === 0 ? "diameter" : "depth") : "size" + "XYZ"[axis],
        })).filter(({ axis }) => !target.bindings?.[axis] && (!round || axis === 0 || (axis === 2 && item.kind === "cylinder")))}
        source={draft.parameters ?? ""}
        onError={fail}
        apply={(text, name, axis) => {
          const next = structuredClone(draft);
          next.parameters = text;
          const body = next.items[selected] ?? next;
          (body.bindings ??= ["", "", ""])[axis] = name;
          set(next);
          fail("");
        }}
      />
      {error && <p role="alert">{error}</p>}
      <button
        type="button"
        onClick={() => {
          try {
            apply(prepare(draft));
            fail("");
          } catch (e) {
            fail((e as Error).message);
          }
        }}
      >
        Apply parameters
      </button>
    </>
  );
}
