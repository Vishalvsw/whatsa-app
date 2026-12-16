from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import WorkspaceAccessContext, require_workspace_access
from app.core.database import get_db
from app.schemas.common import OkResponse
from app.schemas.crm import TemplateCreateRequest, TemplateOut
from app.services.crm_service import CrmService

router = APIRouter(prefix="/templates", tags=["WhatsApp Templates"])


@router.get("", response_model=list[TemplateOut])
def list_templates(
    access: WorkspaceAccessContext = Depends(require_workspace_access("templates:read")),
    db: Session = Depends(get_db),
) -> list[TemplateOut]:
    return CrmService(db).list_templates(access.workspace_id)


@router.post("", response_model=TemplateOut, status_code=status.HTTP_201_CREATED)
def create_template(
    payload: TemplateCreateRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("templates:write")),
    db: Session = Depends(get_db),
) -> TemplateOut:
    return CrmService(db).create_template(access.workspace_id, payload)


@router.post("/{template_id}/submit", response_model=TemplateOut)
def submit_template(
    template_id: str,
    access: WorkspaceAccessContext = Depends(require_workspace_access("templates:write")),
    db: Session = Depends(get_db),
) -> TemplateOut:
    return CrmService(db).submit_template(access.workspace_id, template_id)


@router.delete("/{template_id}", response_model=OkResponse)
def delete_template(
    template_id: str,
    access: WorkspaceAccessContext = Depends(require_workspace_access("templates:write")),
    db: Session = Depends(get_db),
) -> OkResponse:
    CrmService(db).delete_template(access.workspace_id, template_id)
    return OkResponse(ok=True, message="Template deleted.")
