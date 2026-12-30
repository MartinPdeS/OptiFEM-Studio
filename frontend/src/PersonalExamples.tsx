import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BookPlus, Trash2 } from "lucide-react";
import { archiveBlob, downloadBlob, openArchive, type Payload } from "./archive";
import { Check, Modal } from "./controls";

type Personal = {
  id: string;
  name: string;
  category: string;
  description: string;
  dimension: string;
  thumbnail: string;
  view: string;
  studies: number;
};

// Keep compressed solutions out of the list query.
function library<T>(mode: IDBTransactionMode, operation: (tx: IDBTransaction) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const db = indexedDB.open("optifem-personal-examples", 1);
    db.onupgradeneeded = () => {
      db.result.createObjectStore("cards", { keyPath: "id" });
      db.result.createObjectStore("archives");
    };
    db.onerror = () => reject(db.error);
    db.onsuccess = () => {
      const tx = db.result.transaction(["cards", "archives"], mode);
      const request = operation(tx);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? Error("Unable to access the example library."));
      db.result.close();
    };
  });
}

export function SaveExample({ snapshot, disabled }: { snapshot: () => Payload; disabled?: boolean }) {
  const [draft, set] = useState<{ card: Personal; project: Payload; previews?: string[]; colorbar: boolean }>();
  const [error, warn] = useState("");
  const [saving, busy] = useState(false);
  return (
    <>
      <button
        title="Save as example"
        aria-label="Save as example"
        disabled={disabled}
        onClick={() => {
          const project = snapshot();
          if (project.kind === "guided") return;
          const canvas = [
            ...document.querySelectorAll<HTMLCanvasElement>(
              project.kind === "section" ? ".plots #canvas, .workspace canvas" : ".v-canvas canvas",
            ),
          ].find((el) => el.clientWidth && el.clientHeight);
          if (!canvas) {
            alert("Open the model, mesh or field to capture a preview.");
            return;
          }
          const image = document.createElement("canvas");
          image.width = 540;
          image.height = Math.round((image.width * canvas.height) / canvas.width);
          const ctx = image.getContext("2d")!;
          const field = canvas.closest<HTMLElement>("[data-result-field]")?.dataset.resultField;
          const planar = project.kind === "section" && canvas.id === "canvas" && !!field;
          const previews: string[] = [];
          // Freeze both choices at the same time step, then restore the editor before the next paint.
          try {
            for (const show of planar ? [false, true] : [false]) {
              if (planar) {
                canvas.dataset.thumbnailColorbar = String(show);
                canvas.dispatchEvent(new Event("capture-resolution"));
              }
              ctx.fillStyle = getComputedStyle(document.body).backgroundColor;
              ctx.fillRect(0, 0, image.width, image.height);
              ctx.drawImage(canvas, 0, 0, image.width, image.height);
              previews.push(image.toDataURL("image/webp", 0.9));
            }
          } finally {
            if (planar) {
              delete canvas.dataset.thumbnailColorbar;
              canvas.dispatchEvent(new Event("capture-resolution"));
            }
          }
          const view = field ??
            (document.querySelector(".studio-navigation [data-view=mesh][aria-pressed=true]") ? "Mesh" : "Geometry");
          warn("");
          set({
            card: {
              id: crypto.randomUUID(),
              name: project.model.name || "My example",
              category: "Personal",
              description: "",
              dimension: project.kind === "section" ? "2D" : "3D",
              view,
              studies: project.state.plans?.length ?? 0,
              thumbnail: previews[0],
            },
            project,
            previews: planar ? previews : undefined,
            colorbar: false,
          });
        }}
      >
        <BookPlus />
      </button>
      {draft &&
        createPortal(
          <Modal heading="Save as example" close={() => set(undefined)}>
            <form
              className="personal-form"
              onSubmit={async (e) => {
                e.preventDefault();
                busy(true);
                try {
                  const data = await archiveBlob(draft.project);
                  await openArchive(new File([data], "example.ofem"));
                  await library("readwrite", (tx) => {
                    tx.objectStore("archives").add(data, draft.card.id);
                    return tx.objectStore("cards").add(draft.card);
                  });
                  window.dispatchEvent(new Event("examples-changed"));
                  set(undefined);
                } catch (e) {
                  warn((e as Error).message);
                } finally {
                  busy(false);
                }
              }}
            >
              <img src={draft.card.thumbnail} alt="Current view" />
              {draft.previews && <Check label="Show colorbar in thumbnail" value={draft.colorbar}
                onChange={colorbar => set({
                  ...draft, colorbar, card: {...draft.card, thumbnail: draft.previews![Number(colorbar)]},
                })}/>}
              <small>
                {draft.card.dimension} · {draft.card.view} · {draft.card.studies} attached studies
              </small>
              {(["name", "category", "description"] as const).map((key) => (
                <label key={key}>
                  {key[0].toUpperCase() + key.slice(1)}
                  <input
                    required={key !== "description"}
                    maxLength={key === "description" ? 320 : 80}
                    value={draft.card[key]}
                    onChange={(e) => set({ ...draft, card: { ...draft.card, [key]: e.target.value } })}
                  />
                </label>
              ))}
              <small>Saved in this browser under My examples. Download a project for a backup.</small>
              {error && <span role="alert">{error}</span>}
              <button
                className="primary"
                disabled={saving || !draft.card.name.trim() || !draft.card.category.trim()}
              >
                Save to my examples
              </button>
            </form>
          </Modal>,
          document.body,
        )}
    </>
  );
}

