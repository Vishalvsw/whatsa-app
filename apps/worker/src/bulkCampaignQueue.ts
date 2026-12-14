import type { Job, Queue, Worker } from 'bullmq';
import type { Server as SocketIOServer } from 'socket.io';
import { decryptCredential } from '../../../server/crypto';
import { getDb, saveDb, uid } from '../../../server/store';
import type { MessageStatus } from '../../../server/types';
import type { VariableMapping } from './bulkSenderValidator';

export interface BulkMessageJobPayload {
  workspaceId?: string;
  runId: string;
  campaignId: string;
  contactId: string;
  fullName: string | null;
  phoneE164: string;
  templateId: string;
  templateName: string;
  templateLanguage: string;
  renderedBody: string;
  variableValues: string[];
  throttleMs: number;
}

export interface BulkJobRecord {
  jobId: string;
  contactId: string;
  fullName: string | null;
  phoneE164: string | null;
  status: 'QUEUED' | 'PROCESSING' | 'DELIVERED' | 'READ' | 'FAILED' | 'SKIPPED';
  attempts: number;
  errorMessage: string | null;
  providerMessageId: string | null;
  renderedBody: string | null;
  updatedAt: string;
}

export interface BulkSendRun {
  workspaceId?: string;
  id: string;
  campaignId: string;
  campaignName: string;
  templateId: string;
  templateName: string;
  queueEngine: 'BULLMQ_REDIS' | 'ASYNC_FALLBACK_NO_REDIS';
  status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'CANCELLED' | 'COMPLETED_WITH_ERRORS';
  concurrency: number;
  throttleMs: number;
  totalSelected: number;
  queuedCount: number;
  processedCount: number;
  deliveredCount: number;
  readCount: number;
  failedCount: number;
  skippedCount: number;
  jobs: BulkJobRecord[];
  createdAt: string;
  updatedAt: string;
}

const QUEUE_NAME = 'vsw-bulk-whatsapp-send';
const runsStore: BulkSendRun[] = [];
let ioRef: SocketIOServer | undefined;
let bullQueue: Queue<BulkMessageJobPayload> | null = null;
let bullWorker: Worker<BulkMessageJobPayload> | null = null;
let redisReady = false;
let initAttempted = false;

export function attachBulkSenderSocket(io: SocketIOServer) {
  ioRef = io;
}

async function initBullMqIfConfigured(): Promise<boolean> {
  if (initAttempted) return redisReady;
  initAttempted = true;

  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    redisReady = false;
    return false;
  }

  try {
    const [{ Queue, Worker }, { default: IORedis }] = await Promise.all([
      import('bullmq'),
      import('ioredis'),
    ]);

    const connection = new IORedis(redisUrl, {
      maxRetriesPerRequest: null,
      connectTimeout: 2500,
      lazyConnect: true,
    });
    await connection.connect();
    await connection.ping();

    bullQueue = new Queue<BulkMessageJobPayload>(QUEUE_NAME, {
      connection: connection as never,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: 500,
        removeOnFail: 500,
      },
    });

    bullWorker = new Worker<BulkMessageJobPayload>(
      QUEUE_NAME,
      async (job: Job<BulkMessageJobPayload>) => {
        await processSingleMessageJob(job.data, job.attemptsMade + 1);
      },
      {
        connection: connection.duplicate() as never,
        concurrency: 5,
      }
    );

    bullWorker.on('failed', (job, err) => {
      if (job) {
        markJobFailed(job.data.runId, job.data.contactId, err.message);
      }
    });

    redisReady = true;
    return true;
  } catch (err) {
    console.warn(
      'Redis unavailable for BullMQ; using asynchronous in-process queue fallback:',
      err instanceof Error ? err.message : String(err)
    );
    redisReady = false;
    return false;
  }
}

