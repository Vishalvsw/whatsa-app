from datetime import datetime
from typing import Literal, Optional

from pydantic import AliasChoices, BaseModel, ConfigDict, EmailStr, Field, field_validator

BusinessTypeLiteral = Literal[
    "SCHOOL",
    "HOME_CLEANING",
    "RESTAURANT",
    "REAL_ESTATE",
    "RETAIL",
    "HOTEL",
    "HOSPITAL_CLINIC",
    "COLLEGE",
    "MARKETING_AGENCY",
    "GENERAL",
]


def _validate_password_strength(value: str) -> str:
    if len(value) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if not any(ch.isalpha() for ch in value) or not any(ch.isdigit() for ch in value):
        raise ValueError("Password must include at least one letter and one number.")
    return value


class RegisterRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    full_name: str = Field(
        min_length=2,
        max_length=120,
        validation_alias=AliasChoices("full_name", "fullName"),
    )
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    organization_name: Optional[str] = Field(
        default=None,
        min_length=2,
        max_length=160,
        validation_alias=AliasChoices("organization_name", "organizationName"),
    )
    business_type: BusinessTypeLiteral = Field(
        default="GENERAL",
        validation_alias=AliasChoices("business_type", "businessType"),
    )
    timezone: str = Field(default="Asia/Kolkata", min_length=2, max_length=64)

    @field_validator("password")
    @classmethod
    def check_password(cls, value: str) -> str:
        return _validate_password_strength(value)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class RefreshTokenRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    refresh_token: Optional[str] = Field(
        default=None,
        min_length=20,
        validation_alias=AliasChoices("refresh_token", "refreshToken"),
    )


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("password")
    @classmethod
    def check_password(cls, value: str) -> str:
        return _validate_password_strength(value)


class ChangePasswordRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    current_password: str = Field(
        min_length=1,
        max_length=128,
        validation_alias=AliasChoices("current_password", "currentPassword"),
    )
    new_password: str = Field(
        min_length=8,
        max_length=128,
        validation_alias=AliasChoices("new_password", "newPassword"),
    )

    @field_validator("new_password")
    @classmethod
    def check_new_password(cls, value: str) -> str:
        return _validate_password_strength(value)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    full_name: str
    email_verified: bool
    auth_provider: str
    timezone: str
    platform_role: str
    created_at: datetime


class WorkspaceSummaryOut(BaseModel):
    id: str
    organization_id: str
    name: str
    business_type: str
    timezone: str
    country_code: str
    website: Optional[str] = None
    support_phone: Optional[str] = None
    is_demo: bool
    role: str
    plan_tier: str
    organization_name: str
    created_at: datetime
    updated_at: datetime


class AuthSessionResponse(BaseModel):
    user: UserOut
    access_token: str
    refresh_token: str
    token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    session_id: str
    active_workspace_id: Optional[str] = None
    workspaces: list[WorkspaceSummaryOut]


class MeResponse(BaseModel):
    user: UserOut
    session_id: str
    active_workspace_id: Optional[str] = None
    workspaces: list[WorkspaceSummaryOut]


class SessionInfoOut(BaseModel):
    id: str
    user_id: str
    active_workspace_id: Optional[str] = None
    device_label: str
    ip_address: str
    user_agent: str
    created_at: datetime
    last_seen_at: datetime
    expires_at: datetime
    is_current: bool


class ForgotPasswordResponse(BaseModel):
    ok: bool = True
    message: str
    preview_token: Optional[str] = None


# Conventional aliases for direct imports from app.schemas.user
UserRegisterRequest = RegisterRequest
UserLoginRequest = LoginRequest
UserResponse = UserOut
TokenResponse = AuthSessionResponse
