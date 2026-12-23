# Auto-Investigator — Autonomous Java Repository Agent

An autonomous full-stack AI engineering system that investigates GitHub repositories, maps Java classes and dependency graphs, detects real bugs, generates and executes JUnit 5 unit tests on a real JVM, analyzes stack-trace failures, proposes test-verified code patches, and opens GitHub Pull Requests.

```mermaid
flowchart LR
    UI["React Workspace (Vite + Tailwind)"] -->|POST /api/job + SSE| API["FastAPI Backend"]
    API --> REPO["repo.py\nSafe Clone & Guardrails"]
    API --> JIDX["java_index.py\nJava Class & Dep Graph"]
    API --> AGENT["agent.py\nGemini Tool-Calling Loop"]
    AGENT -->|read / search / patch / write_test| REPO
    AGENT -->|run_tests| RUNNER["runner.py\nMaven / Gradle / javac + JUnit 5"]
    RUNNER -->|JUnit XML + Stack Traces| AGENT
    UI -->|POST /api/job/:id/pr| PR["github_pr.py\nGitHub REST API"]
```

## Capabilities

| Capability | Implementation |
| --- | --- |
| **Reads GitHub repositories** | Sandboxed shallow clone (`git clone --depth 1 --`) with `GIT_TERMINAL_PROMPT=0`, 60s timeout, file/line guardrails, and Windows-safe cleanup (`backend/engine/repo.py`). |
| **Understands Java classes & dependencies** | Parses `pom.xml`, `build.gradle*`, packages, imports, classes/interfaces/records, methods with line numbers, and cross-class dependency edges into sanitized Mermaid diagrams (`backend/engine/java_index.py`). |
| **Identifies potential bugs** | Combines static high-signal Java checks (unboxed `Map.get()` NPE, `String ==`, integer division truncation, empty catch blocks) with Gemini multi-turn code inspection (`backend/engine/agent.py`). |
| **Generates unit tests** | Agent writes compilable JUnit 5 (`org.junit.jupiter.api.*`) regression tests targeting confirmed bugs. |
| **Executes tests on a real JVM** | Automatically uses `mvnw`/`mvn`, `gradlew`/`gradle`, or falls back to standalone `javac` + `junit-platform-console-standalone` with structured JUnit XML parsing (`backend/engine/runner.py`). |
| **Analyzes failures** | Extracts exact failing `Class#method`, exception types, line numbers, and stack traces to diagnose root causes. |
| **Proposes test-verified code changes** | Applies surgical patches, re-runs JUnit to verify failing tests turn green (auto-reverting on compile regressions), and generates unified `git diff` output. |
| **Creates Pull Requests** | Branches (auto-forking when lacking write access), commits fixes + tests via GitHub REST API, and opens PRs with before/after test verification (`backend/engine/github_pr.py`). |

## Sandboxed Agent Toolset (`backend/engine/agent.py`)

When configured with a Gemini API key (`gemini-3.5-flash-lite` with automatic model failover and overload cooldown), the orchestrator drives a multi-turn Gemini Interactions tool-calling loop with 7 path-traversal-guarded tools:

1. `list_java_classes` — returns indexed Java classes, methods, dependencies, and build tool metadata.
2. `read_file` — reads numbered source lines strictly inside the cloned repository.
3. `search_code` — searches Java and build files by text or regex.
4. `write_test_file` — writes a generated JUnit 5 `.java` test file.
5. `run_tests` — compiles with `javac`/Maven/Gradle and executes JUnit 5, returning structured pass/fail & stack traces.
6. `apply_code_fix` — applies a unique targeted source edit and records the file diff.
7. `get_git_diff` — captures the full unified diff for review and PR creation.

Every tool call streams live over Server-Sent Events (`/api/job/{job_id}/events`) to the React UI.

## Quickstart (Local)

Requires **Python 3.11+**, **OpenJDK 17+ (`java` + `javac`)**, **Node.js 18+**, and **Git**.

### 1. Backend
```bash
cd backend
python -m venv .venv
# Windows: .\.venv\Scripts\Activate.ps1   |   macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Optional `.env` (in repo root or `backend/`):
```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
GITHUB_TOKEN=ghp_optional_token_for_pr_creation
```

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` and pick one of the real public Java repositories (`junit-team/junit5-samples`, `google/gson`, `apache/commons-lang`, `google/guava`) — or paste any public GitHub Java repository URL — then click **Investigate**.

> **Security default:** Cloned repository build wrappers (`mvnw` / `gradlew`) are disabled by default (`ALLOW_UNTRUSTED_WRAPPERS=false`), all test subprocesses run with a stripped environment (no API keys or tokens exposed), and committed symlinks are skipped during indexing. Set `ALLOW_UNTRUSTED_WRAPPERS=true` only inside an isolated container if you explicitly want wrapper scripts executed.

### 3. Docker Compose
```bash
docker compose up --build
```
The backend image ships with Python 3.12, Git, OpenJDK 21, Maven, and a pre-cached JUnit 5 Console Launcher.

## Running Tests

```bash
cd backend
pytest -v tests/
```

The suite verifies URL/path security boundaries, Java class & dependency indexing, real OpenJDK + JUnit 5 fail-then-pass execution, the multi-turn Gemini tool-calling loop, GitHub REST API fork/branch/commit/PR creation, SSE termination, and ZIP export integrity.

## License

MIT
