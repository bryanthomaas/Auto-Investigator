import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from config import settings
from engine.models import TestFailure, TestRunResult
from engine.repo import IGNORE_DIRS, safe_rmtree

JUNIT_JAR_NAME = "junit-platform-console-standalone-1.11.4.jar"
JUNIT_JAR_URL = (
    "https://repo1.maven.org/maven2/org/junit/platform/"
    "junit-platform-console-standalone/1.11.4/"
    "junit-platform-console-standalone-1.11.4.jar"
)
MAX_RAW_OUTPUT = 12_000
MISSING_PKG_RE = re.compile(r"error:\s+package\s+([A-Za-z0-9_.]+)\s+does not exist")
MISSING_MOD_RE = re.compile(r"error:\s+module not found:\s+([A-Za-z0-9_.]+)")
SAFE_TEST_CLASS_RE = re.compile(r"^[A-Za-z0-9_.$*#]+$")
_JUNIT_JAR_LOCK = threading.Lock()
_ALLOWED_SUBPROCESS_ENV_KEYS = {
    "PATH", "PATHEXT", "JAVA_HOME", "JDK_HOME", "M2_HOME", "MAVEN_HOME", "GRADLE_HOME",
    "SYSTEMROOT", "WINDIR", "COMSPEC", "TEMP", "TMP", "TMPDIR",
    "HOME", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "APPDATA", "LOCALAPPDATA",
    "LANG", "LC_ALL", "LC_CTYPE",
}


def _sanitized_subprocess_env() -> Dict[str, str]:
    """Pass only essential OS/JDK variables so cloned code never sees API keys or tokens."""
    return {
        k: v
        for k, v in os.environ.items()
        if k.upper() in _ALLOWED_SUBPROCESS_ENV_KEYS
    }


def validate_test_class_selector(test_class: Optional[str]) -> Optional[str]:
    if not test_class:
        return None
    cleaned = test_class.strip()
    if not SAFE_TEST_CLASS_RE.match(cleaned):
        raise ValueError(f"Invalid test class selector: {test_class!r}")
    return cleaned


def sanitize_output(text: str, repo_dir: Path, extra_roots: Tuple[Path, ...] = ()) -> str:
    """Strip local disk paths (e.g. C:\\Users\\...) so only clean repo-relative paths appear."""
    if not text:
        return ""
    cleaned = text
    roots = [repo_dir, repo_dir.resolve(), *extra_roots]
    for root in roots:
        for variant in (str(root), root.as_posix()):
            if not variant:
                continue
            pattern = re.compile(re.escape(variant) + r"[/\\]?", re.IGNORECASE)
            cleaned = pattern.sub("", cleaned)
    # Normalize remaining Windows backslashes inside Java source paths
    cleaned = re.sub(r"\b(src|test|java|com|org|net)\\([\w\\.-]+\.java)", lambda m: m.group(0).replace("\\", "/"), cleaned)
    return cleaned.strip()


def extract_missing_packages(compile_stderr: str) -> List[str]:
    """Extract deduplicated external Java packages, JPMS modules, or multi-module build markers."""
    text = compile_stderr or ""
    found = set(MISSING_PKG_RE.findall(text))
    found.update(MISSING_MOD_RE.findall(text))
    if "too many module declarations found" in text.lower():
        found.add("multi-module JPMS (module-info.java)")
    return sorted(found)[:25]


def _probe_cmd(cmd: List[str]) -> Optional[str]:
    exe = shutil.which(cmd[0])
    if not exe:
        return None
    try:
        res = subprocess.run([exe, *cmd[1:]], capture_output=True, text=True, timeout=8)
        out = (res.stdout or res.stderr or "").strip().splitlines()
        return out[0].strip() if out else "available"
    except Exception:
        return None


_TOOLCHAIN_LOCK = threading.Lock()
_TOOLCHAIN_CACHE: Dict[str, Dict[str, object]] = {}


