import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, CheckCircle2, Play, XCircle, Plus, Rocket } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { CampaignItem, WhatsAppTemplateItem } from '../types';

export function CampaignsView({ onNotify }: { onNotify: (m: string) => void }) {
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [templates, setTemplates] = useState<WhatsAppTemplateItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [objective, setObjective] = useState('');
  const [templateId, setTemplateId] = useState('');

  async function load() {
    const [cmpList, tplList] = await Promise.all([
      apiFetch<CampaignItem[]>('/api/v1/campaigns'),
      apiFetch<WhatsAppTemplateItem[]>('/api/v1/templates'),
    ]);
    setCampaigns(cmpList);
    setTemplates(tplList);
    if (!templateId && tplList[0]) setTemplateId(tplList[0].id);
    if (!selectedId && cmpList[0]) setSelectedId(cmpList[0].id);
  }

  useEffect(() => {
    load().catch((e) => onNotify(e.message));
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      const tpl = templates.find((t) => t.id === templateId);
      const created = await apiFetch<CampaignItem>('/api/v1/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          name,
          objective,
          templateId,
          language: tpl?.language || 'en',
        }),
      });
      setName('');
      setObjective('');
      setShowCreate(false);
      setSelectedId(created.id);
      onNotify('Draft campaign created. Run Compliance Check next.');
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Create failed');
    }
  }

  async function runAction(id: string, action: 'validate-compliance' | 'approve' | 'dispatch' | 'cancel') {
    try {
      const updated = await apiFetch<CampaignItem>(`/api/v1/campaigns/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      onNotify(`Campaign updated: ${updated.status.replace(/_/g, ' ')}`);
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Action failed');
    }
  }

  const selected = campaigns.find((c) => c.id === selectedId) || campaigns[0] || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">WhatsApp Campaigns</h1>
          <p className="text-sm text-slate-600 mt-1">
            Validate verified consent, approve explicitly, and dispatch safely in Mock or Live mode.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/app/bulk-sender"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap"
          >
            <Rocket className="w-3.5 h-3.5" />
            <span>Open Bulk Sender</span>
          </Link>
          <button
            type="button"
            onClick={() => setShowCreate(!showCreate)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Campaign Draft</span>
          </button>
        </div>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="p-5 bg-white border border-slate-200 rounded-xl space-y-4">
          <div className="font-display text-sm font-semibold text-slate-900">Create Campaign Draft</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Campaign Name"
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="Objective"
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <select
              required
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.approvalStatus})
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-emerald-600 rounded-lg">
              Save Draft
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 text-xs font-semibold text-slate-700 bg-slate-50">
            Campaigns ({campaigns.length})
          </div>
          <div className="divide-y divide-slate-100">
            {campaigns.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedId(c.id)}
                className={`w-full text-left p-4 transition-colors ${
                  selected?.id === c.id ? 'bg-emerald-50/60' : 'hover:bg-slate-50'
                }`}
              >
                <div className="font-medium text-sm text-slate-900">{c.name}</div>
                <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                  <span>{c.status.replace(/_/g, ' ')}</span>
                  <span>·</span>
                  <span>{c.eligibleCount} eligible</span>
                  <span>·</span>
                  <span>{c.deliveredCount} delivered</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          {selected ? (
            <div className="p-6 bg-white border border-slate-200 rounded-xl space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">{selected.name}</h2>
                  <div className="text-xs text-slate-500 mt-1">
                    Status: <span className="font-medium text-slate-900">{selected.status.replace(/_/g, ' ')}</span>
                    {selected.approvedAt && ` · Approved ${new Date(selected.approvedAt).toLocaleDateString()}`}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(selected.status === 'DRAFT' || selected.status === 'READY_FOR_APPROVAL') && (
                    <button
                      type="button"
                      onClick={() => runAction(selected.id, 'validate-compliance')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Run Compliance Check</span>
                    </button>
                  )}
                  {selected.status === 'READY_FOR_APPROVAL' && (
                    <button
                      type="button"
                      onClick={() => runAction(selected.id, 'approve')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approve Campaign</span>
                    </button>
                  )}
                  {(selected.status === 'APPROVED' || selected.status === 'PAUSED') && (
                    <button
                      type="button"
                      onClick={() => runAction(selected.id, 'dispatch')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Dispatch Campaign</span>
                    </button>
                  )}
                  {selected.status !== 'COMPLETED' && selected.status !== 'CANCELLED' && (
                    <button
                      type="button"
                      onClick={() => runAction(selected.id, 'cancel')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-slate-50 rounded-lg">
                  <div className="text-[11px] text-slate-500">Eligible Recipients</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-emerald-700 tabular-nums">
                    {selected.eligibleCount}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg">
                  <div className="text-[11px] text-slate-500">Excluded (No Consent)</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-slate-800 tabular-nums">
                    {selected.excludedBreakdown.noConsent}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg">
                  <div className="text-[11px] text-slate-500">Excluded (Suppressed)</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-red-700 tabular-nums">
                    {selected.excludedBreakdown.suppressed}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg">
                  <div className="text-[11px] text-slate-500">Excluded (Invalid E.164)</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-amber-700 tabular-nums">
                    {selected.excludedBreakdown.invalidFormat}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <div className="text-xs text-slate-500">Accepted</div>
                  <div className="font-mono text-base font-semibold tabular-nums">{selected.acceptedCount}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Delivered</div>
                  <div className="font-mono text-base font-semibold tabular-nums text-emerald-700">
                    {selected.deliveredCount}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Read</div>
                  <div className="font-mono text-base font-semibold tabular-nums">{selected.readCount}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Failed</div>
                  <div className="font-mono text-base font-semibold tabular-nums text-red-600">{selected.failedCount}</div>
                </div>
              </div>

              {selected.recipients.length > 0 && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2 px-3">Recipient</th>
                        <th className="py-2 px-3">Phone</th>
                        <th className="py-2 px-3">Compliance</th>
                        <th className="py-2 px-3">Delivery</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selected.recipients.slice(0, 12).map((r) => (
                        <tr key={r.id}>
                          <td className="py-2 px-3 font-medium text-slate-900">{r.fullName || 'Unnamed'}</td>
                          <td className="py-2 px-3 font-mono text-slate-600">{r.phoneE164 || 'Invalid'}</td>
                          <td className="py-2 px-3">{r.eligibilityStatus.replace(/_/g, ' ')}</td>
                          <td className="py-2 px-3 font-medium">{r.sendStatus}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="p-8 bg-white border border-slate-200 rounded-xl text-center text-sm text-slate-500">
              Select a campaign or create a new draft.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
