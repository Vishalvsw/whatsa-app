from typing import Any, Optional

from fastapi import APIRouter, Depends, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import WorkspaceAccessContext, get_client_ip, require_workspace_access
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
from app.schemas.sales_automation import ChatbotConfigOut, ChatbotConfigUpsertRequest
from app.services.chatbot_service import ChatbotService
from app.services.operations_service import OperationsService

router = APIRouter(prefix="/ai", tags=["AI & Knowledge Base"])


class ChatbotSimulateRequest(BaseModel):
    customer_message: str = Field(min_length=1, max_length=2000)
    contact_name: str = Field(default="Customer", max_length=120)
    is_first_message: bool = False
    fallback_count: int = Field(default=0, ge=0, le=10)


@router.get("/chatbot", response_model=ChatbotConfigOut)
def get_chatbot_config(
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> ChatbotConfigOut:
    return ChatbotService(db).get_config_out(access.workspace_id)


@router.put("/chatbot", response_model=ChatbotConfigOut)
def upsert_chatbot_config(
    payload: ChatbotConfigUpsertRequest,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:update")),
    db: Session = Depends(get_db),
) -> ChatbotConfigOut:
    return ChatbotService(db).upsert_config(
        access.workspace_id,
        payload,
        actor=access.user,
        ip_address=get_client_ip(request),
    )


@router.post("/chatbot/simulate")
def simulate_chatbot_reply(
    payload: ChatbotSimulateRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return ChatbotService(db).generate_chatbot_reply(
        access.workspace_id,
        customer_message=payload.customer_message,
        contact_name=payload.contact_name,
        is_first_message=payload.is_first_message,
        fallback_count=payload.fallback_count,
    )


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
