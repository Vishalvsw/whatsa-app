from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import WorkspaceAccessContext, require_workspace_access
from app.core.database import get_db
from app.schemas.common import OkResponse
from app.schemas.crm import (
    ConsentRecordCreateRequest,
    ConsentRecordOut,
    ConsentSummaryResponse,
    OptOutRequest,
    SuppressionEntryOut,
)
from app.services.crm_service import CrmService

router = APIRouter(prefix="/consent", tags=["Consent & Opt-Outs"])


@router.get("", response_model=ConsentSummaryResponse)
def get_consent_summary(
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:read")),
    db: Session = Depends(get_db),
) -> ConsentSummaryResponse:
    return CrmService(db).get_consent_summary(access.workspace_id)


@router.post("/record", response_model=ConsentRecordOut, status_code=status.HTTP_201_CREATED)
def record_consent(
    payload: ConsentRecordCreateRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> ConsentRecordOut:
    return CrmService(db).record_consent(access.workspace_id, payload)


@router.post("/opt-out", response_model=SuppressionEntryOut, status_code=status.HTTP_201_CREATED)
def record_opt_out(
    payload: OptOutRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> SuppressionEntryOut:
    return CrmService(db).record_opt_out(access.workspace_id, payload)


@router.delete("/suppressions/{suppression_id}", response_model=OkResponse)
def remove_suppression(
    suppression_id: str,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> OkResponse:
    CrmService(db).remove_suppression(access.workspace_id, suppression_id)
    return OkResponse(ok=True, message="Suppression entry removed.")
