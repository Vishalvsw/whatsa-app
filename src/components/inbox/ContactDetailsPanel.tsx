import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  MapPin,
  Megaphone,
  MessageSquare,
  Phone,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CATEGORY_LABELS } from './mockInboxData';
import type { InboxConversation } from './types';

interface ContactDetailsPanelProps {
  conversation: InboxConversation;
  onAddTag: (conversationId: string, tag: string) => void;
  onRemoveTag: (conversationId: string, tag: string) => void;
  onUpdateCrmNote: (conversationId: string, note: string) => void;
  onToggleConsent: (conversationId: string) => void;
}

export function ContactDetailsPanel({
  conversation,
  onAddTag,
  onRemoveTag,
  onUpdateCrmNote,
  onToggleConsent,
}: ContactDetailsPanelProps) {
  const { contact } = conversation;
  const [newTag, setNewTag] = useState('');
  const [noteDraft, setNoteDraft] = useState(contact.crmNote);
  const [copiedPhone, setCopiedPhone] = useState(false);

  useEffect(() => {
    setNoteDraft(contact.crmNote);
    setNewTag('');
  }, [conversation.id, contact.crmNote]);

  const handleCopyPhone = async () => {
    try {
      await navigator.clipboard.writeText(contact.phone);
      setCopiedPhone(true);
      toast.success('Phone number copied');
      setTimeout(() => setCopiedPhone(false), 1800);
    } catch {
      toast.success(`Number: ${contact.phone}`);
    }
  };

  const handleTagSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTag.trim();
    if (!cleaned) return;
    onAddTag(conversation.id, cleaned);
    setNewTag('');
  };

  const isNoteDirty = noteDraft.trim() !== contact.crmNote.trim();

  return (
    <div className="flex flex-col h-full bg-white overflow-y-auto divide-y divide-slate-200">
      {/* Contact Identity */}
      <div className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display font-bold text-base text-slate-900 truncate">
              {contact.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {CATEGORY_LABELS[contact.category]} · {contact.city}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 shrink-0">
            <MessageSquare className="w-3.5 h-3.5" />
            WhatsApp
          </span>
        </div>

        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2 py-1">
            <span className="inline-flex items-center gap-2 text-slate-500">
              <Phone className="w-3.5 h-3.5 text-slate-400" />
              <span className="font-mono tabular-nums text-slate-900 font-medium">
                {contact.phone}
              </span>
            </span>
            <button
              type="button"
              onClick={handleCopyPhone}
              aria-label="Copy phone number"
              className="h-7 px-2 rounded-md text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 inline-flex items-center gap-1"
            >
              {copiedPhone ? (
                <>
                  <Check className="w-3 h-3 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  Copy
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2 text-slate-600">
            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>{contact.city}, India</span>
          </div>

          {contact.lastCampaign && (
            <div className="flex items-center gap-2 text-slate-600">
              <Megaphone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">
                Source campaign: <strong className="font-medium text-slate-900">{contact.lastCampaign}</strong>
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Consent & 24h Care Window */}
      <div className="p-4 space-y-2.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Compliance &amp; Window
        </div>

        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5">
            {contact.consentStatus === 'VERIFIED' ? (
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                WhatsApp Opt-In Verified
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                Consent Withdrawn (STOP)
              </div>
            )}
            <p className="text-[11px] text-slate-500">{contact.consentSource}</p>
          </div>

          <button
            type="button"
            onClick={() => onToggleConsent(conversation.id)}
            className="text-[11px] font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2 shrink-0 py-1"
          >
            {contact.consentStatus === 'VERIFIED' ? 'Simulate Opt-Out' : 'Restore Opt-In'}
          </button>
        </div>

        <div className="pt-1 flex items-center justify-between text-xs">
          <span className="text-slate-500">24h Customer Care Window</span>
          {conversation.windowHoursRemaining > 0 ? (
            <span
              className={`font-mono tabular-nums font-semibold ${
                conversation.windowHoursRemaining <= 4 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {conversation.windowHoursRemaining.toFixed(1)}h left
            </span>
          ) : (
            <span className="font-mono tabular-nums font-semibold text-rose-600">
              Expired · Template only
            </span>
          )}
        </div>
      </div>

      {/* AI Summary & Handoff Context */}
      <div className="p-4 space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
          AI Context Summary
        </div>
        <p className="text-xs leading-relaxed text-slate-700">{conversation.aiSummary}</p>
        {conversation.handoffReason && (
          <div className="rounded-lg bg-amber-50 border border-amber-200/80 px-3 py-2 text-xs text-amber-900">
            <span className="font-semibold">Escalation reason: </span>
            {conversation.handoffReason}
          </div>
        )}
      </div>

      {/* Contact Tags */}
      <div className="p-4 space-y-2.5">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          <Tag className="w-3.5 h-3.5 text-slate-400" />
          Lead Tags
        </div>

        <div className="flex flex-wrap gap-1.5">
          {contact.tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700"
            >
              <span>{tag}</span>
              <button
                type="button"
                onClick={() => onRemoveTag(conversation.id, tag)}
                aria-label={`Remove tag ${tag}`}
                className="text-slate-400 hover:text-slate-800"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
          {contact.tags.length === 0 && (
            <span className="text-xs text-slate-400">No tags assigned.</span>
          )}
        </div>

        <form onSubmit={handleTagSubmit} className="flex items-center gap-1.5 pt-1">
          <Input
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            placeholder="Add tag (e.g. Hot Lead)..."
            aria-label="Add contact tag"
            className="h-9 text-xs bg-slate-50/70"
          />
          <Button
            type="submit"
            size="sm"
            variant="outline"
            className="h-9 px-2.5 shrink-0"
            disabled={!newTag.trim()}
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </Button>
        </form>
      </div>

      {/* CRM Note */}
      <div className="p-4 space-y-2">
        <label
          htmlFor={`crm-note-${conversation.id}`}
          className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500"
        >
          Contact CRM Note
        </label>
        <textarea
          id={`crm-note-${conversation.id}`}
          rows={3}
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          placeholder="Record lead preferences, budget, or follow-up details..."
          className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-emerald-600 focus:bg-white resize-none"
        />
        <div className="flex justify-end">
          <Button
            type="button"
            size="sm"
            variant={isNoteDirty ? 'default' : 'outline'}
            disabled={!isNoteDirty}
            onClick={() => onUpdateCrmNote(conversation.id, noteDraft)}
            className="h-8 text-xs"
          >
            Save Note
          </Button>
        </div>
      </div>
    </div>
  );
}
