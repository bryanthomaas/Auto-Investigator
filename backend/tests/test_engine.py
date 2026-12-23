import asyncio
import json
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from engine.agent import (
    analyze_method_with_ai,
    ask_codebase_question,
    review_pull_request_with_ai,
    run_investigation_agent,
)
from engine.github_pr import build_pr_body, build_pr_title, create_pull_request
from engine.java_index import index_java_project, run_static_bug_scan
from engine.runner import extract_missing_packages, sanitize_output
from engine.repo import (
    DEMO_REPO_URL,
    clone_repository,
    safe_resolve,
    safe_rmtree,
    scan_repository,
    validate_repo_url,
)

CACHE_DIR = BACKEND_DIR / ".cache"


def test_validate_repo_url_security():
    owner, repo, norm, is_demo = validate_repo_url("https://github.com/google/gson/tree/main/gson")
    assert (owner, repo, norm, is_demo) == ("google", "gson", "https://github.com/google/gson", False)

    assert validate_repo_url(DEMO_REPO_URL)[3] is True

    for bad in [
        "https://gitlab.com/foo/bar",
        "https://github.com/-flag/repo",
        "https://github.com/owner/../etc",
        "file:///etc/passwd",
    ]:
        with pytest.raises(ValueError):
            validate_repo_url(bad)


def test_safe_resolve_blocks_escape_and_git(tmp_path: Path):
    (tmp_path / "src").mkdir()
    ok = safe_resolve(tmp_path, "src/Main.java")
    assert ok == (tmp_path / "src" / "Main.java").resolve()

    for bad in ["../outside.txt", "/abs/path.java", ".git/config", "src/../../escape.txt"]:
        with pytest.raises(ValueError):
            safe_resolve(tmp_path, bad)


def test_java_index_and_dependency_graph(tmp_path: Path):
    repo_dir = tmp_path / "repo"
    clone_repository(DEMO_REPO_URL, repo_dir)
    try:
        files, nfiles, nlines, langs = scan_repository(repo_dir)
        assert nfiles == 5
        assert nlines > 50
        assert "Java" in langs

        idx = index_java_project(repo_dir, "buggy-java-shop", files)
        assert idx.build_tool == "maven"
        assert idx.java_version == "21"
        junit_dep = next(d for d in idx.external_dependencies if d.artifact_id == "junit-jupiter")
        assert junit_dep.file_path == "pom.xml"
        assert junit_dep.line_start >= 1
        assert "<artifactId>junit-jupiter</artifactId>" in junit_dep.snippet
        assert ("OrderCalculator", "InventoryService") in idx.dependency_edges
        assert ("OrderCalculator", "DiscountPolicy") in idx.dependency_edges
        assert "graph TD" in idx.mermaid_diagram

        bugs = run_static_bug_scan(repo_dir, idx)
        assert len(bugs) >= 3
    finally:
        safe_rmtree(repo_dir)


def test_real_junit_execution_fail_then_pass(tmp_path: Path):
    repo_dir = tmp_path / "demo"
    clone_repository(DEMO_REPO_URL, repo_dir)
    try:
        files, nf, nl, langs = scan_repository(repo_dir)
        idx = index_java_project(repo_dir, "buggy-java-shop", files)

        report = run_investigation_agent(
            repo_dir=repo_dir,
            repo_name="buggy-java-shop",
            repo_url=DEMO_REPO_URL,
            is_demo=True,
            file_tree=files,
            total_files=nf,
            total_lines=nl,
            languages=langs,
            java_index=idx,
            cache_dir=CACHE_DIR,
            api_key="",
        )

        assert report.mode == "static"
        assert len(report.bugs) >= 5
        assert len(report.generated_tests) == 1
        assert len(report.test_runs) == 3

        baseline, after_gen, after_fix = report.test_runs
        assert baseline.compiled and baseline.passed == 1 and baseline.failed == 0
        assert after_gen.compiled and (after_gen.failed + after_gen.errors) >= 4
        assert len(after_gen.failures) >= 4
        assert after_fix.compiled and after_fix.passed == 6 and after_fix.failed == 0 and after_fix.errors == 0
        assert len(report.proposed_changes) == 3
        assert all(c.verified_by_tests for c in report.proposed_changes)
        assert "DiscountPolicy.java" in report.git_diff
        assert "InventoryService.java" in report.git_diff
        assert "OrderCalculator.java" in report.git_diff
    finally:
        safe_rmtree(repo_dir)


