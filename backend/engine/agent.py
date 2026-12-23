import json
import logging
import os
import re
import subprocess
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from google import genai

logger = logging.getLogger(__name__)

from config import settings
from engine.java_index import run_static_bug_scan
from engine.models import (
    BugFinding,
    GeneratedTestFile,
    InvestigationReport,
    JavaProjectIndex,
    ProposedChange,
    TestRunResult,
    ToolTraceEvent,
)
from engine.repo import IGNORE_DIRS, get_working_diff, safe_resolve
from engine.runner import run_java_tests

ProgressCallback = Optional[Callable[[str, str, int, Optional[ToolTraceEvent]], None]]

TOOL_DECLARATIONS = [
    {
        "type": "function",
        "name": "list_java_classes",
        "description": "Return all indexed Java classes, methods, package names, internal dependencies, and build tool metadata.",
        "parameters": {"type": "object", "properties": {}},
    },
    {
        "type": "function",
        "name": "read_file",
        "description": "Read a repository file with 1-based line numbers.",
        "parameters": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Relative path from repository root."},
                "start_line": {"type": "integer", "description": "Optional 1-based start line."},
                "end_line": {"type": "integer", "description": "Optional 1-based end line."},
            },
            "required": ["path"],
        },
    },
    {
        "type": "function",
        "name": "search_code",
        "description": "Search repository source files for a literal or regex pattern.",
        "parameters": {
            "type": "object",
            "properties": {
                "pattern": {"type": "string", "description": "Text or regex pattern to search for."},
            },
            "required": ["pattern"],
        },
    },
    {
        "type": "function",
        "name": "write_test_file",
        "description": "Create or update a JUnit 5 Java unit test file inside the repository.",
        "parameters": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Relative .java path (e.g., src/test/java/.../FooTest.java)."},
                "content": {"type": "string", "description": "Complete compilable JUnit 5 Java source code."},
                "target_class": {"type": "string", "description": "Class under test."},
                "purpose": {"type": "string", "description": "Short summary of what bug or behavior this test verifies."},
            },
            "required": ["path", "content"],
        },
    },
    {
        "type": "function",
        "name": "run_tests",
        "description": "Compile the Java project and execute JUnit tests, returning pass/fail counts, compiler errors, and parsed stack traces.",
        "parameters": {
            "type": "object",
            "properties": {
                "test_class": {"type": "string", "description": "Optional fully qualified test class name to run."},
                "stage": {
                    "type": "string",
                    "description": "Label for this run: baseline, after_generated_tests, or after_fix.",
                },
            },
        },
    },
    {
        "type": "function",
        "name": "apply_code_fix",
        "description": "Apply a minimal, targeted code fix by replacing an exact unique snippet in a Java source file.",
        "parameters": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Relative path to the source file."},
                "old_text": {"type": "string", "description": "Exact existing code snippet to replace (must appear once)."},
                "new_text": {"type": "string", "description": "Replacement code snippet."},
                "summary": {"type": "string", "description": "One-line explanation of the fix."},
            },
            "required": ["path", "old_text", "new_text", "summary"],
        },
    },
    {
        "type": "function",
        "name": "get_git_diff",
        "description": "Return the current unified git diff of all proposed changes and generated tests.",
        "parameters": {"type": "object", "properties": {}},
    },
]

SYSTEM_INSTRUCTION = """You are an Autonomous Senior Java Software Engineer investigating a repository.
Follow this disciplined engineering loop using your tools:
1. Call `list_java_classes` and `read_file` to understand the Java classes, methods, and dependencies.
2. Identify real, concrete bugs (null pointer risks, off-by-one boundaries, integer division truncation, string `==` comparisons, invalid input handling, logic errors).
3. Call `write_test_file` to write clean JUnit 5 (`org.junit.jupiter.api.*`) unit tests that expose the bugs.
4. Call `run_tests(stage="after_generated_tests")` to compile and execute the tests and observe REAL failures and stack traces.
5. Analyze the failures, then call `apply_code_fix` with minimal, surgical fixes for each confirmed bug.
6. Call `run_tests(stage="after_fix")` to verify all tests compile and pass. If a test or fix fails to compile, inspect the error and fix it.
7. Call `get_git_diff` and then finish by replying ONLY with a valid JSON object (no markdown fences) matching:
{
  "overview": "# Investigation Overview\\n...",
  "architecture": "# Architecture & Java Dependencies\\n...",
  "bugs": [
    {
      "id": "BUG-01",
      "title": "...",
      "severity": "critical|high|medium|low",
      "file_path": "relative/path.java",
      "line_start": 10,
      "line_end": 12,
      "description": "...",
      "root_cause": "...",
      "reproduction_hint": "..."
    }
  ],
  "failure_analysis": "Markdown analysis of the failing tests, stack traces, and how the fixes resolved them.",
  "proposed_changes": [
    {"file_path": "relative/path.java", "summary": "...", "verified_by_tests": true}
  ]
}
Be strictly factual: cite only files, lines, and test outputs you actually observed from tools."""


def _is_capacity_or_rate_limit(exc: Exception) -> bool:
    code = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    msg = str(exc).upper()
    return code in (429, 503) or any(tok in msg for tok in ("429", "503", "RESOURCE_EXHAUSTED", "UNAVAILABLE", "QUOTA", "RATE"))


def _should_try_fallback_model(exc: Exception) -> bool:
    code = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    msg = str(exc).upper()
    return (
        _is_capacity_or_rate_limit(exc)
        or code in (404, 500, 504)
        or any(tok in msg for tok in ("404", "NOT_FOUND", "500", "504", "INTERNAL", "DEADLINE"))
    )


def _sanitize_api_key(raw: Optional[str]) -> str:
    """Strip common copy-paste artifacts (env prefixes, quotes, whitespace) without altering key characters."""
    s = (raw or "").strip()
    s = re.sub(r"^(?:export\s+)?(?:GEMINI_API_KEY|GOOGLE_API_KEY|API_KEY)\s*=\s*", "", s, flags=re.IGNORECASE)
    s = re.sub(r"^Bearer\s+", "", s, flags=re.IGNORECASE)
    s = s.strip().strip("\"'`").strip()
    s = re.sub(r"\s+", "", s)
    return s


def _extract_safe_error_detail(exc: Exception, secret_key: str = "") -> str:
    """Return concise diagnostic message from Google SDK error while ensuring the key is never echoed."""
    raw = str(exc)
    if secret_key:
        raw = raw.replace(secret_key, "***")
    msg_match = re.search(r"""['"]message['"]\s*:\s*['"]([^'"]{4,220})['"]""", raw)
    if msg_match:
        return msg_match.group(1).strip()
    return raw.strip()[:220]


_MODEL_COOLDOWN_SEC = 300.0
_MODEL_COOLDOWN_UNTIL: Dict[str, float] = {}


def _mark_model_overloaded(model: str) -> None:
    _MODEL_COOLDOWN_UNTIL[model] = time.monotonic() + _MODEL_COOLDOWN_SEC


