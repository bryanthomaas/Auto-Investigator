from bisect import bisect_right
from concurrent.futures import ThreadPoolExecutor
import os
import re
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from engine.models import (
    BugFinding,
    JavaClassInfo,
    JavaDependency,
    JavaMethod,
    JavaProjectIndex,
)
from engine.repo import IGNORE_DIRS

PACKAGE_RE = re.compile(r"^\s*package\s+([\w.]+)\s*;", re.MULTILINE)
IMPORT_RE = re.compile(r"^\s*import\s+(?:static\s+)?([\w.*]+)\s*;", re.MULTILINE)
TYPE_DECL_RE = re.compile(
    r"\b(?:public|protected|private)?[ \t]*(?:abstract|final|static|sealed|non-sealed)?[ \t]*"
    r"(class|interface|enum|record)[ \t]+([A-Za-z_]\w*)"
    r"(?:<[^>{}\n]+>)?"
    r"(?:\s*\([^)\n]*\))?"
    r"(?:[ \t]+extends[ \t]+([A-Za-z_][\w.<>, \t]*?))?"
    r"(?:[ \t]+implements[ \t]+([A-Za-z_][\w.<>, \t]*?))?"
    r"[ \t]*\{"
)
# Linear-time single-line method header matcher (no cross-line backtracking on huge Java files)
METHOD_RE = re.compile(
    r"^[ \t]*(public|protected|private)?[ \t]*(?:(?:static|final|synchronized|abstract|default|native)[ \t]+)*"
    r"([A-Za-z_][\w.<>\[\]?]*)[ \t]+([a-zA-Z_]\w*)[ \t]*\(([^)\n]*)\)[ \t]*(?:throws[ \t]+[\w., \t]+)?[ \t]*\{",
    re.MULTILINE,
)
IDENT_TOKEN_RE = re.compile(r"\b[A-Z][A-Za-z0-9_]*\b")
SKIP_METHOD_NAMES = {"if", "for", "while", "switch", "catch", "try", "synchronized", "else", "return"}
GRADLE_DEP_RE = re.compile(
    r"""(implementation|testImplementation|api|compileOnly|runtimeOnly|testRuntimeOnly)\s*\(?\s*['"]([^:'"]+):([^:'"]+)(?::([^'"]+))?['"]\s*\)?"""
)


_COMMENT_OR_STRING_RE = re.compile(
    r'"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\'|/\*.*?\*/|//[^\n]*',
    re.DOTALL,
)


def _strip_comments(source: str) -> str:
    """Replace comments with newlines only (preserving string/char literals like URLs) so line numbers stay exact."""
    def _repl(match: re.Match) -> str:
        tok = match.group(0)
        if tok[0] in ('"', "'"):
            return tok
        return "\n" * tok.count("\n")

    return _COMMENT_OR_STRING_RE.sub(_repl, source)


def _find_method_end_line(clean_lines: List[str], start_line: int, max_span: int = 120) -> int:
    """Find the closing brace line for a method starting at 1-based start_line in O(lines)."""
    depth = 0
    seen_open = False
    limit = min(len(clean_lines), start_line + max_span - 1)
    for ln in range(start_line, limit + 1):
        text = clean_lines[ln - 1]
        in_str = False
        in_chr = False
        escaped = False
        for ch in text:
            if escaped:
                escaped = False
                continue
            if ch == "\\" and (in_str or in_chr):
                escaped = True
                continue
            if ch == '"' and not in_chr:
                in_str = not in_str
            elif ch == "'" and not in_str:
                in_chr = not in_chr
            elif not in_str and not in_chr:
                if ch == "{":
                    depth += 1
                    seen_open = True
                elif ch == "}":
                    depth -= 1
                    if seen_open and depth <= 0:
                        return ln
    return min(len(clean_lines), start_line + 18)