def test_gemini_multi_turn_tool_calling_agent_loop(tmp_path: Path):
    """Drives the multi-turn Gemini Interactions tool-calling loop against the REAL JDK 25 / JUnit 5 runner."""
    repo_dir = tmp_path / "ai_demo"
    clone_repository(DEMO_REPO_URL, repo_dir)
    try:
        files, nf, nl, langs = scan_repository(repo_dir)
        idx = index_java_project(repo_dir, "buggy-java-shop", files)

        turns = [
            # Turn 1: Read OrderCalculator.java
            SimpleNamespace(
                id="inter-1",
                steps=[
                    SimpleNamespace(
                        type="function_call",
                        id="call-1",
                        name="read_file",
                        arguments={"path": "src/main/java/com/demo/shop/OrderCalculator.java"},
                    )
                ],
                output_text="",
            ),
            # Turn 2: Write JUnit 5 test exposing String == bug
            SimpleNamespace(
                id="inter-2",
                steps=[
                    SimpleNamespace(
                        type="function_call",
                        id="call-2",
                        name="write_test_file",
                        arguments={
                            "path": "src/test/java/com/demo/shop/CouponBugTest.java",
                            "target_class": "OrderCalculator",
                            "purpose": "Expose String reference equality bug on couponCode",
                            "content": (
                                "package com.demo.shop;\n"
                                "import org.junit.jupiter.api.Test;\n"
                                "import static org.junit.jupiter.api.Assertions.assertEquals;\n"
                                "class CouponBugTest {\n"
                                "  @Test void appliesCouponWithNewString() {\n"
                                "    InventoryService inv = new InventoryService();\n"
                                "    inv.addStock(\"A\", 5);\n"
                                "    OrderCalculator c = new OrderCalculator(inv, new DiscountPolicy());\n"
                                "    assertEquals(800, c.checkoutCents(\"A\", 1000, 1, new String(\"SAVE20\")));\n"
                                "  }\n"
                                "}\n"
                            ),
                        },
                    )
                ],
                output_text="",
            ),
            # Turn 3: Execute JUnit tests (must fail before fix)
            SimpleNamespace(
                id="inter-3",
                steps=[
                    SimpleNamespace(
                        type="function_call",
                        id="call-3",
                        name="run_tests",
                        arguments={"stage": "after_generated_tests"},
                    )
                ],
                output_text="",
            ),
            # Turn 4: Apply fixes to OrderCalculator & DiscountPolicy
            SimpleNamespace(
                id="inter-4",
                steps=[
                    SimpleNamespace(
                        type="function_call",
                        id="call-4a",
                        name="apply_code_fix",
                        arguments={
                            "path": "src/main/java/com/demo/shop/OrderCalculator.java",
                            "old_text": 'if (couponCode == "SAVE20") {',
                            "new_text": 'if ("SAVE20".equals(couponCode)) {',
                            "summary": "Use value equality for SAVE20 coupon check",
                        },
                    ),
                    SimpleNamespace(
                        type="function_call",
                        id="call-4b",
                        name="apply_code_fix",
                        arguments={
                            "path": "src/main/java/com/demo/shop/DiscountPolicy.java",
                            "old_text": "int discount = amountCents * (cappedPercent / 100);",
                            "new_text": "int discount = (amountCents * cappedPercent) / 100;",
                            "summary": "Prevent integer division truncation in applyPercentageDiscount",
                        },
                    ),
                ],
                output_text="",
            ),
            # Turn 5: Re-run tests (must pass now!)
            SimpleNamespace(
                id="inter-5",
                steps=[
                    SimpleNamespace(
                        type="function_call",
                        id="call-5",
                        name="run_tests",
                        arguments={"stage": "after_fix"},
                    )
                ],
                output_text="",
            ),
            # Turn 6: Final structured JSON report
            SimpleNamespace(
                id="inter-6",
                steps=[],
                output_text=json.dumps(
                    {
                        "overview": "# AI Investigation Summary\nFound and verified 2 bugs.",
                        "architecture": "# Architecture\nOrderCalculator delegates to InventoryService and DiscountPolicy.",
                        "bugs": [
                            {
                                "id": "BUG-01",
                                "title": "Coupon checked with == instead of .equals()",
                                "severity": "high",
                                "file_path": "src/main/java/com/demo/shop/OrderCalculator.java",
                                "line_start": 32,
                                "line_end": 32,
                                "description": "String reference equality fails for runtime strings.",
                                "root_cause": "Used == instead of equals().",
                                "reproduction_hint": "Pass new String(\"SAVE20\").",
                            }
                        ],
                        "failure_analysis": "CouponBugTest failed expecting 800, got 1000; passed after patching both files.",
                        "proposed_changes": [
                            {
                                "file_path": "src/main/java/com/demo/shop/OrderCalculator.java",
                                "summary": "Use value equality for SAVE20 coupon check",
                                "verified_by_tests": True,
                            }
                        ],
                    }
                ),
            ),
        ]

        turn_iter = iter(turns)

        class FakeInteractions:
            def create(self, **kwargs):
                return next(turn_iter)

        fake_client = SimpleNamespace(interactions=FakeInteractions())

        report = run_investigation_agent(
            repo_dir=repo_dir,
            repo_name="buggy-java-shop",
            repo_url=DEMO_REPO_URL,
            is_demo=True,
            file_tree=files,
            total_files=nf,
            total_lines=nl,
            languages=langs,
            java_index=idx,
            cache_dir=CACHE_DIR,
            gemini_client_override=fake_client,
        )

        assert report.mode == "ai"
        assert report.llm_warning is None
        assert len(report.test_runs) == 3
        assert report.test_runs[1].failed == 1
        assert report.test_runs[2].passed == 2 and report.test_runs[2].failed == 0
        assert len(report.proposed_changes) == 2
        assert all(c.verified_by_tests for c in report.proposed_changes)
        assert "PR" not in build_pr_title(report)
        assert "OrderCalculator" in build_pr_body(report)
    finally:
        safe_rmtree(repo_dir)


