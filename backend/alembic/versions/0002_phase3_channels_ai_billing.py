"""Add Phase 3 WhatsApp accounts, knowledge documents, credits, and bulk send runs

Revision ID: 0002_phase3_channels_ai_billing
Revises: 0001_initial_schema
Create Date: 2026-12-16 00:31:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002_phase3_channels_ai_billing"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "whatsapp_accounts",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("workspace_id", sa.String(length=64), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("waba_id", sa.String(length=80), nullable=False, server_default=""),
        sa.Column("phone_number_id", sa.String(length=80), nullable=False, server_default=""),
        sa.Column("display_phone_number", sa.String(length=32), nullable=False, server_default=""),
        sa.Column("verified_name", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("mode", sa.String(length=16), nullable=False, server_default="MOCK"),
        sa.Column("connection_status", sa.String(length=24), nullable=False, server_default="MOCK_ACTIVE"),
        sa.Column("encrypted_access_token", sa.Text(), nullable=True),
        sa.Column("last_tested_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("workspace_id"),
    )
    op.create_index("ix_whatsapp_accounts_ws", "whatsapp_accounts", ["workspace_id"])

    op.create_table(
        "knowledge_documents",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("workspace_id", sa.String(length=64), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("doc_type", sa.String(length=32), nullable=False, server_default="FAQ"),
        sa.Column("content_text", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_knowledge_documents_ws", "knowledge_documents", ["workspace_id"])

    op.create_table(
        "credit_transactions",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("workspace_id", sa.String(length=64), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("tx_type", sa.String(length=32), nullable=False),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column("balance_after", sa.Integer(), nullable=False),
        sa.Column("description", sa.String(length=255), nullable=False),
        sa.Column("actor_email", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_credit_transactions_ws", "credit_transactions", ["workspace_id"])

    op.create_table(
        "bulk_send_runs",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("workspace_id", sa.String(length=64), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("campaign_name", sa.String(length=160), nullable=False),
        sa.Column("template_id", sa.String(length=64), nullable=False),
        sa.Column("target_category", sa.String(length=48), nullable=False, server_default="GENERAL"),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="COMPLETED"),
        sa.Column("total_recipients", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("processed_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("failed_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_bulk_send_runs_ws", "bulk_send_runs", ["workspace_id"])


def downgrade() -> None:
    op.drop_table("bulk_send_runs")
    op.drop_table("credit_transactions")
    op.drop_table("knowledge_documents")
    op.drop_table("whatsapp_accounts")