def get_toolchain_status(cache_dir: str | Path, force_refresh: bool = False) -> Dict[str, object]:
    cache_key = str(Path(cache_dir).resolve())
    with _TOOLCHAIN_LOCK:
        if not force_refresh and cache_key in _TOOLCHAIN_CACHE:
            jar_path = Path(cache_dir) / JUNIT_JAR_NAME
            cached = dict(_TOOLCHAIN_CACHE[cache_key])
            cached["junit_jar_cached"] = jar_path.is_file() and jar_path.stat().st_size > 1_000_000
            return cached

    jar_path = Path(cache_dir) / JUNIT_JAR_NAME
    status = {
        "java": _probe_cmd(["java", "-version"]),
        "javac": _probe_cmd(["javac", "-version"]),
        "maven": _probe_cmd(["mvn", "-version"]),
        "gradle": _probe_cmd(["gradle", "-version"]),
        "junit_jar_cached": jar_path.is_file() and jar_path.stat().st_size > 1_000_000,
    }
    with _TOOLCHAIN_LOCK:
        _TOOLCHAIN_CACHE[cache_key] = dict(status)
    return status


def ensure_junit_jar(cache_dir: str | Path) -> Path:
    """Downloads official JUnit 5 Console Launcher once into cache_dir safely across threads."""
    cache = Path(cache_dir)
    cache.mkdir(parents=True, exist_ok=True)
    jar_path = cache / JUNIT_JAR_NAME
    if jar_path.is_file() and jar_path.stat().st_size > 1_000_000:
        return jar_path

    with _JUNIT_JAR_LOCK:
        if jar_path.is_file() and jar_path.stat().st_size > 1_000_000:
            return jar_path

        fd, tmp_name = tempfile.mkstemp(prefix="junit-", suffix=".tmp", dir=str(cache))
        os.close(fd)
        tmp_path = Path(tmp_name)
        try:
            req = urllib.request.Request(JUNIT_JAR_URL, headers={"User-Agent": "Auto-Investigator/2.0"})
            with urllib.request.urlopen(req, timeout=45) as resp, open(tmp_path, "wb") as out:
                shutil.copyfileobj(resp, out)
            if tmp_path.stat().st_size < 1_000_000:
                raise RuntimeError("Downloaded JUnit jar appears truncated.")
            with open(tmp_path, "rb") as fh:
                if fh.read(2) != b"PK":
                    raise RuntimeError("Downloaded JUnit jar is not a valid JAR archive.")
            os.replace(tmp_path, jar_path)
            return jar_path
        except Exception as exc:
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)
            raise RuntimeError(f"Failed to acquire JUnit 5 Console Launcher: {exc}") from exc


def _parse_junit_xml_dir(xml_dir: Path) -> Tuple[int, int, int, int, List[TestFailure]]:
    passed = failed = errors = skipped = 0
    failures: List[TestFailure] = []

    if not xml_dir.exists():
        return passed, failed, errors, skipped, failures

    for xml_file in sorted(xml_dir.glob("TEST-*.xml")):
        try:
            tree = ET.parse(xml_file)
            root = tree.getroot()
        except ET.ParseError:
            continue

        suites = [root] if root.tag == "testsuite" else list(root.findall("testsuite"))
        for suite in suites:
            for tc in suite.findall("testcase"):
                cls_name = tc.attrib.get("classname", "UnknownTest")
                method_name = tc.attrib.get("name", "unknownMethod").rstrip("()")
                fail_el = tc.find("failure")
                err_el = tc.find("error")
                skip_el = tc.find("skipped")

                if skip_el is not None:
                    skipped += 1
                elif fail_el is not None or err_el is not None:
                    el = fail_el if fail_el is not None else err_el
                    if fail_el is not None:
                        failed += 1
                    else:
                        errors += 1
                    trace = (el.text or "").strip()
                    line_match = re.search(r"\([A-Za-z0-9_]+\.java:(\d+)\)", trace)
                    failures.append(
                        TestFailure(
                            test_class=cls_name,
                            test_method=method_name,
                            exception_type=el.attrib.get("type", ""),
                            message=(el.attrib.get("message", "") or (trace.splitlines()[0] if trace else ""))[:400],
                            stack_trace=trace[:2000],
                            line_number=int(line_match.group(1)) if line_match else None,
                        )
                    )
                else:
                    passed += 1

    return passed, failed, errors, skipped, failures


