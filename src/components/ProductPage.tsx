import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, FileSpreadsheet, ShieldCheck } from 'lucide-react';
import heroWorkspaceImg from '../assets/images/hero_vsw_workspace_1795867329298.jpg';
import type { PublicPage } from '../types';

interface ProductPageProps {
  onOpenWorkspace: () => void;
  onNavigatePage: (page: PublicPage) => void;
}

const CAPABILITIES = [
  {
    index: '01',
    title: 'Contact Cleaning & CSV Bulk Import',
    summary:
      'Upload customer spreadsheets with automatic column detection, E.164 phone normalization across India and global regions, duplicate flagging, and downloadable row-level error CSVs.',
    outcome: 'Eliminate malformed numbers before any campaign touches the Meta API.',
  },
  {
    index: '02',
    title: 'Consent Evidence & Opt-Out Ledger',
    summary:
      'Format validity, verified opt-in consent, and STOP suppression stay strictly separated. Every customer opt-in stores its source and evidence reference, while opt-outs block sends immediately.',
    outcome: 'Prevent accidental outreach to unverified or unsubscribed recipients.',
  },
  {
    index: '03',
    title: 'Branded Multilingual Template Builder',
    summary:
      'Design Marketing, Utility, and Authentication templates with live WhatsApp mobile preview, brand color accents, dynamic {{1}} variables, and support for English, Hindi, Kannada, and Marathi.',
    outcome: 'Standardize brand presentation and speed up template reviews.',
  },
  {
    index: '04',
    title: 'Human-Approved Campaign Dispatch',
    summary:
      'Every campaign runs a pre-dispatch compliance check counting eligible recipients vs excluded rows, followed by an explicit human approval gate before Mock or Live execution.',
    outcome: 'Zero blind automation—operators inspect exact counts before sending.',
  },
  {
    index: '05',
    title: 'Grounded AI Co-Pilot & FAQ Support',
    summary:
      'Draft multilingual templates grounded in live workspace metrics, answer customer FAQs strictly from approved Knowledge Base facts, and auto-suppress inbound STOP messages.',
    outcome: 'Faster campaign creation without hallucinated offers or pricing.',
  },
];

const TARGET_AUDIENCES = [
  {
    sector: 'Retail & D2C Brands',
    who: 'Storefront chains, apparel labels, and online merchants',
    useCase:
      'Send festive previews, VIP restock alerts, and order dispatch notifications exclusively to customers who opted in at web checkout or in-store QR counters.',
  },
  {
    sector: 'Clinics, Diagnostics & Healthcare',
    who: 'Multi-specialty clinics, dental practices, and pathology labs',
    useCase:
      'Automate appointment confirmations, lab-report readiness alerts, and regional-language follow-up care using compliant Utility templates.',
  },
  {
    sector: 'Education & Training Institutes',
    who: 'Universities, coaching centers, and skill academies',
    useCase:
      'Clean large inquiry spreadsheets, remove duplicate student phone numbers, and deliver admission deadlines or batch updates with documented parent/student consent.',
  },
  {
    sector: 'Automotive & Real Estate Teams',
    who: 'Dealership groups, service centers, and property developers',
    useCase:
      'Coordinate test-drive bookings, annual service reminders, and site-visit schedules with clear opt-out protection on every follow-up.',
  },
  {
    sector: 'B2B Distributors & Wholesalers',
    who: 'FMCG distributors, industrial suppliers, and regional dealers',
    useCase:
      'Notify verified trade buyers on fresh inventory arrivals, invoice dispatch notices, and seasonal dealer schemes.',
  },
  {
    sector: 'Marketing & CRM Operations Teams',
    who: 'Compliance-conscious growth teams and regional agencies',
    useCase:
      'Enforce E.164 hygiene, audit consent records, and require manager sign-off before launching any WhatsApp broadcast.',
  },
];

