import {
  ensureStoresHydrated,
  isStoreRegistered,
  markStoreDirty,
  readProjectOrTmpFile,
  registerPersistentStore,
  writeLocalJsonSafe,
} from './persistence';
import {
  buildBaseSeedCollections,
  buildDefaultAutomations,
  buildDefaultConversations,
} from './seedDefaults';
import type {
  AppointmentAvailabilityRecord,
  AppointmentRecord,
  AutomationRuleRecord,
  Campaign,
  CatalogItemRecord,
  ChatbotConfigRecord,
  Contact,
  ContactConsentRecord,
  ContactImport,
  EnterpriseInquiryRecord,
  FollowUpSequenceRecord,
  FollowUpTaskRecord,
  InboxConversationRecord,
  IntegrationCredential,
  KnowledgeDocument,
  LeadQualificationAnswerRecord,
  LeadQualificationFlowRecord,
  LeadScoreRecord,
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
  conversations: InboxConversationRecord[];
  automations: AutomationRuleRecord[];
  enterpriseInquiries: EnterpriseInquiryRecord[];
  chatbotConfig?: ChatbotConfigRecord;
  catalogItems?: CatalogItemRecord[];
  leadFlows?: LeadQualificationFlowRecord[];
  leadAnswers?: LeadQualificationAnswerRecord[];
  leadScores?: LeadScoreRecord[];
  appointmentAvailability?: AppointmentAvailabilityRecord[];
  appointments?: AppointmentRecord[];
  followUpSequences?: FollowUpSequenceRecord[];
  followUpTasks?: FollowUpTaskRecord[];
}

const DEFAULT_WORKSPACE_ID = 'ws_vsw_retail_hub';
const MVP_STORE_KEY = 'vsw:mvp:db:v1';
const MVP_FILE_NAME = 'vsw-mvp.json';

function normalizeDatabaseShape(parsed: Partial<VswMvpDatabase>, fallbackName = 'VSW Retail Hub'): VswMvpDatabase {
  const base = buildBaseSeedCollections(parsed.businessName || fallbackName);
  return {
    ...base,
    ...parsed,
    contacts: Array.isArray(parsed.contacts) ? parsed.contacts : base.contacts,
    contactImports: Array.isArray(parsed.contactImports) ? parsed.contactImports : base.contactImports,
    consentRecords: Array.isArray(parsed.consentRecords) ? parsed.consentRecords : base.consentRecords,
    suppressionList: Array.isArray(parsed.suppressionList) ? parsed.suppressionList : base.suppressionList,
    templates: Array.isArray(parsed.templates) ? parsed.templates : base.templates,
    campaigns: Array.isArray(parsed.campaigns) ? parsed.campaigns : base.campaigns,
    knowledgeDocuments: Array.isArray(parsed.knowledgeDocuments)
      ? parsed.knowledgeDocuments
      : base.knowledgeDocuments,
    conversations: Array.isArray(parsed.conversations)
      ? parsed.conversations
      : buildDefaultConversations(),
    automations: Array.isArray(parsed.automations)
      ? parsed.automations
      : buildDefaultAutomations(),
    enterpriseInquiries: Array.isArray(parsed.enterpriseInquiries) ? parsed.enterpriseInquiries : [],
    chatbotConfig: parsed.chatbotConfig ? { ...base.chatbotConfig, ...parsed.chatbotConfig } : base.chatbotConfig,
    catalogItems: Array.isArray(parsed.catalogItems) ? parsed.catalogItems : base.catalogItems,
    leadFlows: Array.isArray(parsed.leadFlows) ? parsed.leadFlows : base.leadFlows,
    leadAnswers: Array.isArray(parsed.leadAnswers) ? parsed.leadAnswers : base.leadAnswers,
    leadScores: Array.isArray(parsed.leadScores) ? parsed.leadScores : base.leadScores,
    appointmentAvailability: Array.isArray(parsed.appointmentAvailability)
      ? parsed.appointmentAvailability
      : base.appointmentAvailability,
    appointments: Array.isArray(parsed.appointments) ? parsed.appointments : base.appointments,
    followUpSequences: Array.isArray(parsed.followUpSequences)
      ? parsed.followUpSequences
      : base.followUpSequences,
    followUpTasks: Array.isArray(parsed.followUpTasks) ? parsed.followUpTasks : base.followUpTasks,
  };
}

