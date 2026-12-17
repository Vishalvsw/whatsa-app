import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Edit2,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Image as ImageIcon,
  MapPin,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../lib/api';
import type { CatalogItem, CatalogListResponse, CatalogPreviewResponse } from '../types';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';

const PAGE_SIZE = 8;

interface CatalogFormState {
  item_type: 'PRODUCT' | 'SERVICE';
  category: string;
  name: string;
  description: string;
  price_amount: string;
  currency: string;
  image_urls: string[];
  brochure_url: string;
  brochure_filename: string;
  interactive_button_text: string;
  sort_order: number;
  is_active: boolean;
}

const EMPTY_FORM: CatalogFormState = {
  item_type: 'PRODUCT',
  category: 'WhatsApp Automation',
  name: '',
  description: '',
  price_amount: '',
  currency: 'INR',
  image_urls: [],
  brochure_url: '',
  brochure_filename: '',
  interactive_button_text: 'Enquire Now',
  sort_order: 0,
  is_active: true,
};

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read selected file'));
    reader.readAsDataURL(file);
  });
}

export function CatalogPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'PRODUCT' | 'SERVICE'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [form, setForm] = useState<CatalogFormState>(EMPTY_FORM);
  const [uploading, setUploading] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<CatalogItem | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const catalogQuery = useQuery({
    queryKey: ['catalog-items', typeFilter, categoryFilter, search],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (typeFilter !== 'ALL') qs.set('item_type', typeFilter);
      if (categoryFilter !== 'ALL') qs.set('category', categoryFilter);
      if (search.trim()) qs.set('search', search.trim());
      return apiFetch<CatalogListResponse>(`/api/v1/catalog/items?${qs.toString()}`);
    },
  });

  const previewQuery = useQuery({
    queryKey: ['catalog-preview'],
    enabled: previewOpen,
    queryFn: () => apiFetch<CatalogPreviewResponse>('/api/v1/catalog/preview'),
  });

  const saveMut = useMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: Record<string, unknown> }) =>
      id
        ? apiFetch<CatalogItem>(`/api/v1/catalog/items/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : apiFetch<CatalogItem>('/api/v1/catalog/items', {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['catalog-items'] });
      qc.invalidateQueries({ queryKey: ['catalog-preview'] });
      setFormOpen(false);
      setEditingItem(null);
      setForm(EMPTY_FORM);
      toast.success(editingItem ? 'Catalog item updated' : 'Product/service added to catalog');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to save catalog item'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/catalog/items/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['catalog-items'] });
      qc.invalidateQueries({ queryKey: ['catalog-preview'] });
      setDeleteTarget(null);
      toast.success('Catalog item deleted');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to delete item'),
  });

  const items = catalogQuery.data?.items || [];
  const categories = catalogQuery.data?.categories || [];
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const pagedItems = useMemo(
    () => items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [items, page]
  );

  function openCreate() {
    setEditingItem(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  }

  function openEdit(item: CatalogItem) {
    setEditingItem(item);
    setForm({
      item_type: item.item_type,
      category: item.category,
      name: item.name,
      description: item.description,
      price_amount: item.price_amount != null ? String(item.price_amount) : '',
      currency: item.currency || 'INR',
      image_urls: item.image_urls || [],
      brochure_url: item.brochure_url || '',
      brochure_filename: item.brochure_filename || '',
      interactive_button_text: item.interactive_button_text || 'Enquire Now',
      sort_order: item.sort_order,
      is_active: item.is_active,
    });
    setFormOpen(true);
  }

  async function handleFileUpload(file: File, kind: 'image' | 'brochure') {
    if (file.size > 5 * 1024 * 1024) {
      toast.error('File exceeds 5 MB maximum limit');
      return;
    }
    setUploading(true);
    try {
      const contentBase64 = await fileToBase64(file);
      const uploaded = await apiFetch<{ url: string; filename: string }>('/api/v1/catalog/upload', {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          contentBase64,
          contentType: file.type,
        }),
      });
      if (kind === 'image') {
        setForm((prev) => ({ ...prev, image_urls: [...prev.image_urls, uploaded.url] }));
      } else {
        setForm((prev) => ({
          ...prev,
          brochure_url: uploaded.url,
          brochure_filename: uploaded.filename,
        }));
      }
      toast.success(`${kind === 'image' ? 'Image' : 'Brochure PDF'} uploaded`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (form.name.trim().length < 2) {
      toast.error('Name must be at least 2 characters');
      return;
    }
    saveMut.mutate({
      id: editingItem?.id,
      payload: {
        item_type: form.item_type,
        category: form.category.trim() || 'General',
        name: form.name.trim(),
        description: form.description.trim(),
        price_amount: form.price_amount.trim() ? Number(form.price_amount) : null,
        currency: form.currency,
        image_urls: form.image_urls,
        brochure_url: form.brochure_url.trim() || null,
        brochure_filename: form.brochure_filename.trim() || null,
        interactive_button_text: form.interactive_button_text.trim() || 'Enquire Now',
        sort_order: Number(form.sort_order) || 0,
        is_active: form.is_active,
      },
    });
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Interactive Business Catalog
          </h1>
          <p className="text-sm text-slate-500 mt-1 tabular-nums">
            {items.length} catalog item(s) · Products, services, brochures, and interactive WhatsApp list cards.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => setPreviewOpen(true)}
            className="h-10 px-4 text-xs font-medium whitespace-nowrap"
          >
            <Eye className="w-4 h-4 mr-1.5" />
            Customer Preview
          </Button>
          <Button
            type="button"
            onClick={openCreate}
            className="bg-[#16a34a] hover:bg-[#15803d] text-white h-10 px-4 text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            Add Product / Service
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search products, services, or categories..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as 'ALL' | 'PRODUCT' | 'SERVICE');
            setPage(1);
          }}
          aria-label="Filter by type"
          className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white"
        >
          <option value="ALL">Type: All</option>
          <option value="PRODUCT">Products Only</option>
          <option value="SERVICE">Services Only</option>
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by category"
          className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white"
        >
          <option value="ALL">Category: All</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* Data Grid */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {catalogQuery.isLoading ? (
          <div className="p-5 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-12 w-full rounded-lg" />
            ))}
          </div>
        ) : catalogQuery.error ? (
          <div className="p-6 text-sm text-red-700 bg-red-50">
            {catalogQuery.error instanceof Error ? catalogQuery.error.message : 'Failed to load catalog.'}
          </div>
        ) : pagedItems.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-medium text-slate-900">No products or services found</div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Add your first product or service with pricing and brochure PDFs so your AI Chatbot and Inbox agents can share it on WhatsApp.
            </p>
            <Button type="button" onClick={openCreate} className="bg-[#16a34a] text-white text-xs h-9">
              Add First Item
            </Button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Item</th>
                    <th className="py-2.5 px-4">Type · Category</th>
                    <th className="py-2.5 px-4 text-right">Price</th>
                    <th className="py-2.5 px-4">Media &amp; Brochure</th>
                    <th className="py-2.5 px-4">Button CTA</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {pagedItems.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-medium text-slate-900">{item.name}</div>
                        <div className="text-xs text-slate-500 line-clamp-1">{item.description || '—'}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        <span className="font-medium">{item.item_type}</span>
                        <span className="text-slate-300 mx-1.5">·</span>
                        <span>{item.category}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {item.price_amount != null
                          ? `${item.currency} ${Number(item.price_amount).toLocaleString()}`
                          : 'On request'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <ImageIcon className="w-3.5 h-3.5 text-slate-400" />
                            {item.image_urls.length}
                          </span>
                          {item.brochure_filename && (
                            <span className="inline-flex items-center gap-1 text-emerald-700 truncate max-w-[140px]">
                              <FileText className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{item.brochure_filename}</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700">
                        {item.interactive_button_text}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span className={item.is_active ? 'text-emerald-700' : 'text-slate-400'}>
                          {item.is_active ? 'Active' : 'Hidden'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          aria-label={`Edit ${item.name}`}
                          className="p-1.5 text-slate-400 hover:text-slate-900 rounded"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          aria-label={`Delete ${item.name}`}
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

            {totalPages > 1 && (
              <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                <span>
                  Page {page} of {totalPages}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="h-8 text-xs"
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="h-8 text-xs"
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Add / Edit Item Modal */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display text-base">
              {editingItem ? 'Edit Catalog Item' : 'Add Product or Service'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Used by AI Chatbot answers and WhatsApp interactive catalog lists.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Type</label>
                <select
                  value={form.item_type}
                  onChange={(e) =>
                    setForm({ ...form, item_type: e.target.value as 'PRODUCT' | 'SERVICE' })
                  }
                  className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="PRODUCT">Product</option>
                  <option value="SERVICE">Service</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <Input
                  required
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  placeholder="SaaS Plans"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Name</label>
              <Input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Pro Omnichannel CRM Suite"
                className="h-9 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Key deliverables, features, and terms..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-1">
                <label className="block text-xs font-medium text-slate-700 mb-1">Currency</label>
                <Input
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
                  className="h-9 text-xs font-mono"
                />
              </div>
              <div className="col-span-1">
                <label className="block text-xs font-medium text-slate-700 mb-1">Price</label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.price_amount}
                  onChange={(e) => setForm({ ...form, price_amount: e.target.value })}
                  placeholder="2499"
                  className="h-9 text-xs font-mono tabular-nums"
                />
              </div>
              <div className="col-span-1">
                <label className="block text-xs font-medium text-slate-700 mb-1">Button Label</label>
                <Input
                  maxLength={24}
                  value={form.interactive_button_text}
                  onChange={(e) => setForm({ ...form, interactive_button_text: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            {/* Uploads */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="border border-dashed border-slate-300 rounded-lg p-3 cursor-pointer hover:border-emerald-500 text-xs flex items-center gap-2.5">
                <Upload className="w-4 h-4 text-slate-500 shrink-0" />
                <div className="min-w-0">
                  <div className="font-medium text-slate-800">Upload Product Image</div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {form.image_urls.length > 0 ? `${form.image_urls.length} image(s) attached` : 'PNG, JPG, WEBP <= 5MB'}
                  </div>
                </div>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f, 'image');
                  }}
                />
              </label>

              <label className="border border-dashed border-slate-300 rounded-lg p-3 cursor-pointer hover:border-emerald-500 text-xs flex items-center gap-2.5">
                <FileText className="w-4 h-4 text-slate-500 shrink-0" />
                <div className="min-w-0">
                  <div className="font-medium text-slate-800">Upload Brochure PDF</div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {form.brochure_filename || 'PDF brochure <= 5MB'}
                  </div>
                </div>
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f, 'brochure');
                  }}
                />
              </label>
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  className="accent-emerald-600"
                />
                <span>Visible in active catalog &amp; WhatsApp list</span>
              </label>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saveMut.isPending || uploading}
                className="bg-[#16a34a] hover:bg-[#15803d] text-white"
              >
                {uploading ? 'Uploading...' : saveMut.isPending ? 'Saving...' : 'Save Item'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-base">Delete Catalog Item</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Remove <strong>{deleteTarget?.name}</strong> from this workspace catalog? Active AI answers will no longer reference it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={deleteMut.isPending}
              onClick={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {deleteMut.isPending ? 'Deleting...' : 'Delete Item'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Customer-Facing Catalog & WhatsApp List Preview */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display text-base">
              Customer-Facing Catalog &amp; WhatsApp Interactive List Preview
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Shows how customers view your business profile, active items, and interactive WhatsApp list payload.
            </DialogDescription>
          </DialogHeader>

          {previewQuery.isLoading ? (
            <div className="space-y-3 py-4">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
          ) : previewQuery.data ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                <div className="font-display text-sm font-bold text-slate-900">
                  {previewQuery.data.profile.business_name}
                </div>
                {previewQuery.data.profile.business_address && (
                  <div className="flex items-center gap-1.5 text-slate-600">
                    <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>{previewQuery.data.profile.business_address}</span>
                  </div>
                )}
                <div className="flex flex-wrap gap-3 pt-1">
                  {previewQuery.data.profile.google_maps_url && (
                    <a
                      href={previewQuery.data.profile.google_maps_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-emerald-700 font-medium hover:underline"
                    >
                      Google Maps <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {previewQuery.data.profile.website_url && (
                    <a
                      href={previewQuery.data.profile.website_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-emerald-700 font-medium hover:underline"
                    >
                      <Globe className="w-3 h-3" /> Website
                    </a>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {previewQuery.data.items.map((item) => (
                  <div key={item.id} className="rounded-lg border border-slate-200 p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-500">{item.category}</span>
                      <span className="font-mono text-xs font-bold text-emerald-700 tabular-nums">
                        {item.price_amount != null
                          ? `${item.currency} ${Number(item.price_amount).toLocaleString()}`
                          : 'Quote'}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-slate-900">{item.name}</div>
                    <p className="text-xs text-slate-600 line-clamp-2">{item.description}</p>
                    <div className="pt-1 text-xs font-semibold text-emerald-700">
                      CTA: {item.interactive_button_text}
                    </div>
                  </div>
                ))}
              </div>

              <details className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <summary className="cursor-pointer font-semibold text-slate-800">
                  Official Meta WhatsApp Cloud API Interactive List Payload
                </summary>
                <pre className="mt-2 overflow-x-auto text-[11px] font-mono text-slate-700">
                  {JSON.stringify(previewQuery.data.whatsapp_interactive_preview, null, 2)}
                </pre>
              </details>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
