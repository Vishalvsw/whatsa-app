import type { BusinessType } from '../packages/types/index.ts';

export type ContactFormatStatus = 'VALID' | 'INVALID';
export type ContactDuplicateStatus = 'UNIQUE' | 'DUPLICATE_IN_FILE' | 'DUPLICATE_IN_TENANT';
export type WhatsAppEligibilityStatus = 'UNKNOWN' | 'ELIGIBLE_OBSERVED' | 'DELIVERY_FAILED';
export type ConsentStatus = 'VERIFIED' | 'MISSING' | 'WITHDRAWN' | 'UNDER_REVIEW';
export type ImportStatus = 'COMPLETED' | 'COMPLETED_WITH_ERRORS';
export type WhatsAppMode = 'MOCK' | 'LIVE';
export type TemplateCategory = 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
export type TemplateApprovalStatus = 'DRAFT' | 'PENDING' | 'APPROVED';
export type CampaignStatus =
  | 'DRAFT'
  | 'READY_FOR_APPROVAL'
  | 'APPROVED'
  | 'PROCESSING'
  | 'PAUSED'
  | 'COMPLETED'
  | 'CANCELLED';

export type MessageStatus = 'QUEUED' | 'ACCEPTED' | 'DELIVERED' | 'READ' | 'FAILED' | 'SKIPPED';

export interface Contact {
  id: string;
  importId: string | null;
  fullName: string | null;
  phoneRaw: string;
  countryCode: string | null;
  phoneE164: string | null;
  email: string | null;
  emailValid: boolean | null;
  city: string | null;
  targetCategory?: BusinessType;
  source: string;
  formatStatus: ContactFormatStatus;
  duplicateStatus: ContactDuplicateStatus;
  whatsappEligibility: WhatsAppEligibilityStatus;
  consentStatus: ConsentStatus;
  isSuppressed: boolean;
  qualityIssues: string[];
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContactImportErrorRow {
  rowNumber: number;
  errorCode: string;
  errorMessage: string;
  rawData: Record<string, string>;
}

export interface ContactImport {
  id: string;
  fileName: string;
  status: ImportStatus;
  columnMapping: Record<string, string>;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  errors: ContactImportErrorRow[];
  createdAt: string;
}

export interface ContactConsentRecord {
  id: string;
  contactId: string;
  consentSource: string;
  consentPurpose: string;
  evidenceRef: string;
  messageCategory: TemplateCategory;
  status: ConsentStatus;
  reviewedAt: string | null;
  withdrawnAt: string | null;
  createdAt: string;
}

export interface SuppressionEntry {
  id: string;
  phoneE164: string;
  reason: string;
  source: 'INBOUND_OPT_OUT' | 'MANUAL';
  keywordMatched: string | null;
  createdAt: string;
}

export interface WhatsAppAccount {
  id: string;
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string;
  verifiedName: string;
  mode: WhatsAppMode;
  connectionStatus: 'CONNECTED' | 'MOCK_ACTIVE' | 'ERROR';
  lastTestedAt: string | null;
  lastError: string | null;
}

export interface IntegrationCredential {
  whatsappAccountId: string;
  encryptedPayload: string;
  iv: string;
  authTag: string;
  maskedHint: string;
  rotatedAt: string;
}

export interface WhatsAppTemplate {
  id: string;
  name: string;
  category: TemplateCategory;
  targetCategory?: BusinessType;
  language: 'en' | 'hi' | 'kn' | 'mr';
  brandColor: string;
  headerText: string;
  bodyText: string;
  footerText: string;
  ctaText: string;
  ctaUrl: string;
  approvalStatus: TemplateApprovalStatus;
  metaTemplateId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignRecipient {
  id: string;
  contactId: string;
  fullName: string | null;
  phoneE164: string | null;
  eligibilityStatus: 'ELIGIBLE' | 'EXCLUDED_NO_CONSENT' | 'EXCLUDED_SUPPRESSED' | 'EXCLUDED_INVALID_FORMAT';
  sendStatus: MessageStatus;
  errorMessage: string | null;
}

export interface Campaign {
  id: string;
  templateId: string;
  name: string;
  objective: string;
  targetCategory?: BusinessType;
  language: 'en' | 'hi' | 'kn' | 'mr';
  status: CampaignStatus;
  approvedAt: string | null;
  approvalNotes: string | null;
  totalAudience: number;
  eligibleCount: number;
  excludedCount: number;
  excludedBreakdown: {
    noConsent: number;
    suppressed: number;
    invalidFormat: number;
  };
  acceptedCount: number;
  deliveredCount: number;
  readCount: number;
  failedCount: number;
  recipients: CampaignRecipient[];
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeDocument {
  id: string;
  title: string;
  docType: 'FAQ' | 'CATALOGUE' | 'POLICY';
  contentText: string;
  createdAt: string;
}
