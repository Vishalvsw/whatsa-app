import crypto from 'crypto';
import { Router } from 'express';
import type { UserRole } from '../../../../../packages/types/index.ts';
import {
  BootstrapDemoSchema,
  ForgotPasswordSchema,
  LoginSchema,
  RegisterSchema,
  ResetPasswordSchema,
  VerifyEmailSchema,
} from '../../../../../packages/validation/index.ts';
import { envConfig } from '../../config/env.ts';
import { FirebaseAdminRuntimeError, verifyFirebaseIdToken } from '../../lib/firebaseAdmin.ts';
import {
  clearSessionCookie,
  createRateLimiter,
  getClientIp,
  parseDeviceLabel,
  requireAuth,
  resolveOptionalSession,
  setSessionCookie,
  type AuthenticatedRequest,
} from '../../middleware/security.ts';
import {
  addNotification,
  ensureOpenWorkspaceContext,
  getTenantDb,
  hashPassword,
  hashToken,
  listUserWorkspaces,
  makeId,
  recordAuditLog,
  sanitizePublicUser,
  saveTenantDb,
  verifyPassword,
} from '../../store/tenantStore.ts';

export const authRouter = Router();
const authRateLimiter = createRateLimiter({ windowMs: 60_000, max: 30, keyPrefix: 'auth' });

function issueSessionForUser(req: AuthenticatedRequest, res: ResponseLike, userId: string, activeWorkspaceId: string | null) {
  const db = getTenantDb();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const csrfToken = crypto.randomBytes(16).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + envConfig.sessionTtlMs).toISOString();
  const ua = req.headers['user-agent'] || 'Unknown Client';

  const session = {
    id: makeId('ses'),
    tokenHash: hashToken(rawToken),
    csrfToken,
    userId,
    activeWorkspaceId,
    deviceLabel: parseDeviceLabel(ua),
    ipAddress: getClientIp(req),
    userAgent: String(ua).slice(0, 180),
    createdAt: now.toISOString(),
    lastSeenAt: now.toISOString(),
    expiresAt,
    revokedAt: null,
  };

  db.sessions.unshift(session);
  setSessionCookie(res as never, req, rawToken);
  return { session, rawToken, csrfToken };
}

type ResponseLike = import('express').Response;

function isProductionEnv(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';
}

function isDummyLoginEnabled(): boolean {
  if (!isProductionEnv()) return true;
  return (
    process.env.ENABLE_DUMMY_LOGIN === 'true' &&
    (process.env.DUMMY_LOGIN_SECRET || '').trim().length >= 12
  );
}

function isDummySecretRequired(): boolean {
  if (isProductionEnv()) return true;
  return Boolean((process.env.DUMMY_LOGIN_SECRET || '').trim());
}

function extractDummySecret(req: AuthenticatedRequest): string | undefined {
  const headerSecret = req.headers['x-dummy-auth-secret'];
  if (typeof headerSecret === 'string' && headerSecret.trim()) {
    return headerSecret.trim();
  }
  const body = req.body as { passcode?: unknown; accessSecret?: unknown } | undefined;
  if (typeof body?.passcode === 'string' && body.passcode.trim()) {
    return body.passcode.trim();
  }
  if (typeof body?.accessSecret === 'string' && body.accessSecret.trim()) {
    return body.accessSecret.trim();
  }
  return undefined;
}

function verifyDummyLoginSecret(providedSecret: string | undefined): boolean {
  const expected = (process.env.DUMMY_LOGIN_SECRET || '').trim();
  if (!expected) {
    return !isProductionEnv();
  }
  if (!providedSecret) return false;
  const expectedDigest = crypto.createHash('sha256').update(expected).digest();
  const providedDigest = crypto.createHash('sha256').update(providedSecret).digest();
  return crypto.timingSafeEqual(expectedDigest, providedDigest);
}

