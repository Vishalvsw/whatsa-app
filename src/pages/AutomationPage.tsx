import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Bot,
  Clock,
  Filter,
  GitBranch,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  UserCheck,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  TARGET_CAMPAIGN_CATEGORIES,
  formatTimestampInTimezone,
  getTargetCategoryLabel,
  hasPermission,
} from '../../packages/shared/index';
import type { BusinessType } from '../../packages/types/index';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import type { WhatsAppTemplateItem } from '../types';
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
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';

type TriggerType = 'KEYWORD' | 'INBOUND_MESSAGE' | 'NO_CONSENT_STOP' | 'AFTER_HOURS';
type ActionType = 'AI_REPLY' | 'SEND_TEMPLATE' | 'ESCALATE_HUMAN' | 'OPT_OUT';

export interface AutomationRule {
  id: string;
  name: string;
  description: string;
  triggerType: TriggerType;
  keywords: string[];
  targetCategory: BusinessType;
  actionType: ActionType;
  templateName?: string | null;
  enabled: boolean;
  executionCount: number;
  lastTriggeredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface AutomationsResponse {
  items: AutomationRule[];
  activeCount: number;
  totalExecutions: number;
}

interface AutomationPayload {
  name: string;
  description: string;
  triggerType: TriggerType;
  keywords: string[];
  targetCategory: BusinessType;
  actionType: ActionType;
  templateName: string | null;
  enabled: boolean;
}

const TRIGGER_LABELS: Record<TriggerType, string> = {
  KEYWORD: 'Keyword Match',
  INBOUND_MESSAGE: 'Any Inbound Reply',
  NO_CONSENT_STOP: 'Opt-Out Keyword Guard',
  AFTER_HOURS: 'After-Hours Message',
};

const ACTION_LABELS: Record<ActionType, string> = {
  AI_REPLY: 'AI Receptionist Reply',
  ESCALATE_HUMAN: 'Escalate to Human Agent',
  SEND_TEMPLATE: 'Send Approved Template',
  OPT_OUT: 'Suppress & Mark Withdrawn',
};

const TRIGGER_FILTER_OPTIONS: Array<{ value: 'ALL' | 'ACTIVE' | 'PAUSED'; label: string }> = [
  { value: 'ALL', label: 'All Rules' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'PAUSED', label: 'Paused' },
];

function TriggerIcon({ type }: { type: TriggerType }) {
  if (type === 'NO_CONSENT_STOP') return <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />;
  if (type === 'AFTER_HOURS') return <Clock className="w-4 h-4 text-amber-600 shrink-0" />;
  return <Zap className="w-4 h-4 text-emerald-600 shrink-0" />;
}

function ActionIcon({ type }: { type: ActionType }) {
  if (type === 'AI_REPLY') return <Bot className="w-4 h-4 text-emerald-700 shrink-0" />;
  if (type === 'ESCALATE_HUMAN') return <UserCheck className="w-4 h-4 text-amber-700 shrink-0" />;
  if (type === 'OPT_OUT') return <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />;
  return <Send className="w-4 h-4 text-slate-700 shrink-0" />;
}

export function AutomationPage() {
  const { activeWorkspace, user } = useAuth();
  const qc = useQueryClient();
  const wsId = activeWorkspace?.id;
  const tz = user?.timezone || activeWorkspace?.timezone || 'Asia/Kolkata';
  const canEdit = hasPermission(activeWorkspace?.role, 'campaigns:write');

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'PAUSED'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | BusinessType>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AutomationRule | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AutomationRule | null>(null);

  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formTrigger, setFormTrigger] = useState<TriggerType>('KEYWORD');
  const [formKeywords, setFormKeywords] = useState('');
  const [formCategory, setFormCategory] = useState<BusinessType>('SCHOOL');
  const [formAction, setFormAction] = useState<ActionType>('AI_REPLY');
  const [formTemplateName, setFormTemplateName] = useState('');
  const [formEnabled, setFormEnabled] = useState(true);

  const automationsQuery = useQuery({
    queryKey: ['workspace-automations', wsId],
    enabled: Boolean(wsId),
    queryFn: () => apiFetch<AutomationsResponse>('/api/v1/automations'),
  });

