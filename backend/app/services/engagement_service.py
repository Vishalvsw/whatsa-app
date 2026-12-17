from collections import defaultdict
from datetime import timedelta
from typing import Any, Optional

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.models.base import utc_now
from app.models.crm import AutomationRule, Conversation, Message
from app.models.user import User
from app.repositories.crm_repo import CrmRepository
from app.repositories.sales_automation_repo import SalesAutomationRepository
from app.repositories.workspace_repo import WorkspaceRepository
from app.schemas.engagement import (
    AutomationAnalyticsOut,
    AutomationListResponse,
    AutomationRuleCreateRequest,
    AutomationRuleOut,
    AutomationRuleUpdateRequest,
    CategoryAnalyticsOut,
    ConversationCreateRequest,
    ConversationOut,
    FunnelAnalyticsOut,
    InboxAnalyticsOut,
    InboxListResponse,
    MessageOut,
    SalesPipelineAnalyticsOut,
    WorkspaceAnalyticsResponse,
)


class EngagementService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = CrmRepository(db)
        self.sales_repo = SalesAutomationRepository(db)
        self.ws_repo = WorkspaceRepository(db)

    def _serialize_conversation(
        self, conv: Conversation, messages: list[Message]
    ) -> ConversationOut:
        return ConversationOut(
            id=conv.id,
            workspace_id=conv.workspace_id,
            contact_id=conv.contact_id,
            contact_name=conv.contact_name,
            contact_phone=conv.contact_phone,
            category=conv.category,
            status=conv.status,
            assigned_agent=conv.assigned_agent,
            unread_count=conv.unread_count,
            qualification_flow_id=conv.qualification_flow_id,
            qualification_step=conv.qualification_step,
            fallback_count=conv.fallback_count,
            first_response_seconds=conv.first_response_seconds,
            last_message_at=conv.last_message_at,
            window_expires_at=conv.window_expires_at,
            messages=[MessageOut.model_validate(m) for m in messages],
        )

    def list_conversations(self, workspace_id: str) -> InboxListResponse:
        convs = self.repo.list_conversations(workspace_id)
        all_msgs = self.repo.list_messages_for_workspace(workspace_id)
        by_conv: dict[str, list[Message]] = defaultdict(list)
        for msg in all_msgs:
            by_conv[msg.conversation_id].append(msg)

        return InboxListResponse(
            conversations=[
                self._serialize_conversation(c, by_conv[c.id]) for c in convs
            ]
        )

    def create_conversation(
        self, workspace_id: str, payload: ConversationCreateRequest
    ) -> ConversationOut:
        now = utc_now()
        conv = Conversation(
            workspace_id=workspace_id,
            contact_id=payload.contact_id,
            contact_name=payload.contact_name.strip(),
            contact_phone=payload.contact_phone.strip(),
            category=payload.category,
            status="AI_ACTIVE",
            unread_count=1,
            last_message_at=now,
            window_expires_at=now + timedelta(hours=24),
        )
        self.db.add(conv)
        self.db.flush()

        msg = Message(
            workspace_id=workspace_id,
            conversation_id=conv.id,
            direction="INBOUND",
            sender_type="CUSTOMER",
            sender_name=conv.contact_name,
            body=payload.initial_message.strip(),
            delivery_status="DELIVERED",
            created_at=now,
        )
        self.db.add(msg)
        self.db.commit()
        self.db.refresh(conv)
        self.db.refresh(msg)
        return self._serialize_conversation(conv, [msg])

    def send_agent_message(
        self,
        workspace_id: str,
        conversation_id: str,
        *,
        body: str,
        actor: User,
        message_type: str = "TEXT",
        interactive_payload: Optional[dict[str, Any]] = None,
    ) -> ConversationOut:
        conv = self.repo.get_conversation(workspace_id, conversation_id)
        if not conv:
            raise AppException(status.HTTP_404_NOT_FOUND, "Conversation not found", code="NOT_FOUND")

        if self.repo.get_suppression_by_phone(workspace_id, conv.contact_phone):
            raise AppException(
                status.HTTP_409_CONFLICT,
                "Contact has opted out and cannot receive outbound messages.",
                code="CONTACT_SUPPRESSED",
            )

        now = utc_now()
        msg = Message(
            workspace_id=workspace_id,
            conversation_id=conv.id,
            direction="OUTBOUND",
            sender_type="AGENT",
            sender_name=actor.full_name,
            body=body.strip(),
            message_type=message_type,
            interactive_payload=interactive_payload,
            delivery_status="SENT",
            created_at=now,
        )
        conv.status = "HUMAN_ACTIVE"
        conv.assigned_agent = conv.assigned_agent or actor.full_name
        conv.unread_count = 0
        conv.last_message_at = now
        conv.updated_at = now
        self.db.add(msg)
        self.db.commit()
        self.db.refresh(conv)
        msgs = self.repo.list_messages_for_conversation(workspace_id, conv.id)
        return self._serialize_conversation(conv, msgs)

    def takeover_conversation(
        self, workspace_id: str, conversation_id: str, actor: User
    ) -> ConversationOut:
        conv = self.repo.get_conversation(workspace_id, conversation_id)
        if not conv:
            raise AppException(status.HTTP_404_NOT_FOUND, "Conversation not found", code="NOT_FOUND")
        conv.status = "HUMAN_ACTIVE"
        conv.assigned_agent = actor.full_name
        conv.unread_count = 0
        conv.updated_at = utc_now()
        self.db.commit()
        self.db.refresh(conv)
        msgs = self.repo.list_messages_for_conversation(workspace_id, conv.id)
        return self._serialize_conversation(conv, msgs)

    def handback_to_ai(self, workspace_id: str, conversation_id: str) -> ConversationOut:
        conv = self.repo.get_conversation(workspace_id, conversation_id)
        if not conv:
            raise AppException(status.HTTP_404_NOT_FOUND, "Conversation not found", code="NOT_FOUND")
        conv.status = "AI_ACTIVE"
        conv.assigned_agent = None
        conv.updated_at = utc_now()
        self.db.commit()
        self.db.refresh(conv)
        msgs = self.repo.list_messages_for_conversation(workspace_id, conv.id)
        return self._serialize_conversation(conv, msgs)

    def update_conversation_status(
        self, workspace_id: str, conversation_id: str, next_status: str
    ) -> ConversationOut:
        conv = self.repo.get_conversation(workspace_id, conversation_id)
        if not conv:
            raise AppException(status.HTTP_404_NOT_FOUND, "Conversation not found", code="NOT_FOUND")
        conv.status = next_status
        conv.updated_at = utc_now()
        self.db.commit()
        self.db.refresh(conv)
        msgs = self.repo.list_messages_for_conversation(workspace_id, conv.id)
        return self._serialize_conversation(conv, msgs)

    def list_automations(self, workspace_id: str) -> AutomationListResponse:
        rules = self.repo.list_automations(workspace_id)
        return AutomationListResponse(
            items=[AutomationRuleOut.model_validate(r) for r in rules],
            active_count=sum(1 for r in rules if r.enabled),
            total_executions=sum(r.execution_count for r in rules),
        )

    def create_automation(
        self, workspace_id: str, payload: AutomationRuleCreateRequest
    ) -> AutomationRuleOut:
        rule = AutomationRule(
            workspace_id=workspace_id,
            name=payload.name.strip(),
            description=payload.description.strip(),
            trigger_type=payload.trigger_type,
            keywords=[k.strip().upper() for k in payload.keywords if k.strip()],
            target_category=payload.target_category,
            action_type=payload.action_type,
            template_name=payload.template_name,
            enabled=payload.enabled,
        )
        self.db.add(rule)
        self.db.commit()
        self.db.refresh(rule)
        return AutomationRuleOut.model_validate(rule)

    def update_automation(
        self, workspace_id: str, rule_id: str, payload: AutomationRuleUpdateRequest
    ) -> AutomationRuleOut:
        rule = self.repo.get_automation(workspace_id, rule_id)
        if not rule:
            raise AppException(
                status.HTTP_404_NOT_FOUND, "Automation rule not found", code="NOT_FOUND"
            )
        if payload.name is not None:
            rule.name = payload.name.strip()
        if payload.description is not None:
            rule.description = payload.description.strip()
        if payload.trigger_type is not None:
            rule.trigger_type = payload.trigger_type
        if payload.keywords is not None:
            rule.keywords = [k.strip().upper() for k in payload.keywords if k.strip()]
        if payload.target_category is not None:
            rule.target_category = payload.target_category
        if payload.action_type is not None:
            rule.action_type = payload.action_type
        if payload.template_name is not None:
            rule.template_name = payload.template_name
        if payload.enabled is not None:
            rule.enabled = payload.enabled
        rule.updated_at = utc_now()
        self.db.commit()
        self.db.refresh(rule)
        return AutomationRuleOut.model_validate(rule)

    def delete_automation(self, workspace_id: str, rule_id: str) -> None:
        rule = self.repo.get_automation(workspace_id, rule_id)
        if not rule:
            raise AppException(
                status.HTTP_404_NOT_FOUND, "Automation rule not found", code="NOT_FOUND"
            )
        self.db.delete(rule)
        self.db.commit()

    def get_workspace_analytics(self, workspace_id: str) -> WorkspaceAnalyticsResponse:
        ws = self.ws_repo.get_workspace_by_id(workspace_id)
        if not ws:
            raise AppException(status.HTTP_404_NOT_FOUND, "Workspace not found", code="NOT_FOUND")

        contacts = self.repo.list_contacts(workspace_id)
        campaigns = self.repo.list_campaigns(workspace_id)
        convs = self.repo.list_conversations(workspace_id)
        msgs = self.repo.list_messages_for_workspace(workspace_id)
        rules = self.repo.list_automations(workspace_id)

        total_contacts = len(contacts)
        valid_contacts = sum(1 for c in contacts if c.format_status == "VALID")
        verified_contacts = sum(
            1 for c in contacts if c.consent_status == "VERIFIED" and not c.is_suppressed
        )
        suppressed_contacts = sum(1 for c in contacts if c.is_suppressed)

        total_accepted = sum(c.accepted_count for c in campaigns)
        total_delivered = sum(c.delivered_count for c in campaigns)
        total_read = sum(c.read_count for c in campaigns)
        total_failed = sum(c.failed_count for c in campaigns)

        delivery_rate_pct = (
            round((total_delivered / total_accepted) * 100) if total_accepted > 0 else 0
        )
        read_rate_pct = (
            round((total_read / total_delivered) * 100) if total_delivered > 0 else 0
        )
        opt_out_rate_pct = (
            round((suppressed_contacts / total_contacts) * 100, 1) if total_contacts > 0 else 0.0
        )

        ai_replies = sum(1 for m in msgs if m.sender_type == "AI_RECEPTIONIST")
        human_replies = sum(
            1 for m in msgs if m.sender_type == "AGENT" and m.direction == "OUTBOUND"
        )
        total_outbound = ai_replies + human_replies
        ai_res_pct = round((ai_replies / total_outbound) * 100) if total_outbound > 0 else 0

        categories = sorted(
            {c.target_category for c in contacts} | {cmp.target_category for cmp in campaigns}
        )
        breakdown: list[CategoryAnalyticsOut] = []
        for cat in categories:
            cat_contacts = [c for c in contacts if c.target_category == cat]
            cat_campaigns = [cmp for cmp in campaigns if cmp.target_category == cat]
            sent = sum(cmp.accepted_count for cmp in cat_campaigns)
            delivered = sum(cmp.delivered_count for cmp in cat_campaigns)
            read = sum(cmp.read_count for cmp in cat_campaigns)
            breakdown.append(
                CategoryAnalyticsOut(
                    category=cat,
                    contacts_count=len(cat_contacts),
                    verified_count=sum(
                        1
                        for c in cat_contacts
                        if c.consent_status == "VERIFIED" and not c.is_suppressed
                    ),
                    campaigns_count=len(cat_campaigns),
                    sent=sent,
                    delivered=delivered,
                    read=read,
                    read_rate_pct=round((read / delivered) * 100) if delivered > 0 else 0,
                )
            )

        lead_scores = self.sales_repo.list_lead_scores(workspace_id)
        appointments = self.sales_repo.list_appointments(workspace_id)
        followup_tasks = self.sales_repo.list_followup_tasks(workspace_id)

        inbound_enquiries = sum(1 for m in msgs if m.direction == "INBOUND")
        human_handled = sum(
            1 for c in convs if c.status in {"HUMAN_ACTIVE", "NEEDS_HUMAN"} or bool(c.assigned_agent)
        )
        leads_captured = len(lead_scores)
        hot_leads = sum(1 for ls in lead_scores if ls.classification == "HOT")
        warm_leads = sum(1 for ls in lead_scores if ls.classification == "WARM")
        cold_leads = sum(1 for ls in lead_scores if ls.classification == "COLD")
        incomplete_enquiries = sum(
            1 for ls in lead_scores if ls.completion_status == "INCOMPLETE"
        )
        converted_leads = sum(1 for ls in lead_scores if ls.manual_status == "CONVERTED")
        appointments_booked = sum(
            1 for a in appointments if a.status in {"CONFIRMED", "RESCHEDULED", "COMPLETED"}
        )
        followups_pending = sum(1 for t in followup_tasks if t.status == "PENDING")
        followups_completed = sum(
            1 for t in followup_tasks if t.status in {"SENT", "COMPLETED"}
        )
        conversion_rate = (
            round((converted_leads / leads_captured) * 100, 1) if leads_captured > 0 else 0.0
        )
        resp_times = [
            c.first_response_seconds
            for c in convs
            if c.first_response_seconds is not None and c.first_response_seconds >= 0
        ]
        avg_resp_sec = round(sum(resp_times) / len(resp_times), 1) if resp_times else 0.0

        return WorkspaceAnalyticsResponse(
            workspace_id=workspace_id,
            business_name=ws.name,
            funnel=FunnelAnalyticsOut(
                total_contacts=total_contacts,
                valid_contacts=valid_contacts,
                verified_contacts=verified_contacts,
                suppressed_contacts=suppressed_contacts,
                total_accepted=total_accepted,
                total_delivered=total_delivered,
                total_read=total_read,
                total_failed=total_failed,
                delivery_rate_pct=delivery_rate_pct,
                read_rate_pct=read_rate_pct,
                opt_out_rate_pct=opt_out_rate_pct,
            ),
            inbox=InboxAnalyticsOut(
                total_conversations=len(convs),
                needs_human_count=sum(1 for c in convs if c.status == "NEEDS_HUMAN"),
                ai_active_count=sum(1 for c in convs if c.status == "AI_ACTIVE"),
                human_active_count=sum(1 for c in convs if c.status == "HUMAN_ACTIVE"),
                resolved_count=sum(1 for c in convs if c.status == "RESOLVED"),
                ai_reply_messages=ai_replies,
                human_reply_messages=human_replies,
                ai_resolution_rate_pct=ai_res_pct,
            ),
            automations=AutomationAnalyticsOut(
                total_rules=len(rules),
                enabled_rules=sum(1 for r in rules if r.enabled),
                total_executions=sum(r.execution_count for r in rules),
            ),
            sales_pipeline=SalesPipelineAnalyticsOut(
                total_incoming_enquiries=inbound_enquiries,
                ai_responses=ai_replies,
                human_handled_conversations=human_handled,
                leads_captured=leads_captured,
                hot_leads=hot_leads,
                warm_leads=warm_leads,
                cold_leads=cold_leads,
                incomplete_enquiries=incomplete_enquiries,
                appointments_booked=appointments_booked,
                followups_pending=followups_pending,
                followups_completed=followups_completed,
                lead_conversion_rate_pct=conversion_rate,
                avg_response_time_seconds=avg_resp_sec,
            ),
            category_breakdown=breakdown,
        )
