from fastapi.testclient import TestClient


def _register_user(client: TestClient, email: str, org_name: str, business_type: str = "RETAIL") -> dict:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Tenant Owner",
            "email": email,
            "password": "Password123",
            "organization_name": org_name,
            "business_type": business_type,
        },
    )
    assert res.status_code == 201
    return res.json()


def test_workspace_crud_and_cross_tenant_isolation(client: TestClient) -> None:
    tenant_a = _register_user(client, "owner.a@example.com", "CleanPro Services", "HOME_CLEANING")
    tenant_b = _register_user(client, "owner.b@example.com", "Urban Realty", "REAL_ESTATE")

    token_a = tenant_a["access_token"]
    token_b = tenant_b["access_token"]
    ws_a_id = tenant_a["active_workspace_id"]
    ws_b_id = tenant_b["active_workspace_id"]

    # Tenant A creates a second workspace
    create_res = client.post(
        "/api/v1/workspaces",
        headers={"Authorization": f"Bearer {token_a}"},
        json={
            "name": "Spice Garden Bistro",
            "business_type": "RESTAURANT",
            "timezone": "Asia/Kolkata",
            "country_code": "IN",
        },
    )
    assert create_res.status_code == 201
    ws_a2_id = create_res.json()["id"]

    # Tenant A updates own workspace
    patch_res = client.patch(
        f"/api/v1/workspaces/{ws_a2_id}",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"name": "Spice Garden Cafe"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["name"] == "Spice Garden Cafe"

    # Cross-tenant access must be blocked (403)
    forbidden_switch = client.post(
        f"/api/v1/workspaces/{ws_a_id}/switch",
        headers={"Authorization": f"Bearer {token_b}"},
    )
    assert forbidden_switch.status_code == 403

    forbidden_members = client.get(
        f"/api/v1/workspaces/{ws_b_id}/members",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert forbidden_members.status_code == 403
