# Auto-Investigator

An autonomous Java repository investigator that clones public GitHub repositories, builds a class and dependency graph, runs JUnit 5 on a real JVM, diagnoses failures, verifies patches against tests, and opens Pull Requests.

Works offline for indexing, static analysis, and local JUnit execution. Adding a Gemini API key unlocks multi-turn tool-calling investigation, AI codebase Q&A with `file:line` citations, method explanations, and PR risk reviews.

![Auto-Investigator landing page in dark mode with google/gson loaded](docs/assets/landing-page.png)

## What it does

| Capability | Implementation |
| --- | --- |
| Read GitHub repositories | Shallow clone (`git clone --depth 1 --`) with `GIT_TERMINAL_PROMPT=0`, 60s timeout, local mirror cache, symlink skipping, and file/line guardrails (`backend/engine/repo.py`) |
| Map Java classes and dependencies | Parallel parser for `pom.xml`, `build.gradle*`, packages, imports, classes/interfaces/records, method line ranges, and cross-class edges rendered as interactive Mermaid graphs (`backend/engine/java_index.py`) |
| Identify potential bugs | Two-tier findings split: test-verified and Gemini-confirmed defects separated from offline static heuristics so mature libraries do not get false-positive bug reports (`backend/engine/agent.py`) |
| Generate unit tests | Multi-turn Gemini tool loop writes compilable JUnit 5 (`org.junit.jupiter.api.*`) regression tests targeting confirmed defects |
| Execute tests on a real JVM | Runs `mvn`, `gradle`, or standalone `javac` + `junit-platform-console-standalone` with structured JUnit XML parsing across multi-module builds (`backend/engine/runner.py`) |
| Analyze failures | Extracts failing `Class#method`, exception types, line numbers, and compiler diagnostics from JUnit XML and stderr |
| Propose test-verified patches | Applies targeted edits, re-runs JUnit to verify failing tests pass (auto-reverting on compile regressions), and produces a unified `git diff` |
| Create Pull Requests | Branches (auto-forking when lacking push access), commits patches and tests via the GitHub REST API, and opens PRs with before/after verification tables (`backend/engine/github_pr.py`) |

## Interface

### Investigation overview

KPI summary, build metadata, and a zoomable system architecture flow generated directly from the cloned repository.

![Workspace overview showing KPI metrics and system architecture flow for google/gson](docs/assets/workspace-overview.png)

### Interactive class graph and explorer

Two-way synchronized Mermaid dependency graph and class explorer. Clicking a node in the graph highlights its dependencies and opens its methods with inline source snippets; selecting a class in the explorer focuses it in the graph.

![Interactive Mermaid class dependency graph synchronized with the Class Explorer on google/gson](docs/assets/workspace-architecture.png)

### Viewport-fitted file explorer

Collapsible file tree for all indexed repository files paired with a line-numbered Java source viewer and instant search palette (`/`).

![Collapsible repository file tree and Gson.java source viewer](docs/assets/workspace-files.png)

## Architecture

```mermaid
flowchart LR
    UI["React Workspace\nVite + Tailwind + Mermaid"] -->|POST /api/job + SSE| API["FastAPI Backend\nGZip + Async Job Queue"]
    API --> REPO["repo.py\nMirror Cache & Symlink Guards"]
    API --> JIDX["java_index.py\nParallel Java & Build Parser"]
    API --> AGENT["agent.py\nGemini Interactions Loop"]
    AGENT -->|read / search / patch / write_test| REPO
    AGENT -->|run_tests| RUNNER["runner.py\nOpenJDK + Maven / Gradle / JUnit 5"]
    RUNNER -->|JUnit XML + Stack Traces| AGENT
    UI -->|POST /api/job/:id/pr| PR["github_pr.py\nGitHub REST API"]
```

### Sandboxed agent toolset

In AI Mode, `backend/engine/agent.py` drives a multi-turn Gemini Interactions loop (`gemini-3.5-flash-lite` default with automatic model failover and a 5-minute overload cooldown circuit breaker) over 7 path-traversal-guarded tools:

1. `list_java_classes` — indexed classes, methods, dependency edges, and build metadata
2. `read_file` — numbered source lines restricted to the cloned workspace
3. `search_code` — text or regex search across Java and build files
4. `write_test_file` — creates JUnit 5 `.java` regression tests
5. `run_tests` — compiles and executes JUnit 5, returning structured pass/fail counts and stack traces
6. `apply_code_fix` — applies a unique targeted edit and records the diff
7. `get_git_diff` — captures the unified diff for review and PR creation

Every tool invocation streams live to the frontend over Server-Sent Events (`/api/job/{job_id}/events`).

### Engineering decisions

- **Subprocess sandboxing:** Cloned repository wrappers (`mvnw` / `gradlew`) are disabled by default (`ALLOW_UNTRUSTED_WRAPPERS=false`). Test subprocesses run with a minimal environment allowlist so server or session API keys are never exposed to untrusted build scripts, and committed symlinks are skipped during indexing.
- **Session-only credentials:** Gemini API keys and GitHub tokens entered in the browser live in `sessionStorage`, validate on save via `/api/gemini/validate`, and lock behind masked inputs.
- **Lean frontend bundle:** Heavy workspace views, Markdown/GFM rendering, and Mermaid are code-split via `React.lazy`, keeping the initial landing entry bundle at ~256 KB.

## Stack

- **Backend:** Python 3.11+, FastAPI, Pydantic v2, `google-genai`, `httpx`, OpenJDK 17+, JUnit 5 Console Launcher
- **Frontend:** React 18, Vite 5, Tailwind CSS, Mermaid 12, Lucide Icons, `Plus Jakarta Sans` + `JetBrains Mono`
- **Containerization:** Multi-stage Dockerfiles and `docker-compose.yml` (Python 3.12, OpenJDK 21, Maven, pre-cached JUnit 5 JAR)

## Quickstart

### Local development

Requires **Python 3.11+**, **OpenJDK 17+ (`java` and `javac`)**, **Node.js 18+**, and **Git**.

**1. Backend**

```bash
cd backend
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS / Linux:      source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Optional `.env` in the repository root or `backend/`:

```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
GITHUB_TOKEN=ghp_optional_token_for_pr_creation
ALLOW_UNTRUSTED_WRAPPERS=false
```

**2. Frontend**

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`, select one of the public Java repositories (`junit-team/junit5-samples`, `google/gson`, `apache/commons-lang`, `google/guava`) or paste any public GitHub Java repository URL, and click **Investigate**.

### Docker Compose

```bash
docker compose up --build
```

## Verification

Backend test suite (URL/path boundary checks, Java parser, real OpenJDK + JUnit 5 fail-then-pass execution, multi-turn Gemini tool loop, GitHub REST API PR flow, SSE termination, and ZIP export):

```bash
cd backend
pytest -v tests/
```

Frontend production build check:

```bash
cd frontend
npm run build
```

## License

MIT
