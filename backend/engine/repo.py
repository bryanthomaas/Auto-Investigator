import os
import re
import shutil
import stat
import subprocess
from pathlib import Path
from typing import Dict, List, Tuple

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


def clone_repository(repo_url: str, target_dir: str | Path, timeout: int = 60) -> None:
    target = Path(target_dir)
    safe_rmtree(target)
    target.parent.mkdir(parents=True, exist_ok=True)

    if repo_url == DEMO_REPO_URL:
        if not DEMO_FIXTURE_DIR.exists():
            raise RuntimeError(f"Demo Java repository fixture not found at {DEMO_FIXTURE_DIR}")
        shutil.copytree(DEMO_FIXTURE_DIR, target)
        # Initialize a clean local git repo so `git diff` works identically to cloned GitHub repos.
        env = _git_env()
        subprocess.run(["git", "init", "-q"], cwd=str(target), env=env, check=True, timeout=15)
        subprocess.run(["git", "config", "user.email", "agent@auto-investigator.local"], cwd=str(target), env=env, check=True, timeout=15)
        subprocess.run(["git", "config", "user.name", "Auto-Investigator"], cwd=str(target), env=env, check=True, timeout=15)
        subprocess.run(["git", "add", "."], cwd=str(target), env=env, check=True, timeout=15)
        subprocess.run(["git", "commit", "-q", "-m", "chore: initial snapshot"], cwd=str(target), env=env, check=True, timeout=15)
        return

    try:
        result = subprocess.run(
            ["git", "clone", "--depth", "1", "--", repo_url, str(target)],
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


def scan_repository(
    repo_path: str | Path,
    max_files: int = 500,
    max_lines: int = 150_000,
) -> Tuple[List[str], int, int, List[str]]:
    """
    Walks repo_path while honoring ignore rules and hard file/line caps.
    Returns (file_list, total_files, total_lines, detected_languages).
    """
    root_path = Path(repo_path)
    file_list: List[str] = []
    total_lines = 0
    lang_lines: Dict[str, int] = {}

    for root, dirs, files in os.walk(root_path):
        dirs[:] = sorted(d for d in dirs if d not in IGNORE_DIRS and not d.startswith("."))

        for fname in sorted(files):
            if fname.lower() in IGNORE_FILENAMES:
                continue
            ext = os.path.splitext(fname)[1].lower()
            if ext in IGNORE_EXTENSIONS:
                continue

            full_path = Path(root) / fname
            rel_path = full_path.relative_to(root_path).as_posix()
            file_list.append(rel_path)

            try:
                with open(full_path, "r", encoding="utf-8", errors="ignore") as fh:
                    lines = sum(1 for _ in fh)
                total_lines += lines
                lang = EXT_TO_LANGUAGE.get(ext)
                if lang:
                    lang_lines[lang] = lang_lines.get(lang, 0) + lines
            except OSError:
                continue

            if len(file_list) >= max_files or total_lines >= max_lines:
                break
        if len(file_list) >= max_files or total_lines >= max_lines:
            break

    languages = [
        lang for lang, _ in sorted(lang_lines.items(), key=lambda kv: kv[1], reverse=True)
    ]
    return file_list, len(file_list), total_lines, languages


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
        if not p.is_file() or p.suffix.lower() in IGNORE_EXTENSIONS:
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
            if p.is_file() and p.suffix.lower() not in IGNORE_EXTENSIONS:
                changed[rel] = p.read_text(encoding="utf-8", errors="ignore")
    return changed
