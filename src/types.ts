import type { BusinessType } from '../packages/types/index';

export type PublicPage = 'product' | 'pricing' | 'about' | 'policies';

export type NavSection =
  | 'overview'
  | 'inbox'
  | 'chatbot'
  | 'ai'
  | 'catalog'
  | 'leads'
  | 'appointments'
  | 'contacts'
  | 'followups'
  | 'campaigns'
  | 'bulk-sender'
  | 'templates'
  | 'automation'
  | 'analytics'
  | 'consent'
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
  tags?: string[];
  assignedOwnerId?: string | null;
  leadStatus?: 'NEW' | 'QUALIFIED' | 'CONTACTED' | 'CONVERTED' | 'LOST';
  lastInboundAt?: string | null;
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

// ── Sales Automation Modules (Modules 1-5) ──────────────────────────────────

export interface DaySchedule {
  enabled: boolean;
  start: string;
  end: string;
}

export interface ChatbotConfig {
  id: string;
  workspace_id: string;
  enabled: boolean;
  welcome_message: string;
  away_message: string;
  fallback_response: string;
  ai_instructions: string;
  supported_languages: string[];
  operating_hours: {
    timezone: string;
    always_open: boolean;
    schedule: Record<string, DaySchedule>;
  };
  handover_enabled: boolean;
  handover_keywords: string[];
  handover_after_fallbacks: number;
  handover_message: string;
  handover_notification_email: string | null;
  business_address: string | null;
  google_maps_url: string | null;
  website_url: string | null;
  social_links: Record<string, string>;
  created_at: string;
  updated_at: string;
}

export interface ChatbotSimulateResponse {
  reply: string;
  language_detected: 'en' | 'hi' | 'hinglish';
  within_operating_hours: boolean;
  escalate_to_human: boolean;
  matched_sources: string[];
  used_fallback: boolean;
  fallback_count: number;
  model_used: string;
}

