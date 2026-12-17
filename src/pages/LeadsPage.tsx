import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Plus,
  Save,
  Search,
  SlidersHorizontal,
  Target,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../lib/api';
import type {
  LeadDetailItem,
  LeadListResponse,
  LeadQualificationFlow,
  QualificationQuestion,
} from '../types';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export function LeadsPage() {
  const qc = useQueryClient();

  const [classificationFilter, setClassificationFilter] = useState('ALL');
  const [completionFilter, setCompletionFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const [selectedLead, setSelectedLead] = useState<LeadDetailItem | null>(null);
  const [editClass, setEditClass] = useState<'HOT' | 'WARM' | 'COLD'>('WARM');
  const [editManualStatus, setEditManualStatus] = useState<'NEW' | 'QUALIFIED' | 'CONTACTED' | 'CONVERTED' | 'LOST'>('NEW');
  const [editOwner, setEditOwner] = useState('');

  const [flowForm, setFlowForm] = useState<LeadQualificationFlow | null>(null);
  const [intentKwText, setIntentKwText] = useState('');
  const [notifyEmailsText, setNotifyEmailsText] = useState('');

  const leadsQuery = useQuery({
    queryKey: ['leads', classificationFilter, completionFilter, statusFilter, search],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (classificationFilter !== 'ALL') qs.set('classification', classificationFilter);
      if (completionFilter !== 'ALL') qs.set('completion_status', completionFilter);
      if (statusFilter !== 'ALL') qs.set('manual_status', statusFilter);
      if (search.trim()) qs.set('search', search.trim());
      return apiFetch<LeadListResponse>(`/api/v1/leads?${qs.toString()}`);
    },
  });

  const flowsQuery = useQuery({
    queryKey: ['lead-flows'],
    queryFn: () => apiFetch<LeadQualificationFlow[]>('/api/v1/leads/flows'),
  });

  useEffect(() => {
    const active = flowsQuery.data?.[0];
    if (active) {
      setFlowForm(active);
      setIntentKwText((active.scoring_rules?.high_intent_keywords || []).join(', '));
      setNotifyEmailsText((active.notify_emails || []).join(', '));
    }
  }, [flowsQuery.data]);

  const updateLeadMut = useMutation({
    mutationFn: ({
      contactId,
      payload,
    }: {
      contactId: string;
      payload: {
        classification?: 'HOT' | 'WARM' | 'COLD';
        manual_status?: 'NEW' | 'QUALIFIED' | 'CONTACTED' | 'CONVERTED' | 'LOST';
        assigned_sales_user_id?: string | null;
      };
    }) =>
      apiFetch<LeadDetailItem>(`/api/v1/leads/${contactId}/status`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ['leads'] });
      setSelectedLead(updated);
      toast.success('Lead classification & owner updated');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to update lead'),
  });

  const saveFlowMut = useMutation({
    mutationFn: (flow: LeadQualificationFlow) => {
      const keywords = intentKwText
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const notifyEmails = notifyEmailsText
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);

      return apiFetch<LeadQualificationFlow>(`/api/v1/leads/flows/${flow.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: flow.name,
          description: flow.description,
          is_active: flow.is_active,
          questions: flow.questions.map((q, idx) => ({ ...q, order: idx + 1 })),
          scoring_rules: {
            ...flow.scoring_rules,
            high_intent_keywords: keywords,
          },
          hot_threshold: flow.hot_threshold,
          warm_threshold: flow.warm_threshold,
          notify_sales_on_hot: flow.notify_sales_on_hot,
          notify_emails: notifyEmails,
        }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lead-flows'] });
      toast.success('Qualification flow & scoring rules saved');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to save qualification flow'),
  });

  function openLeadDrawer(item: LeadDetailItem) {
    setSelectedLead(item);
    setEditClass(item.lead.classification);
    setEditManualStatus(item.lead.manual_status);
    setEditOwner(item.lead.assigned_sales_user_id || '');
  }

  function addQuestion() {
    if (!flowForm) return;
    const nextOrder = flowForm.questions.length + 1;
    const nextQ: QualificationQuestion = {
      id: `q_${Date.now().toString(36)}`,
      order: nextOrder,
      field_key: `custom_field_${nextOrder}`,
      prompt: 'New qualification question?',
      input_type: 'TEXT',
      options: [],
      required: false,
    };
    setFlowForm({ ...flowForm, questions: [...flowForm.questions, nextQ] });
  }

  function updateQuestion(idx: number, patch: Partial<QualificationQuestion>) {
    if (!flowForm) return;
    const next = flowForm.questions.map((q, i) => (i === idx ? { ...q, ...patch } : q));
    setFlowForm({ ...flowForm, questions: next });
  }

  function removeQuestion(idx: number) {
    if (!flowForm || flowForm.questions.length <= 1) {
      toast.error('Flow must have at least one question');
      return;
    }
    const next = flowForm.questions.filter((_, i) => i !== idx).map((q, i) => ({ ...q, order: i + 1 }));
    setFlowForm({ ...flowForm, questions: next });
  }

  const leads = leadsQuery.data?.items || [];
  const counts = leadsQuery.data?.counts || { hot: 0, warm: 0, cold: 0, incomplete: 0 };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Smart Lead Qualification &amp; Scoring
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Configure automated qualification questions, multi-factor Hot/Warm/Cold scoring rules, and inspect customer answers.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Hot Leads</div>
          <div className="mt-2 font-display text-2xl font-bold text-red-600 tabular-nums">{counts.hot}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">Timeline + clear intent verified</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Warm Leads</div>
          <div className="mt-2 font-display text-2xl font-bold text-amber-600 tabular-nums">{counts.warm}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">Evaluating within 1–3 months</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Cold Leads</div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-700 tabular-nums">{counts.cold}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">Early exploration or budget-only</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Incomplete Enquiries</div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">{counts.incomplete}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">Eligible for follow-up nudge</div>
        </div>
      </div>

      <Tabs defaultValue="pipeline" className="space-y-5">
        <TabsList>
          <TabsTrigger value="pipeline" className="text-xs">
            Qualified Leads Pipeline
          </TabsTrigger>
          <TabsTrigger value="flow" className="text-xs">
            Qualification Flow &amp; Scoring Rules
          </TabsTrigger>
        </TabsList>

        <TabsContent value="pipeline" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[210px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search lead name, phone, or email..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <select
              value={classificationFilter}
              onChange={(e) => setClassificationFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white"
            >
              <option value="ALL">Tier: All</option>
              <option value="HOT">Hot</option>
              <option value="WARM">Warm</option>
              <option value="COLD">Cold</option>
            </select>
            <select
              value={completionFilter}
              onChange={(e) => setCompletionFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white"
            >
              <option value="ALL">Completion: All</option>
              <option value="COMPLETE">Complete</option>
              <option value="INCOMPLETE">Incomplete</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white"
            >
              <option value="ALL">Stage: All</option>
              <option value="NEW">New</option>
              <option value="QUALIFIED">Qualified</option>
              <option value="CONTACTED">Contacted</option>
              <option value="CONVERTED">Converted</option>
              <option value="LOST">Lost</option>
            </select>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {leadsQuery.isLoading ? (
              <div className="p-5 space-y-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : leads.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Target className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="text-sm font-medium text-slate-900">No leads match current filters</div>
                <p className="text-xs text-slate-500">
                  Customers who reply to WhatsApp qualification prompts automatically appear here with scored intent.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Lead / Contact</th>
                      <th className="py-2.5 px-4 text-right">Score</th>
                      <th className="py-2.5 px-4">Classification</th>
                      <th className="py-2.5 px-4">Progress</th>
                      <th className="py-2.5 px-4">Stage &amp; Owner</th>
                      <th className="py-2.5 px-4 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {leads.map((item) => (
                      <tr key={item.lead.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">
                            {item.contact_name || 'Unknown Contact'}
                          </div>
                          <div className="font-mono text-xs text-slate-500 tabular-nums">
                            {item.contact_phone}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-bold tabular-nums text-slate-900">
                          {item.lead.score}/100
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold">
                          <span
                            className={
                              item.lead.classification === 'HOT'
                                ? 'text-red-600'
                                : item.lead.classification === 'WARM'
                                  ? 'text-amber-700'
                                  : 'text-slate-500'
                            }
                          >
                            {item.lead.classification}
                          </span>
                          {item.lead.is_manual_override && (
                            <span className="text-slate-400 font-normal"> · Manual</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 tabular-nums">
                          <span>
                            {item.lead.answered_count}/{item.lead.total_questions} answered
                          </span>
                          <span className="text-slate-300 mx-1.5">·</span>
                          <span
                            className={
                              item.lead.completion_status === 'COMPLETE'
                                ? 'text-emerald-700 font-medium'
                                : 'text-amber-700 font-medium'
                            }
                          >
                            {item.lead.completion_status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700">
                          <span className="font-medium">{item.lead.manual_status}</span>
                          {item.lead.assigned_sales_user_id && (
                            <span className="text-slate-500"> · {item.lead.assigned_sales_user_id}</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openLeadDrawer(item)}
                            className="h-8 text-xs"
                          >
                            <Eye className="w-3.5 h-3.5 mr-1" />
                            Inspect
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="flow">
          {!flowForm ? (
            <Skeleton className="h-96 w-full rounded-xl" />
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    {flowForm.name}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Custom questions asked sequentially on WhatsApp plus multi-factor scoring thresholds.
                  </p>
                </div>
                <Button
                  type="button"
                  disabled={saveFlowMut.isPending}
                  onClick={() => saveFlowMut.mutate(flowForm)}
                  className="bg-[#16a34a] hover:bg-[#15803d] text-white h-9 text-xs font-semibold shrink-0"
                >
                  <Save className="w-3.5 h-3.5 mr-1.5" />
                  {saveFlowMut.isPending ? 'Saving...' : 'Save Flow & Scoring'}
                </Button>
              </div>

              {/* Scoring Rules */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Hot Threshold (40–100)
                  </label>
                  <Input
                    type="number"
                    min={40}
                    max={100}
                    value={flowForm.hot_threshold}
                    onChange={(e) =>
                      setFlowForm({ ...flowForm, hot_threshold: Number(e.target.value) || 75 })
                    }
                    className="h-9 text-xs font-mono bg-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Warm Threshold (10–90)
                  </label>
                  <Input
                    type="number"
                    min={10}
                    max={90}
                    value={flowForm.warm_threshold}
                    onChange={(e) =>
                      setFlowForm({ ...flowForm, warm_threshold: Number(e.target.value) || 45 })
                    }
                    className="h-9 text-xs font-mono bg-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Budget-Only Score Cap
                  </label>
                  <Input
                    type="number"
                    min={10}
                    max={70}
                    value={flowForm.scoring_rules.max_budget_only_score}
                    onChange={(e) =>
                      setFlowForm({
                        ...flowForm,
                        scoring_rules: {
                          ...flowForm.scoring_rules,
                          max_budget_only_score: Number(e.target.value) || 40,
                        },
                      })
                    }
                    className="h-9 text-xs font-mono bg-white tabular-nums"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    High-Intent Keywords (comma-separated)
                  </label>
                  <Input
                    value={intentKwText}
                    onChange={(e) => setIntentKwText(e.target.value)}
                    className="h-9 text-xs bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sales Alert Emails (Hot Leads)
                  </label>
                  <Input
                    value={notifyEmailsText}
                    onChange={(e) => setNotifyEmailsText(e.target.value)}
                    placeholder="sales@company.in"
                    className="h-9 text-xs bg-white"
                  />
                </div>
                <div className="md:col-span-3 flex flex-wrap gap-5 pt-1 text-xs text-slate-700">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={flowForm.scoring_rules.require_timeline_or_intent_for_hot}
                      onChange={(e) =>
                        setFlowForm({
                          ...flowForm,
                          scoring_rules: {
                            ...flowForm.scoring_rules,
                            require_timeline_or_intent_for_hot: e.target.checked,
                          },
                        })
                      }
                      className="accent-emerald-600"
                    />
                    <span>
                      Guardrail: Block HOT classification unless timeline or clear buying intent is provided
                    </span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={flowForm.notify_sales_on_hot}
                      onChange={(e) =>
                        setFlowForm({ ...flowForm, notify_sales_on_hot: e.target.checked })
                      }
                      className="accent-emerald-600"
                    />
                    <span>Notify sales team immediately when a Hot lead is captured</span>
                  </label>
                </div>
              </div>

              {/* Questions Editor */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <SlidersHorizontal className="w-4 h-4 text-emerald-600" />
                    <span>Qualification Questions ({flowForm.questions.length})</span>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={addQuestion} className="h-8 text-xs">
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Add Question
                  </Button>
                </div>

                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                  {flowForm.questions.map((q, idx) => (
                    <div key={q.id} className="p-4 space-y-3 bg-white">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
                          Q{idx + 1} · key: {q.field_key}
                        </span>
                        <div className="flex items-center gap-3">
                          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={q.required}
                              onChange={(e) => updateQuestion(idx, { required: e.target.checked })}
                              className="accent-emerald-600"
                            />
                            <span>Required</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => removeQuestion(idx)}
                            aria-label="Remove question"
                            className="text-slate-400 hover:text-red-600 p-1"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                        <div className="md:col-span-6">
                          <Input
                            value={q.prompt}
                            onChange={(e) => updateQuestion(idx, { prompt: e.target.value })}
                            placeholder="Question prompt"
                            className="h-9 text-xs"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <select
                            value={q.input_type}
                            onChange={(e) =>
                              updateQuestion(idx, {
                                input_type: e.target.value as QualificationQuestion['input_type'],
                              })
                            }
                            className="w-full h-9 px-2 text-xs border border-slate-200 rounded-lg bg-white"
                          >
                            <option value="TEXT">Text</option>
                            <option value="BUTTON">Buttons</option>
                            <option value="LIST">List</option>
                            <option value="CHOICE">Choices</option>
                          </select>
                        </div>
                        <div className="md:col-span-4">
                          <Input
                            value={(q.options || []).join(', ')}
                            disabled={q.input_type === 'TEXT'}
                            onChange={(e) =>
                              updateQuestion(idx, {
                                options: e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              })
                            }
                            placeholder={q.input_type === 'TEXT' ? 'Free text input' : 'Option 1, Option 2...'}
                            className="h-9 text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Lead Inspector Dialog */}
      <Dialog open={Boolean(selectedLead)} onOpenChange={(o) => !o && setSelectedLead(null)}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          {selectedLead && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display text-base">
                  {selectedLead.contact_name || 'Lead Details'} · Score {selectedLead.lead.score}/100
                </DialogTitle>
                <DialogDescription className="font-mono text-xs text-slate-500">
                  {selectedLead.contact_phone}
                  {selectedLead.contact_email ? ` · ${selectedLead.contact_email}` : ''}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {Boolean(selectedLead.lead.score_breakdown?.budget_only_capped) && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 flex items-start gap-2 text-xs text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      {String(
                        selectedLead.lead.score_breakdown.cap_reason ||
                          'Budget response alone capped below Warm/Hot until timeline or clear intent is provided.'
                      )}
                    </span>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Qualification Answers ({selectedLead.answers.length})
                  </div>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {selectedLead.answers.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500">No answers captured yet.</div>
                    ) : (
                      selectedLead.answers.map((ans) => (
                        <div key={ans.id} className="p-3 text-xs space-y-1">
                          <div className="font-medium text-slate-500">{ans.question_text}</div>
                          <div className="text-sm font-medium text-slate-900 flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>{ans.answer_text}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Manual Override Controls */}
                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <div className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Manual Lead Status &amp; Owner Assignment
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Classification
                      </label>
                      <select
                        value={editClass}
                        onChange={(e) => setEditClass(e.target.value as 'HOT' | 'WARM' | 'COLD')}
                        className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="HOT">HOT</option>
                        <option value="WARM">WARM</option>
                        <option value="COLD">COLD</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Pipeline Stage
                      </label>
                      <select
                        value={editManualStatus}
                        onChange={(e) =>
                          setEditManualStatus(
                            e.target.value as 'NEW' | 'QUALIFIED' | 'CONTACTED' | 'CONVERTED' | 'LOST'
                          )
                        }
                        className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="NEW">NEW</option>
                        <option value="QUALIFIED">QUALIFIED</option>
                        <option value="CONTACTED">CONTACTED</option>
                        <option value="CONVERTED">CONVERTED</option>
                        <option value="LOST">LOST</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Assigned Owner
                      </label>
                      <Input
                        value={editOwner}
                        onChange={(e) => setEditOwner(e.target.value)}
                        placeholder="e.g. Rahul Sharma"
                        className="h-9 text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setSelectedLead(null)}>
                  Close
                </Button>
                <Button
                  type="button"
                  disabled={updateLeadMut.isPending}
                  onClick={() =>
                    updateLeadMut.mutate({
                      contactId: selectedLead.lead.contact_id,
                      payload: {
                        classification: editClass,
                        manual_status: editManualStatus,
                        assigned_sales_user_id: editOwner.trim() || null,
                      },
                    })
                  }
                  className="bg-[#16a34a] hover:bg-[#15803d] text-white"
                >
                  {updateLeadMut.isPending ? 'Saving...' : 'Update Lead'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
