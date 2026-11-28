import React, { useEffect, useState } from 'react';
import { Ban, CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { ConsentSummaryResponse, ContactItem } from '../types';

export function ConsentView({ onNotify }: { onNotify: (msg: string) => void }) {
  const [data, setData] = useState<ConsentSummaryResponse | null>(null);
  const [contacts, setContacts] = useState<ContactItem[]>([]);

  const [contactId, setContactId] = useState('');
  const [consentSource, setConsentSource] = useState('Web Checkout Opt-In');
  const [evidenceRef, setEvidenceRef] = useState('');

  const [optOutPhone, setOptOutPhone] = useState('');
  const [optOutReason, setOptOutReason] = useState('Customer requested opt-out');

  async function load() {
    const [res, cntRes] = await Promise.all([
      apiFetch<ConsentSummaryResponse>('/api/v1/consent'),
      apiFetch<{ items: ContactItem[] }>('/api/v1/contacts'),
    ]);
    setData(res);
    setContacts(cntRes.items);
    if (!contactId) {
      const candidate = cntRes.items.find((c) => !c.isSuppressed && c.consentStatus !== 'VERIFIED') || cntRes.items[0];
      if (candidate) setContactId(candidate.id);
    }
  }

  useEffect(() => {
    load().catch((e) => onNotify(e.message));
  }, []);

  async function handleRecordConsent(e: React.FormEvent) {
    e.preventDefault();
    if (!contactId) return;
    try {
      await apiFetch('/api/v1/consent/record', {
        method: 'POST',
        body: JSON.stringify({ contactId, consentSource, evidenceRef }),
      });
      setEvidenceRef('');
      onNotify('Consent verified and logged.');
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to verify consent');
    }
  }

  async function handleReview(id: string, decision: 'VERIFIED' | 'MISSING') {
    try {
      await apiFetch(`/api/v1/consent/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      onNotify(`Consent record marked ${decision}.`);
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Review failed');
    }
  }

  async function handleOptOut(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/consent/opt-out', {
        method: 'POST',
        body: JSON.stringify({ phoneRaw: optOutPhone, reason: optOutReason }),
      });
      setOptOutPhone('');
      onNotify('Phone added to permanent suppression list.');
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to suppress phone');
    }
  }

  if (!data) {
    return <div className="p-8 text-sm text-slate-500">Loading consent & suppression ledger...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">Consent & Opt-Out Suppression</h1>
        <p className="text-sm text-slate-600 mt-1">
          Only verified, unsuppressed contacts are eligible for outbound WhatsApp campaigns.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="p-4 bg-white border border-slate-200 rounded-xl">
          <div className="text-xs text-slate-500">Campaign Eligible</div>
          <div className="mt-1 font-display text-xl font-semibold text-emerald-700 tabular-nums">
            {data.counts.eligibleAudience}
          </div>
        </div>
        <div className="p-4 bg-white border border-slate-200 rounded-xl">
          <div className="text-xs text-slate-500">Verified</div>
          <div className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums">
            {data.counts.verified}
          </div>
        </div>
        <div className="p-4 bg-white border border-slate-200 rounded-xl">
          <div className="text-xs text-slate-500">Under Review</div>
          <div className="mt-1 font-display text-xl font-semibold text-amber-700 tabular-nums">
            {data.counts.underReview}
          </div>
        </div>
        <div className="p-4 bg-white border border-slate-200 rounded-xl">
          <div className="text-xs text-slate-500">Missing Consent</div>
          <div className="mt-1 font-display text-xl font-semibold text-slate-700 tabular-nums">
            {data.counts.missing}
          </div>
        </div>
        <div className="p-4 bg-white border border-slate-200 rounded-xl">
          <div className="text-xs text-slate-500">Suppressed</div>
          <div className="mt-1 font-display text-xl font-semibold text-red-700 tabular-nums">
            {data.counts.suppressed}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Verify Consent Form */}
        <form onSubmit={handleRecordConsent} className="p-5 bg-white border border-slate-200 rounded-xl space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <h2 className="font-display text-base font-semibold text-slate-900">Record Verified Opt-In</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contact</label>
              <select
                required
                value={contactId}
                onChange={(e) => setContactId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName || 'Unnamed'} ({c.phoneE164 || c.phoneRaw}) · {c.consentStatus}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Consent Source</label>
              <input
                required
                value={consentSource}
                onChange={(e) => setConsentSource(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Evidence Reference</label>
            <input
              value={evidenceRef}
              onChange={(e) => setEvidenceRef(e.target.value)}
              placeholder="e.g. ORDER-90211-OPTIN"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
          >
            Verify & Save Consent
          </button>
        </form>

        {/* Manual Suppression Form */}
        <form onSubmit={handleOptOut} className="p-5 bg-white border border-slate-200 rounded-xl space-y-3">
          <div className="flex items-center gap-2">
            <Ban className="w-4 h-4 text-red-600" />
            <h2 className="font-display text-base font-semibold text-slate-900">Add Phone to Suppression List</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number (E.164 or 10-digit)</label>
              <input
                required
                value={optOutPhone}
                onChange={(e) => setOptOutPhone(e.target.value)}
                placeholder="+919845011223"
                className="w-full px-3 py-2 font-mono text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reason</label>
              <input
                required
                value={optOutReason}
                onChange={(e) => setOptOutReason(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <p className="text-xs text-slate-500">
            Suppressed numbers are immediately blocked across all compliance checks and campaign dispatches.
          </p>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg"
          >
            Suppress Number
          </button>
        </form>
      </div>

      {/* Consent Audit Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold text-slate-900">
          Consent Evidence Ledger ({data.records.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                <th className="py-2.5 px-4">Contact</th>
                <th className="py-2.5 px-4">Source & Purpose</th>
                <th className="py-2.5 px-4">Evidence Ref</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {data.records.map((rec) => (
                <tr key={rec.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{rec.contactName}</div>
                    <div className="font-mono text-slate-500">{rec.contactPhone}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-700">
                    <div>{rec.consentSource}</div>
                    <div className="text-slate-500">{rec.consentPurpose}</div>
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-700">{rec.evidenceRef}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`font-medium ${
                        rec.status === 'VERIFIED'
                          ? 'text-emerald-700'
                          : rec.status === 'WITHDRAWN'
                            ? 'text-red-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {rec.status.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    {rec.status === 'UNDER_REVIEW' ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleReview(rec.id, 'VERIFIED')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Verify</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReview(rec.id, 'MISSING')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded"
                        >
                          <XCircle className="w-3 h-3" />
                          <span>Reject</span>
                        </button>
                      </div>
                    ) : (
                      <span className="text-slate-400">
                        {rec.reviewedAt ? new Date(rec.reviewedAt).toLocaleDateString() : 'Logged'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Suppression List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold text-slate-900">
          Opt-Out Suppression List ({data.suppressionList.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                <th className="py-2.5 px-4">Phone (E.164)</th>
                <th className="py-2.5 px-4">Source</th>
                <th className="py-2.5 px-4">Keyword</th>
                <th className="py-2.5 px-4">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {data.suppressionList.map((s) => (
                <tr key={s.id}>
                  <td className="py-2.5 px-4 font-mono font-medium text-slate-900">{s.phoneE164}</td>
                  <td className="py-2.5 px-4 text-slate-600">{s.source.replace(/_/g, ' ')}</td>
                  <td className="py-2.5 px-4 font-mono text-red-700">{s.keywordMatched || 'MANUAL'}</td>
                  <td className="py-2.5 px-4 text-slate-700">{s.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
