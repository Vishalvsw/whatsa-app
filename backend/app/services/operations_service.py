from datetime import timedelta
import re
from typing import Any, Optional

import httpx
from fastapi import status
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

logger = get_logger("app.services.operations")

OPT_OUT_KEYWORDS = {"STOP", "UNSUBSCRIBE", "CANCEL", "END", "QUIT", "OPTOUT", "OPT OUT"}
ESCALATION_KEYWORDS = {"AGENT", "HUMAN", "MANAGER", "COMPLAINT", "REFUND", "HELP"}


def _normalize_webhook_phone(raw: str) -> str:
    digits = re.sub(r"\D", "", raw or "")
    return f"+{digits}" if digits else raw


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

        for entry in payload.get("entry") or []:
            for change in entry.get("changes") or []:
                value = change.get("value") or {}
                metadata = value.get("metadata") or {}
                phone_number_id = str(metadata.get("phone_number_id") or "").strip()

                workspace_id: Optional[str] = None
                if phone_number_id:
                    acct = self.repo.get_whatsapp_account_by_phone_id(phone_number_id)
                    if acct:
                        workspace_id = acct.workspace_id
                if not workspace_id and fallback_workspace_id:
                    if self.ws_repo.get_workspace_by_id(fallback_workspace_id):
                        workspace_id = fallback_workspace_id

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
                    body_text = (
                        (msg_item.get("text") or {}).get("body")
                        or (msg_item.get("button") or {}).get("text")
                        or ""
                    ).strip()
                    if not phone_e164 or not body_text:
                        continue

                    processed_messages += 1
                    upper_body = body_text.upper().strip()
                    matched_contact = self.crm_repo.get_contact_by_phone(workspace_id, phone_e164)
                    display_name = (
                        (matched_contact.full_name if matched_contact else None)
                        or contact_names.get(phone_e164)
                        or phone_e164
                    )

                    # Find or create open conversation for this contact phone
                    convs = self.crm_repo.list_conversations(workspace_id)
                    conv = next((c for c in convs if c.contact_phone == phone_e164), None)
                    if not conv:
                        conv = Conversation(
                            workspace_id=workspace_id,
                            contact_id=matched_contact.id if matched_contact else None,
                            contact_name=display_name,
                            contact_phone=phone_e164,
                            category=matched_contact.target_category if matched_contact else "GENERAL",
                            status="AI_ACTIVE",
                            unread_count=0,
                            last_message_at=now,
                            window_expires_at=now + timedelta(hours=24),
                        )
                        self.db.add(conv)
                        self.db.flush()

                    self.db.add(
                        Message(
                            workspace_id=workspace_id,
                            conversation_id=conv.id,
                            direction="INBOUND",
                            sender_type="CUSTOMER",
                            sender_name=display_name,
                            body=body_text,
                            delivery_status="DELIVERED",
                            created_at=now,
                        )
                    )
                    conv.last_message_at = now
                    conv.window_expires_at = now + timedelta(hours=24)
                    conv.unread_count += 1
                    conv.updated_at = now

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
                        if matched_contact:
                            matched_contact.is_suppressed = True
                            matched_contact.consent_status = "WITHDRAWN"
                            matched_contact.updated_at = now
                        conv.status = "RESOLVED"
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

                    # Evaluate automation rules for active non-opt-out inbound messages
                    rules = [r for r in self.crm_repo.list_automations(workspace_id) if r.enabled]
                    for rule in rules:
                        matched = False
                        if rule.trigger_type == "INBOUND_MESSAGE":
                            matched = True
                        elif rule.trigger_type == "KEYWORD":
                            matched = any(kw in upper_body for kw in (rule.keywords or []))
                        if not matched:
                            continue

                        rule.execution_count += 1
                        rule.last_triggered_at = now
                        if rule.action_type == "ESCALATE_HUMAN":
                            conv.status = "NEEDS_HUMAN"
                        elif rule.action_type == "AI_REPLY" and conv.status == "AI_ACTIVE":
                            support_reply = self.generate_support_reply(
                                workspace_id,
                                SupportTestRequest(
                                    customer_message=body_text,
                                    contact_name=display_name,
                                    target_category=conv.category,
                                ),
                            )
                            if support_reply.should_escalate_human:
                                conv.status = "NEEDS_HUMAN"
                            self.db.add(
                                Message(
                                    workspace_id=workspace_id,
                                    conversation_id=conv.id,
                                    direction="OUTBOUND",
                                    sender_type="AI_RECEPTIONIST",
                                    sender_name="AI Assistant",
                                    body=support_reply.reply,
                                    delivery_status="SENT",
                                    created_at=now,
                                )
                            )
                        break

                for st_item in value.get("statuses") or []:
                    if st_item.get("status"):
                        status_updates += 1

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
