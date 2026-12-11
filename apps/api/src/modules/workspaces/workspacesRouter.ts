import { Router } from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import {
  CreateClientAccountSchema,
  CreateWorkspaceSchema,
  InviteMemberSchema,
  ResetMemberPasswordSchema,
  UpdateMemberRoleSchema,
  UpdateWorkspaceSchema,
} from '../../../../../packages/validation/index.ts';
import {
  getClientIp,
  requireAuth,
  requireWorkspaceAccess,
  type AuthenticatedRequest,
} from '../../middleware/security.ts';
import {
  addNotification,
  getTenantDb,
  hashPassword,
  listUserWorkspaces,
  makeId,
  recordAuditLog,
  sanitizePublicUser,
  saveTenantDb,
} from '../../store/tenantStore.ts';

export function createWorkspacesRouter(io?: SocketIOServer) {
  const router = Router();

  router.get('/', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json(listUserWorkspaces(req.authUser!.id));
  });

  router.post('/', requireAuth, (req: AuthenticatedRequest, res) => {
    const parsed = CreateWorkspaceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid workspace input' });
      return;
    }

    const db = getTenantDb();
    let org = db.organizations.find((o) => o.ownerUserId === req.authUser!.id);
    const now = new Date().toISOString();

    if (!org) {
      const orgId = makeId('org');
      org = {
        id: orgId,
        name: `${parsed.data.name} Org`,
        slug: `org-${orgId.slice(-6)}`,
        ownerUserId: req.authUser!.id,
        planTier: 'STARTER',
        status: 'ACTIVE',
        createdAt: now,
      };
      db.organizations.unshift(org);
    }

    const wsId = makeId('ws');
    const workspace = {
      id: wsId,
      organizationId: org.id,
      name: parsed.data.name,
      businessType: parsed.data.businessType,
      timezone: parsed.data.timezone,
      countryCode: parsed.data.countryCode,
      website: parsed.data.website || null,
      supportPhone: parsed.data.supportPhone || null,
      isDemo: false,
      createdAt: now,
      updatedAt: now,
    };

    db.workspaces.unshift(workspace);
    db.memberships.unshift({
      id: makeId('mem'),
      workspaceId: wsId,
      organizationId: org.id,
      userId: req.authUser!.id,
      role: 'BUSINESS_OWNER',
      status: 'ACTIVE',
      createdAt: now,
    });

    req.authSession!.activeWorkspaceId = wsId;
    recordAuditLog({
      workspaceId: wsId,
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'WORKSPACE_CREATED',
      resourceType: 'WORKSPACE',
      resourceId: wsId,
      metadata: { name: workspace.name, businessType: workspace.businessType },
      ipAddress: getClientIp(req),
    });

    const notification = addNotification({
      workspaceId: wsId,
      title: 'Workspace created',
      message: `${workspace.name} (${workspace.businessType}) is active.`,
      category: 'WORKSPACE',
    });

    saveTenantDb();
    io?.to(`workspace:${wsId}`).emit('workspace:notification', notification);

    res.status(201).json({
      ...workspace,
      role: 'BUSINESS_OWNER',
      planTier: org.planTier,
      organizationName: org.name,
    });
  });

  router.post('/:workspaceId/switch', requireAuth, requireWorkspaceAccess('workspace:read'), (req: AuthenticatedRequest, res) => {
    const db = getTenantDb();
    req.authSession!.activeWorkspaceId = req.workspaceId!;
    saveTenantDb();
    const workspaces = listUserWorkspaces(req.authUser!.id);
    const active = workspaces.find((w) => w.id === req.workspaceId);
    res.json({ ok: true, activeWorkspaceId: req.workspaceId, workspace: active });
  });

  router.patch('/:workspaceId', requireAuth, requireWorkspaceAccess('workspace:update'), (req: AuthenticatedRequest, res) => {
    const parsed = UpdateWorkspaceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid workspace update' });
      return;
    }

    const db = getTenantDb();
    const ws = db.workspaces.find((w) => w.id === req.workspaceId);
    if (!ws) {
      res.status(404).json({ error: 'Workspace not found' });
      return;
    }

    if (parsed.data.name) ws.name = parsed.data.name;
    if (parsed.data.businessType) ws.businessType = parsed.data.businessType;
    if (parsed.data.timezone) ws.timezone = parsed.data.timezone;
    if (parsed.data.countryCode) ws.countryCode = parsed.data.countryCode;
    if (parsed.data.website !== undefined) ws.website = parsed.data.website || null;
    if (parsed.data.supportPhone !== undefined) ws.supportPhone = parsed.data.supportPhone || null;
    ws.updatedAt = new Date().toISOString();

    recordAuditLog({
      workspaceId: ws.id,
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'WORKSPACE_UPDATED',
      resourceType: 'WORKSPACE',
      resourceId: ws.id,
      ipAddress: getClientIp(req),
    });
    saveTenantDb();
    res.json(ws);
  });

  router.get('/:workspaceId/members', requireAuth, requireWorkspaceAccess('workspace:read'), (req: AuthenticatedRequest, res) => {
    const db = getTenantDb();
    const members = db.memberships
      .filter((m) => m.workspaceId === req.workspaceId && m.status === 'ACTIVE')
      .map((m) => {
        const user = db.users.find((u) => u.id === m.userId);
        return {
          id: m.id,
          userId: m.userId,
          fullName: user?.fullName || 'Workspace Member',
          email: user?.email || '-',
          role: m.role,
          status: m.status,
          createdAt: m.createdAt,
        };
      });

    const invitations = db.invitations.filter(
      (i) => i.workspaceId === req.workspaceId && i.status === 'PENDING'
    );

    res.json({ members, invitations });
  });

  router.post('/:workspaceId/invitations', requireAuth, requireWorkspaceAccess('team:invite'), (req: AuthenticatedRequest, res) => {
    const parsed = InviteMemberSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid invitation input' });
      return;
    }

    const db = getTenantDb();
    const email = parsed.data.email.toLowerCase();
    const existingMember = db.memberships.find((m) => {
      if (m.workspaceId !== req.workspaceId || m.status !== 'ACTIVE') return false;
      const u = db.users.find((usr) => usr.id === m.userId);
      return u?.email.toLowerCase() === email;
    });
    if (existingMember) {
      res.status(409).json({ error: 'This user is already a member of the workspace.' });
      return;
    }

    const now = new Date();
    const invite = {
      id: makeId('inv'),
      workspaceId: req.workspaceId!,
      email,
      role: parsed.data.role,
      status: 'PENDING' as const,
      invitedByName: req.authUser!.fullName,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    };
    db.invitations.unshift(invite);

    recordAuditLog({
      workspaceId: req.workspaceId!,
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'TEAM_MEMBER_INVITED',
      resourceType: 'INVITATION',
      resourceId: invite.id,
      metadata: { email, role: parsed.data.role },
      ipAddress: getClientIp(req),
    });

    const notification = addNotification({
      workspaceId: req.workspaceId!,
      title: 'Team invitation created',
      message: `Invited ${email} as ${parsed.data.role}.`,
      category: 'WORKSPACE',
    });

    saveTenantDb();
    io?.to(`workspace:${req.workspaceId}`).emit('workspace:notification', notification);

    res.status(201).json(invite);
  });

  router.delete('/:workspaceId/invitations/:inviteId', requireAuth, requireWorkspaceAccess('team:manage'), (req: AuthenticatedRequest, res) => {
    const db = getTenantDb();
    const invite = db.invitations.find(
      (i) => i.id === req.params.inviteId && i.workspaceId === req.workspaceId && i.status === 'PENDING'
    );
    if (!invite) {
      res.status(404).json({ error: 'Invitation not found' });
      return;
    }
    invite.status = 'REVOKED';
    saveTenantDb();
    res.json({ ok: true });
  });

  router.patch('/:workspaceId/members/:memberId/role', requireAuth, requireWorkspaceAccess('team:manage'), (req: AuthenticatedRequest, res) => {
    const parsed = UpdateMemberRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid role' });
      return;
    }

    const db = getTenantDb();
    const membership = db.memberships.find(
      (m) => m.id === req.params.memberId && m.workspaceId === req.workspaceId && m.status === 'ACTIVE'
    );
    if (!membership) {
      res.status(404).json({ error: 'Member not found' });
      return;
    }
    if (membership.role === 'BUSINESS_OWNER') {
      res.status(400).json({ error: 'Cannot downgrade the primary Business Owner role.' });
      return;
    }
    membership.role = parsed.data.role;
    recordAuditLog({
      workspaceId: req.workspaceId!,
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'TEAM_ROLE_UPDATED',
      resourceType: 'MEMBERSHIP',
      resourceId: membership.id,
      metadata: { role: parsed.data.role },
      ipAddress: getClientIp(req),
    });
    saveTenantDb();
    res.json(membership);
  });

  router.post(
    '/:workspaceId/client-accounts',
    requireAuth,
    requireWorkspaceAccess('team:manage'),
    (req: AuthenticatedRequest, res) => {
      const parsed = CreateClientAccountSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid client login input' });
        return;
      }

      const db = getTenantDb();
      const ws = db.workspaces.find((w) => w.id === req.workspaceId);
      if (!ws) {
        res.status(404).json({ error: 'Workspace not found' });
        return;
      }

      const normalizedEmail = parsed.data.email.toLowerCase();
      if (db.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const now = new Date().toISOString();
      const userId = makeId('usr');
      const memberId = makeId('mem');

      const newUser = {
        id: userId,
        email: normalizedEmail,
        fullName: parsed.data.fullName,
        passwordHash: hashPassword(parsed.data.password),
        emailVerified: true,
        authProvider: 'PASSWORD' as const,
        firebaseUid: null,
        timezone: ws.timezone || 'Asia/Kolkata',
        platformRole: 'USER' as const,
        createdAt: now,
      };

      const membership = {
        id: memberId,
        workspaceId: ws.id,
        organizationId: ws.organizationId,
        userId,
        role: parsed.data.role,
        status: 'ACTIVE' as const,
        createdAt: now,
      };

      db.users.unshift(newUser);
      db.memberships.unshift(membership);

      recordAuditLog({
        workspaceId: ws.id,
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        action: 'CLIENT_LOGIN_CREATED',
        resourceType: 'USER',
        resourceId: userId,
        metadata: { clientEmail: normalizedEmail, role: parsed.data.role },
        ipAddress: getClientIp(req),
      });

      const notification = addNotification({
        workspaceId: ws.id,
        title: 'Client demo login created',
        message: `${parsed.data.fullName} (${normalizedEmail}) added as ${parsed.data.role}.`,
        category: 'WORKSPACE',
      });

      saveTenantDb();
      io?.to(`workspace:${ws.id}`).emit('workspace:notification', notification);

      res.status(201).json({
        user: sanitizePublicUser(newUser),
        membership,
        workspaceName: ws.name,
      });
    }
  );

  router.post(
    '/:workspaceId/members/:memberId/reset-password',
    requireAuth,
    requireWorkspaceAccess('team:manage'),
    (req: AuthenticatedRequest, res) => {
      const parsed = ResetMemberPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password' });
        return;
      }

      const db = getTenantDb();
      const membership = db.memberships.find(
        (m) => m.id === req.params.memberId && m.workspaceId === req.workspaceId && m.status === 'ACTIVE'
      );
      if (!membership) {
        res.status(404).json({ error: 'Workspace member not found' });
        return;
      }

      const targetUser = db.users.find((u) => u.id === membership.userId);
      if (!targetUser) {
        res.status(404).json({ error: 'User account not found' });
        return;
      }

      const isSelf = targetUser.id === req.authUser!.id;
      const actorIsTopOwner =
        req.workspaceRole === 'SUPER_ADMIN' || req.workspaceRole === 'BUSINESS_OWNER';
      if (
        !isSelf &&
        !actorIsTopOwner &&
        (membership.role === 'BUSINESS_OWNER' || targetUser.platformRole === 'SUPER_ADMIN')
      ) {
        res.status(403).json({ error: 'Only Business Owners can update owner credentials.' });
        return;
      }

      const nowIso = new Date().toISOString();
      targetUser.passwordHash = hashPassword(parsed.data.password);
      targetUser.authProvider = 'PASSWORD';
      for (const ses of db.sessions) {
        if (ses.userId === targetUser.id && !ses.revokedAt && ses.id !== req.authSession?.id) {
          ses.revokedAt = nowIso;
        }
      }

      recordAuditLog({
        workspaceId: req.workspaceId!,
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        action: 'MEMBER_PASSWORD_UPDATED',
        resourceType: 'USER',
        resourceId: targetUser.id,
        metadata: { targetEmail: targetUser.email },
        ipAddress: getClientIp(req),
      });

      saveTenantDb();
      res.json({ ok: true, email: targetUser.email });
    }
  );

  router.get('/:workspaceId/audit-logs', requireAuth, requireWorkspaceAccess('audit:read'), (req: AuthenticatedRequest, res) => {
    const db = getTenantDb();
    const limit = Math.min(Number(req.query.limit || 50), 100);
    const items = db.auditLogs.filter((l) => l.workspaceId === req.workspaceId).slice(0, limit);
    res.json(items);
  });

  router.get('/:workspaceId/notifications', requireAuth, requireWorkspaceAccess('workspace:read'), (req: AuthenticatedRequest, res) => {
    const db = getTenantDb();
    const items = db.notifications.filter((n) => n.workspaceId === req.workspaceId).slice(0, 30);
    res.json({
      items,
      unreadCount: items.filter((n) => !n.read).length,
    });
  });

  router.post('/:workspaceId/notifications/:id/read', requireAuth, requireWorkspaceAccess('workspace:read'), (req: AuthenticatedRequest, res) => {
    const db = getTenantDb();
    const item = db.notifications.find((n) => n.id === req.params.id && n.workspaceId === req.workspaceId);
    if (item) {
      item.read = true;
      saveTenantDb();
    }
    res.json({ ok: true });
  });

  return router;
}