def _parse_all_junit_xml(
    repo_dir: Path,
    folder_name: str,
    parent_name: Optional[str] = None,
) -> Tuple[int, int, int, int, List[TestFailure]]:
    """Aggregate JUnit XML results across root and all Maven/Gradle submodules."""
    total_p = total_f = total_e = total_s = 0
    all_failures: List[TestFailure] = []
    skip_walk = {".git", "node_modules", ".venv", "venv"}

    for root, dirs, _ in os.walk(repo_dir, followlinks=False):
        dirs[:] = sorted(d for d in dirs if d not in skip_walk and not (Path(root) / d).is_symlink())
        p = Path(root)
        if p.name == folder_name and (parent_name is None or p.parent.name == parent_name):
            pr, fr, er, sr, fl = _parse_junit_xml_dir(p)
            total_p += pr
            total_f += fr
            total_e += er
            total_s += sr
            all_failures.extend(fl)
    return total_p, total_f, total_e, total_s, all_failures


def _collect_java_sources(repo_dir: Path) -> List[Path]:
    files: List[Path] = []
    for root, dirs, fnames in os.walk(repo_dir, followlinks=False):
        dirs[:] = sorted(
            d for d in dirs
            if d not in IGNORE_DIRS and not d.startswith(".") and not (Path(root) / d).is_symlink()
        )
        for fname in sorted(fnames):
            if fname.endswith(".java"):
                p = Path(root) / fname
                if not p.is_symlink():
                    files.append(p)
    return files


