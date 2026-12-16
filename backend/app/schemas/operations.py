from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.auth import BusinessTypeLiteral

WhatsAppModeLiteral = Literal["MOCK", "LIVE"]
KnowledgeDocTypeLiteral = Literal["FAQ", "CATALOG", "POLICY", "SCRIPT"]


class WhatsAppAccountUpsertRequest(BaseModel):
    waba_id: str = Field(default="", max_length=80)
    phone_number_id: str = Field(default="", max_length=80)
    display_phone_number: str = Field(default="", max_length=32)
    verified_name: str = Field(default="", max_length=120)
    mode: WhatsAppModeLiteral = "MOCK"
    access_token: Optional[str] = Field(default=None, max_length=1024)


class WhatsAppAccountOut(BaseModel):
    id: str
    workspace_id: str
    waba_id: str
    phone_number_id: str
    display_phone_number: str
    verified_name: str
    mode: str
    connection_status: str
    has_access_token: bool
    masked_token: Optional[str] = None
    last_tested_at: Optional[datetime] = None
    last_error: Optional[str] = None
    updated_at: datetime


class WhatsAppTestResponse(BaseModel):
    ok: bool
    mode: str
    connection_status: str
    message: str
    account: WhatsAppAccountOut


class KnowledgeDocCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=160)
    doc_type: KnowledgeDocTypeLiteral = "FAQ"
    content_text: str = Field(min_length=5, max_length=20000)


class KnowledgeDocOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    title: str
    doc_type: str
    content_text: str
    created_at: datetime


class KnowledgeDocListResponse(BaseModel):
    items: list[KnowledgeDocOut]
    total: int


class CampaignChatRequest(BaseModel):
    prompt: str = Field(min_length=2, max_length=2000)
    target_category: BusinessTypeLiteral = "GENERAL"
    language: str = Field(default="en", max_length=16)


class CampaignChatResponse(BaseModel):
    reply: str
    suggested_template_name: str
    suggested_body: str
    grounded_docs_used: int
    provider: Literal["GEMINI", "DETERMINISTIC_FALLBACK"]


class SupportTestRequest(BaseModel):
    customer_message: str = Field(min_length=1, max_length=2000)
    contact_name: str = Field(default="Customer", max_length=120)
    target_category: BusinessTypeLiteral = "GENERAL"


class SupportTestResponse(BaseModel):
    reply: str
    should_escalate_human: bool
    matched_doc_titles: list[str] = Field(default_factory=list)
    provider: Literal["GEMINI", "DETERMINISTIC_FALLBACK"]


class CreditTopUpRequest(BaseModel):
    amount: int = Field(ge=1, le=1_000_000)
    description: str = Field(default="Workspace credit top-up", min_length=2, max_length=255)


class CreditTransactionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    tx_type: str
    amount: int
    balance_after: int
    description: str
    actor_email: Optional[str] = None
    created_at: datetime


class CreditBalanceResponse(BaseModel):
    workspace_id: str
    balance: int
    transactions: list[CreditTransactionOut] = Field(default_factory=list)


class BulkValidateRequest(BaseModel):
    template_id: str = Field(min_length=4, max_length=64)
    target_category: Optional[BusinessTypeLiteral] = None


class BulkValidateResponse(BaseModel):
    template_id: str
    template_name: str
    template_approved: bool
    target_category: str
    total_contacts: int
    eligible_count: int
    excluded_suppressed: int
    excluded_no_consent: int
    excluded_invalid_format: int
    estimated_credit_cost: int
    current_credit_balance: int
    can_enqueue: bool


class BulkEnqueueRequest(BaseModel):
    campaign_name: str = Field(min_length=2, max_length=160)
    template_id: str = Field(min_length=4, max_length=64)
    target_category: Optional[BusinessTypeLiteral] = None


class BulkRunOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    campaign_name: str
    template_id: str
    target_category: str
    status: str
    total_recipients: int
    processed_count: int
    failed_count: int
    created_at: datetime
    updated_at: datetime


class BulkRunListResponse(BaseModel):
    items: list[BulkRunOut]
    total: int


class WebhookProcessResponse(BaseModel):
    ok: bool = True
    processed_messages: int
    opt_outs_recorded: int
    status_updates: int
