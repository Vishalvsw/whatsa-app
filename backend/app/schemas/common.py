from typing import Literal, Optional

from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    service: str
    version: str
    database: Literal["connected", "error"]


class ErrorResponse(BaseModel):
    error: str
    code: str
    request_id: Optional[str] = None


class OkResponse(BaseModel):
    ok: bool = True
    message: Optional[str] = None
