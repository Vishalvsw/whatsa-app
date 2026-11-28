import json
from typing import TypedDict
from langgraph.graph import StateGraph, END
from app.providers.llm_provider import generate_llm_text


class CampaignAgentState(TypedDict):
    tenant_id: str
    tenant_name: str
    prompt: str
    target_language: str
    tone: str
    real_metrics: dict
    intent: str
    reply: str
    suggested_template: dict | None
    token_usage: int
    model_used: str


MULTILINGUAL_TEMPLATES = {
    "en": {
        "welcome": "Hello {{customer_name}}, welcome to {{business_name}}! Thank you for connecting with us on WhatsApp. Reply STOP anytime to opt out.",
        "promo": "Hi {{customer_name}}, {{business_name}} has an exclusive update: {{offer}}. Need help? Contact {{support_number}}.",
    },
    "hi": {
        "welcome": "नमस्ते {{customer_name}}, {{business_name}} में आपका स्वागत है! हमसे जुड़ने के लिए धन्यवाद। किसी भी समय बंद करने के लिए STOP लिखें।",
        "promo": "नमस्ते {{customer_name}}, {{business_name}} की ओर से विशेष प्रस्ताव: {{offer}}। सहायता के लिए {{support_number}} पर संपर्क करें।",
    },
    "kn": {
        "welcome": "ನಮಸ್ಕಾರ {{customer_name}}, {{business_name}} ಗೆ ಸ್ವಾಗತ! ನಮ್ಮೊಂದಿಗೆ ಸಂಪರ್ಕಿಸಿದ್ದಕ್ಕೆ ಧನ್ಯವಾದಗಳು. ನಿಲ್ಲಿಸಲು STOP ಎಂದು ಕಳುಹಿಸಿ.",
        "promo": "ನಮಸ್ಕಾರ {{customer_name}}, {{business_name}} ವತಿಯಿಂದ ವಿಶೇಷ ಕೊಡುಗೆ: {{offer}}. ಸಹಾಯಕ್ಕಾಗಿ {{support_number}} ಗೆ ಕರೆ ಮಾಡಿ.",
    },
    "mr": {
        "welcome": "नमस्कार {{customer_name}}, {{business_name}} मध्ये आपले स्वागत आहे! संपर्क साधल्याबद्दल धन्यवाद. थांबवण्यासाठी STOP लिहा.",
        "promo": "नमस्कार {{customer_name}}, {{business_name}} कडून खास ऑफर: {{offer}}. मदतीसाठी {{support_number}} वर संपर्क साधा.",
    },
}


def _classify_intent(state: CampaignAgentState) -> CampaignAgentState:
    q = state["prompt"].lower()
    if any(w in q for w in ["template", "draft", "welcome", "translate", "kannada", "hindi", "marathi", "rewrite"]):
        intent = "DRAFT_OR_TRANSLATE"
    elif any(w in q for w in ["import", "invalid", "duplicate", "quality", "consent", "verified"]):
        intent = "CONTACT_AND_CONSENT_ANALYSIS"
    elif any(w in q for w in ["campaign", "compare", "fail", "yesterday", "summarize", "timing"]):
        intent = "CAMPAIGN_ANALYTICS"
    else:
        intent = "GENERAL_ASSISTANCE"
    return {**state, "intent": intent}


