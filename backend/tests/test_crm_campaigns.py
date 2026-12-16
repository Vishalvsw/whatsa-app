from fastapi.testclient import TestClient


def _auth_headers(client: TestClient, email: str, org_name: str, business_type: str = "SCHOOL") -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Priya Nair",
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


def test_contacts_consent_templates_and_campaign_compliance_flow(client: TestClient) -> None:
    headers = _auth_headers(client, "admissions@oakridge.edu", "Oakridge Academy", "SCHOOL")

    # Create two contacts: one verified after consent, one opted out
    c1 = client.post(
        "/api/v1/contacts",
        headers=headers,
        json={
            "full_name": "Ananya Parent",
            "phone_raw": "9845011223",
            "country_code": "+91",
            "target_category": "SCHOOL",
            "consent_status": "MISSING",
        },
    )
    assert c1.status_code == 201
    c1_id = c1.json()["id"]
    assert c1.json()["phone_e164"] == "+919845011223"

    c2 = client.post(
        "/api/v1/contacts",
        headers=headers,
        json={
            "full_name": "Rohan Parent",
            "phone_raw": "9845099887",
            "country_code": "+91",
            "target_category": "SCHOOL",
            "consent_status": "VERIFIED",
        },
    )
    assert c2.status_code == 201

    # Record verified consent for c1, opt out c2
    consent_res = client.post(
        "/api/v1/consent/record",
        headers=headers,
        json={
            "contact_id": c1_id,
            "consent_source": "Admission Form",
            "consent_purpose": "Admissions Updates",
            "evidence_ref": "form_2026_01",
            "message_category": "MARKETING",
            "status": "VERIFIED",
        },
    )
    assert consent_res.status_code == 201

    opt_out_res = client.post(
        "/api/v1/consent/opt-out",
        headers=headers,
        json={
            "phone_e164": "+919845099887",
            "reason": "Replied STOP",
            "keyword_matched": "STOP",
        },
    )
    assert opt_out_res.status_code == 201

    # Create and approve WhatsApp template
    tpl_res = client.post(
        "/api/v1/templates",
        headers=headers,
        json={
            "name": "school_admissions_open",
            "category": "MARKETING",
            "target_category": "SCHOOL",
            "body_text": "Admissions open for 2026-27 academic session.",
        },
    )
    assert tpl_res.status_code == 201
    tpl_id = tpl_res.json()["id"]

    submit_res = client.post(f"/api/v1/templates/{tpl_id}/submit", headers=headers)
    assert submit_res.status_code == 200
    assert submit_res.json()["approval_status"] == "APPROVED"

    # Draft, validate compliance, approve, and dispatch campaign
    cmp_res = client.post(
        "/api/v1/campaigns",
        headers=headers,
        json={
            "name": "School Admissions Broadcast",
            "objective": "Invite verified parents to campus tour",
            "template_id": tpl_id,
            "target_category": "SCHOOL",
        },
    )
    assert cmp_res.status_code == 201
    cmp_id = cmp_res.json()["id"]

    val_res = client.post(
        f"/api/v1/campaigns/{cmp_id}/validate-compliance",
        headers=headers,
        json={"audience_scope": "CATEGORY"},
    )
    assert val_res.status_code == 200
    assert val_res.json()["eligible_count"] == 1
    assert val_res.json()["excluded_count"] == 1

    app_res = client.post(f"/api/v1/campaigns/{cmp_id}/approve", headers=headers)
    assert app_res.status_code == 200
    assert app_res.json()["status"] == "APPROVED"

    disp_res = client.post(f"/api/v1/campaigns/{cmp_id}/dispatch", headers=headers)
    assert disp_res.status_code == 200
    assert disp_res.json()["status"] == "COMPLETED"
    assert disp_res.json()["accepted_count"] == 1
