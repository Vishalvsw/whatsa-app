import type { Server as SocketIOServer } from 'socket.io';
import { runMvpSupportReply } from '../../../../server/ai';
import { decryptCredential } from '../../../../server/crypto';
import { normalizePhoneE164 } from '../../../../server/phone';
import { getDb, saveDb, uid, type VswMvpDatabase } from '../../../../server/store';
import type {
  AppointmentRecord,
  Contact,
  InboxConversationRecord,
  InboxIndustryCategory,
  InboxMessageRecord,
} from '../../../../server/types';
import {
  buildInteractiveCatalogList,
  detectLanguage,
  ensureDefaultAvailability,
  ensureDefaultLeadFlow,
  getOpenSlotsForDate,
  getOrInitChatbot,
  getWeekdayIndexMon0,
  hhmmToMinutes,
  isWithinOperatingHours,
  minutesToHhmm,
  scoreLeadFromAnswers,
} from '../modules/salesAutomation/salesAutomationHelpers';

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

export function autoUpsertInboundContact(
  db: VswMvpDatabase,
  params: { phoneRaw: string; fullName?: string; nowIso: string }
): { contact: Contact; phoneE164: string } {
  const norm = normalizePhoneE164(params.phoneRaw, undefined, 'IN');
  const e164 = norm.e164 || params.phoneRaw.trim();
  const compact = e164.replace(/\s+/g, '');

  let contact = db.contacts.find(
    (c) => !c.deletedAt && c.phoneE164 && c.phoneE164.replace(/\s+/g, '') === compact
  );
  const suppressed = db.suppressionList.some(
    (s) => s.phoneE164.replace(/\s+/g, '') === compact
  );

  if (contact) {
    if (params.fullName?.trim() && !contact.fullName) {
      contact.fullName = params.fullName.trim();
    }
    const existingTags = contact.tags || [];
    if (!existingTags.includes('whatsapp-inbound')) {
      contact.tags = [...existingTags, 'whatsapp-inbound'];
    }
    contact.lastInboundAt = params.nowIso;
    contact.updatedAt = params.nowIso;
    return { contact, phoneE164: e164 };
  }

  contact = {
    id: uid('cnt'),
    importId: null,
    fullName: params.fullName?.trim() || null,
    phoneRaw: params.phoneRaw.trim(),
    countryCode: e164.startsWith('+91') ? '+91' : null,
    phoneE164: norm.e164,
    email: null,
    emailValid: null,
    city: null,
    targetCategory: 'GENERAL',
    source: 'WHATSAPP_INBOUND',
    formatStatus: norm.valid ? 'VALID' : 'INVALID',
    duplicateStatus: 'UNIQUE',
    whatsappEligibility: 'ELIGIBLE_OBSERVED',
    consentStatus: suppressed ? 'WITHDRAWN' : 'VERIFIED',
    isSuppressed: suppressed,
    tags: ['whatsapp-inbound'],
    assignedOwnerId: null,
    leadStatus: 'NEW',
    lastInboundAt: params.nowIso,
    qualityIssues: [],
    deletedAt: null,
    createdAt: params.nowIso,
    updatedAt: params.nowIso,
  };
  db.contacts.unshift(contact);
  return { contact, phoneE164: e164 };
}

export interface WhatsAppSendParams {
  toPhone: string;
  body: string;
  templateName?: string;
  templateLanguage?: string;
  interactiveButtons?: Array<{ id: string; title: string }>;
  interactiveList?: Record<string, unknown>;
  documentUrl?: string;
  documentFilename?: string;
  imageUrl?: string;
}

