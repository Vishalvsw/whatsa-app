import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { Server as SocketIOServer } from 'socket.io';
import { getDb, saveDb, uid, type VswMvpDatabase } from '../../../../../server/store';
import { normalizePhoneE164 } from '../../../../../server/phone';
import { runMvpSupportReply } from '../../../../../server/ai';
import type {
  AppointmentAvailabilityRecord,
  AppointmentRecord,
  CatalogItemRecord,
  ChatbotConfigRecord,
  Contact,
  FollowUpSequenceRecord,
  FollowUpTaskRecord,
  LeadQualificationAnswerRecord,
  LeadQualificationFlowRecord,
  LeadScoreRecord,
} from '../../../../../server/types';
import type { AuthenticatedRequest } from '../../middleware/security';

const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const ALLOWED_UPLOAD_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.pdf']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const UPLOAD_ROOT = path.join('/tmp', 'vsw-catalog-uploads');

function resolveWsId(req: express.Request): string {
  const hdr = req.headers['x-workspace-id'];
  if (typeof hdr === 'string' && /^[a-zA-Z0-9_-]{2,80}$/.test(hdr)) {
    return hdr;
  }
  const authReq = req as AuthenticatedRequest;
  if (authReq.workspaceId && /^[a-zA-Z0-9_-]{2,80}$/.test(authReq.workspaceId)) {
    return authReq.workspaceId;
  }
  return 'ws_vsw_retail_hub';
}

function getOrInitChatbot(db: VswMvpDatabase, wsId: string): ChatbotConfigRecord {
  if (!db.chatbotConfig) {
    const now = new Date().toISOString();
    db.chatbotConfig = {
      id: uid('bot'),
      workspace_id: wsId,
      enabled: true,
      welcome_message: `Namaste! Welcome to ${db.businessName}. How can I help you today?`,
      away_message: `Thanks for contacting ${db.businessName}. Our team is currently offline and will reply shortly.`,
      fallback_response: 'Could you please share more details or type AGENT to speak with a specialist?',
      ai_instructions:
        'Reply helpfully in English, Hindi, or Hinglish using the Knowledge Base and Business Catalog.',
      supported_languages: ['en', 'hi', 'hinglish'],
      operating_hours: {
        timezone: 'Asia/Kolkata',
        always_open: false,
        schedule: {
          mon: { enabled: true, start: '09:00', end: '19:00' },
          tue: { enabled: true, start: '09:00', end: '19:00' },
          wed: { enabled: true, start: '09:00', end: '19:00' },
          thu: { enabled: true, start: '09:00', end: '19:00' },
          fri: { enabled: true, start: '09:00', end: '19:00' },
          sat: { enabled: true, start: '10:00', end: '17:00' },
          sun: { enabled: false, start: '10:00', end: '14:00' },
        },
      },
      handover_enabled: true,
      handover_keywords: ['agent', 'human', 'manager', 'discount', 'refund', 'complaint'],
      handover_after_fallbacks: 2,
      handover_message: 'Connecting you with a human sales specialist right away.',
      handover_notification_email: null,
      business_address: null,
      google_maps_url: null,
      website_url: null,
      social_links: {},
      created_at: now,
      updated_at: now,
    };
  }
  return { ...db.chatbotConfig, workspace_id: wsId };
}

function isWithinOperatingHours(config: ChatbotConfigRecord): boolean {
  const hours = config.operating_hours;
  if (!hours || hours.always_open) return true;
  const tz = hours.timezone || 'Asia/Kolkata';
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const weekdayRaw = (parts.find((p) => p.type === 'weekday')?.value || 'Mon').toLowerCase().slice(0, 3);
    const hourVal = parts.find((p) => p.type === 'hour')?.value || '12';
    const minVal = parts.find((p) => p.type === 'minute')?.value || '00';
    const hhmm = `${hourVal.padStart(2, '0')}:${minVal.padStart(2, '0')}`;
    const sched = hours.schedule?.[weekdayRaw];
    if (!sched) return true;
    if (!sched.enabled) return false;
    return hhmm >= sched.start && hhmm <= sched.end;
  } catch {
    return true;
  }
}

function detectLanguage(text: string, supported: string[]): 'en' | 'hi' | 'hinglish' {
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  if (hasDevanagari && supported.includes('hi')) return 'hi';
  const lower = text.toLowerCase();
  const hinglishWords = ['kya', 'kaise', 'kitna', 'kab', 'batao', 'bataiye', 'chahiye', 'hain', 'hai', 'bhai', 'namaste', 'milega', 'bhejo'];
  if (hinglishWords.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower)) && supported.includes('hinglish')) {
    return 'hinglish';
  }
  return supported.includes('en') ? 'en' : ((supported[0] as 'en' | 'hi' | 'hinglish') || 'en');
}

function buildInteractiveCatalogList(db: VswMvpDatabase, category?: string) {
  const items = (db.catalogItems || []).filter(
    (item) => item.is_active && (!category || category === 'ALL' || item.category === category)
  );
  const grouped = new Map<string, CatalogItemRecord[]>();
  for (const item of items) {
    const arr = grouped.get(item.category) || [];
    arr.push(item);
    grouped.set(item.category, arr);
  }
  const sections = Array.from(grouped.entries()).slice(0, 10).map(([catName, catItems]) => ({
    title: catName.slice(0, 24),
    rows: catItems.slice(0, 10).map((it) => ({
      id: `catalog_${it.id}`,
      title: it.name.slice(0, 24),
      description: `${it.price_amount != null ? `${it.currency} ${it.price_amount} · ` : ''}${it.description}`.slice(0, 72),
    })),
  }));
  return {
    type: 'interactive',
    interactive: {
      type: 'list',
      header: { type: 'text', text: `${db.businessName} Catalog`.slice(0, 60) },
      body: { text: 'Browse our products and services below and tap an item to enquire or book.' },
      footer: { text: 'Reply AGENT anytime for human support' },
      action: { button: 'View Catalog', sections },
    },
  };
}

