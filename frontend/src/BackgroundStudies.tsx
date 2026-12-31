import { useEffect, useState } from "react";

type Job = {
  id: string;
  title: string;
  state: "Queued" | "Running" | "Paused" | "Failed" | "Completed";
  done: number;
  total: number;
  created: string;
  error?: string;
};

async function queue(path = "", method = "GET", body?: string) {
  const res = await fetch("/api/jobs" + path, {
    method, body, cache: "no-store",
    headers: { "X-Studio-Queue": "1", "Content-Type": "application/json" },
  });
  if (!res.ok) {
    const problem = await res.json().catch(() => undefined);
    throw Error(problem?.detail || "Unable to access the local queue.");
  }
  return res;
}

export function BackgroundStudies({ design, inspect }: {
  design?: () => string;
  inspect?: (file: File) => Promise<void>;
}) {
  const [jobs, show] = useState<Job[]>([]);
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const list: Job[] = await (await queue()).json();
        if (!closed) show(list);
      } catch (e) {
        if (!closed) fail((e as Error).message);
      } finally {
        if (!closed) timer = setTimeout(poll, 1800);
      }
    }
    void poll();
    return () => { closed = true; clearTimeout(timer); };
  }, [revision]);

  async function act(action: string, job?: Job) {
    if (action === "delete" && !confirm("Delete this server job, results and all its checkpoints?")) return;
    setBusy(true);
    fail("");
    try {
      if (!job && design) await queue("", "POST", design());
      else if (job && (action === "open" || action === "download" || action === "setup")) {
        const setup = action === "setup";
        const response = await queue("/" + job.id + (setup ? "/setup" : "/results"));
        const file = new File([await response.blob()], setup ? "setup.ofstudy" : "results.json");
        if (action === "open") await inspect?.(file);
        else {
          const link = document.createElement("a");
          link.href = URL.createObjectURL(file);
          link.download = file.name;
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 30000);
        }
      } else if (job) await queue("/" + job.id + "/" + action, "POST");
      refresh(n => n + 1);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="server-studies" aria-label="Background studies">
    <strong>Background studies · {jobs.length}</strong>
    <p>Keep the local server running. You can close the tab and return here to review results.
      Each job saves its inputs and one project per sample on this computer.</p>
    {design && <button className="primary" disabled={busy} onClick={() => act("start")}>Run in background</button>}
    {error && <p role="alert">{error}</p>}
    {jobs.map(job => {
      const active = job.state === "Running" || job.state === "Queued";
      return <article key={job.id}>
        <b>{job.title}</b>
        <small>{job.created} UTC · {job.id.slice(0,8)}</small>
        <div>{job.state} · {job.done} / {job.total}</div>
        <progress value={job.done} max={job.total} aria-label={job.title} />
        {job.error && <p role="alert">{job.error}</p>}
        <div className="plot-actions">
          <button disabled={busy} onClick={() => act("setup", job)}>Download setup</button>
          {active ? <button disabled={busy} onClick={() => act("pause", job)}>Pause job</button> :
            job.state === "Completed" ? <>
              {inspect && <button disabled={busy} onClick={() => act("open", job)}>Import into this study</button>}
              <button disabled={busy} onClick={() => act("download", job)}>Download results.json</button>
            </> : <button disabled={busy} onClick={() => act("resume", job)}>Resume job</button>}
          {!active && <button disabled={busy} onClick={() => act("delete", job)}>Delete job</button>}
        </div>
      </article>;
    })}
  </section>;
}
