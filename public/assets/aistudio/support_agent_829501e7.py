from datetime import datetime
from zoneinfo import ZoneInfo
from app.providers.llm_provider import generate_llm_text


def _within_operating_hours(op_hours: dict) -> bool:
    if not op_hours or not op_hours.get("enabled"):
        return True
    tz_name = op_hours.get("timezone", "Asia/Kolkata")
    try:
        now_hour = datetime.now(ZoneInfo(tz_name)).hour
    except Exception:
        now_hour = datetime.now().hour
    start_h = int(op_hours.get("startHour", 9))
    end_h = int(op_hours.get("endHour", 18))
    return start_h <= now_hour < end_h


def _score_knowledge_match(query: str, docs: list[dict]) -> list[dict]:
    tokens = {t.strip("?!.,").lower() for t in query.split() if len(t.strip("?!.,")) > 2}
    scored: list[tuple[int, dict]] = []
    for doc in docs:
        hay = f"{doc.get('title', '')} {doc.get('contentText', '')}".lower()
        score = sum(1 for tok in tokens if tok in hay)
        if score > 0:
            scored.append((score, doc))
    scored.sort(key=lambda item: item[0], reverse=True)
    return [d for _, d in scored[:3]]


def _categorize_lead(message: str) -> str:
    m = message.lower()
    if any(w in m for w in ["price", "cost", "quote", "buy", "plan", "pricing", "demo"]):
        return "SALES_ENQUIRY"
    if any(w in m for w in ["issue", "problem", "error", "refund", "complaint", "broken"]):
        return "SUPPORT_TICKET"
    return "GENERAL_ENQUIRY"


async def run_support_agent(payload: dict) -> dict:
    customer_msg = payload["customerMessage"].strip()
    agent_cfg = payload.get("agentConfig") or {}
    docs = [d for d in payload.get("knowledgeDocuments", []) if d.get("isApproved", True)]
    esc_rules = agent_cfg.get("escalationRules") or {}
    esc_keywords = [k.lower() for k in esc_rules.get("keywords", ["agent", "human", "manager"])]
    lead_category = _categorize_lead(customer_msg)

    # Check explicit human escalation keywords
    if any(k in customer_msg.lower() for k in esc_keywords):
        return {
            "reply": "I am connecting you with a human support specialist now. Someone from our team will assist you shortly.",
            "escalateToHuman": True,
            "escalationReason": "Customer requested human agent",
            "leadCategory": lead_category,
            "matchedDocuments": [],
            "modelUsed": "rule-escalation",
        }

    if not _within_operating_hours(agent_cfg.get("operatingHours") or {}):
        return {
            "reply": "Thank you for contacting us. Our live support team is currently outside operating hours and will respond as soon as we reopen.",
            "escalateToHuman": True,
            "escalationReason": "Outside configured operating hours",
            "leadCategory": lead_category,
            "matchedDocuments": [],
            "modelUsed": "operating-hours-guard",
        }

    matched = _score_knowledge_match(customer_msg, docs)
    if not matched:
        return {
            "reply": "I want to make sure you receive accurate information. Let me escalate your question to a human team member who can verify this for you.",
            "escalateToHuman": True,
            "escalationReason": "No approved business knowledge matched query (preventing fabrication)",
            "leadCategory": lead_category,
            "matchedDocuments": [],
            "modelUsed": "grounded-safety-guard",
        }

    kb_context = "\n\n".join(
        f"[{d.get('docType')}] {d.get('title')}: {d.get('contentText')}" for d in matched
    )
    tone = agent_cfg.get("tone", "professional")
    system_prompt = (
        f"You are the {agent_cfg.get('name', 'Customer Support Agent')} with a {tone} tone. "
        "Answer ONLY using the approved knowledge documents below. Never fabricate prices, availability, or policies. "
        "Respond in the customer's language (English, Hindi, or Kannada).\n\n"
        f"Approved Knowledge:\n{kb_context}"
    )

    llm_text, _, model_used = await generate_llm_text(system_prompt, customer_msg)
    if llm_text:
        return {
            "reply": llm_text,
            "escalateToHuman": False,
            "leadCategory": lead_category,
            "matchedDocuments": [d.get("title") for d in matched],
            "modelUsed": model_used,
        }

    top_doc = matched[0]
    return {
        "reply": f"{top_doc.get('title')}: {top_doc.get('contentText')}",
        "escalateToHuman": False,
        "leadCategory": lead_category,
        "matchedDocuments": [d.get("title") for d in matched],
        "modelUsed": model_used,
    }
