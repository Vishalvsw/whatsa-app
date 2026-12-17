from datetime import date, datetime, timedelta
from typing import Optional

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.models.base import utc_now
from app.models.crm import Contact
from app.models.sales_automation import Appointment, AppointmentAvailability
from app.models.user import User
from app.repositories.crm_repo import CrmRepository
from app.repositories.sales_automation_repo import SalesAutomationRepository
from app.repositories.workspace_repo import WorkspaceRepository
from app.schemas.sales_automation import (
    AppointmentAvailabilityBulkRequest,
    AppointmentAvailabilityOut,
    AppointmentCancelRequest,
    AppointmentCreateRequest,
    AppointmentListResponse,
    AppointmentOut,
    AppointmentRescheduleRequest,
    AvailableSlotOut,
    AvailableSlotsResponse,
)
from app.services.crm_service import normalize_phone_e164


def _minutes_from_hhmm(hhmm: str) -> int:
    hh, mm = hhmm.split(":")
    return int(hh) * 60 + int(mm)


def _hhmm_from_minutes(total_minutes: int) -> str:
    return f"{total_minutes // 60:02d}:{total_minutes % 60:02d}"


class AppointmentService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = SalesAutomationRepository(db)
        self.crm_repo = CrmRepository(db)
        self.ws_repo = WorkspaceRepository(db)

    def get_or_init_availability(self, workspace_id: str) -> list[AppointmentAvailabilityOut]:
        rows = self.repo.list_availability(workspace_id)
        if not rows:
            for dow in range(7):
                rows.append(
                    AppointmentAvailability(
                        workspace_id=workspace_id,
                        day_of_week=dow,
                        start_time="09:30",
                        end_time="18:00",
                        slot_duration_minutes=30,
                        buffer_minutes=0,
                        max_bookings_per_slot=1,
                        allowed_types=["DEMO", "CONSULTATION", "SITE_VISIT"],
                        is_active=(dow < 6),  # Mon-Sat open, Sunday closed by default
                    )
                )
            self.db.add_all(rows)
            self.db.commit()
            rows = self.repo.list_availability(workspace_id)
        return [AppointmentAvailabilityOut.model_validate(r) for r in rows]

    def upsert_availability(
        self,
        workspace_id: str,
        payload: AppointmentAvailabilityBulkRequest,
        *,
        actor: Optional[User] = None,
        ip_address: str = "0.0.0.0",
    ) -> list[AppointmentAvailabilityOut]:
        self.get_or_init_availability(workspace_id)
        for day_cfg in payload.days:
            row = self.repo.get_availability_by_day(workspace_id, day_cfg.day_of_week)
            if not row:
                row = AppointmentAvailability(
                    workspace_id=workspace_id,
                    day_of_week=day_cfg.day_of_week,
                )
                self.db.add(row)
            row.start_time = day_cfg.start_time
            row.end_time = day_cfg.end_time
            row.slot_duration_minutes = day_cfg.slot_duration_minutes
            row.buffer_minutes = day_cfg.buffer_minutes
            row.max_bookings_per_slot = day_cfg.max_bookings_per_slot
            row.allowed_types = list(day_cfg.allowed_types)
            row.is_active = day_cfg.is_active
            row.updated_at = utc_now()

        if actor:
            self.ws_repo.record_audit_log(
                workspace_id=workspace_id,
                actor_user_id=actor.id,
                actor_email=actor.email,
                action="APPOINTMENT_AVAILABILITY_UPDATED",
                resource_type="APPOINTMENT_AVAILABILITY",
                ip_address=ip_address,
            )
        self.db.commit()
        return self.get_or_init_availability(workspace_id)

    def get_available_slots(
        self,
        workspace_id: str,
        scheduled_date: date,
        appointment_type: Optional[str] = None,
    ) -> AvailableSlotsResponse:
        self.get_or_init_availability(workspace_id)
        ws = self.ws_repo.get_workspace_by_id(workspace_id)
        tz_name = ws.timezone if ws else "Asia/Kolkata"
        dow = scheduled_date.weekday()
        avail = self.repo.get_availability_by_day(workspace_id, dow)
        if not avail or not avail.is_active:
            return AvailableSlotsResponse(scheduled_date=scheduled_date, timezone=tz_name, slots=[])
        if appointment_type and avail.allowed_types and appointment_type not in avail.allowed_types:
            return AvailableSlotsResponse(scheduled_date=scheduled_date, timezone=tz_name, slots=[])

        start_min = _minutes_from_hhmm(avail.start_time)
        end_min = _minutes_from_hhmm(avail.end_time)
        step = avail.slot_duration_minutes + avail.buffer_minutes
        slots: list[AvailableSlotOut] = []

        cursor = start_min
        while cursor + avail.slot_duration_minutes <= end_min:
            s_str = _hhmm_from_minutes(cursor)
            e_str = _hhmm_from_minutes(cursor + avail.slot_duration_minutes)
            booked = self.repo.count_active_bookings_in_slot(
                workspace_id, scheduled_date, s_str
            )
            remaining = max(0, avail.max_bookings_per_slot - booked)
            slots.append(
                AvailableSlotOut(
                    start_time=s_str,
                    end_time=e_str,
                    remaining_capacity=remaining,
                    is_available=remaining > 0,
                )
            )
            cursor += step

        return AvailableSlotsResponse(
            scheduled_date=scheduled_date,
            timezone=tz_name,
            slots=slots,
        )

    def _validate_slot_and_capacity(
        self,
        workspace_id: str,
        scheduled_date: date,
        start_time: str,
        appointment_type: str,
        *,
        exclude_appointment_id: Optional[str] = None,
    ) -> str:
        self.get_or_init_availability(workspace_id)
        avail = self.repo.get_availability_by_day(workspace_id, scheduled_date.weekday())
        if not avail or not avail.is_active:
            raise AppException(
                status.HTTP_409_CONFLICT,
                "Business is closed for appointments on the selected day.",
                code="DAY_UNAVAILABLE",
            )
        if avail.allowed_types and appointment_type not in avail.allowed_types:
            raise AppException(
                status.HTTP_400_BAD_REQUEST,
                f"Appointment type {appointment_type} is not enabled on this day.",
                code="APPOINTMENT_TYPE_DISABLED",
            )

        slot_resp = self.get_available_slots(workspace_id, scheduled_date, appointment_type)
        matched_slot = next((s for s in slot_resp.slots if s.start_time == start_time), None)
        if not matched_slot:
            raise AppException(
                status.HTTP_400_BAD_REQUEST,
                "Requested start_time is outside configured appointment slots.",
                code="INVALID_SLOT",
            )

        booked = self.repo.count_active_bookings_in_slot(
            workspace_id,
            scheduled_date,
            start_time,
            exclude_appointment_id=exclude_appointment_id,
        )
        if booked >= avail.max_bookings_per_slot:
            raise AppException(
                status.HTTP_409_CONFLICT,
                "This time slot is already booked. Please choose another available slot.",
                code="SLOT_DOUBLE_BOOKED",
            )
        return matched_slot.end_time

    def list_appointments(
        self,
        workspace_id: str,
        *,
        status_filter: Optional[str] = None,
        appointment_type: Optional[str] = None,
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
    ) -> AppointmentListResponse:
        items = self.repo.list_appointments(
            workspace_id,
            status_filter=status_filter,
            appointment_type=appointment_type,
            date_from=date_from,
            date_to=date_to,
        )
        return AppointmentListResponse(
            items=[AppointmentOut.model_validate(a) for a in items],
            total=len(items),
        )

    def create_appointment(
        self,
        workspace_id: str,
        payload: AppointmentCreateRequest,
        *,
        actor: Optional[User] = None,
        ip_address: str = "0.0.0.0",
    ) -> AppointmentOut:
        phone_e164, fmt = normalize_phone_e164(payload.customer_phone)
        if fmt != "VALID" or not phone_e164:
            raise AppException(
                status.HTTP_400_BAD_REQUEST,
                "Valid customer phone number is required.",
                code="INVALID_PHONE",
            )

        computed_end = self._validate_slot_and_capacity(
            workspace_id,
            payload.scheduled_date,
            payload.start_time,
            payload.appointment_type,
        )
        end_time = payload.end_time or computed_end

        contact_id = payload.contact_id
        if not contact_id:
            contact = self.crm_repo.get_contact_by_phone(workspace_id, phone_e164)
            if not contact:
                contact = Contact(
                    workspace_id=workspace_id,
                    full_name=payload.customer_name.strip(),
                    phone_raw=payload.customer_phone.strip(),
                    phone_e164=phone_e164,
                    source="BOOKING_FLOW",
                    format_status="VALID",
                    consent_status="MISSING",
                    tags=["booking"],
                )
                self.db.add(contact)
                self.db.flush()
            contact_id = contact.id

        staff_name: Optional[str] = None
        if payload.assigned_staff_id:
            mem = self.ws_repo.get_membership(workspace_id, payload.assigned_staff_id)
            if not mem:
                raise AppException(
                    status.HTTP_400_BAD_REQUEST,
                    "Assigned staff member does not belong to this workspace.",
                    code="INVALID_STAFF",
                )
            staff_user = mem.user
            staff_name = staff_user.full_name if staff_user else None

        now = utc_now()
        appt = Appointment(
            workspace_id=workspace_id,
            contact_id=contact_id,
            conversation_id=payload.conversation_id,
            assigned_staff_id=payload.assigned_staff_id,
            assigned_staff_name=staff_name,
            customer_name=payload.customer_name.strip(),
            customer_phone=phone_e164,
            appointment_type=payload.appointment_type,
            purpose=payload.purpose.strip(),
            scheduled_date=payload.scheduled_date,
            start_time=payload.start_time,
            end_time=end_time,
            timezone=payload.timezone,
            status="CONFIRMED",
            booking_source=payload.booking_source,
            confirmation_sent_at=now,
            staff_notified_at=now if payload.assigned_staff_id else None,
            notes=payload.notes.strip(),
        )
        self.db.add(appt)
        self.db.flush()

        self.ws_repo.record_audit_log(
            workspace_id=workspace_id,
            actor_user_id=actor.id if actor else None,
            actor_email=actor.email if actor else "whatsapp-bot@vsw-engage.local",
            action="APPOINTMENT_BOOKED",
            resource_type="APPOINTMENT",
            resource_id=appt.id,
            metadata_json={
                "date": str(appt.scheduled_date),
                "start_time": appt.start_time,
                "type": appt.appointment_type,
                "customer_phone": appt.customer_phone,
            },
            ip_address=ip_address,
        )
        self.db.commit()
        self.db.refresh(appt)
        return AppointmentOut.model_validate(appt)

    def reschedule_appointment(
        self,
        workspace_id: str,
        appointment_id: str,
        payload: AppointmentRescheduleRequest,
        *,
        actor: Optional[User] = None,
        ip_address: str = "0.0.0.0",
    ) -> AppointmentOut:
        appt = self.repo.get_appointment(workspace_id, appointment_id)
        if not appt:
            raise AppException(status.HTTP_404_NOT_FOUND, "Appointment not found", code="NOT_FOUND")
        if appt.status == "CANCELLED":
            raise AppException(
                status.HTTP_409_CONFLICT,
                "Cancelled appointment cannot be rescheduled.",
                code="APPOINTMENT_CANCELLED",
            )

        computed_end = self._validate_slot_and_capacity(
            workspace_id,
            payload.scheduled_date,
            payload.start_time,
            appt.appointment_type,
            exclude_appointment_id=appt.id,
        )
        appt.scheduled_date = payload.scheduled_date
        appt.start_time = payload.start_time
        appt.end_time = payload.end_time or computed_end
        appt.status = "RESCHEDULED"
        appt.confirmation_sent_at = utc_now()
        if payload.reason:
            appt.notes = f"{appt.notes}\n[Rescheduled]: {payload.reason.strip()}".strip()
        appt.updated_at = utc_now()

        if actor:
            self.ws_repo.record_audit_log(
                workspace_id=workspace_id,
                actor_user_id=actor.id,
                actor_email=actor.email,
                action="APPOINTMENT_RESCHEDULED",
                resource_type="APPOINTMENT",
                resource_id=appt.id,
                metadata_json={"date": str(appt.scheduled_date), "start_time": appt.start_time},
                ip_address=ip_address,
            )
        self.db.commit()
        self.db.refresh(appt)
        return AppointmentOut.model_validate(appt)

    def cancel_appointment(
        self,
        workspace_id: str,
        appointment_id: str,
        payload: AppointmentCancelRequest,
        *,
        actor: Optional[User] = None,
        ip_address: str = "0.0.0.0",
    ) -> AppointmentOut:
        appt = self.repo.get_appointment(workspace_id, appointment_id)
        if not appt:
            raise AppException(status.HTTP_404_NOT_FOUND, "Appointment not found", code="NOT_FOUND")
        appt.status = "CANCELLED"
        if payload.reason:
            appt.notes = f"{appt.notes}\n[Cancelled]: {payload.reason.strip()}".strip()
        appt.updated_at = utc_now()

        if actor:
            self.ws_repo.record_audit_log(
                workspace_id=workspace_id,
                actor_user_id=actor.id,
                actor_email=actor.email,
                action="APPOINTMENT_CANCELLED",
                resource_type="APPOINTMENT",
                resource_id=appt.id,
                ip_address=ip_address,
            )
        self.db.commit()
        self.db.refresh(appt)
        return AppointmentOut.model_validate(appt)

    def send_reminder(
        self,
        workspace_id: str,
        appointment_id: str,
        *,
        actor: Optional[User] = None,
        ip_address: str = "0.0.0.0",
    ) -> AppointmentOut:
        appt = self.repo.get_appointment(workspace_id, appointment_id)
        if not appt:
            raise AppException(status.HTTP_404_NOT_FOUND, "Appointment not found", code="NOT_FOUND")
        if appt.status in {"CANCELLED", "COMPLETED", "NO_SHOW"}:
            raise AppException(
                status.HTTP_409_CONFLICT,
                f"Cannot send reminder for appointment in status {appt.status}.",
                code="INVALID_APPOINTMENT_STATE",
            )
        if self.crm_repo.get_suppression_by_phone(workspace_id, appt.customer_phone):
            raise AppException(
                status.HTTP_409_CONFLICT,
                "Customer phone is suppressed and opted out.",
                code="CONTACT_SUPPRESSED",
            )

        now = utc_now()
        appt.reminder_sent_at = now
        appt.staff_notified_at = appt.staff_notified_at or now
        appt.updated_at = now
        if actor:
            self.ws_repo.record_audit_log(
                workspace_id=workspace_id,
                actor_user_id=actor.id,
                actor_email=actor.email,
                action="APPOINTMENT_REMINDER_SENT",
                resource_type="APPOINTMENT",
                resource_id=appt.id,
                ip_address=ip_address,
            )
        self.db.commit()
        self.db.refresh(appt)
        return AppointmentOut.model_validate(appt)

    def update_appointment_status(
        self,
        workspace_id: str,
        appointment_id: str,
        next_status: str,
    ) -> AppointmentOut:
        appt = self.repo.get_appointment(workspace_id, appointment_id)
        if not appt:
            raise AppException(status.HTTP_404_NOT_FOUND, "Appointment not found", code="NOT_FOUND")
        appt.status = next_status
        appt.updated_at = utc_now()
        self.db.commit()
        self.db.refresh(appt)
        return AppointmentOut.model_validate(appt)