export function ProductPage({ onOpenWorkspace, onNavigatePage }: ProductPageProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="bg-white">
      {/* Hero Split */}
      <section className="max-w-7xl mx-auto px-6 pt-12 pb-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div className="text-xs font-medium text-slate-500">
              VSW Data Solutions · Official WhatsApp Business Platform
            </div>

            <h1
              className="font-display font-bold tracking-tight text-slate-900 leading-[1.1] max-w-2xl"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.35rem)', textWrap: 'balance' }}
            >
              Consent-first WhatsApp campaigns built on clean customer data.
            </h1>

            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              VSW AI WhatsApp Campaign Manager cleans raw contact CSVs into valid E.164 records,
              enforces verified opt-in consent and instant STOP suppression, requires human approval
              before every dispatch, and drafts multilingual templates with grounded AI.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                type="button"
                onClick={onOpenWorkspace}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <span>Open Live Workspace</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigatePage('policies')}
                className="px-4 py-3 text-sm font-medium text-slate-700 hover:text-slate-900 underline underline-offset-4 whitespace-nowrap"
              >
                Review WhatsApp Policies
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[280px] rounded-xl border border-slate-200 overflow-hidden bg-slate-100">
              {!imgFailed ? (
                <img
                  src={heroWorkspaceImg}
                  alt="Operations manager reviewing WhatsApp campaign analytics and contact compliance in VSW Campaign AI"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full min-h-[320px] p-8 flex flex-col justify-between bg-gradient-to-br from-slate-900 to-slate-800 text-white">
                  <FileSpreadsheet className="w-8 h-8 text-emerald-400" />
                  <div>
                    <div className="font-display text-xl font-semibold">VSW Campaign AI Workspace</div>
                    <p className="text-sm text-slate-300 mt-1">
                      Structured E.164 contact hygiene, consent verification, and compliance-gated WhatsApp delivery.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Full-Width 4-Column Mechanism Strip */}
        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-t border-b border-slate-200 py-6">
          <div>
            <div className="text-xs font-medium text-slate-500">Data Hygiene</div>
            <div className="mt-1 font-display text-base font-semibold text-slate-900">
              E.164 Phone Normalization
            </div>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Detects duplicates and malformed numbers at import with downloadable error CSVs.
            </p>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">Compliance Gate</div>
            <div className="mt-1 font-display text-base font-semibold text-slate-900">
              Verified Consent & STOP List
            </div>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Excludes unconsented or opted-out numbers automatically before dispatch.
            </p>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">Governance</div>
            <div className="mt-1 font-display text-base font-semibold text-slate-900">
              Mandatory Human Approval
            </div>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Operators review exact eligible vs excluded audience counts prior to sending.
            </p>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">Multilingual AI</div>
            <div className="mt-1 font-display text-base font-semibold text-slate-900">
              EN · HI · KN · MR Grounding
            </div>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Drafts templates and FAQ replies strictly from approved business facts.
            </p>
          </div>
        </div>
      </section>

      {/* Core Platform Capabilities */}
      <section className="max-w-7xl mx-auto px-6 py-14">
        <div className="max-w-2xl mb-10">
          <div className="text-xs font-medium text-emerald-700">Platform Capabilities</div>
          <h2 className="font-display text-3xl font-semibold text-slate-900 mt-1" style={{ textWrap: 'balance' }}>
            Every step from messy spreadsheet to approved WhatsApp delivery.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-6">
          {CAPABILITIES.map((cap, idx) => {
            const spanClass = idx < 2 ? 'lg:col-span-3' : 'lg:col-span-2';
            return (
              <div
                key={cap.index}
                className={`${spanClass} p-6 bg-white border border-slate-200 rounded-xl flex flex-col justify-between space-y-4`}
              >
                <div className="space-y-2.5">
                  <div className="font-mono text-xs font-medium text-slate-500 tabular-nums">
                    {cap.index}
                  </div>
                  <h3 className="font-display text-lg font-semibold text-slate-900">{cap.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{cap.summary}</p>
                </div>
                <div className="pt-3 border-t border-slate-100 text-xs font-medium text-emerald-800 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{cap.outcome}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Who This Product Is Made For */}
      <section className="bg-slate-50 border-t border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-16">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div className="max-w-2xl">
              <div className="text-xs font-medium text-emerald-700">Who This Product Is Made For</div>
              <h2 className="font-display text-3xl font-semibold text-slate-900 mt-1" style={{ textWrap: 'balance' }}>
                Built for businesses with real customer databases that cannot risk WhatsApp number bans.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigatePage('pricing')}
              className="text-sm font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>Compare Plans</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {TARGET_AUDIENCES.map((item) => (
              <div key={item.sector} className="p-6 bg-white border border-slate-200 rounded-xl space-y-2.5">
                <div className="text-xs text-slate-500">{item.who}</div>
                <h3 className="font-display text-base font-semibold text-slate-900">{item.sector}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{item.useCase}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom Conversion Block */}
      <section className="max-w-7xl mx-auto px-6 py-16">
        <div className="p-8 md:p-10 bg-slate-900 text-white rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              <span>Safe Mock Mode Ready Out of the Box</span>
            </div>
            <h2 className="font-display text-2xl font-semibold">
              Test CSV import, consent rules, and template previews right now.
            </h2>
            <p className="text-sm text-slate-300">
              Explore the working workspace with seeded retail data—no external Meta credentials required to test safely.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenWorkspace}
            className="px-5 py-3 text-sm font-medium text-slate-900 bg-white hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Open Live Workspace
          </button>
        </div>
      </section>
    </div>
  );
}
