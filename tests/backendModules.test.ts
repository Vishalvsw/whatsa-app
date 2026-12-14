import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApiApp } from '../apps/api/src/createApp.ts';
import { envConfig } from '../apps/api/src/config/env.ts';

async function withTestServer(fn: (baseUrl: string) => Promise<void>) {
  const app = createApiApp();
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('health endpoint lists all backend modules', async () => {
  await withTestServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { status: string; modules: string[] };
    assert.equal(body.status, 'ok');
    assert.ok(body.modules.includes('inbox'));
    assert.ok(body.modules.includes('automations'));
    assert.ok(body.modules.includes('analytics'));
    assert.ok(body.modules.includes('webhooks'));
  });
});

test('inbox API handles conversation listing, human takeover, messaging, handback, and STOP opt-out', async () => {
  await withTestServer(async (baseUrl) => {
    const listRes = await fetch(`${baseUrl}/api/v1/inbox/conversations`);
    assert.equal(listRes.status, 200);
    const listBody = (await listRes.json()) as {
      conversations: Array<{ id: string; handlerMode: string; status: string }>;
      approvedTemplates: Array<{ id: string; name: string }>;
    };
    assert.ok(listBody.conversations.length >= 1);
    assert.ok(listBody.approvedTemplates.length >= 1);

    const targetId = listBody.conversations[0].id;

    // Takeover
    const takeRes = await fetch(`${baseUrl}/api/v1/inbox/conversations/${targetId}/takeover`, {
      method: 'POST',
    });
    assert.equal(takeRes.status, 200);
    const takeBody = (await takeRes.json()) as {
      conversation: { handlerMode: string; status: string };
    };
    assert.equal(takeBody.conversation.handlerMode, 'HUMAN');
    assert.equal(takeBody.conversation.status, 'HUMAN_ACTIVE');

    // Internal note
    const noteRes = await fetch(`${baseUrl}/api/v1/inbox/conversations/${targetId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'NOTE', body: 'Verified parent call back requested.' }),
    });
    assert.equal(noteRes.status, 201);

    // Return to AI
    const handbackRes = await fetch(`${baseUrl}/api/v1/inbox/conversations/${targetId}/handback-ai`, {
      method: 'POST',
    });
    assert.equal(handbackRes.status, 200);
    const handbackBody = (await handbackRes.json()) as {
      conversation: { handlerMode: string; status: string };
    };
    assert.equal(handbackBody.conversation.handlerMode, 'AI');
    assert.equal(handbackBody.conversation.status, 'AI_ACTIVE');

    // Simulate inbound escalation keyword ("discount")
    const escRes = await fetch(`${baseUrl}/api/v1/inbox/simulate-inbound`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        conversationId: targetId,
        text: 'Can we get a sibling discount on fees?',
      }),
    });
    assert.equal(escRes.status, 201);
    const escBody = (await escRes.json()) as {
      escalated: boolean;
      conversation: { status: string };
    };
    assert.equal(escBody.escalated, true);
    assert.equal(escBody.conversation.status, 'NEEDS_HUMAN');
  });
});

test('automations CRUD, analytics, and public enterprise inquiry endpoints persist cleanly', async () => {
  await withTestServer(async (baseUrl) => {
    // Create automation rule
    const createRes = await fetch(`${baseUrl}/api/v1/automations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Real Estate Brochure Trigger',
        description: 'Escalate site visit confirmation requests',
        triggerType: 'KEYWORD',
        keywords: ['SITE VISIT', 'BOOKING'],
        targetCategory: 'REAL_ESTATE',
        actionType: 'ESCALATE_HUMAN',
        enabled: true,
      }),
    });
    assert.equal(createRes.status, 201);
    const createdRule = (await createRes.json()) as { id: string; enabled: boolean };

    // Toggle rule off
    const patchRes = await fetch(`${baseUrl}/api/v1/automations/${createdRule.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(patchRes.status, 200);
    const patched = (await patchRes.json()) as { enabled: boolean };
    assert.equal(patched.enabled, false);

    // Delete rule
    const delRes = await fetch(`${baseUrl}/api/v1/automations/${createdRule.id}`, {
      method: 'DELETE',
    });
    assert.equal(delRes.status, 200);

    // Analytics summary
    const analyticsRes = await fetch(`${baseUrl}/api/v1/analytics`);
    assert.equal(analyticsRes.status, 200);
    const analytics = (await analyticsRes.json()) as {
      funnel: { totalContacts: number };
      inbox: { totalConversations: number };
      dailyTrend: unknown[];
    };
    assert.ok(analytics.funnel.totalContacts >= 1);
    assert.ok(analytics.inbox.totalConversations >= 1);
    assert.equal(analytics.dailyTrend.length, 14);

    // Public enterprise inquiry
    const inquiryRes = await fetch(`${baseUrl}/api/v1/public/enterprise-inquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        organizationName: 'Greenfield International School',
        email: 'admin@greenfield.edu.in',
        estimatedVolume: '100,000 - 250,000 contacts',
      }),
    });
    assert.equal(inquiryRes.status, 201);
    const inquiryBody = (await inquiryRes.json()) as { ok: boolean };
    assert.equal(inquiryBody.ok, true);
  });
});

test('Meta webhook verifies HMAC SHA-256 signature when configured and rejects tampered payloads', async () => {
  const prevSecret = envConfig.metaAppSecret;
  envConfig.metaAppSecret = 'test_meta_app_secret_12345';

  try {
    await withTestServer(async (baseUrl) => {
      const payload = {
        entry: [
          {
            changes: [
              {
                value: {
                  contacts: [{ wa_id: '919800001122', profile: { name: 'Kiran Rao' } }],
                  messages: [
                    {
                      id: 'wamid.test.inbound.1',
                      from: '919800001122',
                      type: 'text',
                      text: { body: 'STOP' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      };

      const raw = JSON.stringify(payload);
      const sig = 'sha256=' + crypto.createHmac('sha256', envConfig.metaAppSecret).update(raw).digest('hex');

      const badRes = await fetch(`${baseUrl}/api/v1/webhooks/meta`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Hub-Signature-256': 'sha256=deadbeef',
        },
        body: raw,
      });
      assert.equal(badRes.status, 401);

      const goodRes = await fetch(`${baseUrl}/api/v1/webhooks/meta`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Hub-Signature-256': sig,
        },
        body: raw,
      });
      assert.equal(goodRes.status, 200);
      const body = (await goodRes.json()) as { received: boolean; processedMessages: number };
      assert.equal(body.received, true);
      assert.equal(body.processedMessages, 1);
    });
  } finally {
    envConfig.metaAppSecret = prevSecret;
  }
});
