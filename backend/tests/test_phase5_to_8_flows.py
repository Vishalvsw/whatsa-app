from datetime import date, timedelta
import hashlib
import hmac
import json

from fastapi.testclient import TestClient

from app.core.config import get_settings


def _auth_headers(
    client: TestClient,
    email: str,
    org_name: str,
    business_type: str = "RETAIL",
) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Ananya Deshmukh",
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


def _sign_payload(raw_bytes: bytes, secret: str) -> str:
    digest = hmac.new(secret.encode("utf-8"), raw_bytes, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def _post_meta_event(
    client: TestClient,
    secret: str,
    phone_number_id: str,
    *,
    messages: list[dict] | None = None,
    contacts: list[dict] | None = None,
    statuses: list[dict] | None = None,
):
    payload = {
        "entry": [
            {
                "changes": [
                    {
                        "value": {
                            "metadata": {"phone_number_id": phone_number_id},
                            "contacts": contacts or [],
                            "messages": messages or [],
                            "statuses": statuses or [],
                        }
                    }
                ]
            }
        ]
    }
    raw = json.dumps(payload).encode("utf-8")
    return client.post(
        "/api/v1/webhooks/meta",
        content=raw,
        headers={
            "Content-Type": "application/json",
            "X-Hub-Signature-256": _sign_payload(raw, secret),
        },
    )


def test_webhook_crm_autosave_catalog_handover_and_delivery_status(
    client: TestClient, monkeypatch
) -> None:
    monkeypatch.setenv("META_APP_SECRET", "phase5_secret_abc")
    get_settings.cache_clear()
    try:
        headers = _auth_headers(client, "founder@vedaclinic.in", "Veda Clinic")

        # Configure WhatsApp account in MOCK mode
        wa_res = client.put(
            "/api/v1/whatsapp",
            headers=headers,
            json={
                "waba_id": "111222",
                "phone_number_id": "pid_veda_01",
                "display_phone_number": "+919820000001",
                "verified_name": "Veda Clinic",
                "mode": "MOCK",
            },
        )
        assert wa_res.status_code == 200

        # Configure catalog item
        cat_res = client.post(
            "/api/v1/catalog/items",
            headers=headers,
            json={
                "item_type": "SERVICE",
                "category": "Wellness",
                "name": "Full Health Checkup",
                "description": "Comprehensive 45-test diagnostic panel.",
                "price_amount": 2499,
                "currency": "INR",
                "is_active": True,
            },
        )
        assert cat_res.status_code == 201

        # 1. Unknown inbound user triggers CRM auto-upsert & catalog list reply
        r1 = _post_meta_event(
            client,
            "phase5_secret_abc",
            "pid_veda_01",
            contacts=[{"wa_id": "919876500111", "profile": {"name": "Rohan Kapoor"}}],
            messages=[
                {
                    "id": "wamid.in_001",
                    "from": "919876500111",
                    "text": {"body": "Please share your catalog"},
                }
            ],
        )
        assert r1.status_code == 200
        assert r1.json()["processed_messages"] == 1

        # Verify auto-saved contact with normalized phone & whatsapp-inbound tag
        contacts = client.get("/api/v1/contacts", headers=headers).json()["items"]
        rohan = next((c for c in contacts if c["phone_e164"] == "+919876500111"), None)
        assert rohan is not None
        assert rohan["full_name"] == "Rohan Kapoor"
        assert rohan["source"] == "WHATSAPP_INBOUND"
        assert "whatsapp-inbound" in rohan["tags"]

        # Verify interactive catalog outbound reply saved with meta_message_id
        convs = client.get("/api/v1/inbox/conversations", headers=headers).json()["items"]
        assert len(convs) == 1
        conv = convs[0]
        outbound_msgs = [m for m in conv["messages"] if m["direction"] == "OUTBOUND"]
        assert len(outbound_msgs) == 1
        assert outbound_msgs[0]["message_type"] == "INTERACTIVE"
        assert outbound_msgs[0]["interactive_payload"] is not None
        out_wamid = outbound_msgs[0]["meta_message_id"]
        assert out_wamid and out_wamid.startswith("wamid.mock_")

        # 2. Webhook delivery status update flips message status to DELIVERED
        st_res = _post_meta_event(
            client,
            "phase5_secret_abc",
            "pid_veda_01",
            statuses=[{"id": out_wamid, "status": "delivered"}],
        )
        assert st_res.status_code == 200
        assert st_res.json()["status_updates"] == 1

        # 3. Handover keyword transitions conversation to NEEDS_HUMAN
        r2 = _post_meta_event(
            client,
            "phase5_secret_abc",
            "pid_veda_01",
            messages=[
                {
                    "id": "wamid.in_002",
                    "from": "919876500111",
                    "text": {"body": "Connect me to a human agent please"},
                }
            ],
        )
        assert r2.status_code == 200
        convs_after = client.get("/api/v1/inbox/conversations", headers=headers).json()["items"]
        assert convs_after[0]["status"] == "NEEDS_HUMAN"
        updated_out = [m for m in convs_after[0]["messages"] if m.get("meta_message_id") == out_wamid][0]
        assert updated_out["delivery_status"] == "DELIVERED"
    finally:
        get_settings.cache_clear()


def test_webhook_lead_qualification_booking_followups_and_analytics(
    client: TestClient, monkeypatch
) -> None:
    monkeypatch.setenv("META_APP_SECRET", "phase6_secret_xyz")
    get_settings.cache_clear()
    try:
        headers = _auth_headers(client, "sales@nexatech.in", "NexaTech Solutions")

        client.put(
            "/api/v1/whatsapp",
            headers=headers,
            json={
                "waba_id": "333444",
                "phone_number_id": "pid_nexa_01",
                "display_phone_number": "+919830000002",
                "verified_name": "NexaTech",
                "mode": "MOCK",
            },
        )

        # Ensure next open weekday (tomorrow, or Monday if Sunday) is available
        target_day = date.today() + timedelta(days=1)
        if target_day.weekday() == 6:
            target_day += timedelta(days=1)
        target_iso = target_day.isoformat()

        # 1. Trigger Smart Lead Qualification flow over webhook (interactive + text answers)
        for text in [
            "Interested in your pricing plans",
            "WhatsApp AI Automation",
            "Need multi-agent CRM automation with urgent WhatsApp setup",
            "Rs 50,000 - 2,00,000",
            "Immediate",
            "Morning (10-1)",
        ]:
            res = _post_meta_event(
                client,
                "phase6_secret_xyz",
                "pid_nexa_01",
                contacts=[{"wa_id": "919911223344", "profile": {"name": "Siddharth Rao"}}],
                messages=[{"from": "919911223344", "text": {"body": text}}],
            )
            assert res.status_code == 200

        leads = client.get("/api/v1/leads", headers=headers).json()["items"]
        assert len(leads) == 1
        assert leads[0]["lead"]["completion_status"] == "COMPLETE"
        assert leads[0]["lead"]["classification"] == "HOT"
        assert leads[0]["lead"]["score"] >= 75
        assert len(leads[0]["answers"]) == 5

        # Guardrail check: budget alone on a separate contact stays COLD
        c_res = client.post(
            "/api/v1/contacts",
            headers=headers,
            json={
                "full_name": "Budget Only Lead",
                "phone_raw": "9900112233",
                "country_code": "+91",
                "target_category": "RETAIL",
                "consent_status": "VERIFIED",
            },
        )
        assert c_res.status_code == 201
        budget_contact_id = c_res.json()["id"]
        flows = client.get("/api/v1/leads/flows", headers=headers).json()
        flow_id = flows[0]["id"]
        ans_res = client.post(
            "/api/v1/leads/answers",
            headers=headers,
            json={
                "flow_id": flow_id,
                "contact_id": budget_contact_id,
                "question_key": "budget",
                "question_text": "What is your approximate budget?",
                "input_type": "CHOICE",
                "answer_text": "Above Rs 2,00,000",
            },
        )
        assert ans_res.status_code == 200
        assert ans_res.json()["lead"]["classification"] == "COLD"
        assert ans_res.json()["lead"]["score"] <= 40

        # 2. Trigger WhatsApp Appointment Booking via webhook interactive button replies
        booking_turns = [
            {"text": {"body": "book demo"}},
            {"interactive": {"type": "button_reply", "button_reply": {"id": "book_DEMO", "title": "Product Demo"}}},
            {"text": {"body": target_iso}},
            {"interactive": {"type": "button_reply", "button_reply": {"id": "slot_10:00", "title": "10:00"}}},
            {"text": {"body": "Live CRM walkthrough for 10 agents"}},
        ]
        for turn in booking_turns:
            res = _post_meta_event(
                client,
                "phase6_secret_xyz",
                "pid_nexa_01",
                messages=[{"from": "919911223344", **turn}],
            )
            assert res.status_code == 200

        appts = client.get("/api/v1/appointments", headers=headers).json()["items"]
        assert len(appts) == 1
        assert appts[0]["appointment_type"] == "DEMO"
        assert appts[0]["scheduled_date"] == target_iso
        assert appts[0]["start_time"] == "10:00"
        assert appts[0]["booking_source"] == "WHATSAPP"

        # Double booking the same slot fails cleanly with 409
        dup_res = client.post(
            "/api/v1/appointments",
            headers=headers,
            json={
                "customer_name": "Another Lead",
                "customer_phone": "+919800011122",
                "appointment_type": "DEMO",
                "purpose": "Overlap attempt",
                "scheduled_date": target_iso,
                "start_time": "10:00",
            },
        )
        assert dup_res.status_code == 409

        # 3. Follow-up task creation & execution within 24h inbound window
        sid_contact_id = leads[0]["lead"]["contact_id"]
        task_res = client.post(
            "/api/v1/followups/tasks",
            headers=headers,
            json={
                "contact_id": sid_contact_id,
                "title": "Send post-demo checklist",
                "message_body": "Sharing your onboarding checklist ahead of tomorrow's demo.",
                "delivery_mode": "SESSION_OR_TEMPLATE",
            },
        )
        assert task_res.status_code == 201
        task_id = task_res.json()["id"]
        exec_res = client.post(f"/api/v1/followups/tasks/{task_id}/execute", headers=headers)
        assert exec_res.status_code == 200
        assert exec_res.json()["status"] == "SENT"

        # 4. Analytics endpoint reflects real Phase 5-8 records
        analytics = client.get("/api/v1/analytics", headers=headers).json()
        sp = analytics["sales_pipeline"]
        assert sp["total_incoming_enquiries"] >= 11
        assert sp["ai_responses"] >= 10
        assert sp["leads_captured"] == 2
        assert sp["hot_leads"] == 1
        assert sp["cold_leads"] == 1
        assert sp["incomplete_enquiries"] == 1
        assert sp["appointments_booked"] == 1
        assert sp["followups_completed"] == 1
    finally:
        get_settings.cache_clear()
