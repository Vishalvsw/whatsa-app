from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import WorkspaceAccessContext, require_workspace_access
from app.core.database import get_db
from app.schemas.operations import (
    BulkEnqueueRequest,
    BulkRunListResponse,
    BulkRunOut,
    BulkValidateRequest,
    BulkValidateResponse,
)
from app.services.operations_service import OperationsService

router = APIRouter(prefix="/bulk-sender", tags=["Bulk Sender"])


@router.post("/validate", response_model=BulkValidateResponse)
def validate_bulk_audience(
    payload: BulkValidateRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:read")),
    db: Session = Depends(get_db),
) -> BulkValidateResponse:
    return OperationsService(db).validate_bulk_audience(access.workspace_id, payload)


@router.post("/enqueue", response_model=BulkRunOut, status_code=status.HTTP_201_CREATED)
def enqueue_bulk_run(
    payload: BulkEnqueueRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:write")),
    db: Session = Depends(get_db),
) -> BulkRunOut:
    return OperationsService(db).enqueue_bulk_run(access.workspace_id, payload, access.user)


@router.get("/runs", response_model=BulkRunListResponse)
def list_bulk_runs(
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:read")),
    db: Session = Depends(get_db),
) -> BulkRunListResponse:
    return OperationsService(db).list_bulk_runs(access.workspace_id)


@router.get("/runs/{run_id}", response_model=BulkRunOut)
def get_bulk_run(
    run_id: str,
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:read")),
    db: Session = Depends(get_db),
) -> BulkRunOut:
    return OperationsService(db).get_bulk_run(access.workspace_id, run_id)


@router.post("/runs/{run_id}/cancel", response_model=BulkRunOut)
def cancel_bulk_run(
    run_id: str,
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:write")),
    db: Session = Depends(get_db),
) -> BulkRunOut:
    return OperationsService(db).cancel_bulk_run(access.workspace_id, run_id, access.user)


@router.post("/runs/{run_id}/process", response_model=BulkRunOut)
def process_bulk_run(
    run_id: str,
    access: WorkspaceAccessContext = Depends(require_workspace_access("campaigns:approve")),
    db: Session = Depends(get_db),
) -> BulkRunOut:
    return OperationsService(db).process_bulk_run(access.workspace_id, run_id, access.user)