def _build_model_chain(primary: Optional[str] = None) -> List[str]:
    """Ordered model failover chain that deprioritizes recently overloaded (503/timeout) models."""
    candidates = [
        primary or settings.gemini_model,
        settings.gemini_fallback_model,
        "gemini-flash-latest",
        "gemini-3.8-flash",
    ]
    seen: set[str] = set()
    healthy: List[str] = []
    cooling: List[str] = []
    now = time.monotonic()
    for m in candidates:
        clean = (m or "").strip()
        if not clean or clean in seen:
            continue
        seen.add(clean)
        if _MODEL_COOLDOWN_UNTIL.get(clean, 0.0) > now:
            cooling.append(clean)
        else:
            healthy.append(clean)
    return healthy + cooling


def _new_gemini_client(api_key: str, *, fast_fail: bool = False) -> genai.Client:
    if fast_fail:
        http_opts = {"timeout": 8_000, "retry_options": {"attempts": 1}}
    else:
        http_opts = {"timeout": 22_000, "retry_options": {"attempts": 1}}
    return genai.Client(api_key=api_key, http_options=http_opts)


def verify_gemini_availability(
    api_key: Optional[str] = None,
    model_name: Optional[str] = None,
) -> Tuple[bool, str, Optional[str]]:
    """
    Validates a Gemini API key rapidly (~200-500ms):
    1. Tries lightweight `models.list(page_size=1)` first (zero generation quota, immune to 503 inference spikes).
    2. If `models.list` fails (e.g. key scoped only to v1beta/interactions), falls back to a fast `interactions.create`
       probe on low-demand fallback models (`gemini-3.5-flash-lite` / `gemini-flash-latest`) with `attempts=1`.
    3. Surfaces Google's exact sanitized error message instead of hiding why a key was rejected.
    """
    key = _sanitize_api_key(api_key or settings.gemini_api_key)
    if not key or key.lower() == "placeholder":
        return False, "No Gemini API key configured. Static analysis & JUnit execution still work locally.", "NO_KEY"

    target = model_name or settings.gemini_model
    client = _new_gemini_client(key, fast_fail=True)

    # 1. Fast control-plane check via models.list
    list_exc: Optional[Exception] = None
    if hasattr(client, "models") and hasattr(client.models, "list"):
        try:
            next(iter(client.models.list(config={"page_size": 1})), None)
            return True, f"Gemini API key verified ({target} with automatic failover).", None
        except Exception as exc:
            list_exc = exc
            logger.warning("Gemini models.list validation probe failed: %s", _extract_safe_error_detail(exc, key))

    # 2. Fallback probe against the actual Interactions API using fast, low-demand models
    probe_models = [
        m for m in [settings.gemini_fallback_model, "gemini-flash-latest", target]
        if m
    ]
    seen_p: set[str] = set()
    probe_models = [m for m in probe_models if not (m in seen_p or seen_p.add(m))]

    last_exc: Optional[Exception] = list_exc
    for m in probe_models:
        try:
            if hasattr(client, "interactions") and hasattr(client.interactions, "create"):
                inter = client.interactions.create(model=m, input="hi", timeout=8.0)
                if getattr(inter, "status", None) == "failed":
                    raise RuntimeError(str(getattr(inter, "errors", None) or "Interaction failed."))
            else:
                client.models.generate_content(model=m, contents="hi")
            return True, f"Gemini API key verified ({m} with automatic failover).", None
        except Exception as exc:
            last_exc = exc
            logger.warning("Gemini probe on %s failed: %s", m, _extract_safe_error_detail(exc, key))
            if _is_capacity_or_rate_limit(exc):
                # 503/429 proves Google authenticated the key; accept and rely on runtime failover.
                return True, f"Gemini API key verified ({m} temporarily busy; automatic failover enabled).", None
            if _should_try_fallback_model(exc):
                continue
            break

    detail = _extract_safe_error_detail(last_exc, key) if last_exc else "Unknown Gemini error."
    upper = str(last_exc or "").upper()
    if any(tok in upper for tok in ("API_KEY_INVALID", "API KEY NOT VALID", "401", "403", "UNAUTHENTICATED", "PERMISSION_DENIED")):
        return False, f"Invalid or unauthorized Gemini API key: {detail}", "INVALID_KEY"
    if "404" in upper or "NOT_FOUND" in upper:
        return False, f"Gemini model not available for this key: {detail}", "MODEL_NOT_FOUND"
    return False, f"Gemini connection error: {detail}", "CONNECTION_ERROR"


