export function inspectBoundary(workspace:Element|null,field:string) {
  const row = workspace?.querySelector<HTMLElement>(
    '.studio-inspector[data-mode="Physics"] [data-field="' + CSS.escape(field) + '"]',
  );
  if (!row) return;
  for (let parent = row.parentElement; parent && parent !== workspace; parent = parent.parentElement) {
    if (parent instanceof HTMLDetailsElement) parent.open = true;
  }
  const input = row.querySelector<HTMLElement>("input:enabled") ??
    row.querySelector<HTMLElement>("select:enabled,button[aria-pressed=true]") ??
    row.querySelector<HTMLElement>("button:enabled");
  if (!input && row.tabIndex<0) row.tabIndex = -1;
  (input ?? row).focus({preventScroll:true});
  row.scrollIntoView({block:"center",inline:"nearest"});
}

// A boundary can have several editable properties (for example inlet face and speed).
// Keep the binding local to one workspace, including when two models are open.
export function boundaryButton(label: string, field: string, open: () => void) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "boundary-symbol";
  button.dataset.condition = field;
  button.textContent = label;
  button.setAttribute("aria-label", "Inspect " + field);
  button.dataset.help = "Show " + field + " in Physics";
  button.onclick = event => {
    event.stopPropagation();
    const workspace = button.closest(".work2,.work3");
    open();
    requestAnimationFrame(() => {
      inspectBoundary(workspace,field);
    });
  };
  return button;
}

export function linkBoundaries(root: HTMLElement, preview: (field: string) => void) {
  const workspace = root.closest(".work2,.work3");
  const controller = new AbortController();
  const fieldOf = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return "";
    const marker = target.closest<HTMLElement>(".boundary-symbol");
    if (marker) return marker.dataset.condition ?? "";
    if (!target.closest('.studio-inspector[data-mode="Physics"]')) return "";
    return target.closest<HTMLElement>("[data-condition]")?.dataset.condition ??
      target.closest<HTMLElement>("[data-field]")?.dataset.field ?? "";
  };
  let current = "";
  const change = (field:string) => {
    if (field === current) return;
    current = field;
    preview(field);
  };
  for (const type of ["pointerover","focusin","pointerout","focusout"]) {
    workspace?.addEventListener(type, event => {
      const next = type.endsWith("out") ? (event as FocusEvent).relatedTarget : event.target;
      change(fieldOf(next));
    }, {signal:controller.signal});
  }
  change(fieldOf(document.activeElement));
  return () => controller.abort();
}
