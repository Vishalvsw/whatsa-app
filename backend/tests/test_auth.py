from fastapi.testclient import TestClient


def test_register_login_refresh_and_logout_flow(client: TestClient) -> None:
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Rahul Sharma",
            "email": "rahul@schoolhub.in",
            "password": "Password123",
            "organization_name": "Sunrise Public School",
            "business_type": "SCHOOL",
            "timezone": "Asia/Kolkata",
        },
    )
    assert reg_res.status_code == 201
    reg_data = reg_res.json()
    assert reg_data["user"]["email"] == "rahul@schoolhub.in"
    assert reg_data["token_type"] == "bearer"
    assert len(reg_data["workspaces"]) == 1
    assert reg_data["workspaces"][0]["business_type"] == "SCHOOL"
    assert reg_data["workspaces"][0]["role"] == "BUSINESS_OWNER"
    assert "vsw_refresh_token" in reg_res.cookies

    access_token = reg_data["access_token"]
    refresh_token = reg_data["refresh_token"]

    me_res = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert me_res.status_code == 200
    assert me_res.json()["user"]["full_name"] == "Rahul Sharma"

    # Refresh token rotation via JSON body
    refresh_res = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": refresh_token},
    )
    assert refresh_res.status_code == 200
    new_access = refresh_res.json()["access_token"]

    # Reusing rotated refresh token must fail and revoke session
    reuse_res = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": refresh_token},
    )
    assert reuse_res.status_code == 401
    assert reuse_res.json()["code"] == "REFRESH_TOKEN_REUSED"

    # Login creates a valid session and sets refresh cookie
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "rahul@schoolhub.in", "password": "Password123"},
    )
    assert login_res.status_code == 200
    login_access = login_res.json()["access_token"]
    assert "vsw_refresh_token" in login_res.cookies

    # Refresh works via HttpOnly cookie with empty body
    cookie_refresh = client.post("/api/v1/auth/refresh")
    assert cookie_refresh.status_code == 200
    assert cookie_refresh.json()["access_token"]

    # Logout revokes that session
    logout_res = client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {login_access}"},
    )
    assert logout_res.status_code == 200

    revoked_me = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {login_access}"},
    )
    assert revoked_me.status_code == 401
    assert new_access


def test_register_camelcase_duplicate_and_change_password(client: TestClient) -> None:
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "fullName": "Nisha Menon",
            "email": "nisha@retailhub.in",
            "password": "Password123",
            "organizationName": "Retail Hub",
            "businessType": "RETAIL",
        },
    )
    assert reg_res.status_code == 201
    token = reg_res.json()["access_token"]

    # Duplicate email returns 409
    dup_res = client.post(
        "/api/v1/auth/register",
        json={
            "fullName": "Nisha Menon",
            "email": "nisha@retailhub.in",
            "password": "Password123",
            "organizationName": "Retail Hub",
            "businessType": "RETAIL",
        },
    )
    assert dup_res.status_code == 409

    # Wrong password returns 401
    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "nisha@retailhub.in", "password": "WrongPassword1"},
    )
    assert bad_login.status_code == 401

    # Change password revokes active sessions and accepts new password
    chg_res = client.post(
        "/api/v1/auth/change-password",
        headers={"Authorization": f"Bearer {token}"},
        json={"currentPassword": "Password123", "newPassword": "NewPassword456"},
    )
    assert chg_res.status_code == 200
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401

    new_login = client.post(
        "/api/v1/auth/login",
        json={"email": "nisha@retailhub.in", "password": "NewPassword456"},
    )
    assert new_login.status_code == 200
