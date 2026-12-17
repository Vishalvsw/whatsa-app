from datetime import date, datetime, timedelta
import re
import time
from typing import Any, Optional
import uuid

import httpx
from fastapi import status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppException
from app.core.logging import get_logger
from app.core.security import (
    decrypt_secret,
    encrypt_secret,
    mask_secret,
    verify_meta_signature,
)
from app.models.base import utc_now
from app.models.crm import Conversation, Message, SuppressionEntry
from app.models.operations import (
    BulkSendRun,
    CreditTransaction,
    KnowledgeDocument,
    WhatsAppAccount,
)
from app.models.user import User
from app.repositories.crm_repo import CrmRepository
from app.repositories.operations_repo import OperationsRepository
from app.repositories.sales_automation_repo import SalesAutomationRepository
from app.repositories.workspace_repo import WorkspaceRepository
from app.schemas.operations import (
    BulkEnqueueRequest,
    BulkRunListResponse,
    BulkRunOut,
    BulkValidateRequest,
    BulkValidateResponse,
    CampaignChatRequest,
    CampaignChatResponse,
    CreditBalanceResponse,
    CreditTopUpRequest,
    CreditTransactionOut,
    KnowledgeDocCreateRequest,
    KnowledgeDocListResponse,
    KnowledgeDocOut,
    SupportTestRequest,
    SupportTestResponse,
    WebhookProcessResponse,
    WhatsAppAccountOut,
    WhatsAppAccountUpsertRequest,
    WhatsAppTestResponse,
)
from app.schemas.sales_automation import (
    AppointmentCreateRequest,
    LeadQualificationAnswerCreateRequest,
)
from app.services.appointment_service import AppointmentService
from app.services.chatbot_service import ChatbotService
from app.services.followup_service import FollowUpService
from app.services.lead_service import LeadService

logger = get_logger("app.services.operations")

OPT_OUT_KEYWORDS = {"STOP", "UNSUBSCRIBE", "CANCEL", "END", "QUIT", "OPTOUT", "OPT OUT"}
ESCALATION_KEYWORDS = {"AGENT", "HUMAN", "MANAGER", "COMPLAINT", "REFUND", "HELP"}

_QUALIFICATION_TRIGGER_RE = re.compile(
    r"\b(quote|pricing|enquiry|inquiry|interested|buy|purchase|package|plan|kharidna|get started)\b",
    re.IGNORECASE,
)
_BOOKING_TRIGGER_RE = re.compile(
    r"\b(book demo|book appointment|schedule demo|site visit|consultation|book karna|appointment)\b",
    re.IGNORECASE,
)
_CATALOG_TRIGGER_RE = re.compile(
    r"\b(catalog|catalogue|brochure|products list|services list|menu)\b",
    re.IGNORECASE,
)


def _normalize_webhook_phone(raw: str) -> str:
    digits = re.sub(r"\D", "", raw or "")
    return f"+{digits}" if digits else raw


def _parse_date_from_text(raw: str) -> Optional[date]:
    trimmed = (raw or "").strip().lower()
    today = utc_now().date()
    if "today" in trimmed or "aaj" in trimmed:
        return today
    if "tomorrow" in trimmed or "kal" in trimmed:
        return today + timedelta(days=1)
    iso_match = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", raw or "")
    if iso_match:
        try:
            return date.fromisoformat(iso_match.group(1))
        except ValueError:
            return None
    dmy_match = re.search(r"\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b", raw or "")
    if dmy_match:
        try:
            return date(int(dmy_match.group(3)), int(dmy_match.group(2)), int(dmy_match.group(1)))
        except ValueError:
            return None
    return None


