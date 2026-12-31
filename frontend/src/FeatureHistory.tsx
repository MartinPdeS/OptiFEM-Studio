import { useState } from "react";
import { Workflow } from "lucide-react";
import { resolveGeometry } from "./geometry";
import type { Volume } from "./solid";

export function FeatureHistory({
  model,
  busy,
  commit,
}: {
  model: Volume;
  busy: boolean;
  commit: (draft: Volume) => void;
}) {
  const [error, fail] = useState("");
  return (
    <details className="feature-history">
      <summary>
        <Workflow />
        Feature history <small>{model.patterns?.length ?? 0} linked arrays</small>
      </summary>
      {model.items.map((item, index) => (
        <small key={index}>
          {index + 1} · {item.name} · {item.op} · {item.revolved ? "Revolve" : item.kind}
          {item.edgeFeature &&
            " · " + (item.edgeFeature.rounded ? "Fillet" : "Chamfer") + " " + item.edgeFeature.radius + " µm"}
        </small>
      ))}
      {model.patterns?.map((feature, i) => {
        const seed = model.items.find((body) => body.selectionId === feature.seed);
        const keys = feature.mirror ? ["offset"] : feature.circular ? ["cx", "cy"] : ["dx", "dy"];
        return (
          <form
            key={JSON.stringify(feature)}
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const draft = structuredClone(model);
              const item = draft.patterns![i];
              for (const key of keys) {
                const value = Number(data.get(key));
                if (key === "offset") item.mirror!.offset = value;
                else item[key as "cx" | "cy" | "dx" | "dy"] = value;
              }
              try {
                resolveGeometry(draft);
                commit(draft);
                fail("");
              } catch (e) {
                fail((e as Error).message);
              }
            }}
          >
            <strong>
              {seed?.name} · {feature.mirror ? "Mirror" : feature.circular ? "Circular" : "Grid"} ×{" "}
              {feature.members.length + 1}
            </strong>
            {keys.map((key) => (
              <label key={key}>
                {key} (µm)
                <input
                  required
                  type="number"
                  step="any"
                  name={key}
                  disabled={busy}
                  defaultValue={
                    key === "offset" ? feature.mirror!.offset : feature[key as "cx" | "cy" | "dx" | "dy"]
                  }
                />
              </label>
            ))}
            <button disabled={busy}>Rebuild</button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                const draft = structuredClone(model);
                draft.patterns!.splice(i, 1);
                if (!draft.patterns!.length) delete draft.patterns;
                commit(draft);
                fail("");
              }}
            >
              Detach copies
            </button>
          </form>
        );
      })}
      {error && <small role="alert">{error}</small>}
    </details>
  );
}
