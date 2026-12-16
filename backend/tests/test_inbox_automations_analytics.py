from fastapi.testclient import TestClient


def _auth_headers(client: TestClient, email: str, org_name: str, business_type: str = "HOME_CLEANING") -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Kiran Patel",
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


def test_inbox_takeover_automations_and_analytics(client: TestClient) -> None:
    headers = _auth_headers(client, "ops@sparklehome.in", "Sparkle Home Cleaning", "HOME_CLEANING")

    # Create inbox conversation & test human takeover + reply + handback
    conv_res = client.post(
        "/api/v1/inbox/conversations",
        headers=headers,
        json={
            "contact_name": "Meera Joshi",
            "contact_phone": "+919880012345",
            "category": "HOME_CLEANING",
            "initial_message": "Need pricing for 3BHK deep cleaning this Saturday",
        },
    )
    assert conv_res.status_code == 201
    conv_id = conv_res.json()["id"]

    takeover_res = client.post(
        f"/api/v1/inbox/conversations/{conv_id}/takeover",
        headers=headers,
    )
    assert takeover_res.status_code == 200
    assert takeover_res.json()["status"] == "HUMAN_ACTIVE"

    msg_res = client.post(
        f"/api/v1/inbox/conversations/{conv_id}/messages",
        headers=headers,
        json={"body": "Our 3BHK deep clean package is Rs 4,499 with Saturday 10am slot."},
    )
    assert msg_res.status_code == 200
    assert len(msg_res.json()["messages"]) == 2

    handback_res = client.post(
        f"/api/v1/inbox/conversations/{conv_id}/handback-ai",
        headers=headers,
    )
    assert handback_res.status_code == 200
    assert handback_res.json()["status"] == "AI_ACTIVE"

    # Automation rules CRUD
    rule_res = client.post(
        "/api/v1/automations",
        headers=headers,
        json={
            "name": "Deep Clean Quote Responder",
            "description": "Replies to sofa and 3BHK quote queries",
            "trigger_type": "KEYWORD",
            "keywords": ["3BHK", "SOFA", "CLEANING"],
            "target_category": "HOME_CLEANING",
            "action_type": "AI_REPLY",
            "enabled": True,
        },
    )
    assert rule_res.status_code == 201
    rule_id = rule_res.json()["id"]

    patch_res = client.patch(
        f"/api/v1/automations/{rule_id}",
        headers=headers,
        json={"enabled": False},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["enabled"] is False

    # Analytics summary reflects inbox + automation counts
    analytics_res = client.get("/api/v1/analytics", headers=headers)
    assert analytics_res.status_code == 200
    analytics_data = analytics_res.json()
    assert analytics_data["inbox"]["total_conversations"] == 1
    assert analytics_data["inbox"]["human_reply_messages"] == 1
    assert analytics_data["automations"]["total_rules"] == 1

    del_res = client.delete(f"/api/v1/automations/{rule_id}", headers=headers)
    assert del_res.status_code == 200
