from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    WorkspaceAccessContext,
    get_auth_context,
    get_client_ip,
    require_workspace_access,
)
from app.core.database import get_db
from app.schemas.auth import WorkspaceSummaryOut
from app.schemas.common import OkResponse
from app.schemas.workspace import (
    AuditLogListResponse,
    WorkspaceCreateRequest,
    WorkspaceMemberInviteRequest,
    WorkspaceMemberOut,
    WorkspaceMemberUpdateRequest,
    WorkspaceSwitchResponse,
    WorkspaceUpdateRequest,
)
from app.services.workspace_service import WorkspaceService

router = APIRouter(prefix="/workspaces", tags=["Workspaces"])


@router.get("", response_model=list[WorkspaceSummaryOut])
def list_workspaces(
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[WorkspaceSummaryOut]:
    return WorkspaceService(db).list_workspaces(auth.user)


@router.post("", response_model=WorkspaceSummaryOut, status_code=status.HTTP_201_CREATED)
def create_workspace(
    payload: WorkspaceCreateRequest,
    request: Request,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> WorkspaceSummaryOut:
    return WorkspaceService(db).create_workspace(
        user=auth.user,
        session=auth.session,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.post("/{workspace_id}/switch", response_model=WorkspaceSwitchResponse)
def switch_workspace(
    workspace_id: str,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> WorkspaceSwitchResponse:
    WorkspaceService(db).switch_workspace(session=access.session, workspace_id=workspace_id)
    return WorkspaceSwitchResponse(ok=True, active_workspace_id=workspace_id)


@router.patch("/{workspace_id}", response_model=WorkspaceSummaryOut)
def update_workspace(
    workspace_id: str,
    payload: WorkspaceUpdateRequest,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:update")),
    db: Session = Depends(get_db),
) -> WorkspaceSummaryOut:
    return WorkspaceService(db).update_workspace(
        user=access.user,
        workspace_id=workspace_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.get("/{workspace_id}/members", response_model=list[WorkspaceMemberOut])
def list_workspace_members(
    workspace_id: str,
    _access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> list[WorkspaceMemberOut]:
    return WorkspaceService(db).list_members(workspace_id)


@router.post(
    "/{workspace_id}/members",
    response_model=WorkspaceMemberOut,
    status_code=status.HTTP_201_CREATED,
)
def invite_workspace_member(
    workspace_id: str,
    payload: WorkspaceMemberInviteRequest,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("team:invite")),
    db: Session = Depends(get_db),
) -> WorkspaceMemberOut:
    return WorkspaceService(db).invite_member(
        workspace_id=workspace_id,
        actor=access.user,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.patch("/{workspace_id}/members/{membership_id}", response_model=WorkspaceMemberOut)
def update_workspace_member(
    workspace_id: str,
    membership_id: str,
    payload: WorkspaceMemberUpdateRequest,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("team:manage")),
    db: Session = Depends(get_db),
) -> WorkspaceMemberOut:
    return WorkspaceService(db).update_member(
        workspace_id=workspace_id,
        membership_id=membership_id,
        actor=access.user,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.delete("/{workspace_id}/members/{membership_id}", response_model=OkResponse)
def remove_workspace_member(
    workspace_id: str,
    membership_id: str,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("team:manage")),
    db: Session = Depends(get_db),
) -> OkResponse:
    WorkspaceService(db).remove_member(
        workspace_id=workspace_id,
        membership_id=membership_id,
        actor=access.user,
        ip_address=get_client_ip(request),
    )
    return OkResponse(ok=True, message="Workspace member removed.")


@router.get("/{workspace_id}/audit-logs", response_model=AuditLogListResponse)
def list_workspace_audit_logs(
    workspace_id: str,
    limit: int = Query(default=100, ge=1, le=500),
    _access: WorkspaceAccessContext = Depends(require_workspace_access("audit:read")),
    db: Session = Depends(get_db),
) -> AuditLogListResponse:
    return WorkspaceService(db).list_audit_logs(workspace_id, limit=limit)
