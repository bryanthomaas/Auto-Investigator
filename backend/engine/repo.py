import os
import re
import shutil
import stat
import subprocess
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Dict, List, Optional, Tuple

_CACHE_LOCKS_GUARD = threading.Lock()
_REPO_CACHE_LOCKS: Dict[str, threading.Lock] = {}


def _get_repo_lock(key: str) -> threading.Lock:
    with _CACHE_LOCKS_GUARD:
        lock = _REPO_CACHE_LOCKS.get(key)
        if lock is None:
            lock = threading.Lock()
            _REPO_CACHE_LOCKS[key] = lock
        return lock

GITHUB_URL_RE = re.compile(
    r"^https?://(?:www\.)?github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?/?$"
)

DEMO_REPO_URL = "demo://buggy-java-shop"
DEMO_FIXTURE_DIR = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "sample_java_repo"

IGNORE_DIRS = {
    ".git", "node_modules", "venv", ".venv", "env", "__pycache__", ".next",
    "dist", "build", ".cache", ".idea", ".vscode", "target", "vendor", ".gradle", "out",
}

IGNORE_FILENAMES = {
    "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "poetry.lock", "cargo.lock", "composer.lock",
}

IGNORE_EXTENSIONS = {
    ".png", ".jpg", ".jpeg", ".gif", ".ico", ".svg", ".webp",
    ".zip", ".tar", ".gz", ".7z", ".rar", ".jar", ".war", ".class",
    ".exe", ".dll", ".so", ".dylib", ".bin",
    ".mp4", ".mov", ".avi", ".mp3", ".wav",
    ".pdf", ".docx", ".xlsx",
    ".pyc", ".pyo", ".pyd", ".lock", ".map",
}

EXT_TO_LANGUAGE = {
    ".java": "Java",
    ".kt": "Kotlin",
    ".py": "Python",
    ".js": "JavaScript",
    ".jsx": "JavaScript",
    ".ts": "TypeScript",
    ".tsx": "TypeScript",
    ".go": "Go",
    ".rs": "Rust",
    ".xml": "XML",
    ".gradle": "Gradle",
}


def validate_repo_url(raw_url: str) -> Tuple[str, str, str, bool]:
    """
    Validates a repository input.
    Returns (owner, repo_name, normalized_url, is_demo).
    """
    url = raw_url.strip()
    if url == DEMO_REPO_URL:
        return "demo", "buggy-java-shop", DEMO_REPO_URL, True

    # Strip query/fragment or GitHub tree/blob subpaths cleanly
    cleaned = re.sub(r"[?#].*$", "", url)
    cleaned = re.sub(r"/(tree|blob)/.*$", "", cleaned).rstrip("/")

    match = GITHUB_URL_RE.match(cleaned)
    if not match:
        raise ValueError(
            "Provide a valid GitHub repository URL (e.g., https://github.com/owner/repo) or demo://buggy-java-shop."
        )

    owner, repo = match.group(1), match.group(2)
    if owner.startswith("-") or repo.startswith("-") or ".." in owner or ".." in repo:
        raise ValueError("Invalid GitHub owner or repository name.")

    normalized = f"https://github.com/{owner}/{repo}"
    return owner, repo, normalized, False


def _handle_remove_readonly(func, path, exc_info):
    # Windows marks .git/objects/pack/* read-only; clear flag before retrying unlink.
    try:
        os.chmod(path, stat.S_IWRITE)
        func(path)
    except OSError:
        pass


def safe_rmtree(path: str | Path) -> None:
    p = Path(path)
    if p.exists():
        shutil.rmtree(p, onerror=_handle_remove_readonly)


