import { Router } from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import { z } from 'zod';
import {
  applyWorkspaceOptOut,
  computeWindowHoursRemaining,
  formatTimeLabel,
  processInboundWhatsAppMessage,
  sendWhatsAppMessageFromWorkspace,
} from '../../lib/whatsappGateway';
import {
  getClientIp,
  requireAuth,
  requireWorkspaceAccess,
  type AuthenticatedRequest,
} from '../../middleware/security';
import { getDb, saveDb, uid } from '../../../../../server/store';
import type { InboxConversationRecord } from '../../../../../server/types';
import { getTenantDb, recordAuditLog, saveTenantDb } from '../../store/tenantStore';

const SendMessageSchema = z.object({
  mode: z.enum(['WHATSAPP', 'NOTE']).default('WHATSAPP'),
  body: z.string().trim().min(1, 'Message text is required').max(4000),
  templateName: z.string().trim().max(120).optional(),
  attachment: z
    .object({
      name: z.string().trim().min(1).max(160),
      type: z.enum(['PDF', 'IMAGE']),
      sizeLabel: z.string().trim().min(1).max(40),
    })
    .optional(),
});

const AssignAgentSchema = z.object({
  agentName: z.string().trim().min(2).max(80),
});

const UpdateStatusSchema = z.object({
  status: z.enum(['NEEDS_HUMAN', 'AI_ACTIVE', 'HUMAN_ACTIVE', 'RESOLVED']),
});

const TagSchema = z.object({
  tag: z.string().trim().min(1, 'Tag is required').max(40),
});

const CrmNoteSchema = z.object({
  crmNote: z.string().max(2000),
});

const SimulateInboundSchema = z.object({
  conversationId: z.string().trim().optional(),
  phoneRaw: z.string().trim().optional(),
  senderName: z.string().trim().max(80).optional(),
  text: z.string().trim().min(1, 'Customer message is required').max(2000),
});

function serializeConversation(conv: InboxConversationRecord) {
  const updatedMs = new Date(conv.updatedAt).getTime();
  const sortMinutesAgo = Number.isFinite(updatedMs)
    ? Math.max(0, Math.round((Date.now() - updatedMs) / 60_000))
    : 0;

  return {
    ...conv,
    sortMinutesAgo,
    windowHoursRemaining: computeWindowHoursRemaining(conv.windowExpiresAt),
  };
}

