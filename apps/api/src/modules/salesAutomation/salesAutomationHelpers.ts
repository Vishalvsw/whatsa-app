import { uid, type VswMvpDatabase } from '../../../../../server/store';
import type {
  AppointmentRecord,
  CatalogItemRecord,
  ChatbotConfigRecord,
  LeadQualificationAnswerRecord,
  LeadQualificationFlowRecord,
} from '../../../../../server/types';

export function getOrInitChatbot(db: VswMvpDatabase, wsId: string): ChatbotConfigRecord {
  if (!db.chatbotConfig) {
    const now = new Date().toISOString();
    db.chatbotConfig = {
      id: uid('bot'),
      workspace_id: wsId,
      enabled: true,
      welcome_message: `Namaste! Welcome to ${db.businessName}. How can I help you today?`,
      away_message: `Thanks for contacting ${db.businessName}. Our team is currently offline and will reply shortly.`,
      fallback_response:
        'Could you please share more details or type AGENT to speak with a specialist?',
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

export function isWithinOperatingHours(config: ChatbotConfigRecord): boolean {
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
    const weekdayRaw = (parts.find((p) => p.type === 'weekday')?.value || 'Mon')
      .toLowerCase()
      .slice(0, 3);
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

export function detectLanguage(text: string, supported: string[]): 'en' | 'hi' | 'hinglish' {
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  if (hasDevanagari && supported.includes('hi')) return 'hi';
  const lower = text.toLowerCase();
  const hinglishWords = [
    'kya',
    'kaise',
    'kitna',
    'kab',
    'batao',
    'bataiye',
    'chahiye',
    'hain',
    'hai',
    'bhai',
    'namaste',
    'milega',
    'bhejo',
    'karna',
  ];
  if (
    hinglishWords.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower)) &&
    supported.includes('hinglish')
  ) {
    return 'hinglish';
  }
  return supported.includes('en')
    ? 'en'
    : ((supported[0] as 'en' | 'hi' | 'hinglish') || 'en');
}

export function buildInteractiveCatalogList(db: VswMvpDatabase, category?: string) {
  const items = (db.catalogItems || []).filter(
    (item) => item.is_active && (!category || category === 'ALL' || item.category === category)
  );
  const grouped = new Map<string, CatalogItemRecord[]>();
  for (const item of items) {
    const arr = grouped.get(item.category) || [];
    arr.push(item);
    grouped.set(item.category, arr);
  }
  const sections = Array.from(grouped.entries())
    .slice(0, 10)
    .map(([catName, catItems]) => ({
      title: catName.slice(0, 24),
      rows: catItems.slice(0, 10).map((it) => ({
        id: `catalog_${it.id}`,
        title: it.name.slice(0, 24),
        description: `${
          it.price_amount != null ? `${it.currency} ${it.price_amount} · ` : ''
        }${it.description}`.slice(0, 72),
      })),
    }));
  return {
    type: 'interactive',
    interactive: {
      type: 'list',
      header: { type: 'text', text: `${db.businessName} Catalog`.slice(0, 60) },
      body: {
        text: 'Browse our products and services below and tap an item to enquire or book.',
      },
      footer: { text: 'Reply AGENT anytime for human support' },
      action: { button: 'View Catalog', sections },
    },
  };
}

export function scoreLeadFromAnswers(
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

  const timelineVal = (
    answerMap.get('purchase_timeline') ||
    answerMap.get('timeline') ||
    ''
  ).toLowerCase();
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
  const hasHighIntentKw = (rules.high_intent_keywords || []).some((kw) =>
    combinedText.includes(kw.toLowerCase())
  );
  const intentScore = hasHighIntentKw ? rules.intent_keyword_bonus : 0;
  const requirementScore =
    reqVal.length >= 12
      ? rules.requirement_clarity_weight
      : reqVal.length > 0
        ? Math.round(rules.requirement_clarity_weight / 2)
        : 0;
  const contactTimeScore = contactTimeVal ? rules.contact_time_weight : 0;
  const budgetScore = budgetVal ? rules.budget_weight : 0;

  const answeredCount = answers.length;
  const totalQuestions = Math.max(flow.questions.length, 1);
  const requiredKeys = flow.questions
    .filter((q) => q.required)
    .map((q) => q.field_key.toLowerCase());
  const allRequiredAnswered = requiredKeys.every((k) => Boolean(answerMap.get(k)));
  const completionStatus: 'COMPLETE' | 'INCOMPLETE' =
    allRequiredAnswered || answeredCount >= totalQuestions ? 'COMPLETE' : 'INCOMPLETE';
  const completionBonus = completionStatus === 'COMPLETE' ? rules.completion_bonus : 0;

  let rawScore =
    timelineScore + intentScore + requirementScore + contactTimeScore + budgetScore + completionBonus;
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
        ? {
            cap_reason:
              'Budget response alone is capped below Hot/Warm without timeline or clear requirement.',
          }
        : {}),
    },
  };
}