def _parse_single_java_source(item: Tuple[str, str]) -> Tuple[JavaClassInfo, str, str, bool]:
    rel_path, raw = item
    clean = _strip_comments(raw)
    clean_lines = clean.splitlines()
    line_count = len(clean_lines) or 1

    # Precompute newline byte offsets once for O(log L) method line lookups
    nl_offsets = [i for i, ch in enumerate(clean) if ch == "\n"]

    pkg_match = PACKAGE_RE.search(clean)
    package = pkg_match.group(1) if pkg_match else ""
    imports = IMPORT_RE.findall(clean)
    stem = Path(rel_path).stem

    is_test = (
        "/test/" in f"/{rel_path}"
        or rel_path.startswith("test/")
        or stem.endswith(("Test", "Tests", "IT"))
        or "@Test" in clean
    )

    if "src/test/java" in rel_path:
        root_hint = rel_path.split("src/test/java")[0] + "src/test/java"
    elif "src/main/java" in rel_path:
        root_hint = rel_path.split("src/main/java")[0] + "src/main/java"
    else:
        parent = Path(rel_path).parent.as_posix()
        root_hint = "" if parent == "." else parent

    type_match = TYPE_DECL_RE.search(clean)
    kind = type_match.group(1) if type_match else "class"
    cls_name = type_match.group(2) if type_match else stem
    extends = type_match.group(3).strip().split("<")[0].strip() if type_match and type_match.group(3) else None
    implements_raw = type_match.group(4) if type_match and type_match.group(4) else ""
    implements = [
        iface.strip().split("<")[0].strip()
        for iface in implements_raw.split(",")
        if iface.strip()
    ]

    methods: List[JavaMethod] = []
    for m in METHOD_RE.finditer(clean):
        vis = m.group(1) or "package"
        ret = m.group(2).strip()
        mname = m.group(3).strip()
        params = " ".join(m.group(4).split())
        if mname in SKIP_METHOD_NAMES or mname == cls_name:
            continue
        line_no = bisect_right(nl_offsets, m.start()) + 1
        end_line = _find_method_end_line(clean_lines, line_no)
        methods.append(
            JavaMethod(
                name=mname,
                signature=f"{ret} {mname}({params})",
                return_type=ret,
                visibility=vis,
                line=line_no,
                end_line=end_line,
            )
        )

    full_name = f"{package}.{cls_name}" if package else cls_name
    cls_info = JavaClassInfo(
        name=cls_name,
        full_name=full_name,
        package=package,
        kind=kind,
        file_path=rel_path,
        is_test=is_test,
        extends=extends,
        implements=implements,
        imports=imports,
        methods=methods,
        line_count=line_count,
    )
    return cls_info, clean, root_hint, is_test


POM_DEP_BLOCK_RE = re.compile(r"<dependency\b[^>]*>.*?</dependency>", re.DOTALL)
POM_TAG_RE = re.compile(r"<(groupId|artifactId|version|scope)>\s*([^<]+?)\s*</\1>")


def _parse_pom_xml(pom_path: Path, repo_root: Optional[Path] = None) -> Tuple[str, List[JavaDependency]]:
    java_version = ""
    deps: List[JavaDependency] = []
    rel_pom = pom_path.relative_to(repo_root).as_posix() if repo_root else pom_path.name
    try:
        raw_text = pom_path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return java_version, deps

    # Extract Java version via XML parser
    try:
        root = ET.fromstring(raw_text)
        def _local(tag: str) -> str:
            return tag.split("}", 1)[-1] if "}" in tag else tag
        for elem in root.iter():
            name = _local(elem.tag)
            if name in ("maven.compiler.source", "maven.compiler.release", "java.version") and elem.text:
                java_version = elem.text.strip()
                break
    except ET.ParseError:
        pass

    # Strip XML comments while preserving line count, then extract <dependency> blocks
    clean_xml = re.sub(r"<!--.*?-->", lambda m: "\n" * m.group(0).count("\n"), raw_text, flags=re.DOTALL)
    nl_offsets = [i for i, ch in enumerate(clean_xml) if ch == "\n"]
    seen: set[tuple[str, str]] = set()
    for match in POM_DEP_BLOCK_RE.finditer(clean_xml):
        block = match.group(0)
        fields = {tag: val.strip() for tag, val in POM_TAG_RE.findall(block)}
        gid = fields.get("groupId", "")
        aid = fields.get("artifactId", "")
        if not gid or not aid or (gid, aid) in seen:
            continue
        seen.add((gid, aid))
        line_start = bisect_right(nl_offsets, match.start()) + 1
        line_end = bisect_right(nl_offsets, match.end()) + 1
        deps.append(
            JavaDependency(
                group_id=gid,
                artifact_id=aid,
                version=fields.get("version", ""),
                scope=fields.get("scope", "compile"),
                file_path=rel_pom,
                line_start=line_start,
                line_end=line_end,
                snippet=block.strip()[:1200],
            )
        )
    return java_version, deps


