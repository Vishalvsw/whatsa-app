import csv
import io
import json
import os
import tempfile
import uuid
from datetime import datetime, timezone
import boto3
import psycopg
from app.config import settings
from app.parsers.tabular_stream import stream_tabular_chunks
from app.validators.quality import validate_contact_row


def _resolve_file(file_key: str, local_path: str | None) -> tuple[str, bool]:
    if settings.STORAGE_PROVIDER == "local":
        if local_path and os.path.exists(local_path):
            return local_path, False
        candidate = os.path.abspath(os.path.join(settings.LOCAL_STORAGE_DIR, file_key))
        if os.path.exists(candidate):
            return candidate, False
        # Check relative to repo root
        repo_candidate = os.path.abspath(os.path.join("../../", settings.LOCAL_STORAGE_DIR, file_key))
        return repo_candidate, False

    s3 = boto3.client(
        "s3",
        region_name=settings.S3_REGION,
        endpoint_url=settings.S3_ENDPOINT or None,
        aws_access_key_id=settings.S3_ACCESS_KEY or None,
        aws_secret_access_key=settings.S3_SECRET_KEY or None,
    )
    suffix = ".xlsx" if file_key.endswith(".xlsx") else ".csv"
    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
    tmp.close()
    s3.download_file(settings.S3_BUCKET, file_key, tmp.name)
    return tmp.name, True


def _save_error_report(tenant_id: str, import_id: str, errors: list[tuple]) -> str | None:
    if not errors:
        return None
    report_key = f"imports/{tenant_id}/{import_id}_errors.csv"
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["row_number", "error_code", "error_message", "raw_data"])
    for row_num, code, msg, raw_json in errors:
        writer.writerow([row_num, code, msg, raw_json])

    data_bytes = buf.getvalue().encode("utf-8")
    if settings.STORAGE_PROVIDER == "local":
        out_path = os.path.abspath(os.path.join(settings.LOCAL_STORAGE_DIR, report_key))
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        with open(out_path, "wb") as fh:
            fh.write(data_bytes)
        return report_key

    s3 = boto3.client(
        "s3",
        region_name=settings.S3_REGION,
        endpoint_url=settings.S3_ENDPOINT or None,
        aws_access_key_id=settings.S3_ACCESS_KEY or None,
        aws_secret_access_key=settings.S3_SECRET_KEY or None,
    )
    s3.put_object(Bucket=settings.S3_BUCKET, Key=report_key, Body=data_bytes, ContentType="text/csv")
    return report_key