export async function sendWhatsAppMessageFromWorkspace(
  db: VswMvpDatabase,
  params: WhatsAppSendParams
): Promise<{
  ok: boolean;
  providerMessageId: string;
  interactivePayload?: Record<string, unknown>;
  error?: string;
}> {
  const cleanPhone = params.toPhone.replace(/[^\d+]/g, '').replace(/^\+/, '');

  let payload: Record<string, unknown>;
  let storedInteractive: Record<string, unknown> | undefined;

  if (params.templateName) {
    payload = {
      messaging_product: 'whatsapp',
      to: cleanPhone,
      type: 'template',
      template: {
        name: params.templateName,
        language: { code: params.templateLanguage || 'en' },
      },
    };
  } else if (params.interactiveList) {
    payload = {
      messaging_product: 'whatsapp',
      to: cleanPhone,
      ...params.interactiveList,
    };
    storedInteractive = params.interactiveList;
  } else if (params.interactiveButtons && params.interactiveButtons.length > 0) {
    const interactiveObj = {
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: params.body.slice(0, 1024) },
        action: {
          buttons: params.interactiveButtons.slice(0, 3).map((btn) => ({
            type: 'reply',
            reply: { id: btn.id.slice(0, 256), title: btn.title.slice(0, 20) },
          })),
        },
      },
    };
    payload = { messaging_product: 'whatsapp', to: cleanPhone, ...interactiveObj };
    storedInteractive = interactiveObj;
  } else if (params.documentUrl) {
    payload = {
      messaging_product: 'whatsapp',
      to: cleanPhone,
      type: 'document',
      document: {
        link: params.documentUrl,
        caption: params.body.slice(0, 1024),
        filename: params.documentFilename || 'brochure.pdf',
      },
    };
  } else if (params.imageUrl) {
    payload = {
      messaging_product: 'whatsapp',
      to: cleanPhone,
      type: 'image',
      image: { link: params.imageUrl, caption: params.body.slice(0, 1024) },
    };
  } else {
    payload = {
      messaging_product: 'whatsapp',
      to: cleanPhone,
      type: 'text',
      text: { body: params.body },
    };
  }

  if (db.whatsappAccount.mode === 'LIVE') {
    let lastError = 'Meta Graph API dispatch failure';
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const accessToken = decryptCredential(
          db.credential.encryptedPayload,
          db.credential.iv,
          db.credential.authTag
        );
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

        if (response.ok && result.messages?.[0]?.id) {
          return {
            ok: true,
            providerMessageId: result.messages[0].id,
            interactivePayload: storedInteractive,
          };
        }

        lastError = result.error?.message || `Meta Graph API returned HTTP ${response.status}`;
        if ((response.status === 429 || response.status >= 500) && attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 250 * attempt));
          continue;
        }
        return {
          ok: false,
          providerMessageId: `wamid.err_${Date.now().toString(36)}`,
          interactivePayload: storedInteractive,
          error: lastError,
        };
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Meta Graph API dispatch failure';
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 250 * attempt));
          continue;
        }
      }
    }
    return {
      ok: false,
      providerMessageId: `wamid.err_${Date.now().toString(36)}`,
      interactivePayload: storedInteractive,
      error: lastError,
    };
  }

  return {
    ok: true,
    providerMessageId: `wamid.mock_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    interactivePayload: storedInteractive,
  };
}

function parseDateFromText(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  const now = new Date();
  if (trimmed.includes('today') || trimmed.includes('aaj')) {
    return now.toISOString().slice(0, 10);
  }
  if (trimmed.includes('tomorrow') || trimmed.includes('kal')) {
    return new Date(now.getTime() + 86400_000).toISOString().slice(0, 10);
  }
  const isoMatch = raw.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1];
  const dmyMatch = raw.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }
  return null;
}

function nextActiveBookingDates(db: VswMvpDatabase, count = 2): string[] {
  const dates: string[] = [];
  const base = new Date();
  for (let offset = 1; offset <= 10 && dates.length < count; offset++) {
    const dt = new Date(base.getTime() + offset * 86400_000);
    const iso = dt.toISOString().slice(0, 10);
    const open = getOpenSlotsForDate(db, iso).filter((s) => s.is_available);
    if (open.length > 0) dates.push(iso);
  }
  return dates;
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

  // Phase 6: Automatically create or update CRM contact with normalized E.164 phone
  const { contact: matchedContact, phoneE164: e164 } = autoUpsertInboundContact(db, {
    phoneRaw: params.phoneRaw,
    fullName: params.senderName,
    nowIso,
  });
  const compactPhone = e164.replace(/\s+/g, '');

  let conv =
    (params.conversationId
      ? db.conversations.find((c) => c.id === params.conversationId)
      : undefined) ||
    db.conversations.find((c) => c.contact.phone.replace(/\s+/g, '') === compactPhone);

  const isFirstMessage = !conv;
  if (!conv) {
    conv = {
      id: uid('conv'),
      contactId: matchedContact.id,
      contact: {
        id: matchedContact.id,
        name: matchedContact.fullName || params.senderName?.trim() || e164,
        phone: e164,
        city: matchedContact.city || 'India',
        category: toInboxCategory(matchedContact.targetCategory),
        consentStatus: matchedContact.isSuppressed ? 'WITHDRAWN' : 'VERIFIED',
        consentSource: matchedContact.source || 'Inbound WhatsApp Message',
        tags: matchedContact.tags || ['whatsapp-inbound'],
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
      fallbackCount: 0,
      qualificationStep: 0,
      messages: [],
    };
    db.conversations.unshift(conv);
  } else {
    conv.contactId = matchedContact.id;
  }

  conv.windowExpiresAt = expiresIso;
  conv.lastMessageAt = timeLabel;
  conv.updatedAt = nowIso;
  conv.unreadCount = (conv.unreadCount || 0) + 1;

  const trimmedText = params.text.trim();
  const inboundMsg: InboxMessageRecord = {
    id: uid('msg'),
    direction: 'INBOUND',
    senderType: 'CONTACT',
    senderName: conv.contact.name,
    body: trimmedText,
    timestamp: timeLabel,
    dateGroup: 'Today',
    providerMessageId: params.providerMessageId || null,
    createdAt: nowIso,
  };
  conv.messages.push(inboundMsg);

  // Opt-out protection
  const optKw = matchesOptOutKeyword(trimmedText);
  if (optKw) {
    applyWorkspaceOptOut(
      wsId,
      e164,
      `Customer replied '${trimmedText}' on WhatsApp`,
      'INBOUND_OPT_OUT',
      optKw
    );
    conv.status = 'RESOLVED';
    conv.handlerMode = 'HUMAN';
    conv.unreadCount = 0;
    conv.bookingState = null;
    conv.qualificationFlowId = null;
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
  const chatbot = getOrInitChatbot(db, wsId);

  if (conv.handlerMode === 'AI' && chatbot.enabled) {
    const lowerText = trimmedText.toLowerCase();
    const upperText = trimmedText.toUpperCase();

    // Helper to record outbound AI reply + first response SLA
    async function dispatchAiReply(
      replyText: string,
      opts: {
        kbSource?: string;
        interactiveButtons?: Array<{ id: string; title: string }>;
        interactiveList?: Record<string, unknown>;
      } = {}
    ) {
      const dispatch = await sendWhatsAppMessageFromWorkspace(db, {
        toPhone: conv!.contact.phone,
        body: replyText,
        interactiveButtons: opts.interactiveButtons,
        interactiveList: opts.interactiveList,
      });
      aiReplied = dispatch.ok;
      if (conv!.firstResponseSeconds == null) {
        conv!.firstResponseSeconds = Math.max(
          1,
          Math.round((Date.now() - nowDate.getTime()) / 1000) || 1
        );
      }
      conv!.status = 'AI_ACTIVE';
      conv!.messages.push({
        id: uid('msg'),
        direction: 'OUTBOUND',
        senderType: 'AI_RECEPTIONIST',
        senderName: 'AI Receptionist',
        body: replyText,
        timestamp: formatTimeLabel(),
        dateGroup: 'Today',
        deliveryStatus: dispatch.ok ? 'SENT' : 'FAILED',
        providerMessageId: dispatch.providerMessageId,
        kbSource: opts.kbSource,
        interactivePayload: dispatch.interactivePayload,
        createdAt: new Date().toISOString(),
      });
      const aiRule = db.automations.find((a) => a.enabled && a.actionType === 'AI_REPLY');
      if (aiRule) {
        aiRule.executionCount += 1;
        aiRule.lastTriggeredAt = nowIso;
      }
    }

    // 1. Handover keyword check (ChatbotConfig + Automation Rules)
    const escalateRule = db.automations.find(
      (a) =>
        a.enabled &&
        a.actionType === 'ESCALATE_HUMAN' &&
        a.keywords.some((kw) => upperText.includes(kw.toUpperCase()))
    );
    const handoverKwMatch =
      chatbot.handover_enabled &&
      chatbot.handover_keywords.some((kw) => {
        const clean = kw.trim().toLowerCase();
        if (!clean) return false;
        const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`\\b${escaped}\\b`, 'i').test(lowerText);
      });

    if (escalateRule || handoverKwMatch) {
      escalated = true;
      conv.status = 'NEEDS_HUMAN';
      conv.handoffReason = escalateRule
        ? `Matched escalation rule "${escalateRule.name}"`
        : 'Customer requested human agent / pricing handover keyword.';
      conv.aiSummary = `Escalated to human team: "${trimmedText.slice(0, 120)}"`;
      await dispatchAiReply(chatbot.handover_message, { kbSource: 'Human Handover' });
      conv.status = 'NEEDS_HUMAN';
      conv.messages.push({
        id: uid('sys'),
        direction: 'SYSTEM',
        senderType: 'SYSTEM',
        senderName: 'System',
        body: `Conversation escalated to Needs Human (${conv.handoffReason}).`,
        timestamp: timeLabel,
        dateGroup: 'Today',
        createdAt: nowIso,
      });
      if (escalateRule) {
        escalateRule.executionCount += 1;
        escalateRule.lastTriggeredAt = nowIso;
      }
      params.io?.to(`workspace:${wsId}`).emit('workspace:notification', {
        title: 'Human Handover Requested',
        message: `${conv.contact.name} (${conv.contact.phone}) requested human support.`,
      });
      saveDb(wsId);
      params.io?.to(`workspace:${wsId}`).emit('inbox:conversation-updated', {
        conversationId: conv.id,
        status: conv.status,
      });
      return { conversation: conv, optOutTriggered: false, aiReplied, escalated: true };
    }

    // 2. Interactive Catalog browsing request
    if (
      /\b(catalog|catalogue|brochure|products list|services list|menu)\b/i.test(trimmedText) &&
      (db.catalogItems || []).some((i) => i.is_active)
    ) {
      const interactiveList = buildInteractiveCatalogList(db);
      conv.aiSummary = 'Shared interactive Business Catalog via WhatsApp.';
      await dispatchAiReply(
        'Here is our live product and service catalog. Tap an option below for full details or to book a demo.',
        { kbSource: 'Business Catalog', interactiveList }
      );
      saveDb(wsId);
      params.io?.to(`workspace:${wsId}`).emit('inbox:conversation-updated', {
        conversationId: conv.id,
        status: conv.status,
      });
      return { conversation: conv, optOutTriggered: false, aiReplied, escalated: false };
    }

    // 3. Phase 7: WhatsApp Appointment / Demo / Site Visit Booking State Machine
    const wantsBooking = /\b(book demo|book appointment|schedule demo|site visit|consultation|book karna|appointment)\b/i.test(
      trimmedText
    );
    if (conv.bookingState || wantsBooking) {
      ensureDefaultAvailability(db, wsId);
      if (!conv.bookingState) {
        conv.bookingState = { stage: 'ASK_TYPE' };
        conv.aiSummary = 'Customer started WhatsApp appointment booking flow.';
        await dispatchAiReply(
          `Great ${conv.contact.name}! What type of session would you like to book?`,
          {
            kbSource: 'Appointment Scheduler',
            interactiveButtons: [
              { id: 'book_DEMO', title: 'Product Demo' },
              { id: 'book_CONSULTATION', title: 'Consultation' },
              { id: 'book_SITE_VISIT', title: 'Site Visit' },
            ],
          }
        );
      } else if (conv.bookingState.stage === 'ASK_TYPE') {
        const chosenType: AppointmentRecord['appointment_type'] = lowerText.includes('site')
          ? 'SITE_VISIT'
          : lowerText.includes('consult')
            ? 'CONSULTATION'
            : 'DEMO';
        conv.bookingState.appointmentType = chosenType;
        conv.bookingState.stage = 'ASK_DATE';
        const suggestedDates = nextActiveBookingDates(db, 2);
        await dispatchAiReply(
          `Which date works best for your ${chosenType.replace('_', ' ').toLowerCase()}? (You can reply with a date like ${suggestedDates[0] || nowIso.slice(0, 10)})`,
          {
            kbSource: 'Appointment Scheduler',
            interactiveButtons: suggestedDates.map((d) => ({
              id: `date_${d}`,
              title: d,
            })),
          }
        );
      } else if (conv.bookingState.stage === 'ASK_DATE') {
        const parsedDate = parseDateFromText(trimmedText) || nextActiveBookingDates(db, 1)[0];
        if (!parsedDate) {
          await dispatchAiReply('Please enter a valid date in YYYY-MM-DD format.', {
            kbSource: 'Appointment Scheduler',
          });
        } else {
          const openSlots = getOpenSlotsForDate(
            db,
            parsedDate,
            conv.bookingState.appointmentType
          ).filter((s) => s.is_available);
          if (openSlots.length === 0) {
            await dispatchAiReply(
              `No free slots are available on ${parsedDate}. Please share another date.`,
              { kbSource: 'Appointment Scheduler' }
            );
          } else {
            conv.bookingState.scheduledDate = parsedDate;
            conv.bookingState.stage = 'ASK_SLOT';
            await dispatchAiReply(
              `Available slots on ${parsedDate}: ${openSlots
                .slice(0, 6)
                .map((s) => s.start_time)
                .join(', ')}. Tap or reply with a time slot:`,
              {
                kbSource: 'Appointment Scheduler',
                interactiveButtons: openSlots.slice(0, 3).map((s) => ({
                  id: `slot_${s.start_time}`,
                  title: s.start_time,
                })),
              }
            );
          }
        }
      } else if (conv.bookingState.stage === 'ASK_SLOT') {
        const timeMatch = trimmedText.match(/\b(\d{1,2}:\d{2})\b/);
        const chosenDate = conv.bookingState.scheduledDate || nowIso.slice(0, 10);
        const openSlots = getOpenSlotsForDate(
          db,
          chosenDate,
          conv.bookingState.appointmentType
        ).filter((s) => s.is_available);
        const matchedSlot = timeMatch
          ? openSlots.find((s) => s.start_time === timeMatch[1].padStart(5, '0'))
          : openSlots[0];

        if (!matchedSlot) {
          await dispatchAiReply(
            `That slot is unavailable on ${chosenDate}. Available times: ${openSlots
              .slice(0, 5)
              .map((s) => s.start_time)
              .join(', ')}`,
            { kbSource: 'Appointment Scheduler' }
          );
        } else {
          conv.bookingState.startTime = matchedSlot.start_time;
          conv.bookingState.stage = 'ASK_PURPOSE';
          await dispatchAiReply(
            `Got it (${chosenDate} at ${matchedSlot.start_time}). Briefly share the purpose or agenda for this booking:`,
            { kbSource: 'Appointment Scheduler' }
          );
        }
      } else if (conv.bookingState.stage === 'ASK_PURPOSE') {
        const bDate = conv.bookingState.scheduledDate || nowIso.slice(0, 10);
        const bTime = conv.bookingState.startTime || '10:00';
        const bType = conv.bookingState.appointmentType || 'DEMO';
        const dayIdx = getWeekdayIndexMon0(bDate);
        const avail = (db.appointmentAvailability || []).find((a) => a.day_of_week === dayIdx);
        const maxCap = avail?.max_bookings_per_slot ?? 1;
        const duration = avail?.slot_duration_minutes ?? 30;
        const conflictCount = (db.appointments || []).filter(
          (a) =>
            a.scheduled_date === bDate &&
            a.start_time === bTime &&
            (a.status === 'CONFIRMED' || a.status === 'RESCHEDULED')
        ).length;

        if (conflictCount >= maxCap) {
          conv.bookingState.stage = 'ASK_SLOT';
          await dispatchAiReply(
            `Sorry, slot ${bTime} on ${bDate} was just taken. Please pick another time.`,
            { kbSource: 'Appointment Scheduler' }
          );
        } else {
          const endTime = minutesToHhmm(hhmmToMinutes(bTime) + duration);
          const appt: AppointmentRecord = {
            id: uid('apt'),
            workspace_id: wsId,
            contact_id: matchedContact.id,
            conversation_id: conv.id,
            assigned_staff_id: matchedContact.assignedOwnerId || null,
            assigned_staff_name: 'Rahul Sharma',
            customer_name: conv.contact.name,
            customer_phone: e164,
            appointment_type: bType,
            purpose: trimmedText,
            scheduled_date: bDate,
            start_time: bTime,
            end_time: endTime,
            timezone: 'Asia/Kolkata',
            status: 'CONFIRMED',
            booking_source: 'WHATSAPP',
            confirmation_sent_at: nowIso,
            reminder_sent_at: null,
            staff_notified_at: nowIso,
            notes: 'Booked directly via WhatsApp AI Bot.',
            created_at: nowIso,
            updated_at: nowIso,
          };
          db.appointments = db.appointments || [];
          db.appointments.unshift(appt);
          conv.bookingState = null;
          conv.aiSummary = `Confirmed ${bType} on ${bDate} at ${bTime}.`;
          await dispatchAiReply(
            `Confirmed! Your ${bType.replace('_', ' ')} is booked for ${bDate} at ${bTime} (${endTime}). We look forward to speaking with you!`,
            { kbSource: 'Appointment Scheduler' }
          );
          params.io?.to(`workspace:${wsId}`).emit('workspace:notification', {
            title: 'New WhatsApp Appointment Booked',
            message: `${conv.contact.name} booked a ${bType} on ${bDate} at ${bTime}.`,
          });
        }
      }

      saveDb(wsId);
      params.io?.to(`workspace:${wsId}`).emit('inbox:conversation-updated', {
        conversationId: conv.id,
        status: conv.status,
      });
      return { conversation: conv, optOutTriggered: false, aiReplied, escalated: false };
    }

    // 4. Phase 6: Smart Lead Qualification Flow State Machine
    const wantsQualification = /\b(quote|pricing|enquiry|inquiry|interested|buy|purchase|package|plan|kharidna|start|get started)\b/i.test(
      trimmedText
    );
    const activeFlow =
      (db.leadFlows || []).find((f) => f.is_active && f.is_default) ||
      (db.leadFlows || []).find((f) => f.is_active) ||
      (wantsQualification ? ensureDefaultLeadFlow(db, wsId) : undefined);

    if (activeFlow && (conv.qualificationFlowId || wantsQualification)) {
      const sortedQs = [...activeFlow.questions].sort((a, b) => a.order - b.order);
      if (!conv.qualificationFlowId && sortedQs.length > 0) {
        conv.qualificationFlowId = activeFlow.id;
        conv.qualificationStep = 0;
        const firstQ = sortedQs[0];
        const btns =
          (firstQ.input_type === 'BUTTON' || firstQ.input_type === 'LIST' || firstQ.input_type === 'CHOICE') &&
          firstQ.options.length > 0
            ? firstQ.options.slice(0, 3).map((opt, idx) => ({ id: `q_${firstQ.field_key}_${idx}`, title: opt }))
            : undefined;
        await dispatchAiReply(
          `I would love to help with that! Quick question 1 of ${sortedQs.length}: ${firstQ.prompt}`,
          { kbSource: 'Lead Qualification Flow', interactiveButtons: btns }
        );
      } else if (conv.qualificationFlowId === activeFlow.id) {
        const currentIdx = conv.qualificationStep || 0;
        const currentQ = sortedQs[currentIdx];
        if (currentQ) {
          db.leadAnswers = db.leadAnswers || [];
          const existingAns = db.leadAnswers.find(
            (a) =>
              a.contact_id === matchedContact.id &&
              a.flow_id === activeFlow.id &&
              a.question_key === currentQ.field_key
          );
          if (existingAns) {
            existingAns.answer_text = trimmedText;
            existingAns.answered_at = nowIso;
          } else {
            db.leadAnswers.push({
              id: uid('lqa'),
              workspace_id: wsId,
              flow_id: activeFlow.id,
              contact_id: matchedContact.id,
              conversation_id: conv.id,
              question_key: currentQ.field_key,
              question_text: currentQ.prompt,
              input_type: currentQ.input_type,
              answer_text: trimmedText,
              answer_metadata: { source: 'whatsapp_inbound' },
              answered_at: nowIso,
            });
          }

          const contactAnswers = db.leadAnswers.filter(
            (a) => a.contact_id === matchedContact.id && a.flow_id === activeFlow.id
          );
          const evalRes = scoreLeadFromAnswers(activeFlow, contactAnswers);
          db.leadScores = db.leadScores || [];
          let scoreRec = db.leadScores.find((s) => s.contact_id === matchedContact.id);
          if (!scoreRec) {
            scoreRec = {
              id: uid('lds'),
              workspace_id: wsId,
              contact_id: matchedContact.id,
              flow_id: activeFlow.id,
              conversation_id: conv.id,
              score: evalRes.score,
              classification: evalRes.classification,
              completion_status: evalRes.completion_status,
              answered_count: evalRes.answered_count,
              total_questions: evalRes.total_questions,
              manual_status: evalRes.classification === 'HOT' ? 'QUALIFIED' : 'NEW',
              is_manual_override: false,
              score_breakdown: evalRes.breakdown,
              assigned_sales_user_id: matchedContact.assignedOwnerId || null,
              sales_notified_at: evalRes.classification === 'HOT' ? nowIso : null,
              last_evaluated_at: nowIso,
              updated_at: nowIso,
            };
            db.leadScores.unshift(scoreRec);
          } else {
            scoreRec.score = evalRes.score;
            if (!scoreRec.is_manual_override) scoreRec.classification = evalRes.classification;
            scoreRec.completion_status = evalRes.completion_status;
            scoreRec.answered_count = evalRes.answered_count;
            scoreRec.total_questions = evalRes.total_questions;
            scoreRec.score_breakdown = evalRes.breakdown;
            scoreRec.last_evaluated_at = nowIso;
            scoreRec.updated_at = nowIso;
          }

          const nextIdx = currentIdx + 1;
          if (nextIdx < sortedQs.length) {
            conv.qualificationStep = nextIdx;
            const nextQ = sortedQs[nextIdx];
            const btns =
              (nextQ.input_type === 'BUTTON' || nextQ.input_type === 'LIST' || nextQ.input_type === 'CHOICE') &&
              nextQ.options.length > 0
                ? nextQ.options.slice(0, 3).map((opt, idx) => ({ id: `q_${nextQ.field_key}_${idx}`, title: opt }))
                : undefined;
            await dispatchAiReply(
              `Thanks! Question ${nextIdx + 1} of ${sortedQs.length}: ${nextQ.prompt}`,
              { kbSource: 'Lead Qualification Flow', interactiveButtons: btns }
            );
          } else {
            conv.qualificationFlowId = null;
            conv.qualificationStep = 0;
            if (matchedContact.leadStatus === 'NEW') {
              matchedContact.leadStatus = 'QUALIFIED';
            }
            conv.aiSummary = `Completed lead qualification: ${evalRes.classification} (${evalRes.score}/100).`;
            await dispatchAiReply(
              `Thank you ${conv.contact.name}! We have saved your requirements. Reply "book demo" anytime to reserve a live demo slot, or our specialist will reach out during your preferred time.`,
              {
                kbSource: 'Lead Qualification Flow',
                interactiveButtons: [{ id: 'book_demo_cta', title: 'Book Demo' }],
              }
            );
            if (evalRes.classification === 'HOT' && activeFlow.notify_sales_on_hot) {
              params.io?.to(`workspace:${wsId}`).emit('workspace:notification', {
                title: `Hot Lead Captured (${evalRes.score}/100)`,
                message: `${conv.contact.name} (${e164}) completed qualification as a HOT lead.`,
              });
            }
          }
        }
      }

      saveDb(wsId);
      params.io?.to(`workspace:${wsId}`).emit('inbox:conversation-updated', {
        conversationId: conv.id,
        status: conv.status,
      });
      return { conversation: conv, optOutTriggered: false, aiReplied, escalated: false };
    }

    // 5. Phase 5: 24/7 AI Auto Reply (EN / HI / Hinglish, Operating Hours, KB & Catalog Grounding)
    const withinHours = isWithinOperatingHours(chatbot);
    const lang = detectLanguage(trimmedText, chatbot.supported_languages || ['en', 'hi', 'hinglish']);
    const catalogMatches = (db.catalogItems || []).filter((item) => {
      if (!item.is_active) return false;
      const hay = `${item.name} ${item.category} ${item.description}`.toLowerCase();
      return trimmedText
        .toLowerCase()
        .split(/\s+/)
        .some((w) => w.length >= 3 && hay.includes(w));
    });

    const history = conv.messages
      .filter((m) => m.direction === 'INBOUND' || m.direction === 'OUTBOUND')
      .slice(-7, -1)
      .map((m) => ({
        role: (m.direction === 'INBOUND' ? 'user' : 'assistant') as 'user' | 'assistant',
        text: m.body,
      }));

    const enrichedDocs = [
      ...db.knowledgeDocuments,
      ...catalogMatches.slice(0, 3).map((c) => ({
        id: c.id,
        title: `Catalog: ${c.name} (${c.category})`,
        docType: 'CATALOGUE' as const,
        contentText: `${c.description}${c.price_amount != null ? ` Price: ${c.currency} ${c.price_amount}.` : ''}${c.brochure_url ? ` Brochure: ${c.brochure_url}` : ''}`,
        createdAt: c.created_at,
      })),
    ];

    const support = await runMvpSupportReply({
      customerMessage: `[Language: ${lang.toUpperCase()}] [Instructions: ${chatbot.ai_instructions}] ${trimmedText}`,
      knowledgeDocuments: enrichedDocs,
      history,
    });

    if (support.escalateToHuman) {
      conv.fallbackCount = (conv.fallbackCount || 0) + 1;
      if (chatbot.handover_enabled && conv.fallbackCount >= chatbot.handover_after_fallbacks) {
        escalated = true;
        conv.status = 'NEEDS_HUMAN';
        conv.handoffReason = `Escalated after ${conv.fallbackCount} fallback response(s).`;
        await dispatchAiReply(chatbot.handover_message, { kbSource: 'Fallback Handover' });
        conv.status = 'NEEDS_HUMAN';
        params.io?.to(`workspace:${wsId}`).emit('workspace:notification', {
          title: 'AI Handover Triggered',
          message: `${conv.contact.name} needs human assistance.`,
        });
      } else {
        await dispatchAiReply(chatbot.fallback_response, { kbSource: 'Chatbot Fallback' });
      }
    } else {
      const prefix = isFirstMessage
        ? `${chatbot.welcome_message}\n\n`
        : !withinHours
          ? `${chatbot.away_message}\n\n`
          : '';
      const replyBody = `${prefix}${support.reply}`.trim();
      conv.aiSummary = `AI Receptionist (${lang}) replied using ${
        support.matchedDocuments[0] || catalogMatches[0]?.name || 'Knowledge Base'
      }.`;
      await dispatchAiReply(replyBody, {
        kbSource: support.matchedDocuments[0] || catalogMatches[0]?.name || 'Knowledge Base',
      });
    }
  }

  saveDb(wsId);
  params.io?.to(`workspace:${wsId}`).emit('inbox:conversation-updated', {
    conversationId: conv.id,
    status: conv.status,
  });

  return { conversation: conv, optOutTriggered: false, aiReplied, escalated };
}