authRouter.get('/bootstrap-status', (_req, res) => {
  const db = getTenantDb();
  const showcaseWs = db.workspaces.find((w) => w.id === 'ws_vsw_retail_hub') || db.workspaces[0];
  res.json({
    hasUsers: db.users.length > 0,
    showcaseWorkspaceName: showcaseWs?.name || 'VSW Retail Hub',
    dummyLoginEnabled: isDummyLoginEnabled(),
    dummyLoginRequiresSecret: isDummySecretRequired(),
  });
});

authRouter.post('/bootstrap-demo', authRateLimiter, (req: AuthenticatedRequest, res) => {
  const db = getTenantDb();
  if (db.users.length > 0) {
    res.status(403).json({
      error: 'An account already exists. Sign in as workspace owner to create additional client logins.',
      code: 'BOOTSTRAP_LOCKED',
    });
    return;
  }

  const parsed = BootstrapDemoSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup payload' });
    return;
  }

  const { fullName, email, password, workspaceName } = parsed.data;
  const normalizedEmail = email.toLowerCase();
  const now = new Date().toISOString();
  const userId = makeId('usr');

  let org = db.organizations[0];
  if (!org) {
    org = {
      id: 'org_vsw_default',
      name: 'VSW Data Solutions Demo Org',
      slug: 'vsw-data-solutions',
      ownerUserId: userId,
      planTier: 'GROWTH',
      status: 'ACTIVE',
      createdAt: now,
    };
    db.organizations.unshift(org);
  } else {
    org.ownerUserId = userId;
  }

  let ws = db.workspaces.find((w) => w.id === 'ws_vsw_retail_hub') || db.workspaces[0];
  if (!ws) {
    ws = {
      id: 'ws_vsw_retail_hub',
      organizationId: org.id,
      name: workspaceName || 'VSW Retail Hub',
      businessType: 'RETAIL',
      timezone: 'Asia/Kolkata',
      countryCode: 'IN',
      website: 'https://vswdatasolutions.example.com',
      supportPhone: '+91 80 4123 9000',
      isDemo: true,
      createdAt: now,
      updatedAt: now,
    };
    db.workspaces.unshift(ws);
  } else if (workspaceName && workspaceName.trim().length >= 2) {
    ws.name = workspaceName.trim();
    ws.updatedAt = now;
  }

  const user = {
    id: userId,
    email: normalizedEmail,
    fullName,
    passwordHash: hashPassword(password),
    emailVerified: true,
    authProvider: 'PASSWORD' as const,
    firebaseUid: null,
    timezone: ws.timezone || 'Asia/Kolkata',
    platformRole: (normalizedEmail === 'v1suwagaraj@gmail.com' ? 'SUPER_ADMIN' : 'USER') as
      | 'SUPER_ADMIN'
      | 'USER',
    createdAt: now,
  };

  db.users.unshift(user);
  db.memberships.unshift({
    id: makeId('mem'),
    workspaceId: ws.id,
    organizationId: org.id,
    userId,
    role: 'BUSINESS_OWNER',
    status: 'ACTIVE',
    createdAt: now,
  });

  const { session, rawToken, csrfToken } = issueSessionForUser(req, res, userId, ws.id);

  recordAuditLog({
    workspaceId: ws.id,
    actorUserId: userId,
    actorEmail: normalizedEmail,
    action: 'DEMO_BOOTSTRAP_CLAIMED',
    resourceType: 'USER',
    resourceId: userId,
    metadata: { workspaceName: ws.name },
    ipAddress: getClientIp(req),
  });

  addNotification({
    workspaceId: ws.id,
    title: 'Client demo workspace ready',
    message: `Primary login created for ${normalizedEmail}. Create client logins anytime in Workspace & Team.`,
    category: 'WORKSPACE',
  });

  saveTenantDb();

  res.status(201).json({
    user: sanitizePublicUser(user),
    token: rawToken,
    csrfToken,
    sessionId: session.id,
    activeWorkspaceId: ws.id,
    workspaces: listUserWorkspaces(userId),
  });
});

