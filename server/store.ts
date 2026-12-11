import { encryptCredential } from './crypto';
import {
  markStoreDirty,
  readProjectOrTmpFile,
  registerPersistentStore,
  writeLocalJsonSafe,
} from './persistence';
import type {
  Campaign,
  Contact,
  ContactConsentRecord,
  ContactImport,
  IntegrationCredential,
  KnowledgeDocument,
  SuppressionEntry,
  WhatsAppAccount,
  WhatsAppTemplate,
} from './types';

export interface CreditTransaction {
  id: string;
  type: 'TOP_UP' | 'CAMPAIGN_DEBIT' | 'REFUND';
  amount: number;
  balanceAfter: number;
  description: string;
  actorEmail?: string | null;
  createdAt: string;
}

export interface VswMvpDatabase {
  businessName: string;
  creditBalance?: number;
  creditTransactions?: CreditTransaction[];
  contacts: Contact[];
  contactImports: ContactImport[];
  consentRecords: ContactConsentRecord[];
  suppressionList: SuppressionEntry[];
  whatsappAccount: WhatsAppAccount;
  credential: IntegrationCredential;
  templates: WhatsAppTemplate[];
  campaigns: Campaign[];
  knowledgeDocuments: KnowledgeDocument[];
}

const MVP_STORE_KEY = 'vsw:mvp:db:v1';
const MVP_FILE_NAME = 'vsw-mvp.json';

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86400 * 1000).toISOString();
}