export function MyExamples({
  open,
  dimension,
  query,
  onCount,
}: {
  onCount: (n: number) => void;
  open: (file: File) => void;
  dimension: string;
  query: string;
}) {
  const [items, set] = useState<Personal[]>([]);
  const [error, warn] = useState("");
  useEffect(() => {
    function refresh() {
      library<Personal[]>("readonly", (tx) => tx.objectStore("cards").getAll())
        .then(set)
        .catch((e) => warn(e.message));
    }
    refresh();
    window.addEventListener("examples-changed", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("examples-changed", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const visible = items.filter(
    (card) =>
      (dimension === "All" || dimension === card.dimension) &&
      [card.name, card.description, card.category].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  );
  useEffect(() => onCount(visible.length), [onCount, visible.length]);
  if (!visible.length && !error) return null;
  return (
    <section className="personal-gallery">
      <h3>My examples</h3>
      {error && <span role="alert">{error}</span>}
      <div className="home-grid">
        {visible.map((card) => {
          async function load(download: boolean) {
            try {
              const data = await library<Blob>("readonly", (tx) => tx.objectStore("archives").get(card.id));
              if (!data) throw Error("This example is no longer available.");
              if (download) downloadBlob(data, card.name + ".ofem");
              else open(new File([data], card.name + ".ofem"));
            } catch (e) {
              warn((e as Error).message);
            }
          }
          return (
            <div key={card.id} className="example-entry">
              <button className="model" onClick={() => load(false)}>
                <img className="guided-preview" src={card.thumbnail} alt={card.view} />
                <span className="caption">
                  {card.dimension} · {card.category}
                </span>
                <strong>{card.name}</strong>
                <span>{card.description}</span>
              </button>
              <div>
                <button onClick={() => load(true)}>Download project</button>
                <button
                  aria-label={"Delete " + card.name}
                  onClick={async () => {
                    if (!confirm("Delete " + card.name + " from this browser?")) return;
                    try {
                      await library("readwrite", (tx) => {
                        tx.objectStore("archives").delete(card.id);
                        return tx.objectStore("cards").delete(card.id);
                      });
                      set(items.filter((i) => i.id !== card.id));
                    } catch (e) {
                      warn((e as Error).message);
                    }
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
