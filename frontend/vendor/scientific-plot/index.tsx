import { createRoot } from "react-dom/client";
import { ScientificPlot, type PlotProps } from "./plots.js";
export * from "./plots.js";
export * from "./scientific-plot.js";
export * from "./measurements.js";
export function mountPlot(element: Element, props: PlotProps) {
  const root = createRoot(element);
  const update = (data: PlotProps) => root.render(<ScientificPlot {...data} />);
  update(props);
  return { update, dispose: () => root.unmount() };
}
export { FigureEditor, FieldLab } from "./figures.js";
export * from "./chart.js";
export { PlotWorkspace } from "./workspace.js";
export { ChartPane } from "./panel.js";