function buildInitialSeed(): VswMvpDatabase {
  const enc = encryptCredential('EAAG_MOCK_SYSTEM_USER_TOKEN_9821');

  const contacts: Contact[] = [
    {
      id: 'cnt_1',
      importId: 'imp_seed_1',
      fullName: 'Priya Sharma',
      phoneRaw: '9845011223',
      countryCode: '+91',
      phoneE164: '+919845011223',
      email: 'priya.sharma@example.in',
      emailValid: true,
      city: 'Bengaluru',
      source: 'web_checkout_optin',
      formatStatus: 'VALID',
      duplicateStatus: 'UNIQUE',
      whatsappEligibility: 'ELIGIBLE_OBSERVED',
      consentStatus: 'VERIFIED',
      isSuppressed: false,
      qualityIssues: [],
      deletedAt: null,
      createdAt: isoDaysAgo(20),
      updatedAt: isoDaysAgo(2),
    },
    {
      id: 'cnt_2',
      importId: 'imp_seed_1',
      fullName: 'Arjun Mehta',
      phoneRaw: '+91 98200 44556',
      countryCode: '+91',
      phoneE164: '+919820044556',
      email: 'arjun.mehta@example.in',
      emailValid: true,
      city: 'Mumbai',
      source: 'pos_qr_optin',
      formatStatus: 'VALID',
      duplicateStatus: 'UNIQUE',
      whatsappEligibility: 'ELIGIBLE_OBSERVED',
      consentStatus: 'VERIFIED',
      isSuppressed: false,
      qualityIssues: [],
      deletedAt: null,
      createdAt: isoDaysAgo(18),
      updatedAt: isoDaysAgo(2),
    },
    {
      id: 'cnt_3',
      importId: 'imp_seed_1',
      fullName: 'Kavitha Gowda',
      phoneRaw: '9900123456',
      countryCode: '+91',
      phoneE164: '+919900123456',
      email: 'kavitha.g@example.in',
      emailValid: true,
      city: 'Mysuru',
      source: 'web_checkout_optin',
      formatStatus: 'VALID',
      duplicateStatus: 'UNIQUE',
      whatsappEligibility: 'UNKNOWN',
      consentStatus: 'VERIFIED',
      isSuppressed: false,
      qualityIssues: [],
      deletedAt: null,
      createdAt: isoDaysAgo(15),
      updatedAt: isoDaysAgo(3),
    },
    {
      id: 'cnt_4',
      importId: 'imp_seed_1',
      fullName: 'Suresh Iyer',
      phoneRaw: '9880055667',
      countryCode: '+91',
      phoneE164: '+919880055667',
      email: 'suresh.iyer@example.in',
      emailValid: true,
      city: 'Bengaluru',
      source: 'trade_show_csv',
      formatStatus: 'VALID',
      duplicateStatus: 'UNIQUE',
      whatsappEligibility: 'UNKNOWN',
      consentStatus: 'UNDER_REVIEW',
      isSuppressed: false,
      qualityIssues: [],
      deletedAt: null,
      createdAt: isoDaysAgo(12),
      updatedAt: isoDaysAgo(4),
    },
    {
      id: 'cnt_5',
      importId: 'imp_seed_1',
      fullName: 'Neha Verma',
      phoneRaw: '9711122334',
      countryCode: '+91',
      phoneE164: '+919711122334',
      email: 'neha.verma@example.in',
      emailValid: true,
      city: 'Pune',
      source: 'legacy_crm',
      formatStatus: 'VALID',
      duplicateStatus: 'UNIQUE',
      whatsappEligibility: 'UNKNOWN',
      consentStatus: 'MISSING',
      isSuppressed: false,
      qualityIssues: [],
      deletedAt: null,
      createdAt: isoDaysAgo(10),
      updatedAt: isoDaysAgo(5),
    },
    {
      id: 'cnt_6',
      importId: 'imp_seed_1',
      fullName: 'Deepak Joshi',
      phoneRaw: '9611223344',
      countryCode: '+91',
      phoneE164: '+919611223344',
      email: 'deepak.j@example.in',
      emailValid: true,
      city: 'Hyderabad',
      source: 'web_checkout_optin',
      formatStatus: 'VALID',
      duplicateStatus: 'UNIQUE',
      whatsappEligibility: 'ELIGIBLE_OBSERVED',
      consentStatus: 'WITHDRAWN',
      isSuppressed: true,
      qualityIssues: [],
      deletedAt: null,
      createdAt: isoDaysAgo(9),
      updatedAt: isoDaysAgo(1),
    },
    {
      id: 'cnt_7',
      importId: 'imp_seed_1',
      fullName: 'Invalid Lead Sample',
      phoneRaw: '12345',
      countryCode: '+91',
      phoneE164: null,
      email: 'bad-email',
      emailValid: false,
      city: 'Bengaluru',
      source: 'bulk_import',
      formatStatus: 'INVALID',
      duplicateStatus: 'UNIQUE',
      whatsappEligibility: 'UNKNOWN',
      consentStatus: 'MISSING',
      isSuppressed: false,
      qualityIssues: ['INVALID_PHONE_FORMAT', 'INVALID_EMAIL_FORMAT'],
      deletedAt: null,
      createdAt: isoDaysAgo(8),
      updatedAt: isoDaysAgo(8),
    },
  ];

  const contactImports: ContactImport[] = [
    {
      id: 'imp_seed_1',
      fileName: 'q3_retail_optin_customers.csv',
      status: 'COMPLETED_WITH_ERRORS',
      columnMapping: { full_name: 'full_name', phone: 'phone', email: 'email', city: 'city' },
      totalRows: 7,
      validRows: 6,
      invalidRows: 1,
      duplicateRows: 0,
      errors: [
        {
          rowNumber: 8,
          errorCode: 'INVALID_PHONE_FORMAT',
          errorMessage: "Phone number '12345' does not match IN length (10 digits)",
          rawData: { full_name: 'Invalid Lead Sample', phone: '12345', email: 'bad-email' },
        },
      ],
      createdAt: isoDaysAgo(8),
    },
  ];

  const consentRecords: ContactConsentRecord[] = [
    {
      id: 'cns_1',
      contactId: 'cnt_1',
      consentSource: 'Web Checkout Opt-In',
      consentPurpose: 'Order & promotional WhatsApp alerts',
      evidenceRef: 'ORDER-88412-OPTIN',
      messageCategory: 'MARKETING',
      status: 'VERIFIED',
      reviewedAt: isoDaysAgo(19),
      withdrawnAt: null,
      createdAt: isoDaysAgo(20),
    },
    {
      id: 'cns_2',
      contactId: 'cnt_2',
      consentSource: 'In-Store QR Opt-In',
      consentPurpose: 'VIP loyalty offers',
      evidenceRef: 'QR-MUM-042',
      messageCategory: 'MARKETING',
      status: 'VERIFIED',
      reviewedAt: isoDaysAgo(17),
      withdrawnAt: null,
      createdAt: isoDaysAgo(18),
    },
    {
      id: 'cns_3',
      contactId: 'cnt_3',
      consentSource: 'Web Checkout Opt-In',
      consentPurpose: 'Festive early access alerts',
      evidenceRef: 'ORDER-89019-OPTIN',
      messageCategory: 'MARKETING',
      status: 'VERIFIED',
      reviewedAt: isoDaysAgo(14),
      withdrawnAt: null,
      createdAt: isoDaysAgo(15),
    },
    {
      id: 'cns_4',
      contactId: 'cnt_4',
      consentSource: 'Trade Show Sheet',
      consentPurpose: 'Catalog updates',
      evidenceRef: 'EXPO-BLR-119',
      messageCategory: 'MARKETING',
      status: 'UNDER_REVIEW',
      reviewedAt: null,
      withdrawnAt: null,
      createdAt: isoDaysAgo(12),
    },
  ];

  const suppressionList: SuppressionEntry[] = [
    {
      id: 'sup_1',
      phoneE164: '+919611223344',
      reason: 'Customer replied STOP on WhatsApp',
      source: 'INBOUND_OPT_OUT',
      keywordMatched: 'STOP',
      createdAt: isoDaysAgo(1),
    },
  ];

  const whatsappAccount: WhatsAppAccount = {
    id: 'wa_vsw_retail',
    wabaId: '104928374650192',
    phoneNumberId: '384920192837465',
    displayPhoneNumber: '+91 80 4123 9000',
    verifiedName: 'VSW Retail Hub Official',
    mode: 'MOCK',
    connectionStatus: 'MOCK_ACTIVE',
    lastTestedAt: isoDaysAgo(1),
    lastError: null,
  };

  const credential: IntegrationCredential = {
    whatsappAccountId: 'wa_vsw_retail',
    encryptedPayload: enc.encryptedPayload,
    iv: enc.iv,
    authTag: enc.authTag,
    maskedHint: enc.maskedHint,
    rotatedAt: isoDaysAgo(10),
  };

  const templates: WhatsAppTemplate[] = [
    {
      id: 'tpl_festive_vip',
      name: 'festive_vip_early_access',
      category: 'MARKETING',
      language: 'en',
      brandColor: '#16a34a',
      headerText: 'VSW Retail Hub — VIP Early Access',
      bodyText:
        'Hi {{1}}, our Festive Preview is open early for verified members at {{2}}. Enjoy 20% off with code FESTIVE20.',
      footerText: 'Reply STOP anytime to opt out.',
      ctaText: 'Shop Preview',
      ctaUrl: 'https://www.vswdatasolutions.in',
      approvalStatus: 'APPROVED',
      metaTemplateId: 'meta_tpl_901234',
      createdAt: isoDaysAgo(15),
      updatedAt: isoDaysAgo(14),
    },
    {
      id: 'tpl_order_utility',
      name: 'order_dispatch_update_hi',
      category: 'UTILITY',
      language: 'hi',
      brandColor: '#0f766e',
      headerText: 'VSW Retail Hub ऑर्डर अपडेट',
      bodyText: 'नमस्ते {{1}}, आपका ऑर्डर #{{2}} डिस्पैच हो गया है। सहायता के लिए जवाब दें।',
      footerText: 'VSW Data Solutions',
      ctaText: 'Track Order',
      ctaUrl: 'https://www.vswdatasolutions.in',
      approvalStatus: 'APPROVED',
      metaTemplateId: 'meta_tpl_901299',
      createdAt: isoDaysAgo(9),
      updatedAt: isoDaysAgo(9),
    },
  ];

  const campaigns: Campaign[] = [
    {
      id: 'cmp_festive_oct',
      templateId: 'tpl_festive_vip',
      name: 'Festive VIP Early Access — Wave 1',
      objective: 'Drive repeat orders from verified consent customers',
      language: 'en',
      status: 'COMPLETED',
      approvedAt: isoDaysAgo(3),
      approvalNotes: 'Compliance verified: unverified and opted-out contacts excluded.',
      totalAudience: 7,
      eligibleCount: 3,
      excludedCount: 4,
      excludedBreakdown: { noConsent: 2, suppressed: 1, invalidFormat: 1 },
      acceptedCount: 3,
      deliveredCount: 3,
      readCount: 2,
      failedCount: 0,
      recipients: [
        {
          id: 'cr_1',
          contactId: 'cnt_1',
          fullName: 'Priya Sharma',
          phoneE164: '+919845011223',
          eligibilityStatus: 'ELIGIBLE',
          sendStatus: 'READ',
          errorMessage: null,
        },
        {
          id: 'cr_2',
          contactId: 'cnt_2',
          fullName: 'Arjun Mehta',
          phoneE164: '+919820044556',
          eligibilityStatus: 'ELIGIBLE',
          sendStatus: 'READ',
          errorMessage: null,
        },
        {
          id: 'cr_3',
          contactId: 'cnt_3',
          fullName: 'Kavitha Gowda',
          phoneE164: '+919900123456',
          eligibilityStatus: 'ELIGIBLE',
          sendStatus: 'DELIVERED',
          errorMessage: null,
        },
      ],
      createdAt: isoDaysAgo(4),
      updatedAt: isoDaysAgo(2),
    },
    {
      id: 'cmp_weekend_draft',
      templateId: 'tpl_festive_vip',
      name: 'Weekend Store Showcase',
      objective: 'Invite verified opt-ins to weekend showcase',
      language: 'en',
      status: 'READY_FOR_APPROVAL',
      approvedAt: null,
      approvalNotes: null,
      totalAudience: 7,
      eligibleCount: 3,
      excludedCount: 4,
      excludedBreakdown: { noConsent: 2, suppressed: 1, invalidFormat: 1 },
      acceptedCount: 0,
      deliveredCount: 0,
      readCount: 0,
      failedCount: 0,
      recipients: [
        {
          id: 'cr_4',
          contactId: 'cnt_1',
          fullName: 'Priya Sharma',
          phoneE164: '+919845011223',
          eligibilityStatus: 'ELIGIBLE',
          sendStatus: 'QUEUED',
          errorMessage: null,
        },
        {
          id: 'cr_5',
          contactId: 'cnt_2',
          fullName: 'Arjun Mehta',
          phoneE164: '+919820044556',
          eligibilityStatus: 'ELIGIBLE',
          sendStatus: 'QUEUED',
          errorMessage: null,
        },
        {
          id: 'cr_6',
          contactId: 'cnt_3',
          fullName: 'Kavitha Gowda',
          phoneE164: '+919900123456',
          eligibilityStatus: 'ELIGIBLE',
          sendStatus: 'QUEUED',
          errorMessage: null,
        },
      ],
      createdAt: isoDaysAgo(1),
      updatedAt: isoDaysAgo(1),
    },
  ];

  const knowledgeDocuments: KnowledgeDocument[] = [
    {
      id: 'kb_1',
      title: 'Store Hours & Bengaluru Showroom Pickup',
      docType: 'FAQ',
      contentText:
        'Our Bengaluru Indiranagar showroom is open Mon–Sat 10:00 AM–8:00 PM IST and Sunday 11:00 AM–6:00 PM IST. Same-day pickup is free for orders confirmed before 4:00 PM.',
      createdAt: isoDaysAgo(20),
    },
    {
      id: 'kb_2',
      title: 'Festive Bundle Pricing',
      docType: 'CATALOGUE',
      contentText:
        'The Festive Home Studio Bundle is INR 2,499 (inclusive of GST). Code FESTIVE20 gives 20% off orders above INR 1,999.',
      createdAt: isoDaysAgo(15),
    },
    {
      id: 'kb_3',
      title: 'Returns & Exchange Policy',
      docType: 'POLICY',
      contentText:
        'Unused items in original packaging can be exchanged or returned within 14 days of delivery.',
      createdAt: isoDaysAgo(14),
    },
  ];

  return {
    businessName: 'VSW Retail Hub',
    creditBalance: 1065,
    creditTransactions: [],
    contacts,
    contactImports,
    consentRecords,
    suppressionList,
    whatsappAccount,
    credential,
    templates,
    campaigns,
    knowledgeDocuments,
  };
}

