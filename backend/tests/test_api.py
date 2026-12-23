import io
import sys
import time
import zipfile
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from main import app


def test_health_reports_jdk_toolchain():
    with TestClient(app) as client:
        resp = client.get("/api/health")
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "online"
        assert data["toolchain"]["javac"] is not None
        assert data["toolchain"]["java"] is not None


def test_uuid_validation_blocks_path_traversal():
    with TestClient(app) as client:
        r1 = client.get("/api/job/not-a-uuid")
        assert r1.status_code == 422

        r2 = client.get("/api/job/..%2F..%2Fetc/download")
        assert r2.status_code in (404, 422)


def test_invalid_repo_url_returns_400():
    with TestClient(app) as client:
        resp = client.post("/api/job", json={"repo_url": "https://evil.example.com/owner/repo"})
        assert resp.status_code == 400


def test_unknown_job_sse_returns_404_and_validate_no_key():
    with TestClient(app) as client:
        sse_missing = client.get("/api/job/00000000-0000-0000-0000-000000000000/events")
        assert sse_missing.status_code == 404

        val = client.post("/api/gemini/validate", json={"api_key": ""})
        assert val.status_code == 200
        assert val.json()["valid"] is False
        assert val.json()["error_code"] == "NO_KEY"


def test_end_to_end_demo_job_sse_termination_and_zip_download():
    with TestClient(app) as client:
        start = client.post("/api/job", json={"repo_url": "demo://buggy-java-shop"})
        assert start.status_code == 202
        job_id = start.json()["job_id"]

        # Poll until completed (real JDK 25 compilation + 3 JUnit 5 runs take ~3-5s)
        job = None
        for _ in range(80):
            r = client.get(f"/api/job/{job_id}")
            assert r.status_code == 200
            job = r.json()
            if job["status"] in ("COMPLETED", "FAILED"):
                break
            time.sleep(0.25)

        assert job is not None and job["status"] == "COMPLETED", f"Job failed: {job}"
        report = job["report"]
        assert len(report["java_index"]["classes"]) == 4
        assert len(report["test_runs"]) == 3
        assert report["test_runs"][-1]["passed"] == 6
        assert report["test_runs"][-1]["failed"] == 0
        assert "index_ms" in report["timings_ms"]
        assert "total_ms" in report["timings_ms"]
        assert all(b["verification_status"] == "test_verified" for b in report["bugs"])

        # Verify on-demand method source snippet retrieval from compressed sources.json.gz
        snip = client.get(
            f"/api/job/{job_id}/snippet",
            params={
                "file": "src/main/java/com/demo/shop/DiscountPolicy.java",
                "start_line": 1,
                "end_line": 25,
            },
        )
        assert snip.status_code == 200
        snip_data = snip.json()
        assert "DiscountPolicy" in snip_data["code"]
        assert len(snip_data["lines"]) >= 10

        # Verify full file viewer API (for interactive Files folder tree) & traversal protection
        pom_file = client.get(f"/api/job/{job_id}/file", params={"path": "pom.xml"})
        assert pom_file.status_code == 200
        assert "<artifactId>junit-jupiter</artifactId>" in pom_file.json()["code"]
        bad_file = client.get(f"/api/job/{job_id}/file", params={"path": "../secret.txt"})
        assert bad_file.status_code == 400

        # Without a Gemini API key, AI endpoints return clean 400 validation errors
        ask_no_key = client.post(f"/api/job/{job_id}/ask", json={"question": "What does DiscountPolicy do?"})
        assert ask_no_key.status_code == 400

        # Regression check for audited SSE hang bug: subscribing AFTER completion must return immediately
        with client.stream("GET", f"/api/job/{job_id}/events") as stream:
            assert stream.status_code == 200
            lines = [ln for ln in stream.iter_lines() if ln.startswith("data: ")]
            assert len(lines) == 1
            assert '"COMPLETED"' in lines[0]

        # Verify downloadable ZIP artifact contains report, patch, and generated test
        dl = client.get(f"/api/job/{job_id}/download")
        assert dl.status_code == 200
        with zipfile.ZipFile(io.BytesIO(dl.content)) as zf:
            names = set(zf.namelist())
            assert "REPORT.md" in names
            assert "ARCHITECTURE.md" in names
            assert "changes.patch" in names
            assert "report.json" in names
            assert any(n.startswith("generated_tests/") and n.endswith(".java") for n in names)
