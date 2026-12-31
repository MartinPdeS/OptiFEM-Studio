import { useEffect, useRef, useState } from "react";
import { FlaskConical } from "lucide-react";
import { StudyBuilder } from "./StudyBuilder";
import type { Plan, Source } from "./studyPlan";
import type { CreateProject } from "./TemplateButton";

export function useStudyBook(initial: Plan[] | (()=>Plan[]) = []) {
  const [plans, store] = useState(initial);
  const [lab, openLab] = useState<"mesh" | "design">();
  const launch = useRef<(index:number, draft?:Plan)=>void>(()=>{});
  return { plans, store, lab, openLab, launch };
}
type Book = ReturnType<typeof useStudyBook>;
type EditorLink = {
  initialIndex?: number;
  draft?:Plan;
  source: Source;
  plans: Plan[];
  store: (plans: Plan[]) => void;
  apply: (model: Parameters<CreateProject>[0]) => boolean;
  tools: (tool: "series" | "design") => void;
  series: boolean;
};
declare global {
  interface Window {
    studyEditors?: Map<Window, EditorLink>;
  }
}

export function StudyEntry({
  source,
  apply,
  busy,
  book,
  openSeries,
  seriesActive,
}: {
  book: Book;
  source: Source;
  apply: CreateProject;
  busy: boolean;
  openSeries?: () => void;
  seriesActive: boolean;
}) {
  const [fallback, show] = useState<EditorLink>();
  const current = useRef({ book, busy, apply, openSeries, source });
  current.current = { book, busy, apply, openSeries, source };
  const children = useRef(new Set<Window>());
  useEffect(
    () => () => {
      for (const child of children.current) window.studyEditors?.delete(child);
    },
    [],
  );
  book.launch.current = (initialIndex,draft) => {
    const tab = window.open("about:blank", "_blank");
    const link: EditorLink = {
      initialIndex,draft,
      source: structuredClone(source),
      plans: structuredClone(book.plans),
      series: !!openSeries,
      store(plans) {
        if (tab && !window.studyEditors?.has(tab))
          throw Error("The editor closed. Save this study in the gallery instead.");
        if (JSON.stringify(current.current.book.plans) !== JSON.stringify(link.plans))
          throw Error(
            "The project studies changed in another tab. Reopen Create study before saving to this project.",
          );
        link.plans = structuredClone(plans);
        current.current.book.store(link.plans);
      },
      apply(model) {
        if (tab && !window.studyEditors?.has(tab)) {
          alert("The original editor is unavailable.");
          return false;
        }
        if (current.current.busy) {
          alert("Wait for the editor solve to finish before applying inputs.");
          return false;
        }
        if (
          JSON.stringify(current.current.source) !== JSON.stringify(link.source) &&
          !confirm("Replace the model edited since opening the designer?")
        )
          return false;
        current.current.apply(structuredClone(model));
        return true;
      },
      tools(tool) {
        if (tool === "series") current.current.openSeries?.();
        else current.current.book.openLab("design");
      },
    };
    if (!tab) {
      show(link);
      return;
    }
    const links = (window.studyEditors ??= new Map());
    for (const child of children.current)
      if (child.closed) {
        links.delete(child);
        children.current.delete(child);
      }
    links.set(tab, link);
    children.current.add(tab);
    tab.location.replace("/?designer");
  };
  return (
    <>
      <button
        data-view="create-study"
        aria-label="Create study"
        title="Create study"
        aria-pressed={seriesActive}
        disabled={busy}
        data-help="Design a study in a new tab using a copy of this model."
        onClick={() => book.launch.current(-1)}
      >
        <FlaskConical />
        <span>Create study</span>
      </button>
      {fallback && <StudyDesigner connection={fallback} dismiss={() => show(undefined)} />}
    </>
  );
}

export function StudyDesigner({ connection, dismiss }: { connection?: EditorLink; dismiss?: () => void }) {
  // The opener grants access only to the same-origin tab it just created.
  const [link] = useState<EditorLink | undefined>(() => {
    try {
      return connection ?? window.opener?.studyEditors?.get(window);
    } catch {
      return undefined;
    }
  });
  const [selected, select] = useState(link?.initialIndex ?? -1);
  const local = useStudyBook(link?.plans);
  if (!link)
    return (
      <p>
        This designer has lost its editor connection. <a href="/">Return to Studio</a> or open Create study
        again from the model.
      </p>
    );
  const book = {
    ...local,
    store: (plans: Plan[]) => {
      if (!connection && (!window.opener || window.opener.closed || !window.opener.studyEditors?.has(window)))
        throw Error("Editor unavailable. Save to the gallery instead.");
      link.store(plans);
      local.store(plans);
    },
  };
  const saved = book.plans[selected];
  const close = () => {
    if (dismiss) dismiss();
    else {
      window.opener?.focus();
      window.close();
    }
  };
  return (
    <StudyBuilder
      key={selected}
      book={book}
      source={saved?.source ?? link.source}
      initial={saved ?? (selected===-1?link.draft:undefined)}
      apply={link.apply}
      close={close}
      editorTools={
        !saved &&
        link.series && (
          <details className="editor-study-tools">
            <summary>Open in the {link.source.format}D editor</summary>
            <small>Save this definition before returning to the editor.</small>
            <button
              onClick={() => {
                link.tools("series");
                close();
              }}
            >
              Sweep and inspect fields
            </button>
            <button
              onClick={() => {
                link.tools("design");
                close();
              }}
            >
              Compare design candidates
            </button>
          </details>
        )
      }
      library={
        <>
          <select aria-label="Project studies" value={selected} onChange={(e) => select(+e.target.value)}>
            <option value="-1">New from current model</option>
            {book.plans.map((p, i) => (
              <option value={i} key={i}>
                {p.title}
              </option>
            ))}
          </select>
          {saved && (
            <button
              onClick={() => {
                if (confirm("Remove this study from the project?")) {
                  try {
                    book.store(book.plans.filter((_, i) => i !== selected));
                    select(-1);
                  } catch (e) {
                    alert((e as Error).message);
                  }
                }
              }}
            >
              Remove from project
            </button>
          )}
        </>
      }
    />
  );
}
