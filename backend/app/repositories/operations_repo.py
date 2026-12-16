from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.operations import (
    BulkSendRun,
    CreditTransaction,
    KnowledgeDocument,
    WhatsAppAccount,
)


class OperationsRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_whatsapp_account(self, workspace_id: str) -> Optional[WhatsAppAccount]:
        stmt = select(WhatsAppAccount).where(WhatsAppAccount.workspace_id == workspace_id)
        return self.db.scalar(stmt)

    def get_whatsapp_account_by_phone_id(
        self, phone_number_id: str
    ) -> Optional[WhatsAppAccount]:
        stmt = select(WhatsAppAccount).where(
            WhatsAppAccount.phone_number_id == phone_number_id
        )
        return self.db.scalar(stmt)

    def list_knowledge_docs(self, workspace_id: str) -> list[KnowledgeDocument]:
        stmt = (
            select(KnowledgeDocument)
            .where(KnowledgeDocument.workspace_id == workspace_id)
            .order_by(KnowledgeDocument.created_at.desc())
        )
        return list(self.db.scalars(stmt).all())

    def get_knowledge_doc(
        self, workspace_id: str, doc_id: str
    ) -> Optional[KnowledgeDocument]:
        stmt = select(KnowledgeDocument).where(
            KnowledgeDocument.id == doc_id,
            KnowledgeDocument.workspace_id == workspace_id,
        )
        return self.db.scalar(stmt)

    def list_credit_transactions(
        self, workspace_id: str, limit: int = 50
    ) -> list[CreditTransaction]:
        stmt = (
            select(CreditTransaction)
            .where(CreditTransaction.workspace_id == workspace_id)
            .order_by(CreditTransaction.created_at.desc(), CreditTransaction.id.desc())
            .limit(limit)
        )
        return list(self.db.scalars(stmt).all())

    def get_latest_credit_transaction(
        self, workspace_id: str
    ) -> Optional[CreditTransaction]:
        stmt = (
            select(CreditTransaction)
            .where(CreditTransaction.workspace_id == workspace_id)
            .order_by(CreditTransaction.created_at.desc(), CreditTransaction.id.desc())
            .limit(1)
        )
        return self.db.scalar(stmt)

    def list_bulk_runs(self, workspace_id: str) -> list[BulkSendRun]:
        stmt = (
            select(BulkSendRun)
            .where(BulkSendRun.workspace_id == workspace_id)
            .order_by(BulkSendRun.created_at.desc())
        )
        return list(self.db.scalars(stmt).all())

    def get_bulk_run(self, workspace_id: str, run_id: str) -> Optional[BulkSendRun]:
        stmt = select(BulkSendRun).where(
            BulkSendRun.id == run_id,
            BulkSendRun.workspace_id == workspace_id,
        )
        return self.db.scalar(stmt)