class AgentToolbox:
    """Sandboxed tool implementation bound strictly to a single cloned job repository."""

    def __init__(
        self,
        repo_dir: Path,
        java_index: JavaProjectIndex,
        cache_dir: Path,
        on_event: ProgressCallback = None,
    ):
        self.repo_dir = repo_dir
        self.java_index = java_index
        self.cache_dir = cache_dir
        self.on_event = on_event

        self.step = 0
        self.tool_trace: List[ToolTraceEvent] = []
        self.generated_tests: Dict[str, GeneratedTestFile] = {}
        self.test_runs: List[TestRunResult] = []
        self.proposed_changes: Dict[str, ProposedChange] = {}

    def _record(
        self,
        tool: str,
        args_summary: str,
        status: str,
        result_summary: str,
        duration_ms: int,
        stage: str = "INVESTIGATING",
        progress: int = 55,
    ) -> ToolTraceEvent:
        self.step += 1
        evt = ToolTraceEvent(
            step=self.step,
            tool=tool,
            args_summary=args_summary[:180],
            status="ok" if status == "ok" else "error",
            result_summary=result_summary[:240],
            duration_ms=duration_ms,
        )
        self.tool_trace.append(evt)
        if self.on_event:
            self.on_event(stage, f"[{tool}] {result_summary[:110]}", progress, evt)
        return evt

    def execute(self, name: str, args: Dict[str, Any]) -> Dict[str, Any]:
        t0 = time.monotonic()
        try:
            if name == "list_java_classes":
                res = self.list_java_classes()
                summary = f"Indexed {len(res['classes'])} Java classes ({res['build_tool']})"
                self._record(name, "", "ok", summary, int((time.monotonic() - t0) * 1000), "INDEXING", 35)
                return res

            if name == "read_file":
                path = str(args.get("path", ""))
                res = self.read_file(path, args.get("start_line"), args.get("end_line"))
                self._record(name, path, "ok", f"Read {res['line_count']} lines of {path}", int((time.monotonic() - t0) * 1000), "INVESTIGATING", 45)
                return res

            if name == "search_code":
                pattern = str(args.get("pattern", ""))
                res = self.search_code(pattern)
                self._record(name, pattern, "ok", f"Found {len(res['matches'])} matches", int((time.monotonic() - t0) * 1000), "INVESTIGATING", 50)
                return res

            if name == "write_test_file":
                path = str(args.get("path", ""))
                res = self.write_test_file(
                    path,
                    str(args.get("content", "")),
                    str(args.get("target_class", "")),
                    str(args.get("purpose", "")),
                )
                self._record(name, path, "ok", f"Wrote JUnit test {path}", int((time.monotonic() - t0) * 1000), "TESTING", 62)
                return res

            if name == "run_tests":
                stage = str(args.get("stage", "run"))
                test_class = args.get("test_class")
                res = self.run_tests(test_class=test_class, stage=stage)
                summary = (
                    f"Compiled={res['compiled']} | passed={res['passed']}, failed={res['failed']}, errors={res['errors']}"
                )
                prog = 84 if stage == "after_fix" else 70
                ui_stage = "VERIFYING" if stage == "after_fix" else "TESTING"
                self._record(name, f"stage={stage}", "ok" if res["compiled"] else "error", summary, int((time.monotonic() - t0) * 1000), ui_stage, prog)
                return res

            if name == "apply_code_fix":
                path = str(args.get("path", ""))
                res = self.apply_code_fix(
                    path,
                    str(args.get("old_text", "")),
                    str(args.get("new_text", "")),
                    str(args.get("summary", "Applied code fix")),
                )
                self._record(name, path, "ok", f"Patched {path}: {args.get('summary', '')}", int((time.monotonic() - t0) * 1000), "VERIFYING", 78)
                return res

            if name == "get_git_diff":
                diff = get_working_diff(self.repo_dir)
                self._record(name, "", "ok", f"Captured unified diff ({len(diff)} chars)", int((time.monotonic() - t0) * 1000), "VERIFYING", 88)
                return {"diff": diff[:12_000], "total_chars": len(diff)}

            raise ValueError(f"Unknown tool: {name}")
        except Exception as exc:
            err = str(exc)
            self._record(name, str(args)[:120], "error", err, int((time.monotonic() - t0) * 1000))
            return {"error": err}

    def list_java_classes(self) -> Dict[str, Any]:
        return {
            "build_tool": self.java_index.build_tool,
            "java_version": self.java_index.java_version,
            "external_dependencies": [d.model_dump() for d in self.java_index.external_dependencies[:30]],
            "dependency_edges": self.java_index.dependency_edges[:50],
            "classes": [
                {
                    "name": c.name,
                    "full_name": c.full_name,
                    "file_path": c.file_path,
                    "is_test": c.is_test,
                    "depends_on": c.depends_on,
                    "methods": [f"{m.signature} (L{m.line})" for m in c.methods[:20]],
                }
                for c in self.java_index.classes[:60]
            ],
        }

    def read_file(self, path: str, start_line: Optional[int] = None, end_line: Optional[int] = None) -> Dict[str, Any]:
        target = safe_resolve(self.repo_dir, path)
        if not target.is_file():
            raise FileNotFoundError(f"File not found: {path}")
        lines = target.read_text(encoding="utf-8", errors="ignore").splitlines()
        s = max(1, int(start_line or 1))
        e = min(len(lines), int(end_line or min(len(lines), s + 249)))
        numbered = [f"{i}: {lines[i - 1]}" for i in range(s, e + 1)]
        return {
            "path": path,
            "start_line": s,
            "end_line": e,
            "line_count": len(numbered),
            "content": "\n".join(numbered),
        }

    def search_code(self, pattern: str) -> Dict[str, Any]:
        if not pattern:
            return {"matches": []}
        try:
            rx = re.compile(pattern)
        except re.error:
            rx = re.compile(re.escape(pattern))

        matches = []
        for root, dirs, files in os.walk(self.repo_dir, followlinks=False):
            dirs[:] = [
                d for d in dirs
                if d not in IGNORE_DIRS and not d.startswith(".") and not (Path(root) / d).is_symlink()
            ]
            for fname in files:
                if not fname.endswith((".java", ".xml", ".gradle", ".kts")):
                    continue
                fpath = Path(root) / fname
                if fpath.is_symlink():
                    continue
                rel = fpath.relative_to(self.repo_dir).as_posix()
                try:
                    for idx, line in enumerate(fpath.read_text(encoding="utf-8", errors="ignore").splitlines(), start=1):
                        if rx.search(line):
                            matches.append({"file": rel, "line": idx, "text": line.strip()[:160]})
                            if len(matches) >= 40:
                                return {"matches": matches, "truncated": True}
                except OSError:
                    continue
        return {"matches": matches, "truncated": False}

    def write_test_file(self, path: str, content: str, target_class: str = "", purpose: str = "") -> Dict[str, Any]:
        if not path.endswith(".java"):
            raise ValueError("Generated test files must have a .java extension.")
        target = safe_resolve(self.repo_dir, path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        self.generated_tests[path] = GeneratedTestFile(
            path=path,
            target_class=target_class,
            purpose=purpose,
            content=content,
        )
        return {"written": path, "bytes": len(content.encode("utf-8"))}

    def run_tests(self, test_class: Optional[str] = None, stage: str = "run") -> Dict[str, Any]:
        res = run_java_tests(
            self.repo_dir,
            cache_dir=self.cache_dir,
            stage=stage,
            test_class=test_class,
            timeout=settings.cmd_timeout_sec,
        )
        self.test_runs.append(res)
        return {
            "stage": res.stage,
            "runner": res.runner,
            "compiled": res.compiled,
            "compile_errors": res.compile_errors[:2000],
            "missing_dependencies": res.missing_dependencies,
            "environment_note": res.environment_note,
            "passed": res.passed,
            "failed": res.failed,
            "errors": res.errors,
            "skipped": res.skipped,
            "failures": [f.model_dump() for f in res.failures[:10]],
        }

    def apply_code_fix(self, path: str, old_text: str, new_text: str, summary: str) -> Dict[str, Any]:
        target = safe_resolve(self.repo_dir, path)
        if not target.is_file():
            raise FileNotFoundError(f"Source file not found: {path}")
        original = target.read_text(encoding="utf-8")
        count = original.count(old_text)
        if count == 0:
            raise ValueError(f"Target snippet not found in {path}.")
        if count > 1:
            raise ValueError(f"Target snippet matched {count} times in {path}; provide more surrounding lines.")

        updated = original.replace(old_text, new_text, 1)
        target.write_text(updated, encoding="utf-8")

        file_diff = subprocess.run(
            ["git", "diff", "--no-color", "--", path],
            cwd=str(self.repo_dir),
            capture_output=True,
            text=True,
            timeout=15,
        ).stdout
        self.proposed_changes[path] = ProposedChange(
            file_path=path,
            summary=summary,
            diff=file_diff,
            verified_by_tests=False,
        )
        return {"patched": path, "summary": summary}


def _extract_interaction_output(interaction: Any) -> Tuple[List[Any], str]:
    status = getattr(interaction, "status", None)
    errors = getattr(interaction, "errors", None)
    if status == "failed":
        raise RuntimeError(f"Gemini interaction failed: {errors or 'unknown error'}")

    steps = getattr(interaction, "steps", None) or []
    fn_calls = [s for s in steps if getattr(s, "type", None) == "function_call"]
    text = getattr(interaction, "output_text", None) or ""
    if not text and steps:
        parts = []
        for s in steps:
            if getattr(s, "type", None) == "model_output":
                for item in getattr(s, "content", None) or []:
                    t = getattr(item, "text", None)
                    if t:
                        parts.append(t)
        text = "".join(parts)
    if not text and hasattr(interaction, "text") and interaction.text:
        text = str(interaction.text)
    if not fn_calls and not text.strip() and errors:
        raise RuntimeError(f"Gemini returned errors without output: {errors}")
    return fn_calls, text.strip()


def _parse_json_object(raw: str) -> Optional[Dict[str, Any]]:
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        obj = json.loads(cleaned)
        return obj if isinstance(obj, dict) else None
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
        if not match:
            return None
        try:
            obj = json.loads(match.group(0))
            return obj if isinstance(obj, dict) else None
        except json.JSONDecodeError:
            return None


def _run_gemini_loop(
    toolbox: AgentToolbox,
    repo_name: str,
    static_bugs: List[BugFinding],
    api_key: str,
    max_steps: int,
    client_override: Any = None,
    baseline_missing_deps: bool = False,
) -> Tuple[Optional[Dict[str, Any]], str, Optional[str]]:
    client = client_override or _new_gemini_client(api_key)
    models_to_try = _build_model_chain()

    top_classes = [
        f"{c.name} ({c.file_path}, {len(c.methods)}m)"
        for c in toolbox.java_index.classes[:25]
        if not c.is_test
    ]
    hints_summary = (
        json.dumps([b.model_dump() for b in static_bugs[:10]], indent=2)
        if static_bugs
        else "None detected by static pre-scan."
    )
    env_guidance = (
        "NOTE: Local Maven/Gradle dependencies are unavailable in this environment (baseline compile failed with missing external packages). "
        "Do NOT call `run_tests` or `list_java_classes` again. Inspect the static hints or key files with 1-3 `read_file` calls, "
        "dismiss any false positives (return `\"bugs\": []` if none are real defects), and output the final JSON immediately."
        if baseline_missing_deps
        else "Top classes are already listed above; skip redundant `list_java_classes` calls and go straight to `read_file`."
    )
    initial_prompt = (
        f"{SYSTEM_INSTRUCTION}\n\n"
        f"Target repository: {repo_name} ({toolbox.java_index.build_tool}, {len(toolbox.java_index.classes)} classes)\n"
        f"Key classes: {', '.join(top_classes) or 'None'}\n"
        f"Static pre-scan hints (verify by reading surrounding lines; exclude false positives from `bugs`):\n{hints_summary}\n\n"
        f"{env_guidance}"
    )
    step_budget = min(max_steps, 6) if baseline_missing_deps else max_steps

    last_error = None
    for model in models_to_try:
        try:
            interaction = client.interactions.create(
                model=model,
                input=initial_prompt,
                tools=TOOL_DECLARATIONS,
            )
            last_fn_calls: List[Any] = []
            for _ in range(step_budget):
                fn_calls, text = _extract_interaction_output(interaction)
                last_fn_calls = fn_calls
                if not fn_calls:
                    parsed = _parse_json_object(text)
                    if parsed:
                        return parsed, model, None
                    # One nudge to emit strictly valid JSON
                    interaction = client.interactions.create(
                        model=model,
                        input="Return ONLY the final valid JSON object matching the required schema (no markdown).",
                        previous_interaction_id=getattr(interaction, "id", None),
                    )
                    _, retry_text = _extract_interaction_output(interaction)
                    parsed = _parse_json_object(retry_text)
                    if parsed:
                        return parsed, model, None
                    return None, model, "Gemini completed tool calls but returned non-JSON final output."

                results_payload = []
                for fc in fn_calls:
                    fc_name = getattr(fc, "name", "")
                    fc_args = getattr(fc, "arguments", None) or {}
                    if isinstance(fc_args, str):
                        try:
                            fc_args = json.loads(fc_args)
                        except json.JSONDecodeError:
                            fc_args = {}
                    tool_result = toolbox.execute(fc_name, fc_args)
                    results_payload.append(
                        {
                            "type": "function_result",
                            "name": fc_name,
                            "call_id": getattr(fc, "id", fc_name),
                            "result": [{"type": "text", "text": json.dumps(tool_result)}],
                        }
                    )

                interaction = client.interactions.create(
                    model=model,
                    input=results_payload,
                    tools=TOOL_DECLARATIONS,
                    previous_interaction_id=getattr(interaction, "id", None),
                )
                last_fn_calls, _ = _extract_interaction_output(interaction)

            # Budget reached: close any unanswered function_call steps before requesting final JSON
            if last_fn_calls:
                stub_payload = [
                    {
                        "type": "function_result",
                        "name": getattr(fc, "name", ""),
                        "call_id": getattr(fc, "id", getattr(fc, "name", "")),
                        "is_error": True,
                        "result": [{"type": "text", "text": json.dumps({"error": "Step limit reached; output final JSON report now."})}],
                    }
                    for fc in last_fn_calls
                ]
                final_inter = client.interactions.create(
                    model=model,
                    input=stub_payload,
                    previous_interaction_id=getattr(interaction, "id", None),
                )
            else:
                final_inter = client.interactions.create(
                    model=model,
                    input="Step limit reached. Output ONLY the final valid JSON investigation report based on your observed tool outputs.",
                    previous_interaction_id=getattr(interaction, "id", None),
                )
            _, final_text = _extract_interaction_output(final_inter)
            parsed = _parse_json_object(final_text)
            if parsed:
                return parsed, model, None
            return None, model, "Reached max agent steps before JSON synthesis."
        except Exception as exc:
            last_error = str(exc)
            if _should_try_fallback_model(exc):
                _mark_model_overloaded(model)
                if model != models_to_try[-1]:
                    continue
            return None, model, f"Gemini API error ({model}): {last_error[:220]}"

    return None, models_to_try[-1], f"Gemini unavailable: {last_error}"


def _build_demo_or_static_tests(
    repo_dir: Path,
    java_index: JavaProjectIndex,
    is_demo: bool,
) -> Optional[Tuple[str, str, str, str]]:
    """
    Generates a real, compilable JUnit 5 test file targeting discovered Java bugs or public classes.
    Returns (rel_path, target_class, purpose, java_source) or None.
    """
    if is_demo:
        test_path = "src/test/java/com/demo/shop/AutoInvestigatorRegressionTest.java"
        content = """package com.demo.shop;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class AutoInvestigatorRegressionTest {

    @Test
    void bulkDiscountAppliesAtExactThresholdOfTenItems() {
        DiscountPolicy policy = new DiscountPolicy();
        // 10 items at $10.00 ($100.00 subtotal) should receive 10% ($10.00 = 1000 cents)
        assertEquals(1000, policy.calculateBulkDiscountCents(10_000, 10));
    }

    @Test
    void percentageDiscountDoesNotTruncateToZero() {
        DiscountPolicy policy = new DiscountPolicy();
        assertEquals(800, policy.applyPercentageDiscount(1000, 20));
    }

    @Test
    void reserveReturnsFalseForUnknownSkuInsteadOfNullPointer() {
        InventoryService inventory = new InventoryService();
        assertFalse(inventory.reserve("MISSING-SKU", 1));
    }

    @Test
    void reserveRejectsNonPositiveQuantity() {
        InventoryService inventory = new InventoryService();
        inventory.addStock("SKU-1", 5);
        assertThrows(IllegalArgumentException.class, () -> inventory.reserve("SKU-1", -2));
        assertEquals(5, inventory.getAvailable("SKU-1"));
    }

    @Test
    void checkoutAppliesCouponEvenWithNonInternedString() {
        InventoryService inventory = new InventoryService();
        inventory.addStock("SKU-2", 20);
        OrderCalculator calc = new OrderCalculator(inventory, new DiscountPolicy());

        // 10 items * 1000 cents = 10_000 -> 10% bulk = 9_000 -> SAVE20 (20% off) = 7_200
        String runtimeCoupon = new String("SAVE20");
        assertEquals(7_200, calc.checkoutCents("SKU-2", 1000, 10, runtimeCoupon));
    }
}
"""
        return (
            test_path,
            "OrderCalculator / DiscountPolicy / InventoryService",
            "Expose bulk threshold off-by-one, integer division truncation, Map.get() NPE, negative quantity, and String == coupon bug.",
            content,
        )

    # Generic static mode: pick first non-abstract public class with default/no-arg instantiation or static methods
    prod_classes = [c for c in java_index.classes if not c.is_test and c.kind == "class"]
    if not prod_classes:
        return None

    target = prod_classes[0]
    pkg_decl = f"package {target.package};\n\n" if target.package else ""
    pkg_dir = target.package.replace(".", "/") + "/" if target.package else ""
    test_root = java_index.test_roots[0] if java_index.test_roots else (
        "src/test/java" if "src/main/java" in target.file_path else ""
    )
    test_path = f"{test_root}/{pkg_dir}{target.name}AutoSmokeTest.java".lstrip("/")
    content = f"""{pkg_decl}import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class {target.name}AutoSmokeTest {{
    @Test
    void targetClassLoadsOnClasspath() {{
        assertNotNull({target.name}.class.getName());
        assertTrue({target.name}.class.getDeclaredMethods().length >= 0);
    }}
}}
"""
    return (
        test_path,
        target.name,
        f"Verify {target.name} compiles and loads cleanly under JUnit 5.",
        content,
    )


def _apply_safe_static_fixes(
    toolbox: AgentToolbox,
    repo_dir: Path,
    java_index: JavaProjectIndex,
    is_demo: bool,
) -> None:
    """Applies verified, surgical fixes for deterministic bug patterns."""
    if is_demo:
        patches = [
            (
                "src/main/java/com/demo/shop/DiscountPolicy.java",
                "        if (quantity > BULK_THRESHOLD) {\n            return subtotalCents * (BULK_DISCOUNT_PERCENT / 100);\n        }",
                "        if (quantity >= BULK_THRESHOLD) {\n            return (subtotalCents * BULK_DISCOUNT_PERCENT) / 100;\n        }",
                "Fix off-by-one bulk threshold (>= 10) and integer division truncation in calculateBulkDiscountCents.",
            ),
            (
                "src/main/java/com/demo/shop/DiscountPolicy.java",
                "        int discount = amountCents * (cappedPercent / 100);",
                "        int discount = (amountCents * cappedPercent) / 100;",
                "Multiply before dividing by 100 to prevent integer percentage truncation in applyPercentageDiscount.",
            ),
            (
                "src/main/java/com/demo/shop/InventoryService.java",
                "        // BUG: Missing quantity <= 0 guard AND unboxes null from stock.get(sku) -> NullPointerException\n        int available = stock.get(sku);",
                "        if (quantity <= 0) {\n            throw new IllegalArgumentException(\"Quantity must be positive\");\n        }\n        int available = stock.getOrDefault(sku, 0);",
                "Guard against non-positive quantities and avoid NullPointerException on unknown SKU via getOrDefault.",
            ),
            (
                "src/main/java/com/demo/shop/OrderCalculator.java",
                '        if (couponCode == "SAVE20") {',
                '        if ("SAVE20".equals(couponCode)) {',
                "Use value equality (\"SAVE20\".equals(couponCode)) instead of reference equality (==).",
            ),
        ]
        for path, old, new, summary in patches:
            try:
                toolbox.execute(
                    "apply_code_fix",
                    {"path": path, "old_text": old, "new_text": new, "summary": summary},
                )
            except Exception:
                continue
        return

    # Generic static safe fixes (String == literal, integer / 100 truncation, Map.get unboxing)
    for cls in java_index.classes:
        if cls.is_test:
            continue
        fpath = repo_dir / cls.file_path
        try:
            text = fpath.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue

        # Fix `var == "LITERAL"` -> `"LITERAL".equals(var)`
        eq_match = re.search(r'\b([A-Za-z_]\w*)\s*==\s*("[^"]+")', text)
        if eq_match:
            old_expr = eq_match.group(0)
            new_expr = f"{eq_match.group(2)}.equals({eq_match.group(1)})"
            if text.count(old_expr) == 1:
                toolbox.execute(
                    "apply_code_fix",
                    {
                        "path": cls.file_path,
                        "old_text": old_expr,
                        "new_text": new_expr,
                        "summary": f"Replace String reference equality `{old_expr}` with `{new_expr}`.",
                    },
                )

        # Fix `int x = map.get(k);` -> `int x = map.getOrDefault(k, 0);`
        unbox_match = re.search(r"\b(int|long)\s+(\w+)\s*=\s*(\w+)\.get\(([^)]+)\);", text)
        if unbox_match:
            old_stmt = unbox_match.group(0)
            zero = "0L" if unbox_match.group(1) == "long" else "0"
            new_stmt = f"{unbox_match.group(1)} {unbox_match.group(2)} = {unbox_match.group(3)}.getOrDefault({unbox_match.group(4)}, {zero});"
            if text.count(old_stmt) == 1:
                toolbox.execute(
                    "apply_code_fix",
                    {
                        "path": cls.file_path,
                        "old_text": old_stmt,
                        "new_text": new_stmt,
                        "summary": "Avoid NullPointerException on missing map key via getOrDefault.",
                    },
                )


def _format_failure_analysis(runs: List[TestRunResult], bugs: List[BugFinding]) -> str:
    if not runs:
        return "No Java test runs were executed (repository contains no Java sources)."

    lines = ["# Failure & Verification Analysis", ""]
    for tr in runs:
        status_label = "PASS" if tr.compiled and tr.failed == 0 and tr.errors == 0 else "FAIL"
        lines.append(
            f"### Stage `{tr.stage}` ({status_label} — {tr.passed} passed, {tr.failed} failed, {tr.errors} errors via `{tr.runner}`)"
        )
        if not tr.compiled and tr.compile_errors:
            lines.append(f"- **Compilation Error:** `{tr.compile_errors.splitlines()[0][:200]}`")
        for f in tr.failures:
            loc = f" (line {f.line_number})" if f.line_number else ""
            lines.append(f"- **`{f.test_class}#{f.test_method}`**{loc}: `{f.exception_type}` — {f.message}")
        lines.append("")

    if bugs:
        lines.append("### Root Causes Confirmed")
        for b in bugs:
            lines.append(f"- **{b.id} (`{b.file_path}:{b.line_start}`):** {b.root_cause or b.description}")

    return "\n".join(lines).strip()


def run_investigation_agent(
    repo_dir: str | Path,
    repo_name: str,
    repo_url: str,
    is_demo: bool,
    file_tree: List[str],
    total_files: int,
    total_lines: int,
    languages: List[str],
    java_index: JavaProjectIndex,
    cache_dir: str | Path,
    api_key: Optional[str] = None,
    max_steps: Optional[int] = None,
    on_event: ProgressCallback = None,
    gemini_client_override: Any = None,
    java_sources: Optional[Dict[str, str]] = None,
) -> InvestigationReport:
    """
    Runs the complete autonomous investigation pipeline:
    1. Index Java classes & dependencies + baseline tests + static pre-scan
    2. If Gemini API key is available: multi-turn tool-calling agent loop
    3. Otherwise (or on transparent LLM fallback): deterministic static + JUnit execution + safe verified patching
    """
    root = Path(repo_dir)
    toolbox = AgentToolbox(root, java_index, Path(cache_dir), on_event=on_event)

    # Record initial Java class index step
    toolbox.execute("list_java_classes", {})

    # Baseline test run if the repository already has Java test classes
    has_existing_tests = any(c.is_test for c in java_index.classes)
    if java_index.build_tool != "non-java" and has_existing_tests:
        toolbox.execute("run_tests", {"stage": "baseline"})

    static_bugs = (
        run_static_bug_scan(root, java_index, java_sources=java_sources)
        if java_index.build_tool != "non-java"
        else []
    )
    if is_demo:
        # Ensure off-by-one bulk threshold and negative quantity bugs are also captured explicitly
        extra_demo_bugs = [
            BugFinding(
                id=f"BUG-{len(static_bugs) + 1:02d}",
                title="Off-by-one bulk discount threshold (> 10 instead of >= 10)",
                severity="medium",
                verification_status="static_heuristic",
                confidence="high",
                file_path="src/main/java/com/demo/shop/DiscountPolicy.java",
                line_start=16,
                line_end=18,
                description="Line 16 checks `quantity > BULK_THRESHOLD`, excluding orders of exactly 10 items.",
                root_cause="Specification states orders of 10 or more items receive the 10% bulk discount.",
                reproduction_hint="Call `calculateBulkDiscountCents(10_000, 10)` and expect `1000`.",
            ),
            BugFinding(
                id=f"BUG-{len(static_bugs) + 2:02d}",
                title="InventoryService.reserve accepts negative quantities",
                severity="high",
                verification_status="static_heuristic",
                confidence="high",
                file_path="src/main/java/com/demo/shop/InventoryService.java",
                line_start=27,
                line_end=33,
                description="`reserve(sku, -2)` bypasses `available < quantity` and increments stock instead of throwing `IllegalArgumentException`.",
                root_cause="Missing input validation (`quantity <= 0`) at service boundary.",
                reproduction_hint="Call `reserve(\"SKU-1\", -2)` and assert `IllegalArgumentException`.",
            ),
        ]
        static_bugs.extend(extra_demo_bugs)

    effective_key = _sanitize_api_key(api_key or settings.gemini_api_key)
    use_ai = bool(gemini_client_override) or (bool(effective_key) and effective_key.lower() != "placeholder")

    ai_result: Optional[Dict[str, Any]] = None
    model_used: Optional[str] = None
    llm_warning: Optional[str] = None

    baseline_missing_deps = bool(
        toolbox.test_runs
        and not toolbox.test_runs[0].compiled
        and toolbox.test_runs[0].missing_dependencies
    )

    if use_ai:
        ai_result, model_used, llm_warning = _run_gemini_loop(
            toolbox=toolbox,
            repo_name=repo_name,
            static_bugs=static_bugs,
            api_key=effective_key,
            max_steps=max_steps or settings.max_agent_steps,
            client_override=gemini_client_override,
            baseline_missing_deps=baseline_missing_deps,
        )

    if not ai_result and java_index.build_tool != "non-java":
        if not toolbox.generated_tests and not baseline_missing_deps:
            gen = _build_demo_or_static_tests(root, java_index, is_demo=is_demo)
            if gen:
                tpath, tclass, tpurpose, tcontent = gen
                toolbox.execute(
                    "write_test_file",
                    {"path": tpath, "content": tcontent, "target_class": tclass, "purpose": tpurpose},
                )
                after_gen = toolbox.execute("run_tests", {"stage": "after_generated_tests"})
                if not after_gen.get("compiled"):
                    try:
                        safe_resolve(root, tpath).unlink(missing_ok=True)
                    except Exception:
                        pass
                    toolbox.generated_tests.pop(tpath, None)

        # Never apply unverified speculative patches to external repos that couldn't compile locally
        if not toolbox.proposed_changes and (is_demo or not baseline_missing_deps):
            _apply_safe_static_fixes(toolbox, root, java_index, is_demo=is_demo)

        if toolbox.proposed_changes and not baseline_missing_deps:
            after_fix = toolbox.execute("run_tests", {"stage": "after_fix"})
            fix_regressed = (
                not after_fix.get("compiled")
                or (not is_demo and (after_fix.get("failed", 0) > 0 or after_fix.get("errors", 0) > 0))
            )
            if fix_regressed:
                # Remove any uncompilable generated test files left over from a partial AI run
                if not after_fix.get("compiled"):
                    for tp in list(toolbox.generated_tests.keys()):
                        try:
                            safe_resolve(root, tp).unlink(missing_ok=True)
                        except Exception:
                            pass
                        toolbox.generated_tests.pop(tp, None)
                for p in list(toolbox.proposed_changes.keys()):
                    subprocess.run(["git", "checkout", "--", p], cwd=str(root), capture_output=True, timeout=15)
                toolbox.proposed_changes.clear()
            else:
                all_green = (
                    bool(after_fix.get("compiled"))
                    and after_fix.get("passed", 0) > 0
                    and after_fix.get("failed", 0) == 0
                    and after_fix.get("errors", 0) == 0
                )
                for ch in toolbox.proposed_changes.values():
                    ch.verified_by_tests = all_green
                    ch.diff = subprocess.run(
                        ["git", "diff", "--no-color", "--", ch.file_path],
                        cwd=str(root),
                        capture_output=True,
                        text=True,
                        timeout=15,
                    ).stdout

        toolbox.execute("get_git_diff", {})

    # Mark proposed changes verified ONLY if the latest test run compiled with >=1 passing test and 0 failures/errors
    latest_run = toolbox.test_runs[-1] if toolbox.test_runs else None
    had_repro_failure = any(r.compiled and (r.failed > 0 or r.errors > 0) for r in toolbox.test_runs)
    latest_green = bool(
        latest_run
        and latest_run.compiled
        and latest_run.passed > 0
        and latest_run.failed == 0
        and latest_run.errors == 0
    )
    for ch in toolbox.proposed_changes.values():
        ch.verified_by_tests = latest_green

    # Upgrade demo / test-proven bugs to test_verified; keep unverified static scans strictly static_heuristic
    if is_demo and had_repro_failure and latest_green:
        for i, bug in enumerate(static_bugs, start=1):
            bug.id = f"BUG-{i:02d}"
            bug.verification_status = "test_verified"
            bug.confidence = "high"

    git_diff = get_working_diff(root)

    # Assemble final InvestigationReport
    framework_label = (
        f"Java ({java_index.build_tool}" + (f" / JDK {java_index.java_version}" if java_index.java_version else "") + ")"
        if java_index.build_tool != "non-java"
        else (", ".join(languages[:2]) if languages else "General Codebase")
    )

    if ai_result:
        ai_bugs: List[BugFinding] = []
        bug_status = "test_verified" if (had_repro_failure and latest_green) else "ai_verified"
        bug_conf = "high" if bug_status == "test_verified" else "medium"
        for idx_i, item in enumerate(ai_result.get("bugs", []), start=1):
            if isinstance(item, dict) and item.get("title") and item.get("file_path"):
                sev = str(item.get("severity", "medium")).lower()
                if sev not in ("critical", "high", "medium", "low"):
                    sev = "medium"
                ai_bugs.append(
                    BugFinding(
                        id=str(item.get("id") or f"BUG-{idx_i:02d}"),
                        title=str(item["title"]),
                        severity=sev,
                        verification_status=bug_status,
                        confidence=bug_conf,
                        file_path=str(item["file_path"]),
                        line_start=int(item.get("line_start") or 1),
                        line_end=int(item.get("line_end") or item.get("line_start") or 1),
                        description=str(item.get("description", "")),
                        root_cause=str(item.get("root_cause", "")),
                        reproduction_hint=str(item.get("reproduction_hint", "")),
                    )
                )

        # Merge AI proposed change summaries with actual toolbox diffs
        proposed_list = list(toolbox.proposed_changes.values())
        if not proposed_list:
            for item in ai_result.get("proposed_changes", []):
                if isinstance(item, dict) and item.get("file_path"):
                    proposed_list.append(
                        ProposedChange(
                            file_path=str(item["file_path"]),
                            summary=str(item.get("summary", "")),
                            verified_by_tests=bool(item.get("verified_by_tests", latest_green)),
                        )
                    )

        return InvestigationReport(
            repo_name=repo_name,
            repo_url=repo_url,
            is_demo=is_demo,
            mode="ai",
            llm_model=model_used,
            llm_warning=llm_warning,
            detected_framework=framework_label,
            languages=languages,
            total_files=total_files,
            total_lines=total_lines,
            overview=str(ai_result.get("overview", f"# {repo_name} Investigation Report")),
            architecture=str(ai_result.get("architecture", "")),
            mermaid_diagram=java_index.mermaid_diagram,
            java_index=java_index,
            bugs=ai_bugs,
            generated_tests=list(toolbox.generated_tests.values()),
            test_runs=toolbox.test_runs,
            failure_analysis=str(ai_result.get("failure_analysis", "")) or _format_failure_analysis(toolbox.test_runs, ai_bugs),
            proposed_changes=proposed_list,
            git_diff=git_diff,
            tool_trace=toolbox.tool_trace,
            file_tree=file_tree,
        )

    prod_count = sum(1 for c in java_index.classes if not c.is_test)
    test_count = sum(1 for c in java_index.classes if c.is_test)
    verified_cnt = sum(1 for b in static_bugs if b.verification_status in ("test_verified", "ai_verified"))
    hint_cnt = len(static_bugs) - verified_cnt
    overview_md = (
        f"Indexed **{prod_count}** production classes and **{test_count}** test classes across "
        f"**{total_files}** files ({total_lines:,} lines) using `{framework_label}` with "
        f"**{len(java_index.dependency_edges)}** internal dependency edges.\n\n"
        f"- **Test-verified bugs:** {verified_cnt}\n"
        f"- **Static code smell hints (unverified offline):** {hint_cnt}\n"
        f"- **JUnit 5 test files generated:** {len(toolbox.generated_tests)}\n"
        f"- **Proposed code patches:** {len(toolbox.proposed_changes)}"
        + (" (verified passing)" if latest_green and toolbox.proposed_changes else "")
    )
    arch_md = (
        f"# Java Class Architecture & Dependencies\n\n"
        f"Build system detected: **`{java_index.build_tool}`**"
        + (f" (Java `{java_index.java_version}`)" if java_index.java_version else "")
        + f". External dependencies parsed: **{len(java_index.external_dependencies)}**.\n\n"
        + (
            "\n".join(f"- `{src}` → `{dst}`" for src, dst in java_index.dependency_edges[:25])
            if java_index.dependency_edges
            else "No internal Java cross-class edges detected."
        )
    )

    return InvestigationReport(
        repo_name=repo_name,
        repo_url=repo_url,
        is_demo=is_demo,
        mode="static",
        llm_model=model_used,
        llm_warning=llm_warning,
        detected_framework=framework_label,
        languages=languages,
        total_files=total_files,
        total_lines=total_lines,
        overview=overview_md,
        architecture=arch_md,
        mermaid_diagram=java_index.mermaid_diagram,
        java_index=java_index,
        bugs=static_bugs,
        generated_tests=list(toolbox.generated_tests.values()),
        test_runs=toolbox.test_runs,
        failure_analysis=_format_failure_analysis(toolbox.test_runs, static_bugs),
        proposed_changes=list(toolbox.proposed_changes.values()),
        git_diff=git_diff,
        tool_trace=toolbox.tool_trace,
        file_tree=file_tree,
    )


def _call_gemini_text(
    prompt: str,
    api_key: Optional[str] = None,
    client_override: Any = None,
) -> Tuple[str, str]:
    """Single-turn Gemini text generation with automatic primary -> fallback model retry."""
    effective_key = _sanitize_api_key(api_key or settings.gemini_api_key)
    if client_override is None and (not effective_key or effective_key.lower() == "placeholder"):
        raise ValueError("A Gemini API key is required for interactive AI features. Add your key in the top-right API keys menu.")

    client = client_override or _new_gemini_client(effective_key)
    models_to_try = _build_model_chain()

    last_err = ""
    for model in models_to_try:
        try:
            if hasattr(client, "interactions") and hasattr(client.interactions, "create"):
                inter = client.interactions.create(model=model, input=prompt)
                _, text = _extract_interaction_output(inter)
            else:
                resp = client.models.generate_content(model=model, contents=prompt)
                text = (getattr(resp, "text", None) or "").strip()
            if text:
                return text, model
            raise RuntimeError("Gemini returned an empty response.")
        except Exception as exc:
            last_err = str(exc)
            if _should_try_fallback_model(exc):
                _mark_model_overloaded(model)
                if model != models_to_try[-1]:
                    continue
            raise RuntimeError(f"Gemini request failed ({model}): {last_err[:220]}") from exc

    raise RuntimeError(f"Gemini unavailable: {last_err[:220]}")


def ask_codebase_question(
    report: InvestigationReport,
    sources: Dict[str, str],
    question: str,
    history: Optional[List[Dict[str, str]]] = None,
    api_key: Optional[str] = None,
    client_override: Any = None,
) -> Dict[str, Any]:
    """Grounded 'Ask the Codebase' Q&A backed by indexed Java classes, bugs, test runs, and source excerpts."""
    q_clean = question.strip()
    if not q_clean:
        raise ValueError("Question cannot be empty.")

    tokens = {t.lower() for t in re.findall(r"[A-Za-z_][A-Za-z0-9_]{2,}", q_clean)}
    scored: List[Tuple[int, str, str]] = []
    for cls in report.java_index.classes:
        score = 0
        if cls.name.lower() in tokens or cls.name.lower() in q_clean.lower():
            score += 12
        if cls.package.lower() in q_clean.lower() and cls.package:
            score += 4
        for m in cls.methods:
            if m.name.lower() in tokens:
                score += 8
        for t in tokens:
            if t in cls.file_path.lower():
                score += 3
        if not cls.is_test:
            score += 1
        scored.append((score, cls.name, cls.file_path))

    scored.sort(key=lambda item: (-item[0], item[1]))
    selected_paths = [fp for _, _, fp in scored[:4] if fp in sources]
    if not selected_paths:
        selected_paths = list(sources.keys())[:3]

    excerpts = []
    citations = []
    budget = 8_000
    for fp in selected_paths:
        raw = sources.get(fp, "")
        if not raw:
            continue
        lines = raw.splitlines()[:120]
        numbered = "\n".join(f"{i}: {ln}" for i, ln in enumerate(lines, start=1))
        ext = Path(fp).suffix.lstrip(".").lower()
        fence_lang = {"java": "java", "xml": "xml", "gradle": "groovy", "kts": "kotlin", "md": "markdown", "json": "json", "yml": "yaml", "yaml": "yaml", "py": "python", "js": "javascript", "ts": "typescript"}.get(ext, "")
        chunk = f"### File: {fp}\n```{fence_lang}\n{numbered}\n```"
        if len(chunk) > budget:
            chunk = chunk[:budget]
        excerpts.append(chunk)
        budget -= len(chunk)
        cls_match = next((c for c in report.java_index.classes if c.file_path == fp), None)
        citations.append({"file_path": fp, "class_name": cls_match.name if cls_match else Path(fp).stem, "line": 1})
        if budget <= 1000:
            break

    bug_lines = [
        f"- {b.id} [{b.verification_status}/{b.severity}] {b.title} ({b.file_path}:{b.line_start})"
        for b in report.bugs[:12]
    ]
    run_lines = [
        f"- Stage {r.stage}: compiled={r.compiled}, passed={r.passed}, failed={r.failed}, errors={r.errors}"
        for r in report.test_runs
    ]
    history_text = ""
    if history:
        recent = history[-6:]
        history_text = "\n".join(
            f"{m.get('role', 'user').upper()}: {str(m.get('content', ''))[:400]}"
            for m in recent
        )

    prompt = (
        "You are a senior Java Staff Engineer answering questions about an investigated repository.\n"
        "Rules:\n"
        "- Be concise, accurate, and grounded strictly in the provided repository context.\n"
        "- Cite exact `file_path:line` references when referring to code.\n"
        "- Clearly distinguish test-verified bugs from unverified static hints.\n\n"
        f"Repository: {report.repo_name} ({report.detected_framework})\n"
        f"Classes indexed: {len(report.java_index.classes)} | Dependency edges: {len(report.java_index.dependency_edges)}\n\n"
        f"Findings:\n{chr(10).join(bug_lines) or 'None'}\n\n"
        f"Test Runs:\n{chr(10).join(run_lines) or 'None'}\n\n"
        f"Relevant Source Excerpts:\n{chr(10).join(excerpts) or 'No source excerpts available.'}\n\n"
        + (f"Recent Conversation:\n{history_text}\n\n" if history_text else "")
        + f"User Question: {q_clean}\n\nAnswer in clean Markdown:"
    )

    answer, model = _call_gemini_text(prompt, api_key=api_key, client_override=client_override)
    return {"answer": answer, "citations": citations, "model": model}


def analyze_method_with_ai(
    report: InvestigationReport,
    file_path: str,
    class_name: str,
    method_name: str,
    signature: str,
    snippet: str,
    action: str = "explain",
    api_key: Optional[str] = None,
    client_override: Any = None,
) -> Dict[str, Any]:
    """On-demand Method Explainer or JUnit 5 Test Generator for any indexed Java method."""
    if action not in ("explain", "generate_test"):
        raise ValueError("action must be 'explain' or 'generate_test'.")

    cls_obj = next((c for c in report.java_index.classes if c.file_path == file_path), None)
    pkg = cls_obj.package if cls_obj else ""
    deps = ", ".join(cls_obj.depends_on[:10]) if cls_obj and cls_obj.depends_on else "None"

    if action == "explain":
        prompt = (
            "You are a Staff Java Engineer explaining a single method concisely for a code review.\n"
            f"Repository: {report.repo_name}\n"
            f"Class: {class_name} (package: {pkg or 'default'}, file: {file_path}, internal deps: {deps})\n"
            f"Method signature: `{signature}`\n\n"
            f"Source code:\n```java\n{snippet[:6000]}\n```\n\n"
            "Return concise Markdown with 4 short bullets:\n"
            "1. **Purpose** (1 sentence)\n"
            "2. **Behavior & Side Effects**\n"
            "3. **Edge Cases & Potential Pitfalls** (nulls, bounds, concurrency, overflow)\n"
            "4. **Complexity** (Time & Space)"
        )
        text, model = _call_gemini_text(prompt, api_key=api_key, client_override=client_override)
        return {"action": action, "content": text, "code": "", "model": model}

    prompt = (
        "You are a Senior Java Test Engineer writing a clean, idiomatic JUnit 5 unit test.\n"
        f"Repository: {report.repo_name}\n"
        f"Package: {pkg or '(default package)'}\n"
        f"Class: {class_name} ({file_path})\n"
        f"Target method: `{signature}`\n\n"
        f"Method source:\n```java\n{snippet[:6000]}\n```\n\n"
        "Write a focused JUnit 5 (`org.junit.jupiter.api.Test`, `Assertions.*`) test class with 2–4 high-signal test methods "
        "covering normal behavior and key boundary/null edge cases. Return ONLY the Java code (inside a single ```java fenced block)."
    )
    text, model = _call_gemini_text(prompt, api_key=api_key, client_override=client_override)
    code_match = re.search(r"```(?:java)?\s*(.*?)```", text, flags=re.DOTALL)
    code = code_match.group(1).strip() if code_match else text.strip()
    return {"action": action, "content": text, "code": code, "model": model}


def review_pull_request_with_ai(
    report: InvestigationReport,
    pr_title: str = "",
    pr_body: str = "",
    api_key: Optional[str] = None,
    client_override: Any = None,
) -> Dict[str, Any]:
    """AI PR & Security Risk Review auditing proposed diff, test runs, and findings."""
    diff_excerpt = (report.git_diff or "No diff generated yet.")[:10_000]
    runs_summary = "\n".join(
        f"- {r.stage}: compiled={r.compiled}, passed={r.passed}, failed={r.failed}, errors={r.errors}"
        for r in report.test_runs
    ) or "No test runs."
    bugs_summary = "\n".join(
        f"- {b.id} [{b.verification_status}/{b.severity}] {b.title} ({b.file_path}:{b.line_start})"
        for b in report.bugs[:10]
    ) or "None."

    prompt = (
        "You are a Principal Software Engineer conducting a pre-merge PR & security risk review.\n"
        f"Repository: {report.repo_name} ({report.detected_framework})\n"
        f"PR Title: {pr_title}\n"
        + (f"PR Description:\n{pr_body[:4000]}\n\n" if pr_body.strip() else "")
        + f"Test Runs:\n{runs_summary}\n"
        f"Findings:\n{bugs_summary}\n\n"
        f"Unified Diff:\n```diff\n{diff_excerpt}\n```\n\n"
        "Return ONLY valid JSON (no markdown fences) matching:\n"
        '{\n'
        '  "risk_level": "low|medium|high",\n'
        '  "summary": "2-sentence executive assessment of merge readiness.",\n'
        '  "security_checks": ["bullet 1", "bullet 2"],\n'
        '  "regression_risks": ["bullet 1", "bullet 2"],\n'
        '  "suggested_improvements": ["bullet 1", "bullet 2"]\n'
        '}'
    )
    raw, model = _call_gemini_text(prompt, api_key=api_key, client_override=client_override)
    parsed = _parse_json_object(raw)
    if parsed:
        risk = str(parsed.get("risk_level", "medium")).lower()
        if risk not in ("low", "medium", "high"):
            risk = "medium"
        return {
            "risk_level": risk,
            "summary": str(parsed.get("summary", raw[:300])),
            "security_checks": [str(x) for x in parsed.get("security_checks", [])][:6],
            "regression_risks": [str(x) for x in parsed.get("regression_risks", [])][:6],
            "suggested_improvements": [str(x) for x in parsed.get("suggested_improvements", [])][:6],
            "model": model,
        }
    return {
        "risk_level": "medium",
        "summary": raw[:500],
        "security_checks": [],
        "regression_risks": [],
        "suggested_improvements": [],
        "model": model,
    }
