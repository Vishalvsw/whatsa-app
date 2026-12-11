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

test('Health, bootstrap-status, and compiled api/index.mjs bundle handle demo login cleanly', async () => {
  const health = await requestJson('/api/v1/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.status, 'ok');
  assert.equal(health.body.runtime, 'vercel-serverless');

  const bootstrap = await requestJson('/api/v1/auth/bootstrap-status');
  assert.equal(bootstrap.status, 200);
  assert.equal(bootstrap.body.hasUsers, false);
  assert.equal(typeof bootstrap.body.showcaseWorkspaceName, 'string');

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
      const bBootstrap = await requestJson('/api/v1/auth/bootstrap-status', {}, bundleBaseUrl);
      assert.equal(bBootstrap.status, 200);
      assert.equal(bBootstrap.body.hasUsers, false);
    } finally {
      await new Promise<void>((resolve) => bundleServer.close(() => resolve()));
    }
  }
});

test('GET /api/v1/auth/me returns 401 JSON when unauthenticated', async () => {
  const res = await requestJson('/api/v1/auth/me');
  assert.equal(res.status, 401);
  assert.equal(res.body.error, 'Not authenticated');
});

test('POST /api/v1/auth/bootstrap-demo creates the first demo login and locks subsequent bootstraps', async () => {
  const demo = await requestJson('/api/v1/auth/bootstrap-demo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Demo Client Owner',
      email: 'demo.owner@vswclient.example.com',
      password: 'DemoPassword9',
      workspaceName: 'VSW Retail Hub',
    }),
  });
  assert.equal(demo.status, 201);
  assert.equal(demo.body.user.email, 'demo.owner@vswclient.example.com');
  assert.ok(demo.body.token);
  assert.ok(demo.body.activeWorkspaceId);

  const statusAfter = await requestJson('/api/v1/auth/bootstrap-status');
  assert.equal(statusAfter.status, 200);
  assert.equal(statusAfter.body.hasUsers, true);

  const locked = await requestJson('/api/v1/auth/bootstrap-demo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Second Attempt',
      email: 'second@vswclient.example.com',
      password: 'DemoPassword9',
      workspaceName: 'VSW Retail Hub',
    }),
  });
  assert.equal(locked.status, 403);
  assert.equal(locked.body.code, 'BOOTSTRAP_LOCKED');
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

test('POST /api/v1/auth/google trusts only verified token claims, creates org/workspace, and maintains session', async () => {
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
  assert.equal(googleAuth.body.user.emailVerified, true);
  assert.equal(googleAuth.body.user.platformRole, 'USER');
  assert.ok(googleAuth.body.token);
  assert.ok(googleAuth.body.csrfToken);
  assert.ok(googleAuth.body.activeWorkspaceId);
  assert.equal(googleAuth.body.workspaces.length, 1);

  const setCookieHeader = googleAuth.headers.get('set-cookie') || '';
  assert.ok(setCookieHeader.includes('vsw_sid='));

  const cookiePair = setCookieHeader.split(';')[0];
  const meByCookie = await requestJson('/api/v1/auth/me', {
    headers: { Cookie: cookiePair },
  });
  assert.equal(meByCookie.status, 200);
  assert.equal(meByCookie.body.user.email, verifiedEmail);
  assert.equal(meByCookie.body.activeWorkspaceId, googleAuth.body.activeWorkspaceId);

  const meByBearer = await requestJson('/api/v1/auth/me', {
    headers: { Authorization: `Bearer ${googleAuth.body.token}` },
  });
  assert.equal(meByBearer.status, 200);
  assert.equal(meByBearer.body.user.id, googleAuth.body.user.id);

  const secondGoogleAuth = await requestJson('/api/v1/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: 'valid-google-firebase-id-token-1234567890' }),
  });
  assert.equal(secondGoogleAuth.status, 200);
  assert.equal(secondGoogleAuth.body.user.id, googleAuth.body.user.id);
  assert.equal(secondGoogleAuth.body.activeWorkspaceId, googleAuth.body.activeWorkspaceId);
});

