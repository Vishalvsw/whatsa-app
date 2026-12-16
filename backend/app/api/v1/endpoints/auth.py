from typing import Optional

from fastapi import APIRouter, Body, Cookie, Depends, Request, Response, status
from sqlalchemy.orm import Session

from app.api.deps import AuthContext, get_auth_context, get_client_ip
from app.core.config import get_settings
from app.core.database import get_db
from app.repositories.workspace_repo import WorkspaceRepository
from app.schemas.auth import (
    AuthSessionResponse,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    MeResponse,
    RefreshTokenRequest,
    RegisterRequest,
    ResetPasswordRequest,
    SessionInfoOut,
    UserOut,
)
from app.schemas.common import OkResponse
from app.services.auth_service import AuthService, build_workspace_summaries

router = APIRouter(prefix="/auth", tags=["Authentication"])

REFRESH_COOKIE_NAME = "vsw_refresh_token"


def _set_refresh_cookie(response: Response, refresh_token: str) -> None:
    settings = get_settings()
    is_prod = settings.app_env.lower() == "production"
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        httponly=True,
        secure=is_prod,
        samesite="lax",
        max_age=settings.refresh_token_expire_days * 86400,
        path="/api/v1/auth",
    )


@router.post(
    "/register",
    response_model=AuthSessionResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthSessionResponse:
    """Register a new user account, create an initial workspace, and issue JWT access + refresh tokens."""
    session_data = AuthService(db).register(
        payload,
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("user-agent", ""),
    )
    _set_refresh_cookie(response, session_data.refresh_token)
    return session_data


@router.post("/login", response_model=AuthSessionResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthSessionResponse:
    """Authenticate an existing user with bcrypt password verification and issue JWT tokens."""
    session_data = AuthService(db).login(
        payload,
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("user-agent", ""),
    )
    _set_refresh_cookie(response, session_data.refresh_token)
    return session_data


@router.post("/refresh", response_model=AuthSessionResponse)
def refresh_token(
    request: Request,
    response: Response,
    payload: Optional[RefreshTokenRequest] = Body(default=None),
    cookie_refresh_token: Optional[str] = Cookie(default=None, alias=REFRESH_COOKIE_NAME),
    db: Session = Depends(get_db),
) -> AuthSessionResponse:
    """Rotate a valid JWT refresh token (from JSON body or HttpOnly cookie) and issue new JWT tokens."""
    token_value = (payload.refresh_token if payload else None) or cookie_refresh_token
    session_data = AuthService(db).refresh(
        token_value,
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("user-agent", ""),
    )
    _set_refresh_cookie(response, session_data.refresh_token)
    return session_data


@router.get("/me", response_model=MeResponse)
def get_me(
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> MeResponse:
    ws_repo = WorkspaceRepository(db)
    workspaces = build_workspace_summaries(ws_repo, auth.user.id)
    active_ws_id = auth.session.active_workspace_id
    if active_ws_id and not any(w.id == active_ws_id for w in workspaces):
        active_ws_id = workspaces[0].id if workspaces else None
    elif not active_ws_id and workspaces:
        active_ws_id = workspaces[0].id

    return MeResponse(
        user=UserOut.model_validate(auth.user),
        session_id=auth.session.id,
        active_workspace_id=active_ws_id,
        workspaces=workspaces,
    )


@router.post("/logout", response_model=OkResponse)
def logout(
    request: Request,
    response: Response,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> OkResponse:
    AuthService(db).logout(auth.user, auth.session, ip_address=get_client_ip(request))
    response.delete_cookie(key=REFRESH_COOKIE_NAME, path="/api/v1/auth")
    return OkResponse(ok=True, message="Signed out successfully.")


@router.post("/change-password", response_model=OkResponse)
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    response: Response,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> OkResponse:
    AuthService(db).change_password(
        auth.user,
        payload.current_password,
        payload.new_password,
        ip_address=get_client_ip(request),
    )
    response.delete_cookie(key=REFRESH_COOKIE_NAME, path="/api/v1/auth")
    return OkResponse(ok=True, message="Password updated. All active sessions have been revoked.")


@router.get("/sessions", response_model=list[SessionInfoOut])
def list_sessions(
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[SessionInfoOut]:
    return AuthService(db).list_sessions(auth.user, auth.session.id)


@router.delete("/sessions/{session_id}", response_model=OkResponse)
def revoke_session(
    session_id: str,
    request: Request,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> OkResponse:
    AuthService(db).revoke_session(auth.user, session_id, ip_address=get_client_ip(request))
    return OkResponse(ok=True, message="Session revoked.")


@router.post("/forgot-password", response_model=ForgotPasswordResponse)
def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
) -> ForgotPasswordResponse:
    return AuthService(db).forgot_password(payload.email)


@router.post("/reset-password", response_model=OkResponse)
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> OkResponse:
    AuthService(db).reset_password(payload, ip_address=get_client_ip(request))
    return OkResponse(ok=True, message="Password updated. Please sign in again.")