export function getWeekdayIndexMon0(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const jsDay = dt.getUTCDay();
  return jsDay === 0 ? 6 : jsDay - 1;
}

export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToHhmm(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getOpenSlotsForDate(
  db: VswMvpDatabase,
  scheduledDate: string,
  appointmentType?: AppointmentRecord['appointment_type'] | null
): Array<{ start_time: string; end_time: string; remaining_capacity: number; is_available: boolean }> {
  const dayIdx = getWeekdayIndexMon0(scheduledDate);
  const avail = (db.appointmentAvailability || []).find((a) => a.day_of_week === dayIdx);
  if (
    !avail ||
    !avail.is_active ||
    (appointmentType && !avail.allowed_types.includes(appointmentType))
  ) {
    return [];
  }

  const startMins = hhmmToMinutes(avail.start_time);
  const endMins = hhmmToMinutes(avail.end_time);
  const step = Math.max(avail.slot_duration_minutes + avail.buffer_minutes, 10);
  const activeBookings = (db.appointments || []).filter(
    (a) =>
      a.scheduled_date === scheduledDate &&
      (a.status === 'CONFIRMED' || a.status === 'RESCHEDULED')
  );

  const slots: Array<{
    start_time: string;
    end_time: string;
    remaining_capacity: number;
    is_available: boolean;
  }> = [];

  for (let t = startMins; t + avail.slot_duration_minutes <= endMins; t += step) {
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
  return slots;
}

export function ensureDefaultAvailability(db: VswMvpDatabase, wsId: string) {
  if (!db.appointmentAvailability || db.appointmentAvailability.length === 0) {
    db.appointmentAvailability = Array.from({ length: 7 }, (_, dow) => ({
      id: uid('avail'),
      workspace_id: wsId,
      day_of_week: dow,
      start_time: '09:30',
      end_time: '18:00',
      slot_duration_minutes: 30,
      buffer_minutes: 0,
      max_bookings_per_slot: 1,
      allowed_types: ['DEMO', 'CONSULTATION', 'SITE_VISIT'],
      is_active: dow < 6,
    }));
  }
  return db.appointmentAvailability;
}

export function ensureDefaultLeadFlow(
  db: VswMvpDatabase,
  wsId: string
): LeadQualificationFlowRecord {
  db.leadFlows = db.leadFlows || [];
  const existing = db.leadFlows.find((f) => f.is_active && f.is_default) || db.leadFlows.find((f) => f.is_active);
  if (existing) return existing;

  const now = new Date().toISOString();
  const created: LeadQualificationFlowRecord = {
    id: uid('lqf'),
    workspace_id: wsId,
    name: 'Standard Sales Qualification Flow',
    description: 'Captures product interest, requirement, budget, timeline, and preferred contact time.',
    is_active: true,
    is_default: true,
    questions: [
      {
        id: 'q_product_interest',
        order: 1,
        field_key: 'product_interest',
        prompt: 'What product or service are you interested in?',
        input_type: 'LIST',
        options: ['WhatsApp AI Automation', 'CRM & Follow-ups', 'Full Sales Suite', 'Custom Service'],
        required: true,
      },
      {
        id: 'q_requirement',
        order: 2,
        field_key: 'requirement',
        prompt: 'Could you briefly describe your requirement or goal?',
        input_type: 'TEXT',
        options: [],
        required: true,
      },
      {
        id: 'q_budget',
        order: 3,
        field_key: 'budget',
        prompt: 'What is your approximate budget?',
        input_type: 'CHOICE',
        options: ['Under Rs 10,000', 'Rs 10,000 - 50,000', 'Rs 50,000 - 2,00,000', 'Above Rs 2,00,000'],
        required: false,
      },
      {
        id: 'q_timeline',
        order: 4,
        field_key: 'purchase_timeline',
        prompt: 'When are you planning to purchase or get started?',
        input_type: 'BUTTON',
        options: ['Immediate', 'This Month', '1-3 Months', 'Exploring'],
        required: true,
      },
      {
        id: 'q_contact_time',
        order: 5,
        field_key: 'preferred_contact_time',
        prompt: 'What is your preferred contact time for a quick call or demo?',
        input_type: 'BUTTON',
        options: ['Morning (10-1)', 'Afternoon (2-5)', 'Evening (5-8)'],
        required: true,
      },
    ],
    scoring_rules: {
      require_timeline_or_intent_for_hot: true,
      min_answered_for_hot: 3,
      max_budget_only_score: 40,
      completion_bonus: 20,
      timeline_weights: { immediate: 25, 'this month': 20, '1-3 months': 10, exploring: 0 },
      high_intent_keywords: ['urgent', 'demo', 'buy', 'ready', 'quote', 'book'],
      intent_keyword_bonus: 20,
      requirement_clarity_weight: 15,
      contact_time_weight: 10,
      budget_weight: 20,
    },
    hot_threshold: 75,
    warm_threshold: 45,
    notify_sales_on_hot: true,
    notify_emails: [],
    created_at: now,
    updated_at: now,
  };
  db.leadFlows.unshift(created);
  return created;
}
