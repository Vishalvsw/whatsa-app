import secrets
from functools import lru_cache
from typing import List

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_EPHEMERAL_DEV_JWT_SECRET = secrets.token_urlsafe(48)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "VSW Engage AI API"
    app_version: str = "1.0.0"
    app_env: str = "development"
    debug: bool = False
    api_v1_prefix: str = "/api/v1"

    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/vsw_engage"

    jwt_secret_key: str = ""
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7

    allowed_origins: List[str] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"]
    )
    redis_url: str = ""
    credentials_encryption_key: str = ""
    meta_webhook_verify_token: str = ""
    meta_app_secret: str = ""
    gemini_api_key: str = ""
    rate_limit_auth_per_minute: int = 60

    @field_validator("allowed_origins", mode="before")
    @classmethod
    def parse_allowed_origins(cls, value: object) -> List[str]:
        if isinstance(value, str):
            raw = value.strip()
            if not raw:
                return []
            if raw.startswith("["):
                import json

                parsed = json.loads(raw)
                return [str(o).strip() for o in parsed if str(o).strip()]
            return [item.strip() for item in raw.split(",") if item.strip()]
        if isinstance(value, list):
            return [str(item).strip() for item in value if str(item).strip()]
        return ["http://localhost:3000"]

    @property
    def effective_jwt_secret(self) -> str:
        secret = self.jwt_secret_key.strip()
        if secret:
            return secret
        if self.app_env.lower() == "production":
            raise RuntimeError("JWT_SECRET_KEY must be configured in production.")
        return _EPHEMERAL_DEV_JWT_SECRET


@lru_cache
def get_settings() -> Settings:
    return Settings()
