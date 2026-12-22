import { useState } from "react";
import { prepare } from "./project3";
import type { Volume } from "./solid";

export function Bindings({ model, apply }: { model: Volume; apply: (v: Volume) => void }) {
  const [draft, set] = useState(() => structuredClone(model)),
    [error, fail] = useState("");
  const [selected, choose] = useState(-1);
  const item = draft.items[selected],
    target = item ?? draft;
  const round = item && (item.kind === "sphere" || item.kind === "cylinder");
  return (
    <details>
      <summary>Global parameters</summary>
      <p>One length per line. Use a name or expression to drive a size. Clear a binding to edit its value directly.</p>
      <textarea
        aria-label="Volume parameters"
        placeholder={"pitch = 500 nm\nwidth = pitch / 2"}
        rows={4}
        maxLength={4096}
        value={draft.parameters ?? ""}
        onChange={(e) => set({ ...draft, parameters: e.target.value })}
      />
      <select aria-label="Binding target" value={selected} onChange={(e) => choose(Number(e.target.value))}>
        <option value={-1}>Domain</option>
        {draft.items.map((body, i) => (
          <option key={i} value={i}>
            {body.name}
          </option>
        ))}
      </select>
      {["x", "y", "z"].map((axis, i) =>
        round && (i === 1 || (i === 2 && item.kind === "sphere")) ? null : (
          <label key={axis}>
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
    </details>
  );
}
