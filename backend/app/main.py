import time
import uuid

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.v1.router import api_v1_router
from app.core.config import get_settings
from app.core.database import check_database_connection, get_db
from app.core.exceptions import register_exception_handlers
from app.core.logging import logger
from app.core.rate_limit import auth_rate_limiter
from app.schemas.common import HealthResponse

_RATE_LIMITED_PATHS = (
    "/api/v1/auth/login",
    "/api/v1/auth/register",
    "/api/v1/auth/forgot-password",
    "/api/v1/auth/reset-password",
)


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
    )

    if settings.allowed_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.allowed_origins,
            allow_credentials=True,
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
            allow_headers=["Authorization", "Content-Type", "X-Workspace-Id", "X-CSRF-Token"],
        )

    @app.middleware("http")
    async def request_context_middleware(request: Request, call_next):
        request_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
        request.state.request_id = request_id
        start = time.perf_counter()

        active_settings = get_settings()
        if request.method == "POST" and request.url.path in _RATE_LIMITED_PATHS:
            forwarded = request.headers.get("x-forwarded-for")
            client_ip = (
                forwarded.split(",")[0].strip()
                if forwarded
                else (request.client.host if request.client else "0.0.0.0")
            )
            allowed, retry_after = auth_rate_limiter.allow(
                f"{client_ip}:{request.url.path}",
                active_settings.rate_limit_auth_per_minute,
            )
            if not allowed:
                return JSONResponse(
                    status_code=429,
                    headers={"Retry-After": str(retry_after), "X-Request-Id": request_id},
                    content={
                        "error": "Too many authentication attempts. Please retry shortly.",
                        "code": "RATE_LIMITED",
                        "request_id": request_id,
                    },
                )

        response = await call_next(request)
        elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
        response.headers["X-Request-Id"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"

        logger.info(
            f"{request.method} {request.url.path} -> {response.status_code} ({elapsed_ms}ms)",
            extra={"request_id": request_id},
        )
        return response

    @app.get("/health", tags=["Health"], response_model=HealthResponse)
    def root_health_check(db: Session = Depends(get_db)) -> HealthResponse:
        active_settings = get_settings()
        try:
            check_database_connection(db)
            db_status = "connected"
            status_val = "ok"
        except SQLAlchemyError:
            db_status = "error"
            status_val = "degraded"
        return HealthResponse(
            status=status_val,
            service=active_settings.app_name,
            version=active_settings.app_version,
            database=db_status,
        )

    @app.get("/ready", tags=["Health"], response_model=HealthResponse)
    def readiness_check(db: Session = Depends(get_db)):
        active_settings = get_settings()
        try:
            check_database_connection(db)
        except SQLAlchemyError:
            return JSONResponse(
                status_code=503,
                content={
                    "status": "degraded",
                    "service": active_settings.app_name,
                    "version": active_settings.app_version,
                    "database": "error",
                },
            )
        return HealthResponse(
            status="ok",
            service=active_settings.app_name,
            version=active_settings.app_version,
            database="connected",
        )

    register_exception_handlers(app)
    app.include_router(api_v1_router, prefix=settings.api_v1_prefix)
    return app


app = create_app()
