import { Router } from 'express';
import { getDb } from '../../../../../server/store';
import {
  requireAuth,
  requireWorkspaceAccess,
  type AuthenticatedRequest,
} from '../../middleware/security';

export const analyticsRouter = Router();

analyticsRouter.get(
  '/',
  requireAuth,
  requireWorkspaceAccess('workspace:read'),
  (req: AuthenticatedRequest, res) => {
    const wsId = req.workspaceId!;
    const db = getDb(wsId);

    const activeContacts = db.contacts.filter((c) => !c.deletedAt);
    const totalContacts = activeContacts.length;
    const validContacts = activeContacts.filter((c) => c.formatStatus === 'VALID').length;
    const verifiedContacts = activeContacts.filter((c) => c.consentStatus === 'VERIFIED' && !c.isSuppressed).length;
    const suppressedContacts = activeContacts.filter((c) => c.isSuppressed).length;

    const totalAccepted = db.campaigns.reduce((sum, c) => sum + c.acceptedCount, 0);
    const totalDelivered = db.campaigns.reduce((sum, c) => sum + c.deliveredCount, 0);
    const totalRead = db.campaigns.reduce((sum, c) => sum + c.readCount, 0);
    const totalFailed = db.campaigns.reduce((sum, c) => sum + c.failedCount, 0);

    const deliveryRatePct = totalAccepted > 0 ? Math.round((totalDelivered / totalAccepted) * 100) : 0;
    const readRatePct = totalDelivered > 0 ? Math.round((totalRead / totalDelivered) * 100) : 0;
    const optOutRatePct = totalContacts > 0 ? Math.round((suppressedContacts / totalContacts) * 1000) / 10 : 0;

    // Category aggregation across contacts and campaigns
    const categories = new Set<string>();
    for (const c of activeContacts) categories.add(c.targetCategory || 'GENERAL');
    for (const cmp of db.campaigns) categories.add(cmp.targetCategory || 'GENERAL');

    const categoryBreakdown = Array.from(categories).map((category) => {
      const catContacts = activeContacts.filter((c) => (c.targetCategory || 'GENERAL') === category);
      const catCampaigns = db.campaigns.filter((cmp) => (cmp.targetCategory || 'GENERAL') === category);
      const sent = catCampaigns.reduce((s, c) => s + c.acceptedCount, 0);
      const delivered = catCampaigns.reduce((s, c) => s + c.deliveredCount, 0);
      const read = catCampaigns.reduce((s, c) => s + c.readCount, 0);
      return {
        category,
        contactsCount: catContacts.length,
        verifiedCount: catContacts.filter((c) => c.consentStatus === 'VERIFIED' && !c.isSuppressed).length,
        campaignsCount: catCampaigns.length,
        sent,
        delivered,
        read,
        readRatePct: delivered > 0 ? Math.round((read / delivered) * 100) : 0,
      };
    });

    // Inbox & AI Receptionist KPIs
    const conversations = db.conversations || [];
    const totalConversations = conversations.length;
    const needsHumanCount = conversations.filter((c) => c.status === 'NEEDS_HUMAN').length;
    const aiActiveCount = conversations.filter((c) => c.status === 'AI_ACTIVE').length;
    const humanActiveCount = conversations.filter((c) => c.status === 'HUMAN_ACTIVE').length;
    const resolvedCount = conversations.filter((c) => c.status === 'RESOLVED').length;
    const aiReplyMessages = conversations.reduce(
      (sum, c) => sum + c.messages.filter((m) => m.senderType === 'AI_RECEPTIONIST').length,
      0
    );
    const humanReplyMessages = conversations.reduce(
      (sum, c) => sum + c.messages.filter((m) => m.senderType === 'AGENT' && m.direction === 'OUTBOUND').length,
      0
    );
    const totalOutboundReplies = aiReplyMessages + humanReplyMessages;
    const aiResolutionRatePct =
      totalOutboundReplies > 0 ? Math.round((aiReplyMessages / totalOutboundReplies) * 100) : 0;

    // 14-day daily trend series
    const byDay = new Map<string, { sent: number; delivered: number; read: number }>();
    for (const c of db.campaigns) {
      if (c.acceptedCount <= 0) continue;
      const dayKey = (c.updatedAt || c.createdAt).slice(0, 10);
      const prev = byDay.get(dayKey) || { sent: 0, delivered: 0, read: 0 };
      prev.sent += c.acceptedCount;
      prev.delivered += c.deliveredCount;
      prev.read += c.readCount;
      byDay.set(dayKey, prev);
    }

    const nowMs = Date.now();
    const dailyTrend = [];
    for (let offset = 13; offset >= 0; offset--) {
      const d = new Date(nowMs - offset * 86400_000);
      const date = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      const agg = byDay.get(date) || { sent: 0, delivered: 0, read: 0 };
      dailyTrend.push({
        date,
        label,
        ...agg,
      });
    }

    res.json({
      workspaceId: wsId,
      businessName: db.businessName,
      funnel: {
        totalContacts,
        validContacts,
        verifiedContacts,
        suppressedContacts,
        totalAccepted,
        totalDelivered,
        totalRead,
        totalFailed,
        deliveryRatePct,
        readRatePct,
        optOutRatePct,
      },
      inbox: {
        totalConversations,
        needsHumanCount,
        aiActiveCount,
        humanActiveCount,
        resolvedCount,
        aiReplyMessages,
        humanReplyMessages,
        aiResolutionRatePct,
      },
      automations: {
        totalRules: db.automations.length,
        enabledRules: db.automations.filter((a) => a.enabled).length,
        totalExecutions: db.automations.reduce((s, a) => s + (a.executionCount || 0), 0),
      },
      credits: {
        balance: db.creditBalance ?? Math.max(0, 1068 - totalAccepted),
        totalSpent: totalAccepted,
      },
      categoryBreakdown,
      dailyTrend,
    });
  }
);