def _run_maven(repo_dir: Path, test_class: Optional[str], stage: str, timeout: int) -> Optional[TestRunResult]:
    if not (repo_dir / "pom.xml").exists():
        return None
    safe_selector = validate_test_class_selector(test_class)
    is_win = os.name == "nt"
    wrapper = repo_dir / ("mvnw.cmd" if is_win else "mvnw")
    use_wrapper = settings.allow_untrusted_wrappers and wrapper.is_file() and not wrapper.is_symlink()
    exe = str(wrapper) if use_wrapper else shutil.which("mvn")
    if not exe:
        return None

    cmd = [exe, "-B", "test"]
    if safe_selector:
        cmd.append(f"-Dtest={safe_selector}")

    t0 = time.monotonic()
    try:
        proc = subprocess.run(
            cmd,
            cwd=str(repo_dir),
            env=_sanitized_subprocess_env(),
            capture_output=True,
            text=True,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired:
        return TestRunResult(
            stage=stage,
            runner="maven",
            command=" ".join(cmd),
            compiled=False,
            compile_errors=f"Maven test execution timed out after {timeout}s.",
            duration_ms=int((time.monotonic() - t0) * 1000),
        )
    except OSError as exc:
        return TestRunResult(
            stage=stage,
            runner="maven",
            command=" ".join(cmd),
            compiled=False,
            compile_errors=f"Could not start Maven runner: {exc}",
            duration_ms=int((time.monotonic() - t0) * 1000),
        )

    duration_ms = int((time.monotonic() - t0) * 1000)
    raw = sanitize_output(((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()[-MAX_RAW_OUTPUT:], repo_dir)
    passed, failed, errors, skipped, failures = _parse_all_junit_xml(repo_dir, "surefire-reports")
    compiled = "COMPILATION ERROR" not in raw and (passed + failed + errors + skipped > 0 or proc.returncode == 0)

    return TestRunResult(
        stage=stage,
        runner="maven",
        command=" ".join(cmd),
        compiled=compiled,
        compile_errors="" if compiled else raw[-3000:],
        passed=passed,
        failed=failed,
        errors=errors,
        skipped=skipped,
        duration_ms=duration_ms,
        failures=failures,
        raw_output=raw,
    )


def _run_gradle(repo_dir: Path, test_class: Optional[str], stage: str, timeout: int) -> Optional[TestRunResult]:
    if not any((repo_dir / f).exists() for f in ("build.gradle", "build.gradle.kts")):
        return None
    safe_selector = validate_test_class_selector(test_class)
    is_win = os.name == "nt"
    wrapper = repo_dir / ("gradlew.bat" if is_win else "gradlew")
    use_wrapper = settings.allow_untrusted_wrappers and wrapper.is_file() and not wrapper.is_symlink()
    exe = str(wrapper) if use_wrapper else shutil.which("gradle")
    if not exe:
        return None

    cmd = [exe, "test", "--no-daemon"]
    if safe_selector:
        cmd.extend(["--tests", safe_selector])

    t0 = time.monotonic()
    try:
        proc = subprocess.run(
            cmd,
            cwd=str(repo_dir),
            env=_sanitized_subprocess_env(),
            capture_output=True,
            text=True,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired:
        return TestRunResult(
            stage=stage,
            runner="gradle",
            command=" ".join(cmd),
            compiled=False,
            compile_errors=f"Gradle test execution timed out after {timeout}s.",
            duration_ms=int((time.monotonic() - t0) * 1000),
        )
    except OSError as exc:
        return TestRunResult(
            stage=stage,
            runner="gradle",
            command=" ".join(cmd),
            compiled=False,
            compile_errors=f"Could not start Gradle runner: {exc}",
            duration_ms=int((time.monotonic() - t0) * 1000),
        )

    duration_ms = int((time.monotonic() - t0) * 1000)
    raw = sanitize_output(((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()[-MAX_RAW_OUTPUT:], repo_dir)
    passed, failed, errors, skipped, failures = _parse_all_junit_xml(repo_dir, "test", parent_name="test-results")
    compiled = "Compilation failed" not in raw and (passed + failed + errors + skipped > 0 or proc.returncode == 0)

    return TestRunResult(
        stage=stage,
        runner="gradle",
        command=" ".join(cmd),
        compiled=compiled,
        compile_errors="" if compiled else raw[-3000:],
        passed=passed,
        failed=failed,
        errors=errors,
        skipped=skipped,
        duration_ms=duration_ms,
        failures=failures,
        raw_output=raw,
    )


def _run_javac_junit5(
    repo_dir: Path,
    cache_dir: str | Path,
    test_class: Optional[str],
    stage: str,
    timeout: int,
) -> TestRunResult:
    """
    Standalone Java compilation + JUnit 5 execution using javac and junit-platform-console-standalone.
    shortcut: handles standard-library and JUnit 5 projects without external Maven artifacts; repos with third-party deps require mvn/mvnw or Docker.
    """
    javac_exe = shutil.which("javac")
    java_exe = shutil.which("java")
    if not javac_exe or not java_exe:
        return TestRunResult(
            stage=stage,
            runner="javac+junit5",
            compiled=False,
            compile_errors="JDK (`javac` / `java`) not found on PATH.",
        )

    java_files = _collect_java_sources(repo_dir)
    if not java_files:
        return TestRunResult(
            stage=stage,
            runner="javac+junit5",
            compiled=False,
            compile_errors="No .java source files found in repository.",
        )

    t0 = time.monotonic()
    try:
        junit_jar = ensure_junit_jar(cache_dir)
    except RuntimeError as exc:
        return TestRunResult(
            stage=stage,
            runner="javac+junit5",
            compiled=False,
            compile_errors=str(exc),
            duration_ms=int((time.monotonic() - t0) * 1000),
        )

    work_tmp = Path(tempfile.mkdtemp(prefix="java_test_run_"))
    classes_dir = work_tmp / "classes"
    reports_dir = work_tmp / "reports"
    classes_dir.mkdir(parents=True, exist_ok=True)
    reports_dir.mkdir(parents=True, exist_ok=True)

    try:
        # 1. Compile all Java sources cleanly outside the repo (keeps git working tree clean)
        sources_argfile = work_tmp / "sources.txt"
        sources_argfile.write_text(
            "\n".join(f'"{p.as_posix()}"' for p in java_files),
            encoding="utf-8",
        )
        compile_cmd = [
            javac_exe,
            "-encoding", "UTF-8",
            "-d", str(classes_dir),
            "-cp", str(junit_jar),
            f"@{sources_argfile}",
        ]
        safe_selector = validate_test_class_selector(test_class)
        safe_env = _sanitized_subprocess_env()
        try:
            comp = subprocess.run(
                compile_cmd,
                cwd=str(repo_dir),
                env=safe_env,
                capture_output=True,
                text=True,
                timeout=timeout,
            )
        except subprocess.TimeoutExpired:
            return TestRunResult(
                stage=stage,
                runner="javac+junit5",
                command="javac + junit5",
                compiled=False,
                compile_errors=f"`javac` compilation timed out after {timeout}s.",
                duration_ms=int((time.monotonic() - t0) * 1000),
            )

        if comp.returncode != 0:
            raw_err = (comp.stderr or comp.stdout or "Compilation failed").strip()
            clean_err = sanitize_output(raw_err, repo_dir, extra_roots=(work_tmp, junit_jar.parent))
            missing_pkgs = extract_missing_packages(clean_err)
            is_build_managed = (repo_dir / "pom.xml").exists() or any(
                (repo_dir / f).exists() for f in ("build.gradle", "build.gradle.kts")
            )
            env_note = ""
            if missing_pkgs and is_build_managed:
                if "multi-module JPMS (module-info.java)" in missing_pkgs:
                    env_note = (
                        "This multi-module Maven/Gradle repository contains multiple Java Platform Module "
                        "(module-info.java) roots and external module dependencies that cannot be compiled as a "
                        "single flat javac pass. Install Maven/Gradle locally or run via Docker Compose to execute "
                        "its full module graph. Java indexing and static analysis completed cleanly."
                    )
                else:
                    env_note = (
                        "This Maven/Gradle repository imports external third-party packages not present on the local "
                        "standalone javac classpath. Install Maven/Gradle locally or run via Docker Compose to execute "
                        "its full test suite. Java indexing and static analysis completed cleanly."
                    )
            return TestRunResult(
                stage=stage,
                runner="javac+junit5",
                command="javac -d <tmp> -cp junit5 @sources.txt",
                compiled=False,
                compile_errors=clean_err[-4000:],
                missing_dependencies=missing_pkgs,
                environment_note=env_note,
                raw_output=clean_err[-MAX_RAW_OUTPUT:],
                duration_ms=int((time.monotonic() - t0) * 1000),
            )

        # 2. Execute JUnit 5 Console Launcher
        run_cmd = [
            java_exe,
            "-jar", str(junit_jar),
            "execute",
            "--class-path", str(classes_dir),
            "--reports-dir", str(reports_dir),
            "--disable-banner",
            "--disable-ansi-colors",
        ]
        if safe_selector:
            run_cmd.extend(["--select-class", safe_selector])
        else:
            run_cmd.append("--scan-class-path")

        try:
            exec_proc = subprocess.run(
                run_cmd,
                cwd=str(repo_dir),
                env=safe_env,
                capture_output=True,
                text=True,
                timeout=timeout,
            )
        except subprocess.TimeoutExpired:
            return TestRunResult(
                stage=stage,
                runner="javac+junit5",
                command="java -jar junit-platform-console-standalone execute",
                compiled=True,
                compile_errors=f"JUnit test execution timed out after {timeout}s.",
                duration_ms=int((time.monotonic() - t0) * 1000),
            )

        duration_ms = int((time.monotonic() - t0) * 1000)
        raw = sanitize_output(
            ((exec_proc.stdout or "") + "\n" + (exec_proc.stderr or "")).strip()[-MAX_RAW_OUTPUT:],
            repo_dir,
            extra_roots=(work_tmp, junit_jar.parent),
        )
        passed, failed, errors, skipped, failures = _parse_junit_xml_dir(reports_dir)
        for f in failures:
            f.stack_trace = sanitize_output(f.stack_trace, repo_dir, extra_roots=(work_tmp, junit_jar.parent))
            f.message = sanitize_output(f.message, repo_dir, extra_roots=(work_tmp, junit_jar.parent))

        return TestRunResult(
            stage=stage,
            runner="javac+junit5",
            command=f"javac ({len(java_files)} files) && junit5 execute" + (f" --select-class {test_class}" if test_class else " --scan-class-path"),
            compiled=True,
            passed=passed,
            failed=failed,
            errors=errors,
            skipped=skipped,
            duration_ms=duration_ms,
            failures=failures,
            raw_output=raw,
        )
    finally:
        safe_rmtree(work_tmp)


def run_java_tests(
    repo_dir: str | Path,
    cache_dir: str | Path,
    stage: str = "run",
    test_class: Optional[str] = None,
    timeout: int = 120,
) -> TestRunResult:
    """Runs Java tests via Maven/Gradle if installed, falling back to javac + JUnit 5."""
    root = Path(repo_dir)
    for runner_fn in (_run_maven, _run_gradle):
        res = runner_fn(root, test_class, stage, timeout)
        if res is not None:
            return res
    return _run_javac_junit5(root, cache_dir, test_class, stage, timeout)
