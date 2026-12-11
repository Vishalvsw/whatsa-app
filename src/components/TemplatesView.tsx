import React, { useEffect, useState } from 'react';
import { Plus, Send } from 'lucide-react';
import { TARGET_CAMPAIGN_CATEGORIES, getTargetCategoryLabel } from '../../packages/shared/index.ts';
import type { BusinessType } from '../../packages/types/index.ts';
import { apiFetch } from '../lib/api';
import type { WhatsAppTemplateItem } from '../types';

export function TemplatesView({ onNotify }: { onNotify: (m: string) => void }) {
  const [templates, setTemplates] = useState<WhatsAppTemplateItem[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | BusinessType>('ALL');
  const [targetCategory, setTargetCategory] = useState<BusinessType>('SCHOOL');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<'MARKETING' | 'UTILITY' | 'AUTHENTICATION'>('MARKETING');
  const [language, setLanguage] = useState<'en' | 'hi' | 'kn' | 'mr'>('en');
  const [brandColor, setBrandColor] = useState('#16a34a');
  const [headerText, setHeaderText] = useState('VSW Retail Hub — Exclusive Update');
  const [bodyText, setBodyText] = useState(
    'Hello {{1}}, we have a curated seasonal update ready for you in {{2}}. Use code VSW15 at checkout.'
  );
  const [footerText, setFooterText] = useState('Reply STOP anytime to opt out.');
  const [ctaText, setCtaText] = useState('View Catalogue');
  const [ctaUrl, setCtaUrl] = useState('https://www.vswdatasolutions.in');

  async function load() {
    const res = await apiFetch<WhatsAppTemplateItem[]>('/api/v1/templates');
    setTemplates(res);
  }

  useEffect(() => {
    load().catch((e) => onNotify(e.message));
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/templates', {
        method: 'POST',
        body: JSON.stringify({
          name,
          category,
          targetCategory,
          language,
          brandColor,
          headerText,
          bodyText,
          footerText,
          ctaText,
          ctaUrl,
        }),
      });
      setName('');
      onNotify(`Branded template draft saved for ${getTargetCategoryLabel(targetCategory)}.`);
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save template');
    }
  }

  async function handleSubmitMeta(id: string) {
    try {
      const updated = await apiFetch<WhatsAppTemplateItem>(`/api/v1/templates/${id}/submit`, { method: 'POST' });
      onNotify(`Template submitted (${updated.approvalStatus}).`);
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Submission failed');
    }
  }

  const filteredTemplates =
    categoryFilter === 'ALL'
      ? templates
      : templates.filter((t) => (t.targetCategory || 'GENERAL') === categoryFilter);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">Branded WhatsApp Templates</h1>
        <p className="text-sm text-slate-600 mt-1">
          Build multilingual templates organized by business category with live mobile preview.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleCreate} className="lg:col-span-7 p-6 bg-white border border-slate-200 rounded-xl space-y-4">
          <div className="font-display text-base font-semibold text-slate-900">Create New Template</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Template Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="school_ptm_notice"
                className="w-full px-3 py-2 font-mono text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Category</label>
              <select
                value={targetCategory}
                onChange={(e) => setTargetCategory(e.target.value as BusinessType)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {TARGET_CAMPAIGN_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Message Type</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as 'MARKETING' | 'UTILITY' | 'AUTHENTICATION')}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="MARKETING">Marketing</option>
                <option value="UTILITY">Utility</option>
                <option value="AUTHENTICATION">Authentication</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as 'en' | 'hi' | 'kn' | 'mr')}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="en">English (en)</option>
                <option value="hi">Hindi (hi)</option>
                <option value="kn">Kannada (kn)</option>
                <option value="mr">Marathi (mr)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Header Text</label>
              <input
                value={headerText}
                onChange={(e) => setHeaderText(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Brand Color</label>
              <input
                type="color"
                value={brandColor}
                onChange={(e) => setBrandColor(e.target.value)}
                className="w-full h-9 p-1 border border-slate-200 rounded-lg bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Body Copy (use {'{{1}}'}, {'{{2}}'} placeholders)
            </label>
            <textarea
              rows={4}
              required
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Footer Text</label>
              <input
                value={footerText}
                onChange={(e) => setFooterText(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">CTA Label</label>
              <input
                value={ctaText}
                onChange={(e) => setCtaText(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">CTA URL</label>
              <input
                value={ctaUrl}
                onChange={(e) => setCtaUrl(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Save Template Draft</span>
          </button>
        </form>

        <div className="lg:col-span-5 p-6 bg-slate-100 border border-slate-200 rounded-xl flex flex-col justify-center">
          <div className="text-xs font-medium text-slate-500 mb-3">Live WhatsApp Preview</div>
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden max-w-sm w-full mx-auto">
            <div
              className="px-4 py-2.5 text-white text-xs font-medium flex items-center justify-between"
              style={{ backgroundColor: brandColor }}
            >
              <span>VSW Verified Business</span>
              <span className="opacity-80">{language.toUpperCase()}</span>
            </div>
            <div className="p-4 space-y-2.5">
              {headerText && <div className="text-sm font-semibold text-slate-900">{headerText}</div>}
              <div className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                {bodyText.replace(/\{\{1\}\}/g, 'Priya').replace(/\{\{2\}\}/g, 'Bengaluru')}
              </div>
              {footerText && <div className="text-[11px] text-slate-500">{footerText}</div>}
            </div>
            {ctaText && (
              <div className="border-t border-slate-100 px-4 py-2.5 text-center text-xs font-medium text-emerald-700">
                {ctaText}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="font-display text-sm font-semibold text-slate-900">
            Saved Templates ({filteredTemplates.length})
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | BusinessType)}
            className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white"
          >
            <option value="ALL">All Categories</option>
            {TARGET_CAMPAIGN_CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.label}
              </option>
            ))}
          </select>
        </div>
        <div className="divide-y divide-slate-100">
          {filteredTemplates.map((tpl) => (
            <div key={tpl.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-slate-900">{tpl.name}</span>
                  <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded font-medium">
                    {getTargetCategoryLabel(tpl.targetCategory)}
                  </span>
                  <span>·</span>
                  <span>{tpl.category}</span>
                  <span>·</span>
                  <span>{tpl.language.toUpperCase()}</span>
                  <span>·</span>
                  <span className={tpl.approvalStatus === 'APPROVED' ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                    {tpl.approvalStatus}
                  </span>
                </div>
                <div className="text-sm text-slate-700">{tpl.bodyText}</div>
              </div>
              {tpl.approvalStatus === 'DRAFT' && (
                <button
                  type="button"
                  onClick={() => handleSubmitMeta(tpl.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Submit for Approval</span>
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

