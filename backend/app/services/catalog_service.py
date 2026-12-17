from pathlib import Path
import re
import secrets
from typing import Any, Optional

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.models.base import utc_now
from app.models.sales_automation import BusinessCatalogItem
from app.models.user import User
from app.repositories.sales_automation_repo import SalesAutomationRepository
from app.repositories.workspace_repo import WorkspaceRepository
from app.schemas.sales_automation import (
    BusinessCatalogItemCreateRequest,
    BusinessCatalogItemOut,
    BusinessCatalogItemUpdateRequest,
    BusinessCatalogListResponse,
    BusinessCatalogPreviewResponse,
    BusinessProfileOut,
)
from app.services.chatbot_service import ChatbotService

UPLOAD_ROOT = Path(__file__).resolve().parents[2] / "uploads"
ALLOWED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".pdf"}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB


class CatalogService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = SalesAutomationRepository(db)
        self.ws_repo = WorkspaceRepository(db)
        self.chatbot_service = ChatbotService(db)

    def list_items(
        self,
        workspace_id: str,
        *,
        category: Optional[str] = None,
        item_type: Optional[str] = None,
        active_only: bool = False,
        search: str = "",
    ) -> BusinessCatalogListResponse:
        items = self.repo.list_catalog_items(
            workspace_id,
            category=category,
            item_type=item_type,
            active_only=active_only,
            search=search,
        )
        all_items = self.repo.list_catalog_items(workspace_id)
        categories = sorted({it.category for it in all_items if it.category})
        return BusinessCatalogListResponse(
            items=[BusinessCatalogItemOut.model_validate(it) for it in items],
            categories=categories,
            total=len(items),
        )

    def create_item(
        self,
        workspace_id: str,
        payload: BusinessCatalogItemCreateRequest,
        *,
        actor: Optional[User] = None,
        ip_address: str = "0.0.0.0",
    ) -> BusinessCatalogItemOut:
        item = BusinessCatalogItem(
            workspace_id=workspace_id,
            item_type=payload.item_type,
            category=payload.category.strip(),
            name=payload.name.strip(),
            description=payload.description.strip(),
            price_amount=payload.price_amount,
            currency=payload.currency.upper(),
            image_urls=[str(u).strip() for u in payload.image_urls if str(u).strip()],
            brochure_url=payload.brochure_url.strip() if payload.brochure_url else None,
            brochure_filename=payload.brochure_filename.strip() if payload.brochure_filename else None,
            interactive_button_text=payload.interactive_button_text.strip(),
            sort_order=payload.sort_order,
            is_active=payload.is_active,
        )
        self.db.add(item)
        self.db.flush()
        if actor:
            self.ws_repo.record_audit_log(
                workspace_id=workspace_id,
                actor_user_id=actor.id,
                actor_email=actor.email,
                action="CATALOG_ITEM_CREATED",
                resource_type="CATALOG_ITEM",
                resource_id=item.id,
                metadata_json={"name": item.name, "category": item.category},
                ip_address=ip_address,
            )
        self.db.commit()
        self.db.refresh(item)
        return BusinessCatalogItemOut.model_validate(item)

    def update_item(
        self,
        workspace_id: str,
        item_id: str,
        payload: BusinessCatalogItemUpdateRequest,
        *,
        actor: Optional[User] = None,
        ip_address: str = "0.0.0.0",
    ) -> BusinessCatalogItemOut:
        item = self.repo.get_catalog_item(workspace_id, item_id)
        if not item:
            raise AppException(status.HTTP_404_NOT_FOUND, "Catalog item not found", code="NOT_FOUND")
        if payload.item_type is not None:
            item.item_type = payload.item_type
        if payload.category is not None:
            item.category = payload.category.strip()
        if payload.name is not None:
            item.name = payload.name.strip()
        if payload.description is not None:
            item.description = payload.description.strip()
        if payload.price_amount is not None:
            item.price_amount = payload.price_amount
        if payload.currency is not None:
            item.currency = payload.currency.upper()
        if payload.image_urls is not None:
            item.image_urls = [str(u).strip() for u in payload.image_urls if str(u).strip()]
        if payload.brochure_url is not None:
            item.brochure_url = payload.brochure_url.strip() or None
        if payload.brochure_filename is not None:
            item.brochure_filename = payload.brochure_filename.strip() or None
        if payload.interactive_button_text is not None:
            item.interactive_button_text = payload.interactive_button_text.strip()
        if payload.sort_order is not None:
            item.sort_order = payload.sort_order
        if payload.is_active is not None:
            item.is_active = payload.is_active
        item.updated_at = utc_now()
        if actor:
            self.ws_repo.record_audit_log(
                workspace_id=workspace_id,
                actor_user_id=actor.id,
                actor_email=actor.email,
                action="CATALOG_ITEM_UPDATED",
                resource_type="CATALOG_ITEM",
                resource_id=item.id,
                metadata_json={"name": item.name},
                ip_address=ip_address,
            )
        self.db.commit()
        self.db.refresh(item)
        return BusinessCatalogItemOut.model_validate(item)

    def delete_item(
        self,
        workspace_id: str,
        item_id: str,
        *,
        actor: Optional[User] = None,
        ip_address: str = "0.0.0.0",
    ) -> None:
        item = self.repo.get_catalog_item(workspace_id, item_id)
        if not item:
            raise AppException(status.HTTP_404_NOT_FOUND, "Catalog item not found", code="NOT_FOUND")
        if actor:
            self.ws_repo.record_audit_log(
                workspace_id=workspace_id,
                actor_user_id=actor.id,
                actor_email=actor.email,
                action="CATALOG_ITEM_DELETED",
                resource_type="CATALOG_ITEM",
                resource_id=item.id,
                metadata_json={"name": item.name},
                ip_address=ip_address,
            )
        self.db.delete(item)
        self.db.commit()

    def save_media_file(
        self, workspace_id: str, original_filename: str, content: bytes
    ) -> dict[str, str]:
        safe_ws = re.sub(r"[^a-zA-Z0-9_-]", "", workspace_id)
        if not safe_ws:
            raise AppException(status.HTTP_400_BAD_REQUEST, "Invalid workspace ID", code="INVALID_WORKSPACE")
        ext = Path(original_filename or "").suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise AppException(
                status.HTTP_400_BAD_REQUEST,
                f"Unsupported file format. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
                code="UNSUPPORTED_MEDIA_TYPE",
            )
        if len(content) == 0 or len(content) > MAX_UPLOAD_BYTES:
            raise AppException(
                status.HTTP_400_BAD_REQUEST,
                "File must be non-empty and under 5 MB.",
                code="INVALID_FILE_SIZE",
            )

        target_dir = UPLOAD_ROOT / safe_ws
        target_dir.mkdir(parents=True, exist_ok=True)
        stored_name = f"media_{secrets.token_hex(10)}{ext}"
        dest = (target_dir / stored_name).resolve()
        if target_dir.resolve() not in dest.parents:
            raise AppException(status.HTTP_400_BAD_REQUEST, "Invalid file path", code="INVALID_PATH")
        dest.write_bytes(content)

        return {
            "filename": Path(original_filename).name,
            "stored_name": stored_name,
            "url": f"/api/v1/catalog/media/{safe_ws}/{stored_name}",
            "media_kind": "BROCHURE" if ext == ".pdf" else "IMAGE",
        }

    def resolve_media_path(self, workspace_id: str, filename: str) -> Path:
        safe_ws = re.sub(r"[^a-zA-Z0-9_-]", "", workspace_id)
        safe_name = Path(filename).name
        target_dir = (UPLOAD_ROOT / safe_ws).resolve()
        candidate = (target_dir / safe_name).resolve()
        if target_dir not in candidate.parents or not candidate.is_file():
            raise AppException(status.HTTP_404_NOT_FOUND, "Media file not found", code="NOT_FOUND")
        return candidate

    def build_whatsapp_interactive_list(
        self, workspace_id: str, category: Optional[str] = None
    ) -> dict[str, Any]:
        items = self.repo.list_catalog_items(workspace_id, category=category, active_only=True)
        ws = self.ws_repo.get_workspace_by_id(workspace_id)
        business_name = ws.name if ws else "Our Catalog"

        rows = []
        for it in items[:10]:  # WhatsApp interactive lists support up to 10 rows total
            price_label = (
                f"{it.currency} {it.price_amount}"
                if it.price_amount is not None
                else it.category
            )
            rows.append(
                {
                    "id": f"catalog_item:{it.id}",
                    "title": it.name[:24],
                    "description": f"{price_label} · {it.description[:45]}".strip(" ·")[:72],
                }
            )

        return {
            "type": "list",
            "header": {"type": "text", "text": f"{business_name[:50]} Catalog"},
            "body": {
                "text": "Browse our products and services below. Tap an item to view details, pricing, or request a demo."
            },
            "footer": {"text": "Powered by VSW Engage AI"},
            "action": {
                "button": "View Catalog",
                "sections": [
                    {
                        "title": (category or "Featured Offerings")[:24],
                        "rows": rows,
                    }
                ],
            },
        }

    def get_customer_preview(self, workspace_id: str) -> BusinessCatalogPreviewResponse:
        ws = self.ws_repo.get_workspace_by_id(workspace_id)
        if not ws:
            raise AppException(status.HTTP_404_NOT_FOUND, "Workspace not found", code="NOT_FOUND")
        config = self.chatbot_service.get_or_create_config(workspace_id)
        items = self.repo.list_catalog_items(workspace_id, active_only=True)
        categories = sorted({it.category for it in items if it.category})

        return BusinessCatalogPreviewResponse(
            profile=BusinessProfileOut(
                business_name=ws.name,
                business_address=config.business_address,
                google_maps_url=config.google_maps_url,
                website_url=config.website_url,
                social_links=config.social_links or {},
            ),
            categories=categories,
            items=[BusinessCatalogItemOut.model_validate(it) for it in items],
            whatsapp_interactive_preview=self.build_whatsapp_interactive_list(workspace_id),
        )