function scoreLeadFromAnswers(
  flow: LeadQualificationFlowRecord,
  answers: LeadQualificationAnswerRecord[]
): {
  score: number;
  classification: 'HOT' | 'WARM' | 'COLD';
  completion_status: 'COMPLETE' | 'INCOMPLETE';
  answered_count: number;
  total_questions: number;
  breakdown: Record<string, unknown>;
} {
  const rules = flow.scoring_rules;
  const answerMap = new Map<string, string>();
  for (const a of answers) {
    answerMap.set(a.question_key.toLowerCase(), a.answer_text.trim());
  }

  const timelineVal = (answerMap.get('purchase_timeline') || answerMap.get('timeline') || '').toLowerCase();
  const reqVal = (answerMap.get('requirement') || answerMap.get('requirements') || '').trim();
  const interestVal = (answerMap.get('product_interest') || '').trim();
  const budgetVal = (answerMap.get('budget') || '').trim();
  const contactTimeVal = (answerMap.get('preferred_contact_time') || '').trim();

  let timelineScore = 0;
  for (const [k, weight] of Object.entries(rules.timeline_weights || {})) {
    if (timelineVal.includes(k.toLowerCase())) {
      timelineScore = Math.max(timelineScore, weight);
    }
  }

  const combinedText = `${reqVal} ${interestVal} ${timelineVal}`.toLowerCase();
  const hasHighIntentKw = (rules.high_intent_keywords || []).some((kw) => combinedText.includes(kw.toLowerCase()));
  const intentScore = hasHighIntentKw ? rules.intent_keyword_bonus : 0;
  const requirementScore = reqVal.length >= 12 ? rules.requirement_clarity_weight : reqVal.length > 0 ? Math.round(rules.requirement_clarity_weight / 2) : 0;
  const contactTimeScore = contactTimeVal ? rules.contact_time_weight : 0;
  const budgetScore = budgetVal ? rules.budget_weight : 0;

  const answeredCount = answers.length;
  const totalQuestions = Math.max(flow.questions.length, 1);
  const requiredKeys = flow.questions.filter((q) => q.required).map((q) => q.field_key.toLowerCase());
  const allRequiredAnswered = requiredKeys.every((k) => Boolean(answerMap.get(k)));
  const completionStatus: 'COMPLETE' | 'INCOMPLETE' = allRequiredAnswered || answeredCount >= totalQuestions ? 'COMPLETE' : 'INCOMPLETE';
  const completionBonus = completionStatus === 'COMPLETE' ? rules.completion_bonus : 0;

  let rawScore = timelineScore + intentScore + requirementScore + contactTimeScore + budgetScore + completionBonus;
  const hasTimelineOrIntent = timelineScore >= 15 || hasHighIntentKw || reqVal.length >= 10;
  const budgetOnly = Boolean(budgetVal) && !timelineVal && !reqVal && !interestVal;

  let budgetOnlyCapped = false;
  if (budgetOnly) {
    rawScore = Math.min(rawScore, rules.max_budget_only_score || 40);
    budgetOnlyCapped = true;
  }

  const score = Math.min(100, Math.max(0, rawScore));
  let classification: 'HOT' | 'WARM' | 'COLD' = 'COLD';
  if (
    score >= flow.hot_threshold &&
    (!rules.require_timeline_or_intent_for_hot || hasTimelineOrIntent) &&
    answeredCount >= (rules.min_answered_for_hot || 3)
  ) {
    classification = 'HOT';
  } else if (score >= flow.warm_threshold && !budgetOnlyCapped) {
    classification = 'WARM';
  }

  return {
    score,
    classification,
    completion_status: completionStatus,
    answered_count: answeredCount,
    total_questions: totalQuestions,
    breakdown: {
      timeline: timelineScore,
      intent_keywords: intentScore,
      requirement_clarity: requirementScore,
      contact_time: contactTimeScore,
      budget: budgetScore,
      completion_bonus: completionBonus,
      budget_only_capped: budgetOnlyCapped,
      ...(budgetOnlyCapped
        ? { cap_reason: 'Budget response alone is capped below Hot/Warm without timeline or clear requirement.' }
        : {}),
    },
  };
}