async def _execute_grounded_response(state: CampaignAgentState) -> CampaignAgentState:
    metrics = state["real_metrics"]
    contacts = metrics.get("contacts", {})
    latest_import = metrics.get("latestImport")
    campaigns = metrics.get("recentCampaigns", [])

    system_prompt = (
        "You are VSW Campaign Intelligence Agent for VSW Data Solutions. "
        "STRICT RULES:\n"
        "1. Use ONLY the real JSON metrics provided. NEVER invent numbers, delivery rates, or consent.\n"
        "2. You can prepare drafts and insights, but NEVER launch campaigns autonomously.\n"
        "3. Support English, Hindi, Kannada, and Marathi cleanly.\n"
        f"Real Tenant Metrics for {state['tenant_name']}:\n{json.dumps(metrics, default=str)}"
    )

    llm_text, tokens, model_used = await generate_llm_text(
        system_prompt,
        f"Language={state['target_language']}, Tone={state['tone']}\nUser Request: {state['prompt']}",
    )

    suggested_template = None
    if state["intent"] == "DRAFT_OR_TRANSLATE":
        lang = state["target_language"]
        q_lower = state["prompt"].lower()
        if "kannada" in q_lower:
            lang = "kn"
        elif "hindi" in q_lower:
            lang = "hi"
        elif "marathi" in q_lower:
            lang = "mr"
        kind = "welcome" if "welcome" in q_lower else "promo"
        body = MULTILINGUAL_TEMPLATES.get(lang, MULTILINGUAL_TEMPLATES["en"])[kind]
        suggested_template = {
            "language": lang,
            "category": "UTILITY" if kind == "welcome" else "MARKETING",
            "tone": state["tone"],
            "bodyText": body,
            "requiresHumanApproval": True,
        }

    if llm_text:
        return {
            **state,
            "reply": llm_text,
            "suggested_template": suggested_template,
            "token_usage": tokens,
            "model_used": model_used,
        }

    # Deterministic, real-data-grounded response when LLM_PROVIDER=mock
    if state["intent"] == "CONTACT_AND_CONSENT_ANALYSIS":
        imp_line = (
            f"Latest import '{latest_import.get('fileName')}' ({latest_import.get('status')}): "
            f"{latest_import.get('totalRows', 0)} total rows, {latest_import.get('validRows', 0)} valid, "
            f"{latest_import.get('invalidRows', 0)} invalid, {latest_import.get('duplicateRows', 0)} duplicates."
            if latest_import
            else "No contact imports recorded yet."
        )
        reply = (
            f"Real Database Contact & Compliance Summary for {state['tenant_name']}:\n"
            f"- Total contacts: {contacts.get('total', 0)}\n"
            f"- Invalid phone formats: {contacts.get('invalidFormat', 0)}\n"
            f"- Verified-consent eligible contacts: {contacts.get('verifiedConsentEligible', 0)}\n"
            f"- Suppressed / opted-out contacts: {contacts.get('suppressed', 0)}\n"
            f"- {imp_line}"
        )
    elif state["intent"] == "CAMPAIGN_ANALYTICS":
        if not campaigns:
            reply = f"No campaigns have been created for {state['tenant_name']} yet. All counts are 0."
        else:
            lines = [f"Recent Campaign Performance ({len(campaigns)} recorded):"]
            for c in campaigns[:3]:
                lines.append(
                    f"- {c.get('name')} [{c.get('status')}]: Eligible={c.get('eligibleCount', 0)}, "
                    f"Accepted={c.get('acceptedCount', 0)}, Delivered={c.get('deliveredCount', 0)}, "
                    f"Read={c.get('readCount', 0)}, Failed={c.get('failedCount', 0)}"
                )
            lines.append("Note: Every campaign requires explicit human approval before scheduling.")
            reply = "\n".join(lines)
    elif suggested_template:
        reply = (
            f"Prepared a {suggested_template['tone']} draft in '{suggested_template['language']}' "
            f"(category: {suggested_template['category']}):\n\n"
            f"{suggested_template['bodyText']}\n\n"
            "Human review and approval are required before submitting or launching any campaign."
        )
    else:
        reply = (
            f"VSW Campaign Intelligence Agent ready for {state['tenant_name']}. "
            f"Currently tracking {contacts.get('total', 0)} contacts "
            f"({contacts.get('verifiedConsentEligible', 0)} verified-consent eligible) and "
            f"{len(campaigns)} recent campaign(s). Ask about imports, consent, failed messages, or template drafts."
        )

    return {
        **state,
        "reply": reply,
        "suggested_template": suggested_template,
        "token_usage": 0,
        "model_used": model_used,
    }


def _build_campaign_graph():
    graph = StateGraph(CampaignAgentState)
    graph.add_node("classify", _classify_intent)
    graph.add_node("respond", _execute_grounded_response)
    graph.set_entry_point("classify")
    graph.add_edge("classify", "respond")
    graph.add_edge("respond", END)
    return graph.compile()


_CAMPAIGN_GRAPH = _build_campaign_graph()


async def run_campaign_agent(payload: dict) -> dict:
    result = await _CAMPAIGN_GRAPH.ainvoke(
        {
            "tenant_id": payload["tenantId"],
            "tenant_name": payload["tenantName"],
            "prompt": payload["prompt"],
            "target_language": payload.get("targetLanguage", "en"),
            "tone": payload.get("tone", "professional"),
            "real_metrics": payload.get("realMetrics", {}),
            "intent": "",
            "reply": "",
            "suggested_template": None,
            "token_usage": 0,
            "model_used": "vsw-deterministic-mock",
        }
    )

    return {
        "reply": result["reply"],
        "structuredOutput": {
            "intent": result["intent"],
            "canAutoLaunch": False,
            "requiresHumanApproval": True,
            "suggestedTemplate": result["suggested_template"],
        },
        "tokenUsage": {"totalTokens": result["token_usage"]},
        "modelUsed": result["model_used"],
    }
