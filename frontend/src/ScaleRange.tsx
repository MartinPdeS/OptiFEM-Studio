import { ScaleRange as FieldScale } from "../vendor/scientific-studio/components";
import { palettes, type Palette } from "./fieldScale";
import type { ComponentProps } from "react";

export function ScaleRange({palette,...props}: Omit<ComponentProps<typeof FieldScale>,"colors"> & {palette: Palette}) {
  return <FieldScale {...props} colors={palettes[palette]} />;
}
