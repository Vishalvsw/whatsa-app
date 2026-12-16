from fastapi import APIRouter, Body, Depends, Request, status
from sqlalchemy.orm import Session

from app.api.deps import WorkspaceAccessContext, get_client_ip, require_workspace_access
from app.core.database import get_db
from app.schemas.crm import (
    CampaignCreateRequest,
    CampaignOut,
    CampaignUpdateRequest,
    CampaignValidateRequest,
)
from app.services.crm_service import CrmService

router = APIRouter(prefix="/campaigns", tags=["Campaigns"])


@router.get("", response_model=list[CampaignOut])
def list_campaigns(
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:read")),
    db: Session = Depends(get_db),
) -> list[CampaignOut]:
    return CrmService(db).list_campaigns(access.workspace_id)


@router.post("", response_model=CampaignOut, status_code=status.HTTP_201_CREATED)
def create_campaign(
    payload: CampaignCreateRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:write")),
    db: Session = Depends(get_db),
) -> CampaignOut:
    return CrmService(db).create_campaign(access.workspace_id, payload)


@router.patch("/{campaign_id}", response_model=CampaignOut)
def update_campaign(
    campaign_id: str,
    payload: CampaignUpdateRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:write")),
    db: Session = Depends(get_db),
) -> CampaignOut:
    return CrmService(db).update_campaign(access.workspace_id, campaign_id, payload)


@router.post("/{campaign_id}/validate-compliance", response_model=CampaignOut)
def validate_compliance(
    campaign_id: str,
    payload: CampaignValidateRequest = Body(default_factory=CampaignValidateRequest),
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:write")),
    db: Session = Depends(get_db),
) -> CampaignOut:
    return CrmService(db).validate_compliance(access.workspace_id, campaign_id, payload)


@router.post("/{campaign_id}/approve", response_model=CampaignOut)
def approve_campaign(
    campaign_id: str,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:approve")),
    db: Session = Depends(get_db),
) -> CampaignOut:
    return CrmService(db).approve_campaign(
        access.workspace_id,
        campaign_id,
        access.user,
        get_client_ip(request),
    )


@router.post("/{campaign_id}/dispatch", response_model=CampaignOut)
def dispatch_campaign(
    campaign_id: str,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:approve")),
    db: Session = Depends(get_db),
) -> CampaignOut:
    return CrmService(db).dispatch_campaign(
        access.workspace_id,
        campaign_id,
        access.user,
        get_client_ip(request),
    )


@router.post("/{campaign_id}/cancel", response_model=CampaignOut)
def cancel_campaign(
    campaign_id: str,
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:write")),
    db: Session = Depends(get_db),
) -> CampaignOut:
    return CrmService(db).cancel_campaign(access.workspace_id, campaign_id)
