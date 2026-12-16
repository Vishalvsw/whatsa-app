from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.rate_limit import auth_rate_limiter


def _register_owner(
    client: TestClient,
    email: str = "owner@vswclinic.in",
    org_name: str = "VSW Clinic",
    business_type: str = "HOSPITAL_CLINIC",
) -> tuple[str, dict[str, str]]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Dr. Kavya Rao",
            "email": email,
            "password": "Password123",
            "organization_name": org_name,
            "business_type": business_type,
        },
    )
    assert res.status_code == 201
    data = res.json()
    ws_id = data["active_workspace_id"]
    return ws_id, {
        "Authorization": f"Bearer {data['access_token']}",
        "X-Workspace-Id": ws_id,
    }


def test_root_probes_and_security_headers(client: TestClient) -> None:
    health_res = client.get("/health")
    assert health_res.status_code == 200
    assert health_res.json()["status"] == "ok"
    assert health_res.headers["X-Content-Type-Options"] == "nosniff"
    assert health_res.headers["X-Frame-Options"] == "DENY"

    ready_res = client.get("/ready")
    assert ready_res.status_code == 200
    assert ready_res.json()["database"] == "connected"

    api_health = client.get("/api/v1/health")
    assert api_health.status_code == 200
    assert api_health.headers.get("Cache-Control") == "no-store"


