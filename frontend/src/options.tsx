import { PropertyRow } from "./StudioControls";
import { choiceMode } from "../vendor/scientific-studio";
import { Children, isValidElement, type ReactNode, type ComponentProps } from "react";

type Props = {
  label: string;
  caption?: string;
  help?: string;
  optionHelp?: Record<string, string>;
  id?: string;
  className?: string;
  value: string | number;
  children: ReactNode;
  onPick: (value: string) => void;
};

export function Options({ label, caption, help, optionHelp, id, className, value, children, onPick }: Props) {
  const available = Children.toArray(children).flatMap((option) => {
    if (!isValidElement<ComponentProps<"option">>(option) || option.props.disabled) return [];
    return [{ key: String(option.props.value ?? option.props.children), text: option.props.children }];
  });
  const mode = choiceMode(available.length, available[0]?.key === String(value));
  if (mode === "empty") return null;
  if (mode === "menu") {
    const menu = (
      <select
        id={id}
        className={className}
        data-help={help}
        aria-description={help}
        aria-label={label}
        value={value}
        onChange={(event) => onPick(event.target.value)}
      >
        {children}
      </select>
    );
    return caption ? (
      <PropertyRow label={label} caption={caption} help={help}>
        {menu}
      </PropertyRow>
    ) : (
      menu
    );
  }
  const fixed = mode === "fixed";
  const control = (
    <span data-help={help} aria-description={help} className="direct-options" role="group" id={id} aria-label={label}>
      {fixed ? (
        <span>{available[0].text}</span>
      ) : (
        available.map(({ key, text }) => (
          <button key={key} type="button" data-help={optionHelp?.[key]} aria-description={optionHelp?.[key]} aria-pressed={key === String(value)} onClick={() => onPick(key)}>
            {text}
          </button>
        ))
      )}
    </span>
  );
  return caption ? (
    <div data-field={label} className="option-row" data-help={help}>
      <span>{caption}</span>
      {control}
    </div>
  ) : (
    control
  );
}