def test_github_pr_client_fork_branch_commit_and_open_pr():
    recorded_calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        recorded_calls.append((request.method, request.url.path))
        path = request.url.path
        if request.method == "GET" and path == "/user":
            return httpx.Response(200, json={"login": "bryan-dev"})
        if request.method == "GET" and path == "/repos/upstream/java-app":
            return httpx.Response(200, json={"default_branch": "main", "permissions": {"push": False}})
        if request.method == "POST" and path == "/repos/upstream/java-app/forks":
            return httpx.Response(202, json={"owner": {"login": "bryan-dev"}})
        if request.method == "GET" and path == "/repos/bryan-dev/java-app/git/ref/heads/main":
            return httpx.Response(200, json={"object": {"sha": "abc123456"}})
        if request.method == "POST" and path == "/repos/bryan-dev/java-app/git/refs":
            return httpx.Response(201, json={"ref": "refs/heads/auto-investigator/fix-1"})
        if request.method == "GET" and path.startswith("/repos/bryan-dev/java-app/contents/"):
            return httpx.Response(404, json={"message": "Not Found"})
        if request.method == "PUT" and path.startswith("/repos/bryan-dev/java-app/contents/"):
            return httpx.Response(201, json={"content": {"path": path}})
        if request.method == "POST" and path == "/repos/upstream/java-app/pulls":
            body = json.loads(request.content.decode())
            assert body["head"] == "bryan-dev:auto-investigator/fix-1"
            assert body["base"] == "main"
            return httpx.Response(
                201,
                json={"html_url": "https://github.com/upstream/java-app/pull/42", "number": 42, "title": body["title"]},
            )
        return httpx.Response(404, json={"message": f"Unhandled {request.method} {path}"})

    pr = asyncio.run(
        create_pull_request(
            repo_url="https://github.com/upstream/java-app",
            github_token="ghp_test_token_value",
            changed_files={"src/main/java/App.java": "class App {}"},
            title="fix: resolve Java bug",
            body="Automated fix verified by JUnit 5.",
            branch_name="auto-investigator/fix-1",
            transport=httpx.MockTransport(handler),
        )
    )

    assert pr.pr_number == 42
    assert pr.forked is True
    assert pr.pr_url == "https://github.com/upstream/java-app/pull/42"
    assert ("POST", "/repos/upstream/java-app/forks") in recorded_calls
    assert ("POST", "/repos/upstream/java-app/pulls") in recorded_calls


