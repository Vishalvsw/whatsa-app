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

export type InboxConversationStatus = 'NEEDS_HUMAN' | 'AI_ACTIVE' | 'HUMAN_ACTIVE' | 'RESOLVED';
export type InboxHandlerMode = 'AI' | 'HUMAN';
export type InboxIndustryCategory = 'SCHOOL' | 'HOME_CLEANING' | 'RESTAURANT' | 'REAL_ESTATE' | 'RETAIL';
export type InboxMessageDirection = 'INBOUND' | 'OUTBOUND' | 'NOTE' | 'SYSTEM';
export type InboxSenderType = 'CONTACT' | 'AI_RECEPTIONIST' | 'AGENT' | 'SYSTEM';
export type InboxDeliveryStatus = 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';

export interface InboxAttachmentRecord {
  name: string;
  type: 'PDF' | 'IMAGE';
  sizeLabel: string;
}

export interface InboxMessageRecord {
  id: string;
  direction: InboxMessageDirection;
  senderType: InboxSenderType;
  senderName: string;
  body: string;
  timestamp: string;
  dateGroup: string;
  deliveryStatus?: InboxDeliveryStatus;
  providerMessageId?: string | null;
  kbSource?: string;
  templateName?: string;
  attachment?: InboxAttachmentRecord;
  createdAt?: string;
}

export interface InboxContactSnapshot {
  id: string;
  name: string;
  phone: string;
  city: string;
  category: InboxIndustryCategory;
  consentStatus: 'VERIFIED' | 'WITHDRAWN';
  consentSource: string;
  tags: string[];
  lastCampaign?: string;
  crmNote: string;
}

export interface InboxConversationRecord {
  id: string;
  contactId: string | null;
  contact: InboxContactSnapshot;
  status: InboxConversationStatus;
  handlerMode: InboxHandlerMode;
  assignedAgent: string | null;
  unreadCount: number;
  lastMessageAt: string;
  updatedAt: string;
  windowExpiresAt: string; // ISO timestamp; <= now means 24h care window expired
  whatsappPhoneDisplay: string;
  aiSummary: string;
  handoffReason?: string;
  messages: InboxMessageRecord[];
}

export interface AutomationRuleRecord {
  id: string;
  name: string;
  description: string;
  triggerType: 'KEYWORD' | 'INBOUND_MESSAGE' | 'NO_CONSENT_STOP' | 'AFTER_HOURS';
  keywords: string[];
  targetCategory: BusinessType;
  actionType: 'AI_REPLY' | 'SEND_TEMPLATE' | 'ESCALATE_HUMAN' | 'OPT_OUT';
  templateName?: string | null;
  enabled: boolean;
  executionCount: number;
  lastTriggeredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EnterpriseInquiryRecord {
  id: string;
  organizationName: string;
  email: string;
  estimatedVolume: string;
  createdAt: string;
}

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
