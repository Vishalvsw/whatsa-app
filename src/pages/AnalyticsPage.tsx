import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Bot,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Download,
  Flame,
  GitBranch,
  ListChecks,
  MessageSquare,
  Send,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { TARGET_CAMPAIGN_CATEGORIES, getTargetCategoryLabel } from '../../packages/shared/index';
import type { BusinessType } from '../../packages/types/index';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

interface CategoryAnalyticsRow {
  category: string;
  contactsCount: number;
  verifiedCount: number;
  campaignsCount: number;
  sent: number;
  delivered: number;
  read: number;
  readRatePct: number;
}

interface DailyTrendPoint {
  date: string;
  label: string;
  sent: number;
  delivered: number;
  read: number;
}

interface SalesPipelineAnalytics {
  totalIncomingEnquiries: number;
  aiResponses: number;
  humanHandledConversations: number;
  leadsCaptured: number;
  hotLeads: number;
  warmLeads: number;
  coldLeads: number;
  incompleteEnquiries: number;
  appointmentsBooked: number;
  followupsPending: number;
  followupsCompleted: number;
  leadConversionRatePct: number;
  avgResponseTimeSeconds: number;
}

interface WorkspaceAnalyticsResponse {
  workspaceId: string;
  businessName: string;
  funnel: {
    totalContacts: number;
    validContacts: number;
    verifiedContacts: number;
    suppressedContacts: number;
    totalAccepted: number;
    totalDelivered: number;
    totalRead: number;
    totalFailed: number;
    deliveryRatePct: number;
    readRatePct: number;
    optOutRatePct: number;
  };
  inbox: {
    totalConversations: number;
    needsHumanCount: number;
    aiActiveCount: number;
    humanActiveCount: number;
    resolvedCount: number;
    aiReplyMessages: number;
    humanReplyMessages: number;
    aiResolutionRatePct: number;
  };
  automations: {
    totalRules: number;
    enabledRules: number;
    totalExecutions: number;
  };
  credits: {
    balance: number;
    totalSpent: number;
  };
  salesPipeline?: SalesPipelineAnalytics;
  sales_pipeline?: {
    total_incoming_enquiries: number;
    ai_responses: number;
    human_handled_conversations: number;
    leads_captured: number;
    hot_leads: number;
    warm_leads: number;
    cold_leads: number;
    incomplete_enquiries: number;
    appointments_booked: number;
    followups_pending: number;
    followups_completed: number;
    lead_conversion_rate_pct: number;
    avg_response_time_seconds: number;
  };
  categoryBreakdown: CategoryAnalyticsRow[];
  dailyTrend: DailyTrendPoint[];
}

