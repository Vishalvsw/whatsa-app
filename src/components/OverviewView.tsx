import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  Calendar,
  CheckCircle2,
  MousePointerClick,
  Radio,
  Repeat,
  Send,
  ShieldCheck,
  ShoppingBag,
  Target,
  Wallet,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { CampaignPerformanceChart } from './CampaignPerformanceChart';
import type {
  AppointmentListResponse,
  FollowUpTaskListResponse,
  LeadListResponse,
  NavSection,
  OverviewMetrics,
} from '../types';

export function OverviewView({ onNavigate }: { onNavigate: (section: NavSection) => void }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['overview-metrics'],
    queryFn: () => apiFetch<OverviewMetrics>('/api/v1/overview'),
  });

  const leadsQuery = useQuery({
    queryKey: ['overview-leads'],
    queryFn: () => apiFetch<LeadListResponse>('/api/v1/leads'),
  });

  const appointmentsQuery = useQuery({
    queryKey: ['overview-appointments'],
    queryFn: () => apiFetch<AppointmentListResponse>('/api/v1/appointments'),
  });

  const followupsQuery = useQuery({
    queryKey: ['overview-followups'],
    queryFn: () => apiFetch<FollowUpTaskListResponse>('/api/v1/followups/tasks'),
  });

  if (isLoading) {
    return (
      <div className="space-y-8">
        <div className="space-y-2">
          <div className="h-8 w-44 bg-slate-100 rounded-lg animate-pulse" />
          <div className="h-4 w-72 bg-slate-100 rounded animate-pulse" />
        </div>
        <div className="h-28 w-full sm:w-80 bg-slate-100 rounded-xl animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-slate-100 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 bg-slate-100 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
        {error instanceof Error ? error.message : 'Unable to load workspace metrics.'}
      </div>
    );
  }

  const fallbackMonth = new Date().toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  const monthLabel = data.thisMonth?.label || fallbackMonth;
  const creditBalance = data.credits?.balance ?? 1065;
  const messagesSentThisMonth = data.thisMonth?.messagesSent ?? data.campaignTotals.acceptedTotal;
  const creditsUsedThisMonth = data.thisMonth?.creditsUsed ?? data.campaignTotals.acceptedTotal;
  const campaignsThisMonth = data.thisMonth?.campaignsCount ?? data.campaignTotals.total;

  return (
    <div className="space-y-8">
      {/* Page Heading */}
      <div>
        <h1 className="font-display text-[26px] font-bold tracking-tight text-slate-900 leading-tight">
          My Dashboard
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Your campaigns, credits, and WhatsApp status
        </p>
      </div>

      {/* Section 1: My Credit Balance */}
      <section className="space-y-3">
        <h2 className="font-display text-[15px] font-semibold text-slate-900">
          My Credit Balance
        </h2>
        <button
          type="button"
          onClick={() => onNavigate('billing')}
          className="w-full sm:w-[320px] text-left p-5 bg-white border border-violet-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-violet-300 hover:shadow-sm transition-all touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              VIRTUAL BUTTON CREDITS
            </span>
            <MousePointerClick className="w-4 h-4 text-violet-600 shrink-0" />
          </div>
          <div className="mt-3 font-display text-[28px] font-bold text-violet-600 tabular-nums leading-none">
            {creditBalance.toLocaleString()}
          </div>
        </button>
      </section>

      {/* Section 2: My Campaigns */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-[15px] font-semibold text-slate-900">My Campaigns</h2>
          <button
            type="button"
            onClick={() => onNavigate('campaigns')}
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 whitespace-nowrap min-h-[36px] touch-manipulation"
          >
            <span>View All</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('campaigns')}
            className="text-left p-5 bg-white border border-slate-200/80 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 transition-colors touch-manipulation"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Total</span>
              <Radio className="w-4 h-4 text-slate-500 shrink-0" />
            </div>
            <div className="mt-4 font-display text-[26px] font-bold text-slate-900 tabular-nums leading-none">
              {data.campaignTotals.total}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('bulk-sender')}
            className="text-left p-5 bg-white border border-slate-200/80 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 transition-colors touch-manipulation"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Sending Now</span>
              <Activity className="w-4 h-4 text-blue-600 shrink-0" />
            </div>
            <div className="mt-4 font-display text-[26px] font-bold text-slate-900 tabular-nums leading-none">
              {data.campaignTotals.processing}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('campaigns')}
            className="text-left p-5 bg-white border border-slate-200/80 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 transition-colors touch-manipulation"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Completed</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            </div>
            <div className="mt-4 font-display text-[26px] font-bold text-emerald-600 tabular-nums leading-none">
              {data.campaignTotals.completed}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('campaigns')}
            className="text-left p-5 bg-white border border-slate-200/80 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 transition-colors touch-manipulation"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Not approved</span>
              <XCircle className="w-4 h-4 text-red-500 shrink-0" />
            </div>
            <div className="mt-4 font-display text-[26px] font-bold text-red-600 tabular-nums leading-none">
              {data.campaignTotals.pendingApproval}
            </div>
          </button>
        </div>
      </section>

      {/* Section 3: This Month */}
      <section className="space-y-3">
        <div className="space-y-1">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="font-display text-[15px] font-semibold text-slate-900">This Month</h2>
            <button
              type="button"
              onClick={() => onNavigate('billing')}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0 min-h-[36px] self-start sm:self-auto touch-manipulation"
            >
              <span>See your full credit position</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-xs text-slate-500">
            {monthLabel} only. Credits used is{' '}
            <span className="font-semibold text-slate-700">before refunds</span> — for what you have
            actually spent after refunds, see your credit position.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('campaigns')}
            className="text-left p-5 bg-white border border-slate-200/80 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 transition-colors touch-manipulation"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Messages Sent</span>
              <Send className="w-4 h-4 text-emerald-600 shrink-0" />
            </div>
            <div className="mt-4 font-display text-[26px] font-bold text-slate-900 tabular-nums leading-none">
              {messagesSentThisMonth.toLocaleString()}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('billing')}
            className="text-left p-5 bg-white border border-slate-200/80 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 transition-colors touch-manipulation"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Credits Used</span>
              <Wallet className="w-4 h-4 text-amber-500 shrink-0" />
            </div>
            <div className="mt-4 font-display text-[26px] font-bold text-slate-900 tabular-nums leading-none">
              {creditsUsedThisMonth.toLocaleString()}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('campaigns')}
            className="text-left p-5 bg-white border border-slate-200/80 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 transition-colors touch-manipulation"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Campaigns</span>
              <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
            </div>
            <div className="mt-4 font-display text-[26px] font-bold text-slate-900 tabular-nums leading-none">
              {campaignsThisMonth.toLocaleString()}
            </div>
          </button>
        </div>
      </section>

      {/* Section 4: AI Sales & Booking Pipeline */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-[15px] font-semibold text-slate-900">
            AI Sales &amp; Booking Pipeline
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('chatbot')}
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 whitespace-nowrap min-h-[36px] touch-manipulation"
          >
            <span>Configure 24/7 AI Bot</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('leads')}
            className="text-left p-5 bg-white border border-slate-200/80 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 transition-colors touch-manipulation"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Hot &amp; Warm Leads</span>
              <Target className="w-4 h-4 text-emerald-600 shrink-0" />
            </div>
            <div className="mt-4 font-display text-[26px] font-bold text-slate-900 tabular-nums leading-none">
              {((leadsQuery.data?.counts.hot || 0) + (leadsQuery.data?.counts.warm || 0)).toLocaleString()}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
              {leadsQuery.data?.counts.hot || 0} hot · {leadsQuery.data?.counts.incomplete || 0} incomplete
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('appointments')}
            className="text-left p-5 bg-white border border-slate-200/80 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 transition-colors touch-manipulation"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Upcoming Bookings</span>
              <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
            </div>
            <div className="mt-4 font-display text-[26px] font-bold text-slate-900 tabular-nums leading-none">
              {(appointmentsQuery.data?.items || []).filter(
                (a) => a.status === 'CONFIRMED' || a.status === 'RESCHEDULED'
              ).length}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
              {appointmentsQuery.data?.total || 0} total demos &amp; site visits
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('followups')}
            className="text-left p-5 bg-white border border-slate-200/80 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 transition-colors touch-manipulation"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Pending Follow-ups</span>
              <Repeat className="w-4 h-4 text-amber-600 shrink-0" />
            </div>
            <div className="mt-4 font-display text-[26px] font-bold text-slate-900 tabular-nums leading-none">
              {followupsQuery.data?.counts.pending || 0}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
              {followupsQuery.data?.counts.sent || 0} dispatched · opt-out protected
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('catalog')}
            className="text-left p-5 bg-white border border-slate-200/80 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 transition-colors touch-manipulation"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">AI Chatbot &amp; Catalog</span>
              <ShoppingBag className="w-4 h-4 text-violet-600 shrink-0" />
            </div>
            <div className="mt-4 flex items-center gap-2 font-display text-sm font-semibold text-emerald-700">
              <Bot className="w-4 h-4" />
              <span>Manage Catalog &amp; Flows</span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500">
              EN · HI · Hinglish WhatsApp sales automation
            </div>
          </button>
        </div>
      </section>

      {/* 30-Day Recharts Performance Visualization */}
      <CampaignPerformanceChart
        series={data.performanceSeries || []}
        deliveryRatePct={data.campaignTotals.deliveryRatePct}
        conversionRatePct={data.campaignTotals.conversionRatePct}
        totalSent={data.campaignTotals.acceptedTotal}
      />

      {/* Recent Campaigns + Compliance Health */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">Recent Campaigns</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Every campaign checks verified consent and requires explicit human approval.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('campaigns')}
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800 flex items-center gap-1 whitespace-nowrap min-h-[36px]"
            >
              <span>View all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {data.recentCampaigns.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No campaigns yet. Create a template first, then draft a campaign.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                    <th className="py-2.5 px-4">Campaign</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Eligible</th>
                    <th className="py-2.5 px-4 text-right">Delivered</th>
                    <th className="py-2.5 px-4 text-right">Read</th>
                    <th className="py-2.5 px-4 text-right">Failed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {data.recentCampaigns.map((c, idx) => (
                    <tr key={`${c.name}-${idx}`} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-medium text-slate-900">{c.name}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{c.status.replace(/_/g, ' ')}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{c.eligibleCount}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{c.deliveredCount}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{c.readCount}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-red-600">
                        {c.failedCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200/90 rounded-xl p-5 flex flex-col justify-between space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">Compliance &amp; Import Health</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Format validity, consent verification, and opt-outs are tracked separately.
            </p>

            <div className="mt-4 space-y-3 text-xs">
              <div className="flex items-start gap-2.5 py-2 border-b border-slate-100">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium text-slate-900">Consent Gate Active</div>
                  <div className="text-slate-600 mt-0.5 tabular-nums">
                    {data.contacts.verifiedConsentEligible} of {data.contacts.total} contacts are verified &amp; unsuppressed.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2.5 py-2 border-b border-slate-100">
                {data.campaignTotals.pendingApproval > 0 ? (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-medium text-slate-900">Human Approval Queue</div>
                  <div className="text-slate-600 mt-0.5 tabular-nums">
                    {data.campaignTotals.pendingApproval} campaign(s) awaiting explicit approval.
                  </div>
                </div>
              </div>

              {data.latestImport && (
                <div className="py-2">
                  <div className="font-medium text-slate-900">Latest Import: {data.latestImport.fileName}</div>
                  <div className="text-slate-600 mt-0.5 tabular-nums">
                    {data.latestImport.validRows} valid · {data.latestImport.invalidRows} invalid ·{' '}
                    {data.latestImport.duplicateRows} duplicates
                  </div>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('ai')}
            className="w-full min-h-[44px] sm:min-h-[38px] py-2 px-4 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors touch-manipulation"
          >
            Open AI Assistant
          </button>
        </div>
      </div>
    </div>
  );
}