def test_runner_sanitizes_device_paths_and_detects_missing_deps(tmp_path: Path):
    fake_repo = tmp_path / "jobs_data" / "job-123" / "repo"
    raw = (
        f"{fake_repo}\\src\\test\\java\\org\\apache\\FooTest.java:22: "
        "error: package org.openjdk.jmh.annotations does not exist\n"
        f"{fake_repo}/src/test/java/org/apache/BarTest.java:8: "
        "error: package org.hamcrest does not exist"
    )
    cleaned = sanitize_output(raw, fake_repo)
    assert str(fake_repo) not in cleaned
    assert "src/test/java/org/apache/FooTest.java:22" in cleaned
    missing = extract_missing_packages(cleaned)
    assert missing == ["org.hamcrest", "org.openjdk.jmh.annotations"]

    # Multi-module JPMS errors (e.g. google/gson) must classify cleanly as missing build requirements
    jpms_err = (
        "test-jpms/src/main/java/module-info.java:25: error: too many module declarations found\n"
        "gson/src/main/java/module-info.java:29: error: module not found: com.google.errorprone.annotations"
    )
    jpms_missing = extract_missing_packages(jpms_err)
    assert "com.google.errorprone.annotations" in jpms_missing
    assert "multi-module JPMS (module-info.java)" in jpms_missing


def test_method_end_lines_and_two_tier_bug_status(tmp_path: Path):
    repo_dir = tmp_path / "demo_two_tier"
    clone_repository(DEMO_REPO_URL, repo_dir, cache_dir=CACHE_DIR)
    try:
        files, nf, nl, langs = scan_repository(repo_dir)
        idx = index_java_project(repo_dir, "buggy-java-shop", files)

        # Every indexed method should have an accurate brace-balanced end_line >= line
        discount_cls = next(c for c in idx.classes if c.name == "DiscountPolicy")
        assert len(discount_cls.methods) >= 2
        for m in discount_cls.methods:
            assert m.line >= 1
            assert m.end_line >= m.line

        # Static pre-scan alone must strictly label findings as static_heuristic
        static_only = run_static_bug_scan(repo_dir, idx)
        assert static_only
        assert all(b.verification_status == "static_heuristic" for b in static_only)

        # After demo JUnit fail -> pass verification, bugs upgrade to test_verified
        report = run_investigation_agent(
            repo_dir=repo_dir,
            repo_name="buggy-java-shop",
            repo_url=DEMO_REPO_URL,
            is_demo=True,
            file_tree=files,
            total_files=nf,
            total_lines=nl,
            languages=langs,
            java_index=idx,
            cache_dir=CACHE_DIR,
            api_key="",
        )
        assert all(b.verification_status == "test_verified" for b in report.bugs)
    finally:
        safe_rmtree(repo_dir)


