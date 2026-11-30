import assert from 'node:assert/strict';
import test from 'node:test';
import type { Contact, WhatsAppTemplate } from '../server/types.ts';
import {
  validateBulkCampaignPayload,
  type VariableMapping,
} from '../apps/worker/src/bulkSenderValidator.ts';
import {
  cancelBulkSendRun,
  enqueueBulkSendRun,
  getBulkSendRun,
} from '../apps/worker/src/bulkCampaignQueue.ts';

function makeContact(overrides: Partial<Contact>): Contact {
  const now = new Date().toISOString();
  return {
    id: 'cnt_default',
    importId: null,
    fullName: 'Aarav Sharma',
    phoneRaw: '+91 98765 43211',
    countryCode: '91',
    phoneE164: '+919876543211',
    email: 'aarav@example.com',
    emailValid: true,
    city: 'Bengaluru',
    source: 'CSV_IMPORT',
    formatStatus: 'VALID',
    duplicateStatus: 'UNIQUE',
    whatsappEligibility: 'UNKNOWN',
    consentStatus: 'VERIFIED',
    isSuppressed: false,
    qualityIssues: [],
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeTemplate(overrides: Partial<WhatsAppTemplate> = {}): WhatsAppTemplate {
  const now = new Date().toISOString();
  return {
    id: 'tpl_test',
    name: 'festive_vip_offer',
    category: 'MARKETING',
    language: 'en',
    headerText: 'Exclusive VIP Offer',
    bodyText: 'Hi {{1}}, enjoy 20% off in {{2}} this weekend!',
    footerText: 'Reply STOP to opt out.',
    ctaText: 'Shop Now',
    ctaUrl: 'https://example.com',
    brandColor: '#047857',
    approvalStatus: 'APPROVED',
    metaTemplateId: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const defaultMappings: VariableMapping[] = [
  { placeholder: '1', sourceField: 'fullName', customValue: 'Valued Guest' },
  { placeholder: '2', sourceField: 'city', customValue: 'India' },
];

test('validateBulkCampaignPayload enforces template approval and classifies contact eligibility & exclusions', () => {
  const unapprovedTemplate = makeTemplate({ approvalStatus: 'PENDING' });
  const c1 = makeContact({ id: 'c1' });
  const unapprovedRes = validateBulkCampaignPayload({
    template: unapprovedTemplate,
    contacts: [c1],
    suppressedPhones: new Set(),
    variableMappings: defaultMappings,
  });

  assert.equal(unapprovedRes.templateValid, false);
  assert.equal(unapprovedRes.eligibleCount, 0);
  assert.equal(unapprovedRes.results[0].reasonCode, 'TEMPLATE_NOT_APPROVED');

  const approvedTemplate = makeTemplate({ approvalStatus: 'APPROVED' });
  const contacts: Contact[] = [
    makeContact({ id: 'c_eligible', fullName: 'Priya Nair', city: 'Kochi', phoneE164: '+919811111111' }),
    makeContact({ id: 'c_suppressed_flag', isSuppressed: true, phoneE164: '+919822222222' }),
    makeContact({ id: 'c_suppressed_list', isSuppressed: false, phoneE164: '+919611223344' }),
    makeContact({ id: 'c_invalid_fmt', formatStatus: 'INVALID', phoneE164: null }),
    makeContact({ id: 'c_no_consent', consentStatus: 'MISSING', phoneE164: '+919833333333' }),
    makeContact({ id: 'c_pending_consent', consentStatus: 'UNDER_REVIEW', phoneE164: '+919844444444' }),
  ];

  const summary = validateBulkCampaignPayload({
    template: approvedTemplate,
    contacts,
    suppressedPhones: new Set(['+919611223344']),
    variableMappings: defaultMappings,
  });

  assert.equal(summary.templateValid, true);
  assert.equal(summary.totalSelected, 6);
  assert.equal(summary.eligibleCount, 1);
  assert.equal(summary.excludedSuppressed, 2);
  assert.equal(summary.excludedInvalidFormat, 1);
  assert.equal(summary.excludedNoConsent, 2);
  assert.equal(
    summary.results[0].renderedBody,
    'Hi Priya Nair, enjoy 20% off in Kochi this weekend!'
  );
  assert.equal(summary.results[1].reasonCode, 'EXCLUDED_SUPPRESSED');
  assert.equal(summary.results[2].reasonCode, 'EXCLUDED_SUPPRESSED');
  assert.equal(summary.results[3].reasonCode, 'EXCLUDED_INVALID_FORMAT');
  assert.equal(summary.results[4].reasonCode, 'EXCLUDED_NO_CONSENT');
  assert.equal(summary.results[5].reasonCode, 'EXCLUDED_NO_CONSENT');
});

test('validateBulkCampaignPayload flags contacts missing required custom template variables', () => {
  const tpl = makeTemplate({ bodyText: 'Hello {{1}}, your code is {{2}}.' });
  const contact = makeContact({ id: 'c_var' });
  const res = validateBulkCampaignPayload({
    template: tpl,
    contacts: [contact],
    suppressedPhones: new Set(),
    variableMappings: [
      { placeholder: '1', sourceField: 'fullName', customValue: '' },
      { placeholder: '2', sourceField: 'custom', customValue: '' },
    ],
  });

  assert.equal(res.eligibleCount, 0);
  assert.equal(res.missingVariableCount, 1);
  assert.equal(res.results[0].reasonCode, 'MISSING_TEMPLATE_VARIABLE');
});

test('enqueueBulkSendRun processes jobs asynchronously and updates counters cleanly', async () => {
  const origRedis = process.env.REDIS_URL;
  delete process.env.REDIS_URL;

  try {
    const run = await enqueueBulkSendRun({
      campaignId: 'cmp_nonexistent_test_run',
      campaignName: 'Unit Test Async Bulk Run',
      templateId: 'tpl_test',
      templateName: 'festive_vip_offer',
      templateLanguage: 'en',
      totalSelected: 3,
      concurrency: 2,
      throttleMs: 15,
      eligiblePayloads: [
        {
          contactId: 'cnt_test_1',
          fullName: 'Devika',
          phoneE164: '+919876543211',
          renderedBody: 'Hi Devika, offer live!',
          variableValues: ['Devika'],
        },
        {
          contactId: 'cnt_test_2',
          fullName: 'Rohan',
          phoneE164: '+919876543212',
          renderedBody: 'Hi Rohan, offer live!',
          variableValues: ['Rohan'],
        },
      ],
      skippedRecords: [
        {
          contactId: 'cnt_skip_1',
          fullName: 'Opted Out',
          phoneE164: '+919611223344',
          reasonMessage: 'Contact is on suppression list',
        },
      ],
    });

    assert.equal(run.queueEngine, 'ASYNC_FALLBACK_NO_REDIS');
    assert.equal(run.queuedCount, 2);
    assert.equal(run.skippedCount, 1);
    assert.equal(run.status, 'QUEUED');

    // Wait briefly for the async worker loop to finish
    for (let i = 0; i < 40; i++) {
      const current = getBulkSendRun(run.id);
      if (current && (current.status === 'COMPLETED' || current.status === 'COMPLETED_WITH_ERRORS')) {
        break;
      }
      await new Promise((r) => setTimeout(r, 25));
    }

    const finished = getBulkSendRun(run.id)!;
    assert.equal(finished.status, 'COMPLETED');
    assert.equal(finished.processedCount, 2);
    assert.equal(finished.deliveredCount + finished.readCount, 2);
    assert.equal(finished.skippedCount, 1);

    // Verify cancellation transitions queued jobs cleanly
    const cancellable = await enqueueBulkSendRun({
      campaignId: 'cmp_nonexistent_cancel_run',
      campaignName: 'Cancel Test Run',
      templateId: 'tpl_test',
      templateName: 'festive_vip_offer',
      templateLanguage: 'en',
      totalSelected: 2,
      concurrency: 1,
      throttleMs: 250,
      eligiblePayloads: [
        {
          contactId: 'cnt_c1',
          fullName: 'A',
          phoneE164: '+919876543211',
          renderedBody: 'Hi A',
          variableValues: ['A'],
        },
        {
          contactId: 'cnt_c2',
          fullName: 'B',
          phoneE164: '+919876543213',
          renderedBody: 'Hi B',
          variableValues: ['B'],
        },
      ],
      skippedRecords: [],
    });

    const cancelled = cancelBulkSendRun(cancellable.id)!;
    assert.equal(cancelled.status, 'CANCELLED');
    assert.ok(cancelled.skippedCount >= 1);
  } finally {
    if (origRedis !== undefined) {
      process.env.REDIS_URL = origRedis;
    }
  }
});