let dbInstance: VswMvpDatabase | null = null;

registerPersistentStore({
  key: MVP_STORE_KEY,
  localFileName: MVP_FILE_NAME,
  readSeedOrLocal: () => {
    const raw = readProjectOrTmpFile(MVP_FILE_NAME);
    if (raw) return raw;
    return JSON.stringify(buildInitialSeed(), null, 2);
  },
  applyRawJson: (raw: string) => {
    try {
      dbInstance = JSON.parse(raw) as VswMvpDatabase;
    } catch {
      dbInstance = buildInitialSeed();
    }
  },
  getRawJson: () => JSON.stringify(dbInstance ?? buildInitialSeed(), null, 2),
});

export function getDb(): VswMvpDatabase {
  if (dbInstance) return dbInstance;
  const existing = readProjectOrTmpFile(MVP_FILE_NAME);
  if (existing) {
    try {
      dbInstance = JSON.parse(existing) as VswMvpDatabase;
      return dbInstance;
    } catch {
      // Fallback to seed
    }
  }
  dbInstance = buildInitialSeed();
  saveDb();
  return dbInstance;
}

export function saveDb(): void {
  if (!dbInstance) return;
  markStoreDirty(MVP_STORE_KEY);
  writeLocalJsonSafe(MVP_FILE_NAME, JSON.stringify(dbInstance, null, 2));
}

export function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
