from datetime import date, datetime, timedelta, timezone

from fastapi.testclient import TestClient


def _auth_headers(
    client: TestClient,
    email: str,
    org_name: str,
    business_type: str = "RETAIL",
) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Vikram Rao",
            "email": email,
            "password": "Password123",
            "organization_name": org_name,
            "business_type": business_type,
        },
    )
    assert res.status_code == 201
    data = res.json()
    return {
        "Authorization": f"Bearer {data['access_token']}",
        "X-Workspace-Id": data["active_workspace_id"],
    }


def test_chatbot_config_and_multilingual_simulation(client: TestClient) -> None:
    headers = _auth_headers(client, "bot@vswretail.in", "VSW Retail Hub")

    get_res = client.get("/api/v1/ai/chatbot", headers=headers)
    assert get_res.status_code == 200
    assert get_res.json()["enabled"] is True

    put_res = client.put(
        "/api/v1/ai/chatbot",
        headers=headers,
        json={
            "enabled": True,
            "supported_languages": ["en", "hi", "hinglish"],
            "handover_keywords": ["agent", "human", "call me"],
            "business_address": "MG Road, Bengaluru",
            "google_maps_url": "https://maps.google.com/?q=MG+Road+Bengaluru",
        },
    )
    assert put_res.status_code == 200
    assert put_res.json()["business_address"] == "MG Road, Bengaluru"

    # Add catalog item so chatbot grounds replies in catalog
    cat_res = client.post(
        "/api/v1/catalog/items",
        headers=headers,
        json={
            "item_type": "PRODUCT",
            "category": "POS Systems",
            "name": "Smart Billing POS Pro",
            "description": "Cloud billing terminal with GST invoice printing.",
            "price_amount": "12500.00",
            "currency": "INR",
        },
    )
    assert cat_res.status_code == 201

    sim_hinglish = client.post(
        "/api/v1/ai/chatbot/simulate",
        headers=headers,
        json={
            "customer_message": "Smart Billing POS Pro ka price kya hai bhai?",
            "contact_name": "Aarav",
            "is_first_message": True,
        },
    )
    assert sim_hinglish.status_code == 200
    sim_data = sim_hinglish.json()
    assert sim_data["language"] == "hinglish"
    assert "Smart Billing POS Pro" in sim_data["matched_catalog"]

    sim_handover = client.post(
        "/api/v1/ai/chatbot/simulate",
        headers=headers,
        json={"customer_message": "Please connect me to a human agent"},
    )
    assert sim_handover.status_code == 200
    assert sim_handover.json()["should_escalate_human"] is True


def test_catalog_and_interactive_preview(client: TestClient) -> None:
    headers = _auth_headers(client, "catalog@vswretail.in", "VSW Solutions")

    c1 = client.post(
        "/api/v1/catalog/items",
        headers=headers,
        json={
            "item_type": "SERVICE",
            "category": "Automation",
            "name": "WhatsApp AI Setup",
            "description": "End-to-end onboarding & CRM sync",
            "price_amount": "9999.00",
            "currency": "INR",
        },
    )
    assert c1.status_code == 201
    item_id = c1.json()["id"]

    preview = client.get("/api/v1/catalog/preview", headers=headers)
    assert preview.status_code == 200
    pdata = preview.json()
    assert len(pdata["items"]) == 1
    assert pdata["whatsapp_interactive_preview"]["type"] == "list"

    del_res = client.delete(f"/api/v1/catalog/items/{item_id}", headers=headers)
    assert del_res.status_code == 200


