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
  interactivePayload?: Record<string, unknown>;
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

export interface InboxBookingState {
  stage: 'ASK_TYPE' | 'ASK_DATE' | 'ASK_SLOT' | 'ASK_PURPOSE';
  appointmentType?: 'DEMO' | 'CONSULTATION' | 'SITE_VISIT';
  scheduledDate?: string;
  startTime?: string;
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
  qualificationFlowId?: string | null;
  qualificationStep?: number;
  fallbackCount?: number;
  firstResponseSeconds?: number | null;
  bookingState?: InboxBookingState | null;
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
  tags?: string[];
  assignedOwnerId?: string | null;
  leadStatus?: 'NEW' | 'QUALIFIED' | 'CONTACTED' | 'CONVERTED' | 'LOST';
  lastInboundAt?: string | null;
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

// ── Sales Automation Module Records (Modules 1-5) ───────────────────────────

export interface DayScheduleConfig {
  enabled: boolean;
  start: string;
  end: string;
}

export interface ChatbotConfigRecord {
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
    schedule: Record<string, DayScheduleConfig>;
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

export interface CatalogItemRecord {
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

export interface QualificationQuestionRecord {
  id: string;
  order: number;
  field_key: string;
  prompt: string;
  input_type: 'TEXT' | 'BUTTON' | 'LIST' | 'CHOICE';
  options: string[];
  required: boolean;
}

export interface LeadScoringRulesRecord {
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

export interface LeadQualificationFlowRecord {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  is_active: boolean;
  is_default: boolean;
  questions: QualificationQuestionRecord[];
  scoring_rules: LeadScoringRulesRecord;
  hot_threshold: number;
  warm_threshold: number;
  notify_sales_on_hot: boolean;
  notify_emails: string[];
  created_at: string;
  updated_at: string;
}

export interface LeadQualificationAnswerRecord {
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

export interface LeadScoreRecord {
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

export interface AppointmentAvailabilityRecord {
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

export interface AppointmentRecord {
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

export interface FollowUpStepRecord {
  step_order: number;
  delay_hours: number;
  message_body: string;
  template_id: string | null;
  template_name: string | null;
  use_template_outside_24h: boolean;
}

export interface FollowUpSequenceRecord {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  trigger_event: string;
  target_segment: string;
  steps: FollowUpStepRecord[];
  respect_24h_window: boolean;
  require_opt_in_outside_window: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface FollowUpTaskRecord {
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