authRouter.post('/register', authRateLimiter, (req: AuthenticatedRequest, res) => {
  const parsed = RegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration payload' });
    return;
  }

  const { fullName, email, password, organizationName, businessType, timezone } = parsed.data;
  const db = getTenantDb();
  const normalizedEmail = email.toLowerCase();

  if (db.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    res.status(409).json({ error: 'An account with this work email already exists.' });
    return;
  }

  const now = new Date().toISOString();
  const userId = makeId('usr');
  const orgId = makeId('org');
  const wsId = makeId('ws');

  const user = {
    id: userId,
    email: normalizedEmail,
    fullName,
    passwordHash: hashPassword(password),
    emailVerified: false,
    authProvider: 'PASSWORD' as const,
    firebaseUid: null,
    timezone,
    platformRole: 'USER' as const,
    createdAt: now,
  };

  const slug =
    organizationName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'vsw-org';

  db.users.unshift(user);
  db.organizations.unshift({
    id: orgId,
    name: organizationName,
    slug: `${slug}-${orgId.slice(-4)}`,
    ownerUserId: userId,
    planTier: 'STARTER',
    status: 'ACTIVE',
    createdAt: now,
  });
  db.workspaces.unshift({
    id: wsId,
    organizationId: orgId,
    name: organizationName,
    businessType,
    timezone,
    countryCode: 'IN',
    website: null,
    supportPhone: null,
    isDemo: false,
    createdAt: now,
    updatedAt: now,
  });
  db.memberships.unshift({
    id: makeId('mem'),
    workspaceId: wsId,
    organizationId: orgId,
    userId,
    role: 'BUSINESS_OWNER',
    status: 'ACTIVE',
    createdAt: now,
  });

  const rawVerifyToken = crypto.randomBytes(20).toString('hex');
  db.emailVerifyTokens.unshift({
    id: makeId('evf'),
    userId,
    email: normalizedEmail,
    tokenHash: hashToken(rawVerifyToken),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    usedAt: null,
  });

  const { session, rawToken, csrfToken } = issueSessionForUser(req, res, userId, wsId);

  recordAuditLog({
    workspaceId: wsId,
    actorUserId: userId,
    actorEmail: normalizedEmail,
    action: 'AUTH_REGISTER',
    resourceType: 'USER',
    resourceId: userId,
    metadata: { businessType, organizationName },
    ipAddress: getClientIp(req),
  });

  addNotification({
    workspaceId: wsId,
    title: 'Welcome to VSW Campaign AI',
    message: `Workspace "${organizationName}" created. Verify your email to unlock full team workflows.`,
    category: 'WORKSPACE',
  });

  saveTenantDb();

  res.status(201).json({
    user: sanitizePublicUser(user),
    token: rawToken,
    csrfToken,
    sessionId: session.id,
    activeWorkspaceId: wsId,
    workspaces: listUserWorkspaces(userId),
    emailVerification: {
      sent: envConfig.smtpConfigured,
      deliveryMode: envConfig.smtpConfigured ? 'SMTP' : 'SANDBOX_PREVIEW',
      previewToken: envConfig.smtpConfigured ? undefined : rawVerifyToken,
    },
  });
});

const DUMMY_PERSONAS: Record<
  'owner' | 'manager' | 'agent',
  { id: string; email: string; fullName: string; role: UserRole; password: string }
> = {
  owner: {
    id: 'usr_dummy_owner',
    email: 'owner.demo@vswcampaign.ai',
    fullName: 'Rahul Sharma',
    role: 'BUSINESS_OWNER',
    password: 'DemoPass123',
  },
  manager: {
    id: 'usr_dummy_manager',
    email: 'manager.demo@vswcampaign.ai',
    fullName: 'Priya Nair',
    role: 'CAMPAIGN_MANAGER',
    password: 'DemoPass123',
  },
  agent: {
    id: 'usr_dummy_agent',
    email: 'agent.demo@vswcampaign.ai',
    fullName: 'Kiran Patel',
    role: 'AGENT',
    password: 'DemoPass123',
  },
};