function resolveStoreMeta(workspaceId?: string | null): {
  wsId: string;
  storeKey: string;
  fileName: string;
} {
  const normalized =
    workspaceId && /^[a-zA-Z0-9_-]{2,80}$/.test(workspaceId)
      ? workspaceId
      : DEFAULT_WORKSPACE_ID;

  if (normalized === DEFAULT_WORKSPACE_ID) {
    return {
      wsId: DEFAULT_WORKSPACE_ID,
      storeKey: MVP_STORE_KEY,
      fileName: MVP_FILE_NAME,
    };
  }

  return {
    wsId: normalized,
    storeKey: `vsw:mvp:ws:${normalized}:v1`,
    fileName: `vsw-mvp-${normalized}.json`,
  };
}

const workspaceDbCache = new Map<string, VswMvpDatabase>();

function ensureStoreRegistered(workspaceId?: string | null) {
  const meta = resolveStoreMeta(workspaceId);
  if (!isStoreRegistered(meta.storeKey)) {
    registerPersistentStore({
      key: meta.storeKey,
      localFileName: meta.fileName,
      readSeedOrLocal: () => {
        const raw = readProjectOrTmpFile(meta.fileName);
        if (raw) return raw;
        return JSON.stringify(
          buildBaseSeedCollections(
            meta.wsId === DEFAULT_WORKSPACE_ID ? 'VSW Retail Hub' : `Workspace ${meta.wsId}`
          ),
          null,
          2
        );
      },
      applyRawJson: (raw: string) => {
        try {
          const parsed = JSON.parse(raw) as Partial<VswMvpDatabase>;
          workspaceDbCache.set(meta.wsId, normalizeDatabaseShape(parsed));
        } catch {
          workspaceDbCache.set(meta.wsId, buildBaseSeedCollections('VSW Retail Hub'));
        }
      },
      getRawJson: () =>
        JSON.stringify(
          workspaceDbCache.get(meta.wsId) ?? buildBaseSeedCollections('VSW Retail Hub'),
          null,
          2
        ),
    });
  }
  return meta;
}

// Register default store immediately at module load
ensureStoreRegistered(DEFAULT_WORKSPACE_ID);

export async function ensureWorkspaceHydrated(workspaceId?: string | null): Promise<void> {
  ensureStoreRegistered(workspaceId);
  await ensureStoresHydrated();
}

export function getDb(workspaceId?: string | null): VswMvpDatabase {
  const meta = ensureStoreRegistered(workspaceId);
  const cached = workspaceDbCache.get(meta.wsId);
  if (cached) return cached;

  const existing = readProjectOrTmpFile(meta.fileName);
  if (existing) {
    try {
      const normalized = normalizeDatabaseShape(JSON.parse(existing) as Partial<VswMvpDatabase>);
      workspaceDbCache.set(meta.wsId, normalized);
      return normalized;
    } catch {
      // Fallback to seed
    }
  }

  const seeded = buildBaseSeedCollections(
    meta.wsId === DEFAULT_WORKSPACE_ID ? 'VSW Retail Hub' : 'VSW Workspace'
  );
  workspaceDbCache.set(meta.wsId, seeded);
  saveDb(meta.wsId);
  return seeded;
}

export function saveDb(workspaceId?: string | null): void {
  const meta = ensureStoreRegistered(workspaceId);
  const current = workspaceDbCache.get(meta.wsId);
  if (!current) return;
  markStoreDirty(meta.storeKey);
  writeLocalJsonSafe(meta.fileName, JSON.stringify(current, null, 2));
}

export function listWorkspaceIds(): string[] {
  const ids = new Set<string>([DEFAULT_WORKSPACE_ID, ...workspaceDbCache.keys()]);
  return Array.from(ids);
}

export function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
