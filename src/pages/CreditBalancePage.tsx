import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  CreditCard,
  Loader2,
  MousePointerClick,
  Plus,
  Send,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { PLAN_LIMITS, formatTimestampInTimezone, hasPermission } from '../../packages/shared/index';
import type { PlanTier } from '../../packages/types/index';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';

interface CreditLedgerEntry {
  id: string;
  type: 'TOP_UP' | 'CAMPAIGN_DEBIT' | 'REFUND';
  amount: number;
  description: string;
  status: string;
  deliveredCount: number | null;
  failedCount: number | null;
  createdAt: string;
  actorEmail?: string | null;
  balanceAfter?: number;
}

interface BillingCreditsResponse {
  businessName: string;
  workspaceName: string;
  planTier: PlanTier;
  credits: {
    balance: number;
    usedThisMonth: number;
    totalUsed: number;
    lowBalance: boolean;
    lowBalanceThreshold: number;
  };
  thisMonth: {
    label: string;
    messagesSent: number;
    creditsUsed: number;
    campaignsCount: number;
  };
  ledger: CreditLedgerEntry[];
}

const PRESET_TOP_UPS = [500, 2000, 5000] as const;

export function CreditBalancePage() {
  const { activeWorkspace, user } = useAuth();
  const qc = useQueryClient();
  const wsId = activeWorkspace?.id;
  const tz = user?.timezone || activeWorkspace?.timezone || 'Asia/Kolkata';

  const [customAmount, setCustomAmount] = useState('1000');
  const [note, setNote] = useState('');

  const canManageBilling = hasPermission(activeWorkspace?.role, 'billing:manage');

  const creditsQuery = useQuery({
    queryKey: ['billing-credits', wsId],
    enabled: Boolean(wsId && user),
    queryFn: () => apiFetch<BillingCreditsResponse>('/api/v1/billing/credits'),
  });

  const topUpMutation = useMutation({
    mutationFn: (payload: { amount: number; note?: string }) =>
      apiFetch<{ ok: true; credits: { balance: number; lowBalance: boolean } }>(
        '/api/v1/billing/credits/topup',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),
    onSuccess: (_res, vars) => {
      toast.success(`Added ${vars.amount.toLocaleString()} credits to ${activeWorkspace?.name || 'workspace'}`);
      setNote('');
      qc.invalidateQueries({ queryKey: ['billing-credits', wsId] });
      qc.invalidateQueries({ queryKey: ['overview-metrics'] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Unable to add credits');
    },
  });

  if (creditsQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-32 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  if (creditsQuery.error || !creditsQuery.data) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
        {creditsQuery.error instanceof Error
          ? creditsQuery.error.message
          : 'Unable to load workspace credit position.'}
      </div>
    );
  }

  const data = creditsQuery.data;
  const plan = PLAN_LIMITS[data.planTier] || PLAN_LIMITS.GROWTH;

  function handleTopUp(amount: number) {
    if (!Number.isInteger(amount) || amount < 100 || amount > 50000) {
      toast.error('Enter a whole number between 100 and 50,000 credits.');
      return;
    }
    topUpMutation.mutate({
      amount,
      note: note.trim() || undefined,
    });
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <Link
            to="/app/overview"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-2 min-h-[36px]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to My Dashboard
          </Link>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Credit Balance
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {data.workspaceName} · Virtual messaging credits, monthly spend, and ledger history
          </p>
        </div>
        <Link
          to="/app/bulk-sender"
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-4 rounded-lg bg-[#16a34a] hover:bg-[#15803d] text-white text-xs font-semibold transition-colors whitespace-nowrap"
        >
          <span>New Campaign</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Top Credit Position Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 bg-white border border-violet-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Virtual Button Credits
            </span>
            <MousePointerClick className="w-4 h-4 text-violet-600 shrink-0" />
          </div>
          <div className="mt-3 font-display text-3xl font-bold text-violet-600 tabular-nums">
            {data.credits.balance.toLocaleString()}
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {data.credits.lowBalance
              ? `Below ${data.credits.lowBalanceThreshold.toLocaleString()} recommended buffer`
              : 'Healthy messaging credit buffer'}
          </p>
        </div>

        <div className="p-5 bg-white border border-slate-200/90 rounded-xl">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Messages Sent ({data.thisMonth.label})</span>
            <Send className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <div className="mt-3 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {data.thisMonth.messagesSent.toLocaleString()}
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            Across {data.thisMonth.campaignsCount} campaign(s) this month
          </p>
        </div>

        <div className="p-5 bg-white border border-slate-200/90 rounded-xl">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Credits Used This Month</span>
            <Wallet className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          <div className="mt-3 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {data.thisMonth.creditsUsed.toLocaleString()}
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {data.credits.totalUsed.toLocaleString()} total dispatched all-time
          </p>
        </div>

        <div className="p-5 bg-white border border-slate-200/90 rounded-xl">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Workspace Plan</span>
            <CreditCard className="w-4 h-4 text-blue-600 shrink-0" />
          </div>
          <div className="mt-3 font-display text-2xl font-bold text-slate-900">
            {plan.name}
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {plan.monthlyMessages.toLocaleString()} monthly limit · {plan.maxContacts.toLocaleString()} contacts
          </p>
        </div>
      </div>

      {/* Add Credits Panel */}
      <section className="bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Recharge Virtual Button Credits
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              1 credit = 1 WhatsApp template dispatch attempt. Instantly updates workspace credit position.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Authenticated Ledger</span>
          </div>
        </div>

        {canManageBilling ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2.5">
              {PRESET_TOP_UPS.map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  variant="outline"
                  disabled={topUpMutation.isPending}
                  onClick={() => handleTopUp(preset)}
                  className="min-h-[44px] sm:min-h-[38px] px-4 border-slate-200 hover:border-violet-300 hover:bg-violet-50/60 text-slate-900 font-semibold tabular-nums"
                >
                  <Plus className="w-3.5 h-3.5 mr-1.5 text-violet-600" />
                  Add {preset.toLocaleString()} credits
                </Button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleTopUp(Number(customAmount));
              }}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-slate-100 items-end"
            >
              <div className="sm:col-span-3 space-y-1.5">
                <Label htmlFor="custom-credits" className="text-xs text-slate-600">
                  Custom credits (100 – 50,000)
                </Label>
                <Input
                  id="custom-credits"
                  type="number"
                  min={100}
                  max={50000}
                  step={50}
                  value={customAmount}
                  onChange={(e) => setCustomAmount(e.target.value)}
                  className="h-11 sm:h-10 tabular-nums"
                />
              </div>
              <div className="sm:col-span-6 space-y-1.5">
                <Label htmlFor="credit-note" className="text-xs text-slate-600">
                  Reference note (optional)
                </Label>
                <Input
                  id="credit-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g., Festive campaign allocation or invoice reference"
                  maxLength={120}
                  className="h-11 sm:h-10"
                />
              </div>
              <div className="sm:col-span-3">
                <Button
                  type="submit"
                  disabled={topUpMutation.isPending}
                  className="w-full h-11 sm:h-10 bg-[#16a34a] hover:bg-[#15803d] text-white font-semibold"
                >
                  {topUpMutation.isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Adding...
                    </>
                  ) : (
                    'Add Credits'
                  )}
                </Button>
              </div>
            </form>
          </div>
        ) : (
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
            Your workspace role can review credit usage, while Business Owners and Super Admins can add new credit batches.
          </div>
        )}
      </section>

      {/* Credit Position Ledger */}
      <section className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Credit Position Ledger
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Campaign dispatches and credit recharges recorded for {data.workspaceName}.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 tabular-nums">
            <Calendar className="w-3.5 h-3.5" />
            <span>{data.ledger.length} entries</span>
          </div>
        </div>

        {data.ledger.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No credit transactions recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Activity</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4">Status / Notes</th>
                  <th className="py-2.5 px-4 text-right">Credits</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {data.ledger.map((row) => {
                  const isCredit = row.amount > 0;
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                        {formatTimestampInTimezone(row.createdAt, tz)}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {row.description}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {row.type === 'TOP_UP'
                          ? 'Credit Recharge'
                          : row.type === 'REFUND'
                            ? 'Refund'
                            : 'Campaign Send'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500">
                        {row.deliveredCount !== null
                          ? `${row.deliveredCount} delivered · ${row.failedCount || 0} failed`
                          : row.actorEmail
                            ? `Added by ${row.actorEmail}`
                            : row.status}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                          isCredit ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {isCredit ? `+${row.amount.toLocaleString()}` : row.amount.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
