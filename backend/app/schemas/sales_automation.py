import re
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

SupportedLanguageLiteral = Literal["en", "hi", "hinglish"]
CatalogItemTypeLiteral = Literal["PRODUCT", "SERVICE"]
QualificationInputTypeLiteral = Literal["TEXT", "BUTTON", "LIST", "CHOICE"]
LeadClassificationLiteral = Literal["HOT", "WARM", "COLD"]
LeadCompletionLiteral = Literal["COMPLETE", "INCOMPLETE", "MANUAL"]
LeadManualStatusLiteral = Literal["NEW", "QUALIFIED", "CONTACTED", "CONVERTED", "LOST"]
AppointmentTypeLiteral = Literal["DEMO", "CONSULTATION", "SITE_VISIT"]
AppointmentStatusLiteral = Literal["CONFIRMED", "RESCHEDULED", "CANCELLED", "COMPLETED", "NO_SHOW"]
FollowUpTriggerLiteral = Literal[
    "INBOUND_ENQUIRY",
    "INCOMPLETE_ENQUIRY",
    "WARM_LEAD",
    "HOT_LEAD",
    "APPOINTMENT_REMINDER",
    "REENGAGEMENT",
    "MANUAL",
]
FollowUpTaskStatusLiteral = Literal[
    "PENDING",
    "SENT",
    "COMPLETED",
    "CANCELLED",
    "SKIPPED_SUPPRESSED",
    "SKIPPED_NO_CONSENT",
    "FAILED",
]

HH_MM_PATTERN = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


# ── Module 1: 24/7 AI Chatbot Configuration ──────────────────────────────────


class DayScheduleSchema(BaseModel):
    enabled: bool = True
    start: str = Field(default="09:00", pattern=r"^([01]\d|2[0-3]):([0-5]\d)$")
    end: str = Field(default="19:00", pattern=r"^([01]\d|2[0-3]):([0-5]\d)$")

    @model_validator(mode="after")
    def validate_time_window(self) -> "DayScheduleSchema":
        if self.enabled and self.start >= self.end:
            raise ValueError("Day schedule end time must be after start time")
        return self


class OperatingHoursSchema(BaseModel):
    timezone: str = Field(default="Asia/Kolkata", max_length=64)
    always_open: bool = False
    schedule: dict[str, DayScheduleSchema] = Field(default_factory=dict)


class ChatbotConfigUpsertRequest(BaseModel):
    enabled: Optional[bool] = None
    welcome_message: Optional[str] = Field(default=None, min_length=2, max_length=2000)
    away_message: Optional[str] = Field(default=None, min_length=2, max_length=2000)
    fallback_response: Optional[str] = Field(default=None, min_length=2, max_length=2000)
    ai_instructions: Optional[str] = Field(default=None, min_length=2, max_length=4000)
    supported_languages: Optional[list[SupportedLanguageLiteral]] = Field(default=None, min_length=1, max_length=5)
    operating_hours: Optional[OperatingHoursSchema] = None
    handover_enabled: Optional[bool] = None
    handover_keywords: Optional[list[str]] = Field(default=None, max_length=30)
    handover_after_fallbacks: Optional[int] = Field(default=None, ge=1, le=10)
    handover_message: Optional[str] = Field(default=None, min_length=2, max_length=1000)
    handover_notification_email: Optional[EmailStr] = None
    business_address: Optional[str] = Field(default=None, max_length=1000)
    google_maps_url: Optional[str] = Field(default=None, max_length=512)
    website_url: Optional[str] = Field(default=None, max_length=255)
    social_links: Optional[dict[str, str]] = None


class ChatbotConfigOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    enabled: bool
    welcome_message: str
    away_message: str
    fallback_response: str
    ai_instructions: str
    supported_languages: list[str]
    operating_hours: dict[str, Any]
    handover_enabled: bool
    handover_keywords: list[str]
    handover_after_fallbacks: int
    handover_message: str
    handover_notification_email: Optional[str] = None
    business_address: Optional[str] = None
    google_maps_url: Optional[str] = None
    website_url: Optional[str] = None
    social_links: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime


# ── Module 2: Interactive Business Catalog ───────────────────────────────────


class BusinessCatalogItemCreateRequest(BaseModel):
    item_type: CatalogItemTypeLiteral = "PRODUCT"
    category: str = Field(default="General", min_length=1, max_length=80)
    name: str = Field(min_length=2, max_length=160)
    description: str = Field(default="", max_length=3000)
    price_amount: Optional[Decimal] = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    currency: str = Field(default="INR", min_length=3, max_length=8)
    image_urls: list[str] = Field(default_factory=list, max_length=10)
    brochure_url: Optional[str] = Field(default=None, max_length=512)
    brochure_filename: Optional[str] = Field(default=None, max_length=255)
    interactive_button_text: str = Field(default="Enquire Now", min_length=1, max_length=24)
    sort_order: int = Field(default=0, ge=0, le=10000)
    is_active: bool = True


class BusinessCatalogItemUpdateRequest(BaseModel):
    item_type: Optional[CatalogItemTypeLiteral] = None
    category: Optional[str] = Field(default=None, min_length=1, max_length=80)
    name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    description: Optional[str] = Field(default=None, max_length=3000)
    price_amount: Optional[Decimal] = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    currency: Optional[str] = Field(default=None, min_length=3, max_length=8)
    image_urls: Optional[list[str]] = Field(default=None, max_length=10)
    brochure_url: Optional[str] = Field(default=None, max_length=512)
    brochure_filename: Optional[str] = Field(default=None, max_length=255)
    interactive_button_text: Optional[str] = Field(default=None, min_length=1, max_length=24)
    sort_order: Optional[int] = Field(default=None, ge=0, le=10000)
    is_active: Optional[bool] = None


class BusinessCatalogItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    item_type: str
    category: str
    name: str
    description: str
    price_amount: Optional[Decimal] = None
    currency: str
    image_urls: list[str]
    brochure_url: Optional[str] = None
    brochure_filename: Optional[str] = None
    interactive_button_text: str
    sort_order: int
    is_active: bool
    created_at: datetime
    updated_at: datetime


class BusinessCatalogListResponse(BaseModel):
    items: list[BusinessCatalogItemOut]
    categories: list[str]
    total: int


class BusinessProfileOut(BaseModel):
    business_name: str
    business_address: Optional[str] = None
    google_maps_url: Optional[str] = None
    website_url: Optional[str] = None
    social_links: dict[str, Any] = Field(default_factory=dict)


class BusinessCatalogPreviewResponse(BaseModel):
    profile: BusinessProfileOut
    categories: list[str]
    items: list[BusinessCatalogItemOut]
    whatsapp_interactive_preview: dict[str, Any] = Field(default_factory=dict)


# ── Module 3: Smart Lead Qualification ───────────────────────────────────────