function ensureDummyUser(personaKey: 'owner' | 'manager' | 'agent') {
  const persona = DUMMY_PERSONAS[personaKey];
  const db = getTenantDb();
  const now = new Date().toISOString();

  let org = db.organizations.find((o) => o.id === 'org_vsw_default') || db.organizations[0];
  if (!org) {
    org = {
      id: 'org_vsw_default',
      name: 'VSW Data Solutions Demo Org',
      slug: 'vsw-data-solutions',
      ownerUserId: persona.id,
      planTier: 'GROWTH',
      status: 'ACTIVE',
      createdAt: now,
    };
    db.organizations.unshift(org);
  }

  let ws = db.workspaces.find((w) => w.id === 'ws_vsw_retail_hub') || db.workspaces[0];
  if (!ws) {
    ws = {
      id: 'ws_vsw_retail_hub',
      organizationId: org.id,
      name: 'VSW Retail Hub',
      businessType: 'RETAIL',
      timezone: 'Asia/Kolkata',
      countryCode: 'IN',
      website: 'https://vswdatasolutions.example.com',
      supportPhone: '+91 80 4123 9000',
      isDemo: true,
      createdAt: now,
      updatedAt: now,
    };
    db.workspaces.unshift(ws);
  }

  let user = db.users.find((u) => u.email.toLowerCase() === persona.email);
  if (!user) {
    user = {
      id: persona.id,
      email: persona.email,
      fullName: persona.fullName,
      passwordHash: hashPassword(persona.password),
      emailVerified: true,
      authProvider: 'PASSWORD',
      firebaseUid: null,
      timezone: ws.timezone || 'Asia/Kolkata',
      platformRole: 'USER',
      createdAt: now,
    };
    db.users.unshift(user);
  }

  const hasMembership = db.memberships.some(
    (m) => m.userId === user!.id && m.workspaceId === ws!.id && m.status === 'ACTIVE'
  );
  if (!hasMembership) {
    db.memberships.unshift({
      id: makeId('mem'),
      workspaceId: ws.id,
      organizationId: org.id,
      userId: user.id,
      role: persona.role,
      status: 'ACTIVE',
      createdAt: now,
    });
  }

  return { user, ws };
}

authRouter.post('/dummy-login', authRateLimiter, (req: AuthenticatedRequest, res) => {
  if (!isDummyLoginEnabled()) {
    res.status(403).json({
      error:
        'Dummy login is disabled in production. Sign in with a real workspace email and password.',
      code: 'DUMMY_LOGIN_DISABLED',
    });
    return;
  }

  const providedSecret = extractDummySecret(req);
  if (isDummySecretRequired() && !verifyDummyLoginSecret(providedSecret)) {
    res.status(403).json({
      error: 'A valid demo authorization passcode is required to use dummy login.',
      code: 'DUMMY_LOGIN_UNAUTHORIZED',
    });
    return;
  }

  const rawPersona = (req.body as { persona?: unknown })?.persona;
  const personaKey: 'owner' | 'manager' | 'agent' =
    rawPersona === 'manager' || rawPersona === 'agent' ? rawPersona : 'owner';

  const { user, ws } = ensureDummyUser(personaKey);
  const workspaces = listUserWorkspaces(user.id);
  const activeWorkspaceId = workspaces[0]?.id ?? ws.id;
  const { session, rawToken, csrfToken } = issueSessionForUser(req, res, user.id, activeWorkspaceId);

  recordAuditLog({
    workspaceId: activeWorkspaceId,
    actorUserId: user.id,
    actorEmail: user.email,
    action: 'AUTH_DUMMY_LOGIN',
    resourceType: 'SESSION',
    resourceId: session.id,
    metadata: { persona: personaKey, device: session.deviceLabel },
    ipAddress: getClientIp(req),
  });
  saveTenantDb();

  res.json({
    user: sanitizePublicUser(user),
    token: rawToken,
    csrfToken,
    sessionId: session.id,
    activeWorkspaceId,
    workspaces,
  });
});

