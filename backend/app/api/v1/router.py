from fastapi import APIRouter

from app.api.v1.endpoints import (
    ai,
    analytics,
    auth,
    automations,
    billing,
    bulk_sender,
    campaigns,
    consent,
    contacts,
    health,
    inbox,
    templates,
    webhooks,
    whatsapp,
    workspaces,
)

api_v1_router = APIRouter()
api_v1_router.include_router(health.router)
api_v1_router.include_router(auth.router)
api_v1_router.include_router(workspaces.router)
api_v1_router.include_router(contacts.router)
api_v1_router.include_router(consent.router)
api_v1_router.include_router(templates.router)
api_v1_router.include_router(campaigns.router)
api_v1_router.include_router(inbox.router)
api_v1_router.include_router(automations.router)
api_v1_router.include_router(analytics.router)
api_v1_router.include_router(whatsapp.router)
api_v1_router.include_router(webhooks.router)
api_v1_router.include_router(ai.router)
api_v1_router.include_router(billing.router)
api_v1_router.include_router(bulk_sender.router)
