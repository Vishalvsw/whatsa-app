import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Permission, UserRole } from '../../../../packages/types/index.ts';
import { hasPermission } from '../../../../packages/shared/index.ts';
import { envConfig } from '../config/env.ts';
import {
  ensureOpenWorkspaceContext,
  getTenantDb,
  hashToken,
  saveTenantDb,
  type StoredSession,
  type StoredUser,
} from '../store/tenantStore.ts';

export interface AuthenticatedRequest extends Request {
  requestId?: string;
  authUser?: StoredUser;
  authSession?: StoredSession;
  workspaceRole?: UserRole;
  workspaceId?: string;
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

export function parseDeviceLabel(ua: string | undefined): string {
  if (!ua) return 'Unknown Device';
  const browser = ua.includes('Edg')
    ? 'Edge'
    : ua.includes('Chrome')
      ? 'Chrome'
      : ua.includes('Firefox')
        ? 'Firefox'
        : ua.includes('Safari')
          ? 'Safari'
          : 'Web Client';
  const os = ua.includes('Android')
    ? 'Android'
    : ua.includes('iPhone') || ua.includes('iPad')
      ? 'iOS'
      : ua.includes('Mac OS')
        ? 'macOS'
        : ua.includes('Windows')
          ? 'Windows'
          : ua.includes('Linux')
            ? 'Linux'
            : 'Device';
  return `${browser} on ${os}`;
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

export function signSessionCookieValue(rawToken: string): string {
  const sig = crypto
    .createHmac('sha256', envConfig.sessionSecret)
    .update(rawToken)
    .digest('hex');
  return `${rawToken}.${sig}`;
}

export function verifySessionCookieValue(cookieValue: string): string | null {
  const parts = cookieValue.split('.');
  if (parts.length !== 2) return null;
  const [rawToken, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', envConfig.sessionSecret)
    .update(rawToken)
    .digest('hex');
  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return rawToken;
}

export function setSessionCookie(res: Response, req: Request, rawToken: string): void {
  const signed = signSessionCookieValue(rawToken);
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(envConfig.sessionCookieName, signed, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    maxAge: envConfig.sessionTtlMs,
    path: '/',
  });
}

export function clearSessionCookie(res: Response, req: Request): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.clearCookie(envConfig.sessionCookieName, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    path: '/',
  });
}

export function requestContextMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  req.requestId = crypto.randomBytes(6).toString('hex');
  res.setHeader('X-Request-Id', req.requestId);
  next();
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function createRateLimiter(opts: { windowMs: number; max: number; keyPrefix: string }) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${opts.keyPrefix}:${getClientIp(req)}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + opts.windowMs });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > opts.max) {
      res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
        code: 'RATE_LIMITED',
      });
      return;
    }
    next();
  };
}

export function resolveOptionalSession(req: AuthenticatedRequest): {
  user: StoredUser;
  session: StoredSession;
  usedCookie: boolean;
} | null {
  const db = getTenantDb();
  let rawToken: string | null = null;
  let usedCookie = false;

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice('Bearer '.length).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    const cookieVal = cookies[envConfig.sessionCookieName];
    if (cookieVal) {
      rawToken = verifySessionCookieValue(cookieVal);
      usedCookie = true;
    }
  }

  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const now = Date.now();
  const session = db.sessions.find(
    (s) => s.tokenHash === tokenHash && !s.revokedAt && new Date(s.expiresAt).getTime() > now
  );
  if (!session) return null;
  const user = db.users.find((u) => u.id === session.userId);
  if (!user) return null;

  const lastSeenMs = new Date(session.lastSeenAt).getTime();
  if (!Number.isFinite(lastSeenMs) || now - lastSeenMs > 60_000) {
    session.lastSeenAt = new Date(now).toISOString();
    saveTenantDb();
  }
  return { user, session, usedCookie };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const resolved = resolveOptionalSession(req);
  if (!resolved) {
    const requestedWsId =
      req.params.workspaceId ||
      (typeof req.headers['x-workspace-id'] === 'string' ? req.headers['x-workspace-id'] : null);
    const openCtx = ensureOpenWorkspaceContext(requestedWsId);
    const nowIso = new Date().toISOString();
    req.authUser = openCtx.user;
    req.authSession = {
      id: 'ses_open_workspace',
      tokenHash: 'open-workspace',
      csrfToken: 'open-workspace',
      userId: openCtx.user.id,
      activeWorkspaceId: openCtx.activeWorkspaceId,
      deviceLabel: parseDeviceLabel(req.headers['user-agent']),
      ipAddress: getClientIp(req),
      userAgent: String(req.headers['user-agent'] || 'Web Client').slice(0, 180),
      createdAt: nowIso,
      lastSeenAt: nowIso,
      expiresAt: new Date(Date.now() + envConfig.sessionTtlMs).toISOString(),
      revokedAt: null,
    };
    next();
    return;
  }

  // Enforce CSRF token on mutating cookie-authenticated requests
  const mutating = req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS';
  if (resolved.usedCookie && mutating) {
    const csrfHeader = req.headers['x-csrf-token'];
    if (!csrfHeader || csrfHeader !== resolved.session.csrfToken) {
      res.status(403).json({ error: 'Invalid or missing CSRF token', code: 'CSRF_INVALID' });
      return;
    }
  }

  req.authUser = resolved.user;
  req.authSession = resolved.session;
  next();
}

export function requireWorkspaceAccess(requiredPermission?: Permission) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser || !req.authSession) {
      res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
      return;
    }

    const db = getTenantDb();
    const requestedWorkspaceId =
      req.params.workspaceId ||
      (typeof req.headers['x-workspace-id'] === 'string' ? req.headers['x-workspace-id'] : null) ||
      req.authSession.activeWorkspaceId;

    if (!requestedWorkspaceId) {
      res.status(400).json({ error: 'No active workspace selected', code: 'WORKSPACE_REQUIRED' });
      return;
    }

    // Backend-enforced tenant membership resolution (never trust client workspace ID alone)
    const membership = db.memberships.find(
      (m) =>
        m.workspaceId === requestedWorkspaceId &&
        m.userId === req.authUser!.id &&
        m.status === 'ACTIVE'
    );

    const effectiveRole: UserRole | null =
      req.authUser.platformRole === 'SUPER_ADMIN'
        ? 'SUPER_ADMIN'
        : membership
          ? membership.role
          : null;

    if (!effectiveRole) {
      res.status(403).json({ error: 'Access denied to this workspace', code: 'TENANT_FORBIDDEN' });
      return;
    }

    if (requiredPermission && !hasPermission(effectiveRole, requiredPermission)) {
      res.status(403).json({
        error: `Insufficient role permissions for ${requiredPermission}`,
        code: 'RBAC_FORBIDDEN',
      });
      return;
    }

    req.workspaceId = requestedWorkspaceId;
    req.workspaceRole = effectiveRole;
    next();
  };
}

export function centralizedErrorHandler(
  err: unknown,
  req: AuthenticatedRequest,
  res: Response,
  _next: NextFunction
) {
  const status = typeof (err as { status?: number })?.status === 'number' ? (err as { status: number }).status : 500;
  const message =
    status < 500 && err instanceof Error
      ? err.message
      : 'An unexpected server error occurred.';
  console.error(
    JSON.stringify({
      level: 'error',
      requestId: req.requestId,
      path: req.path,
      method: req.method,
      status,
      error: err instanceof Error ? err.message : String(err),
    })
  );
  res.status(status).json({
    error: message,
    code: status === 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
    requestId: req.requestId,
  });
}
