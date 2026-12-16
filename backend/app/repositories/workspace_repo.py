from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.user import User
from app.models.workspace import AuditLog, Organization, Workspace, WorkspaceMembership


class WorkspaceRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_workspace_by_id(self, workspace_id: str) -> Optional[Workspace]:
        return self.db.scalar(select(Workspace).where(Workspace.id == workspace_id))

    def get_membership(self, workspace_id: str, user_id: str) -> Optional[WorkspaceMembership]:
        stmt = select(WorkspaceMembership).where(
            WorkspaceMembership.workspace_id == workspace_id,
            WorkspaceMembership.user_id == user_id,
            WorkspaceMembership.status == "ACTIVE",
        )
        return self.db.scalar(stmt)

    def get_owner_organization(self, user_id: str) -> Optional[Organization]:
        stmt = select(Organization).where(Organization.owner_user_id == user_id)
        return self.db.scalar(stmt)

    def create_organization(
        self,
        *,
        name: str,
        slug: str,
        owner_user_id: str,
        plan_tier: str = "STARTER",
    ) -> Organization:
        org = Organization(
            name=name.strip(),
            slug=slug,
            owner_user_id=owner_user_id,
            plan_tier=plan_tier,
            status="ACTIVE",
        )
        self.db.add(org)
        self.db.flush()
        return org

    def create_workspace(
        self,
        *,
        organization_id: str,
        name: str,
        business_type: str,
        timezone_name: str,
        country_code: str = "IN",
        website: Optional[str] = None,
        support_phone: Optional[str] = None,
    ) -> Workspace:
        ws = Workspace(
            organization_id=organization_id,
            name=name.strip(),
            business_type=business_type,
            timezone=timezone_name,
            country_code=country_code,
            website=website,
            support_phone=support_phone,
        )
        self.db.add(ws)
        self.db.flush()
        return ws

    def add_membership(
        self,
        *,
        workspace_id: str,
        organization_id: str,
        user_id: str,
        role: str = "BUSINESS_OWNER",
    ) -> WorkspaceMembership:
        membership = WorkspaceMembership(
            workspace_id=workspace_id,
            organization_id=organization_id,
            user_id=user_id,
            role=role,
            status="ACTIVE",
        )
        self.db.add(membership)
        self.db.flush()
        return membership

    def list_user_workspaces(self, user_id: str) -> list[tuple[Workspace, WorkspaceMembership, Organization]]:
        stmt = (
            select(Workspace, WorkspaceMembership, Organization)
            .join(WorkspaceMembership, WorkspaceMembership.workspace_id == Workspace.id)
            .join(Organization, Organization.id == Workspace.organization_id)
            .where(
                WorkspaceMembership.user_id == user_id,
                WorkspaceMembership.status == "ACTIVE",
            )
            .order_by(Workspace.created_at.desc())
        )
        return list(self.db.execute(stmt).all())

    def list_workspace_members(self, workspace_id: str) -> list[tuple[WorkspaceMembership, User]]:
        stmt = (
            select(WorkspaceMembership, User)
            .join(User, User.id == WorkspaceMembership.user_id)
            .where(
                WorkspaceMembership.workspace_id == workspace_id,
                WorkspaceMembership.status == "ACTIVE",
            )
            .order_by(WorkspaceMembership.created_at.asc())
        )
        return list(self.db.execute(stmt).all())

    def get_membership_by_id(
        self, workspace_id: str, membership_id: str
    ) -> Optional[WorkspaceMembership]:
        stmt = select(WorkspaceMembership).where(
            WorkspaceMembership.id == membership_id,
            WorkspaceMembership.workspace_id == workspace_id,
        )
        return self.db.scalar(stmt)

    def get_any_membership(
        self, workspace_id: str, user_id: str
    ) -> Optional[WorkspaceMembership]:
        stmt = select(WorkspaceMembership).where(
            WorkspaceMembership.workspace_id == workspace_id,
            WorkspaceMembership.user_id == user_id,
        )
        return self.db.scalar(stmt)

    def list_audit_logs(self, workspace_id: str, limit: int = 100) -> list[AuditLog]:
        stmt = (
            select(AuditLog)
            .where(AuditLog.workspace_id == workspace_id)
            .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
            .limit(limit)
        )
        return list(self.db.scalars(stmt).all())

    def record_audit_log(
        self,
        *,
        workspace_id: Optional[str],
        actor_user_id: Optional[str],
        actor_email: str,
        action: str,
        resource_type: str,
        resource_id: Optional[str],
        metadata_json: Optional[dict] = None,
        ip_address: str = "0.0.0.0",
    ) -> AuditLog:
        entry = AuditLog(
            workspace_id=workspace_id,
            actor_user_id=actor_user_id,
            actor_email=actor_email,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            metadata_json=metadata_json or {},
            ip_address=ip_address,
        )
        self.db.add(entry)
        self.db.flush()
        return entry