def safe_resolve(repo_root: str | Path, rel_path: str) -> Path:
    """Resolve rel_path strictly inside repo_root and block .git modifications."""
    if not rel_path or rel_path.startswith(("/", "\\")):
        raise ValueError(f"Path must be relative to repository root: {rel_path!r}")

    root = Path(repo_root).resolve()
    candidate = (root / rel_path).resolve()

    if not candidate.is_relative_to(root):
        raise ValueError(f"Path escapes repository root: {rel_path!r}")

    rel_parts = candidate.relative_to(root).parts
    if rel_parts and rel_parts[0] == ".git":
        raise ValueError("Direct access to .git directory is forbidden.")

    return candidate


def _git_env() -> Dict[str, str]:
    env = os.environ.copy()
    env["GIT_TERMINAL_PROMPT"] = "0"
    env["GIT_ASKPASS"] = "echo"
    return env


def _init_demo_git_repo(target: Path) -> None:
    if not DEMO_FIXTURE_DIR.exists():
        raise RuntimeError(f"Demo Java repository fixture not found at {DEMO_FIXTURE_DIR}")
    safe_rmtree(target)
    shutil.copytree(DEMO_FIXTURE_DIR, target)
    env = _git_env()
    subprocess.run(["git", "init", "-q"], cwd=str(target), env=env, check=True, timeout=15)
    subprocess.run(["git", "config", "user.email", "agent@auto-investigator.local"], cwd=str(target), env=env, check=True, timeout=15)
    subprocess.run(["git", "config", "user.name", "Auto-Investigator"], cwd=str(target), env=env, check=True, timeout=15)
    subprocess.run(["git", "add", "."], cwd=str(target), env=env, check=True, timeout=15)
    subprocess.run(["git", "commit", "-q", "-m", "chore: initial snapshot"], cwd=str(target), env=env, check=True, timeout=15)


def _evict_old_cached_repos(repos_root: Path, max_cached: int = 12) -> None:
    if not repos_root.is_dir() or max_cached <= 0:
        return
    entries = [p for p in repos_root.iterdir() if p.is_dir()]
    if len(entries) <= max_cached:
        return
    entries.sort(key=lambda p: p.stat().st_mtime)
    for stale in entries[: len(entries) - max_cached]:
        safe_rmtree(stale)


