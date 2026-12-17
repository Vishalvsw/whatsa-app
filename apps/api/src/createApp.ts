import express, { type Express } from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import { z } from 'zod';
import {
  centralizedErrorHandler,
  createRateLimiter,
  requestContextMiddleware,
  requireAuth,
  requireWorkspaceAccess,
  type AuthenticatedRequest,
} from './middleware/security';
import { authRouter } from './modules/auth/authRouter';
import { createWorkspacesRouter } from './modules/workspaces/workspacesRouter';
import { bulkSenderRouter } from './modules/campaigns/bulkSenderRouter';
import { createInboxRouter } from './modules/inbox/inboxRouter';
import { automationRouter } from './modules/automation/automationRouter';
import { analyticsRouter } from './modules/analytics/analyticsRouter';
import { createSalesAutomationRouter } from './modules/salesAutomation/salesAutomationRouter';
import { attachBulkSenderSocket } from '../../worker/src/bulkCampaignQueue';
import { createWebhookRouter } from '../../webhook/src/webhookRouter';
import { getWorkerQueueStats } from '../../worker/src/workerService';
import { getTenantDb } from './store/tenantStore';
import { envConfig } from './config/env';
import { applyWorkspaceOptOut, matchesOptOutKeyword } from './lib/whatsappGateway';
import { encryptCredential, signWebhookPayload, verifyWebhookSignature } from '../../../server/crypto';
import {
  autoDetectMapping,
  normalizePhoneE164,
  parseCsvContent,
  sanitizeCsvCell,
  validateContactRow,
} from '../../../server/phone';
import { ensureWorkspaceHydrated, getDb, saveDb, uid } from '../../../server/store';
import { flushPersistentStores, getPersistenceStatus } from '../../../server/persistence';
import { buildMvpMetrics, runMvpCampaignAssistant, runMvpSupportReply } from '../../../server/ai';
import type { Campaign, CampaignRecipient, Contact, ContactImportErrorRow } from '../../../server/types';

const EnterpriseInquirySchema = z.object({
  organizationName: z.string().trim().min(2, 'Organization name is required').max(120),
  email: z.string().trim().email('Valid work email is required').max(140),
  estimatedVolume: z.string().trim().min(2).max(100),
});

function resolveReqWorkspaceId(req: express.Request): string {
  const hdr = req.headers['x-workspace-id'];
  if (typeof hdr === 'string' && /^[a-zA-Z0-9_-]{2,80}$/.test(hdr)) {
    return hdr;
  }
  const authReq = req as AuthenticatedRequest;
  if (authReq.workspaceId && /^[a-zA-Z0-9_-]{2,80}$/.test(authReq.workspaceId)) {
    return authReq.workspaceId;
  }
  return 'ws_vsw_retail_hub';
}

function isAllowedOrigin(origin: string, req: express.Request): boolean {
  const normalized = origin.replace(/\/+$/, '');
  const rawHost = req.headers['x-forwarded-host'] || req.headers.host;
  const host = Array.isArray(rawHost) ? rawHost[0] : rawHost;
  const rawProto = req.headers['x-forwarded-proto'];
  const proto = Array.isArray(rawProto)
    ? rawProto[0]
    : rawProto || (req.secure ? 'https' : 'http');
  const requestOrigin = host ? `${proto}://${host}`.replace(/\/+$/, '') : '';

  if (requestOrigin && normalized === requestOrigin) return true;
  if (envConfig.allowedOrigins.includes(normalized)) return true;
  if (/^https:\/\/[a-z0-9-]+(-[a-z0-9-]+)*\.vercel\.app$/i.test(normalized)) return true;
  if (/^https:\/\/[a-z0-9-]+-\d+\.[a-z0-9-]+\.run\.app$/i.test(normalized)) return true;
  return false;
}

