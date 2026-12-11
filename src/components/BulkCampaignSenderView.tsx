import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Loader2,
  MessageSquareText,
  MousePointerClick,
  Play,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { io } from 'socket.io-client';
import {
  TARGET_CAMPAIGN_CATEGORIES,
  getTargetCategoryLabel,
  type TargetCategoryPreset,
} from '../../packages/shared/index.ts';
import type { BusinessType } from '../../packages/types/index.ts';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import type { ContactItem, WhatsAppTemplateItem } from '../types';
import { WhatsAppPhoneMockup } from './WhatsAppPhoneMockup';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface VariableMapping {
  placeholder: string;
  sourceField: 'fullName' | 'city' | 'email' | 'phoneE164' | 'custom';
  customValue: string;
}

interface ValidationResultRow {
  contactId: string;
  fullName: string | null;
  phoneRaw: string;
  phoneE164: string | null;
  consentStatus: ContactItem['consentStatus'];
  formatStatus: ContactItem['formatStatus'];
  isSuppressed: boolean;
  eligible: boolean;
  reasonCode: string;
  reasonMessage: string;
  renderedBody: string | null;
}

interface ValidationResponse {
  templateValid: boolean;
  templateIssues: string[];
  requiredPlaceholders: string[];
  totalSelected: number;
  eligibleCount: number;
  excludedNoConsent: number;
  excludedSuppressed: number;
  excludedInvalidFormat: number;
  missingVariableCount: number;
  results: ValidationResultRow[];
}

interface BulkRunSummary {
  id: string;
  campaignId: string;
  campaignName: string;
  templateId: string;
  templateName: string;
  queueEngine: 'BULLMQ_REDIS' | 'ASYNC_FALLBACK_NO_REDIS';
  status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'CANCELLED' | 'COMPLETED_WITH_ERRORS';
  concurrency: number;
  throttleMs: number;
  totalSelected: number;
  queuedCount: number;
  processedCount: number;
  deliveredCount: number;
  readCount: number;
  failedCount: number;
  skippedCount: number;
  createdAt: string;
  updatedAt: string;
}

interface BulkJobRecord {
  jobId: string;
  contactId: string;
  fullName: string | null;
  phoneE164: string | null;
  status: 'QUEUED' | 'PROCESSING' | 'DELIVERED' | 'READ' | 'FAILED' | 'SKIPPED';
  attempts: number;
  errorMessage: string | null;
  providerMessageId: string | null;
  renderedBody: string | null;
  updatedAt: string;
}

interface BulkRunDetail extends BulkRunSummary {
  jobs: BulkJobRecord[];
}

interface QueueStatusResponse {
  redisConfigured: boolean;
  queueEngine: 'BULLMQ_REDIS' | 'ASYNC_FALLBACK_NO_REDIS';
  queueName: string;
  activeRuns: number;
  whatsappMode: 'MOCK' | 'LIVE';
  whatsappStatus: string;
  recentRuns: BulkRunSummary[];
}

type WizardStep = 1 | 2 | 3 | 4;
type CampaignTypeMode = 'VIRTUAL_BUTTON' | 'TEMPLATE_STANDARD';

function extractPlaceholders(headerText: string, bodyText: string): string[] {
  const combined = `${headerText || ''} ${bodyText || ''}`;
  const set = new Set<string>();
  const re = /\{\{(\d+)\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(combined)) !== null) {
    set.add(m[1]);
  }
  return Array.from(set).sort((a, b) => Number(a) - Number(b));
}

