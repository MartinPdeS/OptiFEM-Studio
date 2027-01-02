import { useEffect, useId, useRef, type ReactNode } from "react";
import { Check, ChevronDown, Layers } from "lucide-react";
import "./fieldPicker.css";

export function FieldPicker({ title, disabled, children }: {
  title: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const menu = popup.current!;
    const anchor = trigger.current!;
    const dismiss = (event: Event) => {
      if (menu.matches(":popover-open") && (event.type === "resize" ||
          (event.target instanceof Node && event.target.contains(anchor)))) menu.hidePopover();
    };
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, []);
  return <>
    <button type="button" ref={trigger} popoverTarget={id} disabled={disabled}
      className="field-picker-trigger" title={title} aria-label={"Choose field · " + title}>
      <Layers size={17}/><span>{title}</span><ChevronDown size={16}/>
    </button>
    <div ref={popup} id={id} popover="auto" className="field-picker" role="group" aria-label="Field options"
      onKeyDown={event => {
        if (event.key === "Escape") {
          event.stopPropagation();
          event.preventDefault();
          event.currentTarget.hidePopover();
          trigger.current?.focus({preventScroll:true});
        }
      }}
      onBeforeToggle={event => {
        if (event.newState !== "open") return;
        const box = trigger.current!.getBoundingClientRect();
        const above = box.top - 12;
        const below = window.innerHeight - box.bottom - 12;
        const height = Math.min(290, Math.max(above, below));
        Object.assign(event.currentTarget.style, {
          width: box.width + "px", height: height + "px", left: box.left + "px",
          top: (below >= height ? box.bottom + 5 : box.top - height - 5) + "px",
        });
      }}
      onToggle={event => {
        if (event.newState === "open") {
          event.currentTarget.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus({preventScroll:true});
        }
      }}>
      {children}
    </div>
  </>;
}

export function FieldChoices<T extends string>({
  label,
  values,
  names,
  active,
  choose,
}: {
  label: string;
  values: readonly T[];
  names?: Partial<Record<T, string>>;
  active: T;
  choose: (v: T) => void;
}) {
  return (
    <div className="em-choices" role="group" aria-label={label}>
      <small>{label === "Source" ? "Contribution" : label}</small>
      {values.map((value) => (
        <button
          key={value} type="button" value={value}
          aria-pressed={value === active}
          onClick={() => choose(value)}
          data-help={
            label === "Component" && value === "Total"
              ? "Vector magnitude across all three components."
              : value === "Pol"
              ? "Project onto the incident polarization axis."
              : value === "S"
                ? "Time-averaged power flux ½ Re(E × H*)."
                : value === "Energy"
                  ? "Cycle-averaged electromagnetic energy density for lossless, nondispersive media."
                  : value === "Intensity"
                    ? "Squared electric field magnitude, |E|²."
                    : value === "Phase"
                      ? "Complex argument in radians. A zero phasor is displayed at zero."
                      : undefined
          }
        >
          <Check size={14} aria-hidden="true"/>
          {names?.[value] ?? (label === "Component" && value === "Total" ? "Norm" : value === "Pol" ? "Polarization" : value)}
        </button>
      ))}
    </div>
  );
}
