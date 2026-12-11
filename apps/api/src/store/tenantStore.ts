import crypto from 'crypto';
import {
  markStoreDirty,
  readProjectOrTmpFile,
  registerPersistentStore,
  writeLocalJsonSafe,
} from '../../../../server/persistence.ts';
import type {
  AppNotification,
  AuditLogEntry,
  AuthUser,
  Organization,
  TeamInvitation,
  UserRole,
  Workspace,
  WorkspaceMembership,
} from '../../../../packages/types/index.ts';

export interface StoredUser extends AuthUser {
  passwordHash: string | null;
}

export interface StoredSession {
  id: string;
  tokenHash: string;
  csrfToken: string;
  userId: string;
  activeWorkspaceId: string | null;
  deviceLabel: string;
  ipAddress: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

export interface StoredTokenRecord {
  id: string;
  userId: string;
  email: string;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
}

export interface TenantDatabase {
  users: StoredUser[];
  sessions: StoredSession[];
  passwordResetTokens: StoredTokenRecord[];
  emailVerifyTokens: StoredTokenRecord[];
  organizations: Organization[];
  workspaces: Workspace[];
  memberships: WorkspaceMembership[];
  invitations: TeamInvitation[];
  auditLogs: AuditLogEntry[];
  notifications: AppNotification[];
}

const PLATFORM_STORE_KEY = 'vsw:platform:db:v1';
const PLATFORM_FILE_NAME = 'vsw-platform.json';

export function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (derivedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

function createInitialTenantDb(): TenantDatabase {
  const now = new Date().toISOString();
  const orgId = 'org_vsw_default';
  const wsId = 'ws_vsw_retail_hub';
  return {
    users: [],
    sessions: [],
    passwordResetTokens: [],
    emailVerifyTokens: [],
    organizations: [
      {
        id: orgId,
        name: 'VSW Data Solutions Demo Org',
        slug: 'vsw-data-solutions',
        ownerUserId: 'system',
        planTier: 'GROWTH',
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      } as Organization & { updatedAt?: string },
    ],
    workspaces: [
      {
        id: wsId,
        organizationId: orgId,
        name: 'VSW Retail Hub',
        businessType: 'RETAIL',
        timezone: 'Asia/Kolkata',
        countryCode: 'IN',
        website: 'https://vswdatasolutions.example.com',
        supportPhone: '+91 80 4123 9000',
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      },
    ],
    memberships: [],
    invitations: [],
    auditLogs: [],
    notifications: [
      {
        id: makeId('ntf'),
        workspaceId: wsId,
        title: 'Multi-tenant foundation ready',
        message: 'Role-based workspace access, audit logging, and PWA mode are active.',
        category: 'WORKSPACE',
        read: false,
        createdAt: now,
      },
    ],
  };
}

let cachedTenantDb: TenantDatabase | null = null;

registerPersistentStore({
  key: PLATFORM_STORE_KEY,
  localFileName: PLATFORM_FILE_NAME,
  readSeedOrLocal: () => {
    const raw = readProjectOrTmpFile(PLATFORM_FILE_NAME);
    if (raw) return raw;
    return JSON.stringify(createInitialTenantDb(), null, 2);
  },
  applyRawJson: (raw: string) => {
    try {
      cachedTenantDb = JSON.parse(raw) as TenantDatabase;
    } catch {
      cachedTenantDb = createInitialTenantDb();
    }
  },
  getRawJson: () => JSON.stringify(cachedTenantDb ?? createInitialTenantDb(), null, 2),
});

export function getTenantDb(): TenantDatabase {
  if (cachedTenantDb) return cachedTenantDb;
  const existing = readProjectOrTmpFile(PLATFORM_FILE_NAME);
  if (existing) {
    try {
      cachedTenantDb = JSON.parse(existing) as TenantDatabase;
      return cachedTenantDb;
    } catch {
      // Fallback to initial store if corrupted
    }
  }
  cachedTenantDb = createInitialTenantDb();
  saveTenantDb();
  return cachedTenantDb;
}

export function saveTenantDb(): void {
  if (!cachedTenantDb) return;
  markStoreDirty(PLATFORM_STORE_KEY);
  writeLocalJsonSafe(PLATFORM_FILE_NAME, JSON.stringify(cachedTenantDb, null, 2));
}

export function recordAuditLog(params: {
  workspaceId: string | null;
  actorUserId: string | null;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
  ipAddress?: string;
}): void {
  const db = getTenantDb();
  db.auditLogs.unshift({
    id: makeId('aud'),
    workspaceId: params.workspaceId,
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId ?? null,
    metadata: params.metadata ?? {},
    ipAddress: params.ipAddress || '0.0.0.0',
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 2000) {
    db.auditLogs = db.auditLogs.slice(0, 2000);
  }
}

export function addNotification(params: {
  workspaceId: string;
  title: string;
  message: string;
  category: AppNotification['category'];
}): AppNotification {
  const db = getTenantDb();
  const item: AppNotification = {
    id: makeId('ntf'),
    workspaceId: params.workspaceId,
    title: params.title,
    message: params.message,
    category: params.category,
    read: false,
    createdAt: new Date().toISOString(),
  };
  db.notifications.unshift(item);
  if (db.notifications.length > 200) {
    db.notifications = db.notifications.slice(0, 200);
  }
  return item;
}

export function sanitizePublicUser(user: StoredUser): AuthUser {
  const { passwordHash: _ignored, ...rest } = user;
  return rest;
}

export function listUserWorkspaces(userId: string) {
  const db = getTenantDb();
  const activeMemberships = db.memberships.filter((m) => m.userId === userId && m.status === 'ACTIVE');
  return activeMemberships
    .map((m) => {
      const ws = db.workspaces.find((w) => w.id === m.workspaceId);
      const org = db.organizations.find((o) => o.id === m.organizationId);
      if (!ws || !org) return null;
      return {
        ...ws,
        role: m.role as UserRole,
        planTier: org.planTier,
        organizationName: org.name,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
}

export function ensureOpenWorkspaceContext(preferredWorkspaceId?: string | null) {
  const db = getTenantDb();
  const now = new Date().toISOString();
  let changed = false;

  let org = db.organizations.find((o) => o.id === 'org_vsw_default') || db.organizations[0];
  if (!org) {
    org = {
      id: 'org_vsw_default',
      name: 'VSW Data Solutions Demo Org',
      slug: 'vsw-data-solutions',
      ownerUserId: 'usr_vsw_owner',
      planTier: 'GROWTH',
      status: 'ACTIVE',
      createdAt: now,
    };
    db.organizations.unshift(org);
    changed = true;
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
      isDemo: false,
      createdAt: now,
      updatedAt: now,
    };
    db.workspaces.unshift(ws);
    changed = true;
  }

  let user =
    db.users.find((u) => u.id === 'usr_vsw_owner') ||
    db.users.find((u) => u.email.toLowerCase() === 'owner@vswretailhub.in');

  if (!user) {
    user = {
      id: 'usr_vsw_owner',
      email: 'owner@vswretailhub.in',
      fullName: 'Rahul Sharma',
      passwordHash: null,
      emailVerified: true,
      authProvider: 'PASSWORD',
      firebaseUid: null,
      timezone: ws.timezone || 'Asia/Kolkata',
      platformRole: 'USER',
      createdAt: now,
    };
    db.users.unshift(user);
    changed = true;
  }

  const hasDefaultMembership = db.memberships.some(
    (m) => m.userId === user!.id && m.workspaceId === ws!.id && m.status === 'ACTIVE'
  );
  if (!hasDefaultMembership) {
    db.memberships.unshift({
      id: makeId('mem'),
      workspaceId: ws.id,
      organizationId: ws.organizationId || org.id,
      userId: user.id,
      role: 'BUSINESS_OWNER',
      status: 'ACTIVE',
      createdAt: now,
    });
    changed = true;
  }

  if (preferredWorkspaceId && preferredWorkspaceId !== ws.id) {
    const requestedWs = db.workspaces.find((w) => w.id === preferredWorkspaceId);
    if (requestedWs) {
      const hasRequestedMembership = db.memberships.some(
        (m) => m.userId === user!.id && m.workspaceId === requestedWs.id && m.status === 'ACTIVE'
      );
      if (!hasRequestedMembership) {
        db.memberships.unshift({
          id: makeId('mem'),
          workspaceId: requestedWs.id,
          organizationId: requestedWs.organizationId || org.id,
          userId: user.id,
          role: 'BUSINESS_OWNER',
          status: 'ACTIVE',
          createdAt: now,
        });
        changed = true;
      }
    }
  }

  if (changed) {
    saveTenantDb();
  }

  const workspaces = listUserWorkspaces(user.id);
  const activeWorkspaceId =
    preferredWorkspaceId && workspaces.some((w) => w.id === preferredWorkspaceId)
      ? preferredWorkspaceId
      : ws.id;

  return {
    user,
    workspaces,
    activeWorkspaceId,
  };
}