def test_ai_suite_ask_method_and_pr_review(tmp_path: Path):
    repo_dir = tmp_path / "ai_suite_demo"
    clone_repository(DEMO_REPO_URL, repo_dir, cache_dir=CACHE_DIR)
    try:
        files, nf, nl, langs = scan_repository(repo_dir)
        idx = index_java_project(repo_dir, "buggy-java-shop", files)
        sources = {
            c.file_path: (repo_dir / c.file_path).read_text(encoding="utf-8")
            for c in idx.classes
        }
        report = run_investigation_agent(
            repo_dir=repo_dir,
            repo_name="buggy-java-shop",
            repo_url=DEMO_REPO_URL,
            is_demo=True,
            file_tree=files,
            total_files=nf,
            total_lines=nl,
            languages=langs,
            java_index=idx,
            cache_dir=CACHE_DIR,
            api_key="",
            java_sources=sources,
        )

        # 1. Ask the Codebase
        fake_ask = SimpleNamespace(
            interactions=SimpleNamespace(
                create=lambda **kw: SimpleNamespace(
                    steps=[],
                    output_text="`OrderCalculator` checks coupons at `OrderCalculator.java:32`.",
                )
            )
        )
        ask_res = ask_codebase_question(
            report=report,
            sources=sources,
            question="How does OrderCalculator apply coupons?",
            client_override=fake_ask,
        )
        assert "OrderCalculator" in ask_res["answer"]
        assert len(ask_res["citations"]) >= 1

        # 2. Method Explainer & JUnit 5 Test Generator
        fake_explain = SimpleNamespace(
            interactions=SimpleNamespace(
                create=lambda **kw: SimpleNamespace(steps=[], output_text="**Purpose:** Computes bulk discount.")
            )
        )
        exp_res = analyze_method_with_ai(
            report=report,
            file_path="src/main/java/com/demo/shop/DiscountPolicy.java",
            class_name="DiscountPolicy",
            method_name="calculateBulkDiscountCents",
            signature="int calculateBulkDiscountCents(int subtotalCents, int quantity)",
            snippet="public int calculateBulkDiscountCents(int subtotalCents, int quantity) { return 0; }",
            action="explain",
            client_override=fake_explain,
        )
        assert "Purpose" in exp_res["content"]

        fake_test = SimpleNamespace(
            interactions=SimpleNamespace(
                create=lambda **kw: SimpleNamespace(
                    steps=[],
                    output_text="```java\nclass DiscountPolicyExtraTest { @Test void works() {} }\n```",
                )
            )
        )
        test_res = analyze_method_with_ai(
            report=report,
            file_path="src/main/java/com/demo/shop/DiscountPolicy.java",
            class_name="DiscountPolicy",
            method_name="calculateBulkDiscountCents",
            signature="int calculateBulkDiscountCents(int subtotalCents, int quantity)",
            snippet="public int calculateBulkDiscountCents(int subtotalCents, int quantity) { return 0; }",
            action="generate_test",
            client_override=fake_test,
        )
        assert "DiscountPolicyExtraTest" in test_res["code"]

        # 3. AI PR & Security Risk Review
        fake_review = SimpleNamespace(
            interactions=SimpleNamespace(
                create=lambda **kw: SimpleNamespace(
                    steps=[],
                    output_text=json.dumps(
                        {
                            "risk_level": "low",
                            "summary": "All 6 JUnit 5 tests pass after surgical fixes.",
                            "security_checks": ["No untrusted input execution"],
                            "regression_risks": ["Verify boundary quantity == 10"],
                            "suggested_improvements": ["Add parameterized boundary tests"],
                        }
                    ),
                )
            )
        )
        rev_res = review_pull_request_with_ai(
            report=report,
            pr_title="fix: resolve demo shop bugs",
            pr_body="Fixes 5 bugs",
            client_override=fake_review,
        )
        assert rev_res["risk_level"] == "low"
        assert len(rev_res["security_checks"]) == 1
    finally:
        safe_rmtree(repo_dir)
