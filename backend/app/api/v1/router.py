from fastapi import APIRouter

from app.api.v1.endpoints import (
    ai,
    analytics,
    appointments,
    auth,
    automations,
    billing,
    bulk_sender,
    campaigns,
    catalog,
    consent,
    contacts,
    followups,
    health,
    inbox,
    leads,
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
api_v1_router.include_router(catalog.router)
api_v1_router.include_router(leads.router)
api_v1_router.include_router(appointments.router)
api_v1_router.include_router(followups.router)
