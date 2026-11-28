from dataclasses import dataclass
import phonenumbers


@dataclass
class PhoneNormalizationResult:
    valid: bool
    e164: str | None
    country_code: str | None
    issue_code: str | None
    issue_message: str | None


def normalize_phone_e164(
    raw_phone: str | None,
    raw_country_code: str | None = None,
    default_region: str = "IN",
) -> PhoneNormalizationResult:
    if not raw_phone or not str(raw_phone).strip():
        return PhoneNormalizationResult(
            valid=False,
            e164=None,
            country_code=None,
            issue_code="MISSING_PHONE",
            issue_message="Phone number is missing",
        )

    cleaned = str(raw_phone).strip()
    cc_clean = str(raw_country_code).strip() if raw_country_code else ""
    if cc_clean and not cleaned.startswith("+"):
        cc_digits = "".join(ch for ch in cc_clean if ch.isdigit())
        if cc_digits:
            cleaned = f"+{cc_digits}{cleaned}"

    try:
        parsed = phonenumbers.parse(cleaned, None if cleaned.startswith("+") else default_region)
        if not phonenumbers.is_possible_number(parsed) or not phonenumbers.is_valid_number(parsed):
            return PhoneNormalizationResult(
                valid=False,
                e164=None,
                country_code=f"+{parsed.country_code}" if parsed.country_code else None,
                issue_code="INVALID_PHONE_FORMAT",
                issue_message=f"Phone number '{raw_phone}' failed E.164 validation",
            )
        e164 = phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.E164)
        return PhoneNormalizationResult(
            valid=True,
            e164=e164,
            country_code=f"+{parsed.country_code}",
            issue_code=None,
            issue_message=None,
        )
    except phonenumbers.NumberParseException as exc:
        code = (
            "INCOMPLETE_COUNTRY_CODE"
            if exc.error_type == phonenumbers.NumberParseException.INVALID_COUNTRY_CODE
            else "INVALID_PHONE_FORMAT"
        )
        return PhoneNormalizationResult(
            valid=False,
            e164=None,
            country_code=None,
            issue_code=code,
            issue_message=str(exc),
        )
