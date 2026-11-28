import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { PublicPage } from '../types';

interface AboutPageProps {
  onOpenWorkspace: () => void;
  onNavigatePage: (page: PublicPage) => void;
}

const PRINCIPLES = [
  {
    num: '01',
    title: 'Clean Data Before Any Message Leaves',
    body: 'Most failed campaigns start with unformatted mobile numbers and duplicate rows. VSW normalizes phone records to strict E.164 format and flags duplicates at CSV import before a template is ever queued.',
  },
  {
    num: '02',
    title: 'Consent and Format Are Never Mixed',
    body: 'A valid phone number is not permission to message. We track format validity, documented opt-in status, and opt-out suppression as independent compliance dimensions.',
  },
  {
    num: '03',
    title: 'Human Approval Gates Automation',
    body: 'AI and background queues prepare drafts and validate compliance counts, but a human operator must explicitly inspect eligible vs excluded counts and approve every campaign before dispatch.',
  },
  {
    num: '04',
    title: 'Grounded AI Without Invented Facts',
    body: 'Our AI Campaign Co-Pilot reads real workspace metrics, and our customer FAQ assistant answers strictly from approved Knowledge Base records—escalating unknowns instead of guessing prices or policies.',
  },
];

export function AboutPage({ onOpenWorkspace, onNavigatePage }: AboutPageProps) {
  return (
    <div className="max-w-7xl mx-auto px-6 py-14 space-y-16">
      {/* Intro */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-7 space-y-5">
          <div className="text-xs font-medium text-emerald-700">About VSW Data Solutions</div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 leading-tight" style={{ textWrap: 'balance' }}>
            Organize. Engage. Automate. Grow.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed">
            VSW AI WhatsApp Campaign Manager is developed by <strong className="font-semibold text-slate-900">VSW Data Solutions</strong> in
            Bengaluru, India. We built this platform for growing businesses that manage thousands of customer records
            in spreadsheets and want official WhatsApp Business outreach without risking number blocks, compliance
            violations, or unverified AI responses.
          </p>
          <p className="text-base text-slate-600 leading-relaxed">
            Traditional bulk-messaging tools treat WhatsApp like an unrestricted email blast—sending messages to stale,
            unconsented phone lists until Meta suspends the business number. We engineered the opposite workflow: data
            validation first, documented consent second, human sign-off third, and auditable delivery last.
          </p>
        </div>

        <div className="lg:col-span-5 p-6 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
          <div className="font-display text-base font-semibold text-slate-900">Product Snapshot</div>
          <dl className="divide-y divide-slate-200 text-sm">
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-slate-500">Maker</dt>
              <dd className="font-medium text-slate-900">VSW Data Solutions</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-slate-500">Primary Region</dt>
              <dd className="font-medium text-slate-900">Bengaluru, India (Global E.164)</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-slate-500">Supported Languages</dt>
              <dd className="font-medium text-slate-900">English, Hindi, Kannada, Marathi</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-slate-500">Integration Standard</dt>
              <dd className="font-medium text-slate-900">Official Meta Cloud API + Safe Mock Mode</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-slate-500">Contact</dt>
              <dd className="font-mono text-xs text-slate-900">hello@vswdatasolutions.in</dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Four Engineering Principles */}
      <section className="space-y-8">
        <div className="max-w-2xl">
          <div className="text-xs font-medium text-emerald-700">Engineering Principles</div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 mt-1">
            How we protect customer trust and sender reputation.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {PRINCIPLES.map((p) => (
            <div key={p.num} className="p-6 bg-white border border-slate-200 rounded-xl space-y-2.5">
              <div className="font-mono text-xs font-medium text-slate-500">{p.num}</div>
              <h3 className="font-display text-lg font-semibold text-slate-900">{p.title}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{p.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Who Uses VSW */}
      <section className="p-8 bg-slate-50 border border-slate-200 rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Designed for retail chains, clinics, institutes, dealerships, and B2B distributors.
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Whether your team starts with 500 opt-in storefront customers or scales toward 1,000,000 CRM records,
            every workflow inside VSW keeps your contact list clean and Meta-compliant.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigatePage('policies')}
            className="px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap"
          >
            Read WhatsApp Policies
          </button>
          <button
            type="button"
            onClick={onOpenWorkspace}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
          >
            <span>Open Live Workspace</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>
    </div>
  );
}
