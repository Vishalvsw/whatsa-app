from datetime import date, datetime
from decimal import Decimal
from typing import Optional

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.base import JSONType, TimestampMixin, generate_id, utc_now


def default_operating_hours() -> dict:
    return {
        "timezone": "Asia/Kolkata",
        "always_open": False,
        "schedule": {
            "mon": {"enabled": True, "start": "09:00", "end": "19:00"},
            "tue": {"enabled": True, "start": "09:00", "end": "19:00"},
            "wed": {"enabled": True, "start": "09:00", "end": "19:00"},
            "thu": {"enabled": True, "start": "09:00", "end": "19:00"},
            "fri": {"enabled": True, "start": "09:00", "end": "19:00"},
            "sat": {"enabled": True, "start": "10:00", "end": "17:00"},
            "sun": {"enabled": False, "start": "10:00", "end": "14:00"},
        },
    }


def default_supported_languages() -> list[str]:
    return ["en", "hi", "hinglish"]


def default_handover_keywords() -> list[str]:
    return ["agent", "human", "manager", "talk to someone", "call me", "representative", "support"]


def default_allowed_appointment_types() -> list[str]:
    return ["DEMO", "CONSULTATION", "SITE_VISIT"]


class ChatbotConfig(Base, TimestampMixin):
    __tablename__ = "chatbot_configs"
    __table_args__ = (UniqueConstraint("workspace_id", name="uq_chatbot_config_workspace"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("bot"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    welcome_message: Mapped[str] = mapped_column(
        Text,
        default="Namaste! Welcome to our WhatsApp Desk. Ask us about products, pricing, demos, or type AGENT anytime.",
        nullable=False,
    )
    away_message: Mapped[str] = mapped_column(
        Text,
        default="Thanks for messaging us outside business hours. Our AI assistant can still answer FAQs or schedule a callback during working hours.",
        nullable=False,
    )
    fallback_response: Mapped[str] = mapped_column(
        Text,
        default="I want to make sure you get an accurate answer. Could you share a bit more detail, or type AGENT to speak with our team?",
        nullable=False,
    )
    ai_instructions: Mapped[str] = mapped_column(
        Text,
        default="Answer politely and concisely using only verified business knowledge base facts and catalog items. Reply in the customer's language (English, Hindi, or Hinglish).",
        nullable=False,
    )
    supported_languages: Mapped[list] = mapped_column(
        JSONType, default=default_supported_languages, nullable=False
    )
    operating_hours: Mapped[dict] = mapped_column(
        JSONType, default=default_operating_hours, nullable=False
    )
    handover_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    handover_keywords: Mapped[list] = mapped_column(
        JSONType, default=default_handover_keywords, nullable=False
    )
    handover_after_fallbacks: Mapped[int] = mapped_column(Integer, default=2, nullable=False)
    handover_message: Mapped[str] = mapped_column(
        Text,
        default="I am connecting you with a human team member now. Someone will reply shortly.",
        nullable=False,
    )
    handover_notification_email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    # Business profile & location fields surfaced in interactive business catalog
    business_address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    google_maps_url: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    website_url: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    social_links: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)


class BusinessCatalogItem(Base, TimestampMixin):
    __tablename__ = "business_catalog_items"
    __table_args__ = (
        Index("ix_business_catalog_ws_category", "workspace_id", "category"),
        Index("ix_business_catalog_ws_active", "workspace_id", "is_active"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("cat"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    item_type: Mapped[str] = mapped_column(String(24), default="PRODUCT", nullable=False)
    category: Mapped[str] = mapped_column(String(80), default="General", nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    price_amount: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2), nullable=True)
    currency: Mapped[str] = mapped_column(String(8), default="INR", nullable=False)
    image_urls: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    brochure_url: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    brochure_filename: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    interactive_button_text: Mapped[str] = mapped_column(
        String(24), default="Enquire Now", nullable=False
    )
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class LeadQualificationFlow(Base, TimestampMixin):
    __tablename__ = "lead_qualification_flows"
    __table_args__ = (Index("ix_lead_flows_ws_active", "workspace_id", "is_active"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("lqf"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    questions: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    scoring_rules: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    hot_threshold: Mapped[int] = mapped_column(Integer, default=75, nullable=False)
    warm_threshold: Mapped[int] = mapped_column(Integer, default=45, nullable=False)
    notify_sales_on_hot: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    notify_emails: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)


class LeadQualificationAnswer(Base):
    __tablename__ = "lead_qualification_answers"
    __table_args__ = (
        Index("ix_lead_answers_ws_contact", "workspace_id", "contact_id"),
        Index("ix_lead_answers_flow_contact", "flow_id", "contact_id"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("lqa"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    flow_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("lead_qualification_flows.id", ondelete="CASCADE"), nullable=False, index=True
    )
    contact_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("contacts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    conversation_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("conversations.id", ondelete="SET NULL"), nullable=True, index=True
    )
    question_key: Mapped[str] = mapped_column(String(80), nullable=False)
    question_text: Mapped[str] = mapped_column(String(400), nullable=False)
    input_type: Mapped[str] = mapped_column(String(24), default="TEXT", nullable=False)
    answer_text: Mapped[str] = mapped_column(Text, nullable=False)
    answer_metadata: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    answered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class LeadScore(Base, TimestampMixin):
    __tablename__ = "lead_scores"
    __table_args__ = (
        UniqueConstraint("workspace_id", "contact_id", name="uq_lead_score_ws_contact"),
        Index("ix_lead_scores_ws_class", "workspace_id", "classification", "manual_status"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("lsc"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    contact_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("contacts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    flow_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("lead_qualification_flows.id", ondelete="SET NULL"), nullable=True
    )
    conversation_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("conversations.id", ondelete="SET NULL"), nullable=True
    )
    score: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    classification: Mapped[str] = mapped_column(String(16), default="COLD", nullable=False)
    completion_status: Mapped[str] = mapped_column(String(24), default="INCOMPLETE", nullable=False)
    answered_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_questions: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    manual_status: Mapped[str] = mapped_column(String(32), default="NEW", nullable=False)
    is_manual_override: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    score_breakdown: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    assigned_sales_user_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    sales_notified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    last_evaluated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class AppointmentAvailability(Base, TimestampMixin):
    __tablename__ = "appointment_availability"
    __table_args__ = (
        UniqueConstraint("workspace_id", "day_of_week", name="uq_availability_ws_day"),
        Index("ix_availability_ws_active", "workspace_id", "is_active"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("ava"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    day_of_week: Mapped[int] = mapped_column(Integer, nullable=False)
    start_time: Mapped[str] = mapped_column(String(8), default="09:00", nullable=False)
    end_time: Mapped[str] = mapped_column(String(8), default="18:00", nullable=False)
    slot_duration_minutes: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    buffer_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    max_bookings_per_slot: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    allowed_types: Mapped[list] = mapped_column(
        JSONType, default=default_allowed_appointment_types, nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class Appointment(Base, TimestampMixin):
    __tablename__ = "appointments"
    __table_args__ = (
        Index("ix_appointments_ws_date_status", "workspace_id", "scheduled_date", "status"),
        Index("ix_appointments_ws_phone", "workspace_id", "customer_phone"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("apt"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    contact_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("contacts.id", ondelete="SET NULL"), nullable=True, index=True
    )
    conversation_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("conversations.id", ondelete="SET NULL"), nullable=True
    )
    assigned_staff_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    assigned_staff_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    customer_name: Mapped[str] = mapped_column(String(120), nullable=False)
    customer_phone: Mapped[str] = mapped_column(String(24), nullable=False)
    appointment_type: Mapped[str] = mapped_column(String(24), default="DEMO", nullable=False)
    purpose: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    scheduled_date: Mapped[date] = mapped_column(Date, nullable=False)
    start_time: Mapped[str] = mapped_column(String(8), nullable=False)
    end_time: Mapped[str] = mapped_column(String(8), nullable=False)
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Kolkata", nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="CONFIRMED", nullable=False)
    booking_source: Mapped[str] = mapped_column(String(24), default="WHATSAPP", nullable=False)
    confirmation_sent_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    reminder_sent_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    staff_notified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)


class FollowUpSequence(Base, TimestampMixin):
    __tablename__ = "follow_up_sequences"
    __table_args__ = (Index("ix_followup_sequences_ws_active", "workspace_id", "is_active"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("fus"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    trigger_event: Mapped[str] = mapped_column(String(40), default="INCOMPLETE_ENQUIRY", nullable=False)
    target_segment: Mapped[str] = mapped_column(String(48), default="ALL", nullable=False)
    steps: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    respect_24h_window: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    require_opt_in_outside_window: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class FollowUpTask(Base, TimestampMixin):
    __tablename__ = "follow_up_tasks"
    __table_args__ = (
        Index("ix_followup_tasks_ws_status_due", "workspace_id", "status", "due_at"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("fut"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    sequence_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("follow_up_sequences.id", ondelete="SET NULL"), nullable=True, index=True
    )
    contact_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("contacts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    assigned_user_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    template_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("whatsapp_templates.id", ondelete="SET NULL"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    step_order: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="PENDING", nullable=False)
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    message_body: Mapped[str] = mapped_column(Text, default="", nullable=False)
    delivery_mode: Mapped[str] = mapped_column(String(24), default="AUTO", nullable=False)
    error_reason: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
