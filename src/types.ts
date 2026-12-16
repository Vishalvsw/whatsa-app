import type { BusinessType } from '../packages/types/index';

export type PublicPage = 'product' | 'pricing' | 'about' | 'policies';

export type NavSection =
  | 'overview'
  | 'contacts'
  | 'consent'
  | 'templates'
  | 'campaigns'
  | 'bulk-sender'
  | 'inbox'
  | 'automation'
  | 'analytics'
  | 'ai'
  | 'whatsapp'
  | 'billing';

export interface OverviewMetrics {
  businessName: string;
  contacts: {
    total: number;
    validFormat: number;
    invalidFormat: number;
    verifiedConsentEligible: number;
    suppressed: number;
  };
  latestImport: {
    fileName: string;
    totalRows: number;
    validRows: number;
    invalidRows: number;
    duplicateRows: number;
  } | null;
  recentCampaigns: Array<{
    name: string;
    status: string;
    eligibleCount: number;
    deliveredCount: number;
    readCount: number;
    failedCount: number;
  }>;
  whatsappMode: 'MOCK' | 'LIVE';
  whatsappStatus: 'CONNECTED' | 'MOCK_ACTIVE' | 'ERROR';
  campaignTotals: {
    total: number;
    processing: number;
    completed: number;
    pendingApproval: number;
    acceptedTotal: number;
    deliveredTotal: number;
    readTotal: number;
    failedTotal: number;
    deliveryRatePct: number | null;
    conversionRatePct: number | null;
  };
  credits: {
    balance: number;
    usedThisMonth: number;
    totalUsed: number;
    lowBalance: boolean;
  };
  thisMonth: {
    label: string;
    messagesSent: number;
    creditsUsed: number;
    campaignsCount: number;
  };
  performanceSeries: CampaignPerformancePoint[];
}

export interface CampaignPerformancePoint {
  date: string;
  label: string;
  messagesSent: number;
  delivered: number;
  read: number;
  deliveryRate: number;
  conversionRate: number;
}

export interface ContactItem {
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
  formatStatus: 'VALID' | 'INVALID';
  duplicateStatus: 'UNIQUE' | 'DUPLICATE_IN_FILE' | 'DUPLICATE_IN_TENANT';
  whatsappEligibility: 'UNKNOWN' | 'ELIGIBLE_OBSERVED' | 'DELIVERY_FAILED';
  consentStatus: 'VERIFIED' | 'MISSING' | 'WITHDRAWN' | 'UNDER_REVIEW';
  isSuppressed: boolean;
  qualityIssues: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ImportJobItem {
  id: string;
  fileName: string;
  status: 'COMPLETED' | 'COMPLETED_WITH_ERRORS';
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  createdAt: string;
}

export interface ImportPreviewIssue {
  code: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface ImportPreviewRow {
  rowNumber: number;
  fullName: string;
  phoneRaw: string;
  phoneE164: string | null;
  email: string;
  city: string;
  status: 'VALID' | 'WARNING' | 'ERROR';
  issues: ImportPreviewIssue[];
}

export interface ImportInspectResponse {
  detectedHeaders: string[];
  suggestedMapping: Record<string, string>;
  activeMapping: Record<string, string>;
  estimatedRows: number;
  validationSummary: {
    totalRows: number;
    validRows: number;
    rowsWithErrors: number;
    invalidPhoneCount: number;
    invalidEmailCount: number;
    duplicatePhoneCount: number;
    duplicateEmailCount: number;
    suppressedCount: number;
  };
  previewRows: ImportPreviewRow[];
}

export interface ConsentSummaryResponse {
  counts: {
    total: number;
    verified: number;
    underReview: number;
    missing: number;
    suppressed: number;
    eligibleAudience: number;
  };
  records: Array<{
    id: string;
    contactId: string;
    contactName: string;
    contactPhone: string;
    consentSource: string;
    consentPurpose: string;
    evidenceRef: string;
    messageCategory: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
    status: 'VERIFIED' | 'MISSING' | 'WITHDRAWN' | 'UNDER_REVIEW';
    reviewedAt: string | null;
    withdrawnAt: string | null;
    createdAt: string;
  }>;
  suppressionList: Array<{
    id: string;
    phoneE164: string;
    reason: string;
    source: 'INBOUND_OPT_OUT' | 'MANUAL';
    keywordMatched: string | null;
    createdAt: string;
  }>;
}

export interface WhatsAppTemplateItem {
  id: string;
  name: string;
  category: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
  targetCategory?: BusinessType;
  language: 'en' | 'hi' | 'kn' | 'mr';
  brandColor: string;
  headerText: string;
  bodyText: string;
  footerText: string;
  ctaText: string;
  ctaUrl: string;
  approvalStatus: 'DRAFT' | 'PENDING' | 'APPROVED';
  metaTemplateId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignItem {
  id: string;
  templateId: string;
  name: string;
  objective: string;
  targetCategory?: BusinessType;
  language: 'en' | 'hi' | 'kn' | 'mr';
  status: 'DRAFT' | 'READY_FOR_APPROVAL' | 'APPROVED' | 'PROCESSING' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';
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
  recipients: Array<{
    id: string;
    contactId: string;
    fullName: string | null;
    phoneE164: string | null;
    eligibilityStatus: 'ELIGIBLE' | 'EXCLUDED_NO_CONSENT' | 'EXCLUDED_SUPPRESSED' | 'EXCLUDED_INVALID_FORMAT';
    sendStatus: 'QUEUED' | 'ACCEPTED' | 'DELIVERED' | 'READ' | 'FAILED' | 'SKIPPED';
    errorMessage: string | null;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeDocItem {
  id: string;
  title: string;
  docType: 'FAQ' | 'CATALOGUE' | 'POLICY';
  contentText: string;
  createdAt: string;
}

export interface WhatsAppAccountItem {
  id: string;
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string;
  verifiedName: string;
  mode: 'MOCK' | 'LIVE';
  connectionStatus: 'CONNECTED' | 'MOCK_ACTIVE' | 'ERROR';
  lastTestedAt: string | null;
  lastError: string | null;
  maskedToken: string;
}
