from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.base import TimestampMixin, generate_id, utc_now


class WhatsAppAccount(Base, TimestampMixin):
    __tablename__ = "whatsapp_accounts"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("wa"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), unique=True, nullable=False, index=True
    )
    waba_id: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    phone_number_id: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    display_phone_number: Mapped[str] = mapped_column(String(32), default="", nullable=False)
    verified_name: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    mode: Mapped[str] = mapped_column(String(16), default="MOCK", nullable=False)
    connection_status: Mapped[str] = mapped_column(String(24), default="MOCK_ACTIVE", nullable=False)
    encrypted_access_token: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    last_tested_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    last_error: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)


class KnowledgeDocument(Base):
    __tablename__ = "knowledge_documents"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("kdoc"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    doc_type: Mapped[str] = mapped_column(String(32), default="FAQ", nullable=False)
    content_text: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class CreditTransaction(Base):
    __tablename__ = "credit_transactions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("crd"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    tx_type: Mapped[str] = mapped_column(String(32), nullable=False)  # TOP_UP, CAMPAIGN_DEBIT, REFUND
    amount: Mapped[int] = mapped_column(Integer, nullable=False)
    balance_after: Mapped[int] = mapped_column(Integer, nullable=False)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    actor_email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class BulkSendRun(Base, TimestampMixin):
    __tablename__ = "bulk_send_runs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: generate_id("run"))
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    campaign_name: Mapped[str] = mapped_column(String(160), nullable=False)
    template_id: Mapped[str] = mapped_column(String(64), nullable=False)
    target_category: Mapped[str] = mapped_column(String(48), default="GENERAL", nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="COMPLETED", nullable=False)
    total_recipients: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    processed_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    failed_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
