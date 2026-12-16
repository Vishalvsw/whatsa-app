from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import WorkspaceAccessContext, require_workspace_access
from app.core.database import get_db
from app.schemas.engagement import WorkspaceAnalyticsResponse
from app.services.engagement_service import EngagementService

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("", response_model=WorkspaceAnalyticsResponse)
def get_analytics(
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> WorkspaceAnalyticsResponse:
    return EngagementService(db).get_workspace_analytics(access.workspace_id)
