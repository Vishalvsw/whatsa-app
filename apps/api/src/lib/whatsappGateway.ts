import type { Server as SocketIOServer } from 'socket.io';
import { runMvpSupportReply } from '../../../../server/ai';
import { decryptCredential } from '../../../../server/crypto';
import { normalizePhoneE164 } from '../../../../server/phone';
import { getDb, saveDb, uid, type VswMvpDatabase } from '../../../../server/store';
import type {
  InboxConversationRecord,
  InboxIndustryCategory,
  InboxMessageRecord,
} from '../../../../server/types';

export const OPT_OUT_KEYWORDS = ['stop', 'unsubscribe', 'cancel', 'opt out', 'opt-out'];

export function matchesOptOutKeyword(text: string): string | null {
  const lower = text.trim().toLowerCase();
  for (const kw of OPT_OUT_KEYWORDS) {
    if (lower === kw || lower.includes(kw)) return kw.toUpperCase();
  }
  return null;
}

export function formatTimeLabel(date = new Date()): string {
  return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

export function computeWindowHoursRemaining(windowExpiresAt: string): number {
  const diffMs = new Date(windowExpiresAt).getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 0;
  return Math.round((diffMs / 3600_000) * 10) / 10;
}

function toInboxCategory(cat?: string | null): InboxIndustryCategory {
  if (
    cat === 'SCHOOL' ||
    cat === 'HOME_CLEANING' ||
    cat === 'RESTAURANT' ||
    cat === 'REAL_ESTATE' ||
    cat === 'RETAIL'
  ) {
    return cat;
  }
  return 'RETAIL';
}

export function applyWorkspaceOptOut(
  workspaceId: string | undefined | null,
  phoneE164: string,
  reason: string,
  source: 'INBOUND_OPT_OUT' | 'MANUAL',
  keyword: string | null
) {
  const db = getDb(workspaceId);
  const now = new Date().toISOString();
  if (!db.suppressionList.some((s) => s.phoneE164 === phoneE164)) {
    db.suppressionList.unshift({
      id: uid('sup'),
      phoneE164,
      reason,
      source,
      keywordMatched: keyword,
      createdAt: now,
    });
  }
  for (const contact of db.contacts) {
    if (contact.phoneE164 === phoneE164 && !contact.deletedAt) {
      contact.isSuppressed = true;
      contact.consentStatus = 'WITHDRAWN';
      contact.updatedAt = now;
      for (const rec of db.consentRecords) {
        if (rec.contactId === contact.id && rec.status !== 'WITHDRAWN') {
          rec.status = 'WITHDRAWN';
          rec.withdrawnAt = now;
        }
      }
    }
  }
  const normalizedTarget = phoneE164.replace(/\s+/g, '');
  for (const conv of db.conversations) {
    if (conv.contact.phone.replace(/\s+/g, '') === normalizedTarget) {
      conv.contact.consentStatus = 'WITHDRAWN';
      conv.contact.consentSource =
        source === 'INBOUND_OPT_OUT' ? `Keyword ${keyword || 'STOP'} Opt-Out` : 'Manual Opt-Out';
      if (!conv.contact.tags.includes('Opted Out')) {
        conv.contact.tags.push('Opted Out');
      }
    }
  }
}

export async function sendWhatsAppMessageFromWorkspace(
  db: VswMvpDatabase,
  params: {
    toPhone: string;
    body: string;
    templateName?: string;
    templateLanguage?: string;
  }
): Promise<{ ok: boolean; providerMessageId: string; error?: string }> {
  const cleanPhone = params.toPhone.replace(/[^\d+]/g, '').replace(/^\+/, '');

  if (db.whatsappAccount.mode === 'LIVE') {
    try {
      const accessToken = decryptCredential(
        db.credential.encryptedPayload,
        db.credential.iv,
        db.credential.authTag
      );

      const payload = params.templateName
        ? {
            messaging_product: 'whatsapp',
            to: cleanPhone,
            type: 'template',
            template: {
              name: params.templateName,
              language: { code: params.templateLanguage || 'en' },
            },
          }
        : {
            messaging_product: 'whatsapp',
            to: cleanPhone,
            type: 'text',
            text: { body: params.body },
          };

      const response = await fetch(
        `https://graph.facebook.com/v21.0/${db.whatsappAccount.phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        }
      );

      const result = (await response.json()) as {
        messages?: Array<{ id: string }>;
        error?: { message?: string };
      };

      if (!response.ok || !result.messages?.[0]?.id) {
        return {
          ok: false,
          providerMessageId: `wamid.err_${Date.now().toString(36)}`,
          error: result.error?.message || `Meta Graph API returned HTTP ${response.status}`,
        };
      }

      return {
        ok: true,
        providerMessageId: result.messages[0].id,
      };
    } catch (err) {
      return {
        ok: false,
        providerMessageId: `wamid.err_${Date.now().toString(36)}`,
        error: err instanceof Error ? err.message : 'Meta Graph API dispatch failure',
      };
    }
  }

  return {
    ok: true,
    providerMessageId: `wamid.mock_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
  };
}

export async function processInboundWhatsAppMessage(params: {
  workspaceId?: string | null;
  conversationId?: string;
  phoneRaw: string;
  senderName?: string;
  text: string;
  providerMessageId?: string;
  io?: SocketIOServer;
}): Promise<{
  conversation: InboxConversationRecord;
  optOutTriggered: boolean;
  aiReplied: boolean;
  escalated: boolean;
}> {
  const wsId = params.workspaceId || 'ws_vsw_retail_hub';
  const db = getDb(wsId);
  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const timeLabel = formatTimeLabel(nowDate);
  const expiresIso = new Date(nowDate.getTime() + 24 * 3600 * 1000).toISOString();

  const norm = normalizePhoneE164(params.phoneRaw, undefined, 'IN');
  const e164 = norm.e164 || params.phoneRaw.trim();
  const compactPhone = e164.replace(/\s+/g, '');

  let conv =
    (params.conversationId
      ? db.conversations.find((c) => c.id === params.conversationId)
      : undefined) ||
    db.conversations.find((c) => c.contact.phone.replace(/\s+/g, '') === compactPhone);

  if (!conv) {
    const matchedContact = db.contacts.find(
      (c) => !c.deletedAt && c.phoneE164 && c.phoneE164.replace(/\s+/g, '') === compactPhone
    );

    conv = {
      id: uid('conv'),
      contactId: matchedContact?.id ?? null,
      contact: {
        id: matchedContact?.id || uid('c'),
        name: matchedContact?.fullName || params.senderName?.trim() || e164,
        phone: e164,
        city: matchedContact?.city || 'India',
        category: toInboxCategory(matchedContact?.targetCategory),
        consentStatus: matchedContact?.isSuppressed ? 'WITHDRAWN' : 'VERIFIED',
        consentSource: matchedContact?.source || 'Inbound WhatsApp Message',
        tags: ['Inbound Lead'],
        crmNote: '',
      },
      status: 'AI_ACTIVE',
      handlerMode: 'AI',
      assignedAgent: null,
      unreadCount: 0,
      lastMessageAt: timeLabel,
      updatedAt: nowIso,
      windowExpiresAt: expiresIso,
      whatsappPhoneDisplay: db.whatsappAccount.displayPhoneNumber,
      aiSummary: 'New inbound WhatsApp conversation.',
      messages: [],
    };
    db.conversations.unshift(conv);
  }

  conv.windowExpiresAt = expiresIso;
  conv.lastMessageAt = timeLabel;
  conv.updatedAt = nowIso;
  conv.unreadCount = (conv.unreadCount || 0) + 1;

  const inboundMsg: InboxMessageRecord = {
    id: uid('msg'),
    direction: 'INBOUND',
    senderType: 'CONTACT',
    senderName: conv.contact.name,
    body: params.text.trim(),
    timestamp: timeLabel,
    dateGroup: 'Today',
    providerMessageId: params.providerMessageId || null,
    createdAt: nowIso,
  };
  conv.messages.push(inboundMsg);

  const optKw = matchesOptOutKeyword(params.text);
  if (optKw) {
    applyWorkspaceOptOut(
      wsId,
      e164,
      `Customer replied '${params.text.trim()}' on WhatsApp`,
      'INBOUND_OPT_OUT',
      optKw
    );
    conv.status = 'RESOLVED';
    conv.handlerMode = 'HUMAN';
    conv.unreadCount = 0;
    conv.aiSummary = `Contact opted out (${optKw}); suppression applied automatically.`;
    conv.messages.push({
      id: uid('sys'),
      direction: 'SYSTEM',
      senderType: 'SYSTEM',
      senderName: 'System',
      body: `Opt-out keyword (${optKw}) detected. Contact suppressed and conversation resolved.`,
      timestamp: timeLabel,
      dateGroup: 'Today',
      createdAt: nowIso,
    });

    const optOutRule = db.automations.find((a) => a.enabled && a.actionType === 'OPT_OUT');
    if (optOutRule) {
      optOutRule.executionCount += 1;
      optOutRule.lastTriggeredAt = nowIso;
    }

    saveDb(wsId);
    params.io?.to(`workspace:${wsId}`).emit('inbox:conversation-updated', {
      conversationId: conv.id,
      status: conv.status,
    });
    return { conversation: conv, optOutTriggered: true, aiReplied: false, escalated: false };
  }

  let aiReplied = false;
  let escalated = false;

  if (conv.handlerMode === 'AI') {
    const history = conv.messages
      .filter((m) => m.direction === 'INBOUND' || m.direction === 'OUTBOUND')
      .slice(-7, -1)
      .map((m) => ({
        role: (m.direction === 'INBOUND' ? 'user' : 'assistant') as 'user' | 'assistant',
        text: m.body,
      }));

    const support = await runMvpSupportReply({
      customerMessage: params.text.trim(),
      knowledgeDocuments: db.knowledgeDocuments,
      history,
    });

    const upperText = params.text.toUpperCase();
    const escalateRule = db.automations.find(
      (a) =>
        a.enabled &&
        a.actionType === 'ESCALATE_HUMAN' &&
        a.keywords.some((kw) => upperText.includes(kw.toUpperCase()))
    );

    if (support.escalateToHuman || escalateRule) {
      escalated = true;
      conv.status = 'NEEDS_HUMAN';
      conv.handoffReason =
        escalateRule
          ? `Matched escalation rule "${escalateRule.name}"`
          : 'AI requested human review for accurate pricing or policy response.';
      conv.aiSummary = `Customer asked: "${params.text.trim().slice(0, 140)}" — flagged for human takeover.`;
      conv.messages.push({
        id: uid('sys'),
        direction: 'SYSTEM',
        senderType: 'SYSTEM',
        senderName: 'System',
        body: `AI Receptionist escalated thread to Needs Human (${conv.handoffReason}).`,
        timestamp: timeLabel,
        dateGroup: 'Today',
        createdAt: nowIso,
      });
      if (escalateRule) {
        escalateRule.executionCount += 1;
        escalateRule.lastTriggeredAt = nowIso;
      }
    } else {
      const dispatch = await sendWhatsAppMessageFromWorkspace(db, {
        toPhone: conv.contact.phone,
        body: support.reply,
      });
      aiReplied = dispatch.ok;
      conv.status = 'AI_ACTIVE';
      conv.aiSummary = `AI Receptionist replied using ${support.matchedDocuments[0] || 'Knowledge Base'}.`;
      conv.messages.push({
        id: uid('msg'),
        direction: 'OUTBOUND',
        senderType: 'AI_RECEPTIONIST',
        senderName: 'AI Receptionist',
        body: support.reply,
        timestamp: timeLabel,
        dateGroup: 'Today',
        deliveryStatus: dispatch.ok ? 'SENT' : 'FAILED',
        providerMessageId: dispatch.providerMessageId,
        kbSource: support.matchedDocuments[0],
        createdAt: nowIso,
      });

      const aiRule = db.automations.find((a) => a.enabled && a.actionType === 'AI_REPLY');
      if (aiRule) {
        aiRule.executionCount += 1;
        aiRule.lastTriggeredAt = nowIso;
      }
    }
  }

  saveDb(wsId);
  params.io?.to(`workspace:${wsId}`).emit('inbox:conversation-updated', {
    conversationId: conv.id,
    status: conv.status,
  });

  return { conversation: conv, optOutTriggered: false, aiReplied, escalated };
}