def test_lead_qualification_scoring_guardrail_and_updates(client: TestClient) -> None:
    headers = _auth_headers(client, "leads@vswsales.in", "VSW Sales Org")

    flows_res = client.get("/api/v1/leads/flows", headers=headers)
    assert flows_res.status_code == 200
    flow = flows_res.json()[0]

    contact_res = client.post(
        "/api/v1/contacts",
        headers=headers,
        json={
            "full_name": "Neha Kapoor",
            "phone_raw": "9811122233",
            "target_category": "RETAIL",
        },
    )
    assert contact_res.status_code == 201
    contact_id = contact_res.json()["id"]

    # Budget answer alone must NOT produce HOT lead
    budget_only = client.post(
        "/api/v1/leads/answers",
        headers=headers,
        json={
            "flow_id": flow["id"],
            "contact_id": contact_id,
            "question_key": "budget",
            "question_text": "What is your approximate budget?",
            "input_type": "CHOICE",
            "answer_text": "Above Rs 2,00,000",
        },
    )
    assert budget_only.status_code == 201
    assert budget_only.json()["lead"]["classification"] != "HOT"
    assert budget_only.json()["lead"]["score"] <= 40
    assert budget_only.json()["lead"]["completion_status"] == "INCOMPLETE"

    # Provide requirement, timeline, contact time -> now qualifies as HOT & COMPLETE
    for key, text, answer in [
        ("product_interest", "Product interest", "Full Sales Suite"),
        ("requirement", "Requirement", "Need automated WhatsApp lead qualification for 500 daily enquiries"),
        ("purchase_timeline", "Timeline", "Immediate"),
        ("preferred_contact_time", "Preferred time", "Morning (10-1)"),
    ]:
        res = client.post(
            "/api/v1/leads/answers",
            headers=headers,
            json={
                "flow_id": flow["id"],
                "contact_id": contact_id,
                "question_key": key,
                "question_text": text,
                "input_type": "TEXT",
                "answer_text": answer,
            },
        )
        assert res.status_code == 201

    detail = client.get(f"/api/v1/leads/{contact_id}", headers=headers).json()
    assert detail["lead"]["classification"] == "HOT"
    assert detail["lead"]["completion_status"] == "COMPLETE"

    patch_res = client.patch(
        f"/api/v1/leads/{contact_id}/status",
        headers=headers,
        json={"manual_status": "CONVERTED"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["lead"]["manual_status"] == "CONVERTED"


def test_appointments_double_booking_reschedule_and_cancel(client: TestClient) -> None:
    headers = _auth_headers(client, "book@vswclinic.in", "VSW Clinic")
    booking_day = date(2026, 12, 21)  # Monday

    slots_res = client.get(
        f"/api/v1/appointments/slots?scheduled_date={booking_day.isoformat()}&appointment_type=DEMO",
        headers=headers,
    )
    assert slots_res.status_code == 200
    slots = slots_res.json()["slots"]
    assert len(slots) > 1
    first_slot = slots[0]["start_time"]
    second_slot = slots[1]["start_time"]

    booked = client.post(
        "/api/v1/appointments",
        headers=headers,
        json={
            "customer_name": "Siddharth Nair",
            "customer_phone": "+919820011122",
            "appointment_type": "DEMO",
            "purpose": "CRM Demo Walkthrough",
            "scheduled_date": booking_day.isoformat(),
            "start_time": first_slot,
        },
    )
    assert booked.status_code == 201
    appt_id = booked.json()["id"]

    # Double booking same slot must fail cleanly with 409
    double_book = client.post(
        "/api/v1/appointments",
        headers=headers,
        json={
            "customer_name": "Another Lead",
            "customer_phone": "+919820033344",
            "appointment_type": "DEMO",
            "purpose": "Conflict booking",
            "scheduled_date": booking_day.isoformat(),
            "start_time": first_slot,
        },
    )
    assert double_book.status_code == 409

    # Reschedule to second slot
    resched = client.post(
        f"/api/v1/appointments/{appt_id}/reschedule",
        headers=headers,
        json={
            "scheduled_date": booking_day.isoformat(),
            "start_time": second_slot,
            "reason": "Customer requested later slot",
        },
    )
    assert resched.status_code == 200
    assert resched.json()["status"] == "RESCHEDULED"

    # Reminder & cancel
    rem = client.post(f"/api/v1/appointments/{appt_id}/reminder", headers=headers)
    assert rem.status_code == 200
    assert rem.json()["reminder_sent_at"] is not None

    cancelled = client.post(
        f"/api/v1/appointments/{appt_id}/cancel",
        headers=headers,
        json={"reason": "Postponed"},
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "CANCELLED"


def test_followup_suppression_compliance_and_tenant_isolation(client: TestClient) -> None:
    headers_a = _auth_headers(client, "tenant_a@vsw.in", "Tenant A")
    headers_b = _auth_headers(client, "tenant_b@vsw.in", "Tenant B")

    # Create two contacts in Tenant A: one verified, one suppressed
    c_ok = client.post(
        "/api/v1/contacts",
        headers=headers_a,
        json={"full_name": "Verified Lead", "phone_raw": "9810000001"},
    ).json()
    c_sup = client.post(
        "/api/v1/contacts",
        headers=headers_a,
        json={"full_name": "Opted Out Lead", "phone_raw": "9810000002"},
    ).json()

    # Verify consent for c_ok
    client.post(
        "/api/v1/consent/record",
        headers=headers_a,
        json={
            "contact_id": c_ok["id"],
            "consent_source": "WhatsApp Opt-In",
            "consent_purpose": "Follow-up & offers",
            "evidence_ref": "WA-OPTIN-01",
            "status": "VERIFIED",
        },
    )
    # Suppress c_sup
    client.post(
        "/api/v1/consent/opt-out",
        headers=headers_a,
        json={"phone_e164": "+919810000002", "reason": "STOP keyword"},
    )

    # Create & approve template
    tpl = client.post(
        "/api/v1/templates",
        headers=headers_a,
        json={
            "name": "reengage_offer",
            "category": "MARKETING",
            "target_category": "RETAIL",
            "body_text": "Hi {{1}}, we saved your quote. Reply YES to reconnect or STOP to opt out.",
        },
    ).json()
    client.post(f"/api/v1/templates/{tpl['id']}/submit", headers=headers_a)

    # Launch re-engagement campaign -> skips suppressed contact, queues verified contact
    reeng = client.post(
        "/api/v1/followups/reengagement",
        headers=headers_a,
        json={"segment": "ALL_OPTED_IN", "template_id": tpl["id"]},
    )
    assert reeng.status_code == 200
    assert reeng.json()["queued_count"] == 1
    assert reeng.json()["skipped_suppressed_count"] == 1

    # Executing task on suppressed contact marks SKIPPED_SUPPRESSED
    sup_task = client.post(
        "/api/v1/followups/tasks",
        headers=headers_a,
        json={
            "contact_id": c_sup["id"],
            "title": "Follow up suppressed user",
            "due_at": (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat(),
            "message_body": "Checking in",
        },
    ).json()
    exec_sup = client.post(
        f"/api/v1/followups/tasks/{sup_task['id']}/execute",
        headers=headers_a,
    )
    assert exec_sup.status_code == 200
    assert exec_sup.json()["status"] == "SKIPPED_SUPPRESSED"

    # Tenant B cannot access Tenant A's follow-up task
    cross = client.get("/api/v1/followups/tasks", headers=headers_b)
    assert cross.status_code == 200
    assert cross.json()["total"] == 0
