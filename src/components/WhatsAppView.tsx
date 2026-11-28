import React, { useEffect, useState } from 'react';
import { Radio, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { WhatsAppAccountItem } from '../types';

export function WhatsAppView({ onNotify }: { onNotify: (m: string) => void }) {
  const [account, setAccount] = useState<WhatsAppAccountItem | null>(null);
  const [wabaId, setWabaId] = useState('');
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [displayPhoneNumber, setDisplayPhoneNumber] = useState('');
  const [verifiedName, setVerifiedName] = useState('');
  const [mode, setMode] = useState<'MOCK' | 'LIVE'>('MOCK');
  const [accessToken, setAccessToken] = useState('');

  const [simPhone, setSimPhone] = useState('+919845011223');
  const [simText, setSimText] = useState('STOP');
  const [lastSimResult, setLastSimResult] = useState<string | null>(null);

  async function load() {
    const res = await apiFetch<{ account: WhatsAppAccountItem }>('/api/v1/whatsapp');
    setAccount(res.account);
    setWabaId(res.account.wabaId);
    setPhoneNumberId(res.account.phoneNumberId);
    setDisplayPhoneNumber(res.account.displayPhoneNumber);
    setVerifiedName(res.account.verifiedName);
    setMode(res.account.mode);
  }

  useEffect(() => {
    load().catch((e) => onNotify(e.message));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/whatsapp', {
        method: 'POST',
        body: JSON.stringify({
          wabaId,
          phoneNumberId,
          displayPhoneNumber,
          verifiedName,
          mode,
          accessToken: accessToken || undefined,
        }),
      });
      setAccessToken('');
      onNotify('WhatsApp configuration saved (encrypted at rest).');
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed');
    }
  }

  async function handleTest() {
    try {
      const res = await apiFetch<{ message: string }>('/api/v1/whatsapp/test', { method: 'POST' });
      onNotify(res.message);
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Test failed');
    }
  }

  async function handleSimulateOptOut(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ phoneE164: string; signatureValid: boolean; suppressed: boolean }>(
        '/api/v1/whatsapp/simulate-optout-webhook',
        {
          method: 'POST',
          body: JSON.stringify({ phoneRaw: simPhone, text: simText }),
        }
      );
      const summary = `${res.phoneE164} · HMAC ${res.signatureValid ? 'valid' : 'invalid'} · ${
        res.suppressed ? 'Suppressed' : 'No opt-out keyword'
      }`;
      setLastSimResult(summary);
      onNotify(res.suppressed ? `Opt-out webhook suppressed ${res.phoneE164}.` : 'Webhook verified.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Simulation failed');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">WhatsApp Business Setup</h1>
        <p className="text-sm text-slate-600 mt-1">
          Run safely in Mock Mode or configure Meta Cloud API credentials (stored encrypted server-side).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleSave} className="lg:col-span-7 p-6 bg-white border border-slate-200 rounded-xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">WABA & Phone Configuration</h2>
              <div className="text-xs text-slate-500 mt-0.5">
                {account
                  ? `Status: ${account.connectionStatus} · Token: ${account.maskedToken || 'Not set'}`
                  : 'Loading...'}
              </div>
            </div>
            <button
              type="button"
              onClick={handleTest}
              className="px-3.5 py-2 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap"
            >
              Test Connection
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">WABA ID</label>
              <input
                required
                value={wabaId}
                onChange={(e) => setWabaId(e.target.value)}
                className="w-full px-3 py-2 font-mono text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number ID</label>
              <input
                required
                value={phoneNumberId}
                onChange={(e) => setPhoneNumberId(e.target.value)}
                className="w-full px-3 py-2 font-mono text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Display Phone Number</label>
              <input
                value={displayPhoneNumber}
                onChange={(e) => setDisplayPhoneNumber(e.target.value)}
                className="w-full px-3 py-2 font-mono text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Verified Business Name</label>
              <input
                value={verifiedName}
                onChange={(e) => setVerifiedName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Adapter Mode</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as 'MOCK' | 'LIVE')}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="MOCK">MOCK (Safe Local Simulation)</option>
                <option value="LIVE">LIVE (Meta Graph API v21.0)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Rotate System User Access Token</label>
              <input
                type="password"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder={account?.maskedToken ? `Stored (${account.maskedToken})` : 'Enter Meta permanent token'}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Encrypted with AES-256-GCM at rest</span>
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              Save Configuration
            </button>
          </div>
        </form>

        <form onSubmit={handleSimulateOptOut} className="lg:col-span-5 p-6 bg-white border border-slate-200 rounded-xl space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Radio className="w-4 h-4 text-emerald-600" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">Opt-Out Webhook Simulator</h2>
              <div className="text-xs text-slate-500">Signs & verifies X-Hub-Signature-256 HMAC</div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Contact Phone (E.164)</label>
            <input
              value={simPhone}
              onChange={(e) => setSimPhone(e.target.value)}
              className="w-full px-3 py-2 font-mono text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Inbound Reply Text</label>
            <input
              value={simText}
              onChange={(e) => setSimText(e.target.value)}
              placeholder="STOP / UNSUBSCRIBE / Hello"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2 px-4 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            Simulate Signed Webhook
          </button>

          {lastSimResult && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-700">
              {lastSimResult}
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
