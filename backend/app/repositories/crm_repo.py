from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.crm import (
    AutomationRule,
    Campaign,
    ConsentRecord,
    Contact,
    Conversation,
    Message,
    SuppressionEntry,
    WhatsAppTemplate,
)


class CrmRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def list_contacts(self, workspace_id: str) -> list[Contact]:
        stmt = (
            select(Contact)
            .where(Contact.workspace_id == workspace_id, Contact.deleted_at.is_(None))
            .order_by(Contact.created_at.desc())
        )
        return list(self.db.scalars(stmt).all())

    def get_contact(self, workspace_id: str, contact_id: str) -> Optional[Contact]:
        stmt = select(Contact).where(
            Contact.id == contact_id,
            Contact.workspace_id == workspace_id,
            Contact.deleted_at.is_(None),
        )
        return self.db.scalar(stmt)

    def get_contact_by_phone(self, workspace_id: str, phone_e164: str) -> Optional[Contact]:
        stmt = select(Contact).where(
            Contact.workspace_id == workspace_id,
            Contact.phone_e164 == phone_e164,
            Contact.deleted_at.is_(None),
        )
        return self.db.scalar(stmt)

    def list_consent_records(self, workspace_id: str) -> list[ConsentRecord]:
        stmt = (
            select(ConsentRecord)
            .where(ConsentRecord.workspace_id == workspace_id)
            .order_by(ConsentRecord.created_at.desc())
        )
        return list(self.db.scalars(stmt).all())

    def list_suppressions(self, workspace_id: str) -> list[SuppressionEntry]:
        stmt = (
            select(SuppressionEntry)
            .where(SuppressionEntry.workspace_id == workspace_id)
            .order_by(SuppressionEntry.created_at.desc())
        )
        return list(self.db.scalars(stmt).all())

    def get_suppression_by_phone(
        self, workspace_id: str, phone_e164: str
    ) -> Optional[SuppressionEntry]:
        stmt = select(SuppressionEntry).where(
            SuppressionEntry.workspace_id == workspace_id,
            SuppressionEntry.phone_e164 == phone_e164,
        )
        return self.db.scalar(stmt)

    def get_suppression(
        self, workspace_id: str, suppression_id: str
    ) -> Optional[SuppressionEntry]:
        stmt = select(SuppressionEntry).where(
            SuppressionEntry.id == suppression_id,
            SuppressionEntry.workspace_id == workspace_id,
        )
        return self.db.scalar(stmt)

    def list_templates(self, workspace_id: str) -> list[WhatsAppTemplate]:
        stmt = (
            select(WhatsAppTemplate)
            .where(WhatsAppTemplate.workspace_id == workspace_id)
            .order_by(WhatsAppTemplate.created_at.desc())
        )
        return list(self.db.scalars(stmt).all())

    def get_template(self, workspace_id: str, template_id: str) -> Optional[WhatsAppTemplate]:
        stmt = select(WhatsAppTemplate).where(
            WhatsAppTemplate.id == template_id,
            WhatsAppTemplate.workspace_id == workspace_id,
        )
        return self.db.scalar(stmt)

    def list_campaigns(self, workspace_id: str) -> list[Campaign]:
        stmt = (
            select(Campaign)
            .where(Campaign.workspace_id == workspace_id)
            .order_by(Campaign.created_at.desc())
        )
        return list(self.db.scalars(stmt).all())

    def get_campaign(self, workspace_id: str, campaign_id: str) -> Optional[Campaign]:
        stmt = select(Campaign).where(
            Campaign.id == campaign_id,
            Campaign.workspace_id == workspace_id,
        )
        return self.db.scalar(stmt)

    def list_automations(self, workspace_id: str) -> list[AutomationRule]:
        stmt = (
            select(AutomationRule)
            .where(AutomationRule.workspace_id == workspace_id)
            .order_by(AutomationRule.created_at.desc())
        )
        return list(self.db.scalars(stmt).all())

    def get_automation(self, workspace_id: str, rule_id: str) -> Optional[AutomationRule]:
        stmt = select(AutomationRule).where(
            AutomationRule.id == rule_id,
            AutomationRule.workspace_id == workspace_id,
        )
        return self.db.scalar(stmt)

    def list_conversations(self, workspace_id: str) -> list[Conversation]:
        stmt = (
            select(Conversation)
            .where(Conversation.workspace_id == workspace_id)
            .order_by(Conversation.last_message_at.desc())
        )
        return list(self.db.scalars(stmt).all())

    def get_conversation(
        self, workspace_id: str, conversation_id: str
    ) -> Optional[Conversation]:
        stmt = select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.workspace_id == workspace_id,
        )
        return self.db.scalar(stmt)

    def list_messages_for_workspace(self, workspace_id: str) -> list[Message]:
        stmt = (
            select(Message)
            .where(Message.workspace_id == workspace_id)
            .order_by(Message.created_at.asc())
        )
        return list(self.db.scalars(stmt).all())

    def list_messages_for_conversation(
        self, workspace_id: str, conversation_id: str
    ) -> list[Message]:
        stmt = (
            select(Message)
            .where(
                Message.workspace_id == workspace_id,
                Message.conversation_id == conversation_id,
            )
            .order_by(Message.created_at.asc())
        )
        return list(self.db.scalars(stmt).all())