def run_batch_import(payload: dict) -> dict:
    import_id = payload["importId"]
    tenant_id = payload["tenantId"]
    file_key = payload["fileKey"]
    file_type = payload["fileType"]
    local_path = payload.get("localPath")
    mapping = payload.get("columnMapping") or {}
    default_cc = payload.get("defaultCountryCode") or "IN"
    consent_default = payload.get("consentDefault") or "MISSING"

    resolved_path, should_cleanup = _resolve_file(file_key, local_path)
    seen_in_file: set[str] = set()
    error_csv_rows: list[tuple] = []

    total_rows = 0
    processed_rows = 0
    valid_rows = 0
    invalid_rows = 0
    duplicate_rows = 0

    try:
        with psycopg.connect(settings.DATABASE_URL) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE contact_imports SET status = 'PROCESSING', started_at = NOW(), updated_at = NOW() WHERE id = %s",
                    (import_id,),
                )
                cur.execute(
                    "SELECT phone_e164 FROM contacts WHERE tenant_id = %s AND deleted_at IS NULL AND phone_e164 IS NOT NULL",
                    (tenant_id,),
                )
                existing_phones = {r[0] for r in cur.fetchall()}

                cur.execute(
                    "SELECT phone_e164 FROM suppression_list WHERE tenant_id = %s",
                    (tenant_id,),
                )
                suppressed_phones = {r[0] for r in cur.fetchall()}
            conn.commit()

            row_num = 1
            for chunk in stream_tabular_chunks(resolved_path, file_type, chunk_size=settings.BATCH_SIZE):
                contact_params: list[tuple] = []
                error_params: list[tuple] = []
                now_ts = datetime.now(timezone.utc)

                for raw_row in chunk:
                    row_num += 1
                    total_rows += 1
                    processed_rows += 1

                    mapped = {
                        "full_name": raw_row.get(mapping.get("full_name", "full_name"), ""),
                        "phone_raw": raw_row.get(mapping.get("phone", "phone"), ""),
                        "country_code": raw_row.get(mapping.get("country_code", "country_code"), ""),
                        "email": raw_row.get(mapping.get("email", "email"), ""),
                        "city": raw_row.get(mapping.get("city", "city"), ""),
                        "state": raw_row.get(mapping.get("state", "state"), ""),
                        "country": raw_row.get(mapping.get("country", "country"), ""),
                        "business_name": raw_row.get(mapping.get("business_name", "business_name"), ""),
                        "source": raw_row.get(mapping.get("source", "source"), "") or "bulk_import",
                    }

                    phone_res, email_valid, issues = validate_contact_row(
                        mapped, default_region=default_cc
                    )

                    dup_status = "UNIQUE"
                    is_suppressed = False
                    consent_status = consent_default

                    if phone_res.valid and phone_res.e164:
                        if phone_res.e164 in seen_in_file:
                            dup_status = "DUPLICATE_IN_FILE"
                            duplicate_rows += 1
                            issues.append("DUPLICATE_IN_FILE")
                        elif phone_res.e164 in existing_phones:
                            dup_status = "DUPLICATE_IN_TENANT"
                            duplicate_rows += 1
                            issues.append("DUPLICATE_IN_TENANT")
                        else:
                            seen_in_file.add(phone_res.e164)
                            valid_rows += 1

                        if phone_res.e164 in suppressed_phones:
                            is_suppressed = True
                            consent_status = "WITHDRAWN"
                    else:
                        invalid_rows += 1
                        err_code = phone_res.issue_code or "INVALID_ROW"
                        err_msg = phone_res.issue_message or "Invalid contact record"
                        raw_json = json.dumps(raw_row)
                        error_params.append(
                            (str(uuid.uuid4()), tenant_id, import_id, row_num, raw_json, err_code, err_msg, now_ts)
                        )
                        if len(error_csv_rows) < 50000:
                            error_csv_rows.append((row_num, err_code, err_msg, raw_json))

                    contact_params.append(
                        (
                            str(uuid.uuid4()),
                            tenant_id,
                            import_id,
                            mapped["full_name"] or None,
                            str(mapped["phone_raw"] or "")[:40],
                            phone_res.country_code,
                            phone_res.e164,
                            mapped["email"] or None,
                            email_valid,
                            mapped["city"] or None,
                            mapped["state"] or None,
                            mapped["country"] or None,
                            mapped["business_name"] or None,
                            mapped["source"],
                            json.dumps({}),
                            "VALID" if phone_res.valid else "INVALID",
                            dup_status,
                            "UNKNOWN",
                            consent_status,
                            is_suppressed,
                            json.dumps(issues),
                            now_ts,
                            now_ts,
                        )
                    )

                with conn.cursor() as cur:
                    if contact_params:
                        cur.executemany(
                            """
                            INSERT INTO contacts (
                              id, tenant_id, import_id, full_name, phone_raw, country_code, phone_e164,
                              email, email_valid, city, state, country, business_name, source,
                              custom_fields, format_status, duplicate_status, whatsapp_eligibility,
                              consent_status, is_suppressed, quality_issues, created_at, updated_at
                            ) VALUES (
                              %s, %s, %s, %s, %s, %s, %s,
                              %s, %s, %s, %s, %s, %s, %s,
                              %s::jsonb, %s::"ContactFormatStatus", %s::"ContactDuplicateStatus", %s::"WhatsAppEligibilityStatus",
                              %s::"ConsentStatus", %s, %s::jsonb, %s, %s
                            )
                            """,
                            contact_params,
                        )
                    if error_params:
                        cur.executemany(
                            """
                            INSERT INTO contact_import_errors (
                              id, tenant_id, import_id, row_number, raw_data, error_code, error_message, created_at
                            ) VALUES (%s, %s, %s, %s, %s::jsonb, %s, %s, %s)
                            """,
                            error_params,
                        )
                    cur.execute(
                        """
                        UPDATE contact_imports
                        SET total_rows = %s, processed_rows = %s, valid_rows = %s,
                            invalid_rows = %s, duplicate_rows = %s, updated_at = NOW()
                        WHERE id = %s
                        """,
                        (total_rows, processed_rows, valid_rows, invalid_rows, duplicate_rows, import_id),
                    )
                conn.commit()

            report_key = _save_error_report(tenant_id, import_id, error_csv_rows)
            final_status = "COMPLETED_WITH_ERRORS" if invalid_rows > 0 else "COMPLETED"
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE contact_imports
                    SET status = %s::"ImportStatus", error_report_key = %s,
                        completed_at = NOW(), updated_at = NOW()
                    WHERE id = %s
                    """,
                    (final_status, report_key, import_id),
                )
            conn.commit()

        return {
            "importId": import_id,
            "status": final_status,
            "totalRows": total_rows,
            "validRows": valid_rows,
            "invalidRows": invalid_rows,
            "duplicateRows": duplicate_rows,
            "errorReportKey": report_key,
        }
    finally:
        if should_cleanup and os.path.exists(resolved_path):
            os.remove(resolved_path)