class OperationsService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = OperationsRepository(db)
        self.crm_repo = CrmRepository(db)
        self.ws_repo = WorkspaceRepository(db)

    def _serialize_whatsapp(self, account: WhatsAppAccount) -> WhatsAppAccountOut:
        masked: Optional[str] = None
        if account.encrypted_access_token:
            try:
                plain = decrypt_secret(account.encrypted_access_token)
                masked = mask_secret(plain)
            except AppException:
                masked = "****"
        return WhatsAppAccountOut(
            id=account.id,
            workspace_id=account.workspace_id,
            waba_id=account.waba_id,
            phone_number_id=account.phone_number_id,
            display_phone_number=account.display_phone_number,
            verified_name=account.verified_name,
            mode=account.mode,
            connection_status=account.connection_status,
            has_access_token=bool(account.encrypted_access_token),
            masked_token=masked,
            last_tested_at=account.last_tested_at,
            last_error=account.last_error,
            updated_at=account.updated_at,
        )

    def get_or_create_whatsapp_account(self, workspace_id: str) -> WhatsAppAccountOut:
        account = self.repo.get_whatsapp_account(workspace_id)
        if not account:
            account = WhatsAppAccount(workspace_id=workspace_id)
            self.db.add(account)
            self.db.commit()
            self.db.refresh(account)
        return self._serialize_whatsapp(account)

    def upsert_whatsapp_account(
        self, workspace_id: str, payload: WhatsAppAccountUpsertRequest
    ) -> WhatsAppAccountOut:
        account = self.repo.get_whatsapp_account(workspace_id)
        if not account:
            account = WhatsAppAccount(workspace_id=workspace_id)
            self.db.add(account)

        account.waba_id = payload.waba_id.strip()
        account.phone_number_id = payload.phone_number_id.strip()
        account.display_phone_number = payload.display_phone_number.strip()
        account.verified_name = payload.verified_name.strip()
        account.mode = payload.mode
        if payload.access_token is not None and payload.access_token.strip():
            account.encrypted_access_token = encrypt_secret(payload.access_token.strip())

        if payload.mode == "MOCK":
            account.connection_status = "MOCK_ACTIVE"
            account.last_error = None
        else:
            account.connection_status = (
                "PENDING_TEST" if account.encrypted_access_token else "MISSING_TOKEN"
            )
            account.last_error = None

        account.updated_at = utc_now()
        self.db.commit()
        self.db.refresh(account)
        return self._serialize_whatsapp(account)

    def test_whatsapp_connection(self, workspace_id: str) -> WhatsAppTestResponse:
        account = self.repo.get_whatsapp_account(workspace_id)
        if not account:
            account = WhatsAppAccount(workspace_id=workspace_id)
            self.db.add(account)
            self.db.flush()

        now = utc_now()
        account.last_tested_at = now

        if account.mode == "MOCK":
            account.connection_status = "MOCK_ACTIVE"
            account.last_error = None
            account.updated_at = now
            self.db.commit()
            self.db.refresh(account)
            return WhatsAppTestResponse(
                ok=True,
                mode="MOCK",
                connection_status="MOCK_ACTIVE",
                message="Mock WhatsApp Cloud sandbox connection verified.",
                account=self._serialize_whatsapp(account),
            )

        if not account.phone_number_id or not account.encrypted_access_token:
            account.connection_status = "ERROR"
            account.last_error = "Phone Number ID and Access Token are required for LIVE mode."
            account.updated_at = now
            self.db.commit()
            self.db.refresh(account)
            return WhatsAppTestResponse(
                ok=False,
                mode="LIVE",
                connection_status="ERROR",
                message=account.last_error,
                account=self._serialize_whatsapp(account),
            )

        token = decrypt_secret(account.encrypted_access_token)
        url = f"https://graph.facebook.com/v21.0/{account.phone_number_id}"
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.get(
                    url,
                    params={"fields": "verified_name,display_phone_number"},
                    headers={"Authorization": f"Bearer {token}"},
                )
            if resp.status_code == 200:
                data = resp.json()
                account.verified_name = data.get("verified_name") or account.verified_name
                account.display_phone_number = (
                    data.get("display_phone_number") or account.display_phone_number
                )
                account.connection_status = "CONNECTED"
                account.last_error = None
                msg = "Live Meta WhatsApp Cloud API connection verified."
                ok = True
            else:
                account.connection_status = "ERROR"
                account.last_error = f"Meta Graph API returned HTTP {resp.status_code}"
                msg = account.last_error
                ok = False
        except httpx.HTTPError as exc:
            account.connection_status = "ERROR"
            account.last_error = f"Network error reaching Meta Graph API: {type(exc).__name__}"
            msg = account.last_error
            ok = False

        account.updated_at = now
        self.db.commit()
        self.db.refresh(account)
        return WhatsAppTestResponse(
            ok=ok,
            mode="LIVE",
            connection_status=account.connection_status,
            message=msg,
            account=self._serialize_whatsapp(account),
        )

    def verify_meta_webhook_challenge(
        self,
        hub_mode: Optional[str],
        hub_verify_token: Optional[str],
        hub_challenge: Optional[str],
    ) -> str:
        settings = get_settings()
        expected = settings.meta_webhook_verify_token.strip()
        if not expected:
            raise AppException(
                status.HTTP_503_SERVICE_UNAVAILABLE,
                "META_WEBHOOK_VERIFY_TOKEN is not configured.",
                code="WEBHOOK_VERIFY_NOT_CONFIGURED",
            )
        if hub_mode == "subscribe" and hub_verify_token == expected and hub_challenge is not None:
            return hub_challenge
        raise AppException(
            status.HTTP_403_FORBIDDEN,
            "Webhook verification failed.",
            code="WEBHOOK_VERIFY_FAILED",
        )

    def send_whatsapp_outbound(
        self,
        account: Optional[WhatsAppAccount],
        to_phone: str,
        body: str,
        *,
        template_name: Optional[str] = None,
        template_language: str = "en",
        interactive_buttons: Optional[list[dict[str, str]]] = None,
        interactive_list: Optional[dict[str, Any]] = None,
        document_url: Optional[str] = None,
        document_filename: Optional[str] = None,
        image_url: Optional[str] = None,
    ) -> dict[str, Any]:
        clean_phone = re.sub(r"[^\d]", "", to_phone or "")
        stored_interactive: Optional[dict[str, Any]] = None
        msg_type = "TEXT"

        if template_name:
            msg_type = "TEMPLATE"
            wa_payload: dict[str, Any] = {
                "messaging_product": "whatsapp",
                "to": clean_phone,
                "type": "template",
                "template": {
                    "name": template_name,
                    "language": {"code": template_language or "en"},
                },
            }
        elif interactive_list:
            msg_type = "INTERACTIVE"
            stored_interactive = interactive_list
            wa_payload = {"messaging_product": "whatsapp", "to": clean_phone, **interactive_list}
        elif interactive_buttons:
            msg_type = "INTERACTIVE"
            interactive_obj = {
                "type": "interactive",
                "interactive": {
                    "type": "button",
                    "body": {"text": body[:1024]},
                    "action": {
                        "buttons": [
                            {
                                "type": "reply",
                                "reply": {
                                    "id": str(btn.get("id", f"btn_{idx}"))[:256],
                                    "title": str(btn.get("title", "Option"))[:20],
                                },
                            }
                            for idx, btn in enumerate(interactive_buttons[:3])
                        ]
                    },
                },
            }
            stored_interactive = interactive_obj
            wa_payload = {"messaging_product": "whatsapp", "to": clean_phone, **interactive_obj}
        elif document_url:
            msg_type = "DOCUMENT"
            wa_payload = {
                "messaging_product": "whatsapp",
                "to": clean_phone,
                "type": "document",
                "document": {
                    "link": document_url,
                    "caption": body[:1024],
                    "filename": document_filename or "brochure.pdf",
                },
            }
        elif image_url:
            msg_type = "IMAGE"
            wa_payload = {
                "messaging_product": "whatsapp",
                "to": clean_phone,
                "type": "image",
                "image": {"link": image_url, "caption": body[:1024]},
            }
        else:
            wa_payload = {
                "messaging_product": "whatsapp",
                "to": clean_phone,
                "type": "text",
                "text": {"body": body},
            }

        is_live = (
            account is not None
            and account.mode == "LIVE"
            and bool(account.phone_number_id)
            and bool(account.encrypted_access_token)
        )
        if not is_live:
            return {
                "ok": True,
                "meta_message_id": f"wamid.mock_{uuid.uuid4().hex[:10]}",
                "interactive_payload": stored_interactive,
                "message_type": msg_type,
                "error": None,
            }

        assert account is not None and account.encrypted_access_token is not None
        token = decrypt_secret(account.encrypted_access_token)
        url = f"https://graph.facebook.com/v21.0/{account.phone_number_id}/messages"
        last_error = "Meta Graph API dispatch failure"
        max_attempts = 3

        for attempt in range(1, max_attempts + 1):
            try:
                with httpx.Client(timeout=10.0) as client:
                    resp = client.post(
                        url,
                        headers={
                            "Authorization": f"Bearer {token}",
                            "Content-Type": "application/json",
                        },
                        json=wa_payload,
                    )
                if 200 <= resp.status_code < 300:
                    data = resp.json()
                    messages = data.get("messages") or []
                    msg_id = str(messages[0].get("id")) if messages and messages[0].get("id") else None
                    if msg_id:
                        return {
                            "ok": True,
                            "meta_message_id": msg_id,
                            "interactive_payload": stored_interactive,
                            "message_type": msg_type,
                            "error": None,
                        }
                    last_error = "Meta Graph API response missing message ID"
                    return {
                        "ok": False,
                        "meta_message_id": None,
                        "interactive_payload": stored_interactive,
                        "message_type": msg_type,
                        "error": last_error,
                    }

                last_error = f"Meta Graph API returned HTTP {resp.status_code}"
                if (resp.status_code == 429 or resp.status_code >= 500) and attempt < max_attempts:
                    time.sleep(0.15 * attempt)
                    continue
                return {
                    "ok": False,
                    "meta_message_id": None,
                    "interactive_payload": stored_interactive,
                    "message_type": msg_type,
                    "error": last_error,
                }
            except httpx.HTTPError as exc:
                last_error = f"Network error: {type(exc).__name__}"
                if attempt < max_attempts:
                    time.sleep(0.15 * attempt)
                    continue

        return {
            "ok": False,
            "meta_message_id": None,
            "interactive_payload": stored_interactive,
            "message_type": msg_type,
            "error": last_error,
        }

    def _build_catalog_interactive_list(
        self, workspace_id: str, sales_repo: SalesAutomationRepository
    ) -> Optional[dict[str, Any]]:
        items = sales_repo.list_catalog_items(workspace_id, active_only=True)
        if not items:
            return None
        rows = []
        for item in items[:10]:
            price_label = (
                f"{item.currency} {item.price_amount}"
                if item.price_amount is not None
                else "Custom quote"
            )
            rows.append(
                {
                    "id": f"cat_{item.id}"[:200],
                    "title": item.name[:24],
                    "description": f"{item.category} · {price_label} · {item.description}"[:72],
                }
            )
        return {
            "type": "interactive",
            "interactive": {
                "type": "list",
                "header": {"type": "text", "text": "Product & Service Catalog"},
                "body": {"text": "Browse our live catalog below. Reply with an item name or tap an option."},
                "action": {
                    "button": "View Catalog",
                    "sections": [{"title": "Featured Offerings", "rows": rows}],
                },
            },
        }

    def _next_booking_dates(
        self,
        workspace_id: str,
        appt_svc: AppointmentService,
        appointment_type: Optional[str] = None,
        count: int = 2,
    ) -> list[str]:
        found: list[str] = []
        today = utc_now().date()
        for offset in range(1, 11):
            if len(found) >= count:
                break
            candidate = today + timedelta(days=offset)
            slots_resp = appt_svc.get_available_slots(workspace_id, candidate, appointment_type)
            if any(s.is_available for s in slots_resp.slots):
                found.append(candidate.isoformat())
        return found

    def _dispatch_webhook_reply(
        self,
        workspace_id: str,
        conv: Conversation,
        account: Optional[WhatsAppAccount],
        body: str,
        now: datetime,
        inbound_started_at: datetime,
        *,
        sender_name: str = "AI Assistant",
        interactive_buttons: Optional[list[dict[str, str]]] = None,
        interactive_list: Optional[dict[str, Any]] = None,
    ) -> None:
        dispatch = self.send_whatsapp_outbound(
            account,
            conv.contact_phone,
            body,
            interactive_buttons=interactive_buttons,
            interactive_list=interactive_list,
        )
        reply_ts = utc_now()
        if conv.first_response_seconds is None:
            elapsed = max(1, int((reply_ts - inbound_started_at).total_seconds()) or 1)
            conv.first_response_seconds = elapsed

        self.db.add(
            Message(
                workspace_id=workspace_id,
                conversation_id=conv.id,
                direction="OUTBOUND",
                sender_type="AI_RECEPTIONIST",
                sender_name=sender_name,
                body=body,
                message_type=dispatch["message_type"],
                interactive_payload=dispatch["interactive_payload"],
                meta_message_id=dispatch["meta_message_id"],
                delivery_status="SENT" if dispatch["ok"] else "FAILED",
                created_at=now,
            )
        )
        for rule in self.crm_repo.list_automations(workspace_id):
            if rule.enabled and rule.action_type == "AI_REPLY":
                rule.execution_count += 1
                rule.last_triggered_at = now
                break

    def process_meta_webhook(
        self,
        raw_body: bytes,
        payload: dict[str, Any],
        signature_header: Optional[str],
        fallback_workspace_id: Optional[str] = None,
    ) -> WebhookProcessResponse:
        settings = get_settings()
        app_secret = settings.meta_app_secret.strip()
        if app_secret and not verify_meta_signature(raw_body, signature_header, app_secret):
            raise AppException(
                status.HTTP_401_UNAUTHORIZED,
                "Invalid Meta webhook signature.",
                code="INVALID_WEBHOOK_SIGNATURE",
            )

        processed_messages = 0
        opt_outs_recorded = 0
        status_updates = 0
        now = utc_now()

        sales_repo = SalesAutomationRepository(self.db)
        chatbot_svc = ChatbotService(self.db)
        lead_svc = LeadService(self.db)
        appt_svc = AppointmentService(self.db)
        followup_svc = FollowUpService(self.db)

        for entry in payload.get("entry") or []:
            for change in entry.get("changes") or []:
                value = change.get("value") or {}
                metadata = value.get("metadata") or {}
                phone_number_id = str(metadata.get("phone_number_id") or "").strip()

                workspace_id: Optional[str] = None
                acct: Optional[WhatsAppAccount] = None
                if phone_number_id:
                    acct = self.repo.get_whatsapp_account_by_phone_id(phone_number_id)
                    if acct:
                        workspace_id = acct.workspace_id
                if not workspace_id and fallback_workspace_id:
                    if self.ws_repo.get_workspace_by_id(fallback_workspace_id):
                        workspace_id = fallback_workspace_id
                        acct = self.repo.get_whatsapp_account(workspace_id)

                if not workspace_id:
                    continue

                contact_names: dict[str, str] = {}
                for c_item in value.get("contacts") or []:
                    wa_id = str(c_item.get("wa_id") or "")
                    profile_name = str((c_item.get("profile") or {}).get("name") or "").strip()
                    if wa_id and profile_name:
                        contact_names[_normalize_webhook_phone(wa_id)] = profile_name

                for msg_item in value.get("messages") or []:
                    from_raw = str(msg_item.get("from") or "")
                    phone_e164 = _normalize_webhook_phone(from_raw)
                    interactive = msg_item.get("interactive") or {}
                    btn_reply = interactive.get("button_reply") or {}
                    list_reply = interactive.get("list_reply") or {}
                    body_text = (
                        (msg_item.get("text") or {}).get("body")
                        or (msg_item.get("button") or {}).get("text")
                        or btn_reply.get("title")
                        or btn_reply.get("id")
                        or list_reply.get("title")
                        or list_reply.get("id")
                        or ""
                    ).strip()
                    if not phone_e164 or not body_text:
                        continue

                    processed_messages += 1
                    upper_body = body_text.upper().strip()
                    lower_body = body_text.lower().strip()
                    incoming_meta_id = str(msg_item.get("id") or "").strip() or None

                    # Module 5: Automatic Contact Saving & phone normalization
                    matched_contact = followup_svc.auto_upsert_inbound_contact(
                        workspace_id,
                        phone_raw=phone_e164,
                        full_name=contact_names.get(phone_e164),
                    )
                    display_name = (
                        matched_contact.full_name
                        or contact_names.get(phone_e164)
                        or phone_e164
                    )

                    # Find or create conversation for this contact phone
                    convs = self.crm_repo.list_conversations(workspace_id)
                    conv = next((c for c in convs if c.contact_phone == phone_e164), None)
                    is_first_message = conv is None
                    if not conv:
                        conv = Conversation(
                            workspace_id=workspace_id,
                            contact_id=matched_contact.id,
                            contact_name=display_name,
                            contact_phone=phone_e164,
                            category=matched_contact.target_category or "GENERAL",
                            status="AI_ACTIVE",
                            unread_count=0,
                            fallback_count=0,
                            qualification_step=0,
                            last_message_at=now,
                            window_expires_at=now + timedelta(hours=24),
                        )
                        self.db.add(conv)
                        self.db.flush()
                    else:
                        conv.contact_id = matched_contact.id

                    self.db.add(
                        Message(
                            workspace_id=workspace_id,
                            conversation_id=conv.id,
                            direction="INBOUND",
                            sender_type="CUSTOMER",
                            sender_name=display_name,
                            body=body_text,
                            message_type="INTERACTIVE" if (btn_reply or list_reply) else "TEXT",
                            meta_message_id=incoming_meta_id,
                            delivery_status="DELIVERED",
                            created_at=now,
                        )
                    )
                    conv.last_message_at = now
                    conv.window_expires_at = now + timedelta(hours=24)
                    conv.unread_count += 1
                    conv.updated_at = now

                    # Compliance: Opt-Out keywords
                    if upper_body in OPT_OUT_KEYWORDS:
                        opt_outs_recorded += 1
                        if not self.crm_repo.get_suppression_by_phone(workspace_id, phone_e164):
                            self.db.add(
                                SuppressionEntry(
                                    workspace_id=workspace_id,
                                    phone_e164=phone_e164,
                                    reason="Inbound WhatsApp opt-out keyword",
                                    source="INBOUND_OPT_OUT",
                                    keyword_matched=upper_body[:40],
                                )
                            )
                        matched_contact.is_suppressed = True
                        matched_contact.consent_status = "WITHDRAWN"
                        matched_contact.updated_at = now
                        conv.status = "RESOLVED"
                        conv.booking_state = None
                        conv.qualification_flow_id = None
                        conv.qualification_step = 0
                        self.db.add(
                            Message(
                                workspace_id=workspace_id,
                                conversation_id=conv.id,
                                direction="OUTBOUND",
                                sender_type="SYSTEM",
                                sender_name="Compliance Engine",
                                body="You have been unsubscribed and will no longer receive promotional messages.",
                                delivery_status="SENT",
                                created_at=now,
                            )
                        )
                        continue

                    if conv.status == "HUMAN_ACTIVE":
                        continue

                    # Check explicit ESCALATE_HUMAN automation rules
                    rules = [r for r in self.crm_repo.list_automations(workspace_id) if r.enabled]
                    escalate_rule = next(
                        (
                            r
                            for r in rules
                            if r.action_type == "ESCALATE_HUMAN"
                            and (
                                r.trigger_type == "INBOUND_MESSAGE"
                                or any(str(kw).upper() in upper_body for kw in (r.keywords or []))
                            )
                        ),
                        None,
                    )
                    chatbot_cfg = chatbot_svc.get_or_create_config(workspace_id)
                    if escalate_rule:
                        escalate_rule.execution_count += 1
                        escalate_rule.last_triggered_at = now
                        conv.status = "NEEDS_HUMAN"
                        self._dispatch_webhook_reply(
                            workspace_id,
                            conv,
                            acct,
                            chatbot_cfg.handover_message,
                            now,
                            now,
                            sender_name="AI Handover",
                        )
                        continue

                    if not chatbot_cfg.enabled:
                        continue

                    # 1. Explicit handover keywords in ChatbotConfig
                    if chatbot_cfg.handover_enabled and any(
                        re.search(rf"\b{re.escape(str(kw).strip().lower())}\b", lower_body)
                        for kw in (chatbot_cfg.handover_keywords or [])
                        if str(kw).strip()
                    ):
                        conv.status = "NEEDS_HUMAN"
                        self._dispatch_webhook_reply(
                            workspace_id,
                            conv,
                            acct,
                            chatbot_cfg.handover_message,
                            now,
                            now,
                            sender_name="AI Handover",
                        )
                        continue

                    # 2. Module 2: Interactive Business Catalog request
                    if _CATALOG_TRIGGER_RE.search(body_text):
                        catalog_list = self._build_catalog_interactive_list(workspace_id, sales_repo)
                        if catalog_list:
                            self._dispatch_webhook_reply(
                                workspace_id,
                                conv,
                                acct,
                                "Here is our live product and service catalog. Tap an option below for details or to book a demo.",
                                now,
                                now,
                                interactive_list=catalog_list,
                            )
                            continue

                    # 3. Module 4: WhatsApp Appointment Booking State Machine
                    booking_state = dict(conv.booking_state) if conv.booking_state else None
                    if booking_state is not None or _BOOKING_TRIGGER_RE.search(body_text):
                        if booking_state is None:
                            conv.booking_state = {"stage": "ASK_TYPE"}
                            self._dispatch_webhook_reply(
                                workspace_id,
                                conv,
                                acct,
                                f"Great {display_name}! What type of session would you like to book?",
                                now,
                                now,
                                interactive_buttons=[
                                    {"id": "book_DEMO", "title": "Product Demo"},
                                    {"id": "book_CONSULTATION", "title": "Consultation"},
                                    {"id": "book_SITE_VISIT", "title": "Site Visit"},
                                ],
                            )
                        elif booking_state.get("stage") == "ASK_TYPE":
                            chosen_type = (
                                "SITE_VISIT"
                                if "site" in lower_body
                                else ("CONSULTATION" if "consult" in lower_body else "DEMO")
                            )
                            booking_state["appointment_type"] = chosen_type
                            booking_state["stage"] = "ASK_DATE"
                            conv.booking_state = booking_state
                            suggested = self._next_booking_dates(workspace_id, appt_svc, chosen_type, 2)
                            self._dispatch_webhook_reply(
                                workspace_id,
                                conv,
                                acct,
                                f"Which date works best for your {chosen_type.replace('_', ' ').lower()}? Reply with YYYY-MM-DD (e.g., {suggested[0] if suggested else now.date().isoformat()}).",
                                now,
                                now,
                                interactive_buttons=[{"id": f"date_{d}", "title": d} for d in suggested] or None,
                            )
                        elif booking_state.get("stage") == "ASK_DATE":
                            parsed_dt = _parse_date_from_text(body_text)
                            if not parsed_dt:
                                fallback_dates = self._next_booking_dates(
                                    workspace_id, appt_svc, booking_state.get("appointment_type"), 1
                                )
                                parsed_dt = date.fromisoformat(fallback_dates[0]) if fallback_dates else None
                            if not parsed_dt:
                                self._dispatch_webhook_reply(
                                    workspace_id,
                                    conv,
                                    acct,
                                    "Please enter a valid date in YYYY-MM-DD format.",
                                    now,
                                    now,
                                )
                            else:
                                slots_resp = appt_svc.get_available_slots(
                                    workspace_id, parsed_dt, booking_state.get("appointment_type")
                                )
                                open_slots = [s for s in slots_resp.slots if s.is_available]
                                if not open_slots:
                                    self._dispatch_webhook_reply(
                                        workspace_id,
                                        conv,
                                        acct,
                                        f"No free slots are available on {parsed_dt.isoformat()}. Please share another date.",
                                        now,
                                        now,
                                    )
                                else:
                                    booking_state["scheduled_date"] = parsed_dt.isoformat()
                                    booking_state["stage"] = "ASK_SLOT"
                                    conv.booking_state = booking_state
                                    slot_labels = ", ".join(s.start_time for s in open_slots[:6])
                                    self._dispatch_webhook_reply(
                                        workspace_id,
                                        conv,
                                        acct,
                                        f"Available slots on {parsed_dt.isoformat()}: {slot_labels}. Tap or reply with a time slot:",
                                        now,
                                        now,
                                        interactive_buttons=[
                                            {"id": f"slot_{s.start_time}", "title": s.start_time}
                                            for s in open_slots[:3]
                                        ],
                                    )
                        elif booking_state.get("stage") == "ASK_SLOT":
                            chosen_date = date.fromisoformat(
                                str(booking_state.get("scheduled_date") or now.date().isoformat())
                            )
                            slots_resp = appt_svc.get_available_slots(
                                workspace_id, chosen_date, booking_state.get("appointment_type")
                            )
                            open_slots = [s for s in slots_resp.slots if s.is_available]
                            time_match = re.search(r"\b(\d{1,2}:\d{2})\b", body_text)
                            matched_slot = None
                            if time_match:
                                norm_t = time_match.group(1).zfill(5)
                                matched_slot = next((s for s in open_slots if s.start_time == norm_t), None)
                            elif open_slots and "slot_" in lower_body:
                                matched_slot = open_slots[0]

                            if not matched_slot:
                                avail_labels = ", ".join(s.start_time for s in open_slots[:5]) or "None"
                                self._dispatch_webhook_reply(
                                    workspace_id,
                                    conv,
                                    acct,
                                    f"That slot is unavailable on {chosen_date.isoformat()}. Open times: {avail_labels}",
                                    now,
                                    now,
                                )
                            else:
                                booking_state["start_time"] = matched_slot.start_time
                                booking_state["stage"] = "ASK_PURPOSE"
                                conv.booking_state = booking_state
                                self._dispatch_webhook_reply(
                                    workspace_id,
                                    conv,
                                    acct,
                                    f"Got it ({chosen_date.isoformat()} at {matched_slot.start_time}). Briefly share the purpose or agenda:",
                                    now,
                                    now,
                                )
                        elif booking_state.get("stage") == "ASK_PURPOSE":
                            b_date = date.fromisoformat(
                                str(booking_state.get("scheduled_date") or now.date().isoformat())
                            )
                            b_time = str(booking_state.get("start_time") or "10:00")
                            b_type = str(booking_state.get("appointment_type") or "DEMO")
                            try:
                                appt = appt_svc.create_appointment(
                                    workspace_id,
                                    AppointmentCreateRequest(
                                        contact_id=matched_contact.id,
                                        conversation_id=conv.id,
                                        customer_name=display_name,
                                        customer_phone=phone_e164,
                                        appointment_type=b_type,
                                        purpose=body_text,
                                        scheduled_date=b_date,
                                        start_time=b_time,
                                        booking_source="WHATSAPP",
                                    ),
                                )
                                conv.booking_state = None
                                self._dispatch_webhook_reply(
                                    workspace_id,
                                    conv,
                                    acct,
                                    f"Confirmed! Your {b_type.replace('_', ' ')} is booked for {appt.scheduled_date.isoformat()} at {appt.start_time} ({appt.end_time}).",
                                    now,
                                    now,
                                )
                            except AppException as exc:
                                if exc.code == "SLOT_DOUBLE_BOOKED":
                                    booking_state["stage"] = "ASK_SLOT"
                                    conv.booking_state = booking_state
                                    self._dispatch_webhook_reply(
                                        workspace_id,
                                        conv,
                                        acct,
                                        f"Sorry, {b_time} on {b_date.isoformat()} was just taken. Please pick another time.",
                                        now,
                                        now,
                                    )
                                else:
                                    conv.booking_state = None
                                    self._dispatch_webhook_reply(
                                        workspace_id,
                                        conv,
                                        acct,
                                        exc.detail,
                                        now,
                                        now,
                                    )
                        continue

                    # 4. Module 3: Smart Lead Qualification Flow
                    active_flow = sales_repo.get_active_qualification_flow(workspace_id)
                    if not active_flow and _QUALIFICATION_TRIGGER_RE.search(body_text):
                        active_flow = lead_svc.ensure_default_flow(workspace_id)

                    if active_flow and (
                        conv.qualification_flow_id or _QUALIFICATION_TRIGGER_RE.search(body_text)
                    ):
                        sorted_qs = sorted(active_flow.questions or [], key=lambda q: int(q.get("order", 0)))
                        if not conv.qualification_flow_id and sorted_qs:
                            conv.qualification_flow_id = active_flow.id
                            conv.qualification_step = 0
                            first_q = sorted_qs[0]
                            opts = list(first_q.get("options") or [])
                            btns = (
                                [
                                    {"id": f"q_{first_q.get('field_key')}_{idx}", "title": str(opt)}
                                    for idx, opt in enumerate(opts[:3])
                                ]
                                if first_q.get("input_type") in {"BUTTON", "LIST", "CHOICE"} and opts
                                else None
                            )
                            self._dispatch_webhook_reply(
                                workspace_id,
                                conv,
                                acct,
                                f"I would love to help! Quick question 1 of {len(sorted_qs)}: {first_q.get('prompt', '')}",
                                now,
                                now,
                                interactive_buttons=btns,
                            )
                        elif conv.qualification_flow_id == active_flow.id and sorted_qs:
                            curr_idx = conv.qualification_step or 0
                            if 0 <= curr_idx < len(sorted_qs):
                                curr_q = sorted_qs[curr_idx]
                                lead_svc.record_answer_and_score(
                                    workspace_id,
                                    LeadQualificationAnswerCreateRequest(
                                        flow_id=active_flow.id,
                                        contact_id=matched_contact.id,
                                        conversation_id=conv.id,
                                        question_key=str(curr_q.get("field_key") or f"q_{curr_idx}"),
                                        question_text=str(curr_q.get("prompt") or ""),
                                        input_type=str(curr_q.get("input_type") or "TEXT"),
                                        answer_text=body_text,
                                        answer_metadata={"source": "whatsapp_inbound"},
                                    ),
                                )
                            next_idx = curr_idx + 1
                            if next_idx < len(sorted_qs):
                                conv.qualification_step = next_idx
                                next_q = sorted_qs[next_idx]
                                opts = list(next_q.get("options") or [])
                                btns = (
                                    [
                                        {"id": f"q_{next_q.get('field_key')}_{idx}", "title": str(opt)}
                                        for idx, opt in enumerate(opts[:3])
                                    ]
                                    if next_q.get("input_type") in {"BUTTON", "LIST", "CHOICE"} and opts
                                    else None
                                )
                                self._dispatch_webhook_reply(
                                    workspace_id,
                                    conv,
                                    acct,
                                    f"Thanks! Question {next_idx + 1} of {len(sorted_qs)}: {next_q.get('prompt', '')}",
                                    now,
                                    now,
                                    interactive_buttons=btns,
                                )
                            else:
                                conv.qualification_flow_id = None
                                conv.qualification_step = 0
                                self._dispatch_webhook_reply(
                                    workspace_id,
                                    conv,
                                    acct,
                                    f"Thank you {display_name}! We have saved your requirements. Reply \"book demo\" anytime to reserve a live demo slot.",
                                    now,
                                    now,
                                    interactive_buttons=[{"id": "book_demo_cta", "title": "Book Demo"}],
                                )
                        continue

                    # 5. Module 1: 24/7 AI Chatbot Reply (EN/HI/Hinglish + KB + Catalog + Hours)
                    bot_reply = chatbot_svc.generate_chatbot_reply(
                        workspace_id,
                        customer_message=body_text,
                        contact_name=display_name,
                        is_first_message=is_first_message,
                        fallback_count=conv.fallback_count,
                        at_time=now,
                    )
                    if bot_reply.get("used_fallback"):
                        conv.fallback_count += 1
                    if bot_reply.get("should_escalate_human"):
                        conv.status = "NEEDS_HUMAN"
                    if bot_reply.get("reply"):
                        self._dispatch_webhook_reply(
                            workspace_id,
                            conv,
                            acct,
                            str(bot_reply["reply"]),
                            now,
                            now,
                        )

                # Process Meta delivery status updates against persisted messages
                for st_item in value.get("statuses") or []:
                    st_val = str(st_item.get("status") or "").strip().upper()
                    if not st_val:
                        continue
                    status_updates += 1
                    meta_msg_id = str(st_item.get("id") or "").strip()
                    mapped_status = st_val if st_val in {"SENT", "DELIVERED", "READ", "FAILED"} else None
                    if meta_msg_id and mapped_status:
                        msg_row = self.db.scalar(
                            select(Message).where(
                                Message.workspace_id == workspace_id,
                                Message.meta_message_id == meta_msg_id,
                            )
                        )
                        if msg_row:
                            msg_row.delivery_status = mapped_status

        self.db.commit()
        return WebhookProcessResponse(
            ok=True,
            processed_messages=processed_messages,
            opt_outs_recorded=opt_outs_recorded,
            status_updates=status_updates,
        )

    def list_knowledge_docs(self, workspace_id: str) -> KnowledgeDocListResponse:
        docs = self.repo.list_knowledge_docs(workspace_id)
        return KnowledgeDocListResponse(
            items=[KnowledgeDocOut.model_validate(d) for d in docs],
            total=len(docs),
        )

    def create_knowledge_doc(
        self, workspace_id: str, payload: KnowledgeDocCreateRequest
    ) -> KnowledgeDocOut:
        doc = KnowledgeDocument(
            workspace_id=workspace_id,
            title=payload.title.strip(),
            doc_type=payload.doc_type,
            content_text=payload.content_text.strip(),
        )
        self.db.add(doc)
        self.db.commit()
        self.db.refresh(doc)
        return KnowledgeDocOut.model_validate(doc)

    def delete_knowledge_doc(self, workspace_id: str, doc_id: str) -> None:
        doc = self.repo.get_knowledge_doc(workspace_id, doc_id)
        if not doc:
            raise AppException(status.HTTP_404_NOT_FOUND, "Knowledge document not found", code="NOT_FOUND")
        self.db.delete(doc)
        self.db.commit()

    def _call_gemini(self, system_prompt: str, user_prompt: str) -> Optional[str]:
        api_key = get_settings().gemini_api_key.strip()
        if not api_key:
            return None
        url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"
        try:
            with httpx.Client(timeout=12.0) as client:
                resp = client.post(
                    url,
                    headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
                    json={
                        "systemInstruction": {"parts": [{"text": system_prompt}]},
                        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                        "generationConfig": {"temperature": 0.4, "maxOutputTokens": 400},
                    },
                )
            if resp.status_code != 200:
                logger.warning("Gemini API returned non-200 status: %s", resp.status_code)
                return None
            data = resp.json()
            candidates = data.get("candidates") or []
            if not candidates:
                return None
            parts = ((candidates[0].get("content") or {}).get("parts")) or []
            text = "".join(str(p.get("text") or "") for p in parts).strip()
            return text or None
        except httpx.HTTPError as exc:
            logger.warning("Gemini API call failed: %s", type(exc).__name__)
            return None

    def generate_campaign_chat(
        self, workspace_id: str, payload: CampaignChatRequest
    ) -> CampaignChatResponse:
        ws = self.ws_repo.get_workspace_by_id(workspace_id)
        business_name = ws.name if ws else "our business"
        docs = self.repo.list_knowledge_docs(workspace_id)
        context_snippet = "\n".join(f"- {d.title}: {d.content_text[:300]}" for d in docs[:4])

        slug = re.sub(r"[^a-z0-9]+", "_", payload.target_category.lower()).strip("_") or "general"
        suggested_name = f"{slug}_engagement_offer"
        fallback_body = (
            f"Hi {{{{1}}}}, {business_name} has an update tailored for {payload.target_category.title()}: "
            f"{payload.prompt.strip()[:180]}. Reply YES to learn more or STOP to opt out."
        )

        gemini_text = self._call_gemini(
            f"You are a WhatsApp campaign strategist for {business_name}. Ground suggestions in:\n{context_snippet}",
            f"Category: {payload.target_category}\nLanguage: {payload.language}\nGoal: {payload.prompt}",
        )
        if gemini_text:
            return CampaignChatResponse(
                reply=gemini_text,
                suggested_template_name=suggested_name,
                suggested_body=gemini_text[:450],
                grounded_docs_used=min(len(docs), 4),
                provider="GEMINI",
            )

        return CampaignChatResponse(
            reply=(
                f"Prepared a compliant WhatsApp outreach draft for {business_name} "
                f"({payload.target_category}, {payload.language}) using {len(docs)} knowledge doc(s)."
            ),
            suggested_template_name=suggested_name,
            suggested_body=fallback_body,
            grounded_docs_used=min(len(docs), 4),
            provider="DETERMINISTIC_FALLBACK",
        )

    def generate_support_reply(
        self, workspace_id: str, payload: SupportTestRequest
    ) -> SupportTestResponse:
        docs = self.repo.list_knowledge_docs(workspace_id)
        tokens = {
            w.lower()
            for w in re.findall(r"[a-zA-Z0-9]{3,}", payload.customer_message)
        }
        scored: list[tuple[int, KnowledgeDocument]] = []
        for doc in docs:
            haystack = f"{doc.title} {doc.content_text}".lower()
            overlap = sum(1 for tok in tokens if tok in haystack)
            if overlap > 0:
                scored.append((overlap, doc))
        scored.sort(key=lambda item: item[0], reverse=True)
        matched_docs = [item[1] for item in scored[:3]]
        matched_titles = [d.title for d in matched_docs]

        upper_msg = payload.customer_message.upper()
        should_escalate = any(kw in upper_msg for kw in ESCALATION_KEYWORDS)

        context_text = "\n\n".join(f"[{d.title}]\n{d.content_text}" for d in matched_docs)
        gemini_reply = self._call_gemini(
            f"You are a helpful WhatsApp customer receptionist. Ground answers strictly in:\n{context_text or 'No docs provided.'}",
            f"Customer {payload.contact_name} asks: {payload.customer_message}",
        )
        if gemini_reply:
            return SupportTestResponse(
                reply=gemini_reply,
                should_escalate_human=should_escalate,
                matched_doc_titles=matched_titles,
                provider="GEMINI",
            )

        if matched_docs:
            excerpt = matched_docs[0].content_text.strip()[:260]
            reply = f"Hi {payload.contact_name}, based on '{matched_docs[0].title}': {excerpt}"
        elif should_escalate:
            reply = f"Hi {payload.contact_name}, I am connecting you to a team specialist to assist right away."
        else:
            reply = (
                f"Hi {payload.contact_name}, thanks for messaging us! A team member or assistant will follow up on your {payload.target_category.lower()} inquiry shortly."
            )

        return SupportTestResponse(
            reply=reply,
            should_escalate_human=should_escalate,
            matched_doc_titles=matched_titles,
            provider="DETERMINISTIC_FALLBACK",
        )

    def _current_balance(self, workspace_id: str) -> int:
        latest = self.repo.get_latest_credit_transaction(workspace_id)
        return latest.balance_after if latest else 0

    def get_credits(self, workspace_id: str) -> CreditBalanceResponse:
        txs = self.repo.list_credit_transactions(workspace_id)
        balance = txs[0].balance_after if txs else 0
        return CreditBalanceResponse(
            workspace_id=workspace_id,
            balance=balance,
            transactions=[CreditTransactionOut.model_validate(t) for t in txs],
        )

    def top_up_credits(
        self, workspace_id: str, payload: CreditTopUpRequest, actor: User
    ) -> CreditBalanceResponse:
        current = self._current_balance(workspace_id)
        next_balance = current + payload.amount
        tx = CreditTransaction(
            workspace_id=workspace_id,
            tx_type="TOP_UP",
            amount=payload.amount,
            balance_after=next_balance,
            description=payload.description.strip(),
            actor_email=actor.email,
        )
        self.db.add(tx)
        self.db.commit()
        return self.get_credits(workspace_id)

    def validate_bulk_audience(
        self, workspace_id: str, payload: BulkValidateRequest
    ) -> BulkValidateResponse:
        tpl = self.crm_repo.get_template(workspace_id, payload.template_id)
        if not tpl:
            raise AppException(status.HTTP_404_NOT_FOUND, "Template not found", code="TEMPLATE_NOT_FOUND")

        target_cat = payload.target_category or tpl.target_category
        contacts = self.crm_repo.list_contacts(workspace_id)
        if target_cat != "GENERAL":
            contacts = [c for c in contacts if c.target_category == target_cat]

        eligible = 0
        excluded_suppressed = 0
        excluded_no_consent = 0
        excluded_invalid = 0

        for c in contacts:
            if c.is_suppressed:
                excluded_suppressed += 1
            elif c.format_status != "VALID":
                excluded_invalid += 1
            elif c.consent_status != "VERIFIED":
                excluded_no_consent += 1
            else:
                eligible += 1

        balance = self._current_balance(workspace_id)
        tpl_approved = tpl.approval_status == "APPROVED"
        can_enqueue = tpl_approved and eligible > 0 and balance >= eligible

        return BulkValidateResponse(
            template_id=tpl.id,
            template_name=tpl.name,
            template_approved=tpl_approved,
            target_category=target_cat,
            total_contacts=len(contacts),
            eligible_count=eligible,
            excluded_suppressed=excluded_suppressed,
            excluded_no_consent=excluded_no_consent,
            excluded_invalid_format=excluded_invalid,
            estimated_credit_cost=eligible,
            current_credit_balance=balance,
            can_enqueue=can_enqueue,
        )

    def enqueue_bulk_run(
        self, workspace_id: str, payload: BulkEnqueueRequest, actor: User
    ) -> BulkRunOut:
        validation = self.validate_bulk_audience(
            workspace_id,
            BulkValidateRequest(
                template_id=payload.template_id,
                target_category=payload.target_category,
            ),
        )
        if not validation.template_approved:
            raise AppException(
                status.HTTP_409_CONFLICT,
                "Template must be APPROVED before launching a bulk run.",
                code="TEMPLATE_NOT_APPROVED",
            )
        if validation.eligible_count <= 0:
            raise AppException(
                status.HTTP_409_CONFLICT,
                "No eligible verified contacts found for this campaign audience.",
                code="NO_ELIGIBLE_RECIPIENTS",
            )
        if validation.current_credit_balance < validation.eligible_count:
            raise AppException(
                status.HTTP_402_PAYMENT_REQUIRED,
                "Insufficient workspace credits to enqueue this bulk run.",
                code="INSUFFICIENT_CREDITS",
            )

        next_balance = validation.current_credit_balance - validation.eligible_count
        self.db.add(
            CreditTransaction(
                workspace_id=workspace_id,
                tx_type="CAMPAIGN_DEBIT",
                amount=-validation.eligible_count,
                balance_after=next_balance,
                description=f"Bulk campaign run: {payload.campaign_name.strip()}",
                actor_email=actor.email,
            )
        )
        run = BulkSendRun(
            workspace_id=workspace_id,
            campaign_name=payload.campaign_name.strip(),
            template_id=validation.template_id,
            target_category=validation.target_category,
            status="QUEUED",
            total_recipients=validation.eligible_count,
            processed_count=0,
            failed_count=0,
        )
        self.db.add(run)
        self.db.commit()
        self.db.refresh(run)
        return BulkRunOut.model_validate(run)

    def list_bulk_runs(self, workspace_id: str) -> BulkRunListResponse:
        runs = self.repo.list_bulk_runs(workspace_id)
        return BulkRunListResponse(
            items=[BulkRunOut.model_validate(r) for r in runs],
            total=len(runs),
        )

    def get_bulk_run(self, workspace_id: str, run_id: str) -> BulkRunOut:
        run = self.repo.get_bulk_run(workspace_id, run_id)
        if not run:
            raise AppException(status.HTTP_404_NOT_FOUND, "Bulk run not found", code="NOT_FOUND")
        return BulkRunOut.model_validate(run)

    def cancel_bulk_run(
        self, workspace_id: str, run_id: str, actor: User
    ) -> BulkRunOut:
        run = self.repo.get_bulk_run(workspace_id, run_id)
        if not run:
            raise AppException(status.HTTP_404_NOT_FOUND, "Bulk run not found", code="NOT_FOUND")
        if run.status not in {"QUEUED", "RUNNING"}:
            raise AppException(
                status.HTTP_409_CONFLICT,
                f"Bulk run in status {run.status} cannot be cancelled.",
                code="RUN_NOT_CANCELLABLE",
            )

        remaining = max(0, run.total_recipients - run.processed_count)
        if remaining > 0:
            current = self._current_balance(workspace_id)
            self.db.add(
                CreditTransaction(
                    workspace_id=workspace_id,
                    tx_type="REFUND",
                    amount=remaining,
                    balance_after=current + remaining,
                    description=f"Cancelled bulk run refund: {run.campaign_name}",
                    actor_email=actor.email,
                )
            )
        run.status = "CANCELLED"
        run.updated_at = utc_now()
        self.db.commit()
        self.db.refresh(run)
        return BulkRunOut.model_validate(run)

    def process_bulk_run(
        self, workspace_id: str, run_id: str, actor: User
    ) -> BulkRunOut:
        run = self.repo.get_bulk_run(workspace_id, run_id)
        if not run:
            raise AppException(status.HTTP_404_NOT_FOUND, "Bulk run not found", code="NOT_FOUND")
        if run.status != "QUEUED":
            raise AppException(
                status.HTTP_409_CONFLICT,
                f"Bulk run in status {run.status} cannot be processed.",
                code="RUN_NOT_QUEUED",
            )

        tpl = self.crm_repo.get_template(workspace_id, run.template_id)
        if not tpl:
            raise AppException(status.HTTP_404_NOT_FOUND, "Template not found", code="TEMPLATE_NOT_FOUND")

        contacts = self.crm_repo.list_contacts(workspace_id)
        eligible = [
            c
            for c in contacts
            if (run.target_category == "GENERAL" or c.target_category == run.target_category)
            and not c.is_suppressed
            and c.format_status == "VALID"
            and c.consent_status == "VERIFIED"
            and c.phone_e164
        ][: run.total_recipients]

        account = self.repo.get_whatsapp_account(workspace_id)
        is_live = (
            account is not None
            and account.mode == "LIVE"
            and bool(account.phone_number_id)
            and bool(account.encrypted_access_token)
        )

        processed = 0
        failed = 0
        if not is_live:
            processed = len(eligible)
        else:
            token = decrypt_secret(account.encrypted_access_token)  # type: ignore[arg-type]
            url = f"https://graph.facebook.com/v21.0/{account.phone_number_id}/messages"
            try:
                with httpx.Client(timeout=10.0) as client:
                    for contact in eligible:
                        resp = client.post(
                            url,
                            headers={"Authorization": f"Bearer {token}"},
                            json={
                                "messaging_product": "whatsapp",
                                "to": contact.phone_e164,
                                "type": "template",
                                "template": {
                                    "name": tpl.name,
                                    "language": {"code": tpl.language},
                                },
                            },
                        )
                        if 200 <= resp.status_code < 300:
                            processed += 1
                        else:
                            failed += 1
            except httpx.HTTPError:
                failed = len(eligible) - processed

        unprocessed = max(0, run.total_recipients - processed)
        if unprocessed > 0:
            current = self._current_balance(workspace_id)
            self.db.add(
                CreditTransaction(
                    workspace_id=workspace_id,
                    tx_type="REFUND",
                    amount=unprocessed,
                    balance_after=current + unprocessed,
                    description=f"Refund for unsent/failed messages in run: {run.campaign_name}",
                    actor_email=actor.email,
                )
            )

        run.processed_count = processed
        run.failed_count = failed
        run.status = "COMPLETED" if failed == 0 else "PARTIAL_FAILURE"
        run.updated_at = utc_now()
        self.db.commit()
        self.db.refresh(run)
        return BulkRunOut.model_validate(run)