def _parse_gradle(gradle_path: Path, repo_root: Optional[Path] = None) -> Tuple[str, List[JavaDependency]]:
    java_version = ""
    deps: List[JavaDependency] = []
    rel_gradle = gradle_path.relative_to(repo_root).as_posix() if repo_root else gradle_path.name
    try:
        text = gradle_path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return java_version, deps

    ver_match = re.search(r"(?:sourceCompatibility|JavaLanguageVersion\.of)\s*[=(]\s*['\"]?(?:VERSION_)?(\d+)['\"]?", text)
    if ver_match:
        java_version = ver_match.group(1)

    lines = text.splitlines()
    nl_offsets = [i for i, ch in enumerate(text) if ch == "\n"]
    for match in GRADLE_DEP_RE.finditer(text):
        scope, group_id, artifact_id, version = match.groups()
        ln = bisect_right(nl_offsets, match.start()) + 1
        ctx_start = max(1, ln - 1)
        ctx_end = min(len(lines), ln + 1)
        snippet = "\n".join(lines[ctx_start - 1 : ctx_end]).strip()
        deps.append(
            JavaDependency(
                group_id=group_id,
                artifact_id=artifact_id,
                version=version or "",
                scope="test" if "test" in scope.lower() else "compile",
                file_path=rel_gradle,
                line_start=ctx_start,
                line_end=ctx_end,
                snippet=snippet[:800],
            )
        )
    return java_version, deps


def _sanitize_mermaid_label(text: str) -> str:
    return re.sub(r'["`<>\\\[\]{}]', "", text).strip()[:60]


def build_mermaid_diagram(
    repo_name: str,
    java_index: JavaProjectIndex,
    file_tree: List[str],
) -> str:
    """Build a guaranteed-valid Mermaid flowchart for Java classes or top-level dirs."""
    prod_classes = [c for c in java_index.classes if not c.is_test]
    if prod_classes:
        lines = ["graph TD"]
        id_map: Dict[str, str] = {}
        selected = prod_classes[:24]
        for idx, cls in enumerate(selected):
            nid = f"C{idx}"
            id_map[cls.name] = nid
            label = _sanitize_mermaid_label(f"{cls.name} ({cls.kind})")
            lines.append(f'    {nid}["{label}"]')

        edge_count = 0
        for src, dst in java_index.dependency_edges:
            if src in id_map and dst in id_map and src != dst:
                lines.append(f"    {id_map[src]} --> {id_map[dst]}")
                edge_count += 1

        # Connect isolated classes under a root package node so diagram stays readable
        if edge_count == 0:
            root_label = _sanitize_mermaid_label(repo_name)
            lines.insert(1, f'    Root["{root_label}"]')
            for cls in selected[:12]:
                lines.append(f"    Root --> {id_map[cls.name]}")

        return "\n".join(lines)

    top_dirs = sorted({p.split("/")[0] for p in file_tree if "/" in p})
    lines = ["graph TD", f'    Root["{_sanitize_mermaid_label(repo_name)}"]']
    for idx, d in enumerate(top_dirs[:10]):
        lines.append(f'    Root --> D{idx}["{_sanitize_mermaid_label(d)}/"]')
    if not top_dirs:
        lines.append('    Root --> Files["Source Files"]')
    return "\n".join(lines)


