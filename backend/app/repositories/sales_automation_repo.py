from datetime import date, datetime
from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.sales_automation import (
    Appointment,
    AppointmentAvailability,
    BusinessCatalogItem,
    ChatbotConfig,
    FollowUpSequence,
    FollowUpTask,
    LeadQualificationAnswer,
    LeadQualificationFlow,
    LeadScore,
)


class SalesAutomationRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    # ── Chatbot Config ────────────────────────────────────────────────────────
    def get_chatbot_config(self, workspace_id: str) -> Optional[ChatbotConfig]:
        stmt = select(ChatbotConfig).where(ChatbotConfig.workspace_id == workspace_id)
        return self.db.scalar(stmt)

    # ── Business Catalog ──────────────────────────────────────────────────────
    def list_catalog_items(
        self,
        workspace_id: str,
        *,
        category: Optional[str] = None,
        item_type: Optional[str] = None,
        active_only: bool = False,
        search: str = "",
    ) -> list[BusinessCatalogItem]:
        stmt = select(BusinessCatalogItem).where(
            BusinessCatalogItem.workspace_id == workspace_id
        )
        if category and category.upper() != "ALL":
            stmt = stmt.where(BusinessCatalogItem.category == category)
        if item_type and item_type.upper() != "ALL":
            stmt = stmt.where(BusinessCatalogItem.item_type == item_type.upper())
        if active_only:
            stmt = stmt.where(BusinessCatalogItem.is_active.is_(True))
        stmt = stmt.order_by(
            BusinessCatalogItem.sort_order.asc(),
            BusinessCatalogItem.created_at.desc(),
        )
        items = list(self.db.scalars(stmt).all())
        q = search.strip().lower()
        if q:
            items = [
                it
                for it in items
                if q in it.name.lower()
                or q in it.description.lower()
                or q in it.category.lower()
            ]
        return items

    def get_catalog_item(
        self, workspace_id: str, item_id: str
    ) -> Optional[BusinessCatalogItem]:
        stmt = select(BusinessCatalogItem).where(
            BusinessCatalogItem.workspace_id == workspace_id,
            BusinessCatalogItem.id == item_id,
        )
        return self.db.scalar(stmt)

    # ── Lead Qualification & Scoring ──────────────────────────────────────────
    def list_qualification_flows(self, workspace_id: str) -> list[LeadQualificationFlow]:
        stmt = (
            select(LeadQualificationFlow)
            .where(LeadQualificationFlow.workspace_id == workspace_id)
            .order_by(
                LeadQualificationFlow.is_default.desc(),
                LeadQualificationFlow.created_at.desc(),
            )
        )
        return list(self.db.scalars(stmt).all())

    def get_qualification_flow(
        self, workspace_id: str, flow_id: str
    ) -> Optional[LeadQualificationFlow]:
        stmt = select(LeadQualificationFlow).where(
            LeadQualificationFlow.workspace_id == workspace_id,
            LeadQualificationFlow.id == flow_id,
        )
        return self.db.scalar(stmt)

    def get_active_qualification_flow(
        self, workspace_id: str
    ) -> Optional[LeadQualificationFlow]:
        stmt = (
            select(LeadQualificationFlow)
            .where(
                LeadQualificationFlow.workspace_id == workspace_id,
                LeadQualificationFlow.is_active.is_(True),
            )
            .order_by(
                LeadQualificationFlow.is_default.desc(),
                LeadQualificationFlow.created_at.asc(),
            )
        )
        return self.db.scalar(stmt)

    def list_answers_for_contact(
        self, workspace_id: str, contact_id: str, flow_id: Optional[str] = None
    ) -> list[LeadQualificationAnswer]:
        stmt = select(LeadQualificationAnswer).where(
            LeadQualificationAnswer.workspace_id == workspace_id,
            LeadQualificationAnswer.contact_id == contact_id,
        )
        if flow_id:
            stmt = stmt.where(LeadQualificationAnswer.flow_id == flow_id)
        stmt = stmt.order_by(LeadQualificationAnswer.answered_at.asc())
        return list(self.db.scalars(stmt).all())

    def get_answer_by_key(
        self, workspace_id: str, flow_id: str, contact_id: str, question_key: str
    ) -> Optional[LeadQualificationAnswer]:
        stmt = select(LeadQualificationAnswer).where(
            LeadQualificationAnswer.workspace_id == workspace_id,
            LeadQualificationAnswer.flow_id == flow_id,
            LeadQualificationAnswer.contact_id == contact_id,
            LeadQualificationAnswer.question_key == question_key,
        )
        return self.db.scalar(stmt)

    def get_lead_score(self, workspace_id: str, contact_id: str) -> Optional[LeadScore]:
        stmt = select(LeadScore).where(
            LeadScore.workspace_id == workspace_id,
            LeadScore.contact_id == contact_id,
        )
        return self.db.scalar(stmt)

    def list_lead_scores(self, workspace_id: str) -> list[LeadScore]:
        stmt = (
            select(LeadScore)
            .where(LeadScore.workspace_id == workspace_id)
            .order_by(LeadScore.score.desc(), LeadScore.updated_at.desc())
        )
        return list(self.db.scalars(stmt).all())

    # ── Appointments & Availability ───────────────────────────────────────────
    def list_availability(self, workspace_id: str) -> list[AppointmentAvailability]:
        stmt = (
            select(AppointmentAvailability)
            .where(AppointmentAvailability.workspace_id == workspace_id)
            .order_by(AppointmentAvailability.day_of_week.asc())
        )
        return list(self.db.scalars(stmt).all())

    def get_availability_by_day(
        self, workspace_id: str, day_of_week: int
    ) -> Optional[AppointmentAvailability]:
        stmt = select(AppointmentAvailability).where(
            AppointmentAvailability.workspace_id == workspace_id,
            AppointmentAvailability.day_of_week == day_of_week,
        )
        return self.db.scalar(stmt)

    def list_appointments(
        self,
        workspace_id: str,
        *,
        status_filter: Optional[str] = None,
        appointment_type: Optional[str] = None,
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
    ) -> list[Appointment]:
        stmt = select(Appointment).where(Appointment.workspace_id == workspace_id)
        if status_filter and status_filter != "ALL":
            stmt = stmt.where(Appointment.status == status_filter)
        if appointment_type and appointment_type != "ALL":
            stmt = stmt.where(Appointment.appointment_type == appointment_type)
        if date_from:
            stmt = stmt.where(Appointment.scheduled_date >= date_from)
        if date_to:
            stmt = stmt.where(Appointment.scheduled_date <= date_to)
        stmt = stmt.order_by(
            Appointment.scheduled_date.asc(),
            Appointment.start_time.asc(),
        )
        return list(self.db.scalars(stmt).all())

    def get_appointment(
        self, workspace_id: str, appointment_id: str
    ) -> Optional[Appointment]:
        stmt = select(Appointment).where(
            Appointment.workspace_id == workspace_id,
            Appointment.id == appointment_id,
        )
        return self.db.scalar(stmt)

    def count_active_bookings_in_slot(
        self,
        workspace_id: str,
        scheduled_date: date,
        start_time: str,
        *,
        exclude_appointment_id: Optional[str] = None,
    ) -> int:
        stmt = select(func.count(Appointment.id)).where(
            Appointment.workspace_id == workspace_id,
            Appointment.scheduled_date == scheduled_date,
            Appointment.start_time == start_time,
            Appointment.status.in_(["CONFIRMED", "RESCHEDULED"]),
        )
        if exclude_appointment_id:
            stmt = stmt.where(Appointment.id != exclude_appointment_id)
        return int(self.db.scalar(stmt) or 0)

    # ── Follow-Up Sequences & Tasks ───────────────────────────────────────────
    def list_followup_sequences(self, workspace_id: str) -> list[FollowUpSequence]:
        stmt = (
            select(FollowUpSequence)
            .where(FollowUpSequence.workspace_id == workspace_id)
            .order_by(FollowUpSequence.created_at.desc())
        )
        return list(self.db.scalars(stmt).all())

    def get_followup_sequence(
        self, workspace_id: str, sequence_id: str
    ) -> Optional[FollowUpSequence]:
        stmt = select(FollowUpSequence).where(
            FollowUpSequence.workspace_id == workspace_id,
            FollowUpSequence.id == sequence_id,
        )
        return self.db.scalar(stmt)

    def list_followup_tasks(
        self,
        workspace_id: str,
        *,
        status_filter: Optional[str] = None,
        contact_id: Optional[str] = None,
        due_before: Optional[datetime] = None,
    ) -> list[FollowUpTask]:
        stmt = select(FollowUpTask).where(FollowUpTask.workspace_id == workspace_id)
        if status_filter and status_filter != "ALL":
            stmt = stmt.where(FollowUpTask.status == status_filter)
        if contact_id:
            stmt = stmt.where(FollowUpTask.contact_id == contact_id)
        if due_before:
            stmt = stmt.where(FollowUpTask.due_at <= due_before)
        stmt = stmt.order_by(FollowUpTask.due_at.asc(), FollowUpTask.created_at.desc())
        return list(self.db.scalars(stmt).all())

    def get_followup_task(
        self, workspace_id: str, task_id: str
    ) -> Optional[FollowUpTask]:
        stmt = select(FollowUpTask).where(
            FollowUpTask.workspace_id == workspace_id,
            FollowUpTask.id == task_id,
        )
        return self.db.scalar(stmt)
