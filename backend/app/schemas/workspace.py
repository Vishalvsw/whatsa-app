from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.schemas.auth import BusinessTypeLiteral

WorkspaceRoleLiteral = Literal[
    "BUSINESS_OWNER",
    "BUSINESS_ADMIN",
    "CAMPAIGN_MANAGER",
    "AGENT",
    "VIEWER",
]
MemberStatusLiteral = Literal["ACTIVE", "SUSPENDED"]


class WorkspaceCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    business_type: BusinessTypeLiteral = "GENERAL"
    timezone: str = Field(default="Asia/Kolkata", min_length=2, max_length=64)
    country_code: str = Field(default="IN", min_length=2, max_length=8)
    website: Optional[str] = Field(default=None, max_length=255)
    support_phone: Optional[str] = Field(default=None, max_length=40)


class WorkspaceUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    business_type: Optional[BusinessTypeLiteral] = None
    timezone: Optional[str] = Field(default=None, min_length=2, max_length=64)
    country_code: Optional[str] = Field(default=None, min_length=2, max_length=8)
    website: Optional[str] = Field(default=None, max_length=255)
    support_phone: Optional[str] = Field(default=None, max_length=40)


class WorkspaceSwitchResponse(BaseModel):
    ok: bool = True
    active_workspace_id: str


class WorkspaceMemberInviteRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(default="Team Member", min_length=2, max_length=120)
    role: WorkspaceRoleLiteral = "AGENT"
    temporary_password: Optional[str] = Field(default=None, min_length=8, max_length=128)


class WorkspaceMemberUpdateRequest(BaseModel):
    role: Optional[WorkspaceRoleLiteral] = None
    status: Optional[MemberStatusLiteral] = None


class WorkspaceMemberOut(BaseModel):
    membership_id: str
    user_id: str
    email: str
    full_name: str
    role: str
    status: str
    created_at: datetime


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: Optional[str] = None
    actor_user_id: Optional[str] = None
    actor_email: str
    action: str
    resource_type: str
    resource_id: Optional[str] = None
    metadata_json: dict[str, Any] = Field(default_factory=dict)
    ip_address: str
    created_at: datetime


class AuditLogListResponse(BaseModel):
    items: list[AuditLogOut]
    total: int