def index_java_project(
    repo_path: str | Path,
    repo_name: str,
    file_tree: List[str],
    java_sources: Optional[Dict[str, str]] = None,
) -> JavaProjectIndex:
    """
    Indexes Java build files, classes, methods, and internal/external dependencies.
    Uses comment-stripped regex parsing (fast, zero-JVM indexing) and accepts pre-loaded sources.
    """
    root = Path(repo_path)
    build_tool = "plain-javac"
    java_version = ""
    ext_deps: List[JavaDependency] = []

    pom_path = root / "pom.xml"
    gradle_path = next((root / f for f in ("build.gradle", "build.gradle.kts") if (root / f).exists()), None)

    if pom_path.exists():
        build_tool = "maven"
        java_version, ext_deps = _parse_pom_xml(pom_path, repo_root=root)
        # Also collect dependencies from top-level Maven submodules (e.g. gson/pom.xml)
        seen_keys = {(d.group_id, d.artifact_id) for d in ext_deps}
        for child_pom in sorted(root.glob("*/pom.xml"))[:6]:
            sub_ver, sub_deps = _parse_pom_xml(child_pom, repo_root=root)
            if not java_version and sub_ver:
                java_version = sub_ver
            for dep in sub_deps:
                key = (dep.group_id, dep.artifact_id)
                if key not in seen_keys:
                    seen_keys.add(key)
                    ext_deps.append(dep)
    elif gradle_path is not None:
        build_tool = "gradle"
        java_version, ext_deps = _parse_gradle(gradle_path, repo_root=root)

    source_items: List[Tuple[str, str]] = []
    if java_sources is not None:
        source_items = sorted(java_sources.items(), key=lambda kv: kv[0])
    else:
        for dirpath, dirs, files in os.walk(root, followlinks=False):
            dirs[:] = sorted(
                d for d in dirs
                if d not in IGNORE_DIRS and not d.startswith(".") and not (Path(dirpath) / d).is_symlink()
            )
            for fname in sorted(files):
                if fname.endswith(".java"):
                    jfile = Path(dirpath) / fname
                    if jfile.is_symlink():
                        continue
                    rel_path = jfile.relative_to(root).as_posix()
                    try:
                        source_items.append((rel_path, jfile.read_text(encoding="utf-8", errors="ignore")))
                    except OSError:
                        continue

    if not source_items:
        idx = JavaProjectIndex(
            build_tool="non-java",
            java_version=java_version,
            external_dependencies=ext_deps,
        )
        idx.mermaid_diagram = build_mermaid_diagram(repo_name, idx, file_tree)
        return idx

    workers = min(12, max(2, (os.cpu_count() or 4)))
    if len(source_items) >= 24:
        with ThreadPoolExecutor(max_workers=workers) as pool:
            parsed = list(pool.map(_parse_single_java_source, source_items))
    else:
        parsed = [_parse_single_java_source(it) for it in source_items]

    classes: List[JavaClassInfo] = []
    source_roots = set()
    test_roots = set()
    stripped_sources: Dict[str, str] = {}

    for cls_info, clean, root_hint, is_test in parsed:
        classes.append(cls_info)
        stripped_sources[cls_info.file_path] = clean
        if is_test:
            test_roots.add(root_hint)
        else:
            source_roots.add(root_hint)

    # Resolve internal class-to-class dependency edges in O(total_tokens) using set intersection
    known_names = {c.name for c in classes}
    edges: List[Tuple[str, str]] = []
    seen_edges = set()

    for cls in classes:
        clean = stripped_sources.get(cls.file_path, "")
        deps_found = set()
        for imp in cls.imports:
            simple = imp.rsplit(".", 1)[-1]
            if simple in known_names and simple != cls.name:
                deps_found.add(simple)
        tokens = set(IDENT_TOKEN_RE.findall(clean))
        deps_found.update((tokens & known_names) - {cls.name})

        cls.depends_on = sorted(deps_found)
        for target in cls.depends_on:
            edge = (cls.name, target)
            if edge not in seen_edges:
                seen_edges.add(edge)
                edges.append(edge)

    project_index = JavaProjectIndex(
        build_tool=build_tool,
        java_version=java_version,
        source_roots=sorted(source_roots),
        test_roots=sorted(test_roots),
        external_dependencies=ext_deps,
        classes=classes,
        dependency_edges=edges,
    )
    project_index.mermaid_diagram = build_mermaid_diagram(repo_name, project_index, file_tree)
    return project_index


