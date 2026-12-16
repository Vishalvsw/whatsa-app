from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import WorkspaceAccessContext, require_workspace_access
from app.core.database import get_db
from app.schemas.common import OkResponse
from app.schemas.operations import (
    CampaignChatRequest,
    CampaignChatResponse,
    KnowledgeDocCreateRequest,
    KnowledgeDocListResponse,
    KnowledgeDocOut,
    SupportTestRequest,
    SupportTestResponse,
)
from app.services.operations_service import OperationsService

router = APIRouter(prefix="/ai", tags=["AI & Knowledge Base"])


@router.get("/knowledge", response_model=KnowledgeDocListResponse)
def list_knowledge_docs(
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> KnowledgeDocListResponse:
    return OperationsService(db).list_knowledge_docs(access.workspace_id)


@router.post("/knowledge", response_model=KnowledgeDocOut, status_code=status.HTTP_201_CREATED)
def create_knowledge_doc(
    payload: KnowledgeDocCreateRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:update")),
    db: Session = Depends(get_db),
) -> KnowledgeDocOut:
    return OperationsService(db).create_knowledge_doc(access.workspace_id, payload)


@router.delete("/knowledge/{doc_id}", response_model=OkResponse)
def delete_knowledge_doc(
    doc_id: str,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:update")),
    db: Session = Depends(get_db),
) -> OkResponse:
    OperationsService(db).delete_knowledge_doc(access.workspace_id, doc_id)
    return OkResponse(ok=True, message="Knowledge document deleted.")


@router.post("/campaign-chat", response_model=CampaignChatResponse)
def generate_campaign_chat(
    payload: CampaignChatRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:write")),
    db: Session = Depends(get_db),
) -> CampaignChatResponse:
    return OperationsService(db).generate_campaign_chat(access.workspace_id, payload)


@router.post("/support-test", response_model=SupportTestResponse)
def test_support_assistant(
    payload: SupportTestRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> SupportTestResponse:
    return OperationsService(db).generate_support_reply(access.workspace_id, payload)
