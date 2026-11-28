import re
from typing import Any
from .phone_e164 import normalize_phone_e164, PhoneNormalizationResult

EMAIL_REGEX = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")


def validate_contact_row(
    row: dict[str, Any],
    default_region: str = "IN",
) -> tuple[PhoneNormalizationResult, bool | None, list[str]]:
    issues: list[str] = []

    phone_result = normalize_phone_e164(
        row.get("phone_raw"),
        row.get("country_code"),
        default_region=default_region,
    )
    if not phone_result.valid and phone_result.issue_code:
        issues.append(phone_result.issue_code)

    full_name = str(row.get("full_name") or "").strip()
    if not full_name:
        issues.append("MISSING_NAME")

    email = str(row.get("email") or "").strip()
    email_valid: bool | None = None
    if email:
        email_valid = bool(EMAIL_REGEX.match(email))
        if not email_valid:
            issues.append("INVALID_EMAIL_FORMAT")

    return phone_result, email_valid, issues
