import re
from typing import Any, Optional

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.models.base import utc_now
from app.models.crm import Contact
from app.models.sales_automation import (
    LeadQualificationAnswer,
    LeadQualificationFlow,
    LeadScore,
)
from app.models.user import User
from app.repositories.crm_repo import CrmRepository
from app.repositories.sales_automation_repo import SalesAutomationRepository
from app.repositories.workspace_repo import WorkspaceRepository
from app.schemas.sales_automation import (
    LeadDetailOut,
    LeadListResponse,
    LeadQualificationAnswerCreateRequest,
    LeadQualificationAnswerOut,
    LeadQualificationFlowCreateRequest,
    LeadQualificationFlowOut,
    LeadQualificationFlowUpdateRequest,
    LeadScoreOut,
    LeadScoringRulesSchema,
    LeadStatusUpdateRequest,
)


def default_qualification_questions() -> list[dict[str, Any]]:
    return [
        {
            "id": "q_product_interest",
            "order": 1,
            "field_key": "product_interest",
            "prompt": "What product or service are you interested in?",
            "input_type": "LIST",
            "options": ["WhatsApp AI Automation", "CRM & Follow-ups", "Full Sales Suite", "Custom Service"],
            "required": True,
        },
        {
            "id": "q_requirement",
            "order": 2,
            "field_key": "requirement",
            "prompt": "Could you briefly describe your requirement or goal?",
            "input_type": "TEXT",
            "options": [],
            "required": True,
        },
        {
            "id": "q_budget",
            "order": 3,
            "field_key": "budget",
            "prompt": "What is your approximate budget?",
            "input_type": "CHOICE",
            "options": ["Under Rs 10,000", "Rs 10,000 - 50,000", "Rs 50,000 - 2,00,000", "Above Rs 2,00,000"],
            "required": False,
        },
        {
            "id": "q_timeline",
            "order": 4,
            "field_key": "purchase_timeline",
            "prompt": "When are you planning to purchase or get started?",
            "input_type": "BUTTON",
            "options": ["Immediate", "This Month", "1-3 Months", "Exploring"],
            "required": True,
        },
        {
            "id": "q_contact_time",
            "order": 5,
            "field_key": "preferred_contact_time",
            "prompt": "What is your preferred contact time for a quick call or demo?",
            "input_type": "BUTTON",
            "options": ["Morning (10-1)", "Afternoon (2-5)", "Evening (5-8)"],
            "required": True,
        },
    ]


