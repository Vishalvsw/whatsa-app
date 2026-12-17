from datetime import date, datetime, timezone
from decimal import Decimal

import pytest
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.models import (
    Appointment,
    AppointmentAvailability,
    Base,
    BusinessCatalogItem,
    ChatbotConfig,
    Contact,
    FollowUpSequence,
    FollowUpTask,
    LeadQualificationAnswer,
    LeadQualificationFlow,
    LeadScore,
    Organization,
    User,
    Workspace,
)
from app.schemas.sales_automation import (
    AppointmentAvailabilitySlotConfig,
    BusinessCatalogItemCreateRequest,
    ChatbotConfigUpsertRequest,
    FollowUpSequenceCreateRequest,
    LeadQualificationFlowCreateRequest,
    QualificationQuestionSchema,
)


def test_phase2_tables_registered_in_metadata():
    expected_tables = {
        "chatbot_configs",
        "business_catalog_items",
        "lead_qualification_flows",
        "lead_qualification_answers",
        "lead_scores",
        "appointment_availability",
        "appointments",
        "follow_up_sequences",
        "follow_up_tasks",
    }
    assert expected_tables.issubset(set(Base.metadata.tables.keys()))


def test_phase2_orm_persistence_roundtrip(db_session: Session):
    user = User(email="owner@vsw.test", full_name="Owner", password_hash="hashed")
    db_session.add(user)
    db_session.flush()

    org = Organization(name="VSW Org", slug="vsw-org", owner_user_id=user.id)
    db_session.add(org)
    db_session.flush()

    ws = Workspace(organization_id=org.id, name="VSW Retail", business_type="RETAIL")
    db_session.add(ws)
    db_session.flush()

    bot = ChatbotConfig(workspace_id=ws.id)
    catalog_item = BusinessCatalogItem(
        workspace_id=ws.id,
        item_type="SERVICE",
        category="Consultations",
        name="ERP Onboarding Package",
        price_amount=Decimal("14999.00"),
        currency="INR",
        image_urls=["https://example.com/pkg.jpg"],
        brochure_url="/uploads/brochure.pdf",
        brochure_filename="brochure.pdf",
    )
    contact = Contact(
        workspace_id=ws.id,
        full_name="Rohan Mehta",
        phone_raw="9876543210",
        phone_e164="+919876543210",
        source="WHATSAPP_INBOUND",
        tags=["whatsapp-inbound", "retail"],
        assigned_owner_id=user.id,
        lead_status="QUALIFIED",
    )
    flow = LeadQualificationFlow(
        workspace_id=ws.id,
        name="Default Sales Qualification",
        is_default=True,
        questions=[
            {
                "id": "q1",
                "order": 1,
                "field_key": "product_interest",
                "prompt": "What product or service are you interested in?",
                "input_type": "LIST",
                "options": ["ERP Onboarding", "CRM Suite"],
                "required": True,
            }
        ],
    )
    db_session.add_all([bot, catalog_item, contact, flow])
    db_session.flush()

    ans = LeadQualificationAnswer(
        workspace_id=ws.id,
        flow_id=flow.id,
        contact_id=contact.id,
        question_key="product_interest",
        question_text="What product or service are you interested in?",
        input_type="LIST",
        answer_text="ERP Onboarding",
    )
    score = LeadScore(
        workspace_id=ws.id,
        contact_id=contact.id,
        flow_id=flow.id,
        score=55,
        classification="WARM",
        completion_status="INCOMPLETE",
        answered_count=1,
        total_questions=5,
    )
    avail = AppointmentAvailability(
        workspace_id=ws.id,
        day_of_week=1,
        start_time="10:00",
        end_time="18:00",
        slot_duration_minutes=30,
    )
    appt = Appointment(
        workspace_id=ws.id,
        contact_id=contact.id,
        assigned_staff_id=user.id,
        assigned_staff_name=user.full_name,
        customer_name="Rohan Mehta",
        customer_phone="+919876543210",
        appointment_type="DEMO",
        purpose="Live product walkthrough",
        scheduled_date=date(2026, 12, 20),
        start_time="11:00",
        end_time="11:30",
    )
    seq = FollowUpSequence(
        workspace_id=ws.id,
        name="24h Incomplete Enquiry Nudge",
        steps=[
            {
                "step_order": 1,
                "delay_hours": 4,
                "message_body": "Hi, let us know if you'd like to schedule a quick demo.",
                "use_template_outside_24h": True,
            }
        ],
    )
    db_session.add_all([ans, score, avail, appt, seq])
    db_session.flush()

    task = FollowUpTask(
        workspace_id=ws.id,
        sequence_id=seq.id,
        contact_id=contact.id,
        assigned_user_id=user.id,
        title="Follow up on ERP enquiry",
        due_at=datetime(2026, 12, 18, 10, 0, tzinfo=timezone.utc),
        message_body="Hi Rohan, checking in on your ERP onboarding questions.",
    )
    db_session.add(task)
    db_session.commit()

    assert bot.supported_languages == ["en", "hi", "hinglish"]
    assert catalog_item.price_amount == Decimal("14999.00")
    assert contact.tags == ["whatsapp-inbound", "retail"]
    assert score.classification == "WARM"
    assert appt.status == "CONFIRMED"
    assert task.status == "PENDING"


def test_phase2_schema_validation_rules():
    # Choice question requires non-empty options
    with pytest.raises(ValidationError):
        QualificationQuestionSchema(
            id="q1",
            order=1,
            field_key="timeline",
            prompt="When do you plan to purchase?",
            input_type="BUTTON",
            options=[],
        )

    # warm_threshold must be < hot_threshold
    with pytest.raises(ValidationError):
        LeadQualificationFlowCreateRequest(
            name="Bad Threshold Flow",
            questions=[
                QualificationQuestionSchema(
                    id="q1",
                    order=1,
                    field_key="requirement",
                    prompt="Share requirement",
                    input_type="TEXT",
                )
            ],
            hot_threshold=60,
            warm_threshold=60,
        )

    # Availability end_time must be after start_time when active
    with pytest.raises(ValidationError):
        AppointmentAvailabilitySlotConfig(
            day_of_week=2,
            start_time="18:00",
            end_time="09:00",
            is_active=True,
        )

    # Valid multilingual chatbot config & catalog create request
    bot_req = ChatbotConfigUpsertRequest(
        enabled=True,
        supported_languages=["en", "hi", "hinglish"],
        handover_after_fallbacks=3,
    )
    assert bot_req.handover_after_fallbacks == 3

    item_req = BusinessCatalogItemCreateRequest(
        item_type="PRODUCT",
        category="Hardware",
        name="Smart POS Terminal",
        price_amount=Decimal("8999.00"),
    )
    assert item_req.currency == "INR"

    seq_req = FollowUpSequenceCreateRequest(
        name="Warm Lead Sequence",
        steps=[
            {
                "step_order": 1,
                "delay_hours": 12,
                "message_body": "Would you like us to book a quick demo slot?",
            }
        ],
    )
    assert len(seq_req.steps) == 1
