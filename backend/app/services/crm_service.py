import csv
import io
import re
import secrets
from typing import Optional

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.models.base import utc_now
from app.models.crm import (
    Campaign,
    ConsentRecord,
    Contact,
    SuppressionEntry,
    WhatsAppTemplate,
)
from app.models.user import User
from app.repositories.crm_repo import CrmRepository
from app.repositories.workspace_repo import WorkspaceRepository
from app.schemas.crm import (
    CampaignCreateRequest,
    CampaignOut,
    CampaignUpdateRequest,
    CampaignValidateRequest,
    ConsentCountsOut,
    ConsentRecordCreateRequest,
    ConsentRecordOut,
    ConsentSummaryResponse,
    ContactCreateRequest,
    ContactImportRequest,
    ContactImportResponse,
    ContactListResponse,
    ContactOut,
    ContactUpdateRequest,
    OptOutRequest,
    SuppressionEntryOut,
    TemplateCreateRequest,
    TemplateOut,
)


def normalize_phone_e164(phone_raw: str, country_code: str = "+91") -> tuple[Optional[str], str]:
    cleaned = re.sub(r"[\s\-().]", "", phone_raw.strip())
    if cleaned.startswith("00"):
        cleaned = "+" + cleaned[2:]
    if cleaned.startswith("+"):
        digits = re.sub(r"\D", "", cleaned)
        candidate = f"+{digits}" if digits else None
    else:
        digits = re.sub(r"\D", "", cleaned)
        cc_digits = re.sub(r"\D", "", country_code) or "91"
        if len(digits) == 10:
            candidate = f"+{cc_digits}{digits}"
        elif 11 <= len(digits) <= 15:
            candidate = f"+{digits}"
        else:
            candidate = None

    if candidate and re.fullmatch(r"\+[1-9]\d{9,14}", candidate):
        return candidate, "VALID"
    return None, "INVALID"


