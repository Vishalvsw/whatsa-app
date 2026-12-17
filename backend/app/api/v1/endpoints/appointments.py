from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, Query, Request, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import WorkspaceAccessContext, get_client_ip, require_workspace_access
from app.core.database import get_db
from app.schemas.sales_automation import (
    AppointmentAvailabilityBulkRequest,
    AppointmentAvailabilityOut,
    AppointmentCancelRequest,
    AppointmentCreateRequest,
    AppointmentListResponse,
    AppointmentOut,
    AppointmentRescheduleRequest,
    AppointmentStatusLiteral,
    AvailableSlotsResponse,
)
from app.services.appointment_service import AppointmentService

router = APIRouter(prefix="/appointments", tags=["Appointments & Bookings"])


class AppointmentStatusPatchRequest(BaseModel):
    status: AppointmentStatusLiteral


@router.get("/availability", response_model=list[AppointmentAvailabilityOut])
def get_availability(
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> list[AppointmentAvailabilityOut]:
    return AppointmentService(db).get_or_init_availability(access.workspace_id)


@router.put("/availability", response_model=list[AppointmentAvailabilityOut])
def upsert_availability(
    payload: AppointmentAvailabilityBulkRequest,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:update")),
    db: Session = Depends(get_db),
) -> list[AppointmentAvailabilityOut]:
    return AppointmentService(db).upsert_availability(
        access.workspace_id,
        payload,
        actor=access.user,
        ip_address=get_client_ip(request),
    )


@router.get("/slots", response_model=AvailableSlotsResponse)
def get_available_slots(
    scheduled_date: date = Query(...),
    appointment_type: Optional[str] = Query(default=None),
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> AvailableSlotsResponse:
    return AppointmentService(db).get_available_slots(
        access.workspace_id,
        scheduled_date,
        appointment_type=appointment_type,
    )


@router.get("", response_model=AppointmentListResponse)
def list_appointments(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    appointment_type: Optional[str] = Query(default=None),
    date_from: Optional[date] = Query(default=None),
    date_to: Optional[date] = Query(default=None),
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> AppointmentListResponse:
    return AppointmentService(db).list_appointments(
        access.workspace_id,
        status_filter=status_filter,
        appointment_type=appointment_type,
        date_from=date_from,
        date_to=date_to,
    )


@router.post("", response_model=AppointmentOut, status_code=status.HTTP_201_CREATED)
def create_appointment(
    payload: AppointmentCreateRequest,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> AppointmentOut:
    return AppointmentService(db).create_appointment(
        access.workspace_id,
        payload,
        actor=access.user,
        ip_address=get_client_ip(request),
    )


@router.post("/{appointment_id}/reschedule", response_model=AppointmentOut)
def reschedule_appointment(
    appointment_id: str,
    payload: AppointmentRescheduleRequest,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> AppointmentOut:
    return AppointmentService(db).reschedule_appointment(
        access.workspace_id,
        appointment_id,
        payload,
        actor=access.user,
        ip_address=get_client_ip(request),
    )


@router.post("/{appointment_id}/cancel", response_model=AppointmentOut)
def cancel_appointment(
    appointment_id: str,
    payload: AppointmentCancelRequest,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> AppointmentOut:
    return AppointmentService(db).cancel_appointment(
        access.workspace_id,
        appointment_id,
        payload,
        actor=access.user,
        ip_address=get_client_ip(request),
    )


@router.post("/{appointment_id}/reminder", response_model=AppointmentOut)
def send_appointment_reminder(
    appointment_id: str,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> AppointmentOut:
    return AppointmentService(db).send_reminder(
        access.workspace_id,
        appointment_id,
        actor=access.user,
        ip_address=get_client_ip(request),
    )


@router.patch("/{appointment_id}/status", response_model=AppointmentOut)
def update_appointment_status(
    appointment_id: str,
    payload: AppointmentStatusPatchRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("contacts:write")),
    db: Session = Depends(get_db),
) -> AppointmentOut:
    return AppointmentService(db).update_appointment_status(
        access.workspace_id, appointment_id, payload.status
    )
