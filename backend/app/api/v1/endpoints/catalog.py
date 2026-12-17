from typing import Any, Optional

from fastapi import APIRouter, Depends, File, Query, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.deps import WorkspaceAccessContext, get_client_ip, require_workspace_access
from app.core.database import get_db
from app.schemas.common import OkResponse
from app.schemas.sales_automation import (
    BusinessCatalogItemCreateRequest,
    BusinessCatalogItemOut,
    BusinessCatalogItemUpdateRequest,
    BusinessCatalogListResponse,
    BusinessCatalogPreviewResponse,
)
from app.services.catalog_service import CatalogService

router = APIRouter(prefix="/catalog", tags=["Business Catalog"])


@router.get("/items", response_model=BusinessCatalogListResponse)
def list_catalog_items(
    category: Optional[str] = Query(default=None),
    item_type: Optional[str] = Query(default=None),
    active_only: bool = Query(default=False),
    search: str = Query(default=""),
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> BusinessCatalogListResponse:
    return CatalogService(db).list_items(
        access.workspace_id,
        category=category,
        item_type=item_type,
        active_only=active_only,
        search=search,
    )


@router.post("/items", response_model=BusinessCatalogItemOut, status_code=status.HTTP_201_CREATED)
def create_catalog_item(
    payload: BusinessCatalogItemCreateRequest,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:update")),
    db: Session = Depends(get_db),
) -> BusinessCatalogItemOut:
    return CatalogService(db).create_item(
        access.workspace_id,
        payload,
        actor=access.user,
        ip_address=get_client_ip(request),
    )


@router.patch("/items/{item_id}", response_model=BusinessCatalogItemOut)
def update_catalog_item(
    item_id: str,
    payload: BusinessCatalogItemUpdateRequest,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:update")),
    db: Session = Depends(get_db),
) -> BusinessCatalogItemOut:
    return CatalogService(db).update_item(
        access.workspace_id,
        item_id,
        payload,
        actor=access.user,
        ip_address=get_client_ip(request),
    )


@router.delete("/items/{item_id}", response_model=OkResponse)
def delete_catalog_item(
    item_id: str,
    request: Request,
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:update")),
    db: Session = Depends(get_db),
) -> OkResponse:
    CatalogService(db).delete_item(
        access.workspace_id,
        item_id,
        actor=access.user,
        ip_address=get_client_ip(request),
    )
    return OkResponse(ok=True, message="Catalog item deleted.")


@router.post("/upload")
async def upload_catalog_media(
    file: UploadFile = File(...),
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:update")),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    content = await file.read()
    return CatalogService(db).save_media_file(
        access.workspace_id,
        file.filename or "upload.bin",
        content,
    )


@router.get("/media/{workspace_id}/{filename}")
def get_uploaded_media(
    workspace_id: str,
    filename: str,
    db: Session = Depends(get_db),
) -> FileResponse:
    path = CatalogService(db).resolve_media_path(workspace_id, filename)
    return FileResponse(path)


@router.get("/preview", response_model=BusinessCatalogPreviewResponse)
def get_catalog_preview(
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> BusinessCatalogPreviewResponse:
    return CatalogService(db).get_customer_preview(access.workspace_id)


@router.get("/interactive-list")
def get_interactive_list_payload(
    category: Optional[str] = Query(default=None),
    access: WorkspaceAccessContext = Depends(require_workspace_access("workspace:read")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return CatalogService(db).build_whatsapp_interactive_list(
        access.workspace_id, category=category
    )
