import React, { useState } from 'react';
import { Check, ArrowRight } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { PublicPage } from '../types';

interface PricingPageProps {
  onOpenWorkspace: () => void;
  onNavigatePage: (page: PublicPage) => void;
}

interface PlanDef {
  id: string;
  name: string;
  audience: string;
  inrMonthly: number | null;
  usdMonthly: number | null;
  description: string;
  limits: string[];
  highlighted?: boolean;
}

const PLANS: PlanDef[] = [
  {
    id: 'starter',
    name: 'Starter',
    audience: 'For single-store & early teams',
    inrMonthly: 2999,
    usdMonthly: 39,
    description:
      'Clean up customer lists, maintain documented opt-in consent, and launch compliant WhatsApp updates.',
    limits: [
      'Up to 10,000 active contacts',
      'CSV import with E.164 normalization & error reports',
      '5,000 outbound campaign messages / month',
      '1 connected WhatsApp Business number',
      'AI template drafting (EN, HI, KN, MR)',
    ],
  },
  {
    id: 'growth',
    name: 'Growth',
    audience: 'For scaling retail, clinics & institutes',
    inrMonthly: 7999,
    usdMonthly: 99,
    description:
      'High-volume list validation, multi-campaign compliance gating, and AI customer FAQ grounding.',
    limits: [
      'Up to 100,000 active contacts',
      '100,000-row batch CSV validation & deduplication',
      '50,000 outbound campaign messages / month',
      '3 WhatsApp Business numbers',
      'AI Campaign Co-Pilot + Knowledge Base FAQ assistant',
    ],
    highlighted: true,
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    audience: 'For high-volume operations up to 1M records',
    inrMonthly: null,
    usdMonthly: null,
    description:
      'Dedicated database partitioning, custom Meta rate-limit orchestration, and compliance SLA support.',
    limits: [
      'Up to 1,000,000+ active contacts',
      'Dedicated PostgreSQL & Redis worker throughput',
      'Unlimited templates & custom webhook pipelines',
      'Custom WABA count & role-based approval workflows',
      'Dedicated onboarding & security audit documentation',
    ],
  },
];

const COMPARISON_ROWS = [
  { metric: 'Active Contact Capacity', starter: '10,000', growth: '100,000', enterprise: '1,000,000+' },
  { metric: 'CSV Upload & E.164 Validation', starter: 'Included', growth: 'Included', enterprise: 'High-throughput stream' },
  { metric: 'Consent & STOP Suppression Gate', starter: 'Enforced', growth: 'Enforced', enterprise: 'Enforced + Custom Audit' },
  { metric: 'Human Campaign Approval Gate', starter: 'Enforced', growth: 'Enforced', enterprise: 'Multi-approver RBAC' },
  { metric: 'WhatsApp Templates & Preview', starter: 'Up to 25', growth: 'Unlimited', enterprise: 'Unlimited' },
  { metric: 'AI Campaign & FAQ Assistant', starter: '500 drafts / mo', growth: '5,000 drafts / mo', enterprise: 'Custom quota' },
  { metric: 'Encryption & HMAC Webhooks', starter: 'AES-256-GCM', growth: 'AES-256-GCM', enterprise: 'AES-256-GCM + Dedicated KMS' },
];

