import asyncio
import uuid
from pathlib import Path
from typing import Dict, List, Literal, Optional

from fastapi import FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field

from config import settings
from engine.agent import verify_gemini_availability
from engine.repo import validate_repo_url
from engine.runner import get_toolchain_status
from tasks.manager import job_manager

app = FastAPI(
    title="Auto-Investigator — Autonomous Java Repository Agent",
    description="Independently investigates GitHub repositories, maps Java classes & dependencies, detects bugs, generates & executes JUnit 5 tests, verifies fixes, and creates Pull Requests.",
    version="3.0.0",
)

# Keep strong references to background job tasks so Python GC never cancels them
_background_tasks: set[asyncio.Task] = set()

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)
app.add_middleware(GZipMiddleware, minimum_size=1024)


class ValidateKeyRequest(BaseModel):
    api_key: Optional[str] = None
    model: Optional[str] = None


class JobRequest(BaseModel):
    repo_url: str = Field(..., min_length=5, max_length=300)
    api_key: Optional[str] = None
    github_token: Optional[str] = None
    auto_create_pr: bool = False
    max_steps: Optional[int] = Field(default=None, ge=3, le=25)


class CreatePRRequest(BaseModel):
    github_token: Optional[str] = None
    title: Optional[str] = Field(default=None, max_length=256)
    body: Optional[str] = None
    include_tests: bool = True


class AskCodebaseRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=1200)
    history: List[Dict[str, str]] = Field(default_factory=list)
    api_key: Optional[str] = None


class MethodAIRequest(BaseModel):
    file_path: str = Field(..., min_length=1, max_length=400)
    class_name: str = Field(..., min_length=1, max_length=200)
    method_name: str = Field(..., min_length=1, max_length=200)
    signature: str = Field(default="", max_length=500)
    start_line: int = Field(default=1, ge=1)
    end_line: Optional[int] = Field(default=None, ge=1)
    action: Literal["explain", "generate_test"] = "explain"
    api_key: Optional[str] = None


class PRReviewRequest(BaseModel):
    title: str = Field(default="", max_length=300)
    body: str = Field(default="", max_length=20_000)
    api_key: Optional[str] = None


@app.get("/api/health")
async def health_check():
    toolchain = await asyncio.to_thread(get_toolchain_status, settings.cache_dir)
    return {
        "status": "online",
        "version": "3.0.0",
        "gemini_configured": settings.has_gemini_key,
        "gemini_model": settings.gemini_model,
        "github_configured": settings.has_github_token,
        "toolchain": toolchain,
    }


@app.post("/api/gemini/validate")
async def validate_gemini_key(request: ValidateKeyRequest):
    is_available, message, error_code = await asyncio.to_thread(
        verify_gemini_availability,
        request.api_key or settings.gemini_api_key,
        request.model or settings.gemini_model,
    )
    return {
        "valid": is_available,
        "available": is_available,
        "message": message,
        "error_code": error_code,
        "model": request.model or settings.gemini_model,
    }


@app.post("/api/job", status_code=status.HTTP_202_ACCEPTED)
async def create_job(request: JobRequest):
    try:
        _, _, normalized_url, _ = validate_repo_url(request.repo_url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    job_id = str(uuid.uuid4())
    await job_manager.broadcast_event(
        job_id=job_id,
        status="QUEUED",
        message="Investigation job queued...",
        progress=5,
    )

    task = asyncio.create_task(
        job_manager.process_job(
            job_id=job_id,
            repo_url=normalized_url,
            custom_api_key=request.api_key,
            github_token=request.github_token,
            auto_create_pr=request.auto_create_pr,
            max_steps=request.max_steps,
        )
    )
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)
    return {"job_id": job_id, "status": "QUEUED"}


@app.get("/api/job/{job_id}")
async def get_job_status(job_id: uuid.UUID):
    job = job_manager.get_job(str(job_id))
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.get("/api/job/{job_id}/events")
async def stream_job_events(job_id: uuid.UUID):
    sid = str(job_id)
    if job_manager.get_job(sid) is None:
        raise HTTPException(status_code=404, detail="Job not found")
    return StreamingResponse(
        job_manager.subscribe(sid),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/api/job/{job_id}/pr")
async def create_job_pull_request(job_id: uuid.UUID, request: CreatePRRequest):
    try:
        pr = await job_manager.create_pr_for_job(
            job_id=str(job_id),
            github_token=request.github_token,
            title=request.title,
            body=request.body,
            include_tests=request.include_tests,
        )
        return pr.model_dump()
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/job/{job_id}/snippet")
async def get_job_code_snippet(
    job_id: uuid.UUID,
    file: str = Query(..., min_length=1, max_length=400),
    start_line: int = Query(default=1, ge=1),
    end_line: Optional[int] = Query(default=None, ge=1),
):
    try:
        return await asyncio.to_thread(
            job_manager.get_code_snippet, str(job_id), file, start_line, end_line
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/job/{job_id}/file")
async def get_job_file_content(
    job_id: uuid.UUID,
    path: str = Query(..., min_length=1, max_length=400),
):
    try:
        return await asyncio.to_thread(job_manager.get_file_content, str(job_id), path)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/job/{job_id}/ask")
async def ask_job_codebase(job_id: uuid.UUID, request: AskCodebaseRequest):
    try:
        return await job_manager.ask_codebase(
            job_id=str(job_id),
            question=request.question,
            history=request.history,
            api_key=request.api_key,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/job/{job_id}/ai/method")
async def analyze_job_method(job_id: uuid.UUID, request: MethodAIRequest):
    try:
        return await job_manager.analyze_method(
            job_id=str(job_id),
            file_path=request.file_path,
            class_name=request.class_name,
            method_name=request.method_name,
            signature=request.signature,
            start_line=request.start_line,
            end_line=request.end_line,
            action=request.action,
            api_key=request.api_key,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/job/{job_id}/ai/pr-review")
async def review_job_pr(job_id: uuid.UUID, request: PRReviewRequest):
    try:
        return await job_manager.review_pr(
            job_id=str(job_id),
            pr_title=request.title,
            pr_body=request.body,
            api_key=request.api_key,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/job/{job_id}/download")
async def download_bundle(job_id: uuid.UUID):
    sid = str(job_id)
    base = Path(settings.jobs_dir).resolve()
    zip_path = (base / sid / f"{sid}_investigation.zip").resolve()
    if not zip_path.is_relative_to(base) or not zip_path.is_file():
        raise HTTPException(status_code=404, detail="Investigation bundle not found")

    return FileResponse(
        path=str(zip_path),
        media_type="application/zip",
        filename=f"{sid[:8]}_investigation.zip",
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
