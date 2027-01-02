import { assessParameter, supportedRange, type ParameterRule } from "./parameterRules";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { decimalInput } from "./decimal";
import { displayQuantity, parseQuantity } from "./quantities";
import { expressions } from "./parameters";

export { InspectorCard as InspectorSection, ViewportToolbar } from "../vendor/scientific-studio/components";

export function PropertyRow({label, caption, className, help, children}: {
  label: string; caption: ReactNode; className?: string; help?: string; children: ReactNode;
}) {
  return <label className={className} data-field={label} data-help={help}>
    <span>{caption}</span>{children}
  </label>;
}

export function SegmentedControl({label, className, value, options, onChange}: {
  label: string; className: string; value: string; onChange: (value: string) => void;
  options: {key: string; text: ReactNode; disabled?: boolean; help?: string}[];
}) {
  return <div className={className} role="group" aria-label={label} data-field={label}>
    {options.map(option => <button key={option.key} type="button" aria-pressed={option.key === value}
      aria-disabled={option.disabled || undefined} aria-description={option.disabled ? option.help : undefined}
      data-help={option.help} onClick={() => { if (!option.disabled) onChange(option.key); }}>{option.text}</button>)}
  </div>;
}

export function SelectionSummary({title, selection}: {title: string; selection?: ReactNode}) {
  return <div className="inspector-heading">
    <strong>{title}</strong>
    {typeof selection === "string" ? <span title={selection}>{selection}</span> : selection}
  </div>;
}

export function StatusIndicator({warning, children}: {warning: boolean; children: ReactNode}) {
  return <>
    {warning ? <TriangleAlert size={15}/> : <CircleCheck size={15}/>}
    <span>{children}</span>
  </>;
}

export function QuantityInput({
  label,
  shortLabel,
  value,
  onChange,
  unit = "",
  binding,
  fixedUnit = false,
  scaleWith,
  min: lower,
  max: upper,
  integer = false, positive,
  initial, recommended, caution, reason, stability, cost,
  help,
}: {
  label: string;
  shortLabel?: string;
  value: number;
  onChange: (n: number) => void;
  unit?: string;
  binding?: { parameters: string; set: (source: string) => void };
  fixedUnit?: boolean;
  scaleWith?: number;
  help?: string;
} & ParameterRule) {
  const ref = useRef<HTMLInputElement>(null);
  const [error, reject] = useState("");
  const shown = integer || fixedUnit ? { value, unit } : displayQuantity(value, unit, scaleWith);
  // Hide arithmetic roundoff while retaining the stored value on an unchanged blur.
  const readable = integer ? shown.value : Number(shown.value.toPrecision(14));
  const text = !integer && Math.abs(readable) >= 1e9 ? readable.toExponential() : String(readable);
  const min = lower ?? -1e18;
  const max = upper ?? 1e18;
  // Convert the limits with the same prefix as the editable value, even at zero.
  const scale = shown.unit === unit ? 1 : parseQuantity("1", unit, shown.unit);
  const bounds = [lower, upper].map(bound => bound == null || !Number.isFinite(bound)
    ? undefined : Number((bound * scale).toPrecision(14)));
  const [low, high] = bounds;
  const range=supportedRange(lower===-1e18?undefined:low,upper===1e18?undefined:high);
  const rule={min,max,integer,positive,recommended};
  const warning=assessParameter(value,rule)==="advisory";
  const display = (n:number) => Number((n*scale).toPrecision(12));
  const hint = [
    warning ? caution ?? "Outside the recommended range." : undefined,
    help, reason, stability, cost, positive ? "Must be positive." : undefined,
    initial!==undefined ? ("Default "+display(initial)+" "+shown.unit).trim()+"." : undefined,
    recommended ? "Recommended range "+recommended.map(display).join(" to ")+" "+shown.unit+"." : undefined,
    range ? (integer ? "Whole numbers " : "Allowed range ") + range + (shown.unit ? " " + shown.unit : "") + "." :
      integer ? "Whole numbers only." : undefined,
    binding?.parameters.trim() ? "Enter a length or use a named parameter, e.g. pitch / 2." :
    unit === "µm" ? "Enter a length in the displayed unit, 500 nm, or an expression like 1 µm / 2." :
      shown.unit !== unit ? `Enter a value in ${shown.unit} or include the unit, e.g. 1e3 ${unit}.` : integer || help ? undefined : "Arithmetic is supported, e.g. (2 + 3) / 4.",
  ].filter(Boolean).join(" ") || undefined;
  useEffect(() => {
    reject("");
    if (ref.current) ref.current.value = text;
  }, [text, shown.unit]);
  return (
    <>
    <PropertyRow label={label} caption={warning ? <span className="warn">{shortLabel ?? label} <TriangleAlert size={13}/></span> : shortLabel ?? label} className="number" help={hint}>
      <div>
        <input
          ref={ref}
          aria-label={label}
          {...(integer ? { type: "number", step: 1 } : decimalInput)}
          inputMode={unit === "µm" ? "text" : integer ? "numeric" : "decimal"}
          aria-description={[shown.unit, hint].filter(Boolean).join(". ") || undefined}
          min={low}
          max={high}
          defaultValue={text}
          onFocus={()=>reject("")}
          onKeyDown={(e) => {
            if (e.key === "Escape") e.currentTarget.value = text;
            if (["Enter", "Escape"].includes(e.key)) e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const el = e.currentTarget;
            if (el.value === text) return;
            const source = el.value.trim();
            let n = parseQuantity(source, shown.unit, unit);
            const bind = binding && Number.isNaN(n);
            if (bind) {
              try {
                n = expressions(binding.parameters).length(el.value.trim());
              } catch {
                n = NaN;
              }
            }
            const issue = assessParameter(n,rule);
            if ((issue && issue!=="advisory") || !el.checkValidity()) {
              reject(label+" unchanged. "+(!Number.isFinite(n) ? "Enter a finite value with compatible units." :
                issue==="positive" ? "Enter a positive value." :
                issue==="integer" ? "Enter a whole number." :
                "Use a value "+(range || supportedRange(display(min),display(max)))+" "+shown.unit+"."+(reason?" "+reason:"")));
              el.value = text;
              return;
            }
            el.value = text;
            if (bind) binding.set(source);
            else if (value !== n) onChange(n);
          }}
        />
        {shown.unit && <small>{shown.unit}</small>}
      </div>
    </PropertyRow>
    {error && <small role="alert" className="warn">{error}</small>}
    </>
  );
}
