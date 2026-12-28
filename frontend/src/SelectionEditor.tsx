import { useState } from "react";
import { geometry, selectionDraft, type Model } from "./geometry";
import { numeric } from "./model";

export function SelectionEditor({
  model,
  selected,
  commit,
}: {
  model: Model;
  selected: number;
  commit: (draft: Model) => void;
}) {
  const [name, rename] = useState("");
  const [checked, choose] = useState<number[]>(model.items[selected] ? [selected] : []);
  const [dimension, bind] = useState("");
  const [formula, type] = useState("");
  const members = model.items.flatMap((_, i) => (checked.includes(i) ? [i] : []));
  const common = members.length
    ? geometry(model, members[0]).fields.filter((field) =>
        members.every((i) =>
          geometry(model, i).fields.some(
            (f) => f.axis === field.axis && f.property === field.property && f.label === field.label,
          ),
        ),
      )
    : [];
  let preview: Model | undefined,
    error = "";
  try {
    preview = selectionDraft(model, members, name, dimension, formula);
  } catch (e) {
    error = (e as Error).message;
  }
  return (
    <details>
      <summary>Parametric selection</summary>
      <div className="selection-edit">
        <label>
          Selection name
          <input value={name} maxLength={100} onChange={(e) => rename(e.target.value)} />
        </label>
        {model.items.map((s, i) => (
          <label key={i}>
            <input
              type="checkbox"
              checked={members.includes(i)}
              onChange={(e) => {
                choose(e.target.checked ? [...members, i] : members.filter((n) => n !== i));
                bind("");
              }}
            />
            {s.name}
            {s.folder ? " · " + s.folder : ""}
          </label>
        ))}
        <small>Checked parts move to the named selection. Other memberships stay unchanged.</small>
        <label>
          Link dimension
          <select value={dimension} onChange={(e) => bind(e.target.value)}>
            <option value="">Group only</option>
            {common.map((f) => (
              <option key={f.property + f.axis} value={f.property + f.axis}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        {dimension && (
          <>
            <label>
              Expression
              <input value={formula} onChange={(e) => type(e.target.value)} placeholder="pitch * $i" />
            </label>
            <small>
              Use a length or a model parameter. $i starts at zero in model order and is fixed on apply. This
              replaces the selected dimension bindings.
            </small>
            {preview &&
              members.map((i) => {
                const value = geometry(preview!, i).fields.find(
                  (f) => f.property + f.axis === dimension,
                )!.value;
                return (
                  <output key={i}>
                    {model.items[i].name} · {numeric(value)} µm
                  </output>
                );
              })}
          </>
        )}
        {error && <small>{error}</small>}
        <button
          type="button"
          disabled={!preview}
          onClick={() => {
            if (preview) commit(preview);
          }}
        >
          Apply selection
        </button>
      </div>
    </details>
  );
}