export function PricingPage({ onOpenWorkspace, onNavigatePage }: PricingPageProps) {
  const [annual, setAnnual] = useState(true);
  const [currency, setCurrency] = useState<'INR' | 'USD'>('INR');

  const [showInquiry, setShowInquiry] = useState(false);
  const [orgName, setOrgName] = useState('');
  const [email, setEmail] = useState('');
  const [volume, setVolume] = useState('100,000 - 1,000,000 contacts');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  function formatPrice(plan: PlanDef): string {
    const base = currency === 'INR' ? plan.inrMonthly : plan.usdMonthly;
    if (base === null) return 'Custom';
    const effective = annual ? Math.round(base * 0.8) : base;
    return currency === 'INR' ? `₹${effective.toLocaleString('en-IN')}` : `$${effective.toLocaleString('en-US')}`;
  }

  async function handleInquirySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!orgName.trim() || !email.trim() || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await apiFetch('/api/v1/public/enterprise-inquiry', {
        method: 'POST',
        body: JSON.stringify({
          organizationName: orgName.trim(),
          email: email.trim(),
          estimatedVolume: volume,
        }),
      });
      setSubmitted(true);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not submit inquiry right now.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-6 py-14 space-y-14">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="max-w-2xl space-y-2">
          <div className="text-xs font-medium text-emerald-700">Transparent SaaS Pricing</div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900" style={{ textWrap: 'balance' }}>
            Plans sized by contact capacity and campaign volume.
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Every tier includes mandatory consent enforcement, instant STOP suppression, E.164 normalization,
            and AES-256-GCM encrypted Meta credentials.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {/* Billing Cycle Toggle */}
          <div className="inline-flex p-1 bg-slate-100 border border-slate-200 rounded-lg">
            <button
              type="button"
              onClick={() => setAnnual(false)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                !annual ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setAnnual(true)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                annual ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Annual (Save 20%)
            </button>
          </div>

          {/* Currency Toggle */}
          <div className="inline-flex p-1 bg-slate-100 border border-slate-200 rounded-lg">
            <button
              type="button"
              onClick={() => setCurrency('INR')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                currency === 'INR' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              INR (₹)
            </button>
            <button
              type="button"
              onClick={() => setCurrency('USD')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                currency === 'USD' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              USD ($)
            </button>
          </div>
        </div>
      </div>

      {/* Pricing Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {PLANS.map((plan) => (
          <div
            key={plan.id}
            className={`p-6 rounded-xl flex flex-col justify-between space-y-6 bg-white ${
              plan.highlighted ? 'border-2 border-emerald-600' : 'border border-slate-200'
            }`}
          >
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="text-xs font-medium text-slate-500">{plan.audience}</div>
                <h2 className="font-display text-xl font-semibold text-slate-900">{plan.name}</h2>
              </div>

              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-3xl font-bold text-slate-900 tabular-nums">
                  {formatPrice(plan)}
                </span>
                {plan.inrMonthly !== null && (
                  <span className="text-xs text-slate-500">
                    / month {annual ? '· billed annually' : '· billed monthly'}
                  </span>
                )}
              </div>

              <p className="text-sm text-slate-600 leading-relaxed">{plan.description}</p>

              <ul className="space-y-2.5 pt-2 border-t border-slate-100 text-sm text-slate-700">
                {plan.limits.map((lim) => (
                  <li key={lim} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{lim}</span>
                  </li>
                ))}
              </ul>
            </div>

            {plan.id === 'enterprise' ? (
              <button
                type="button"
                onClick={() => {
                  setShowInquiry(true);
                  setSubmitted(false);
                }}
                className="w-full py-2.5 px-4 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                Request Enterprise Quote
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenWorkspace}
                className={`w-full py-2.5 px-4 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  plan.highlighted
                    ? 'text-white bg-emerald-600 hover:bg-emerald-700'
                    : 'text-slate-900 bg-slate-100 hover:bg-slate-200'
                }`}
              >
                Try in Live Workspace
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Enterprise Quote Form */}
      {showInquiry && (
        <div className="p-6 bg-slate-50 border border-slate-200 rounded-xl">
          {submitted ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="font-display text-base font-semibold text-slate-900">
                  Enterprise Inquiry Logged for {orgName}
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  We have recorded your contact request ({email}) for {volume}. You can also evaluate the live MVP workspace immediately.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenWorkspace}
                className="px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap shrink-0"
              >
                Open Live Workspace
              </button>
            </div>
          ) : (
            <form onSubmit={handleInquirySubmit} className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Request Enterprise Deployment Details
                </h3>
                <button
                  type="button"
                  onClick={() => setShowInquiry(false)}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="Company / Organization Name"
                  className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                />
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Work Email"
                  className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                />
                <select
                  value={volume}
                  onChange={(e) => setVolume(e.target.value)}
                  className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  <option value="100,000 - 250,000 contacts">100,000 - 250,000 contacts</option>
                  <option value="250,000 - 1,000,000 contacts">250,000 - 1,000,000 contacts</option>
                  <option value="1,000,000+ contacts">1,000,000+ contacts</option>
                </select>
              </div>
              {submitError && (
                <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  {submitError}
                </div>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg"
              >
                {submitting ? 'Submitting...' : 'Submit Inquiry'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Concrete Comparison Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 font-display text-base font-semibold text-slate-900">
          Plan Limits & Compliance Comparison
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-6">Capability</th>
                <th className="py-3 px-6">Starter</th>
                <th className="py-3 px-6">Growth</th>
                <th className="py-3 px-6">Enterprise</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.metric} className="hover:bg-slate-50">
                  <td className="py-3.5 px-6 font-medium text-slate-900">{row.metric}</td>
                  <td className="py-3.5 px-6 font-mono text-xs text-slate-700 tabular-nums">{row.starter}</td>
                  <td className="py-3.5 px-6 font-mono text-xs text-emerald-800 font-medium tabular-nums">
                    {row.growth}
                  </td>
                  <td className="py-3.5 px-6 font-mono text-xs text-slate-700 tabular-nums">{row.enterprise}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Meta Pass-Through Billing Note */}
      <div className="p-6 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="font-display text-sm font-semibold text-slate-900">
            Note on Meta WhatsApp Conversation Fees
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Platform subscription plans cover VSW software, contact validation, consent ledger, and AI tools.
            Official Meta per-message / conversation charges (Marketing, Utility, Authentication) are billed directly
            through your Meta WhatsApp Business Account at Meta&apos;s published country rates with zero hidden markup.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigatePage('policies')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0"
        >
          <span>See Category Rules</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