export function BulkCampaignSenderView({ onNotify }: { onNotify: (m: string) => void }) {
  const qc = useQueryClient();
  const { activeWorkspace } = useAuth();

  const [step, setStep] = useState<WizardStep>(1);
  const [campaignType, setCampaignType] = useState<CampaignTypeMode>('VIRTUAL_BUTTON');
  const [targetCategory, setTargetCategory] = useState<BusinessType>('SCHOOL');
  const [campaignName, setCampaignName] = useState('School Admissions & Parent Update');
  const [objective, setObjective] = useState('Notify parents about admissions, PTM schedule, and campus tours');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [variableMappings, setVariableMappings] = useState<VariableMapping[]>([]);
  const [contactSearch, setContactSearch] = useState('');
  const [contactCategoryFilter, setContactCategoryFilter] = useState<'ALL' | BusinessType>('ALL');
  const [targetAllContacts, setTargetAllContacts] = useState(true);
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [selectionInitialized, setSelectionInitialized] = useState(false);
  const [concurrency, setConcurrency] = useState(4);
  const [throttleMs, setThrottleMs] = useState(120);
  const [validationResult, setValidationResult] = useState<ValidationResponse | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);

  const statusQuery = useQuery({
    queryKey: ['bulk-sender-status'],
    queryFn: () => apiFetch<QueueStatusResponse>('/api/v1/bulk-sender/status'),
    refetchInterval: 4000,
  });

  const templatesQuery = useQuery({
    queryKey: ['bulk-sender-templates'],
    queryFn: () => apiFetch<WhatsAppTemplateItem[]>('/api/v1/templates'),
  });

  const contactsQuery = useQuery({
    queryKey: ['bulk-sender-contacts'],
    queryFn: () => apiFetch<{ items: ContactItem[]; total: number }>('/api/v1/contacts'),
  });

  const runDetailQuery = useQuery({
    queryKey: ['bulk-sender-run', activeRunId],
    enabled: Boolean(activeRunId),
    queryFn: () => apiFetch<BulkRunDetail>(`/api/v1/bulk-sender/runs/${activeRunId}`),
    refetchInterval: (query) => {
      const s = query.state.data?.status;
      return s === 'QUEUED' || s === 'PROCESSING' ? 750 : false;
    },
  });

  useEffect(() => {
    const socket = io('/', { path: '/socket.io', transports: ['websocket', 'polling'] });
    socket.on('bulk-sender:run-update', (payload: { runId: string }) => {
      qc.invalidateQueries({ queryKey: ['bulk-sender-status'] });
      if (activeRunId && payload.runId === activeRunId) {
        qc.invalidateQueries({ queryKey: ['bulk-sender-run', activeRunId] });
      }
    });
    return () => {
      socket.disconnect();
    };
  }, [activeRunId, qc]);

  const templates = templatesQuery.data || [];
  const contacts = contactsQuery.data?.items || [];
  const totalDirectoryContacts = contactsQuery.data?.total ?? contacts.length;

  useEffect(() => {
    if (!selectedTemplateId && templates.length > 0) {
      const preferred =
        templates.find((t) => t.id === 'tpl_school_admissions' && t.approvalStatus === 'APPROVED') ||
        templates.find((t) => t.targetCategory === targetCategory && t.approvalStatus === 'APPROVED') ||
        templates.find((t) => t.approvalStatus === 'APPROVED') ||
        templates[0];
      setSelectedTemplateId(preferred.id);
    }
  }, [templates, selectedTemplateId, targetCategory]);

  useEffect(() => {
    if (!selectionInitialized && contacts.length > 0) {
      setSelectedContactIds(contacts.map((c) => c.id));
      setSelectionInitialized(true);
    }
  }, [contacts, selectionInitialized]);

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId) || null;

  useEffect(() => {
    if (!selectedTemplate) return;
    const placeholders = extractPlaceholders(selectedTemplate.headerText, selectedTemplate.bodyText);
    setVariableMappings(
      placeholders.map((ph, idx) => ({
        placeholder: ph,
        sourceField: idx === 0 ? 'fullName' : idx === 1 ? 'city' : 'custom',
        customValue: idx === 0 ? 'Customer' : idx === 1 ? 'Bengaluru' : 'Special Update',
      }))
    );
    setValidationResult(null);
  }, [selectedTemplateId]);

  function selectTargetCategoryPreset(preset: TargetCategoryPreset) {
    setTargetCategory(preset.id);
    setCampaignName(preset.defaultCampaignName);
    setObjective(preset.defaultObjective);
    setValidationResult(null);
    const matchedTpl =
      templates.find((t) => t.id === preset.preferredTemplateId) ||
      templates.find((t) => t.targetCategory === preset.id && t.approvalStatus === 'APPROVED') ||
      templates.find((t) => t.targetCategory === preset.id) ||
      templates.find((t) => t.approvalStatus === 'APPROVED') ||
      templates[0];
    if (matchedTpl) {
      setSelectedTemplateId(matchedTpl.id);
    }
  }

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    return contacts.filter((c) => {
      if (contactCategoryFilter !== 'ALL' && (c.targetCategory || 'GENERAL') !== contactCategoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (c.fullName || '').toLowerCase().includes(q) ||
        (c.phoneE164 || c.phoneRaw).toLowerCase().includes(q) ||
        (c.city || '').toLowerCase().includes(q) ||
        getTargetCategoryLabel(c.targetCategory).toLowerCase().includes(q)
      );
    });
  }, [contacts, contactSearch, contactCategoryFilter]);

  const previewText = useMemo(() => {
    if (!selectedTemplate) return '';
    let body = selectedTemplate.bodyText;
    const sampleContact = contacts.find((c) => selectedContactIds.includes(c.id)) || contacts[0];
    for (const m of variableMappings) {
      const val =
        m.sourceField === 'fullName'
          ? sampleContact?.fullName || m.customValue || 'Customer'
          : m.sourceField === 'city'
            ? sampleContact?.city || m.customValue || 'Bengaluru'
            : m.sourceField === 'email'
              ? sampleContact?.email || m.customValue
              : m.sourceField === 'phoneE164'
                ? sampleContact?.phoneE164 || sampleContact?.phoneRaw || ''
                : m.customValue;
      body = body.replaceAll(`{{${m.placeholder}}}`, val || `{{${m.placeholder}}}`);
    }
    return body;
  }, [selectedTemplate, variableMappings, contacts, selectedContactIds]);

  const validateMut = useMutation({
    mutationFn: () =>
      apiFetch<ValidationResponse>('/api/v1/bulk-sender/validate', {
        method: 'POST',
        body: JSON.stringify({
          templateId: selectedTemplateId,
          contactIds: targetAllContacts ? 'ALL' : selectedContactIds,
          variableMappings,
        }),
      }),
    onSuccess: (data) => {
      setValidationResult(data);
      if (!data.templateValid) {
        toast.error(data.templateIssues[0] || 'Template validation failed');
      } else {
        toast.success(
          `Validated ${data.totalSelected} contacts: ${data.eligibleCount} eligible for send`
        );
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const enqueueMut = useMutation({
    mutationFn: () =>
      apiFetch<{
        runId: string;
        campaignId: string;
        queueEngine: string;
        queuedCount: number;
        skippedCount: number;
      }>('/api/v1/bulk-sender/enqueue', {
        method: 'POST',
        body: JSON.stringify({
          campaignName,
          objective,
          targetCategory,
          templateId: selectedTemplateId,
          contactIds: targetAllContacts ? 'ALL' : selectedContactIds,
          variableMappings,
          concurrency,
          throttleMs,
        }),
      }),
    onSuccess: (data) => {
      setActiveRunId(data.runId);
      setStep(4);
      qc.invalidateQueries({ queryKey: ['bulk-sender-status'] });
      qc.invalidateQueries({ queryKey: ['bulk-sender-run', data.runId] });
      onNotify(
        `Enqueued ${data.queuedCount} async WhatsApp jobs via ${
          data.queueEngine === 'BULLMQ_REDIS' ? 'BullMQ/Redis' : 'Async Queue'
        }.`
      );
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const cancelRunMut = useMutation({
    mutationFn: (runId: string) =>
      apiFetch(`/api/v1/bulk-sender/runs/${runId}/cancel`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bulk-sender-status'] });
      if (activeRunId) qc.invalidateQueries({ queryKey: ['bulk-sender-run', activeRunId] });
      toast.info('Bulk send run cancelled');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  function toggleContact(id: string) {
    setTargetAllContacts(false);
    setValidationResult(null);
    setSelectedContactIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function selectOnlyVerifiedEligible() {
    setTargetAllContacts(false);
    setValidationResult(null);
    setSelectedContactIds(
      contacts
        .filter((c) => c.formatStatus === 'VALID' && c.consentStatus === 'VERIFIED' && !c.isSuppressed)
        .map((c) => c.id)
    );
  }

  function selectOnlyCategoryEligible(cat: BusinessType) {
    setTargetAllContacts(false);
    setContactCategoryFilter(cat);
    setValidationResult(null);
    setSelectedContactIds(
      contacts
        .filter(
          (c) =>
            (c.targetCategory || 'GENERAL') === cat &&
            c.formatStatus === 'VALID' &&
            c.consentStatus === 'VERIFIED' &&
            !c.isSuppressed
        )
        .map((c) => c.id)
    );
  }

  const queueStatus = statusQuery.data;
  const activeRun = runDetailQuery.data;
  const targetCountDisplay = targetAllContacts ? totalDirectoryContacts : selectedContactIds.length;
  const matchingCategoryEligibleCount = contacts.filter(
    (c) =>
      (c.targetCategory || 'GENERAL') === targetCategory &&
      c.formatStatus === 'VALID' &&
      c.consentStatus === 'VERIFIED' &&
      !c.isSuppressed
  ).length;

  const steps: Array<{ num: WizardStep; label: string }> = [
    { num: 1, label: 'Type' },
    { num: 2, label: 'Message' },
    { num: 3, label: 'Numbers & Consent' },
    { num: 4, label: 'Review & Submit' },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left Main Wizard Column */}
      <div className="lg:col-span-8 space-y-6">
        {/* Page Header */}
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Create New Campaign
          </h1>
          <p className="text-sm text-slate-500">
            Set up and submit a verified bulk WhatsApp campaign
          </p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 pt-1 tabular-nums">
            <span className="font-medium text-emerald-700">
              {getTargetCategoryLabel(targetCategory)}
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span>
              {campaignType === 'VIRTUAL_BUTTON' ? 'Virtual Button CTA' : 'Standard Template'}
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span>
              Queue:{' '}
              {queueStatus?.redisConfigured ? 'BullMQ + Redis' : 'Async Queue (In-Process)'}
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span>Adapter: {queueStatus?.whatsappMode || 'MOCK'}</span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span>Audience: {targetCountDisplay} selected</span>
          </div>
        </div>

        {/* 4-Step Interactive Wizard Bar */}
        <nav aria-label="Campaign builder steps" className="flex flex-wrap items-center gap-2">
          {steps.map((s, idx) => {
            const isActive = step === s.num;
            const isDone = step > s.num;
            return (
              <React.Fragment key={s.num}>
                <button
                  type="button"
                  onClick={() => setStep(s.num)}
                  className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : isDone
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span className="font-mono font-semibold">{s.num}</span>
                  <span>{s.label}</span>
                </button>
                {idx < steps.length - 1 && (
                  <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                )}
              </React.Fragment>
            );
          })}
        </nav>

        {/* Step 1: Target Business Category + Campaign Type */}
        {step === 1 && (
          <div className="space-y-5">
            <Card className="border-slate-200/90 shadow-none">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold text-slate-900">
                  Target Business Category
                </CardTitle>
                <CardDescription className="text-xs">
                  Pick your target industry so campaign name, objective, and message template auto-configure in one click.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {TARGET_CAMPAIGN_CATEGORIES.map((preset) => {
                  const active = targetCategory === preset.id;
                  const catContacts = contacts.filter(
                    (c) => (c.targetCategory || 'GENERAL') === preset.id
                  ).length;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => selectTargetCategoryPreset(preset)}
                      className={`text-left p-3 rounded-xl border transition-colors ${
                        active
                          ? 'border-emerald-600 bg-emerald-50/70'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div
                        className={`font-display text-xs font-semibold ${
                          active ? 'text-emerald-800' : 'text-slate-900'
                        }`}
                      >
                        {preset.shortLabel}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        {catContacts} {catContacts === 1 ? 'contact' : 'contacts'}
                      </div>
                    </button>
                  );
                })}
              </CardContent>
            </Card>

            <Card className="border-slate-200/90 shadow-none">
              <CardHeader>
                <CardTitle className="text-base font-semibold text-slate-900">
                  Campaign Type
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => setCampaignType('VIRTUAL_BUTTON')}
                  className={`text-left p-5 rounded-xl border-2 transition-colors space-y-2.5 ${
                    campaignType === 'VIRTUAL_BUTTON'
                      ? 'border-emerald-600 bg-emerald-50/50'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <MousePointerClick
                    className={`w-5 h-5 ${
                      campaignType === 'VIRTUAL_BUTTON' ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  />
                  <div>
                    <div className="font-display font-semibold text-sm text-emerald-800">
                      Virtual Button CTA
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Send bulk WhatsApp templates with interactive Call Now or Visit URL buttons.
                    </p>
                  </div>
                  <div className="text-[11px] font-medium text-slate-500 pt-1">
                    Audience ready: {totalDirectoryContacts} contacts
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setCampaignType('TEMPLATE_STANDARD')}
                  className={`text-left p-5 rounded-xl border-2 transition-colors space-y-2.5 ${
                    campaignType === 'TEMPLATE_STANDARD'
                      ? 'border-emerald-600 bg-emerald-50/50'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <MessageSquareText
                    className={`w-5 h-5 ${
                      campaignType === 'TEMPLATE_STANDARD' ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  />
                  <div>
                    <div className="font-display font-semibold text-sm text-slate-900">
                      Standard Broadcast
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Send approved personalized utility or promotional alerts with dynamic variables.
                    </p>
                  </div>
                  <div className="text-[11px] font-medium text-slate-500 pt-1">
                    Mode: {queueStatus?.whatsappMode || 'MOCK'} adapter
                  </div>
                </button>
              </CardContent>
            </Card>

            {/* Panel Rules Card matching Screenshot 3 */}
            <Card className="border-slate-200/90 shadow-none">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold text-slate-900">Panel rules</CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="divide-y divide-slate-100 text-xs">
                  <div className="py-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <dt className="sm:col-span-4 text-slate-500">Template approval</dt>
                    <dd className="sm:col-span-8 text-slate-900 font-medium">
                      Only Meta APPROVED templates can be queued for dispatch
                    </dd>
                  </div>
                  <div className="py-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <dt className="sm:col-span-4 text-slate-500">Consent gate</dt>
                    <dd className="sm:col-span-8 text-slate-900">
                      Only contacts with VERIFIED opt-in consent and valid E.164 phone are sent
                    </dd>
                  </div>
                  <div className="py-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <dt className="sm:col-span-4 text-slate-500">Opt-out suppression</dt>
                    <dd className="sm:col-span-8 text-slate-900">
                      STOP suppression list is checked pre-flight and again right before worker send
                    </dd>
                  </div>
                  <div className="py-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <dt className="sm:col-span-4 text-slate-500">Async queue engine</dt>
                    <dd className="sm:col-span-8 text-slate-900 font-mono">
                      {queueStatus?.redisConfigured
                        ? 'BullMQ + Redis Worker Queue'
                        : 'Async In-Process Worker Queue (Redis not configured)'}
                    </dd>
                  </div>
                  <div className="py-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <dt className="sm:col-span-4 text-slate-500">Worker throughput</dt>
                    <dd className="sm:col-span-8 text-slate-900 tabular-nums">
                      {concurrency} parallel workers · {throttleMs} ms delay per job
                    </dd>
                  </div>
                </dl>
              </CardContent>
            </Card>

            <div className="flex justify-end">
              <Button
                type="button"
                onClick={() => setStep(2)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-5"
              >
                <span>Continue to Message</span>
                <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 2: Message, Template & Variables */}
        {step === 2 && (
          <Card className="border-slate-200/90 shadow-none">
            <CardHeader>
              <CardTitle className="text-base font-semibold text-slate-900">
                Message &amp; Template Setup
              </CardTitle>
              <CardDescription className="text-xs">
                Choose an approved WhatsApp template and map variables to contact attributes. Watch
                the live phone preview update in real time.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="bulk-name" className="text-xs font-semibold text-slate-800">
                    Campaign Name
                  </Label>
                  <Input
                    id="bulk-name"
                    value={campaignName}
                    onChange={(e) => setCampaignName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bulk-tpl" className="text-xs font-semibold text-slate-800">
                    WhatsApp Template ({getTargetCategoryLabel(targetCategory)})
                  </Label>
                  <select
                    id="bulk-tpl"
                    value={selectedTemplateId}
                    onChange={(e) => setSelectedTemplateId(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm"
                  >
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} · {getTargetCategoryLabel(t.targetCategory)} · {t.approvalStatus}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bulk-obj" className="text-xs font-semibold text-slate-800">
                  Campaign Objective
                </Label>
                <Input
                  id="bulk-obj"
                  value={objective}
                  onChange={(e) => setObjective(e.target.value)}
                />
              </div>

              {selectedTemplate && selectedTemplate.approvalStatus !== 'APPROVED' && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <div>
                    Template <strong>{selectedTemplate.name}</strong> has status{' '}
                    <strong>{selectedTemplate.approvalStatus}</strong>. Submit and approve it in{' '}
                    <Link to="/app/templates" className="underline font-semibold">
                      Templates
                    </Link>{' '}
                    before bulk dispatching.
                  </div>
                </div>
              )}

              {variableMappings.length > 0 && (
                <div className="space-y-2.5 pt-3 border-t border-slate-100">
                  <div className="text-xs font-semibold text-slate-800">Template Variable Mapping</div>
                  <div className="space-y-2">
                    {variableMappings.map((mapping, idx) => (
                      <div
                        key={mapping.placeholder}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                      >
                        <div className="sm:col-span-2 font-mono text-xs font-semibold text-emerald-700">
                          {`{{${mapping.placeholder}}}`}
                        </div>
                        <div className="sm:col-span-5">
                          <select
                            value={mapping.sourceField}
                            onChange={(e) => {
                              const next = [...variableMappings];
                              next[idx] = {
                                ...mapping,
                                sourceField: e.target.value as VariableMapping['sourceField'],
                              };
                              setVariableMappings(next);
                              setValidationResult(null);
                            }}
                            className="flex h-8 w-full rounded-md border border-input bg-white px-2.5 text-xs"
                          >
                            <option value="fullName">Contact Full Name</option>
                            <option value="city">Contact City</option>
                            <option value="email">Contact Email</option>
                            <option value="phoneE164">Contact Phone (E.164)</option>
                            <option value="custom">Static Custom Value</option>
                          </select>
                        </div>
                        <div className="sm:col-span-5">
                          <Input
                            value={mapping.customValue}
                            onChange={(e) => {
                              const next = [...variableMappings];
                              next[idx] = { ...mapping, customValue: e.target.value };
                              setVariableMappings(next);
                              setValidationResult(null);
                            }}
                            placeholder="Fallback / static text"
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100">
                <div className="space-y-1">
                  <Label htmlFor="bulk-conc" className="text-xs">
                    Worker Concurrency (1–20)
                  </Label>
                  <Input
                    id="bulk-conc"
                    type="number"
                    min={1}
                    max={20}
                    value={concurrency}
                    onChange={(e) => setConcurrency(Number(e.target.value) || 4)}
                    className="h-8 text-xs tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bulk-throttle" className="text-xs">
                    Per-Job Throttle Delay (ms)
                  </Label>
                  <Input
                    id="bulk-throttle"
                    type="number"
                    min={0}
                    max={5000}
                    value={throttleMs}
                    onChange={(e) => setThrottleMs(Number(e.target.value) || 0)}
                    className="h-8 text-xs tabular-nums"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <Button type="button" variant="outline" onClick={() => setStep(1)} className="text-xs">
                  <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
                  Back
                </Button>
                <Button
                  type="button"
                  onClick={() => setStep(3)}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  <span>Continue to Numbers &amp; Consent</span>
                  <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Step 3: Numbers & Consent Validation */}
        {step === 3 && (
          <div className="space-y-5">
            <Card className="border-slate-200/90 shadow-none">
              <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-semibold text-slate-900">
                    Target Contacts (
                    {targetAllContacts
                      ? `All ${totalDirectoryContacts} active contacts`
                      : `${selectedContactIds.length} selected of ${totalDirectoryContacts}`}
                    )
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Select contacts and validate consent eligibility before queuing.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => selectOnlyCategoryEligible(targetCategory)}
                    className="text-xs h-8 border-emerald-200 text-emerald-800 hover:bg-emerald-50"
                  >
                    Match {getTargetCategoryLabel(targetCategory)} ({matchingCategoryEligibleCount})
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={selectOnlyVerifiedEligible}
                    className="text-xs h-8"
                  >
                    Eligible Only
                  </Button>
                  <Button
                    type="button"
                    variant={targetAllContacts ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => {
                      setTargetAllContacts(true);
                      setContactCategoryFilter('ALL');
                      setValidationResult(null);
                      setSelectedContactIds(contacts.map((c) => c.id));
                    }}
                    className={`text-xs h-8 ${targetAllContacts ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : ''}`}
                  >
                    All Contacts ({totalDirectoryContacts})
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setTargetAllContacts(false);
                      setValidationResult(null);
                      setSelectedContactIds([]);
                    }}
                    className="text-xs h-8"
                  >
                    Clear
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative flex-1 min-w-[210px] max-w-sm">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={contactSearch}
                      onChange={(e) => setContactSearch(e.target.value)}
                      placeholder="Search name, phone, city, or category..."
                      className="pl-8 h-8 text-xs"
                    />
                  </div>
                  <select
                    value={contactCategoryFilter}
                    onChange={(e) => setContactCategoryFilter(e.target.value as 'ALL' | BusinessType)}
                    className="h-8 rounded-md border border-input bg-white px-2.5 text-xs"
                  >
                    <option value="ALL">Category: All</option>
                    {TARGET_CAMPAIGN_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-lg">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">Pick</TableHead>
                        <TableHead>Contact</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Phone</TableHead>
                        <TableHead>City</TableHead>
                        <TableHead>Consent</TableHead>
                        <TableHead>Format</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredContacts.slice(0, 100).map((c) => {
                        const checked = targetAllContacts || selectedContactIds.includes(c.id);
                        return (
                          <TableRow key={c.id}>
                            <TableCell>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleContact(c.id)}
                                aria-label={`Select ${c.fullName || c.phoneRaw}`}
                                className="rounded border-slate-300 text-emerald-600"
                              />
                            </TableCell>
                            <TableCell className="text-xs font-medium text-slate-900">
                              {c.fullName || 'Unnamed'}
                            </TableCell>
                            <TableCell className="text-xs text-slate-700">
                              {getTargetCategoryLabel(c.targetCategory)}
                            </TableCell>
                            <TableCell className="font-mono text-xs text-slate-600">
                              {c.phoneE164 || c.phoneRaw}
                            </TableCell>
                            <TableCell className="text-xs text-slate-600">{c.city || '-'}</TableCell>
                            <TableCell className="text-xs">
                              <span
                                className={
                                  c.isSuppressed
                                    ? 'text-red-700 font-medium'
                                    : c.consentStatus === 'VERIFIED'
                                      ? 'text-emerald-700 font-medium'
                                      : 'text-amber-700'
                                }
                              >
                                {c.isSuppressed ? 'SUPPRESSED' : c.consentStatus}
                              </span>
                            </TableCell>
                            <TableCell className="text-xs text-slate-600">{c.formatStatus}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep(2)}
                    className="text-xs"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
                    Back
                  </Button>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={
                        !selectedTemplateId ||
                        (!targetAllContacts && selectedContactIds.length === 0) ||
                        validateMut.isPending
                      }
                      onClick={() => validateMut.mutate()}
                      className="text-xs border-emerald-200 text-emerald-800 hover:bg-emerald-50"
                    >
                      {validateMut.isPending ? (
                        <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5 mr-1.5 text-emerald-700" />
                      )}
                      Validate Consent &amp; Template
                    </Button>

                    <Button
                      type="button"
                      onClick={() => setStep(4)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <span>Review &amp; Submit</span>
                      <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Pre-Flight Validation Breakdown */}
            {validationResult && (
              <Card className="border-slate-200/90 shadow-none">
                <CardHeader>
                  <CardTitle className="text-base">Pre-Flight Consent Validation Summary</CardTitle>
                  <CardDescription className="text-xs">
                    Each selected contact was verified against template approval, E.164 format, STOP
                    suppression, and verified opt-in consent.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                      <div className="text-[11px] text-emerald-800">Eligible to Queue</div>
                      <div className="font-mono text-lg font-semibold text-emerald-900 tabular-nums">
                        {validationResult.eligibleCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[11px] text-slate-500">No Verified Consent</div>
                      <div className="font-mono text-lg font-semibold text-amber-700 tabular-nums">
                        {validationResult.excludedNoConsent}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[11px] text-slate-500">Suppressed (STOP)</div>
                      <div className="font-mono text-lg font-semibold text-red-700 tabular-nums">
                        {validationResult.excludedSuppressed}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[11px] text-slate-500">Invalid Format</div>
                      <div className="font-mono text-lg font-semibold text-slate-800 tabular-nums">
                        {validationResult.excludedInvalidFormat}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[11px] text-slate-500">Missing Variables</div>
                      <div className="font-mono text-lg font-semibold text-slate-800 tabular-nums">
                        {validationResult.missingVariableCount}
                      </div>
                    </div>
                  </div>

                  {validationResult.eligibleCount === 0 && validationResult.excludedNoConsent > 0 && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                        <span>
                          Zero selected contacts have <strong>VERIFIED</strong> opt-in consent.
                          Review and verify contact consent evidence before queuing WhatsApp broadcasts.
                        </span>
                      </div>
                      <Link
                        to="/app/consent"
                        className="inline-flex items-center justify-center px-3 py-1.5 rounded-md bg-amber-900 text-white font-medium whitespace-nowrap hover:bg-amber-800"
                      >
                        Verify Consent
                      </Link>
                    </div>
                  )}

                  <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-lg">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Contact</TableHead>
                          <TableHead>Phone</TableHead>
                          <TableHead>Result</TableHead>
                          <TableHead>Reason</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {validationResult.results.slice(0, 60).map((row) => (
                          <TableRow key={row.contactId}>
                            <TableCell className="text-xs font-medium text-slate-900">
                              {row.fullName || 'Unnamed'}
                            </TableCell>
                            <TableCell className="font-mono text-xs text-slate-600">
                              {row.phoneE164 || row.phoneRaw}
                            </TableCell>
                            <TableCell className="text-xs font-medium">
                              {row.eligible ? (
                                <span className="inline-flex items-center gap-1 text-emerald-700">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  ELIGIBLE
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-red-700">
                                  <XCircle className="w-3.5 h-3.5" />
                                  {row.reasonCode}
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-xs text-slate-600">{row.reasonMessage}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {/* Step 4: Review, Enqueue & Real-Time Job Monitor */}
        {step === 4 && (
          <div className="space-y-5">
            <Card className="border-slate-200/90 shadow-none">
              <CardHeader>
                <CardTitle className="text-base font-semibold text-slate-900">
                  Review &amp; Submit Async Bulk Job
                </CardTitle>
                <CardDescription className="text-xs">
                  Confirm template, consent screening, and worker queue parameters before dispatch.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <dl className="divide-y divide-slate-100 text-xs">
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="text-slate-500">Campaign Name</dt>
                    <dd className="font-semibold text-slate-900">{campaignName}</dd>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="text-slate-500">Target Business Category</dt>
                    <dd className="font-medium text-emerald-700">
                      {getTargetCategoryLabel(targetCategory)}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="text-slate-500">Campaign Type</dt>
                    <dd className="text-slate-900">
                      {campaignType === 'VIRTUAL_BUTTON' ? 'Virtual Button CTA' : 'Standard Broadcast'}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="text-slate-500">Template</dt>
                    <dd className="text-slate-900 font-medium">
                      {selectedTemplate
                        ? `${selectedTemplate.name} (${selectedTemplate.approvalStatus})`
                        : 'None selected'}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="text-slate-500">Target Contacts</dt>
                    <dd className="text-slate-900 tabular-nums">
                      {targetAllContacts
                        ? `All ${totalDirectoryContacts} active contacts`
                        : `${selectedContactIds.length} selected contacts`}
                      {validationResult ? ` (${validationResult.eligibleCount} verified eligible)` : ''}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="text-slate-500">Worker Engine</dt>
                    <dd className="font-mono text-slate-900">
                      {queueStatus?.redisConfigured ? 'BullMQ + Redis' : 'Async Queue (No Redis)'} ·{' '}
                      {concurrency} workers · {throttleMs}ms
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep(3)}
                    className="text-xs"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
                    Back
                  </Button>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={validateMut.isPending || !selectedTemplateId}
                      onClick={() => validateMut.mutate()}
                      className="text-xs"
                    >
                      {validateMut.isPending ? (
                        <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5 mr-1.5 text-emerald-700" />
                      )}
                      Re-Validate Consent
                    </Button>
                    <Button
                      type="button"
                      disabled={
                        !selectedTemplateId ||
                        (!targetAllContacts && selectedContactIds.length === 0) ||
                        enqueueMut.isPending ||
                        (validationResult !== null &&
                          (!validationResult.templateValid || validationResult.eligibleCount === 0))
                      }
                      onClick={() => enqueueMut.mutate()}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      {enqueueMut.isPending ? (
                        <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5 mr-1.5" />
                      )}
                      Submit &amp; Enqueue Bulk Send
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Async Queue Monitor & Run History (Always Accessible Below Wizard) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 pt-2">
          <Card className="xl:col-span-5 border-slate-200/90 shadow-none">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <div>
                <CardTitle className="text-sm font-semibold">Recent Queue Runs</CardTitle>
                <CardDescription className="text-xs">Select a run to inspect jobs</CardDescription>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => statusQuery.refetch()}
                className="h-8 w-8"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </Button>
            </CardHeader>
            <CardContent className="space-y-2">
              {(queueStatus?.recentRuns || []).length === 0 ? (
                <div className="text-xs text-slate-500 py-5 text-center">
                  No bulk send runs queued yet.
                </div>
              ) : (
                queueStatus?.recentRuns.map((run) => (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() => setActiveRunId(run.id)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors ${
                      activeRunId === run.id
                        ? 'border-emerald-600 bg-emerald-50/50'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                      <span className="truncate">{run.campaignName}</span>
                      <span className="text-[11px] font-mono text-emerald-700">{run.status}</span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
                      {run.processedCount}/{run.queuedCount} processed · {run.failedCount} failed ·{' '}
                      {run.skippedCount} skipped
                    </div>
                  </button>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="xl:col-span-7 border-slate-200/90 shadow-none">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <div>
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Send className="w-4 h-4 text-emerald-700" />
                  Async Job Monitor
                </CardTitle>
                <CardDescription className="text-xs">
                  {activeRun
                    ? `${activeRun.campaignName} · ${activeRun.status}`
                    : 'Enqueue a campaign or select a run to inspect jobs'}
                </CardDescription>
              </div>
              {activeRun && (activeRun.status === 'QUEUED' || activeRun.status === 'PROCESSING') && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => cancelRunMut.mutate(activeRun.id)}
                  className="text-xs text-red-600"
                >
                  Cancel Run
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {activeRun ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Queued</div>
                      <div className="font-mono text-sm font-semibold tabular-nums">
                        {activeRun.queuedCount}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Delivered</div>
                      <div className="font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                        {activeRun.deliveredCount}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Read</div>
                      <div className="font-mono text-sm font-semibold text-emerald-800 tabular-nums">
                        {activeRun.readCount}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Failed</div>
                      <div className="font-mono text-sm font-semibold text-red-700 tabular-nums">
                        {activeRun.failedCount}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Skipped</div>
                      <div className="font-mono text-sm font-semibold text-slate-700 tabular-nums">
                        {activeRun.skippedCount}
                      </div>
                    </div>
                  </div>

                  <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-lg">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Recipient</TableHead>
                          <TableHead>Phone</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Detail</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {activeRun.jobs.slice(0, 60).map((job) => (
                          <TableRow key={job.jobId}>
                            <TableCell className="text-xs font-medium text-slate-900">
                              {job.fullName || 'Unnamed'}
                            </TableCell>
                            <TableCell className="font-mono text-xs text-slate-600">
                              {job.phoneE164 || '-'}
                            </TableCell>
                            <TableCell className="text-xs font-semibold">
                              <span
                                className={
                                  job.status === 'DELIVERED' || job.status === 'READ'
                                    ? 'text-emerald-700'
                                    : job.status === 'FAILED'
                                      ? 'text-red-700'
                                      : job.status === 'PROCESSING'
                                        ? 'text-blue-700'
                                        : 'text-slate-500'
                                }
                              >
                                {job.status}
                              </span>
                            </TableCell>
                            <TableCell className="text-xs text-slate-600 max-w-[180px] truncate">
                              {job.errorMessage || job.renderedBody || job.providerMessageId || '-'}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              ) : (
                <div className="py-8 text-center text-xs text-slate-500">
                  Submit a campaign or select a run from the left to monitor async worker jobs.
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Right Sticky LIVE PREVIEW Phone Column */}
      <aside className="lg:col-span-4 lg:sticky lg:top-6 space-y-3">
        <div className="text-center text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
          LIVE PREVIEW
        </div>
        <WhatsAppPhoneMockup
          businessName={activeWorkspace?.name || 'VSW Campaign AI'}
          subtitle="online"
          headerText={step === 1 ? undefined : selectedTemplate?.headerText}
          bodyText={step === 1 ? undefined : previewText}
          footerText={step === 1 ? undefined : selectedTemplate?.footerText}
          ctaText={
            step === 1 || campaignType !== 'VIRTUAL_BUTTON'
              ? undefined
              : selectedTemplate?.ctaText || 'Visit Us'
          }
          brandColor={selectedTemplate?.brandColor || '#16a34a'}
          emptyStateText={
            step === 1
              ? 'Select a template in Step 2 to preview your WhatsApp message'
              : 'Your message preview will appear here'
          }
        />
      </aside>
    </div>
  );
}
