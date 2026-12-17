from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import WorkspaceAccessContext, require_workspace_access
from app.core.database import get_db
from app.schemas.engagement import (
    ConversationCreateRequest,
    ConversationOut,
    ConversationStatusRequest,
    InboxListResponse,
    MessageSendRequest,
)
from app.services.engagement_service import EngagementService

router = APIRouter(prefix="/inbox", tags=["Live Inbox"])


@router.get("/conversations", response_model=InboxListResponse)
def list_conversations(
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> InboxListResponse:
    return EngagementService(db).list_conversations(access.workspace_id)


@router.post("/conversations", response_model=ConversationOut, status_code=status.HTTP_201_CREATED)
def create_conversation(
    payload: ConversationCreateRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> ConversationOut:
    return EngagementService(db).create_conversation(access.workspace_id, payload)


@router.post("/conversations/{conversation_id}/messages", response_model=ConversationOut)
def send_message(
    conversation_id: str,
    payload: MessageSendRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> ConversationOut:
    return EngagementService(db).send_agent_message(
        access.workspace_id,
        conversation_id,
        body=payload.body,
        actor=access.user,
        message_type=payload.message_type,
        interactive_payload=payload.interactive_payload,
    )


@router.post("/conversations/{conversation_id}/takeover", response_model=ConversationOut)
def takeover_conversation(
    conversation_id: str,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> ConversationOut:
    return EngagementService(db).takeover_conversation(
        access.workspace_id, conversation_id, access.user
    )


@router.post("/conversations/{conversation_id}/handback-ai", response_model=ConversationOut)
def handback_ai(
    conversation_id: str,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> ConversationOut:
    return EngagementService(db).handback_to_ai(access.workspace_id, conversation_id)


@router.post("/conversations/{conversation_id}/status", response_model=ConversationOut)
def update_status(
    conversation_id: str,
    payload: ConversationStatusRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> ConversationOut:
    return EngagementService(db).update_conversation_status(
        access.workspace_id, conversation_id, payload.status
    )