class QualificationQuestionSchema(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    order: int = Field(ge=1, le=30)
    field_key: str = Field(min_length=1, max_length=64)
    prompt: str = Field(min_length=3, max_length=500)
    input_type: QualificationInputTypeLiteral = "TEXT"
    options: list[str] = Field(default_factory=list, max_length=12)
    required: bool = True

    @model_validator(mode="after")
    def validate_choice_options(self) -> "QualificationQuestionSchema":
        if self.input_type in ("BUTTON", "LIST", "CHOICE") and len(self.options) == 0:
            raise ValueError(f"Options are required when input_type is {self.input_type}")
        return self


class LeadScoringRulesSchema(BaseModel):
    require_timeline_or_intent_for_hot: bool = True
    min_answered_for_hot: int = Field(default=3, ge=1, le=20)
    max_budget_only_score: int = Field(default=40, ge=10, le=70)
    completion_bonus: int = Field(default=20, ge=0, le=50)
    timeline_weights: dict[str, int] = Field(
        default_factory=lambda: {
            "immediate": 35,
            "this week": 35,
            "this month": 25,
            "1-3 months": 15,
            "exploring": 5,
            "later": 5,
        }
    )
    high_intent_keywords: list[str] = Field(
        default_factory=lambda: ["urgent", "demo", "visit", "quote", "ready", "buy", "immediate", "today", "tomorrow"]
    )
    intent_keyword_bonus: int = Field(default=20, ge=0, le=50)
    requirement_clarity_weight: int = Field(default=15, ge=0, le=40)
    contact_time_weight: int = Field(default=10, ge=0, le=30)
    budget_weight: int = Field(default=20, ge=0, le=40)


class LeadQualificationFlowCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    description: str = Field(default="", max_length=500)
    is_active: bool = True
    is_default: bool = False
    questions: list[QualificationQuestionSchema] = Field(min_length=1, max_length=15)
    scoring_rules: LeadScoringRulesSchema = Field(default_factory=LeadScoringRulesSchema)
    hot_threshold: int = Field(default=75, ge=40, le=100)
    warm_threshold: int = Field(default=45, ge=10, le=90)
    notify_sales_on_hot: bool = True
    notify_emails: list[EmailStr] = Field(default_factory=list, max_length=10)

    @model_validator(mode="after")
    def validate_thresholds(self) -> "LeadQualificationFlowCreateRequest":
        if self.warm_threshold >= self.hot_threshold:
            raise ValueError("warm_threshold must be strictly less than hot_threshold")
        return self


class LeadQualificationFlowUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    description: Optional[str] = Field(default=None, max_length=500)
    is_active: Optional[bool] = None
    is_default: Optional[bool] = None
    questions: Optional[list[QualificationQuestionSchema]] = Field(default=None, min_length=1, max_length=15)
    scoring_rules: Optional[LeadScoringRulesSchema] = None
    hot_threshold: Optional[int] = Field(default=None, ge=40, le=100)
    warm_threshold: Optional[int] = Field(default=None, ge=10, le=90)
    notify_sales_on_hot: Optional[bool] = None
    notify_emails: Optional[list[EmailStr]] = Field(default=None, max_length=10)


class LeadQualificationFlowOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    name: str
    description: str
    is_active: bool
    is_default: bool
    questions: list[dict[str, Any]]
    scoring_rules: dict[str, Any]
    hot_threshold: int
    warm_threshold: int
    notify_sales_on_hot: bool
    notify_emails: list[str]
    created_at: datetime
    updated_at: datetime


class LeadQualificationAnswerCreateRequest(BaseModel):
    flow_id: str = Field(min_length=4, max_length=64)
    contact_id: str = Field(min_length=4, max_length=64)
    conversation_id: Optional[str] = Field(default=None, max_length=64)
    question_key: str = Field(min_length=1, max_length=80)
    question_text: str = Field(min_length=1, max_length=400)
    input_type: QualificationInputTypeLiteral = "TEXT"
    answer_text: str = Field(min_length=1, max_length=2000)
    answer_metadata: dict[str, Any] = Field(default_factory=dict)


class LeadQualificationAnswerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    flow_id: str
    contact_id: str
    conversation_id: Optional[str] = None
    question_key: str
    question_text: str
    input_type: str
    answer_text: str
    answer_metadata: dict[str, Any]
    answered_at: datetime


class LeadScoreOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    contact_id: str
    flow_id: Optional[str] = None
    conversation_id: Optional[str] = None
    score: int
    classification: str
    completion_status: str
    answered_count: int
    total_questions: int
    manual_status: str
    is_manual_override: bool
    score_breakdown: dict[str, Any]
    assigned_sales_user_id: Optional[str] = None
    sales_notified_at: Optional[datetime] = None
    last_evaluated_at: datetime
    updated_at: datetime


class LeadStatusUpdateRequest(BaseModel):
    classification: Optional[LeadClassificationLiteral] = None
    manual_status: Optional[LeadManualStatusLiteral] = None
    assigned_sales_user_id: Optional[str] = Field(default=None, max_length=64)


class LeadDetailOut(BaseModel):
    lead: LeadScoreOut
    contact_name: Optional[str] = None
    contact_phone: str
    contact_email: Optional[str] = None
    contact_tags: list[str] = Field(default_factory=list)
    answers: list[LeadQualificationAnswerOut] = Field(default_factory=list)


class LeadListResponse(BaseModel):
    items: list[LeadDetailOut]
    total: int
    counts: dict[str, int] = Field(default_factory=dict)


# ── Module 4: Appointment, Demo & Visit Booking ──────────────────────────────


class AppointmentAvailabilitySlotConfig(BaseModel):
    day_of_week: int = Field(ge=0, le=6)
    start_time: str = Field(default="09:00", pattern=r"^([01]\d|2[0-3]):([0-5]\d)$")
    end_time: str = Field(default="18:00", pattern=r"^([01]\d|2[0-3]):([0-5]\d)$")
    slot_duration_minutes: int = Field(default=30, ge=10, le=240)
    buffer_minutes: int = Field(default=0, ge=0, le=60)
    max_bookings_per_slot: int = Field(default=1, ge=1, le=20)
    allowed_types: list[AppointmentTypeLiteral] = Field(
        default_factory=lambda: ["DEMO", "CONSULTATION", "SITE_VISIT"]
    )
    is_active: bool = True

    @model_validator(mode="after")
    def validate_times(self) -> "AppointmentAvailabilitySlotConfig":
        if self.is_active and self.start_time >= self.end_time:
            raise ValueError("end_time must be after start_time")
        return self


class AppointmentAvailabilityBulkRequest(BaseModel):
    days: list[AppointmentAvailabilitySlotConfig] = Field(min_length=1, max_length=7)


class AppointmentAvailabilityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    day_of_week: int
    start_time: str
    end_time: str
    slot_duration_minutes: int
    buffer_minutes: int
    max_bookings_per_slot: int
    allowed_types: list[str]
    is_active: bool


class AvailableSlotOut(BaseModel):
    start_time: str
    end_time: str
    remaining_capacity: int
    is_available: bool


class AvailableSlotsResponse(BaseModel):
    scheduled_date: date
    timezone: str
    slots: list[AvailableSlotOut]


class AppointmentCreateRequest(BaseModel):
    contact_id: Optional[str] = Field(default=None, max_length=64)
    conversation_id: Optional[str] = Field(default=None, max_length=64)
    assigned_staff_id: Optional[str] = Field(default=None, max_length=64)
    customer_name: str = Field(min_length=1, max_length=120)
    customer_phone: str = Field(min_length=6, max_length=24)
    appointment_type: AppointmentTypeLiteral = "DEMO"
    purpose: str = Field(default="", max_length=500)
    scheduled_date: date
    start_time: str = Field(pattern=r"^([01]\d|2[0-3]):([0-5]\d)$")
    end_time: Optional[str] = Field(default=None, pattern=r"^([01]\d|2[0-3]):([0-5]\d)$")
    timezone: str = Field(default="Asia/Kolkata", max_length=64)
    booking_source: Literal["WHATSAPP", "DASHBOARD"] = "DASHBOARD"
    notes: str = Field(default="", max_length=2000)

    @field_validator("scheduled_date")
    @classmethod
    def validate_reasonable_date(cls, val: date) -> date:
        return val


class AppointmentRescheduleRequest(BaseModel):
    scheduled_date: date
    start_time: str = Field(pattern=r"^([01]\d|2[0-3]):([0-5]\d)$")
    end_time: Optional[str] = Field(default=None, pattern=r"^([01]\d|2[0-3]):([0-5]\d)$")
    reason: Optional[str] = Field(default=None, max_length=300)


class AppointmentCancelRequest(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=300)


class AppointmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    contact_id: Optional[str] = None
    conversation_id: Optional[str] = None
    assigned_staff_id: Optional[str] = None
    assigned_staff_name: Optional[str] = None
    customer_name: str
    customer_phone: str
    appointment_type: str
    purpose: str
    scheduled_date: date
    start_time: str
    end_time: str
    timezone: str
    status: str
    booking_source: str
    confirmation_sent_at: Optional[datetime] = None
    reminder_sent_at: Optional[datetime] = None
    staff_notified_at: Optional[datetime] = None
    notes: str
    created_at: datetime
    updated_at: datetime


class AppointmentListResponse(BaseModel):
    items: list[AppointmentOut]
    total: int


# ── Module 5: Automatic Contact Saving & Follow-up Automation ────────────────


class FollowUpStepSchema(BaseModel):
    step_order: int = Field(ge=1, le=20)
    delay_hours: int = Field(ge=0, le=720)
    message_body: str = Field(min_length=2, max_length=2000)
    template_id: Optional[str] = Field(default=None, max_length=64)
    template_name: Optional[str] = Field(default=None, max_length=120)
    use_template_outside_24h: bool = True


class FollowUpSequenceCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    description: str = Field(default="", max_length=500)
    trigger_event: FollowUpTriggerLiteral = "INCOMPLETE_ENQUIRY"
    target_segment: str = Field(default="ALL", min_length=1, max_length=48)
    steps: list[FollowUpStepSchema] = Field(min_length=1, max_length=10)
    respect_24h_window: bool = True
    require_opt_in_outside_window: bool = True
    is_active: bool = True


class FollowUpSequenceUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    description: Optional[str] = Field(default=None, max_length=500)
    trigger_event: Optional[FollowUpTriggerLiteral] = None
    target_segment: Optional[str] = Field(default=None, min_length=1, max_length=48)
    steps: Optional[list[FollowUpStepSchema]] = Field(default=None, min_length=1, max_length=10)
    respect_24h_window: Optional[bool] = None
    require_opt_in_outside_window: Optional[bool] = None
    is_active: Optional[bool] = None


class FollowUpSequenceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    name: str
    description: str
    trigger_event: str
    target_segment: str
    steps: list[dict[str, Any]]
    respect_24h_window: bool
    require_opt_in_outside_window: bool
    is_active: bool
    created_at: datetime
    updated_at: datetime


class FollowUpTaskCreateRequest(BaseModel):
    contact_id: str = Field(min_length=4, max_length=64)
    sequence_id: Optional[str] = Field(default=None, max_length=64)
    assigned_user_id: Optional[str] = Field(default=None, max_length=64)
    template_id: Optional[str] = Field(default=None, max_length=64)
    title: str = Field(min_length=2, max_length=200)
    due_at: datetime
    message_body: str = Field(default="", max_length=2000)
    delivery_mode: Literal["AUTO", "FREE_TEXT", "APPROVED_TEMPLATE", "MANUAL_REMINDER"] = "AUTO"


class FollowUpTaskUpdateRequest(BaseModel):
    status: Optional[FollowUpTaskStatusLiteral] = None
    assigned_user_id: Optional[str] = Field(default=None, max_length=64)
    due_at: Optional[datetime] = None
    message_body: Optional[str] = Field(default=None, max_length=2000)


class FollowUpTaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    sequence_id: Optional[str] = None
    contact_id: str
    contact_name: Optional[str] = None
    contact_phone: Optional[str] = None
    assigned_user_id: Optional[str] = None
    template_id: Optional[str] = None
    title: str
    step_order: int
    status: str
    due_at: datetime
    completed_at: Optional[datetime] = None
    message_body: str
    delivery_mode: str
    error_reason: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class FollowUpTaskListResponse(BaseModel):
    items: list[FollowUpTaskOut]
    total: int
    counts: dict[str, int] = Field(default_factory=dict)


class ReengagementLaunchRequest(BaseModel):
    segment: Literal["ALL_OPTED_IN", "COLD_LEADS", "WARM_LEADS", "INCOMPLETE_ENQUIRIES", "TAG"] = "ALL_OPTED_IN"
    tag: Optional[str] = Field(default=None, max_length=64)
    template_id: str = Field(min_length=4, max_length=64)
    sequence_id: Optional[str] = Field(default=None, max_length=64)
    message_preview: Optional[str] = Field(default=None, max_length=2000)


class ReengagementLaunchResponse(BaseModel):
    queued_count: int
    skipped_suppressed_count: int
    skipped_no_consent_count: int
    tasks: list[FollowUpTaskOut] = Field(default_factory=list)
