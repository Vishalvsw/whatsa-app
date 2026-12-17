"""Add sales automation modules: chatbot config, catalog, lead qualification/scoring, appointments, and follow-ups

Revision ID: 0003_sales_automation_modules
Revises: 0002_phase3_channels_ai_billing
Create Date: 2026-12-17 03:05:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0003_sales_automation_modules"
down_revision: Union[str, None] = "0002_phase3_channels_ai_billing"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _json_type():
    return sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def upgrade() -> None:
    # ── Additive columns on existing CRM / Inbox tables ──────────────────────
    op.add_column(
        "contacts",
        sa.Column("tags", _json_type(), nullable=False, server_default=sa.text("'[]'")),
    )
    op.add_column(
        "contacts",
        sa.Column(
            "assigned_owner_id",
            sa.String(length=64),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "contacts",
        sa.Column("lead_status", sa.String(length=32), nullable=False, server_default="NEW"),
    )
    op.add_column(
        "contacts",
        sa.Column("last_inbound_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_contacts_assigned_owner_id", "contacts", ["assigned_owner_id"])

    op.add_column(
        "conversations",
        sa.Column("qualification_flow_id", sa.String(length=64), nullable=True),
    )
    op.add_column(
        "conversations",
        sa.Column("qualification_step", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "conversations",
        sa.Column("booking_state", _json_type(), nullable=True),
    )
    op.add_column(
        "conversations",
        sa.Column("fallback_count", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "conversations",
        sa.Column("first_response_seconds", sa.Integer(), nullable=True),
    )

    op.add_column(
        "messages",
        sa.Column("message_type", sa.String(length=24), nullable=False, server_default="TEXT"),
    )
    op.add_column(
        "messages",
        sa.Column("interactive_payload", _json_type(), nullable=True),
    )
    op.add_column(
        "messages",
        sa.Column("meta_message_id", sa.String(length=128), nullable=True),
    )
    op.create_index("ix_messages_meta_message_id", "messages", ["meta_message_id"])

    # ── Module 1 & 2 Profile: chatbot_configs ────────────────────────────────
    op.create_table(
        "chatbot_configs",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.String(length=64),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("welcome_message", sa.Text(), nullable=False),
        sa.Column("away_message", sa.Text(), nullable=False),
        sa.Column("fallback_response", sa.Text(), nullable=False),
        sa.Column("ai_instructions", sa.Text(), nullable=False),
        sa.Column("supported_languages", _json_type(), nullable=False),
        sa.Column("operating_hours", _json_type(), nullable=False),
        sa.Column("handover_enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("handover_keywords", _json_type(), nullable=False),
        sa.Column("handover_after_fallbacks", sa.Integer(), nullable=False, server_default="2"),
        sa.Column("handover_message", sa.Text(), nullable=False),
        sa.Column("handover_notification_email", sa.String(length=255), nullable=True),
        sa.Column("business_address", sa.Text(), nullable=True),
        sa.Column("google_maps_url", sa.String(length=512), nullable=True),
        sa.Column("website_url", sa.String(length=255), nullable=True),
        sa.Column("social_links", _json_type(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("workspace_id", name="uq_chatbot_config_workspace"),
    )
    op.create_index("ix_chatbot_configs_workspace_id", "chatbot_configs", ["workspace_id"])

    # ── Module 2: business_catalog_items ─────────────────────────────────────
    op.create_table(
        "business_catalog_items",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.String(length=64),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("item_type", sa.String(length=24), nullable=False, server_default="PRODUCT"),
        sa.Column("category", sa.String(length=80), nullable=False, server_default="General"),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("price_amount", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("currency", sa.String(length=8), nullable=False, server_default="INR"),
        sa.Column("image_urls", _json_type(), nullable=False),
        sa.Column("brochure_url", sa.String(length=512), nullable=True),
        sa.Column("brochure_filename", sa.String(length=255), nullable=True),
        sa.Column("interactive_button_text", sa.String(length=24), nullable=False, server_default="Enquire Now"),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_business_catalog_items_ws", "business_catalog_items", ["workspace_id"])
    op.create_index("ix_business_catalog_ws_category", "business_catalog_items", ["workspace_id", "category"])
    op.create_index("ix_business_catalog_ws_active", "business_catalog_items", ["workspace_id", "is_active"])

    # ── Module 3: lead_qualification_flows, answers, scores ──────────────────
    op.create_table(
        "lead_qualification_flows",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.String(length=64),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("description", sa.String(length=500), nullable=False, server_default=""),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("questions", _json_type(), nullable=False),
        sa.Column("scoring_rules", _json_type(), nullable=False),
        sa.Column("hot_threshold", sa.Integer(), nullable=False, server_default="75"),
        sa.Column("warm_threshold", sa.Integer(), nullable=False, server_default="45"),
        sa.Column("notify_sales_on_hot", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("notify_emails", _json_type(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_lead_qualification_flows_ws", "lead_qualification_flows", ["workspace_id"])
    op.create_index("ix_lead_flows_ws_active", "lead_qualification_flows", ["workspace_id", "is_active"])

    op.create_table(
        "lead_qualification_answers",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.String(length=64),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "flow_id",
            sa.String(length=64),
            sa.ForeignKey("lead_qualification_flows.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "contact_id",
            sa.String(length=64),
            sa.ForeignKey("contacts.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "conversation_id",
            sa.String(length=64),
            sa.ForeignKey("conversations.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("question_key", sa.String(length=80), nullable=False),
        sa.Column("question_text", sa.String(length=400), nullable=False),
        sa.Column("input_type", sa.String(length=24), nullable=False, server_default="TEXT"),
        sa.Column("answer_text", sa.Text(), nullable=False),
        sa.Column("answer_metadata", _json_type(), nullable=False),
        sa.Column("answered_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_lead_answers_ws_contact", "lead_qualification_answers", ["workspace_id", "contact_id"])
    op.create_index("ix_lead_answers_flow_contact", "lead_qualification_answers", ["flow_id", "contact_id"])

    op.create_table(
        "lead_scores",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.String(length=64),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "contact_id",
            sa.String(length=64),
            sa.ForeignKey("contacts.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "flow_id",
            sa.String(length=64),
            sa.ForeignKey("lead_qualification_flows.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "conversation_id",
            sa.String(length=64),
            sa.ForeignKey("conversations.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("score", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("classification", sa.String(length=16), nullable=False, server_default="COLD"),
        sa.Column("completion_status", sa.String(length=24), nullable=False, server_default="INCOMPLETE"),
        sa.Column("answered_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("total_questions", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("manual_status", sa.String(length=32), nullable=False, server_default="NEW"),
        sa.Column("is_manual_override", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("score_breakdown", _json_type(), nullable=False),
        sa.Column(
            "assigned_sales_user_id",
            sa.String(length=64),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("sales_notified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_evaluated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("workspace_id", "contact_id", name="uq_lead_score_ws_contact"),
    )
    op.create_index("ix_lead_scores_ws_class", "lead_scores", ["workspace_id", "classification", "manual_status"])

    # ── Module 4: appointment_availability & appointments ────────────────────
    op.create_table(
        "appointment_availability",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.String(length=64),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("day_of_week", sa.Integer(), nullable=False),
        sa.Column("start_time", sa.String(length=8), nullable=False, server_default="09:00"),
        sa.Column("end_time", sa.String(length=8), nullable=False, server_default="18:00"),
        sa.Column("slot_duration_minutes", sa.Integer(), nullable=False, server_default="30"),
        sa.Column("buffer_minutes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("max_bookings_per_slot", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("allowed_types", _json_type(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("workspace_id", "day_of_week", name="uq_availability_ws_day"),
    )
    op.create_index("ix_availability_ws_active", "appointment_availability", ["workspace_id", "is_active"])

    op.create_table(
        "appointments",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.String(length=64),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "contact_id",
            sa.String(length=64),
            sa.ForeignKey("contacts.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "conversation_id",
            sa.String(length=64),
            sa.ForeignKey("conversations.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "assigned_staff_id",
            sa.String(length=64),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("assigned_staff_name", sa.String(length=120), nullable=True),
        sa.Column("customer_name", sa.String(length=120), nullable=False),
        sa.Column("customer_phone", sa.String(length=24), nullable=False),
        sa.Column("appointment_type", sa.String(length=24), nullable=False, server_default="DEMO"),
        sa.Column("purpose", sa.String(length=500), nullable=False, server_default=""),
        sa.Column("scheduled_date", sa.Date(), nullable=False),
        sa.Column("start_time", sa.String(length=8), nullable=False),
        sa.Column("end_time", sa.String(length=8), nullable=False),
        sa.Column("timezone", sa.String(length=64), nullable=False, server_default="Asia/Kolkata"),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="CONFIRMED"),
        sa.Column("booking_source", sa.String(length=24), nullable=False, server_default="WHATSAPP"),
        sa.Column("confirmation_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reminder_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("staff_notified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_appointments_ws_date_status", "appointments", ["workspace_id", "scheduled_date", "status"])
    op.create_index("ix_appointments_ws_phone", "appointments", ["workspace_id", "customer_phone"])

    # ── Module 5: follow_up_sequences & follow_up_tasks ──────────────────────
    op.create_table(
        "follow_up_sequences",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.String(length=64),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("description", sa.String(length=500), nullable=False, server_default=""),
        sa.Column("trigger_event", sa.String(length=40), nullable=False, server_default="INCOMPLETE_ENQUIRY"),
        sa.Column("target_segment", sa.String(length=48), nullable=False, server_default="ALL"),
        sa.Column("steps", _json_type(), nullable=False),
        sa.Column("respect_24h_window", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("require_opt_in_outside_window", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_followup_sequences_ws_active", "follow_up_sequences", ["workspace_id", "is_active"])

    op.create_table(
        "follow_up_tasks",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.String(length=64),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "sequence_id",
            sa.String(length=64),
            sa.ForeignKey("follow_up_sequences.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "contact_id",
            sa.String(length=64),
            sa.ForeignKey("contacts.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "assigned_user_id",
            sa.String(length=64),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "template_id",
            sa.String(length=64),
            sa.ForeignKey("whatsapp_templates.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("step_order", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="PENDING"),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("message_body", sa.Text(), nullable=False, server_default=""),
        sa.Column("delivery_mode", sa.String(length=24), nullable=False, server_default="AUTO"),
        sa.Column("error_reason", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_followup_tasks_ws_status_due", "follow_up_tasks", ["workspace_id", "status", "due_at"])


def downgrade() -> None:
    op.drop_index("ix_followup_tasks_ws_status_due", table_name="follow_up_tasks")
    op.drop_table("follow_up_tasks")
    op.drop_index("ix_followup_sequences_ws_active", table_name="follow_up_sequences")
    op.drop_table("follow_up_sequences")
    op.drop_index("ix_appointments_ws_phone", table_name="appointments")
    op.drop_index("ix_appointments_ws_date_status", table_name="appointments")
    op.drop_table("appointments")
    op.drop_index("ix_availability_ws_active", table_name="appointment_availability")
    op.drop_table("appointment_availability")
    op.drop_index("ix_lead_scores_ws_class", table_name="lead_scores")
    op.drop_table("lead_scores")
    op.drop_index("ix_lead_answers_flow_contact", table_name="lead_qualification_answers")
    op.drop_index("ix_lead_answers_ws_contact", table_name="lead_qualification_answers")
    op.drop_table("lead_qualification_answers")
    op.drop_index("ix_lead_flows_ws_active", table_name="lead_qualification_flows")
    op.drop_index("ix_lead_qualification_flows_ws", table_name="lead_qualification_flows")
    op.drop_table("lead_qualification_flows")
    op.drop_index("ix_business_catalog_ws_active", table_name="business_catalog_items")
    op.drop_index("ix_business_catalog_ws_category", table_name="business_catalog_items")
    op.drop_index("ix_business_catalog_items_ws", table_name="business_catalog_items")
    op.drop_table("business_catalog_items")
    op.drop_index("ix_chatbot_configs_workspace_id", table_name="chatbot_configs")
    op.drop_table("chatbot_configs")

    op.drop_index("ix_messages_meta_message_id", table_name="messages")
    op.drop_column("messages", "meta_message_id")
    op.drop_column("messages", "interactive_payload")
    op.drop_column("messages", "message_type")

    op.drop_column("conversations", "first_response_seconds")
    op.drop_column("conversations", "fallback_count")
    op.drop_column("conversations", "booking_state")
    op.drop_column("conversations", "qualification_step")
    op.drop_column("conversations", "qualification_flow_id")

    op.drop_index("ix_contacts_assigned_owner_id", table_name="contacts")
    op.drop_column("contacts", "last_inbound_at")
    op.drop_column("contacts", "lead_status")
    op.drop_column("contacts", "assigned_owner_id")
    op.drop_column("contacts", "tags")
