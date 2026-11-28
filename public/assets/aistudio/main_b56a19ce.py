import hmac
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel
from app.config import settings
from app.agents.campaign_agent import run_campaign_agent
from app.agents.support_agent import run_support_agent

app = FastAPI(title="VSW AI Engine", version="1.0.0")


def _verify_service_token(token: str | None):
    if not token or not hmac.compare_digest(token, settings.INTERNAL_SERVICE_SECRET):
        raise HTTPException(status_code=401, detail="Unauthorized internal service call")


class CampaignQueryRequest(BaseModel):
    tenantId: str
    tenantName: str
    prompt: str
    targetLanguage: str = "en"
    tone: str = "professional"
    realMetrics: dict = {}


class SupportReplyRequest(BaseModel):
    tenantId: str
    customerMessage: str
    agentConfig: dict = {}
    knowledgeDocuments: list[dict] = []
    history: list[dict] = []


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "vsw-ai-engine",
        "llmProvider": settings.LLM_PROVIDER,
    }


@app.post("/internal/v1/campaign-agent/query")
async def campaign_agent_query(
    body: CampaignQueryRequest,
    x_internal_service_token: str | None = Header(default=None),
):
    _verify_service_token(x_internal_service_token)
    return await run_campaign_agent(body.model_dump())


@app.post("/internal/v1/support-agent/reply")
async def support_agent_reply(
    body: SupportReplyRequest,
    x_internal_service_token: str | None = Header(default=None),
):
    _verify_service_token(x_internal_service_token)
    return await run_support_agent(body.model_dump())
