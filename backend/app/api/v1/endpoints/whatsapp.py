from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import WorkspaceAccessContext, require_workspace_access
from app.core.database import get_db
from app.schemas.operations import (
    WhatsAppAccountOut,
    WhatsAppAccountUpsertRequest,
    WhatsAppTestResponse,
)
from app.services.operations_service import OperationsService

router = APIRouter(prefix="/whatsapp", tags=["WhatsApp Cloud API"])


@router.get("", response_model=WhatsAppAccountOut)
def get_whatsapp_account(
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> WhatsAppAccountOut:
    return OperationsService(db).get_or_create_whatsapp_account(access.workspace_id)


@router.put("", response_model=WhatsAppAccountOut)
def upsert_whatsapp_account(
    payload: WhatsAppAccountUpsertRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:update")),
    db: Session = Depends(get_db),
) -> WhatsAppAccountOut:
    return OperationsService(db).upsert_whatsapp_account(access.workspace_id, payload)


@router.post("/test", response_model=WhatsAppTestResponse)
def test_whatsapp_connection(
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:update")),
    db: Session = Depends(get_db),
) -> WhatsAppTestResponse:
    return OperationsService(db).test_whatsapp_connection(access.workspace_id)
