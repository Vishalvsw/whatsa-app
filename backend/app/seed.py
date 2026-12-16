"""Idempotent CLI seeder for local development and staging environments.

Usage:
    python -m app.seed
"""

from sqlalchemy import select

from app.core.database import SessionLocal
from app.core.logging import get_logger
from app.core.security import hash_password
from app.models.crm import ConsentRecord, Contact, WhatsAppTemplate
from app.models.operations import CreditTransaction, KnowledgeDocument, WhatsAppAccount
from app.models.user import User
from app.repositories.user_repo import UserRepository
from app.repositories.workspace_repo import WorkspaceRepository

logger = get_logger("app.seed")


def seed_demo_data() -> str:
    db = SessionLocal()
    try:
        user_repo = UserRepository(db)
        ws_repo = WorkspaceRepository(db)

        demo_email = "owner@vswengage.local"
        existing = user_repo.get_by_email(demo_email)
        if existing:
            logger.info("Seed skipped: demo owner already exists (%s).", demo_email)
            return existing.id

        owner: User = user_repo.create_user(
            email=demo_email,
            full_name="VSW Demo Owner",
            password_hash=hash_password("DemoPass123!"),
            timezone_name="Asia/Kolkata",
        )
        org = ws_repo.create_organization(
            name="VSW Demo Organization",
            slug="vsw-demo-org",
            owner_user_id=owner.id,
            plan_tier="GROWTH",
        )
        ws = ws_repo.create_workspace(
            organization_id=org.id,
            name="Glow Salon & Spa",
            business_type="RETAIL",
            timezone_name="Asia/Kolkata",
            country_code="IN",
            support_phone="+919820000001",
        )
        ws_repo.add_membership(
            workspace_id=ws.id,
            organization_id=org.id,
            user_id=owner.id,
            role="BUSINESS_OWNER",
        )

        db.add(
            WhatsAppAccount(
                workspace_id=ws.id,
                waba_id="demo_waba_001",
                phone_number_id="demo_phone_001",
                display_phone_number="+91 98200 00001",
                verified_name="Glow Salon Official",
                mode="MOCK",
                connection_status="MOCK_ACTIVE",
            )
        )

        c1 = Contact(
            workspace_id=ws.id,
            full_name="Ananya Sharma",
            phone_raw="9820011122",
            country_code="+91",
            phone_e164="+919820011122",
            city="Mumbai",
            target_category="RETAIL",
            source="SEED",
            format_status="VALID",
            consent_status="VERIFIED",
        )
        c2 = Contact(
            workspace_id=ws.id,
            full_name="Rohan Kulkarni",
            phone_raw="9820033344",
            country_code="+91",
            phone_e164="+919820033344",
            city="Pune",
            target_category="RETAIL",
            source="SEED",
            format_status="VALID",
            consent_status="VERIFIED",
        )
        db.add_all([c1, c2])
        db.flush()

        db.add(
            ConsentRecord(
                workspace_id=ws.id,
                contact_id=c1.id,
                consent_source="WEB_FORM",
                consent_purpose="Appointment reminders & seasonal offers",
                evidence_ref="seed_form_001",
                message_category="MARKETING",
                status="VERIFIED",
            )
        )
        db.add(
            WhatsAppTemplate(
                workspace_id=ws.id,
                name="weekend_spa_offer",
                category="MARKETING",
                target_category="SALON_SPA",
                language="en",
                body_text="Hi {{1}}, enjoy 20% off facial & hair spa packages this weekend. Reply STOP to opt out.",
                approval_status="APPROVED",
                meta_template_id="meta_tpl_seed_001",
            )
        )
        db.add(
            KnowledgeDocument(
                workspace_id=ws.id,
                title="Salon Services & Hours",
                doc_type="FAQ",
                content_text="Open 10 AM - 9 PM daily. Hair spa starts at Rs 1,299; Bridal packages available on booking.",
            )
        )
        db.add(
            CreditTransaction(
                workspace_id=ws.id,
                tx_type="TOP_UP",
                amount=500,
                balance_after=500,
                description="Demo starter credits",
                actor_email=owner.email,
            )
        )
        db.commit()
        logger.info("Seeded demo workspace %s for %s.", ws.id, demo_email)
        return ws.id
    finally:
        db.close()


if __name__ == "__main__":
    seed_demo_data()
