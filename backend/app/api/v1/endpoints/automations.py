from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import WorkspaceAccessContext, require_workspace_access
from app.core.database import get_db
from app.schemas.common import OkResponse
from app.schemas.engagement import (
    AutomationListResponse,
    AutomationRuleCreateRequest,
    AutomationRuleOut,
    AutomationRuleUpdateRequest,
)
from app.services.engagement_service import EngagementService

router = APIRouter(prefix="/automations", tags=["Automations"])


@router.get("", response_model=AutomationListResponse)
def list_automations(
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> AutomationListResponse:
    return EngagementService(db).list_automations(access.workspace_id)


@router.post("", response_model=AutomationRuleOut, status_code=status.HTTP_201_CREATED)
def create_automation(
    payload: AutomationRuleCreateRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:write")),
    db: Session = Depends(get_db),
) -> AutomationRuleOut:
    return EngagementService(db).create_automation(access.workspace_id, payload)


@router.patch("/{rule_id}", response_model=AutomationRuleOut)
def update_automation(
    rule_id: str,
    payload: AutomationRuleUpdateRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:write")),
    db: Session = Depends(get_db),
) -> AutomationRuleOut:
    return EngagementService(db).update_automation(access.workspace_id, rule_id, payload)


@router.delete("/{rule_id}", response_model=OkResponse)
def delete_automation(
    rule_id: str,
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:write")),
    db: Session = Depends(get_db),
) -> OkResponse:
    EngagementService(db).delete_automation(access.workspace_id, rule_id)
    return OkResponse(ok=True, message="Automation rule deleted.")
