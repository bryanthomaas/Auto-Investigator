import asyncio
import gzip
import json
import logging
import os
import tempfile
import threading
import time
import zipfile
from collections import OrderedDict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, AsyncGenerator, Dict, List, Optional

logger = logging.getLogger(__name__)

from config import settings
from engine.agent import (
    analyze_method_with_ai,
    ask_codebase_question,
    review_pull_request_with_ai,
    run_investigation_agent,
)
from engine.github_pr import build_pr_body, build_pr_title, create_pull_request
from engine.java_index import index_java_project
from engine.models import InvestigationReport, PullRequestResult, ToolTraceEvent
from engine.repo import (
    clone_repository,
    get_changed_files_map,
    read_repo_bundle,
    safe_rmtree,
    validate_repo_url,
)

MAX_IN_MEMORY_JOBS = 50
MAX_SOURCE_CACHE_JOBS = 6
TERMINAL_STATES = {"COMPLETED", "FAILED"}


class JobManager:
    def __init__(self, jobs_dir: Optional[str | Path] = None, cache_dir: Optional[str | Path] = None):
        self.jobs_dir = Path(jobs_dir or settings.jobs_dir)
        self.cache_dir = Path(cache_dir or settings.cache_dir)
        self.jobs_dir.mkdir(parents=True, exist_ok=True)
        self.cache_dir.mkdir(parents=True, exist_ok=True)

        self.jobs: "OrderedDict[str, Dict]" = OrderedDict()
        self.sources_cache: "OrderedDict[str, Dict[str, str]]" = OrderedDict()
        self._sources_lock = threading.Lock()
        self.subscribers: Dict[str, List[asyncio.Queue]] = {}
        self._sem_loop: Optional[asyncio.AbstractEventLoop] = None
        self._job_semaphore: Optional[asyncio.Semaphore] = None

        # Best-effort cleanup of any orphaned repo working dirs left behind by interrupted jobs
        for orphan in self.jobs_dir.glob("*/repo"):
            if orphan.is_dir():
                safe_rmtree(orphan)

    def _get_job_semaphore(self) -> asyncio.Semaphore:
        loop = asyncio.get_running_loop()
        if self._job_semaphore is None or self._sem_loop is not loop:
            self._sem_loop = loop
            self._job_semaphore = asyncio.Semaphore(max(1, settings.max_concurrent_jobs))
        return self._job_semaphore

    def _job_dir(self, job_id: str) -> Path:
        return self.jobs_dir / job_id

    def _result_file(self, job_id: str) -> Path:
        return self._job_dir(job_id) / "result.json"

    def _changed_files_path(self, job_id: str) -> Path:
        return self._job_dir(job_id) / "changed_files.json"

    def _sources_file(self, job_id: str) -> Path:
        return self._job_dir(job_id) / "sources.json.gz"

    def _save_sources(self, job_id: str, java_sources: Dict[str, str]) -> None:
        if not java_sources:
            return
        jdir = self._job_dir(job_id)
        jdir.mkdir(parents=True, exist_ok=True)
        with gzip.open(self._sources_file(job_id), "wt", encoding="utf-8", compresslevel=4) as gz:
            json.dump(java_sources, gz)
        with self._sources_lock:
            self.sources_cache[job_id] = java_sources
            self.sources_cache.move_to_end(job_id)
            while len(self.sources_cache) > MAX_SOURCE_CACHE_JOBS:
                self.sources_cache.popitem(last=False)

    def load_job_sources(self, job_id: str) -> Dict[str, str]:
        with self._sources_lock:
            if job_id in self.sources_cache:
                self.sources_cache.move_to_end(job_id)
                return self.sources_cache[job_id]
        sfile = self._sources_file(job_id)
        if not sfile.is_file():
            return {}
        try:
            with gzip.open(sfile, "rt", encoding="utf-8") as gz:
                data = json.load(gz)
            if isinstance(data, dict):
                with self._sources_lock:
                    self.sources_cache[job_id] = data
                    self.sources_cache.move_to_end(job_id)
                    while len(self.sources_cache) > MAX_SOURCE_CACHE_JOBS:
                        self.sources_cache.popitem(last=False)
                return data
        except (OSError, json.JSONDecodeError):
            return {}
        return {}

    def get_code_snippet(
        self,
        job_id: str,
        file_path: str,
        start_line: int = 1,
        end_line: Optional[int] = None,
    ) -> Dict[str, Any]:
        sources = self.load_job_sources(job_id)
        raw = sources.get(file_path)
        if raw is None:
            raise KeyError(f"Source snippet not available for '{file_path}'.")
        lines = raw.splitlines()
        s = max(1, min(len(lines), int(start_line)))
        e = min(len(lines), int(end_line) if end_line else min(len(lines), s + 40))
        if e < s:
            e = min(len(lines), s + 25)
        # Cap snippet span to 140 lines to keep responses crisp
        e = min(e, s + 139)
        sliced = lines[s - 1 : e]
        return {
            "file_path": file_path,
            "start_line": s,
            "end_line": e,
            "total_lines": len(lines),
            "code": "\n".join(sliced),
            "lines": [{"line": s + idx, "text": txt} for idx, txt in enumerate(sliced)],
        }

    def get_file_content(
        self,
        job_id: str,
        file_path: str,
        max_lines: int = 1500,
    ) -> Dict[str, Any]:
        if not file_path or file_path.startswith(("/", "\\")) or ".." in Path(file_path).parts:
            raise ValueError("Invalid relative file path.")
        sources = self.load_job_sources(job_id)
        raw = sources.get(file_path)
        if raw is None:
            raise KeyError(f"File '{file_path}' is not available in this job snapshot.")
        lines = raw.splitlines()
        truncated = len(lines) > max_lines
        visible = lines[:max_lines]
        return {
            "file_path": file_path,
            "total_lines": len(lines),
            "truncated": truncated,
            "code": "\n".join(visible),
            "lines": [{"line": idx + 1, "text": txt} for idx, txt in enumerate(visible)],
        }

    def _cache_job(self, job_id: str, data: Dict) -> None:
        self.jobs[job_id] = data
        self.jobs.move_to_end(job_id)
        while len(self.jobs) > MAX_IN_MEMORY_JOBS:
            self.jobs.popitem(last=False)

    def _persist_job(self, job_id: str, data: Dict) -> None:
        jdir = self._job_dir(job_id)
        jdir.mkdir(parents=True, exist_ok=True)
        fd, tmp_name = tempfile.mkstemp(prefix="result-", suffix=".tmp", dir=str(jdir))
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                json.dump(data, fh, indent=2)
            os.replace(tmp_name, self._result_file(job_id))
        except Exception:
            if os.path.exists(tmp_name):
                os.unlink(tmp_name)
            raise

    def get_job(self, job_id: str) -> Optional[Dict]:
        if job_id in self.jobs:
            return self.jobs[job_id]
        rfile = self._result_file(job_id)
        if rfile.is_file():
            try:
                data = json.loads(rfile.read_text(encoding="utf-8"))
                self._cache_job(job_id, data)
                return data
            except (OSError, json.JSONDecodeError):
                return None
        return None

    async def broadcast_event(
        self,
        job_id: str,
        status: str,
        message: str,
        progress: int,
        report: Optional[InvestigationReport] = None,
        download_url: Optional[str] = None,
        error: Optional[str] = None,
        trace_event: Optional[ToolTraceEvent] = None,
        pr_preview: Optional[Dict] = None,
    ) -> None:
        existing = self.jobs.get(job_id, {})
        tool_trace = list(existing.get("tool_trace", []))
        if trace_event is not None:
            tool_trace.append(trace_event.model_dump())
        elif report is not None:
            tool_trace = [t.model_dump() for t in report.tool_trace]

        job_data = {
            "job_id": job_id,
            "status": status,
            "message": message,
            "progress": progress,
            "download_url": download_url if download_url is not None else existing.get("download_url"),
            "report": report.model_dump() if report is not None else existing.get("report"),
            "tool_trace": tool_trace,
            "pr_preview": pr_preview if pr_preview is not None else existing.get("pr_preview"),
            "error": error,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        self._cache_job(job_id, job_data)

        if status in TERMINAL_STATES:
            self._persist_job(job_id, job_data)

        for q in list(self.subscribers.get(job_id, [])):
            await q.put(job_data)

    async def subscribe(self, job_id: str) -> AsyncGenerator[str, None]:
        queue: asyncio.Queue = asyncio.Queue()
        self.subscribers.setdefault(job_id, []).append(queue)

        try:
            current = self.get_job(job_id)
            if current is None:
                return
            yield f"data: {json.dumps(current)}\n\n"
            if current.get("status") in TERMINAL_STATES:
                return

            while True:
                try:
                    data = await asyncio.wait_for(queue.get(), timeout=15.0)
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
                    continue
                yield f"data: {json.dumps(data)}\n\n"
                if data.get("status") in TERMINAL_STATES:
                    return
        finally:
            subs = self.subscribers.get(job_id)
            if subs and queue in subs:
                subs.remove(queue)
            if subs == []:
                self.subscribers.pop(job_id, None)

    def _package_bundle(self, job_id: str, report: InvestigationReport) -> Path:
        jdir = self._job_dir(job_id)
        out_dir = jdir / "bundle"
        safe_rmtree(out_dir)
        out_dir.mkdir(parents=True, exist_ok=True)

        (out_dir / "REPORT.md").write_text(
            f"{report.overview}\n\n---\n\n{report.failure_analysis}\n",
            encoding="utf-8",
        )
        (out_dir / "ARCHITECTURE.md").write_text(
            f"{report.architecture}\n\n```mermaid\n{report.mermaid_diagram}\n```\n",
            encoding="utf-8",
        )
        if report.git_diff:
            (out_dir / "changes.patch").write_text(report.git_diff, encoding="utf-8")
        (out_dir / "report.json").write_text(report.model_dump_json(indent=2), encoding="utf-8")

        gen_root = (out_dir / "generated_tests").resolve()
        for tf in report.generated_tests:
            rel_safe = Path(tf.path.lstrip("/\\"))
            test_dest = (gen_root / rel_safe).resolve()
            if not test_dest.is_relative_to(gen_root):
                test_dest = gen_root / Path(tf.path).name
            test_dest.parent.mkdir(parents=True, exist_ok=True)
            test_dest.write_text(tf.content, encoding="utf-8")

        zip_path = jdir / f"{job_id}_investigation.zip"
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
            for root, _, files in os.walk(out_dir):
                for fname in sorted(files):
                    fpath = Path(root) / fname
                    zf.write(fpath, fpath.relative_to(out_dir).as_posix())
        return zip_path

    async def process_job(
        self,
        job_id: str,
        repo_url: str,
        custom_api_key: Optional[str] = None,
        github_token: Optional[str] = None,
        auto_create_pr: bool = False,
        max_steps: Optional[int] = None,
    ) -> None:
        jdir = self._job_dir(job_id)
        repo_dir = jdir / "repo"
        jdir.mkdir(parents=True, exist_ok=True)
        loop = asyncio.get_running_loop()

        async with self._get_job_semaphore():
            try:
                t_start = time.monotonic()
                _, repo_name, normalized_url, is_demo = validate_repo_url(repo_url)

                # 1. Clone repository (uses local shallow mirror cache / pre-built demo template)
                await self.broadcast_event(
                    job_id,
                    "CLONING",
                    "Loading demo Java shop repository..." if is_demo else f"Cloning {normalized_url}...",
                    12,
                )
                t_clone = time.monotonic()
                cache_hit = await asyncio.to_thread(
                    clone_repository,
                    normalized_url,
                    repo_dir,
                    settings.clone_timeout_sec,
                    self.cache_dir,
                    settings.max_cached_repos,
                )
                clone_ms = int((time.monotonic() - t_clone) * 1000)

                # 2. Single-pass parallel scan & Java class/dependency indexing
                await self.broadcast_event(
                    job_id,
                    "INDEXING",
                    f"Parsing Java classes and dependencies{' (cached mirror)' if cache_hit else ''}...",
                    28,
                )
                t_index = time.monotonic()
                file_list, total_files, total_lines, languages, java_sources, all_text_sources = await asyncio.to_thread(
                    read_repo_bundle, repo_dir, settings.max_repo_files, settings.max_repo_lines
                )
                java_index = await asyncio.to_thread(
                    index_java_project, repo_dir, repo_name, file_list, java_sources
                )
                index_ms = int((time.monotonic() - t_index) * 1000)

                # 3. Run autonomous investigation agent (streams live tool trace over SSE)
                await self.broadcast_event(
                    job_id,
                    "INVESTIGATING",
                    f"Indexed {len(java_index.classes)} Java classes in {index_ms}ms — starting investigation...",
                    40,
                )

                def _log_future_error(fut) -> None:
                    try:
                        fut.result()
                    except Exception as cb_exc:
                        logger.warning("Failed broadcasting SSE event for job %s: %s", job_id, cb_exc)

                def _on_agent_event(stage: str, msg: str, prog: int, evt: Optional[ToolTraceEvent]) -> None:
                    fut = asyncio.run_coroutine_threadsafe(
                        self.broadcast_event(job_id, stage, msg, prog, trace_event=evt),
                        loop,
                    )
                    fut.add_done_callback(_log_future_error)

                t_agent = time.monotonic()
                report = await asyncio.to_thread(
                    run_investigation_agent,
                    repo_dir=repo_dir,
                    repo_name=repo_name,
                    repo_url=normalized_url,
                    is_demo=is_demo,
                    file_tree=file_list,
                    total_files=total_files,
                    total_lines=total_lines,
                    languages=languages,
                    java_index=java_index,
                    cache_dir=self.cache_dir,
                    api_key=custom_api_key,
                    max_steps=max_steps,
                    on_event=_on_agent_event,
                    java_sources=java_sources,
                )
                agent_ms = int((time.monotonic() - t_agent) * 1000)
                total_ms = int((time.monotonic() - t_start) * 1000)
                report.cache_hit = bool(cache_hit)
                report.timings_ms = {
                    "clone_ms": clone_ms,
                    "index_ms": index_ms,
                    "agent_ms": agent_ms,
                    "total_ms": total_ms,
                }

                # Persist compressed repository sources for instant method snippets, file tree viewer & Ask AI
                await asyncio.to_thread(self._save_sources, job_id, all_text_sources or java_sources)

                # Capture modified/generated files map for on-demand PR creation before cleanup
                changed_files = await asyncio.to_thread(get_changed_files_map, repo_dir)
                self._changed_files_path(job_id).write_text(json.dumps(changed_files, indent=2), encoding="utf-8")

                pr_preview = {
                    "can_create_live_pr": (not is_demo) and bool(changed_files),
                    "branch_name": f"auto-investigator/fix-{job_id[:8]}",
                    "title": build_pr_title(report),
                    "body": build_pr_body(report),
                    "files": sorted(changed_files.keys()),
                }

                # Optional autonomous PR creation if explicitly requested with a GitHub token
                effective_gh_token = (github_token or settings.github_token or "").strip()
                if auto_create_pr and not is_demo and changed_files and effective_gh_token:
                    await self.broadcast_event(job_id, "VERIFYING", "Opening GitHub Pull Request...", 92, report=report)
                    try:
                        pr_res = await create_pull_request(
                            repo_url=normalized_url,
                            github_token=effective_gh_token,
                            changed_files=changed_files,
                            title=pr_preview["title"],
                            body=pr_preview["body"],
                            branch_name=pr_preview["branch_name"],
                        )
                        report.pull_request = pr_res
                    except Exception as pr_exc:
                        report.llm_warning = (
                            f"{report.llm_warning} | Auto-PR failed: {pr_exc}"
                            if report.llm_warning
                            else f"Auto-PR failed: {pr_exc}"
                        )

                # 4. Package downloadable bundle
                await self.broadcast_event(
                    job_id,
                    "VERIFYING",
                    "Packaging investigation report, tests, and patch bundle...",
                    95,
                    report=report,
                    pr_preview=pr_preview,
                )
                await asyncio.to_thread(self._package_bundle, job_id, report)

                await self.broadcast_event(
                    job_id,
                    "COMPLETED",
                    "Investigation complete!",
                    100,
                    report=report,
                    download_url=f"/api/job/{job_id}/download",
                    pr_preview=pr_preview,
                )
            except Exception as exc:
                await self.broadcast_event(
                    job_id,
                    "FAILED",
                    f"Investigation failed: {exc}",
                    0,
                    error=str(exc),
                )
            finally:
                await asyncio.to_thread(safe_rmtree, repo_dir)

    async def create_pr_for_job(
        self,
        job_id: str,
        github_token: Optional[str] = None,
        title: Optional[str] = None,
        body: Optional[str] = None,
        include_tests: bool = True,
        transport=None,
    ) -> PullRequestResult:
        job = self.get_job(job_id)
        if not job or job.get("status") != "COMPLETED" or not job.get("report"):
            raise KeyError("Completed investigation job not found.")

        report = InvestigationReport.model_validate(job["report"])
        cf_path = self._changed_files_path(job_id)
        if not cf_path.is_file():
            raise ValueError("No proposed file changes found for this job.")

        changed_files: Dict[str, str] = json.loads(cf_path.read_text(encoding="utf-8"))
        if not include_tests:
            test_paths = {tf.path for tf in report.generated_tests}
            changed_files = {k: v for k, v in changed_files.items() if k not in test_paths}

        token = (github_token or settings.github_token or "").strip()
        branch_name = f"auto-investigator/fix-{job_id[:8]}"
        try:
            pr_res = await create_pull_request(
                repo_url=report.repo_url,
                github_token=token,
                changed_files=changed_files,
                title=(title or build_pr_title(report)).strip(),
                body=(body or build_pr_body(report)).strip(),
                branch_name=branch_name,
                transport=transport,
            )
        except RuntimeError as exc:
            if "422" in str(exc) and "already exists" in str(exc).lower():
                retry_branch = f"{branch_name}-{int(time.time()) % 10000}"
                pr_res = await create_pull_request(
                    repo_url=report.repo_url,
                    github_token=token,
                    changed_files=changed_files,
                    title=(title or build_pr_title(report)).strip(),
                    body=(body or build_pr_body(report)).strip(),
                    branch_name=retry_branch,
                    transport=transport,
                )
            else:
                raise

        # Persist updated PR link onto the job record
        report.pull_request = pr_res
        job["report"] = report.model_dump()
        self._cache_job(job_id, job)
        self._persist_job(job_id, job)
        return pr_res

    async def ask_codebase(
        self,
        job_id: str,
        question: str,
        history: Optional[List[Dict[str, str]]] = None,
        api_key: Optional[str] = None,
        client_override: Any = None,
    ) -> Dict[str, Any]:
        job = self.get_job(job_id)
        if not job or not job.get("report"):
            raise KeyError("Completed investigation job not found.")
        report = InvestigationReport.model_validate(job["report"])
        sources = await asyncio.to_thread(self.load_job_sources, job_id)
        return await asyncio.to_thread(
            ask_codebase_question,
            report=report,
            sources=sources,
            question=question,
            history=history,
            api_key=api_key,
            client_override=client_override,
        )

    async def analyze_method(
        self,
        job_id: str,
        file_path: str,
        class_name: str,
        method_name: str,
        signature: str,
        start_line: int,
        end_line: Optional[int] = None,
        action: str = "explain",
        api_key: Optional[str] = None,
        client_override: Any = None,
    ) -> Dict[str, Any]:
        job = self.get_job(job_id)
        if not job or not job.get("report"):
            raise KeyError("Completed investigation job not found.")
        report = InvestigationReport.model_validate(job["report"])
        snippet_data = await asyncio.to_thread(
            self.get_code_snippet, job_id, file_path, start_line, end_line
        )
        return await asyncio.to_thread(
            analyze_method_with_ai,
            report=report,
            file_path=file_path,
            class_name=class_name,
            method_name=method_name,
            signature=signature,
            snippet=snippet_data["code"],
            action=action,
            api_key=api_key,
            client_override=client_override,
        )

    async def review_pr(
        self,
        job_id: str,
        pr_title: str = "",
        pr_body: str = "",
        api_key: Optional[str] = None,
        client_override: Any = None,
    ) -> Dict[str, Any]:
        job = self.get_job(job_id)
        if not job or not job.get("report"):
            raise KeyError("Completed investigation job not found.")
        report = InvestigationReport.model_validate(job["report"])
        return await asyncio.to_thread(
            review_pull_request_with_ai,
            report=report,
            pr_title=pr_title,
            pr_body=pr_body,
            api_key=api_key,
            client_override=client_override,
        )


job_manager = JobManager()
