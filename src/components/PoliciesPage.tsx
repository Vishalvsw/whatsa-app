import React, { useState } from 'react';
import { CheckCircle2, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';

interface PoliciesPageProps {
  onOpenWorkspace: () => void;
}

const POLICY_SECTIONS = [
  {
    id: 'opt-in',
    number: '01',
    title: 'Explicit Opt-In & Documented Consent Policy',
    metaRule: 'Meta Business Messaging Policy · Consent Prerequisite',
    summary:
      'Businesses may only send business-initiated WhatsApp template messages to users who have explicitly opted in to receive messages from that specific business on WhatsApp.',
    requirements: [
      'Opt-in must be active and affirmative (e.g., unchecked web checkout checkbox, signed in-store form, QR opt-in, or explicit WhatsApp keyword), never pre-checked or assumed from a legacy spreadsheet.',
      'The opt-in prompt must clearly state the business name and the types of messages the customer will receive (e.g., order updates, seasonal promotions).',
      'VSW requires storing consent source, purpose, and evidence reference per contact. Contacts imported via CSV default to UNDER REVIEW or MISSING and are excluded from campaign dispatch until verified.',
    ],
  },
  {
    id: 'opt-out',
    number: '02',
    title: 'Mandatory Opt-Out & Permanent Suppression Policy',
    metaRule: 'Zero-Tolerance Unsubscribe Enforcement',
    summary:
      'Every marketing and promotional conversation must give recipients a clear way to stop receiving messages, and opt-out requests must be honored immediately without friction.',
    requirements: [
      'Inbound messages matching STOP, UNSUBSCRIBE, CANCEL, OPT OUT, or OPT-OUT trigger immediate suppression in VSW.',
      'Once suppressed, the contact consent status changes to WITHDRAWN and the phone number is added to the workspace suppression list.',
      'Both the pre-dispatch Compliance Check and the final Dispatch Loop re-verify the suppression list so opted-out contacts cannot receive follow-up broadcasts.',
    ],
  },
  {
    id: 'templates',
    number: '03',
    title: 'Template Categories & 24-Hour Customer Service Window',
    metaRule: 'Meta Cloud API Template Governance',
    summary:
      'WhatsApp strictly separates free-form replies inside an active 24-hour customer service window from pre-approved structured templates outside that window.',
    requirements: [
      'Marketing Templates: Promotions, festive offers, product launches, and re-engagement alerts. Strictly gated behind verified Marketing consent.',
      'Utility Templates: Order confirmations, shipping/dispatch updates, appointment reminders, and account notices. Must not contain hidden promotional upsells.',
      'Authentication Templates: One-time passcodes (OTP) and login verification flows.',
      '24-Hour Window: Free-form AI or agent replies are permitted only within 24 hours of the customer’s last inbound message; after 24 hours, a Meta-approved template is mandatory.',
    ],
  },
  {
    id: 'quality',
    number: '04',
    title: 'Quality Rating, Messaging Tiers & Prohibited Content',
    metaRule: 'Account Standing & Anti-Spam Protection',
    summary:
      'Meta monitors user blocks and spam reports continuously to assign a Green (High), Yellow (Medium), or Red (Low) quality rating to your WhatsApp phone number.',
    requirements: [
      'High block or report rates drop your phone quality rating and can pause template delivery or reduce daily messaging tier limits.',
      'Prohibited content under Meta Commerce Policy includes illegal goods, weapons, tobacco/vaping, unapproved pharmaceuticals, adult content, gambling, deceptive financial claims, and phishing.',
      'Never send raw scraped lists, purchased third-party databases, or unformatted numbers—VSW blocks INVALID E.164 rows and unconsented contacts automatically.',
    ],
  },
  {
    id: 'security',
    number: '05',
    title: 'VSW Platform Data & Credential Security Policy',
    metaRule: 'Encryption, Webhook Integrity & Export Safety',
    summary:
      'Customer phone lists and Meta System User access tokens are handled with strict server-side isolation so secrets are never exposed to client browsers.',
    requirements: [
      'Meta permanent access tokens are encrypted at rest with AES-256-GCM; only masked last-4 hints are ever returned to the frontend UI.',
      'Incoming Meta webhooks are verified against X-Hub-Signature-256 HMAC SHA-256 signatures before mutating delivery status or opt-out state.',
      'Exported contact CSVs and import error reports sanitize leading formula characters (=, +, -, @) to protect operators opening spreadsheets in Excel.',
      'No outbound campaign can execute until a compliance snapshot is generated and an operator clicks explicit Human Approval.',
    ],
  },
];

export function PoliciesPage({ onOpenWorkspace }: PoliciesPageProps) {
  const [filter, setFilter] = useState<string>('all');

  const visibleSections =
    filter === 'all' ? POLICY_SECTIONS : POLICY_SECTIONS.filter((s) => s.id === filter);

  return (
    <div className="max-w-7xl mx-auto px-6 py-14 space-y-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="max-w-3xl space-y-2">
          <div className="text-xs font-medium text-emerald-700">WhatsApp Compliance & Platform Policies</div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900" style={{ textWrap: 'balance' }}>
            Official WhatsApp Business rules and VSW compliance safeguards.
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            This policy guide details every Meta WhatsApp Business Platform requirement enforced by VSW AI WhatsApp
            Campaign Manager—from opt-in evidence and STOP suppression to template categories and token security.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenWorkspace}
          className="px-4 py-2.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap shrink-0 self-start"
        >
          Inspect Compliance in Workspace
        </button>
      </div>

      {/* Interactive Topic Filter */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 border border-slate-200 rounded-lg w-fit">
        {[
          { id: 'all', label: 'All Policies (5)' },
          { id: 'opt-in', label: '01. Opt-In Consent' },
          { id: 'opt-out', label: '02. STOP & Suppression' },
          { id: 'templates', label: '03. Templates & 24h Window' },
          { id: 'quality', label: '04. Quality & Content' },
          { id: 'security', label: '05. Data Security' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filter === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Policy Sections */}
      <div className="space-y-6">
        {visibleSections.map((sec) => (
          <article key={sec.id} className="p-6 md:p-8 bg-white border border-slate-200 rounded-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div className="space-y-1">
                <div className="text-xs font-mono text-slate-500">
                  Policy {sec.number} · {sec.metaRule}
                </div>
                <h2 className="font-display text-xl font-semibold text-slate-900">{sec.title}</h2>
              </div>
            </div>

            <p className="text-sm text-slate-700 leading-relaxed max-w-4xl">{sec.summary}</p>

            <ul className="space-y-2.5 pt-1">
              {sec.requirements.map((req) => (
                <li key={req} className="flex items-start gap-2.5 text-sm text-slate-600 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />
                  <span>{req}</span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>

      {/* Summary Guardrail Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
        <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
          <ShieldCheck className="w-5 h-5 text-emerald-600" />
          <div className="font-display text-sm font-semibold text-slate-900">Never Send Without Consent</div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Unverified, missing, or under-review contacts are filtered out during campaign compliance validation.
          </p>
        </div>
        <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
          <ShieldAlert className="w-5 h-5 text-amber-600" />
          <div className="font-display text-sm font-semibold text-slate-900">Zero Hidden Blasts</div>
          <p className="text-xs text-slate-600 leading-relaxed">
            AI drafts templates for review only—it can never bypass human approval or launch messages autonomously.
          </p>
        </div>
        <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
          <Lock className="w-5 h-5 text-slate-700" />
          <div className="font-display text-sm font-semibold text-slate-900">Encrypted Credentials</div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Meta access tokens stay encrypted server-side using AES-256-GCM and are never leaked to the browser.
          </p>
        </div>
      </div>
    </div>
  );
}
