from datetime import datetime
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.user import PasswordResetToken, User, UserSession


class UserRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, user_id: str) -> Optional[User]:
        return self.db.scalar(select(User).where(User.id == user_id))

    def get_by_email(self, email: str) -> Optional[User]:
        return self.db.scalar(select(User).where(User.email == email.strip().lower()))

    def create_user(
        self,
        *,
        email: str,
        full_name: str,
        password_hash: str,
        timezone_name: str,
        platform_role: str = "USER",
    ) -> User:
        user = User(
            email=email.strip().lower(),
            full_name=full_name.strip(),
            password_hash=password_hash,
            email_verified=False,
            auth_provider="PASSWORD",
            timezone=timezone_name,
            platform_role=platform_role,
        )
        self.db.add(user)
        self.db.flush()
        return user

    def create_session(
        self,
        *,
        session_id: str,
        user_id: str,
        active_workspace_id: Optional[str],
        refresh_token_hash: str,
        device_label: str,
        ip_address: str,
        user_agent: str,
        expires_at: datetime,
    ) -> UserSession:
        session = UserSession(
            id=session_id,
            user_id=user_id,
            active_workspace_id=active_workspace_id,
            refresh_token_hash=refresh_token_hash,
            device_label=device_label,
            ip_address=ip_address,
            user_agent=user_agent[:255],
            expires_at=expires_at,
        )
        self.db.add(session)
        self.db.flush()
        return session

    def get_session_by_id(self, session_id: str) -> Optional[UserSession]:
        return self.db.scalar(select(UserSession).where(UserSession.id == session_id))

    def list_active_sessions(self, user_id: str, now: datetime) -> list[UserSession]:
        stmt = (
            select(UserSession)
            .where(
                UserSession.user_id == user_id,
                UserSession.revoked_at.is_(None),
                UserSession.expires_at > now,
            )
            .order_by(UserSession.created_at.desc())
        )
        return list(self.db.scalars(stmt).all())

    def revoke_all_user_sessions(self, user_id: str, revoked_at: datetime) -> None:
        stmt = select(UserSession).where(
            UserSession.user_id == user_id,
            UserSession.revoked_at.is_(None),
        )
        for session in self.db.scalars(stmt).all():
            session.revoked_at = revoked_at

    def create_password_reset_token(
        self,
        *,
        user_id: str,
        email: str,
        token_hash: str,
        expires_at: datetime,
    ) -> PasswordResetToken:
        record = PasswordResetToken(
            user_id=user_id,
            email=email.strip().lower(),
            token_hash=token_hash,
            expires_at=expires_at,
        )
        self.db.add(record)
        self.db.flush()
        return record

    def get_valid_password_reset_token(
        self, token_hash: str, now: datetime
    ) -> Optional[PasswordResetToken]:
        stmt = select(PasswordResetToken).where(
            PasswordResetToken.token_hash == token_hash,
            PasswordResetToken.used_at.is_(None),
            PasswordResetToken.expires_at > now,
        )
        return self.db.scalar(stmt)