function updateCampaignMetricsFromRun(run: BulkSendRun) {
  const db = getDb(run.workspaceId);
  const cmp = db.campaigns.find((c) => c.id === run.campaignId);
  if (!cmp) return;

  cmp.acceptedCount = run.deliveredCount + run.readCount + run.failedCount;
  cmp.deliveredCount = run.deliveredCount + run.readCount;
  cmp.readCount = run.readCount;
  cmp.failedCount = run.failedCount;

  if (run.status === 'COMPLETED' || run.status === 'COMPLETED_WITH_ERRORS') {
    cmp.status = 'COMPLETED';
  } else if (run.status === 'CANCELLED') {
    cmp.status = 'CANCELLED';
  } else {
    cmp.status = 'PROCESSING';
  }
  cmp.updatedAt = new Date().toISOString();
  saveDb(run.workspaceId);
}

function markJobFailed(runId: string, contactId: string, errorMessage: string) {
  const run = runsStore.find((r) => r.id === runId);
  if (!run) return;
  const jobRec = run.jobs.find((j) => j.contactId === contactId);
  if (jobRec) {
    jobRec.status = 'FAILED';
    jobRec.errorMessage = errorMessage;
    jobRec.updatedAt = new Date().toISOString();
  }
  recalculateRunCounters(run);
}

function recalculateRunCounters(run: BulkSendRun) {
  let processed = 0;
  let delivered = 0;
  let read = 0;
  let failed = 0;
  let skipped = 0;

  for (const j of run.jobs) {
    if (j.status === 'DELIVERED') {
      processed++;
      delivered++;
    } else if (j.status === 'READ') {
      processed++;
      read++;
    } else if (j.status === 'FAILED') {
      processed++;
      failed++;
    } else if (j.status === 'SKIPPED') {
      skipped++;
    }
  }

  run.processedCount = processed;
  run.deliveredCount = delivered;
  run.readCount = read;
  run.failedCount = failed;
  run.skippedCount = skipped;
  run.updatedAt = new Date().toISOString();

  const remaining = run.jobs.filter((j) => j.status === 'QUEUED' || j.status === 'PROCESSING').length;
  if (run.status !== 'CANCELLED') {
    if (remaining === 0) {
      run.status = failed > 0 ? 'COMPLETED_WITH_ERRORS' : 'COMPLETED';
    } else {
      run.status = 'PROCESSING';
    }
  }

  updateCampaignMetricsFromRun(run);
  ioRef?.emit('bulk-sender:run-update', {
    runId: run.id,
    status: run.status,
    processedCount: run.processedCount,
    deliveredCount: run.deliveredCount,
    readCount: run.readCount,
    failedCount: run.failedCount,
    skippedCount: run.skippedCount,
  });
}

function isRunCancelled(run: BulkSendRun): boolean {
  return run.status === 'CANCELLED';
}