authRouter.post('/login', authRateLimiter, (req: AuthenticatedRequest, res) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials' });
    return;
  }

  const db = getTenantDb();
  const normalizedEmail = parsed.data.email.toLowerCase();
  const allowDemoAutoProvision =
    !isProductionEnv() ||
    (isDummyLoginEnabled() && verifyDummyLoginSecret(extractDummySecret(req)));

  if (allowDemoAutoProvision) {
    const matchedPersonaEntry = (
      Object.entries(DUMMY_PERSONAS) as Array<
        ['owner' | 'manager' | 'agent', (typeof DUMMY_PERSONAS)['owner']]
      >
    ).find(([, p]) => p.email === normalizedEmail && p.password === parsed.data.password);

    if (matchedPersonaEntry) {
      ensureDummyUser(matchedPersonaEntry[0]);
    }
  }

  const user = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const workspaces = listUserWorkspaces(user.id);
  const activeWorkspaceId = workspaces[0]?.id ?? null;
  const { session, rawToken, csrfToken } = issueSessionForUser(req, res, user.id, activeWorkspaceId);

  recordAuditLog({
    workspaceId: activeWorkspaceId,
    actorUserId: user.id,
    actorEmail: user.email,
    action: 'AUTH_LOGIN',
    resourceType: 'SESSION',
    resourceId: session.id,
    metadata: { device: session.deviceLabel },
    ipAddress: getClientIp(req),
  });
  saveTenantDb();

  res.json({
    user: sanitizePublicUser(user),
    token: rawToken,
    csrfToken,
    sessionId: session.id,
    activeWorkspaceId,
    workspaces,
  });
});

authRouter.post('/google', authRateLimiter, async (req: AuthenticatedRequest, res) => {
  const authHeader = req.headers.authorization;
  const bearerToken =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : '';
  const bodyToken =
    typeof (req.body as { idToken?: unknown })?.idToken === 'string'
      ? (req.body as { idToken: string }).idToken.trim()
      : '';
  const idToken = bodyToken || bearerToken;

  if (!idToken || idToken.length < 20) {
    res.status(400).json({
      error: 'A valid Firebase ID token is required for Google authentication.',
      code: 'MISSING_FIREBASE_TOKEN',
    });
    return;
  }

  let verified;
  try {
    verified = await verifyFirebaseIdToken(idToken);
  } catch (err) {
    if (err instanceof FirebaseAdminRuntimeError) {
      console.error('[VSW Auth] Firebase Admin initialization error:', err.message);
      res.status(500).json({
        error: 'Google authentication verification service is temporarily unavailable.',
        code: 'FIREBASE_ADMIN_INIT_ERROR',
      });
      return;
    }
    res.status(401).json({
      error: 'Invalid or expired Firebase authentication token.',
      code: 'INVALID_FIREBASE_TOKEN',
    });
    return;
  }

  if (!verified.emailVerified) {
    res.status(403).json({
      error: 'Your Google email address must be verified before signing in.',
      code: 'EMAIL_NOT_VERIFIED',
    });
    return;
  }

  const firebaseUid = verified.uid;
  const normalizedEmail = verified.email.trim().toLowerCase();

  const db = getTenantDb();
  let user = db.users.find(
    (u) => u.firebaseUid === firebaseUid || u.email.toLowerCase() === normalizedEmail
  );

  const now = new Date().toISOString();
  if (!user) {
    const userId = makeId('usr');
    const orgId = makeId('org');
    const wsId = makeId('ws');
    const displayName = (verified.name || normalizedEmail.split('@')[0] || 'User').slice(0, 80);

    user = {
      id: userId,
      email: normalizedEmail,
      fullName: displayName,
      passwordHash: null,
      emailVerified: true,
      authProvider: 'GOOGLE',
      firebaseUid,
      timezone: 'Asia/Kolkata',
      platformRole: normalizedEmail === 'v1suwagaraj@gmail.com' ? 'SUPER_ADMIN' : 'USER',
      createdAt: now,
    };

    db.users.unshift(user);
    db.organizations.unshift({
      id: orgId,
      name: `${displayName}'s Workspace`,
      slug: `ws-${orgId.slice(-6)}`,
      ownerUserId: userId,
      planTier: 'STARTER',
      status: 'ACTIVE',
      createdAt: now,
    });
    db.workspaces.unshift({
      id: wsId,
      organizationId: orgId,
      name: `${displayName}'s Workspace`,
      businessType: 'GENERAL',
      timezone: 'Asia/Kolkata',
      countryCode: 'IN',
      website: null,
      supportPhone: null,
      isDemo: false,
      createdAt: now,
      updatedAt: now,
    });
    db.memberships.unshift({
      id: makeId('mem'),
      workspaceId: wsId,
      organizationId: orgId,
      userId,
      role: user.platformRole === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'BUSINESS_OWNER',
      status: 'ACTIVE',
      createdAt: now,
    });
  } else {
    user.firebaseUid = firebaseUid;
    user.emailVerified = true;
    if (verified.name && !user.fullName) {
      user.fullName = verified.name.slice(0, 80);
    }
  }

  const workspaces = listUserWorkspaces(user.id);
  const activeWorkspaceId = workspaces[0]?.id ?? null;
  const { session, rawToken, csrfToken } = issueSessionForUser(req, res, user.id, activeWorkspaceId);

  recordAuditLog({
    workspaceId: activeWorkspaceId,
    actorUserId: user.id,
    actorEmail: user.email,
    action: 'AUTH_GOOGLE_LOGIN',
    resourceType: 'SESSION',
    resourceId: session.id,
    ipAddress: getClientIp(req),
  });
  saveTenantDb();

  res.json({
    user: sanitizePublicUser(user),
    token: rawToken,
    csrfToken,
    sessionId: session.id,
    activeWorkspaceId,
    workspaces,
  });
});

