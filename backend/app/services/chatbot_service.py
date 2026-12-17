from datetime import datetime, timezone
import re
from typing import Any, Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx
from fastapi import status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppException
from app.core.logging import get_logger
from app.models.base import utc_now
from app.models.sales_automation import (
    BusinessCatalogItem,
    ChatbotConfig,
    default_handover_keywords,
    default_operating_hours,
    default_supported_languages,
)
from app.models.user import User
from app.repositories.operations_repo import OperationsRepository
from app.repositories.sales_automation_repo import SalesAutomationRepository
from app.repositories.workspace_repo import WorkspaceRepository
from app.schemas.sales_automation import ChatbotConfigOut, ChatbotConfigUpsertRequest

logger = get_logger("app.services.chatbot")

_WEEKDAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
_HINGLISH_MARKERS = {
    "kya", "kaise", "kitna", "kab", "kaha", "chahiye", "batao", "bataiye",
    "bhai", "ji", "hain", "hai", "nahi", "haan", "namaste", "kripya",
    "samay", "price kya", "book karna", "karna", "milega", "bhejo",
}


class ChatbotService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = SalesAutomationRepository(db)
        self.ops_repo = OperationsRepository(db)
        self.ws_repo = WorkspaceRepository(db)

    def get_or_create_config(self, workspace_id: str) -> ChatbotConfig:
        config = self.repo.get_chatbot_config(workspace_id)
        if not config:
            ws = self.ws_repo.get_workspace_by_id(workspace_id)
            hours = default_operating_hours()
            if ws and ws.timezone:
                hours["timezone"] = ws.timezone
            config = ChatbotConfig(
                workspace_id=workspace_id,
                enabled=True,
                supported_languages=default_supported_languages(),
                operating_hours=hours,
                handover_keywords=default_handover_keywords(),
                website_url=ws.website if ws else None,
            )
            self.db.add(config)
            self.db.commit()
            self.db.refresh(config)
        return config

    def get_config_out(self, workspace_id: str) -> ChatbotConfigOut:
        return ChatbotConfigOut.model_validate(self.get_or_create_config(workspace_id))

    def upsert_config(
        self,
        workspace_id: str,
        payload: ChatbotConfigUpsertRequest,
        *,
        actor: Optional[User] = None,
        ip_address: str = "0.0.0.0",
    ) -> ChatbotConfigOut:
        config = self.get_or_create_config(workspace_id)
        if payload.enabled is not None:
            config.enabled = payload.enabled
        if payload.welcome_message is not None:
            config.welcome_message = payload.welcome_message.strip()
        if payload.away_message is not None:
            config.away_message = payload.away_message.strip()
        if payload.fallback_response is not None:
            config.fallback_response = payload.fallback_response.strip()
        if payload.ai_instructions is not None:
            config.ai_instructions = payload.ai_instructions.strip()
        if payload.supported_languages is not None:
            config.supported_languages = list(dict.fromkeys(payload.supported_languages))
        if payload.operating_hours is not None:
            config.operating_hours = payload.operating_hours.model_dump()
        if payload.handover_enabled is not None:
            config.handover_enabled = payload.handover_enabled
        if payload.handover_keywords is not None:
            config.handover_keywords = [
                kw.strip().lower() for kw in payload.handover_keywords if kw.strip()
            ]
        if payload.handover_after_fallbacks is not None:
            config.handover_after_fallbacks = payload.handover_after_fallbacks
        if payload.handover_message is not None:
            config.handover_message = payload.handover_message.strip()
        if payload.handover_notification_email is not None:
            config.handover_notification_email = str(payload.handover_notification_email).lower()
        if payload.business_address is not None:
            config.business_address = payload.business_address.strip() or None
        if payload.google_maps_url is not None:
            config.google_maps_url = payload.google_maps_url.strip() or None
        if payload.website_url is not None:
            config.website_url = payload.website_url.strip() or None
        if payload.social_links is not None:
            config.social_links = {
                str(k).strip(): str(v).strip()
                for k, v in payload.social_links.items()
                if str(v).strip()
            }

        config.updated_at = utc_now()
        if actor:
            self.ws_repo.record_audit_log(
                workspace_id=workspace_id,
                actor_user_id=actor.id,
                actor_email=actor.email,
                action="CHATBOT_CONFIG_UPDATED",
                resource_type="CHATBOT_CONFIG",
                resource_id=config.id,
                metadata_json={"enabled": config.enabled},
                ip_address=ip_address,
            )
        self.db.commit()
        self.db.refresh(config)
        return ChatbotConfigOut.model_validate(config)

    def detect_language(self, text: str, supported: Optional[list[str]] = None) -> str:
        allowed = supported or ["en", "hi", "hinglish"]
        if re.search(r"[\u0900-\u097F]", text or "") and "hi" in allowed:
            return "hi"
        lowered = f" {(text or '').lower()} "
        tokens = set(re.findall(r"[a-z]+", lowered))
        if (
            any(tok in _HINGLISH_MARKERS for tok in tokens)
            or any(phrase in lowered for phrase in ("price kya", "book karna", "kya rate"))
        ) and "hinglish" in allowed:
            return "hinglish"
        return "en" if "en" in allowed else allowed[0]

    def is_within_operating_hours(
        self, config: ChatbotConfig, at_time: Optional[datetime] = None
    ) -> bool:
        hours = config.operating_hours or {}
        if hours.get("always_open"):
            return True
        tz_name = str(hours.get("timezone") or "Asia/Kolkata")
        try:
            tz = ZoneInfo(tz_name)
        except ZoneInfoNotFoundError:
            tz = timezone.utc

        ref = at_time or utc_now()
        if ref.tzinfo is None:
            ref = ref.replace(tzinfo=timezone.utc)
        local_dt = ref.astimezone(tz)
        day_key = _WEEKDAY_KEYS[local_dt.weekday()]
        schedule = (hours.get("schedule") or {}).get(day_key)
        if not schedule:
            return True
        if not schedule.get("enabled", True):
            return False
        hhmm = local_dt.strftime("%H:%M")
        start = str(schedule.get("start") or "00:00")
        end = str(schedule.get("end") or "23:59")
        return start <= hhmm <= end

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
                        "generationConfig": {"temperature": 0.35, "maxOutputTokens": 450},
                    },
                )
            if resp.status_code != 200:
                return None
            candidates = (resp.json().get("candidates") or [])
            if not candidates:
                return None
            parts = ((candidates[0].get("content") or {}).get("parts")) or []
            text = "".join(str(p.get("text") or "") for p in parts).strip()
            return text or None
        except httpx.HTTPError as exc:
            logger.warning("Gemini chatbot reply error: %s", type(exc).__name__)
            return None

    def _match_catalog_items(
        self, workspace_id: str, query: str
    ) -> list[BusinessCatalogItem]:
        items = self.repo.list_catalog_items(workspace_id, active_only=True)
        tokens = {w.lower() for w in re.findall(r"[a-zA-Z0-9\u0900-\u097F]{2,}", query or "")}
        scored: list[tuple[int, BusinessCatalogItem]] = []
        for item in items:
            haystack = f"{item.name} {item.category} {item.description} {item.item_type}".lower()
            overlap = sum(1 for tok in tokens if tok in haystack)
            if overlap > 0:
                scored.append((overlap, item))
        scored.sort(key=lambda pair: pair[0], reverse=True)
        return [pair[1] for pair in scored[:3]]

    def generate_chatbot_reply(
        self,
        workspace_id: str,
        *,
        customer_message: str,
        contact_name: str = "Customer",
        is_first_message: bool = False,
        fallback_count: int = 0,
        at_time: Optional[datetime] = None,
    ) -> dict[str, Any]:
        config = self.get_or_create_config(workspace_id)
        if not config.enabled:
            return {
                "enabled": False,
                "reply": "",
                "language": "en",
                "within_hours": self.is_within_operating_hours(config, at_time),
                "should_escalate_human": False,
                "used_fallback": False,
                "matched_docs": [],
                "matched_catalog": [],
                "provider": "DISABLED",
            }

        within_hours = self.is_within_operating_hours(config, at_time)
        language = self.detect_language(customer_message, config.supported_languages)
        lower_msg = (customer_message or "").lower().strip()

        # Check explicit handover keywords
        handover_keywords = [str(k).strip().lower() for k in (config.handover_keywords or []) if str(k).strip()]
        explicit_handover = config.handover_enabled and any(
            re.search(rf"\b{re.escape(kw)}\b", lower_msg) for kw in handover_keywords
        )
        if explicit_handover:
            return {
                "enabled": True,
                "reply": config.handover_message,
                "language": language,
                "within_hours": within_hours,
                "should_escalate_human": True,
                "used_fallback": False,
                "matched_docs": [],
                "matched_catalog": [],
                "provider": "HANDOVER_RULE",
            }

        # Match knowledge base & catalog
        docs = self.ops_repo.list_knowledge_docs(workspace_id)
        tokens = {w.lower() for w in re.findall(r"[a-zA-Z0-9\u0900-\u097F]{3,}", customer_message or "")}
        scored_docs = []
        for d in docs:
            hay = f"{d.title} {d.content_text}".lower()
            score = sum(1 for tok in tokens if tok in hay)
            if score > 0:
                scored_docs.append((score, d))
        scored_docs.sort(key=lambda pair: pair[0], reverse=True)
        matched_docs = [pair[1] for pair in scored_docs[:3]]
        matched_catalog = self._match_catalog_items(workspace_id, customer_message)

        kb_context = "\n".join(f"[KB: {d.title}] {d.content_text[:500]}" for d in matched_docs)
        cat_context = "\n".join(
            f"[Catalog: {c.name} ({c.category}) - {c.currency} {c.price_amount or 'Custom'}] {c.description[:250]}"
            for c in matched_catalog
        )
        business_context = ""
        if config.business_address or config.google_maps_url or config.website_url:
            business_context = (
                f"Address: {config.business_address or 'N/A'} | "
                f"Maps: {config.google_maps_url or 'N/A'} | "
                f"Website: {config.website_url or 'N/A'}"
            )

        lang_instruction = {
            "hi": "Respond naturally in polite Hindi (Devanagari script).",
            "hinglish": "Respond naturally in friendly Hinglish (Hindi words in Roman script mixed with English).",
            "en": "Respond concisely and clearly in English.",
        }.get(language, "Respond concisely in English.")

        system_prompt = (
            f"You are a 24/7 WhatsApp Business AI assistant.\n"
            f"Custom instructions: {config.ai_instructions}\n"
            f"{lang_instruction}\n"
            f"Business Profile: {business_context}\n"
            f"Knowledge Base:\n{kb_context or 'None matched'}\n"
            f"Catalog Matches:\n{cat_context or 'None matched'}\n"
            "Never invent prices or policies not present in the facts above."
        )
        gemini_reply = self._call_gemini(
            system_prompt,
            f"Customer ({contact_name}): {customer_message}",
        )

        prefix = ""
        if is_first_message:
            prefix = f"{config.welcome_message}\n\n"
        elif not within_hours:
            prefix = f"{config.away_message}\n\n"

        if gemini_reply:
            return {
                "enabled": True,
                "reply": f"{prefix}{gemini_reply}".strip(),
                "language": language,
                "within_hours": within_hours,
                "should_escalate_human": False,
                "used_fallback": False,
                "matched_docs": [d.title for d in matched_docs],
                "matched_catalog": [c.name for c in matched_catalog],
                "provider": "GEMINI",
            }

        # Deterministic grounded response when Gemini key is absent/unavailable
        if matched_catalog:
            top = matched_catalog[0]
            price_str = f"{top.currency} {top.price_amount}" if top.price_amount is not None else "Custom pricing"
            if language == "hinglish":
                body = f"Haan {contact_name} ji, hamara *{top.name}* ({top.category}) available hai — Price: {price_str}. {top.description[:180]}"
            elif language == "hi":
                body = f"नमस्ते {contact_name} जी, हमारा *{top.name}* ({top.category}) उपलब्ध है — कीमत: {price_str}। {top.description[:180]}"
            else:
                body = f"Hi {contact_name}, here are details for *{top.name}* ({top.category}) — Price: {price_str}. {top.description[:180]}"
            if top.brochure_url:
                body += f"\nBrochure: {top.brochure_url}"
            return {
                "enabled": True,
                "reply": f"{prefix}{body}".strip(),
                "language": language,
                "within_hours": within_hours,
                "should_escalate_human": False,
                "used_fallback": False,
                "matched_docs": [d.title for d in matched_docs],
                "matched_catalog": [c.name for c in matched_catalog],
                "provider": "DETERMINISTIC_CATALOG",
            }

        if matched_docs:
            doc = matched_docs[0]
            excerpt = doc.content_text.strip()[:280]
            if language == "hinglish":
                body = f"*{doc.title}* ke baare mein jaankari: {excerpt}"
            elif language == "hi":
                body = f"*{doc.title}* के बारे में जानकारी: {excerpt}"
            else:
                body = f"Based on *{doc.title}*: {excerpt}"
            return {
                "enabled": True,
                "reply": f"{prefix}{body}".strip(),
                "language": language,
                "within_hours": within_hours,
                "should_escalate_human": False,
                "used_fallback": False,
                "matched_docs": [d.title for d in matched_docs],
                "matched_catalog": [],
                "provider": "DETERMINISTIC_KB",
            }

        # Check fallback threshold for handover
        next_fallbacks = fallback_count + 1
        escalate_now = (
            config.handover_enabled and next_fallbacks >= config.handover_after_fallbacks
        )
        fallback_msg = config.handover_message if escalate_now else config.fallback_response
        return {
            "enabled": True,
            "reply": f"{prefix}{fallback_msg}".strip() if is_first_message else fallback_msg,
            "language": language,
            "within_hours": within_hours,
            "should_escalate_human": escalate_now,
            "used_fallback": True,
            "matched_docs": [],
            "matched_catalog": [],
            "provider": "FALLBACK",
        }
