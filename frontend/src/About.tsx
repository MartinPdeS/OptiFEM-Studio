import { useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import shared from "../shared.json";
import "./about.css";

type Runtime = { studio: string; engine: string; python: string; numpy?: string };

export function About({ requested, actual }: { requested?: string; actual?: string }) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [runtime, setRuntime] = useState<Runtime | null>();
  return <>
    <button type="button" aria-haspopup="dialog" aria-label="About OptiFEM Studio" onClick={async () => {
      const panel = dialog.current!;
      panel.showModal();
      setRuntime(undefined);
      const controller = new AbortController();
      panel.onclose = () => controller.abort();
      try {
        const response = await fetch("/api/runtime", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!controller.signal.aborted) setRuntime(data);
      } catch {
        if (!controller.signal.aborted) setRuntime(null);
      }
    }}>About</button>
    {createPortal(<dialog ref={dialog} className="studio-about" aria-labelledby={title}>
      <h2 id={title}>OptiFEM Studio</h2>
      <p>Built by <a href="https://github.com/MartinPdeS" target="_blank" rel="noreferrer">Martin Poinsinet de Sivry-Houle</a></p>
      {runtime ? <dl>
        <dt>Studio server</dt><dd>{runtime.studio}</dd>
        <dt>Solver</dt><dd>OptiFEM {runtime.engine}</dd>
        <dt>Runtime</dt><dd>Python {runtime.python}{runtime.numpy && " · NumPy " + runtime.numpy}</dd>
      </dl> : <p role="status">{runtime === null ? "Server versions unavailable" : "Reading server versions…"}</p>}
      {(requested || actual) && <dl>
        {requested && <><dt>Requested</dt><dd>{requested}</dd></>}
        <dt>Result backend</dt><dd>{actual || "No backend reported"}</dd>
      </dl>}
      <dl>
        <dt>Charts</dt><dd>Scientific-Plot {shared["Scientific-Plot"].version}</dd>
        <dt>Studies</dt><dd>Scientific-Studies {shared["Scientific-Studies"].version}</dd>
        <dt>Interface</dt><dd>Scientific-Studio {shared["Scientific-Studio"].version}</dd>
        <dt>3D viewport</dt><dd>Scientific-Renderer {shared["Scientific-Renderer"].version}</dd>
      </dl>
      <form method="dialog">
        <a href="https://github.com/MartinPdeS/OptiFEM-Studio" target="_blank" rel="noreferrer">Source code ↗</a>
        <button>Close</button>
      </form>
    </dialog>, document.body)}
  </>;
}
