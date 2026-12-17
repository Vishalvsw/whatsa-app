import type { GoogleGenAI } from '@google/genai';
import type { Campaign, Contact, ContactImport, KnowledgeDocument } from './types';

async function getGeminiSdk(): Promise<{
  ai: GoogleGenAI;
  Type: typeof import('@google/genai').Type;
} | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  const { GoogleGenAI: GoogleGenAICtor, Type } = await import('@google/genai');
  return {
    ai: new GoogleGenAICtor({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    }),
    Type,
  };
}

export interface RealMvpMetrics {
  businessName: string;
  contacts: {
    total: number;
    validFormat: number;
    invalidFormat: number;
    verifiedConsentEligible: number;
    suppressed: number;
  };
  latestImport: {
    fileName: string;
    totalRows: number;
    validRows: number;
    invalidRows: number;
    duplicateRows: number;
  } | null;
  recentCampaigns: Array<{
    name: string;
    status: string;
    eligibleCount: number;
    deliveredCount: number;
    readCount: number;
    failedCount: number;
  }>;
}

export function buildMvpMetrics(
  businessName: string,
  contacts: Contact[],
  imports: ContactImport[],
  campaigns: Campaign[]
): RealMvpMetrics {
  const active = contacts.filter((c) => !c.deletedAt);
  const latest = imports[0] ?? null;
  return {
    businessName,
    contacts: {
      total: active.length,
      validFormat: active.filter((c) => c.formatStatus === 'VALID').length,
      invalidFormat: active.filter((c) => c.formatStatus === 'INVALID').length,
      verifiedConsentEligible: active.filter(
        (c) => c.formatStatus === 'VALID' && c.consentStatus === 'VERIFIED' && !c.isSuppressed
      ).length,
      suppressed: active.filter((c) => c.isSuppressed).length,
    },
    latestImport: latest
      ? {
          fileName: latest.fileName,
          totalRows: latest.totalRows,
          validRows: latest.validRows,
          invalidRows: latest.invalidRows,
          duplicateRows: latest.duplicateRows,
        }
      : null,
    recentCampaigns: campaigns.slice(0, 5).map((c) => ({
      name: c.name,
      status: c.status,
      eligibleCount: c.eligibleCount,
      deliveredCount: c.deliveredCount,
      readCount: c.readCount,
      failedCount: c.failedCount,
    })),
  };
}

const FALLBACK_TEMPLATES: Record<string, string> = {
  en: 'Hi {{1}}, welcome to VSW Retail Hub! Enjoy our latest updates for {{2}}. Reply STOP anytime to opt out.',
  hi: 'नमस्ते {{1}}, VSW Retail Hub में आपका स्वागत है! {{2}} के लिए विशेष ऑफर देखें। बंद करने के लिए STOP लिखें।',
  kn: 'ನಮಸ್ಕಾರ {{1}}, VSW Retail Hub ಗೆ ಸ್ವಾಗತ! {{2}} ಗಾಗಿ ವಿಶೇಷ ಕೊಡುಗೆಗಳು. ನಿಲ್ಲಿಸಲು STOP ಎಂದು ಕಳುಹಿಸಿ.',
  mr: 'नमस्कार {{1}}, VSW Retail Hub मध्ये आपले स्वागत आहे! {{2}} साठी खास ऑफर. थांबवण्यासाठी STOP लिहा.',
};

