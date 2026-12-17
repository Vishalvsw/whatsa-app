from datetime import datetime
from typing import Optional

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.base import JSONType, TimestampMixin, generate_id, utc_now


class Contact(Base, TimestampMixin):
    __tablename__ = "contacts"
    __table_args__ = (
        Index("ix_contacts_ws_phone", "workspace_id", "phone_e164"),
        Index("ix_contacts_ws_category", "workspace_id", "target_category"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("cnt"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    full_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    phone_raw: Mapped[str] = mapped_column(String(40), nullable=False)
    country_code: Mapped[Optional[str]] = mapped_column(String(8), nullable=True)
    phone_e164: Mapped[Optional[str]] = mapped_column(String(24), nullable=True)
    email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    city: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    target_category: Mapped[str] = mapped_column(String(48), default="GENERAL", nullable=False)
    source: Mapped[str] = mapped_column(String(64), default="MANUAL", nullable=False)
    format_status: Mapped[str] = mapped_column(String(24), default="VALID", nullable=False)
    consent_status: Mapped[str] = mapped_column(String(24), default="MISSING", nullable=False)
    is_suppressed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    tags: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    assigned_owner_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    lead_status: Mapped[str] = mapped_column(String(32), default="NEW", nullable=False)
    last_inbound_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class ConsentRecord(Base):
    __tablename__ = "consent_records"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("con"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    contact_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("contacts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    consent_source: Mapped[str] = mapped_column(String(80), nullable=False)
    consent_purpose: Mapped[str] = mapped_column(String(160), nullable=False)
    evidence_ref: Mapped[str] = mapped_column(String(255), nullable=False)
    message_category: Mapped[str] = mapped_column(String(32), default="MARKETING", nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="VERIFIED", nullable=False)
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    withdrawn_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class SuppressionEntry(Base):
    __tablename__ = "suppression_entries"
    __table_args__ = (
        UniqueConstraint("workspace_id", "phone_e164", name="uq_suppression_ws_phone"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("sup"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    phone_e164: Mapped[str] = mapped_column(String(24), nullable=False)
    reason: Mapped[str] = mapped_column(String(255), nullable=False)
    source: Mapped[str] = mapped_column(String(32), default="INBOUND_OPT_OUT", nullable=False)
    keyword_matched: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class WhatsAppTemplate(Base, TimestampMixin):
    __tablename__ = "whatsapp_templates"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("tpl"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    category: Mapped[str] = mapped_column(String(32), default="MARKETING", nullable=False)
    target_category: Mapped[str] = mapped_column(String(48), default="GENERAL", nullable=False)
    language: Mapped[str] = mapped_column(String(16), default="en", nullable=False)
    header_text: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    body_text: Mapped[str] = mapped_column(Text, nullable=False)
    footer_text: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    cta_text: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    cta_url: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    approval_status: Mapped[str] = mapped_column(String(24), default="DRAFT", nullable=False)
    meta_template_id: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)


class Campaign(Base, TimestampMixin):
    __tablename__ = "campaigns"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("cmp"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    template_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("whatsapp_templates.id", ondelete="SET NULL"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    objective: Mapped[str] = mapped_column(Text, default="", nullable=False)
    target_category: Mapped[str] = mapped_column(String(48), default="GENERAL", nullable=False)
    language: Mapped[str] = mapped_column(String(16), default="en", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="DRAFT", nullable=False)
    total_audience: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    eligible_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    excluded_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    accepted_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    delivered_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    read_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    failed_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)


class AutomationRule(Base, TimestampMixin):
    __tablename__ = "automation_rules"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("aut"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(String(300), default="", nullable=False)
    trigger_type: Mapped[str] = mapped_column(String(32), nullable=False)
    keywords: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    target_category: Mapped[str] = mapped_column(String(48), default="GENERAL", nullable=False)
    action_type: Mapped[str] = mapped_column(String(32), nullable=False)
    template_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    execution_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_triggered_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class Conversation(Base, TimestampMixin):
    __tablename__ = "conversations"
    __table_args__ = (Index("ix_conversations_ws_status", "workspace_id", "status"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("cnv"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    contact_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("contacts.id", ondelete="SET NULL"), nullable=True
    )
    contact_name: Mapped[str] = mapped_column(String(120), nullable=False)
    contact_phone: Mapped[str] = mapped_column(String(24), nullable=False)
    category: Mapped[str] = mapped_column(String(48), default="GENERAL", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="AI_ACTIVE", nullable=False)
    assigned_agent: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    unread_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    qualification_flow_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    qualification_step: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    booking_state: Mapped[Optional[dict]] = mapped_column(JSONType, nullable=True)
    fallback_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    first_response_seconds: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    last_message_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
    window_expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class Message(Base):
    __tablename__ = "messages"
    __table_args__ = (Index("ix_messages_conv_created", "conversation_id", "created_at"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("msg"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    conversation_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    direction: Mapped[str] = mapped_column(String(16), nullable=False)
    sender_type: Mapped[str] = mapped_column(String(32), nullable=False)
    sender_name: Mapped[str] = mapped_column(String(120), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    message_type: Mapped[str] = mapped_column(String(24), default="TEXT", nullable=False)
    interactive_payload: Mapped[Optional[dict]] = mapped_column(JSONType, nullable=True)
    meta_message_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True, index=True)
    delivery_status: Mapped[str] = mapped_column(String(24), default="DELIVERED", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
