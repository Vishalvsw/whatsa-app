from pathlib import Path
from typing import Iterator
import pandas as pd
import openpyxl

COLUMN_SYNONYMS: dict[str, list[str]] = {
    "full_name": ["full_name", "fullname", "name", "customer_name", "contact_name", "first_name"],
    "phone": ["phone", "phone_number", "mobile", "whatsapp", "whatsapp_number", "contact", "tel"],
    "country_code": ["country_code", "cc", "dial_code", "isd"],
    "email": ["email", "email_address", "e-mail", "mail"],
    "city": ["city", "town"],
    "state": ["state", "province", "region"],
    "country": ["country", "nation"],
    "business_name": ["business_name", "company", "company_name", "organization"],
    "source": ["source", "lead_source", "origin"],
    "tags": ["tags", "labels", "groups"],
}


def auto_detect_mapping(headers: list[str]) -> dict[str, str]:
    mapping: dict[str, str] = {}
    lower_headers = {h.strip().lower().replace(" ", "_"): h for h in headers}
    for target_field, synonyms in COLUMN_SYNONYMS.items():
        for syn in synonyms:
            if syn in lower_headers:
                mapping[target_field] = lower_headers[syn]
                break
    return mapping


def inspect_tabular_file(file_path: str, file_type: str, preview_limit: int = 15) -> dict:
    if file_type == "csv":
        df = pd.read_csv(file_path, nrows=preview_limit, dtype=str, keep_default_na=False)
        headers = [str(c) for c in df.columns]
        with open(file_path, "rb") as fh:
            estimated_rows = max(0, sum(1 for _ in fh) - 1)
        return {
            "detectedHeaders": headers,
            "suggestedMapping": auto_detect_mapping(headers),
            "previewRows": df.to_dict(orient="records"),
            "estimatedRows": estimated_rows,
        }

    wb = openpyxl.load_workbook(file_path, read_only=True, data_only=True)
    ws = wb.active
    rows_iter = ws.iter_rows(values_only=True)
    header_row = next(rows_iter, ())
    headers = [str(c).strip() if c is not None else f"col_{idx}" for idx, c in enumerate(header_row)]
    preview_rows: list[dict] = []
    for _ in range(preview_limit):
        r = next(rows_iter, None)
        if r is None:
            break
        preview_rows.append(
            {headers[i]: ("" if i >= len(r) or r[i] is None else str(r[i])) for i in range(len(headers))}
        )
    estimated_rows = max(0, (ws.max_row or 1) - 1)
    wb.close()
    return {
        "detectedHeaders": headers,
        "suggestedMapping": auto_detect_mapping(headers),
        "previewRows": preview_rows,
        "estimatedRows": estimated_rows,
    }


def stream_tabular_chunks(
    file_path: str, file_type: str, chunk_size: int = 5000
) -> Iterator[list[dict[str, str]]]:
    if file_type == "csv":
        for chunk in pd.read_csv(
            file_path, chunksize=chunk_size, dtype=str, keep_default_na=False
        ):
            yield chunk.to_dict(orient="records")
        return

    wb = openpyxl.load_workbook(file_path, read_only=True, data_only=True)
    ws = wb.active
    rows_iter = ws.iter_rows(values_only=True)
    header_row = next(rows_iter, None)
    if not header_row:
        wb.close()
        return

    headers = [str(c).strip() if c is not None else f"col_{idx}" for idx, c in enumerate(header_row)]
    batch: list[dict[str, str]] = []
    for row in rows_iter:
        record = {
            headers[i]: ("" if i >= len(row) or row[i] is None else str(row[i]))
            for i in range(len(headers))
        }
        batch.append(record)
        if len(batch) >= chunk_size:
            yield batch
            batch = []
    if batch:
        yield batch
    wb.close()
