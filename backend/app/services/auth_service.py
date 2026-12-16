import hmac
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppException
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_jwt_token,
    hash_password,
    hash_token,
    parse_device_label,
    verify_password,
)
from app.models.base import generate_id, utc_now
from app.models.user import User, UserSession
from app.repositories.user_repo import UserRepository
from app.repositories.workspace_repo import WorkspaceRepository
from app.schemas.auth import (
    AuthSessionResponse,
    ForgotPasswordResponse,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    SessionInfoOut,
    UserOut,
    WorkspaceSummaryOut,
)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def build_workspace_summaries(repo: WorkspaceRepository, user_id: str) -> list[WorkspaceSummaryOut]:
    rows = repo.list_user_workspaces(user_id)
    return [
        WorkspaceSummaryOut(
            id=ws.id,
            organization_id=ws.organization_id,
            name=ws.name,
            business_type=ws.business_type,
            timezone=ws.timezone,
            country_code=ws.country_code,
            website=ws.website,
            support_phone=ws.support_phone,
            is_demo=ws.is_demo,
            role=membership.role,
            plan_tier=org.plan_tier,
            organization_name=org.name,
            created_at=ws.created_at,
            updated_at=ws.updated_at,
        )
        for ws, membership, org in rows
    ]


class AuthService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.users = UserRepository(db)
        self.workspaces = WorkspaceRepository(db)
        self.settings = get_settings()

    def _issue_tokens_and_session(
        self,
        *,
        user: User,
        active_workspace_id: Optional[str],
        ip_address: str,
        user_agent: str,
    ) -> tuple[UserSession, str, str]:
        session_id = generate_id("ses")
        refresh_token = create_refresh_token(user.id, session_id)
        access_token = create_access_token(user.id, session_id, active_workspace_id)
        expires_at = utc_now() + timedelta(days=self.settings.refresh_token_expire_days)

        session = self.users.create_session(
            session_id=session_id,
            user_id=user.id,
            active_workspace_id=active_workspace_id,
            refresh_token_hash=hash_token(refresh_token),
            device_label=parse_device_label(user_agent),
            ip_address=ip_address,
            user_agent=user_agent,
            expires_at=expires_at,
        )
        return session, access_token, refresh_token

    def register(
        self,
        payload: RegisterRequest,
        *,
        ip_address: str,
        user_agent: str,
    ) -> AuthSessionResponse:
        existing = self.users.get_by_email(payload.email)
        if existing:
            raise AppException(
                status.HTTP_409_CONFLICT,
                "An account with this work email already exists.",
                code="EMAIL_ALREADY_EXISTS",
            )

        user = self.users.create_user(
            email=payload.email,
            full_name=payload.full_name,
            password_hash=hash_password(payload.password),
            timezone_name=payload.timezone,
        )

        org_name = (payload.organization_name or f"{payload.full_name.strip()}'s Workspace").strip()
        slug_base = re.sub(r"[^a-z0-9]+", "-", org_name.lower()).strip("-")[:48]
        slug = f"{slug_base or 'vsw-org'}-{secrets.token_hex(3)}"
        org = self.workspaces.create_organization(
            name=org_name,
            slug=slug,
            owner_user_id=user.id,
            plan_tier="STARTER",
        )
        ws = self.workspaces.create_workspace(
            organization_id=org.id,
            name=org_name,
            business_type=payload.business_type,
            timezone_name=payload.timezone,
        )
        self.workspaces.add_membership(
            workspace_id=ws.id,
            organization_id=org.id,
            user_id=user.id,
            role="BUSINESS_OWNER",
        )

        session, access_token, refresh_token = self._issue_tokens_and_session(
            user=user,
            active_workspace_id=ws.id,
            ip_address=ip_address,
            user_agent=user_agent,
        )

        self.workspaces.record_audit_log(
            workspace_id=ws.id,
            actor_user_id=user.id,
            actor_email=user.email,
            action="AUTH_REGISTER",
            resource_type="USER",
            resource_id=user.id,
            metadata_json={"business_type": ws.business_type},
            ip_address=ip_address,
        )
        self.db.commit()
        self.db.refresh(user)

        return AuthSessionResponse(
            user=UserOut.model_validate(user),
            access_token=access_token,
            refresh_token=refresh_token,
            token=access_token,
            expires_in=self.settings.access_token_expire_minutes * 60,
            session_id=session.id,
            active_workspace_id=ws.id,
            workspaces=build_workspace_summaries(self.workspaces, user.id),
        )

    def login(
        self,
        payload: LoginRequest,
        *,
        ip_address: str,
        user_agent: str,
    ) -> AuthSessionResponse:
        user = self.users.get_by_email(payload.email)
        if not user or not verify_password(payload.password, user.password_hash):
            raise AppException(
                status.HTTP_401_UNAUTHORIZED,
                "Invalid email or password.",
                code="INVALID_CREDENTIALS",
            )
        if not user.is_active:
            raise AppException(
                status.HTTP_403_FORBIDDEN,
                "This user account is deactivated.",
                code="ACCOUNT_DISABLED",
            )

        ws_list = build_workspace_summaries(self.workspaces, user.id)
        active_ws_id = ws_list[0].id if ws_list else None

        session, access_token, refresh_token = self._issue_tokens_and_session(
            user=user,
            active_workspace_id=active_ws_id,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        self.workspaces.record_audit_log(
            workspace_id=active_ws_id,
            actor_user_id=user.id,
            actor_email=user.email,
            action="AUTH_LOGIN",
            resource_type="SESSION",
            resource_id=session.id,
            metadata_json={"device": session.device_label},
            ip_address=ip_address,
        )
        self.db.commit()

        return AuthSessionResponse(
            user=UserOut.model_validate(user),
            access_token=access_token,
            refresh_token=refresh_token,
            token=access_token,
            expires_in=self.settings.access_token_expire_minutes * 60,
            session_id=session.id,
            active_workspace_id=active_ws_id,
            workspaces=ws_list,
        )

    def refresh(
        self,
        refresh_token: Optional[str],
        *,
        ip_address: str = "0.0.0.0",
        user_agent: str = "",
    ) -> AuthSessionResponse:
        if not refresh_token or not refresh_token.strip():
            raise AppException(
                status.HTTP_401_UNAUTHORIZED,
                "Refresh token is required.",
                code="REFRESH_TOKEN_REQUIRED",
            )
        claims = decode_jwt_token(refresh_token.strip(), expected_type="refresh")
        session_id = str(claims["sid"])
        user_id = str(claims["sub"])

        session = self.users.get_session_by_id(session_id)
        now = utc_now()
        if (
            not session
            or session.user_id != user_id
            or session.revoked_at is not None
            or _as_utc(session.expires_at) <= now
        ):
            raise AppException(
                status.HTTP_401_UNAUTHORIZED,
                "Session is expired or revoked.",
                code="SESSION_REVOKED",
            )

        incoming_hash = hash_token(refresh_token.strip())
        if not hmac.compare_digest(incoming_hash, session.refresh_token_hash):
            session.revoked_at = now
            self.db.commit()
            raise AppException(
                status.HTTP_401_UNAUTHORIZED,
                "Refresh token has been invalidated.",
                code="REFRESH_TOKEN_REUSED",
            )

        user = self.users.get_by_id(user_id)
        if not user or not user.is_active:
            raise AppException(
                status.HTTP_401_UNAUTHORIZED,
                "User account unavailable.",
                code="USER_UNAVAILABLE",
            )

        new_refresh = create_refresh_token(user.id, session.id)
        new_access = create_access_token(user.id, session.id, session.active_workspace_id)
        session.refresh_token_hash = hash_token(new_refresh)
        session.last_seen_at = now
        session.ip_address = ip_address
        if user_agent:
            session.user_agent = user_agent[:255]
            session.device_label = parse_device_label(user_agent)
        session.expires_at = now + timedelta(days=self.settings.refresh_token_expire_days)
        self.workspaces.record_audit_log(
            workspace_id=session.active_workspace_id,
            actor_user_id=user.id,
            actor_email=user.email,
            action="AUTH_REFRESH",
            resource_type="SESSION",
            resource_id=session.id,
            ip_address=ip_address,
        )
        self.db.commit()

        return AuthSessionResponse(
            user=UserOut.model_validate(user),
            access_token=new_access,
            refresh_token=new_refresh,
            token=new_access,
            expires_in=self.settings.access_token_expire_minutes * 60,
            session_id=session.id,
            active_workspace_id=session.active_workspace_id,
            workspaces=build_workspace_summaries(self.workspaces, user.id),
        )

    def change_password(
        self,
        user: User,
        current_password: str,
        new_password: str,
        *,
        ip_address: str,
    ) -> None:
        if not verify_password(current_password, user.password_hash):
            raise AppException(
                status.HTTP_401_UNAUTHORIZED,
                "Current password is incorrect.",
                code="INVALID_CREDENTIALS",
            )
        now = utc_now()
        user.password_hash = hash_password(new_password)
        self.users.revoke_all_user_sessions(user.id, now)
        self.workspaces.record_audit_log(
            workspace_id=None,
            actor_user_id=user.id,
            actor_email=user.email,
            action="AUTH_PASSWORD_CHANGED",
            resource_type="USER",
            resource_id=user.id,
            ip_address=ip_address,
        )
        self.db.commit()

    def logout(self, user: User, session: UserSession, *, ip_address: str) -> None:
        session.revoked_at = utc_now()
        self.workspaces.record_audit_log(
            workspace_id=session.active_workspace_id,
            actor_user_id=user.id,
            actor_email=user.email,
            action="AUTH_LOGOUT",
            resource_type="SESSION",
            resource_id=session.id,
            ip_address=ip_address,
        )
        self.db.commit()

    def list_sessions(self, user: User, current_session_id: str) -> list[SessionInfoOut]:
        sessions = self.users.list_active_sessions(user.id, utc_now())
        return [
            SessionInfoOut(
                id=s.id,
                user_id=s.user_id,
                active_workspace_id=s.active_workspace_id,
                device_label=s.device_label,
                ip_address=s.ip_address,
                user_agent=s.user_agent,
                created_at=s.created_at,
                last_seen_at=s.last_seen_at,
                expires_at=s.expires_at,
                is_current=(s.id == current_session_id),
            )
            for s in sessions
        ]

    def revoke_session(self, user: User, session_id: str, *, ip_address: str) -> None:
        target = self.users.get_session_by_id(session_id)
        if not target or target.user_id != user.id or target.revoked_at is not None:
            raise AppException(status.HTTP_404_NOT_FOUND, "Session not found", code="NOT_FOUND")
        target.revoked_at = utc_now()
        self.workspaces.record_audit_log(
            workspace_id=target.active_workspace_id,
            actor_user_id=user.id,
            actor_email=user.email,
            action="SESSION_REVOKED",
            resource_type="SESSION",
            resource_id=target.id,
            ip_address=ip_address,
        )
        self.db.commit()

    def forgot_password(self, email: str) -> ForgotPasswordResponse:
        user = self.users.get_by_email(email)
        preview_token: Optional[str] = None
        if user and user.is_active:
            raw_token = secrets.token_hex(24)
            self.users.create_password_reset_token(
                user_id=user.id,
                email=user.email,
                token_hash=hash_token(raw_token),
                expires_at=utc_now() + timedelta(minutes=30),
            )
            self.db.commit()
            if self.settings.app_env.lower() != "production":
                preview_token = raw_token

        return ForgotPasswordResponse(
            ok=True,
            message="If an account exists for that email, password reset instructions have been issued.",
            preview_token=preview_token,
        )

    def reset_password(self, payload: ResetPasswordRequest, *, ip_address: str) -> None:
        now = utc_now()
        record = self.users.get_valid_password_reset_token(hash_token(payload.token), now)
        if not record:
            raise AppException(
                status.HTTP_400_BAD_REQUEST,
                "Reset token is invalid or expired.",
                code="INVALID_RESET_TOKEN",
            )
        user = self.users.get_by_id(record.user_id)
        if not user:
            raise AppException(status.HTTP_404_NOT_FOUND, "Account not found", code="NOT_FOUND")

        record.used_at = now
        user.password_hash = hash_password(payload.password)
        self.users.revoke_all_user_sessions(user.id, now)
        self.workspaces.record_audit_log(
            workspace_id=None,
            actor_user_id=user.id,
            actor_email=user.email,
            action="AUTH_PASSWORD_RESET",
            resource_type="USER",
            resource_id=user.id,
            ip_address=ip_address,
        )
        self.db.commit()
