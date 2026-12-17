from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.models.base import utc_now
from app.models.crm import Contact, Conversation, Message
from app.models.sales_automation import FollowUpSequence, FollowUpTask
from app.models.user import User
from app.repositories.crm_repo import CrmRepository
from app.repositories.sales_automation_repo import SalesAutomationRepository
from app.repositories.workspace_repo import WorkspaceRepository
from app.schemas.sales_automation import (
    FollowUpSequenceCreateRequest,
    FollowUpSequenceOut,
    FollowUpSequenceUpdateRequest,
    FollowUpTaskCreateRequest,
    FollowUpTaskListResponse,
    FollowUpTaskOut,
    FollowUpTaskUpdateRequest,
    ReengagementLaunchRequest,
    ReengagementLaunchResponse,
)
from app.services.crm_service import normalize_phone_e164


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


class FollowUpService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = SalesAutomationRepository(db)
        self.crm_repo = CrmRepository(db)
        self.ws_repo = WorkspaceRepository(db)

    def auto_upsert_inbound_contact(
        self,
        workspace_id: str,
        *,
        phone_raw: str,
        full_name: Optional[str] = None,
        category: str = "GENERAL",
    ) -> Contact:
        phone_e164, fmt_status = normalize_phone_e164(phone_raw)
        now = utc_now()
        contact = self.crm_repo.get_contact_by_phone(workspace_id, phone_e164) if phone_e164 else None
        is_suppressed = (
            self.crm_repo.get_suppression_by_phone(workspace_id, phone_e164) is not None
            if phone_e164
            else False
        )
        if contact:
            if full_name and not contact.full_name:
                contact.full_name = full_name.strip()
            existing_tags = list(contact.tags or [])
            if "whatsapp-inbound" not in existing_tags:
                existing_tags.append("whatsapp-inbound")
                contact.tags = existing_tags
            contact.last_inbound_at = now
            contact.updated_at = now
            return contact

        contact = Contact(
            workspace_id=workspace_id,
            full_name=full_name.strip() if full_name else None,
            phone_raw=phone_raw.strip(),
            country_code="+91" if (phone_e164 or "").startswith("+91") else None,
            phone_e164=phone_e164,
            target_category=category,
            source="WHATSAPP_INBOUND",
            format_status=fmt_status,
            consent_status="WITHDRAWN" if is_suppressed else "MISSING",
            is_suppressed=is_suppressed,
            tags=["whatsapp-inbound"],
            lead_status="NEW",
            last_inbound_at=now,
        )
        self.db.add(contact)
        self.db.flush()
        return contact

    # ── Sequences ─────────────────────────────────────────────────────────────
    def list_sequences(self, workspace_id: str) -> list[FollowUpSequenceOut]:
        return [
            FollowUpSequenceOut.model_validate(s)
            for s in self.repo.list_followup_sequences(workspace_id)
        ]

    def create_sequence(
        self,
        workspace_id: str,
        payload: FollowUpSequenceCreateRequest,
        *,
        actor: Optional[User] = None,
        ip_address: str = "0.0.0.0",
    ) -> FollowUpSequenceOut:
        seq = FollowUpSequence(
            workspace_id=workspace_id,
            name=payload.name.strip(),
            description=payload.description.strip(),
            trigger_event=payload.trigger_event,
            target_segment=payload.target_segment.strip().upper(),
            steps=[st.model_dump() for st in sorted(payload.steps, key=lambda x: x.step_order)],
            respect_24h_window=payload.respect_24h_window,
            require_opt_in_outside_window=payload.require_opt_in_outside_window,
            is_active=payload.is_active,
        )
        self.db.add(seq)
        self.db.flush()
        if actor:
            self.ws_repo.record_audit_log(
                workspace_id=workspace_id,
                actor_user_id=actor.id,
                actor_email=actor.email,
                action="FOLLOWUP_SEQUENCE_CREATED",
                resource_type="FOLLOWUP_SEQUENCE",
                resource_id=seq.id,
                ip_address=ip_address,
            )
        self.db.commit()
        self.db.refresh(seq)
        return FollowUpSequenceOut.model_validate(seq)

    def update_sequence(
        self,
        workspace_id: str,
        sequence_id: str,
        payload: FollowUpSequenceUpdateRequest,
    ) -> FollowUpSequenceOut:
        seq = self.repo.get_followup_sequence(workspace_id, sequence_id)
        if not seq:
            raise AppException(status.HTTP_404_NOT_FOUND, "Follow-up sequence not found", code="NOT_FOUND")
        if payload.name is not None:
            seq.name = payload.name.strip()
        if payload.description is not None:
            seq.description = payload.description.strip()
        if payload.trigger_event is not None:
            seq.trigger_event = payload.trigger_event
        if payload.target_segment is not None:
            seq.target_segment = payload.target_segment.strip().upper()
        if payload.steps is not None:
            seq.steps = [st.model_dump() for st in sorted(payload.steps, key=lambda x: x.step_order)]
        if payload.respect_24h_window is not None:
            seq.respect_24h_window = payload.respect_24h_window
        if payload.require_opt_in_outside_window is not None:
            seq.require_opt_in_outside_window = payload.require_opt_in_outside_window
        if payload.is_active is not None:
            seq.is_active = payload.is_active
        seq.updated_at = utc_now()
        self.db.commit()
        self.db.refresh(seq)
        return FollowUpSequenceOut.model_validate(seq)

    def delete_sequence(self, workspace_id: str, sequence_id: str) -> None:
        seq = self.repo.get_followup_sequence(workspace_id, sequence_id)
        if not seq:
            raise AppException(status.HTTP_404_NOT_FOUND, "Follow-up sequence not found", code="NOT_FOUND")
        self.db.delete(seq)
        self.db.commit()

    # ── Tasks & Compliant Dispatch ────────────────────────────────────────────
    def _serialize_task(
        self, task: FollowUpTask, contact: Optional[Contact]
    ) -> FollowUpTaskOut:
        return FollowUpTaskOut(
            id=task.id,
            workspace_id=task.workspace_id,
            sequence_id=task.sequence_id,
            contact_id=task.contact_id,
            contact_name=contact.full_name if contact else None,
            contact_phone=(contact.phone_e164 or contact.phone_raw) if contact else None,
            assigned_user_id=task.assigned_user_id,
            template_id=task.template_id,
            title=task.title,
            step_order=task.step_order,
            status=task.status,
            due_at=task.due_at,
            completed_at=task.completed_at,
            message_body=task.message_body,
            delivery_mode=task.delivery_mode,
            error_reason=task.error_reason,
            created_at=task.created_at,
            updated_at=task.updated_at,
        )

    def list_tasks(
        self,
        workspace_id: str,
        *,
        status_filter: Optional[str] = None,
        contact_id: Optional[str] = None,
    ) -> FollowUpTaskListResponse:
        tasks = self.repo.list_followup_tasks(
            workspace_id, status_filter=status_filter, contact_id=contact_id
        )
        contacts_by_id = {c.id: c for c in self.crm_repo.list_contacts(workspace_id)}

        all_tasks = self.repo.list_followup_tasks(workspace_id)
        counts = {
            "total": len(all_tasks),
            "pending": sum(1 for t in all_tasks if t.status == "PENDING"),
            "completed": sum(1 for t in all_tasks if t.status in {"SENT", "COMPLETED"}),
            "skipped": sum(
                1 for t in all_tasks if t.status in {"SKIPPED_SUPPRESSED", "SKIPPED_NO_CONSENT"}
            ),
        }
        return FollowUpTaskListResponse(
            items=[self._serialize_task(t, contacts_by_id.get(t.contact_id)) for t in tasks],
            total=len(tasks),
            counts=counts,
        )

    def create_task(
        self,
        workspace_id: str,
        payload: FollowUpTaskCreateRequest,
    ) -> FollowUpTaskOut:
        contact = self.crm_repo.get_contact(workspace_id, payload.contact_id)
        if not contact:
            raise AppException(status.HTTP_404_NOT_FOUND, "Contact not found", code="NOT_FOUND")
        if payload.assigned_user_id:
            if not self.ws_repo.get_membership(workspace_id, payload.assigned_user_id):
                raise AppException(
                    status.HTTP_400_BAD_REQUEST,
                    "Assigned user must be a workspace member.",
                    code="INVALID_OWNER",
                )

        task = FollowUpTask(
            workspace_id=workspace_id,
            sequence_id=payload.sequence_id,
            contact_id=contact.id,
            assigned_user_id=payload.assigned_user_id or contact.assigned_owner_id,
            template_id=payload.template_id,
            title=payload.title.strip(),
            due_at=payload.due_at,
            message_body=payload.message_body.strip(),
            delivery_mode=payload.delivery_mode,
            status="PENDING",
        )
        self.db.add(task)
        self.db.commit()
        self.db.refresh(task)
        return self._serialize_task(task, contact)

    def update_task(
        self,
        workspace_id: str,
        task_id: str,
        payload: FollowUpTaskUpdateRequest,
    ) -> FollowUpTaskOut:
        task = self.repo.get_followup_task(workspace_id, task_id)
        if not task:
            raise AppException(status.HTTP_404_NOT_FOUND, "Follow-up task not found", code="NOT_FOUND")
        if payload.status is not None:
            task.status = payload.status
            if payload.status in {"COMPLETED", "SENT"}:
                task.completed_at = utc_now()
        if payload.assigned_user_id is not None:
            task.assigned_user_id = payload.assigned_user_id or None
        if payload.due_at is not None:
            task.due_at = payload.due_at
        if payload.message_body is not None:
            task.message_body = payload.message_body.strip()
        task.updated_at = utc_now()
        self.db.commit()
        self.db.refresh(task)
        contact = self.crm_repo.get_contact(workspace_id, task.contact_id)
        return self._serialize_task(task, contact)

    def _is_within_24h_window(self, workspace_id: str, contact: Contact) -> bool:
        now = utc_now()
        if contact.last_inbound_at and (_as_utc(contact.last_inbound_at) + timedelta(hours=24)) > now:
            return True
        convs = self.crm_repo.list_conversations(workspace_id)
        for c in convs:
            if (c.contact_id == contact.id or (contact.phone_e164 and c.contact_phone == contact.phone_e164)) and _as_utc(c.window_expires_at) > now:
                return True
        return False

    def execute_task(
        self,
        workspace_id: str,
        task_id: str,
        *,
        actor: Optional[User] = None,
        ip_address: str = "0.0.0.0",
    ) -> FollowUpTaskOut:
        task = self.repo.get_followup_task(workspace_id, task_id)
        if not task:
            raise AppException(status.HTTP_404_NOT_FOUND, "Follow-up task not found", code="NOT_FOUND")
        contact = self.crm_repo.get_contact(workspace_id, task.contact_id)
        if not contact:
            raise AppException(status.HTTP_404_NOT_FOUND, "Associated contact not found", code="NOT_FOUND")

        now = utc_now()
        phone = contact.phone_e164 or contact.phone_raw
        is_suppressed = (
            contact.is_suppressed
            or contact.consent_status == "WITHDRAWN"
            or (phone and self.crm_repo.get_suppression_by_phone(workspace_id, phone) is not None)
        )
        if is_suppressed:
            task.status = "SKIPPED_SUPPRESSED"
            task.error_reason = "Contact has opted out / is on suppression list."
            task.updated_at = now
            self.db.commit()
            self.db.refresh(task)
            return self._serialize_task(task, contact)

        if task.delivery_mode == "MANUAL_REMINDER":
            task.status = "COMPLETED"
            task.completed_at = now
            task.updated_at = now
            self.db.commit()
            self.db.refresh(task)
            return self._serialize_task(task, contact)

        within_window = self._is_within_24h_window(workspace_id, contact)
        if not within_window:
            # Outside 24h customer-service window: require verified opt-in + approved WhatsApp template
            if contact.consent_status != "VERIFIED":
                task.status = "SKIPPED_NO_CONSENT"
                task.error_reason = "Outside 24h customer-service window without verified opt-in consent."
                task.updated_at = now
                self.db.commit()
                self.db.refresh(task)
                return self._serialize_task(task, contact)
            tpl = self.crm_repo.get_template(workspace_id, task.template_id) if task.template_id else None
            if not tpl or tpl.approval_status != "APPROVED":
                task.status = "FAILED"
                task.error_reason = "Approved WhatsApp template required outside 24h window."
                task.updated_at = now
                self.db.commit()
                self.db.refresh(task)
                return self._serialize_task(task, contact)

        # Log outbound follow-up in inbox conversation if one exists
        convs = self.crm_repo.list_conversations(workspace_id)
        conv = next(
            (c for c in convs if c.contact_id == contact.id or c.contact_phone == phone),
            None,
        )
        if conv:
            self.db.add(
                Message(
                    workspace_id=workspace_id,
                    conversation_id=conv.id,
                    direction="OUTBOUND",
                    sender_type="AI_RECEPTIONIST",
                    sender_name="Follow-Up Automation",
                    body=task.message_body or task.title,
                    message_type="TEMPLATE" if not within_window else "TEXT",
                    delivery_status="SENT",
                    created_at=now,
                )
            )
            conv.last_message_at = now
            conv.updated_at = now

        task.status = "SENT"
        task.completed_at = now
        task.error_reason = None
        task.updated_at = now
        if actor:
            self.ws_repo.record_audit_log(
                workspace_id=workspace_id,
                actor_user_id=actor.id,
                actor_email=actor.email,
                action="FOLLOWUP_TASK_EXECUTED",
                resource_type="FOLLOWUP_TASK",
                resource_id=task.id,
                ip_address=ip_address,
            )
        self.db.commit()
        self.db.refresh(task)
        return self._serialize_task(task, contact)

    def process_due_tasks(self, workspace_id: str) -> FollowUpTaskListResponse:
        now = utc_now()
        due_tasks = self.repo.list_followup_tasks(
            workspace_id, status_filter="PENDING", due_before=now
        )
        for task in due_tasks:
            self.execute_task(workspace_id, task.id)
        return self.list_tasks(workspace_id)

    def launch_reengagement(
        self,
        workspace_id: str,
        payload: ReengagementLaunchRequest,
        *,
        actor: Optional[User] = None,
        ip_address: str = "0.0.0.0",
    ) -> ReengagementLaunchResponse:
        tpl = self.crm_repo.get_template(workspace_id, payload.template_id)
        if not tpl:
            raise AppException(status.HTTP_404_NOT_FOUND, "Template not found", code="TEMPLATE_NOT_FOUND")
        if tpl.approval_status != "APPROVED":
            raise AppException(
                status.HTTP_400_BAD_REQUEST,
                "An APPROVED WhatsApp template is required for re-engagement campaigns.",
                code="TEMPLATE_NOT_APPROVED",
            )

        contacts = self.crm_repo.list_contacts(workspace_id)
        scores_by_contact = {s.contact_id: s for s in self.repo.list_lead_scores(workspace_id)}
        now = utc_now()

        segmented: list[Contact] = []
        for c in contacts:
            sc = scores_by_contact.get(c.id)
            if payload.segment == "ALL_OPTED_IN":
                segmented.append(c)
            elif payload.segment == "COLD_LEADS" and sc and sc.classification == "COLD":
                segmented.append(c)
            elif payload.segment == "WARM_LEADS" and sc and sc.classification == "WARM":
                segmented.append(c)
            elif payload.segment == "INCOMPLETE_ENQUIRIES" and sc and sc.completion_status == "INCOMPLETE":
                segmented.append(c)
            elif payload.segment == "TAG" and payload.tag and payload.tag.lower() in [t.lower() for t in (c.tags or [])]:
                segmented.append(c)

        queued_tasks: list[FollowUpTask] = []
        skipped_suppressed = 0
        skipped_no_consent = 0

        for c in segmented:
            if c.is_suppressed or c.consent_status == "WITHDRAWN":
                skipped_suppressed += 1
                continue
            if c.format_status != "VALID" or c.consent_status != "VERIFIED":
                skipped_no_consent += 1
                continue

            task = FollowUpTask(
                workspace_id=workspace_id,
                sequence_id=payload.sequence_id,
                contact_id=c.id,
                assigned_user_id=c.assigned_owner_id,
                template_id=tpl.id,
                title=f"Re-engagement ({payload.segment}): {tpl.name}",
                due_at=now,
                message_body=(payload.message_preview or tpl.body_text).strip(),
                delivery_mode="APPROVED_TEMPLATE",
                status="PENDING",
            )
            self.db.add(task)
            self.db.flush()
            queued_tasks.append(task)

        if actor:
            self.ws_repo.record_audit_log(
                workspace_id=workspace_id,
                actor_user_id=actor.id,
                actor_email=actor.email,
                action="REENGAGEMENT_LAUNCHED",
                resource_type="FOLLOWUP_CAMPAIGN",
                metadata_json={
                    "segment": payload.segment,
                    "queued": len(queued_tasks),
                    "skipped_suppressed": skipped_suppressed,
                    "skipped_no_consent": skipped_no_consent,
                },
                ip_address=ip_address,
            )
        self.db.commit()

        contacts_by_id = {c.id: c for c in segmented}
        return ReengagementLaunchResponse(
            queued_count=len(queued_tasks),
            skipped_suppressed_count=skipped_suppressed,
            skipped_no_consent_count=skipped_no_consent,
            tasks=[self._serialize_task(t, contacts_by_id.get(t.contact_id)) for t in queued_tasks],
        )
