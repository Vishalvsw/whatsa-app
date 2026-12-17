from typing import Optional

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.api.deps import WorkspaceAccessContext, get_client_ip, require_workspace_access
from app.core.database import get_db
from app.schemas.common import OkResponse
from app.schemas.sales_automation import (
    LeadDetailOut,
    LeadListResponse,
    LeadQualificationAnswerCreateRequest,
    LeadQualificationFlowCreateRequest,
    LeadQualificationFlowOut,
    LeadQualificationFlowUpdateRequest,
    LeadStatusUpdateRequest,
)
from app.services.lead_service import LeadService

router = APIRouter(prefix="/leads", tags=["Lead Qualification & Scoring"])


@router.get("/flows", response_model=list[LeadQualificationFlowOut])
def list_qualification_flows(
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> list[LeadQualificationFlowOut]:
    return LeadService(db).list_flows(access.workspace_id)


@router.post("/flows", response_model=LeadQualificationFlowOut, status_code=status.HTTP_201_CREATED)
def create_qualification_flow(
    payload: LeadQualificationFlowCreateRequest,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:update")),
    db: Session = Depends(get_db),
) -> LeadQualificationFlowOut:
    return LeadService(db).create_flow(
        access.workspace_id,
        payload,
        actor=access.user,
        ip_address=get_client_ip(request),
    )


@router.patch("/flows/{flow_id}", response_model=LeadQualificationFlowOut)
def update_qualification_flow(
    flow_id: str,
    payload: LeadQualificationFlowUpdateRequest,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:update")),
    db: Session = Depends(get_db),
) -> LeadQualificationFlowOut:
    return LeadService(db).update_flow(
        access.workspace_id,
        flow_id,
        payload,
        actor=access.user,
        ip_address=get_client_ip(request),
    )


@router.delete("/flows/{flow_id}", response_model=OkResponse)
def delete_qualification_flow(
    flow_id: str,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:update")),
    db: Session = Depends(get_db),
) -> OkResponse:
    LeadService(db).delete_flow(access.workspace_id, flow_id)
    return OkResponse(ok=True, message="Qualification flow deleted.")


@router.post("/answers", response_model=LeadDetailOut, status_code=status.HTTP_201_CREATED)
def record_qualification_answer(
    payload: LeadQualificationAnswerCreateRequest,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> LeadDetailOut:
    return LeadService(db).record_answer_and_score(
        access.workspace_id,
        payload,
        actor=access.user,
        ip_address=get_client_ip(request),
    )


@router.get("", response_model=LeadListResponse)
def list_leads(
    classification: Optional[str] = Query(default=None),
    completion_status: Optional[str] = Query(default=None),
    manual_status: Optional[str] = Query(default=None),
    search: str = Query(default=""),
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:read")),
    db: Session = Depends(get_db),
) -> LeadListResponse:
    return LeadService(db).list_leads(
        access.workspace_id,
        classification=classification,
        completion_status=completion_status,
        manual_status=manual_status,
        search=search,
    )


@router.get("/{contact_id}", response_model=LeadDetailOut)
def get_lead_detail(
    contact_id: str,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:read")),
    db: Session = Depends(get_db),
) -> LeadDetailOut:
    return LeadService(db).get_lead_detail(access.workspace_id, contact_id)


@router.patch("/{contact_id}/status", response_model=LeadDetailOut)
def update_lead_status(
    contact_id: str,
    payload: LeadStatusUpdateRequest,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> LeadDetailOut:
    return LeadService(db).update_lead_status(
        access.workspace_id,
        contact_id,
        payload,
        actor=access.user,
        ip_address=get_client_ip(request),
    )
