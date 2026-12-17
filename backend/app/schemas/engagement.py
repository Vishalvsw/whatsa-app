from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.auth import BusinessTypeLiteral
from app.schemas.crm import (
    AutomationActionLiteral,
    AutomationTriggerLiteral,
    ConversationStatusLiteral,
)


class ConversationCreateRequest(BaseModel):
    contact_id: Optional[str] = Field(default=None, max_length=64)
    contact_name: str = Field(min_length=1, max_length=120)
    contact_phone: str = Field(min_length=6, max_length=24)
    category: BusinessTypeLiteral = "GENERAL"
    initial_message: str = Field(min_length=1, max_length=2000)


class MessageSendRequest(BaseModel):
    body: str = Field(min_length=1, max_length=2000)
    message_type: str = Field(default="TEXT", max_length=24)
    interactive_payload: Optional[dict[str, Any]] = None


class ConversationStatusRequest(BaseModel):
    status: ConversationStatusLiteral


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    conversation_id: str
    direction: str
    sender_type: str
    sender_name: str
    body: str
    message_type: str = "TEXT"
    interactive_payload: Optional[dict[str, Any]] = None
    meta_message_id: Optional[str] = None
    delivery_status: str
    created_at: datetime


class ConversationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    contact_id: Optional[str] = None
    contact_name: str
    contact_phone: str
    category: str
    status: str
    assigned_agent: Optional[str] = None
    unread_count: int
    qualification_flow_id: Optional[str] = None
    qualification_step: int = 0
    fallback_count: int = 0
    first_response_seconds: Optional[int] = None
    last_message_at: datetime
    window_expires_at: datetime
    messages: list[MessageOut] = Field(default_factory=list)


class InboxListResponse(BaseModel):
    conversations: list[ConversationOut]


class AutomationRuleCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=300)
    trigger_type: AutomationTriggerLiteral = "KEYWORD"
    keywords: list[str] = Field(default_factory=list, max_length=25)
    target_category: BusinessTypeLiteral = "GENERAL"
    action_type: AutomationActionLiteral = "AI_REPLY"
    template_name: Optional[str] = Field(default=None, max_length=120)
    enabled: bool = True


class AutomationRuleUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    description: Optional[str] = Field(default=None, max_length=300)
    trigger_type: Optional[AutomationTriggerLiteral] = None
    keywords: Optional[list[str]] = Field(default=None, max_length=25)
    target_category: Optional[BusinessTypeLiteral] = None
    action_type: Optional[AutomationActionLiteral] = None
    template_name: Optional[str] = Field(default=None, max_length=120)
    enabled: Optional[bool] = None


class AutomationRuleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    name: str
    description: str
    trigger_type: str
    keywords: list[str]
    target_category: str
    action_type: str
    template_name: Optional[str] = None
    enabled: bool
    execution_count: int
    last_triggered_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


class AutomationListResponse(BaseModel):
    items: list[AutomationRuleOut]
    active_count: int
    total_executions: int


class CategoryAnalyticsOut(BaseModel):
    category: str
    contacts_count: int
    verified_count: int
    campaigns_count: int
    sent: int
    delivered: int
    read: int
    read_rate_pct: int


class FunnelAnalyticsOut(BaseModel):
    total_contacts: int
    valid_contacts: int
    verified_contacts: int
    suppressed_contacts: int
    total_accepted: int
    total_delivered: int
    total_read: int
    total_failed: int
    delivery_rate_pct: int
    read_rate_pct: int
    opt_out_rate_pct: float


class InboxAnalyticsOut(BaseModel):
    total_conversations: int
    needs_human_count: int
    ai_active_count: int
    human_active_count: int
    resolved_count: int
    ai_reply_messages: int
    human_reply_messages: int
    ai_resolution_rate_pct: int


class AutomationAnalyticsOut(BaseModel):
    total_rules: int
    enabled_rules: int
    total_executions: int


class SalesPipelineAnalyticsOut(BaseModel):
    total_incoming_enquiries: int = 0
    ai_responses: int = 0
    human_handled_conversations: int = 0
    leads_captured: int = 0
    hot_leads: int = 0
    warm_leads: int = 0
    cold_leads: int = 0
    incomplete_enquiries: int = 0
    appointments_booked: int = 0
    followups_pending: int = 0
    followups_completed: int = 0
    lead_conversion_rate_pct: float = 0.0
    avg_response_time_seconds: float = 0.0


class WorkspaceAnalyticsResponse(BaseModel):
    workspace_id: str
    business_name: str
    funnel: FunnelAnalyticsOut
    inbox: InboxAnalyticsOut
    automations: AutomationAnalyticsOut
    sales_pipeline: SalesPipelineAnalyticsOut = Field(default_factory=SalesPipelineAnalyticsOut)
    category_breakdown: list[CategoryAnalyticsOut]
