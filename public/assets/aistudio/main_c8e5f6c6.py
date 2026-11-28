import hmac
import os
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel
from app.config import settings
from app.parsers.tabular_stream import inspect_tabular_file
from app.importers.batch_loader import run_batch_import, _resolve_file

app = FastAPI(title="VSW Data Intelligence Engine", version="1.0.0")


def _verify_service_token(token: str | None):
    if not token or not hmac.compare_digest(token, settings.INTERNAL_SERVICE_SECRET):
        raise HTTPException(status_code=401, detail="Unauthorized internal service call")


class InspectRequest(BaseModel):
    fileKey: str
    fileType: str
    localPath: str | None = None


class ProcessRequest(BaseModel):
    importId: str
    tenantId: str
    fileKey: str
    fileType: str
    localPath: str | None = None
    columnMapping: dict[str, str] = {}
    defaultCountryCode: str = "IN"
    consentDefault: str = "MISSING"


@app.get("/health")
def health():
    return {"status": "ok", "service": "vsw-data-engine"}


@app.post("/internal/v1/imports/inspect")
def inspect_import(
    body: InspectRequest,
    x_internal_service_token: str | None = Header(default=None),
):
    _verify_service_token(x_internal_service_token)
    resolved_path, should_cleanup = _resolve_file(body.fileKey, body.localPath)
    try:
        return inspect_tabular_file(resolved_path, body.fileType)
    finally:
        if should_cleanup and os.path.exists(resolved_path):
            os.remove(resolved_path)


@app.post("/internal/v1/imports/process")
def process_import(
    body: ProcessRequest,
    x_internal_service_token: str | None = Header(default=None),
):
    _verify_service_token(x_internal_service_token)
    return run_batch_import(body.model_dump())
