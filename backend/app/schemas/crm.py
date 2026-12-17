from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.schemas.auth import BusinessTypeLiteral

ConsentStatusLiteral = Literal["VERIFIED", "MISSING", "WITHDRAWN", "UNDER_REVIEW"]
TemplateCategoryLiteral = Literal["MARKETING", "UTILITY", "AUTHENTICATION"]
ApprovalStatusLiteral = Literal["DRAFT", "PENDING", "APPROVED"]
ConversationStatusLiteral = Literal["AI_ACTIVE", "NEEDS_HUMAN", "HUMAN_ACTIVE", "RESOLVED"]
AutomationTriggerLiteral = Literal["KEYWORD", "INBOUND_MESSAGE", "NO_CONSENT_STOP", "AFTER_HOURS"]
AutomationActionLiteral = Literal["AI_REPLY", "SEND_TEMPLATE", "ESCALATE_HUMAN", "OPT_OUT"]


class ContactCreateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, max_length=120)
    phone_raw: str = Field(min_length=6, max_length=40)
    country_code: str = Field(default="+91", max_length=8)
    email: Optional[EmailStr] = None
    city: Optional[str] = Field(default=None, max_length=80)
    target_category: BusinessTypeLiteral = "GENERAL"
    source: str = Field(default="MANUAL", max_length=64)
    consent_status: ConsentStatusLiteral = "MISSING"


class ContactUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, max_length=120)
    email: Optional[EmailStr] = None
    city: Optional[str] = Field(default=None, max_length=80)
    target_category: Optional[BusinessTypeLiteral] = None
    tags: Optional[list[str]] = Field(default=None, max_length=25)
    assigned_owner_id: Optional[str] = Field(default=None, max_length=64)
    lead_status: Optional[Literal["NEW", "QUALIFIED", "CONTACTED", "CONVERTED", "LOST"]] = None


class ContactOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    full_name: Optional[str] = None
    phone_raw: str
    country_code: Optional[str] = None
    phone_e164: Optional[str] = None
    email: Optional[str] = None
    city: Optional[str] = None
    target_category: str
    source: str
    format_status: str
    consent_status: str
    is_suppressed: bool
    tags: list[str] = Field(default_factory=list)
    assigned_owner_id: Optional[str] = None
    lead_status: str = "NEW"
    last_inbound_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


class ContactListResponse(BaseModel):
    items: list[ContactOut]
    total: int


class ContactImportRequest(BaseModel):
    contacts: list[ContactCreateRequest] = Field(default_factory=list, max_length=1000)
    csv_text: Optional[str] = Field(default=None, max_length=250_000)
    default_country_code: str = Field(default="+91", max_length=8)
    default_category: BusinessTypeLiteral = "GENERAL"
    default_consent_status: ConsentStatusLiteral = "MISSING"


class ContactImportResponse(BaseModel):
    created_count: int
    skipped_duplicate_count: int
    invalid_format_count: int
    items: list[ContactOut] = Field(default_factory=list)


class ConsentRecordCreateRequest(BaseModel):
    contact_id: str = Field(min_length=4, max_length=64)
    consent_source: str = Field(min_length=2, max_length=80)
    consent_purpose: str = Field(min_length=2, max_length=160)
    evidence_ref: str = Field(min_length=2, max_length=255)
    message_category: TemplateCategoryLiteral = "MARKETING"
    status: Literal["VERIFIED", "UNDER_REVIEW"] = "VERIFIED"


class OptOutRequest(BaseModel):
    phone_e164: str = Field(min_length=7, max_length=24)
    reason: str = Field(default="Customer requested opt-out", max_length=255)
    keyword_matched: Optional[str] = Field(default="STOP", max_length=40)


class ConsentRecordOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    contact_id: str
    consent_source: str
    consent_purpose: str
    evidence_ref: str
    message_category: str
    status: str
    reviewed_at: Optional[datetime] = None
    withdrawn_at: Optional[datetime] = None
    created_at: datetime


class SuppressionEntryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    phone_e164: str
    reason: str
    source: str
    keyword_matched: Optional[str] = None
    created_at: datetime


class ConsentCountsOut(BaseModel):
    total: int
    verified: int
    under_review: int
    missing: int
    suppressed: int
    eligible_audience: int


class ConsentSummaryResponse(BaseModel):
    counts: ConsentCountsOut
    records: list[ConsentRecordOut]
    suppression_list: list[SuppressionEntryOut]


class TemplateCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    category: TemplateCategoryLiteral = "MARKETING"
    target_category: BusinessTypeLiteral = "GENERAL"
    language: str = Field(default="en", min_length=2, max_length=16)
    header_text: str = Field(default="", max_length=160)
    body_text: str = Field(min_length=5, max_length=2000)
    footer_text: str = Field(default="", max_length=160)
    cta_text: str = Field(default="", max_length=80)
    cta_url: str = Field(default="", max_length=255)


class TemplateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    name: str
    category: str
    target_category: str
    language: str
    header_text: str
    body_text: str
    footer_text: str
    cta_text: str
    cta_url: str
    approval_status: str
    meta_template_id: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class CampaignCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    objective: str = Field(default="", max_length=1000)
    template_id: Optional[str] = Field(default=None, max_length=64)
    target_category: BusinessTypeLiteral = "GENERAL"
    language: str = Field(default="en", min_length=2, max_length=16)


class CampaignUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    objective: Optional[str] = Field(default=None, max_length=1000)
    template_id: Optional[str] = Field(default=None, max_length=64)
    target_category: Optional[BusinessTypeLiteral] = None
    language: Optional[str] = Field(default=None, min_length=2, max_length=16)


class CampaignValidateRequest(BaseModel):
    audience_scope: Literal["ALL", "CATEGORY"] = "ALL"


class CampaignOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    template_id: Optional[str] = None
    name: str
    objective: str
    target_category: str
    language: str
    status: str
    total_audience: int
    eligible_count: int
    excluded_count: int
    accepted_count: int
    delivered_count: int
    read_count: int
    failed_count: int
    created_at: datetime
    updated_at: datetime
