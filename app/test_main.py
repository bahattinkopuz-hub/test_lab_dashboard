"""TEST_LAB-only web app.

This module intentionally does not import the live collector, settings, or any
VPS/MT5 integration. It can run with only local test artifact directories.
"""

from __future__ import annotations

import os
from pathlib import Path

from fastapi import FastAPI, Query
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from .test_lab import TestLabStore


PROJECT_ROOT = Path(__file__).resolve().parents[1]
STATIC_DIR = Path(__file__).resolve().parent / "static"
BACKTESTS_DIR = Path(os.getenv("TEST_BACKTESTS_DIR", PROJECT_ROOT / "test_data/backtests"))
RESULTS_DIR = Path(os.getenv("TEST_LAB_RESULTS_DIR", PROJECT_ROOT / "test_data/test_lab_results"))
test_lab = TestLabStore(BACKTESTS_DIR, RESULTS_DIR)

app = FastAPI(title="S53 TEST LAB", docs_url=None, redoc_url=None, openapi_url=None)
app.mount("/dashboard/assets", StaticFiles(directory=STATIC_DIR), name="assets")


@app.get("/", include_in_schema=False)
def root() -> RedirectResponse:
    return RedirectResponse(url="/test")


@app.get("/test", include_in_schema=False)
def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "test.html")


@app.get("/test/api/health", include_in_schema=False)
def health() -> dict[str, str]:
    return {"status": "ok", "mode": "test-only"}


@app.get("/test/api/runs", include_in_schema=False)
def runs() -> dict:
    return {"runs": test_lab.runs()}


@app.get("/test/api/run", include_in_schema=False)
def run(source: str = Query(...), path: str = Query(...)) -> dict:
    return test_lab.get(source, path)
