import React, { useEffect, useState } from 'react';
import {
  Clock,
  FileText,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  Paperclip,
  Send,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { apiFetch } from '../../lib/api';
import type { CatalogItem, CatalogListResponse } from '../../types';
import { APPROVED_WHATSAPP_TEMPLATES, CANNED_REPLIES } from './mockInboxData';
import type { ApprovedTemplate, InboxAttachment, InboxConversation } from './types';

interface MessageComposerProps {
  conversation: InboxConversation;
  approvedTemplates?: ApprovedTemplate[];
  onSendMessage: (
    conversationId: string,
    payload: {
      mode: 'WHATSAPP' | 'NOTE';
      body: string;
      attachment?: InboxAttachment;
      templateName?: string;
    }
  ) => void;
}

const SAMPLE_ATTACHMENTS: InboxAttachment[] = [
  { name: 'Service_Rate_Card_2026.pdf', type: 'PDF', sizeLabel: '1.8 MB' },
  { name: 'Brochure_Overview_Sheet.pdf', type: 'PDF', sizeLabel: '2.1 MB' },
  { name: 'Location_Directions_Map.png', type: 'IMAGE', sizeLabel: '640 KB' },
];

export function MessageComposer({
  conversation,
  approvedTemplates,
  onSendMessage,
}: MessageComposerProps) {
  const templatesToShow =
    approvedTemplates && approvedTemplates.length > 0
      ? approvedTemplates
      : APPROVED_WHATSAPP_TEMPLATES;
  const [mode, setMode] = useState<'WHATSAPP' | 'NOTE'>('WHATSAPP');
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState<InboxAttachment | undefined>(undefined);
  const [activeTray, setActiveTray] = useState<'NONE' | 'CANNED' | 'TEMPLATES' | 'ATTACH' | 'CATALOG'>('NONE');

  const catalogQuery = useQuery({
    queryKey: ['inbox-catalog-items'],
    queryFn: () => apiFetch<CatalogListResponse>('/api/v1/catalog/items?active_only=true'),
    enabled: activeTray === 'CATALOG',
  });

  function insertCatalogItem(item: CatalogItem) {
    const priceLabel =
      item.price_amount != null
        ? `${item.currency} ${item.price_amount.toLocaleString()}`
        : 'Contact for pricing';
    const summaryLines = [
      `*${item.name}* (${item.category})`,
      `Price: ${priceLabel}`,
      item.description,
    ];
    if (item.brochure_filename) {
      summaryLines.push(`Brochure: ${item.brochure_filename}`);
      setAttachment({
        name: item.brochure_filename,
        type: 'PDF',
        sizeLabel: 'Catalog PDF',
      });
    }
    const text = summaryLines.filter(Boolean).join('\n');
    setDraft((prev) => (prev ? `${prev}\n\n${text}` : text));
    setActiveTray('NONE');
  }

  useEffect(() => {
    setDraft('');
    setAttachment(undefined);
    setActiveTray('NONE');
    setMode('WHATSAPP');
  }, [conversation.id]);

  const isOptedOut = conversation.contact.consentStatus === 'WITHDRAWN';
  const windowExpired = conversation.windowHoursRemaining <= 0;
  const whatsappFreeTextBlocked = mode === 'WHATSAPP' && (isOptedOut || windowExpired);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (whatsappFreeTextBlocked) return;
    if (!draft.trim() && !attachment) return;

    onSendMessage(conversation.id, {
      mode,
      body: draft.trim() || (attachment ? `Shared attachment: ${attachment.name}` : ''),
      attachment: mode === 'WHATSAPP' ? attachment : undefined,
    });

    setDraft('');
    setAttachment(undefined);
    setActiveTray('NONE');
  };

  const handleSendTemplate = (tpl: ApprovedTemplate) => {
    if (isOptedOut) return;
    const firstName = conversation.contact.name.split(' ')[0] || 'there';
    const rendered = tpl.body.replace(/\{\{name\}\}/g, firstName);
    onSendMessage(conversation.id, {
      mode: 'WHATSAPP',
      body: rendered,
      templateName: tpl.name,
    });
    setActiveTray('NONE');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="bg-white border-t border-slate-200 px-3 sm:px-5 py-3 space-y-2.5 shrink-0">
      {/* Mode Switcher + Quick Tools */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
          <button
            type="button"
            onClick={() => {
              setMode('WHATSAPP');
              setActiveTray('NONE');
            }}
            className={`min-h-[34px] lg:min-h-[28px] px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors touch-manipulation ${
              mode === 'WHATSAPP'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
            WhatsApp Reply
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('NOTE');
              setActiveTray('NONE');
            }}
            className={`min-h-[34px] lg:min-h-[28px] px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors touch-manipulation ${
              mode === 'NOTE'
                ? 'bg-amber-100 text-amber-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Lock className="w-3.5 h-3.5 text-amber-700" />
            Internal Note
          </button>
        </div>

        {mode === 'WHATSAPP' && !isOptedOut && (
          <div className="flex items-center gap-1">
            {!windowExpired && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setActiveTray((cur) => (cur === 'CANNED' ? 'NONE' : 'CANNED'))
                  }
                  className={`min-h-[34px] lg:min-h-[28px] px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1 border transition-colors touch-manipulation ${
                    activeTray === 'CANNED'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5" />
                  Quick Replies
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveTray((cur) => (cur === 'ATTACH' ? 'NONE' : 'ATTACH'))
                  }
                  className={`min-h-[34px] lg:min-h-[28px] px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1 border transition-colors touch-manipulation ${
                    activeTray === 'ATTACH'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Attach</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveTray((cur) => (cur === 'CATALOG' ? 'NONE' : 'CATALOG'))
                  }
                  className={`min-h-[34px] lg:min-h-[28px] px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1 border transition-colors touch-manipulation ${
                    activeTray === 'CATALOG'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Catalog</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() =>
                setActiveTray((cur) => (cur === 'TEMPLATES' ? 'NONE' : 'TEMPLATES'))
              }
              className={`min-h-[34px] lg:min-h-[28px] px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1 border transition-colors touch-manipulation ${
                activeTray === 'TEMPLATES'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Templates
            </button>
          </div>
        )}
      </div>

      {/* Expandable Tool Trays */}
      {activeTray === 'CANNED' && !whatsappFreeTextBlocked && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1 max-h-48 overflow-y-auto">
          <div className="flex items-center justify-between px-1.5 py-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Canned Replies
            </span>
            <button
              type="button"
              onClick={() => setActiveTray('NONE')}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {CANNED_REPLIES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setDraft((prev) => (prev ? `${prev}\n${item.body}` : item.body));
                setActiveTray('NONE');
              }}
              className="w-full text-left rounded-md px-2.5 py-2 hover:bg-white border border-transparent hover:border-slate-200 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">{item.title}</span>
                <span className="text-[11px] text-slate-400">{item.category}</span>
              </div>
              <p className="text-xs text-slate-600 line-clamp-1 mt-0.5">{item.body}</p>
            </button>
          ))}
        </div>
      )}

      {activeTray === 'ATTACH' && !whatsappFreeTextBlocked && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Select Media or Brochure Attachment
            </span>
            <button
              type="button"
              onClick={() => setActiveTray('NONE')}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid sm:grid-cols-3 gap-2">
            {SAMPLE_ATTACHMENTS.map((file) => (
              <button
                key={file.name}
                type="button"
                onClick={() => {
                  setAttachment(file);
                  setActiveTray('NONE');
                }}
                className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-left hover:border-emerald-500 transition-colors"
              >
                {file.type === 'PDF' ? (
                  <FileText className="w-4 h-4 text-emerald-700 shrink-0" />
                ) : (
                  <ImageIcon className="w-4 h-4 text-indigo-600 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-900 truncate">{file.name}</div>
                  <div className="text-[10px] font-mono text-slate-400">{file.sizeLabel}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {activeTray === 'CATALOG' && !whatsappFreeTextBlocked && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1.5 max-h-52 overflow-y-auto">
          <div className="flex items-center justify-between px-1.5 py-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Share Product / Service from Catalog
            </span>
            <button
              type="button"
              onClick={() => setActiveTray('NONE')}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {catalogQuery.isLoading ? (
            <div className="px-2 py-3 text-xs text-slate-500">Loading catalog items...</div>
          ) : (catalogQuery.data?.items || []).length === 0 ? (
            <div className="px-2 py-3 text-xs text-slate-500">
              No active catalog items configured yet.
            </div>
          ) : (
            (catalogQuery.data?.items || []).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => insertCatalogItem(item)}
                className="w-full text-left rounded-md border border-slate-200 bg-white px-3 py-2 hover:border-emerald-500 transition-colors flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {item.name} · <span className="text-slate-500 font-normal">{item.category}</span>
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-1 mt-0.5">{item.description}</p>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                    {item.price_amount != null
                      ? `${item.currency} ${item.price_amount.toLocaleString()}`
                      : 'Custom'}
                  </div>
                  {item.brochure_filename && (
                    <div className="text-[10px] text-slate-400 truncate max-w-[110px]">
                      PDF attached
                    </div>
                  )}
                </div>
              </button>
            ))
          )}
        </div>
      )}

      {activeTray === 'TEMPLATES' && !isOptedOut && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1.5 max-h-52 overflow-y-auto">
          <div className="flex items-center justify-between px-1.5 py-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Meta Approved Templates (Click to Send)
            </span>
            <button
              type="button"
              onClick={() => setActiveTray('NONE')}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {templatesToShow.map((tpl) => {
            const preview = tpl.body.replace(
              /\{\{name\}\}/g,
              conversation.contact.name.split(' ')[0] || 'Customer'
            );
            return (
              <div
                key={tpl.id}
                className="rounded-md border border-slate-200 bg-white p-2.5 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-slate-900">{tpl.name}</span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[11px] text-emerald-700 font-medium">
                      {tpl.category}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">{preview}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleSendTemplate(tpl)}
                  className="shrink-0 h-8 bg-[#16a34a] hover:bg-[#15803d] text-white text-xs"
                >
                  Send Template
                </Button>
              </div>
            );
          })}
        </div>
      )}

      {/* Guardrail Banners OR Composer Form */}
      {mode === 'WHATSAPP' && isOptedOut ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            <span>
              <strong>Outbound WhatsApp blocked:</strong> Contact replied STOP and withdrew marketing/care consent.
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setMode('NOTE')}
            className="h-8 bg-white border-rose-200 text-rose-800 hover:bg-rose-100/50"
          >
            Add Internal Note Instead
          </Button>
        </div>
      ) : mode === 'WHATSAPP' && windowExpired ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>24-hour customer care window closed.</strong> Free-form replies are paused by Meta policy—send an approved template to re-engage.
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => setActiveTray('TEMPLATES')}
            className="h-8 bg-[#16a34a] hover:bg-[#15803d] text-white text-xs font-semibold shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Choose Approved Template
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-2">
          {mode === 'WHATSAPP' && conversation.handlerMode === 'AI' && (
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Sending a manual reply will automatically transfer control from AI Receptionist to you.</span>
            </div>
          )}

          {attachment && mode === 'WHATSAPP' && (
            <div className="inline-flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-900">
              {attachment.type === 'PDF' ? (
                <FileText className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
              )}
              <span className="font-medium">{attachment.name}</span>
              <span className="font-mono text-[10px] text-emerald-700">{attachment.sizeLabel}</span>
              <button
                type="button"
                onClick={() => setAttachment(undefined)}
                aria-label="Remove attachment"
                className="text-emerald-700 hover:text-emerald-950"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div
            className={`flex items-end gap-2 rounded-xl border p-2 transition-colors ${
              mode === 'NOTE'
                ? 'border-amber-300 bg-amber-50/40 focus-within:border-amber-500'
                : 'border-slate-200 bg-slate-50/50 focus-within:border-emerald-600 focus-within:bg-white'
            }`}
          >
            <textarea
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                mode === 'NOTE'
                  ? `Write an internal team note about ${conversation.contact.name} (never sent to customer)...`
                  : `Reply to ${conversation.contact.name} on WhatsApp (Enter to send)...`
              }
              aria-label={mode === 'NOTE' ? 'Internal note message' : 'WhatsApp reply message'}
              className="flex-1 bg-transparent px-1.5 py-1 text-sm text-slate-900 placeholder:text-slate-400 outline-none resize-none min-h-[44px]"
            />
            <Button
              type="submit"
              disabled={!draft.trim() && !attachment}
              className={`min-h-[44px] lg:min-h-[38px] px-4 text-xs font-semibold shrink-0 ${
                mode === 'NOTE'
                  ? 'bg-amber-600 hover:bg-amber-700 text-white'
                  : 'bg-[#16a34a] hover:bg-[#15803d] text-white'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>{mode === 'NOTE' ? 'Save Note' : 'Send'}</span>
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