def clone_repository(
    repo_url: str,
    target_dir: str | Path,
    timeout: int = 60,
    cache_dir: Optional[str | Path] = None,
    max_cached_repos: int = 12,
) -> bool:
    """
    Clones repo_url into target_dir using fast shallow single-branch clones and an
    optional local mirror cache. Returns True if served from local cache.
    """
    target = Path(target_dir)
    safe_rmtree(target)
    target.parent.mkdir(parents=True, exist_ok=True)

    if repo_url == DEMO_REPO_URL:
        if cache_dir is not None:
            template = Path(cache_dir) / "demo_git_template"
            with _get_repo_lock("__demo_template__"):
                hit = (template / ".git").is_dir()
                if not hit:
                    template.parent.mkdir(parents=True, exist_ok=True)
                    _init_demo_git_repo(template)
                shutil.copytree(template, target, symlinks=True)
            return hit
        _init_demo_git_repo(target)
        return False

    if cache_dir is not None:
        owner, repo, normalized, _ = validate_repo_url(repo_url)
        cache_key = f"{owner}__{repo}"
        repos_root = Path(cache_dir) / "repos"
        cached_repo = repos_root / cache_key
        repos_root.mkdir(parents=True, exist_ok=True)

        with _get_repo_lock(cache_key):
            if (cached_repo / ".git").is_dir():
                try:
                    refresh = subprocess.run(
                        ["git", "fetch", "--depth", "1", "--no-tags", "origin"],
                        cwd=str(cached_repo),
                        env=_git_env(),
                        capture_output=True,
                        text=True,
                        timeout=min(18, timeout),
                    )
                    if refresh.returncode == 0:
                        subprocess.run(
                            ["git", "reset", "--hard", "FETCH_HEAD"],
                            cwd=str(cached_repo),
                            env=_git_env(),
                            capture_output=True,
                            text=True,
                            timeout=15,
                        )
                except subprocess.TimeoutExpired:
                    pass
                shutil.copytree(cached_repo, target, symlinks=True)
                return True

            safe_rmtree(cached_repo)
            try:
                result = subprocess.run(
                    ["git", "clone", "--depth", "1", "--single-branch", "--no-tags", "--", normalized, str(cached_repo)],
                    cwd=str(repos_root),
                    env=_git_env(),
                    capture_output=True,
                    text=True,
                    timeout=timeout,
                )
            except subprocess.TimeoutExpired as exc:
                safe_rmtree(cached_repo)
                raise RuntimeError(f"Repository clone timed out after {timeout}s.") from exc

            if result.returncode != 0:
                safe_rmtree(cached_repo)
                err = (result.stderr or result.stdout or "Unknown git error").strip()
                raise RuntimeError(f"Failed to clone repository: {err}")

            shutil.copytree(cached_repo, target, symlinks=True)
            _evict_old_cached_repos(repos_root, max_cached=max_cached_repos)
            return False

    try:
        result = subprocess.run(
            ["git", "clone", "--depth", "1", "--single-branch", "--no-tags", "--", repo_url, str(target)],
            cwd=str(target.parent),
            env=_git_env(),
            capture_output=True,
            text=True,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired as exc:
        safe_rmtree(target)
        raise RuntimeError(f"Repository clone timed out after {timeout}s.") from exc

    if result.returncode != 0:
        safe_rmtree(target)
        err = (result.stderr or result.stdout or "Unknown git error").strip()
        raise RuntimeError(f"Failed to clone repository: {err}")
    return False


MAX_CACHED_TEXT_BYTES = 250_000
MAX_EXTRA_JAVA_FILES = 250


def _read_single_file_stats(item: Tuple[Path, str, str]) -> Tuple[str, str, int, Optional[str], Optional[str]]:
    full_path, rel_path, ext = item
    if full_path.is_symlink():
        return rel_path, ext, 0, None, None
    try:
        raw = full_path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return rel_path, ext, 0, None, None
    bounded = raw if len(raw) <= MAX_CACHED_TEXT_BYTES else raw[:MAX_CACHED_TEXT_BYTES]
    lines = raw.count("\n") + (1 if raw else 0)
    java_raw = bounded if ext == ".java" else None
    return rel_path, ext, lines, java_raw, bounded


def read_repo_bundle(
    repo_path: str | Path,
    max_files: int = 500,
    max_lines: int = 150_000,
) -> Tuple[List[str], int, int, List[str], Dict[str, str], Dict[str, str]]:
    """
    Single-pass parallel repository walker that counts lines, detects languages,
    skips symlinks, and retains bounded Java + text sources for zero-duplicate I/O.
    """
    root_path = Path(repo_path)
    candidates: List[Tuple[Path, str, str]] = []
    extra_java: List[Tuple[Path, str, str]] = []

    for root, dirs, files in os.walk(root_path, followlinks=False):
        dirs[:] = sorted(
            d for d in dirs
            if d not in IGNORE_DIRS and not d.startswith(".") and not (Path(root) / d).is_symlink()
        )
        for fname in sorted(files):
            if fname.lower() in IGNORE_FILENAMES:
                continue
            ext = os.path.splitext(fname)[1].lower()
            if ext in IGNORE_EXTENSIONS:
                continue
            full_path = Path(root) / fname
            if full_path.is_symlink():
                continue
            rel_path = full_path.relative_to(root_path).as_posix()
            if len(candidates) < max_files:
                candidates.append((full_path, rel_path, ext))
            elif ext == ".java" and len(extra_java) < MAX_EXTRA_JAVA_FILES:
                extra_java.append((full_path, rel_path, ext))

    all_items = candidates + extra_java
    workers = min(16, max(2, (os.cpu_count() or 4) * 2))
    if len(all_items) >= 16:
        with ThreadPoolExecutor(max_workers=workers) as pool:
            results = list(pool.map(_read_single_file_stats, all_items))
    else:
        results = [_read_single_file_stats(it) for it in all_items]

    file_list: List[str] = []
    total_lines = 0
    lang_lines: Dict[str, int] = {}
    java_sources: Dict[str, str] = {}
    text_sources: Dict[str, str] = {}

    for idx, (rel_path, ext, lines, java_raw, text_raw) in enumerate(results):
        if java_raw is not None:
            java_sources[rel_path] = java_raw
        if text_raw is not None:
            text_sources[rel_path] = text_raw
        if idx >= len(candidates):
            continue
        if len(file_list) >= max_files or total_lines >= max_lines:
            continue
        file_list.append(rel_path)
        total_lines += lines
        lang = EXT_TO_LANGUAGE.get(ext)
        if lang:
            lang_lines[lang] = lang_lines.get(lang, 0) + lines

    languages = [
        lang for lang, _ in sorted(lang_lines.items(), key=lambda kv: kv[1], reverse=True)
    ]
    return file_list, len(file_list), total_lines, languages, java_sources, text_sources


def scan_repository(
    repo_path: str | Path,
    max_files: int = 500,
    max_lines: int = 150_000,
) -> Tuple[List[str], int, int, List[str]]:
    """
    Walks repo_path while honoring ignore rules and hard file/line caps.
    Returns (file_list, total_files, total_lines, detected_languages).
    """
    file_list, total_files, total_lines, languages, _, _ = read_repo_bundle(
        repo_path, max_files=max_files, max_lines=max_lines
    )
    return file_list, total_files, total_lines, languages


def get_working_diff(repo_path: str | Path) -> str:
    """Returns unified git diff for tracked changes plus untracked test files."""
    cwd = str(repo_path)
    env = _git_env()
    diff_parts: List[str] = []

    res = subprocess.run(
        ["git", "diff", "--no-color"],
        cwd=cwd,
        env=env,
        capture_output=True,
        text=True,
        timeout=20,
    )
    if res.stdout.strip():
        diff_parts.append(res.stdout.rstrip())

    # Include untracked generated files (e.g., new JUnit tests) as unified diff hunks
    untracked = subprocess.run(
        ["git", "ls-files", "--others", "--exclude-standard"],
        cwd=cwd,
        env=env,
        capture_output=True,
        text=True,
        timeout=20,
    )
    for rel in [line.strip() for line in untracked.stdout.splitlines() if line.strip()]:
        if rel.startswith(("target/", "build/", "out/", ".cache/")):
            continue
        p = Path(repo_path) / rel
        if p.is_symlink() or not p.is_file() or p.suffix.lower() in IGNORE_EXTENSIONS:
            continue
        try:
            content_lines = p.read_text(encoding="utf-8", errors="ignore").splitlines()
        except OSError:
            continue
        hunk = [
            f"diff --git a/{rel} b/{rel}",
            "new file mode 100644",
            "--- /dev/null",
            f"+++ b/{rel}",
            f"@@ -0,0 +1,{len(content_lines)} @@",
            *[f"+{ln}" for ln in content_lines],
        ]
        diff_parts.append("\n".join(hunk))

    return "\n\n".join(diff_parts)


def get_changed_files_map(repo_path: str | Path) -> Dict[str, str]:
    """Returns {relative_path: full_file_content} for all modified and new files in repo."""
    cwd = str(repo_path)
    env = _git_env()
    changed: Dict[str, str] = {}

    for cmd in (
        ["git", "diff", "--name-only"],
        ["git", "ls-files", "--others", "--exclude-standard"],
    ):
        res = subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, text=True, timeout=20)
        for rel in [line.strip() for line in res.stdout.splitlines() if line.strip()]:
            if rel.startswith(("target/", "build/", "out/", ".cache/")):
                continue
            p = Path(repo_path) / rel
            if not p.is_symlink() and p.is_file() and p.suffix.lower() not in IGNORE_EXTENSIONS:
                changed[rel] = p.read_text(encoding="utf-8", errors="ignore")
    return changed
