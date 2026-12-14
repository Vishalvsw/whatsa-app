import { Router } from 'express';
import { z } from 'zod';
import { BusinessTypeSchema } from '../../../../../packages/validation/index.ts';
import { getDb, saveDb, uid } from '../../../../../server/store';
import type { Campaign, CampaignRecipient } from '../../../../../server/types';
import {
  cancelBulkSendRun,
  enqueueBulkSendRun,
  getBulkQueueEngineStatus,
  getBulkSendRun,
  listBulkSendRuns,
} from '../../../../worker/src/bulkCampaignQueue';
import {
  resolvePlaceholderValue,
  validateBulkCampaignPayload,
} from '../../../../worker/src/bulkSenderValidator';

const VariableMappingSchema = z.object({
  placeholder: z.string().min(1).max(10),
  sourceField: z.enum(['fullName', 'city', 'email', 'phoneE164', 'custom']),
  customValue: z.string().max(200),
});

const ValidateRequestSchema = z.object({
  templateId: z.string().min(1, 'Template ID is required'),
  contactIds: z.union([z.literal('ALL'), z.array(z.string().min(1)).min(1)]),
  variableMappings: z.array(VariableMappingSchema).default([]),
});

const EnqueueRequestSchema = ValidateRequestSchema.extend({
  campaignName: z.string().trim().min(2, 'Campaign name is required').max(120),
  objective: z.string().trim().max(240).default('Bulk WhatsApp Campaign'),
  targetCategory: BusinessTypeSchema.optional(),
  concurrency: z.number().int().min(1).max(20).default(4),
  throttleMs: z.number().int().min(0).max(5000).default(120),
});

export const bulkSenderRouter = Router();

function resolveWorkspaceId(req: { headers?: Record<string, string | string[] | undefined> }): string {
  const raw = req.headers?.['x-workspace-id'];
  return typeof raw === 'string' && /^[a-zA-Z0-9_-]{2,80}$/.test(raw) ? raw : 'ws_vsw_retail_hub';
}

function resolveTargetContacts(wsId: string, contactIds: 'ALL' | string[]) {
  const db = getDb(wsId);
  const activeContacts = db.contacts.filter((c) => !c.deletedAt);
  if (contactIds === 'ALL') return activeContacts;
  const idSet = new Set(contactIds);
  return activeContacts.filter((c) => idSet.has(c.id));
}

bulkSenderRouter.get('/status', (req, res) => {
  const wsId = resolveWorkspaceId(req);
  const db = getDb(wsId);
  res.json({
    ...getBulkQueueEngineStatus(),
    whatsappMode: db.whatsappAccount.mode,
    whatsappStatus: db.whatsappAccount.connectionStatus,
    recentRuns: listBulkSendRuns().map(({ jobs: _jobs, ...summary }) => summary),
  });
});

bulkSenderRouter.post('/validate', (req, res) => {
  const parsed = ValidateRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid validation payload' });
    return;
  }

  const wsId = resolveWorkspaceId(req);
  const db = getDb(wsId);
  const template = db.templates.find((t) => t.id === parsed.data.templateId);
  const contacts = resolveTargetContacts(wsId, parsed.data.contactIds);
  const suppressedPhones = new Set(db.suppressionList.map((s) => s.phoneE164));

  const validation = validateBulkCampaignPayload({
    template,
    contacts,
    suppressedPhones,
    variableMappings: parsed.data.variableMappings,
  });

  res.json(validation);
});

