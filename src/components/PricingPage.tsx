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
    audience: 'For solo founders & small shops',
    inrMonthly: 999,
    usdMonthly: 12,
    description:
      'Essential WhatsApp CRM, auto-replies, and compliant customer messaging for growing local businesses.',
    limits: [
      'Up to 2,500 active contacts',
      '24/7 AI Welcome & FAQ Auto-Reply',
      '2,000 outbound messages / month',
      '1 WhatsApp Business number',
      'Basic Business Catalog (25 items)',
    ],
  },
  {
    id: 'growth',
    name: 'Growth',
    audience: 'For clinics, schools & retail stores',
    inrMonthly: 1499,
    usdMonthly: 19,
    description:
      'Multilingual AI assistant (EN/HI/Hinglish), interactive catalog sharing, and automated contact saving.',
    limits: [
      'Up to 10,000 active contacts',
      '10,000 outbound messages / month',
      '1 WhatsApp Business number',
      'Business Catalog + PDF brochures',
      'Lead capture & auto-CRM tagging',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    audience: 'For high-intent sales teams',
    inrMonthly: 2499,
    usdMonthly: 29,
    description:
      'Complete AI sales automation with Smart Lead Qualification, appointment booking, and follow-up sequences.',
    limits: [
      'Up to 50,000 active contacts',
      '25,000 outbound messages / month',
      '3 WhatsApp Business numbers',
      'Smart Lead Qualification & Hot/Warm/Cold scoring',
      'Appointment, Demo & Site Visit booking + reminders',
    ],
    highlighted: true,
  },
  {
    id: 'business',
    name: 'Business',
    audience: 'For agencies & multi-branch brands',
    inrMonthly: 5999,
    usdMonthly: 69,
    description:
      'High-volume campaign orchestration, multi-agent inbox handover, re-engagement sequences, and team RBAC.',
    limits: [
      'Up to 150,000 active contacts',
      '75,000 outbound messages / month',
      '10 WhatsApp Business numbers',
      'Multi-step Follow-up & Re-engagement automation',
      'Human agent routing & sales analytics dashboard',
    ],
  },
  {
    id: 'customised',
    name: 'Customised',
    audience: 'For enterprises & custom workflows',
    inrMonthly: null,
    usdMonthly: null,
    description:
      'Tailored contact volume, dedicated infrastructure, custom ERP/CRM webhooks, and onboarding SLA.',
    limits: [
      'Unlimited / 1,000,000+ active contacts',
      'Custom WABA numbers & throughput SLA',
      'Custom CRM / ERP / Webhook integrations',
      'Multi-approver RBAC & compliance audit logs',
      'Dedicated onboarding & priority engineering support',
    ],
  },
];

const COMPARISON_ROWS = [
  { metric: 'Active Contact Capacity', starter: '2,500', growth: '10,000', pro: '50,000', business: '150,000', customised: 'Custom / 1M+' },
  { metric: 'Monthly Outbound Quota', starter: '2,000', growth: '10,000', pro: '25,000', business: '75,000', customised: 'Unlimited' },
  { metric: 'WhatsApp Numbers', starter: '1', growth: '1', pro: '3', business: '10', customised: 'Custom' },
  { metric: '24/7 AI Auto-Reply (EN/HI/Hinglish)', starter: 'Included', growth: 'Included', pro: 'Included', business: 'Included', customised: 'Custom Fine-Tuning' },
  { metric: 'Interactive Catalog & Brochures', starter: '25 items', growth: '100 items', pro: 'Unlimited', business: 'Unlimited', customised: 'Unlimited + API' },
  { metric: 'Lead Qualification & Scoring', starter: 'Basic Capture', growth: 'Standard', pro: 'Custom Flows', business: 'Multi-Flow', customised: 'Custom Rules' },
  { metric: 'Appointment & Follow-up Automation', starter: '—', growth: 'Basic', pro: 'Included', business: 'Multi-Step', customised: 'Custom SLA' },
  { metric: 'Consent & STOP Suppression Gate', starter: 'Enforced', growth: 'Enforced', pro: 'Enforced', business: 'Enforced', customised: 'Enforced + Audit' },
];

export function PricingPage({ onOpenWorkspace, onNavigatePage }: PricingPageProps) {
  const [annual, setAnnual] = useState(false);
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
    if (base === null) return 'Customised';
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
            Plans sized by contact capacity and WhatsApp AI automation.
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
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-5">
        {PLANS.map((plan) => (
          <div
            key={plan.id}
            className={`p-5 rounded-xl flex flex-col justify-between space-y-5 bg-white ${
              plan.highlighted ? 'border-2 border-emerald-600 ring-1 ring-emerald-600/15' : 'border border-slate-200'
            }`}
          >
            <div className="space-y-3.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-semibold text-slate-900">{plan.name}</h2>
                  {plan.highlighted && (
                    <span className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800 bg-emerald-50 border border-emerald-200 rounded">
                      Popular
                    </span>
                  )}
                </div>
                <div className="text-xs font-medium text-slate-500">{plan.audience}</div>
              </div>

              <div className="flex flex-wrap items-baseline gap-1">
                <span className="font-display text-2xl xl:text-3xl font-bold text-slate-900 tabular-nums">
                  {formatPrice(plan)}
                </span>
                {plan.inrMonthly !== null && (
                  <span className="text-[11px] text-slate-500">
                    / mo {annual ? '· annual' : ''}
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">{plan.description}</p>

              <ul className="space-y-2 pt-3 border-t border-slate-100 text-xs text-slate-700">
                {plan.limits.map((lim) => (
                  <li key={lim} className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{lim}</span>
                  </li>
                ))}
              </ul>
            </div>

            {plan.id === 'customised' ? (
              <button
                type="button"
                onClick={() => {
                  setShowInquiry(true);
                  setSubmitted(false);
                }}
                className="w-full py-2.5 px-3 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                Request Customised Quote
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenWorkspace}
                className={`w-full py-2.5 px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  plan.highlighted
                    ? 'text-white bg-emerald-600 hover:bg-emerald-700'
                    : 'text-slate-900 bg-slate-100 hover:bg-slate-200'
                }`}
              >
                Get Started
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
                <th className="py-3 px-4">Capability</th>
                <th className="py-3 px-4">Starter (₹999)</th>
                <th className="py-3 px-4">Growth (₹1,499)</th>
                <th className="py-3 px-4 text-emerald-700">Pro (₹2,499)</th>
                <th className="py-3 px-4">Business (₹5,999)</th>
                <th className="py-3 px-4">Customised</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.metric} className="hover:bg-slate-50">
                  <td className="py-3.5 px-4 font-medium text-slate-900">{row.metric}</td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-700 tabular-nums">{row.starter}</td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-700 tabular-nums">{row.growth}</td>
                  <td className="py-3.5 px-4 font-mono text-xs text-emerald-800 font-medium tabular-nums">
                    {row.pro}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-700 tabular-nums">{row.business}</td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-700 tabular-nums">{row.customised}</td>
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