def test_auth_rate_limiting_enforced(client: TestClient, monkeypatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_AUTH_PER_MINUTE", "2")
    get_settings.cache_clear()
    auth_rate_limiter.reset()
    try:
        for _ in range(2):
            res = client.post(
                "/api/v1/auth/login",
                json={"email": "nobody@example.com", "password": "Password123"},
            )
            assert res.status_code == 401

        throttled = client.post(
            "/api/v1/auth/login",
            json={"email": "nobody@example.com", "password": "Password123"},
        )
        assert throttled.status_code == 429
        assert throttled.json()["code"] == "RATE_LIMITED"
    finally:
        get_settings.cache_clear()
        auth_rate_limiter.reset()


def test_team_rbac_audit_logs_and_last_owner_guard(client: TestClient) -> None:
    ws_id, owner_headers = _register_owner(client)

    # Invite an AGENT with known temporary password
    inv_res = client.post(
        f"/api/v1/workspaces/{ws_id}/members",
        headers=owner_headers,
        json={
            "email": "agent@vswclinic.in",
            "full_name": "Support Agent",
            "role": "AGENT",
            "temporary_password": "AgentPass123",
        },
    )
    assert inv_res.status_code == 201
    agent_membership_id = inv_res.json()["membership_id"]

    # Agent logs in and is blocked from billing & audit logs (403)
    agent_login = client.post(
        "/api/v1/auth/login",
        json={"email": "agent@vswclinic.in", "password": "AgentPass123"},
    )
    assert agent_login.status_code == 200
    agent_headers = {
        "Authorization": f"Bearer {agent_login.json()['access_token']}",
        "X-Workspace-Id": ws_id,
    }
    assert (
        client.post(
            "/api/v1/billing/credits/topup",
            headers=agent_headers,
            json={"amount": 50, "description": "Unauthorized"},
        ).status_code
        == 403
    )
    assert client.get(f"/api/v1/workspaces/{ws_id}/audit-logs", headers=agent_headers).status_code == 403

    # Owner updates agent role, then removes agent; last owner cannot be removed
    upd_res = client.patch(
        f"/api/v1/workspaces/{ws_id}/members/{agent_membership_id}",
        headers=owner_headers,
        json={"role": "CAMPAIGN_MANAGER"},
    )
    assert upd_res.status_code == 200
    assert upd_res.json()["role"] == "CAMPAIGN_MANAGER"

    members = client.get(f"/api/v1/workspaces/{ws_id}/members", headers=owner_headers).json()
    owner_member = next(m for m in members if m["role"] == "BUSINESS_OWNER")
    assert (
        client.delete(
            f"/api/v1/workspaces/{ws_id}/members/{owner_member['membership_id']}",
            headers=owner_headers,
        ).status_code
        == 409
    )

    assert (
        client.delete(
            f"/api/v1/workspaces/{ws_id}/members/{agent_membership_id}",
            headers=owner_headers,
        ).status_code
        == 200
    )

    audit_res = client.get(f"/api/v1/workspaces/{ws_id}/audit-logs", headers=owner_headers)
    assert audit_res.status_code == 200
    actions = [item["action"] for item in audit_res.json()["items"]]
    assert "TEAM_MEMBER_ADDED" in actions
    assert "TEAM_MEMBER_UPDATED" in actions
    assert "TEAM_MEMBER_REMOVED" in actions


def test_csv_import_suppression_removal_template_delete_and_bulk_process(
    client: TestClient,
) -> None:
    _ws_id, headers = _register_owner(client, email="bulk@vswstore.in", org_name="VSW Store", business_type="RETAIL")

    csv_body = (
        "full_name,phone,city,target_category,consent_status\n"
        "Asha Iyer,9810010011,Chennai,RETAIL,VERIFIED\n"
        "Vikram Das,9810010011,Chennai,RETAIL,VERIFIED\n"
        "Bad Number,123,Delhi,RETAIL,VERIFIED\n"
    )
    imp_res = client.post(
        "/api/v1/contacts/import",
        headers=headers,
        json={"csv_text": csv_body},
    )
    assert imp_res.status_code == 201
    imp_data = imp_res.json()
    assert imp_data["created_count"] == 1
    assert imp_data["skipped_duplicate_count"] == 1
    assert imp_data["invalid_format_count"] == 1

    # Opt-out and then remove suppression cleanly
    opt_res = client.post(
        "/api/v1/consent/opt-out",
        headers=headers,
        json={"phone_e164": "+919810010011", "reason": "Test opt out"},
    )
    assert opt_res.status_code == 201
    supp_id = opt_res.json()["id"]
    assert client.delete(f"/api/v1/consent/suppressions/{supp_id}", headers=headers).status_code == 200

    # Re-verify contact consent after removing suppression
    contact_id = imp_data["items"][0]["id"]
    client.post(
        "/api/v1/consent/record",
        headers=headers,
        json={
            "contact_id": contact_id,
            "consent_source": "WEB_FORM",
            "consent_purpose": "Retail offers",
            "evidence_ref": "form_42",
            "message_category": "MARKETING",
            "status": "VERIFIED",
        },
    )

    # Create temporary template & delete, plus create active approved template
    tmp_tpl = client.post(
        "/api/v1/templates",
        headers=headers,
        json={
            "name": "temp_unused",
            "category": "MARKETING",
            "target_category": "RETAIL",
            "language": "en",
            "body_text": "Temporary template body text.",
        },
    ).json()
    assert client.delete(f"/api/v1/templates/{tmp_tpl['id']}", headers=headers).status_code == 200

    live_tpl = client.post(
        "/api/v1/templates",
        headers=headers,
        json={
            "name": "festival_sale",
            "category": "MARKETING",
            "target_category": "RETAIL",
            "language": "en",
            "body_text": "Hi {{1}}, enjoy our festival sale today!",
        },
    ).json()
    client.post(f"/api/v1/templates/{live_tpl['id']}/submit", headers=headers)

    client.post(
        "/api/v1/billing/credits/topup",
        headers=headers,
        json={"amount": 25, "description": "Bulk test pack"},
    )
    enq = client.post(
        "/api/v1/bulk-sender/enqueue",
        headers=headers,
        json={
            "campaign_name": "Festival Sale Blast",
            "template_id": live_tpl["id"],
            "target_category": "RETAIL",
        },
    )
    assert enq.status_code == 201
    run_id = enq.json()["id"]

    proc = client.post(f"/api/v1/bulk-sender/runs/{run_id}/process", headers=headers)
    assert proc.status_code == 200
    assert proc.json()["status"] == "COMPLETED"
    assert proc.json()["processed_count"] == 1
    assert proc.json()["failed_count"] == 0