export interface CatalogItem {
  id: string;
  workspace_id: string;
  item_type: 'PRODUCT' | 'SERVICE';
  category: string;
  name: string;
  description: string;
  price_amount: number | null;
  currency: string;
  image_urls: string[];
  brochure_url: string | null;
  brochure_filename: string | null;
  interactive_button_text: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CatalogListResponse {
  items: CatalogItem[];
  categories: string[];
  total: number;
}

export interface CatalogPreviewResponse {
  profile: {
    business_name: string;
    business_address: string | null;
    google_maps_url: string | null;
    website_url: string | null;
    social_links: Record<string, string>;
  };
  categories: string[];
  items: CatalogItem[];
  whatsapp_interactive_preview: Record<string, unknown>;
}

export interface QualificationQuestion {
  id: string;
  order: number;
  field_key: string;
  prompt: string;
  input_type: 'TEXT' | 'BUTTON' | 'LIST' | 'CHOICE';
  options: string[];
  required: boolean;
}

export interface LeadScoringRules {
  require_timeline_or_intent_for_hot: boolean;
  min_answered_for_hot: number;
  max_budget_only_score: number;
  completion_bonus: number;
  timeline_weights: Record<string, number>;
  high_intent_keywords: string[];
  intent_keyword_bonus: number;
  requirement_clarity_weight: number;
  contact_time_weight: number;
  budget_weight: number;
}

export interface LeadQualificationFlow {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  is_active: boolean;
  is_default: boolean;
  questions: QualificationQuestion[];
  scoring_rules: LeadScoringRules;
  hot_threshold: number;
  warm_threshold: number;
  notify_sales_on_hot: boolean;
  notify_emails: string[];
  created_at: string;
  updated_at: string;
}

export interface LeadAnswer {
  id: string;
  workspace_id: string;
  flow_id: string;
  contact_id: string;
  conversation_id: string | null;
  question_key: string;
  question_text: string;
  input_type: string;
  answer_text: string;
  answer_metadata: Record<string, unknown>;
  answered_at: string;
}

export interface LeadScore {
  id: string;
  workspace_id: string;
  contact_id: string;
  flow_id: string | null;
  conversation_id: string | null;
  score: number;
  classification: 'HOT' | 'WARM' | 'COLD';
  completion_status: 'COMPLETE' | 'INCOMPLETE' | 'MANUAL';
  answered_count: number;
  total_questions: number;
  manual_status: 'NEW' | 'QUALIFIED' | 'CONTACTED' | 'CONVERTED' | 'LOST';
  is_manual_override: boolean;
  score_breakdown: Record<string, unknown>;
  assigned_sales_user_id: string | null;
  sales_notified_at: string | null;
  last_evaluated_at: string;
  updated_at: string;
}

export interface LeadDetailItem {
  lead: LeadScore;
  contact_name: string | null;
  contact_phone: string;
  contact_email: string | null;
  contact_tags: string[];
  answers: LeadAnswer[];
}

export interface LeadListResponse {
  items: LeadDetailItem[];
  total: number;
  counts: {
    hot: number;
    warm: number;
    cold: number;
    incomplete: number;
  };
}

export interface AppointmentAvailability {
  id: string;
  workspace_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  slot_duration_minutes: number;
  buffer_minutes: number;
  max_bookings_per_slot: number;
  allowed_types: Array<'DEMO' | 'CONSULTATION' | 'SITE_VISIT'>;
  is_active: boolean;
}

export interface AvailableSlot {
  start_time: string;
  end_time: string;
  remaining_capacity: number;
  is_available: boolean;
}

export interface AvailableSlotsResponse {
  scheduled_date: string;
  timezone: string;
  slots: AvailableSlot[];
}

export interface AppointmentItem {
  id: string;
  workspace_id: string;
  contact_id: string | null;
  conversation_id: string | null;
  assigned_staff_id: string | null;
  assigned_staff_name: string | null;
  customer_name: string;
  customer_phone: string;
  appointment_type: 'DEMO' | 'CONSULTATION' | 'SITE_VISIT';
  purpose: string;
  scheduled_date: string;
  start_time: string;
  end_time: string;
  timezone: string;
  status: 'CONFIRMED' | 'RESCHEDULED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW';
  booking_source: 'WHATSAPP' | 'DASHBOARD';
  confirmation_sent_at: string | null;
  reminder_sent_at: string | null;
  staff_notified_at: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface AppointmentListResponse {
  items: AppointmentItem[];
  total: number;
}

export interface FollowUpStep {
  step_order: number;
  delay_hours: number;
  message_body: string;
  template_id: string | null;
  template_name: string | null;
  use_template_outside_24h: boolean;
}

export interface FollowUpSequenceItem {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  trigger_event: string;
  target_segment: string;
  steps: FollowUpStep[];
  respect_24h_window: boolean;
  require_opt_in_outside_window: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface FollowUpTaskItem {
  id: string;
  workspace_id: string;
  sequence_id: string | null;
  contact_id: string;
  contact_name: string | null;
  contact_phone: string | null;
  assigned_user_id: string | null;
  template_id: string | null;
  title: string;
  step_order: number;
  status: 'PENDING' | 'SENT' | 'COMPLETED' | 'CANCELLED' | 'SKIPPED_SUPPRESSED' | 'SKIPPED_NO_CONSENT' | 'FAILED';
  due_at: string;
  completed_at: string | null;
  message_body: string;
  delivery_mode: string;
  error_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface FollowUpTaskListResponse {
  items: FollowUpTaskItem[];
  total: number;
  counts: {
    pending: number;
    sent: number;
    completed: number;
    skipped: number;
  };
}

export interface ReengagementLaunchResponse {
  queued_count: number;
  skipped_suppressed_count: number;
  skipped_no_consent_count: number;
  tasks: FollowUpTaskItem[];
}

