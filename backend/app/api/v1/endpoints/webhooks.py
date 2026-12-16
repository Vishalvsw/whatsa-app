import json
from typing import Optional

from fastapi import APIRouter, Depends, Header, Query, Request, status
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import AppException
from app.schemas.operations import WebhookProcessResponse
from app.services.operations_service import OperationsService

router = APIRouter(prefix="/webhooks/meta", tags=["Meta Webhooks"])


@router.get("", response_class=PlainTextResponse)
def verify_meta_webhook(
    hub_mode: Optional[str] = Query(default=None, alias="hub.mode"),
    hub_verify_token: Optional[str] = Query(default=None, alias="hub.verify_token"),
    hub_challenge: Optional[str] = Query(default=None, alias="hub.challenge"),
    db: Session = Depends(get_db),
) -> PlainTextResponse:
    challenge = OperationsService(db).verify_meta_webhook_challenge(
        hub_mode=hub_mode,
        hub_verify_token=hub_verify_token,
        hub_challenge=hub_challenge,
    )
    return PlainTextResponse(content=challenge)


@router.post("", response_model=WebhookProcessResponse)
async def receive_meta_webhook(
    request: Request,
    x_hub_signature_256: Optional[str] = Header(default=None, alias="X-Hub-Signature-256"),
    x_workspace_id: Optional[str] = Header(default=None, alias="X-Workspace-Id"),
    db: Session = Depends(get_db),
) -> WebhookProcessResponse:
    raw_body = await request.body()
    try:
        payload = json.loads(raw_body.decode("utf-8") or "{}")
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise AppException(
            status.HTTP_400_BAD_REQUEST,
            "Invalid JSON webhook payload.",
            code="INVALID_JSON",
        ) from exc

    if not isinstance(payload, dict):
        raise AppException(
            status.HTTP_400_BAD_REQUEST,
            "Webhook payload must be a JSON object.",
            code="INVALID_PAYLOAD",
        )

    return OperationsService(db).process_meta_webhook(
        raw_body=raw_body,
        payload=payload,
        signature_header=x_hub_signature_256,
        fallback_workspace_id=x_workspace_id,
    )
