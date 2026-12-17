import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Clock, Globe, MapPin, Save, Send, ShieldAlert, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../lib/api';
import type { ChatbotConfig, ChatbotSimulateResponse, DaySchedule } from '../types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const DAYS: Array<{ key: string; label: string }> = [
  { key: 'mon', label: 'Monday' },
  { key: 'tue', label: 'Tuesday' },
  { key: 'wed', label: 'Wednesday' },
  { key: 'thu', label: 'Thursday' },
  { key: 'fri', label: 'Friday' },
  { key: 'sat', label: 'Saturday' },
  { key: 'sun', label: 'Sunday' },
];

const LANGUAGE_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi (हिन्दी)' },
  { code: 'hinglish', label: 'Hinglish' },
];

const SAMPLE_PROMPTS = [
  'What are your prices and packages?',
  'आपका ऑफिस का समय क्या है?',
  'Bhai price kya hai aur demo kab milega?',
  'Please connect me to a human agent',
];

export function ChatbotSettingsPage() {
  const qc = useQueryClient();

  const configQuery = useQuery({
    queryKey: ['chatbot-config'],
    queryFn: () => apiFetch<ChatbotConfig>('/api/v1/ai/chatbot'),
  });

  const [form, setForm] = useState<ChatbotConfig | null>(null);
  const [keywordsText, setKeywordsText] = useState('');
  const [simMessage, setSimMessage] = useState('');
  const [simFirstMsg, setSimFirstMsg] = useState(false);
  const [simResult, setSimResult] = useState<ChatbotSimulateResponse | null>(null);

  useEffect(() => {
    if (configQuery.data) {
      setForm(configQuery.data);
      setKeywordsText((configQuery.data.handover_keywords || []).join(', '));
    }
  }, [configQuery.data]);

  const saveMut = useMutation({
    mutationFn: (payload: Partial<ChatbotConfig>) =>
      apiFetch<ChatbotConfig>('/api/v1/ai/chatbot', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    onSuccess: (updated) => {
      qc.setQueryData(['chatbot-config'], updated);
      toast.success('AI Chatbot configuration saved');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to save configuration'),
  });

  const simulateMut = useMutation({
    mutationFn: (payload: {
      customer_message: string;
      is_first_message: boolean;
      fallback_count: number;
    }) =>
      apiFetch<ChatbotSimulateResponse>('/api/v1/ai/chatbot/simulate', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => setSimResult(res),
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Simulation failed'),
  });

  if (configQuery.isLoading || !form) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-80" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Skeleton className="lg:col-span-8 h-[520px] rounded-xl" />
          <Skeleton className="lg:col-span-4 h-[520px] rounded-xl" />
        </div>
      </div>
    );
  }

  if (configQuery.error) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
        {configQuery.error instanceof Error ? configQuery.error.message : 'Unable to load chatbot settings.'}
      </div>
    );
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    if (form.supported_languages.length === 0) {
      toast.error('Select at least one supported language');
      return;
    }
    const keywords = keywordsText
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    saveMut.mutate({
      enabled: form.enabled,
      welcome_message: form.welcome_message,
      away_message: form.away_message,
      fallback_response: form.fallback_response,
      ai_instructions: form.ai_instructions,
      supported_languages: form.supported_languages,
      operating_hours: form.operating_hours,
      handover_enabled: form.handover_enabled,
      handover_keywords: keywords,
      handover_after_fallbacks: form.handover_after_fallbacks,
      handover_message: form.handover_message,
      handover_notification_email: form.handover_notification_email,
      business_address: form.business_address,
      google_maps_url: form.google_maps_url,
      website_url: form.website_url,
      social_links: form.social_links,
    });
  }

  function toggleLanguage(code: string) {
    if (!form) return;
    const exists = form.supported_languages.includes(code);
    const next = exists
      ? form.supported_languages.filter((c) => c !== code)
      : [...form.supported_languages, code];
    setForm({ ...form, supported_languages: next });
  }

  function updateDaySchedule(dayKey: string, patch: Partial<DaySchedule>) {
    if (!form) return;
    const current = form.operating_hours.schedule[dayKey] || { enabled: true, start: '09:00', end: '18:00' };
    setForm({
      ...form,
      operating_hours: {
        ...form.operating_hours,
        schedule: {
          ...form.operating_hours.schedule,
          [dayKey]: { ...current, ...patch },
        },
      },
    });
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            24/7 AI WhatsApp Auto-Reply
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Configure multilingual AI replies grounded in your Knowledge Base and Business Catalog, operating hours, and human-agent handover.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <label className="inline-flex items-center gap-2.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
              className="accent-emerald-600 h-4 w-4"
            />
            <span>{form.enabled ? 'Automation Active' : 'Automation Paused'}</span>
          </label>

          <Button
            type="submit"
            disabled={saveMut.isPending}
            className="bg-[#16a34a] hover:bg-[#15803d] text-white h-10 px-4 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Save className="w-4 h-4 mr-1.5" />
            {saveMut.isPending ? 'Saving...' : 'Save Configuration'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Configuration Tabs */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5">
          <Tabs defaultValue="prompts" className="space-y-5">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="prompts" className="text-xs">
                Prompts &amp; Languages
              </TabsTrigger>
              <TabsTrigger value="hours" className="text-xs">
                Hours &amp; Handover
              </TabsTrigger>
              <TabsTrigger value="profile" className="text-xs">
                Business Profile Links
              </TabsTrigger>
            </TabsList>

            <TabsContent value="prompts" className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Supported Customer Languages
                </label>
                <div className="flex flex-wrap gap-2">
                  {LANGUAGE_OPTIONS.map((lang) => {
                    const checked = form.supported_languages.includes(lang.code);
                    return (
                      <label
                        key={lang.code}
                        className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                          checked
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleLanguage(lang.code)}
                          className="accent-emerald-600"
                        />
                        <span>{lang.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  AI System Instructions
                </label>
                <textarea
                  rows={4}
                  required
                  value={form.ai_instructions}
                  onChange={(e) => setForm({ ...form, ai_instructions: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  placeholder="Tone, rules, pricing boundaries, and call-to-action instructions..."
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Welcome Message (First Inbound Contact)
                </label>
                <textarea
                  rows={2}
                  required
                  value={form.welcome_message}
                  onChange={(e) => setForm({ ...form, welcome_message: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Away Message (Outside Operating Hours)
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={form.away_message}
                    onChange={(e) => setForm({ ...form, away_message: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Fallback Response (When Uncertain)
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={form.fallback_response}
                    onChange={(e) => setForm({ ...form, fallback_response: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>
            </TabsContent>

            <TabsContent value="hours" className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-emerald-600" />
                  <span className="text-sm font-semibold text-slate-900">Business Operating Hours</span>
                </div>
                <div className="flex items-center gap-3">
                  <Input
                    value={form.operating_hours.timezone}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        operating_hours: { ...form.operating_hours, timezone: e.target.value },
                      })
                    }
                    className="w-40 h-8 text-xs font-mono"
                    aria-label="Timezone"
                  />
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.operating_hours.always_open}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          operating_hours: { ...form.operating_hours, always_open: e.target.checked },
                        })
                      }
                      className="accent-emerald-600"
                    />
                    <span>24/7 Always Open</span>
                  </label>
                </div>
              </div>

              {!form.operating_hours.always_open && (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  {DAYS.map((d) => {
                    const sched = form.operating_hours.schedule[d.key] || {
                      enabled: true,
                      start: '09:00',
                      end: '19:00',
                    };
                    return (
                      <div
                        key={d.key}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs bg-white"
                      >
                        <label className="inline-flex items-center gap-2.5 min-w-[130px] font-medium text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={sched.enabled}
                            onChange={(e) => updateDaySchedule(d.key, { enabled: e.target.checked })}
                            className="accent-emerald-600"
                          />
                          <span>{d.label}</span>
                        </label>
                        <div className="flex items-center gap-2 font-mono tabular-nums">
                          <input
                            type="time"
                            disabled={!sched.enabled}
                            value={sched.start}
                            onChange={(e) => updateDaySchedule(d.key, { start: e.target.value })}
                            className="border border-slate-200 rounded px-2 py-1 text-xs disabled:opacity-40"
                          />
                          <span className="text-slate-400">to</span>
                          <input
                            type="time"
                            disabled={!sched.enabled}
                            value={sched.end}
                            onChange={(e) => updateDaySchedule(d.key, { end: e.target.value })}
                            className="border border-slate-200 rounded px-2 py-1 text-xs disabled:opacity-40"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pt-2 space-y-4 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-600" />
                    <span className="text-sm font-semibold text-slate-900">Human-Agent Handover Rules</span>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.handover_enabled}
                      onChange={(e) => setForm({ ...form, handover_enabled: e.target.checked })}
                      className="accent-emerald-600"
                    />
                    <span>Enable Handover</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Trigger Keywords (comma-separated)
                    </label>
                    <Input
                      value={keywordsText}
                      onChange={(e) => setKeywordsText(e.target.value)}
                      placeholder="agent, human, manager, discount, refund"
                      className="text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Auto-Handover After Consecutive Fallbacks
                    </label>
                    <Input
                      type="number"
                      min={1}
                      max={10}
                      value={form.handover_after_fallbacks}
                      onChange={(e) =>
                        setForm({ ...form, handover_after_fallbacks: Math.max(1, Number(e.target.value) || 2) })
                      }
                      className="text-xs font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Handover Customer Message
                    </label>
                    <Input
                      value={form.handover_message}
                      onChange={(e) => setForm({ ...form, handover_message: e.target.value })}
                      className="text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Alert Email for Sales / Support Team
                    </label>
                    <Input
                      type="email"
                      value={form.handover_notification_email || ''}
                      onChange={(e) =>
                        setForm({ ...form, handover_notification_email: e.target.value || null })
                      }
                      placeholder="sales@company.in"
                      className="text-xs"
                    />
                  </div>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="profile" className="space-y-4">
              <div className="text-xs text-slate-500">
                Shared automatically in the Business Catalog preview and WhatsApp customer answers.
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  <MapPin className="w-3.5 h-3.5 inline mr-1 text-slate-500" />
                  Business Address
                </label>
                <Input
                  value={form.business_address || ''}
                  onChange={(e) => setForm({ ...form, business_address: e.target.value || null })}
                  placeholder="100 Feet Road, Indiranagar, Bengaluru"
                  className="text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Google Maps Location Link
                  </label>
                  <Input
                    type="url"
                    value={form.google_maps_url || ''}
                    onChange={(e) => setForm({ ...form, google_maps_url: e.target.value || null })}
                    placeholder="https://maps.google.com/?q=..."
                    className="text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    <Globe className="w-3.5 h-3.5 inline mr-1 text-slate-500" />
                    Website URL
                  </label>
                  <Input
                    type="url"
                    value={form.website_url || ''}
                    onChange={(e) => setForm({ ...form, website_url: e.target.value || null })}
                    placeholder="https://www.yourcompany.in"
                    className="text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Instagram URL</label>
                  <Input
                    type="url"
                    value={form.social_links?.instagram || ''}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        social_links: { ...form.social_links, instagram: e.target.value },
                      })
                    }
                    placeholder="https://instagram.com/..."
                    className="text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">LinkedIn / Facebook URL</label>
                  <Input
                    type="url"
                    value={form.social_links?.linkedin || ''}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        social_links: { ...form.social_links, linkedin: e.target.value },
                      })
                    }
                    placeholder="https://linkedin.com/company/..."
                    className="text-xs"
                  />
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>

        {/* Right: Live Multilingual Chatbot Simulator */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-emerald-600" />
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Live Chatbot Tester
              </h2>
            </div>
            <span className="text-[11px] font-mono text-slate-500">EN · HI · Hinglish</span>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Quick Prompts
            </div>
            <div className="flex flex-col gap-1.5">
              {SAMPLE_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setSimMessage(q)}
                  className="text-left px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 hover:border-emerald-500 text-xs text-slate-700"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <textarea
              rows={3}
              value={simMessage}
              onChange={(e) => setSimMessage(e.target.value)}
              placeholder="Type a WhatsApp message in English, Hindi, or Hinglish..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={simFirstMsg}
                  onChange={(e) => setSimFirstMsg(e.target.checked)}
                  className="accent-emerald-600"
                />
                <span>Simulate 1st message</span>
              </label>
              <Button
                type="button"
                size="sm"
                disabled={!simMessage.trim() || simulateMut.isPending}
                onClick={() =>
                  simulateMut.mutate({
                    customer_message: simMessage.trim(),
                    is_first_message: simFirstMsg,
                    fallback_count: 0,
                  })
                }
                className="bg-[#16a34a] hover:bg-[#15803d] text-white text-xs h-8"
              >
                <Send className="w-3.5 h-3.5 mr-1" />
                {simulateMut.isPending ? 'Testing...' : 'Test Reply'}
              </Button>
            </div>
          </div>

          {simResult && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-slate-600">
                <span>
                  Lang: <strong className="text-slate-900 uppercase">{simResult.language_detected}</strong>
                  {' · '}
                  {simResult.within_operating_hours ? 'Open Hours' : 'After Hours'}
                </span>
                <span className={simResult.escalate_to_human ? 'text-amber-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                  {simResult.escalate_to_human ? 'Human Handover Triggered' : 'AI Auto-Reply'}
                </span>
              </div>
              <div className="text-sm text-slate-900 whitespace-pre-wrap leading-relaxed bg-white border border-slate-200 rounded-md p-2.5">
                {simResult.reply}
              </div>
              {simResult.matched_sources.length > 0 && (
                <div className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-emerald-600 shrink-0" />
                  <span>Grounded in: {simResult.matched_sources.join(', ')}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </form>
  );
}
