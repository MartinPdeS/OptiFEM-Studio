type Pair = [number, number, number];
export type Preflight = {
  minSpacing: number;
  shortestEdge?: number;
  edgeSolid?: number;
  contacts: Pair[];
  gaps: Pair[];
  touching: [number, number][];
  cutoff?: number;
  warning?: string;
};

export function StepPreflight({
  report,
  spacing,
  bonds,
  apply,
}: {
  report: Preflight;
  spacing: number;
  bonds: string;
  apply: (bonds: string) => void;
}) {
  const { minSpacing, contacts, gaps, touching, warning } = report;
  const detected = contacts.map(([a, b]) => a + "-" + b);
  const entered = bonds.trim()
    ? bonds.split(",").map((pair) =>
        pair
          .split("-")
          .map(Number)
          .sort((a, b) => a - b)
          .join("-"),
      )
    : [];
  const missing = detected.filter((pair) => !entered.includes(pair));
  const unexpected = entered.filter((pair) => !detected.includes(pair));
  return (
    <>
      {spacing < minSpacing && (
        <small className="warn">
          Spacing exceeds the mesh budget. Try at least {+(minSpacing * 1.01).toPrecision(5)} µm.
        </small>
      )}
      {warning && <small className="warn">{warning}</small>}
      {touching.length > 0 && (
        <small className="warn">
          Check edge or point contacts on {touching.map((pair) => pair.join("–")).join(", ")}. No shared face
          detected.
        </small>
      )}
      {report.cutoff !== undefined && !warning && (
        <small>
          {contacts.length} shared faces · {gaps.length} gaps below {+report.cutoff.toPrecision(4)} µm
        </small>
      )}
      {(
        [
          ["Shared area", contacts, "µm²"],
          ["Gap", gaps, "µm"],
        ] as const
      ).map(([label, rows, unit]) =>
        rows.map(([a, b, value]) => (
          <small key={label + a + "-" + b}>
            {a}–{b} · {label} {+value.toPrecision(5)} {unit}
            {label === "Gap" && value < spacing && " · smaller than spacing"}
          </small>
        )),
      )}
      {!warning && missing.length > 0 && <small>Undeclared contacts · {missing.join(", ")}</small>}
      {!warning && unexpected.length > 0 && (
        <small className="warn">No detected shared area · {unexpected.join(", ")}</small>
      )}
      {detected.length > 0 && !warning && (
        <button type="button" onClick={() => apply(detected.join(", "))}>
          Use detected bonds ({contacts.length})
        </button>
      )}
    </>
  );
}
