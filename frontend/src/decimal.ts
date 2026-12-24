import type { FormEvent } from "react";

// Native number inputs can render a comma even when their DOM value contains a point.
export const decimalInput = {
  type: "text",
  inputMode: "decimal",
  onInput(event: FormEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    if (!input.value.includes(",")) return;
    const { selectionStart, selectionEnd } = input;
    input.value = input.value.replaceAll(",", ".");
    input.setSelectionRange(selectionStart, selectionEnd);
  },
} as const;

export function decimalValue(text: string) {
  const value = text.trim();
  return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) ? Number(value) : NaN;
}