authRouter.get('/me', (req: AuthenticatedRequest, res) => {
  const resolved = resolveOptionalSession(req);
  if (!resolved) {
    const requestedWsId =
      typeof req.headers['x-workspace-id'] === 'string' ? req.headers['x-workspace-id'] : null;
    const openCtx = ensureOpenWorkspaceContext(requestedWsId);
    res.json({
      user: sanitizePublicUser(openCtx.user),
      csrfToken: 'open-workspace',
      sessionId: 'ses_open_workspace',
      activeWorkspaceId: openCtx.activeWorkspaceId,
      workspaces: openCtx.workspaces,
    });
    return;
  }
  const workspaces = listUserWorkspaces(resolved.user.id);
  const activeWorkspaceId =
    resolved.session.activeWorkspaceId && workspaces.some((w) => w.id === resolved.session.activeWorkspaceId)
      ? resolved.session.activeWorkspaceId
      : workspaces[0]?.id ?? null;

  res.json({
    user: sanitizePublicUser(resolved.user),
    csrfToken: resolved.session.csrfToken,
    sessionId: resolved.session.id,
    activeWorkspaceId,
    workspaces,
  });
});

authRouter.post('/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.authSession && req.authUser) {
    req.authSession.revokedAt = new Date().toISOString();
    recordAuditLog({
      workspaceId: req.authSession.activeWorkspaceId,
      actorUserId: req.authUser.id,
      actorEmail: req.authUser.email,
      action: 'AUTH_LOGOUT',
      resourceType: 'SESSION',
      resourceId: req.authSession.id,
      ipAddress: getClientIp(req),
    });
    saveTenantDb();
  }
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

authRouter.post('/forgot-password', authRateLimiter, (req: AuthenticatedRequest, res) => {
  const parsed = ForgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Valid email is required' });
    return;
  }
  const db = getTenantDb();
  const email = parsed.data.email.toLowerCase();
  const user = db.users.find((u) => u.email.toLowerCase() === email);

  let previewToken: string | undefined;
  if (user) {
    const rawToken = crypto.randomBytes(20).toString('hex');
    db.passwordResetTokens.unshift({
      id: makeId('pwr'),
      userId: user.id,
      email,
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      usedAt: null,
    });
    saveTenantDb();
    if (!envConfig.smtpConfigured) {
      previewToken = rawToken;
    }
  }

  res.json({
    ok: true,
    deliveryMode: envConfig.smtpConfigured ? 'SMTP' : 'SANDBOX_PREVIEW',
    message: envConfig.smtpConfigured
      ? 'If an account exists for that email, a reset link has been sent.'
      : 'SMTP is not configured in this sandbox. Use the generated reset token below to test password reset.',
    previewToken,
  });
});

