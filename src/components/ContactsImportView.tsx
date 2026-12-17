import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit2,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { TARGET_CAMPAIGN_CATEGORIES, getTargetCategoryLabel } from '../../packages/shared/index.ts';
import type { BusinessType } from '../../packages/types/index.ts';
import { apiFetch } from '../lib/api';
import type { ContactItem, ImportInspectResponse, ImportJobItem } from '../types';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

const SAMPLE_CSV = `customer_name,mobile,email,city,source
Aarav Sharma,9845099881,aarav.s@example.in,Bengaluru,website_form
Sneha Patel,+91 98250 11223,sneha.p@example.in,Ahmedabad,pos_optin
Duplicate Phone Aarav,9845099881,aarav.dup@example.in,Bengaluru,expo_list
Duplicate Email Aarav,9845099882,aarav.s@example.in,Bengaluru,expo_list
Bad Phone & Email User,12345,bad-email,Pune,legacy_sheet
Vikram Rao,9980011224,vikram.r@example.in,Mysuru,website_form`;

export function ContactsImportView({ onNotify }: { onNotify: (msg: string) => void }) {
  const [subTab, setSubTab] = useState<'directory' | 'import'>('directory');

  // Directory state
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | BusinessType>('ALL');
  const [formatFilter, setFormatFilter] = useState('ALL');
  const [consentFilter, setConsentFilter] = useState('ALL');
  const [suppressedFilter, setSuppressedFilter] = useState('ALL');
  const [leadStatusFilter, setLeadStatusFilter] = useState('ALL');
  const [showAdd, setShowAdd] = useState(false);

  // Edit / Delete CRM modals
  const [editingContact, setEditingContact] = useState<ContactItem | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editPhoneRaw, setEditPhoneRaw] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editLeadStatus, setEditLeadStatus] = useState<'NEW' | 'QUALIFIED' | 'CONTACTED' | 'CONVERTED' | 'LOST'>('NEW');
  const [editOwner, setEditOwner] = useState('');
  const [editTagsText, setEditTagsText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ContactItem | null>(null);

  const [fullName, setFullName] = useState('');
  const [phoneRaw, setPhoneRaw] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [contactTargetCategory, setContactTargetCategory] = useState<BusinessType>('SCHOOL');
  const [consentStatus, setConsentStatus] = useState<'MISSING' | 'VERIFIED'>('MISSING');

  // Import state
  const [fileName, setFileName] = useState('customer_batch.csv');
  const [csvText, setCsvText] = useState('');
  const [preview, setPreview] = useState<ImportInspectResponse | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [previewFilter, setPreviewFilter] = useState<'ALL' | 'ISSUES' | 'VALID'>('ALL');
  const [consentDefault, setConsentDefault] = useState<'MISSING' | 'UNDER_REVIEW'>('UNDER_REVIEW');
  const [importTargetCategory, setImportTargetCategory] = useState<BusinessType>('SCHOOL');
  const [jobs, setJobs] = useState<ImportJobItem[]>([]);
  const [inspecting, setInspecting] = useState(false);
  const [running, setRunning] = useState(false);

  async function loadContacts() {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        search,
        targetCategory: categoryFilter,
        formatStatus: formatFilter,
        consentStatus: consentFilter,
        isSuppressed: suppressedFilter,
        leadStatus: leadStatusFilter,
      });
      const res = await apiFetch<{ items: ContactItem[]; total: number }>(`/api/v1/contacts?${qs.toString()}`);
      setContacts(res.items);
      setTotal(res.total);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load contacts');
    } finally {
      setLoading(false);
    }
  }

  async function loadJobs() {
    try {
      const list = await apiFetch<ImportJobItem[]>('/api/v1/imports');
      setJobs(list);
    } catch {
      // Ignore initial load error
    }
  }

  useEffect(() => {
    loadContacts();
  }, [categoryFilter, formatFilter, consentFilter, suppressedFilter, leadStatusFilter]);

  useEffect(() => {
    loadJobs();
  }, []);

  async function handleAddContact(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/contacts', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          phoneRaw,
          email,
          city,
          targetCategory: contactTargetCategory,
          consentStatus,
        }),
      });
      setFullName('');
      setPhoneRaw('');
      setEmail('');
      setCity('');
      setShowAdd(false);
      onNotify('Contact saved and normalized to E.164.');
      loadContacts();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not add contact');
    }
  }

  function openEditModal(c: ContactItem) {
    setEditingContact(c);
    setEditFullName(c.fullName || '');
    setEditPhoneRaw(c.phoneE164 || c.phoneRaw);
    setEditEmail(c.email || '');
    setEditCity(c.city || '');
    setEditLeadStatus(c.leadStatus || 'NEW');
    setEditOwner(c.assignedOwnerId || '');
    setEditTagsText((c.tags || []).join(', '));
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingContact) return;
    setSavingEdit(true);
    try {
      const tags = editTagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      await apiFetch(`/api/v1/contacts/${editingContact.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editFullName,
          phoneRaw: editPhoneRaw,
          email: editEmail,
          city: editCity,
          leadStatus: editLeadStatus,
          assignedOwnerId: editOwner.trim() || null,
          tags,
        }),
      });
      setEditingContact(null);
      onNotify('Contact CRM details updated.');
      loadContacts();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update contact');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/v1/contacts/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      onNotify('Contact removed.');
      loadContacts();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed');
    }
  }

  async function handleExport() {
    try {
      const csv = await apiFetch<string>('/api/v1/contacts/export');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vsw-contacts-mvp.csv';
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Contacts exported.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed');
    }
  }

  async function inspectText(text: string, customMapping?: Record<string, string>) {
    setInspecting(true);
    try {
      const res = await apiFetch<ImportInspectResponse>('/api/v1/imports/inspect', {
        method: 'POST',
        body: JSON.stringify({
          csvText: text,
          ...(customMapping ? { columnMapping: customMapping } : {}),
        }),
      });
      setPreview(res);
      setMapping(res.activeMapping);
      if (!customMapping) {
        setPreviewFilter('ALL');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to inspect CSV');
    } finally {
      setInspecting(false);
    }
  }

  function handleMappingChange(field: string, headerName: string) {
    const nextMapping = { ...mapping, [field]: headerName };
    setMapping(nextMapping);
    if (csvText.trim()) {
      inspectText(csvText, nextMapping);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      setCsvText(text);
      inspectText(text);
    };
    reader.readAsText(file);
  }

  function loadSample() {
    setFileName('sample_mixed_quality_batch.csv');
    setCsvText(SAMPLE_CSV);
    inspectText(SAMPLE_CSV);
  }

  async function runImport() {
    if (!csvText.trim()) return;
    setRunning(true);
    try {
      const job = await apiFetch<ImportJobItem>('/api/v1/imports/process', {
        method: 'POST',
        body: JSON.stringify({
          fileName,
          csvText,
          columnMapping: mapping,
          consentDefault,
          targetCategory: importTargetCategory,
        }),
      });
      onNotify(`Import completed: ${job.validRows} valid, ${job.invalidRows} invalid, ${job.duplicateRows} duplicates.`);
      setPreview(null);
      setCsvText('');
      loadJobs();
      loadContacts();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setRunning(false);
    }
  }

  async function downloadErrorCsv(jobId: string) {
    try {
      const csv = await apiFetch<string>(`/api/v1/imports/${jobId}/errors.csv`);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${jobId}_errors.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not download error report');
    }
  }

  const filteredPreviewRows = preview
    ? preview.previewRows.filter((row) => {
        if (previewFilter === 'ISSUES') return row.status !== 'VALID';
        if (previewFilter === 'VALID') return row.status === 'VALID';
        return true;
      })
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">Contacts & Bulk Import</h1>
          <p className="text-sm text-slate-600 mt-1 tabular-nums">
            {total} active contacts · Automatic E.164 normalization, duplicate checks, and pre-import validation.
          </p>
        </div>
        <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200 self-start">
          <button
            type="button"
            onClick={() => setSubTab('directory')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'directory' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Contact Directory
          </button>
          <button
            type="button"
            onClick={() => setSubTab('import')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'import' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Bulk CSV Import
          </button>
        </div>
      </div>

      {subTab === 'directory' ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="flex-1 min-w-[210px] relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadContacts()}
                  placeholder="Search name, phone, email, city, or tags..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | BusinessType)}
                className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white"
              >
                <option value="ALL">Category: All</option>
                {TARGET_CAMPAIGN_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
              <select
                value={leadStatusFilter}
                onChange={(e) => setLeadStatusFilter(e.target.value)}
                className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white"
              >
                <option value="ALL">Stage: All</option>
                <option value="NEW">New</option>
                <option value="QUALIFIED">Qualified</option>
                <option value="CONTACTED">Contacted</option>
                <option value="CONVERTED">Converted</option>
                <option value="LOST">Lost</option>
              </select>
              <select
                value={formatFilter}
                onChange={(e) => setFormatFilter(e.target.value)}
                className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white"
              >
                <option value="ALL">Format: All</option>
                <option value="VALID">Format: Valid E.164</option>
                <option value="INVALID">Format: Invalid</option>
              </select>
              <select
                value={consentFilter}
                onChange={(e) => setConsentFilter(e.target.value)}
                className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white"
              >
                <option value="ALL">Consent: All</option>
                <option value="VERIFIED">Verified</option>
                <option value="UNDER_REVIEW">Under Review</option>
                <option value="MISSING">Missing</option>
                <option value="WITHDRAWN">Withdrawn</option>
              </select>
              <select
                value={suppressedFilter}
                onChange={(e) => setSuppressedFilter(e.target.value)}
                className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white"
              >
                <option value="ALL">Suppression: All</option>
                <option value="false">Active Only</option>
                <option value="true">Suppressed Only</option>
              </select>
              <button
                type="button"
                onClick={loadContacts}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Apply
              </button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleExport}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAdd(!showAdd)}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Contact</span>
              </button>
            </div>
          </div>

          {showAdd && (
            <form onSubmit={handleAddContact} className="p-5 bg-white border border-slate-200 rounded-xl space-y-4">
              <div className="font-display text-sm font-semibold text-slate-900">New Contact (Auto E.164 Normalization)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <input
                  type="text"
                  placeholder="Full Name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  required
                  placeholder="Phone (e.g. 9845011223)"
                  value={phoneRaw}
                  onChange={(e) => setPhoneRaw(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="email"
                  placeholder="Email (optional)"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  placeholder="City"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <select
                  value={contactTargetCategory}
                  onChange={(e) => setContactTargetCategory(e.target.value as BusinessType)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {TARGET_CAMPAIGN_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
                <select
                  value={consentStatus}
                  onChange={(e) => setConsentStatus(e.target.value as 'MISSING' | 'VERIFIED')}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="MISSING">Consent: Missing</option>
                  <option value="VERIFIED">Consent: Verified</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-emerald-600 rounded-lg">
                  Save Contact
                </button>
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading contacts...</div>
            ) : contacts.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No contacts match your current filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                      <th className="py-2.5 px-4">Contact &amp; Tags</th>
                      <th className="py-2.5 px-4">Stage &amp; Owner</th>
                      <th className="py-2.5 px-4">Phone (E.164)</th>
                      <th className="py-2.5 px-4">Format &amp; Dup</th>
                      <th className="py-2.5 px-4">Consent &amp; Suppression</th>
                      <th className="py-2.5 px-4">City</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {contacts.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{c.fullName || 'Unnamed Contact'}</div>
                          <div className="text-xs text-slate-500">
                            {c.email || c.source} · {getTargetCategoryLabel(c.targetCategory)}
                          </div>
                          {c.tags && c.tags.length > 0 && (
                            <div className="text-[11px] text-emerald-700 mt-0.5 font-mono">
                              Tags: {c.tags.join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="font-semibold text-slate-900">
                            {(c.leadStatus || 'NEW').replace(/_/g, ' ')}
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            Owner: {c.assignedOwnerId || 'Unassigned'}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs tabular-nums">
                          <div className="text-slate-900">{c.phoneE164 || c.phoneRaw}</div>
                          {!c.phoneE164 && <div className="text-red-600">Invalid raw: {c.phoneRaw}</div>}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className={c.formatStatus === 'VALID' ? 'text-emerald-700 font-medium' : 'text-red-600 font-medium'}>
                            {c.formatStatus}
                          </div>
                          <div className="text-slate-500">{c.duplicateStatus.replace(/_/g, ' ')}</div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div
                            className={`font-medium ${
                              c.isSuppressed
                                ? 'text-red-700'
                                : c.consentStatus === 'VERIFIED'
                                  ? 'text-emerald-700'
                                  : c.consentStatus === 'UNDER_REVIEW'
                                    ? 'text-amber-700'
                                    : 'text-slate-600'
                            }`}
                          >
                            {c.isSuppressed ? 'SUPPRESSED · WITHDRAWN' : c.consentStatus.replace(/_/g, ' ')}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">{c.city || '—'}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditModal(c)}
                            title="Edit CRM tags, stage & owner"
                            className="p-1.5 text-slate-400 hover:text-slate-900 rounded mr-1"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            title="Delete contact"
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="space-y-6">
          <div className="p-6 bg-white border border-slate-200 rounded-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <label className="flex items-center gap-3 cursor-pointer">
                <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center">
                  <Upload className="w-5 h-5 text-slate-600" />
                </div>
                <div>
                  <div className="text-sm font-medium text-slate-900">Upload CSV Contact File</div>
                  <div className="text-xs text-slate-500">Supports UTF-8 CSV with dry-run validation before DB write</div>
                </div>
                <input type="file" accept=".csv,text/csv" onChange={handleFileChange} className="hidden" />
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={importTargetCategory}
                  onChange={(e) => setImportTargetCategory(e.target.value as BusinessType)}
                  className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white"
                >
                  {TARGET_CAMPAIGN_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      Category: {cat.label}
                    </option>
                  ))}
                </select>
                <select
                  value={consentDefault}
                  onChange={(e) => setConsentDefault(e.target.value as 'MISSING' | 'UNDER_REVIEW')}
                  className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white"
                >
                  <option value="UNDER_REVIEW">Imported Consent: Under Review</option>
                  <option value="MISSING">Imported Consent: Missing</option>
                </select>
                <button
                  type="button"
                  onClick={loadSample}
                  className="px-3.5 py-2 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap"
                >
                  Load Sample CSV
                </button>
              </div>
            </div>

            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="Or paste CSV rows here (header row + records) and click Inspect & Validate..."
              className="w-full p-3 font-mono text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!csvText.trim() || inspecting}
                onClick={() => inspectText(csvText)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
              >
                {inspecting ? 'Validating...' : 'Inspect & Validate Preview'}
              </button>
              {preview && (
                <button
                  type="button"
                  disabled={running}
                  onClick={runImport}
                  className="px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
                >
                  {running ? 'Importing to Database...' : `Confirm & Import ${preview.estimatedRows} Rows`}
                </button>
              )}
            </div>
          </div>

          {/* Pre-Import Validation Summary & Validated Data Preview Table */}
          {preview && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-slate-200 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900">
                      Pre-Import Validation Summary & Data Preview
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      File: {fileName} · Dry-run check only—no records have been written to the database yet.
                    </p>
                  </div>
                  <div className="inline-flex p-1 bg-slate-100 border border-slate-200 rounded-lg self-start">
                    <button
                      type="button"
                      onClick={() => setPreviewFilter('ALL')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        previewFilter === 'ALL' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      All ({preview.previewRows.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewFilter('ISSUES')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        previewFilter === 'ISSUES' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      Issues ({preview.previewRows.filter((r) => r.status !== 'VALID').length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewFilter('VALID')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        previewFilter === 'VALID' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      Clean ({preview.previewRows.filter((r) => r.status === 'VALID').length})
                    </button>
                  </div>
                </div>

                {/* Validation Summary Metrics Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-1">
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <div className="text-[11px] text-slate-500">Total Rows</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                      {preview.validationSummary.totalRows}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <div className="text-[11px] text-slate-500">Ready (Clean)</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-emerald-700 tabular-nums">
                      {preview.validationSummary.validRows}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <div className="text-[11px] text-slate-500">Invalid Phones</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-red-600 tabular-nums">
                      {preview.validationSummary.invalidPhoneCount}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <div className="text-[11px] text-slate-500">Duplicate Phones</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-amber-700 tabular-nums">
                      {preview.validationSummary.duplicatePhoneCount}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <div className="text-[11px] text-slate-500">Duplicate Emails</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-amber-700 tabular-nums">
                      {preview.validationSummary.duplicateEmailCount}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <div className="text-[11px] text-slate-500">Invalid Emails</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-red-600 tabular-nums">
                      {preview.validationSummary.invalidEmailCount}
                    </div>
                  </div>
                </div>

                {/* Column Mapping Controls */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
                  {['full_name', 'phone', 'email', 'city'].map((field) => (
                    <div key={field}>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Map: {field}</label>
                      <select
                        value={mapping[field] || ''}
                        onChange={(e) => handleMappingChange(field, e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="">(Unmapped)</option>
                        {preview.detectedHeaders.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {/* Validated Row Preview Table */}
              <div className="overflow-x-auto">
                {filteredPreviewRows.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No preview rows match this filter.
                  </div>
                ) : (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2.5 px-4">Row</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4">Name</th>
                        <th className="py-2.5 px-4">Phone (Raw → E.164)</th>
                        <th className="py-2.5 px-4">Email</th>
                        <th className="py-2.5 px-4">Validation Findings</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredPreviewRows.map((r) => (
                        <tr key={r.rowNumber} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-mono text-slate-500 tabular-nums">
                            #{r.rowNumber}
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            {r.status === 'VALID' ? (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Ready</span>
                              </span>
                            ) : r.status === 'WARNING' ? (
                              <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>Warning</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-medium text-red-700">
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Error</span>
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 font-medium text-slate-900">
                            {r.fullName || <span className="text-slate-400">Blank</span>}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums">
                            <div className="text-slate-900">{r.phoneE164 || r.phoneRaw || '—'}</div>
                            {r.phoneE164 && r.phoneRaw !== r.phoneE164 && (
                              <div className="text-slate-500">Raw: {r.phoneRaw}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-700">
                            {r.email || '—'}
                          </td>
                          <td className="py-2.5 px-4">
                            {r.issues.length === 0 ? (
                              <span className="text-emerald-700">Passed format &amp; duplicate checks</span>
                            ) : (
                              <div className="space-y-0.5">
                                {r.issues.map((iss, idx) => (
                                  <div
                                    key={`${iss.code}-${idx}`}
                                    className={iss.severity === 'error' ? 'text-red-700' : 'text-amber-700'}
                                  >
                                    <span className="font-mono font-medium">{iss.code}</span>
                                    <span aria-hidden="true"> · </span>
                                    <span>{iss.message}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {preview.estimatedRows > preview.previewRows.length && (
                <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-500 tabular-nums">
                  Validation summary covers all {preview.estimatedRows} rows; preview table displays the first{' '}
                  {preview.previewRows.length} rows.
                </div>
              )}
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-slate-500" />
              <h2 className="font-display text-base font-semibold text-slate-900">Import History & Error Reports</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                    <th className="py-2.5 px-4">File Name</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                    <th className="py-2.5 px-4 text-right">Valid</th>
                    <th className="py-2.5 px-4 text-right">Invalid</th>
                    <th className="py-2.5 px-4 text-right">Duplicates</th>
                    <th className="py-2.5 px-4 text-right">Error CSV</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {jobs.map((job) => (
                    <tr key={job.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-medium text-slate-900">{job.fileName}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{job.status.replace(/_/g, ' ')}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{job.totalRows}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-emerald-700">
                        {job.validRows}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-red-600">
                        {job.invalidRows}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-amber-700">
                        {job.duplicateRows}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {job.invalidRows > 0 ? (
                          <button
                            type="button"
                            onClick={() => downloadErrorCsv(job.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Errors</span>
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">None</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Edit Contact CRM Modal */}
      <Dialog open={Boolean(editingContact)} onOpenChange={(o) => !o && setEditingContact(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Contact CRM Details</DialogTitle>
            <DialogDescription>
              Update contact details, segmentation tags, lead stage, and assigned sales owner.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-3 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                <input
                  type="text"
                  required
                  value={editPhoneRaw}
                  onChange={(e) => setEditPhoneRaw(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
                <input
                  type="text"
                  value={editCity}
                  onChange={(e) => setEditCity(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Lead Stage</label>
                <select
                  value={editLeadStatus}
                  onChange={(e) => setEditLeadStatus(e.target.value as typeof editLeadStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="NEW">New</option>
                  <option value="QUALIFIED">Qualified</option>
                  <option value="CONTACTED">Contacted</option>
                  <option value="CONVERTED">Converted</option>
                  <option value="LOST">Lost</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Sales Owner</label>
                <input
                  type="text"
                  value={editOwner}
                  onChange={(e) => setEditOwner(e.target.value)}
                  placeholder="e.g. Rahul Sharma"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Segmentation Tags (comma-separated)
              </label>
              <input
                type="text"
                value={editTagsText}
                onChange={(e) => setEditTagsText(e.target.value)}
                placeholder="e.g. demo-requested, high-budget, bengaluru"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingContact(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={savingEdit}
                className="bg-[#16a34a] hover:bg-[#15803d] text-white"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Contact Confirmation Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove Contact</DialogTitle>
            <DialogDescription>
              Are you sure you want to remove{' '}
              <strong>{deleteTarget?.fullName || deleteTarget?.phoneE164 || deleteTarget?.phoneRaw}</strong> from your active CRM directory?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={handleConfirmDelete}>
              Remove Contact
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
