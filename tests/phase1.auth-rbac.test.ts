import assert from 'node:assert/strict';
import test from 'node:test';
import { hasPermission } from '../packages/shared/index.ts';
import {
  BootstrapDemoSchema,
  CreateClientAccountSchema,
  LoginSchema,
  RegisterSchema,
  ResetMemberPasswordSchema,
} from '../packages/validation/index.ts';
import { hashPassword, verifyPassword } from '../apps/api/src/store/tenantStore.ts';
import {
  signSessionCookieValue,
  verifySessionCookieValue,
} from '../apps/api/src/middleware/security.ts';

test('scrypt password hashing verifies valid passwords and rejects wrong ones', () => {
  const hash = hashPassword('VswSecure123');
  assert.equal(verifyPassword('VswSecure123', hash), true);
  assert.equal(verifyPassword('WrongPass123', hash), false);
});

test('HMAC session cookie signature verifies intact tokens and rejects tampering', () => {
  const signed = signSessionCookieValue('raw_session_token_abc123');
  assert.equal(verifySessionCookieValue(signed), 'raw_session_token_abc123');
  assert.equal(verifySessionCookieValue(`${signed}tamper`), null);
});

test('Zod RegisterSchema enforces password policy and business type', () => {
  const bad = RegisterSchema.safeParse({
    fullName: 'Test User',
    email: 'test@school.edu',
    password: 'weak',
    organizationName: 'Iqbal Patel School',
    businessType: 'SCHOOL',
  });
  assert.equal(bad.success, false);

  const good = RegisterSchema.safeParse({
    fullName: 'Test User',
    email: 'test@school.edu',
    password: 'StrongPassword9',
    organizationName: 'Iqbal Patel School',
    businessType: 'SCHOOL',
    timezone: 'Asia/Kolkata',
  });
  assert.equal(good.success, true);

  const login = LoginSchema.safeParse({ email: 'test@school.edu', password: 'StrongPassword9' });
  assert.equal(login.success, true);
});

test('Client account creation and bootstrap schemas enforce password policy and prevent role escalation', () => {
  const escalated = CreateClientAccountSchema.safeParse({
    fullName: 'Client User',
    email: 'client@example.com',
    password: 'ClientDemo9',
    role: 'SUPER_ADMIN',
  });
  assert.equal(escalated.success, false);

  const weakReset = ResetMemberPasswordSchema.safeParse({ password: 'short' });
  assert.equal(weakReset.success, false);

  const validClient = CreateClientAccountSchema.safeParse({
    fullName: 'Priya Client',
    email: 'priya@client.com',
    password: 'ClientDemo9',
    role: 'CAMPAIGN_MANAGER',
  });
  assert.equal(validClient.success, true);

  const validBootstrap = BootstrapDemoSchema.safeParse({
    fullName: 'Demo Owner',
    email: 'owner@demo.com',
    password: 'DemoOwner9',
    workspaceName: 'VSW Retail Hub',
  });
  assert.equal(validBootstrap.success, true);
});

test('RBAC permissions strictly enforce role boundaries', () => {
  assert.equal(hasPermission('SUPER_ADMIN', 'platform:admin'), true);
  assert.equal(hasPermission('BUSINESS_OWNER', 'billing:manage'), true);
  assert.equal(hasPermission('BUSINESS_OWNER', 'platform:admin'), false);
  assert.equal(hasPermission('CAMPAIGN_MANAGER', 'campaigns:approve'), true);
  assert.equal(hasPermission('CAMPAIGN_MANAGER', 'team:manage'), false);
  assert.equal(hasPermission('AGENT', 'campaigns:write'), false);
  assert.equal(hasPermission('VIEWER', 'contacts:write'), false);
});