class LeadService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = SalesAutomationRepository(db)
        self.crm_repo = CrmRepository(db)
        self.ws_repo = WorkspaceRepository(db)

    def ensure_default_flow(self, workspace_id: str) -> LeadQualificationFlow:
        existing = self.repo.get_active_qualification_flow(workspace_id)
        if existing:
            return existing
        flow = LeadQualificationFlow(
            workspace_id=workspace_id,
            name="Standard Sales Qualification Flow",
            description="Captures product interest, requirement, budget, timeline, and preferred contact time.",
            is_active=True,
            is_default=True,
            questions=default_qualification_questions(),
            scoring_rules=LeadScoringRulesSchema().model_dump(),
            hot_threshold=75,
            warm_threshold=45,
            notify_sales_on_hot=True,
            notify_emails=[],
        )
        self.db.add(flow)
        self.db.commit()
        self.db.refresh(flow)
        return flow

    def list_flows(self, workspace_id: str) -> list[LeadQualificationFlowOut]:
        flows = self.repo.list_qualification_flows(workspace_id)
        if not flows:
            flows = [self.ensure_default_flow(workspace_id)]
        return [LeadQualificationFlowOut.model_validate(f) for f in flows]

    def create_flow(
        self,
        workspace_id: str,
        payload: LeadQualificationFlowCreateRequest,
        *,
        actor: Optional[User] = None,
        ip_address: str = "0.0.0.0",
    ) -> LeadQualificationFlowOut:
        if payload.is_default:
            for existing in self.repo.list_qualification_flows(workspace_id):
                existing.is_default = False

        flow = LeadQualificationFlow(
            workspace_id=workspace_id,
            name=payload.name.strip(),
            description=payload.description.strip(),
            is_active=payload.is_active,
            is_default=payload.is_default,
            questions=[q.model_dump() for q in sorted(payload.questions, key=lambda x: x.order)],
            scoring_rules=payload.scoring_rules.model_dump(),
            hot_threshold=payload.hot_threshold,
            warm_threshold=payload.warm_threshold,
            notify_sales_on_hot=payload.notify_sales_on_hot,
            notify_emails=[str(e).lower() for e in payload.notify_emails],
        )
        self.db.add(flow)
        self.db.flush()
        if actor:
            self.ws_repo.record_audit_log(
                workspace_id=workspace_id,
                actor_user_id=actor.id,
                actor_email=actor.email,
                action="QUALIFICATION_FLOW_CREATED",
                resource_type="LEAD_FLOW",
                resource_id=flow.id,
                metadata_json={"name": flow.name},
                ip_address=ip_address,
            )
        self.db.commit()
        self.db.refresh(flow)
        return LeadQualificationFlowOut.model_validate(flow)

    def update_flow(
        self,
        workspace_id: str,
        flow_id: str,
        payload: LeadQualificationFlowUpdateRequest,
        *,
        actor: Optional[User] = None,
        ip_address: str = "0.0.0.0",
    ) -> LeadQualificationFlowOut:
        flow = self.repo.get_qualification_flow(workspace_id, flow_id)
        if not flow:
            raise AppException(status.HTTP_404_NOT_FOUND, "Qualification flow not found", code="NOT_FOUND")
        if payload.is_default is True:
            for existing in self.repo.list_qualification_flows(workspace_id):
                if existing.id != flow.id:
                    existing.is_default = False
        if payload.name is not None:
            flow.name = payload.name.strip()
        if payload.description is not None:
            flow.description = payload.description.strip()
        if payload.is_active is not None:
            flow.is_active = payload.is_active
        if payload.is_default is not None:
            flow.is_default = payload.is_default
        if payload.questions is not None:
            flow.questions = [q.model_dump() for q in sorted(payload.questions, key=lambda x: x.order)]
        if payload.scoring_rules is not None:
            flow.scoring_rules = payload.scoring_rules.model_dump()
        next_hot = payload.hot_threshold if payload.hot_threshold is not None else flow.hot_threshold
        next_warm = payload.warm_threshold if payload.warm_threshold is not None else flow.warm_threshold
        if next_warm >= next_hot:
            raise AppException(
                status.HTTP_400_BAD_REQUEST,
                "warm_threshold must be strictly less than hot_threshold.",
                code="INVALID_THRESHOLDS",
            )
        flow.hot_threshold = next_hot
        flow.warm_threshold = next_warm
        if payload.notify_sales_on_hot is not None:
            flow.notify_sales_on_hot = payload.notify_sales_on_hot
        if payload.notify_emails is not None:
            flow.notify_emails = [str(e).lower() for e in payload.notify_emails]
        flow.updated_at = utc_now()
        if actor:
            self.ws_repo.record_audit_log(
                workspace_id=workspace_id,
                actor_user_id=actor.id,
                actor_email=actor.email,
                action="QUALIFICATION_FLOW_UPDATED",
                resource_type="LEAD_FLOW",
                resource_id=flow.id,
                ip_address=ip_address,
            )
        self.db.commit()
        self.db.refresh(flow)
        return LeadQualificationFlowOut.model_validate(flow)

    def delete_flow(self, workspace_id: str, flow_id: str) -> None:
        flow = self.repo.get_qualification_flow(workspace_id, flow_id)
        if not flow:
            raise AppException(status.HTTP_404_NOT_FOUND, "Qualification flow not found", code="NOT_FOUND")
        self.db.delete(flow)
        self.db.commit()

    def evaluate_lead_score(
        self,
        flow: LeadQualificationFlow,
        answers: list[LeadQualificationAnswer],
    ) -> dict[str, Any]:
        """Compute multi-factor lead score. Never elevates a lead to HOT from budget alone."""
        rules = {**LeadScoringRulesSchema().model_dump(), **(flow.scoring_rules or {})}
        by_key = {a.question_key.lower(): a.answer_text.strip() for a in answers if a.answer_text.strip()}
        questions = flow.questions or []
        required_keys = {str(q.get("field_key", "")).lower() for q in questions if q.get("required", True)}
        answered_required = sum(1 for rk in required_keys if rk in by_key)
        is_complete = len(required_keys) > 0 and answered_required >= len(required_keys)

        breakdown: dict[str, int] = {}
        score = 0

        # 1. Requirement & product clarity
        req_text = by_key.get("requirement", "")
        interest_text = by_key.get("product_interest", "")
        has_clear_requirement = len(req_text) >= 12 or bool(interest_text)
        if has_clear_requirement:
            pts = int(rules.get("requirement_clarity_weight", 15))
            breakdown["requirement_clarity"] = pts
            score += pts

        # 2. Purchase timeline urgency
        timeline_val = by_key.get("purchase_timeline", "") or by_key.get("timeline", "")
        timeline_lower = timeline_val.lower()
        timeline_pts = 0
        has_urgent_timeline = False
        for key, weight in (rules.get("timeline_weights") or {}).items():
            if key.lower() in timeline_lower:
                timeline_pts = max(timeline_pts, int(weight))
                if int(weight) >= 20:
                    has_urgent_timeline = True
        if timeline_pts > 0:
            breakdown["timeline"] = timeline_pts
            score += timeline_pts

        # 3. High-intent keywords across answers
        combined_answers = " ".join(by_key.values()).lower()
        high_intent_kws = [str(k).lower() for k in (rules.get("high_intent_keywords") or [])]
        matched_intent = any(re.search(rf"\b{re.escape(kw)}\b", combined_answers) for kw in high_intent_kws if kw)
        if matched_intent:
            pts = int(rules.get("intent_keyword_bonus", 20))
            breakdown["intent_signals"] = pts
            score += pts

        # 4. Preferred contact time
        if by_key.get("preferred_contact_time") or by_key.get("contact_time"):
            pts = int(rules.get("contact_time_weight", 10))
            breakdown["contact_availability"] = pts
            score += pts

        # 5. Budget (contributes weight, NEVER treated as standalone serious intent)
        budget_val = by_key.get("budget", "")
        if budget_val:
            pts = int(rules.get("budget_weight", 20))
            breakdown["budget_stated"] = pts
            score += pts

        # 6. Completion bonus
        if is_complete:
            pts = int(rules.get("completion_bonus", 20))
            breakdown["completion_bonus"] = pts
            score += pts

        # Guardrail: budget response alone without timeline or clear intent/requirement cannot trigger HOT/high score
        has_substantive_signals = has_urgent_timeline or matched_intent or (len(req_text) >= 12 and bool(timeline_val))
        non_budget_keys = [k for k in by_key.keys() if k != "budget"]
        if bool(budget_val) and len(non_budget_keys) == 0:
            cap = int(rules.get("max_budget_only_score", 40))
            score = min(score, cap)
            breakdown["budget_only_cap_applied"] = cap

        score = max(0, min(100, score))

        min_answered_hot = int(rules.get("min_answered_for_hot", 3))
        require_intent_hot = bool(rules.get("require_timeline_or_intent_for_hot", True))

        if (
            score >= flow.hot_threshold
            and len(by_key) >= min_answered_hot
            and (not require_intent_hot or has_substantive_signals)
        ):
            classification = "HOT"
        elif score >= flow.warm_threshold and len(non_budget_keys) >= 1:
            classification = "WARM"
        else:
            classification = "COLD"

        return {
            "score": score,
            "classification": classification,
            "completion_status": "COMPLETE" if is_complete else "INCOMPLETE",
            "answered_count": len(by_key),
            "total_questions": len(questions),
            "score_breakdown": breakdown,
        }

    def record_answer_and_score(
        self,
        workspace_id: str,
        payload: LeadQualificationAnswerCreateRequest,
        *,
        actor: Optional[User] = None,
        ip_address: str = "0.0.0.0",
    ) -> LeadDetailOut:
        flow = self.repo.get_qualification_flow(workspace_id, payload.flow_id)
        if not flow:
            raise AppException(status.HTTP_404_NOT_FOUND, "Qualification flow not found", code="NOT_FOUND")
        contact = self.crm_repo.get_contact(workspace_id, payload.contact_id)
        if not contact:
            raise AppException(status.HTTP_404_NOT_FOUND, "Contact not found", code="NOT_FOUND")

        now = utc_now()
        existing = self.repo.get_answer_by_key(
            workspace_id, flow.id, contact.id, payload.question_key.strip()
        )
        if existing:
            existing.question_text = payload.question_text.strip()
            existing.input_type = payload.input_type
            existing.answer_text = payload.answer_text.strip()
            existing.answer_metadata = payload.answer_metadata
            existing.conversation_id = payload.conversation_id or existing.conversation_id
            existing.answered_at = now
        else:
            self.db.add(
                LeadQualificationAnswer(
                    workspace_id=workspace_id,
                    flow_id=flow.id,
                    contact_id=contact.id,
                    conversation_id=payload.conversation_id,
                    question_key=payload.question_key.strip(),
                    question_text=payload.question_text.strip(),
                    input_type=payload.input_type,
                    answer_text=payload.answer_text.strip(),
                    answer_metadata=payload.answer_metadata,
                    answered_at=now,
                )
            )
        self.db.flush()

        answers = self.repo.list_answers_for_contact(workspace_id, contact.id, flow.id)
        evaluated = self.evaluate_lead_score(flow, answers)

        lead_score = self.repo.get_lead_score(workspace_id, contact.id)
        if not lead_score:
            lead_score = LeadScore(
                workspace_id=workspace_id,
                contact_id=contact.id,
                flow_id=flow.id,
                conversation_id=payload.conversation_id,
                assigned_sales_user_id=contact.assigned_owner_id,
            )
            self.db.add(lead_score)

        lead_score.flow_id = flow.id
        if payload.conversation_id:
            lead_score.conversation_id = payload.conversation_id
        lead_score.score = evaluated["score"]
        if not lead_score.is_manual_override:
            lead_score.classification = evaluated["classification"]
        lead_score.completion_status = evaluated["completion_status"]
        lead_score.answered_count = evaluated["answered_count"]
        lead_score.total_questions = evaluated["total_questions"]
        lead_score.score_breakdown = evaluated["score_breakdown"]
        lead_score.last_evaluated_at = now
        lead_score.updated_at = now

        if lead_score.classification == "HOT" and flow.notify_sales_on_hot and not lead_score.sales_notified_at:
            lead_score.sales_notified_at = now
            self.ws_repo.record_audit_log(
                workspace_id=workspace_id,
                actor_user_id=actor.id if actor else None,
                actor_email=actor.email if actor else "system@vsw-engage.local",
                action="LEAD_HOT_QUALIFIED",
                resource_type="LEAD_SCORE",
                resource_id=lead_score.id,
                metadata_json={
                    "contact_id": contact.id,
                    "contact_phone": contact.phone_e164 or contact.phone_raw,
                    "score": lead_score.score,
                    "notify_emails": flow.notify_emails,
                },
                ip_address=ip_address,
            )

        if lead_score.completion_status == "COMPLETE" and contact.lead_status == "NEW":
            contact.lead_status = "QUALIFIED"
            contact.updated_at = now

        self.db.commit()
        return self.get_lead_detail(workspace_id, contact.id)

    def _build_lead_detail(
        self, contact: Contact, lead_score: LeadScore, answers: list[LeadQualificationAnswer]
    ) -> LeadDetailOut:
        return LeadDetailOut(
            lead=LeadScoreOut.model_validate(lead_score),
            contact_name=contact.full_name,
            contact_phone=contact.phone_e164 or contact.phone_raw,
            contact_email=contact.email,
            contact_tags=contact.tags or [],
            answers=[LeadQualificationAnswerOut.model_validate(a) for a in answers],
        )

    def list_leads(
        self,
        workspace_id: str,
        *,
        classification: Optional[str] = None,
        completion_status: Optional[str] = None,
        manual_status: Optional[str] = None,
        search: str = "",
    ) -> LeadListResponse:
        scores = self.repo.list_lead_scores(workspace_id)
        contacts_by_id = {c.id: c for c in self.crm_repo.list_contacts(workspace_id)}
        q = search.strip().lower()

        counts = {
            "total": 0,
            "hot": 0,
            "warm": 0,
            "cold": 0,
            "incomplete": 0,
            "converted": 0,
        }
        items: list[LeadDetailOut] = []

        for sc in scores:
            contact = contacts_by_id.get(sc.contact_id)
            if not contact:
                continue
            counts["total"] += 1
            if sc.classification == "HOT":
                counts["hot"] += 1
            elif sc.classification == "WARM":
                counts["warm"] += 1
            else:
                counts["cold"] += 1
            if sc.completion_status == "INCOMPLETE":
                counts["incomplete"] += 1
            if sc.manual_status == "CONVERTED":
                counts["converted"] += 1

            if classification and classification != "ALL" and sc.classification != classification:
                continue
            if completion_status and completion_status != "ALL" and sc.completion_status != completion_status:
                continue
            if manual_status and manual_status != "ALL" and sc.manual_status != manual_status:
                continue
            if q:
                hay = f"{contact.full_name or ''} {contact.phone_e164 or contact.phone_raw} {contact.email or ''} {' '.join(contact.tags or [])}".lower()
                if q not in hay:
                    continue

            answers = self.repo.list_answers_for_contact(workspace_id, contact.id)
            items.append(self._build_lead_detail(contact, sc, answers))

        return LeadListResponse(items=items, total=len(items), counts=counts)

    def get_lead_detail(self, workspace_id: str, contact_id: str) -> LeadDetailOut:
        contact = self.crm_repo.get_contact(workspace_id, contact_id)
        if not contact:
            raise AppException(status.HTTP_404_NOT_FOUND, "Contact not found", code="NOT_FOUND")
        score = self.repo.get_lead_score(workspace_id, contact_id)
        if not score:
            flow = self.ensure_default_flow(workspace_id)
            score = LeadScore(
                workspace_id=workspace_id,
                contact_id=contact.id,
                flow_id=flow.id,
                score=0,
                classification="COLD",
                completion_status="INCOMPLETE",
                answered_count=0,
                total_questions=len(flow.questions or []),
                manual_status=contact.lead_status or "NEW",
                assigned_sales_user_id=contact.assigned_owner_id,
            )
            self.db.add(score)
            self.db.commit()
            self.db.refresh(score)
        answers = self.repo.list_answers_for_contact(workspace_id, contact.id)
        return self._build_lead_detail(contact, score, answers)

    def update_lead_status(
        self,
        workspace_id: str,
        contact_id: str,
        payload: LeadStatusUpdateRequest,
        *,
        actor: Optional[User] = None,
        ip_address: str = "0.0.0.0",
    ) -> LeadDetailOut:
        contact = self.crm_repo.get_contact(workspace_id, contact_id)
        if not contact:
            raise AppException(status.HTTP_404_NOT_FOUND, "Contact not found", code="NOT_FOUND")
        detail = self.get_lead_detail(workspace_id, contact_id)
        score = self.repo.get_lead_score(workspace_id, contact_id)
        assert score is not None

        now = utc_now()
        if payload.classification is not None:
            score.classification = payload.classification
            score.is_manual_override = True
        if payload.manual_status is not None:
            score.manual_status = payload.manual_status
            contact.lead_status = payload.manual_status
            contact.updated_at = now
        if payload.assigned_sales_user_id is not None:
            if payload.assigned_sales_user_id:
                mem = self.ws_repo.get_membership(workspace_id, payload.assigned_sales_user_id)
                if not mem:
                    raise AppException(
                        status.HTTP_400_BAD_REQUEST,
                        "Assigned sales owner must belong to this workspace.",
                        code="INVALID_SALES_OWNER",
                    )
                score.assigned_sales_user_id = payload.assigned_sales_user_id
                contact.assigned_owner_id = payload.assigned_sales_user_id
            else:
                score.assigned_sales_user_id = None
                contact.assigned_owner_id = None
            contact.updated_at = now

        score.updated_at = now
        if actor:
            self.ws_repo.record_audit_log(
                workspace_id=workspace_id,
                actor_user_id=actor.id,
                actor_email=actor.email,
                action="LEAD_STATUS_UPDATED",
                resource_type="LEAD_SCORE",
                resource_id=score.id,
                metadata_json={
                    "contact_id": contact_id,
                    "classification": score.classification,
                    "manual_status": score.manual_status,
                },
                ip_address=ip_address,
            )
        self.db.commit()
        return self.get_lead_detail(workspace_id, contact_id)
