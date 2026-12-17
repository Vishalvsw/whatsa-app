from typing import Optional

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.api.deps import WorkspaceAccessContext, get_client_ip, require_workspace_access
from app.core.database import get_db
from app.schemas.common import OkResponse
from app.schemas.sales_automation import (
    FollowUpSequenceCreateRequest,
    FollowUpSequenceOut,
    FollowUpSequenceUpdateRequest,
    FollowUpTaskCreateRequest,
    FollowUpTaskListResponse,
    FollowUpTaskOut,
    FollowUpTaskUpdateRequest,
    ReengagementLaunchRequest,
    ReengagementLaunchResponse,
)
from app.services.followup_service import FollowUpService

router = APIRouter(prefix="/followups", tags=["Follow-Up Automation"])


@router.get("/sequences", response_model=list[FollowUpSequenceOut])
def list_sequences(
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> list[FollowUpSequenceOut]:
    return FollowUpService(db).list_sequences(access.workspace_id)


@router.post("/sequences", response_model=FollowUpSequenceOut, status_code=status.HTTP_201_CREATED)
def create_sequence(
    payload: FollowUpSequenceCreateRequest,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> FollowUpSequenceOut:
    return FollowUpService(db).create_sequence(
        access.workspace_id,
        payload,
        actor=access.user,
        ip_address=get_client_ip(request),
    )


@router.patch("/sequences/{sequence_id}", response_model=FollowUpSequenceOut)
def update_sequence(
    sequence_id: str,
    payload: FollowUpSequenceUpdateRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> FollowUpSequenceOut:
    return FollowUpService(db).update_sequence(
        access.workspace_id, sequence_id, payload
    )


@router.delete("/sequences/{sequence_id}", response_model=OkResponse)
def delete_sequence(
    sequence_id: str,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> OkResponse:
    FollowUpService(db).delete_sequence(access.workspace_id, sequence_id)
    return OkResponse(ok=True, message="Follow-up sequence deleted.")


@router.get("/tasks", response_model=FollowUpTaskListResponse)
def list_tasks(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    contact_id: Optional[str] = Query(default=None),
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:read")),
    db: Session = Depends(get_db),
) -> FollowUpTaskListResponse:
    return FollowUpService(db).list_tasks(
        access.workspace_id, status_filter=status_filter, contact_id=contact_id
    )


@router.post("/tasks", response_model=FollowUpTaskOut, status_code=status.HTTP_201_CREATED)
def create_task(
    payload: FollowUpTaskCreateRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> FollowUpTaskOut:
    return FollowUpService(db).create_task(access.workspace_id, payload)


@router.patch("/tasks/{task_id}", response_model=FollowUpTaskOut)
def update_task(
    task_id: str,
    payload: FollowUpTaskUpdateRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> FollowUpTaskOut:
    return FollowUpService(db).update_task(access.workspace_id, task_id, payload)


@router.post("/tasks/{task_id}/execute", response_model=FollowUpTaskOut)
def execute_task(
    task_id: str,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> FollowUpTaskOut:
    return FollowUpService(db).execute_task(
        access.workspace_id,
        task_id,
        actor=access.user,
        ip_address=get_client_ip(request),
    )


@router.post("/tasks/process-due", response_model=FollowUpTaskListResponse)
def process_due_tasks(
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> FollowUpTaskListResponse:
    return FollowUpService(db).process_due_tasks(access.workspace_id)


@router.post("/reengagement", response_model=ReengagementLaunchResponse)
def launch_reengagement(
    payload: ReengagementLaunchRequest,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:write")),
    db: Session = Depends(get_db),
) -> ReengagementLaunchResponse:
    return FollowUpService(db).launch_reengagement(
        access.workspace_id,
        payload,
        actor=access.user,
        ip_address=get_client_ip(request),
    )