export async function runMvpCampaignAssistant(params: {
  prompt: string;
  targetLanguage: 'en' | 'hi' | 'kn' | 'mr';
  tone: 'professional' | 'friendly' | 'concise';
  metrics: RealMvpMetrics;
}) {
  const { prompt, targetLanguage, tone, metrics } = params;
  const qLower = prompt.toLowerCase();
  let lang = targetLanguage;
  if (qLower.includes('kannada')) lang = 'kn';
  else if (qLower.includes('hindi')) lang = 'hi';
  else if (qLower.includes('marathi')) lang = 'mr';

  const wantsDraft = ['template', 'draft', 'welcome', 'translate', 'offer', 'promo', 'kannada', 'hindi', 'marathi'].some(
    (w) => qLower.includes(w)
  );

  const gemini = await getGeminiSdk();
  if (gemini) {
    try {
      const { ai, Type } = gemini;
      const systemInstruction = `You are the VSW AI WhatsApp Campaign Assistant.
STRICT RULES:
1. Cite ONLY the real JSON metrics provided. Never invent delivery numbers or consent.
2. You prepare drafts for human review—never claim a campaign was launched.
3. Support English, Hindi, Kannada, and Marathi cleanly.

Real Metrics:
${JSON.stringify(metrics, null, 2)}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Language: ${lang}. Tone: ${tone}. Request: ${prompt}`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              includeDraftTemplate: { type: Type.BOOLEAN },
              templateName: { type: Type.STRING },
              category: { type: Type.STRING },
              bodyText: { type: Type.STRING },
              footerText: { type: Type.STRING },
            },
            required: ['reply', 'includeDraftTemplate'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        reply?: string;
        includeDraftTemplate?: boolean;
        templateName?: string;
        category?: string;
        bodyText?: string;
        footerText?: string;
      };

      const suggestedTemplate =
        parsed.includeDraftTemplate && parsed.bodyText
          ? {
              name: parsed.templateName || `ai_draft_${lang}`,
              language: lang,
              category: parsed.category === 'UTILITY' ? 'UTILITY' : 'MARKETING',
              bodyText: parsed.bodyText,
              footerText: parsed.footerText || 'Reply STOP anytime to opt out.',
            }
          : null;

      return {
        reply: parsed.reply || 'Done.',
        suggestedTemplate,
        modelUsed: 'gemini-4-hydrogen',
      };
    } catch {
      // Fall through cleanly to deterministic grounded template when Gemini is temporarily unavailable
    }
  }

  // Deterministic fallback when GEMINI_API_KEY is unset
  if (wantsDraft) {
    const bodyText = FALLBACK_TEMPLATES[lang] || FALLBACK_TEMPLATES.en;
    return {
      reply: `Prepared a ${tone} WhatsApp template draft in '${lang}'. Review and save it as a Draft Template before launching.`,
      suggestedTemplate: {
        name: `ai_draft_${lang}`,
        language: lang,
        category: 'MARKETING',
        bodyText,
        footerText: 'Reply STOP anytime to opt out.',
      },
      modelUsed: 'vsw-deterministic-grounded',
    };
  }

  const imp = metrics.latestImport;
  const reply = [
    `Workspace Summary for ${metrics.businessName}:`,
    `- Total contacts: ${metrics.contacts.total} (${metrics.contacts.validFormat} valid E.164, ${metrics.contacts.invalidFormat} invalid)`,
    `- Verified-consent eligible: ${metrics.contacts.verifiedConsentEligible} | Suppressed: ${metrics.contacts.suppressed}`,
    imp
      ? `- Latest import '${imp.fileName}': ${imp.validRows} valid, ${imp.invalidRows} invalid, ${imp.duplicateRows} duplicates.`
      : '- No imports recorded yet.',
    `- Campaigns tracked: ${metrics.recentCampaigns.length}`,
  ].join('\n');

  return {
    reply,
    suggestedTemplate: null,
    modelUsed: 'vsw-deterministic-grounded',
  };
}

export async function runMvpSupportReply(params: {
  customerMessage: string;
  knowledgeDocuments: KnowledgeDocument[];
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
}) {
  const msg = params.customerMessage.trim();
  const lower = msg.toLowerCase();

  if (['agent', 'human', 'manager', 'refund', 'complaint', 'discount', 'concession', 'waiver'].some((k) => lower.includes(k))) {
    return {
      reply: 'Connecting you with a human support specialist now. Our team will assist you shortly.',
      escalateToHuman: true,
      matchedDocuments: [] as string[],
      modelUsed: 'rule-escalation',
    };
  }

  const tokens = lower
    .split(/\s+/)
    .map((t) => t.replace(/[?!.,'"]/g, ''))
    .filter((t) => t.length > 2);

  const matched = params.knowledgeDocuments.filter((doc) => {
    const hay = `${doc.title} ${doc.contentText}`.toLowerCase();
    return tokens.some((tok) => hay.includes(tok));
  });

  if (matched.length === 0) {
    return {
      reply:
        'I want to make sure you receive accurate information. Escalating your question to a human team member.',
      escalateToHuman: true,
      matchedDocuments: [] as string[],
      modelUsed: 'grounded-safety-guard',
    };
  }

  const kbContext = matched.map((d) => `${d.title}: ${d.contentText}`).join('\n');
  const historyTranscript = (params.history || [])
    .slice(-6)
    .map((h) => `${h.role === 'user' ? 'Customer' : 'Assistant'}: ${h.text}`)
    .join('\n');

  const gemini = await getGeminiSdk();
  if (gemini) {
    try {
      const { ai } = gemini;
      const promptWithHistory = historyTranscript
        ? `Recent conversation:\n${historyTranscript}\n\nLatest customer message:\n${msg}`
        : msg;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: promptWithHistory,
        config: {
          systemInstruction: `Answer the customer concisely using ONLY these approved business facts. Never invent prices or policies:\n${kbContext}`,
        },
      });
      return {
        reply: response.text || matched[0].contentText,
        escalateToHuman: false,
        matchedDocuments: matched.map((d) => d.title),
        modelUsed: 'gemini-4-hydrogen',
      };
    } catch {
      // Fall through cleanly to deterministic grounded response when Gemini returns 503/429
    }
  }

  return {
    reply: `${matched[0].title}: ${matched[0].contentText}`,
    escalateToHuman: false,
    matchedDocuments: matched.map((d) => d.title),
    modelUsed: 'vsw-deterministic-grounded',
  };
}
