from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Callable, Optional

from fastapi import Depends, Header, Path, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import AppException
from app.core.security import decode_jwt_token, has_permission
from app.models.base import utc_now
from app.models.user import User, UserSession
from app.models.workspace import WorkspaceMembership
from app.repositories.user_repo import UserRepository
from app.repositories.workspace_repo import WorkspaceRepository

bearer_scheme = HTTPBearer(auto_error=False)


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


@dataclass
class AuthContext:
    user: User
    session: UserSession


@dataclass
class WorkspaceAccessContext:
    user: User
    session: UserSession
    workspace_id: str
    membership: WorkspaceMembership


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    return (request.client.host if request.client else "0.0.0.0")[:64]


def get_auth_context(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> AuthContext:
    if not credentials or credentials.scheme.lower() != "bearer":
        raise AppException(
            status.HTTP_401_UNAUTHORIZED,
            "Authentication required. Provide a valid Bearer JWT token.",
            code="UNAUTHORIZED",
        )

    claims = decode_jwt_token(credentials.credentials, expected_type="access")
    user_id = str(claims["sub"])
    session_id = str(claims["sid"])

    user_repo = UserRepository(db)
    session = user_repo.get_session_by_id(session_id)
    now = utc_now()
    if (
        not session
        or session.user_id != user_id
        or session.revoked_at is not None
        or _as_utc(session.expires_at) <= now
    ):
        raise AppException(
            status.HTTP_401_UNAUTHORIZED,
            "Session expired or revoked. Please sign in again.",
            code="SESSION_INVALID",
        )

    user = user_repo.get_by_id(user_id)
    if not user or not user.is_active:
        raise AppException(
            status.HTTP_401_UNAUTHORIZED,
            "User account is unavailable.",
            code="USER_UNAVAILABLE",
        )

    return AuthContext(user=user, session=session)


def require_workspace_access(permission: str) -> Callable[..., WorkspaceAccessContext]:
    def dependency(
        auth: AuthContext = Depends(get_auth_context),
        db: Session = Depends(get_db),
        workspace_id: Optional[str] = Path(default=None),
        x_workspace_id: Optional[str] = Header(default=None, alias="X-Workspace-Id"),
    ) -> WorkspaceAccessContext:
        resolved_ws_id = workspace_id or x_workspace_id or auth.session.active_workspace_id
        if not resolved_ws_id:
            raise AppException(
                status.HTTP_400_BAD_REQUEST,
                "Workspace context is required (provide workspace_id or X-Workspace-Id).",
                code="WORKSPACE_REQUIRED",
            )

        ws_repo = WorkspaceRepository(db)
        membership = ws_repo.get_membership(resolved_ws_id, auth.user.id)
        if not membership:
            raise AppException(
                status.HTTP_403_FORBIDDEN,
                "You do not have access to this workspace.",
                code="WORKSPACE_FORBIDDEN",
            )

        if not has_permission(membership.role, permission):
            raise AppException(
                status.HTTP_403_FORBIDDEN,
                f"Role {membership.role} lacks permission '{permission}'.",
                code="PERMISSION_DENIED",
            )

        return WorkspaceAccessContext(
            user=auth.user,
            session=auth.session,
            workspace_id=resolved_ws_id,
            membership=membership,
        )

    return dependency