class CrmService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = CrmRepository(db)
        self.ws_repo = WorkspaceRepository(db)

    def list_contacts(
        self,
        workspace_id: str,
        *,
        search: str = "",
        target_category: Optional[str] = None,
        consent_status: Optional[str] = None,
        tag: Optional[str] = None,
        lead_status: Optional[str] = None,
        assigned_owner_id: Optional[str] = None,
    ) -> ContactListResponse:
        contacts = self.repo.list_contacts(workspace_id)
        q = search.strip().lower()
        tag_filter = (tag or "").strip().lower()
        filtered: list[Contact] = []
        for c in contacts:
            if target_category and target_category != "ALL" and c.target_category != target_category:
                continue
            if consent_status and consent_status != "ALL" and c.consent_status != consent_status:
                continue
            if lead_status and lead_status != "ALL" and c.lead_status != lead_status:
                continue
            if assigned_owner_id and assigned_owner_id != "ALL" and c.assigned_owner_id != assigned_owner_id:
                continue
            if tag_filter and tag_filter not in [str(t).lower() for t in (c.tags or [])]:
                continue
            if q:
                haystack = " ".join(
                    [
                        c.full_name or "",
                        c.phone_raw or "",
                        c.phone_e164 or "",
                        c.email or "",
                        c.city or "",
                        " ".join(c.tags or []),
                    ]
                ).lower()
                if q not in haystack:
                    continue
            filtered.append(c)

        return ContactListResponse(
            items=[ContactOut.model_validate(c) for c in filtered],
            total=len(filtered),
        )

    def create_contact(
        self,
        workspace_id: str,
        payload: ContactCreateRequest,
    ) -> ContactOut:
        phone_e164, fmt_status = normalize_phone_e164(payload.phone_raw, payload.country_code)
        suppressed = False
        if phone_e164:
            if self.repo.get_contact_by_phone(workspace_id, phone_e164):
                raise AppException(
                    status.HTTP_409_CONFLICT,
                    "A contact with this phone number already exists in this workspace.",
                    code="DUPLICATE_CONTACT",
                )
            suppressed = self.repo.get_suppression_by_phone(workspace_id, phone_e164) is not None

        contact = Contact(
            workspace_id=workspace_id,
            full_name=payload.full_name.strip() if payload.full_name else None,
            phone_raw=payload.phone_raw.strip(),
            country_code=payload.country_code,
            phone_e164=phone_e164,
            email=str(payload.email).lower() if payload.email else None,
            city=payload.city.strip() if payload.city else None,
            target_category=payload.target_category,
            source=payload.source,
            format_status=fmt_status,
            consent_status="WITHDRAWN" if suppressed else payload.consent_status,
            is_suppressed=suppressed,
        )
        self.db.add(contact)
        self.db.commit()
        self.db.refresh(contact)
        return ContactOut.model_validate(contact)

    def update_contact(
        self,
        workspace_id: str,
        contact_id: str,
        payload: ContactUpdateRequest,
    ) -> ContactOut:
        contact = self.repo.get_contact(workspace_id, contact_id)
        if not contact:
            raise AppException(status.HTTP_404_NOT_FOUND, "Contact not found", code="NOT_FOUND")
        if payload.full_name is not None:
            contact.full_name = payload.full_name.strip() or None
        if payload.email is not None:
            contact.email = str(payload.email).lower()
        if payload.city is not None:
            contact.city = payload.city.strip() or None
        if payload.target_category is not None:
            contact.target_category = payload.target_category
        if payload.tags is not None:
            contact.tags = list(dict.fromkeys(t.strip() for t in payload.tags if t.strip()))
        if payload.lead_status is not None:
            contact.lead_status = payload.lead_status
        if payload.assigned_owner_id is not None:
            if payload.assigned_owner_id:
                if not self.ws_repo.get_membership(workspace_id, payload.assigned_owner_id):
                    raise AppException(
                        status.HTTP_400_BAD_REQUEST,
                        "Assigned owner must belong to this workspace.",
                        code="INVALID_OWNER",
                    )
                contact.assigned_owner_id = payload.assigned_owner_id
            else:
                contact.assigned_owner_id = None
        contact.updated_at = utc_now()
        self.db.commit()
        self.db.refresh(contact)
        return ContactOut.model_validate(contact)

    def delete_contact(self, workspace_id: str, contact_id: str) -> None:
        contact = self.repo.get_contact(workspace_id, contact_id)
        if not contact:
            raise AppException(status.HTTP_404_NOT_FOUND, "Contact not found", code="NOT_FOUND")
        contact.deleted_at = utc_now()
        self.db.commit()

    def import_contacts(
        self, workspace_id: str, payload: ContactImportRequest
    ) -> ContactImportResponse:
        rows_to_process: list[ContactCreateRequest] = list(payload.contacts)
        if payload.csv_text:
            reader = csv.DictReader(io.StringIO(payload.csv_text.strip()))
            for row in reader:
                norm = {str(k).strip().lower(): (str(v).strip() if v is not None else "") for k, v in row.items() if k}
                phone_val = norm.get("phone") or norm.get("phone_raw") or norm.get("mobile") or norm.get("whatsapp") or ""
                if not phone_val:
                    continue
                rows_to_process.append(
                    ContactCreateRequest(
                        full_name=norm.get("full_name") or norm.get("name") or None,
                        phone_raw=phone_val,
                        country_code=norm.get("country_code") or payload.default_country_code,
                        email=(norm.get("email") or None),
                        city=(norm.get("city") or None),
                        target_category=(norm.get("target_category") or payload.default_category),
                        source="CSV_IMPORT",
                        consent_status=(norm.get("consent_status") or payload.default_consent_status),
                    )
                )

        existing_phones = {
            c.phone_e164 for c in self.repo.list_contacts(workspace_id) if c.phone_e164
        }
        suppressed_phones = {s.phone_e164 for s in self.repo.list_suppressions(workspace_id)}

        created: list[Contact] = []
        skipped_duplicates = 0
        invalid_format = 0

        for item in rows_to_process:
            phone_e164, fmt_status = normalize_phone_e164(item.phone_raw, item.country_code)
            if fmt_status != "VALID" or not phone_e164:
                invalid_format += 1
                continue
            if phone_e164 in existing_phones:
                skipped_duplicates += 1
                continue

            existing_phones.add(phone_e164)
            is_suppressed = phone_e164 in suppressed_phones
            contact = Contact(
                workspace_id=workspace_id,
                full_name=item.full_name.strip() if item.full_name else None,
                phone_raw=item.phone_raw.strip(),
                country_code=item.country_code,
                phone_e164=phone_e164,
                email=str(item.email).lower() if item.email else None,
                city=item.city.strip() if item.city else None,
                target_category=item.target_category,
                source=item.source or "IMPORT",
                format_status=fmt_status,
                consent_status="WITHDRAWN" if is_suppressed else item.consent_status,
                is_suppressed=is_suppressed,
            )
            self.db.add(contact)
            created.append(contact)

        self.db.commit()
        for c in created:
            self.db.refresh(c)

        return ContactImportResponse(
            created_count=len(created),
            skipped_duplicate_count=skipped_duplicates,
            invalid_format_count=invalid_format,
            items=[ContactOut.model_validate(c) for c in created],
        )

    def get_consent_summary(self, workspace_id: str) -> ConsentSummaryResponse:
        contacts = self.repo.list_contacts(workspace_id)
        records = self.repo.list_consent_records(workspace_id)
        suppressions = self.repo.list_suppressions(workspace_id)

        verified = sum(1 for c in contacts if c.consent_status == "VERIFIED")
        under_review = sum(1 for c in contacts if c.consent_status == "UNDER_REVIEW")
        missing = sum(1 for c in contacts if c.consent_status == "MISSING")
        suppressed = sum(1 for c in contacts if c.is_suppressed)
        eligible = sum(
            1
            for c in contacts
            if c.format_status == "VALID" and c.consent_status == "VERIFIED" and not c.is_suppressed
        )

        return ConsentSummaryResponse(
            counts=ConsentCountsOut(
                total=len(contacts),
                verified=verified,
                under_review=under_review,
                missing=missing,
                suppressed=suppressed,
                eligible_audience=eligible,
            ),
            records=[ConsentRecordOut.model_validate(r) for r in records],
            suppression_list=[SuppressionEntryOut.model_validate(s) for s in suppressions],
        )

    def record_consent(
        self,
        workspace_id: str,
        payload: ConsentRecordCreateRequest,
    ) -> ConsentRecordOut:
        contact = self.repo.get_contact(workspace_id, payload.contact_id)
        if not contact:
            raise AppException(status.HTTP_404_NOT_FOUND, "Contact not found", code="NOT_FOUND")

        now = utc_now()
        record = ConsentRecord(
            workspace_id=workspace_id,
            contact_id=contact.id,
            consent_source=payload.consent_source,
            consent_purpose=payload.consent_purpose,
            evidence_ref=payload.evidence_ref,
            message_category=payload.message_category,
            status=payload.status,
            reviewed_at=now if payload.status == "VERIFIED" else None,
        )
        contact.consent_status = payload.status
        contact.is_suppressed = False
        contact.updated_at = now
        self.db.add(record)
        self.db.commit()
        self.db.refresh(record)
        return ConsentRecordOut.model_validate(record)

    def record_opt_out(self, workspace_id: str, payload: OptOutRequest) -> SuppressionEntryOut:
        phone_e164, fmt = normalize_phone_e164(payload.phone_e164)
        if fmt != "VALID" or not phone_e164:
            raise AppException(
                status.HTTP_400_BAD_REQUEST,
                "Valid E.164 phone number required.",
                code="INVALID_PHONE",
            )

        existing = self.repo.get_suppression_by_phone(workspace_id, phone_e164)
        if existing:
            return SuppressionEntryOut.model_validate(existing)

        entry = SuppressionEntry(
            workspace_id=workspace_id,
            phone_e164=phone_e164,
            reason=payload.reason,
            source="MANUAL",
            keyword_matched=payload.keyword_matched,
        )
        self.db.add(entry)

        contact = self.repo.get_contact_by_phone(workspace_id, phone_e164)
        if contact:
            contact.is_suppressed = True
            contact.consent_status = "WITHDRAWN"
            contact.updated_at = utc_now()

        self.db.commit()
        self.db.refresh(entry)
        return SuppressionEntryOut.model_validate(entry)

    def remove_suppression(self, workspace_id: str, suppression_id: str) -> None:
        entry = self.repo.get_suppression(workspace_id, suppression_id)
        if not entry:
            raise AppException(status.HTTP_404_NOT_FOUND, "Suppression entry not found", code="NOT_FOUND")
        contact = self.repo.get_contact_by_phone(workspace_id, entry.phone_e164)
        if contact:
            contact.is_suppressed = False
            if contact.consent_status == "WITHDRAWN":
                contact.consent_status = "UNDER_REVIEW"
            contact.updated_at = utc_now()
        self.db.delete(entry)
        self.db.commit()

    def list_templates(self, workspace_id: str) -> list[TemplateOut]:
        return [TemplateOut.model_validate(t) for t in self.repo.list_templates(workspace_id)]

    def create_template(
        self, workspace_id: str, payload: TemplateCreateRequest
    ) -> TemplateOut:
        tpl = WhatsAppTemplate(
            workspace_id=workspace_id,
            name=payload.name.strip(),
            category=payload.category,
            target_category=payload.target_category,
            language=payload.language,
            header_text=payload.header_text,
            body_text=payload.body_text,
            footer_text=payload.footer_text,
            cta_text=payload.cta_text,
            cta_url=payload.cta_url,
            approval_status="DRAFT",
        )
        self.db.add(tpl)
        self.db.commit()
        self.db.refresh(tpl)
        return TemplateOut.model_validate(tpl)

    def submit_template(self, workspace_id: str, template_id: str) -> TemplateOut:
        tpl = self.repo.get_template(workspace_id, template_id)
        if not tpl:
            raise AppException(status.HTTP_404_NOT_FOUND, "Template not found", code="NOT_FOUND")
        tpl.approval_status = "APPROVED"
        tpl.meta_template_id = tpl.meta_template_id or f"meta_tpl_{secrets.token_hex(4)}"
        tpl.updated_at = utc_now()
        self.db.commit()
        self.db.refresh(tpl)
        return TemplateOut.model_validate(tpl)

    def delete_template(self, workspace_id: str, template_id: str) -> None:
        tpl = self.repo.get_template(workspace_id, template_id)
        if not tpl:
            raise AppException(status.HTTP_404_NOT_FOUND, "Template not found", code="NOT_FOUND")
        self.db.delete(tpl)
        self.db.commit()

    def list_campaigns(self, workspace_id: str) -> list[CampaignOut]:
        return [CampaignOut.model_validate(c) for c in self.repo.list_campaigns(workspace_id)]

    def create_campaign(
        self, workspace_id: str, payload: CampaignCreateRequest
    ) -> CampaignOut:
        if payload.template_id:
            tpl = self.repo.get_template(workspace_id, payload.template_id)
            if not tpl:
                raise AppException(
                    status.HTTP_404_NOT_FOUND,
                    "Selected template not found in this workspace.",
                    code="TEMPLATE_NOT_FOUND",
                )
        campaign = Campaign(
            workspace_id=workspace_id,
            template_id=payload.template_id,
            name=payload.name.strip(),
            objective=payload.objective.strip(),
            target_category=payload.target_category,
            language=payload.language,
            status="DRAFT",
        )
        self.db.add(campaign)
        self.db.commit()
        self.db.refresh(campaign)
        return CampaignOut.model_validate(campaign)

    def update_campaign(
        self,
        workspace_id: str,
        campaign_id: str,
        payload: CampaignUpdateRequest,
    ) -> CampaignOut:
        campaign = self.repo.get_campaign(workspace_id, campaign_id)
        if not campaign:
            raise AppException(status.HTTP_404_NOT_FOUND, "Campaign not found", code="NOT_FOUND")
        if payload.template_id is not None:
            tpl = self.repo.get_template(workspace_id, payload.template_id)
            if not tpl:
                raise AppException(
                    status.HTTP_404_NOT_FOUND,
                    "Selected template not found in this workspace.",
                    code="TEMPLATE_NOT_FOUND",
                )
            campaign.template_id = payload.template_id
        if payload.name is not None:
            campaign.name = payload.name.strip()
        if payload.objective is not None:
            campaign.objective = payload.objective.strip()
        if payload.target_category is not None:
            campaign.target_category = payload.target_category
        if payload.language is not None:
            campaign.language = payload.language
        campaign.updated_at = utc_now()
        self.db.commit()
        self.db.refresh(campaign)
        return CampaignOut.model_validate(campaign)

    def validate_compliance(
        self,
        workspace_id: str,
        campaign_id: str,
        payload: CampaignValidateRequest,
    ) -> CampaignOut:
        campaign = self.repo.get_campaign(workspace_id, campaign_id)
        if not campaign:
            raise AppException(status.HTTP_404_NOT_FOUND, "Campaign not found", code="NOT_FOUND")

        if campaign.template_id:
            tpl = self.repo.get_template(workspace_id, campaign.template_id)
            if tpl and tpl.approval_status != "APPROVED":
                raise AppException(
                    status.HTTP_400_BAD_REQUEST,
                    "Template must be APPROVED before running compliance check.",
                    code="TEMPLATE_NOT_APPROVED",
                )

        contacts = self.repo.list_contacts(workspace_id)
        scoped = (
            [c for c in contacts if c.target_category == campaign.target_category]
            if payload.audience_scope == "CATEGORY" and campaign.target_category != "GENERAL"
            else contacts
        )

        eligible = sum(
            1
            for c in scoped
            if c.format_status == "VALID" and c.consent_status == "VERIFIED" and not c.is_suppressed
        )
        campaign.total_audience = len(scoped)
        campaign.eligible_count = eligible
        campaign.excluded_count = len(scoped) - eligible
        campaign.status = "READY_FOR_APPROVAL"
        campaign.updated_at = utc_now()
        self.db.commit()
        self.db.refresh(campaign)
        return CampaignOut.model_validate(campaign)

    def approve_campaign(
        self,
        workspace_id: str,
        campaign_id: str,
        actor: User,
        ip_address: str,
    ) -> CampaignOut:
        campaign = self.repo.get_campaign(workspace_id, campaign_id)
        if not campaign:
            raise AppException(status.HTTP_404_NOT_FOUND, "Campaign not found", code="NOT_FOUND")
        if campaign.status not in {"READY_FOR_APPROVAL", "APPROVED"}:
            raise AppException(
                status.HTTP_400_BAD_REQUEST,
                "Run compliance validation before approving this campaign.",
                code="INVALID_CAMPAIGN_STATE",
            )
        campaign.status = "APPROVED"
        campaign.updated_at = utc_now()
        self.ws_repo.record_audit_log(
            workspace_id=workspace_id,
            actor_user_id=actor.id,
            actor_email=actor.email,
            action="CAMPAIGN_APPROVED",
            resource_type="CAMPAIGN",
            resource_id=campaign.id,
            ip_address=ip_address,
        )
        self.db.commit()
        self.db.refresh(campaign)
        return CampaignOut.model_validate(campaign)

    def dispatch_campaign(
        self,
        workspace_id: str,
        campaign_id: str,
        actor: User,
        ip_address: str,
    ) -> CampaignOut:
        campaign = self.repo.get_campaign(workspace_id, campaign_id)
        if not campaign:
            raise AppException(status.HTTP_404_NOT_FOUND, "Campaign not found", code="NOT_FOUND")
        if campaign.status != "APPROVED":
            raise AppException(
                status.HTTP_400_BAD_REQUEST,
                "Campaign must be human-approved before dispatch.",
                code="APPROVAL_REQUIRED",
            )

        campaign.accepted_count = campaign.eligible_count
        campaign.delivered_count = campaign.eligible_count
        campaign.status = "COMPLETED"
        campaign.updated_at = utc_now()
        self.ws_repo.record_audit_log(
            workspace_id=workspace_id,
            actor_user_id=actor.id,
            actor_email=actor.email,
            action="CAMPAIGN_DISPATCHED",
            resource_type="CAMPAIGN",
            resource_id=campaign.id,
            metadata_json={"accepted": campaign.accepted_count},
            ip_address=ip_address,
        )
        self.db.commit()
        self.db.refresh(campaign)
        return CampaignOut.model_validate(campaign)

    def cancel_campaign(self, workspace_id: str, campaign_id: str) -> CampaignOut:
        campaign = self.repo.get_campaign(workspace_id, campaign_id)
        if not campaign:
            raise AppException(status.HTTP_404_NOT_FOUND, "Campaign not found", code="NOT_FOUND")
        campaign.status = "CANCELLED"
        campaign.updated_at = utc_now()
        self.db.commit()
        self.db.refresh(campaign)
        return CampaignOut.model_validate(campaign)