function getWeekdayIndexMon0(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const jsDay = dt.getUTCDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 6 : jsDay - 1;
}

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function minutesToHhmm(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function createSalesAutomationRouter(io?: SocketIOServer): express.Router {
  const router = express.Router();

  // ═══════════════════════════════════════════════════════════════════════════
  // MODULE 1: 24/7 AI WHATSAPP CHATBOT CONFIG & SIMULATOR
  // ═══════════════════════════════════════════════════════════════════════════
  router.get('/ai/chatbot', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const cfg = getOrInitChatbot(db, wsId);
    res.json(cfg);
  });

  router.put('/ai/chatbot', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const current = getOrInitChatbot(db, wsId);
    const body = req.body || {};
    const updated: ChatbotConfigRecord = {
      ...current,
      ...(typeof body.enabled === 'boolean' ? { enabled: body.enabled } : {}),
      ...(typeof body.welcome_message === 'string' && body.welcome_message.trim()
        ? { welcome_message: body.welcome_message.trim() }
        : {}),
      ...(typeof body.away_message === 'string' && body.away_message.trim()
        ? { away_message: body.away_message.trim() }
        : {}),
      ...(typeof body.fallback_response === 'string' && body.fallback_response.trim()
        ? { fallback_response: body.fallback_response.trim() }
        : {}),
      ...(typeof body.ai_instructions === 'string' && body.ai_instructions.trim()
        ? { ai_instructions: body.ai_instructions.trim() }
        : {}),
      ...(Array.isArray(body.supported_languages) && body.supported_languages.length > 0
        ? { supported_languages: body.supported_languages }
        : {}),
      ...(body.operating_hours ? { operating_hours: body.operating_hours } : {}),
      ...(typeof body.handover_enabled === 'boolean' ? { handover_enabled: body.handover_enabled } : {}),
      ...(Array.isArray(body.handover_keywords) ? { handover_keywords: body.handover_keywords } : {}),
      ...(typeof body.handover_after_fallbacks === 'number'
        ? { handover_after_fallbacks: body.handover_after_fallbacks }
        : {}),
      ...(typeof body.handover_message === 'string' && body.handover_message.trim()
        ? { handover_message: body.handover_message.trim() }
        : {}),
      ...(body.handover_notification_email !== undefined
        ? { handover_notification_email: body.handover_notification_email || null }
        : {}),
      ...(body.business_address !== undefined ? { business_address: body.business_address || null } : {}),
      ...(body.google_maps_url !== undefined ? { google_maps_url: body.google_maps_url || null } : {}),
      ...(body.website_url !== undefined ? { website_url: body.website_url || null } : {}),
      ...(body.social_links && typeof body.social_links === 'object' ? { social_links: body.social_links } : {}),
      updated_at: new Date().toISOString(),
    };
    db.chatbotConfig = updated;
    saveDb(wsId);
    res.json(updated);
  });

  router.post('/ai/chatbot/simulate', async (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const config = getOrInitChatbot(db, wsId);
    const {
      customer_message = '',
      contact_name = 'Customer',
      is_first_message = false,
      fallback_count = 0,
    } = req.body || {};

    const msgText = String(customer_message || '').trim();
    if (!msgText) {
      res.status(400).json({ error: 'customer_message is required' });
      return;
    }

    const lang = detectLanguage(msgText, config.supported_languages);
    const withinHours = isWithinOperatingHours(config);

    if (!config.enabled) {
      res.json({
        reply: config.away_message,
        language_detected: lang,
        within_operating_hours: withinHours,
        escalate_to_human: false,
        matched_sources: [],
        used_fallback: false,
        fallback_count,
        model_used: 'chatbot-disabled',
      });
      return;
    }

    const lower = msgText.toLowerCase();
    const keywordHandover =
      config.handover_enabled &&
      config.handover_keywords.some((kw) => kw && lower.includes(kw.toLowerCase()));
    if (keywordHandover || fallback_count >= config.handover_after_fallbacks) {
      res.json({
        reply: config.handover_message,
        language_detected: lang,
        within_operating_hours: withinHours,
        escalate_to_human: true,
        matched_sources: [],
        used_fallback: false,
        fallback_count,
        model_used: 'human-handover-rule',
      });
      return;
    }

    if (!withinHours) {
      res.json({
        reply: config.away_message,
        language_detected: lang,
        within_operating_hours: false,
        escalate_to_human: false,
        matched_sources: [],
        used_fallback: false,
        fallback_count,
        model_used: 'after-hours-away',
      });
      return;
    }

    // Build combined KB + active catalog docs for grounded reply
    const catalogDocs = (db.catalogItems || [])
      .filter((c) => c.is_active)
      .map((c) => ({
        id: c.id,
        title: `Catalog: ${c.name}`,
        docType: 'CATALOGUE' as const,
        contentText: `${c.item_type} in ${c.category}. Price: ${c.currency} ${c.price_amount ?? 'On request'}. ${c.description}`,
        createdAt: c.created_at,
      }));

    try {
      const result = await runMvpSupportReply({
        customerMessage: `[Respond in ${lang === 'hi' ? 'Hindi' : lang === 'hinglish' ? 'Hinglish' : 'English'}; Business instructions: ${config.ai_instructions}] ${msgText}`,
        knowledgeDocuments: [...db.knowledgeDocuments, ...catalogDocs],
      });
      const prefix = is_first_message ? `${config.welcome_message}\n\n` : '';
      res.json({
        reply: `${prefix}${result.reply}`.trim(),
        language_detected: lang,
        within_operating_hours: true,
        escalate_to_human: result.escalateToHuman,
        matched_sources: result.matchedDocuments,
        used_fallback: false,
        fallback_count: result.escalateToHuman ? fallback_count + 1 : 0,
        model_used: result.modelUsed,
        contact_name,
      });
    } catch {
      res.json({
        reply: config.fallback_response,
        language_detected: lang,
        within_operating_hours: true,
        escalate_to_human: false,
        matched_sources: [],
        used_fallback: true,
        fallback_count: fallback_count + 1,
        model_used: 'fallback-response',
      });
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // MODULE 2: INTERACTIVE BUSINESS CATALOG
  // ═══════════════════════════════════════════════════════════════════════════
  router.get('/catalog/items', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const all = db.catalogItems || [];
    const { category, item_type, active_only, search } = req.query;

    let filtered = [...all];
    if (category && category !== 'ALL') {
      filtered = filtered.filter((i) => i.category === String(category));
    }
    if (item_type && item_type !== 'ALL') {
      filtered = filtered.filter((i) => i.item_type === String(item_type));
    }
    if (String(active_only) === 'true') {
      filtered = filtered.filter((i) => i.is_active);
    }
    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      filtered = filtered.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.category.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q)
      );
    }
    filtered.sort((a, b) => a.sort_order - b.sort_order);
    const categories = Array.from(new Set(all.map((i) => i.category))).sort();
    res.json({ items: filtered, categories, total: filtered.length });
  });

  router.post('/catalog/items', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const body = req.body || {};
    if (!body.name || String(body.name).trim().length < 2) {
      res.status(400).json({ error: 'Product or service name (min 2 chars) is required' });
      return;
    }
    const now = new Date().toISOString();
    const item: CatalogItemRecord = {
      id: uid('cat'),
      workspace_id: wsId,
      item_type: body.item_type === 'SERVICE' ? 'SERVICE' : 'PRODUCT',
      category: String(body.category || 'General').trim(),
      name: String(body.name).trim(),
      description: String(body.description || '').trim(),
      price_amount: body.price_amount !== undefined && body.price_amount !== null && body.price_amount !== '' ? Number(body.price_amount) : null,
      currency: String(body.currency || 'INR').toUpperCase().slice(0, 8),
      image_urls: Array.isArray(body.image_urls) ? body.image_urls.map(String) : [],
      brochure_url: body.brochure_url ? String(body.brochure_url) : null,
      brochure_filename: body.brochure_filename ? String(body.brochure_filename) : null,
      interactive_button_text: String(body.interactive_button_text || 'Enquire Now').slice(0, 24),
      sort_order: Number(body.sort_order || 0),
      is_active: body.is_active !== false,
      created_at: now,
      updated_at: now,
    };
    db.catalogItems = db.catalogItems || [];
    db.catalogItems.unshift(item);
    saveDb(wsId);
    res.status(201).json(item);
  });

  router.patch('/catalog/items/:id', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const item = (db.catalogItems || []).find((i) => i.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Catalog item not found' });
      return;
    }
    const b = req.body || {};
    if (b.item_type === 'PRODUCT' || b.item_type === 'SERVICE') item.item_type = b.item_type;
    if (typeof b.category === 'string' && b.category.trim()) item.category = b.category.trim();
    if (typeof b.name === 'string' && b.name.trim()) item.name = b.name.trim();
    if (typeof b.description === 'string') item.description = b.description.trim();
    if (b.price_amount !== undefined) {
      item.price_amount = b.price_amount === null || b.price_amount === '' ? null : Number(b.price_amount);
    }
    if (typeof b.currency === 'string' && b.currency.trim()) item.currency = b.currency.trim().toUpperCase();
    if (Array.isArray(b.image_urls)) item.image_urls = b.image_urls.map(String);
    if (b.brochure_url !== undefined) item.brochure_url = b.brochure_url || null;
    if (b.brochure_filename !== undefined) item.brochure_filename = b.brochure_filename || null;
    if (typeof b.interactive_button_text === 'string' && b.interactive_button_text.trim()) {
      item.interactive_button_text = b.interactive_button_text.trim().slice(0, 24);
    }
    if (typeof b.sort_order === 'number') item.sort_order = b.sort_order;
    if (typeof b.is_active === 'boolean') item.is_active = b.is_active;
    item.updated_at = new Date().toISOString();
    saveDb(wsId);
    res.json(item);
  });

  router.delete('/catalog/items/:id', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const list = db.catalogItems || [];
    const idx = list.findIndex((i) => i.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Catalog item not found' });
      return;
    }
    list.splice(idx, 1);
    saveDb(wsId);
    res.json({ ok: true, message: 'Catalog item deleted.' });
  });

  router.post('/catalog/upload', (req, res) => {
    const wsId = resolveWsId(req);
    const { filename, contentBase64, contentType } = req.body || {};
    if (!filename || !contentBase64) {
      res.status(400).json({ error: 'filename and contentBase64 are required' });
      return;
    }
    const cleanName = path.basename(String(filename));
    const ext = path.extname(cleanName).toLowerCase();
    if (!ALLOWED_UPLOAD_EXT.has(ext)) {
      res.status(400).json({ error: 'Only PNG, JPG, JPEG, WEBP, and PDF files are allowed' });
      return;
    }
    const base64Body = String(contentBase64).replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(base64Body, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      res.status(400).json({ error: 'Uploaded file must be between 1 byte and 5 MB' });
      return;
    }
    const wsDir = path.join(UPLOAD_ROOT, wsId);
    fs.mkdirSync(wsDir, { recursive: true });
    const storedName = `${uid('media')}${ext}`;
    fs.writeFileSync(path.join(wsDir, storedName), buffer);
    res.status(201).json({
      url: `/api/v1/catalog/media/${wsId}/${storedName}`,
      filename: cleanName,
      content_type: String(contentType || (ext === '.pdf' ? 'application/pdf' : `image/${ext.slice(1)}`)),
      size_bytes: buffer.length,
    });
  });

  router.get('/catalog/media/:workspaceId/:filename', (req, res) => {
    const { workspaceId, filename } = req.params;
    if (!/^[a-zA-Z0-9_-]{2,80}$/.test(workspaceId) || !/^[a-zA-Z0-9._-]+$/.test(filename)) {
      res.status(400).json({ error: 'Invalid media identifier' });
      return;
    }
    const filePath = path.join(UPLOAD_ROOT, workspaceId, path.basename(filename));
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Uploaded media not found' });
      return;
    }
    res.sendFile(filePath);
  });

  router.get('/catalog/preview', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const config = getOrInitChatbot(db, wsId);
    const activeItems = (db.catalogItems || []).filter((i) => i.is_active).sort((a, b) => a.sort_order - b.sort_order);
    const categories = Array.from(new Set(activeItems.map((i) => i.category)));
    res.json({
      profile: {
        business_name: db.businessName,
        business_address: config.business_address,
        google_maps_url: config.google_maps_url,
        website_url: config.website_url,
        social_links: config.social_links || {},
      },
      categories,
      items: activeItems,
      whatsapp_interactive_preview: buildInteractiveCatalogList(db),
    });
  });

  router.get('/catalog/interactive-list', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    res.json(buildInteractiveCatalogList(db, category));
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // MODULE 3: SMART LEAD QUALIFICATION & SCORING
  // ═══════════════════════════════════════════════════════════════════════════
  router.get('/leads/flows', (req, res) => {
    const db = getDb(resolveWsId(req));
    res.json(db.leadFlows || []);
  });

  router.post('/leads/flows', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const b = req.body || {};
    if (!b.name || !Array.isArray(b.questions) || b.questions.length === 0) {
      res.status(400).json({ error: 'Flow name and at least one question are required' });
      return;
    }
    const flows = (db.leadFlows = db.leadFlows || []);
    if (b.is_default) {
      flows.forEach((f) => {
        f.is_default = false;
      });
    }
    const now = new Date().toISOString();
    const defaultScoring = flows[0]?.scoring_rules || {
      require_timeline_or_intent_for_hot: true,
      min_answered_for_hot: 3,
      max_budget_only_score: 40,
      completion_bonus: 20,
      timeline_weights: { immediate: 35, 'this month': 25, '1-3 months': 15, exploring: 5 },
      high_intent_keywords: ['urgent', 'demo', 'visit', 'quote', 'ready', 'buy'],
      intent_keyword_bonus: 20,
      requirement_clarity_weight: 15,
      contact_time_weight: 10,
      budget_weight: 20,
    };
    const flow: LeadQualificationFlowRecord = {
      id: uid('lqf'),
      workspace_id: wsId,
      name: String(b.name).trim(),
      description: String(b.description || '').trim(),
      is_active: b.is_active !== false,
      is_default: Boolean(b.is_default),
      questions: b.questions,
      scoring_rules: b.scoring_rules || defaultScoring,
      hot_threshold: Number(b.hot_threshold ?? 75),
      warm_threshold: Number(b.warm_threshold ?? 45),
      notify_sales_on_hot: b.notify_sales_on_hot !== false,
      notify_emails: Array.isArray(b.notify_emails) ? b.notify_emails : [],
      created_at: now,
      updated_at: now,
    };
    flows.unshift(flow);
    saveDb(wsId);
    res.status(201).json(flow);
  });

  router.patch('/leads/flows/:id', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const flows = db.leadFlows || [];
    const flow = flows.find((f) => f.id === req.params.id);
    if (!flow) {
      res.status(404).json({ error: 'Qualification flow not found' });
      return;
    }
    const b = req.body || {};
    if (b.is_default === true) {
      flows.forEach((f) => {
        if (f.id !== flow.id) f.is_default = false;
      });
    }
    if (typeof b.name === 'string' && b.name.trim()) flow.name = b.name.trim();
    if (typeof b.description === 'string') flow.description = b.description.trim();
    if (typeof b.is_active === 'boolean') flow.is_active = b.is_active;
    if (typeof b.is_default === 'boolean') flow.is_default = b.is_default;
    if (Array.isArray(b.questions) && b.questions.length > 0) flow.questions = b.questions;
    if (b.scoring_rules) flow.scoring_rules = { ...flow.scoring_rules, ...b.scoring_rules };
    if (typeof b.hot_threshold === 'number') flow.hot_threshold = b.hot_threshold;
    if (typeof b.warm_threshold === 'number') flow.warm_threshold = b.warm_threshold;
    if (typeof b.notify_sales_on_hot === 'boolean') flow.notify_sales_on_hot = b.notify_sales_on_hot;
    if (Array.isArray(b.notify_emails)) flow.notify_emails = b.notify_emails;
    flow.updated_at = new Date().toISOString();
    saveDb(wsId);
    res.json(flow);
  });

  router.delete('/leads/flows/:id', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const flows = db.leadFlows || [];
    const idx = flows.findIndex((f) => f.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Qualification flow not found' });
      return;
    }
    flows.splice(idx, 1);
    saveDb(wsId);
    res.json({ ok: true, message: 'Qualification flow deleted.' });
  });

  function buildLeadDetail(db: VswMvpDatabase, lead: LeadScoreRecord) {
    const contact = db.contacts.find((c) => c.id === lead.contact_id && !c.deletedAt);
    const answers = (db.leadAnswers || []).filter((a) => a.contact_id === lead.contact_id);
    return {
      lead,
      contact_name: contact?.fullName || null,
      contact_phone: contact?.phoneE164 || contact?.phoneRaw || '-',
      contact_email: contact?.email || null,
      contact_tags: contact?.tags || [],
      answers,
    };
  }

  router.post('/leads/answers', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const b = req.body || {};
    if (!b.flow_id || !b.contact_id || !b.question_key || !b.answer_text) {
      res.status(400).json({ error: 'flow_id, contact_id, question_key, and answer_text are required' });
      return;
    }
    const flow = (db.leadFlows || []).find((f) => f.id === b.flow_id) || (db.leadFlows || [])[0];
    if (!flow) {
      res.status(404).json({ error: 'Qualification flow not found' });
      return;
    }
    const contact = db.contacts.find((c) => c.id === b.contact_id && !c.deletedAt);
    if (!contact) {
      res.status(404).json({ error: 'Contact not found' });
      return;
    }

    const now = new Date().toISOString();
    const answersList = (db.leadAnswers = db.leadAnswers || []);
    const existing = answersList.find(
      (a) => a.contact_id === contact.id && a.flow_id === flow.id && a.question_key === b.question_key
    );
    if (existing) {
      existing.answer_text = String(b.answer_text).trim();
      existing.answered_at = now;
    } else {
      answersList.push({
        id: uid('lqa'),
        workspace_id: wsId,
        flow_id: flow.id,
        contact_id: contact.id,
        conversation_id: b.conversation_id || null,
        question_key: String(b.question_key),
        question_text: String(b.question_text || b.question_key),
        input_type: String(b.input_type || 'TEXT'),
        answer_text: String(b.answer_text).trim(),
        answer_metadata: b.answer_metadata || {},
        answered_at: now,
      });
    }

    const contactAnswers = answersList.filter((a) => a.contact_id === contact.id && a.flow_id === flow.id);
    const evalRes = scoreLeadFromAnswers(flow, contactAnswers);

    const scores = (db.leadScores = db.leadScores || []);
    let scoreRec = scores.find((s) => s.contact_id === contact.id);
    if (!scoreRec) {
      scoreRec = {
        id: uid('lds'),
        workspace_id: wsId,
        contact_id: contact.id,
        flow_id: flow.id,
        conversation_id: b.conversation_id || null,
        score: evalRes.score,
        classification: evalRes.classification,
        completion_status: evalRes.completion_status,
        answered_count: evalRes.answered_count,
        total_questions: evalRes.total_questions,
        manual_status: evalRes.classification === 'HOT' ? 'QUALIFIED' : 'NEW',
        is_manual_override: false,
        score_breakdown: evalRes.breakdown,
        assigned_sales_user_id: contact.assignedOwnerId || null,
        sales_notified_at: evalRes.classification === 'HOT' ? now : null,
        last_evaluated_at: now,
        updated_at: now,
      };
      scores.unshift(scoreRec);
    } else {
      scoreRec.score = evalRes.score;
      if (!scoreRec.is_manual_override) {
        scoreRec.classification = evalRes.classification;
      }
      scoreRec.completion_status = evalRes.completion_status;
      scoreRec.answered_count = evalRes.answered_count;
      scoreRec.total_questions = evalRes.total_questions;
      scoreRec.score_breakdown = evalRes.breakdown;
      if (evalRes.classification === 'HOT' && !scoreRec.sales_notified_at && flow.notify_sales_on_hot) {
        scoreRec.sales_notified_at = now;
      }
      scoreRec.last_evaluated_at = now;
      scoreRec.updated_at = now;
    }

    if (evalRes.classification === 'HOT' && contact.leadStatus === 'NEW') {
      contact.leadStatus = 'QUALIFIED';
      contact.updatedAt = now;
    }

    saveDb(wsId);
    if (io && evalRes.classification === 'HOT') {
      io.to(`workspace:${wsId}`).emit('workspace:notification', {
        title: `Hot Lead Captured (${evalRes.score}/100)`,
        message: `${contact.fullName || contact.phoneE164} matched Hot lead criteria.`,
      });
    }
    res.status(201).json(buildLeadDetail(db, scoreRec));
  });

  router.get('/leads', (req, res) => {
    const db = getDb(resolveWsId(req));
    const allScores = db.leadScores || [];
    const { classification, completion_status, manual_status, search } = req.query;

    const detailsAll = allScores.map((s) => buildLeadDetail(db, s));
    let filtered = [...detailsAll];
    if (classification && classification !== 'ALL') {
      filtered = filtered.filter((d) => d.lead.classification === String(classification));
    }
    if (completion_status && completion_status !== 'ALL') {
      filtered = filtered.filter((d) => d.lead.completion_status === String(completion_status));
    }
    if (manual_status && manual_status !== 'ALL') {
      filtered = filtered.filter((d) => d.lead.manual_status === String(manual_status));
    }
    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      filtered = filtered.filter(
        (d) =>
          (d.contact_name || '').toLowerCase().includes(q) ||
          d.contact_phone.toLowerCase().includes(q) ||
          (d.contact_email || '').toLowerCase().includes(q)
      );
    }

    res.json({
      items: filtered,
      total: filtered.length,
      counts: {
        hot: detailsAll.filter((d) => d.lead.classification === 'HOT').length,
        warm: detailsAll.filter((d) => d.lead.classification === 'WARM').length,
        cold: detailsAll.filter((d) => d.lead.classification === 'COLD').length,
        incomplete: detailsAll.filter((d) => d.lead.completion_status === 'INCOMPLETE').length,
      },
    });
  });

  router.get('/leads/:contactId', (req, res) => {
    const db = getDb(resolveWsId(req));
    const scoreRec = (db.leadScores || []).find((s) => s.contact_id === req.params.contactId);
    if (!scoreRec) {
      res.status(404).json({ error: 'Lead record not found for this contact' });
      return;
    }
    res.json(buildLeadDetail(db, scoreRec));
  });

  router.patch('/leads/:contactId/status', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const scoreRec = (db.leadScores || []).find((s) => s.contact_id === req.params.contactId);
    if (!scoreRec) {
      res.status(404).json({ error: 'Lead record not found' });
      return;
    }
    const { classification, manual_status, assigned_sales_user_id } = req.body || {};
    const now = new Date().toISOString();
    if (classification === 'HOT' || classification === 'WARM' || classification === 'COLD') {
      scoreRec.classification = classification;
      scoreRec.is_manual_override = true;
    }
    if (
      manual_status === 'NEW' ||
      manual_status === 'QUALIFIED' ||
      manual_status === 'CONTACTED' ||
      manual_status === 'CONVERTED' ||
      manual_status === 'LOST'
    ) {
      scoreRec.manual_status = manual_status;
      const contact = db.contacts.find((c) => c.id === scoreRec.contact_id);
      if (contact) {
        contact.leadStatus = manual_status;
        contact.updatedAt = now;
      }
    }
    if (assigned_sales_user_id !== undefined) {
      scoreRec.assigned_sales_user_id = assigned_sales_user_id || null;
      const contact = db.contacts.find((c) => c.id === scoreRec.contact_id);
      if (contact) {
        contact.assignedOwnerId = assigned_sales_user_id || null;
        contact.updatedAt = now;
      }
    }
    scoreRec.updated_at = now;
    saveDb(wsId);
    res.json(buildLeadDetail(db, scoreRec));
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // MODULE 4: APPOINTMENT, DEMO & VISIT BOOKING
  // ═══════════════════════════════════════════════════════════════════════════
  router.get('/appointments/availability', (req, res) => {
    const db = getDb(resolveWsId(req));
    res.json(db.appointmentAvailability || []);
  });

  router.put('/appointments/availability', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const { days } = req.body || {};
    if (!Array.isArray(days) || days.length === 0) {
      res.status(400).json({ error: 'days array is required' });
      return;
    }
    db.appointmentAvailability = days.map((d: Partial<AppointmentAvailabilityRecord>, i: number) => ({
      id: d.id || `avail_${d.day_of_week ?? i}`,
      workspace_id: wsId,
      day_of_week: Number(d.day_of_week ?? i),
      start_time: String(d.start_time || '09:00'),
      end_time: String(d.end_time || '18:00'),
      slot_duration_minutes: Number(d.slot_duration_minutes || 30),
      buffer_minutes: Number(d.buffer_minutes || 0),
      max_bookings_per_slot: Number(d.max_bookings_per_slot || 1),
      allowed_types: Array.isArray(d.allowed_types) ? d.allowed_types : ['DEMO', 'CONSULTATION', 'SITE_VISIT'],
      is_active: d.is_active !== false,
    }));
    saveDb(wsId);
    res.json(db.appointmentAvailability);
  });

  router.get('/appointments/slots', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const scheduledDate = String(req.query.scheduled_date || new Date().toISOString().slice(0, 10));
    const appointmentType = req.query.appointment_type ? String(req.query.appointment_type) : null;
    const dayIdx = getWeekdayIndexMon0(scheduledDate);
    const avail = (db.appointmentAvailability || []).find((a) => a.day_of_week === dayIdx);

    if (!avail || !avail.is_active || (appointmentType && !avail.allowed_types.includes(appointmentType as AppointmentRecord['appointment_type']))) {
      res.json({ scheduled_date: scheduledDate, timezone: 'Asia/Kolkata', slots: [] });
      return;
    }

    const startMins = hhmmToMinutes(avail.start_time);
    const endMins = hhmmToMinutes(avail.end_time);
    const step = avail.slot_duration_minutes + avail.buffer_minutes;
    const activeBookings = (db.appointments || []).filter(
      (a) => a.scheduled_date === scheduledDate && (a.status === 'CONFIRMED' || a.status === 'RESCHEDULED')
    );

    const slots: Array<{ start_time: string; end_time: string; remaining_capacity: number; is_available: boolean }> = [];
    for (let t = startMins; t + avail.slot_duration_minutes <= endMins; t += Math.max(step, 10)) {
      const slotStart = minutesToHhmm(t);
      const slotEnd = minutesToHhmm(t + avail.slot_duration_minutes);
      const bookedCount = activeBookings.filter((b) => b.start_time === slotStart).length;
      const remaining = Math.max(0, avail.max_bookings_per_slot - bookedCount);
      slots.push({
        start_time: slotStart,
        end_time: slotEnd,
        remaining_capacity: remaining,
        is_available: remaining > 0,
      });
    }
    res.json({ scheduled_date: scheduledDate, timezone: 'Asia/Kolkata', slots });
  });

  router.get('/appointments', (req, res) => {
    const db = getDb(resolveWsId(req));
    let items = [...(db.appointments || [])];
    const { status, appointment_type, date_from, date_to } = req.query;
    if (status && status !== 'ALL') items = items.filter((a) => a.status === String(status));
    if (appointment_type && appointment_type !== 'ALL') {
      items = items.filter((a) => a.appointment_type === String(appointment_type));
    }
    if (date_from) items = items.filter((a) => a.scheduled_date >= String(date_from));
    if (date_to) items = items.filter((a) => a.scheduled_date <= String(date_to));
    items.sort((a, b) => `${a.scheduled_date}T${a.start_time}`.localeCompare(`${b.scheduled_date}T${b.start_time}`));
    res.json({ items, total: items.length });
  });

  router.post('/appointments', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const b = req.body || {};
    if (!b.customer_name || !b.customer_phone || !b.scheduled_date || !b.start_time) {
      res.status(400).json({ error: 'customer_name, customer_phone, scheduled_date, and start_time are required' });
      return;
    }

    const dayIdx = getWeekdayIndexMon0(String(b.scheduled_date));
    const avail = (db.appointmentAvailability || []).find((a) => a.day_of_week === dayIdx);
    const maxCap = avail?.max_bookings_per_slot ?? 1;
    const duration = avail?.slot_duration_minutes ?? 30;
    const activeSameSlot = (db.appointments || []).filter(
      (a) =>
        a.scheduled_date === b.scheduled_date &&
        a.start_time === b.start_time &&
        (a.status === 'CONFIRMED' || a.status === 'RESCHEDULED')
    );
    if (activeSameSlot.length >= maxCap) {
      res.status(409).json({
        error: `Time slot ${b.start_time} on ${b.scheduled_date} is already booked. Please pick another available slot.`,
        code: 'SLOT_DOUBLE_BOOKED',
      });
      return;
    }

    const norm = normalizePhoneE164(b.customer_phone, undefined, 'IN');
    const phone = norm.e164 || String(b.customer_phone).trim();
    const endTime = b.end_time || minutesToHhmm(hhmmToMinutes(String(b.start_time)) + duration);
    const now = new Date().toISOString();
    const appt: AppointmentRecord = {
      id: uid('apt'),
      workspace_id: wsId,
      contact_id: b.contact_id || null,
      conversation_id: b.conversation_id || null,
      assigned_staff_id: b.assigned_staff_id || null,
      assigned_staff_name: b.assigned_staff_name || 'Rahul Sharma',
      customer_name: String(b.customer_name).trim(),
      customer_phone: phone,
      appointment_type: b.appointment_type || 'DEMO',
      purpose: String(b.purpose || '').trim(),
      scheduled_date: String(b.scheduled_date),
      start_time: String(b.start_time),
      end_time: endTime,
      timezone: String(b.timezone || 'Asia/Kolkata'),
      status: 'CONFIRMED',
      booking_source: b.booking_source === 'WHATSAPP' ? 'WHATSAPP' : 'DASHBOARD',
      confirmation_sent_at: now,
      reminder_sent_at: null,
      staff_notified_at: now,
      notes: String(b.notes || ''),
      created_at: now,
      updated_at: now,
    };
    db.appointments = db.appointments || [];
    db.appointments.unshift(appt);
    saveDb(wsId);
    res.status(201).json(appt);
  });

  router.post('/appointments/:id/reschedule', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const appt = (db.appointments || []).find((a) => a.id === req.params.id);
    if (!appt) {
      res.status(404).json({ error: 'Appointment not found' });
      return;
    }
    const { scheduled_date, start_time, end_time, reason } = req.body || {};
    if (!scheduled_date || !start_time) {
      res.status(400).json({ error: 'scheduled_date and start_time are required' });
      return;
    }
    const dayIdx = getWeekdayIndexMon0(String(scheduled_date));
    const avail = (db.appointmentAvailability || []).find((a) => a.day_of_week === dayIdx);
    const maxCap = avail?.max_bookings_per_slot ?? 1;
    const duration = avail?.slot_duration_minutes ?? 30;
    const conflictCount = (db.appointments || []).filter(
      (a) =>
        a.id !== appt.id &&
        a.scheduled_date === scheduled_date &&
        a.start_time === start_time &&
        (a.status === 'CONFIRMED' || a.status === 'RESCHEDULED')
    ).length;
    if (conflictCount >= maxCap) {
      res.status(409).json({
        error: `Time slot ${start_time} on ${scheduled_date} is already booked.`,
        code: 'SLOT_DOUBLE_BOOKED',
      });
      return;
    }
    appt.scheduled_date = String(scheduled_date);
    appt.start_time = String(start_time);
    appt.end_time = end_time || minutesToHhmm(hhmmToMinutes(String(start_time)) + duration);
    appt.status = 'RESCHEDULED';
    if (reason) appt.notes = `${appt.notes ? `${appt.notes}\n` : ''}Rescheduled: ${reason}`;
    appt.updated_at = new Date().toISOString();
    saveDb(wsId);
    res.json(appt);
  });

  router.post('/appointments/:id/cancel', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const appt = (db.appointments || []).find((a) => a.id === req.params.id);
    if (!appt) {
      res.status(404).json({ error: 'Appointment not found' });
      return;
    }
    appt.status = 'CANCELLED';
    if (req.body?.reason) {
      appt.notes = `${appt.notes ? `${appt.notes}\n` : ''}Cancelled: ${req.body.reason}`;
    }
    appt.updated_at = new Date().toISOString();
    saveDb(wsId);
    res.json(appt);
  });

  router.post('/appointments/:id/reminder', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const appt = (db.appointments || []).find((a) => a.id === req.params.id);
    if (!appt) {
      res.status(404).json({ error: 'Appointment not found' });
      return;
    }
    const now = new Date().toISOString();
    appt.reminder_sent_at = now;
    appt.updated_at = now;
    saveDb(wsId);
    res.json(appt);
  });

  router.patch('/appointments/:id/status', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const appt = (db.appointments || []).find((a) => a.id === req.params.id);
    if (!appt) {
      res.status(404).json({ error: 'Appointment not found' });
      return;
    }
    if (req.body?.status) {
      appt.status = req.body.status;
      appt.updated_at = new Date().toISOString();
      saveDb(wsId);
    }
    res.json(appt);
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // MODULE 5: FOLLOW-UP AUTOMATION & RE-ENGAGEMENT
  // ═══════════════════════════════════════════════════════════════════════════
  router.get('/followups/sequences', (req, res) => {
    const db = getDb(resolveWsId(req));
    res.json(db.followUpSequences || []);
  });

  router.post('/followups/sequences', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const b = req.body || {};
    if (!b.name || !Array.isArray(b.steps) || b.steps.length === 0) {
      res.status(400).json({ error: 'Sequence name and at least one step are required' });
      return;
    }
    const now = new Date().toISOString();
    const seq: FollowUpSequenceRecord = {
      id: uid('fseq'),
      workspace_id: wsId,
      name: String(b.name).trim(),
      description: String(b.description || '').trim(),
      trigger_event: String(b.trigger_event || 'INCOMPLETE_ENQUIRY'),
      target_segment: String(b.target_segment || 'ALL'),
      steps: b.steps,
      respect_24h_window: b.respect_24h_window !== false,
      require_opt_in_outside_window: b.require_opt_in_outside_window !== false,
      is_active: b.is_active !== false,
      created_at: now,
      updated_at: now,
    };
    db.followUpSequences = db.followUpSequences || [];
    db.followUpSequences.unshift(seq);
    saveDb(wsId);
    res.status(201).json(seq);
  });

  router.patch('/followups/sequences/:id', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const seq = (db.followUpSequences || []).find((s) => s.id === req.params.id);
    if (!seq) {
      res.status(404).json({ error: 'Follow-up sequence not found' });
      return;
    }
    const b = req.body || {};
    if (typeof b.name === 'string' && b.name.trim()) seq.name = b.name.trim();
    if (typeof b.description === 'string') seq.description = b.description.trim();
    if (typeof b.trigger_event === 'string') seq.trigger_event = b.trigger_event;
    if (typeof b.target_segment === 'string') seq.target_segment = b.target_segment;
    if (Array.isArray(b.steps) && b.steps.length > 0) seq.steps = b.steps;
    if (typeof b.respect_24h_window === 'boolean') seq.respect_24h_window = b.respect_24h_window;
    if (typeof b.require_opt_in_outside_window === 'boolean') {
      seq.require_opt_in_outside_window = b.require_opt_in_outside_window;
    }
    if (typeof b.is_active === 'boolean') seq.is_active = b.is_active;
    seq.updated_at = new Date().toISOString();
    saveDb(wsId);
    res.json(seq);
  });

  router.delete('/followups/sequences/:id', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const list = db.followUpSequences || [];
    const idx = list.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Follow-up sequence not found' });
      return;
    }
    list.splice(idx, 1);
    saveDb(wsId);
    res.json({ ok: true, message: 'Follow-up sequence deleted.' });
  });

  function evaluateAndExecuteTask(db: VswMvpDatabase, task: FollowUpTaskRecord) {
    const now = new Date().toISOString();
    const contact = db.contacts.find((c) => c.id === task.contact_id && !c.deletedAt);
    const isSuppressed =
      !contact ||
      contact.isSuppressed ||
      contact.consentStatus === 'WITHDRAWN' ||
      (contact.phoneE164 && db.suppressionList.some((s) => s.phoneE164 === contact.phoneE164));

    if (isSuppressed) {
      task.status = 'SKIPPED_SUPPRESSED';
      task.error_reason = 'Contact is suppressed or opted out (STOP).';
      task.updated_at = now;
      return task;
    }

    const lastInboundMs = contact.lastInboundAt ? new Date(contact.lastInboundAt).getTime() : 0;
    const within24h = lastInboundMs > 0 && Date.now() - lastInboundMs <= 24 * 3600 * 1000;
    const hasVerifiedConsent = contact.consentStatus === 'VERIFIED';
    const hasApprovedTemplate = Boolean(
      task.template_id && db.templates.some((t) => t.id === task.template_id && t.approvalStatus === 'APPROVED')
    );

    if (!within24h && (!hasVerifiedConsent || !hasApprovedTemplate)) {
      task.status = 'SKIPPED_NO_CONSENT';
      task.error_reason = !hasVerifiedConsent
        ? 'Outside 24h customer care window without verified WhatsApp opt-in consent.'
        : 'Outside 24h customer care window without an approved WhatsApp template.';
      task.updated_at = now;
      return task;
    }

    task.status = 'SENT';
    task.completed_at = now;
    task.error_reason = null;
    task.updated_at = now;
    return task;
  }

  router.get('/followups/tasks', (req, res) => {
    const db = getDb(resolveWsId(req));
    const all = db.followUpTasks || [];
    let filtered = [...all];
    if (req.query.status && req.query.status !== 'ALL') {
      filtered = filtered.filter((t) => t.status === String(req.query.status));
    }
    if (req.query.contact_id) {
      filtered = filtered.filter((t) => t.contact_id === String(req.query.contact_id));
    }
    res.json({
      items: filtered,
      total: filtered.length,
      counts: {
        pending: all.filter((t) => t.status === 'PENDING').length,
        sent: all.filter((t) => t.status === 'SENT').length,
        completed: all.filter((t) => t.status === 'COMPLETED').length,
        skipped: all.filter((t) => t.status === 'SKIPPED_SUPPRESSED' || t.status === 'SKIPPED_NO_CONSENT').length,
      },
    });
  });

  router.post('/followups/tasks', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const b = req.body || {};
    if (!b.contact_id || !b.title || !b.due_at) {
      res.status(400).json({ error: 'contact_id, title, and due_at are required' });
      return;
    }
    const contact = db.contacts.find((c) => c.id === b.contact_id && !c.deletedAt);
    if (!contact) {
      res.status(404).json({ error: 'Contact not found' });
      return;
    }
    const now = new Date().toISOString();
    const task: FollowUpTaskRecord = {
      id: uid('ftsk'),
      workspace_id: wsId,
      sequence_id: b.sequence_id || null,
      contact_id: contact.id,
      contact_name: contact.fullName,
      contact_phone: contact.phoneE164 || contact.phoneRaw,
      assigned_user_id: b.assigned_user_id || null,
      template_id: b.template_id || null,
      title: String(b.title).trim(),
      step_order: 1,
      status: 'PENDING',
      due_at: String(b.due_at),
      completed_at: null,
      message_body: String(b.message_body || ''),
      delivery_mode: String(b.delivery_mode || 'AUTO'),
      error_reason: null,
      created_at: now,
      updated_at: now,
    };
    db.followUpTasks = db.followUpTasks || [];
    db.followUpTasks.unshift(task);
    saveDb(wsId);
    res.status(201).json(task);
  });

  router.patch('/followups/tasks/:id', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const task = (db.followUpTasks || []).find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Follow-up task not found' });
      return;
    }
    const b = req.body || {};
    const now = new Date().toISOString();
    if (b.status) {
      task.status = b.status;
      if (b.status === 'COMPLETED' || b.status === 'SENT') {
        task.completed_at = now;
      }
    }
    if (b.assigned_user_id !== undefined) task.assigned_user_id = b.assigned_user_id || null;
    if (b.due_at) task.due_at = String(b.due_at);
    if (typeof b.message_body === 'string') task.message_body = b.message_body;
    task.updated_at = now;
    saveDb(wsId);
    res.json(task);
  });

  router.post('/followups/tasks/:id/execute', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const task = (db.followUpTasks || []).find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Follow-up task not found' });
      return;
    }
    evaluateAndExecuteTask(db, task);
    saveDb(wsId);
    res.json(task);
  });

  router.post('/followups/tasks/process-due', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const all = (db.followUpTasks = db.followUpTasks || []);
    const nowMs = Date.now();
    for (const task of all) {
      if (task.status === 'PENDING' && new Date(task.due_at).getTime() <= nowMs) {
        evaluateAndExecuteTask(db, task);
      }
    }
    saveDb(wsId);
    res.json({
      items: all,
      total: all.length,
      counts: {
        pending: all.filter((t) => t.status === 'PENDING').length,
        sent: all.filter((t) => t.status === 'SENT').length,
        completed: all.filter((t) => t.status === 'COMPLETED').length,
        skipped: all.filter((t) => t.status === 'SKIPPED_SUPPRESSED' || t.status === 'SKIPPED_NO_CONSENT').length,
      },
    });
  });

  router.post('/followups/reengagement', (req, res) => {
    const wsId = resolveWsId(req);
    const db = getDb(wsId);
    const { segment = 'ALL_OPTED_IN', tag, template_id, sequence_id, message_preview } = req.body || {};
    const template = db.templates.find((t) => t.id === template_id);
    if (!template || template.approvalStatus !== 'APPROVED') {
      res.status(400).json({ error: 'An APPROVED WhatsApp template is required for outbound re-engagement' });
      return;
    }

    const scoreMap = new Map<string, LeadScoreRecord>();
    for (const s of db.leadScores || []) scoreMap.set(s.contact_id, s);

    let targets: Contact[] = db.contacts.filter((c) => !c.deletedAt && c.formatStatus === 'VALID');
    if (segment === 'COLD_LEADS') {
      targets = targets.filter((c) => scoreMap.get(c.id)?.classification === 'COLD');
    } else if (segment === 'WARM_LEADS') {
      targets = targets.filter((c) => scoreMap.get(c.id)?.classification === 'WARM');
    } else if (segment === 'INCOMPLETE_ENQUIRIES') {
      targets = targets.filter((c) => scoreMap.get(c.id)?.completion_status === 'INCOMPLETE');
    } else if (segment === 'TAG' && tag) {
      const tagLower = String(tag).toLowerCase();
      targets = targets.filter((c) => (c.tags || []).some((t) => t.toLowerCase() === tagLower));
    }

    let queued_count = 0;
    let skipped_suppressed_count = 0;
    let skipped_no_consent_count = 0;
    const created: FollowUpTaskRecord[] = [];
    const now = new Date().toISOString();
    db.followUpTasks = db.followUpTasks || [];

    for (const c of targets) {
      if (c.isSuppressed || c.consentStatus === 'WITHDRAWN') {
        skipped_suppressed_count++;
        continue;
      }
      if (c.consentStatus !== 'VERIFIED') {
        skipped_no_consent_count++;
        continue;
      }
      const task: FollowUpTaskRecord = {
        id: uid('ftsk'),
        workspace_id: wsId,
        sequence_id: sequence_id || null,
        contact_id: c.id,
        contact_name: c.fullName,
        contact_phone: c.phoneE164 || c.phoneRaw,
        assigned_user_id: c.assignedOwnerId || null,
        template_id: template.id,
        title: `Re-engagement · ${template.name}`,
        step_order: 1,
        status: 'SENT',
        due_at: now,
        completed_at: now,
        message_body: message_preview || template.bodyText.replace('{{1}}', c.fullName?.split(' ')[0] || 'there'),
        delivery_mode: 'APPROVED_TEMPLATE',
        error_reason: null,
        created_at: now,
        updated_at: now,
      };
      db.followUpTasks.unshift(task);
      created.push(task);
      queued_count++;
    }

    saveDb(wsId);
    res.json({
      queued_count,
      skipped_suppressed_count,
      skipped_no_consent_count,
      tasks: created,
    });
  });

  return router;
}
