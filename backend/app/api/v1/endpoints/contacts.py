from typing import Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import WorkspaceAccessContext, require_workspace_access
from app.core.database import get_db
from app.schemas.common import OkResponse
from app.schemas.crm import (
    ContactCreateRequest,
    ContactImportRequest,
    ContactImportResponse,
    ContactListResponse,
    ContactOut,
    ContactUpdateRequest,
)
from app.services.crm_service import CrmService

router = APIRouter(prefix="/contacts", tags=["Contacts"])


@router.get("", response_model=ContactListResponse)
def list_contacts(
    search: str = Query(default=""),
    target_category: Optional[str] = Query(default=None),
    consent_status: Optional[str] = Query(default=None),
    tag: Optional[str] = Query(default=None),
    lead_status: Optional[str] = Query(default=None),
    assigned_owner_id: Optional[str] = Query(default=None),
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:read")),
    db: Session = Depends(get_db),
) -> ContactListResponse:
    return CrmService(db).list_contacts(
        access.workspace_id,
        search=search,
        target_category=target_category,
        consent_status=consent_status,
        tag=tag,
        lead_status=lead_status,
        assigned_owner_id=assigned_owner_id,
    )


@router.post("", response_model=ContactOut, status_code=status.HTTP_201_CREATED)
def create_contact(
    payload: ContactCreateRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> ContactOut:
    return CrmService(db).create_contact(access.workspace_id, payload)


@router.post("/import", response_model=ContactImportResponse, status_code=status.HTTP_201_CREATED)
def import_contacts(
    payload: ContactImportRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> ContactImportResponse:
    return CrmService(db).import_contacts(access.workspace_id, payload)


@router.patch("/{contact_id}", response_model=ContactOut)
def update_contact(
    contact_id: str,
    payload: ContactUpdateRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> ContactOut:
    return CrmService(db).update_contact(access.workspace_id, contact_id, payload)


@router.delete("/{contact_id}", response_model=OkResponse)
def delete_contact(
    contact_id: str,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> OkResponse:
    CrmService(db).delete_contact(access.workspace_id, contact_id)
    return OkResponse(ok=True, message="Contact removed.")