test('Email/password registration, login, session, and logout work end-to-end', async () => {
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
  assert.ok(reg.body.token);
  assert.ok(reg.body.activeWorkspaceId);

  const duplicateReg = await requestJson('/api/v1/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'VSW Test Owner',
      email,
      password,
      organizationName: 'VSW Test Org 2',
      businessType: 'RETAIL',
      timezone: 'Asia/Kolkata',
    }),
  });
  assert.equal(duplicateReg.status, 409);

  const wrongLogin = await requestJson('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'WrongPassword1' }),
  });
  assert.equal(wrongLogin.status, 401);

  const login = await requestJson('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.email, email);
  assert.ok(login.body.token);

  const me = await requestJson('/api/v1/auth/me', {
    headers: { Authorization: `Bearer ${login.body.token}` },
  });
  assert.equal(me.status, 200);
  assert.equal(me.body.user.email, email);

  const logout = await requestJson('/api/v1/auth/logout', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${login.body.token}`,
      'X-CSRF-Token': login.body.csrfToken,
    },
  });
  assert.equal(logout.status, 200);

  const meAfterLogout = await requestJson('/api/v1/auth/me', {
    headers: { Authorization: `Bearer ${login.body.token}` },
  });
  assert.equal(meAfterLogout.status, 401);
});

test('Unknown API routes return JSON 404 and CORS + HTTP methods work cleanly', async () => {
  const unknownGet = await requestJson('/api/v1/nonexistent-endpoint');
  assert.equal(unknownGet.status, 404);
  assert.equal(unknownGet.body.code, 'API_NOT_FOUND');

  const unknownRoot = await requestJson('/api/unknown-route', { method: 'POST' });
  assert.equal(unknownRoot.status, 404);
  assert.equal(unknownRoot.body.code, 'API_NOT_FOUND');

  const preflight = await requestJson('/api/v1/auth/google', {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://whatsa-app.vercel.app',
      'Access-Control-Request-Method': 'POST',
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://whatsa-app.vercel.app');
  assert.ok((preflight.headers.get('access-control-allow-methods') || '').includes('PATCH'));
  assert.ok((preflight.headers.get('access-control-allow-methods') || '').includes('DELETE'));
  assert.ok((preflight.headers.get('access-control-allow-methods') || '').includes('PUT'));
});

test('POST /api/v1/auth/dummy-login and dummy credentials sign in cleanly', async () => {
  const dummyOwner = await requestJson('/api/v1/auth/dummy-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ persona: 'owner' }),
  });
  assert.equal(dummyOwner.status, 200);
  assert.equal(dummyOwner.body.user.email, 'owner.demo@vswcampaign.ai');
  assert.ok(dummyOwner.body.token);
  assert.ok(dummyOwner.body.activeWorkspaceId);
  assert.equal(dummyOwner.body.workspaces[0].role, 'BUSINESS_OWNER');

  const me = await requestJson('/api/v1/auth/me', {
    headers: { Authorization: `Bearer ${dummyOwner.body.token}` },
  });
  assert.equal(me.status, 200);
  assert.equal(me.body.user.email, 'owner.demo@vswcampaign.ai');

  const dummyManagerViaLogin = await requestJson('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'manager.demo@vswcampaign.ai',
      password: 'DemoPass123',
    }),
  });
  assert.equal(dummyManagerViaLogin.status, 200);
  assert.equal(dummyManagerViaLogin.body.user.email, 'manager.demo@vswcampaign.ai');
  assert.equal(dummyManagerViaLogin.body.workspaces[0].role, 'CAMPAIGN_MANAGER');
});

test('Production disables dummy-login unless ENABLE_DUMMY_LOGIN and DUMMY_LOGIN_SECRET are authorized', async () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevVercelEnv = process.env.VERCEL_ENV;
  const prevEnableDummy = process.env.ENABLE_DUMMY_LOGIN;
  const prevDummySecret = process.env.DUMMY_LOGIN_SECRET;

  try {
    process.env.NODE_ENV = 'production';
    process.env.VERCEL_ENV = 'production';
    delete process.env.ENABLE_DUMMY_LOGIN;
    delete process.env.DUMMY_LOGIN_SECRET;

    const statusDisabled = await requestJson('/api/v1/auth/bootstrap-status');
    assert.equal(statusDisabled.status, 200);
    assert.equal(statusDisabled.body.dummyLoginEnabled, false);
    assert.equal(statusDisabled.body.dummyLoginRequiresSecret, true);

    const disabledRes = await requestJson('/api/v1/auth/dummy-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ persona: 'owner' }),
    });
    assert.equal(disabledRes.status, 403);
    assert.equal(disabledRes.body.code, 'DUMMY_LOGIN_DISABLED');

    // Agent persona was never provisioned yet; in production /login must not auto-create it
    const unprovisionedAgent = await requestJson('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'agent.demo@vswcampaign.ai',
        password: 'DemoPass123',
      }),
    });
    assert.equal(unprovisionedAgent.status, 401);

    // Explicitly enable with a strong secret -> must still reject unauthorized callers
    process.env.ENABLE_DUMMY_LOGIN = 'true';
    process.env.DUMMY_LOGIN_SECRET = 'prod-demo-secret-9988';

    const missingPasscode = await requestJson('/api/v1/auth/dummy-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ persona: 'agent' }),
    });
    assert.equal(missingPasscode.status, 403);
    assert.equal(missingPasscode.body.code, 'DUMMY_LOGIN_UNAUTHORIZED');

    const wrongPasscode = await requestJson('/api/v1/auth/dummy-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ persona: 'agent', passcode: 'wrong-secret' }),
    });
    assert.equal(wrongPasscode.status, 403);
    assert.equal(wrongPasscode.body.code, 'DUMMY_LOGIN_UNAUTHORIZED');

    const authorizedDummy = await requestJson('/api/v1/auth/dummy-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ persona: 'agent', passcode: 'prod-demo-secret-9988' }),
    });
    assert.equal(authorizedDummy.status, 200);
    assert.equal(authorizedDummy.body.user.email, 'agent.demo@vswcampaign.ai');
    assert.ok(authorizedDummy.body.token);
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;

    if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevVercelEnv;

    if (prevEnableDummy === undefined) delete process.env.ENABLE_DUMMY_LOGIN;
    else process.env.ENABLE_DUMMY_LOGIN = prevEnableDummy;

    if (prevDummySecret === undefined) delete process.env.DUMMY_LOGIN_SECRET;
    else process.env.DUMMY_LOGIN_SECRET = prevDummySecret;
  }
});

