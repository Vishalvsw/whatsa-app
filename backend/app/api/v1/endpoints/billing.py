from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import WorkspaceAccessContext, require_workspace_access
from app.core.database import get_db
from app.schemas.operations import CreditBalanceResponse, CreditTopUpRequest
from app.services.operations_service import OperationsService

router = APIRouter(prefix="/billing", tags=["Billing & Credits"])


@router.get("/credits", response_model=CreditBalanceResponse)
def get_workspace_credits(
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> CreditBalanceResponse:
    return OperationsService(db).get_credits(access.workspace_id)


@router.post("/credits/topup", response_model=CreditBalanceResponse)
def top_up_workspace_credits(
    payload: CreditTopUpRequest,
    access: WorkspaceAccessContext = Depends(require_workspace_access("billing:manage")),
    db: Session = Depends(get_db),
) -> CreditBalanceResponse:
    return OperationsService(db).top_up_credits(access.workspace_id, payload, access.user)
