"""Server-owned fixed designs. Only opaque, server-generated IDs reach the filesystem."""

import asyncio
import json
import os
from pathlib import Path
import shutil
import sqlite3
import sys
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse

from .automation import MAX_BYTES, _design_cases
from .limits import setting


async def local_client(request: Request):
    # A cross-origin browser cannot send this header without a successful preflight.
    if (
        request.headers.get("x-studio-queue") != "1"
        or request.headers.get("sec-fetch-site", "same-origin") != "same-origin"
    ):
        raise HTTPException(403, "Open the queue from Studio.")


class Background:
    """One local queue per storage directory, with shared server admission limits."""

    def __init__(self, slot):
        self.slot = slot
        self.tasks = {}
        self.db = self.lock = None
        self.root = Path(os.environ.get("OPTIFEM_JOB_DIR", Path.home() / ".optifem" / "jobs"))
        router = self.router = APIRouter(prefix="/api/jobs", dependencies=[Depends(local_client)])
        router.add_api_route("", self.list_jobs)
        router.add_api_route("", self.submit, methods=["POST"], status_code=202)
        router.add_api_route("/{job}/results", self.results)
        router.add_api_route("/{job}/setup", self.setup)
        router.add_api_route("/{job}/{action}", self.control, methods=["POST"])

    def connect(self):
        if self.db is not None:
            return self.db
        self.root.mkdir(parents=True, mode=0o700, exist_ok=True)
        # Separate lock so checkpoints can be committed while this server owns the queue.
        lock = sqlite3.connect(self.root / "owner.sqlite", timeout=0)
        try:
            lock.execute("BEGIN EXCLUSIVE")
        except sqlite3.OperationalError as error:
            lock.close()
            raise HTTPException(409, "Another Studio server owns this queue. Set OPTIFEM_JOB_DIR.") from error
        self.lock = lock
        db = sqlite3.connect(self.root / "jobs.sqlite", isolation_level=None)
        db.row_factory = sqlite3.Row
        db.execute("""CREATE TABLE IF NOT EXISTS jobs (
            id TEXT PRIMARY KEY, title TEXT, state TEXT, done INTEGER, total INTEGER,
            share REAL, error TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP)""")
        db.execute("UPDATE jobs SET state='Paused' WHERE state IN ('Queued','Running')")
        self.db = db
        return db

    async def close(self):
        for task in self.tasks.values():
            task.cancel()
        await asyncio.gather(*self.tasks.values(), return_exceptions=True)
        if self.db is not None:
            self.db.execute("UPDATE jobs SET state='Paused' WHERE state IN ('Queued','Running')")
            self.db.close()
            self.db = None
        if self.lock is not None:
            self.lock.close()
            self.lock = None

    async def list_jobs(self):
        return [dict(row) for row in self.connect().execute("SELECT * FROM jobs ORDER BY rowid DESC")]

    async def submit(self, request: Request):
        raw = bytearray()
        async for part in request.stream():
            if len(raw) + len(part) > MAX_BYTES:
                raise HTTPException(413, "Design exceeds 64 MiB.")
            raw.extend(part)
        try:
            design = json.loads(raw)
            cases = await asyncio.to_thread(_design_cases, design)
            shares = [case["model"].get("ramPercent", 40) for case in cases]
            setup = design.get("setup")
            if setup is not None and not isinstance(setup, dict):
                raise ValueError
            title = design.get("title", "Study")
            if not isinstance(title, str) or any(type(s) not in (int, float) or not 5 <= s <= 80 for s in shares):
                raise ValueError
        except (ValueError, TypeError, RecursionError, OverflowError) as error:
            raise HTTPException(422, "Invalid resolved design or RAM share.") from error
        db = self.connect()
        if db.execute("SELECT COUNT(*) FROM jobs").fetchone()[0] >= setting("SAVED_JOBS", 32, 1024):
            raise HTTPException(409, "Queue storage is full. Delete a saved job first.")
        job = uuid4().hex
        folder = self.root / job
        folder.mkdir(mode=0o700)
        try:
            (folder / "design.json").write_bytes(raw)
            if setup is not None:
                (folder / "setup.ofstudy").write_text(json.dumps(setup, ensure_ascii=False), encoding="utf-8")
            db.execute(
                "INSERT INTO jobs(id,title,state,done,total,share) VALUES(?,?,'Queued',0,?,?)",
                (job, title[:160], len(cases), max(shares)),
            )
        except Exception:
            shutil.rmtree(folder)
            raise
        self.schedule(job, max(shares))
        return {"id": job}

    def schedule(self, job, share):
        task = asyncio.create_task(self.run(job, share))
        self.tasks[job] = task
        task.add_done_callback(lambda finished: self.tasks.pop(job, None) if self.tasks.get(job) is finished else None)

    async def run(self, job, share):
        db = self.db
        folder = self.root / job
        try:
            async with self.slot(share):
                db.execute("UPDATE jobs SET state='Running' WHERE id=?", (job,))
                spawn = asyncio.create_task(
                    asyncio.create_subprocess_exec(
                        sys.executable,
                        "-m",
                        "optifem_studio.background",
                        str(folder),
                        stdout=asyncio.subprocess.PIPE,
                        stderr=asyncio.subprocess.DEVNULL,
                    )
                )
                try:
                    process = await asyncio.shield(spawn)
                    while line := await process.stdout.readline():
                        if line.strip().isdigit():
                            db.execute("UPDATE jobs SET done=? WHERE id=?", (int(line), job))
                    if await process.wait() or not (folder / "results.json").is_file():
                        raise RuntimeError(
                            "The study failed. Check the inputs, runtime and storage limits before retrying."
                        )
                    db.execute("UPDATE jobs SET state='Completed', done=total WHERE id=?", (job,))
                finally:
                    process = await spawn
                    if process.returncode is None:
                        try:
                            process.kill()
                        except ProcessLookupError:
                            pass
                        await process.communicate()
        except asyncio.CancelledError:
            db.execute("UPDATE jobs SET state='Paused' WHERE id=?", (job,))
            raise
        except (OSError, RuntimeError, ValueError) as error:
            db.execute("UPDATE jobs SET state='Failed', error=? WHERE id=?", (str(error)[:250], job))

    async def control(self, job: str, action: str):
        db = self.connect()
        row = db.execute("SELECT * FROM jobs WHERE id=?", (job,)).fetchone()
        if not row:
            raise HTTPException(404, "Unknown job.")
        if action == "pause" and job in self.tasks:
            task = self.tasks[job]
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
            db.execute("UPDATE jobs SET state='Paused' WHERE id=? AND state='Queued'", (job,))
        elif action == "resume" and job not in self.tasks and row["state"] in ("Paused", "Failed"):
            db.execute("UPDATE jobs SET state='Queued',error=NULL WHERE id=?", (job,))
            self.schedule(job, row["share"])
        elif action == "delete" and job not in self.tasks:
            shutil.rmtree(self.root / job)
            db.execute("DELETE FROM jobs WHERE id=?", (job,))
        else:
            raise HTTPException(409, "Refresh the queue and check the job state.")
        return {"id": job}

    async def setup(self, job: str):
        if not self.connect().execute("SELECT 1 FROM jobs WHERE id=?", (job,)).fetchone():
            raise HTTPException(404, "Unknown job.")
        path = self.root / job / "setup.ofstudy"
        if not path.is_file():
            raise HTTPException(404, "This job has no browser setup.")
        return FileResponse(path, filename="setup.ofstudy", headers={"Cache-Control": "no-store"})

    async def results(self, job: str):
        if not self.connect().execute("SELECT 1 FROM jobs WHERE id=? AND state='Completed'", (job,)).fetchone():
            raise HTTPException(404, "No completed results.")
        return FileResponse(
            self.root / job / "results.json", filename="results.json", headers={"Cache-Control": "no-store"}
        )


if __name__ == "__main__":
    from .automation import read_table, run_design, write_table

    folder = Path(sys.argv[1])
    output = folder / "results.json"
    if not output.exists():
        table = run_design(
            read_table(folder / "design.json"),
            folder,
            resume=True,
            progress=lambda i, total, metrics: print(i, flush=True),
        )
        write_table(table, output)