  const templatesQuery = useQuery({
    queryKey: ['workspace-templates', wsId],
    enabled: Boolean(wsId),
    queryFn: () => apiFetch<WhatsAppTemplateItem[]>('/api/v1/templates'),
  });

  const createMutation = useMutation({
    mutationFn: (payload: AutomationPayload) =>
      apiFetch<AutomationRule>('/api/v1/automations', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (created) => {
      toast.success(`Automation rule "${created.name}" created`);
      setDialogOpen(false);
      qc.invalidateQueries({ queryKey: ['workspace-automations', wsId] });
      qc.invalidateQueries({ queryKey: ['workspace-analytics', wsId] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Unable to create automation rule');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<AutomationPayload> }) =>
      apiFetch<AutomationRule>(`/api/v1/automations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: (updated) => {
      toast.success(`Updated "${updated.name}"`);
      setDialogOpen(false);
      setEditingRule(null);
      qc.invalidateQueries({ queryKey: ['workspace-automations', wsId] });
      qc.invalidateQueries({ queryKey: ['workspace-analytics', wsId] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Unable to update automation rule');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: true }>(`/api/v1/automations/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      toast.success('Automation rule deleted');
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ['workspace-automations', wsId] });
      qc.invalidateQueries({ queryKey: ['workspace-analytics', wsId] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Unable to delete automation rule');
    },
  });

  const rules = automationsQuery.data?.items || [];
  const approvedTemplates = (templatesQuery.data || []).filter((t) => t.approvalStatus === 'APPROVED');

  const filteredRules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rules.filter((rule) => {
      if (statusFilter === 'ACTIVE' && !rule.enabled) return false;
      if (statusFilter === 'PAUSED' && rule.enabled) return false;
      if (categoryFilter !== 'ALL' && rule.targetCategory !== categoryFilter) return false;
      if (!q) return true;
      return (
        rule.name.toLowerCase().includes(q) ||
        rule.description.toLowerCase().includes(q) ||
        rule.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [rules, statusFilter, categoryFilter, searchQuery]);

  function openCreateDialog() {
    setEditingRule(null);
    setFormName('');
    setFormDescription('');
    setFormTrigger('KEYWORD');
    setFormKeywords('ADMISSION, FEES, TIMINGS');
    setFormCategory(activeWorkspace?.businessType || 'SCHOOL');
    setFormAction('AI_REPLY');
    setFormTemplateName(approvedTemplates[0]?.name || '');
    setFormEnabled(true);
    setDialogOpen(true);
  }

  function openEditDialog(rule: AutomationRule) {
    setEditingRule(rule);
    setFormName(rule.name);
    setFormDescription(rule.description);
    setFormTrigger(rule.triggerType);
    setFormKeywords(rule.keywords.join(', '));
    setFormCategory(rule.targetCategory);
    setFormAction(rule.actionType);
    setFormTemplateName(rule.templateName || approvedTemplates[0]?.name || '');
    setFormEnabled(rule.enabled);
    setDialogOpen(true);
  }

  function handleSaveRule(e: React.FormEvent) {
    e.preventDefault();
    const keywords = formKeywords
      .split(',')
      .map((k) => k.trim().toUpperCase())
      .filter(Boolean);

    const payload: AutomationPayload = {
      name: formName.trim(),
      description: formDescription.trim(),
      triggerType: formTrigger,
      keywords,
      targetCategory: formCategory,
      actionType: formAction,
      templateName: formAction === 'SEND_TEMPLATE' && formTemplateName ? formTemplateName : null,
      enabled: formEnabled,
    };

    if (editingRule) {
      updateMutation.mutate({ id: editingRule.id, payload });
    } else {
      createMutation.mutate(payload);
    }
  }

  if (automationsQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-72" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-36 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (automationsQuery.error) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
        {automationsQuery.error instanceof Error
          ? automationsQuery.error.message
          : 'Unable to load workspace automations.'}
      </div>
    );
  }

  const totalRules = rules.length;
  const activeCount = automationsQuery.data?.activeCount ?? rules.filter((r) => r.enabled).length;
  const totalExecutions =
    automationsQuery.data?.totalExecutions ?? rules.reduce((sum, r) => sum + (r.executionCount || 0), 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Visual Automation Builder
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Configure trigger, keyword condition, and WhatsApp response rules for {activeWorkspace?.name}.
          </p>
        </div>

        <Button
          type="button"
          onClick={openCreateDialog}
          disabled={!canEdit}
          className="bg-[#16a34a] hover:bg-[#15803d] text-white h-10 px-4 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 mr-1.5" />
          New Automation Rule
        </Button>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Active Workflows</span>
            <GitBranch className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-3 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {activeCount} <span className="text-sm font-normal text-slate-500">/ {totalRules} rules</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Executions</span>
            <Zap className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-3 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {totalExecutions.toLocaleString()}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Opt-Out Guard</span>
            <ShieldAlert className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="mt-3 font-display text-lg font-semibold text-emerald-700">
            {rules.some((r) => r.enabled && r.actionType === 'OPT_OUT')
              ? 'Enabled for STOP replies'
              : 'No active STOP guard'}
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 bg-slate-100 border border-slate-200 rounded-lg">
            {TRIGGER_FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatusFilter(opt.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === opt.value
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | BusinessType)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <option value="ALL">All Business Categories</option>
              {TARGET_CAMPAIGN_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search rule name or keyword..."
            className="pl-9 h-9 text-xs"
          />
        </div>
      </div>

      {/* Rules List / Visual Node Flow */}
      {filteredRules.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <GitBranch className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="font-display text-base font-semibold text-slate-900">
            No automation rules match your filter
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Create a keyword auto-reply, AI receptionist routing rule, or human handoff trigger to automate WhatsApp responses safely.
          </p>
          {canEdit && (
            <Button
              type="button"
              onClick={openCreateDialog}
              className="bg-[#16a34a] hover:bg-[#15803d] text-white text-xs h-9 px-4"
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" />
              Create First Rule
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRules.map((rule) => (
            <article
              key={rule.id}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-base font-semibold text-slate-900">
                      {rule.name}
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                    <span className={rule.enabled ? 'font-semibold text-emerald-700' : 'font-semibold text-slate-500'}>
                      {rule.enabled ? 'Active' : 'Paused'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{getTargetCategoryLabel(rule.targetCategory)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{rule.executionCount.toLocaleString()} executions</span>
                    {rule.lastTriggeredAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Last triggered {formatTimestampInTimezone(rule.lastTriggeredAt, tz)}</span>
                      </>
                    )}
                  </div>
                  {rule.description && (
                    <p className="text-xs text-slate-600 pt-1">{rule.description}</p>
                  )}
                </div>

                {canEdit && (
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        updateMutation.mutate({
                          id: rule.id,
                          payload: { enabled: !rule.enabled },
                        })
                      }
                      className="h-8 text-xs whitespace-nowrap"
                    >
                      {rule.enabled ? (
                        <>
                          <Pause className="w-3.5 h-3.5 mr-1.5" />
                          Pause
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 mr-1.5 text-emerald-700" />
                          Enable
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openEditDialog(rule)}
                      className="h-8 text-xs whitespace-nowrap"
                    >
                      <Pencil className="w-3.5 h-3.5 mr-1.5" />
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDeleteTarget(rule)}
                      aria-label={`Delete ${rule.name}`}
                      className="h-8 text-xs text-red-600 hover:text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                )}
              </div>

              {/* 3-Step Visual Trigger -> Condition -> Action Pipeline */}
              <div className="grid grid-cols-1 md:grid-cols-11 items-stretch gap-2 pt-3 border-t border-slate-100">
                <div className="md:col-span-3 bg-slate-50 border border-slate-200/80 rounded-lg px-3.5 py-2.5 flex items-start gap-2.5">
                  <TriggerIcon type={rule.triggerType} />
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-500">1. Trigger</div>
                    <div className="text-xs font-semibold text-slate-900 mt-0.5">
                      {TRIGGER_LABELS[rule.triggerType]}
                    </div>
                  </div>
                </div>

                <div className="hidden md:flex md:col-span-1 items-center justify-center text-slate-400">
                  <ArrowRight className="w-4 h-4" />
                </div>

                <div className="md:col-span-3 bg-slate-50 border border-slate-200/80 rounded-lg px-3.5 py-2.5">
                  <div className="text-[11px] font-medium text-slate-500">2. Condition / Keywords</div>
                  <div className="text-xs font-mono text-slate-800 mt-0.5 break-words">
                    {rule.keywords.length > 0 ? rule.keywords.join(', ') : 'All matching messages'}
                  </div>
                </div>

                <div className="hidden md:flex md:col-span-1 items-center justify-center text-slate-400">
                  <ArrowRight className="w-4 h-4" />
                </div>

                <div className="md:col-span-3 bg-slate-50 border border-slate-200/80 rounded-lg px-3.5 py-2.5 flex items-start gap-2.5">
                  <ActionIcon type={rule.actionType} />
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-500">3. Action</div>
                    <div className="text-xs font-semibold text-slate-900 mt-0.5">
                      {ACTION_LABELS[rule.actionType]}
                    </div>
                    {rule.actionType === 'SEND_TEMPLATE' && rule.templateName && (
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                        Template: {rule.templateName}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Create / Edit Rule Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingRule ? 'Edit Automation Rule' : 'New Automation Rule'}</DialogTitle>
            <DialogDescription>
              Define the trigger, keyword condition, and WhatsApp action for your workspace.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveRule} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="rule-name" className="text-xs">Rule Name</Label>
              <Input
                id="rule-name"
                required
                minLength={2}
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g., School Admissions Inquiry Auto-Responder"
                className="text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rule-desc" className="text-xs">Description</Label>
              <Input
                id="rule-desc"
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Explain when this workflow runs and what it accomplishes"
                className="text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="rule-trigger" className="text-xs">Trigger Event</Label>
                <select
                  id="rule-trigger"
                  value={formTrigger}
                  onChange={(e) => setFormTrigger(e.target.value as TriggerType)}
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
                >
                  <option value="KEYWORD">Keyword Match</option>
                  <option value="INBOUND_MESSAGE">Any Inbound Message</option>
                  <option value="NO_CONSENT_STOP">Opt-Out Keyword Guard</option>
                  <option value="AFTER_HOURS">After-Hours Reply</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rule-category" className="text-xs">Business Category</Label>
                <select
                  id="rule-category"
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value as BusinessType)}
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
                >
                  {TARGET_CAMPAIGN_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rule-keywords" className="text-xs">
                Trigger Keywords (comma-separated)
              </Label>
              <Input
                id="rule-keywords"
                value={formKeywords}
                onChange={(e) => setFormKeywords(e.target.value)}
                placeholder="ADMISSION, FEES, BUS, BROCHURE"
                className="text-xs font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="rule-action" className="text-xs">Action</Label>
                <select
                  id="rule-action"
                  value={formAction}
                  onChange={(e) => setFormAction(e.target.value as ActionType)}
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
                >
                  <option value="AI_REPLY">AI Receptionist Reply</option>
                  <option value="ESCALATE_HUMAN">Escalate to Human Agent</option>
                  <option value="SEND_TEMPLATE">Send Approved Template</option>
                  <option value="OPT_OUT">Suppress &amp; Withdraw Consent</option>
                </select>
              </div>

              {formAction === 'SEND_TEMPLATE' && (
                <div className="space-y-1.5">
                  <Label htmlFor="rule-template" className="text-xs">Approved Template</Label>
                  <select
                    id="rule-template"
                    value={formTemplateName}
                    onChange={(e) => setFormTemplateName(e.target.value)}
                    className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
                  >
                    {approvedTemplates.length === 0 ? (
                      <option value="">No approved templates</option>
                    ) : (
                      approvedTemplates.map((tpl) => (
                        <option key={tpl.id} value={tpl.name}>
                          {tpl.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={formEnabled}
                onChange={(e) => setFormEnabled(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
              />
              <span>Enable this automation rule immediately</span>
            </label>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createMutation.isPending || updateMutation.isPending}
                className="bg-[#16a34a] hover:bg-[#15803d] text-white"
              >
                {editingRule ? 'Save Changes' : 'Create Rule'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Automation Rule</DialogTitle>
            <DialogDescription>
              Are you sure you want to remove &ldquo;{deleteTarget?.name}&rdquo;? Inbound messages will no longer trigger this rule.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
            >
              Delete Rule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