export function AnalyticsPage() {
  const { activeWorkspace } = useAuth();
  const wsId = activeWorkspace?.id;
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | BusinessType>('ALL');
  const [windowDays, setWindowDays] = useState<14 | 7>(14);

  const analyticsQuery = useQuery({
    queryKey: ['workspace-analytics', wsId],
    enabled: Boolean(wsId),
    queryFn: () => apiFetch<WorkspaceAnalyticsResponse>('/api/v1/analytics'),
  });

  const data = analyticsQuery.data;

  const filteredCategories = useMemo(() => {
    if (!data) return [];
    if (categoryFilter === 'ALL') return data.categoryBreakdown;
    return data.categoryBreakdown.filter((row) => row.category === categoryFilter);
  }, [data, categoryFilter]);

  const visibleTrend = useMemo(() => {
    if (!data) return [];
    return windowDays === 7 ? data.dailyTrend.slice(-7) : data.dailyTrend;
  }, [data, windowDays]);

  const pipeline: SalesPipelineAnalytics = useMemo(() => {
    if (data?.salesPipeline) return data.salesPipeline;
    const sp = data?.sales_pipeline;
    if (sp) {
      return {
        totalIncomingEnquiries: sp.total_incoming_enquiries,
        aiResponses: sp.ai_responses,
        humanHandledConversations: sp.human_handled_conversations,
        leadsCaptured: sp.leads_captured,
        hotLeads: sp.hot_leads,
        warmLeads: sp.warm_leads,
        coldLeads: sp.cold_leads,
        incompleteEnquiries: sp.incomplete_enquiries,
        appointmentsBooked: sp.appointments_booked,
        followupsPending: sp.followups_pending,
        followupsCompleted: sp.followups_completed,
        leadConversionRatePct: sp.lead_conversion_rate_pct,
        avgResponseTimeSeconds: sp.avg_response_time_seconds,
      };
    }
    return {
      totalIncomingEnquiries: 0,
      aiResponses: data?.inbox.aiReplyMessages || 0,
      humanHandledConversations: (data?.inbox.humanActiveCount || 0) + (data?.inbox.needsHumanCount || 0),
      leadsCaptured: 0,
      hotLeads: 0,
      warmLeads: 0,
      coldLeads: 0,
      incompleteEnquiries: 0,
      appointmentsBooked: 0,
      followupsPending: 0,
      followupsCompleted: 0,
      leadConversionRatePct: 0,
      avgResponseTimeSeconds: 0,
    };
  }, [data]);

  function handleExportCsv() {
    if (!data) return;
    const headers = [
      'Category',
      'Contacts',
      'Verified Consent',
      'Campaigns',
      'Sent',
      'Delivered',
      'Read',
      'Read Rate (%)',
    ];
    const rows = filteredCategories.map((row) => [
      `"${getTargetCategoryLabel(row.category).replace(/"/g, '""')}"`,
      row.contactsCount,
      row.verifiedCount,
      row.campaignsCount,
      row.sent,
      row.delivered,
      row.read,
      row.readRatePct,
    ]);
    const pipelineSummaryRows = [
      '',
      'Sales Pipeline Metric,Value',
      `Incoming Enquiries,${pipeline.totalIncomingEnquiries}`,
      `AI Responses,${pipeline.aiResponses}`,
      `Human-Handled Conversations,${pipeline.humanHandledConversations}`,
      `Leads Captured,${pipeline.leadsCaptured}`,
      `Hot Leads,${pipeline.hotLeads}`,
      `Warm Leads,${pipeline.warmLeads}`,
      `Cold Leads,${pipeline.coldLeads}`,
      `Incomplete Enquiries,${pipeline.incompleteEnquiries}`,
      `Appointments Booked,${pipeline.appointmentsBooked}`,
      `Follow-Ups Pending,${pipeline.followupsPending}`,
      `Follow-Ups Completed,${pipeline.followupsCompleted}`,
      `Lead Conversion Rate (%),${pipeline.leadConversionRatePct}`,
      `Avg First Response Time (s),${pipeline.avgResponseTimeSeconds}`,
    ];
    const csv = [headers.join(','), ...rows.map((r) => r.join(',')), ...pipelineSummaryRows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(data.businessName || 'workspace').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-analytics.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('Analytics report exported as CSV');
  }

  if (analyticsQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-72" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-80 rounded-xl" />
      </div>
    );
  }

  if (analyticsQuery.error || !data) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
        {analyticsQuery.error instanceof Error
          ? analyticsQuery.error.message
          : 'Unable to load workspace analytics.'}
      </div>
    );
  }

  const totalReplies = data.inbox.aiReplyMessages + data.inbox.humanReplyMessages;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Workspace Analytics &amp; Reports
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Delivery funnel, industry segment performance, AI resolution rate, and opt-out health for {data.businessName}.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={handleExportCsv}
          className="h-10 px-4 whitespace-nowrap shrink-0 text-xs font-medium"
        >
          <Download className="w-4 h-4 mr-1.5" />
          Export CSV Report
        </Button>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Verified Audience</span>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-3 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {data.funnel.verifiedContacts.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            of {data.funnel.totalContacts.toLocaleString()} contacts · {data.funnel.optOutRatePct}% opt-out
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Delivery Rate</span>
            <Send className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-3 font-display text-2xl font-bold text-emerald-700 tabular-nums">
            {data.funnel.deliveryRatePct}%
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {data.funnel.totalDelivered.toLocaleString()} delivered / {data.funnel.totalAccepted.toLocaleString()} sent
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Read Engagement</span>
            <CheckCircle2 className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-3 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {data.funnel.readRatePct}%
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {data.funnel.totalRead.toLocaleString()} messages read · {data.funnel.totalFailed.toLocaleString()} failed
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>AI Resolution Share</span>
            <Bot className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="mt-3 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {data.inbox.aiResolutionRatePct}%
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {data.inbox.aiReplyMessages} AI · {data.inbox.humanReplyMessages} human replies
          </div>
        </div>
      </div>

      {/* Phase 8: AI Sales, Lead Qualification, Booking & Follow-up Pipeline */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              AI Sales, Lead Qualification &amp; Booking Pipeline
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live funnel metrics calculated directly from inbound WhatsApp enquiries, qualified leads, appointments, and follow-up executions.
            </p>
          </div>
          <div className="text-xs font-mono text-slate-600 tabular-nums">
            Avg Response Time: <span className="font-semibold text-slate-900">{pipeline.avgResponseTimeSeconds}s</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Incoming Enquiries</span>
              <MessageSquare className="w-4 h-4 text-slate-600" />
            </div>
            <div className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums">
              {pipeline.totalIncomingEnquiries.toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
              {pipeline.aiResponses} AI · {pipeline.humanHandledConversations} human-handled
            </div>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Leads Captured</span>
              <Flame className="w-4 h-4 text-rose-600" />
            </div>
            <div className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums">
              {pipeline.leadsCaptured.toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-slate-600 tabular-nums">
              <span className="text-rose-700 font-medium">{pipeline.hotLeads} Hot</span>
              {' · '}
              <span className="text-amber-700 font-medium">{pipeline.warmLeads} Warm</span>
              {' · '}
              <span>{pipeline.coldLeads} Cold</span>
            </div>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Lead Conversion</span>
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="mt-2 font-mono text-xl font-bold text-emerald-700 tabular-nums">
              {pipeline.leadConversionRatePct}%
            </div>
            <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
              {pipeline.incompleteEnquiries} incomplete enquiries
            </div>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Appointments Booked</span>
              <CalendarCheck className="w-4 h-4 text-blue-600" />
            </div>
            <div className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums">
              {pipeline.appointmentsBooked.toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Demos, consultations &amp; site visits
            </div>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Follow-Up Queue</span>
              <ListChecks className="w-4 h-4 text-violet-600" />
            </div>
            <div className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums">
              {pipeline.followupsCompleted.toLocaleString()} done
            </div>
            <div className="mt-1 text-[11px] text-slate-500 tabular-nums flex items-center gap-1">
              <Clock className="w-3 h-3 text-slate-400" />
              <span>{pipeline.followupsPending} pending reminders</span>
            </div>
          </div>
        </div>
      </section>

      {/* Daily Delivery & Read Funnel Chart */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Daily Message Funnel ({windowDays}-Day Window)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Accepted dispatches compared with delivered and read confirmations.
            </p>
          </div>
          <div className="inline-flex p-1 bg-slate-100 border border-slate-200 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setWindowDays(14)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                windowDays === 14 ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              14 Days
            </button>
            <button
              type="button"
              onClick={() => setWindowDays(7)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                windowDays === 7 ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              7 Days
            </button>
          </div>
        </div>

        <div className="w-full h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={visibleTrend} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={{ stroke: '#e2e8f0' }}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} iconType="circle" />
              <Bar dataKey="sent" name="Sent" fill="#94a3b8" radius={[4, 4, 0, 0]} maxBarSize={20} />
              <Bar dataKey="delivered" name="Delivered" fill="#16a34a" radius={[4, 4, 0, 0]} maxBarSize={20} />
              <Bar dataKey="read" name="Read" fill="#0f172a" radius={[4, 4, 0, 0]} maxBarSize={20} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Operational Split: Live Inbox SLA + Automation & Credits */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Live Inbox &amp; Human Takeover Split
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Current conversation routing between AI Receptionist and support agents.
              </p>
            </div>
            <MessageSquare className="w-4 h-4 text-slate-400 shrink-0" />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/70">
              <div className="text-[11px] text-slate-500">Total Threads</div>
              <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {data.inbox.totalConversations}
              </div>
            </div>
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/70">
              <div className="text-[11px] text-slate-500">AI Active</div>
              <div className="mt-1 font-mono text-lg font-semibold text-emerald-700 tabular-nums">
                {data.inbox.aiActiveCount}
              </div>
            </div>
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/70">
              <div className="text-[11px] text-slate-500">Needs Human</div>
              <div className="mt-1 font-mono text-lg font-semibold text-amber-700 tabular-nums">
                {data.inbox.needsHumanCount}
              </div>
            </div>
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/70">
              <div className="text-[11px] text-slate-500">Resolved</div>
              <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {data.inbox.resolvedCount}
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
              <span>Outbound Reply Share ({totalReplies} total replies)</span>
              <span className="font-mono font-semibold text-slate-900">
                {data.inbox.aiResolutionRatePct}% AI · {100 - data.inbox.aiResolutionRatePct}% Human
              </span>
            </div>
            <svg
              viewBox="0 0 100 4"
              preserveAspectRatio="none"
              aria-label={`AI replies ${data.inbox.aiResolutionRatePct}%, human replies ${100 - data.inbox.aiResolutionRatePct}%`}
              className="w-full h-2.5 rounded-full overflow-hidden bg-slate-100 block"
            >
              <rect x="0" y="0" width="100" height="4" fill="#f1f5f9" />
              <rect
                x="0"
                y="0"
                width={Math.min(100, Math.max(0, data.inbox.aiResolutionRatePct))}
                height="4"
                fill="#16a34a"
              />
            </svg>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Automation &amp; Credit Efficiency
          </h2>

          <div className="divide-y divide-slate-100 text-xs">
            <div className="py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-slate-600">
                <GitBranch className="w-4 h-4 text-emerald-600" />
                <span>Enabled Automation Rules</span>
              </div>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {data.automations.enabledRules} / {data.automations.totalRules}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-slate-600">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Automated Executions</span>
              </div>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {data.automations.totalExecutions.toLocaleString()}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-slate-600">
                <Wallet className="w-4 h-4 text-violet-600" />
                <span>Credits Remaining</span>
              </div>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {data.credits.balance.toLocaleString()}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-slate-600">
                <Send className="w-4 h-4 text-slate-500" />
                <span>Credits Consumed</span>
              </div>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {data.credits.totalSpent.toLocaleString()}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Target Business Category Performance Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Performance by Business Category
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Compare verified contact coverage and read rates across your target segments.
            </p>
          </div>

          <select
            aria-label="Filter category table"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | BusinessType)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
          >
            <option value="ALL">All Categories</option>
            {TARGET_CAMPAIGN_CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.label}
              </option>
            ))}
          </select>
        </div>

        {filteredCategories.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No contacts or campaigns recorded for the selected category yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Target Category</th>
                  <th className="py-2.5 px-4 text-right">Contacts</th>
                  <th className="py-2.5 px-4 text-right">Verified</th>
                  <th className="py-2.5 px-4 text-right">Campaigns</th>
                  <th className="py-2.5 px-4 text-right">Sent</th>
                  <th className="py-2.5 px-4 text-right">Delivered</th>
                  <th className="py-2.5 px-4 text-right">Read</th>
                  <th className="py-2.5 px-4 text-right">Read Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredCategories.map((row) => (
                  <tr key={row.category} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {getTargetCategoryLabel(row.category)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {row.contactsCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-emerald-700">
                      {row.verifiedCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {row.campaignsCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {row.sent}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {row.delivered}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {row.read}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                      {row.readRatePct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