async function processSingleMessageJob(payload: BulkMessageJobPayload, attempt = 1): Promise<void> {
  const run = runsStore.find((r) => r.id === payload.runId);
  if (!run || isRunCancelled(run)) return;

  const jobRec = run.jobs.find((j) => j.contactId === payload.contactId);
  if (!jobRec || jobRec.status === 'SKIPPED') return;

  jobRec.status = 'PROCESSING';
  jobRec.attempts = attempt;
  jobRec.updatedAt = new Date().toISOString();
  recalculateRunCounters(run);

  if (payload.throttleMs > 0) {
    await new Promise((r) => setTimeout(r, payload.throttleMs));
  }

  // Check run cancellation & latest suppression status right before dispatch
  if (isRunCancelled(run)) {
    jobRec.status = 'SKIPPED';
    jobRec.errorMessage = 'Run cancelled before dispatch';
    jobRec.updatedAt = new Date().toISOString();
    recalculateRunCounters(run);
    return;
  }

  const db = getDb(payload.workspaceId);
  const isSuppressedNow = db.suppressionList.some((s) => s.phoneE164 === payload.phoneE164);
  if (isSuppressedNow) {
    jobRec.status = 'SKIPPED';
    jobRec.errorMessage = 'Contact opted out while queued';
    jobRec.updatedAt = new Date().toISOString();
    recalculateRunCounters(run);
    return;
  }

  const cmp = db.campaigns.find((c) => c.id === payload.campaignId);
  const recipient = cmp?.recipients.find((r) => r.contactId === payload.contactId);

  if (db.whatsappAccount.mode === 'LIVE') {
    try {
      const accessToken = decryptCredential(
        db.credential.encryptedPayload,
        db.credential.iv,
        db.credential.authTag
      );

      const response = await fetch(
        `https://graph.facebook.com/v21.0/${db.whatsappAccount.phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: payload.phoneE164.replace('+', ''),
            type: 'template',
            template: {
              name: payload.templateName,
              language: { code: payload.templateLanguage },
              components:
                payload.variableValues.length > 0
                  ? [
                      {
                        type: 'body',
                        parameters: payload.variableValues.map((text) => ({ type: 'text', text })),
                      },
                    ]
                  : undefined,
            },
          }),
        }
      );

      const body = (await response.json()) as {
        messages?: Array<{ id: string }>;
        error?: { message?: string };
      };
      if (!response.ok || !body.messages?.[0]?.id) {
        throw new Error(body.error?.message || `Meta Graph API returned HTTP ${response.status}`);
      }

      jobRec.status = 'DELIVERED';
      jobRec.providerMessageId = body.messages[0].id;
      if (recipient) recipient.sendStatus = 'ACCEPTED';
    } catch (err) {
      jobRec.status = 'FAILED';
      jobRec.errorMessage = err instanceof Error ? err.message : 'Meta Graph API dispatch error';
      if (recipient) {
        recipient.sendStatus = 'FAILED';
        recipient.errorMessage = jobRec.errorMessage;
      }
    }
  } else {
    // Safe MOCK simulation
    if (payload.phoneE164.endsWith('0')) {
      jobRec.status = 'FAILED';
      jobRec.errorMessage = 'Simulated Meta 131026: Message undeliverable';
      if (recipient) {
        recipient.sendStatus = 'FAILED';
        recipient.errorMessage = jobRec.errorMessage;
      }
    } else {
      const nextStatus: MessageStatus = payload.contactId.endsWith('2') ? 'DELIVERED' : 'READ';
      jobRec.status = nextStatus === 'READ' ? 'READ' : 'DELIVERED';
      jobRec.providerMessageId = `wamid.mock_${Date.now().toString(36)}_${payload.contactId}`;
      if (recipient) {
        recipient.sendStatus = nextStatus;
      }
    }
  }

  if (attempt === 1 && (jobRec.status === 'DELIVERED' || jobRec.status === 'READ' || jobRec.status === 'FAILED')) {
    const currentCredits = db.creditBalance ?? 1065;
    db.creditBalance = Math.max(0, currentCredits - 1);
  }

  jobRec.updatedAt = new Date().toISOString();
  recalculateRunCounters(run);
}

async function runFallbackAsyncQueue(
  payloads: BulkMessageJobPayload[],
  concurrency: number
): Promise<void> {
  let cursor = 0;
  const workerCount = Math.max(1, Math.min(concurrency, payloads.length));

  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < payloads.length) {
      const idx = cursor++;
      const payload = payloads[idx];
      if (!payload) break;
      await processSingleMessageJob(payload, 1);
    }
  });

  await Promise.all(workers);
}

export async function enqueueBulkSendRun(params: {
  workspaceId?: string;
  campaignId: string;
  campaignName: string;
  templateId: string;
  templateName: string;
  templateLanguage: string;
  totalSelected: number;
  concurrency: number;
  throttleMs: number;
  eligiblePayloads: Array<{
    contactId: string;
    fullName: string | null;
    phoneE164: string;
    renderedBody: string;
    variableValues: string[];
  }>;
  skippedRecords: Array<{
    contactId: string;
    fullName: string | null;
    phoneE164: string | null;
    reasonMessage: string;
  }>;
  variableMappings?: VariableMapping[];
}): Promise<BulkSendRun> {
  const useBullMq = await initBullMqIfConfigured();
  const runId = uid('run');
  const now = new Date().toISOString();

  const jobs: BulkJobRecord[] = [
    ...params.eligiblePayloads.map((item) => ({
      jobId: `msg_${runId}_${item.contactId}`,
      contactId: item.contactId,
      fullName: item.fullName,
      phoneE164: item.phoneE164,
      status: 'QUEUED' as const,
      attempts: 0,
      errorMessage: null,
      providerMessageId: null,
      renderedBody: item.renderedBody,
      updatedAt: now,
    })),
    ...params.skippedRecords.map((item) => ({
      jobId: `skip_${runId}_${item.contactId}`,
      contactId: item.contactId,
      fullName: item.fullName,
      phoneE164: item.phoneE164,
      status: 'SKIPPED' as const,
      attempts: 0,
      errorMessage: item.reasonMessage,
      providerMessageId: null,
      renderedBody: null,
      updatedAt: now,
    })),
  ];

  const run: BulkSendRun = {
    workspaceId: params.workspaceId,
    id: runId,
    campaignId: params.campaignId,
    campaignName: params.campaignName,
    templateId: params.templateId,
    templateName: params.templateName,
    queueEngine: useBullMq ? 'BULLMQ_REDIS' : 'ASYNC_FALLBACK_NO_REDIS',
    status: params.eligiblePayloads.length > 0 ? 'QUEUED' : 'COMPLETED',
    concurrency: params.concurrency,
    throttleMs: params.throttleMs,
    totalSelected: params.totalSelected,
    queuedCount: params.eligiblePayloads.length,
    processedCount: 0,
    deliveredCount: 0,
    readCount: 0,
    failedCount: 0,
    skippedCount: params.skippedRecords.length,
    jobs,
    createdAt: now,
    updatedAt: now,
  };

  runsStore.unshift(run);
  if (runsStore.length > 50) runsStore.pop();

  const payloads: BulkMessageJobPayload[] = params.eligiblePayloads.map((item) => ({
    workspaceId: params.workspaceId,
    runId,
    campaignId: params.campaignId,
    contactId: item.contactId,
    fullName: item.fullName,
    phoneE164: item.phoneE164,
    templateId: params.templateId,
    templateName: params.templateName,
    templateLanguage: params.templateLanguage,
    renderedBody: item.renderedBody,
    variableValues: item.variableValues,
    throttleMs: params.throttleMs,
  }));

  if (payloads.length > 0) {
    if (useBullMq && bullQueue) {
      await bullQueue.addBulk(
        payloads.map((p) => ({
          name: 'bulk-message-send',
          data: p,
          opts: { jobId: `msg_${runId}_${p.contactId}` },
        }))
      );
    } else {
      // Trigger asynchronous processing on next tick without blocking HTTP 202 response
      setImmediate(() => {
        runFallbackAsyncQueue(payloads, params.concurrency).catch((err) => {
          console.error('Async fallback queue error:', err);
        });
      });
    }
  } else {
    updateCampaignMetricsFromRun(run);
  }

  return run;
}

export function getBulkQueueEngineStatus() {
  return {
    redisConfigured: Boolean(process.env.REDIS_URL),
    queueEngine: redisReady ? 'BULLMQ_REDIS' : 'ASYNC_FALLBACK_NO_REDIS',
    queueName: QUEUE_NAME,
    activeRuns: runsStore.filter((r) => r.status === 'QUEUED' || r.status === 'PROCESSING').length,
    totalRuns: runsStore.length,
  };
}

export function listBulkSendRuns(): BulkSendRun[] {
  return runsStore;
}

export function getBulkSendRun(runId: string): BulkSendRun | undefined {
  return runsStore.find((r) => r.id === runId);
}

export function cancelBulkSendRun(runId: string): BulkSendRun | undefined {
  const run = runsStore.find((r) => r.id === runId);
  if (!run) return undefined;
  run.status = 'CANCELLED';
  for (const job of run.jobs) {
    if (job.status === 'QUEUED') {
      job.status = 'SKIPPED';
      job.errorMessage = 'Cancelled by operator';
      job.updatedAt = new Date().toISOString();
    }
  }
  recalculateRunCounters(run);
  return run;
}
