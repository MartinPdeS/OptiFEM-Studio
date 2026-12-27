import { useEffect, useRef, useState } from "react";
import { Info, TriangleAlert } from "lucide-react";

export function ContextHelp({ idle, notice, noticeHelp, noticeAction }: { idle?: string; notice?: string; noticeHelp?: React.ReactNode; noticeAction?: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [message, show] = useState("");
  useEffect(() => {
    if (notice) show("");
  }, [notice]);
  useEffect(() => {
    // 2D project tabs share a header outside their individual workspaces.
    const workspace = box.current!.closest<HTMLElement>("dialog, .work2, .work3")!;
    const scope = workspace.matches(".work2") ? workspace.parentElement! : workspace;
    let timer: number | undefined;
    function helpFor(target: EventTarget | null) {
      if (
        !(target instanceof Element) ||
        !scope.contains(target) ||
        box.current?.contains(target) ||
        target.closest("dialog") !== scope.closest("dialog")
      )
        return "";
      if (workspace.matches(".study-builder") && target instanceof SVGElement) {
        const sample = target.closest("g,polygon,circle,rect,line")?.querySelector(":scope > title")
          ?? target.closest("g")?.querySelector(":scope > title");
        if (sample?.textContent) return sample.textContent.trim().replace(/\s+/g," ");
      }
      const source = target.closest<HTMLElement>("[data-help],button[aria-label],button[title]");
      if (!source) return "";
      if (source.dataset.help) return source.dataset.help;
      const hint = source.getAttribute("title") || source.getAttribute("aria-label");
      if (hint && hint.trim() !== source.textContent?.trim()) return hint;
      return source.parentElement?.closest<HTMLElement>("[data-help]")?.dataset.help ?? "";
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
    workspace.addEventListener("field-sample",sample);
    const events = ["pointerover", "pointerout", "pointerdown", "focusin", "focusout"];
    for (const name of events) scope.addEventListener(name, update, true);
    return () => {
      window.clearTimeout(timer);
      workspace.removeEventListener("field-sample",sample);
      for (const name of events) scope.removeEventListener(name, update, true);
    };
  }, []);
  return (
    <div className="context-help" ref={box} data-active={!!message}>
      {notice && !message ? (
        <div className="footer-notice" role="alert">
          <TriangleAlert aria-hidden="true" />
          <span>{notice}{noticeHelp}</span>
          {noticeAction}
        </div>
      ) : (
        <div role="status" aria-label="Context help">
          <Info aria-hidden="true" />
          <span>{message || idle || "Hover or focus a control for help"}</span>
        </div>
      )}
    </div>
  );
}
