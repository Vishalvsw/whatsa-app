import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';

process.env.VERCEL = '1';

let server: http.Server;
let baseUrl = '';
let setFirebaseTokenVerifierForTest: (typeof import('../apps/api/src/lib/firebaseAdmin.ts'))['setFirebaseTokenVerifierForTest'];

async function requestJson(
  routePath: string,
  init: RequestInit = {},
  targetBase = baseUrl
): Promise<{ status: number; headers: Headers; body: any; rawText: string }> {
  const res = await fetch(`${targetBase}${routePath}`, init);
  const rawText = await res.text();
  let body: any = null;
  try {
    body = rawText ? JSON.parse(rawText) : null;
  } catch {
    body = null;
  }
  return { status: res.status, headers: res.headers, body, rawText };
}

before(async () => {
  const tmpDataDir = path.join(os.tmpdir(), 'vsw-data');
  try {
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup error
  }

  const firebaseAdminMod = await import('../apps/api/src/lib/firebaseAdmin.ts');
  setFirebaseTokenVerifierForTest = firebaseAdminMod.setFirebaseTokenVerifierForTest;

  const { createApiApp } = await import('../apps/api/src/createApp.ts');
  const app = createApiApp();

  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  setFirebaseTokenVerifierForTest?.(null);
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Health, open-workspace /me, and compiled api/index.mjs bundle work directly without login', async () => {
  const health = await requestJson('/api/v1/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.status, 'ok');
  assert.equal(health.body.runtime, 'vercel-serverless');

  const me = await requestJson('/api/v1/auth/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.user.email, 'owner@vswretailhub.in');
  assert.equal(me.body.activeWorkspaceId, 'ws_vsw_retail_hub');
  assert.equal(me.body.workspaces[0].role, 'BUSINESS_OWNER');

  const apiBundlePath = path.resolve(process.cwd(), 'api/index.mjs');
  if (fs.existsSync(apiBundlePath)) {
    const bundleMod = await import(`../api/index.mjs`);
    assert.equal(typeof bundleMod.default, 'function');
    const bundleServer = http.createServer(bundleMod.default);
    const bundleBaseUrl = await new Promise<string>((resolve) => {
      bundleServer.listen(0, '127.0.0.1', () => {
        const addr = bundleServer.address();
        resolve(addr && typeof addr === 'object' ? `http://127.0.0.1:${addr.port}` : '');
      });
    });
    try {
      const bHealth = await requestJson('/api/v1/health', {}, bundleBaseUrl);
      assert.equal(bHealth.status, 200);
      const bMe = await requestJson('/api/v1/auth/me', {}, bundleBaseUrl);
      assert.equal(bMe.status, 200);
      assert.equal(bMe.body.activeWorkspaceId, 'ws_vsw_retail_hub');
    } finally {
      await new Promise<void>((resolve) => bundleServer.close(() => resolve()));
    }
  }
});

test('Workspace overview, credits, settings, notifications, and creation work without login', async () => {
  const overview = await requestJson('/api/v1/overview');
  assert.equal(overview.status, 200);
  assert.ok(overview.body.credits);

  const credits = await requestJson('/api/v1/billing/credits');
  assert.equal(credits.status, 200);
  assert.equal(credits.body.workspaceName, 'VSW Retail Hub');

  const topup = await requestJson('/api/v1/billing/credits/topup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: 500, note: 'Direct workspace test recharge' }),
  });
  assert.equal(topup.status, 201);
  assert.equal(topup.body.ok, true);

  const notifications = await requestJson('/api/v1/workspaces/ws_vsw_retail_hub/notifications');
  assert.equal(notifications.status, 200);
  assert.ok(Array.isArray(notifications.body.items));

  const createdWs = await requestJson('/api/v1/workspaces', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Direct Launch Workspace',
      businessType: 'RETAIL',
      timezone: 'Asia/Kolkata',
      countryCode: 'IN',
    }),
  });
  assert.equal(createdWs.status, 201);
  assert.equal(createdWs.body.name, 'Direct Launch Workspace');
  assert.equal(createdWs.body.role, 'BUSINESS_OWNER');

  const updatedWs = await requestJson(`/api/v1/workspaces/${createdWs.body.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Direct Launch Updated' }),
  });
  assert.equal(updatedWs.status, 200);
  assert.equal(updatedWs.body.name, 'Direct Launch Updated');

  const meWithHeader = await requestJson('/api/v1/auth/me', {
    headers: { 'X-Workspace-Id': createdWs.body.id },
  });
  assert.equal(meWithHeader.status, 200);
  assert.equal(meWithHeader.body.activeWorkspaceId, createdWs.body.id);
});

test('POST /api/v1/auth/google rejects missing, malformed, expired, and unverified Firebase tokens', async () => {
  const missing = await requestJson('/api/v1/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(missing.status, 400);
  assert.equal(missing.body.code, 'MISSING_FIREBASE_TOKEN');

  setFirebaseTokenVerifierForTest(async () => {
    throw new Error('Firebase ID token has expired.');
  });
  const expired = await requestJson('/api/v1/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: 'expired-firebase-token-value-123456' }),
  });
  assert.equal(expired.status, 401);
  assert.equal(expired.body.code, 'INVALID_FIREBASE_TOKEN');

  setFirebaseTokenVerifierForTest(async () => ({
    uid: 'fb_unverified_1',
    email: 'unverified@example.com',
    emailVerified: false,
    name: 'Unverified User',
  }));
  const unverified = await requestJson('/api/v1/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: 'valid-token-unverified-email-123456' }),
  });
  assert.equal(unverified.status, 403);
  assert.equal(unverified.body.code, 'EMAIL_NOT_VERIFIED');
});

test('POST /api/v1/auth/google verifies token claims and Email/password register/login still behave safely', async () => {
  const suffix = Date.now();
  const verifiedEmail = `google.owner.${suffix}@example.com`;
  const verifiedUid = `fb_verified_${suffix}`;

  setFirebaseTokenVerifierForTest(async (token) => {
    assert.equal(token, 'valid-google-firebase-id-token-1234567890');
    return {
      uid: verifiedUid,
      email: verifiedEmail,
      emailVerified: true,
      name: 'Verified Google Owner',
    };
  });

  const googleAuth = await requestJson('/api/v1/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idToken: 'valid-google-firebase-id-token-1234567890',
      firebaseUid: 'spoofed_uid',
      email: 'attacker@evil.example.com',
      platformRole: 'SUPER_ADMIN',
    }),
  });

  assert.equal(googleAuth.status, 200);
  assert.equal(googleAuth.body.user.email, verifiedEmail);
  assert.equal(googleAuth.body.user.platformRole, 'USER');
  assert.ok(googleAuth.body.token);

  const email = `owner.${Date.now()}@vswtest.example.com`;
  const password = 'StrongPassword9';

  const reg = await requestJson('/api/v1/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'VSW Test Owner',
      email,
      password,
      organizationName: 'VSW Test Org',
      businessType: 'RETAIL',
      timezone: 'Asia/Kolkata',
    }),
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.body.user.email, email);

  const login = await requestJson('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.email, email);
});

test('Unknown API routes return JSON 404 and CORS + HTTP methods work cleanly', async () => {
  const unknownGet = await requestJson('/api/v1/nonexistent-endpoint');
  assert.equal(unknownGet.status, 404);
  assert.equal(unknownGet.body.code, 'API_NOT_FOUND');

  const unknownRoot = await requestJson('/api/unknown-route', { method: 'POST' });
  assert.equal(unknownRoot.status, 404);
  assert.equal(unknownRoot.body.code, 'API_NOT_FOUND');

  const preflight = await requestJson('/api/v1/overview', {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://whatsa-app.vercel.app',
      'Access-Control-Request-Method': 'PATCH',
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://whatsa-app.vercel.app');
  assert.ok((preflight.headers.get('access-control-allow-methods') || '').includes('PATCH'));
  assert.ok((preflight.headers.get('access-control-allow-methods') || '').includes('DELETE'));
  assert.ok((preflight.headers.get('access-control-allow-methods') || '').includes('PUT'));
});

test('Target-category campaigns, simple campaign updates, and category contact filtering work cleanly', async () => {
  const schoolContacts = await requestJson('/api/v1/contacts?targetCategory=SCHOOL');
  assert.equal(schoolContacts.status, 200);
  assert.ok(schoolContacts.body.items.length >= 1);
  assert.ok(schoolContacts.body.items.every((c: any) => c.targetCategory === 'SCHOOL'));

  const created = await requestJson('/api/v1/campaigns', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Weekend Home Cleaning Drive',
      objective: 'Book sofa and kitchen deep cleaning',
      templateId: 'tpl_home_cleaning',
      targetCategory: 'HOME_CLEANING',
    }),
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.targetCategory, 'HOME_CLEANING');

  const updated = await requestJson(`/api/v1/campaigns/${created.body.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Restaurant Weekend Table Offer',
      objective: 'Drive dinner reservations',
      templateId: 'tpl_restaurant_special',
      targetCategory: 'RESTAURANT',
    }),
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.targetCategory, 'RESTAURANT');
  assert.equal(updated.body.name, 'Restaurant Weekend Table Offer');

  const validated = await requestJson(`/api/v1/campaigns/${created.body.id}/validate-compliance`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audienceScope: 'CATEGORY' }),
  });
  assert.equal(validated.status, 200);
  assert.equal(validated.body.status, 'READY_FOR_APPROVAL');
  assert.ok(validated.body.eligibleCount >= 1);
});

