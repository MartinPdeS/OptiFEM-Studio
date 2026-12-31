import { usePrecision } from "./displayPrecision";
import { ScaleRange as FieldScale } from "../vendor/scientific-studio/components";
import { palettes, type Palette } from "./fieldScale";
import type { ComponentProps } from "react";

export function ScaleRange({palette,...props}: Omit<ComponentProps<typeof FieldScale>,"colors"> & {palette: Palette}) {
  return <FieldScale {...props} digits={usePrecision()} colors={palettes[palette]} />;
}