bulkSenderRouter.post('/enqueue', async (req, res) => {
  const parsed = EnqueueRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid bulk enqueue request' });
    return;
  }

  const wsId = resolveWorkspaceId(req);
  const db = getDb(wsId);
  const template = db.templates.find((t) => t.id === parsed.data.templateId);
  const contacts = resolveTargetContacts(wsId, parsed.data.contactIds);
  const suppressedPhones = new Set(db.suppressionList.map((s) => s.phoneE164));

  const validation = validateBulkCampaignPayload({
    template,
    contacts,
    suppressedPhones,
    variableMappings: parsed.data.variableMappings,
  });

  if (!template || !validation.templateValid) {
    res.status(400).json({
      error: validation.templateIssues[0] || 'Template must be APPROVED before bulk sending.',
    });
    return;
  }

  if (validation.eligibleCount === 0) {
    res.status(400).json({
      error: 'Zero contacts passed verified consent, E.164 validation, and template variable checks.',
    });
    return;
  }

  const now = new Date().toISOString();
  const campaignId = uid('cmp');
  const recipients: CampaignRecipient[] = validation.results.map((r) => ({
    id: uid('cr'),
    contactId: r.contactId,
    fullName: r.fullName,
    phoneE164: r.phoneE164,
    eligibilityStatus:
      r.reasonCode === 'ELIGIBLE'
        ? 'ELIGIBLE'
        : r.reasonCode === 'EXCLUDED_SUPPRESSED'
          ? 'EXCLUDED_SUPPRESSED'
          : r.reasonCode === 'EXCLUDED_INVALID_FORMAT'
            ? 'EXCLUDED_INVALID_FORMAT'
            : 'EXCLUDED_NO_CONSENT',
    sendStatus: r.eligible ? 'QUEUED' : 'SKIPPED',
    errorMessage: r.eligible ? null : r.reasonMessage,
  }));

  const campaign: Campaign = {
    id: campaignId,
    templateId: template.id,
    name: parsed.data.campaignName,
    objective: parsed.data.objective,
    targetCategory: parsed.data.targetCategory || 'GENERAL',
    language: template.language,
    status: 'PROCESSING',
    approvedAt: now,
    approvalNotes: 'Validated & queued via Bulk Campaign Sender',
    totalAudience: validation.totalSelected,
    eligibleCount: validation.eligibleCount,
    excludedCount: validation.totalSelected - validation.eligibleCount,
    excludedBreakdown: {
      noConsent: validation.excludedNoConsent + validation.missingVariableCount,
      suppressed: validation.excludedSuppressed,
      invalidFormat: validation.excludedInvalidFormat,
    },
    acceptedCount: 0,
    deliveredCount: 0,
    readCount: 0,
    failedCount: 0,
    recipients,
    createdAt: now,
    updatedAt: now,
  };

  db.campaigns.unshift(campaign);
  saveDb(wsId);

  const contactMap = new Map(contacts.map((c) => [c.id, c]));
  const eligiblePayloads = validation.results
    .filter((r) => r.eligible && r.phoneE164 && r.renderedBody)
    .map((r) => {
      const contact = contactMap.get(r.contactId)!;
      const variableValues = validation.requiredPlaceholders.map((ph) => {
        const map = parsed.data.variableMappings.find((m) => m.placeholder === ph);
        return resolvePlaceholderValue(contact, map);
      });
      return {
        contactId: r.contactId,
        fullName: r.fullName,
        phoneE164: r.phoneE164 as string,
        renderedBody: r.renderedBody as string,
        variableValues,
      };
    });

  const skippedRecords = validation.results
    .filter((r) => !r.eligible)
    .map((r) => ({
      contactId: r.contactId,
      fullName: r.fullName,
      phoneE164: r.phoneE164,
      reasonMessage: r.reasonMessage,
    }));

  const run = await enqueueBulkSendRun({
    workspaceId: wsId,
    campaignId,
    campaignName: parsed.data.campaignName,
    templateId: template.id,
    templateName: template.name,
    templateLanguage: template.language,
    totalSelected: validation.totalSelected,
    concurrency: parsed.data.concurrency,
    throttleMs: parsed.data.throttleMs,
    eligiblePayloads,
    skippedRecords,
  });

  res.status(202).json({
    runId: run.id,
    campaignId,
    queueEngine: run.queueEngine,
    status: run.status,
    totalSelected: run.totalSelected,
    queuedCount: run.queuedCount,
    skippedCount: run.skippedCount,
  });
});

bulkSenderRouter.get('/runs', (_req, res) => {
  res.json(listBulkSendRuns().map(({ jobs: _jobs, ...summary }) => summary));
});

bulkSenderRouter.get('/runs/:runId', (req, res) => {
  const run = getBulkSendRun(req.params.runId);
  if (!run) {
    res.status(404).json({ error: 'Bulk send run not found' });
    return;
  }
  res.json(run);
});

bulkSenderRouter.post('/runs/:runId/cancel', (req, res) => {
  const run = cancelBulkSendRun(req.params.runId);
  if (!run) {
    res.status(404).json({ error: 'Bulk send run not found' });
    return;
  }
  res.json(run);
});