export function createInboxRouter(io?: SocketIOServer) {
  const router = Router();

  router.get(
    '/conversations',
    requireAuth,
    requireWorkspaceAccess('workspace:read'),
    (req: AuthenticatedRequest, res) => {
      const wsId = req.workspaceId!;
      const db = getDb(wsId);
      const { status, category, search, assignedAgent } = req.query;

      let items = [...db.conversations].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );

      if (typeof status === 'string' && status !== 'ALL') {
        items = items.filter((c) => c.status === status);
      }
      if (typeof category === 'string' && category !== 'ALL') {
        items = items.filter((c) => c.contact.category === category);
      }
      if (typeof assignedAgent === 'string' && assignedAgent.trim()) {
        const target = assignedAgent.trim().toLowerCase();
        items = items.filter((c) => (c.assignedAgent || '').toLowerCase() === target);
      }
      if (typeof search === 'string' && search.trim()) {
        const q = search.trim().toLowerCase();
        items = items.filter((c) => {
          const lastMsg = c.messages[c.messages.length - 1]?.body.toLowerCase() || '';
          return (
            c.contact.name.toLowerCase().includes(q) ||
            c.contact.phone.replace(/\s+/g, '').includes(q.replace(/\s+/g, '')) ||
            c.contact.city.toLowerCase().includes(q) ||
            lastMsg.includes(q)
          );
        });
      }

      const tenantDb = getTenantDb();
      const workspaceMembers = tenantDb.memberships
        .filter((m) => m.workspaceId === wsId && m.status === 'ACTIVE')
        .map((m) => {
          const u = tenantDb.users.find((usr) => usr.id === m.userId);
          return u
            ? { id: u.id, name: u.fullName, role: m.role }
            : null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const approvedTemplates = db.templates
        .filter((t) => t.approvalStatus === 'APPROVED')
        .map((t) => ({
          id: t.id,
          name: t.name,
          category: t.category === 'UTILITY' ? ('UTILITY' as const) : ('MARKETING' as const),
          language: t.language,
          body: t.bodyText.replace(/\{\{1\}\}/g, '{{name}}').replace(/\{\{2\}\}/g, 'your inquiry'),
        }));

      res.json({
        conversations: items.map(serializeConversation),
        teamAgents: workspaceMembers,
        approvedTemplates,
        whatsappMode: db.whatsappAccount.mode,
        whatsappPhoneDisplay: db.whatsappAccount.displayPhoneNumber,
      });
    }
  );

  router.post(
    '/conversations/:id/read',
    requireAuth,
    requireWorkspaceAccess('workspace:read'),
    (req: AuthenticatedRequest, res) => {
      const wsId = req.workspaceId!;
      const db = getDb(wsId);
      const conv = db.conversations.find((c) => c.id === req.params.id);
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
      }
      if (conv.unreadCount > 0) {
        conv.unreadCount = 0;
        saveDb(wsId);
      }
      res.json({ conversation: serializeConversation(conv) });
    }
  );

  router.post(
    '/conversations/:id/takeover',
    requireAuth,
    requireWorkspaceAccess('workspace:read'),
    (req: AuthenticatedRequest, res) => {
      const wsId = req.workspaceId!;
      const db = getDb(wsId);
      const conv = db.conversations.find((c) => c.id === req.params.id);
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
      }

      const actorName = req.authUser?.fullName || 'Workspace Agent';
      const nowIso = new Date().toISOString();
      const timeLabel = formatTimeLabel();

      conv.handlerMode = 'HUMAN';
      conv.status = 'HUMAN_ACTIVE';
      conv.assignedAgent = actorName;
      conv.unreadCount = 0;
      conv.updatedAt = nowIso;
      conv.messages.push({
        id: uid('sys'),
        direction: 'SYSTEM',
        senderType: 'SYSTEM',
        senderName: 'System',
        body: `${actorName} took over conversation from AI Receptionist.`,
        timestamp: timeLabel,
        dateGroup: 'Today',
        createdAt: nowIso,
      });

      recordAuditLog({
        workspaceId: wsId,
        actorUserId: req.authUser?.id || null,
        actorEmail: req.authUser?.email || 'system',
        action: 'INBOX_HUMAN_TAKEOVER',
        resourceType: 'CONVERSATION',
        resourceId: conv.id,
        metadata: { assignedAgent: actorName },
        ipAddress: getClientIp(req),
      });

      saveDb(wsId);
      saveTenantDb();
      const serialized = serializeConversation(conv);
      io?.to(`workspace:${wsId}`).emit('inbox:conversation-updated', serialized);
      res.json({ conversation: serialized });
    }
  );

  router.post(
    '/conversations/:id/handback-ai',
    requireAuth,
    requireWorkspaceAccess('workspace:read'),
    (req: AuthenticatedRequest, res) => {
      const wsId = req.workspaceId!;
      const db = getDb(wsId);
      const conv = db.conversations.find((c) => c.id === req.params.id);
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
      }

      const actorName = req.authUser?.fullName || 'Workspace Agent';
      const nowIso = new Date().toISOString();
      const timeLabel = formatTimeLabel();

      conv.handlerMode = 'AI';
      conv.status = 'AI_ACTIVE';
      conv.assignedAgent = null;
      conv.handoffReason = undefined;
      conv.updatedAt = nowIso;
      conv.messages.push({
        id: uid('sys'),
        direction: 'SYSTEM',
        senderType: 'SYSTEM',
        senderName: 'System',
        body: `${actorName} returned conversation to AI Receptionist.`,
        timestamp: timeLabel,
        dateGroup: 'Today',
        createdAt: nowIso,
      });

      saveDb(wsId);
      const serialized = serializeConversation(conv);
      io?.to(`workspace:${wsId}`).emit('inbox:conversation-updated', serialized);
      res.json({ conversation: serialized });
    }
  );

  router.patch(
    '/conversations/:id/assign',
    requireAuth,
    requireWorkspaceAccess('workspace:read'),
    (req: AuthenticatedRequest, res) => {
      const parsed = AssignAgentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Agent name is required' });
        return;
      }

      const wsId = req.workspaceId!;
      const db = getDb(wsId);
      const conv = db.conversations.find((c) => c.id === req.params.id);
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
      }

      const nowIso = new Date().toISOString();
      const timeLabel = formatTimeLabel();

      conv.handlerMode = 'HUMAN';
      conv.status = 'HUMAN_ACTIVE';
      conv.assignedAgent = parsed.data.agentName;
      conv.updatedAt = nowIso;
      conv.messages.push({
        id: uid('sys'),
        direction: 'SYSTEM',
        senderType: 'SYSTEM',
        senderName: 'System',
        body: `Conversation assigned to ${parsed.data.agentName}.`,
        timestamp: timeLabel,
        dateGroup: 'Today',
        createdAt: nowIso,
      });

      saveDb(wsId);
      const serialized = serializeConversation(conv);
      io?.to(`workspace:${wsId}`).emit('inbox:conversation-updated', serialized);
      res.json({ conversation: serialized });
    }
  );

  router.patch(
    '/conversations/:id/status',
    requireAuth,
    requireWorkspaceAccess('workspace:read'),
    (req: AuthenticatedRequest, res) => {
      const parsed = UpdateStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid conversation status' });
        return;
      }

      const wsId = req.workspaceId!;
      const db = getDb(wsId);
      const conv = db.conversations.find((c) => c.id === req.params.id);
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
      }

      const actorName = req.authUser?.fullName || 'Workspace Agent';
      const nextStatus = parsed.data.status;
      const nowIso = new Date().toISOString();
      const timeLabel = formatTimeLabel();

      conv.status = nextStatus;
      if (nextStatus === 'AI_ACTIVE') {
        conv.handlerMode = 'AI';
        conv.assignedAgent = null;
      } else if (nextStatus === 'HUMAN_ACTIVE') {
        conv.handlerMode = 'HUMAN';
        if (!conv.assignedAgent) conv.assignedAgent = actorName;
      }
      conv.updatedAt = nowIso;
      conv.messages.push({
        id: uid('sys'),
        direction: 'SYSTEM',
        senderType: 'SYSTEM',
        senderName: 'System',
        body: `Status changed to ${nextStatus.replace('_', ' ')} by ${actorName}.`,
        timestamp: timeLabel,
        dateGroup: 'Today',
        createdAt: nowIso,
      });

      saveDb(wsId);
      const serialized = serializeConversation(conv);
      io?.to(`workspace:${wsId}`).emit('inbox:conversation-updated', serialized);
      res.json({ conversation: serialized });
    }
  );

  router.post(
    '/conversations/:id/messages',
    requireAuth,
    requireWorkspaceAccess('workspace:read'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = SendMessageSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message payload' });
        return;
      }

      const wsId = req.workspaceId!;
      const db = getDb(wsId);
      const conv = db.conversations.find((c) => c.id === req.params.id);
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
      }

      const { mode, body, templateName, attachment } = parsed.data;
      const isNote = mode === 'NOTE';

      if (!isNote) {
        if (conv.contact.consentStatus === 'WITHDRAWN') {
          res.status(400).json({
            error: 'Contact has withdrawn WhatsApp consent (STOP). Only internal notes are allowed.',
          });
          return;
        }
        const hoursLeft = computeWindowHoursRemaining(conv.windowExpiresAt);
        if (hoursLeft <= 0 && !templateName) {
          res.status(400).json({
            error: '24-hour customer care window has closed. Send an approved WhatsApp template to re-engage.',
          });
          return;
        }
      }

      const actorName = req.authUser?.fullName || 'Workspace Agent';
      const nowIso = new Date().toISOString();
      const timeLabel = formatTimeLabel();

      let providerMessageId: string | null = null;
      let deliveryStatus: 'SENT' | 'DELIVERED' | 'FAILED' | undefined;

      if (!isNote) {
        const dispatch = await sendWhatsAppMessageFromWorkspace(db, {
          toPhone: conv.contact.phone,
          body,
          templateName,
        });
        if (!dispatch.ok) {
          res.status(502).json({
            error: dispatch.error || 'WhatsApp Cloud API failed to deliver message',
          });
          return;
        }
        providerMessageId = dispatch.providerMessageId;
        deliveryStatus = 'SENT';
      }

      const autoTakeover = !isNote && conv.handlerMode === 'AI';
      if (autoTakeover) {
        conv.handlerMode = 'HUMAN';
        conv.assignedAgent = actorName;
        conv.messages.push({
          id: uid('sys'),
          direction: 'SYSTEM',
          senderType: 'SYSTEM',
          senderName: 'System',
          body: `${actorName} took over from AI Receptionist upon replying.`,
          timestamp: timeLabel,
          dateGroup: 'Today',
          createdAt: nowIso,
        });
      }

      if (!isNote) {
        conv.status = 'HUMAN_ACTIVE';
        if (!conv.assignedAgent) conv.assignedAgent = actorName;
        conv.lastMessageAt = timeLabel;
      }

      conv.unreadCount = 0;
      conv.updatedAt = nowIso;
      conv.messages.push({
        id: uid('msg'),
        direction: isNote ? 'NOTE' : 'OUTBOUND',
        senderType: 'AGENT',
        senderName: actorName,
        body,
        timestamp: timeLabel,
        dateGroup: 'Today',
        deliveryStatus,
        providerMessageId,
        attachment: !isNote ? attachment : undefined,
        templateName: !isNote ? templateName : undefined,
        createdAt: nowIso,
      });

      saveDb(wsId);
      const serialized = serializeConversation(conv);
      io?.to(`workspace:${wsId}`).emit('inbox:conversation-updated', serialized);
      res.status(201).json({ conversation: serialized });
    }
  );

  router.post(
    '/conversations/:id/tags',
    requireAuth,
    requireWorkspaceAccess('workspace:read'),
    (req: AuthenticatedRequest, res) => {
      const parsed = TagSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Tag is required' });
        return;
      }
      const wsId = req.workspaceId!;
      const db = getDb(wsId);
      const conv = db.conversations.find((c) => c.id === req.params.id);
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
      }
      if (!conv.contact.tags.some((t) => t.toLowerCase() === parsed.data.tag.toLowerCase())) {
        conv.contact.tags.push(parsed.data.tag);
        saveDb(wsId);
      }
      res.json({ conversation: serializeConversation(conv) });
    }
  );

  router.delete(
    '/conversations/:id/tags/:tag',
    requireAuth,
    requireWorkspaceAccess('workspace:read'),
    (req: AuthenticatedRequest, res) => {
      const wsId = req.workspaceId!;
      const db = getDb(wsId);
      const conv = db.conversations.find((c) => c.id === req.params.id);
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
      }
      const target = decodeURIComponent(req.params.tag).toLowerCase();
      conv.contact.tags = conv.contact.tags.filter((t) => t.toLowerCase() !== target);
      saveDb(wsId);
      res.json({ conversation: serializeConversation(conv) });
    }
  );

  router.patch(
    '/conversations/:id/notes',
    requireAuth,
    requireWorkspaceAccess('workspace:read'),
    (req: AuthenticatedRequest, res) => {
      const parsed = CrmNoteSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid CRM note payload' });
        return;
      }
      const wsId = req.workspaceId!;
      const db = getDb(wsId);
      const conv = db.conversations.find((c) => c.id === req.params.id);
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
      }
      conv.contact.crmNote = parsed.data.crmNote.trim();
      saveDb(wsId);
      res.json({ conversation: serializeConversation(conv) });
    }
  );

  router.patch(
    '/conversations/:id/consent',
    requireAuth,
    requireWorkspaceAccess('workspace:read'),
    (req: AuthenticatedRequest, res) => {
      const wsId = req.workspaceId!;
      const db = getDb(wsId);
      const conv = db.conversations.find((c) => c.id === req.params.id);
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
      }

      const nextStatus =
        conv.contact.consentStatus === 'VERIFIED' ? 'WITHDRAWN' : 'VERIFIED';

      if (nextStatus === 'WITHDRAWN') {
        applyWorkspaceOptOut(
          wsId,
          conv.contact.phone,
          'Manual opt-out toggled from Inbox',
          'MANUAL',
          null
        );
      } else {
        conv.contact.consentStatus = 'VERIFIED';
        conv.contact.consentSource = 'Workspace Opt-In Verified';
        conv.contact.tags = conv.contact.tags.filter((t) => t !== 'Opted Out');
        const compactPhone = conv.contact.phone.replace(/\s+/g, '');
        db.suppressionList = db.suppressionList.filter(
          (s) => s.phoneE164.replace(/\s+/g, '') !== compactPhone
        );
        for (const contact of db.contacts) {
          if (contact.phoneE164?.replace(/\s+/g, '') === compactPhone) {
            contact.isSuppressed = false;
            contact.consentStatus = 'VERIFIED';
          }
        }
      }

      saveDb(wsId);
      const serialized = serializeConversation(conv);
      io?.to(`workspace:${wsId}`).emit('inbox:conversation-updated', serialized);
      res.json({ conversation: serialized });
    }
  );

  router.post(
    '/simulate-inbound',
    requireAuth,
    requireWorkspaceAccess('workspace:read'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = SimulateInboundSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid inbound simulation' });
        return;
      }

      const wsId = req.workspaceId!;
      const db = getDb(wsId);
      const existing = parsed.data.conversationId
        ? db.conversations.find((c) => c.id === parsed.data.conversationId)
        : undefined;

      const phoneRaw = parsed.data.phoneRaw || existing?.contact.phone;
      if (!phoneRaw) {
        res.status(400).json({ error: 'Conversation ID or customer phone number is required' });
        return;
      }

      const result = await processInboundWhatsAppMessage({
        workspaceId: wsId,
        conversationId: existing?.id,
        phoneRaw,
        senderName: parsed.data.senderName || existing?.contact.name,
        text: parsed.data.text,
        io,
      });

      res.status(201).json({
        conversation: serializeConversation(result.conversation),
        optOutTriggered: result.optOutTriggered,
        aiReplied: result.aiReplied,
        escalated: result.escalated,
      });
    }
  );

  return router;
}
