import { formatQuantity } from "./quantities";
import { Options } from "./options";
import { expressions } from "./parameters";

export function Promote({
  source,
  values,
  apply,
  onError,
}: {
  source: string;
  onError?: (message: string) => void;
  values: { axis: number; name: string; value: number }[];
  apply: (source: string, name: string, index: number) => void;
}) {
  if (!values.length) return null;
  return (
    <Options
      caption={values.length <= 2 ? "Make a parameter" : undefined}
      className="promote"
      label="Promote dimension to parameter" help="Give this dimension a name and bind it to a parameter. Edit it in Parameters or vary it in a study."
      value=""
      onPick={(nextValue) => {
        const choice = values[Number(nextValue)];
        let used;
        try {
          used = expressions(source).vars;
        } catch (error) {
          onError?.((error as Error).message);
          return;
        }
        let name = choice.name;
        for (let i = 2; used.has(name); i++) name = choice.name + i;
        apply((source.trim() ? source.trim() + "\n" : "") + name + " = " + choice.value + " um", name, choice.axis);
      }}
    >
      <option value="" disabled>
        + Make a parameter
      </option>
      {values.map((entry, i) => (
        <option value={i} key={entry.name}>
          {entry.name} · {formatQuantity(entry.value,"µm",5)}
        </option>
      ))}
    </Options>
  );
}