authRouter.post('/reset-password', authRateLimiter, (req: AuthenticatedRequest, res) => {
  const parsed = ResetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset request' });
    return;
  }
  const db = getTenantDb();
  const tokenHash = hashToken(parsed.data.token);
  const nowMs = Date.now();
  const record = db.passwordResetTokens.find(
    (t) => t.tokenHash === tokenHash && !t.usedAt && new Date(t.expiresAt).getTime() > nowMs
  );
  if (!record) {
    res.status(400).json({ error: 'Reset token is invalid or expired.' });
    return;
  }
  const user = db.users.find((u) => u.id === record.userId);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }
  const nowIso = new Date().toISOString();
  record.usedAt = nowIso;
  user.passwordHash = hashPassword(parsed.data.password);
  for (const ses of db.sessions) {
    if (ses.userId === user.id && !ses.revokedAt) {
      ses.revokedAt = nowIso;
    }
  }
  recordAuditLog({
    workspaceId: null,
    actorUserId: user.id,
    actorEmail: user.email,
    action: 'AUTH_PASSWORD_RESET',
    resourceType: 'USER',
    resourceId: user.id,
    ipAddress: getClientIp(req),
  });
  saveTenantDb();
  res.json({ ok: true, message: 'Password updated. Please sign in with your new password.' });
});

authRouter.post('/verify-email', authRateLimiter, (req: AuthenticatedRequest, res) => {
  const parsed = VerifyEmailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Verification token required' });
    return;
  }
  const db = getTenantDb();
  const tokenHash = hashToken(parsed.data.token);
  const nowMs = Date.now();
  const record = db.emailVerifyTokens.find(
    (t) => t.tokenHash === tokenHash && !t.usedAt && new Date(t.expiresAt).getTime() > nowMs
  );
  if (!record) {
    res.status(400).json({ error: 'Verification token is invalid or expired.' });
    return;
  }
  const user = db.users.find((u) => u.id === record.userId);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  record.usedAt = new Date().toISOString();
  user.emailVerified = true;
  saveTenantDb();
  res.json({ ok: true, user: sanitizePublicUser(user) });
});

authRouter.get('/sessions', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getTenantDb();
  const nowMs = Date.now();
  const sessions = db.sessions
    .filter(
      (s) =>
        s.userId === req.authUser!.id &&
        !s.revokedAt &&
        new Date(s.expiresAt).getTime() > nowMs
    )
    .map((s) => ({
      id: s.id,
      userId: s.userId,
      activeWorkspaceId: s.activeWorkspaceId,
      deviceLabel: s.deviceLabel,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      createdAt: s.createdAt,
      lastSeenAt: s.lastSeenAt,
      expiresAt: s.expiresAt,
      isCurrent: s.id === req.authSession!.id,
    }));
  res.json(sessions);
});

authRouter.delete('/sessions/:sessionId', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getTenantDb();
  const target = db.sessions.find(
    (s) => s.id === req.params.sessionId && s.userId === req.authUser!.id && !s.revokedAt
  );
  if (!target) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  target.revokedAt = new Date().toISOString();
  recordAuditLog({
    workspaceId: req.authSession!.activeWorkspaceId,
    actorUserId: req.authUser!.id,
    actorEmail: req.authUser!.email,
    action: 'SESSION_REVOKED',
    resourceType: 'SESSION',
    resourceId: target.id,
    ipAddress: getClientIp(req),
  });
  saveTenantDb();
  res.json({ ok: true });
});
