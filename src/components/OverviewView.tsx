import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, AlertTriangle, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { CampaignPerformanceChart } from './CampaignPerformanceChart';
import type { NavSection, OverviewMetrics } from '../types';

export function OverviewView({ onNavigate }: { onNavigate: (section: NavSection) => void }) {
  const [data, setData] = useState<OverviewMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiFetch<OverviewMetrics>('/api/v1/overview')
      .then((res) => {
        setData(res);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load overview'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-slate-100 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-slate-100 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
        {error || 'Unable to load workspace metrics.'}
      </div>
    );
  }

  const deliveryLabel =
    data.campaignTotals.deliveryRatePct !== null ? `${data.campaignTotals.deliveryRatePct}%` : 'No sends yet';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            {data.businessName} — Overview
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Contact validation, verified consent compliance, campaign delivery, and AI drafting in one workspace.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('contacts')}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            Import Contacts
          </button>
          <button
            type="button"
            onClick={() => onNavigate('campaigns')}
            className="px-4 py-2 text-xs font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap"
          >
            Manage Campaigns
          </button>
        </div>
      </div>

      {/* 4 Primary KPI Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 bg-white border border-slate-200 rounded-xl">
          <div className="text-xs font-medium text-slate-500">Total Active Contacts</div>
          <div className="mt-2 font-display text-2xl font-semibold text-slate-900 tabular-nums">
            {data.contacts.total.toLocaleString()}
          </div>
          <div className="mt-2 text-xs text-slate-600 tabular-nums">
            {data.contacts.validFormat} valid E.164 · {data.contacts.invalidFormat} invalid
          </div>
        </div>

        <div className="p-5 bg-white border border-slate-200 rounded-xl">
          <div className="text-xs font-medium text-slate-500">Verified-Consent Eligible</div>
          <div className="mt-2 font-display text-2xl font-semibold text-emerald-700 tabular-nums">
            {data.contacts.verifiedConsentEligible.toLocaleString()}
          </div>
          <div className="mt-2 text-xs text-slate-600 tabular-nums">
            {data.contacts.suppressed} suppressed / opted-out
          </div>
        </div>

        <div className="p-5 bg-white border border-slate-200 rounded-xl">
          <div className="text-xs font-medium text-slate-500">Delivery Rate</div>
          <div className="mt-2 font-display text-2xl font-semibold text-slate-900 tabular-nums">
            {deliveryLabel}
          </div>
          <div className="mt-2 text-xs text-slate-600 tabular-nums">
            {data.campaignTotals.deliveredTotal} delivered · {data.campaignTotals.readTotal} read
          </div>
        </div>

        <div className="p-5 bg-white border border-slate-200 rounded-xl">
          <div className="text-xs font-medium text-slate-500">WhatsApp Adapter</div>
          <div className="mt-2 font-display text-2xl font-semibold text-slate-900">
            {data.whatsappMode}
          </div>
          <div className="mt-2 text-xs text-slate-600 tabular-nums">
            {data.campaignTotals.pendingApproval} campaign awaiting approval
          </div>
        </div>
      </div>

      {/* 30-Day Recharts Performance Visualization */}
      <CampaignPerformanceChart
        series={data.performanceSeries || []}
        deliveryRatePct={data.campaignTotals.deliveryRatePct}
        conversionRatePct={data.campaignTotals.conversionRatePct}
        totalSent={data.campaignTotals.acceptedTotal}
      />

      {/* Main Split: Recent Campaigns + Compliance Health */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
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
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800 flex items-center gap-1 whitespace-nowrap"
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

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">Compliance & Import Health</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Format validity, consent verification, and opt-outs are tracked separately.
            </p>

            <div className="mt-4 space-y-3 text-xs">
              <div className="flex items-start gap-2.5 py-2 border-b border-slate-100">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium text-slate-900">Consent Gate Active</div>
                  <div className="text-slate-600 mt-0.5 tabular-nums">
                    {data.contacts.verifiedConsentEligible} of {data.contacts.total} contacts are verified & unsuppressed.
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
            className="w-full py-2.5 px-4 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
          >
            Open AI Assistant
          </button>
        </div>
      </div>
    </div>
  );
}
