import React, { useEffect, useState } from 'react';
import { BookOpen, MessageCircle, Plus, Send, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { KnowledgeDocItem } from '../types';

interface SuggestedTemplate {
  name: string;
  language: 'en' | 'hi' | 'kn' | 'mr';
  category: 'MARKETING' | 'UTILITY';
  bodyText: string;
  footerText: string;
}

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
  suggestedTemplate?: SuggestedTemplate | null;
  modelUsed?: string;
}

export function AiAssistantView({ onNotify }: { onNotify: (m: string) => void }) {
  const [subTab, setSubTab] = useState<'campaign' | 'support'>('campaign');

  // Campaign Assistant state
  const [prompt, setPrompt] = useState('');
  const [language, setLanguage] = useState<'en' | 'hi' | 'kn' | 'mr'>('en');
  const [tone, setTone] = useState<'professional' | 'friendly' | 'concise'>('professional');
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      role: 'assistant',
      text: 'Ask me to analyze your real contact & campaign metrics or draft a multilingual WhatsApp template in English, Hindi, Kannada, or Marathi.',
    },
  ]);
  const [chatLoading, setChatLoading] = useState(false);

  // Support FAQ & Knowledge state
  const [docs, setDocs] = useState<KnowledgeDocItem[]>([]);
  const [customerMessage, setCustomerMessage] = useState('What are your Bengaluru showroom hours?');
  const [phoneRaw, setPhoneRaw] = useState('+919845011223');
  const [supportResult, setSupportResult] = useState<{
    reply: string;
    escalateToHuman: boolean;
    optOutTriggered: boolean;
    matchedDocuments: string[];
    modelUsed: string;
  } | null>(null);
  const [supportLoading, setSupportLoading] = useState(false);

  const [kbTitle, setKbTitle] = useState('');
  const [kbType, setKbType] = useState<'FAQ' | 'CATALOGUE' | 'POLICY'>('FAQ');
  const [kbContent, setKbContent] = useState('');

  async function loadKnowledge() {
    try {
      const list = await apiFetch<KnowledgeDocItem[]>('/api/v1/ai/knowledge');
      setDocs(list);
    } catch {
      // Ignore load error
    }
  }

  useEffect(() => {
    loadKnowledge();
  }, []);

  async function handleAskCampaign(customPrompt?: string) {
    const q = (customPrompt ?? prompt).trim();
    if (!q) return;
    setTurns((prev) => [...prev, { role: 'user', text: q }]);
    if (!customPrompt) setPrompt('');
    setChatLoading(true);
    try {
      const res = await apiFetch<{
        reply: string;
        suggestedTemplate: SuggestedTemplate | null;
        modelUsed: string;
      }>('/api/v1/ai/campaign-chat', {
        method: 'POST',
        body: JSON.stringify({ prompt: q, targetLanguage: language, tone }),
      });
      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.reply,
          suggestedTemplate: res.suggestedTemplate,
          modelUsed: res.modelUsed,
        },
      ]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'AI assistant error');
    } finally {
      setChatLoading(false);
    }
  }

  async function handleSaveTemplate(tpl: SuggestedTemplate) {
    try {
      await apiFetch('/api/v1/templates', {
        method: 'POST',
        body: JSON.stringify({
          name: `${tpl.name}_${Date.now().toString().slice(-3)}`,
          category: tpl.category,
          language: tpl.language,
          brandColor: '#16a34a',
          headerText: 'VSW Retail Hub',
          bodyText: tpl.bodyText,
          footerText: tpl.footerText,
          ctaText: '',
          ctaUrl: '',
        }),
      });
      onNotify('Saved AI draft into Templates.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save template');
    }
  }

  async function handleSupportTest(e: React.FormEvent) {
    e.preventDefault();
    if (!customerMessage.trim()) return;
    setSupportLoading(true);
    try {
      const res = await apiFetch<{
        reply: string;
        escalateToHuman: boolean;
        optOutTriggered: boolean;
        matchedDocuments: string[];
        modelUsed: string;
      }>('/api/v1/ai/support-test', {
        method: 'POST',
        body: JSON.stringify({ customerMessage, phoneRaw }),
      });
      setSupportResult(res);
      if (res.optOutTriggered) {
        onNotify('Opt-out keyword detected: contact suppressed.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Support test failed');
    } finally {
      setSupportLoading(false);
    }
  }

  async function handleAddKnowledge(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/ai/knowledge', {
        method: 'POST',
        body: JSON.stringify({ title: kbTitle, docType: kbType, contentText: kbContent }),
      });
      setKbTitle('');
      setKbContent('');
      onNotify('Knowledge document added.');
      loadKnowledge();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save document');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">AI Campaign & Support Assistant</h1>
          <p className="text-sm text-slate-600 mt-1">
            Draft multilingual WhatsApp templates from live workspace stats, or test FAQ & STOP opt-out handling.
          </p>
        </div>

        <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200 self-start">
          <button
            type="button"
            onClick={() => setSubTab('campaign')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
              subTab === 'campaign' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Campaign Assistant
          </button>
          <button
            type="button"
            onClick={() => setSubTab('support')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
              subTab === 'support' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Support FAQ & Knowledge Base
          </button>
        </div>
      </div>

      {subTab === 'campaign' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              <span className="font-display text-sm font-semibold text-slate-900">Campaign Co-Pilot</span>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as 'en' | 'hi' | 'kn' | 'mr')}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="en">English</option>
                <option value="hi">Hindi</option>
                <option value="kn">Kannada</option>
                <option value="mr">Marathi</option>
              </select>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value as 'professional' | 'friendly' | 'concise')}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="professional">Professional</option>
                <option value="friendly">Friendly</option>
                <option value="concise">Concise</option>
              </select>
            </div>
          </div>

          <div className="p-5 space-y-4 min-h-[300px] max-h-[460px] overflow-y-auto">
            {turns.map((turn, idx) => (
              <div
                key={idx}
                className={`p-4 rounded-xl text-sm ${
                  turn.role === 'user'
                    ? 'bg-emerald-50 border border-emerald-200 ml-8 text-slate-900'
                    : 'bg-slate-50 border border-slate-200 mr-8 text-slate-800'
                }`}
              >
                <div className="whitespace-pre-wrap leading-relaxed">{turn.text}</div>
                {turn.suggestedTemplate && (
                  <div className="mt-3 p-3.5 bg-white border border-slate-200 rounded-lg space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-900">{turn.suggestedTemplate.name}</span>
                      <span>
                        {turn.suggestedTemplate.category} · {turn.suggestedTemplate.language.toUpperCase()}
                      </span>
                    </div>
                    <div className="text-sm text-slate-800">{turn.suggestedTemplate.bodyText}</div>
                    <div className="text-[11px] text-slate-500">{turn.suggestedTemplate.footerText}</div>
                    <button
                      type="button"
                      onClick={() => handleSaveTemplate(turn.suggestedTemplate!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Save as Draft Template</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
            {chatLoading && <div className="text-xs text-slate-500">Generating grounded response...</div>}
          </div>

          <div className="px-5 py-3 border-t border-slate-100 flex flex-wrap gap-2">
            {[
              'Summarize my contact & campaign health',
              'Draft a festive offer template in Kannada',
              'Draft a shipping utility update in Hindi',
            ].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleAskCampaign(q)}
                className="px-3 py-1.5 text-xs text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAskCampaign();
            }}
            className="p-4 border-t border-slate-200 flex gap-2"
          >
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask for audience insights or a template draft..."
              className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            <button
              type="submit"
              disabled={chatLoading || !prompt.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send</span>
            </button>
          </form>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Support Reply Tester */}
          <div className="lg:col-span-6 p-5 bg-white border border-slate-200 rounded-xl space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <MessageCircle className="w-4 h-4 text-emerald-600" />
              <h2 className="font-display text-base font-semibold text-slate-900">Support Reply & Opt-Out Tester</h2>
            </div>

            <form onSubmit={handleSupportTest} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Sender Phone (E.164)</label>
                <input
                  value={phoneRaw}
                  onChange={(e) => setPhoneRaw(e.target.value)}
                  className="w-full px-3 py-2 font-mono text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Simulated Customer Message</label>
                <textarea
                  rows={3}
                  value={customerMessage}
                  onChange={(e) => setCustomerMessage(e.target.value)}
                  placeholder="Ask an FAQ question or type STOP to test opt-out..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={supportLoading}
                className="px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                {supportLoading ? 'Testing...' : 'Test Support Response'}
              </button>
            </form>

            {supportResult && (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs">
                <div className="flex items-center justify-between text-slate-500">
                  <span>
                    {supportResult.optOutTriggered
                      ? 'Opt-Out Triggered'
                      : supportResult.escalateToHuman
                        ? 'Escalated to Human'
                        : 'Grounded FAQ Reply'}
                  </span>
                  <span className="font-mono">{supportResult.modelUsed}</span>
                </div>
                <div className="text-sm text-slate-900">{supportResult.reply}</div>
                {supportResult.matchedDocuments.length > 0 && (
                  <div className="text-slate-500">Sources: {supportResult.matchedDocuments.join(', ')}</div>
                )}
              </div>
            )}
          </div>

          {/* Knowledge Base */}
          <div className="lg:col-span-6 space-y-4">
            <form onSubmit={handleAddKnowledge} className="p-5 bg-white border border-slate-200 rounded-xl space-y-3">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-emerald-600" />
                <h2 className="font-display text-base font-semibold text-slate-900">Approved Knowledge Base</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  required
                  value={kbTitle}
                  onChange={(e) => setKbTitle(e.target.value)}
                  placeholder="Document Title"
                  className="sm:col-span-2 px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
                <select
                  value={kbType}
                  onChange={(e) => setKbType(e.target.value as 'FAQ' | 'CATALOGUE' | 'POLICY')}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="FAQ">FAQ</option>
                  <option value="CATALOGUE">Catalogue</option>
                  <option value="POLICY">Policy</option>
                </select>
              </div>
              <textarea
                rows={2}
                required
                value={kbContent}
                onChange={(e) => setKbContent(e.target.value)}
                placeholder="Approved facts, prices, hours, or policy details..."
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Add Knowledge Fact
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              {docs.map((d) => (
                <div key={d.id} className="p-4 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900">{d.title}</span>
                    <span className="text-slate-500">{d.docType}</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{d.contentText}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