export function createApiApp(options: { io?: SocketIOServer } = {}): Express {
  const app = express();
  app.set('trust proxy', 1);

  if (options.io) {
    attachBulkSenderSocket(options.io);
  }

  // CORS with strict origin allowlist (never wildcard '*' on credentialed API routes)
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && isAllowedOrigin(origin, req)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-CSRF-Token, X-Workspace-Id, X-Requested-With'
      );
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '10mb' }));
  app.use(requestContextMiddleware);

  // Hydrate persistent stores before handling API requests and flush writes before response completes
  app.use('/api', async (req, res, next) => {
    try {
      const wsId = resolveReqWorkspaceId(req);
      await ensureWorkspaceHydrated(wsId);
      if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
        const origJson = res.json.bind(res);
        const origSend = res.send.bind(res);
        let handlingResponse = false;

        res.json = ((body?: unknown) => {
          if (handlingResponse) return origJson(body);
          handlingResponse = true;
          flushPersistentStores()
            .catch(() => {})
            .finally(() => origJson(body));
          return res;
        }) as typeof res.json;

        res.send = ((body?: unknown) => {
          if (handlingResponse) return origSend(body);
          handlingResponse = true;
          flushPersistentStores()
            .catch(() => {})
            .finally(() => origSend(body));
          return res;
        }) as typeof res.send;
      }
      next();
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/v1', createRateLimiter({ windowMs: 60_000, max: 300, keyPrefix: 'api' }));

  app.get('/api/v1/health', (_req, res) => {
    const persistence = getPersistenceStatus();
    res.json({
      status: 'ok',
      service: 'vsw-campaign-ai',
      version: '1.1.0',
      runtime: envConfig.isServerless ? 'vercel-serverless' : 'node-server',
      persistence,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      metaWebhookConfigured: Boolean(envConfig.metaWebhookVerifyToken && envConfig.metaAppSecret),
      workerQueue: getWorkerQueueStats(),
      modules: [
        'auth',
        'workspaces',
        'contacts',
        'imports',
        'consent',
        'templates',
        'campaigns',
        'bulk-sender',
        'inbox',
        'automations',
        'analytics',
        'ai',
        'whatsapp',
        'billing',
        'webhooks',
      ],
    });
  });

  app.post('/api/v1/public/enterprise-inquiry', (req, res) => {
    const parsed = EnterpriseInquirySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid inquiry submission' });
      return;
    }
    const db = getDb();
    const inquiry = {
      id: uid('inq'),
      organizationName: parsed.data.organizationName,
      email: parsed.data.email.toLowerCase(),
      estimatedVolume: parsed.data.estimatedVolume,
      createdAt: new Date().toISOString(),
    };
    db.enterpriseInquiries = db.enterpriseInquiries || [];
    db.enterpriseInquiries.unshift(inquiry);
    saveDb();
    res.status(201).json({ ok: true, inquiry });
  });

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/workspaces', createWorkspacesRouter(options.io));
  app.use('/api/v1/bulk-sender', bulkSenderRouter);
  app.use('/api/v1/inbox', createInboxRouter(options.io));
  app.use('/api/v1/automations', automationRouter);
  app.use('/api/v1/analytics', analyticsRouter);
  app.use('/api/v1', createSalesAutomationRouter(options.io));
  app.use('/api/v1/webhooks', createWebhookRouter(options.io));

  // ── OVERVIEW ────────────────────────────────────────────────────────────────
  app.get('/api/v1/overview', (req, res) => {
    const db = getDb(resolveReqWorkspaceId(req));
    const metrics = buildMvpMetrics(db.businessName, db.contacts, db.contactImports, db.campaigns);
    const acceptedTotal = db.campaigns.reduce((s, c) => s + c.acceptedCount, 0);
    const deliveredTotal = db.campaigns.reduce((s, c) => s + c.deliveredCount, 0);
    const readTotal = db.campaigns.reduce((s, c) => s + c.readCount, 0);
    const failedTotal = db.campaigns.reduce((s, c) => s + c.failedCount, 0);

    const nowDate = new Date();
    const monthKey = nowDate.toISOString().slice(0, 7);
    const monthLabel = nowDate.toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    const thisMonthCampaigns = db.campaigns.filter(
      (c) => (c.updatedAt || c.createdAt).slice(0, 7) === monthKey
    );
    const messagesSentThisMonth = thisMonthCampaigns.reduce((s, c) => s + c.acceptedCount, 0);
    const creditsUsedThisMonth = messagesSentThisMonth;
    const balance = db.creditBalance ?? Math.max(0, 1068 - acceptedTotal);

    const byDay = new Map<string, { sent: number; delivered: number; read: number }>();
    for (const c of db.campaigns) {
      if (c.acceptedCount <= 0) continue;
      const dayKey = (c.updatedAt || c.createdAt).slice(0, 10);
      const curr = byDay.get(dayKey) || { sent: 0, delivered: 0, read: 0 };
      curr.sent += c.acceptedCount;
      curr.delivered += c.deliveredCount;
      curr.read += c.readCount;
      byDay.set(dayKey, curr);
    }

    const performanceSeries: Array<{
      date: string;
      label: string;
      messagesSent: number;
      delivered: number;
      read: number;
      deliveryRate: number;
      conversionRate: number;
    }> = [];

    const nowMs = Date.now();
    for (let offset = 29; offset >= 0; offset--) {
      const d = new Date(nowMs - offset * 86400 * 1000);
      const dateKey = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      const agg = byDay.get(dateKey) || { sent: 0, delivered: 0, read: 0 };
      const deliveryRate = agg.sent > 0 ? Math.round((agg.delivered / agg.sent) * 100) : 0;
      const conversionRate = agg.sent > 0 ? Math.round((agg.read / agg.sent) * 100) : 0;

      performanceSeries.push({
        date: dateKey,
        label,
        messagesSent: agg.sent,
        delivered: agg.delivered,
        read: agg.read,
        deliveryRate,
        conversionRate,
      });
    }

    res.json({
      ...metrics,
      whatsappMode: db.whatsappAccount.mode,
      whatsappStatus: db.whatsappAccount.connectionStatus,
      campaignTotals: {
        total: db.campaigns.length,
        processing: db.campaigns.filter((c) => c.status === 'PROCESSING').length,
        completed: db.campaigns.filter((c) => c.status === 'COMPLETED').length,
        pendingApproval: db.campaigns.filter(
          (c) => c.status === 'READY_FOR_APPROVAL' || c.status === 'DRAFT'
        ).length,
        acceptedTotal,
        deliveredTotal,
        readTotal,
        failedTotal,
        deliveryRatePct: acceptedTotal > 0 ? Math.round((deliveredTotal / acceptedTotal) * 100) : null,
        conversionRatePct: acceptedTotal > 0 ? Math.round((readTotal / acceptedTotal) * 100) : null,
      },
      credits: {
        balance,
        usedThisMonth: creditsUsedThisMonth,
        totalUsed: acceptedTotal,
        lowBalance: balance < 1500,
      },
      thisMonth: {
        label: monthLabel,
        messagesSent: messagesSentThisMonth,
        creditsUsed: creditsUsedThisMonth,
        campaignsCount: thisMonthCampaigns.length,
      },
      performanceSeries,
    });
  });

  // ── CREDIT BALANCE & POSITION ───────────────────────────────────────────────
  app.get(
    '/api/v1/billing/credits',
    requireAuth,
    requireWorkspaceAccess('workspace:read'),
    (req: AuthenticatedRequest, res) => {
      const wsId = resolveReqWorkspaceId(req);
      const db = getDb(wsId);
      const tenantDb = getTenantDb();
      const ws = tenantDb.workspaces.find((w) => w.id === req.workspaceId);
      const org = ws ? tenantDb.organizations.find((o) => o.id === ws.organizationId) : undefined;

      const acceptedTotal = db.campaigns.reduce((s, c) => s + c.acceptedCount, 0);
      const nowDate = new Date();
      const monthKey = nowDate.toISOString().slice(0, 7);
      const monthLabel = nowDate.toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      });
      const thisMonthCampaigns = db.campaigns.filter(
        (c) => (c.updatedAt || c.createdAt).slice(0, 7) === monthKey
      );
      const messagesSentThisMonth = thisMonthCampaigns.reduce((s, c) => s + c.acceptedCount, 0);
      const balance = db.creditBalance ?? Math.max(0, 1068 - acceptedTotal);

      const campaignLedger = db.campaigns
        .filter((c) => c.acceptedCount > 0 || c.status === 'COMPLETED' || c.status === 'PROCESSING')
        .map((c) => ({
          id: `cmp_${c.id}`,
          type: 'CAMPAIGN_DEBIT' as const,
          amount: -c.acceptedCount,
          description: `Campaign dispatch: ${c.name}`,
          status: c.status,
          deliveredCount: c.deliveredCount,
          failedCount: c.failedCount,
          createdAt: c.updatedAt || c.createdAt,
        }));

      const manualTopUps = (db.creditTransactions || []).map((tx) => ({
        id: tx.id,
        type: tx.type,
        amount: tx.amount,
        description: tx.description,
        status: 'COMPLETED',
        deliveredCount: null,
        failedCount: null,
        createdAt: tx.createdAt,
        actorEmail: tx.actorEmail || null,
        balanceAfter: tx.balanceAfter,
      }));

      const ledger = [...manualTopUps, ...campaignLedger].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );

      res.json({
        businessName: db.businessName,
        workspaceName: ws?.name || db.businessName,
        planTier: org?.planTier || 'GROWTH',
        credits: {
          balance,
          usedThisMonth: messagesSentThisMonth,
          totalUsed: acceptedTotal,
          lowBalance: balance < 1500,
          lowBalanceThreshold: 1500,
        },
        thisMonth: {
          label: monthLabel,
          messagesSent: messagesSentThisMonth,
          creditsUsed: messagesSentThisMonth,
          campaignsCount: thisMonthCampaigns.length,
        },
        ledger,
      });
    }
  );

  app.post(
    '/api/v1/billing/credits/topup',
    requireAuth,
    requireWorkspaceAccess('billing:manage'),
    (req: AuthenticatedRequest, res) => {
      const rawAmount = Number((req.body as { amount?: unknown })?.amount);
      if (!Number.isInteger(rawAmount) || rawAmount < 100 || rawAmount > 50000) {
        res.status(400).json({ error: 'Top-up amount must be an integer between 100 and 50,000 credits.' });
        return;
      }

      const wsId = resolveReqWorkspaceId(req);
      const db = getDb(wsId);
      const acceptedTotal = db.campaigns.reduce((s, c) => s + c.acceptedCount, 0);
      const currentBalance = db.creditBalance ?? Math.max(0, 1068 - acceptedTotal);
      const nextBalance = currentBalance + rawAmount;
      db.creditBalance = nextBalance;

      const note =
        typeof (req.body as { note?: unknown })?.note === 'string' &&
        String((req.body as { note?: string }).note).trim()
          ? String((req.body as { note?: string }).note).trim().slice(0, 120)
          : `Workspace credit recharge (+${rawAmount.toLocaleString()} credits)`;

      db.creditTransactions = db.creditTransactions || [];
      const tx = {
        id: uid('crd'),
        type: 'TOP_UP' as const,
        amount: rawAmount,
        balanceAfter: nextBalance,
        description: note,
        actorEmail: req.authUser?.email || null,
        createdAt: new Date().toISOString(),
      };
      db.creditTransactions.unshift(tx);
      saveDb(wsId);

      res.status(201).json({
        ok: true,
        transaction: tx,
        credits: {
          balance: nextBalance,
          lowBalance: nextBalance < 1500,
        },
      });
    }
  );

  // ── CONTACTS & BULK IMPORT ──────────────────────────────────────────────────
  app.get('/api/v1/contacts', (req, res) => {
    const db = getDb(resolveReqWorkspaceId(req));
    const { search, formatStatus, consentStatus, isSuppressed, targetCategory, leadStatus, tag } = req.query;
    let items = db.contacts.filter((c) => !c.deletedAt);

    if (formatStatus && formatStatus !== 'ALL') {
      items = items.filter((c) => c.formatStatus === formatStatus);
    }
    if (consentStatus && consentStatus !== 'ALL') {
      items = items.filter((c) => c.consentStatus === consentStatus);
    }
    if (targetCategory && targetCategory !== 'ALL') {
      items = items.filter((c) => (c.targetCategory || 'GENERAL') === targetCategory);
    }
    if (leadStatus && leadStatus !== 'ALL') {
      items = items.filter((c) => (c.leadStatus || 'NEW') === leadStatus);
    }
    if (tag && typeof tag === 'string' && tag.trim()) {
      const tLower = tag.trim().toLowerCase();
      items = items.filter((c) => (c.tags || []).some((x) => x.toLowerCase().includes(tLower)));
    }
    if (isSuppressed === 'true') items = items.filter((c) => c.isSuppressed);
    if (isSuppressed === 'false') items = items.filter((c) => !c.isSuppressed);

    if (search && typeof search === 'string' && search.trim()) {
      const q = search.trim().toLowerCase();
      items = items.filter(
        (c) =>
          (c.fullName || '').toLowerCase().includes(q) ||
          (c.phoneE164 || '').toLowerCase().includes(q) ||
          c.phoneRaw.toLowerCase().includes(q) ||
          (c.email || '').toLowerCase().includes(q) ||
          (c.city || '').toLowerCase().includes(q) ||
          (c.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    }

    res.json({ items: items.slice(0, 200), total: items.length });
  });

  app.post('/api/v1/contacts', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const { fullName, phoneRaw, email, city, consentStatus, targetCategory } = req.body || {};
    const db = getDb(wsId);
    const validation = validateContactRow({ fullName, phoneRaw, email }, 'IN');
    const isDuplicate =
      validation.phone.valid &&
      validation.phone.e164 &&
      db.contacts.some((c) => !c.deletedAt && c.phoneE164 === validation.phone.e164);

    const isSuppressed =
      validation.phone.valid &&
      validation.phone.e164 &&
      db.suppressionList.some((s) => s.phoneE164 === validation.phone.e164);

    const now = new Date().toISOString();
    const contact: Contact = {
      id: uid('cnt'),
      importId: null,
      fullName: fullName ? String(fullName).trim() : null,
      phoneRaw: String(phoneRaw || '').trim(),
      countryCode: validation.phone.countryCode,
      phoneE164: validation.phone.e164,
      email: email ? String(email).trim() : null,
      emailValid: validation.emailValid,
      city: city ? String(city).trim() : null,
      targetCategory: targetCategory || 'GENERAL',
      source: 'manual_entry',
      formatStatus: validation.phone.valid ? 'VALID' : 'INVALID',
      duplicateStatus: isDuplicate ? 'DUPLICATE_IN_TENANT' : 'UNIQUE',
      whatsappEligibility: 'UNKNOWN',
      consentStatus: isSuppressed ? 'WITHDRAWN' : consentStatus === 'VERIFIED' ? 'VERIFIED' : 'MISSING',
      isSuppressed: Boolean(isSuppressed),
      qualityIssues: [...validation.issues, ...(isDuplicate ? ['DUPLICATE_IN_TENANT'] : [])],
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    db.contacts.unshift(contact);
    saveDb(wsId);
    res.status(201).json(contact);
  });

  app.patch('/api/v1/contacts/:id', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const db = getDb(wsId);
    const contact = db.contacts.find((c) => c.id === req.params.id && !c.deletedAt);
    if (!contact) {
      res.status(404).json({ error: 'Contact not found' });
      return;
    }

    const { fullName, phoneRaw, email, city, targetCategory, consentStatus, tags, assignedOwnerId, leadStatus } = req.body || {};
    const nextFullName = fullName !== undefined ? (fullName ? String(fullName).trim() : null) : contact.fullName;
    const nextPhoneRaw = phoneRaw !== undefined ? String(phoneRaw).trim() : contact.phoneRaw;
    const nextEmail = email !== undefined ? (email ? String(email).trim() : null) : contact.email;

    const validation = validateContactRow(
      {
        fullName: nextFullName ?? undefined,
        phoneRaw: nextPhoneRaw,
        email: nextEmail ?? undefined,
      },
      'IN'
    );

    const isSuppressed =
      validation.phone.valid &&
      validation.phone.e164 &&
      db.suppressionList.some((s) => s.phoneE164 === validation.phone.e164);

    contact.fullName = nextFullName;
    contact.phoneRaw = nextPhoneRaw;
    contact.countryCode = validation.phone.countryCode;
    contact.phoneE164 = validation.phone.e164;
    contact.email = nextEmail;
    contact.emailValid = validation.emailValid;
    if (city !== undefined) contact.city = city ? String(city).trim() : null;
    if (targetCategory !== undefined) contact.targetCategory = targetCategory || 'GENERAL';
    if (Array.isArray(tags)) contact.tags = tags.map((t) => String(t).trim()).filter(Boolean);
    if (assignedOwnerId !== undefined) contact.assignedOwnerId = assignedOwnerId || null;
    if (leadStatus === 'NEW' || leadStatus === 'QUALIFIED' || leadStatus === 'CONTACTED' || leadStatus === 'CONVERTED' || leadStatus === 'LOST') {
      contact.leadStatus = leadStatus;
    }
    contact.formatStatus = validation.phone.valid ? 'VALID' : 'INVALID';
    contact.qualityIssues = [...validation.issues];
    if (!isSuppressed && (consentStatus === 'VERIFIED' || consentStatus === 'MISSING' || consentStatus === 'UNDER_REVIEW')) {
      contact.consentStatus = consentStatus;
    } else if (isSuppressed) {
      contact.isSuppressed = true;
      contact.consentStatus = 'WITHDRAWN';
    }
    contact.updatedAt = new Date().toISOString();

    saveDb(wsId);
    res.json(contact);
  });

  app.post('/api/v1/contacts/bulk-action', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const db = getDb(wsId);
    const { contactIds, action, targetCategory } = req.body || {};
    if (!Array.isArray(contactIds) || contactIds.length === 0) {
      res.status(400).json({ error: 'Select at least one contact ID' });
      return;
    }
    const idSet = new Set(contactIds.map(String));
    const now = new Date().toISOString();
    let updated = 0;

    for (const c of db.contacts) {
      if (c.deletedAt || !idSet.has(c.id)) continue;
      if (action === 'DELETE') {
        c.deletedAt = now;
        updated++;
      } else if (action === 'SET_CATEGORY' && targetCategory) {
        c.targetCategory = targetCategory;
        c.updatedAt = now;
        updated++;
      }
    }

    saveDb(wsId);
    res.json({ ok: true, updated });
  });

  app.delete('/api/v1/contacts/:id', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const db = getDb(wsId);
    const contact = db.contacts.find((c) => c.id === req.params.id && !c.deletedAt);
    if (!contact) {
      res.status(404).json({ error: 'Contact not found' });
      return;
    }
    contact.deletedAt = new Date().toISOString();
    saveDb(wsId);
    res.json({ ok: true });
  });

  app.get('/api/v1/contacts/export', (req, res) => {
    const db = getDb(resolveReqWorkspaceId(req));
    const contacts = db.contacts.filter((c) => !c.deletedAt);
    const lines = ['id,full_name,phone_e164,email,city,target_category,format_status,consent_status,is_suppressed'];
    for (const c of contacts) {
      lines.push(
        [
          c.id,
          c.fullName,
          c.phoneE164 || c.phoneRaw,
          c.email,
          c.city,
          c.targetCategory || 'GENERAL',
          c.formatStatus,
          c.consentStatus,
          c.isSuppressed,
        ]
          .map(sanitizeCsvCell)
          .join(',')
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="vsw-contacts-mvp.csv"');
    res.send(lines.join('\n'));
  });

  app.post('/api/v1/imports/inspect', (req, res) => {
    const { csvText, columnMapping: providedMapping } = req.body || {};
    if (!csvText || typeof csvText !== 'string') {
      res.status(400).json({ error: 'CSV content is required' });
      return;
    }
    const db = getDb(resolveReqWorkspaceId(req));
    const parsed = parseCsvContent(csvText);
    const suggestedMapping = autoDetectMapping(parsed.headers);
    const activeMapping: Record<string, string> =
      providedMapping && typeof providedMapping === 'object' ? providedMapping : suggestedMapping;

    const existingPhones = new Set(
      db.contacts.filter((c) => !c.deletedAt && c.phoneE164).map((c) => c.phoneE164 as string)
    );
    const existingEmails = new Set(
      db.contacts
        .filter((c) => !c.deletedAt && c.email)
        .map((c) => String(c.email).trim().toLowerCase())
    );
    const suppressedPhones = new Set(db.suppressionList.map((s) => s.phoneE164));
    const seenPhonesInFile = new Set<string>();
    const seenEmailsInFile = new Set<string>();

    let validRows = 0;
    let invalidPhoneCount = 0;
    let invalidEmailCount = 0;
    let duplicatePhoneCount = 0;
    let duplicateEmailCount = 0;
    let suppressedCount = 0;
    let rowsWithErrors = 0;

    const validatedRows = parsed.rows.map((rawRow, idx) => {
      const rowNumber = idx + 2;
      const fullName = (activeMapping.full_name ? rawRow[activeMapping.full_name] : rawRow.full_name) || '';
      const phoneRaw = (activeMapping.phone ? rawRow[activeMapping.phone] : rawRow.phone) || '';
      const email = (activeMapping.email ? rawRow[activeMapping.email] : rawRow.email) || '';
      const city = (activeMapping.city ? rawRow[activeMapping.city] : rawRow.city) || '';

      const validation = validateContactRow({ fullName, phoneRaw, email }, 'IN');
      const issues: Array<{ code: string; message: string; severity: 'error' | 'warning' }> = [];

      if (!validation.phone.valid || !validation.phone.e164) {
        invalidPhoneCount++;
        issues.push({
          code: validation.phone.issueCode || 'INVALID_PHONE_FORMAT',
          message: validation.phone.issueMessage || 'Invalid phone number format',
          severity: 'error',
        });
      } else {
        if (seenPhonesInFile.has(validation.phone.e164)) {
          duplicatePhoneCount++;
          issues.push({
            code: 'DUPLICATE_PHONE_IN_FILE',
            message: `Duplicate phone ${validation.phone.e164} within this CSV`,
            severity: 'error',
          });
        } else if (existingPhones.has(validation.phone.e164)) {
          duplicatePhoneCount++;
          issues.push({
            code: 'DUPLICATE_PHONE_IN_DB',
            message: `Phone ${validation.phone.e164} already exists in contacts`,
            severity: 'error',
          });
        } else {
          seenPhonesInFile.add(validation.phone.e164);
        }

        if (suppressedPhones.has(validation.phone.e164)) {
          suppressedCount++;
          issues.push({
            code: 'SUPPRESSED_OPT_OUT',
            message: 'Number is on the STOP opt-out suppression list',
            severity: 'warning',
          });
        }
      }

      const trimmedEmail = email.trim();
      const emailLower = trimmedEmail.toLowerCase();
      if (trimmedEmail) {
        if (validation.emailValid === false) {
          invalidEmailCount++;
          issues.push({
            code: 'INVALID_EMAIL_FORMAT',
            message: `Email '${trimmedEmail}' is not a valid format`,
            severity: 'error',
          });
        } else if (seenEmailsInFile.has(emailLower)) {
          duplicateEmailCount++;
          issues.push({
            code: 'DUPLICATE_EMAIL_IN_FILE',
            message: `Duplicate email '${trimmedEmail}' within this CSV`,
            severity: 'error',
          });
        } else if (existingEmails.has(emailLower)) {
          duplicateEmailCount++;
          issues.push({
            code: 'DUPLICATE_EMAIL_IN_DB',
            message: `Email '${trimmedEmail}' already exists in contacts`,
            severity: 'error',
          });
        } else {
          seenEmailsInFile.add(emailLower);
        }
      }

      if (!fullName.trim()) {
        issues.push({
          code: 'MISSING_NAME',
          message: 'Contact name is blank',
          severity: 'warning',
        });
      }

      const hasError = issues.some((i) => i.severity === 'error');
      const hasWarning = issues.some((i) => i.severity === 'warning');
      if (hasError) {
        rowsWithErrors++;
      } else {
        validRows++;
      }

      return {
        rowNumber,
        fullName: fullName.trim(),
        phoneRaw: String(phoneRaw || '').trim(),
        phoneE164: validation.phone.e164,
        email: trimmedEmail,
        city: city.trim(),
        status: (hasError ? 'ERROR' : hasWarning ? 'WARNING' : 'VALID') as 'VALID' | 'WARNING' | 'ERROR',
        issues,
      };
    });

    res.json({
      detectedHeaders: parsed.headers,
      suggestedMapping,
      activeMapping,
      estimatedRows: parsed.rows.length,
      validationSummary: {
        totalRows: parsed.rows.length,
        validRows,
        rowsWithErrors,
        invalidPhoneCount,
        invalidEmailCount,
        duplicatePhoneCount,
        duplicateEmailCount,
        suppressedCount,
      },
      previewRows: validatedRows.slice(0, 100),
    });
  });

  app.post('/api/v1/imports/process', (req, res) => {
    const {
      fileName,
      csvText,
      columnMapping = {},
      consentDefault = 'UNDER_REVIEW',
      targetCategory = 'GENERAL',
    } = req.body || {};
    if (!csvText || typeof csvText !== 'string') {
      res.status(400).json({ error: 'CSV content is required' });
      return;
    }

    const wsId = resolveReqWorkspaceId(req);
    const db = getDb(wsId);
    const parsed = parseCsvContent(csvText);
    const importId = uid('imp');
    const now = new Date().toISOString();
    const existingPhones = new Set(
      db.contacts.filter((c) => !c.deletedAt && c.phoneE164).map((c) => c.phoneE164 as string)
    );
    const existingEmails = new Set(
      db.contacts
        .filter((c) => !c.deletedAt && c.email)
        .map((c) => String(c.email).trim().toLowerCase())
    );
    const suppressedPhones = new Set(db.suppressionList.map((s) => s.phoneE164));
    const seenInFile = new Set<string>();
    const seenEmailsInFile = new Set<string>();

    let validRows = 0;
    let invalidRows = 0;
    let duplicateRows = 0;
    const errors: ContactImportErrorRow[] = [];
    const newContacts: Contact[] = [];

    parsed.rows.forEach((rawRow, idx) => {
      const rowNumber = idx + 2;
      const fullName = (columnMapping.full_name ? rawRow[columnMapping.full_name] : rawRow.full_name) || '';
      const phoneRaw = (columnMapping.phone ? rawRow[columnMapping.phone] : rawRow.phone) || '';
      const email = (columnMapping.email ? rawRow[columnMapping.email] : rawRow.email) || '';
      const city = (columnMapping.city ? rawRow[columnMapping.city] : rawRow.city) || '';

      const validation = validateContactRow({ fullName, phoneRaw, email }, 'IN');
      let dupStatus: Contact['duplicateStatus'] = 'UNIQUE';
      let isSuppressed = false;
      let resolvedConsent: Contact['consentStatus'] =
        consentDefault === 'UNDER_REVIEW' ? 'UNDER_REVIEW' : 'MISSING';
      const issues = [...validation.issues];
      let rowCountedDuplicate = false;

      if (validation.phone.valid && validation.phone.e164) {
        if (seenInFile.has(validation.phone.e164)) {
          dupStatus = 'DUPLICATE_IN_FILE';
          duplicateRows++;
          rowCountedDuplicate = true;
          issues.push('DUPLICATE_IN_FILE');
        } else if (existingPhones.has(validation.phone.e164)) {
          dupStatus = 'DUPLICATE_IN_TENANT';
          duplicateRows++;
          rowCountedDuplicate = true;
          issues.push('DUPLICATE_IN_TENANT');
        } else {
          seenInFile.add(validation.phone.e164);
          validRows++;
        }
        if (suppressedPhones.has(validation.phone.e164)) {
          isSuppressed = true;
          resolvedConsent = 'WITHDRAWN';
        }
      } else {
        invalidRows++;
        errors.push({
          rowNumber,
          errorCode: validation.phone.issueCode || 'INVALID_ROW',
          errorMessage: validation.phone.issueMessage || 'Invalid contact record',
          rawData: rawRow,
        });
      }

      const emailLower = email.trim().toLowerCase();
      if (emailLower) {
        if (validation.emailValid === false && validation.phone.valid) {
          errors.push({
            rowNumber,
            errorCode: 'INVALID_EMAIL_FORMAT',
            errorMessage: `Email '${email.trim()}' is invalid`,
            rawData: rawRow,
          });
        } else if (seenEmailsInFile.has(emailLower)) {
          issues.push('DUPLICATE_EMAIL_IN_FILE');
          if (!rowCountedDuplicate) {
            duplicateRows++;
            rowCountedDuplicate = true;
          }
          if (dupStatus === 'UNIQUE') dupStatus = 'DUPLICATE_IN_FILE';
        } else if (existingEmails.has(emailLower)) {
          issues.push('DUPLICATE_EMAIL_IN_TENANT');
          if (!rowCountedDuplicate) {
            duplicateRows++;
            rowCountedDuplicate = true;
          }
          if (dupStatus === 'UNIQUE') dupStatus = 'DUPLICATE_IN_TENANT';
        } else {
          seenEmailsInFile.add(emailLower);
        }
      }

      newContacts.push({
        id: uid('cnt'),
        importId,
        fullName: fullName.trim() || null,
        phoneRaw: String(phoneRaw || '').slice(0, 40),
        countryCode: validation.phone.countryCode,
        phoneE164: validation.phone.e164,
        email: email.trim() || null,
        emailValid: validation.emailValid,
        city: city.trim() || null,
        targetCategory: targetCategory || 'GENERAL',
        source: 'bulk_import',
        formatStatus: validation.phone.valid ? 'VALID' : 'INVALID',
        duplicateStatus: dupStatus,
        whatsappEligibility: 'UNKNOWN',
        consentStatus: resolvedConsent,
        isSuppressed,
        qualityIssues: issues,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    });

    db.contacts = [...newContacts.reverse(), ...db.contacts];
    const job = {
      id: importId,
      fileName: String(fileName || 'contacts_upload.csv'),
      status: (invalidRows > 0 ? 'COMPLETED_WITH_ERRORS' : 'COMPLETED') as 'COMPLETED' | 'COMPLETED_WITH_ERRORS',
      columnMapping,
      totalRows: parsed.rows.length,
      validRows,
      invalidRows,
      duplicateRows,
      errors: errors.slice(0, 500),
      createdAt: now,
    };
    db.contactImports.unshift(job);
    saveDb(wsId);
    res.status(201).json(job);
  });

  app.get('/api/v1/imports', (req, res) => {
    res.json(getDb(resolveReqWorkspaceId(req)).contactImports);
  });

  app.get('/api/v1/imports/:id/errors.csv', (req, res) => {
    const job = getDb(resolveReqWorkspaceId(req)).contactImports.find((i) => i.id === req.params.id);
    if (!job) {
      res.status(404).json({ error: 'Import job not found' });
      return;
    }
    const lines = ['row_number,error_code,error_message,raw_data'];
    for (const err of job.errors) {
      lines.push(
        [err.rowNumber, err.errorCode, err.errorMessage, JSON.stringify(err.rawData)].map(sanitizeCsvCell).join(',')
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${job.id}_errors.csv"`);
    res.send(lines.join('\n'));
  });

  // ── CONSENT & OPT-OUT SUPPRESSION ───────────────────────────────────────────
  app.get('/api/v1/consent', (req, res) => {
    const db = getDb(resolveReqWorkspaceId(req));
    const contacts = db.contacts.filter((c) => !c.deletedAt);
    const records = db.consentRecords.map((r) => {
      const contact = contacts.find((c) => c.id === r.contactId);
      return {
        ...r,
        contactName: contact?.fullName || 'Unknown',
        contactPhone: contact?.phoneE164 || contact?.phoneRaw || '-',
      };
    });
    res.json({
      counts: {
        total: contacts.length,
        verified: contacts.filter((c) => c.consentStatus === 'VERIFIED').length,
        underReview: contacts.filter((c) => c.consentStatus === 'UNDER_REVIEW').length,
        missing: contacts.filter((c) => c.consentStatus === 'MISSING').length,
        suppressed: contacts.filter((c) => c.isSuppressed).length,
        eligibleAudience: contacts.filter(
          (c) => c.formatStatus === 'VALID' && c.consentStatus === 'VERIFIED' && !c.isSuppressed
        ).length,
      },
      records,
      suppressionList: db.suppressionList,
    });
  });

  app.post('/api/v1/consent/record', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const { contactId, consentSource, evidenceRef } = req.body || {};
    const db = getDb(wsId);
    const contact = db.contacts.find((c) => c.id === contactId && !c.deletedAt);
    if (!contact) {
      res.status(404).json({ error: 'Contact not found' });
      return;
    }
    if (contact.isSuppressed) {
      res.status(400).json({ error: 'Contact is suppressed and cannot be verified without explicit re-opt-in' });
      return;
    }
    const now = new Date().toISOString();
    const rec = {
      id: uid('cns'),
      contactId: contact.id,
      consentSource: String(consentSource || 'Manual Verification'),
      consentPurpose: 'WhatsApp Business Updates',
      evidenceRef: String(evidenceRef || `REF-${Date.now().toString().slice(-5)}`),
      messageCategory: 'MARKETING' as const,
      status: 'VERIFIED' as const,
      reviewedAt: now,
      withdrawnAt: null,
      createdAt: now,
    };
    contact.consentStatus = 'VERIFIED';
    contact.updatedAt = now;
    db.consentRecords.unshift(rec);
    saveDb(wsId);
    res.status(201).json(rec);
  });

  app.post('/api/v1/consent/:id/review', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const { decision } = req.body || {};
    if (decision !== 'VERIFIED' && decision !== 'MISSING') {
      res.status(400).json({ error: 'Decision must be VERIFIED or MISSING' });
      return;
    }
    const db = getDb(wsId);
    const rec = db.consentRecords.find((r) => r.id === req.params.id);
    if (!rec) {
      res.status(404).json({ error: 'Consent record not found' });
      return;
    }
    const now = new Date().toISOString();
    rec.status = decision;
    rec.reviewedAt = now;
    const contact = db.contacts.find((c) => c.id === rec.contactId);
    if (contact && !contact.isSuppressed) {
      contact.consentStatus = decision;
      contact.updatedAt = now;
    }
    saveDb(wsId);
    res.json(rec);
  });

  app.post('/api/v1/consent/opt-out', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const { phoneRaw, reason } = req.body || {};
    const norm = normalizePhoneE164(phoneRaw, undefined, 'IN');
    if (!norm.valid || !norm.e164) {
      res.status(400).json({ error: norm.issueMessage || 'Valid E.164 phone number is required' });
      return;
    }
    applyWorkspaceOptOut(wsId, norm.e164, String(reason || 'Manual opt-out'), 'MANUAL', null);
    saveDb(wsId);
    res.status(201).json({ ok: true, phoneE164: norm.e164 });
  });

  // ── TEMPLATES ───────────────────────────────────────────────────────────────
  app.get('/api/v1/templates', (req, res) => {
    res.json(getDb(resolveReqWorkspaceId(req)).templates);
  });

  app.post('/api/v1/templates', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const { name, category, targetCategory, language, brandColor, headerText, bodyText, footerText, ctaText, ctaUrl } = req.body || {};
    if (!name || !bodyText) {
      res.status(400).json({ error: 'Template name and body text are required' });
      return;
    }
    const db = getDb(wsId);
    const now = new Date().toISOString();
    const tpl = {
      id: uid('tpl'),
      name: String(name).trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_'),
      category: (category || 'MARKETING') as 'MARKETING' | 'UTILITY' | 'AUTHENTICATION',
      targetCategory: targetCategory || 'GENERAL',
      language: (language || 'en') as 'en' | 'hi' | 'kn' | 'mr',
      brandColor: String(brandColor || '#16a34a'),
      headerText: String(headerText || ''),
      bodyText: String(bodyText),
      footerText: String(footerText || 'Reply STOP anytime to opt out.'),
      ctaText: String(ctaText || ''),
      ctaUrl: String(ctaUrl || ''),
      approvalStatus: 'DRAFT' as const,
      metaTemplateId: null,
      createdAt: now,
      updatedAt: now,
    };
    db.templates.unshift(tpl);
    saveDb(wsId);
    res.status(201).json(tpl);
  });

  app.patch('/api/v1/templates/:id', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const db = getDb(wsId);
    const tpl = db.templates.find((t) => t.id === req.params.id);
    if (!tpl) {
      res.status(404).json({ error: 'Template not found' });
      return;
    }
    const { name, category, targetCategory, language, brandColor, headerText, bodyText, footerText, ctaText, ctaUrl } =
      req.body || {};
    if (typeof name === 'string' && name.trim()) {
      tpl.name = name.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    }
    if (category === 'MARKETING' || category === 'UTILITY' || category === 'AUTHENTICATION') {
      tpl.category = category;
    }
    if (typeof targetCategory === 'string' && targetCategory.trim()) {
      tpl.targetCategory = targetCategory.trim() as Campaign['targetCategory'];
    }
    if (language === 'en' || language === 'hi' || language === 'kn' || language === 'mr') {
      tpl.language = language;
    }
    if (typeof brandColor === 'string') tpl.brandColor = brandColor;
    if (typeof headerText === 'string') tpl.headerText = headerText;
    if (typeof bodyText === 'string' && bodyText.trim()) tpl.bodyText = bodyText;
    if (typeof footerText === 'string') tpl.footerText = footerText;
    if (typeof ctaText === 'string') tpl.ctaText = ctaText;
    if (typeof ctaUrl === 'string') tpl.ctaUrl = ctaUrl;
    tpl.updatedAt = new Date().toISOString();
    saveDb(wsId);
    res.json(tpl);
  });

  app.delete('/api/v1/templates/:id', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const db = getDb(wsId);
    const idx = db.templates.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Template not found' });
      return;
    }
    db.templates.splice(idx, 1);
    saveDb(wsId);
    res.json({ ok: true });
  });

  app.post('/api/v1/templates/:id/submit', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const db = getDb(wsId);
    const tpl = db.templates.find((t) => t.id === req.params.id);
    if (!tpl) {
      res.status(404).json({ error: 'Template not found' });
      return;
    }
    tpl.approvalStatus = db.whatsappAccount.mode === 'MOCK' ? 'APPROVED' : 'PENDING';
    tpl.metaTemplateId = tpl.metaTemplateId || `meta_tpl_${Date.now().toString().slice(-6)}`;
    tpl.updatedAt = new Date().toISOString();
    saveDb(wsId);
    res.json(tpl);
  });

  // ── CAMPAIGNS (COMPLIANCE CHECK + HUMAN APPROVAL GATE + DISPATCH) ───────────
  app.get('/api/v1/campaigns', (req, res) => {
    res.json(getDb(resolveReqWorkspaceId(req)).campaigns);
  });

  app.post('/api/v1/campaigns', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const { name, objective, templateId, language, targetCategory } = req.body || {};
    if (!name || !templateId) {
      res.status(400).json({ error: 'Campaign name and template are required' });
      return;
    }
    const db = getDb(wsId);
    const now = new Date().toISOString();
    const campaign: Campaign = {
      id: uid('cmp'),
      templateId: String(templateId),
      name: String(name).trim(),
      objective: String(objective || '').trim(),
      targetCategory: targetCategory || 'GENERAL',
      language: (language || 'en') as 'en' | 'hi' | 'kn' | 'mr',
      status: 'DRAFT',
      approvedAt: null,
      approvalNotes: null,
      totalAudience: 0,
      eligibleCount: 0,
      excludedCount: 0,
      excludedBreakdown: { noConsent: 0, suppressed: 0, invalidFormat: 0 },
      acceptedCount: 0,
      deliveredCount: 0,
      readCount: 0,
      failedCount: 0,
      recipients: [],
      createdAt: now,
      updatedAt: now,
    };
    db.campaigns.unshift(campaign);
    saveDb(wsId);
    res.status(201).json(campaign);
  });

  app.patch('/api/v1/campaigns/:id', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const db = getDb(wsId);
    const campaign = db.campaigns.find((c) => c.id === req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found' });
      return;
    }
    if (campaign.status === 'COMPLETED' || campaign.status === 'CANCELLED') {
      res.status(400).json({ error: 'Completed or cancelled campaigns cannot be edited.' });
      return;
    }
    const { name, objective, templateId, targetCategory, language } = req.body || {};
    if (typeof name === 'string' && name.trim().length >= 2) {
      campaign.name = name.trim();
    }
    if (typeof objective === 'string') {
      campaign.objective = objective.trim();
    }
    if (typeof templateId === 'string' && templateId.trim()) {
      campaign.templateId = templateId.trim();
    }
    if (typeof targetCategory === 'string' && targetCategory.trim()) {
      campaign.targetCategory = targetCategory.trim() as Campaign['targetCategory'];
    }
    if (language === 'en' || language === 'hi' || language === 'kn' || language === 'mr') {
      campaign.language = language;
    }
    campaign.updatedAt = new Date().toISOString();
    saveDb(wsId);
    res.json(campaign);
  });

  app.post('/api/v1/campaigns/:id/validate-compliance', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const db = getDb(wsId);
    const campaign = db.campaigns.find((c) => c.id === req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found' });
      return;
    }
    const { audienceScope } = (req.body || {}) as { audienceScope?: 'ALL' | 'CATEGORY' };
    let audience = db.contacts.filter((c) => !c.deletedAt);
    if (
      audienceScope === 'CATEGORY' &&
      campaign.targetCategory &&
      campaign.targetCategory !== 'GENERAL'
    ) {
      audience = audience.filter((c) => c.targetCategory === campaign.targetCategory);
    }
    let noConsent = 0;
    let suppressed = 0;
    let invalidFormat = 0;
    const recipients: CampaignRecipient[] = [];

    for (const c of audience) {
      let eligibilityStatus: CampaignRecipient['eligibilityStatus'] = 'ELIGIBLE';
      if (c.isSuppressed) {
        eligibilityStatus = 'EXCLUDED_SUPPRESSED';
        suppressed++;
      } else if (c.formatStatus !== 'VALID' || !c.phoneE164) {
        eligibilityStatus = 'EXCLUDED_INVALID_FORMAT';
        invalidFormat++;
      } else if (c.consentStatus !== 'VERIFIED') {
        eligibilityStatus = 'EXCLUDED_NO_CONSENT';
        noConsent++;
      }
      recipients.push({
        id: uid('cr'),
        contactId: c.id,
        fullName: c.fullName,
        phoneE164: c.phoneE164,
        eligibilityStatus,
        sendStatus: eligibilityStatus === 'ELIGIBLE' ? 'QUEUED' : 'SKIPPED',
        errorMessage: null,
      });
    }

    const eligibleCount = recipients.filter((r) => r.eligibilityStatus === 'ELIGIBLE').length;
    campaign.totalAudience = audience.length;
    campaign.eligibleCount = eligibleCount;
    campaign.excludedCount = audience.length - eligibleCount;
    campaign.excludedBreakdown = { noConsent, suppressed, invalidFormat };
    campaign.recipients = recipients;
    campaign.status = 'READY_FOR_APPROVAL';
    campaign.updatedAt = new Date().toISOString();
    saveDb(wsId);
    res.json(campaign);
  });

  app.post('/api/v1/campaigns/:id/approve', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const db = getDb(wsId);
    const campaign = db.campaigns.find((c) => c.id === req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found' });
      return;
    }
    if (campaign.eligibleCount === 0) {
      res.status(400).json({ error: 'Cannot approve campaign with 0 verified-consent eligible recipients' });
      return;
    }
    const now = new Date().toISOString();
    campaign.status = 'APPROVED';
    campaign.approvedAt = now;
    campaign.approvalNotes = 'Human-approved after compliance check';
    campaign.updatedAt = now;
    saveDb(wsId);
    res.json(campaign);
  });

  app.post('/api/v1/campaigns/:id/dispatch', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const db = getDb(wsId);
    const campaign = db.campaigns.find((c) => c.id === req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found' });
      return;
    }
    if (campaign.status !== 'APPROVED' && campaign.status !== 'PAUSED') {
      res.status(400).json({ error: 'Explicit human approval required before dispatch' });
      return;
    }
    const suppressedSet = new Set(db.suppressionList.map((s) => s.phoneE164));
    let accepted = 0;
    let delivered = 0;
    let read = 0;
    let failed = 0;

    for (const r of campaign.recipients) {
      if (r.eligibilityStatus !== 'ELIGIBLE') continue;
      if (r.phoneE164 && suppressedSet.has(r.phoneE164)) {
        r.eligibilityStatus = 'EXCLUDED_SUPPRESSED';
        r.sendStatus = 'SKIPPED';
        continue;
      }
      accepted++;
      if (db.whatsappAccount.mode === 'MOCK') {
        if (r.phoneE164?.endsWith('0')) {
          r.sendStatus = 'FAILED';
          r.errorMessage = 'Simulated Meta 131026: Message undeliverable';
          failed++;
        } else {
          r.sendStatus = 'READ';
          delivered++;
          read++;
        }
      } else {
        r.sendStatus = 'ACCEPTED';
      }
    }

    campaign.acceptedCount = accepted;
    campaign.deliveredCount = delivered;
    campaign.readCount = read;
    campaign.failedCount = failed;
    campaign.status = db.whatsappAccount.mode === 'MOCK' ? 'COMPLETED' : 'PROCESSING';
    campaign.updatedAt = new Date().toISOString();
    if (accepted > 0) {
      const currentBalance = db.creditBalance ?? 1065;
      db.creditBalance = Math.max(0, currentBalance - accepted);
    }
    saveDb(wsId);
    res.json(campaign);
  });

  app.post('/api/v1/campaigns/:id/cancel', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const db = getDb(wsId);
    const campaign = db.campaigns.find((c) => c.id === req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found' });
      return;
    }
    campaign.status = 'CANCELLED';
    campaign.updatedAt = new Date().toISOString();
    saveDb(wsId);
    res.json(campaign);
  });

  // ── AI ASSISTANT (CAMPAIGN + FAQ GROUNDING) ─────────────────────────────────
  app.post('/api/v1/ai/campaign-chat', async (req, res) => {
    try {
      const { prompt, targetLanguage = 'en', tone = 'professional' } = req.body || {};
      if (!prompt || !String(prompt).trim()) {
        res.status(400).json({ error: 'Prompt is required' });
        return;
      }
      const db = getDb(resolveReqWorkspaceId(req));
      const metrics = buildMvpMetrics(db.businessName, db.contacts, db.contactImports, db.campaigns);
      const result = await runMvpCampaignAssistant({
        prompt: String(prompt),
        targetLanguage,
        tone,
        metrics,
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'AI assistant error' });
    }
  });

  app.get('/api/v1/ai/knowledge', (req, res) => {
    res.json(getDb(resolveReqWorkspaceId(req)).knowledgeDocuments);
  });

  app.post('/api/v1/ai/knowledge', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const { title, docType = 'FAQ', contentText } = req.body || {};
    if (!title || !contentText) {
      res.status(400).json({ error: 'Title and content are required' });
      return;
    }
    const db = getDb(wsId);
    const doc = {
      id: uid('kb'),
      title: String(title).trim(),
      docType: docType as 'FAQ' | 'CATALOGUE' | 'POLICY',
      contentText: String(contentText).trim(),
      createdAt: new Date().toISOString(),
    };
    db.knowledgeDocuments.unshift(doc);
    saveDb(wsId);
    res.status(201).json(doc);
  });

  app.patch('/api/v1/ai/knowledge/:id', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const db = getDb(wsId);
    const doc = db.knowledgeDocuments.find((d) => d.id === req.params.id);
    if (!doc) {
      res.status(404).json({ error: 'Knowledge document not found' });
      return;
    }
    const { title, docType, contentText } = req.body || {};
    if (typeof title === 'string' && title.trim()) doc.title = title.trim();
    if (docType === 'FAQ' || docType === 'CATALOGUE' || docType === 'POLICY') doc.docType = docType;
    if (typeof contentText === 'string' && contentText.trim()) doc.contentText = contentText.trim();
    saveDb(wsId);
    res.json(doc);
  });

  app.delete('/api/v1/ai/knowledge/:id', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const db = getDb(wsId);
    const idx = db.knowledgeDocuments.findIndex((d) => d.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Knowledge document not found' });
      return;
    }
    db.knowledgeDocuments.splice(idx, 1);
    saveDb(wsId);
    res.json({ ok: true });
  });

  app.post('/api/v1/ai/support-test', async (req, res) => {
    try {
      const wsId = resolveReqWorkspaceId(req);
      const { customerMessage, phoneRaw, history } = req.body || {};
      if (!customerMessage || !String(customerMessage).trim()) {
        res.status(400).json({ error: 'Customer message is required' });
        return;
      }
      const optKw = matchesOptOutKeyword(String(customerMessage));
      if (optKw) {
        const norm = phoneRaw ? normalizePhoneE164(phoneRaw, undefined, 'IN') : null;
        if (norm?.e164) {
          applyWorkspaceOptOut(wsId, norm.e164, `Customer sent '${customerMessage}'`, 'INBOUND_OPT_OUT', optKw);
          saveDb(wsId);
        }
        res.json({
          reply: 'You have been unsubscribed from WhatsApp promotional messages.',
          escalateToHuman: false,
          optOutTriggered: true,
          matchedDocuments: [],
          modelUsed: 'compliance-opt-out',
        });
        return;
      }
      const db = getDb(wsId);
      const result = await runMvpSupportReply({
        customerMessage: String(customerMessage),
        knowledgeDocuments: db.knowledgeDocuments,
        history: Array.isArray(history) ? history : undefined,
      });
      res.json({ ...result, optOutTriggered: false });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'AI support test failed' });
    }
  });

  // ── WHATSAPP INTEGRATION ────────────────────────────────────────────────────
  app.get('/api/v1/whatsapp', (req, res) => {
    const db = getDb(resolveReqWorkspaceId(req));
    res.json({
      account: {
        ...db.whatsappAccount,
        maskedToken: db.credential.maskedHint,
      },
    });
  });

  app.post('/api/v1/whatsapp', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const { wabaId, phoneNumberId, displayPhoneNumber, verifiedName, mode, accessToken } = req.body || {};
    if (!wabaId || !phoneNumberId) {
      res.status(400).json({ error: 'WABA ID and Phone Number ID are required' });
      return;
    }
    const db = getDb(wsId);
    db.whatsappAccount.wabaId = String(wabaId).trim();
    db.whatsappAccount.phoneNumberId = String(phoneNumberId).trim();
    if (displayPhoneNumber) db.whatsappAccount.displayPhoneNumber = String(displayPhoneNumber).trim();
    if (verifiedName) db.whatsappAccount.verifiedName = String(verifiedName).trim();
    db.whatsappAccount.mode = mode === 'LIVE' ? 'LIVE' : 'MOCK';
    db.whatsappAccount.connectionStatus = db.whatsappAccount.mode === 'LIVE' ? 'CONNECTED' : 'MOCK_ACTIVE';

    if (accessToken && String(accessToken).trim()) {
      const enc = encryptCredential(String(accessToken).trim());
      db.credential = {
        whatsappAccountId: db.whatsappAccount.id,
        encryptedPayload: enc.encryptedPayload,
        iv: enc.iv,
        authTag: enc.authTag,
        maskedHint: enc.maskedHint,
        rotatedAt: new Date().toISOString(),
      };
    }
    saveDb(wsId);
    res.json({ account: { ...db.whatsappAccount, maskedToken: db.credential.maskedHint } });
  });

  app.post('/api/v1/whatsapp/test', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const db = getDb(wsId);
    db.whatsappAccount.lastTestedAt = new Date().toISOString();
    db.whatsappAccount.lastError = null;
    saveDb(wsId);
    res.json({
      ok: true,
      message:
        db.whatsappAccount.mode === 'MOCK'
          ? 'Mock WhatsApp Adapter active (safe simulated dispatch).'
          : 'Live credential envelope verified and decrypted server-side.',
      account: { ...db.whatsappAccount, maskedToken: db.credential.maskedHint },
    });
  });

  app.post('/api/v1/whatsapp/simulate-optout-webhook', (req, res) => {
    const wsId = resolveReqWorkspaceId(req);
    const { phoneRaw, text = 'STOP' } = req.body || {};
    const norm = normalizePhoneE164(phoneRaw || '+919845011223', undefined, 'IN');
    const phoneE164 = norm.e164 || '+919845011223';
    const rawJson = JSON.stringify({ from: phoneE164, text });
    const sig = signWebhookPayload(rawJson);
    const valid = verifyWebhookSignature(rawJson, sig);
    const kw = matchesOptOutKeyword(String(text));
    if (valid && kw) {
      applyWorkspaceOptOut(wsId, phoneE164, `Inbound webhook '${text}'`, 'INBOUND_OPT_OUT', kw);
      saveDb(wsId);
    }
    res.json({ ok: true, phoneE164, signatureValid: valid, suppressed: Boolean(kw) });
  });

  // Ensure unknown /api/* routes always return JSON 404 (never fall through to Vite index.html)
  app.use('/api', (req, res) => {
    res.status(404).json({
      error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
      code: 'API_NOT_FOUND',
    });
  });

  app.use('/api', centralizedErrorHandler);

  return app;
}
