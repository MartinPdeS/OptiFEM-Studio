import { useEffect, useRef, useState } from "react";
import { Info } from "lucide-react";

export function ContextHelp({ idle }: { idle?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [message, show] = useState("");
  useEffect(() => {
    const scope = box.current!.closest<HTMLElement>("dialog, .work2, .work3")!;
    let timer: number | undefined;
    function helpFor(target: EventTarget | null) {
      if (
        !(target instanceof Element) ||
        !scope.contains(target) ||
        target.closest("dialog") !== scope.closest("dialog")
      )
        return "";
      const source = target.closest<HTMLElement>("[data-help],button[aria-label],button[title]");
      if (!source) return "";
      return source.dataset.help || source.getAttribute("title") || source.getAttribute("aria-label") || "";
    }
    function update(event: Event) {
      const touch = event instanceof PointerEvent && event.pointerType === "touch";
      if (touch && event.type !== "pointerdown") return;
      if (event.type === "pointerdown" && !touch) return;
      const leaving = event.type === "pointerout" || event.type === "focusout";
      const next = leaving ? (event as FocusEvent | PointerEvent).relatedTarget : event.target;
      const text =
        helpFor(next) ||
        (event.type.startsWith("pointer") && !touch && document.activeElement?.matches(":focus-visible")
          ? helpFor(document.activeElement)
          : "");
      show(text);
      if (touch || event.type === "pointerover") window.clearTimeout(timer);
      if (touch) {
        timer = window.setTimeout(() => show(""), 5000);
      }
    }
    const sample=(event:Event)=>show((event as CustomEvent).detail.text);
    scope.addEventListener("field-sample",sample);
    const events = ["pointerover", "pointerout", "pointerdown", "focusin", "focusout"];
    for (const name of events) scope.addEventListener(name, update, true);
    return () => {
      window.clearTimeout(timer);
      scope.removeEventListener("field-sample",sample);
      for (const name of events) scope.removeEventListener(name, update, true);
    };
  }, []);
  return (
    <div className="context-help" ref={box} data-active={!!message}>
      <div role="status" aria-label="Context help">
        <Info aria-hidden="true" />
        <span>{message || idle || "Hover or focus a control for help"}</span>
      </div>
    </div>
  );
}
