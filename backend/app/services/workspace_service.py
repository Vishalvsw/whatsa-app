import re
import secrets

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.core.security import hash_password
from app.models.base import utc_now
from app.models.user import User, UserSession
from app.repositories.user_repo import UserRepository
from app.repositories.workspace_repo import WorkspaceRepository
from app.schemas.auth import WorkspaceSummaryOut
from app.schemas.workspace import (
    AuditLogListResponse,
    AuditLogOut,
    WorkspaceCreateRequest,
    WorkspaceMemberInviteRequest,
    WorkspaceMemberOut,
    WorkspaceMemberUpdateRequest,
    WorkspaceUpdateRequest,
)
from app.services.auth_service import build_workspace_summaries


class WorkspaceService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = WorkspaceRepository(db)
        self.user_repo = UserRepository(db)

    def list_workspaces(self, user: User) -> list[WorkspaceSummaryOut]:
        return build_workspace_summaries(self.repo, user.id)

    def create_workspace(
        self,
        *,
        user: User,
        session: UserSession,
        payload: WorkspaceCreateRequest,
        ip_address: str,
    ) -> WorkspaceSummaryOut:
        org = self.repo.get_owner_organization(user.id)
        if not org:
            slug_base = re.sub(r"[^a-z0-9]+", "-", payload.name.lower()).strip("-")[:48]
            org = self.repo.create_organization(
                name=f"{payload.name} Org",
                slug=f"{slug_base or 'vsw-org'}-{secrets.token_hex(3)}",
                owner_user_id=user.id,
                plan_tier="STARTER",
            )

        ws = self.repo.create_workspace(
            organization_id=org.id,
            name=payload.name,
            business_type=payload.business_type,
            timezone_name=payload.timezone,
            country_code=payload.country_code,
            website=payload.website,
            support_phone=payload.support_phone,
        )
        membership = self.repo.add_membership(
            workspace_id=ws.id,
            organization_id=org.id,
            user_id=user.id,
            role="BUSINESS_OWNER",
        )
        session.active_workspace_id = ws.id
        self.repo.record_audit_log(
            workspace_id=ws.id,
            actor_user_id=user.id,
            actor_email=user.email,
            action="WORKSPACE_CREATED",
            resource_type="WORKSPACE",
            resource_id=ws.id,
            metadata_json={"name": ws.name, "business_type": ws.business_type},
            ip_address=ip_address,
        )
        self.db.commit()
        self.db.refresh(ws)

        return WorkspaceSummaryOut(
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

    def switch_workspace(self, *, session: UserSession, workspace_id: str) -> None:
        session.active_workspace_id = workspace_id
        session.last_seen_at = utc_now()
        self.db.commit()

    def update_workspace(
        self,
        *,
        user: User,
        workspace_id: str,
        payload: WorkspaceUpdateRequest,
        ip_address: str,
    ) -> WorkspaceSummaryOut:
        ws = self.repo.get_workspace_by_id(workspace_id)
        if not ws:
            raise AppException(status.HTTP_404_NOT_FOUND, "Workspace not found", code="NOT_FOUND")

        if payload.name is not None:
            ws.name = payload.name.strip()
        if payload.business_type is not None:
            ws.business_type = payload.business_type
        if payload.timezone is not None:
            ws.timezone = payload.timezone
        if payload.country_code is not None:
            ws.country_code = payload.country_code
        if payload.website is not None:
            ws.website = payload.website or None
        if payload.support_phone is not None:
            ws.support_phone = payload.support_phone or None

        ws.updated_at = utc_now()
        self.repo.record_audit_log(
            workspace_id=ws.id,
            actor_user_id=user.id,
            actor_email=user.email,
            action="WORKSPACE_UPDATED",
            resource_type="WORKSPACE",
            resource_id=ws.id,
            ip_address=ip_address,
        )
        self.db.commit()

        summaries = build_workspace_summaries(self.repo, user.id)
        match = next((s for s in summaries if s.id == ws.id), None)
        if not match:
            raise AppException(status.HTTP_404_NOT_FOUND, "Workspace not found", code="NOT_FOUND")
        return match

    def list_members(self, workspace_id: str) -> list[WorkspaceMemberOut]:
        rows = self.repo.list_workspace_members(workspace_id)
        return [
            WorkspaceMemberOut(
                membership_id=mem.id,
                user_id=u.id,
                email=u.email,
                full_name=u.full_name,
                role=mem.role,
                status=mem.status,
                created_at=mem.created_at,
            )
            for mem, u in rows
        ]

    def invite_member(
        self,
        *,
        workspace_id: str,
        actor: User,
        payload: WorkspaceMemberInviteRequest,
        ip_address: str,
    ) -> WorkspaceMemberOut:
        ws = self.repo.get_workspace_by_id(workspace_id)
        if not ws:
            raise AppException(status.HTTP_404_NOT_FOUND, "Workspace not found", code="NOT_FOUND")

        target_email = str(payload.email).strip().lower()
        target_user = self.user_repo.get_by_email(target_email)
        if not target_user:
            raw_pw = payload.temporary_password or secrets.token_urlsafe(16)
            target_user = self.user_repo.create_user(
                email=target_email,
                full_name=payload.full_name,
                password_hash=hash_password(raw_pw),
                timezone_name=ws.timezone,
            )

        existing = self.repo.get_any_membership(workspace_id, target_user.id)
        if existing:
            if existing.status == "ACTIVE":
                raise AppException(
                    status.HTTP_409_CONFLICT,
                    "User is already an active member of this workspace.",
                    code="MEMBER_ALREADY_EXISTS",
                )
            existing.role = payload.role
            existing.status = "ACTIVE"
            membership = existing
        else:
            membership = self.repo.add_membership(
                workspace_id=workspace_id,
                organization_id=ws.organization_id,
                user_id=target_user.id,
                role=payload.role,
            )

        self.repo.record_audit_log(
            workspace_id=workspace_id,
            actor_user_id=actor.id,
            actor_email=actor.email,
            action="TEAM_MEMBER_ADDED",
            resource_type="WORKSPACE_MEMBERSHIP",
            resource_id=membership.id,
            metadata_json={"member_email": target_user.email, "role": payload.role},
            ip_address=ip_address,
        )
        self.db.commit()
        self.db.refresh(membership)

        return WorkspaceMemberOut(
            membership_id=membership.id,
            user_id=target_user.id,
            email=target_user.email,
            full_name=target_user.full_name,
            role=membership.role,
            status=membership.status,
            created_at=membership.created_at,
        )

    def update_member(
        self,
        *,
        workspace_id: str,
        membership_id: str,
        actor: User,
        payload: WorkspaceMemberUpdateRequest,
        ip_address: str,
    ) -> WorkspaceMemberOut:
        membership = self.repo.get_membership_by_id(workspace_id, membership_id)
        if not membership:
            raise AppException(status.HTTP_404_NOT_FOUND, "Workspace member not found", code="NOT_FOUND")

        active_owners = [
            m for m, _u in self.repo.list_workspace_members(workspace_id) if m.role == "BUSINESS_OWNER"
        ]
        demoting_last_owner = (
            membership.role == "BUSINESS_OWNER"
            and len(active_owners) <= 1
            and (
                (payload.role is not None and payload.role != "BUSINESS_OWNER")
                or payload.status == "SUSPENDED"
            )
        )
        if demoting_last_owner:
            raise AppException(
                status.HTTP_409_CONFLICT,
                "Workspace must keep at least one active BUSINESS_OWNER.",
                code="LAST_OWNER_REQUIRED",
            )

        if payload.role is not None:
            membership.role = payload.role
        if payload.status is not None:
            membership.status = payload.status

        member_user = self.user_repo.get_by_id(membership.user_id)
        if not member_user:
            raise AppException(status.HTTP_404_NOT_FOUND, "User not found", code="NOT_FOUND")

        self.repo.record_audit_log(
            workspace_id=workspace_id,
            actor_user_id=actor.id,
            actor_email=actor.email,
            action="TEAM_MEMBER_UPDATED",
            resource_type="WORKSPACE_MEMBERSHIP",
            resource_id=membership.id,
            metadata_json={"role": membership.role, "status": membership.status},
            ip_address=ip_address,
        )
        self.db.commit()
        self.db.refresh(membership)

        return WorkspaceMemberOut(
            membership_id=membership.id,
            user_id=member_user.id,
            email=member_user.email,
            full_name=member_user.full_name,
            role=membership.role,
            status=membership.status,
            created_at=membership.created_at,
        )

    def remove_member(
        self,
        *,
        workspace_id: str,
        membership_id: str,
        actor: User,
        ip_address: str,
    ) -> None:
        membership = self.repo.get_membership_by_id(workspace_id, membership_id)
        if not membership:
            raise AppException(status.HTTP_404_NOT_FOUND, "Workspace member not found", code="NOT_FOUND")

        active_owners = [
            m for m, _u in self.repo.list_workspace_members(workspace_id) if m.role == "BUSINESS_OWNER"
        ]
        if membership.role == "BUSINESS_OWNER" and len(active_owners) <= 1:
            raise AppException(
                status.HTTP_409_CONFLICT,
                "Cannot remove the last BUSINESS_OWNER from a workspace.",
                code="LAST_OWNER_REQUIRED",
            )

        self.repo.record_audit_log(
            workspace_id=workspace_id,
            actor_user_id=actor.id,
            actor_email=actor.email,
            action="TEAM_MEMBER_REMOVED",
            resource_type="WORKSPACE_MEMBERSHIP",
            resource_id=membership.id,
            ip_address=ip_address,
        )
        self.db.delete(membership)
        self.db.commit()

    def list_audit_logs(self, workspace_id: str, limit: int = 100) -> AuditLogListResponse:
        logs = self.repo.list_audit_logs(workspace_id, limit=limit)
        return AuditLogListResponse(
            items=[AuditLogOut.model_validate(entry) for entry in logs],
            total=len(logs),
        )
