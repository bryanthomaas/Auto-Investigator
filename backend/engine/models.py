from typing import Dict, List, Optional, Literal
from pydantic import BaseModel, Field


class JavaMethod(BaseModel):
    name: str
    signature: str
    return_type: str = ""
    visibility: str = "package"
    line: int = 0
    end_line: int = 0


class JavaClassInfo(BaseModel):
    name: str
    full_name: str
    package: str = ""
    kind: str = "class"  # class | interface | enum | record
    file_path: str
    is_test: bool = False
    extends: Optional[str] = None
    implements: List[str] = Field(default_factory=list)
    imports: List[str] = Field(default_factory=list)
    depends_on: List[str] = Field(default_factory=list)  # internal class names
    methods: List[JavaMethod] = Field(default_factory=list)
    line_count: int = 0


class JavaDependency(BaseModel):
    group_id: str
    artifact_id: str
    version: str = ""
    scope: str = "compile"
    file_path: str = ""
    line_start: int = 0
    line_end: int = 0
    snippet: str = ""


class JavaProjectIndex(BaseModel):
    build_tool: str = "plain-javac"  # maven | gradle | plain-javac | non-java
    java_version: str = ""
    source_roots: List[str] = Field(default_factory=list)
    test_roots: List[str] = Field(default_factory=list)
    external_dependencies: List[JavaDependency] = Field(default_factory=list)
    classes: List[JavaClassInfo] = Field(default_factory=list)
    dependency_edges: List[tuple[str, str]] = Field(default_factory=list)
    mermaid_diagram: str = ""


class BugFinding(BaseModel):
    id: str
    title: str
    severity: Literal["critical", "high", "medium", "low"] = "medium"
    verification_status: Literal["test_verified", "ai_verified", "static_heuristic"] = "static_heuristic"
    confidence: Literal["high", "medium", "low"] = "medium"
    file_path: str
    line_start: int = 1
    line_end: int = 1
    description: str
    root_cause: str = ""
    reproduction_hint: str = ""


class GeneratedTestFile(BaseModel):
    path: str
    target_class: str = ""
    purpose: str = ""
    content: str


class TestFailure(BaseModel):
    test_class: str
    test_method: str
    exception_type: str = ""
    message: str = ""
    stack_trace: str = ""
    line_number: Optional[int] = None


class TestRunResult(BaseModel):
    stage: str = "run"  # baseline | after_generated_tests | after_fix
    runner: str = "javac+junit5"
    command: str = ""
    compiled: bool = False
    compile_errors: str = ""
    missing_dependencies: List[str] = Field(default_factory=list)
    environment_note: str = ""
    passed: int = 0
    failed: int = 0
    errors: int = 0
    skipped: int = 0
    duration_ms: int = 0
    failures: List[TestFailure] = Field(default_factory=list)
    raw_output: str = ""


class ProposedChange(BaseModel):
    file_path: str
    summary: str
    diff: str = ""
    verified_by_tests: bool = False


class ToolTraceEvent(BaseModel):
    step: int
    tool: str
    args_summary: str = ""
    status: Literal["ok", "error"] = "ok"
    result_summary: str = ""
    duration_ms: int = 0


class PullRequestResult(BaseModel):
    pr_url: str
    pr_number: int
    branch_name: str
    base_branch: str
    title: str
    forked: bool = False


class InvestigationReport(BaseModel):
    repo_name: str
    repo_url: str
    is_demo: bool = False
    mode: Literal["ai", "static"] = "ai"
    llm_model: Optional[str] = None
    llm_warning: Optional[str] = None
    detected_framework: str = "Java"
    languages: List[str] = Field(default_factory=list)
    total_files: int = 0
    total_lines: int = 0
    overview: str = ""
    architecture: str = ""
    mermaid_diagram: str = ""
    java_index: JavaProjectIndex = Field(default_factory=JavaProjectIndex)
    bugs: List[BugFinding] = Field(default_factory=list)
    generated_tests: List[GeneratedTestFile] = Field(default_factory=list)
    test_runs: List[TestRunResult] = Field(default_factory=list)
    failure_analysis: str = ""
    proposed_changes: List[ProposedChange] = Field(default_factory=list)
    git_diff: str = ""
    tool_trace: List[ToolTraceEvent] = Field(default_factory=list)
    file_tree: List[str] = Field(default_factory=list)
    pull_request: Optional[PullRequestResult] = None
    timings_ms: Dict[str, int] = Field(default_factory=dict)
    cache_hit: bool = False