def run_static_bug_scan(
    repo_path: str | Path,
    java_index: JavaProjectIndex,
    java_sources: Optional[Dict[str, str]] = None,
) -> List[BugFinding]:
    """
    Deterministic static analyzer for Java code smells / risk patterns.
    Marks all findings strictly as `static_heuristic` until confirmed by JUnit 5 or AI reasoning.
    """
    findings: List[BugFinding] = []
    root = Path(repo_path)
    seq = 1

    for cls in java_index.classes:
        if cls.is_test:
            continue
        raw_text = java_sources.get(cls.file_path) if java_sources is not None else None
        if raw_text is None:
            fpath = root / cls.file_path
            try:
                raw_text = fpath.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                continue
        lines = _strip_comments(raw_text).splitlines()

        for lineno, line in enumerate(lines, start=1):
            stripped = line.strip()
            if not stripped:
                continue

            # 1. Reference equality (== / !=) against String literal
            if re.search(r'(?:==|!=)\s*"[^"]*"|"[^"]*"\s*(?:==|!=)', stripped):
                findings.append(
                    BugFinding(
                        id=f"HINT-{seq:02d}",
                        title="String compared with reference equality (== / !=)",
                        severity="high",
                        verification_status="static_heuristic",
                        confidence="low",
                        file_path=cls.file_path,
                        line_start=lineno,
                        line_end=lineno,
                        description=f"Line {lineno} compares a String using `==` or `!=` (`{stripped}`), which checks object identity rather than value equality.",
                        root_cause="Non-interned Strings with identical text fail `==` comparison unless the variable is intentionally compared to a sentinel constant.",
                        reproduction_hint='Pass `new String("...")` with the matching literal value to check if value equality was intended.',
                    )
                )
                seq += 1

            # Unboxed Map.get() directly assigned to a primitive (skip ternary expressions & BitSet/List numeric index calls)
            unbox_m = re.search(
                r"\b(?:int|long|double|boolean)\s+\w+\s*=\s*\w+\.get\s*\(([^)]+)\)\s*;",
                stripped,
            )
            if unbox_m and "?" not in stripped:
                arg = unbox_m.group(1).strip()
                if not re.fullmatch(r"\d+|[ijk]|idx|index|pos|offset", arg):
                    findings.append(
                        BugFinding(
                            id=f"HINT-{seq:02d}",
                            title="Unchecked unboxing of Map.get() can throw NullPointerException",
                            severity="critical",
                            verification_status="static_heuristic",
                            confidence="medium",
                            file_path=cls.file_path,
                            line_start=lineno,
                            line_end=lineno,
                            description=f"Line {lineno} unboxes the result of `.get(...)` directly into a primitive (`{stripped}`).",
                            root_cause="When the key is absent, `Map.get()` returns `null` and auto-unboxing throws `NullPointerException`.",
                            reproduction_hint="Call the method with a missing/unknown key and observe whether `NullPointerException` is thrown.",
                        )
                    )
                    seq += 1

            # 3. Integer division by 100 before multiplication -> truncates percentage to 0
            if re.search(r"\(\s*[A-Za-z_]\w*\s*/\s*100\s*\)", stripped):
                findings.append(
                    BugFinding(
                        id=f"HINT-{seq:02d}",
                        title="Integer division by 100 may truncate percentage to zero",
                        severity="high",
                        verification_status="static_heuristic",
                        confidence="medium",
                        file_path=cls.file_path,
                        line_start=lineno,
                        line_end=lineno,
                        description=f"Line {lineno} divides an integer expression by 100 inside parentheses (`{stripped}`).",
                        root_cause="In Java integer arithmetic, any value `< 100` yields `value / 100 == 0`.",
                        reproduction_hint="Invoke with a percentage such as 10 or 20 and verify the result is non-zero.",
                    )
                )
                seq += 1

            # 4. Empty catch block swallowing exceptions
            if re.search(r"catch\s*\([^)]+\)\s*\{\s*\}", stripped):
                findings.append(
                    BugFinding(
                        id=f"HINT-{seq:02d}",
                        title="Empty catch block silently ignores exception",
                        severity="medium",
                        verification_status="static_heuristic",
                        confidence="low",
                        file_path=cls.file_path,
                        line_start=lineno,
                        line_end=lineno,
                        description=f"Line {lineno} catches an exception with an empty body (`{stripped}`).",
                        root_cause="Swallowed exceptions can hide failure states unless explicitly intended as a no-op fallback.",
                        reproduction_hint="Inspect surrounding control flow or verify with Gemini AI whether ignoring this exception is intentional.",
                    )
                )
                seq += 1

    return findings
