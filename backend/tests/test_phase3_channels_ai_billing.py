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
            "full_name": "Riya Verma",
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


def _sign_meta_payload(raw_bytes: bytes, secret: str) -> str:
    digest = hmac.new(secret.encode("utf-8"), raw_bytes, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def test_whatsapp_config_encryption_and_mock_test(client: TestClient) -> None:
    headers = _auth_headers(client, "owner@glowsalon.in", "Glow Salon")

    put_res = client.put(
        "/api/v1/whatsapp",
        headers=headers,
        json={
            "waba_id": "1029384756",
            "phone_number_id": "9988776655",
            "display_phone_number": "+91 98200 11223",
            "verified_name": "Glow Salon Official",
            "mode": "MOCK",
            "access_token": "EAAG_SECRET_META_TOKEN_VALUE_12345",
        },
    )
    assert put_res.status_code == 200
    body = put_res.json()
    assert body["has_access_token"] is True
    assert body["masked_token"] is not None
    assert "SECRET_META_TOKEN" not in str(body)

    test_res = client.post("/api/v1/whatsapp/test", headers=headers)
    assert test_res.status_code == 200
    assert test_res.json()["ok"] is True
    assert test_res.json()["connection_status"] == "MOCK_ACTIVE"


def test_meta_webhook_verification_signature_and_opt_out(
    client: TestClient, monkeypatch
) -> None:
    monkeypatch.setenv("META_WEBHOOK_VERIFY_TOKEN", "verify_token_test_123")
    monkeypatch.setenv("META_APP_SECRET", "app_secret_test_xyz")
    get_settings.cache_clear()
    try:
        headers = _auth_headers(client, "admin@fitstudio.in", "Fit Studio", "HOME_CLEANING")

        client.put(
            "/api/v1/whatsapp",
            headers=headers,
            json={
                "waba_id": "556677",
                "phone_number_id": "phone_id_gym_01",
                "display_phone_number": "+919800099000",
                "verified_name": "Fit Studio",
                "mode": "MOCK",
            },
        )

        # Hub challenge check
        bad_verify = client.get(
            "/api/v1/webhooks/meta",
            params={
                "hub.mode": "subscribe",
                "hub.verify_token": "wrong_token",
                "hub.challenge": "987654",
            },
        )
        assert bad_verify.status_code == 403

        good_verify = client.get(
            "/api/v1/webhooks/meta",
            params={
                "hub.mode": "subscribe",
                "hub.verify_token": "verify_token_test_123",
                "hub.challenge": "987654",
            },
        )
        assert good_verify.status_code == 200
        assert good_verify.text == "987654"

        # Seed contact & automation rule
        client.post(
            "/api/v1/contacts",
            headers=headers,
            json={
                "full_name": "Kabir Nair",
                "phone_raw": "9811122233",
                "country_code": "+91",
                "target_category": "HOME_CLEANING",
                "consent_status": "VERIFIED",
            },
        )
        client.post(
            "/api/v1/automations",
            headers=headers,
            json={
                "name": "Membership Pricing",
                "description": "Replies on pricing keywords",
                "trigger_type": "KEYWORD",
                "keywords": ["PLANS", "PRICE"],
                "target_category": "HOME_CLEANING",
                "action_type": "AI_REPLY",
                "enabled": True,
            },
        )

        inbound_payload = {
            "entry": [
                {
                    "changes": [
                        {
                            "value": {
                                "metadata": {"phone_number_id": "phone_id_gym_01"},
                                "contacts": [
                                    {"wa_id": "919811122233", "profile": {"name": "Kabir Nair"}}
                                ],
                                "messages": [
                                    {"from": "919811122233", "text": {"body": "Share gym plans"}}
                                ],
                            }
                        }
                    ]
                }
            ]
        }
        raw_bytes = json.dumps(inbound_payload).encode("utf-8")

        # Tampered signature rejected
        bad_sig = client.post(
            "/api/v1/webhooks/meta",
            content=raw_bytes,
            headers={"Content-Type": "application/json", "X-Hub-Signature-256": "sha256=bad"},
        )
        assert bad_sig.status_code == 401

        # Valid signature processed
        good_sig = _sign_meta_payload(raw_bytes, "app_secret_test_xyz")
        ok_res = client.post(
            "/api/v1/webhooks/meta",
            content=raw_bytes,
            headers={"Content-Type": "application/json", "X-Hub-Signature-256": good_sig},
        )
        assert ok_res.status_code == 200
        assert ok_res.json()["processed_messages"] == 1

        # STOP opt-out triggers suppression
        stop_payload = {
            "entry": [
                {
                    "changes": [
                        {
                            "value": {
                                "metadata": {"phone_number_id": "phone_id_gym_01"},
                                "messages": [
                                    {"from": "919811122233", "text": {"body": "STOP"}}
                                ],
                            }
                        }
                    ]
                }
            ]
        }
        stop_bytes = json.dumps(stop_payload).encode("utf-8")
        stop_res = client.post(
            "/api/v1/webhooks/meta",
            content=stop_bytes,
            headers={
                "Content-Type": "application/json",
                "X-Hub-Signature-256": _sign_meta_payload(stop_bytes, "app_secret_test_xyz"),
            },
        )
        assert stop_res.status_code == 200
        assert stop_res.json()["opt_outs_recorded"] == 1

        consent_res = client.get("/api/v1/consent", headers=headers)
        assert consent_res.status_code == 200
        assert any(s["phone_e164"] == "+919811122233" for s in consent_res.json()["suppressions"])
    finally:
        get_settings.cache_clear()


def test_knowledge_ai_billing_and_bulk_sender_lifecycle(client: TestClient) -> None:
    headers = _auth_headers(client, "clinic@careplus.in", "CarePlus Dental", "HOSPITAL_CLINIC")

    # Knowledge doc CRUD & grounded support reply
    doc_res = client.post(
        "/api/v1/ai/knowledge",
        headers=headers,
        json={
            "title": "Root Canal Pricing & Timings",
            "doc_type": "FAQ",
            "content_text": "Painless root canal consultation is Rs 500; clinic hours 9am-8pm Mon-Sat.",
        },
    )
    assert doc_res.status_code == 201
    doc_id = doc_res.json()["id"]

    support_res = client.post(
        "/api/v1/ai/support-test",
        headers=headers,
        json={
            "customer_message": "What are your root canal consultation timings?",
            "contact_name": "Neha",
            "target_category": "HOSPITAL_CLINIC",
        },
    )
    assert support_res.status_code == 200
    assert "Root Canal Pricing & Timings" in support_res.json()["matched_doc_titles"]

    chat_res = client.post(
        "/api/v1/ai/campaign-chat",
        headers=headers,
        json={
            "prompt": "Promote annual dental checkup camp this weekend",
            "target_category": "HOSPITAL_CLINIC",
            "language": "en",
        },
    )
    assert chat_res.status_code == 200
    assert chat_res.json()["grounded_docs_used"] == 1

    # Seed verified contact & approved template
    client.post(
        "/api/v1/contacts",
        headers=headers,
        json={
            "full_name": "Arjun Mehta",
            "phone_raw": "9845011223",
            "country_code": "+91",
            "target_category": "HOSPITAL_CLINIC",
            "consent_status": "VERIFIED",
        },
    )
    tpl_res = client.post(
        "/api/v1/templates",
        headers=headers,
        json={
            "name": "dental_camp_invite",
            "category": "MARKETING",
            "target_category": "HOSPITAL_CLINIC",
            "language": "en",
            "body_text": "Hi {{1}}, book your dental checkup slot this weekend.",
        },
    )
    assert tpl_res.status_code == 201
    tpl_id = tpl_res.json()["id"]
    client.post(f"/api/v1/templates/{tpl_id}/submit", headers=headers)

    # Enqueue fails with 402 before top-up
    no_credit_res = client.post(
        "/api/v1/bulk-sender/enqueue",
        headers=headers,
        json={
            "campaign_name": "Weekend Dental Drive",
            "template_id": tpl_id,
            "target_category": "HOSPITAL_CLINIC",
        },
    )
    assert no_credit_res.status_code == 402

    # Top-up credits -> validate -> enqueue -> cancel & refund
    topup_res = client.post(
        "/api/v1/billing/credits/topup",
        headers=headers,
        json={"amount": 100, "description": "Initial credit pack"},
    )
    assert topup_res.status_code == 200
    assert topup_res.json()["balance"] == 100

    val_res = client.post(
        "/api/v1/bulk-sender/validate",
        headers=headers,
        json={"template_id": tpl_id, "target_category": "DENTAL_CLINIC"},
    )
    assert val_res.status_code == 200
    assert val_res.json()["eligible_count"] == 1
    assert val_res.json()["can_enqueue"] is True

    enq_res = client.post(
        "/api/v1/bulk-sender/enqueue",
        headers=headers,
        json={
            "campaign_name": "Weekend Dental Drive",
            "template_id": tpl_id,
            "target_category": "DENTAL_CLINIC",
        },
    )
    assert enq_res.status_code == 201
    run_id = enq_res.json()["id"]
    assert enq_res.json()["status"] == "QUEUED"
    assert client.get("/api/v1/billing/credits", headers=headers).json()["balance"] == 99

    cancel_res = client.post(f"/api/v1/bulk-sender/runs/{run_id}/cancel", headers=headers)
    assert cancel_res.status_code == 200
    assert cancel_res.json()["status"] == "CANCELLED"
    assert client.get("/api/v1/billing/credits", headers=headers).json()["balance"] == 100

    del_doc = client.delete(f"/api/v1/ai/knowledge/{doc_id}", headers=headers)
    assert del_doc.status_code == 200
